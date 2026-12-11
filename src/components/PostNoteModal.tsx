import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  KeyRound,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  type LearnedPostExample,
  type PostNoteConfig,
  buildOfflinePostNote,
} from '../utils/postNoteModel';
import {
  generatePostNoteWithDeepSeek,
  loadLearnedPostExamples,
  loadPostNoteConfig,
  saveLearnedPostNote,
  savePostNoteConfig,
} from '../services/postNoteService';

interface PostNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultEventTitle: string;
  defaultDateLabel: string;
  onNotify?: (msg: string, isError?: boolean) => void;
}

export const PostNoteModal: React.FC<PostNoteModalProps> = ({
  isOpen,
  onClose,
  defaultEventTitle,
  defaultDateLabel,
  onNotify,
}) => {
  const [config, setConfig] = useState<PostNoteConfig>(() => loadPostNoteConfig());
  const [examples, setExamples] = useState<LearnedPostExample[]>(() => loadLearnedPostExamples());

  const [eventTitle, setEventTitle] = useState(defaultEventTitle || 'Escuela Dominical');
  const [dateLabel, setDateLabel] = useState(defaultDateLabel || '');
  const [contextNote, setContextNote] = useState('');
  const [includeQuote, setIncludeQuote] = useState(false);
  const [quoteText, setQuoteText] = useState('');
  const [quoteAuthor, setQuoteAuthor] = useState(config.defaultQuoteAuthor);
  const [quoteLocation, setQuoteLocation] = useState(config.defaultQuoteLocation);

  const [draftText, setDraftText] = useState('');
  const [variantIndex, setVariantIndex] = useState(0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const loadedConfig = loadPostNoteConfig();
    const loadedExamples = loadLearnedPostExamples();
    setConfig(loadedConfig);
    setExamples(loadedExamples);
    const nextEvent = defaultEventTitle.trim() || 'Escuela Dominical';
    const nextDate = defaultDateLabel.trim();
    setEventTitle(nextEvent);
    setDateLabel(nextDate);
    setQuoteAuthor(loadedConfig.defaultQuoteAuthor);
    setQuoteLocation(loadedConfig.defaultQuoteLocation);
    setErrorMsg(null);
    setCopied(false);
    setDraftText(
      buildOfflinePostNote(
        {
          eventTitle: nextEvent,
          dateLabel: nextDate,
          congregation: loadedConfig.congregation,
          hashtags: loadedConfig.hashtags,
        },
        0
      )
    );
  }, [isOpen, defaultEventTitle, defaultDateLabel]);

  if (!isOpen) return null;

  const currentInput = {
    eventTitle,
    dateLabel,
    congregation: config.congregation,
    contextNote,
    quoteText: includeQuote ? quoteText : '',
    quoteAuthor: includeQuote ? quoteAuthor : '',
    quoteLocation: includeQuote ? quoteLocation : '',
    hashtags: config.hashtags,
  };

  const handleApplyOfflineTemplate = () => {
    const nextVariant = variantIndex + 1;
    setVariantIndex(nextVariant);
    setErrorMsg(null);
    setDraftText(buildOfflinePostNote(currentInput, nextVariant));
  };

  const handleGenerateDeepSeek = async () => {
    setErrorMsg(null);
    setIsGenerating(true);
    try {
      const result = await generatePostNoteWithDeepSeek(config.deepseekApiKey, currentInput, examples);
      setDraftText(result);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo generar con DeepSeek.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyAndLearn = async () => {
    const textToCopy = draftText.trim();
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      const updated = saveLearnedPostNote(eventTitle, textToCopy);
      setExamples(updated);
      setCopied(true);
      onNotify?.('Nota copiada y guardada en tu estilo.');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      onNotify?.('No se pudo copiar al portapapeles.', true);
    }
  };

  const handleSaveConfigField = (patch: Partial<PostNoteConfig>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    savePostNoteConfig(next);
  };

  return createPortal(
    <div
      className="modal-backdrop oneui-catalog-submodal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Redactar nota de publicación"
      onClick={onClose}
    >
      <div className="modal-card oneui-catalog-submodal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ marginBottom: '0.2rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <FileText size={18} style={{ color: 'var(--oneui-accent)' }} />
            <div>
              <h3 style={{ margin: 0, fontSize: '0.96rem' }}>Redactar nota</h3>
              <span style={{ fontSize: '0.67rem', color: 'var(--oneui-text-secondary)' }}>
                {examples.length}{' '}
                {examples.length === 1
                  ? 'ejemplo de tu estilo guardado'
                  : 'ejemplos de tu estilo guardados'}
              </span>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>

        <div className="oneui-postnote-row">
          <input
            type="text"
            value={eventTitle}
            onChange={(e) => setEventTitle(e.target.value)}
            placeholder="Evento (ej. Escuela Dominical)"
            className="oneui-mini-input"
            aria-label="Evento"
          />
          <input
            type="text"
            value={dateLabel}
            onChange={(e) => setDateLabel(e.target.value)}
            placeholder="Fecha (ej. Domingo 20 de Septiembre 2026)"
            className="oneui-mini-input"
            aria-label="Fecha"
          />
        </div>

        <input
          type="text"
          value={contextNote}
          onChange={(e) => setContextNote(e.target.value)}
          placeholder="Detalle del servicio (ej. recordación de Carta Apostólica)"
          className="oneui-mini-input"
          aria-label="Detalle del servicio"
        />

        <label className="oneui-admin-check">
          <input
            type="checkbox"
            checked={includeQuote}
            onChange={(e) => setIncludeQuote(e.target.checked)}
          />
          <span>Incluir cita o frase textual</span>
        </label>

        {includeQuote && (
          <div className="oneui-postnote-quote-box">
            <textarea
              rows={2}
              value={quoteText}
              onChange={(e) => setQuoteText(e.target.value)}
              placeholder="Pega aquí la cita textual..."
              className="oneui-postnote-textarea"
            />
            <div className="oneui-postnote-row">
              <input
                type="text"
                value={quoteAuthor}
                onChange={(e) => setQuoteAuthor(e.target.value)}
                placeholder="Autor"
                className="oneui-mini-input"
              />
              <input
                type="text"
                value={quoteLocation}
                onChange={(e) => setQuoteLocation(e.target.value)}
                placeholder="Lugar"
                className="oneui-mini-input"
              />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleApplyOfflineTemplate}
            className="oneui-chip-btn"
            style={{ flex: 1, justifyContent: 'center' }}
          >
            <RefreshCw size={12} />
            <span>Plantilla rápida</span>
          </button>
          <button
            type="button"
            onClick={handleGenerateDeepSeek}
            disabled={isGenerating}
            className="oneui-chip-btn active"
            style={{ flex: 1, justifyContent: 'center' }}
          >
            <Sparkles size={12} className={isGenerating ? 'spin' : ''} />
            <span>{isGenerating ? 'Redactando...' : 'Generar con DeepSeek'}</span>
          </button>
        </div>

        {errorMsg && (
          <div className="oneui-admin-banner error" role="alert">
            <span>{errorMsg}</span>
          </div>
        )}

        <textarea
          rows={9}
          value={draftText}
          onChange={(e) => setDraftText(e.target.value)}
          className="oneui-postnote-textarea main"
          aria-label="Texto de la publicación"
        />

        <button
          type="button"
          onClick={handleCopyAndLearn}
          className="btn-primary"
          style={{ width: '100%', justifyContent: 'center', gap: '0.4rem' }}
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
          <span>{copied ? 'Copiado y aprendido' : 'Copiar publicación'}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowSettings((prev) => !prev)}
          className="oneui-postnote-settings-toggle"
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <KeyRound size={12} />
            Ajustes de estilo y DeepSeek
          </span>
          {showSettings ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>

        {showSettings && (
          <div className="oneui-postnote-settings-box">
            <input
              type="text"
              value={config.congregation}
              onChange={(e) => handleSaveConfigField({ congregation: e.target.value })}
              placeholder="Congregación"
              className="oneui-mini-input"
              aria-label="Congregación"
            />
            <input
              type="text"
              value={config.hashtags}
              onChange={(e) => handleSaveConfigField({ hashtags: e.target.value })}
              placeholder="Hashtags"
              className="oneui-mini-input"
              aria-label="Hashtags"
            />
            <input
              type="password"
              value={config.deepseekApiKey}
              onChange={(e) => handleSaveConfigField({ deepseekApiKey: e.target.value })}
              placeholder="DeepSeek API Key (sk-...)"
              className="oneui-mini-input"
              aria-label="DeepSeek API Key"
            />
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
