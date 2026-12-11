import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Cloud,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  Plus,
  Trash2,
  RefreshCw,
  X,
  Image as ImageIcon,
  Stamp,
  Eye,
  EyeOff,
  Pencil,
  ExternalLink,
  ChevronLeft,
  Search,
  ArrowUp,
  ArrowDown,
  Layers,
  Sparkles,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { GITHUB_REPO, REMOTE_CATALOG_BASE_URL } from '../version';
import {
  deleteCatalogResource,
  fetchRemoteCatalogForAdmin,
  getRemoteCatalogMeta,
  getSavedGitHubAdminToken,
  moveCatalogResource,
  publishCatalogResource,
  saveGitHubAdminToken,
  syncRemoteCatalog,
  updateCatalogResourceEntry,
  verifyGitHubAdminToken,
} from '../services/remoteCatalogService';
import { BUILTIN_FRAMES } from '../utils/frameStorage';
import type { RemoteCatalogManifest } from '../utils/remoteCatalogModel';

interface CatalogAdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNotify?: (msg: string, isError?: boolean) => void;
}

type CategoryFilter = 'all' | 'frame' | 'logo';
type OrientationFilter = 'all' | 'vertical' | 'horizontal';
type BackdropMode = 'checker' | 'photo';

interface UnifiedGalleryCard {
  uid: string;
  id: string;
  kind: 'frame' | 'logo';
  source: 'remote' | 'builtin';
  name: string;
  imageUrl: string;
  file?: string;
  isDynamic: boolean;
  hasBottomEmblem: boolean;
  defaultEventTitle?: string;
  indexInCloud?: number;
  cloudTotal?: number;
}

