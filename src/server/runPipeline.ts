/**
 * Full pipeline: ML design → csvToAtlas import from user CSV exports (web UI).
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMongoDocumentDialect, pipelineImportsWithMongoTools } from '../dialects.js';
import { runInScopedEnv } from '../runtime/scopedEnv.js';
import { DEFAULT_LOGICAL_TARGET_DB, tenantArtifactDir, tenantPipelineRunDir } from './tenant.js';
import { writeDesignArtifacts, type DesignFromModelResult } from '../design/designFromModel.js';
import { designFromModelWithMlEngine } from '../ml_engine/pipelinePatch.js';
import { buildDirectEmbedPlansByTable } from '../design/patternSelector.js';
import { triggerPostMigrationReflection } from '../ml_engine/feedbackHooks.js';
import {
  getMigrationStore,
  resolveMemoryDbName,
  setMigrationStore,
  withMigrationStore,
  type MigrationStore,
} from '../ml_engine/migrationStore.js';
import { resolveWorkloadProfile } from '../profiles/resolveProfile.js';
import type { SqlStructuralModel, WorkloadProfile } from '../types.js';
import { listCsvFiles, matchCsvFilesForCollection, resolveCsvSourcePath } from '../utilities/csvSource.js';
import { normalizeMongoCollectionName } from '../utilities/naming.js';
import { enrichModelFromCsv } from '../utilities/csvModelEnrichment.js';
import {
  estimateRelationshipCardinalityFromMax,
  relationshipOverrideKey,
} from '../utilities/relationshipCardinalityStats.js';
import { collectionNeedsShapedCsv, shapeCollectionCsv } from '../utilities/csvShaper.js';
import { generateMockCsvFromDdl, type MockCsvOptions } from '../utilities/mockCsvFromDdl.js';
import { assertLivePipelineAllowed, prepareLivePipelineSource, type LiveDocumentGroup } from '../utilities/livePipelineSource.js';
import { registerApiArtifacts, serializeApiArtifactBundle } from './apiArtifactStore.js';
import { loadMongoJsonIntoCollection } from '../utilities/mongoJsonBulkWriter.js';
import { mongoJsonCollectionGroups } from '../utilities/mongoJsonParser.js';
import { resolveMongoImportBinary, runMongoImport } from '../utilities/mongoImport.js';
import { runImportCli } from '../utilities/runImportCli.js';
import { shapedCsvTextToNdjson } from '../utilities/shapedCsvToNdjson.js';
import {
  formatMongoConnectivityFailure,
  resolveMongoDatabaseNameCasing,
  verifyMongoUri,
} from '../utilities/mongoConnectivity.js';
import {
  buildPipelineImportEnv,
  getPipelineConfigStatus,
  resolvePipelineSchemaDialect,
} from './pipelineConfig.js';
import { persistPipelineExecution } from './persistPipelineExecution.js';
import type { CollectionImportSummary, PipelineFeedbackSummary } from './pipelineExecutionTypes.js';
import { PIPELINE_EXECUTIONS_COLLECTION } from './pipelineExecutionTypes.js';
import type { PipelineProgressEvent } from './pipelineProgress.js';
import { pipelineResultsZipPath, zipDirectory } from './pipelineZip.js';

export type { PipelineProgressEvent, PipelineProgressStage } from './pipelineProgress.js';
export { PIPELINE_PROGRESS_STAGES } from './pipelineProgress.js';

export type PipelineRunRequest = {
  profileId: string;
  /** Resolved custom profile (when profileId is custom). */
  profile?: WorkloadProfile;
  model: SqlStructuralModel;
  ddl: string;
  dialect?: string;
  csvSourcePath?: string;
  /** When set (hosted multi-tenant), CSV paths must fall under these roots. */
  csvAllowedRoots?: string[];
  tenantId?: string;
  cardinalityOverrides?: Record<string, number>;
  forceEmbedOverrides?: Record<string, boolean>;
  embedDirectionOverrides?: Record<string, boolean>;
  timeSeriesOverrides?: import('../types.js').TimeSeriesOverrides;
  /** Physical Atlas database name passed to csvToAtlas. */
  targetDb?: string;
  /** Logical database name stored in execution history and shown in the UI. */
  logicalTargetDb?: string;
  outDir?: string;
  drop?: boolean;
  mongoUri?: string;
  mongodbModelKey?: string;
  csvToAtlasPath?: string;
  knowledgeDir: string;
  rootDir: string;
  /** When true (or no CSV path), generate one CSV per CREATE TABLE from `ddl`. */
  generateMockCsv?: boolean;
  /** Source connection for this run. Not stored. */
  liveUri?: string;
  liveDatabase?: string;
  /** True when the caller is the hosted studio. */
  hosted?: boolean;
  liveDocumentGroups?: LiveDocumentGroup[];
  /** MongoDB JSON only. Stop the load on the first bad document. Default is lenient. */
  strictJson?: boolean;
  /** When set, re-read this NDJSON or JSON array instead of `ddl`. */
  jsonFilePath?: string;
  mockCsvOptions?: MockCsvOptions;
  /** When set, reuse this run directory instead of creating a new timestamped folder. */
  runId?: string;
  /** When false, keep writing to the shared ui-pipeline folder (local dev / tests). */
  timestampedRunDir?: boolean;
  migrationStore?: MigrationStore;
  /** Optional progress callback (web UI SSE stream). */
  onProgress?: (event: PipelineProgressEvent) => void;
};

