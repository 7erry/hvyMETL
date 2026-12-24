/**
 * Pipeline environment configuration for design, then csvToAtlas or mongoimport.
 */

import { resolve } from 'node:path';
import { getDialectLabel, inferSchemaDialect, isMongoDocumentDialect, pipelineImportsWithMongoTools } from '../dialects.js';
import { basename } from 'node:path';
import {
  csvTableMatchWarnings,
  hasCsvSourceAtPath,
  listCsvFiles,
  readCsvSourceFromEnv,
} from '../utilities/csvSource.js';
import {
  readCsvToAtlasPathFromEnv,
  sanitizeConfigPath,
  validateCsvToAtlasInstallation,
  type CsvToAtlasValidation,
} from '../utilities/csvToAtlas.js';
import { resolveMongoImportBinary } from '../utilities/mongoImport.js';

/** Non-secret pipeline settings readable by the UI. */
export type PipelineConfigStatus = {
  hasMongoUri: boolean;
  hasModelKey: boolean;
  hasCsvToAtlas: boolean;
  hasMongoImport: boolean;
  mongoImportPath?: string;
  csvToAtlasLabel?: string;
  csvToAtlasResolvedPath?: string;
  csvSourcePath?: string;
  hasCsvSource: boolean;
  defaultTargetDb: string;
  schemaDialect?: string;
  schemaDialectLabel?: string;
  csvToAtlasValidation: Pick<CsvToAtlasValidation, 'ok' | 'errors' | 'warnings'>;
  /** True when `CSV_TO_ATLAS_PATH` is set on the API server `.env` (not a UI override). */
  csvToAtlasFromEnv: boolean;
  missing: string[];
  csvFileNames?: string[];
  csvSchemaWarnings?: string[];
};

/** Build a UI-safe summary of what is configured vs missing. */
export function getPipelineConfigStatus(
  env: NodeJS.ProcessEnv = process.env,
  options?: {
    schemaDialect?: string;
    csvSourcePath?: string;
    csvToAtlasPath?: string;
    generateMockCsv?: boolean;
    expectedTables?: string[];
  },
): PipelineConfigStatus {
  const hasMongoUri = Boolean(env.MONGODB_URI?.trim());
  const hasModelKey = Boolean(env.MONGODB_MODEL_KEY?.trim() || env.VOYAGE_API_KEY?.trim());
  const csvToAtlasPath =
    (options?.csvToAtlasPath ? sanitizeConfigPath(options.csvToAtlasPath) : undefined) ||
    readCsvToAtlasPathFromEnv(env);
  const csvToAtlasFromEnv = Boolean(readCsvToAtlasPathFromEnv(env));
  const csvToAtlasValidation = validateCsvToAtlasInstallation(csvToAtlasPath);
  const envCsvPath = readCsvSourceFromEnv(env);
  const requestedCsv = options?.csvSourcePath?.trim();
  const resolvedCsv = hasCsvSourceAtPath(requestedCsv)
    ? resolve(requestedCsv!)
    : hasCsvSourceAtPath(envCsvPath)
      ? resolve(envCsvPath!)
      : undefined;
  const hasCsvSource = Boolean(resolvedCsv);
  const schemaDialect = options?.schemaDialect;
  const schemaDialectLabel = schemaDialect ? getDialectLabel(schemaDialect) : undefined;

  const jsonDocuments = isMongoDocumentDialect(schemaDialect ?? '');
  const usesMongoImport = pipelineImportsWithMongoTools(schemaDialect ?? '');
  const mongoImport = resolveMongoImportBinary(env);
  const missing: string[] = [];
  if (!hasMongoUri) missing.push('MONGODB_URI');
  if (usesMongoImport && !mongoImport.ok) missing.push('mongoimport');
  if (!usesMongoImport && !csvToAtlasValidation.ok) missing.push('CSV_TO_ATLAS_PATH');
  if (!jsonDocuments && !hasCsvSource && !options?.generateMockCsv) {
    missing.push('HVYMETL_CSV_SOURCE or CSV export directory (or enable mock CSV generation)');
  }

  let csvFileNames: string[] | undefined;
  let csvSchemaWarnings: string[] | undefined;
  if (resolvedCsv) {
    try {
      csvFileNames = listCsvFiles(resolvedCsv).map((filePath) => basename(filePath));
      if (options?.expectedTables?.length) {
        csvSchemaWarnings = csvTableMatchWarnings(csvFileNames, options.expectedTables);
      }
    } catch {
      // Non-fatal: path may be unreadable during partial config refresh.
    }
  }

  return {
    hasMongoUri,
    hasModelKey,
    hasCsvToAtlas: csvToAtlasValidation.ok,
    hasMongoImport: mongoImport.ok,
    mongoImportPath: mongoImport.path,
    csvToAtlasLabel: csvToAtlasValidation.source?.label,
    csvToAtlasResolvedPath: csvToAtlasValidation.source?.rootPath,
    csvSourcePath: resolvedCsv,
    hasCsvSource,
    defaultTargetDb: env.MONGODB_DB?.trim() || 'csv_to_atlas',
    schemaDialect,
    schemaDialectLabel,
    csvToAtlasValidation: {
      ok: csvToAtlasValidation.ok,
      errors: csvToAtlasValidation.errors,
      warnings: csvToAtlasValidation.warnings,
    },
    csvToAtlasFromEnv,
    missing,
    csvFileNames,
    csvSchemaWarnings,
  };
}

/** Resolve schema dialect from the request, model source label, or default. */
export function resolvePipelineSchemaDialect(
  requestedDialect: string | undefined,
  model: { source: string } | undefined,
): string {
  return inferSchemaDialect(model, requestedDialect ?? '');
}

/** Merge request overrides into a process env for one import invocation. */
export function buildPipelineImportEnv(
  overrides: { mongoUri?: string; mongoDb?: string; csvToAtlasPath?: string; mongodbModelKey?: string },
  base: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const env = { ...base };
  if (overrides.mongoUri?.trim()) env.MONGODB_URI = overrides.mongoUri.trim();
  if (overrides.mongodbModelKey?.trim()) env.MONGODB_MODEL_KEY = overrides.mongodbModelKey.trim();
  if (overrides.mongoDb?.trim()) env.MONGODB_DB = overrides.mongoDb.trim();
  if (overrides.csvToAtlasPath?.trim()) env.CSV_TO_ATLAS_PATH = overrides.csvToAtlasPath.trim();
  return env;
}
