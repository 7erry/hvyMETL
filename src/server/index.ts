/**
 * hvyMETL Web API — optional UI backend; CLI remains fully available.
 */

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type Request } from 'express';
import multer from 'multer';
import { loadProjectEnv } from './loadProjectEnv.js';
import {
  buildMajorVersionReleaseMarkdown,
  majorVersionFromSemver,
  parseLatestReleaseSection,
} from './releaseNotes.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
loadProjectEnv(ROOT);
import { bootstrapAtlasMetricsConnector } from '../ml_engine/atlasApiMetrics.js';
bootstrapAtlasMetricsConnector(process.env);
import { createSqliteAdapter } from '../adapters/sqlite.js';
import { DIALECTS, resolveImportDialect } from '../dialects.js';
import { writeDesignArtifacts } from '../design/designFromModel.js';
import { explainDesignRequest, runDesignForModel } from './runDesign.js';
import { ALL_PROFILES, buildCustomProfileFromInput, getProfile } from '../profiles/profiles.js';
import { resolveWorkloadProfile } from '../profiles/resolveProfile.js';
import { inferWorkloadProfile } from '../profiles/inferProfile.js';
import { loadKnowledgeBase } from '../rag/chunker.js';
import { createRetrievalConfigFromEnv, retrieve } from '../rag/retrieval.js';
import { buildPromptBundle, buildRetrievalQuery } from '../rag/promptBundle.js';
import { parseChangelog } from '../bsonlog/parseChangelog.js';
import { createBsonlogRouter } from './bsonlogRoutes.js';
import { parseDdlToModel } from '../utilities/ddlParser.js';
import {
  normalizeSchemaImportContent,
  parseSchemaImport,
  parseSchemaImportWithMeta,
  resolveSchemaImportDialect,
} from '../utilities/schemaImport.js';
import { resolveDesignModel } from '../utilities/resolveDesignModel.js';
import { generateMockCsvFromDdl, verifyMockCsvGenerator } from '../utilities/mockCsvFromDdl.js';
import {
  ddlFromSchemaImage,
  imageMediaType,
  readGroveVisionConfig,
  SCHEMA_IMAGE_MAX_BYTES,
} from '../utilities/schemaImageImport.js';
import type { MigrationPlan, SqlStructuralModel } from '../types.js';
import { readCsvToAtlasPathFromEnv } from '../utilities/csvToAtlas.js';
import { getPipelineConfigStatus } from './pipelineConfig.js';
import { createAtlasLogsRouter } from './atlasLogsRoutes.js';
import { createArchitectureExportDownloadRouter, createCopilotRouter } from './copilotRoutes.js';
import { createSizingAssistantRouter } from '../routes/sizingAssistantRoute.js';
import { createHaAssistantRouter } from './haAssistantRouter.js';
import { createMongoShellRouter } from './mongoShellRoutes.js';
import { createReflectionJobRouter } from '../routes/reflectionJobRoutes.js';
import { ReflectionJobScheduler } from '../ml_engine/reflectionJobScheduler.js';
import { getReflectionJobStore } from '../ml_engine/reflectionJobStore.js';
import { runFullPipeline } from './runPipeline.js';
import { runFullPipelineWithStream } from './pipelineStream.js';
import {
  getMigrationStore,
  resolveMemoryDbName,
  withMigrationStore,
  type MigrationStoreConnection,
} from '../ml_engine/migrationStore.js';
import { PIPELINE_EXECUTIONS_COLLECTION } from './pipelineExecutionTypes.js';
import { generateFromPlan } from '../repogen/generate.js';
import { REPOGEN_LANGUAGES } from '../repogen/languages/index.js';
import { registerApiArtifactRoutes } from './apiArtifactRoutes.js';
import {
  buildCsvUploadResponse,
  createCsvUploadMiddleware,
  formatMulterUploadError,
  resolveCsvUploadBatchDir,
} from './csvUpload.js';
import { hostedStudioUrl, isHostedStudioRequest } from './hosted.js';
import { createLiveAgentStudioRouter } from './liveAgent.js';
import { attachLiveAgentWebSocket } from './liveAgentWs.js';
import { createLiveMongoImportRouter } from './liveMongoRoute.js';
import {
  persistPipelineCredentialOverrides,
  queryMongoUriOverride,
  resolvePipelineCredentials,
  type PipelineCredentialOverrides,
} from './pipelineCredentials.js';
import {
  pipelineResultsDownloadFilename,
  pipelineResultsZipPath,
  zipDirectory,
} from './pipelineZip.js';
import { readTenantSecrets, tenantSecretsStatus, writeTenantSecrets } from './tenantSecrets.js';
import { runInScopedEnv } from '../runtime/scopedEnv.js';
import { registerApiArtifacts, serializeApiArtifactBundle } from './apiArtifactStore.js';
import {
  authErrorHandler,
  getPublicAuthConfig,
  isAuthConfigured,
  requireAuth,
  requireRole,
  resolveEffectiveRoles,
} from './auth.js';
import { loadArchitecturePageHtml } from './architecturePage.js';
import { loadHelpPageHtml } from './helpPage.js';
import { loadTermsPageHtml } from './termsPage.js';
import {
  assertPathWithinTenantStorage,
  ensureTenantDirs,
  getRequestTenantId,
  readTenantWorkspace,
  tenantArtifactDir,
  tenantCsvBatchDir,
  tenantOutRoot,
  tenantSqliteUploadDir,
  tenantUploadRoot,
  resolveTenantPipelineRunDir,
  resolveTargetDbForRequest,
  sanitizeExecutionTargetDbForClient,
  writeTenantWorkspace,
} from './tenant.js';
import { mountWebUi } from './setupWebUi.js';
import type { DesignFromModelResult } from '../design/designFromModel.js';
import {
  enrichHostedMongoHint,
  getServerEgressIp,
  maskMongoUri,
  verifyMongoUri,
} from '../utilities/mongoConnectivity.js';
import {
  listBuiltinExamples,
  readBuiltinExample,
  resolveBuiltinExamplesDir,
} from './builtinExamples.js';

const KNOWLEDGE_DIR = join(ROOT, 'knowledge');
const UPLOAD_DIR = join(ROOT, 'web-uploads');
const PORT = Number(process.env.HVYMETL_UI_PORT ?? 3847);

mkdirSync(UPLOAD_DIR, { recursive: true });

async function prepareTenantMigrationStoreForReflection(
  tenantId: string,
): Promise<{ ok: true; connection: MigrationStoreConnection } | { ok: false; error: string }> {
  const hosted = process.env.HVYMETL_HOSTED === '1';
  const creds = resolvePipelineCredentials(ROOT, tenantId, {
    hosted,
    authEnabled: isAuthConfigured(),
    overrides: {},
  });
  const mongoUri = creds.mongoUri?.trim();
  if (!mongoUri) {
    return {
      ok: false,
      error: 'MONGODB_URI is required for scheduled reflection (set in .env or tenant secrets).',
    };
  }
  return { ok: true, connection: { mongoUri, dbName: resolveMemoryDbName(process.env) } };
}

