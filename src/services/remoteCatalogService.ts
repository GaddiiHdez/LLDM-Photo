import {
  GITHUB_BRANCH,
  GITHUB_CONTENTS_API_BASE,
  GITHUB_REPO,
  REMOTE_CATALOG_BASE_URL,
  REMOTE_CATALOG_URL,
} from '../version';
import {
  createCatalogAssetId,
  moveCatalogItem,
  planRemoteAssetSync,
  sanitizeCatalogAssetFilename,
  type RemoteCatalogFrameEntry,
  type RemoteCatalogLogoEntry,
  type RemoteCatalogManifest,
} from '../utils/remoteCatalogModel';
import {
  loadCachedRemotePngFramesAsync,
  persistRemotePngFrames,
  type SavedPngFrame,
} from '../utils/frameStorage';
import {
  loadCachedRemoteLogosAsync,
  persistRemoteLogos,
  type SavedLogo,
} from '../utils/logoStorage';

const STORAGE_KEY_REMOTE_META = 'bereasnap_remote_catalog_meta';
const STORAGE_KEY_CUSTOM_CATALOG_URL = 'bereasnap_remote_catalog_url';
const STORAGE_KEY_GITHUB_TOKEN = 'bereasnap_github_admin_token';

export interface RemoteCatalogMeta {
  catalogVersion: number;
  updatedAt: string;
  lastSyncedAt: number;
  framesCount: number;
  logosCount: number;
}

export interface CatalogSyncResult {
  ok: boolean;
  addedFrames: number;
  addedLogos: number;
  removedFrames: number;
  removedLogos: number;
  totalRemoteFrames: number;
  totalRemoteLogos: number;
  catalogVersion: number;
  error?: string;
}

export function getActiveCatalogManifestUrl(): string {
  try {
    const custom = localStorage.getItem(STORAGE_KEY_CUSTOM_CATALOG_URL)?.trim();
    if (custom && /^https?:\/\//i.test(custom)) return custom;
  } catch {
    // ignore storage read error
  }
  return REMOTE_CATALOG_URL;
}

export function getRemoteCatalogMeta(): RemoteCatalogMeta | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REMOTE_META);
    return raw ? (JSON.parse(raw) as RemoteCatalogMeta) : null;
  } catch {
    return null;
  }
}

export function getSavedGitHubAdminToken(): string {
  try {
    return localStorage.getItem(STORAGE_KEY_GITHUB_TOKEN) || '';
  } catch {
    return '';
  }
}

export function saveGitHubAdminToken(token: string): void {
  try {
    const clean = token.trim();
    if (clean) {
      localStorage.setItem(STORAGE_KEY_GITHUB_TOKEN, clean);
    } else {
      localStorage.removeItem(STORAGE_KEY_GITHUB_TOKEN);
    }
  } catch {
    // ignore storage errors
  }
}

function resolveAssetDownloadUrl(manifestUrl: string, kind: 'frames' | 'logos', file: string): string {
  if (/^(https?:|data:)/i.test(file)) return file;
  if (manifestUrl === REMOTE_CATALOG_URL) {
    return `${REMOTE_CATALOG_BASE_URL}/${kind}/${encodeURIComponent(file)}`;
  }
  const dirBase = manifestUrl.replace(/\/[^/]+$/, '');
  return `${dirBase}/${kind}/${encodeURIComponent(file)}`;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
        resolve(reader.result);
      } else {
        reject(new Error('Archivo de imagen remoto inválido'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Error leyendo recurso remoto'));
    reader.readAsDataURL(blob);
  });
}

