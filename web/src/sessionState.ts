import type { DiagramViewMode } from './diagramViewMode';
import {
  diagramViewModeFromSchemaPhase,
  parseDiagramViewMode,
  reconcileDiagramViewWithSchemaPhase,
} from './diagramViewMode';
import type { SqlStructuralModel } from './types';
import type { CardinalityOverrides, EmbedDirectionOverrides, ForceEmbedOverrides } from './cardinalityOverrides';
import type { TimeSeriesOverrides } from './timeSeriesOverrides';
import type { RelationshipConnectionType, RelationshipNotation } from './relationshipDisplay';
import type { CustomProfileInput, WorkloadProfile } from './customProfileShared';
import type { HaClusterInputs } from '../../src/atlas/atlasClusterTopology.ts';
import { DEFAULT_HA_CLUSTER_INPUTS, haClusterInputsWithDefaults } from './ha/defaultHaClusterInputs';
import { DEFAULT_MANAGER_COST_INPUTS, type ManagerCostInputs } from './managerCostEstimate';
import {
  COPILOT_WIDTH_DEFAULT,
  SIDEBAR_WIDTH_DEFAULT,
  SIDEBAR_WIDTH_MAX,
  COPILOT_WIDTH_MAX,
} from './layoutConstants.js';

const STORAGE_KEY_PREFIX = 'hvymetl-session-v1';

function sessionStorageKey(userId?: string): string {
  return userId ? `${STORAGE_KEY_PREFIX}:${userId}` : STORAGE_KEY_PREFIX;
}

function clampPanelWidth(value: unknown, fallback: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(1, Math.round(value)));
}

export type PromptArtifact = {
  fileName: string;
  content: string;
};

export type RepositoryArtifact = {
  language: string;
  languageLabel: string;
  driverName: string;
  files: { relativePath: string; content: string }[];
  generatedAt: string;
};

export type MigrationArtifacts = {
  planJson: string;
  designReportMarkdown: string;
  prompts: PromptArtifact[];
  retrievalStrategy?: string;
  generatedAt: string;
  modelTokenUsage?: import('./modelUsage').ModelTokenUsage;
  designMeta?: {
    sqlTableCount: number;
    collectionCount: number;
    foldedTableCount: number;
    foldedTables: string[];
    csvEnriched: boolean;
    hasRowStats: boolean;
  };
  transformationSummary?: import('./transformationSummaryTypes').TransformationSummary;
  repositories?: RepositoryArtifact;
  pipelineResult?: {
    ok: boolean;
    imports: { collection: string; ok: boolean; insertedCount?: number; error?: string }[];
    outDir: string;
  };
  apiArtifacts?: import('./api').ApiArtifactBundleInfo;
  atlasHa?: {
    provisioningGuideMd: string;
    clusterCreateJson: string;
    generatedAt: string;
    inputsSnapshot: HaClusterInputs;
  };
};

export type AppView = 'diagram' | 'migration' | 'shell' | 'aggregation' | 'query' | 'schemaCreator' | 'changelog';

export type SchemaPhase = 'before' | 'after';

export const DIAGRAM_DUAL_SPLIT_BOTTOM_DEFAULT = 320;
export const DIAGRAM_DUAL_SPLIT_LEFT_DEFAULT = 480;

/** Developer keeps the full engineering UI; manager shows a simplified executive dashboard. */
export type UiRole = 'developer' | 'manager';

export type ManagerReviewAcceptances = {
  planGeneratedAt: string;
  acceptedCollectionNames: string[];
  rejectedTables?: {
    collectionName: string;
    tableName: string;
    reason: string;
    decidedAt: string;
  }[];
  auditEntries?: {
    id: string;
    action: 'accepted_collection' | 'accepted_all' | 'rejected_table';
    collectionName: string;
    tableName?: string;
    reason?: string;
    decidedAt: string;
  }[];
};

export type SessionState = {
  profileId: string;
  dialect: string;
  ddl: string;
  model: SqlStructuralModel | null;
  positions: Record<string, { x: number; y: number }>;
  collectionPositions: Record<string, { x: number; y: number }>;
  /** In-progress Schema Creator draft (survives nav away/back). */
  schemaCreatorModel: SqlStructuralModel | null;
  schemaCreatorPositions: Record<string, { x: number; y: number }>;
  schemaCreatorViewport: { x: number; y: number; zoom: number } | null;
  snapToGrid: boolean;
  selectedTable: string | null;
  selectedCollection: string | null;
  /** Sidebar collection inspector: field table vs raw plan JSON. */
  collectionInspectorView: 'table' | 'json';
  schemaPhase: SchemaPhase;
  diagramViewMode: DiagramViewMode;
  diagramDualSplitBottomHeight: number;
  diagramDualSplitLeftWidth: number;
  view: AppView;
  migrationArtifacts: MigrationArtifacts | null;
  sidebarWidth: number;
  copilotWidth: number;
  canvasPanelOpen: boolean;
  csvSourcePath: string | null;
  relationshipConnectionType: RelationshipConnectionType;
  relationshipNotation: RelationshipNotation;
  customProfile: WorkloadProfile | null;
  customTelemetryInput: CustomProfileInput | null;
  uiRole: UiRole;
  managerReviewAcceptances: ManagerReviewAcceptances | null;
  managerCostInputs: ManagerCostInputs;
  haClusterInputs: HaClusterInputs;
  cardinalityOverrides: CardinalityOverrides;
  forceEmbedOverrides: ForceEmbedOverrides;
  embedDirectionOverrides: EmbedDirectionOverrides;
  timeSeriesOverrides: TimeSeriesOverrides;
  /** Atlas inspect stats reused by Atlas Sizing (post-pipeline describe / list collections). */
  sizingAtlasHints?: { avgDocSizeKb?: number; secondaryIndexCount?: number };
};

