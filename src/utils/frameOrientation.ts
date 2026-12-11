import type { AspectRatioType, CropSettings, FrameSettings, PhotoItem } from '../types/editor';

export type AssetOrientation = 'landscape' | 'portrait' | 'square';
export type FrameApplicationScope = 'orientation' | 'single';

export function getOrientationFromDimensions(width: number, height: number): AssetOrientation {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 'landscape';
  }
  if (Math.abs(width - height) <= Math.min(width, height) * 0.04) {
    return 'square';
  }
  return width > height ? 'landscape' : 'portrait';
}

export function getEffectivePhotoAspectRatio(
  photo: Pick<PhotoItem, 'width' | 'height' | 'crop'>,
  frameRatio?: number | null
): number {
  const crop = photo.crop;
  const rot = crop?.rotation || 0;
  const isRotated90 = Math.abs(rot % 180) === 90;
  const rawW = photo.width || 4000;
  const rawH = photo.height || 3000;
  const origRatio = isRotated90 ? rawH / rawW : rawW / rawH;

  const ar: AspectRatioType = crop?.aspectRatio || 'original';
  if (ar === 'original') return origRatio;
  if (ar === 'frame') {
    if (frameRatio && frameRatio > 0) return frameRatio;
    if (crop?.orientation === 'portrait') return 2 / 3;
    if (crop?.orientation === 'landscape') return 3 / 2;
    return origRatio;
  }
  if (ar === '1:1') return 1;
  if (ar === '4:5') return 4 / 5;
  if (ar === '3:4') return 3 / 4;
  if (ar === '9:16') return 9 / 16;
  if (ar === '16:9') return 16 / 9;
  if (ar === '3:2') return 3 / 2;
  if (ar === '2:3') return 2 / 3;
  return origRatio;
}

export function getEffectivePhotoOrientation(
  photo: Pick<PhotoItem, 'width' | 'height' | 'crop'>,
  frameRatio?: number | null
): 'landscape' | 'portrait' {
  const ratio = getEffectivePhotoAspectRatio(photo, frameRatio);
  return ratio < 0.98 ? 'portrait' : 'landscape';
}

export function inferFrameOrientation(
  meta: { name?: string; pngDataUrl?: string | null },
  dims?: { w: number; h: number } | null
): AssetOrientation {
  if (dims && dims.w > 0 && dims.h > 0) {
    return getOrientationFromDimensions(dims.w, dims.h);
  }
  const text = `${meta.name || ''} ${meta.pngDataUrl || ''}`.toLowerCase();
  if (text.includes('vertical') || text.includes('portrait')) return 'portrait';
  if (
    text.includes('horizontal') ||
    text.includes('landscape') ||
    text.includes('centenario') ||
    text.includes('escuela-dominical') ||
    text.includes('oracion7pm')
  ) {
    return 'landscape';
  }
  return 'square';
}

export function isFrameCompatibleWithPhotoOrientation(
  frameOri: AssetOrientation,
  photoOri: 'landscape' | 'portrait'
): boolean {
  return frameOri === 'square' || frameOri === photoOri;
}

export function resolveEffectivePhotoFrame(
  photo: Pick<PhotoItem, 'frame'> | null | undefined,
  fallbackFrame: FrameSettings
): FrameSettings {
  return photo?.frame ? { ...photo.frame } : { ...fallbackFrame };
}

export function isStructuralFramePatch(partial: Partial<FrameSettings>): boolean {
  return (
    'style' in partial ||
    'pngDataUrl' in partial ||
    'hasBottomEmblem' in partial
  );
}

export interface ScopedFrameApplyParams {
  photos: PhotoItem[];
  activePhotoId: string;
  globalFrame: FrameSettings;
  partial: Partial<FrameSettings>;
  scope: FrameApplicationScope;
  frameOrientation?: AssetOrientation;
  frameRatio?: number | null;
}

export interface ScopedFrameApplyResult {
  nextGlobalFrame: FrameSettings;
  nextPhotos: PhotoItem[];
  appliedCount: number;
  skippedCount: number;
  targetOrientation: 'landscape' | 'portrait' | null;
  blockedNoMatchingOrientation: boolean;
}

function adaptCropForFrameOptionA(
  crop: CropSettings,
  width: number,
  height: number,
  nextStyle: FrameSettings['style'],
  frameRatio?: number | null
): CropSettings {
  if (nextStyle === 'none') {
    return crop.aspectRatio === 'frame'
      ? { ...crop, aspectRatio: 'original' }
      : { ...crop };
  }
  if (nextStyle === 'custom-png' && frameRatio && frameRatio > 0) {
    const currentRatio = getEffectivePhotoAspectRatio({ width, height, crop }, frameRatio);
    if (crop.aspectRatio !== 'frame' && Math.abs(currentRatio - frameRatio) > 0.04) {
      return {
        ...crop,
        aspectRatio: 'frame',
        orientation: frameRatio >= 1 ? 'landscape' : 'portrait',
      };
    }
    if (crop.aspectRatio === 'frame') {
      return {
        ...crop,
        orientation: frameRatio >= 1 ? 'landscape' : 'portrait',
      };
    }
  }
  return { ...crop };
}

