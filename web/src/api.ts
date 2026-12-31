import type { BsonlogChangeSet } from '../../src/bsonlog/parseChangelog.ts';
import type { DiagramExport, Dialect, Profile, SqlStructuralModel } from './types';
import type { CustomProfileInput, ProfileRequestFields, WorkloadProfile } from './customProfileShared';
import { formatAuthError, toAuthError } from './auth/authErrors';
import type { CopilotChatApiResponse, CopilotStatusResponse } from './copilot/types';
import type { CopilotSchemaContextPayload } from './copilot/schemaContext';
import { readCopilotChatSseResponse } from '../../src/copilot/copilotChatStream.ts';

import { prepareCsvFilesForUpload } from './csvUploadSplit.js';
import { createPipelineStreamConsumer } from './pipelineStream.js';

const base = '';

/** Client timeout for ML/RAG design (large Oracle DDL on hosted Studio). */
export const DESIGN_REQUEST_TIMEOUT_MS = 600_000;

/** Client timeout for copilot Grove proxy calls (Architecture Review + tool rounds). */
const COPILOT_CHAT_CLIENT_TIMEOUT_MS = 300_000;

function gatewayErrorMessage(status: number): string {
  if (status === 504) {
    return (
      'Request timed out (HTTP 504). Large schema design and Architecture Review can take several minutes — wait and retry. ' +
      'If this persists on hosted Studio, the edge proxy may need longer read timeouts for /api/design.'
    );
  }
  if (status === 502 || status === 503) {
    return `API unavailable (HTTP ${status}). Retry in a moment or check server status.`;
  }
  return `Unexpected server response (HTTP ${status}).`;
}

type AccessTokenProvider = () => Promise<string>;

let accessTokenProvider: AccessTokenProvider | undefined;

export function setAccessTokenProvider(provider: AccessTokenProvider | undefined): void {
  accessTokenProvider = provider;
}

async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (accessTokenProvider) {
    try {
      const token = await accessTokenProvider();
      if (token) headers.set('authorization', `Bearer ${token}`);
    } catch (error) {
      throw toAuthError(error);
    }
  }
  return fetch(input, { ...init, headers });
}

/** User-facing message for failed API calls (including auth token renewal). */
export function describeApiError(error: unknown): string {
  return formatAuthError(error);
}

export type ProfileInference = {
  profileId: string;
  label: string;
  confidence: 'high' | 'medium' | 'low';
  reason: string;
};

export async function parseBsonlogChangelog(text: string): Promise<BsonlogChangeSet[]> {
  const res = await apiFetch(`${base}/api/bsonlog/parse`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(await readApiError(res));
  const data = (await res.json()) as { changeSets: BsonlogChangeSet[] };
  return data.changeSets;
}

export async function generateBsonlogFromCollection(input: {
  uri: string;
  database: string;
  collection: string;
}): Promise<string> {
  const res = await apiFetch(`${base}/api/bsonlog/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readApiError(res));
  const data = (await res.json()) as { text?: string };
  if (typeof data.text !== 'string' || !data.text.trim()) {
    throw new Error('bsonlog generate returned an empty changelog.');
  }
  return data.text;
}

export async function validateBsonlogChangelog(text: string): Promise<void> {
  const res = await apiFetch(`${base}/api/bsonlog/validate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(await readApiError(res));
}

export async function inferProfile(model: SqlStructuralModel): Promise<ProfileInference> {
  const res = await apiFetch(`${base}/api/profiles/infer`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model }),
  });
  if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
  const data = await res.json();
  return data.inferred;
}

async function readApiError(res: Response): Promise<string> {
  const contentType = res.headers.get('content-type') ?? '';
  const body = await res.text();
  if (contentType.includes('application/json')) {
    try {
      const data = JSON.parse(body) as { error?: string; hint?: string; message?: string };
      if (typeof data.error === 'string') {
        if (typeof data.hint === 'string' && data.hint.trim()) {
          return `${data.error} ${data.hint}`;
        }
        return data.error;
      }
      if (typeof data.message === 'string' && data.message.trim()) return data.message;
    } catch {
      // fall through
    }
  }
  if (res.status === 413) {
    return (
      'CSV upload exceeds the size limit (HTTP 413). Large files are split into .chunkN.csv parts automatically; ' +
      'if upload still fails, place exports on the machine running the API server and enter that folder path instead.'
    );
  }
  const trimmed = body.trim();
  if (trimmed.startsWith('<') || trimmed.includes('<html')) {
    if (res.status === 401 || res.status === 403) {
      return res.status === 401
        ? 'Authentication required. Sign in again.'
        : 'Forbidden: insufficient permissions for this action.';
    }
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      return gatewayErrorMessage(res.status);
    }
    return `Unexpected HTML response from server (HTTP ${res.status}). Ensure the API server is running and you are signed in on hosted studio.`;
  }
  if (trimmed) {
    return trimmed.split('\n')[0]?.slice(0, 240) || res.statusText || `HTTP ${res.status}`;
  }
  return res.statusText || `HTTP ${res.status}`;
}

async function parseApiJsonResponse<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(await readApiError(res));
  const contentType = res.headers.get('content-type') ?? '';
  const body = await res.text();
  if (!contentType.includes('application/json')) {
    const trimmed = body.trim();
    if (trimmed.startsWith('<') || trimmed.includes('<html')) {
      throw new Error(
        'API returned HTML instead of JSON. Ensure Migration Studio is running (npm run dev:ui) and sign in again on hosted studio.',
      );
    }
    throw new Error(`Expected JSON from API (HTTP ${res.status}).`);
  }
  try {
    return JSON.parse(body) as T;
  } catch {
    throw new Error('Invalid JSON in API response.');
  }
}

export type ApiHealthResponse = {
  ok: boolean;
  name: string;
  version: string;
};