export const defaultSessionState = (): SessionState => ({
  profileId: 'catalog',
  dialect: 'postgresql',
  ddl: '',
  model: null,
  positions: {},
  collectionPositions: {},
  schemaCreatorModel: null,
  schemaCreatorPositions: {},
  schemaCreatorViewport: null,
  snapToGrid: true,
  selectedTable: null,
  selectedCollection: null,
  collectionInspectorView: 'json',
  schemaPhase: 'before',
  diagramViewMode: 'rel',
  diagramDualSplitBottomHeight: DIAGRAM_DUAL_SPLIT_BOTTOM_DEFAULT,
  diagramDualSplitLeftWidth: DIAGRAM_DUAL_SPLIT_LEFT_DEFAULT,
  view: 'diagram',
  migrationArtifacts: null,
  sidebarWidth: SIDEBAR_WIDTH_DEFAULT,
  copilotWidth: COPILOT_WIDTH_DEFAULT,
  canvasPanelOpen: true,
  csvSourcePath: null,
  relationshipConnectionType: 'bezier',
  relationshipNotation: 'cardinality',
  customProfile: null,
  customTelemetryInput: null,
  uiRole: 'developer',
  managerReviewAcceptances: null,
  managerCostInputs: { ...DEFAULT_MANAGER_COST_INPUTS },
  haClusterInputs: { ...DEFAULT_HA_CLUSTER_INPUTS },
  cardinalityOverrides: {},
  forceEmbedOverrides: {},
  embedDirectionOverrides: {},
  timeSeriesOverrides: {},
});

export function loadSessionState(userId?: string): SessionState {
  try {
    const raw = sessionStorage.getItem(sessionStorageKey(userId));
    if (!raw) return defaultSessionState();
    const parsed = JSON.parse(raw) as Partial<SessionState> & { sourceDbPath?: string | null };
    const { sourceDbPath: _legacy, ...rest } = parsed;
    const phase = rest.schemaPhase === 'after' ? 'after' : 'before';
    const rawDiagramViewMode =
      parseDiagramViewMode(rest.diagramViewMode) ?? diagramViewModeFromSchemaPhase(phase);
    const diagramViewMode = reconcileDiagramViewWithSchemaPhase(phase, rawDiagramViewMode);
    const view: AppView =
      rest.view === 'migration' ||
      rest.view === 'shell' ||
      rest.view === 'aggregation' ||
      rest.view === 'query' ||
      rest.view === 'schemaCreator' ||
      rest.view === 'changelog' ||
      rest.view === 'diagram'
        ? rest.view
        : 'diagram';
    return {
      ...defaultSessionState(),
      ...rest,
      view,
      schemaPhase: phase,
      diagramViewMode,
      diagramDualSplitBottomHeight: clampPanelWidth(
        rest.diagramDualSplitBottomHeight,
        DIAGRAM_DUAL_SPLIT_BOTTOM_DEFAULT,
        900,
      ),
      diagramDualSplitLeftWidth: clampPanelWidth(
        rest.diagramDualSplitLeftWidth,
        DIAGRAM_DUAL_SPLIT_LEFT_DEFAULT,
        1600,
      ),
      csvSourcePath: rest.csvSourcePath ?? _legacy ?? null,
      sidebarWidth: clampPanelWidth(rest.sidebarWidth, SIDEBAR_WIDTH_DEFAULT, SIDEBAR_WIDTH_MAX),
      copilotWidth: clampPanelWidth(rest.copilotWidth, COPILOT_WIDTH_DEFAULT, COPILOT_WIDTH_MAX),
      managerCostInputs: {
        ...DEFAULT_MANAGER_COST_INPUTS,
        ...(rest.managerCostInputs ?? {}),
      },
      haClusterInputs: haClusterInputsWithDefaults(rest.haClusterInputs),
      collectionInspectorView: rest.collectionInspectorView === 'table' ? 'table' : 'json',
    };
  } catch {
    return defaultSessionState();
  }
}

export function sessionStorageUserKey(userId?: string): string {
  return sessionStorageKey(userId);
}

export function saveSessionState(state: SessionState, userId?: string): void {
  try {
    sessionStorage.setItem(sessionStorageKey(userId), JSON.stringify(state));
  } catch {
    // Quota exceeded or private browsing — ignore.
  }
}