const reflectionJobScheduler = new ReflectionJobScheduler(getReflectionJobStore(), {
  prepareTenantStore: prepareTenantMigrationStoreForReflection,
});

type TenantContext = {
  tenantId: string;
  csvAllowedRoots: string[] | undefined;
};

function tenantContextFromRequest(req: Request): TenantContext {
  const tenantId = getRequestTenantId(req);
  ensureTenantDirs(ROOT, tenantId);
  const csvAllowedRoots = isAuthConfigured()
    ? [tenantUploadRoot(ROOT, tenantId), tenantOutRoot(ROOT, tenantId)]
    : undefined;
  return { tenantId, csvAllowedRoots };
}

function scopedCsvSourcePath(req: Request, requestedPath?: string): string | undefined {
  const path = requestedPath?.trim();
  if (!path) return undefined;
  if (isAuthConfigured()) {
    const { tenantId } = tenantContextFromRequest(req);
    assertPathWithinTenantStorage(ROOT, tenantId, path);
  }
  return path;
}

/** File name only, used as the MongoDB JSON collection name. */
function schemaImportFileLabel(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const base = raw.split(/[/\\]/).pop()?.trim() ?? '';
  if (!base || base.length > 180 || !/^[\w. -]+$/.test(base)) return undefined;
  return base;
}

function pipelineCredentialOverridesFromBody(body: Record<string, unknown> | undefined): PipelineCredentialOverrides {
  return {
    mongoUri: typeof body?.mongoUri === 'string' ? body.mongoUri : undefined,
    mongodbModelKey: typeof body?.mongodbModelKey === 'string' ? body.mongodbModelKey : undefined,
    csvToAtlasPath: typeof body?.csvToAtlasPath === 'string' ? body.csvToAtlasPath : undefined,
  };
}

function resolveTenantMongoUriForRequest(
  req: Request,
  tenantId: string,
  queryOverride?: string,
): string {
  const hosted = isHostedStudioRequest(req);
  const authEnabled = isAuthConfigured();
  const creds = resolvePipelineCredentials(ROOT, tenantId, {
    hosted,
    authEnabled,
    overrides: { mongoUri: queryMongoUriOverride(hosted, queryOverride) },
  });
  return creds.mongoUri?.trim() || '';
}

async function withTenantMlEnv<T>(req: Request, tenantId: string, fn: () => Promise<T>): Promise<T> {
  const hosted = isHostedStudioRequest(req);
  const authEnabled = isAuthConfigured();
  const creds = resolvePipelineCredentials(ROOT, tenantId, {
    hosted,
    authEnabled,
    overrides: {},
  });
  return runInScopedEnv(
    {
      MONGODB_URI: creds.mongoUri,
      MONGODB_MODEL_KEY: creds.mongodbModelKey,
    },
    fn,
  );
}

function resolveWebPipelineCredentials(req: Request, tenantId: string) {
  const hosted = isHostedStudioRequest(req);
  const authEnabled = isAuthConfigured();
  const overrides = pipelineCredentialOverridesFromBody(req.body);
  persistPipelineCredentialOverrides(ROOT, tenantId, hosted, authEnabled, overrides);
  const creds = resolvePipelineCredentials(ROOT, tenantId, {
    hosted,
    authEnabled,
    overrides,
  });
  return { hosted, authEnabled, creds };
}

const app = express();
if (
  process.env.NODE_ENV === 'production' ||
  process.env.HVYMETL_HOSTED === '1' ||
  Boolean(process.env.HVYMETL_HOSTED_URL?.trim())
) {
  app.set('trust proxy', 1);
}
app.disable('x-powered-by');
app.use(cors({ origin: studioCorsOrigin }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (isHostedStudioRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  res.setHeader('Content-Security-Policy', contentSecurityPolicy());
  next();
});
app.use(express.json({ limit: '4mb' }));

function studioCorsOrigin(
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void,
): void {
  if (!origin) {
    callback(null, true);
    return;
  }
  if (origin === hostedStudioUrl().replace(/\/+$/, '')) {
    callback(null, true);
    return;
  }
  try {
    const url = new URL(origin);
    const local = (url.hostname === 'localhost' || url.hostname === '127.0.0.1') && url.protocol === 'http:';
    callback(null, local);
  } catch {
    callback(null, false);
  }
}

function auth0ConnectOrigin(): string | null {
  const issuer = process.env.AUTH0_ISSUER_BASE_URL?.trim();
  if (!issuer) return null;
  try {
    return new URL(issuer).origin;
  } catch {
    return null;
  }
}

/** default-src 'self' plus the Auth0 tenant and the Google hosts the Drive picker loads. */
function contentSecurityPolicy(): string {
  const auth0 = auth0ConnectOrigin();
  const extra = [auth0, 'https://accounts.google.com', 'https://apis.google.com', 'https://www.googleapis.com'].filter(
    (host): host is string => Boolean(host),
  );
  const sources = ["'self'", ...extra].join(' ');
  const auth0Source = auth0 ? ` ${auth0}` : '';
  return [
    `default-src ${sources}`,
    `script-src 'self' https://accounts.google.com${auth0Source}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    // /help <video> tags load the tutorial mp4s from raw GitHub.
    "media-src 'self' blob: https://raw.githubusercontent.com",
    `connect-src ${sources}`,
    `frame-src https://accounts.google.com https://apis.google.com${auth0Source}`,
    "font-src 'self' data:",
  ].join('; ');
}

function readPackageVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version?: string };
    return pkg.version ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

function readReleaseNotesPayload(version: string): {
  releaseHeading?: string;
  releaseNotes?: string;
  releaseNotesSummary?: string;
} {
  try {
    const releaseMarkdown = readFileSync(join(ROOT, 'RELEASE.md'), 'utf8');
    const latest = parseLatestReleaseSection(releaseMarkdown);
    const major = majorVersionFromSemver(version);
    return {
      releaseHeading: latest?.heading,
      releaseNotes: latest?.body,
      releaseNotesSummary:
        major !== null ? (buildMajorVersionReleaseMarkdown(releaseMarkdown, major) ?? undefined) : undefined,
    };
  } catch {
    return {};
  }
}

function persistDesignApiArtifacts(
  result: DesignFromModelResult,
  tenantId: string,
  kind: 'ui-design' | 'ui-export',
  label: string,
) {
  const outDir = tenantArtifactDir(ROOT, tenantId, kind);
  const paths = writeDesignArtifacts(outDir, result);
  const registered = registerApiArtifacts(outDir, label, tenantId);
  return {
    paths,
    apiArtifacts: registered ? serializeApiArtifactBundle(registered) : null,
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, name: 'hvyMETL', version: readPackageVersion() });
});