export type ReleaseNotesResponse = ApiHealthResponse & {
  releaseHeading?: string;
  releaseNotes?: string;
  /** Aggregated RELEASE.md entries for the current major version (e.g. all 11.x). */
  releaseNotesSummary?: string;
};

export async function fetchApiHealth(): Promise<ApiHealthResponse> {
  const res = await apiFetch(`${base}/api/health`);
  if (!res.ok) throw new Error(await readApiError(res));
  return parseApiJsonResponse<ApiHealthResponse>(res);
}

export async function fetchReleaseNotes(): Promise<ReleaseNotesResponse> {
  const res = await apiFetch(`${base}/api/release-notes`);
  if (!res.ok) throw new Error(await readApiError(res));
  return parseApiJsonResponse<ReleaseNotesResponse>(res);
}

export async function checkApiHealth(): Promise<boolean> {
  try {
    const res = await apiFetch(`${base}/api/health`);
    return res.ok;
  } catch {
    return false;
  }
}

export type AuthConfigResponse = {
  authEnabled: boolean;
  rolesClaim: string;
  hostedUrl: string;
  hosted?: boolean;
  domain?: string;
  clientId?: string;
  audience?: string;
};

export async function fetchAuthConfig(): Promise<AuthConfigResponse> {
  const res = await fetch(`${base}/api/auth/config`);
  if (!res.ok) throw new Error(await readApiError(res));
  return res.json() as Promise<AuthConfigResponse>;
}

export type AuthSessionResponse = {
  userId: string;
  roles: string[];
};

export async function fetchAuthSession(): Promise<AuthSessionResponse> {
  const res = await apiFetch(`${base}/api/auth/me`);
  if (!res.ok) throw new Error(await readApiError(res));
  return res.json() as Promise<AuthSessionResponse>;
}

export async function fetchProfiles(): Promise<Profile[]> {
  const res = await apiFetch(`${base}/api/profiles`);
  if (!res.ok) throw new Error(await readApiError(res));
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Profiles API returned invalid data');
  return data;
}

/** Build a custom workload profile from telemetry and driver tuning (requires auth when enabled). */
export async function buildCustomProfile(input: CustomProfileInput): Promise<WorkloadProfile> {
  const data = await parseApiJsonResponse<{ profile: WorkloadProfile }>(
    await apiFetch(`${base}/api/profiles/custom`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }),
  );
  return data.profile;
}

export async function fetchDialects(): Promise<Dialect[]> {
  const res = await apiFetch(`${base}/api/dialects`);
  if (!res.ok) throw new Error(await readApiError(res));
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Dialects API returned invalid data');
  return data;
}

export async function importDdl(
  ddl: string,
  dialect: string,
  sourceLabel?: string,
): Promise<{ model: SqlStructuralModel; ddl: string; dialect: string; inferred?: ProfileInference }> {
  const res = await apiFetch(`${base}/api/schema/import-ddl`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ddl, dialect, sourceLabel }),
  });
  if (!res.ok) throw new Error(await readApiError(res));
  const data = await res.json();
  return {
    model: data.model,
    ddl: typeof data.ddl === 'string' && data.ddl.trim() ? data.ddl : ddl,
    dialect: data.dialect ?? dialect,
    inferred: data.inferred,
  };
}

export type BuiltinExampleSummary = {
  id: string;
  label: string;
  description: string;
  dialect: string;
  suggestedProfileId?: string;
  category?: string;
  tags?: string[];
  tableCount?: number;
  previewUrl?: string;
  source?: 'hvymetl' | 'drawdb';
  primaryDialect?: string;
};

export async function fetchBuiltinExamples(): Promise<{
  examples: BuiltinExampleSummary[];
  examplesDir: string;
  source: 'env' | 'home' | 'repo';
}> {
  const res = await apiFetch(`${base}/api/schema/builtin-examples`);
  if (!res.ok) throw new Error(await readApiError(res));
  return res.json();
}

export async function importBuiltinExample(exampleId: string): Promise<{
  model: SqlStructuralModel;
  ddl: string;
  dialect: string;
  exampleId: string;
  label: string;
  description?: string;
  suggestedProfileId?: string;
  inferred?: ProfileInference;
}> {
  const res = await apiFetch(`${base}/api/schema/import-builtin-example`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ exampleId }),
  });
  if (!res.ok) throw new Error(await readApiError(res));
  return res.json();
}

export async function studioIsHosted(): Promise<boolean> {
  try {
    const config = await fetchAuthConfig();
    return config.hosted === true;
  } catch {
    return false;
  }
}

export async function createLiveAgentSession(): Promise<{ token: string; expiresAt: string }> {
  const res = await apiFetch(`${base}/api/schema/agent-session`, { method: 'POST' });
  if (!res.ok) throw new Error(await readApiError(res));
  return res.json();
}

export type LiveAgentExtractStatus = {
  id: string;
  status: 'pending' | 'running' | 'complete' | 'cancelled' | 'error';
  stagingDir: string;
  tables: { name: string; rowsReceived: number; eof: boolean; checkpoint: string | null }[];
  error: string | null;
};

export type LiveAgentResult = {
  model: SqlStructuralModel;
  ddl: string;
  dialect: string;
  inferred?: ProfileInference;
  extract?: LiveAgentExtractStatus | null;
};

export async function waitForLiveAgentResult(
  token: string,
  timeoutMs = 180_000,
  stillWaiting?: () => boolean,
): Promise<LiveAgentResult> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (stillWaiting && !stillWaiting()) throw new Error('Agent wait cancelled.');
    const res = await apiFetch(`${base}/api/schema/agent-result?token=${encodeURIComponent(token)}`);
    if (res.status === 204) {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      continue;
    }
    if (!res.ok) throw new Error(await readApiError(res));
    return res.json();
  }
  throw new Error('The local agent did not return a schema in time.');
}

