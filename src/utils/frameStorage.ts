import type { FrameSettings, WatermarkSettings, CropSettings } from '../types/editor';
import { idbGet, idbSet } from './idbStorage';
import { reconcileCatalogItems } from './remoteCatalogModel';

export interface SavedPngFrame {
  id: string;
  name: string;
  pngDataUrl: string;
  createdAt: string;
  isDefault?: boolean;
  isOfficial?: boolean;
  isRemote?: boolean;
  remoteVersion?: string;
  isDynamic?: boolean;
  hasBottomEmblem?: boolean;
  defaultEventTitle?: string;
}

export interface DefaultAppSettings {
  frame: FrameSettings;
  watermark: WatermarkSettings;
  crop: CropSettings;
}

const STORAGE_KEY_FRAMES = 'bereasnap_saved_png_frames';
const STORAGE_KEY_REMOTE_FRAMES = 'bereasnap_remote_frames_catalog';
const STORAGE_KEY_DEFAULTS = 'bereasnap_default_app_settings';

export const BUILTIN_FRAMES: SavedPngFrame[] = [
  {
    id: 'official-frame-centenario-dinamico',
    name: 'Centenario (Personalizable)',
    pngDataUrl: '/frames/marco-centenario-V2-notexto.png',
    createdAt: 'Oficial',
    isDefault: true,
    isOfficial: true,
    isDynamic: true,
    defaultEventTitle: 'Escuela Dominical',
  },
  {
    id: 'official-frame-12-aniv-v1-vertical',
    name: '12º Aniversario V1 Vertical',
    pngDataUrl: '/frames/marco-12-aniversario-v1-vertical.png',
    createdAt: 'Oficial',
    isDefault: false,
    isOfficial: true,
    isDynamic: false,
  },
  {
    id: 'official-frame-12-aniv-v1-horizontal',
    name: '12º Aniversario V1 Horizontal',
    pngDataUrl: '/frames/marco-12-aniversario-v1-horizontal.png',
    createdAt: 'Oficial',
    isDefault: false,
    isOfficial: true,
    isDynamic: false,
  },
];

// Cachés en memoria sincronizadas con IndexedDB + migración desde localStorage
let memoryUserFrames: SavedPngFrame[] | null = null;
let memoryRemoteFrames: SavedPngFrame[] | null = null;

function isSystemFrame(f: SavedPngFrame): boolean {
  return Boolean(f.isOfficial || f.isRemote || f.id.startsWith('official-frame-') || f.id.startsWith('remote-frame-'));
}

function readInitialUserFrames(): SavedPngFrame[] {
  if (memoryUserFrames !== null) return memoryUserFrames;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_FRAMES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memoryUserFrames = parsed.filter((f: SavedPngFrame) => !isSystemFrame(f));
        return memoryUserFrames;
      }
    }
  } catch (err) {
    console.warn('Error leyendo marcos iniciales desde localStorage:', err);
  }
  memoryUserFrames = [];
  return memoryUserFrames;
}

function readInitialRemoteFrames(): SavedPngFrame[] {
  if (memoryRemoteFrames !== null) return memoryRemoteFrames;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REMOTE_FRAMES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memoryRemoteFrames = parsed;
        return memoryRemoteFrames;
      }
    }
  } catch (err) {
    console.warn('Error leyendo marcos remotos desde localStorage:', err);
  }
  memoryRemoteFrames = [];
  return memoryRemoteFrames;
}

function persistUserFrames(userFrames: SavedPngFrame[]): void {
  memoryUserFrames = userFrames;
  // Guardar sin límite de tamaño en IndexedDB
  idbSet(STORAGE_KEY_FRAMES, userFrames).catch(() => {});
  // Intentar respaldar en localStorage solo si cabe (< 4.5MB)
  try {
    const serialized = JSON.stringify(userFrames);
    if (serialized.length < 4_200_000) {
      localStorage.setItem(STORAGE_KEY_FRAMES, serialized);
    }
  } catch {
    // Ignorar QuotaExceededError; IndexedDB tiene la copia maestra completa
  }
}

export async function persistRemotePngFrames(remoteFrames: SavedPngFrame[]): Promise<SavedPngFrame[]> {
  memoryRemoteFrames = remoteFrames;
  await idbSet(STORAGE_KEY_REMOTE_FRAMES, remoteFrames).catch(() => {});
  try {
    const serialized = JSON.stringify(remoteFrames);
    if (serialized.length < 4_200_000) {
      localStorage.setItem(STORAGE_KEY_REMOTE_FRAMES, serialized);
    } else {
      localStorage.removeItem(STORAGE_KEY_REMOTE_FRAMES);
    }
  } catch {
    // Ignorar QuotaExceededError; IndexedDB guarda todos los marcos remotos offline
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('bereasnap-storage-updated'));
  }
  return getSavedPngFrames();
}