app.get('/api/release-notes', requireAuth, (_req, res) => {
  const version = readPackageVersion();
  res.json({ ok: true, name: 'hvyMETL', version, ...readReleaseNotesPayload(version) });
});

app.get('/api/auth/config', (req, res) => {
  res.json({ ...getPublicAuthConfig(), hosted: isHostedStudioRequest(req) });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  if (!isAuthConfigured()) {
    res.json({ userId: 'local-dev', roles: ['admin', 'developer', 'manager'] });
    return;
  }
  const payload = (req as Request & { auth?: { payload?: Record<string, unknown> } }).auth?.payload;
  const resolved = resolveEffectiveRoles(payload);
  res.json({
    userId: typeof payload?.sub === 'string' ? payload.sub : '',
    roles: resolved.roles,
    rolesSource: resolved.source,
  });
});

app.get('/help', (_req, res) => {
  try {
    res.type('html').send(loadHelpPageHtml(ROOT));
  } catch (error) {
    res.status(500).type('text/plain').send(String(error));
  }
});

app.get('/terms', (_req, res) => {
  try {
    res.type('html').send(loadTermsPageHtml(ROOT));
  } catch (error) {
    res.status(500).type('text/plain').send(String(error));
  }
});

app.get('/architecture', (_req, res) => {
  try {
    res.type('html').send(loadArchitecturePageHtml(ROOT));
  } catch (error) {
    res.status(500).type('text/plain').send(String(error));
  }
});

app.use('/api/dialects', ...requireRole(['admin', 'developer', 'manager']));
app.use('/api/profiles', ...requireRole(['admin', 'developer', 'manager']));
app.use('/api/artifacts', ...requireRole(['admin', 'developer', 'manager']));
app.use('/api/schema', ...requireRole(['admin', 'developer']));
app.use('/api/schema', createLiveMongoImportRouter());
app.use(
  '/api/schema',
  createLiveAgentStudioRouter({
    stagingRoot: ROOT,
    resolveStagingRoot: (req) => {
      if (!isAuthConfigured()) return ROOT;
      const tenantId = getRequestTenantId(req);
      ensureTenantDirs(ROOT, tenantId);
      return tenantUploadRoot(ROOT, tenantId);
    },
  }),
);
app.use('/api/design', ...requireRole(['admin', 'developer']));
app.use('/api/export', ...requireRole(['admin', 'developer']));
app.use('/api/repogen', ...requireRole(['admin', 'developer']));
app.use('/api/pipeline', ...requireRole(['admin', 'developer']));
app.use('/api/mock-csv', ...requireRole(['admin', 'developer']));
app.use('/api/workspace', ...requireRole(['admin', 'developer', 'manager']));
app.use('/api/atlas', ...requireRole(['admin', 'developer', 'manager']), createAtlasLogsRouter());
app.use('/api/copilot', createArchitectureExportDownloadRouter());
app.use('/api/copilot', ...requireRole(['admin', 'developer']), createCopilotRouter());
app.use('/api/sizing-assistant', ...requireRole(['admin', 'developer']), createSizingAssistantRouter());
app.use('/api/ha-assistant', ...requireRole(['admin', 'developer']), createHaAssistantRouter());
app.use('/api/mongosh', ...requireRole(['admin', 'developer']), createMongoShellRouter());
app.use(
  '/api/reflection-jobs',
  ...requireRole(['admin', 'developer', 'manager']),
  createReflectionJobRouter({ scheduler: reflectionJobScheduler }),
);

registerApiArtifactRoutes(app, ROOT);

app.get('/api/workspace', (req, res) => {
  try {
    const { tenantId } = tenantContextFromRequest(req);
    res.json({ workspace: readTenantWorkspace(ROOT, tenantId) ?? {} });
  } catch (error) {
    res.status(401).json({ error: String(error) });
  }
});

app.put('/api/workspace', (req, res) => {
  try {
    const { tenantId } = tenantContextFromRequest(req);
    const workspace = writeTenantWorkspace(ROOT, tenantId, req.body ?? {});
    res.json({ workspace });
  } catch (error) {
    res.status(400).json({ error: String(error) });
  }
});

/** Masked per-tenant MongoDB URI and model key (hosted studio). */
app.get('/api/workspace/secrets', (req, res) => {
  try {
    const { tenantId } = tenantContextFromRequest(req);
    const secrets = readTenantSecrets(ROOT, tenantId);
    res.json({ secrets: tenantSecretsStatus(secrets) });
  } catch (error) {
    res.status(401).json({ error: String(error) });
  }
});

/** Save per-tenant MongoDB URI and/or MONGODB_MODEL_KEY. Values are never echoed back in full. */
app.put('/api/workspace/secrets', (req, res) => {
  try {
    const { tenantId } = tenantContextFromRequest(req);
    const body = req.body ?? {};
    const patch: Partial<{ mongoUri: string; mongodbModelKey: string }> = {};
    if ('mongoUri' in body) patch.mongoUri = typeof body.mongoUri === 'string' ? body.mongoUri : '';
    if ('mongodbModelKey' in body) patch.mongodbModelKey = typeof body.mongodbModelKey === 'string' ? body.mongodbModelKey : '';
    const saved = writeTenantSecrets(ROOT, tenantId, patch);
    res.json({ secrets: tenantSecretsStatus(saved) });
  } catch (error) {
    res.status(400).json({ error: String(error) });
  }
});

app.get('/api/dialects', (_req, res) => {
  res.json(DIALECTS);
});

app.get('/api/profiles', (_req, res) => {
  res.json(
    ALL_PROFILES.map((p) => ({
      id: p.id,
      label: p.label,
      description: p.description,
      telemetry: p.telemetry,
      preferredPatterns: p.preferredPatterns,
      writeConcern: p.writeConcern,
      readPreference: p.readPreference,
      compression: p.compression,
      pool: p.pool,
    })),
  );
});

/** Build a custom workload profile from user-supplied telemetry and driver tuning. */
app.post('/api/profiles/custom', (req, res) => {
  try {
    const profile = buildCustomProfileFromInput(req.body);
    res.json({ profile });
  } catch (error) {
    res.status(400).json({ error: String(error) });
  }
});

/** Infer workload profile from a structural model (same logic as schema import auto-detect). */
app.post('/api/profiles/infer', (req, res) => {
  const model = req.body?.model as SqlStructuralModel | undefined;
  if (!model?.tables?.length) {
    res.status(400).json({ error: 'model with tables is required' });
    return;
  }
  try {
    const inferred = inferWorkloadProfile(model);
    res.json({ inferred, profile: getProfile(inferred.profileId) });
  } catch (error) {
    res.status(400).json({ error: String(error) });
  }
});