/** No rows yet for this long means the database connect or extract never started. */
export const LIVE_EXTRACT_IDLE_MS = 90_000;

/** ready: finished. error: server reported failure. stalled: still no rows. wait: keep polling. */
export function liveExtractPollDecision(
  status: LiveAgentExtractStatus['status'],
  rowsReceived: number,
  idleMs: number,
  idleLimitMs = LIVE_EXTRACT_IDLE_MS,
): 'ready' | 'error' | 'stalled' | 'wait' {
  switch (status) {
    case 'complete':
      return 'ready';
    case 'error':
    case 'cancelled':
      return 'error';
    case 'pending':
    case 'running':
      // shortcut: a healthy first query slower than idleLimitMs looks stalled; raise the limit then.
      return rowsReceived === 0 && idleMs >= idleLimitMs ? 'stalled' : 'wait';
    default: {
      const unexpected: never = status;
      return unexpected;
    }
  }
}

/** Poll until the agent extract job finishes (or the session expires). */
export async function waitForLiveAgentExtract(
  token: string,
  timeoutMs = 12 * 60 * 60 * 1000,
): Promise<LiveAgentExtractStatus> {
  const deadline = Date.now() + timeoutMs;
  let rowsSeen = 0;
  let progressedAt = Date.now();
  while (Date.now() < deadline) {
    const res = await apiFetch(`${base}/api/schema/agent-extract?token=${encodeURIComponent(token)}`);
    if (res.status === 204) {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      continue;
    }
    if (!res.ok) throw new Error(await readApiError(res));
    const body = (await res.json()) as LiveAgentExtractStatus;
    const rows = body.tables.reduce((sum, table) => sum + table.rowsReceived, 0);
    if (rows > rowsSeen) {
      rowsSeen = rows;
      progressedAt = Date.now();
    }
    const decision = liveExtractPollDecision(body.status, rows, Date.now() - progressedAt);
    switch (decision) {
      case 'ready':
        return body;
      case 'error':
        if (body.status === 'cancelled') throw new Error('Agent extract was cancelled.');
        throw new Error(body.error || 'Agent extract failed.');
      case 'stalled':
        throw new Error(
          'Agent connected, but the database extract did not start. Check the connection URI and run the agent again.',
        );
      case 'wait':
        break;
      default: {
        const unexpected: never = decision;
        throw new Error(unexpected);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error('The local agent did not finish the extract in time.');
}

export async function importLiveMongo(
  uri: string,
  database: string,
): Promise<{ model: SqlStructuralModel; ddl: string; dialect: string; inferred?: ProfileInference }> {
  const res = await apiFetch(`${base}/api/schema/import-live`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ uri, database }),
  });
  if (!res.ok) throw new Error(await readApiError(res));
  return res.json();
}

export async function importSchemaImage(file: File): Promise<{ ddl: string }> {
  const body = new FormData();
  body.append('image', file);
  const res = await apiFetch(`${base}/api/schema/import-image`, { method: 'POST', body });
  if (!res.ok) throw new Error(await readApiError(res));
  const data = await res.json();
  if (typeof data.ddl !== 'string' || !data.ddl.trim()) throw new Error('Image import returned no DDL.');
  return { ddl: data.ddl };
}

export async function importSqlite(
  file: File,
): Promise<{ model: SqlStructuralModel; ddl: string; sourcePath?: string; inferred?: ProfileInference }> {
  const body = new FormData();
  body.append('database', file);
  const res = await apiFetch(`${base}/api/schema/import-sqlite`, { method: 'POST', body });
  if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
  return res.json();
}

export type PipelineConfigStatus = {
  hasMongoUri: boolean;
  hasModelKey: boolean;
  hasCsvToAtlas: boolean;
  hasMongoImport?: boolean;
  mongoImportPath?: string;
  csvToAtlasLabel?: string;
  csvToAtlasResolvedPath?: string;
  csvSourcePath?: string;
  hasCsvSource: boolean;
  defaultTargetDb: string;
  schemaDialect?: string;
  schemaDialectLabel?: string;
  csvToAtlasValidation: { ok: boolean; errors: string[]; warnings: string[] };
  csvToAtlasFromEnv?: boolean;
  missing: string[];
  mongoUriMasked?: string;
  mongodbModelKeyMasked?: string;
  mongoConnectivity?: {
    ok: boolean;
    code?: string;
    message?: string;
    hint?: string;
  };
  serverEgressIp?: string;
  hostedUrl?: string;
  requiresCsvUpload?: boolean;
  serverManagedCsvToAtlas?: boolean;
  tenantSecrets?: TenantSecretsStatus;
  mockCsvGenerator?: {
    ok: boolean;
    python?: string;
    version?: string;
    code?: string;
    message?: string;
    hint?: string;
  };
  csvFileNames?: string[];
  csvSchemaWarnings?: string[];
};

export type TenantSecretsStatus = {
  hasMongoUri: boolean;
  hasMongodbModelKey: boolean;
  mongoUriMasked?: string;
  mongodbModelKeyMasked?: string;
  updatedAt?: string;
};

export type AtlasLogsStatus = {
  configured: boolean;
  hasHostName: boolean;
  groupIdMasked?: string;
  serverEgressIp?: string;
  hostNameLooksValid?: boolean;
  hostNameHint?: string;
};

export type AtlasProjectEvent = {
  id?: string;
  created?: string;
  eventTypeName?: string;
  groupId?: string;
  hostname?: string;
};

export type AtlasProjectEventsResult = {
  events: AtlasProjectEvent[];
  totalCount: number;
};

export type AtlasDatabaseLogResult = {
  logName: string;
  hostName: string;
  lineCount: number;
  lines: string[];
  truncated: boolean;
};