async function downloadAssetAsDataUrl(url: string, signal?: AbortSignal): Promise<string> {
  const res = await fetch(url, { cache: 'no-store', signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} descargando ${url}`);
  }
  const blob = await res.blob();
  if (!blob.size) {
    throw new Error(`Archivo vacío en ${url}`);
  }
  return blobToDataUrl(blob);
}

/**
 * Sincroniza el catálogo remoto de marcos y logos en IndexedDB para uso 100% offline.
 */
export async function syncRemoteCatalog(): Promise<CatalogSyncResult> {
  const manifestUrl = getActiveCatalogManifestUrl();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const separator = manifestUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${manifestUrl}${separator}t=${Date.now()}`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} al consultar catálogo remoto`);
    }

    const rawManifest = (await res.json()) as Partial<RemoteCatalogManifest>;
    const remoteFramesList = Array.isArray(rawManifest.frames) ? rawManifest.frames : [];
    const remoteLogosList = Array.isArray(rawManifest.logos) ? rawManifest.logos : [];

    const [cachedFrames, cachedLogos] = await Promise.all([
      loadCachedRemotePngFramesAsync(),
      loadCachedRemoteLogosAsync(),
    ]);

    const framePlan = planRemoteAssetSync(cachedFrames, remoteFramesList);
    const logoPlan = planRemoteAssetSync(cachedLogos, remoteLogosList);

    const downloadedFrames: SavedPngFrame[] = [];
    for (const entry of framePlan.toDownload) {
      try {
        const assetUrl = resolveAssetDownloadUrl(manifestUrl, 'frames', entry.file);
        const dataUrl = await downloadAssetAsDataUrl(assetUrl, controller.signal);
        downloadedFrames.push({
          id: entry.id,
          name: entry.name,
          pngDataUrl: dataUrl,
          createdAt: 'Nube',
          isDefault: false,
          isOfficial: true,
          isRemote: true,
          remoteVersion: entry.version,
          isDynamic: Boolean(entry.isDynamic),
          hasBottomEmblem: Boolean(entry.hasBottomEmblem),
          ...(entry.defaultEventTitle ? { defaultEventTitle: entry.defaultEventTitle } : {}),
        });
      } catch (err) {
        console.warn('[RemoteCatalog] Omitiendo marco remoto por error de descarga:', entry.file, err);
        const fallbackExisting = cachedFrames.find((f) => f.id === entry.id);
        if (fallbackExisting) downloadedFrames.push(fallbackExisting);
      }
    }

    // Preservar orden remoto oficial en el resultado final
    const frameById = new Map<string, SavedPngFrame>(
      [...framePlan.kept, ...downloadedFrames].map((f) => [f.id, f])
    );
    const orderedRemoteFrames: SavedPngFrame[] = [];
    for (const entry of remoteFramesList) {
      const item = frameById.get(entry.id);
      if (!item) continue;
      orderedRemoteFrames.push({
        ...item,
        name: entry.name,
        isDynamic: Boolean(entry.isDynamic),
        hasBottomEmblem: Boolean(entry.hasBottomEmblem),
        defaultEventTitle: entry.defaultEventTitle,
      });
    }

    const downloadedLogos: SavedLogo[] = [];
    for (const entry of logoPlan.toDownload) {
      try {
        const assetUrl = resolveAssetDownloadUrl(manifestUrl, 'logos', entry.file);
        const dataUrl = await downloadAssetAsDataUrl(assetUrl, controller.signal);
        downloadedLogos.push({
          id: entry.id,
          name: entry.name,
          imageDataUrl: dataUrl,
          createdAt: 'Nube',
          isDefault: false,
          isOfficial: true,
          isRemote: true,
          remoteVersion: entry.version,
        });
      } catch (err) {
        console.warn('[RemoteCatalog] Omitiendo logo remoto por error de descarga:', entry.file, err);
        const fallbackExisting = cachedLogos.find((l) => l.id === entry.id);
        if (fallbackExisting) downloadedLogos.push(fallbackExisting);
      }
    }

    const logoById = new Map<string, SavedLogo>(
      [...logoPlan.kept, ...downloadedLogos].map((l) => [l.id, l])
    );
    const orderedRemoteLogos: SavedLogo[] = [];
    for (const entry of remoteLogosList) {
      const item = logoById.get(entry.id);
      if (item) {
        orderedRemoteLogos.push({ ...item, name: entry.name });
      }
    }

    await Promise.all([
      persistRemotePngFrames(orderedRemoteFrames),
      persistRemoteLogos(orderedRemoteLogos),
    ]);

    const catalogVersion = Number(rawManifest.catalogVersion || 1);
    const meta: RemoteCatalogMeta = {
      catalogVersion,
      updatedAt: rawManifest.updatedAt || new Date().toISOString(),
      lastSyncedAt: Date.now(),
      framesCount: orderedRemoteFrames.length,
      logosCount: orderedRemoteLogos.length,
    };
    try {
      localStorage.setItem(STORAGE_KEY_REMOTE_META, JSON.stringify(meta));
    } catch {
      // ignore
    }

    const existingIdsFrames = new Set(cachedFrames.map((f) => f.id));
    const existingIdsLogos = new Set(cachedLogos.map((l) => l.id));
    const addedFrames = downloadedFrames.filter((f) => !existingIdsFrames.has(f.id)).length;
    const addedLogos = downloadedLogos.filter((l) => !existingIdsLogos.has(l.id)).length;

    return {
      ok: true,
      addedFrames,
      addedLogos,
      removedFrames: framePlan.removedIds.length,
      removedLogos: logoPlan.removedIds.length,
      totalRemoteFrames: orderedRemoteFrames.length,
      totalRemoteLogos: orderedRemoteLogos.length,
      catalogVersion,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error de red';
    return {
      ok: false,
      addedFrames: 0,
      addedLogos: 0,
      removedFrames: 0,
      removedLogos: 0,
      totalRemoteFrames: 0,
      totalRemoteLogos: 0,
      catalogVersion: 0,
      error: message,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/* ============================================================================
 * ADMINISTRADOR REMOTO VIA GITHUB CONTENTS API (CERO BACKEND / CERO APK BUILD)
 * ============================================================================ */

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

function utf8ToBase64(text: string): string {
  return bytesToBase64(new TextEncoder().encode(text));
}

function base64ToUtf8(base64: string): string {
  const binary = atob(base64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

async function computeShortSha256(bytes: Uint8Array): Promise<string> {
  try {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const hashBuffer = await crypto.subtle.digest('SHA-256', copy.buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 12);
  } catch {
    return `${Date.now().toString(36)}`;
  }
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

export async function verifyGitHubAdminToken(token: string): Promise<{
  ok: boolean;
  canPush: boolean;
  repoFullName?: string;
  error?: string;
}> {
  const clean = token.trim();
  if (!clean) {
    return { ok: false, canPush: false, error: 'Token vacío' };
  }
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}`, {
      headers: githubHeaders(clean),
      cache: 'no-store',
    });
    if (!res.ok) {
      return {
        ok: false,
        canPush: false,
        error: res.status === 401 ? 'Token inválido o expirado' : `GitHub HTTP ${res.status}`,
      };
    }
    const repo = (await res.json()) as { full_name?: string; permissions?: { push?: boolean } };
    const oauthScopes = res.headers.get('X-OAuth-Scopes');
    if (oauthScopes !== null) {
      const scopes = oauthScopes.split(',').map((s) => s.trim());
      if (!scopes.includes('repo') && !scopes.includes('public_repo')) {
        return {
          ok: false,
          canPush: false,
          error: 'Tu token clásico no tiene marcada la casilla "repo" para escribir en el catálogo.',
        };
      }
    }
    const canPush = Boolean(repo.permissions?.push);
    return {
      ok: canPush,
      canPush,
      repoFullName: repo.full_name,
      error: canPush
        ? undefined
        : 'El token no tiene permiso de escritura (Contents: Read and write o scope repo)',
    };
  } catch (err) {
    return {
      ok: false,
      canPush: false,
      error: err instanceof Error ? err.message : 'Error conectando con GitHub',
    };
  }
}