/** Parse a BSONLog databaseChangeLog (YAML or JSON) for the changelog view. */
app.post('/api/bsonlog/parse', (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text : '';
  const result = parseChangelog(text);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({ changeSets: result.changeSets });
});

app.use('/api/bsonlog', ...requireRole(['admin', 'developer']), createBsonlogRouter());

/** Instant schema import from one DDL query / script. */
app.post('/api/schema/import-ddl', (req, res) => {
  const ddl = normalizeSchemaImportContent(req.body?.ddl);
  if (!ddl.trim()) {
    res.status(400).json({ error: 'ddl is required' });
    return;
  }
  let dialect: string;
  try {
    dialect = resolveImportDialect(req.body?.dialect);
  } catch (error) {
    res.status(400).json({ error: String(error) });
    return;
  }
  try {
    const imported = parseSchemaImportWithMeta(ddl, dialect, schemaImportFileLabel(req.body?.sourceLabel));
    if (imported.model.tables.length === 0) {
      throw new Error('No tables found in schema import. Check dialect and content.');
    }
    const inferred = inferWorkloadProfile(imported.model);
    res.json({
      model: imported.model,
      ddl: imported.displayText,
      dialect: imported.resolvedDialect,
      tableCount: imported.model.tables.length,
      inferred,
    });
  } catch (error) {
    res.status(400).json({ error: String(error) });
  }
});

/** List bundled example DDL scripts available on the server (~/hvymetl/examples or repo). */
app.get('/api/schema/builtin-examples', (_req, res) => {
  try {
    const location = resolveBuiltinExamplesDir();
    const examples = listBuiltinExamples(location.path);
    res.json({ examples, examplesDir: location.path, source: location.source });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

/** Load and parse one bundled example DDL by id. */
app.post('/api/schema/import-builtin-example', (req, res) => {
  const exampleId = String(req.body?.exampleId ?? req.body?.id ?? '').trim();
  if (!exampleId) {
    res.status(400).json({ error: 'exampleId is required' });
    return;
  }
  try {
    const location = resolveBuiltinExamplesDir();
    const { ddl, dialect, summary } = readBuiltinExample(location.path, exampleId);
    const model = parseSchemaImport(ddl, dialect, `example:${exampleId}`);
    const inferred = inferWorkloadProfile(model);
    res.json({
      model,
      ddl,
      dialect,
      exampleId: summary.id,
      label: summary.label,
      description: summary.description,
      suggestedProfileId: summary.suggestedProfileId,
      tableCount: model.tables.length,
      inferred,
    });
  } catch (error) {
    res.status(400).json({ error: String(error) });
  }
});

/** Turn an ER diagram image into DDL with Grove vision. The existing import parser consumes the SQL. */
app.post('/api/schema/import-image', (req, res) => {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: SCHEMA_IMAGE_MAX_BYTES },
  }).single('image');
  upload(req, res, (uploadError: unknown) => {
    if (uploadError) {
      const tooBig = uploadError instanceof multer.MulterError && uploadError.code === 'LIMIT_FILE_SIZE';
      res.status(tooBig ? 413 : 400).json({ error: tooBig ? 'Image exceeds 8MB.' : String(uploadError) });
      return;
    }
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'image file is required' });
      return;
    }
    void (async () => {
      try {
        const mediaType = imageMediaType(file.mimetype, file.originalname);
        const ddl = await ddlFromSchemaImage(file.buffer, mediaType, readGroveVisionConfig());
        res.json({ ddl });
      } catch (error) {
        res.status(400).json({ error: error instanceof Error ? error.message : String(error) });
      }
    })();
  });
});

/** Import schema from uploaded SQLite database. */
app.post('/api/schema/import-sqlite', (req, res) => {
  let tenantId: string;
  try {
    tenantId = tenantContextFromRequest(req).tenantId;
  } catch (error) {
    res.status(401).json({ error: String(error) });
    return;
  }

  const sqliteUpload = multer({ dest: tenantSqliteUploadDir(ROOT, tenantId) }).single('database');
  sqliteUpload(req, res, (uploadError: unknown) => {
    if (uploadError) {
      res.status(400).json({ error: String(uploadError) });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'database file is required' });
      return;
    }
    try {
      const adapter = createSqliteAdapter(req.file.path);
      const model = adapter.introspect();
      const ddl = adapter.dumpDdl();
      adapter.close();
      const inferred = inferWorkloadProfile(model);
      res.json({ model, ddl, dialect: 'sqlite', sourcePath: req.file.path, inferred });
    } catch (error) {
      res.status(400).json({ error: String(error) });
    }
  });
});