export type AtlasLogFetchWarning = {
  error: string;
  hint?: string;
  code?: string;
};

export type AtlasLogsSnapshot = {
  status: AtlasLogsStatus;
  events: AtlasProjectEventsResult;
  databaseLogs?: AtlasDatabaseLogResult;
  databaseLogWarning?: AtlasLogFetchWarning;
};

export async function fetchAtlasLogsStatus(): Promise<AtlasLogsStatus> {
  const res = await apiFetch(`${base}/api/atlas/logs/status`);
  if (!res.ok) throw new Error(await readApiError(res));
  return res.json();
}

export async function fetchAtlasLogsSnapshot(options?: {
  itemsPerPage?: number;
  maxLogLines?: number;
  includeDatabaseLogs?: boolean;
  logName?: string;
}): Promise<AtlasLogsSnapshot> {
  const params = new URLSearchParams();
  if (options?.itemsPerPage) params.set('itemsPerPage', String(options.itemsPerPage));
  if (options?.maxLogLines) params.set('maxLogLines', String(options.maxLogLines));
  if (options?.includeDatabaseLogs === false) params.set('includeDatabaseLogs', 'false');
  if (options?.logName) params.set('logName', options.logName);
  const query = params.toString();
  const res = await apiFetch(`${base}/api/atlas/logs/snapshot${query ? `?${query}` : ''}`);
  if (!res.ok) throw new Error(await readApiError(res));
  return res.json();
}

export type PipelineRunResult = {
  ok: boolean;
  errors: string[];
  paths: {
    outDir: string;
    planPath: string;
    reportPath: string;
    manifestPath: string;
    zipPath?: string;
  };
  runId?: string;
  zipDownloadUrl?: string;
  csvSource: {
    path: string;
    collections: { name: string; files: string[] }[];
  };
  imports: { collection: string; files: string[]; ok: boolean; insertedCount?: number; error?: string }[];
  csvSourcePath?: string;
  targetDb?: string;
  retrievalStrategy?: string;
  modelTokenUsage?: import('./modelUsage').ModelTokenUsage;
  migrationPlanJson?: unknown;
  designReportMarkdown?: string;
  apiArtifacts?: ApiArtifactBundleInfo;
};

export type MockCsvOptions = {
  baseRowsPerTable?: number;
  childMultiplier?: number;
  minRows?: number;
  maxRows?: number;
  seed?: number;
};

export type PipelineRunRequest = ProfileRequestFields & {
  model: SqlStructuralModel;
  ddl: string;
  dialect?: string;
  /** MongoDB JSON only. Stop on the first bad document. */
  strictJson?: boolean;
  csvSourcePath?: string;
  cardinalityOverrides?: Record<string, number>;
  forceEmbedOverrides?: Record<string, boolean>;
  embedDirectionOverrides?: Record<string, boolean>;
  timeSeriesOverrides?: import('./timeSeriesOverrides').TimeSeriesOverrides;
  generateMockCsv?: boolean;
  liveUri?: string;
  liveDatabase?: string;
  mockCsvOptions?: MockCsvOptions;
  targetDb?: string;
  drop?: boolean;
  mongoUri?: string;
  mongodbModelKey?: string;
  csvToAtlasPath?: string;
  customProfile?: WorkloadProfile;
};

export type { PipelineProgressEvent, PipelineProgressStage } from './pipelineStages.js';

async function consumePipelineStream(
  response: Response,
  onProgress: (event: import('./pipelineStages.js').PipelineProgressEvent) => void,
): Promise<PipelineRunResult> {
  if (!response.ok) {
    throw new Error(await readApiError(response));
  }
  if (!response.body) {
    throw new Error('Pipeline stream returned no body');
  }

  const reader = response.body.getReader();
  const consumer = createPipelineStreamConsumer(onProgress);

  while (true) {
    const { done, value } = await reader.read();
    const result = consumer.pushChunk(value, done);
    if (result) {
      return result as PipelineRunResult;
    }
    if (done) break;
  }

  throw new Error('Pipeline stream ended without a result');
}

export async function runPipeline(
  request: PipelineRunRequest,
  onProgress?: (event: import('./pipelineStages.js').PipelineProgressEvent) => void,
): Promise<PipelineRunResult> {
  const res = await apiFetch(`${base}/api/pipeline/run`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...request, stream: Boolean(onProgress) }),
  });

  if (onProgress) {
    return consumePipelineStream(res, onProgress);
  }

  return parseApiJsonResponse<PipelineRunResult>(res);
}

export async function runPipelineWithCsv(
  files: File[],
  request: PipelineRunRequest,
  onProgress?: (event: import('./pipelineStages.js').PipelineProgressEvent) => void,
): Promise<PipelineRunResult> {
  const uploaded = await uploadPipelineCsvFiles(files);
  return runPipeline({ ...request, csvSourcePath: uploaded.csvSourcePath }, onProgress);
}

export async function fetchPipelineConfig(options?: {
  schemaDialect?: string;
  csvSourcePath?: string;
  csvToAtlasPath?: string;
  generateMockCsv?: boolean;
  mongoUri?: string;
  mongodbModelKey?: string;
  expectedTables?: string[];
}): Promise<PipelineConfigStatus> {
  const params = new URLSearchParams();
  if (options?.schemaDialect) params.set('schemaDialect', options.schemaDialect);
  if (options?.csvSourcePath) params.set('csvSourcePath', options.csvSourcePath);
  if (options?.csvToAtlasPath) params.set('csvToAtlasPath', options.csvToAtlasPath);
  if (options?.generateMockCsv) params.set('generateMockCsv', 'true');
  if (options?.mongoUri) params.set('mongoUri', options.mongoUri);
  if (options?.mongodbModelKey) params.set('mongodbModelKey', options.mongodbModelKey);
  if (options?.expectedTables?.length) params.set('expectedTables', options.expectedTables.join(','));
  const query = params.toString();
  const res = await apiFetch(`${base}/api/pipeline/config${query ? `?${query}` : ''}`);
  return parseApiJsonResponse<PipelineConfigStatus>(res);
}