interface GitHubContentsMeta {
  sha?: string;
  content?: string;
}

async function fetchGitHubFileMeta(
  repoPath: string,
  token: string
): Promise<GitHubContentsMeta | null> {
  const url = `${GITHUB_CONTENTS_API_BASE}/${repoPath}?ref=${GITHUB_BRANCH}&t=${Date.now()}`;
  const res = await fetch(url, {
    headers: githubHeaders(token),
    cache: 'no-store',
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Error leyendo ${repoPath} en GitHub (HTTP ${res.status})`);
  }
  return (await res.json()) as GitHubContentsMeta;
}

export async function fetchRemoteCatalogForAdmin(token?: string): Promise<{
  manifest: RemoteCatalogManifest;
  sha?: string;
}> {
  const cleanToken = token?.trim();
  if (cleanToken) {
    const meta = await fetchGitHubFileMeta('catalog/catalog.json', cleanToken);
    if (meta?.content) {
      const parsed = JSON.parse(base64ToUtf8(meta.content)) as Partial<RemoteCatalogManifest>;
      return {
        manifest: {
          catalogVersion: Number(parsed.catalogVersion || 1),
          updatedAt: parsed.updatedAt || '',
          frames: Array.isArray(parsed.frames) ? parsed.frames : [],
          logos: Array.isArray(parsed.logos) ? parsed.logos : [],
        },
        sha: meta.sha,
      };
    }
    return {
      manifest: { catalogVersion: 1, updatedAt: '', frames: [], logos: [] },
      sha: meta?.sha,
    };
  }

  const res = await fetch(`${getActiveCatalogManifestUrl()}?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} al leer catálogo remoto`);
  }
  const parsed = (await res.json()) as Partial<RemoteCatalogManifest>;
  return {
    manifest: {
      catalogVersion: Number(parsed.catalogVersion || 1),
      updatedAt: parsed.updatedAt || '',
      frames: Array.isArray(parsed.frames) ? parsed.frames : [],
      logos: Array.isArray(parsed.logos) ? parsed.logos : [],
    },
  };
}

function formatGitHubWriteError(status: number, repoPath: string, rawText: string): Error {
  if (status === 401) {
    return new Error('Tu GitHub Token expiró o es inválido (HTTP 401). Genera uno nuevo.');
  }
  if (status === 403 || rawText.includes('Resource not accessible by personal access token')) {
    return new Error(
      'Permiso denegado (HTTP 403): tu Token solo tiene lectura. Activa "Contents: Read and write" en LLDM-Photo o usa el enlace "Token Rápido (scope repo)".'
    );
  }
  return new Error(`Error publicando ${repoPath}: HTTP ${status} ${rawText.slice(0, 120)}`);
}

async function commitGitHubFile(params: {
  token: string;
  repoPath: string;
  base64Content: string;
  message: string;
  sha?: string;
}): Promise<void> {
  const res = await fetch(`${GITHUB_CONTENTS_API_BASE}/${params.repoPath}`, {
    method: 'PUT',
    headers: {
      ...githubHeaders(params.token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: params.message,
      content: params.base64Content,
      branch: GITHUB_BRANCH,
      ...(params.sha ? { sha: params.sha } : {}),
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw formatGitHubWriteError(res.status, params.repoPath, text);
  }
}

export async function publishCatalogResource(params: {
  token: string;
  kind: 'frame' | 'logo';
  file: File;
  name: string;
  isDynamic?: boolean;
  hasBottomEmblem?: boolean;
  defaultEventTitle?: string;
  replaceId?: string;
  replaceFile?: string;
}): Promise<RemoteCatalogManifest> {
  const extMatch = params.file.name.match(/\.([a-z0-9]+)$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'png';
  const cleanFilename = params.replaceFile || sanitizeCatalogAssetFilename(params.name || params.file.name, ext);
  const folder = params.kind === 'frame' ? 'catalog/frames' : 'catalog/logos';
  const repoPath = `${folder}/${cleanFilename}`;

  const buffer = await params.file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const version = await computeShortSha256(bytes);
  const base64File = bytesToBase64(bytes);

  // Subir o reemplazar el archivo binario PNG/WebP/SVG
  const existingAssetMeta = await fetchGitHubFileMeta(repoPath, params.token);
  await commitGitHubFile({
    token: params.token,
    repoPath,
    base64Content: base64File,
    message: `chore(catalog): upload ${params.kind} ${cleanFilename}`,
    sha: existingAssetMeta?.sha,
  });

  // Actualizar catalog/catalog.json inmediatamente
  const { manifest, sha: manifestSha } = await fetchRemoteCatalogForAdmin(params.token);
  const id = params.replaceId || createCatalogAssetId(params.kind, cleanFilename);
  const nowIso = new Date().toISOString();

  let nextFrames = [...manifest.frames];
  let nextLogos = [...manifest.logos];

  if (params.kind === 'frame') {
    const newEntry: RemoteCatalogFrameEntry = {
      id,
      name: params.name.trim() || cleanFilename,
      file: cleanFilename,
      version,
      isDynamic: Boolean(params.isDynamic),
      hasBottomEmblem: Boolean(params.hasBottomEmblem),
      ...(params.defaultEventTitle?.trim()
        ? { defaultEventTitle: params.defaultEventTitle.trim() }
        : {}),
    };
    const idx = nextFrames.findIndex((f) => f.id === id || f.file === cleanFilename);
    if (idx >= 0) {
      nextFrames[idx] = { ...nextFrames[idx], ...newEntry };
    } else {
      nextFrames.unshift(newEntry);
    }
  } else {
    const newEntry: RemoteCatalogLogoEntry = {
      id,
      name: params.name.trim() || cleanFilename,
      file: cleanFilename,
      version,
    };
    const idx = nextLogos.findIndex((l) => l.id === id || l.file === cleanFilename);
    if (idx >= 0) {
      nextLogos[idx] = { ...nextLogos[idx], ...newEntry };
    } else {
      nextLogos.unshift(newEntry);
    }
  }

  const nextManifest: RemoteCatalogManifest = {
    catalogVersion: Number(manifest.catalogVersion || 0) + 1,
    updatedAt: nowIso,
    frames: nextFrames,
    logos: nextLogos,
  };

  await commitGitHubFile({
    token: params.token,
    repoPath: 'catalog/catalog.json',
    base64Content: utf8ToBase64(`${JSON.stringify(nextManifest, null, 2)}\n`),
    message: `chore(catalog): add ${params.name.trim() || cleanFilename}`,
    sha: manifestSha,
  });

  return nextManifest;
}

export async function updateCatalogResourceEntry(params: {
  token: string;
  kind: 'frame' | 'logo';
  id: string;
  name: string;
  isDynamic?: boolean;
  hasBottomEmblem?: boolean;
  defaultEventTitle?: string;
}): Promise<RemoteCatalogManifest> {
  const { manifest, sha: manifestSha } = await fetchRemoteCatalogForAdmin(params.token);
  const nextFrames =
    params.kind === 'frame'
      ? manifest.frames.map((f) =>
          f.id === params.id
            ? {
                ...f,
                name: params.name.trim() || f.name,
                isDynamic: Boolean(params.isDynamic),
                hasBottomEmblem: Boolean(params.hasBottomEmblem),
                defaultEventTitle: params.defaultEventTitle?.trim() || undefined,
              }
            : f
        )
      : manifest.frames;

  const nextLogos =
    params.kind === 'logo'
      ? manifest.logos.map((l) =>
          l.id === params.id ? { ...l, name: params.name.trim() || l.name } : l
        )
      : manifest.logos;

  const nextManifest: RemoteCatalogManifest = {
    catalogVersion: Number(manifest.catalogVersion || 0) + 1,
    updatedAt: new Date().toISOString(),
    frames: nextFrames,
    logos: nextLogos,
  };

  await commitGitHubFile({
    token: params.token,
    repoPath: 'catalog/catalog.json',
    base64Content: utf8ToBase64(`${JSON.stringify(nextManifest, null, 2)}\n`),
    message: `chore(catalog): update ${params.name.trim() || params.id}`,
    sha: manifestSha,
  });

  return nextManifest;
}

export async function deleteCatalogResource(params: {
  token: string;
  kind: 'frame' | 'logo';
  id: string;
}): Promise<RemoteCatalogManifest> {
  const { manifest, sha: manifestSha } = await fetchRemoteCatalogForAdmin(params.token);
  const target =
    params.kind === 'frame'
      ? manifest.frames.find((f) => f.id === params.id)
      : manifest.logos.find((l) => l.id === params.id);

  if (target) {
    const folder = params.kind === 'frame' ? 'catalog/frames' : 'catalog/logos';
    const repoPath = `${folder}/${target.file}`;
    const existingMeta = await fetchGitHubFileMeta(repoPath, params.token);
    if (existingMeta?.sha) {
      const delRes = await fetch(`${GITHUB_CONTENTS_API_BASE}/${repoPath}`, {
        method: 'DELETE',
        headers: {
          ...githubHeaders(params.token),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: `chore(catalog): remove ${target.file}`,
          sha: existingMeta.sha,
          branch: GITHUB_BRANCH,
        }),
      });
      if (!delRes.ok && delRes.status !== 404) {
        const errTxt = await delRes.text().catch(() => '');
        throw formatGitHubWriteError(delRes.status, repoPath, errTxt);
      }
    }
  }

  const nextManifest: RemoteCatalogManifest = {
    catalogVersion: Number(manifest.catalogVersion || 0) + 1,
    updatedAt: new Date().toISOString(),
    frames:
      params.kind === 'frame'
        ? manifest.frames.filter((f) => f.id !== params.id)
        : manifest.frames,
    logos:
      params.kind === 'logo'
        ? manifest.logos.filter((l) => l.id !== params.id)
        : manifest.logos,
  };

  await commitGitHubFile({
    token: params.token,
    repoPath: 'catalog/catalog.json',
    base64Content: utf8ToBase64(`${JSON.stringify(nextManifest, null, 2)}\n`),
    message: `chore(catalog): remove entry ${params.id}`,
    sha: manifestSha,
  });

  return nextManifest;
}

export async function moveCatalogResource(params: {
  token: string;
  kind: 'frame' | 'logo';
  id: string;
  direction: 'up' | 'down' | 'top';
}): Promise<RemoteCatalogManifest> {
  const { manifest, sha: manifestSha } = await fetchRemoteCatalogForAdmin(params.token);
  const nextManifest: RemoteCatalogManifest = {
    catalogVersion: Number(manifest.catalogVersion || 0) + 1,
    updatedAt: new Date().toISOString(),
    frames:
      params.kind === 'frame'
        ? moveCatalogItem(manifest.frames, params.id, params.direction)
        : manifest.frames,
    logos:
      params.kind === 'logo'
        ? moveCatalogItem(manifest.logos, params.id, params.direction)
        : manifest.logos,
  };

  await commitGitHubFile({
    token: params.token,
    repoPath: 'catalog/catalog.json',
    base64Content: utf8ToBase64(`${JSON.stringify(nextManifest, null, 2)}\n`),
    message: `chore(catalog): reorder ${params.kind} ${params.id}`,
    sha: manifestSha,
  });

  return nextManifest;
}
