import React, { useEffect, useRef, useState } from 'react';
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
  Check,
  ExternalLink,
} from 'lucide-react';
import { GITHUB_REPO, REMOTE_CATALOG_BASE_URL } from '../version';
import {
  deleteCatalogResource,
  fetchRemoteCatalogForAdmin,
  getRemoteCatalogMeta,
  getSavedGitHubAdminToken,
  publishCatalogResource,
  saveGitHubAdminToken,
  syncRemoteCatalog,
  updateCatalogResourceEntry,
  verifyGitHubAdminToken,
} from '../services/remoteCatalogService';
import type {
  RemoteCatalogFrameEntry,
  RemoteCatalogLogoEntry,
  RemoteCatalogManifest,
} from '../utils/remoteCatalogModel';

interface CatalogAdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNotify?: (msg: string, isError?: boolean) => void;
}

export const CatalogAdminModal: React.FC<CatalogAdminModalProps> = ({
  isOpen,
  onClose,
  onNotify,
}) => {
  const [tokenInput, setTokenInput] = useState(() => getSavedGitHubAdminToken());
  const [showToken, setShowToken] = useState(false);
  const [tokenStatus, setTokenStatus] = useState<{
    checked: boolean;
    ok: boolean;
    msg?: string;
  }>({ checked: false, ok: false });

  const [manifest, setManifest] = useState<RemoteCatalogManifest | null>(null);
  const [isLoadingManifest, setIsLoadingManifest] = useState(false);
  const [isSyncingApp, setIsSyncingApp] = useState(false);

  // Formulario de subida
  const [uploadKind, setUploadKind] = useState<'frame' | 'logo'>('frame');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [assetName, setAssetName] = useState('');
  const [isDynamic, setIsDynamic] = useState(false);
  const [hasBottomEmblem, setHasBottomEmblem] = useState(false);
  const [defaultEventTitle, setDefaultEventTitle] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);

  // Edición o confirmación de borrado inline
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [editingDynamic, setEditingDynamic] = useState(false);
  const [editingEmblem, setEditingEmblem] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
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

  if (!isOpen) return null;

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
      await loadManifest(trimmed);
    }
  };

  const handleForgetToken = () => {
    saveGitHubAdminToken('');
    setTokenInput('');
    setTokenStatus({ checked: false, ok: false });
    setStatusMessage({ text: 'Token eliminado de este dispositivo.' });
  };

  const handleSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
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

  const handlePublish = async () => {
    const token = tokenInput.trim();
    if (!token) {
      setStatusMessage({ text: 'Conecta primero tu GitHub Token para publicar.', isError: true });
      return;
    }
    if (!selectedFile) {
      setStatusMessage({ text: 'Selecciona un archivo PNG/WebP primero.', isError: true });
      return;
    }
    if (!assetName.trim()) {
      setStatusMessage({ text: 'Escribe un nombre visible para el recurso.', isError: true });
      return;
    }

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

      const syncRes = await syncRemoteCatalog();
      const msg = syncRes.ok
        ? 'Recurso publicado y sincronizado en la app.'
        : 'Recurso publicado en GitHub. Toca Sincronizar en unos segundos.';
      setStatusMessage({ text: msg });
      onNotify?.(msg);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Error publicando recurso';
      setStatusMessage({ text: errMsg, isError: true });
      onNotify?.(errMsg, true);
    } finally {
      setIsPublishing(false);
    }
  };

  const startEditItem = (kind: 'frame' | 'logo', item: RemoteCatalogFrameEntry | RemoteCatalogLogoEntry) => {
    setEditingKey(`${kind}:${item.id}`);
    setEditingName(item.name);
    if (kind === 'frame') {
      const f = item as RemoteCatalogFrameEntry;
      setEditingDynamic(Boolean(f.isDynamic));
      setEditingEmblem(Boolean(f.hasBottomEmblem));
    }
  };

  const commitEditItem = async (kind: 'frame' | 'logo', id: string) => {
    const token = tokenInput.trim();
    if (!token) return;
    setIsLoadingManifest(true);
    try {
      const updated = await updateCatalogResourceEntry({
        token,
        kind,
        id,
        name: editingName,
        isDynamic: kind === 'frame' ? editingDynamic : undefined,
        hasBottomEmblem: kind === 'frame' ? editingEmblem : undefined,
      });
      setManifest(updated);
      setEditingKey(null);
      await syncRemoteCatalog();
      setStatusMessage({ text: 'Metadatos actualizados.' });
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'No se pudo actualizar',
        isError: true,
      });
    } finally {
      setIsLoadingManifest(false);
    }
  };

  const handleDeleteItem = async (kind: 'frame' | 'logo', id: string) => {
    const token = tokenInput.trim();
    if (!token) return;
    setIsLoadingManifest(true);
    try {
      const updated = await deleteCatalogResource({ token, kind, id });
      setManifest(updated);
      setConfirmDeleteKey(null);
      await syncRemoteCatalog();
      const msg = 'Recurso eliminado del catálogo remoto.';
      setStatusMessage({ text: msg });
      onNotify?.(msg);
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'Error eliminando recurso',
        isError: true,
      });
    } finally {
      setIsLoadingManifest(false);
    }
  };

  const handleSyncNow = async () => {
    setIsSyncingApp(true);
    setStatusMessage(null);
    try {
      const res = await syncRemoteCatalog();
      if (res.ok) {
        const msg = `Catálogo v${res.catalogVersion} sincronizado (${res.totalRemoteFrames} marcos, ${res.totalRemoteLogos} logos).`;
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

  return (
    <div
      className="modal-backdrop modal-backdrop-center"
      onClick={() => !isPublishing && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label="Administrador de catálogo remoto"
    >
      <div
        className="modal-card modal-card-center oneui-catalog-admin-card"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/webp,image/svg+xml"
          onChange={handleSelectFile}
          style={{ display: 'none' }}
        />

        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Cloud size={18} style={{ color: 'var(--oneui-accent)' }} />
            <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800 }}>
              Catálogo Remoto de Marcos y Logos
            </h3>
          </div>
          <button
            type="button"
            className="btn-icon-ghost"
            onClick={onClose}
            aria-label="Cerrar administrador"
            disabled={isPublishing}
          >
            <X size={18} />
          </button>
        </div>

        <div className="oneui-admin-scroll-body">
          {/* Estado y sincronización local */}
          <div className="oneui-subcard-panel">
            <div className="oneui-subcard-header">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.1rem' }}>
                <span className="oneui-presets-section-label">Estado en este dispositivo</span>
                <span style={{ fontSize: '0.7rem', color: 'var(--oneui-text-secondary)' }}>
                  {localMeta
                    ? `Catálogo v${localMeta.catalogVersion} • ${localMeta.framesCount} marcos, ${localMeta.logosCount} logos`
                    : 'Aún no sincronizado desde la nube'}
                </span>
              </div>
              <button
                type="button"
                onClick={handleSyncNow}
                disabled={isSyncingApp}
                className="oneui-chip-btn active"
              >
                <RefreshCw size={11} className={isSyncingApp ? 'spin' : ''} />
                <span>{isSyncingApp ? 'Sincronizando...' : 'Sincronizar ahora'}</span>
              </button>
            </div>
          </div>

          {statusMessage && (
            <div
              className={`oneui-admin-banner ${statusMessage.isError ? 'error' : 'success'}`}
              role="status"
            >
              {statusMessage.isError ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {/* Conexión GitHub PAT */}
          <div className="oneui-subcard-panel">
            <div className="oneui-subcard-header">
              <span className="oneui-presets-section-label">
                <KeyRound size={11} style={{ display: 'inline', marginRight: 4 }} />
                Acceso Administrador (GitHub Token)
              </span>
              <a
                href={`https://github.com/settings/personal-access-tokens/new`}
                target="_blank"
                rel="noreferrer"
                className="oneui-admin-link"
              >
                <span>Crear token</span>
                <ExternalLink size={10} />
              </a>
            </div>

            <div className="oneui-admin-token-row">
              <div className="oneui-dual-input-box" style={{ flex: 1 }}>
                <input
                  type={showToken ? 'text' : 'password'}
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="github_pat_..."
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
                <button
                  type="button"
                  onClick={handleForgetToken}
                  className="oneui-chip-btn"
                  title="Olvidar token guardado"
                >
                  Salir
                </button>
              )}
            </div>

            {tokenStatus.checked && (
              <span
                style={{
                  fontSize: '0.68rem',
                  color: tokenStatus.ok ? '#10b981' : '#ef4444',
                  fontWeight: 600,
                }}
              >
                {tokenStatus.msg}
              </span>
            )}
            {!tokenStatus.ok && (
              <span className="oneui-helper-tip" style={{ textAlign: 'left', padding: 0 }}>
                Genera un Fine-grained Token para <strong>{GITHUB_REPO}</strong> con permiso{' '}
                <strong>Contents: Read and write</strong>. No vuelve a compilar APK al subir marcos.
              </span>
            )}
          </div>

          {/* Formulario de publicación directa */}
          {tokenStatus.ok && (
            <div className="oneui-subcard-panel">
              <div className="oneui-subcard-header">
                <span className="oneui-presets-section-label">Publicar nuevo recurso</span>
                <div className="oneui-segmented-bar compact">
                  <button
                    type="button"
                    onClick={() => setUploadKind('frame')}
                    className={`oneui-seg-btn ${uploadKind === 'frame' ? 'active' : ''}`}
                  >
                    <ImageIcon size={11} />
                    <span>Marco</span>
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

              <div className="oneui-admin-upload-grid">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="oneui-admin-dropzone"
                >
                  {previewUrl ? (
                    <img src={previewUrl} alt="Vista previa" className="oneui-admin-preview-img" />
                  ) : (
                    <>
                      <Plus size={18} />
                      <span>Elegir PNG</span>
                    </>
                  )}
                </button>

                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  <div className="oneui-dual-input-box">
                    <input
                      type="text"
                      value={assetName}
                      onChange={(e) => setAssetName(e.target.value)}
                      placeholder={uploadKind === 'frame' ? 'Ej. 12º Aniversario V2 Vertical' : 'Ej. Logo Coro Local'}
                      className="oneui-mini-input"
                      aria-label="Nombre del recurso"
                    />
                  </div>

                  {uploadKind === 'frame' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                      <label className="oneui-admin-check">
                        <input
                          type="checkbox"
                          checked={isDynamic}
                          onChange={(e) => setIsDynamic(e.target.checked)}
                        />
                        <span>Texto dinámico (Evento y fecha por defecto)</span>
                      </label>
                      <label className="oneui-admin-check">
                        <input
                          type="checkbox"
                          checked={hasBottomEmblem}
                          onChange={(e) => setHasBottomEmblem(e.target.checked)}
                        />
                        <span>Tiene emblema inferior central (protege texto)</span>
                      </label>
                      {isDynamic && (
                        <div className="oneui-dual-input-box">
                          <input
                            type="text"
                            value={defaultEventTitle}
                            onChange={(e) => setDefaultEventTitle(e.target.value)}
                            placeholder="Evento por defecto (opcional)"
                            className="oneui-mini-input"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handlePublish}
                    disabled={isPublishing || !selectedFile || !assetName.trim()}
                    className="oneui-chip-btn active"
                    style={{ alignSelf: 'flex-start', paddingInline: '0.9rem' }}
                  >
                    <Cloud size={12} />
                    <span>{isPublishing ? 'Publicando...' : 'Publicar en catálogo'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Lista de marcos y logos remotos publicados */}
          <div className="oneui-subcard-panel">
            <div className="oneui-subcard-header">
              <span className="oneui-presets-section-label">
                Recursos publicados en la nube ({(manifest?.frames.length || 0) + (manifest?.logos.length || 0)})
              </span>
              {isLoadingManifest && (
                <span style={{ fontSize: '0.68rem', color: 'var(--oneui-text-secondary)' }}>
                  Cargando...
                </span>
              )}
            </div>

            {(!manifest || (manifest.frames.length === 0 && manifest.logos.length === 0)) ? (
              <span className="oneui-helper-tip" style={{ textAlign: 'left', padding: '0.25rem 0' }}>
                Aún no hay marcos ni logos adicionales en <code>catalog/catalog.json</code>. Los marcos integrados base siguen incluidos offline en la app.
              </span>
            ) : (
              <div className="oneui-admin-items-list">
                {manifest.frames.map((item) => {
                  const key = `frame:${item.id}`;
                  const isEditing = editingKey === key;
                  const isConfirmingDel = confirmDeleteKey === key;
                  return (
                    <div key={key} className="oneui-admin-item-row">
                      <img
                        src={`${REMOTE_CATALOG_BASE_URL}/frames/${encodeURIComponent(item.file)}`}
                        alt={item.name}
                        className="oneui-admin-item-thumb"
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        {isEditing ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            <input
                              type="text"
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              className="oneui-mini-input"
                              style={{ borderBottom: '1px solid var(--oneui-accent)' }}
                            />
                            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                              <label className="oneui-admin-check">
                                <input
                                  type="checkbox"
                                  checked={editingDynamic}
                                  onChange={(e) => setEditingDynamic(e.target.checked)}
                                />
                                <span>Texto auto</span>
                              </label>
                              <label className="oneui-admin-check">
                                <input
                                  type="checkbox"
                                  checked={editingEmblem}
                                  onChange={(e) => setEditingEmblem(e.target.checked)}
                                />
                                <span>Emblema centro</span>
                              </label>
                            </div>
                          </div>
                        ) : (
                          <>
                            <strong style={{ display: 'block', fontSize: '0.75rem' }}>{item.name}</strong>
                            <span style={{ fontSize: '0.65rem', color: 'var(--oneui-text-secondary)' }}>
                              Marco • {item.isDynamic ? 'Texto ON' : 'Texto OFF'}
                              {item.hasBottomEmblem ? ' • Emblema protegido' : ''}
                            </span>
                          </>
                        )}
                      </div>
                      {tokenStatus.ok && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                          {isEditing ? (
                            <button
                              type="button"
                              onClick={() => commitEditItem('frame', item.id)}
                              className="oneui-mini-action-btn primary"
                              aria-label="Guardar edición"
                            >
                              <Check size={12} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startEditItem('frame', item)}
                              className="oneui-mini-action-btn"
                              aria-label="Editar marco remoto"
                            >
                              <Pencil size={12} />
                            </button>
                          )}
                          {isConfirmingDel ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteItem('frame', item.id)}
                              className="oneui-chip-btn"
                              style={{ background: '#ef4444', color: '#fff', borderColor: '#ef4444' }}
                            >
                              Confirmar
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(key)}
                              className="oneui-mini-action-btn"
                              style={{ color: '#ef4444' }}
                              aria-label="Eliminar marco remoto"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {manifest.logos.map((item) => {
                  const key = `logo:${item.id}`;
                  const isEditing = editingKey === key;
                  const isConfirmingDel = confirmDeleteKey === key;
                  return (
                    <div key={key} className="oneui-admin-item-row">
                      <img
                        src={`${REMOTE_CATALOG_BASE_URL}/logos/${encodeURIComponent(item.file)}`}
                        alt={item.name}
                        className="oneui-admin-item-thumb"
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        {isEditing ? (
                          <input
                            type="text"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            className="oneui-mini-input"
                            style={{ borderBottom: '1px solid var(--oneui-accent)' }}
                          />
                        ) : (
                          <>
                            <strong style={{ display: 'block', fontSize: '0.75rem' }}>{item.name}</strong>
                            <span style={{ fontSize: '0.65rem', color: 'var(--oneui-text-secondary)' }}>
                              Logo remoto
                            </span>
                          </>
                        )}
                      </div>
                      {tokenStatus.ok && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                          {isEditing ? (
                            <button
                              type="button"
                              onClick={() => commitEditItem('logo', item.id)}
                              className="oneui-mini-action-btn primary"
                              aria-label="Guardar edición"
                            >
                              <Check size={12} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startEditItem('logo', item)}
                              className="oneui-mini-action-btn"
                              aria-label="Editar logo remoto"
                            >
                              <Pencil size={12} />
                            </button>
                          )}
                          {isConfirmingDel ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteItem('logo', item.id)}
                              className="oneui-chip-btn"
                              style={{ background: '#ef4444', color: '#fff', borderColor: '#ef4444' }}
                            >
                              Confirmar
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(key)}
                              className="oneui-mini-action-btn"
                              style={{ color: '#ef4444' }}
                              aria-label="Eliminar logo remoto"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