export async function fetchTenantSecrets(): Promise<TenantSecretsStatus> {
  const res = await apiFetch(`${base}/api/workspace/secrets`);
  if (!res.ok) throw new Error(await readApiError(res));
  const data = (await res.json()) as { secrets: TenantSecretsStatus };
  return data.secrets;
}

export async function saveTenantSecrets(secrets: {
  mongoUri?: string;
  mongodbModelKey?: string;
}): Promise<TenantSecretsStatus> {
  const res = await apiFetch(`${base}/api/workspace/secrets`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(secrets),
  });
  if (!res.ok) throw new Error(await readApiError(res));
  const data = (await res.json()) as { secrets: TenantSecretsStatus };
  return data.secrets;
}

export async function downloadPipelineResults(runId: string, filename?: string): Promise<void> {
  const res = await apiFetch(`${base}/api/pipeline/runs/${encodeURIComponent(runId)}/download`);
  if (!res.ok) throw new Error(await readApiError(res));
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename ?? `hvymetl-pipeline-${runId}.zip`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export type DesignMeta = {
  sqlTableCount: number;
  collectionCount: number;
  foldedTableCount: number;
  foldedTables: string[];
  csvEnriched: boolean;
  hasRowStats: boolean;
  csvSourcePath?: string;
};

export type DesignResult = {
  plan: unknown;
  designReport: string;
  retrievalStrategy: string;
  designMeta: DesignMeta;
  transformationSummary: import('./transformationSummaryTypes').TransformationSummary;
  modelTokenUsage?: import('./modelUsage').ModelTokenUsage;
  apiArtifacts?: ApiArtifactBundleInfo | null;
  /** CSV-measured stats returned from design/with-csv (merge into session model). */
  measuredModel?: import('./types').SqlStructuralModel;
};

export type ApiArtifactBundleInfo = {
  outDir: string;
  label: string;
  registeredAt: string;
  swaggerUiUrl: string;
  combinedOpenApiUrl: string;
  collections: { name: string; schemaUrl: string; openApiUrl: string }[];
};

export async function fetchApiArtifacts(): Promise<ApiArtifactBundleInfo | null> {
  const res = await apiFetch(`${base}/api/artifacts`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
  return res.json();
}

export async function fetchApiArtifactJson(urlPath: string): Promise<unknown> {
  const path = urlPath.startsWith('/') ? urlPath : `/${urlPath}`;
  const res = await apiFetch(path);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data;
}

export type PipelineCsvUploadResult = {
  ok: true;
  csvSourcePath: string;
  fileCount: number;
  files: string[];
};

/** Upload one CSV (or a small batch) to an existing or new tenant batch directory. */
async function uploadPipelineCsvBatch(
  files: File[],
  existingCsvSourcePath?: string,
): Promise<PipelineCsvUploadResult> {
  const body = new FormData();
  for (const file of files) body.append('csvs', file);
  const params = new URLSearchParams();
  if (existingCsvSourcePath) params.set('csvSourcePath', existingCsvSourcePath);
  const query = params.toString();
  const res = await apiFetch(`${base}/api/pipeline/upload-csv${query ? `?${query}` : ''}`, {
    method: 'POST',
    body,
  });
  return parseApiJsonResponse<PipelineCsvUploadResult>(res);
}

/** Upload CSV exports to the tenant workspace on the server (hosted studio). */
export async function uploadPipelineCsvFiles(files: File[]): Promise<PipelineCsvUploadResult> {
  if (files.length === 0) throw new Error('At least one CSV file is required');

  const prepared = await prepareCsvFilesForUpload(files);
  let result: PipelineCsvUploadResult | undefined;
  for (const file of prepared) {
    result = await uploadPipelineCsvBatch([file], result?.csvSourcePath);
  }
  return result!;
}

/** Open Swagger UI after priming a short-lived auth cookie on the server. */
export async function openSwaggerUi(
  urlPath = '/api/docs',
  options?: { target?: 'popup' | 'same-tab' },
): Promise<void> {
  const path = urlPath.startsWith('/') ? urlPath : `/${urlPath}`;
  if (accessTokenProvider) {
    const token = await accessTokenProvider();
    if (!token) {
      throw new Error('Authentication required. Sign in again to open Swagger UI.');
    }
    const bootstrap = await apiFetch(`${base}/api/docs/bootstrap`, {
      method: 'POST',
      credentials: 'same-origin',
    });
    if (!bootstrap.ok) {
      const payload = (await bootstrap.json().catch(() => ({}))) as { error?: string };
      throw new Error(payload.error ?? bootstrap.statusText ?? 'Failed to open Swagger UI.');
    }
  }
  const target = options?.target ?? 'popup';
  if (target === 'same-tab') {
    window.location.assign(path);
    return;
  }
  const popup = window.open(path, '_blank', 'noopener,noreferrer');
  if (!popup) {
    window.location.assign(path);
  }
}

export type ExplainDesignRequest = ProfileRequestFields & {
  model: SqlStructuralModel;
  ddl?: string;
  dialect?: string;
  csvSourcePath?: string;
  cardinalityOverrides?: Record<string, number>;
  forceEmbedOverrides?: Record<string, boolean>;
  embedDirectionOverrides?: Record<string, boolean>;
  timeSeriesOverrides?: import('./timeSeriesOverrides').TimeSeriesOverrides;
  plan?: unknown;
};

export async function explainDesignTransformation(
  request: ExplainDesignRequest,
): Promise<import('./transformationSummaryTypes').TransformationSummary> {
  const res = await apiFetch(`${base}/api/design/explain`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
  });
  if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
  return res.json();
}

export async function fetchPipelineExecutions(
  limit = 15,
  mongoUri?: string,
): Promise<import('./transformationSummaryTypes').PipelineExecutionsResponse> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (mongoUri) params.set('mongoUri', mongoUri);
  const res = await apiFetch(`${base}/api/pipeline/executions?${params}`);
  if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
  return res.json();
}

