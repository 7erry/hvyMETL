import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { MongoLogo } from './components/MongoLogo';
import { MigrationArtifactsView } from './components/MigrationArtifactsView';
import { SchemaCanvas, deleteTableFromModel } from './components/SchemaCanvas';
import { SchemaCanvasWithCopilot } from './components/SchemaCanvasWithCopilot';
import { WorkspaceCanvasShell } from './components/WorkspaceCanvasShell';
import { CopilotHotkeys } from './components/CopilotHotkeys';
import { CopilotProvider, useCopilot } from './copilot/CopilotContext';
import { SizingAssistantStudioBridge } from './sizing/SizingAssistantStudioBridge';
import { mergeSizingAtlasHints } from './sizing/extractAtlasSizingHints';
import type { AgentToolMutation } from './copilot/agentTools';
import type { CopilotWorkflowHandlers } from './copilot/workflowTools';
import { buildPipelineVerifyNextStep } from './copilot/workflowTools';
import { enrichDesignReportMarkdown } from './copilot/enrichDesignReportMarkdown';
import { suggestPipelineSelfHeal } from './copilot/selfHeal';
import { MongoSchemaCanvas } from './components/MongoSchemaCanvas';
import { TableDetails } from './components/TableDetails';
import { CollectionDetails } from './components/CollectionDetails';
import { StudioErrorBoundary } from './components/StudioErrorBoundary';
import { TransformationSummaryPanel } from './components/TransformationSummaryPanel';
import { PipelineHistoryPanel } from './components/PipelineHistoryPanel';
import { MigrationWorkflowBar } from './components/MigrationWorkflowBar';
import { DiagramViewSelector } from './components/DiagramViewSelector';
import { DiagramDualCanvasLayout } from './components/DiagramDualCanvasLayout';
import { ChangelogView } from './components/ChangelogView';
import { isDualDiagramView, reconcileDiagramViewWithSchemaPhase } from './diagramViewMode';
import type { SchemaPhase } from './components/SchemaPhaseToggle';
import { ResizableSplit } from './components/ResizableSplit';
import { PipelinePanel } from './components/PipelinePanel';
import { CustomTelemetryModal } from './components/CustomTelemetryModal';
import { ManagerView } from './components/ManagerView';
import { SchemaImportPanel } from './components/SchemaImportPanel';
import { isLiveAgentPlatform, liveAgentOneLiner } from './components/LiveMongoImportForm';
import { SchemaImportModal } from './components/SchemaImportModal';
import { DiagramStatusFooter } from './components/DiagramStatusFooter';
import { FooterDiagramLegend } from './components/FooterDiagramLegend';
import { CollapsiblePanel } from './components/CollapsiblePanel';
import { ManagerCostPanel } from './components/ManagerCostPanel';
import { HighAvailabilityPanel } from './components/HighAvailabilityPanel';
import { HaAssistantProvider } from './ha/HaAssistantContext';
import { mergeAtlasHaIntoArtifacts } from './ha/attachAtlasHaArtifacts';
import { haClusterInputsWithDefaults } from './ha/defaultHaClusterInputs';
import { computeManagerCostProjection } from './managerCostEstimate';
import { edgesForPlan } from './migrationPlanDisplay';
import { JsonCrackCollectionModal } from './components/JsonCrackCollectionModal';
import { mergeMeasuredModelStats } from './mergeMeasuredModelStats';
import { CardinalityOverridesPanel } from './components/CardinalityOverridesPanel';
import { TimeSeriesOverridesPanel } from './components/TimeSeriesOverridesPanel';
import { AuthGate } from './components/AuthGate';
import { FALLBACK_DIALECTS } from './dialectConstants';
import { getDialectLabel, inferSchemaDialect } from '../../src/dialects.ts';
import { mergeStructuralModels } from '../../src/utilities/mergeSchemaImport.ts';
import { csvFilesToCreateTableDdl } from '../../src/utilities/csvToDdl.js';
import { AppNavRail, type AppNavId } from './components/AppNavRail';
import { AggregationBuilderView } from './components/AggregationBuilderView';
import { VisualQueryView } from './components/VisualQueryView';
import { MongoShellView } from './components/MongoShellView';
import { SchemaCreatorView } from './components/SchemaCreatorView';
import { useAccess } from './auth/HostedAuthProvider';
import { useT } from './i18n/LocaleContext';
import { profileRequestBody, resolveCustomTelemetryInitial } from './customProfileShared';
import { emptyModelTokenUsage, mergeModelTokenUsage } from './modelUsage';
import {
  applyCardinalityOverrides,
  pruneCardinalityOverrides,
  pruneEmbedDirectionOverrides,
  pruneForceEmbedOverrides,
} from './cardinalityOverrides';
import { isDynamoMigrationPlanStale } from '../../src/utilities/dynamoPlanStale.js';
import { pruneTimeSeriesOverrides, type TimeSeriesOverrides } from './timeSeriesOverrides';
import {
  downloadJson,
  downloadText,
  checkApiHealth,
  exportMigration,
  exportPrompts,
  fetchDialects,
  fetchProfiles,
  importDdl,
  importBuiltinExample,
  createLiveAgentSession,
  importLiveMongo,
  studioIsHosted,
  waitForLiveAgentExtract,
  waitForLiveAgentResult,
  type LiveAgentResult,
  importSqlite,
  importSchemaImage,
  runDesign,
  runDesignWithCsv,
  explainDesignTransformation,
  type DesignMeta,
  type DiagramExport,
  type MongoDiagramExport,
  type PipelineRunResult,
  inferProfile,
  fetchWorkspace,
  saveWorkspace,
  describeApiError,
  openSwaggerUi,
} from './api';
import {
  defaultSessionState,
  loadSessionState,
  saveSessionState,
  type MigrationArtifacts,
  type SessionState,
} from './sessionState';
import type { DiagramViewMode } from './diagramViewMode';
import { mergeWorkspaceIntoSession, sessionToWorkspace } from './workspaceSync';
import {
  designMetaFromPlan,
  formatTransformSummary,
  initialCollectionPositions,
  parseMigrationPlan,
  patchMigrationPlanJsonWithProfile,
  resolveCollectionNameForSqlTable,
  schemaFieldsFromCollection,
} from './migrationPlanDisplay';
import { fetchMigrationPrompts, mapPromptExportResponse } from './migrationPrompts';
import { layoutSqlModel, SQL_GRAPH_LAYOUT_OPTIONS } from './graphLayout';
import { pickCsvDirectory } from './directoryPicker';
import { normalizeMigrationPlan } from './normalizeCollectionPlan';
import type { CollectionPlan, MigrationPlan } from './migrationPlanTypes';
import type { PipelineExecutionDetail } from './transformationSummaryTypes';
import { EMBED_OVERRIDES_PANEL_ID } from './transformationSummaryTypes';
import type { Dialect, Profile, SqlStructuralModel } from './types';
import { COPILOT_WIDTH_MAX, SIDEBAR_WIDTH_MAX, SIDEBAR_WIDTH_MIN } from './layoutConstants';

type StudioNavRailProps = {
  active: AppNavId;
  onSelect: (id: AppNavId) => void;
  copilotAvailable: boolean;
  shellAvailable: boolean;
  aggregationAvailable: boolean;
  queryAvailable: boolean;
  changelogAvailable: boolean;
  schemaCreatorAvailable: boolean;
  rolesAvailable: boolean;
};

function StudioNavRail({
  active,
  onSelect,
  copilotAvailable,
  shellAvailable,
  aggregationAvailable,
  queryAvailable,
  changelogAvailable,
  schemaCreatorAvailable,
  rolesAvailable,
}: StudioNavRailProps) {
  const copilot = useCopilot();
  const resolvedActive = copilot.open && active === 'copilot' ? 'copilot' : active;
  return (
    <AppNavRail
      active={resolvedActive}
      copilotAvailable={copilotAvailable}
      shellAvailable={shellAvailable}
      aggregationAvailable={aggregationAvailable}
      queryAvailable={queryAvailable}
      changelogAvailable={changelogAvailable}
      schemaCreatorAvailable={schemaCreatorAvailable}
      rolesAvailable={rolesAvailable}
      onSelect={(id) => {
        if (id === 'copilot') {
          copilot.toggleOpen();
          onSelect(id);
          return;
        }
        if (copilot.open) copilot.setOpen(false);
        onSelect(id);
      }}
    />
  );
}

type HighAvailabilityPanelConnectedProps = Omit<
  ComponentProps<typeof HighAvailabilityPanel>,
  'onOpenCopilotHa'
>;

function HighAvailabilityPanelConnected(props: HighAvailabilityPanelConnectedProps) {
  const copilot = useCopilot();
  return (
    <HighAvailabilityPanel
      {...props}
      onOpenCopilotHa={() => {
        copilot.setOpen(true);
        copilot.setActiveTab('ha');
      }}
    />
  );
}

function PipelinePanelConnected(
  props: ComponentProps<typeof PipelinePanel>,
) {
  const copilot = useCopilot();
  return (
    <PipelinePanel
      {...props}
      onPipelineFailure={(errors) => {
        const suggestion = suggestPipelineSelfHeal(errors);
        copilot.reportPipelineError(errors.join('\n'), suggestion);
      }}
      onComplete={(result) => {
        props.onComplete(result);
        copilot.setWidth(COPILOT_WIDTH_MAX);
        copilot.setOpen(true);
        copilot.setActiveTab('chat');
        if (result.ok && result.targetDb) {
          copilot.setTargetDatabase(result.targetDb.trim());
          const imported = result.imports.filter((entry) => entry.ok).length;
          copilot.showWorkflowResult({
            tool: 'runPipeline',
            summary: `Step 4 complete: Pipeline imported ${imported} collection${imported === 1 ? '' : 's'} into ${result.targetDb}.`,
            delta: result.imports.map(
              (entry) => `${entry.collection}: ${entry.ok ? `${entry.insertedCount ?? '?'} docs` : entry.error ?? 'failed'}`,
            ),
            ok: true,
            nextStep: buildPipelineVerifyNextStep(result.targetDb),
          });
        }
      }}
    />
  );
}

