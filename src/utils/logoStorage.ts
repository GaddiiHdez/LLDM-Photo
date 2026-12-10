import { idbGet, idbSet } from './idbStorage';
import { reconcileCatalogItems } from './remoteCatalogModel';

export interface SavedLogo {
  id: string;
  name: string;
  imageDataUrl: string;
  createdAt: string;
  isDefault?: boolean;
  isOfficial?: boolean;
  isRemote?: boolean;
  remoteVersion?: string;
}

const STORAGE_KEY_LOGOS = 'bereasnap_saved_logos_catalog';
const STORAGE_KEY_REMOTE_LOGOS = 'bereasnap_remote_logos_catalog';

export const BUILTIN_LOGOS: SavedLogo[] = [];

let memoryLogos: SavedLogo[] | null = null;
let memoryRemoteLogos: SavedLogo[] | null = null;

function isSystemLogo(l: SavedLogo): boolean {
  return Boolean(
    l.isOfficial ||
      l.isRemote ||
      l.id.startsWith('remote-logo-') ||
      l.id === 'bereasnap-logo-gold' ||
      l.id === 'bereasnap-logo-lineal'
  );
}

function readInitialUserLogos(): SavedLogo[] {
  if (memoryLogos !== null) return memoryLogos;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LOGOS);
    if (raw) {
      const parsed: SavedLogo[] = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memoryLogos = parsed.filter((l) => !isSystemLogo(l));
        return memoryLogos;
      }
    }
  } catch (err) {
    console.warn('Error leyendo logos iniciales desde localStorage:', err);
  }
  memoryLogos = [];
  return memoryLogos;
}

function readInitialRemoteLogos(): SavedLogo[] {
  if (memoryRemoteLogos !== null) return memoryRemoteLogos;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REMOTE_LOGOS);
    if (raw) {
      const parsed: SavedLogo[] = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memoryRemoteLogos = parsed;
        return memoryRemoteLogos;
      }
    }
  } catch (err) {
    console.warn('Error leyendo logos remotos desde localStorage:', err);
  }
  memoryRemoteLogos = [];
  return memoryRemoteLogos;
}

function persistUserLogos(userLogos: SavedLogo[]): void {
  const normalized = userLogos.filter((l) => !isSystemLogo(l));
  memoryLogos = normalized;
  idbSet(STORAGE_KEY_LOGOS, normalized).catch(() => {});
  try {
    const serialized = JSON.stringify(normalized);
    if (serialized.length < 4_200_000) {
      localStorage.setItem(STORAGE_KEY_LOGOS, serialized);
    }
  } catch {
    // Ignorar QuotaExceededError; IndexedDB guarda todos los logos en alta resolución
  }
}

export async function persistRemoteLogos(remoteLogos: SavedLogo[]): Promise<SavedLogo[]> {
  memoryRemoteLogos = remoteLogos;
  await idbSet(STORAGE_KEY_REMOTE_LOGOS, remoteLogos).catch(() => {});
  try {
    const serialized = JSON.stringify(remoteLogos);
    if (serialized.length < 4_200_000) {
      localStorage.setItem(STORAGE_KEY_REMOTE_LOGOS, serialized);
    } else {
      localStorage.removeItem(STORAGE_KEY_REMOTE_LOGOS);
    }
  } catch {
    // Ignorar QuotaExceededError; IndexedDB guarda todos los logos remotos offline
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('bereasnap-storage-updated'));
  }
  return getSavedLogos();
}

export function getCachedRemoteLogos(): SavedLogo[] {
  return readInitialRemoteLogos();
}

export async function loadCachedRemoteLogosAsync(): Promise<SavedLogo[]> {
  const idbRemote = await idbGet<SavedLogo[]>(STORAGE_KEY_REMOTE_LOGOS);
  if (Array.isArray(idbRemote)) {
    memoryRemoteLogos = idbRemote;
    return idbRemote;
  }
  return readInitialRemoteLogos();
}

(async function hydrateLogosFromIDB() {
  const [idbLogos, idbRemote] = await Promise.all([
    idbGet<SavedLogo[]>(STORAGE_KEY_LOGOS),
    idbGet<SavedLogo[]>(STORAGE_KEY_REMOTE_LOGOS),
  ]);
  let updated = false;

  if (Array.isArray(idbLogos) && idbLogos.length > 0) {
    memoryLogos = idbLogos.filter((l) => !isSystemLogo(l));
    updated = true;
  } else {
    const initial = readInitialUserLogos();
    if (initial.length > 0) {
      await idbSet(STORAGE_KEY_LOGOS, initial);
    }
  }

  if (Array.isArray(idbRemote)) {
    memoryRemoteLogos = idbRemote;
    updated = true;
  }

  if (updated && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('bereasnap-storage-updated'));
  }
})();

/**
 * Obtiene la galería/catálogo de logos oficiales, remotos sincronizados y guardados por el usuario
 */
export function getSavedLogos(): SavedLogo[] {
  return reconcileCatalogItems(BUILTIN_LOGOS, readInitialRemoteLogos(), readInitialUserLogos());
}

/**
 * Guarda un nuevo logo PNG en el catálogo persistente (IndexedDB ilimitado)
 */
export function saveLogo(name: string, imageDataUrl: string, isDefault: boolean = false): SavedLogo[] {
  const current = readInitialUserLogos();
  const newLogo: SavedLogo = {
    id: `logo-${Date.now()}`,
    name,
    imageDataUrl,
    createdAt: new Date().toLocaleDateString('es-ES'),
    isDefault,
    isOfficial: false,
  };

  const userOnly = current
    .filter((l) => !isSystemLogo(l))
    .map((l) => (isDefault ? { ...l, isDefault: false } : l));
  userOnly.unshift(newLogo);

  persistUserLogos(userOnly);
  return getSavedLogos();
}

/**
 * Elimina un logo del catálogo (resguardando los logos oficiales y remotos)
 */
export function deleteSavedLogo(id: string): SavedLogo[] {
  const current = readInitialUserLogos();
  const target = current.find((l) => l.id === id);
  if (!target || isSystemLogo(target)) {
    return getSavedLogos();
  }
  const updated = current.filter((l) => l.id !== id);
  persistUserLogos(updated);
  return getSavedLogos();
}

/**
 * Renombra un logo personalizado del catálogo
 */
export function renameSavedLogo(id: string, newName: string): SavedLogo[] {
  const trimmed = newName.trim();
  const current = readInitialUserLogos();
  if (!trimmed) return getSavedLogos();
  const target = current.find((l) => l.id === id);
  if (!target || isSystemLogo(target)) return getSavedLogos();
  const updated = current.map((l) => (l.id === id ? { ...l, name: trimmed } : l));
  persistUserLogos(updated);
  return getSavedLogos();
}

/**
 * Establece un logo como predeterminado por defecto
 */
export function setDefaultLogo(id: string): SavedLogo[] {
  const current = readInitialUserLogos();
  const updated = current.map((l) => ({ ...l, isDefault: l.id === id }));
  persistUserLogos(updated);
  return getSavedLogos();
}