export type ReflectionSchedulePreset = 'hourly' | 'daily' | 'weekly';

export type ReflectionJobRecord = {
  jobId: string;
  tenantId: string;
  name: string;
  schedule: ReflectionSchedulePreset;
  status: 'running' | 'stopped';
  minAgeMs: number;
  createdAt: string;
  updatedAt: string;
  lastRunAt?: string;
  lastRunSummary?: {
    processed: number;
    lessonsPersisted: number;
    errors: string[];
    finishedAt: string;
  };
  nextRunAt?: string;
};

export async function fetchReflectionJobs(): Promise<{ jobs: ReflectionJobRecord[] }> {
  const res = await apiFetch(`${base}/api/reflection-jobs`);
  if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
  return res.json();
}

export async function createReflectionJob(input: {
  name: string;
  schedule: ReflectionSchedulePreset;
  minAgeMs?: number;
}): Promise<{ job: ReflectionJobRecord }> {
  const res = await apiFetch(`${base}/api/reflection-jobs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data;
}

export async function startReflectionJob(jobId: string): Promise<{ job: ReflectionJobRecord }> {
  const res = await apiFetch(`${base}/api/reflection-jobs/${encodeURIComponent(jobId)}/start`, {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data;
}

export async function stopReflectionJob(jobId: string): Promise<{ job: ReflectionJobRecord }> {
  const res = await apiFetch(`${base}/api/reflection-jobs/${encodeURIComponent(jobId)}/stop`, {
    method: 'POST',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data;
}

export async function destroyReflectionJob(jobId: string): Promise<void> {
  const res = await apiFetch(`${base}/api/reflection-jobs/${encodeURIComponent(jobId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const data = await res.json();
    throw new Error(data.error ?? res.statusText);
  }
}

export async function fetchPipelineExecution(
  executionId: string,
  mongoUri?: string,
): Promise<import('./transformationSummaryTypes').PipelineExecutionDetail> {
  const params = new URLSearchParams();
  if (mongoUri) params.set('mongoUri', mongoUri);
  const query = params.toString();
  const res = await apiFetch(
    `${base}/api/pipeline/executions/${encodeURIComponent(executionId)}${query ? `?${query}` : ''}`,
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data.execution as import('./transformationSummaryTypes').PipelineExecutionDetail;
}

export type DesignRequest = ProfileRequestFields & {
  model: SqlStructuralModel;
  ddl: string;
  dialect?: string;
  csvSourcePath?: string;
  cardinalityOverrides?: Record<string, number>;
  forceEmbedOverrides?: Record<string, boolean>;
  embedDirectionOverrides?: Record<string, boolean>;
  timeSeriesOverrides?: import('./timeSeriesOverrides').TimeSeriesOverrides;
};

export async function runDesign(request: DesignRequest): Promise<DesignResult> {
  const res = await apiFetch(`${base}/api/design`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(DESIGN_REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
  return res.json();
}

export async function runDesignWithCsv(files: File[], request: DesignRequest): Promise<DesignResult> {
  const body = new FormData();
  for (const file of files) body.append('csvs', file);
  body.append('profileId', request.profileId);
  if (request.customProfile) body.append('customProfile', JSON.stringify(request.customProfile));
  body.append('model', JSON.stringify(request.model));
  body.append('ddl', request.ddl);
  if (request.dialect) body.append('dialect', request.dialect);
  if (request.cardinalityOverrides) body.append('cardinalityOverrides', JSON.stringify(request.cardinalityOverrides));
  if (request.forceEmbedOverrides) body.append('forceEmbedOverrides', JSON.stringify(request.forceEmbedOverrides));
  if (request.embedDirectionOverrides) body.append('embedDirectionOverrides', JSON.stringify(request.embedDirectionOverrides));
  if (request.timeSeriesOverrides) body.append('timeSeriesOverrides', JSON.stringify(request.timeSeriesOverrides));

  const res = await apiFetch(`${base}/api/design/with-csv`, {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(DESIGN_REQUEST_TIMEOUT_MS),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data;
}

export async function exportMigration(
  model: SqlStructuralModel,
  profile: ProfileRequestFields,
  ddl: string,
  options?: {
    csvSourcePath?: string;
    dialect?: string;
    cardinalityOverrides?: Record<string, number>;
    forceEmbedOverrides?: Record<string, boolean>;
  embedDirectionOverrides?: Record<string, boolean>;
    timeSeriesOverrides?: import('./timeSeriesOverrides').TimeSeriesOverrides;
  },
) {
  const res = await apiFetch(`${base}/api/export/migration`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, ddl, ...profile, ...options }),
  });
  if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
  return res.json();
}

export async function exportPrompts(ddl: string, profile: ProfileRequestFields) {
  const res = await apiFetch(`${base}/api/export/prompts`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ddl, ...profile }),
  });
  if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
  return res.json();
}

export type RepogenLanguageOption = {
  id: string;
  label: string;
  driverName: string;
};

export type RepogenGeneratedFile = {
  relativePath: string;
  content: string;
};

export type RepogenGenerateResult = {
  language: string;
  languageLabel: string;
  driverName: string;
  files: RepogenGeneratedFile[];
  collectionCount: number;
};

export async function fetchRepogenLanguages(): Promise<RepogenLanguageOption[]> {
  const res = await apiFetch(`${base}/api/repogen/languages`);
  if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
  return res.json();
}

export async function generateRepositories(planJson: string, language: string): Promise<RepogenGenerateResult> {
  const res = await apiFetch(`${base}/api/repogen/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ planJson, language }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data;
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

import type { TenantWorkspace } from './workspaceSync';

export async function fetchWorkspace(): Promise<TenantWorkspace> {
  const res = await apiFetch(`${base}/api/workspace`);
  if (!res.ok) throw new Error(await readApiError(res));
  const data = await res.json();
  return (data.workspace ?? {}) as TenantWorkspace;
}

export async function saveWorkspace(workspace: TenantWorkspace): Promise<TenantWorkspace> {
  const res = await apiFetch(`${base}/api/workspace`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(workspace),
  });
  if (!res.ok) throw new Error(await readApiError(res));
  const data = await res.json();
  return (data.workspace ?? {}) as TenantWorkspace;
}

export function downloadText(filename: string, text: string, mime = 'text/plain') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function fetchCopilotStatus(): Promise<CopilotStatusResponse> {
  const res = await apiFetch(`${base}/api/copilot/status`);
  return parseApiJsonResponse<CopilotStatusResponse>(res);
}

export type AggregationAssistRequest = {
  uri: string;
  database: string;
  collection: string;
  prompt: string;
  currentPipeline: Record<string, unknown>[];
  sessionId: string;
};

export type AggregationAssistResponse = {
  pipeline: Record<string, unknown>[];
  explanation: string;
  mcpTools: string[];
};

export async function assistAggregation(request: AggregationAssistRequest): Promise<AggregationAssistResponse> {
  const res = await apiFetch(`${base}/api/copilot/aggregation/assist`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
  });
  return parseApiJsonResponse<AggregationAssistResponse>(res);
}

export type CopilotMongoAutoEmbedVectorIndexResponse = {
  ok: boolean;
  summary: string;
  error?: string;
  database?: string;
  collection?: string;
  indexName?: string;
};

/** Create an Atlas Vector Search autoEmbed index (Phase 3 — uses MongoDB driver, not read-only MCP). */
export async function createCopilotMongoAutoEmbedVectorIndex(
  request: import('../../../../src/copilot/mongoVectorAutoEmbedIndex.ts').MongoAutoEmbedVectorIndexInput,
  confirmation?: CopilotIndexConfirmation,
): Promise<CopilotMongoAutoEmbedVectorIndexResponse> {
  const res = await apiFetch(`${base}/api/copilot/mongo/vector-index`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(confirmation ? { ...request, ...confirmation } : request),
  });
  const contentType = res.headers.get('content-type') ?? '';
  const body = await res.text();
  if (!contentType.includes('application/json')) {
    throw new Error(await readApiError(new Response(body, { status: res.status, headers: res.headers })));
  }
  let data: CopilotMongoAutoEmbedVectorIndexResponse;
  try {
    data = JSON.parse(body) as CopilotMongoAutoEmbedVectorIndexResponse;
  } catch {
    throw new Error('Invalid JSON in API response.');
  }
  if (!res.ok && !data.summary) {
    throw new Error(data.error ?? res.statusText);
  }
  return data;
}

export type CopilotMongoAtlasSearchIndexResponse = {
  ok: boolean;
  summary: string;
  error?: string;
  database?: string;
  collection?: string;
  indexName?: string;
  pattern?: 'keyword' | 'autocomplete' | 'faceted';
  definition?: Record<string, unknown>;
};

/** Create an Atlas MongoDB Search (lexical) index — keyword, autocomplete, or faceted. */
export async function createCopilotMongoAtlasSearchIndex(
  request: import('../../../../src/copilot/mongoAtlasSearchIndex.ts').MongoAtlasSearchIndexInput,
  confirmation?: CopilotIndexConfirmation,
): Promise<CopilotMongoAtlasSearchIndexResponse> {
  const res = await apiFetch(`${base}/api/copilot/mongo/atlas-search-index`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(confirmation ? { ...request, ...confirmation } : request),
  });
  const contentType = res.headers.get('content-type') ?? '';
  const body = await res.text();
  if (!contentType.includes('application/json')) {
    throw new Error(await readApiError(new Response(body, { status: res.status, headers: res.headers })));
  }
  let data: CopilotMongoAtlasSearchIndexResponse;
  try {
    data = JSON.parse(body) as CopilotMongoAtlasSearchIndexResponse;
  } catch {
    throw new Error('Invalid JSON in API response.');
  }
  if (!res.ok && !data.summary) {
    throw new Error(data.error ?? res.statusText);
  }
  return data;
}

export type CopilotMongoClassicIndexResponse = {
  ok: boolean;
  summary: string;
  error?: string;
  database?: string;
  collection?: string;
  indexName?: string;
  keys?: Record<string, number | string>;
};

export type CopilotIndexConfirmation = {
  sessionId: string;
  confirmationId: string;
};

export async function requestCopilotUserConfirmation(
  sessionId: string,
  tool: string,
): Promise<CopilotIndexConfirmation> {
  const res = await apiFetch(`${base}/api/copilot/confirm`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId, tool }),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res));
  }
  return (await res.json()) as CopilotIndexConfirmation;
}

/** Create a classic MongoDB B-tree index (createIndex). */
export async function createCopilotMongoClassicIndex(
  request: import('../../../../src/copilot/mongoClassicIndex.ts').MongoClassicIndexInput,
  confirmation?: CopilotIndexConfirmation,
): Promise<CopilotMongoClassicIndexResponse> {
  const res = await apiFetch(`${base}/api/copilot/mongo/classic-index`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(confirmation ? { ...request, ...confirmation } : request),
  });
  const contentType = res.headers.get('content-type') ?? '';
  const body = await res.text();
  if (!contentType.includes('application/json')) {
    throw new Error(await readApiError(new Response(body, { status: res.status, headers: res.headers })));
  }
  let data: CopilotMongoClassicIndexResponse;
  try {
    data = JSON.parse(body) as CopilotMongoClassicIndexResponse;
  } catch {
    throw new Error('Invalid JSON in API response.');
  }
  if (!res.ok && !data.summary) {
    throw new Error(data.error ?? res.statusText);
  }
  return data;
}

export async function invokeCopilotMongoInspect(
  tool: import('./copilot/types').MongoInspectToolName,
  args: Record<string, unknown>,
  planContext?: import('./copilot/mongoPlanContextPayload').MongoPlanContextPayload,
): Promise<import('./copilot/types').MongoInspectInvokeResponse> {
  const res = await apiFetch(`${base}/api/copilot/mongo/inspect`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ tool, args, ...(planContext ? { planContext } : {}) }),
  });
  const contentType = res.headers.get('content-type') ?? '';
  const body = await res.text();
  if (!contentType.includes('application/json')) {
    throw new Error(await readApiError(new Response(body, { status: res.status, headers: res.headers })));
  }
  let data: import('./copilot/types').MongoInspectInvokeResponse & { error?: string };
  try {
    data = JSON.parse(body) as typeof data;
  } catch {
    throw new Error('Invalid JSON in API response.');
  }
  if (!res.ok && !data.summary) {
    throw new Error(data.error ?? res.statusText);
  }
  return data;
}

export async function sendCopilotChat(request: {
  sessionId: string;
  content?: string;
  toolResults?: { tool_call_id: string; content: string }[];
  schemaContext: CopilotSchemaContextPayload;
  toolsEnabled?: boolean;
}): Promise<CopilotChatApiResponse> {
  const res = await apiFetch(`${base}/api/copilot/chat?stream=1`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'text/event-stream',
    },
    body: JSON.stringify({ ...request, stream: true }),
    signal: AbortSignal.timeout(COPILOT_CHAT_CLIENT_TIMEOUT_MS),
  });
  if (!res.ok && !(res.headers.get('content-type') ?? '').includes('text/event-stream')) {
    throw new Error(await readApiError(res));
  }
  try {
    return await readCopilotChatSseResponse(res);
  } catch (error) {
    if (error instanceof Error && /HTTP \d+/.test(error.message)) {
      throw error;
    }
    if (!res.ok) {
      throw new Error(gatewayErrorMessage(res.status));
    }
    throw error;
  }
}

export type SizingAssistantStatusResponse = {
  configured: boolean;
  model: string;
};

export type SizingAssistantSessionResponse = {
  sessionId: string;
  parameters: Record<string, unknown>;
  shardPenaltyMultiplier: number;
  resourceCuratorHandoff: string;
  studioSeedAppliedKeys?: string[];
};

export type SizingAssistantStudioSeed = Record<string, unknown>;

export type SizingAssistantChatMessage = {
  role: 'user' | 'assistant' | 'tool' | 'system';
  content: string;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
};

export type SizingAssistantChatResponse = {
  sessionId: string;
  message: SizingAssistantChatMessage;
  finishReason: string | null;
  toolResults: Array<{ tool: string; ok: boolean; summary: string }>;
  parameters: Record<string, unknown>;
};

export async function fetchSizingAssistantStatus(): Promise<SizingAssistantStatusResponse> {
  const res = await apiFetch(`${base}/api/sizing-assistant/status`);
  if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
  return res.json();
}

export async function createSizingAssistantSession(
  studioSeed?: SizingAssistantStudioSeed,
): Promise<SizingAssistantSessionResponse> {
  const res = await apiFetch(`${base}/api/sizing-assistant/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(studioSeed ? { studioSeed } : {}),
  });
  if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
  return res.json();
}