export function applyScopedFrameUpdate(params: ScopedFrameApplyParams): ScopedFrameApplyResult {
  const {
    photos,
    activePhotoId,
    globalFrame,
    partial,
    scope,
    frameOrientation = 'square',
    frameRatio = null,
  } = params;

  const activePhoto = photos.find((p) => p.id === activePhotoId) || photos[0] || null;
  const activeEffectiveFrame = resolveEffectivePhotoFrame(activePhoto, globalFrame);
  const isStructural = isStructuralFramePatch(partial);

  // Texto, posición, color o escala se sincronizan limpiamente en toda la sesión (para no repetir escritura)
  if (!isStructural) {
    const nextGlobalFrame: FrameSettings = { ...globalFrame, ...partial };
    const nextPhotos = photos.map((p) => {
      const base = resolveEffectivePhotoFrame(p, globalFrame);
      return {
        ...p,
        frame: { ...base, ...partial },
      };
    });
    return {
      nextGlobalFrame,
      nextPhotos,
      appliedCount: nextPhotos.length,
      skippedCount: 0,
      targetOrientation: null,
      blockedNoMatchingOrientation: false,
    };
  }

  if (scope === 'single' && activePhoto) {
    const targetFrame: FrameSettings = { ...activeEffectiveFrame, ...partial };
    const nextPhotos = photos.map((p) => {
      if (p.id !== activePhoto.id) {
        // Garantizar que las demás fotos conserven explícitamente su marco previo antes de cambiar global
        return p.frame ? p : { ...p, frame: { ...globalFrame } };
      }
      return {
        ...p,
        frame: targetFrame,
        crop: adaptCropForFrameOptionA(p.crop, p.width, p.height, targetFrame.style, frameRatio),
      };
    });

    return {
      nextGlobalFrame: globalFrame,
      nextPhotos,
      appliedCount: 1,
      skippedCount: Math.max(0, nextPhotos.length - 1),
      targetOrientation: getEffectivePhotoOrientation(activePhoto, frameRatio),
      blockedNoMatchingOrientation: false,
    };
  }

  // Modo 'orientation': aplica al grupo de orientación compatible sin deformar ni pisar el grupo opuesto
  const activeOri = activePhoto ? getEffectivePhotoOrientation(activePhoto) : 'landscape';
  const targetOri: 'landscape' | 'portrait' =
    partial.style === 'none' || frameOrientation === 'square'
      ? activeOri
      : frameOrientation;

  const matchingCount = photos.filter((p) => {
    const curFrame = resolveEffectivePhotoFrame(p, globalFrame);
    const curFrameRatio = curFrame.style === 'custom-png' ? null : null;
    return getEffectivePhotoOrientation(p, curFrameRatio) === targetOri;
  }).length;

  if (partial.style === 'custom-png' && frameOrientation !== 'square' && matchingCount === 0) {
    return {
      nextGlobalFrame: globalFrame,
      nextPhotos: photos,
      appliedCount: 0,
      skippedCount: photos.length,
      targetOrientation: targetOri,
      blockedNoMatchingOrientation: true,
    };
  }

  let appliedCount = 0;
  const nextPhotos = photos.map((p) => {
    const existing = resolveEffectivePhotoFrame(p, globalFrame);
    const pOri = getEffectivePhotoOrientation(p);
    if (pOri !== targetOri) {
      // Conservar intacto el marco propio (o global previo) en las fotos de orientación opuesta
      return p.frame ? p : { ...p, frame: existing };
    }
    appliedCount++;
    const updatedFrame: FrameSettings = { ...existing, ...partial };
    return {
      ...p,
      frame: updatedFrame,
      crop: adaptCropForFrameOptionA(p.crop, p.width, p.height, updatedFrame.style, frameRatio),
    };
  });

  const nextGlobalFrame: FrameSettings = { ...activeEffectiveFrame, ...partial };
  return {
    nextGlobalFrame,
    nextPhotos,
    appliedCount,
    skippedCount: Math.max(0, nextPhotos.length - appliedCount),
    targetOrientation: targetOri,
    blockedNoMatchingOrientation: false,
  };
}

function stripOrientationTokens(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(vertical|horizontal|portrait|landscape|vert|horiz|v|h)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function findOrientationCounterpartFrame<
  T extends { id: string; name: string; pngDataUrl: string }
>(
  selected: T,
  allFrames: T[],
  targetOri: 'landscape' | 'portrait',
  dimensionsByUrl: Record<string, { w: number; h: number }>
): T | null {
  const baseKey = stripOrientationTokens(selected.name);
  const candidates = allFrames.filter((f) => {
    if (f.id === selected.id) return false;
    const ori = inferFrameOrientation(f, dimensionsByUrl[f.pngDataUrl] || null);
    return ori === targetOri;
  });
  if (candidates.length === 0) return null;

  const exactMatch = candidates.find((c) => stripOrientationTokens(c.name) === baseKey);
  if (exactMatch) return exactMatch;

  const prefixMatch = candidates.find((c) => {
    const k = stripOrientationTokens(c.name);
    return baseKey && k && (k.includes(baseKey) || baseKey.includes(k));
  });
  return prefixMatch || null;
}