export default function App() {
  const access = useAccess();
  const t = useT();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [dialects, setDialects] = useState<Dialect[]>(FALLBACK_DIALECTS);
  const [apiConnected, setApiConnected] = useState(true);
  const [session, setSession] = useState<SessionState>(loadSessionState);
  const [status, setStatus] = useState('');
  const [exporting, setExporting] = useState(false);
  const [designingPlan, setDesigningPlan] = useState(false);
  const [explainingSummary, setExplainingSummary] = useState(false);
  const [designCsvFiles, setDesignCsvFiles] = useState<File[]>([]);
  const [designCsvLabel, setDesignCsvLabel] = useState<string | null>(null);
  const [pipelineOpen, setPipelineOpen] = useState(false);
  const [customTelemetryOpen, setCustomTelemetryOpen] = useState(false);
  const [schemaImportModalOpen, setSchemaImportModalOpen] = useState(false);
  const [schemaImportUserOpened, setSchemaImportUserOpened] = useState(false);
  const [studioHosted, setStudioHosted] = useState(false);
  const [liveAgentWaiting, setLiveAgentWaiting] = useState(false);
  const [liveAgentReady, setLiveAgentReady] = useState(false);
  const liveAgentPendingRef = useRef<{ token: string; result: LiveAgentResult | null } | null>(null);
  const [embedOverridesPanelOpen, setEmbedOverridesPanelOpen] = useState(false);
  const [timeSeriesOverridesPanelOpen, setTimeSeriesOverridesPanelOpen] = useState(false);
  const diagramFileInputRef = useRef<HTMLInputElement>(null);
  const mongoDiagramFileInputRef = useRef<HTMLInputElement>(null);
  const [collectionFieldExpandedPaths, setCollectionFieldExpandedPaths] = useState<Set<string>>(() => new Set());
  const [jsonCrackCollection, setJsonCrackCollection] = useState<CollectionPlan | null>(null);

  const toggleCollectionFieldPath = useCallback((collectionName: string, fieldPath: string) => {
    const key = `${collectionName}:${fieldPath}`;
    setCollectionFieldExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const {
    profileId,
    dialect,
    ddl,
    model,
    positions,
    collectionPositions,
    schemaCreatorModel,
    schemaCreatorPositions,
    schemaCreatorViewport,
    snapToGrid,
    selectedTable,
    selectedCollection,
    collectionInspectorView,
    schemaPhase,
    diagramViewMode,
    diagramDualSplitBottomHeight,
    diagramDualSplitLeftWidth,
    view,
    migrationArtifacts,
    sidebarWidth,
    copilotWidth,
    canvasPanelOpen,
    csvSourcePath,
    relationshipConnectionType,
    relationshipNotation,
    customProfile,
    customTelemetryInput,
    uiRole,
    managerReviewAcceptances,
    managerCostInputs,
    haClusterInputs,
    cardinalityOverrides,
    forceEmbedOverrides,
    embedDirectionOverrides,
    timeSeriesOverrides,
  } = session;

  const [schemaImportPanelOpen, setSchemaImportPanelOpen] = useState(() => !model);
  const [sizingCostPanelOpen, setSizingCostPanelOpen] = useState(() => Boolean(model));
  const [haPanelOpen, setHaPanelOpen] = useState(() => Boolean(model));
  const [activeNav, setActiveNav] = useState<AppNavId>(() => {
    const initial = loadSessionState().view;
    if (initial === 'shell') return 'shell';
    if (initial === 'aggregation') return 'aggregation';
    if (initial === 'query') return 'query';
    if (initial === 'changelog') return 'changelog';
    if (initial === 'schemaCreator') return 'schemaCreator';
    return 'schema';
  });

  const profileFields = useMemo(
    () => profileRequestBody(profileId, customProfile),
    [profileId, customProfile],
  );

  const customTelemetryInitial = useMemo(
    () =>
      resolveCustomTelemetryInitial({
        profileId,
        customProfile,
        customTelemetryInput,
        presets: profiles,
      }),
    [profileId, customProfile, customTelemetryInput, profiles],
  );

  const setSessionField = useCallback(<K extends keyof SessionState>(key: K, value: SessionState[K]) => {
    setSession((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handleSchemaCreatorModelChange = useCallback(
    (next: SqlStructuralModel | null) => setSessionField('schemaCreatorModel', next),
    [setSessionField],
  );
  const handleSchemaCreatorPositionsChange = useCallback(
    (next: Record<string, { x: number; y: number }>) => setSessionField('schemaCreatorPositions', next),
    [setSessionField],
  );
  const handleSchemaCreatorViewportChange = useCallback(
    (next: { x: number; y: number; zoom: number } | null) => setSessionField('schemaCreatorViewport', next),
    [setSessionField],
  );

  const handleSchemaImportSidebarWidth = useCallback(
    (width: number) => {
      setSessionField(
        'sidebarWidth',
        Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_WIDTH_MIN, Math.round(width))),
      );
    },
    [setSessionField],
  );

  const openSchemaImportDialog = useCallback(() => {
    setSchemaImportUserOpened(true);
    setSchemaImportModalOpen(true);
  }, []);

  const closeSchemaImportDialog = useCallback(() => {
    setSchemaImportModalOpen(false);
    setSchemaImportUserOpened(false);
  }, []);

  const handleNavSelect = useCallback(
    (id: AppNavId) => {
      setActiveNav(id);
      switch (id) {
        case 'schema':
          setSessionField('view', 'diagram');
          break;
        case 'schemaCreator':
          setSessionField('view', 'schemaCreator');
          break;
        case 'database':
          setSessionField('view', 'diagram');
          setSchemaImportPanelOpen(true);
          openSchemaImportDialog();
          break;
        case 'sizing':
          setSessionField('view', 'diagram');
          setSizingCostPanelOpen(true);
          requestAnimationFrame(() => {
            document.getElementById('studio-sizing-panel')?.scrollIntoView({
              behavior: 'smooth',
              block: 'nearest',
            });
          });
          break;
        case 'shell':
          setSessionField('view', 'shell');
          break;
        case 'aggregation':
          setSessionField('view', 'aggregation');
          break;
        case 'query':
          setSessionField('view', 'query');
          break;
        case 'changelog':
          setSessionField('view', 'changelog');
          break;
        case 'copilot':
          break;
        case 'roles':
          if (access.canSwitchUiRole) {
            setSessionField('uiRole', uiRole === 'developer' ? 'manager' : 'developer');
          }
          break;
        case 'settings':
          setSessionField('view', 'diagram');
          setSessionField('canvasPanelOpen', true);
          setCustomTelemetryOpen(true);
          break;
        default: {
          const _exhaustive: never = id;
          return _exhaustive;
        }
      }
    },
    [access.canSwitchUiRole, openSchemaImportDialog, setSessionField, uiRole],
  );

  useEffect(() => {
    if (view === 'shell') setActiveNav('shell');
    if (view === 'aggregation') setActiveNav('aggregation');
    if (view === 'query') setActiveNav('query');
    if (view === 'changelog') setActiveNav('changelog');
    if (view === 'schemaCreator') setActiveNav('schemaCreator');
  }, [view]);

  useEffect(() => {
    if (
      uiRole === 'manager' &&
      (view === 'shell' || view === 'aggregation' || view === 'query' || view === 'changelog' || view === 'schemaCreator')
    ) {
      setSessionField('view', 'diagram');
      setActiveNav('schema');
    }
  }, [setSessionField, uiRole, view]);

  useEffect(() => {
    if (access.isLoading) return;
    if (!session.model) {
      setSchemaImportModalOpen(true);
    }
  }, [access.isLoading, session.model]);

  const designModel = useMemo(
    () => (model ? applyCardinalityOverrides(model, cardinalityOverrides, forceEmbedOverrides, embedDirectionOverrides) : null),
    [model, cardinalityOverrides, forceEmbedOverrides, embedDirectionOverrides],
  );
  const hasCardinalityOverrides = useMemo(
    () =>
      Object.keys(cardinalityOverrides).length > 0 ||
      Object.keys(forceEmbedOverrides).length > 0 ||
      Object.keys(embedDirectionOverrides).length > 0,
    [cardinalityOverrides, forceEmbedOverrides, embedDirectionOverrides],
  );

  const handleGoToEmbedOverrides = useCallback(() => {
    setSessionField('schemaPhase', 'before');
    setSessionField('diagramViewMode', 'rel');
    setEmbedOverridesPanelOpen(true);
    requestAnimationFrame(() => {
      document.getElementById(EMBED_OVERRIDES_PANEL_ID)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, [setSessionField]);

  const handleTimeSeriesOverridesChange = useCallback((overrides: TimeSeriesOverrides) => {
    setSession((prev) => ({
      ...prev,
      timeSeriesOverrides: overrides,
      migrationArtifacts: null,
      collectionPositions: {},
      selectedCollection: null,
      managerReviewAcceptances: null,
      schemaPhase: 'before',
    }));
    const count = Object.keys(overrides).length;
    setStatus(
      count > 0
        ? `Time series overrides set for ${count} table${count === 1 ? '' : 's'}. Run design to apply.`
        : 'Time series overrides cleared.',
    );
  }, []);

  const handleCardinalityOverridesChange = useCallback(
    (
      overrides: SessionState['cardinalityOverrides'],
      nextForceEmbedOverrides = forceEmbedOverrides,
      nextEmbedDirectionOverrides = embedDirectionOverrides,
    ) => {
      setSession((prev) => ({
        ...prev,
        cardinalityOverrides: overrides,
        forceEmbedOverrides: nextForceEmbedOverrides,
        embedDirectionOverrides: nextEmbedDirectionOverrides,
        migrationArtifacts: null,
        collectionPositions: {},
        selectedCollection: null,
        managerReviewAcceptances: null,
        schemaPhase: 'before',
      }));
      const count =
        Object.keys(overrides).length +
        Object.keys(nextForceEmbedOverrides).length +
        Object.keys(nextEmbedDirectionOverrides).length;
      setStatus(
        count > 0
          ? `Applied ${count} developer embed override${count === 1 ? '' : 's'}. Run design to regenerate embeds.`
          : 'Cleared developer embed overrides. Run design to regenerate the migration plan.',
      );
    },
    [forceEmbedOverrides, embedDirectionOverrides],
  );

  const handleClearCopilotOverrides = useCallback(() => {
    handleCardinalityOverridesChange({}, {}, {});
  }, [handleCardinalityOverridesChange]);

  const handleCopilotMutations = useCallback((mutation: AgentToolMutation) => {
    setSession((prev) => {
      const embedChanged =
        mutation.cardinalityOverrides !== undefined || mutation.forceEmbedOverrides !== undefined;
      return {
        ...prev,
        ...(mutation.cardinalityOverrides !== undefined
          ? { cardinalityOverrides: mutation.cardinalityOverrides }
          : {}),
        ...(mutation.forceEmbedOverrides !== undefined
          ? { forceEmbedOverrides: mutation.forceEmbedOverrides }
          : {}),
        ...(mutation.selectedTable !== undefined ? { selectedTable: mutation.selectedTable } : {}),
        ...(embedChanged
          ? {
              migrationArtifacts: null,
              collectionPositions: {},
              selectedCollection: null,
              managerReviewAcceptances: null,
            }
          : {}),
      };
    });
    if (mutation.cardinalityOverrides !== undefined || mutation.forceEmbedOverrides !== undefined) {
      setStatus('Copilot updated embed overrides. Run design to refresh the MongoDB plan.');
    }
  }, []);

  useEffect(() => {
    if (!access.apiReady) return;
    const params = new URLSearchParams(window.location.search);

    const swaggerAuthReturn = params.get('swaggerAuthReturn')?.trim();
    if (swaggerAuthReturn) {
      params.delete('swaggerAuthReturn');
      const remainder = params.toString();
      const nextPath = remainder ? `${window.location.pathname}?${remainder}` : window.location.pathname;
      window.history.replaceState({}, '', nextPath);

      const docsPath = swaggerAuthReturn.startsWith('/') ? swaggerAuthReturn : `/${swaggerAuthReturn}`;
      if (access.enabled && !access.isAuthenticated) {
        access.login();
        return;
      }
      void openSwaggerUi(docsPath, { target: 'same-tab' }).catch((error) => {
        setStatus(describeApiError(error));
      });
      return;
    }

    const openSwagger = params.get('openSwagger')?.trim();
    if (!openSwagger) return;

    params.delete('openSwagger');
    const remainderLegacy = params.toString();
    const nextPathLegacy = remainderLegacy
      ? `${window.location.pathname}?${remainderLegacy}`
      : window.location.pathname;
    window.history.replaceState({}, '', nextPathLegacy);

    const docsPathLegacy = openSwagger.startsWith('/') ? openSwagger : `/${openSwagger}`;
    void openSwaggerUi(docsPathLegacy).catch((error) => {
      setStatus(describeApiError(error));
    });
  }, [access.apiReady, access.enabled, access.isAuthenticated, access.login]);

  useEffect(() => {
    if (access.isLoading) return;
    let cancelled = false;
    const local = loadSessionState(access.userId);
    setSession(local);
    if (access.enabled && access.isAuthenticated) {
      void fetchWorkspace()
        .then((workspace) => {
          if (cancelled || !workspace || Object.keys(workspace).length === 0) return;
          setSession((prev) => mergeWorkspaceIntoSession(prev, workspace));
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [access.userId, access.enabled, access.isAuthenticated, access.isLoading]);

  useEffect(() => {
    saveSessionState(session, access.userId);
    if (!access.enabled || !access.isAuthenticated || access.isLoading) return;
    const handle = window.setTimeout(() => {
      void saveWorkspace(sessionToWorkspace(session)).catch(() => undefined);
    }, 900);
    return () => window.clearTimeout(handle);
  }, [session, access.userId, access.enabled, access.isAuthenticated, access.isLoading]);

  useEffect(() => {
    if (!access.enabled || access.isLoading || !access.isAuthenticated) return;
    if (access.canSwitchUiRole) return;
    const allowed =
      (uiRole === 'developer' && access.canUseDeveloper)
      || (uiRole === 'manager' && access.canUseManager);
    if (!allowed) {
      setSessionField('uiRole', access.preferredRole);
    }
  }, [
    access.canSwitchUiRole,
    access.canUseDeveloper,
    access.canUseManager,
    access.enabled,
    access.isAuthenticated,
    access.isLoading,
    access.preferredRole,
    setSessionField,
    uiRole,
  ]);

  useEffect(() => {
    const needsAuth = access.serverAuthRequired || access.enabled;
    if (needsAuth && !access.apiReady) return;

    void (async () => {
      const healthy = await checkApiHealth();
      setApiConnected(healthy);
      if (!healthy) {
        setDialects(FALLBACK_DIALECTS);
        setStatus(
          access.enabled
            ? 'API health check failed. Confirm the hvyMETL server is running.'
            : 'API health check failed — using offline dialect list. Run npm run dev:ui from the repo root.',
        );
        return;
      }
      void studioIsHosted().then(setStudioHosted).catch(() => setStudioHosted(false));
      try {
        const [p, d] = await Promise.all([fetchProfiles(), fetchDialects()]);
        setProfiles(p);
        setDialects(d);
      } catch (e) {
        setDialects(FALLBACK_DIALECTS);
        const message = describeApiError(e);
        const authFailure = /401|403|authentication required|forbidden/i.test(message);
        if (authFailure && needsAuth) {
          setApiConnected(true);
          setStatus('Sign in required to load server profiles and dialects.');
          return;
        }
        setApiConnected(false);
        setStatus(
          needsAuth
            ? `Cannot reach hvyMETL API (${message}).`
            : `Cannot reach hvyMETL API (${message}). Run npm run dev:ui from the repo root and open http://localhost:3847`,
        );
      }
    })();
  }, [access.apiReady, access.enabled, access.serverAuthRequired]);

  const migrationPlan = useMemo(
    () => parseMigrationPlan(migrationArtifacts?.planJson),
    [migrationArtifacts?.planJson],
  );

  const handleSelectSqlTable = useCallback(
    (tableName: string | null) => {
      setSessionField('selectedTable', tableName);
      if (!tableName || !migrationPlan) return;
      if (schemaPhase === 'after' || isDualDiagramView(diagramViewMode)) {
        const collectionName = resolveCollectionNameForSqlTable(tableName, migrationPlan);
        if (collectionName) setSessionField('selectedCollection', collectionName);
      }
    },
    [diagramViewMode, migrationPlan, schemaPhase, setSessionField],
  );

  /** Sync SQL table → Mongo collection when the table, phase, or plan changes — not when the user picks another collection on After. */
  useEffect(() => {
    if (!selectedTable || !migrationPlan) return;
    if (schemaPhase !== 'after' && !isDualDiagramView(diagramViewMode)) return;
    const collectionName = resolveCollectionNameForSqlTable(selectedTable, migrationPlan);
    if (collectionName) setSessionField('selectedCollection', collectionName);
  }, [diagramViewMode, migrationPlan, schemaPhase, selectedTable, setSessionField]);

  const recommendedAtlasTierId = useMemo(() => {
    if (!model && !migrationPlan) return undefined;
    return computeManagerCostProjection(model, migrationPlan, managerCostInputs).recommendedTier.id;
  }, [model, migrationPlan, managerCostInputs]);

  useEffect(() => {
    if (!recommendedAtlasTierId) return;
    setSession((prev) => {
      const ha = prev.haClusterInputs;
      if (ha.instanceSizeLocked) return prev;
      if (ha.instanceSize === recommendedAtlasTierId) return prev;
      return {
        ...prev,
        haClusterInputs: {
          ...ha,
          instanceSize: recommendedAtlasTierId,
        },
      };
    });
  }, [recommendedAtlasTierId]);

  const selectedCollectionPlan = useMemo(
    () => migrationPlan?.collections.find((c) => c.name === selectedCollection) ?? null,
    [migrationPlan, selectedCollection],
  );

  const selectedCollectionSchemaFields = useMemo(() => {
    if (!selectedCollectionPlan || !migrationPlan) return [];
    return schemaFieldsFromCollection(selectedCollectionPlan, migrationPlan);
  }, [selectedCollectionPlan, migrationPlan]);

  const effectiveCollectionPositions = useMemo(() => {
    if (!migrationPlan) return collectionPositions;
    return initialCollectionPositions(migrationPlan, positions, collectionPositions, model);
  }, [migrationPlan, positions, collectionPositions, model]);

  const selectedTableModel = useMemo(
    () => model?.tables.find((t) => t.name === selectedTable) ?? null,
    [model, selectedTable],
  );

  const incomingReferences = useMemo(() => {
    if (!model || !selectedTable) return [];
    const refs: { fromTable: string; column: string; referencesColumn: string }[] = [];
    for (const table of model.tables) {
      for (const fk of table.foreignKeys) {
        if (fk.referencesTable === selectedTable) {
          refs.push({
            fromTable: table.name,
            column: fk.column,
            referencesColumn: fk.referencesColumn,
          });
        }
      }
    }
    return refs;
  }, [model, selectedTable]);

  const applySchema = useCallback(async (
    nextDdl: string,
    nextModel: SqlStructuralModel,
    inferredProfileId?: string,
    options?: { keepOpen?: boolean },
  ) => {
    setSession((prev) => ({
      ...prev,
      ddl: options?.keepOpen ? '' : nextDdl,
      model: nextModel,
      profileId: inferredProfileId ?? prev.profileId,
      positions: layoutSqlModel(nextModel, SQL_GRAPH_LAYOUT_OPTIONS),
      collectionPositions: {},
      selectedTable: null,
      selectedCollection: null,
      migrationArtifacts: null,
      managerReviewAcceptances: null,
      cardinalityOverrides: {},
      forceEmbedOverrides: {},
      embedDirectionOverrides: {},
      timeSeriesOverrides: {},
      schemaPhase: 'before',
      view: 'diagram',
    }));
    const profileLabel = profiles.find((p) => p.id === inferredProfileId)?.label;
    if (!options?.keepOpen) {
      if (inferredProfileId && profileLabel) {
        setStatus(`Imported ${nextModel.tables.length} tables. Workload profile: ${profileLabel} (auto-detected).`);
      } else {
        setStatus(`Imported ${nextModel.tables.length} tables.`);
      }
      setSchemaImportModalOpen(false);
      setSchemaImportUserOpened(false);
      setSchemaImportPanelOpen(false);
      setSizingCostPanelOpen(true);
    }
  }, [profiles]);

  const handleAddQuery = async (ddlText = ddl, sourceLabel?: string) => {
    try {
      const payload = String(ddlText ?? '').trim();
      if (!payload) {
        setStatus('Add failed: paste a schema or DDL script first.');
        return;
      }
      setStatus('Adding schema…');
      setSchemaImportUserOpened(true);
      setSchemaImportModalOpen(true);
      setSchemaImportPanelOpen(true);
      const sessionHasTables = (model?.tables.length ?? 0) > 0;
      const imported = await importDdl(payload, dialect, sourceLabel);
      if (!sessionHasTables) setSessionField('dialect', imported.dialect);
      const merged = mergeStructuralModels(sessionHasTables ? model : null, imported.model);
      const inferred = await inferProfile(merged);
      await applySchema(imported.ddl, merged, inferred.profileId, { keepOpen: true });
      setStatus(
        `Added ${imported.model.tables.length} tables. Session has ${merged.tables.length}. Paste the next schema and click Add.`,
      );
    } catch (e) {
      setStatus(`Add failed: ${describeApiError(e)}`);
    }
  };

  const handleImportQuery = async (ddlText = ddl, sourceLabel?: string) => {
    try {
      const payload = String(ddlText ?? '').trim();
      if (!payload) {
        setStatus('Import failed: paste a schema or DDL script first.');
        return;
      }
      setStatus('Importing schema…');
      const { model: m, ddl: importedDdl, inferred, dialect: resolvedDialect } = await importDdl(
        payload,
        dialect,
        sourceLabel,
      );
      setSessionField('dialect', resolvedDialect);
      await applySchema(importedDdl, m, inferred?.profileId);
      if (m.tables.some((table) => table.dynamoDb)) {
        void handleGeneratePlan();
      }
    } catch (e) {
      setStatus(`Import failed: ${describeApiError(e)}`);
    }
  };

  const handleImportBuiltinExample = async (exampleId: string) => {
    try {
      setStatus('Loading built-in example…');
      const result = await importBuiltinExample(exampleId);
      setSessionField('dialect', result.dialect);
      setSessionField('ddl', result.ddl);
      const profileId = result.suggestedProfileId ?? result.inferred?.profileId;
      await applySchema(result.ddl, result.model, profileId);
      if (result.model.tables.some((table) => table.dynamoDb)) {
        void handleGeneratePlan();
      }
      setStatus(`Loaded example "${result.label}" (${result.model.tables.length} tables).`);
    } catch (e) {
      setStatus(`Example import failed: ${describeApiError(e)}`);
    }
  };

  const handleDdlFileUpload = async (file: File) => {
    try {
      setStatus(`Reading ${file.name}…`);
      const text = await file.text();
      setSessionField('ddl', text);
      const sourceLabel = /\.(json|ndjson)$/i.test(file.name) ? file.name : undefined;
      if ((model?.tables.length ?? 0) > 0) {
        await handleAddQuery(text, sourceLabel);
        return;
      }
      await handleImportQuery(text, sourceLabel);
    } catch (e) {
      setStatus(`DDL import failed: ${describeApiError(e)}`);
    }
  };

  const applyLiveAgentResult = async (token: string, result: LiveAgentResult): Promise<void> => {
    const { model: m, ddl: importedDdl, inferred, dialect: resolvedDialect, extract } = result;
    setSessionField('dialect', resolvedDialect);
    await applySchema(importedDdl, m, inferred?.profileId);
    if (extract?.status === 'complete' && extract.stagingDir) {
      setSessionField('csvSourcePath', extract.stagingDir);
      setStatus(`Schema imported. Full extract ready at ${extract.stagingDir}.`);
      return;
    }
    if (extract) {
      setStatus('Schema imported. Waiting for full extract from the agent…');
      const done = await waitForLiveAgentExtract(token);
      setSessionField('csvSourcePath', done.stagingDir);
      setStatus(`Schema imported. Full extract ready at ${done.stagingDir}.`);
    }
  };

  const handleImportLive = async (
    uri: string,
    database: string,
    platform = '',
    copyOnly = false,
    existingToken = '',
  ): Promise<string> => {
    try {
      const hosted = studioHosted || (await studioIsHosted());
      setStudioHosted(hosted);

      if (copyOnly || hosted) {
        if (!copyOnly) {
          const pending = liveAgentPendingRef.current;
          if (pending?.result) {
            setLiveAgentReady(false);
            setLiveAgentWaiting(false);
            await applyLiveAgentResult(pending.token, pending.result);
            liveAgentPendingRef.current = null;
            return '';
          }
          setStatus('Import failed: Copy the command and run the local agent first.');
          return '';
        }

        if (!isLiveAgentPlatform(platform)) {
          setStatus('Import failed: Choose your computer before copying the agent command.');
          return '';
        }
        const token = existingToken || (await createLiveAgentSession()).token;
        const command = liveAgentOneLiner(platform, token, uri.trim(), database.trim(), window.location.origin);
        if (liveAgentPendingRef.current?.token === token) return command;
        setStatus('Waiting for agent… Paste the command in a terminal on the database host.');
        setLiveAgentWaiting(true);
        setLiveAgentReady(false);
        liveAgentPendingRef.current = { token, result: null };
        void waitForLiveAgentResult(token)
          .then(async (result) => {
            if (liveAgentPendingRef.current?.token !== token) return;
            liveAgentPendingRef.current = { token, result };
            setLiveAgentWaiting(false);
            setLiveAgentReady(true);
            setStatus('Agent ready. Importing schema…');
            try {
              await applyLiveAgentResult(token, result);
              liveAgentPendingRef.current = null;
              setLiveAgentReady(false);
            } catch (error: unknown) {
              setStatus(`Import failed: ${describeApiError(error)}`);
            }
          })
          .catch((error: unknown) => {
            if (liveAgentPendingRef.current?.token !== token) return;
            setLiveAgentWaiting(false);
            setLiveAgentReady(false);
            liveAgentPendingRef.current = null;
            setStatus(`Import failed: ${describeApiError(error)}`);
          });
        return command;
      }

      if (uri.trim().toLowerCase().startsWith('oracle://')) {
        setStatus('Import failed: Oracle uses the local agent. Copy the command and run it on the database host.');
        return '';
      }
      if (!uri.trim()) {
        setStatus('Import failed: Enter a connection URI, or use the agent with $DATABASE_URL on a hosted studio.');
        return '';
      }
      setStatus('Reading the live database…');
      const { model: m, ddl: importedDdl, inferred, dialect: resolvedDialect } = await importLiveMongo(uri, database);
      setSessionField('dialect', resolvedDialect);
      await applySchema(importedDdl, m, inferred?.profileId);
      return '';
    } catch (e) {
      setStatus(`Import failed: ${describeApiError(e)}`);
      return '';
    }
  };

  const handleSqliteUpload = async (file: File) => {
    try {
      setStatus('Reading SQLite database…');
      const { model: m, ddl: d, inferred } = await importSqlite(file);
      setSessionField('dialect', 'sqlite');
      await applySchema(d, m, inferred?.profileId);
    } catch (e) {
      setStatus(`SQLite import failed: ${describeApiError(e)}`);
    }
  };

  /** Route uploaded/dropped schema files: SQLite, CSV→DDL, or text schema by extension. */
  const handleSchemaFilesUpload = async (files: File[]) => {
    if (files.length === 0) return;
    const sqlite = files.find((file) => /\.(db|sqlite|sqlite3)$/i.test(file.name));
    if (sqlite) {
      await handleSqliteUpload(sqlite);
      return;
    }
    const image = files.find((file) => /\.(png|jpe?g|webp|gif)$/i.test(file.name));
    if (image) {
      try {
        setStatus(`Reading schema from ${image.name}…`);
        const { ddl: inferredDdl } = await importSchemaImage(image);
        setSessionField('ddl', inferredDdl);
        await handleImportQuery(inferredDdl, image.name);
      } catch (e) {
        setStatus(`Image schema import failed: ${describeApiError(e)}`);
      }
      return;
    }
    const csvs = files.filter((file) => /\.csv$/i.test(file.name));
    if (csvs.length > 0) {
      try {
        setStatus(`Reading ${csvs.length} CSV file(s)…`);
        const texts = await Promise.all(
          csvs.map(async (file) => ({ name: file.name, text: await file.text() })),
        );
        const inferredDdl = csvFilesToCreateTableDdl(texts);
        setDesignCsvFiles(csvs);
        setDesignCsvLabel(csvs.length === 1 ? csvs[0]!.name : `${csvs.length} CSV files`);
        setSessionField('dialect', 'sqlite');
        setSessionField('ddl', inferredDdl);
        await handleImportQuery(inferredDdl, 'csv-schema');
        setStatus(
          `Imported schema from ${csvs.length} CSV file(s); kept them for design enrichment.`,
        );
      } catch (e) {
        setStatus(`CSV schema import failed: ${describeApiError(e)}`);
      }
      return;
    }
    if (files.length > 1) {
      try {
        setStatus(`Adding ${files.length} schema files…`);
        const sessionHasTables = (model?.tables.length ?? 0) > 0;
        let merged = sessionHasTables ? model : null;
        let lastDdl = '';
        let resolvedDialect = dialect;
        let added = 0;
        for (const file of files) {
          const text = await file.text();
          const sourceLabel = /\.(json|ndjson)$/i.test(file.name) ? file.name : file.name;
          const imported = await importDdl(text, resolvedDialect, sourceLabel);
          if (!sessionHasTables && merged == null) resolvedDialect = imported.dialect;
          added += imported.model.tables.length;
          merged = mergeStructuralModels(merged, imported.model);
          lastDdl = imported.ddl;
        }
        if (!merged) return;
        if (!sessionHasTables) setSessionField('dialect', resolvedDialect);
        setSchemaImportUserOpened(true);
        setSchemaImportModalOpen(true);
        const inferred = await inferProfile(merged);
        await applySchema(lastDdl, merged, inferred.profileId, { keepOpen: true });
        setStatus(
          `Added ${added} tables. Session has ${merged.tables.length}. Paste the next schema and click Add.`,
        );
      } catch (e) {
        setStatus(`Add failed: ${describeApiError(e)}`);
      }
      return;
    }
    await handleDdlFileUpload(files[0]!);
  };

  const profileInfo = useMemo(() => {
    if (profileId === 'custom' && customProfile) {
      return {
        label: customProfile.label,
        readPercent: customProfile.telemetry.readPercent,
        writePercent: customProfile.telemetry.writePercent,
      };
    }
    const profile = profiles.find((p) => p.id === profileId);
    if (!profile) return null;
    return {
      label: profile.label,
      readPercent: profile.telemetry.readPercent,
      writePercent: profile.telemetry.writePercent,
    };
  }, [profileId, customProfile, profiles]);

  const pipelineDialect = useMemo(
    () => inferSchemaDialect(model, dialect),
    [model, dialect],
  );

  const dialectLabel = useMemo(() => getDialectLabel(pipelineDialect), [pipelineDialect]);

  const handleDelete = (tableName: string) => {
    if (!model) return;
    const { model: next, positions: nextPos } = deleteTableFromModel(model, tableName, positions);
    setSession((prev) => ({
      ...prev,
      model: next,
      positions: nextPos,
      cardinalityOverrides: pruneCardinalityOverrides(next, prev.cardinalityOverrides),
      forceEmbedOverrides: pruneForceEmbedOverrides(next, prev.forceEmbedOverrides),
      embedDirectionOverrides: pruneEmbedDirectionOverrides(next, prev.embedDirectionOverrides),
      timeSeriesOverrides: pruneTimeSeriesOverrides(next, prev.timeSeriesOverrides),
      selectedTable: prev.selectedTable === tableName ? null : prev.selectedTable,
    }));
    setStatus(`Deleted table ${tableName}.`);
  };

  const handleExportDiagram = () => {
    if (!model) return;
    const payload: DiagramExport = {
      version: 1,
      name: model.source,
      dialect,
      ddl,
      model: designModel ?? model,
      positions,
      exportedAt: new Date().toISOString(),
    };
    downloadJson(`hvymetl-diagram-${Date.now()}.json`, payload);
    setStatus('SQL diagram exported.');
  };

  const handleExportMongoDiagram = () => {
    if (!migrationPlan || !migrationArtifacts?.planJson) return;
    const payload: MongoDiagramExport = {
      version: 1,
      phase: 'after',
      name: migrationPlan.source,
      dialect,
      profileId: migrationPlan.profileId,
      plan: migrationPlan,
      collectionPositions: effectiveCollectionPositions,
      designMeta: migrationArtifacts.designMeta,
      designReportMarkdown: migrationArtifacts.designReportMarkdown,
      retrievalStrategy: migrationArtifacts.retrievalStrategy,
      ddl: ddl || undefined,
      model: designModel ?? model ?? undefined,
      exportedAt: new Date().toISOString(),
    };
    downloadJson(`hvymetl-mongo-diagram-${Date.now()}.json`, payload);
    setStatus('MongoDB diagram exported.');
  };

  const handleImportDiagram = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      void (async () => {
        try {
          const data = JSON.parse(String(reader.result)) as DiagramExport;
          const inferred = await inferProfile(data.model);
          setSession((prev) => ({
            ...prev,
            dialect: data.dialect,
            ddl: data.ddl,
            model: data.model,
            profileId: inferred.profileId,
            positions: data.positions ?? {},
            cardinalityOverrides: {},
            forceEmbedOverrides: {},
            embedDirectionOverrides: {},
            timeSeriesOverrides: {},
            selectedTable: null,
            view: 'diagram',
          }));
          setStatus(`Diagram imported. Workload profile: ${inferred.label} (auto-detected).`);
        } catch (e) {
          setStatus(`Invalid diagram file: ${describeApiError(e)}`);
        }
      })();
    };
    reader.readAsText(file);
  };

  const handleImportMongoDiagram = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result)) as MongoDiagramExport;
        if (data.version !== 1 || data.phase !== 'after' || !data.plan?.collections?.length) {
          throw new Error('Not a valid MongoDB diagram export (version 1, phase after, plan required).');
        }
        const normalizedPlan = normalizeMigrationPlan(data.plan);
        const planJson = JSON.stringify(normalizedPlan, null, 2);
        setSession((prev) => ({
          ...prev,
          dialect: data.dialect ?? prev.dialect,
          ddl: data.ddl ?? prev.ddl,
          model: data.model ?? prev.model,
          cardinalityOverrides: pruneCardinalityOverrides(data.model ?? prev.model, prev.cardinalityOverrides),
          forceEmbedOverrides: pruneForceEmbedOverrides(data.model ?? prev.model, prev.forceEmbedOverrides),
          embedDirectionOverrides: pruneEmbedDirectionOverrides(data.model ?? prev.model, prev.embedDirectionOverrides),
          timeSeriesOverrides: pruneTimeSeriesOverrides(data.model ?? prev.model, prev.timeSeriesOverrides),
          profileId: data.profileId ?? data.plan.profileId ?? prev.profileId,
          collectionPositions: data.collectionPositions ?? {},
          selectedCollection: null,
          schemaPhase: 'after',
          diagramViewMode: reconcileDiagramViewWithSchemaPhase('after', prev.diagramViewMode),
          view: 'diagram',
          migrationArtifacts: {
            planJson,
            designReportMarkdown: data.designReportMarkdown ?? '',
            prompts: prev.migrationArtifacts?.prompts ?? [],
            retrievalStrategy: data.retrievalStrategy ?? prev.migrationArtifacts?.retrievalStrategy,
            designMeta: data.designMeta,
            generatedAt: new Date().toISOString(),
            repositories: prev.migrationArtifacts?.repositories,
            pipelineResult: prev.migrationArtifacts?.pipelineResult,
          },
        }));
        const summary = data.designMeta
          ? formatTransformSummary(data.designMeta)
          : `${data.plan.collections.length} MongoDB collections`;
        setStatus(`MongoDB diagram imported · ${summary}.`);
      } catch (e) {
        setStatus(`Invalid MongoDB diagram file: ${describeApiError(e)}`);
      }
    };
    reader.readAsText(file);
  };

  const handleRefreshExplanation = async () => {
    if (!designModel || !migrationPlan) return;
    try {
      setExplainingSummary(true);
      const summary = await explainDesignTransformation({
        model: designModel,
        ddl,
        dialect,
        ...profileFields,
        cardinalityOverrides,
        forceEmbedOverrides,
        embedDirectionOverrides,
        timeSeriesOverrides,
        plan: migrationPlan,
        csvSourcePath:
          designCsvFiles.length === 0 && csvSourcePath?.trim() ? csvSourcePath.trim() : undefined,
      });
      setSession((prev) => ({
        ...prev,
        migrationArtifacts: prev.migrationArtifacts
          ? { ...prev.migrationArtifacts, transformationSummary: summary }
          : null,
      }));
      setStatus('Transformation summary updated.');
    } catch (e) {
      setStatus(`Explain failed: ${describeApiError(e)}`);
    } finally {
      setExplainingSummary(false);
    }
  };

  const handleLoadPipelineExecution = (execution: PipelineExecutionDetail) => {
    const plan = execution.migrationPlan as MigrationPlan;
    const artifacts: MigrationArtifacts = {
      planJson: JSON.stringify(plan, null, 2),
      designReportMarkdown: execution.designReport,
      prompts: [],
      retrievalStrategy: execution.retrievalStrategy,
      generatedAt: execution.completedAt,
      designMeta: designModel ? designMetaFromPlan(designModel, plan) : undefined,
      pipelineResult: {
        ok: execution.ok,
        imports: execution.imports.map((entry) => ({
          collection: entry.collection,
          ok: entry.ok,
          insertedCount: entry.insertedCount,
          error: entry.error,
        })),
        outDir: execution.outDir,
      },
    };
    setSession((prev) => ({
      ...prev,
      migrationArtifacts: artifacts,
      schemaPhase: 'after',
      diagramViewMode: reconcileDiagramViewWithSchemaPhase('after', prev.diagramViewMode),
      selectedCollection: null,
      collectionPositions: initialCollectionPositions(plan, prev.positions, {}, model),
    }));
    setStatus(`Loaded pipeline run ${execution.executionId}.`);
    if (ddl.trim()) {
      void fetchMigrationPrompts(ddl, profileFields)
        .then((promptBundle) => {
          setSession((prev) => ({
            ...prev,
            migrationArtifacts: prev.migrationArtifacts
              ? {
                  ...prev.migrationArtifacts,
                  prompts: promptBundle.prompts,
                  retrievalStrategy:
                    promptBundle.retrievalStrategy ?? prev.migrationArtifacts.retrievalStrategy,
                }
              : null,
          }));
        })
        .catch(() => undefined);
    }
    if (designModel) {
      void explainDesignTransformation({
        model: designModel,
        ddl,
        dialect,
        ...profileFields,
        cardinalityOverrides,
        forceEmbedOverrides,
        embedDirectionOverrides,
        plan,
      }).then((summary) => {
        setSession((prev) => ({
          ...prev,
          migrationArtifacts: prev.migrationArtifacts
            ? { ...prev.migrationArtifacts, transformationSummary: summary }
            : null,
        }));
      });
    }
  };

  const handleGeneratePlan = async (): Promise<{ ok: boolean; summary: string }> => {
    if (!designModel) {
      return { ok: false, summary: 'No schema loaded.' };
    }
    const designStartedAt = Date.now();
    const designStatusTick = window.setInterval(() => {
      const seconds = Math.round((Date.now() - designStartedAt) / 1000);
      setStatus(`Running ML/RAG design engine for MongoDB schema… (${seconds}s — large schemas can take several minutes on hosted Studio)`);
    }, 2_000);
    try {
      setDesigningPlan(true);
      setStatus('Running ML/RAG design engine for MongoDB schema…');
      const designRequest = {
        model: designModel,
        ddl,
        dialect,
        ...profileFields,
        cardinalityOverrides,
        forceEmbedOverrides,
        embedDirectionOverrides,
        timeSeriesOverrides,
        csvSourcePath:
          designCsvFiles.length === 0 && csvSourcePath?.trim() ? csvSourcePath.trim() : undefined,
      };
      const promptsPromise = fetchMigrationPrompts(ddl, profileFields).catch(() => ({
        prompts: [] as MigrationArtifacts['prompts'],
        retrievalStrategy: undefined as string | undefined,
      }));
      const result =
        designCsvFiles.length > 0
          ? await runDesignWithCsv(designCsvFiles, designRequest)
          : await runDesign(designRequest);
      const promptBundle = await promptsPromise;
      const planJson = JSON.stringify(result.plan, null, 2);
      const meta = result.designMeta as DesignMeta;
      setSession((prev) => ({
        ...prev,
        ...(result.measuredModel && prev.model
          ? { model: mergeMeasuredModelStats(prev.model, result.measuredModel) }
          : {}),
        migrationArtifacts: {
          planJson,
          designReportMarkdown: result.designReport ?? prev.migrationArtifacts?.designReportMarkdown ?? '',
          prompts: promptBundle.prompts.length > 0 ? promptBundle.prompts : (prev.migrationArtifacts?.prompts ?? []),
          retrievalStrategy:
            promptBundle.retrievalStrategy
            ?? result.retrievalStrategy
            ?? prev.migrationArtifacts?.retrievalStrategy,
          designMeta: meta,
          transformationSummary: result.transformationSummary,
          modelTokenUsage: result.modelTokenUsage
            ? mergeModelTokenUsage(prev.migrationArtifacts?.modelTokenUsage ?? emptyModelTokenUsage(), result.modelTokenUsage)
            : prev.migrationArtifacts?.modelTokenUsage,
          generatedAt: new Date().toISOString(),
          repositories: prev.migrationArtifacts?.repositories,
          pipelineResult: prev.migrationArtifacts?.pipelineResult,
          apiArtifacts: result.apiArtifacts ?? null,
        },
        collectionPositions: initialCollectionPositions(
          result.plan as { collections: CollectionPlan[] },
          prev.positions,
          {},
          model,
        ),
        selectedCollection: null,
        schemaPhase: 'after',
        diagramViewMode: reconcileDiagramViewWithSchemaPhase('after', prev.diagramViewMode),
      }));
      const summary = formatTransformSummary(meta);
      let statusMessage: string;
      if (!meta.hasRowStats) {
        statusMessage = hasCardinalityOverrides
          ? `${summary}. Developer embed overrides applied where provided; add CSV or a .db file for measured row counts.`
          : `${summary}. Add CSV exports (or import a .db file) so embed/subset/bucket patterns can fold tables.`;
      } else {
        statusMessage = `${summary}. ${meta.csvEnriched ? 'CSV-enriched' : 'Introspection stats'} · ${result.retrievalStrategy ?? 'RAG'}.`;
      }
      setStatus(statusMessage);
      return {
        ok: true,
        summary: statusMessage,
      };
    } catch (e) {
      const message = describeApiError(e);
      setStatus(`Design failed: ${message}`);
      return { ok: false, summary: message };
    } finally {
      window.clearInterval(designStatusTick);
      setDesigningPlan(false);
    }
  };

  const handlePickDesignCsv = async () => {
    try {
      const pick = await pickCsvDirectory();
      if (!pick) return;
      setDesignCsvFiles(pick.files);
      setDesignCsvLabel(pick.label);
      setStatus(`Selected ${pick.files.length} CSV file(s) from ${pick.label} for design enrichment.`);
    } catch (e) {
      setStatus(`CSV folder pick failed: ${describeApiError(e)}`);
    }
  };

  const handleSchemaPhaseChange = (phase: SchemaPhase) => {
    setSession((prev) => ({
      ...prev,
      schemaPhase: phase,
      diagramViewMode: reconcileDiagramViewWithSchemaPhase(phase, prev.diagramViewMode),
    }));
    if (phase === 'after' && selectedTable && migrationPlan) {
      const collectionName = resolveCollectionNameForSqlTable(selectedTable, migrationPlan);
      if (collectionName) setSessionField('selectedCollection', collectionName);
    }
    const activeModel = designModel ?? model;
    const staleDynamoPlan =
      activeModel && migrationPlan ? isDynamoMigrationPlanStale(activeModel, migrationPlan) : false;
    if (
      phase === 'after'
      && activeModel
      && (!migrationPlan || !migrationArtifacts?.designMeta || staleDynamoPlan)
    ) {
      void handleGeneratePlan();
    }
  };

  const handleDiagramViewModeChange = (mode: DiagramViewMode) => {
    setSessionField('diagramViewMode', mode);
    if (mode === 'rel') {
      handleSchemaPhaseChange('before');
      return;
    }
    if (mode === 'mdb') {
      handleSchemaPhaseChange('after');
      return;
    }
    if (mode === 'split-horizontal' || mode === 'split-vertical') {
      const activeModel = designModel ?? model;
      const staleDynamoPlan =
        activeModel && migrationPlan ? isDynamoMigrationPlanStale(activeModel, migrationPlan) : false;
      if ((!migrationPlan || staleDynamoPlan) && activeModel) {
        void handleGeneratePlan();
      }
    }
  };

  const handleWorkflowPhaseChange = (phase: SchemaPhase) => {
    if (view !== 'diagram') {
      setSessionField('view', 'diagram');
    }
    handleSchemaPhaseChange(phase);
  };

  const handleExportMigrationStep = () => {
    if (view === 'migration' && migrationArtifacts) {
      return;
    }
    if (migrationArtifacts) {
      if (!migrationArtifacts.prompts?.length && ddl.trim()) {
        void (async () => {
          try {
            setExporting(true);
            setStatus('Loading RAG migration prompts…');
            const promptBundle = await fetchMigrationPrompts(ddl, profileFields);
            setSession((prev) => ({
              ...prev,
              view: 'migration',
              migrationArtifacts: prev.migrationArtifacts
                ? {
                    ...prev.migrationArtifacts,
                    prompts: promptBundle.prompts,
                    retrievalStrategy:
                      promptBundle.retrievalStrategy ?? prev.migrationArtifacts.retrievalStrategy,
                  }
                : null,
            }));
            setStatus(`Opened migration export · ${promptBundle.prompts.length} RAG prompt(s).`);
          } catch (e) {
            setSessionField('view', 'migration');
            setStatus(`Could not load RAG prompts: ${describeApiError(e)}`);
          } finally {
            setExporting(false);
          }
        })();
        return;
      }
      setSessionField('view', 'migration');
      return;
    }
    void handleAiExport();
  };

  const handlePlanJsonChange = (planJson: string) => {
    setSession((prev) => ({
      ...prev,
      migrationArtifacts: {
        planJson,
        designReportMarkdown: prev.migrationArtifacts?.designReportMarkdown ?? '',
        prompts: prev.migrationArtifacts?.prompts ?? [],
        retrievalStrategy: prev.migrationArtifacts?.retrievalStrategy,
        generatedAt: prev.migrationArtifacts?.generatedAt ?? new Date().toISOString(),
        repositories: prev.migrationArtifacts?.repositories,
        pipelineResult: prev.migrationArtifacts?.pipelineResult,
      },
    }));
  };

  const handleAiExport = async () => {
    if (!designModel) return;
    try {
      setExporting(true);
      setStatus('Generating AI-powered migration export…');
      const result = await exportMigration(designModel, profileFields, ddl, {
        dialect,
        cardinalityOverrides,
        forceEmbedOverrides,
        embedDirectionOverrides,
        timeSeriesOverrides,
      });
      const promptsResult = await exportPrompts(ddl, profileFields);
      const promptBundle = mapPromptExportResponse(promptsResult);
      const artifacts: MigrationArtifacts = mergeAtlasHaIntoArtifacts(
        {
          planJson: JSON.stringify(result.migrationPlanJson ?? result.plan, null, 2),
          designReportMarkdown: enrichDesignReportMarkdown(result.designReportMarkdown ?? ''),
          prompts: promptBundle.prompts,
          retrievalStrategy: promptBundle.retrievalStrategy,
          generatedAt: new Date().toISOString(),
          apiArtifacts: result.apiArtifacts ?? undefined,
        },
        haClusterInputsWithDefaults(haClusterInputs, recommendedAtlasTierId),
      );
      setSession((prev) => ({ ...prev, migrationArtifacts: artifacts, view: 'migration' }));
      setStatus(`Generated migration plan, design report, and ${artifacts.prompts.length} RAG prompts.`);
    } catch (e) {
      setStatus(`Export failed: ${describeApiError(e)}`);
    } finally {
      setExporting(false);
    }
  };

  const handlePipelineComplete = (result: PipelineRunResult) => {
    if (result.migrationPlanJson && result.designReportMarkdown) {
      const plan = result.migrationPlanJson as MigrationPlan;
      const meta = designModel ? designMetaFromPlan(designModel, plan) : undefined;
      setSession((prev) => ({
        ...prev,
        migrationArtifacts: mergeAtlasHaIntoArtifacts(
          {
            planJson: JSON.stringify(result.migrationPlanJson, null, 2),
            designReportMarkdown: enrichDesignReportMarkdown(result.designReportMarkdown),
            prompts: [],
            retrievalStrategy: result.retrievalStrategy,
            designMeta: meta,
            modelTokenUsage: result.modelTokenUsage
              ? mergeModelTokenUsage(prev.migrationArtifacts?.modelTokenUsage ?? emptyModelTokenUsage(), result.modelTokenUsage)
              : prev.migrationArtifacts?.modelTokenUsage,
            generatedAt: new Date().toISOString(),
            pipelineResult: {
              ok: result.ok,
              imports: result.imports.map((i) => ({
                collection: i.collection,
                ok: i.ok,
                insertedCount: i.insertedCount,
                error: i.error,
              })),
              outDir: result.paths.outDir,
            },
            apiArtifacts: result.apiArtifacts ?? undefined,
          },
          haClusterInputsWithDefaults(prev.haClusterInputs, recommendedAtlasTierId),
        ),
      }));
      if (ddl.trim()) {
        void fetchMigrationPrompts(ddl, profileFields)
          .then((promptBundle) => {
            setSession((prev) => ({
              ...prev,
              migrationArtifacts: prev.migrationArtifacts
                ? {
                    ...prev.migrationArtifacts,
                    prompts: promptBundle.prompts,
                    retrievalStrategy:
                      promptBundle.retrievalStrategy ?? prev.migrationArtifacts.retrievalStrategy,
                  }
                : null,
            }));
          })
          .catch(() => undefined);
      }
    }
    setStatus(result.ok ? 'Full pipeline completed.' : `Pipeline finished with errors: ${result.errors.join('; ')}`);
  };

  const handleSignOffExport = () => {
    if (!migrationArtifacts?.planJson) return;
    downloadJson('migration-plan.json', {
      ...(migrationPlan ?? JSON.parse(migrationArtifacts.planJson)),
      managerReview: managerReviewAcceptances ?? undefined,
    });
    if (migrationArtifacts.designReportMarkdown?.trim()) {
      downloadText(
        'design-report.md',
        enrichDesignReportMarkdown(migrationArtifacts.designReportMarkdown),
        'text/markdown',
      );
    }
    setStatus('Migration blueprint exported (plan + design report).');
  };

  const handleClearSession = () => {
    const next = defaultSessionState();
    setSession(next);
    saveSessionState(next);
    setSchemaImportModalOpen(true);
    setSchemaImportUserOpened(false);
    setStatus('Session cleared.');
  };

  const copilotWorkflowHandlers = useMemo<CopilotWorkflowHandlers>(
    () => ({
      clearSession: () => {
        handleClearSession();
      },
      importSchemaDdl: async ({ ddl: ddlText, dialect: importDialect }) => {
        try {
          setStatus('Importing schema…');
          const resolvedDialect = importDialect ?? dialect;
          const { model: importedModel, inferred, dialect: importResolvedDialect } = await importDdl(
            ddlText,
            resolvedDialect,
          );
          if (importResolvedDialect !== resolvedDialect) {
            setSessionField('dialect', importResolvedDialect);
          }
          await applySchema(ddlText, importedModel, inferred?.profileId);
          return {
            ok: true,
            summary: `Step 1 complete: imported ${importedModel.tables.length} table(s).`,
            delta: [`tables: ${importedModel.tables.length}`],
          };
        } catch (e) {
          const summary = describeApiError(e);
          setStatus(`Import failed: ${summary}`);
          return { ok: false, summary };
        }
      },
      importBuiltinExample: async (exampleId) => {
        try {
          setStatus('Loading built-in example…');
          const result = await importBuiltinExample(exampleId);
          setSessionField('dialect', result.dialect);
          setSessionField('ddl', result.ddl);
          const nextProfileId = result.suggestedProfileId ?? result.inferred?.profileId;
          await applySchema(result.ddl, result.model, nextProfileId);
          return {
            ok: true,
            summary: `Step 1 complete: loaded example "${result.label}" (${result.model.tables.length} tables).`,
            delta: [`example: ${exampleId}`, `tables: ${result.model.tables.length}`],
          };
        } catch (e) {
          const summary = describeApiError(e);
          setStatus(`Example import failed: ${summary}`);
          return { ok: false, summary };
        }
      },
      refreshDesign: async () => {
        const outcome = await handleGeneratePlan();
        if (!outcome.ok) return outcome;
        return {
          ok: true,
          summary: `Step 2 complete: Refresh design finished. ${outcome.summary}`,
          delta: ['design refreshed'],
        };
      },
      runPipeline: () => {
        if (!model) {
          return {
            ok: false,
            summary: 'No schema loaded. Import SQL and refresh design before running the pipeline.',
          };
        }
        setPipelineOpen(true);
        return {
          ok: true,
          summary: 'Step 3 complete: Opened Run pipeline panel. Confirm settings, then click Run.',
          delta: ['pipeline modal open'],
        };
      },
    }),
    [applySchema, dialect, handleGeneratePlan, model],
  );

  const diagramLegend = useMemo(() => {
    if (view !== 'diagram' || uiRole !== 'developer') return null;
    const sqlLegend =
      model ? (
        <FooterDiagramLegend
          variant="sql"
          stats={`${model.tables.length} tbl · ${model.relationships.length} rel`}
        />
      ) : null;
    const mongoLegend =
      migrationPlan ? (
        <FooterDiagramLegend
          variant="mongo"
          stats={`${migrationPlan.collections.length} coll · ${edgesForPlan(migrationPlan).length} link${edgesForPlan(migrationPlan).length === 1 ? '' : 's'}`}
        />
      ) : null;

    if (isDualDiagramView(diagramViewMode)) {
      if (!sqlLegend && !mongoLegend) return null;
      return (
        <span className="diagram-footer-legend-dual">
          {sqlLegend}
          {sqlLegend && mongoLegend ? ' · ' : null}
          {mongoLegend}
        </span>
      );
    }
    if (diagramViewMode === 'rel' && model) return sqlLegend;
    if (diagramViewMode === 'mdb' && migrationPlan) return mongoLegend;
    return null;
  }, [view, uiRole, diagramViewMode, model, migrationPlan]);

  return (
    <AuthGate>
    <CopilotProvider
      model={model}
      plan={migrationPlan}
      cardinalityOverrides={cardinalityOverrides}
      forceEmbedOverrides={forceEmbedOverrides}
      copilotWidth={copilotWidth}
      onCopilotWidthChange={(width) => setSessionField('copilotWidth', width)}
      onApplyMutations={handleCopilotMutations}
      onClearOverrides={handleClearCopilotOverrides}
      onReRunPipeline={() => setPipelineOpen(true)}
      workflowHandlers={copilotWorkflowHandlers}
      managerCostInputs={managerCostInputs}
      haClusterInputs={haClusterInputs}
      recommendedAtlasTierId={recommendedAtlasTierId}
      onSizingAtlasHints={(patch) =>
        setSession((prev) => ({
          ...prev,
          sizingAtlasHints: mergeSizingAtlasHints(prev.sizingAtlasHints, patch),
        }))
      }
    >
    <HaAssistantProvider
      inputs={haClusterInputs}
      onChange={(inputs) => setSessionField('haClusterInputs', inputs)}
    >
    <SizingAssistantStudioBridge
      model={model}
      plan={migrationPlan}
      managerCostInputs={managerCostInputs}
      profileId={profileId}
      customProfile={customProfile}
      profiles={profiles}
      sizingAtlasHints={session.sizingAtlasHints}
    >
    <CopilotHotkeys />
    <div
      className={uiRole === 'manager' ? 'app-root app--manager' : 'app-root'}
    >
      <header className="app-header">
        <MongoLogo />
        <div className="app-header__actions">
          {access.enabled ? (
            <div className="auth-user">
              <span>{access.userName}</span>
              <button type="button" className="tertiary" onClick={access.logout}>
                {t('header.signOut')}
              </button>
            </div>
          ) : null}
          <a className="terms-link" href="/help">
            {t('header.help')}
          </a>
          <a className="terms-link" href="/terms">
            {t('header.terms')}
          </a>
        </div>
      </header>
      <div className="app-shell">
      <StudioNavRail
        active={activeNav}
        onSelect={handleNavSelect}
        copilotAvailable={uiRole === 'developer'}
        shellAvailable={uiRole === 'developer'}
        aggregationAvailable={uiRole === 'developer'}
        queryAvailable={uiRole === 'developer'}
        changelogAvailable={uiRole === 'developer'}
        schemaCreatorAvailable={uiRole === 'developer'}
        rolesAvailable={access.canSwitchUiRole}
      />
      <div className="app-body">
        {view === 'shell' && uiRole === 'developer' ? (
          <MongoShellView />
        ) : view === 'aggregation' && uiRole === 'developer' ? (
          <AggregationBuilderView />
        ) : view === 'query' && uiRole === 'developer' ? (
          <VisualQueryView />
        ) : view === 'changelog' && uiRole === 'developer' ? (
          <ChangelogView />
        ) : view === 'schemaCreator' && uiRole === 'developer' ? (
          <SchemaCreatorView
            initialModel={model}
            creatorModel={schemaCreatorModel}
            positions={schemaCreatorPositions}
            viewport={schemaCreatorViewport}
            onCreatorModelChange={handleSchemaCreatorModelChange}
            onPositionsChange={handleSchemaCreatorPositionsChange}
            onViewportChange={handleSchemaCreatorViewportChange}
            onApplyAsBeforeSql={async (nextDdl, nextModel) => {
              await applySchema(nextDdl, nextModel);
              setActiveNav('schema');
              setStatus(`Schema Creator applied ${nextModel.tables.length} tables as Before · SQL.`);
            }}
          />
        ) : view === 'diagram' ? (
          uiRole === 'manager' ? (
            <ManagerView
              model={model}
              migrationPlan={migrationPlan}
              migrationArtifacts={migrationArtifacts}
              schemaPhase={schemaPhase}
              sidebarWidth={sidebarWidth}
              onSidebarWidthChange={(width) => setSessionField('sidebarWidth', width)}
              onSchemaPhaseChange={handleSchemaPhaseChange}
              onRunPipeline={() => setPipelineOpen(true)}
              onGenerateReport={() => void handleAiExport()}
              onSignOffExport={handleSignOffExport}
              onOpenMigrationView={() => setSessionField('view', 'migration')}
              exporting={exporting}
              statusMessage={status}
              pipelineOpen={pipelineOpen}
              profileInfo={profileInfo}
              managerReviewAcceptances={managerReviewAcceptances}
              onReviewAcceptancesChange={(acceptances) =>
                setSessionField('managerReviewAcceptances', acceptances)
              }
              managerCostInputs={managerCostInputs}
              onManagerCostInputsChange={(inputs) => setSessionField('managerCostInputs', inputs)}
              dialects={dialects}
              dialect={dialect}
              ddl={ddl}
              apiConnected={apiConnected}
              onDialectChange={(value) => setSessionField('dialect', value)}
              onDdlChange={(value) => setSessionField('ddl', value)}
              onImportQuery={() => void handleImportQuery()}
              onAddQuery={() => void handleAddQuery()}
              onImportLive={handleImportLive}
              status={status}
              agentReady={liveAgentReady}
              agentWaiting={liveAgentWaiting}
              requireAgent={studioHosted}
              onSchemaFiles={(files) => void handleSchemaFilesUpload(files)}
              onImportBuiltinExample={(id) => void handleImportBuiltinExample(id)}
            />
          ) : (
          <ResizableSplit
            sidebarWidth={sidebarWidth}
            onSidebarWidthChange={(width) => setSessionField('sidebarWidth', width)}
            stackedSidebarMode={!model ? 'import' : 'default'}
            sidebar={
              <div className="sidebar-scroll">
                {schemaPhase === 'before' ? (
                  <>
                    <CollapsiblePanel
                      title={t('sidebar.schemaImport')}
                      open={schemaImportPanelOpen}
                      onOpenChange={setSchemaImportPanelOpen}
                    >
                      <SchemaImportPanel
                        dialects={dialects}
                        dialect={dialect}
                        ddl={ddl}
                        apiConnected={apiConnected}
                        onDialectChange={(value) => setSessionField('dialect', value)}
                        onDdlChange={(value) => setSessionField('ddl', value)}
                        onImportQuery={() => void handleImportQuery()}
                        onAddQuery={() => void handleAddQuery()}
                        onImportLive={handleImportLive}
                        status={status}
                        agentReady={liveAgentReady}
                        agentWaiting={liveAgentWaiting}
                        requireAgent={studioHosted}
                        onSchemaFiles={(files) => void handleSchemaFilesUpload(files)}
                        onImportBuiltinExample={(id) => void handleImportBuiltinExample(id)}
                        onRequestSidebarWidth={handleSchemaImportSidebarWidth}
                        framed={false}
                      />
                    </CollapsiblePanel>
                    {model ? (
                      <>
                        <CollapsiblePanel
                          id={EMBED_OVERRIDES_PANEL_ID}
                          title={t('sidebar.embedOverrides')}
                          open={embedOverridesPanelOpen}
                          onOpenChange={setEmbedOverridesPanelOpen}
                        >
                          <CardinalityOverridesPanel
                            model={model}
                            overrides={cardinalityOverrides}
                            forceEmbedOverrides={forceEmbedOverrides}
                            embedDirectionOverrides={embedDirectionOverrides}
                            onChange={handleCardinalityOverridesChange}
                          />
                        </CollapsiblePanel>
                        <CollapsiblePanel
                          title={t('sidebar.timeSeries')}
                          open={timeSeriesOverridesPanelOpen}
                          onOpenChange={setTimeSeriesOverridesPanelOpen}
                        >
                          <TimeSeriesOverridesPanel
                            model={model}
                            overrides={timeSeriesOverrides}
                            onChange={handleTimeSeriesOverridesChange}
                          />
                        </CollapsiblePanel>
                        <details
                          className="panel panel-dropdown"
                          open={canvasPanelOpen}
                          onToggle={(e) => setSessionField('canvasPanelOpen', e.currentTarget.open)}
                        >
                          <summary className="panel-dropdown__summary">{t('sidebar.sqlTables')}</summary>
                          <div className="panel-dropdown__body">
                            <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.85rem' }}>
                              <input
                                type="checkbox"
                                checked={snapToGrid}
                                onChange={(e) => setSessionField('snapToGrid', e.target.checked)}
                              />
                              {t('sidebar.snapToGrid')}
                            </label>
                            <ul className="canvas-table-list">
                              {model.tables.map((t) => (
                                <li
                                  key={t.name}
                                  className={selectedTable === t.name ? 'selected' : ''}
                                  onClick={() => handleSelectSqlTable(t.name)}
                                >
                                  <span>{t.name}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </details>
                        {selectedTableModel ? (
                          <div style={{ marginBottom: '0.75rem' }}>
                            <TableDetails
                              table={selectedTableModel}
                              incoming={incomingReferences}
                              onClose={() => setSessionField('selectedTable', null)}
                              onDelete={handleDelete}
                            />
                          </div>
                        ) : null}
                      </>
                    ) : null}
                  </>
                ) : (
                  <>
                    <CollapsiblePanel title={t('sidebar.mongoTarget')} defaultOpen>
                      <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', opacity: 0.85 }}>
                        {t('sidebar.mongoTargetHint')}
                      </p>
                      <p className="pipeline-hint" style={{ margin: '0 0 0.5rem' }}>
                        {t('sidebar.mongoCsvHint')}
                      </p>
                      <div className="button-row" style={{ marginBottom: '0.5rem' }}>
                        <button type="button" className="secondary" onClick={() => void handlePickDesignCsv()}>
                          {t('sidebar.chooseCsvs')}
                        </button>
                      </div>
                      {designCsvLabel && designCsvFiles.length > 0 ? (
                        <p style={{ margin: '0 0 0.5rem', fontSize: '0.72rem', opacity: 0.85 }}>
                          {designCsvLabel} · {designCsvFiles.length} file(s)
                        </p>
                      ) : csvSourcePath ? (
                        <p style={{ margin: '0 0 0.5rem', fontSize: '0.72rem', opacity: 0.85 }}>
                          Server CSV path: {csvSourcePath}
                        </p>
                      ) : null}
                      <textarea
                        value={migrationArtifacts?.planJson ?? ''}
                        onChange={(e) => handlePlanJsonChange(e.target.value)}
                        placeholder={t('sidebar.planPlaceholder')}
                        rows={10}
                        spellCheck={false}
                      />
                      <div className="button-row">
                        <button
                          type="button"
                          className="primary"
                          onClick={() => void handleGeneratePlan()}
                          disabled={!model || designingPlan}
                        >
                          {designingPlan ? t('sidebar.designing') : t('sidebar.refreshDesign')}
                        </button>
                        {migrationPlan ? (
                          <button
                            type="button"
                            className="secondary"
                            onClick={() =>
                              downloadJson('migration-plan.json', {
                                ...(migrationPlan ?? JSON.parse(migrationArtifacts!.planJson)),
                                managerReview: managerReviewAcceptances ?? undefined,
                              })
                            }
                          >
                            {t('sidebar.downloadPlan')}
                          </button>
                        ) : null}
                      </div>
                    </CollapsiblePanel>
                    <CollapsiblePanel title={t('sidebar.transformation')} defaultOpen>
                      <TransformationSummaryPanel
                        summary={migrationArtifacts?.transformationSummary ?? null}
                        onRefresh={() => void handleRefreshExplanation()}
                        refreshing={explainingSummary}
                        framed={false}
                        onGoToEmbedOverrides={model ? handleGoToEmbedOverrides : undefined}
                      />
                    </CollapsiblePanel>
                    <details
                      className="panel panel-dropdown"
                      open={canvasPanelOpen}
                      onToggle={(e) => setSessionField('canvasPanelOpen', e.currentTarget.open)}
                    >
                      <summary className="panel-dropdown__summary">{t('sidebar.mongoCollections')}</summary>
                      <div className="panel-dropdown__body">
                        <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.85rem' }}>
                          <input
                            type="checkbox"
                            checked={snapToGrid}
                            onChange={(e) => setSessionField('snapToGrid', e.target.checked)}
                          />
                          {t('sidebar.snapToGrid')}
                        </label>
                        {migrationPlan ? (
                          <ul className="canvas-table-list">
                            {migrationPlan.collections.map((c) => (
                              <li
                                key={c.name}
                                className={selectedCollection === c.name ? 'selected' : ''}
                                title="Double-click for collection plan graph"
                                onClick={() => setSessionField('selectedCollection', c.name)}
                                onDoubleClick={() => setJsonCrackCollection(c)}
                              >
                                <span>{c.name}</span>
                                <span style={{ opacity: 0.6, fontSize: '0.7rem' }}>{c.sourceTable}</span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    </details>
                    {selectedCollectionPlan ? (
                      <div style={{ marginBottom: '0.75rem' }}>
                        <StudioErrorBoundary label="Collection inspector">
                          <CollectionDetails
                            collection={selectedCollectionPlan}
                            schemaFields={selectedCollectionSchemaFields}
                            viewMode={collectionInspectorView}
                            onViewModeChange={(mode) => setSessionField('collectionInspectorView', mode)}
                            onClose={() => setSessionField('selectedCollection', null)}
                          />
                        </StudioErrorBoundary>
                      </div>
                    ) : null}
                  </>
                )}

                <div id="studio-sizing-panel">
                  <ManagerCostPanel
                    variant="developer"
                    model={model}
                    migrationPlan={migrationPlan}
                    inputs={managerCostInputs}
                    onChange={(inputs) => setSessionField('managerCostInputs', inputs)}
                    sizingPanelOpen={sizingCostPanelOpen}
                    onSizingPanelOpenChange={setSizingCostPanelOpen}
                  />
                </div>
                <HighAvailabilityPanelConnected
                  inputs={haClusterInputsWithDefaults(haClusterInputs, recommendedAtlasTierId)}
                  onChange={(inputs) => setSessionField('haClusterInputs', inputs)}
                  recommendedTierId={recommendedAtlasTierId}
                  open={haPanelOpen}
                  onOpenChange={setHaPanelOpen}
                />

                {schemaPhase === 'before' ? (
                  <CollapsiblePanel title={t('sidebar.shareDiagram')}>
                    <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', opacity: 0.85 }}>
                      {t('sidebar.shareSqlHint')}
                    </p>
                    <div className="button-row column">
                      <button type="button" className="secondary block" onClick={handleExportDiagram} disabled={!model}>
                        {t('sidebar.exportDiagram')}
                      </button>
                      <button type="button" className="secondary block" onClick={() => diagramFileInputRef.current?.click()}>
                        {t('sidebar.importDiagram')}
                      </button>
                      <input
                        ref={diagramFileInputRef}
                        type="file"
                        accept=".json"
                        hidden
                        aria-hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleImportDiagram(f);
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </CollapsiblePanel>
                ) : (
                  <CollapsiblePanel title={t('sidebar.shareDiagram')}>
                    <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', opacity: 0.85 }}>
                      {t('sidebar.shareMongoHint')}
                    </p>
                    <div className="button-row column">
                      <button
                        type="button"
                        className="secondary block"
                        onClick={handleExportMongoDiagram}
                        disabled={!migrationPlan}
                      >
                        {t('sidebar.exportDiagram')}
                      </button>
                      <button
                        type="button"
                        className="secondary block"
                        onClick={() => mongoDiagramFileInputRef.current?.click()}
                      >
                        {t('sidebar.importDiagram')}
                      </button>
                      <input
                        ref={mongoDiagramFileInputRef}
                        type="file"
                        accept=".json"
                        hidden
                        aria-hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleImportMongoDiagram(f);
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </CollapsiblePanel>
                )}

                <CollapsiblePanel title={t('sidebar.pipelineHistory')}>
                  <PipelineHistoryPanel onLoadExecution={handleLoadPipelineExecution} framed={false} />
                </CollapsiblePanel>

                <CollapsiblePanel title={t('sidebar.session')}>
                  <p style={{ margin: '0 0 0.5rem', fontSize: '0.75rem', opacity: 0.8 }}>
                    {t('sidebar.sessionHint')}
                  </p>
                  <button type="button" className="danger secondary block" onClick={handleClearSession}>
                    {t('sidebar.clearSession')}
                  </button>
                </CollapsiblePanel>
              </div>
            }
            main={
              <WorkspaceCanvasShell>
              <>
                <div className="schema-phase-bar">
                  <MigrationWorkflowBar
                    phase={schemaPhase}
                    diagramViewMode={diagramViewMode}
                    onPhaseChange={handleWorkflowPhaseChange}
                    hasAfter={Boolean(migrationPlan)}
                    hasModel={Boolean(model)}
                    designingPlan={designingPlan}
                    exporting={exporting}
                    exportActive={false}
                    onImportDdl={openSchemaImportDialog}
                    onExportMigration={handleExportMigrationStep}
                    onRunPipeline={() => setPipelineOpen(true)}
                  />
                  {(diagramViewMode === 'mdb' || isDualDiagramView(diagramViewMode)) &&
                  migrationPlan ? (
                    <span className="schema-phase-bar__meta">
                      {migrationArtifacts?.designMeta
                        ? formatTransformSummary(migrationArtifacts.designMeta)
                        : `${migrationPlan.collections.length} collections`}
                      {' · '}
                      profile {migrationPlan.profileId}
                      {migrationArtifacts?.designMeta && !migrationArtifacts.designMeta.hasRowStats ? (
                        <span className="schema-phase-bar__warn">
                          {' · '}
                          {hasCardinalityOverrides ? 'developer overrides applied' : 'add CSV for folding'}
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                </div>
                <div className="diagram-workspace">
                  <div className="diagram-view-dock" aria-label="Diagram layout">
                    <DiagramViewSelector
                      mode={diagramViewMode}
                      onChange={handleDiagramViewModeChange}
                      disabled={!model}
                    />
                  </div>
                  <div className="diagram-workspace__canvases">
                  {(() => {
                    const sqlCanvas = (
                      <SchemaCanvasWithCopilot
                        model={model}
                        snapToGrid={snapToGrid}
                        connectionType={relationshipConnectionType}
                        relationshipNotation={relationshipNotation}
                        onConnectionTypeChange={(type) => setSessionField('relationshipConnectionType', type)}
                        onRelationshipNotationChange={(notation) =>
                          setSessionField('relationshipNotation', notation)
                        }
                        onPositionsChange={(p) => setSessionField('positions', p)}
                        positions={positions}
                        selectedTable={selectedTable}
                        onSelectTable={handleSelectSqlTable}
                      />
                    );
                    const mongoCanvas = (
                      <MongoSchemaCanvas
                        plan={migrationPlan}
                        snapToGrid={snapToGrid}
                        connectionType={relationshipConnectionType}
                        relationshipNotation={relationshipNotation}
                        onConnectionTypeChange={(type) => setSessionField('relationshipConnectionType', type)}
                        onRelationshipNotationChange={(notation) =>
                          setSessionField('relationshipNotation', notation)
                        }
                        onPositionsChange={(p) => setSessionField('collectionPositions', p)}
                        positions={effectiveCollectionPositions}
                        selectedCollection={selectedCollection}
                        onSelectCollection={(name) => setSessionField('selectedCollection', name)}
                        onCollectionDoubleClick={(plan) => setJsonCrackCollection(plan)}
                        expandedFieldPaths={collectionFieldExpandedPaths}
                        onToggleFieldPath={toggleCollectionFieldPath}
                        onGeneratePlan={() => void handleGeneratePlan()}
                        generating={designingPlan}
                        model={model}
                      />
                    );

                    if (isDualDiagramView(diagramViewMode)) {
                      return (
                        <DiagramDualCanvasLayout
                          mode={diagramViewMode}
                          sqlPane={sqlCanvas}
                          mongoPane={mongoCanvas}
                          dualSplitBottomHeight={diagramDualSplitBottomHeight}
                          onDualSplitBottomHeightChange={(height) =>
                            setSessionField('diagramDualSplitBottomHeight', height)
                          }
                          dualSplitLeftWidth={diagramDualSplitLeftWidth}
                          onDualSplitLeftWidthChange={(width) =>
                            setSessionField('diagramDualSplitLeftWidth', width)
                          }
                        />
                      );
                    }
                    if (diagramViewMode === 'mdb') {
                      return mongoCanvas;
                    }
                    return sqlCanvas;
                  })()}
                  </div>
                </div>
                <DiagramStatusFooter status={status} legend={diagramLegend} />
              </>
              </WorkspaceCanvasShell>
            }
          />
          )
        ) : (
          <WorkspaceCanvasShell>
            <main className="migration-export-shell">
              <div className="schema-phase-bar">
                <MigrationWorkflowBar
                  phase={schemaPhase}
                  diagramViewMode={diagramViewMode}
                  onPhaseChange={handleWorkflowPhaseChange}
                  hasAfter={Boolean(migrationPlan)}
                  hasModel={Boolean(model)}
                  designingPlan={designingPlan}
                  exporting={exporting}
                  exportActive
                  onImportDdl={openSchemaImportDialog}
                  onExportMigration={handleExportMigrationStep}
                  onRunPipeline={() => setPipelineOpen(true)}
                />
              </div>
              {migrationArtifacts ? (
                <MigrationArtifactsView
                  artifacts={migrationArtifacts}
                  onChange={(next) => setSessionField('migrationArtifacts', next)}
                  haClusterInputs={haClusterInputsWithDefaults(haClusterInputs, recommendedAtlasTierId)}
                />
              ) : null}
              <DiagramStatusFooter status={status} />
            </main>
          </WorkspaceCanvasShell>
        )}
      </div>

      {designModel ? (
        <PipelinePanelConnected
          open={pipelineOpen}
          onClose={() => setPipelineOpen(false)}
          model={designModel}
          ddl={ddl}
          profileFields={profileFields}
          cardinalityOverrides={cardinalityOverrides}
          forceEmbedOverrides={forceEmbedOverrides}
          embedDirectionOverrides={embedDirectionOverrides}
          timeSeriesOverrides={timeSeriesOverrides}
          dialect={pipelineDialect}
          dialectLabel={dialectLabel}
          csvSourcePath={csvSourcePath}
          onCsvSourcePathChange={(path) => setSessionField('csvSourcePath', path)}
          initialCsvFiles={designCsvFiles}
          initialCsvLabel={designCsvLabel}
          onComplete={handlePipelineComplete}
        />
      ) : null}

      <SchemaImportModal
        open={schemaImportModalOpen}
        dialects={dialects}
        dialect={dialect}
        ddl={ddl}
        apiConnected={apiConnected}
        onDialectChange={(value) => setSessionField('dialect', value)}
        onDdlChange={(value) => setSessionField('ddl', value)}
        onImportQuery={() => void handleImportQuery()}
        onAddQuery={() => void handleAddQuery()}
        onImportLive={handleImportLive}
        status={status}
        agentReady={liveAgentReady}
        agentWaiting={liveAgentWaiting}
        requireAgent={studioHosted}
        onSchemaFiles={(files) => void handleSchemaFilesUpload(files)}
        onImportBuiltinExample={(id) => void handleImportBuiltinExample(id)}
        onClose={closeSchemaImportDialog}
      />

      <JsonCrackCollectionModal
        open={jsonCrackCollection != null}
        collection={jsonCrackCollection}
        onClose={() => setJsonCrackCollection(null)}
      />
      <CustomTelemetryModal
        open={customTelemetryOpen}
        initial={customTelemetryInitial}
        onClose={() => setCustomTelemetryOpen(false)}
        onApply={(profile, input) => {
          setSession((prev) => {
            const migrationArtifacts = prev.migrationArtifacts
              ? {
                  ...prev.migrationArtifacts,
                  planJson: patchMigrationPlanJsonWithProfile(prev.migrationArtifacts.planJson, profile),
                  repositories: undefined,
                }
              : prev.migrationArtifacts;
            return {
              ...prev,
              profileId: 'custom',
              customProfile: profile,
              customTelemetryInput: input,
              migrationArtifacts,
            };
          });
          setStatus(
            `Custom profile: ${profile.telemetry.readPercent}:${profile.telemetry.writePercent} R:W, readPreference=${profile.readPreference}, compression=${profile.compression}.`,
          );
        }}
      />
      </div>
    </div>
    </SizingAssistantStudioBridge>
    </HaAssistantProvider>
    </CopilotProvider>
    </AuthGate>
  );
}