export type { CollectionImportSummary, PipelineFeedbackSummary } from './pipelineExecutionTypes.js';

export type PipelineRunResult = {
  ok: boolean;
  design: DesignFromModelResult;
  feedback: PipelineFeedbackSummary;
  execution: {
    executionId: string;
    memoryDb: string;
    collection: string;
  };
  paths: {
    outDir: string;
    planPath: string;
    reportPath: string;
    manifestPath: string;
    feedbackPath: string;
    combinedOpenApiPath?: string;
    zipPath?: string;
  };
  runId?: string;
  targetDb?: string;
  csvSource: {
    path: string;
    collections: { name: string; sourceTable: string; files: string[] }[];
  };
  imports: CollectionImportSummary[];
  errors: string[];
  apiArtifacts?: ReturnType<typeof serializeApiArtifactBundle>;
};

function reportProgress(request: PipelineRunRequest, event: PipelineProgressEvent): void {
  request.onProgress?.(event);
}

function applyCardinalityOverrides(
  model: SqlStructuralModel,
  overrides?: Record<string, number>,
  forceEmbedOverrides?: Record<string, boolean>,
  embedDirectionOverrides?: Record<string, boolean>,
): SqlStructuralModel {
  if (
    (!overrides || Object.keys(overrides).length === 0) &&
    (!forceEmbedOverrides || Object.keys(forceEmbedOverrides).length === 0) &&
    (!embedDirectionOverrides || Object.keys(embedDirectionOverrides).length === 0)
  ) {
    return model;
  }
  return {
    ...model,
    relationships: model.relationships.map((relationship) => {
      const key = relationshipOverrideKey(relationship);
      const maxChildrenPerParent = overrides?.[key];
      const hasMaxOverride =
        typeof maxChildrenPerParent === 'number' && Number.isFinite(maxChildrenPerParent) && maxChildrenPerParent > 0;
      const forceEmbedOverride = forceEmbedOverrides?.[key];
      const hasForceEmbedOverride = forceEmbedOverride === true || forceEmbedOverride === false;
      const embedDirectionReversed = embedDirectionOverrides?.[key] === true;
      if (!hasForceEmbedOverride && !hasMaxOverride && !embedDirectionReversed) return relationship;
      return {
        ...relationship,
        ...(hasMaxOverride
          ? {
              ...estimateRelationshipCardinalityFromMax(maxChildrenPerParent),
              cardinalitySource: 'developer' as const,
            }
          : {}),
        ...(hasForceEmbedOverride ? { forceEmbed: forceEmbedOverride } : {}),
        ...(embedDirectionReversed ? { embedDirectionReversed: true } : {}),
      };
    }),
  };
}

/** Use uploaded/env CSV when present; otherwise generate mock CSV from DDL when allowed. */
function resolvePipelineCsvRoot(
  request: PipelineRunRequest,
  importEnv: NodeJS.ProcessEnv,
  outDir: string,
): string {
  if (!request.generateMockCsv) {
    return resolveCsvSourcePath(request.csvSourcePath, importEnv, request.csvAllowedRoots);
  }

  if (!request.ddl?.trim() && !request.model?.tables?.length) {
    throw new Error('DDL is required to generate mock CSV data when no CSV export directory is provided.');
  }

  const mockDir = join(outDir, 'mock-csv');
  reportProgress(request, {
    stage: 'generating',
    message: 'Generating mock CSV files from DDL (one file per table)…',
  });
  const generated = generateMockCsvFromDdl(request.ddl ?? '', mockDir, request.rootDir, {
    ...request.mockCsvOptions,
    dialect: request.dialect,
    model: request.model,
  });
  reportProgress(request, {
    stage: 'generating',
    message: `Generated ${generated.tables.length} CSV file(s) in ${generated.outputDir}`,
  });
  return generated.outputDir;
}