export function getCachedRemotePngFrames(): SavedPngFrame[] {
  return readInitialRemoteFrames();
}

export async function loadCachedRemotePngFramesAsync(): Promise<SavedPngFrame[]> {
  const idbRemote = await idbGet<SavedPngFrame[]>(STORAGE_KEY_REMOTE_FRAMES);
  if (Array.isArray(idbRemote)) {
    memoryRemoteFrames = idbRemote;
    return idbRemote;
  }
  return readInitialRemoteFrames();
}

// Hidratar asíncronamente desde IndexedDB al arrancar la app
(async function hydrateFramesFromIDB() {
  const [idbFrames, idbRemote] = await Promise.all([
    idbGet<SavedPngFrame[]>(STORAGE_KEY_FRAMES),
    idbGet<SavedPngFrame[]>(STORAGE_KEY_REMOTE_FRAMES),
  ]);
  let updated = false;

  if (Array.isArray(idbFrames) && idbFrames.length > 0) {
    memoryUserFrames = idbFrames.filter((f) => !isSystemFrame(f));
    updated = true;
  } else {
    const initial = readInitialUserFrames();
    if (initial.length > 0) {
      await idbSet(STORAGE_KEY_FRAMES, initial);
    }
  }

  if (Array.isArray(idbRemote)) {
    memoryRemoteFrames = idbRemote;
    updated = true;
  }

  if (updated && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('bereasnap-storage-updated'));
  }
})();

/**
 * Obtiene la lista de marcos PNG oficiales, remotos sincronizados y guardados por el usuario
 */
export function getSavedPngFrames(): SavedPngFrame[] {
  return reconcileCatalogItems(BUILTIN_FRAMES, readInitialRemoteFrames(), readInitialUserFrames());
}

/**
 * Guarda un nuevo marco PNG en la biblioteca local persistente (IndexedDB ilimitado)
 */
export function savePngFrame(name: string, pngDataUrl: string, isDefault: boolean = false): SavedPngFrame[] {
  const current = readInitialUserFrames();
  const newFrame: SavedPngFrame = {
    id: `png-frame-${Date.now()}`,
    name,
    pngDataUrl,
    createdAt: new Date().toLocaleDateString('es-ES'),
    isDefault,
    isOfficial: false,
    isDynamic: false,
  };

  const userFrames = current.map((f) => (isDefault ? { ...f, isDefault: false } : f));
  userFrames.unshift(newFrame);

  persistUserFrames(userFrames);

  return getSavedPngFrames();
}

/**
 * Elimina un marco PNG de la biblioteca (resguardando los marcos oficiales y remotos)
 */
export function deleteSavedPngFrame(id: string): SavedPngFrame[] {
  if (id.startsWith('official-frame-') || id.startsWith('remote-frame-')) {
    return getSavedPngFrames();
  }
  const current = readInitialUserFrames();
  const updatedUserFrames = current.filter((f) => f.id !== id && !isSystemFrame(f));
  persistUserFrames(updatedUserFrames);
  return getSavedPngFrames();
}

/**
 * Renombra un marco PNG personalizado guardado por el usuario
 */
export function renameSavedPngFrame(id: string, newName: string): SavedPngFrame[] {
  const trimmed = newName.trim();
  if (!trimmed || id.startsWith('official-frame-') || id.startsWith('remote-frame-')) {
    return getSavedPngFrames();
  }
  const current = readInitialUserFrames();
  const updatedUserFrames = current.map((f) => (f.id === id ? { ...f, name: trimmed } : f));
  persistUserFrames(updatedUserFrames);
  return getSavedPngFrames();
}

/**
 * Establece un marco PNG como predeterminado por defecto
 */
export function setDefaultPngFrame(id: string): SavedPngFrame[] {
  const current = readInitialUserFrames();
  const updatedUser = current.map((f) => ({ ...f, isDefault: f.id === id }));
  persistUserFrames(updatedUser);
  return reconcileCatalogItems(
    BUILTIN_FRAMES.map((f) => ({ ...f, isDefault: f.id === id })),
    readInitialRemoteFrames().map((f) => ({ ...f, isDefault: f.id === id })),
    updatedUser
  );
}

/**
 * Guarda la configuración predeterminada global (Marco, Marca de Agua, Formato)
 */
export function saveDefaultAppSettings(settings: DefaultAppSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY_DEFAULTS, JSON.stringify(settings));
  } catch (err) {
    console.error('Error guardando ajustes por defecto:', err);
  }
  idbSet(STORAGE_KEY_DEFAULTS, settings).catch(() => {});
}

/**
 * Recupera la configuración predeterminada guardada por el usuario
 */
export function getDefaultAppSettings(): DefaultAppSettings | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DEFAULTS);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.error('Error leyendo ajustes por defecto:', err);
    return null;
  }
}
