export interface RemoteCatalogFrameEntry {
  id: string;
  name: string;
  file: string;
  version: string;
  isDynamic?: boolean;
  hasBottomEmblem?: boolean;
  defaultEventTitle?: string;
}

export interface RemoteCatalogLogoEntry {
  id: string;
  name: string;
  file: string;
  version: string;
}

export interface RemoteCatalogManifest {
  catalogVersion: number;
  updatedAt: string;
  frames: RemoteCatalogFrameEntry[];
  logos: RemoteCatalogLogoEntry[];
}

export interface RemoteAssetSyncPlan<TCached, TRemote> {
  toDownload: TRemote[];
  kept: TCached[];
  removedIds: string[];
}

export function planRemoteAssetSync<
  TCached extends { id: string; remoteVersion?: string },
  TRemote extends { id: string; version: string }
>(cachedList: TCached[], remoteList: TRemote[]): RemoteAssetSyncPlan<TCached, TRemote> {
  const cachedById = new Map(cachedList.map((item) => [item.id, item]));
  const remoteIds = new Set(remoteList.map((item) => item.id));

  const toDownload: TRemote[] = [];
  const kept: TCached[] = [];

  for (const remote of remoteList) {
    const existing = cachedById.get(remote.id);
    if (existing && existing.remoteVersion === remote.version) {
      kept.push(existing);
    } else {
      toDownload.push(remote);
    }
  }

  const removedIds = cachedList
    .filter((item) => !remoteIds.has(item.id))
    .map((item) => item.id);

  return { toDownload, kept, removedIds };
}

export function reconcileCatalogItems<T extends { id: string }>(
  builtinItems: T[],
  remoteItems: T[],
  userItems: T[]
): T[] {
  const seen = new Set<string>();
  const result: T[] = [];

  for (const list of [builtinItems, remoteItems, userItems]) {
    for (const item of list) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      result.push(item);
    }
  }

  return result;
}

export function sanitizeCatalogAssetFilename(labelOrFilename: string, ext: string = 'png'): string {
  const cleanExt = ext.replace(/^\./, '').toLowerCase() || 'png';
  const stem = labelOrFilename
    .replace(/\.[^.]+$/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${stem || `recurso-${Date.now()}`}.${cleanExt}`;
}

export function createCatalogAssetId(kind: 'frame' | 'logo', filename: string): string {
  const stem = filename
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const prefix = kind === 'frame' ? 'remote-frame' : 'remote-logo';
  return `${prefix}-${stem || Date.now()}`;
}

export function moveCatalogItem<T extends { id: string }>(
  list: T[],
  id: string,
  direction: 'up' | 'down' | 'top'
): T[] {
  const idx = list.findIndex((item) => item.id === id);
  if (idx < 0) return list;
  const copy = [...list];
  const [target] = copy.splice(idx, 1);
  if (direction === 'top') {
    copy.unshift(target);
  } else if (direction === 'up') {
    copy.splice(Math.max(0, idx - 1), 0, target);
  } else {
    copy.splice(Math.min(copy.length, idx + 1), 0, target);
  }
  return copy;
}
