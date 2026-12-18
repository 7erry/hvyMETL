import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { useAccess } from '../auth/HostedAuthProvider';
import { fetchBuiltinExamples, type BuiltinExampleSummary } from '../api';
import { useT } from '../i18n/LocaleContext';
import { sidebarWidthForSchemaImportTextarea } from '../schemaImportSidebarSync';
import { detectDialect, DIALECT_DETECT_MIN_CONFIDENCE } from '../schema/detectDialect';
import { isMongoDocumentDialect, isSupportedDialect } from '../../../src/dialects.ts';
import { validateMongoJsonPaste } from '../../../src/utilities/mongoJsonValidate.ts';
import type { Dialect } from '../types';
import { ExampleGallery } from './ExampleGallery';
import { LiveMongoImportForm } from './LiveMongoImportForm';

const DIALECT_DETECT_DEBOUNCE_MS = 280;

type SchemaImportPanelProps = {
  dialects: Dialect[];
  dialect: string;
  ddl: string;
  apiConnected: boolean;
  onDialectChange: (dialect: string) => void;
  onDdlChange: (ddl: string) => void;
  onImportQuery: () => void;
  onAddQuery: () => void;
  onImportLive: (uri: string, database: string, platform: string) => void | Promise<string | void>;
  /** Repeated inside the live-import form because a modal covers the page status line. */
  status?: string;
  agentReady?: boolean;
  agentWaiting?: boolean;
  requireAgent?: boolean;
  onSchemaFiles: (files: File[]) => void;
  onImportBuiltinExample?: (exampleId: string) => void | Promise<void>;
  /** When the DDL textarea is resized wider than the sidebar, expand the split pane. */
  onRequestSidebarWidth?: (widthPx: number) => void;
  compact?: boolean;
  framed?: boolean;
};