/** AI/RAG design preview: CSV enrichment (when available) + ML engine → migration plan. */
app.post('/api/design', async (req, res) => {
  try {
    const { tenantId, csvAllowedRoots } = tenantContextFromRequest(req);
    const model = resolveDesignModel({
      ddl: req.body?.ddl as string | undefined,
      dialect: req.body?.dialect as string | undefined,
      model: req.body?.model as SqlStructuralModel | undefined,
    });
    const profile = resolveWorkloadProfile(req.body);
    const csvSourcePath = scopedCsvSourcePath(req, req.body?.csvSourcePath as string | undefined);
    const result = await withTenantMlEnv(req, tenantId, () =>
      runDesignForModel({
        model,
        profile,
        knowledgeDir: KNOWLEDGE_DIR,
        csvSourcePath,
        csvAllowedRoots,
        cardinalityOverrides: req.body?.cardinalityOverrides as Record<string, number> | undefined,
        forceEmbedOverrides: req.body?.forceEmbedOverrides as Record<string, boolean> | undefined,
        embedDirectionOverrides: req.body?.embedDirectionOverrides as Record<string, boolean> | undefined,
        timeSeriesOverrides: req.body?.timeSeriesOverrides as import('../types.js').TimeSeriesOverrides | undefined,
        dialect: req.body?.dialect as string | undefined,
      }),
    );
    const { apiArtifacts } = persistDesignApiArtifacts(result, tenantId, 'ui-design', 'ui-design');
    res.json({ ...result, apiArtifacts });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

/** Design preview with CSV files uploaded for row count / cardinality enrichment. */
app.post('/api/design/with-csv', (req, res) => {
  let tenantId: string;
  let csvAllowedRoots: string[] | undefined;
  try {
    ({ tenantId, csvAllowedRoots } = tenantContextFromRequest(req));
  } catch (error) {
    res.status(401).json({ error: String(error) });
    return;
  }

  const batchDir = tenantCsvBatchDir(ROOT, tenantId, 'design-csv');
  const csvUpload = multer({
    storage: multer.diskStorage({
      destination: (_uploadReq, _file, cb) => cb(null, batchDir),
      filename: (_uploadReq, file, cb) => cb(null, file.originalname),
    }),
  }).array('csvs', 500);

  csvUpload(req, res, async (uploadError: unknown) => {
    if (uploadError) {
      res.status(400).json({ error: String(uploadError) });
      return;
    }
    try {
      const files = req.files as Express.Multer.File[] | undefined;
      if (!files?.length) {
        res.status(400).json({ error: 'At least one CSV file is required' });
        return;
      }
      const model = resolveDesignModel({
        ddl: req.body?.ddl as string | undefined,
        dialect: req.body?.dialect as string | undefined,
        model: req.body?.model ? (JSON.parse(String(req.body.model)) as SqlStructuralModel) : undefined,
      });
      const profile = resolveWorkloadProfile({
        profileId: req.body?.profileId,
        customProfile: req.body?.customProfile ? JSON.parse(String(req.body.customProfile)) : undefined,
        customTelemetry: req.body?.customTelemetry ? JSON.parse(String(req.body.customTelemetry)) : undefined,
      });
      const result = await withTenantMlEnv(req, tenantId, () =>
        runDesignForModel({
          model,
          profile,
          knowledgeDir: KNOWLEDGE_DIR,
          csvSourcePath: batchDir,
          csvAllowedRoots,
          cardinalityOverrides: req.body?.cardinalityOverrides
            ? JSON.parse(String(req.body.cardinalityOverrides)) as Record<string, number>
            : undefined,
          forceEmbedOverrides: req.body?.forceEmbedOverrides
            ? JSON.parse(String(req.body.forceEmbedOverrides)) as Record<string, boolean>
            : undefined,
          embedDirectionOverrides: req.body?.embedDirectionOverrides
            ? JSON.parse(String(req.body.embedDirectionOverrides)) as Record<string, boolean>
            : undefined,
          timeSeriesOverrides: req.body?.timeSeriesOverrides
            ? JSON.parse(String(req.body.timeSeriesOverrides)) as import('../types.js').TimeSeriesOverrides
            : undefined,
          dialect: req.body?.dialect as string | undefined,
        }),
      );
      const { apiArtifacts } = persistDesignApiArtifacts(result, tenantId, 'ui-design', 'ui-design');
      res.json({ ...result, apiArtifacts });
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });
});

/** Explain why patterns/embeds were applied for a model + plan (no ML re-run). */
app.post('/api/design/explain', (req, res) => {
  try {
    let model: SqlStructuralModel;
    if (req.body?.ddl) {
      model = parseSchemaImport(String(req.body.ddl), String(req.body?.dialect ?? 'import'));
    } else if (req.body?.model) {
      model = req.body.model as SqlStructuralModel;
    } else {
      res.status(400).json({ error: 'Provide ddl or model in body' });
      return;
    }
    const profile = resolveWorkloadProfile(req.body);
    const plan = req.body?.plan as MigrationPlan | undefined;
    const csvSourcePath = scopedCsvSourcePath(req, req.body?.csvSourcePath as string | undefined);
    const { csvAllowedRoots } = tenantContextFromRequest(req);
    const summary = explainDesignRequest(
      {
        model,
        profile,
        knowledgeDir: KNOWLEDGE_DIR,
        csvSourcePath,
        csvAllowedRoots,
        cardinalityOverrides: req.body?.cardinalityOverrides as Record<string, number> | undefined,
        forceEmbedOverrides: req.body?.forceEmbedOverrides as Record<string, boolean> | undefined,
        embedDirectionOverrides: req.body?.embedDirectionOverrides as Record<string, boolean> | undefined,
        timeSeriesOverrides: req.body?.timeSeriesOverrides as import('../types.js').TimeSeriesOverrides | undefined,
        dialect: req.body?.dialect as string | undefined,
      },
      plan,
    );
    res.json(summary);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

/** Export migration artifacts (plan JSON + design report markdown). */
app.post('/api/export/migration', async (req, res) => {
  try {
    const { tenantId, csvAllowedRoots } = tenantContextFromRequest(req);
    const model = req.body?.model as SqlStructuralModel | undefined;
    const ddl = req.body?.ddl as string | undefined;
    const resolved = model ?? (ddl ? parseDdlToModel(ddl) : null);
    if (!resolved) {
      res.status(400).json({ error: 'model or ddl required' });
      return;
    }
    const profile = resolveWorkloadProfile(req.body);
    const csvSourcePath = scopedCsvSourcePath(req, req.body?.csvSourcePath as string | undefined);
    const result = await runDesignForModel({
      model: resolved,
      profile,
      knowledgeDir: KNOWLEDGE_DIR,
      csvSourcePath,
      csvAllowedRoots,
      cardinalityOverrides: req.body?.cardinalityOverrides as Record<string, number> | undefined,
      forceEmbedOverrides: req.body?.forceEmbedOverrides as Record<string, boolean> | undefined,
      embedDirectionOverrides: req.body?.embedDirectionOverrides as Record<string, boolean> | undefined,
      timeSeriesOverrides: req.body?.timeSeriesOverrides as import('../types.js').TimeSeriesOverrides | undefined,
      dialect: req.body?.dialect as string | undefined,
    });
    const { paths, apiArtifacts } = persistDesignApiArtifacts(result, tenantId, 'ui-export', 'ui-export');
    res.json({
      ...result,
      paths,
      apiArtifacts,
      migrationPlanJson: result.plan,
      designReportMarkdown: result.designReport,
    });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

/** Export RAG-grounded prompt bundle for Cursor / LLM migration workflows. */
app.post('/api/export/prompts', async (req, res) => {
  try {
    const profile = resolveWorkloadProfile(req.body);
    const ddl = String(req.body?.ddl ?? '');
    if (!ddl.trim()) {
      res.status(400).json({ error: 'ddl is required' });
      return;
    }
    const chunks = loadKnowledgeBase(KNOWLEDGE_DIR);
    const config = createRetrievalConfigFromEnv();
    const retrieved = await retrieve(chunks, buildRetrievalQuery(profile), 8, config);
    const prompts = buildPromptBundle({ profile, ddl, retrievedChunks: retrieved });
    res.json({ prompts, retrievalStrategy: config.voyageProvider ? 'hybrid' : config.openaiProvider ? 'vector' : 'bm25' });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

/** List MongoDB officially supported client languages for repogen. */
app.get('/api/repogen/languages', (_req, res) => {
  res.json(
    REPOGEN_LANGUAGES.map((language) => ({
      id: language.id,
      label: language.label,
      driverName: language.driverName,
    })),
  );
});

/** Generate typed repository layer source from a migration plan. */
app.post('/api/repogen/generate', (req, res) => {
  try {
    const language = String(req.body?.language ?? 'node');
    const planBody = req.body?.plan as MigrationPlan | undefined;
    const planJson = req.body?.planJson as string | undefined;

    let plan: MigrationPlan | null = planBody ?? null;
    if (!plan && planJson) {
      plan = JSON.parse(planJson) as MigrationPlan;
    }
    if (!plan?.collections?.length) {
      res.status(400).json({ error: 'plan or planJson with collections is required' });
      return;
    }

    const result = generateFromPlan({ plan, language });
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: String(error) });
  }
});

/** Pipeline config status (non-secret) for the UI. */
app.get('/api/pipeline/config', async (req, res) => {
  try {
    const { tenantId } = tenantContextFromRequest(req);
    const hosted = isHostedStudioRequest(req);
    const authEnabled = isAuthConfigured();
    const serverManagedCsvToAtlas = hosted && authEnabled;
    const schemaDialect = String(req.query?.schemaDialect ?? req.query?.dialect ?? '').trim() || undefined;
    const rawCsvSourcePath = String(req.query?.csvSourcePath ?? req.query?.importedSourcePath ?? '').trim() || undefined;
    let csvSourcePath = rawCsvSourcePath;
    if (rawCsvSourcePath) {
      try {
        csvSourcePath = scopedCsvSourcePath(req, rawCsvSourcePath);
      } catch (error) {
        res.status(403).json({ error: String(error) });
        return;
      }
    }
    const csvToAtlasPath = serverManagedCsvToAtlas
      ? undefined
      : String(req.query?.csvToAtlasPath ?? '').trim() || undefined;
    const generateMockCsv = req.query?.generateMockCsv === 'true' || req.query?.generateMockCsv === '1';
    const expectedTables = String(req.query?.expectedTables ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    const mongoUriOverride = String(req.query?.mongoUri ?? '').trim() || undefined;
    const modelKeyOverride = String(req.query?.mongodbModelKey ?? '').trim() || undefined;
    const credentialOverrides = {
      mongoUri: mongoUriOverride,
      mongodbModelKey: modelKeyOverride,
      csvToAtlasPath,
    };
    const creds = resolvePipelineCredentials(ROOT, tenantId, {
      hosted,
      authEnabled,
      overrides: credentialOverrides,
    });
    const effectiveMongoUri = creds.mongoUri?.trim() || '';
    const effectiveModelKey = creds.mongodbModelKey?.trim() || '';

    const configEnv: NodeJS.ProcessEnv = { ...process.env };
    if (effectiveMongoUri) configEnv.MONGODB_URI = effectiveMongoUri;
    if (effectiveModelKey) configEnv.MONGODB_MODEL_KEY = effectiveModelKey;

    const status = getPipelineConfigStatus(configEnv, {
      schemaDialect,
      csvSourcePath,
      csvToAtlasPath,
      generateMockCsv,
      expectedTables,
    });

    let mongoConnectivity = effectiveMongoUri
      ? await verifyMongoUri(effectiveMongoUri, { timeoutMs: 12_000 })
      : { ok: false as const, code: 'MISSING_URI', message: 'MONGODB_URI is not set.', hint: authEnabled && hosted ? 'Add your MongoDB Atlas URI in pipeline settings.' : 'Add MONGODB_URI to .env (see .env.example).' };

    const hostedUrl = hostedStudioUrl();
    const serverEgressIp = hosted ? await getServerEgressIp() : null;
    if (!mongoConnectivity.ok && hosted) {
      mongoConnectivity = enrichHostedMongoHint(mongoConnectivity, { hostedUrl, serverEgressIp });
    }

    const storedSecrets = authEnabled ? readTenantSecrets(ROOT, tenantId) : null;
    const csvToAtlasFromEnv = Boolean(readCsvToAtlasPathFromEnv(process.env));

    res.json({
      ...status,
      csvToAtlasFromEnv: csvToAtlasFromEnv || status.csvToAtlasFromEnv,
      mongoUriMasked: effectiveMongoUri ? maskMongoUri(effectiveMongoUri) : undefined,
      mongodbModelKeyMasked: effectiveModelKey
        ? tenantSecretsStatus({ version: 1, updatedAt: '', mongodbModelKey: effectiveModelKey }).mongodbModelKeyMasked
        : storedSecrets?.mongodbModelKey
          ? tenantSecretsStatus(storedSecrets).mongodbModelKeyMasked
          : undefined,
      mongoConnectivity,
      serverEgressIp: serverEgressIp ?? undefined,
      hostedUrl: hosted ? hostedUrl : undefined,
      requiresCsvUpload: serverManagedCsvToAtlas,
      serverManagedCsvToAtlas,
      tenantSecrets: authEnabled ? tenantSecretsStatus(storedSecrets) : undefined,
      mockCsvGenerator: verifyMockCsvGenerator(ROOT),
    });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

/** List recent pipeline executions stored in MongoDB (newest first). */
app.get('/api/pipeline/executions', async (req, res) => {
  try {
    const { tenantId } = tenantContextFromRequest(req);
    const mongoUri = resolveTenantMongoUriForRequest(req, tenantId, String(req.query?.mongoUri ?? '').trim() || undefined);
    if (!mongoUri) {
      res.status(400).json({ error: 'MONGODB_URI is required to list pipeline executions.' });
      return;
    }
    const limit = Math.min(Math.max(Number(req.query?.limit ?? 20), 1), 100);
    const executions = await withMigrationStore(
      { mongoUri, dbName: resolveMemoryDbName(process.env) },
      async () => {
        const store = getMigrationStore();
        return store.listPipelineExecutions(limit, isAuthConfigured() ? tenantId : undefined);
      },
    );
    res.json({
      memoryDb: resolveMemoryDbName(process.env),
      collection: PIPELINE_EXECUTIONS_COLLECTION,
      count: executions.length,
      executions: executions.map((execution) => sanitizeExecutionTargetDbForClient(execution, req)),
    });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

/** Fetch one pipeline execution by id (includes migration plan, design report, csv manifest). */
app.get('/api/pipeline/executions/:executionId', async (req, res) => {
  try {
    const { tenantId } = tenantContextFromRequest(req);
    const mongoUri = resolveTenantMongoUriForRequest(req, tenantId, String(req.query?.mongoUri ?? '').trim() || undefined);
    if (!mongoUri) {
      res.status(400).json({ error: 'MONGODB_URI is required to fetch pipeline executions.' });
      return;
    }
    const execution = await withMigrationStore(
      { mongoUri, dbName: resolveMemoryDbName(process.env) },
      async () => {
        const store = getMigrationStore();
        return store.findPipelineExecution(
          String(req.params.executionId),
          isAuthConfigured() ? tenantId : undefined,
        );
      },
    );
    if (!execution) {
      res.status(404).json({ error: 'Pipeline execution not found.' });
      return;
    }
    res.json({ execution: sanitizeExecutionTargetDbForClient(execution, req) });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

/** Shared JSON shape for pipeline run responses. */
function pipelineRunResponse(
  result: Awaited<ReturnType<typeof runFullPipeline>>,
  _req: import('express').Request,
) {
  return {
    ok: result.ok,
    errors: result.errors,
    paths: result.paths,
    runId: result.runId,
    zipDownloadUrl: result.runId ? `/api/pipeline/runs/${result.runId}/download` : undefined,
    targetDb: result.targetDb,
    csvSource: result.csvSource,
    imports: result.imports,
    csvSourcePath: result.csvSource.path,
    retrievalStrategy: result.design.retrievalStrategy,
    modelTokenUsage: result.design.modelTokenUsage,
    migrationPlanJson: result.design.plan,
    designReportMarkdown: result.design.designReport,
    feedback: result.feedback,
    execution: result.execution,
    apiArtifacts: result.apiArtifacts,
  };
}

/** Resolve logical + physical target database names from the request body. */
async function resolvePipelineTargetDbFromRequest(req: import('express').Request, bodyTargetDb?: string) {
  try {
    return await resolveTargetDbForRequest(req, bodyTargetDb);
  } catch (error) {
    throw new Error(String(error));
  }
}

/**
 * Run full pipeline: design → csvToAtlas import from CSV exports.
 * Body may override MONGODB_URI, CSV_TO_ATLAS_PATH, csvSourcePath when not in .env.
 * Set `stream: true` for Server-Sent Events progress updates.
 */
app.post('/api/pipeline/run', async (req, res) => {
  try {
    const { tenantId, csvAllowedRoots } = tenantContextFromRequest(req);
    const profile = resolveWorkloadProfile(req.body);
    const model = req.body?.model as SqlStructuralModel | undefined;
    const ddl = String(req.body?.ddl ?? '');
    if (!model) {
      res.status(400).json({ error: 'model is required' });
      return;
    }

    const csvSourcePath = scopedCsvSourcePath(req, req.body?.csvSourcePath as string | undefined);
    const { logical: logicalTargetDb, physical: targetDb } = await resolvePipelineTargetDbFromRequest(
      req,
      req.body?.targetDb as string | undefined,
    );
    const { hosted, authEnabled, creds } = resolveWebPipelineCredentials(req, tenantId);

    const pipelineRequest = {
      profileId: profile.id,
      profile,
      model,
      ddl,
      dialect: req.body?.dialect as string | undefined,
      strictJson: req.body?.strictJson === true,
      jsonFilePath: scopedCsvSourcePath(req, typeof req.body?.jsonFilePath === 'string' ? req.body.jsonFilePath : undefined),
      csvSourcePath,
      csvAllowedRoots,
      tenantId,
      cardinalityOverrides: req.body?.cardinalityOverrides as Record<string, number> | undefined,
      forceEmbedOverrides: req.body?.forceEmbedOverrides as Record<string, boolean> | undefined,
      embedDirectionOverrides: req.body?.embedDirectionOverrides as Record<string, boolean> | undefined,
      timeSeriesOverrides: req.body?.timeSeriesOverrides as import('../types.js').TimeSeriesOverrides | undefined,
      generateMockCsv: Boolean(req.body?.generateMockCsv),
      liveUri: typeof req.body?.liveUri === 'string' ? req.body.liveUri : undefined,
      liveDatabase: typeof req.body?.liveDatabase === 'string' ? req.body.liveDatabase : undefined,
      hosted,
      mockCsvOptions: req.body?.mockCsvOptions as import('../utilities/mockCsvFromDdl.js').MockCsvOptions | undefined,
      targetDb,
      logicalTargetDb,
      drop: req.body?.drop !== false,
      mongoUri: creds.mongoUri,
      mongodbModelKey: creds.mongodbModelKey,
      csvToAtlasPath: creds.csvToAtlasPath,
      timestampedRunDir: hosted && authEnabled,
      knowledgeDir: KNOWLEDGE_DIR,
      rootDir: ROOT,
    };

    if (req.body?.stream === true) {
      await runFullPipelineWithStream(res, pipelineRequest, (result) => ({
        type: 'complete',
        ...pipelineRunResponse(result, req),
      }));
      return;
    }

    const result = await runFullPipeline(pipelineRequest);
    res.json(pipelineRunResponse(result, req));
  } catch (error) {
    const message = String(error);
    if (/database name|invalid database/i.test(message)) {
      res.status(400).json({ error: message });
      return;
    }
    res.status(500).json({ error: message });
  }
});

/** Download a zip archive of all artifacts from one pipeline run. */
app.get('/api/pipeline/runs/:runId/download', async (req, res) => {
  try {
    const { tenantId } = tenantContextFromRequest(req);
    const runId = String(req.params.runId ?? '').trim();
    const runDir = resolveTenantPipelineRunDir(ROOT, tenantId, runId);
    if (!existsSync(runDir)) {
      res.status(404).json({ error: 'Pipeline run not found.' });
      return;
    }
    const zipPath = pipelineResultsZipPath(runDir);
    if (!existsSync(zipPath)) {
      await zipDirectory(runDir, zipPath);
    }
    res.download(zipPath, pipelineResultsDownloadFilename(runId));
  } catch (error) {
    res.status(400).json({ error: String(error) });
  }
});

/** Stage CSV exports on the server before running the pipeline (hosted studio). */
app.post('/api/pipeline/upload-csv', (req, res) => {
  let tenantId: string;
  try {
    ({ tenantId } = tenantContextFromRequest(req));
  } catch (error) {
    res.status(401).json({ error: String(error) });
    return;
  }

  const appendPath = String(req.query?.csvSourcePath ?? '').trim() || undefined;
  let batchDir: string;
  try {
    batchDir = resolveCsvUploadBatchDir(ROOT, tenantId, appendPath);
  } catch (error) {
    res.status(403).json({ error: String(error) });
    return;
  }

  const csvUpload = createCsvUploadMiddleware(batchDir);

  csvUpload(req, res, (uploadError: unknown) => {
    if (uploadError) {
      const formatted = formatMulterUploadError(uploadError);
      res.status(formatted.status).json({
        error: formatted.error,
        ...(formatted.hint ? { hint: formatted.hint } : {}),
      });
      return;
    }
    try {
      const files = req.files as Express.Multer.File[] | undefined;
      if (!files?.length) {
        res.status(400).json({ error: 'At least one CSV file is required' });
        return;
      }
      res.json(buildCsvUploadResponse(batchDir));
    } catch (error) {
      res.status(500).json({ error: String(error) });
    }
  });
});

/** Run pipeline with CSV files uploaded in the same request. */
app.post('/api/pipeline/run-with-csv', (req, res) => {
  let tenantId: string;
  let csvAllowedRoots: string[] | undefined;
  try {
    ({ tenantId, csvAllowedRoots } = tenantContextFromRequest(req));
  } catch (error) {
    res.status(401).json({ error: String(error) });
    return;
  }

  const batchDir = tenantCsvBatchDir(ROOT, tenantId, 'csv-batch');
  const csvUpload = createCsvUploadMiddleware(batchDir);

  csvUpload(req, res, async (uploadError: unknown) => {
    if (uploadError) {
      res.status(400).json({ error: String(uploadError) });
      return;
    }
    try {
      const files = req.files as Express.Multer.File[] | undefined;
      if (!files?.length) {
        res.status(400).json({ error: 'At least one CSV file is required' });
        return;
      }

      const profile = resolveWorkloadProfile({
        profileId: req.body?.profileId,
        customProfile: req.body?.customProfile ? JSON.parse(String(req.body.customProfile)) : undefined,
        customTelemetry: req.body?.customTelemetry ? JSON.parse(String(req.body.customTelemetry)) : undefined,
      });
      const model = req.body?.model ? (JSON.parse(String(req.body.model)) as SqlStructuralModel) : undefined;
      const ddl = String(req.body?.ddl ?? '');
      if (!model) {
        res.status(400).json({ error: 'model is required' });
        return;
      }

      const streamProgress = req.body?.stream === 'true' || req.body?.stream === true;
      const { hosted, authEnabled, creds } = resolveWebPipelineCredentials(req, tenantId);
      const { logical: logicalTargetDb, physical: targetDb } = await resolvePipelineTargetDbFromRequest(
        req,
        req.body?.targetDb as string | undefined,
      );

      const pipelineRequest = {
        profileId: profile.id,
        profile,
        model,
        ddl,
        dialect: req.body?.dialect as string | undefined,
        csvSourcePath: batchDir,
        csvAllowedRoots,
        tenantId,
        cardinalityOverrides: req.body?.cardinalityOverrides
          ? JSON.parse(String(req.body.cardinalityOverrides)) as Record<string, number>
          : undefined,
        forceEmbedOverrides: req.body?.forceEmbedOverrides
          ? JSON.parse(String(req.body.forceEmbedOverrides)) as Record<string, boolean>
          : undefined,
        embedDirectionOverrides: req.body?.embedDirectionOverrides
          ? JSON.parse(String(req.body.embedDirectionOverrides)) as Record<string, boolean>
          : undefined,
        timeSeriesOverrides: req.body?.timeSeriesOverrides
          ? JSON.parse(String(req.body.timeSeriesOverrides)) as import('../types.js').TimeSeriesOverrides
          : undefined,
        generateMockCsv: req.body?.generateMockCsv === 'true' || req.body?.generateMockCsv === true,
        mockCsvOptions: req.body?.mockCsvOptions
          ? (JSON.parse(String(req.body.mockCsvOptions)) as import('../utilities/mockCsvFromDdl.js').MockCsvOptions)
          : undefined,
        targetDb,
        logicalTargetDb,
        drop: req.body?.drop !== 'false',
        mongoUri: creds.mongoUri,
        mongodbModelKey: creds.mongodbModelKey,
        csvToAtlasPath: creds.csvToAtlasPath,
        timestampedRunDir: hosted && authEnabled,
        knowledgeDir: KNOWLEDGE_DIR,
        rootDir: ROOT,
      };

      if (streamProgress) {
        await runFullPipelineWithStream(res, pipelineRequest, (result) => ({
          type: 'complete',
          ...pipelineRunResponse(result, req),
        }));
        return;
      }

      const result = await runFullPipeline(pipelineRequest);

      res.json(pipelineRunResponse(result, req));
    } catch (error) {
      const message = String(error);
      if (/database name|invalid database/i.test(message)) {
        res.status(400).json({ error: message });
        return;
      }
      res.status(500).json({ error: message });
    }
  });
});

/** Generate mock CSV files from DDL without running the full pipeline. */
app.post('/api/mock-csv/generate', (req, res) => {
  try {
    const { tenantId } = tenantContextFromRequest(req);
    const ddl = String(req.body?.ddl ?? '');
    const model = req.body?.model as import('../types.js').SqlStructuralModel | undefined;
    if (!ddl.trim() && !model?.tables?.length) {
      res.status(400).json({ error: 'ddl is required' });
      return;
    }
    const outDir = tenantCsvBatchDir(ROOT, tenantId, 'mock-csv');
    const mockCsvOptions = req.body?.mockCsvOptions as import('../utilities/mockCsvFromDdl.js').MockCsvOptions | undefined;
    const dialect = typeof req.body?.dialect === 'string' ? req.body.dialect : undefined;
    const result = generateMockCsvFromDdl(ddl, outDir, ROOT, { ...mockCsvOptions, dialect, model });
    res.json({
      ok: true,
      outputDir: result.outputDir,
      tables: result.tables,
      files: result.tables.map((table) => join(result.outputDir, `${table}.csv`)),
    });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

app.use(authErrorHandler);

/** Serve built UI (production) or Vite middleware (dev:ui) — same port as API. */
const devUiMode = process.env.HVYMETL_DEV_PROXY === '1';

async function startServer(): Promise<void> {
  const uiMode = await mountWebUi(app, ROOT, devUiMode);

  const server = app.listen(PORT);
  server.requestTimeout = 0;
  server.headersTimeout = 620_000;
  attachLiveAgentWebSocket(server);

  server.on('listening', () => {
    console.log(`hvyMETL Migration Studio http://localhost:${PORT}`);
    console.log(`Swagger UI http://localhost:${PORT}/api/docs`);
    console.log(`Agent WebSocket ws://localhost:${PORT}/api/agent/v2`);
    void reflectionJobScheduler.hydrateRunningJobs().catch((error) => {
      console.error(`[ml_engine/reflectionJobScheduler] Hydration failed: ${String(error)}`);
    });
    if (uiMode === 'vite') {
      console.log('UI: Vite dev server (hot reload)');
    } else if (uiMode === 'static') {
      console.log('UI: serving web/dist');
    } else {
      console.log('UI: not built — run npm run dev:ui or npm run start:ui');
    }
    console.log('CLI remains available: npm run hvymetl -- <command>');
  });

  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      console.error(
        `Cannot start hvyMETL: port ${PORT} is already in use.\n` +
          'Stop the other process or set HVYMETL_UI_PORT in .env.',
      );
    } else {
      console.error('Failed to start hvyMETL:', error);
    }
    process.exit(1);
  });
}

startServer().catch((error) => {
  console.error(error);
  process.exit(1);
});