export const CatalogAdminModal: React.FC<CatalogAdminModalProps> = ({
  isOpen,
  onClose,
  onNotify,
}) => {
  const [tokenInput, setTokenInput] = useState(() => getSavedGitHubAdminToken());
  const [showToken, setShowToken] = useState(false);
  const [showAuthDrawer, setShowAuthDrawer] = useState(false);
  const [tokenStatus, setTokenStatus] = useState<{
    checked: boolean;
    ok: boolean;
    msg?: string;
  }>({ checked: false, ok: false });

  const [manifest, setManifest] = useState<RemoteCatalogManifest | null>(null);
  const [isLoadingManifest, setIsLoadingManifest] = useState(false);
  const [isSyncingApp, setIsSyncingApp] = useState(false);

  // Filtros y vista de Galería de Estudio
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [orientationFilter, setOrientationFilter] = useState<OrientationFilter>('all');
  const [includeBuiltins, setIncludeBuiltins] = useState(true);
  const [backdropMode, setBackdropMode] = useState<BackdropMode>('checker');
  const [searchQuery, setSearchQuery] = useState('');
  const [dimensionsByUid, setDimensionsByUid] = useState<Record<string, { w: number; h: number }>>({});

  // Inspector / Subida (Modal secundario sobre la galería)
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadKind, setUploadKind] = useState<'frame' | 'logo'>('frame');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [assetName, setAssetName] = useState('');
  const [isDynamic, setIsDynamic] = useState(false);
  const [hasBottomEmblem, setHasBottomEmblem] = useState(false);
  const [defaultEventTitle, setDefaultEventTitle] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);

  // Tarjeta seleccionada en Inspector grande
  const [inspectedCard, setInspectedCard] = useState<UnifiedGalleryCard | null>(null);
  const [inspectorBackdrop, setInspectorBackdrop] = useState<'checker' | 'photo'>('photo');
  const [editName, setEditName] = useState('');
  const [editDynamic, setEditDynamic] = useState(false);
  const [editEmblem, setEditEmblem] = useState(false);
  const [editDefaultEvent, setEditDefaultEvent] = useState('');
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);

  const [statusMessage, setStatusMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const localMeta = getRemoteCatalogMeta();

  const loadManifest = async (tok?: string) => {
    setIsLoadingManifest(true);
    try {
      const { manifest: fetched } = await fetchRemoteCatalogForAdmin(tok ?? tokenInput);
      setManifest(fetched);
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'No se pudo cargar el catálogo remoto',
        isError: true,
      });
    } finally {
      setIsLoadingManifest(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setStatusMessage(null);
    setConfirmDeleteUid(null);
    const saved = getSavedGitHubAdminToken();
    setTokenInput(saved);
    if (saved) {
      verifyGitHubAdminToken(saved).then((res) => {
        setTokenStatus({
          checked: true,
          ok: res.ok,
          msg: res.ok ? `Conectado a ${res.repoFullName}` : res.error,
        });
      });
    } else {
      setTokenStatus({ checked: false, ok: false });
    }
    loadManifest(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const cards = useMemo<UnifiedGalleryCard[]>(() => {
    const list: UnifiedGalleryCard[] = [];
    const remoteFrames = manifest?.frames || [];
    const remoteLogos = manifest?.logos || [];

    remoteFrames.forEach((f, idx) => {
      list.push({
        uid: `remote:frame:${f.id}`,
        id: f.id,
        kind: 'frame',
        source: 'remote',
        name: f.name,
        file: f.file,
        imageUrl: `${REMOTE_CATALOG_BASE_URL}/frames/${encodeURIComponent(f.file)}?v=${encodeURIComponent(f.version)}`,
        isDynamic: Boolean(f.isDynamic),
        hasBottomEmblem: Boolean(f.hasBottomEmblem),
        defaultEventTitle: f.defaultEventTitle,
        indexInCloud: idx,
        cloudTotal: remoteFrames.length,
      });
    });

    remoteLogos.forEach((l, idx) => {
      list.push({
        uid: `remote:logo:${l.id}`,
        id: l.id,
        kind: 'logo',
        source: 'remote',
        name: l.name,
        file: l.file,
        imageUrl: `${REMOTE_CATALOG_BASE_URL}/logos/${encodeURIComponent(l.file)}?v=${encodeURIComponent(l.version)}`,
        isDynamic: false,
        hasBottomEmblem: false,
        indexInCloud: idx,
        cloudTotal: remoteLogos.length,
      });
    });

    if (includeBuiltins) {
      BUILTIN_FRAMES.forEach((b) => {
        list.push({
          uid: `builtin:frame:${b.id}`,
          id: b.id,
          kind: 'frame',
          source: 'builtin',
          name: b.name,
          imageUrl: b.pngDataUrl,
          isDynamic: Boolean(b.isDynamic),
          hasBottomEmblem: b.id.includes('centenario') || b.id.includes('aniv'),
          defaultEventTitle: b.defaultEventTitle,
        });
      });
    }

    return list;
  }, [manifest, includeBuiltins]);

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cards.filter((c) => {
      if (categoryFilter !== 'all' && c.kind !== categoryFilter) return false;
      if (q && !c.name.toLowerCase().includes(q)) return false;
      if (orientationFilter !== 'all' && c.kind === 'frame') {
        const dims = dimensionsByUid[c.uid];
        if (dims) {
          const isVert = dims.h > dims.w;
          if (orientationFilter === 'vertical' && !isVert) return false;
          if (orientationFilter === 'horizontal' && isVert) return false;
        }
      }
      if (orientationFilter !== 'all' && c.kind === 'logo') return false;
      return true;
    });
  }, [cards, categoryFilter, orientationFilter, searchQuery, dimensionsByUid]);

  if (!isOpen) return null;

  const totalFramesCount = cards.filter((c) => c.kind === 'frame').length;
  const totalLogosCount = cards.filter((c) => c.kind === 'logo').length;

  const formatAspectBadge = (uid: string) => {
    const d = dimensionsByUid[uid];
    if (!d || !d.w || !d.h) return null;
    const isVert = d.h > d.w;
    const isSq = Math.abs(d.w - d.h) < d.w * 0.05;
    const tag = isSq ? '1:1' : isVert ? 'Vertical' : 'Horizontal';
    return `${d.w}×${d.h} • ${tag}`;
  };

  const handleVerifyAndSaveToken = async () => {
    const trimmed = tokenInput.trim();
    if (!trimmed) {
      saveGitHubAdminToken('');
      setTokenStatus({ checked: false, ok: false });
      return;
    }
    setStatusMessage(null);
    const res = await verifyGitHubAdminToken(trimmed);
    setTokenStatus({
      checked: true,
      ok: res.ok,
      msg: res.ok ? `Conectado a ${res.repoFullName}` : res.error,
    });
    if (res.ok) {
      saveGitHubAdminToken(trimmed);
      setShowAuthDrawer(false);
      await loadManifest(trimmed);
    }
  };

  const handleForgetToken = () => {
    saveGitHubAdminToken('');
    setTokenInput('');
    setTokenStatus({ checked: false, ok: false });
    setStatusMessage({ text: 'Token eliminado de este dispositivo.' });
  };

  const handleSelectUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    const cleanBase = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
    setAssetName(cleanBase);
    const lower = file.name.toLowerCase();
    setHasBottomEmblem(
      lower.includes('aniversario') ||
        lower.includes('centenario') ||
        lower.includes('notexto')
    );
    setIsDynamic(lower.includes('notexto'));
    e.target.value = '';
  };

  const handleAuthOrApiError = (err: unknown, fallback: string) => {
    const msg = err instanceof Error ? err.message : fallback;
    setStatusMessage({ text: msg, isError: true });
    onNotify?.(msg, true);
    if (msg.includes('HTTP 403') || msg.includes('HTTP 401') || msg.includes('Permiso denegado')) {
      setTokenStatus({ checked: true, ok: false, msg });
      setShowAuthDrawer(true);
    }
  };

  const handlePublishNew = async () => {
    const token = tokenInput.trim();
    if (!token || !tokenStatus.ok) {
      setShowAuthDrawer(true);
      setStatusMessage({ text: 'Conecta primero tu GitHub Token para publicar.', isError: true });
      return;
    }
    if (!selectedFile || !assetName.trim()) return;

    setIsPublishing(true);
    setStatusMessage(null);
    try {
      const updated = await publishCatalogResource({
        token,
        kind: uploadKind,
        file: selectedFile,
        name: assetName.trim(),
        isDynamic: uploadKind === 'frame' ? isDynamic : undefined,
        hasBottomEmblem: uploadKind === 'frame' ? hasBottomEmblem : undefined,
        defaultEventTitle:
          uploadKind === 'frame' && isDynamic ? defaultEventTitle.trim() : undefined,
      });
      setManifest(updated);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl('');
      setSelectedFile(null);
      setAssetName('');
      setDefaultEventTitle('');
      setIsUploadOpen(false);

      const syncRes = await syncRemoteCatalog();
      const msg = syncRes.ok
        ? 'Recurso publicado y sincronizado al instante en la app.'
        : 'Publicado en GitHub. Toca Sync en unos segundos.';
      setStatusMessage({ text: msg });
      onNotify?.(msg);
    } catch (err) {
      handleAuthOrApiError(err, 'Error publicando recurso');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleReplaceCardFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !inspectedCard || inspectedCard.source !== 'remote') return;
    const token = tokenInput.trim();
    if (!token || !tokenStatus.ok) {
      setShowAuthDrawer(true);
      return;
    }

    setIsPublishing(true);
    try {
      const updated = await publishCatalogResource({
        token,
        kind: inspectedCard.kind,
        file,
        name: editName.trim() || inspectedCard.name,
        isDynamic: inspectedCard.kind === 'frame' ? editDynamic : undefined,
        hasBottomEmblem: inspectedCard.kind === 'frame' ? editEmblem : undefined,
        defaultEventTitle:
          inspectedCard.kind === 'frame' && editDynamic ? editDefaultEvent.trim() : undefined,
        replaceId: inspectedCard.id,
        replaceFile: inspectedCard.file,
      });
      setManifest(updated);
      await syncRemoteCatalog();
      setInspectedCard(null);
      setStatusMessage({ text: 'Imagen PNG reemplazada y sincronizada.' });
      onNotify?.('PNG actualizado en el catálogo remoto.');
    } catch (err) {
      handleAuthOrApiError(err, 'Error reemplazando PNG');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleOpenInspector = (card: UnifiedGalleryCard) => {
    setInspectedCard(card);
    setEditName(card.name);
    setEditDynamic(card.isDynamic);
    setEditEmblem(card.hasBottomEmblem);
    setEditDefaultEvent(card.defaultEventTitle || '');
    setConfirmDeleteUid(null);
  };

  const handleSaveInspectorMetadata = async () => {
    if (!inspectedCard || inspectedCard.source !== 'remote') return;
    const token = tokenInput.trim();
    if (!token || !tokenStatus.ok) {
      setShowAuthDrawer(true);
      return;
    }

    setIsPublishing(true);
    try {
      const updated = await updateCatalogResourceEntry({
        token,
        kind: inspectedCard.kind,
        id: inspectedCard.id,
        name: editName,
        isDynamic: inspectedCard.kind === 'frame' ? editDynamic : undefined,
        hasBottomEmblem: inspectedCard.kind === 'frame' ? editEmblem : undefined,
        defaultEventTitle:
          inspectedCard.kind === 'frame' && editDynamic ? editDefaultEvent : undefined,
      });
      setManifest(updated);
      await syncRemoteCatalog();
      setInspectedCard(null);
      setStatusMessage({ text: 'Cambios guardados y sincronizados.' });
      onNotify?.('Recurso actualizado en la nube.');
    } catch (err) {
      handleAuthOrApiError(err, 'No se pudo actualizar');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleMoveCard = async (card: UnifiedGalleryCard, direction: 'up' | 'down' | 'top') => {
    if (card.source !== 'remote') return;
    const token = tokenInput.trim();
    if (!token || !tokenStatus.ok) {
      setShowAuthDrawer(true);
      return;
    }
    setIsLoadingManifest(true);
    try {
      const updated = await moveCatalogResource({
        token,
        kind: card.kind,
        id: card.id,
        direction,
      });
      setManifest(updated);
      await syncRemoteCatalog();
      setStatusMessage({ text: `Orden actualizado para "${card.name}".` });
    } catch (err) {
      handleAuthOrApiError(err, 'Error reordenando');
    } finally {
      setIsLoadingManifest(false);
    }
  };

  const handleDeleteCard = async (card: UnifiedGalleryCard) => {
    if (card.source !== 'remote') return;
    const token = tokenInput.trim();
    if (!token || !tokenStatus.ok) {
      setShowAuthDrawer(true);
      return;
    }
    setIsPublishing(true);
    try {
      const updated = await deleteCatalogResource({
        token,
        kind: card.kind,
        id: card.id,
      });
      setManifest(updated);
      setConfirmDeleteUid(null);
      if (inspectedCard?.uid === card.uid) setInspectedCard(null);
      await syncRemoteCatalog();
      setStatusMessage({ text: `"${card.name}" eliminado del catálogo remoto.` });
      onNotify?.('Recurso eliminado de la nube.');
    } catch (err) {
      handleAuthOrApiError(err, 'Error eliminando recurso');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleSyncNow = async () => {
    setIsSyncingApp(true);
    setStatusMessage(null);
    try {
      const res = await syncRemoteCatalog();
      if (res.ok) {
        const msg = `Sincronizado (v${res.catalogVersion}: ${res.totalRemoteFrames} marcos y ${res.totalRemoteLogos} logos en nube).`;
        setStatusMessage({ text: msg });
        onNotify?.(msg);
        await loadManifest();
      } else {
        setStatusMessage({ text: res.error || 'Sin conexión para sincronizar', isError: true });
      }
    } finally {
      setIsSyncingApp(false);
    }
  };

  const openUploadFor = (kind: 'frame' | 'logo') => {
    setUploadKind(kind);
    setIsUploadOpen(true);
  };

  return createPortal(
    <div
      className="oneui-catalog-studio-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Galería de Recursos del Catálogo"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/webp,image/svg+xml"
        onChange={handleSelectUploadFile}
        style={{ display: 'none' }}
      />
      <input
        ref={replaceFileInputRef}
        type="file"
        accept="image/png,image/webp,image/svg+xml"
        onChange={handleReplaceCardFile}
        style={{ display: 'none' }}
      />

      {/* Cabecera de Estudio Pantalla Completa */}
      <header className="oneui-catalog-studio-header">
        <div className="oneui-catalog-header-left">
          <button
            type="button"
            className="btn-icon-ghost"
            onClick={onClose}
            aria-label="Volver al estudio"
            disabled={isPublishing}
          >
            <ChevronLeft size={20} />
          </button>
          <div style={{ minWidth: 0 }}>
            <h2 className="oneui-catalog-studio-title">Catálogo</h2>
            <span className="oneui-catalog-studio-sub">
              {localMeta
                ? `Nube v${manifest?.catalogVersion ?? localMeta.catalogVersion} • ${cards.length} recursos`
                : `${cards.length} recursos`}
            </span>
          </div>
        </div>

        <div className="oneui-catalog-header-actions">
          <button
            type="button"
            onClick={() => setShowAuthDrawer((prev) => !prev)}
            className={`oneui-catalog-auth-pill ${tokenStatus.ok ? 'connected' : ''}`}
            title="Configurar token administrador de GitHub"
          >
            <KeyRound size={12} />
            <span>{tokenStatus.ok ? 'GitHub ✓' : 'Conectar'}</span>
          </button>

          <button
            type="button"
            onClick={handleSyncNow}
            disabled={isSyncingApp}
            className="oneui-chip-btn"
            aria-label="Sincronizar catálogo desde la nube"
            title="Sincronizar ahora"
          >
            <RefreshCw size={12} className={isSyncingApp ? 'spin' : ''} />
            <span className="hide-xs-label">Sync</span>
          </button>

          <button
            type="button"
            onClick={() => openUploadFor(categoryFilter === 'logo' ? 'logo' : 'frame')}
            className="oneui-chip-btn active"
          >
            <Plus size={13} />
            <span>Subir</span>
          </button>
        </div>
      </header>

      {/* Drawer colapsable de Token GitHub */}
      {showAuthDrawer && (
        <div className="oneui-catalog-auth-drawer">
          <div className="oneui-subcard-header">
            <span className="oneui-presets-section-label">
              Conexión Administrador ({GITHUB_REPO})
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <a
                href="https://github.com/settings/tokens/new?scopes=repo&description=BereaSnap%20Catalogo"
                target="_blank"
                rel="noreferrer"
                className="oneui-admin-link"
                title="Abre GitHub con la casilla repo ya marcada"
              >
                <span>Token rápido (repo)</span>
                <ExternalLink size={10} />
              </a>
              <a
                href="https://github.com/settings/personal-access-tokens/new"
                target="_blank"
                rel="noreferrer"
                className="oneui-admin-link"
                style={{ opacity: 0.85 }}
                title="Fine-grained: activar Contents → Read and write en LLDM-Photo"
              >
                <span>Token fino</span>
                <ExternalLink size={10} />
              </a>
            </div>
          </div>

          <div className="oneui-admin-token-row">
            <div className="oneui-dual-input-box" style={{ flex: 1 }}>
              <input
                type={showToken ? 'text' : 'password'}
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="ghp_... o github_pat_..."
                className="oneui-mini-input"
                aria-label="GitHub Personal Access Token"
              />
              <button
                type="button"
                onClick={() => setShowToken((prev) => !prev)}
                className="oneui-input-inline-btn"
                aria-label={showToken ? 'Ocultar token' : 'Mostrar token'}
              >
                {showToken ? <EyeOff size={12} /> : <Eye size={12} />}
              </button>
            </div>
            <button
              type="button"
              onClick={handleVerifyAndSaveToken}
              className="oneui-chip-btn active"
            >
              Conectar
            </button>
            {tokenStatus.ok && (
              <button type="button" onClick={handleForgetToken} className="oneui-chip-btn">
                Desconectar
              </button>
            )}
          </div>

          <span className="oneui-helper-tip" style={{ textAlign: 'left', padding: 0 }}>
            {tokenStatus.checked && tokenStatus.msg
              ? tokenStatus.msg
              : 'Usa "Token rápido (repo)" (casilla ya marcada) o en Token fino activa Contents → Read and write sobre LLDM-Photo.'}
          </span>
        </div>
      )}

      {/* Barra de Herramientas y Filtros */}
      <div className="oneui-catalog-toolbar">
        <div className="oneui-catalog-toolbar-row">
          <div className="oneui-segmented-bar compact" role="tablist" aria-label="Filtrar por tipo">
            <button
              type="button"
              role="tab"
              aria-selected={categoryFilter === 'all'}
              onClick={() => setCategoryFilter('all')}
              className={`oneui-seg-btn ${categoryFilter === 'all' ? 'active' : ''}`}
            >
              Todos ({cards.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={categoryFilter === 'frame'}
              onClick={() => setCategoryFilter('frame')}
              className={`oneui-seg-btn ${categoryFilter === 'frame' ? 'active' : ''}`}
            >
              <ImageIcon size={11} />
              <span>Marcos ({totalFramesCount})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={categoryFilter === 'logo'}
              onClick={() => setCategoryFilter('logo')}
              className={`oneui-seg-btn ${categoryFilter === 'logo' ? 'active' : ''}`}
            >
              <Stamp size={11} />
              <span>Logos ({totalLogosCount})</span>
            </button>
          </div>

          <div className="oneui-catalog-search-box">
            <Search size={13} style={{ color: 'var(--oneui-text-muted)', flexShrink: 0 }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar recurso..."
              className="oneui-mini-input"
              aria-label="Buscar marco o logo"
            />
          </div>
        </div>

        <div className="oneui-catalog-toolbar-row oneui-catalog-filter-row">
          <div className="oneui-chips-row compact">
            {categoryFilter !== 'logo' && (
              <>
                {(['all', 'vertical', 'horizontal'] as OrientationFilter[]).map((ori) => (
                  <button
                    key={ori}
                    type="button"
                    onClick={() => setOrientationFilter(ori)}
                    className={`oneui-chip-btn ${orientationFilter === ori ? 'active' : ''}`}
                  >
                    {ori === 'all' ? 'Todas' : ori === 'vertical' ? 'Vertical' : 'Horizontal'}
                  </button>
                ))}
              </>
            )}

            <button
              type="button"
              onClick={() => setIncludeBuiltins((prev) => !prev)}
              className={`oneui-chip-btn ${includeBuiltins ? 'active' : ''}`}
              title="Mostrar también los marcos base incluidos dentro del APK"
            >
              <Layers size={11} />
              <span>Base APK</span>
            </button>
          </div>

          <div className="oneui-segmented-bar compact" aria-label="Fondo de tarjetas">
            <button
              type="button"
              onClick={() => setBackdropMode('checker')}
              className={`oneui-seg-btn ${backdropMode === 'checker' ? 'active' : ''}`}
            >
              Transparencia
            </button>
            <button
              type="button"
              onClick={() => setBackdropMode('photo')}
              className={`oneui-seg-btn ${backdropMode === 'photo' ? 'active' : ''}`}
            >
              Sobre foto
            </button>
          </div>
        </div>
      </div>

      {statusMessage && (
        <div style={{ padding: '0 0.85rem' }}>
          <div
            className={`oneui-admin-banner ${statusMessage.isError ? 'error' : 'success'}`}
            role="status"
          >
            {statusMessage.isError ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
            <span>{statusMessage.text}</span>
          </div>
        </div>
      )}

      {/* Galería Responsiva */}
      <main className="oneui-catalog-gallery-scroll">
        {isLoadingManifest && cards.length === 0 ? (
          <div className="oneui-catalog-empty-state">
            <RefreshCw size={24} className="spin" style={{ color: 'var(--oneui-accent)' }} />
            <span>Cargando galería de recursos...</span>
          </div>
        ) : filteredCards.length === 0 ? (
          <div className="oneui-catalog-empty-state">
            <Cloud size={28} style={{ color: 'var(--oneui-text-muted)' }} />
            <strong>Sin recursos que coincidan</strong>
            <span>Prueba cambiando los filtros o sube un nuevo PNG a la nube.</span>
            <button
              type="button"
              onClick={() => openUploadFor('frame')}
              className="oneui-chip-btn active"
            >
              <Plus size={12} />
              <span>Subir primer recurso</span>
            </button>
          </div>
        ) : (
          <div className="oneui-catalog-gallery-grid">
            {filteredCards.map((card) => {
              const aspectBadge = formatAspectBadge(card.uid);
              const isRemote = card.source === 'remote';
              return (
                <article key={card.uid} className="oneui-catalog-card">
                  <button
                    type="button"
                    onClick={() => handleOpenInspector(card)}
                    className={`oneui-catalog-card-stage ${backdropMode}`}
                    aria-label={`Inspeccionar ${card.name}`}
                  >
                    {backdropMode === 'photo' && (
                      <img
                        src="/promo/hermosa_provincia_santa_cena_real.jpg"
                        alt=""
                        aria-hidden="true"
                        className="oneui-catalog-sample-bg"
                      />
                    )}
                    <img
                      src={card.imageUrl}
                      alt={card.name}
                      loading="lazy"
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        if (img.naturalWidth && img.naturalHeight) {
                          setDimensionsByUid((prev) =>
                            prev[card.uid]?.w === img.naturalWidth &&
                            prev[card.uid]?.h === img.naturalHeight
                              ? prev
                              : {
                                  ...prev,
                                  [card.uid]: { w: img.naturalWidth, h: img.naturalHeight },
                                }
                          );
                        }
                      }}
                      className="oneui-catalog-card-img"
                    />

                    <span className={`oneui-catalog-source-badge ${card.source}`}>
                      {isRemote ? (
                        <>
                          <Cloud size={10} /> Nube
                        </>
                      ) : (
                        <>
                          <Layers size={10} /> Base APK
                        </>
                      )}
                    </span>

                    {aspectBadge && (
                      <span className="oneui-catalog-dims-badge">{aspectBadge}</span>
                    )}
                  </button>

                  <div className="oneui-catalog-card-body">
                    <div className="oneui-catalog-card-title-row">
                      <strong title={card.name}>{card.name}</strong>
                      <span className="oneui-param-meta-tag">
                        {card.kind === 'frame' ? 'Marco' : 'Logo'}
                      </span>
                    </div>

                    {card.kind === 'frame' && (
                      <div className="oneui-catalog-flags-row">
                        <span className={`oneui-mini-flag ${card.isDynamic ? 'on' : ''}`}>
                          <Sparkles size={10} />
                          {card.isDynamic ? 'Texto dinámico' : 'Pleca fija'}
                        </span>
                        {card.hasBottomEmblem && (
                          <span className="oneui-mini-flag on">
                            <ShieldCheck size={10} />
                            Emblema centro
                          </span>
                        )}
                      </div>
                    )}

                    <div className="oneui-catalog-card-actions">
                      <button
                        type="button"
                        onClick={() => handleOpenInspector(card)}
                        className="oneui-chip-btn"
                        style={{ flex: 1, justifyContent: 'center' }}
                      >
                        <Eye size={11} />
                        <span>{isRemote && tokenStatus.ok ? 'Editar' : 'Probar'}</span>
                      </button>

                      {isRemote && tokenStatus.ok && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleMoveCard(card, 'up')}
                            disabled={card.indexInCloud === 0 || isLoadingManifest}
                            className="oneui-mini-action-btn"
                            title="Subir prioridad en la app"
                            aria-label={`Mover ${card.name} arriba`}
                          >
                            <ArrowUp size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveCard(card, 'down')}
                            disabled={
                              card.indexInCloud === (card.cloudTotal ?? 1) - 1 ||
                              isLoadingManifest
                            }
                            className="oneui-mini-action-btn"
                            title="Bajar prioridad en la app"
                            aria-label={`Mover ${card.name} abajo`}
                          >
                            <ArrowDown size={12} />
                          </button>
                          {confirmDeleteUid === card.uid ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteCard(card)}
                              className="oneui-chip-btn"
                              style={{
                                background: '#ef4444',
                                borderColor: '#ef4444',
                                color: '#fff',
                              }}
                            >
                              Borrar
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUid(card.uid)}
                              className="oneui-mini-action-btn"
                              style={{ color: '#ef4444' }}
                              aria-label={`Eliminar ${card.name}`}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Modal secundario: Subir nuevo PNG con vista previa */}
      {isUploadOpen && (
        <div
          className="modal-backdrop modal-backdrop-center oneui-catalog-submodal-backdrop"
          onClick={() => !isPublishing && setIsUploadOpen(false)}
        >
          <div
            className="modal-card modal-card-center oneui-catalog-submodal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800 }}>
                Publicar en Catálogo Remoto
              </h3>
              <button
                type="button"
                className="btn-icon-ghost"
                onClick={() => setIsUploadOpen(false)}
                disabled={isPublishing}
                aria-label="Cerrar subida"
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="oneui-presets-section-label">Tipo de recurso</span>
              <div className="oneui-segmented-bar compact">
                <button
                  type="button"
                  onClick={() => setUploadKind('frame')}
                  className={`oneui-seg-btn ${uploadKind === 'frame' ? 'active' : ''}`}
                >
                  <ImageIcon size={11} />
                  <span>Marco PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUploadKind('logo')}
                  className={`oneui-seg-btn ${uploadKind === 'logo' ? 'active' : ''}`}
                >
                  <Stamp size={11} />
                  <span>Logo</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="oneui-catalog-upload-stage"
            >
              {previewUrl ? (
                <>
                  <img
                    src="/promo/hermosa_provincia_santa_cena_real.jpg"
                    alt=""
                    aria-hidden="true"
                    className="oneui-catalog-sample-bg"
                  />
                  <img src={previewUrl} alt="Vista previa" className="oneui-catalog-card-img" />
                </>
              ) : (
                <div className="oneui-catalog-upload-placeholder">
                  <Upload size={22} />
                  <strong>Elegir archivo PNG / WebP</strong>
                  <span>Toca para explorar desde tu galería o computadora</span>
                </div>
              )}
            </button>

            <div className="oneui-dual-input-box">
              <Pencil size={12} style={{ color: 'var(--oneui-accent)', flexShrink: 0 }} />
              <input
                type="text"
                value={assetName}
                onChange={(e) => setAssetName(e.target.value)}
                placeholder={
                  uploadKind === 'frame'
                    ? 'Ej. 12º Aniversario V2 Vertical'
                    : 'Ej. Logo Coro Local'
                }
                className="oneui-mini-input"
                aria-label="Nombre visible"
              />
            </div>

            {uploadKind === 'frame' && (
              <div className="oneui-subcard-panel">
                <label className="oneui-admin-check">
                  <input
                    type="checkbox"
                    checked={isDynamic}
                    onChange={(e) => setIsDynamic(e.target.checked)}
                  />
                  <span>Activar texto dinámico de evento y fecha por defecto</span>
                </label>
                <label className="oneui-admin-check">
                  <input
                    type="checkbox"
                    checked={hasBottomEmblem}
                    onChange={(e) => setHasBottomEmblem(e.target.checked)}
                  />
                  <span>Tiene emblema abajo al centro (protege colisión de texto)</span>
                </label>
                {isDynamic && (
                  <div className="oneui-dual-input-box" style={{ marginTop: '0.2rem' }}>
                    <input
                      type="text"
                      value={defaultEventTitle}
                      onChange={(e) => setDefaultEventTitle(e.target.value)}
                      placeholder="Evento inicial opcional (ej. Escuela Dominical)"
                      className="oneui-mini-input"
                    />
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handlePublishNew}
              disabled={isPublishing || !selectedFile || !assetName.trim()}
              className="oneui-primary-action-btn"
            >
              <Cloud size={15} />
              <span>{isPublishing ? 'Publicando a GitHub...' : 'Publicar en catálogo'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Modal secundario: Inspector Visual Grande / Editor de Tarjeta */}
      {inspectedCard && (
        <div
          className="modal-backdrop modal-backdrop-center oneui-catalog-submodal-backdrop"
          onClick={() => !isPublishing && setInspectedCard(null)}
        >
          <div
            className="modal-card modal-card-center oneui-catalog-submodal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div style={{ minWidth: 0 }}>
                <h3 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 800 }}>
                  {inspectedCard.name}
                </h3>
                <span style={{ fontSize: '0.68rem', color: 'var(--oneui-text-secondary)' }}>
                  {inspectedCard.source === 'remote' ? '☁ Recurso en la nube' : '📦 Integrado en APK'}
                  {formatAspectBadge(inspectedCard.uid)
                    ? ` • ${formatAspectBadge(inspectedCard.uid)}`
                    : ''}
                </span>
              </div>
              <button
                type="button"
                className="btn-icon-ghost"
                onClick={() => setInspectedCard(null)}
                disabled={isPublishing}
                aria-label="Cerrar inspector"
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="oneui-presets-section-label">Vista de comprobación</span>
              <div className="oneui-segmented-bar compact">
                <button
                  type="button"
                  onClick={() => setInspectorBackdrop('photo')}
                  className={`oneui-seg-btn ${inspectorBackdrop === 'photo' ? 'active' : ''}`}
                >
                  Sobre foto
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorBackdrop('checker')}
                  className={`oneui-seg-btn ${inspectorBackdrop === 'checker' ? 'active' : ''}`}
                >
                  Transparente
                </button>
              </div>
            </div>

            <div className={`oneui-catalog-inspector-stage ${inspectorBackdrop}`}>
              {inspectorBackdrop === 'photo' && (
                <img
                  src="/promo/hermosa_provincia_santa_cena_real.jpg"
                  alt=""
                  aria-hidden="true"
                  className="oneui-catalog-sample-bg"
                />
              )}
              <img
                src={inspectedCard.imageUrl}
                alt={inspectedCard.name}
                className="oneui-catalog-card-img"
              />
            </div>

            {inspectedCard.source === 'remote' ? (
              tokenStatus.ok ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <div className="oneui-dual-input-box">
                    <Pencil size={12} style={{ color: 'var(--oneui-accent)', flexShrink: 0 }} />
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Nombre visible"
                      className="oneui-mini-input"
                    />
                  </div>

                  {inspectedCard.kind === 'frame' && (
                    <div className="oneui-subcard-panel">
                      <label className="oneui-admin-check">
                        <input
                          type="checkbox"
                          checked={editDynamic}
                          onChange={(e) => setEditDynamic(e.target.checked)}
                        />
                        <span>Texto dinámico encendido por defecto</span>
                      </label>
                      <label className="oneui-admin-check">
                        <input
                          type="checkbox"
                          checked={editEmblem}
                          onChange={(e) => setEditEmblem(e.target.checked)}
                        />
                        <span>Proteger emblema inferior central</span>
                      </label>
                      {editDynamic && (
                        <div className="oneui-dual-input-box" style={{ marginTop: '0.2rem' }}>
                          <input
                            type="text"
                            value={editDefaultEvent}
                            onChange={(e) => setEditDefaultEvent(e.target.value)}
                            placeholder="Evento por defecto"
                            className="oneui-mini-input"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="oneui-export-actions">
                    <button
                      type="button"
                      onClick={handleSaveInspectorMetadata}
                      disabled={isPublishing || !editName.trim()}
                      className="oneui-primary-action-btn"
                    >
                      <span>{isPublishing ? 'Guardando...' : 'Guardar cambios'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => replaceFileInputRef.current?.click()}
                      disabled={isPublishing}
                      className="oneui-secondary-action-btn"
                    >
                      <Upload size={13} />
                      <span>Reemplazar PNG</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setInspectedCard(null);
                    setShowAuthDrawer(true);
                  }}
                  className="oneui-secondary-action-btn"
                >
                  <KeyRound size={13} />
                  <span>Conectar GitHub Token para editar o reemplazar</span>
                </button>
              )
            ) : (
              <span className="oneui-helper-tip">
                Este recurso viene integrado offline en el APK base y no requiere conexión.
              </span>
            )}
          </div>
        </div>
      )}
    </div>,
    document.body
  );
};