/** Validate inputs, run design, then import CSV exports via csvToAtlas. */
export async function runFullPipeline(request: PipelineRunRequest): Promise<PipelineRunResult> {
  const importEnv = buildPipelineImportEnv({
    mongoUri: request.mongoUri,
    mongodbModelKey: request.mongodbModelKey,
    mongoDb: request.targetDb,
    csvToAtlasPath: request.csvToAtlasPath,
  });

  return runInScopedEnv(
    {
      MONGODB_URI: importEnv.MONGODB_URI,
      MONGODB_MODEL_KEY: importEnv.MONGODB_MODEL_KEY,
    },
    () => runFullPipelineInner(request, importEnv),
  );
}

async function runFullPipelineInner(
  request: PipelineRunRequest,
  importEnv: NodeJS.ProcessEnv,
): Promise<PipelineRunResult> {
  return withMigrationStore(
    { mongoUri: importEnv.MONGODB_URI, dbName: resolveMemoryDbName(importEnv) },
    () => runFullPipelineWithStore(request, importEnv),
  );
}

async function runFullPipelineWithStore(
  request: PipelineRunRequest,
  importEnv: NodeJS.ProcessEnv,
): Promise<PipelineRunResult> {
  const startedAt = new Date().toISOString();
  const errors: string[] = [];
  const schemaDialect = resolvePipelineSchemaDialect(request.dialect, request.model);
  const usesMongoImport = pipelineImportsWithMongoTools(schemaDialect);
  reportProgress(request, {
    stage: 'validating',
    message: usesMongoImport
      ? 'Validating MongoDB URI and mongoimport…'
      : 'Validating MongoDB URI and csvToAtlas configuration…',
  });
  const config = getPipelineConfigStatus(importEnv, {
    schemaDialect,
    csvSourcePath: request.csvSourcePath,
    generateMockCsv: request.generateMockCsv,
  });
  if (!importEnv.MONGODB_URI?.trim()) {
    throw new Error('MONGODB_URI is required for Atlas import.');
  }

  const mongoCheck = await verifyMongoUri(importEnv.MONGODB_URI, { timeoutMs: 12_000 });
  if (!mongoCheck.ok) {
    throw new Error(formatMongoConnectivityFailure(mongoCheck));
  }

  const jsonDocuments = isMongoDocumentDialect(schemaDialect ?? '');
  if (usesMongoImport) {
    const mongoImport = resolveMongoImportBinary(importEnv);
    if (!mongoImport.ok) {
      throw new Error(mongoImport.error ?? 'mongoimport not found.');
    }
  } else if (!config.hasCsvToAtlas) {
    throw new Error(config.csvToAtlasValidation.errors.join(' ') || 'CSV_TO_ATLAS_PATH is not configured.');
  }

  const useTimestampedRun = request.timestampedRunDir === true && Boolean(request.tenantId);
  let runId = request.runId;
  let outDir = request.outDir;
  if (!outDir) {
    if (useTimestampedRun && request.tenantId) {
      const run = tenantPipelineRunDir(request.rootDir, request.tenantId);
      runId = run.runId;
      outDir = run.dir;
    } else if (request.tenantId) {
      outDir = tenantArtifactDir(request.rootDir, request.tenantId, 'ui-pipeline');
    } else {
      outDir = join(request.rootDir, 'out', 'ui-pipeline');
    }
  }
  mkdirSync(outDir, { recursive: true });
  if (request.liveUri?.trim()) {
    assertLivePipelineAllowed(request.hosted === true);
    reportProgress(request, { stage: 'generating', message: 'Reading a sample from the live database…' });
    const prepared = await prepareLivePipelineSource({
      uri: request.liveUri,
      database: request.liveDatabase,
      dialect: schemaDialect,
      model: request.model,
      outDir,
    });
    if (prepared.csvDir) {
      request.csvSourcePath = prepared.csvDir;
      request.generateMockCsv = false;
      request.csvAllowedRoots = [...(request.csvAllowedRoots ?? []), prepared.csvDir];
    }
    if (prepared.groups) request.liveDocumentGroups = prepared.groups;
  }

  const modelForDesign: SqlStructuralModel = request.dialect?.trim()
    ? { ...request.model, source: `ddl:${request.dialect.trim()}` }
    : request.model;

  let csvRoot = '';
  let enrichedModel = modelForDesign;
  if (!jsonDocuments) {
    csvRoot = resolvePipelineCsvRoot(request, importEnv, outDir);
    reportProgress(request, { stage: 'enriching', message: 'Measuring CSV row counts and relationship cardinality…' });
    enrichedModel = enrichModelFromCsv(modelForDesign, csvRoot);
  }

  enrichedModel = applyCardinalityOverrides(
    enrichedModel,
    request.cardinalityOverrides,
    request.forceEmbedOverrides,
    request.embedDirectionOverrides,
  );

  const memoryDb = resolveMemoryDbName(importEnv);
  if (request.migrationStore) {
    setMigrationStore(request.migrationStore);
  }

  const logicalTargetDb =
    request.logicalTargetDb ??
    request.targetDb ??
    importEnv.MONGODB_DB?.trim() ??
    DEFAULT_LOGICAL_TARGET_DB;

  const profile = request.profile ?? resolveWorkloadProfile({ profileId: request.profileId });
  const clusterId = importEnv.HVYMETL_ATLAS_CLUSTER_ID?.trim();
  reportProgress(request, {
    stage: 'designing',
    message: `Running ML-enhanced design (${profile.label})…`,
  });
  const mlDesign = await designFromModelWithMlEngine(enrichedModel, profile, request.knowledgeDir, {
    schedulePostMigrationReflection: false,
    clusterId,
    targetDatabase: logicalTargetDb,
    timeSeriesOverrides: request.timeSeriesOverrides,
  });
  const design: DesignFromModelResult = {
    plan: mlDesign.plan,
    designReport: mlDesign.designReport,
    retrievalStrategy: mlDesign.retrievalStrategy,
    modelTokenUsage: mlDesign.modelTokenUsage,
  };
  reportProgress(request, {
    stage: 'artifacts',
    message: `Writing migration plan, schemas, and OpenAPI docs (${design.plan.collections.length} collections)…`,
  });
  const paths = writeDesignArtifacts(outDir, design);
  const registeredArtifacts = registerApiArtifacts(outDir, 'pipeline', request.tenantId);
  const apiArtifacts = registeredArtifacts ? serializeApiArtifactBundle(registeredArtifacts) : undefined;

  const migrationLogIds = mlDesign.ml.migrationLogIds;
  const feedbackPath = join(outDir, 'feedback-manifest.json');

  const requestedPhysicalDb = request.targetDb ?? logicalTargetDb;
  const physicalTargetDb = importEnv.MONGODB_URI?.trim()
    ? await resolveMongoDatabaseNameCasing(importEnv.MONGODB_URI, requestedPhysicalDb, { timeoutMs: 12_000 })
    : requestedPhysicalDb;
  importEnv.MONGODB_DB = physicalTargetDb;

  const imports: CollectionImportSummary[] = [];
  let csvCollections: { name: string; sourceTable: string; files: string[] }[] = [];
  const manifestPath = join(outDir, 'csv-import-manifest.json');

  if (jsonDocuments) {
    // shortcut: a collection-map file path still loads as one collection; paste splits by array name.
    const groups = request.liveDocumentGroups ?? (request.jsonFilePath ? null : mongoJsonCollectionGroups(request.ddl ?? ''));
    const targets = groups
      ? design.plan.collections.flatMap((collection) => {
          const group = groups.find(
            (item) => item.name === collection.sourceTable || collection.mergedTables.includes(item.name),
          );
          return group ? [{ collection, documents: group.documents }] : [];
        })
      : [];
    const rootTable = request.model.tables[0]?.name ?? 'documents';
    const target =
      design.plan.collections.find((collection) => collection.sourceTable === rootTable) ??
      design.plan.collections.find((collection) => collection.mergedTables.includes(rootTable)) ??
      design.plan.collections[0];
    csvRoot = request.jsonFilePath?.trim() || 'mongodb-json';
    csvCollections = (groups ? targets.map((item) => item.collection) : target ? [target] : []).map((collection) => ({
      name: collection.name,
      sourceTable: collection.sourceTable,
      files: request.jsonFilePath ? [request.jsonFilePath] : [],
    }));
    const csvImportManifest = { csvSource: csvRoot, schemaDialect, collections: csvCollections };
    writeFileSync(manifestPath, `${JSON.stringify(csvImportManifest, null, 2)}\n`);

    if (groups && targets.length === 0) {
      errors.push('MongoDB JSON import did not produce a collection plan.');
    } else if (groups) {
      let index = 0;
      for (const item of targets) {
        index += 1;
        const importCollection = normalizeMongoCollectionName(item.collection.name, item.collection.sourceTable);
        reportProgress(request, {
          stage: 'importing',
          message: `Importing ${importCollection}…`,
          collection: importCollection,
          current: index,
          total: targets.length,
        });
        const loaded = await loadMongoJsonIntoCollection({
          uri: importEnv.MONGODB_URI ?? '',
          database: physicalTargetDb,
          collection: importCollection,
          schema: item.collection.jsonSchema,
          documents: item.documents,
          ndjsonDir: join(outDir, 'mongo-import'),
          strict: request.strictJson === true,
          drop: request.drop !== false,
          env: importEnv,
        });
        imports.push({
          collection: importCollection,
          files: [],
          ok: loaded.errors.length === 0,
          insertedCount: loaded.inserted,
          error: loaded.errors[0],
        });
        errors.push(...loaded.errors);
      }
    } else if (!target) {
      errors.push('MongoDB JSON import did not produce a collection plan.');
    } else {
      const importCollection = normalizeMongoCollectionName(target.name, target.sourceTable);
      reportProgress(request, {
        stage: 'importing',
        message: `Importing ${importCollection}…`,
        collection: importCollection,
        current: 1,
        total: 1,
      });
      const loaded = await loadMongoJsonIntoCollection({
        uri: importEnv.MONGODB_URI ?? '',
        database: physicalTargetDb,
        collection: importCollection,
        schema: target.jsonSchema,
        text: request.ddl,
        filePath: request.jsonFilePath,
        ndjsonDir: join(outDir, 'mongo-import'),
        strict: request.strictJson === true,
        drop: request.drop !== false,
        env: importEnv,
      });
      imports.push({
        collection: importCollection,
        files: request.jsonFilePath ? [request.jsonFilePath] : [],
        ok: loaded.errors.length === 0,
        insertedCount: loaded.inserted,
        error: loaded.errors[0],
      });
      errors.push(...loaded.errors);
    }
  } else {
    const allCsvFiles = listCsvFiles(csvRoot);
    const shapedDir = join(outDir, 'csv-shaped');
    mkdirSync(shapedDir, { recursive: true });
    const embedPlansByTable = buildDirectEmbedPlansByTable(enrichedModel, profile);

    reportProgress(request, { stage: 'shaping', message: 'Shaping CSV files with embedded arrays and references…' });

    csvCollections = design.plan.collections.map((collection) => {
      if (collectionNeedsShapedCsv(collection, enrichedModel)) {
        const shapedPath = join(shapedDir, `${collection.name}.csv`);
        const written = shapeCollectionCsv(collection, enrichedModel, csvRoot, shapedPath, embedPlansByTable);
        if (written) {
          return { name: collection.name, sourceTable: collection.sourceTable, files: [written] };
        }
      }
      const files = matchCsvFilesForCollection(allCsvFiles, collection);
      return { name: collection.name, sourceTable: collection.sourceTable, files };
    });

    const csvImportManifest = { csvSource: csvRoot, schemaDialect, collections: csvCollections };
    writeFileSync(manifestPath, `${JSON.stringify(csvImportManifest, null, 2)}\n`);

    const importTotal = csvCollections.length;
    let importIndex = 0;
    for (const coll of csvCollections) {
      importIndex += 1;
      reportProgress(request, {
        stage: 'importing',
        message: `Importing ${coll.name}…`,
        collection: coll.name,
        current: importIndex,
        total: importTotal,
      });
      const actualFiles = coll.files.filter((file) => existsSync(file));
      if (actualFiles.length === 0) {
        imports.push({
          collection: coll.name,
          files: coll.files,
          ok: false,
          error: 'No matching CSV files found for this collection',
        });
        errors.push(
          `${coll.name}: no CSV files (export ${coll.sourceTable}.csv, ${coll.name}.csv, or the unqualified table name)`,
        );
        continue;
      }

      const importCollection = normalizeMongoCollectionName(coll.name, coll.sourceTable);
      if (usesMongoImport) {
        const ndjsonDir = join(outDir, 'mongo-import');
        mkdirSync(ndjsonDir, { recursive: true });
        const safe = importCollection.replace(/[^A-Za-z0-9._-]+/g, '_') || 'documents';
        const ndjsonPath = join(ndjsonDir, `${safe}.ndjson`);
        const body = actualFiles.map((file) => shapedCsvTextToNdjson(readFileSync(file, 'utf8'))).join('');
        writeFileSync(ndjsonPath, body);
        if (!body.trim()) {
          imports.push({
            collection: importCollection,
            files: actualFiles,
            ok: false,
            error: 'Shaped CSV produced no documents',
          });
          errors.push(`${coll.name}: shaped CSV produced no documents`);
          continue;
        }
        const drop = request.drop !== false;
        const loaded = runMongoImport({
          uri: importEnv.MONGODB_URI ?? '',
          database: physicalTargetDb,
          collection: importCollection,
          filePath: ndjsonPath,
          drop,
          mode: drop ? 'insert' : 'upsert',
          env: importEnv,
        });
        imports.push({
          collection: importCollection,
          files: actualFiles,
          ok: loaded.ok,
          insertedCount: loaded.insertedCount,
          error: loaded.ok ? undefined : loaded.error,
        });
        if (!loaded.ok) {
          errors.push(`${coll.name}: import failed`);
        }
        continue;
      }

      const flags = request.drop === false ? [] : ['--drop'];
      const result = runImportCli(actualFiles, importCollection, flags, importEnv);
      imports.push({
        collection: importCollection,
        files: actualFiles,
        ok: result.ok,
        insertedCount: typeof result.parsed?.insertedCount === 'number' ? result.parsed.insertedCount : undefined,
        error: result.ok ? undefined : result.stderr || result.stdout || `exit ${result.status}`,
      });
      if (!result.ok) {
        errors.push(`${coll.name}: import failed`);
      }
    }
  }

  const csvImportManifest = { csvSource: csvRoot, schemaDialect, collections: csvCollections };

  const reflectionScheduled = migrationLogIds.length > 0;
  const memoryStore = request.migrationStore ?? getMigrationStore();
  if (reflectionScheduled) {
    reportProgress(request, { stage: 'reflection', message: 'Scheduling post-import ML feedback reflection…' });
    triggerPostMigrationReflection(migrationLogIds, { clusterId, store: memoryStore });
  }

  const feedback: PipelineFeedbackSummary = {
    memoryDb,
    migrationLogIds,
    reflectionScheduled,
    collectionsLogged: migrationLogIds.length,
  };

  const store = request.migrationStore ?? getMigrationStore();
  reportProgress(request, { stage: 'persisting', message: 'Saving pipeline execution record to MongoDB…' });
  const execution = await persistPipelineExecution({
    startedAt,
    ok: errors.length === 0,
    tenantId: request.tenantId,
    profileId: request.profileId,
    dialect: request.dialect,
    schemaDialect,
    targetDb: logicalTargetDb,
    memoryDb,
    csvSourcePath: csvRoot,
    outDir,
    design,
    csvImportManifest,
    imports,
    errors,
    feedback,
    store,
  });

  writeFileSync(
    feedbackPath,
    `${JSON.stringify(
      {
        executionId: execution.executionId,
        memoryDb,
        collections: `hvymetl_migration_logs, hvymetl_lessons_learned, ${PIPELINE_EXECUTIONS_COLLECTION}`,
        migrationLogIds,
        reflectionScheduled,
      },
      null,
      2,
    )}\n`,
  );

  reportProgress(request, { stage: 'done', message: errors.length === 0 ? 'Pipeline completed successfully.' : 'Pipeline finished with errors.' });

  let zipPath: string | undefined;
  try {
    zipPath = pipelineResultsZipPath(outDir);
    await zipDirectory(outDir, zipPath);
  } catch {
    zipPath = undefined;
  }

  return {
    ok: errors.length === 0,
    design,
    feedback,
    execution,
    runId,
    targetDb: logicalTargetDb,
    paths: {
      outDir,
      planPath: paths.planPath,
      reportPath: paths.reportPath,
      manifestPath,
      feedbackPath,
      combinedOpenApiPath: paths.combinedOpenApiPath,
      zipPath,
    },
    csvSource: { path: csvRoot, collections: csvCollections },
    imports,
    errors,
    apiArtifacts,
  };
}