export async function seedSizingAssistantSession(
  sessionId: string,
  studioSeed: SizingAssistantStudioSeed,
): Promise<SizingAssistantSessionResponse> {
  const res = await apiFetch(`${base}/api/sizing-assistant/session/${encodeURIComponent(sessionId)}/seed`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ studioSeed }),
  });
  if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
  return res.json();
}

export async function sendSizingAssistantChat(request: {
  sessionId: string;
  messages: SizingAssistantChatMessage[];
  maxToolRounds?: number;
  studioSeed?: SizingAssistantStudioSeed;
}): Promise<SizingAssistantChatResponse> {
  const res = await apiFetch(`${base}/api/sizing-assistant/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data;
}

export type ArchitectureReviewExportResponse = {
  token: string;
  filename: string;
  downloadPath: string;
};

/** Stage an architecture review markdown file for Google Save to Drive export. */
export async function createArchitectureReviewExport(request: {
  content: string;
  filename: string;
}): Promise<ArchitectureReviewExportResponse> {
  const res = await apiFetch(`${base}/api/copilot/architecture-export`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data as ArchitectureReviewExportResponse;
}

export type MongoshStatus = {
  available: boolean;
  version?: string;
  path?: string;
  error?: string;
};

export type MongoshRunResult = {
  ok: boolean;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut?: boolean;
  truncated?: boolean;
};

export async function fetchMongoshStatus(): Promise<MongoshStatus> {
  const res = await apiFetch(`${base}/api/mongosh/status`);
  if (!res.ok) throw new Error(await readApiError(res));
  return (await res.json()) as MongoshStatus;
}

export async function runMongoshScript(request: {
  uri: string;
  script: string;
  dbName?: string;
  findLimit?: number;
  /** Optional mongosh kill timeout (server clamps). */
  timeoutMs?: number;
}): Promise<MongoshRunResult> {
  const res = await apiFetch(`${base}/api/mongosh/run`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
  });
  if (!res.ok) throw new Error(await readApiError(res));
  return (await res.json()) as MongoshRunResult;
}

export type { DiagramExport, MongoDiagramExport };