export function SchemaImportPanel({
  dialects: _dialects,
  dialect,
  ddl,
  apiConnected,
  onDialectChange,
  onDdlChange,
  onImportQuery,
  onAddQuery,
  onImportLive,
  status,
  agentReady = false,
  agentWaiting = false,
  requireAgent = true,
  onSchemaFiles,
  onImportBuiltinExample,
  onRequestSidebarWidth,
  compact = false,
  framed = true,
}: SchemaImportPanelProps) {
  const t = useT();
  const access = useAccess();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const sidebarSyncRafRef = useRef<number | null>(null);
  const dragDepthRef = useRef(0);
  const [autoDetectedLabel, setAutoDetectedLabel] = useState<string | null>(null);
  const detectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const runDialectDetection = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) {
        setAutoDetectedLabel(null);
        return;
      }

      const result = detectDialect(text);
      if (!isSupportedDialect(result.dialectId)) return;

      const highConfidence =
        result.autoDetected && result.confidence >= DIALECT_DETECT_MIN_CONFIDENCE;
      setAutoDetectedLabel(highConfidence ? result.label : null);

      if (result.dialectId !== dialect) {
        onDialectChange(result.dialectId);
      }
    },
    [dialect, onDialectChange],
  );

  const scheduleDialectDetection = useCallback(
    (text: string) => {
      if (detectTimerRef.current) clearTimeout(detectTimerRef.current);
      detectTimerRef.current = setTimeout(() => {
        detectTimerRef.current = null;
        runDialectDetection(text);
      }, DIALECT_DETECT_DEBOUNCE_MS);
    },
    [runDialectDetection],
  );

  useEffect(
    () => () => {
      if (detectTimerRef.current) clearTimeout(detectTimerRef.current);
    },
    [],
  );

  const handleDdlChange = useCallback(
    (value: string) => {
      onDdlChange(value);
      if (!value.trim()) {
        setAutoDetectedLabel(null);
        return;
      }
      scheduleDialectDetection(value);
    },
    [onDdlChange, scheduleDialectDetection],
  );

  const [builtinExamples, setBuiltinExamples] = useState<BuiltinExampleSummary[]>([]);
  const [selectedExampleId, setSelectedExampleId] = useState('');
  const [loadingExamples, setLoadingExamples] = useState(false);
  const [loadingExample, setLoadingExample] = useState(false);
  const [importMode, setImportMode] = useState<'example' | 'schema' | 'live'>('schema');
  const [dragOver, setDragOver] = useState(false);

  const takeDroppedFiles = useCallback(
    (list: FileList | null | undefined) => {
      const files = list ? Array.from(list) : [];
      if (files.length === 0) return;
      onSchemaFiles(files);
    },
    [onSchemaFiles],
  );

  const onSchemaDragEnter = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current += 1;
    setDragOver(true);
  }, []);

  const onSchemaDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
  }, []);

  const onSchemaDragLeave = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragOver(false);
  }, []);

  const onSchemaDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      dragDepthRef.current = 0;
      setDragOver(false);
      takeDroppedFiles(event.dataTransfer.files);
    },
    [takeDroppedFiles],
  );

  useEffect(() => {
    if (!apiConnected || !onImportBuiltinExample) {
      setBuiltinExamples([]);
      setSelectedExampleId('');
      return;
    }

    let cancelled = false;
    setLoadingExamples(true);
    void fetchBuiltinExamples()
      .then(({ examples }) => {
        if (!cancelled) setBuiltinExamples(examples);
      })
      .catch(() => {
        if (!cancelled) setBuiltinExamples([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingExamples(false);
      });

    return () => {
      cancelled = true;
    };
  }, [apiConnected, onImportBuiltinExample]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea || !onRequestSidebarWidth) return;

    const syncSidebarWidth = () => {
      if (sidebarSyncRafRef.current !== null) {
        cancelAnimationFrame(sidebarSyncRafRef.current);
      }
      sidebarSyncRafRef.current = requestAnimationFrame(() => {
        sidebarSyncRafRef.current = null;
        const needed = sidebarWidthForSchemaImportTextarea(textarea);
        if (needed === null) return;
        const sidebar = textarea.closest('.workspace-sidebar');
        if (!(sidebar instanceof HTMLElement)) return;
        const currentWidth = sidebar.getBoundingClientRect().width;
        if (needed > currentWidth + 2) {
          onRequestSidebarWidth(needed);
        }
      });
    };

    const observer = new ResizeObserver(syncSidebarWidth);
    observer.observe(textarea);
    return () => {
      observer.disconnect();
      if (sidebarSyncRafRef.current !== null) {
        cancelAnimationFrame(sidebarSyncRafRef.current);
      }
    };
  }, [onRequestSidebarWidth]);


  const mongoJsonError = isMongoDocumentDialect(dialect) ? validateMongoJsonPaste(ddl) : null;

  const content = (
    <>
      {!apiConnected ? (
        <p className="schema-import-panel__warn">
          {access.enabled ? (
            <>
              API not reachable. Confirm you are signed in and the hvyMETL server at{' '}
              <code>{window.location.origin}</code> is running with matching Auth0 API settings.
            </>
          ) : access.serverAuthRequired ? (
            <>API not reachable. Sign in is required — reload after Auth0 web env vars are configured.</>
          ) : (
            <>
              API not reachable. From the repo root run <code>npm run dev:ui</code> and open{' '}
              <code>http://localhost:3847</code> (not the Vite port alone unless the API is running).
            </>
          )}
        </p>
      ) : null}

      <div className="schema-import-tabs" role="tablist" aria-label="Schema source">
        <button
          type="button"
          role="tab"
          id="schema-import-tab-example"
          aria-selected={importMode === 'example'}
          aria-controls="schema-import-panel-example"
          className={importMode === 'example' ? 'active' : ''}
          onClick={() => setImportMode('example')}
        >
          {t('schema.tabExample')}
        </button>
        <button
          type="button"
          role="tab"
          id="schema-import-tab-schema"
          aria-selected={importMode === 'schema'}
          aria-controls="schema-import-panel-schema"
          className={importMode === 'schema' ? 'active' : ''}
          onClick={() => setImportMode('schema')}
        >
          {t('schema.tabUpload')}
        </button>
        <button
          type="button"
          role="tab"
          id="schema-import-tab-live"
          aria-selected={importMode === 'live'}
          aria-controls="schema-import-panel-live"
          className={importMode === 'live' ? 'active' : ''}
          onClick={() => setImportMode('live')}
        >
          {t('schema.tabLive')}
        </button>
      </div>

      {importMode === 'example' ? (
        <div
          id="schema-import-panel-example"
          role="tabpanel"
          aria-labelledby="schema-import-tab-example"
          className="schema-import-panel__examples"
        >
          {onImportBuiltinExample ? (
            <>
              <p className="schema-import-panel__label">{t('schema.sampleFooter')}</p>
              <ExampleGallery
                examples={builtinExamples}
                loading={loadingExamples}
                loadingExample={loadingExample}
                disabled={!apiConnected}
                onSelect={async (exampleId) => {
                  setSelectedExampleId(exampleId);
                  setLoadingExample(true);
                  try {
                    await onImportBuiltinExample(exampleId);
                  } finally {
                    setLoadingExample(false);
                  }
                }}
              />
            </>
          ) : null}
        </div>
      ) : null}

      {importMode === 'schema' ? (
        <div
          id="schema-import-panel-schema"
          role="tabpanel"
          aria-labelledby="schema-import-tab-schema"
          className={`schema-import-panel__dropzone${dragOver ? ' schema-import-panel__dropzone--active' : ''}`}
          onDragEnter={onSchemaDragEnter}
          onDragOver={onSchemaDragOver}
          onDragLeave={onSchemaDragLeave}
          onDrop={onSchemaDrop}
        >
          <div className="schema-import-panel__editor-bar">
            <button
              type="button"
              className="secondary"
              onClick={() => fileInputRef.current?.click()}
              disabled={!apiConnected}
            >
              Upload file
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".sql,.ddl,.txt,.json,.ndjson,.yaml,.yml,.csv,.db,.sqlite,.sqlite3,.png,.jpg,.jpeg,.webp,.gif"
              className="schema-import-panel__file-input"
              onChange={(e) => {
                takeDroppedFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <span className="schema-import-panel__formats" aria-hidden="true">
              <span>DDL</span>
              <span>JSON</span>
              <span>CSV</span>
              <span>SQLite</span>
              <span>Image</span>
            </span>
          </div>
          {dragOver || autoDetectedLabel ? (
            <p className="schema-import-panel__hint" aria-live="polite">
              {dragOver ? t('schema.dropHint') : `${t('schema.detected')}: ${autoDetectedLabel}.`}
            </p>
          ) : null}
          <textarea
            ref={textareaRef}
            value={ddl}
            onChange={(e) => handleDdlChange(e.target.value)}
            onPaste={() => {
              requestAnimationFrame(() => {
                const value = textareaRef.current?.value ?? ddl;
                runDialectDetection(value);
              });
            }}
            placeholder={t('schema.pastePlaceholder')}
            rows={compact ? 6 : 8}
            className={`schema-import-panel__textarea${dragOver ? ' schema-import-panel__textarea--drop' : ''}`}
          />
          {mongoJsonError ? <p className="schema-import-panel__warn">{mongoJsonError}</p> : null}
          {status &&
          (status.startsWith('Reading schema from ') || status.startsWith('Image schema import failed')) ? (
            <p className="schema-import-panel__warn" role="status">
              {status}
            </p>
          ) : null}
          <div className="button-row schema-import-panel__actions">
            <div className="schema-import-panel__split">
              <button type="button" className="secondary" onClick={onAddQuery} disabled={!apiConnected}>
                {t('schema.add')}
              </button>
              <button type="button" className="primary" onClick={onImportQuery} disabled={!apiConnected}>
                {t('schema.importButton')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {importMode === 'live' ? (
        <div id="schema-import-panel-live" role="tabpanel" aria-labelledby="schema-import-tab-live">
          <LiveMongoImportForm
            disabled={!apiConnected}
            status={status}
            agentReady={agentReady}
            agentWaiting={agentWaiting}
            requireAgent={requireAgent}
            onImport={onImportLive}
          />
          {onImportBuiltinExample ? (
            <button
              type="button"
              className="tertiary schema-import-panel__sample-link"
              onClick={() => setImportMode('example')}
            >
              {t('schema.sampleFooterLive')}
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );

  if (!framed) {
    return <div className={`schema-import-panel${compact ? ' schema-import-panel--compact' : ''}`}>{content}</div>;
  }

  return (
    <div className={`panel schema-import-panel${compact ? ' schema-import-panel--compact' : ''}`}>
      <h3>{t('schema.title')}</h3>
      {content}
    </div>
  );
}
