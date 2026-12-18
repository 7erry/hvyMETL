/**
 * Supported SQL dialects for DDL paste import in Migration Studio.
 * Wave A live engines (SQLite, PostgreSQL, MySQL/MariaDB, MSSQL, Oracle 12.1+, DocumentDB, and postgres/mysql wire-compat) also work via the Rust agent.
 */

export type DialectDefinition = {
  id: string;
  label: string;
  live: boolean;
  /** Parser compatibility family documented in 18-sql-dialects.md. */
  parserFamily: string;
};

const DIALECT_DEFINITIONS: DialectDefinition[] = [
  { id: 'sqlite', label: 'SQLite', live: true, parserFamily: 'sqlite' },
  { id: 'postgresql', label: 'PostgreSQL', live: true, parserFamily: 'postgresql' },
  { id: 'mysql', label: 'MySQL', live: true, parserFamily: 'mysql' },
  { id: 'mariadb', label: 'MariaDB', live: true, parserFamily: 'mysql' },
  { id: 'mssql', label: 'Microsoft SQL Server', live: true, parserFamily: 'mssql' },
  { id: 'sybase', label: 'SAP ASE (Sybase)', live: false, parserFamily: 'sybase' },
  { id: 'clickhouse', label: 'ClickHouse', live: false, parserFamily: 'clickhouse' },
  { id: 'oracle', label: 'Oracle', live: true, parserFamily: 'oracle' },
  { id: 'db2', label: 'IBM Db2', live: false, parserFamily: 'db2' },
  { id: 'cockroachdb', label: 'CockroachDB', live: true, parserFamily: 'postgresql' },
  { id: 'yugabyte', label: 'YugabyteDB', live: true, parserFamily: 'postgresql' },
  { id: 'aurora-postgresql', label: 'Amazon Aurora (PostgreSQL)', live: true, parserFamily: 'postgresql' },
  { id: 'aurora-mysql', label: 'Amazon Aurora (MySQL)', live: true, parserFamily: 'mysql' },
  { id: 'redshift', label: 'Amazon Redshift', live: true, parserFamily: 'postgresql' },
  { id: 'snowflake', label: 'Snowflake', live: false, parserFamily: 'snowflake' },
  { id: 'bigquery', label: 'Google BigQuery', live: false, parserFamily: 'bigquery' },
  { id: 'spanner', label: 'Google Cloud Spanner', live: false, parserFamily: 'spanner' },
  { id: 'databricks', label: 'Databricks SQL / Spark SQL', live: false, parserFamily: 'spark' },
  { id: 'dynamodb', label: 'Amazon DynamoDB (CloudFormation)', live: false, parserFamily: 'dynamodb' },
  { id: 'json-schema', label: 'JSON Schema', live: false, parserFamily: 'json-schema' },
  { id: 'mongodb-json', label: 'MongoDB JSON', live: false, parserFamily: 'mongodb-json' },
  { id: 'documentdb', label: 'Amazon DocumentDB', live: true, parserFamily: 'mongodb-json' },
  { id: 'singlestore', label: 'SingleStore (MemSQL)', live: false, parserFamily: 'mysql' },
  { id: 'sap-hana', label: 'SAP HANA', live: false, parserFamily: 'hana' },
  { id: 'teradata', label: 'Teradata', live: false, parserFamily: 'teradata' },
  { id: 'firebird', label: 'Firebird', live: false, parserFamily: 'firebird' },
];

/** Sort dialect options A→Z by display label for UI selectors. */
export function sortDialectsByLabel<T extends { label: string }>(dialects: readonly T[]): T[] {
  return [...dialects].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
}

export const DIALECTS: DialectDefinition[] = sortDialectsByLabel(DIALECT_DEFINITIONS);

/** Canonical dialect ids for validation and tests. */
export const SUPPORTED_DIALECT_IDS = DIALECTS.map((dialect) => dialect.id);

const DIALECT_ALIASES: Record<string, string> = {
  'spark-sql': 'databricks',
  spark: 'databricks',
  memsql: 'singlestore',
  hana: 'sap-hana',
  'sap hana': 'sap-hana',
  'google-bigquery': 'bigquery',
  yugabytedb: 'yugabyte',
  'aws-dynamodb': 'dynamodb',
  'dynamo-db': 'dynamodb',
  jsonschema: 'json-schema',
  'json_schema': 'json-schema',
  mongodb: 'mongodb-json',
  ejson: 'mongodb-json',
  ndjson: 'mongodb-json',
  'amazon-documentdb': 'documentdb',
  docdb: 'documentdb',
};

/** Normalize a dialect id or alias to a canonical supported id. */
export function normalizeDialectId(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';
  return DIALECT_ALIASES[trimmed] ?? trimmed;
}

/** True when the dialect id (or alias) is registered for DDL import. */
export function isSupportedDialect(raw: string): boolean {
  const id = normalizeDialectId(raw);
  return SUPPORTED_DIALECT_IDS.includes(id);
}

/**
 * Resolve a dialect id for API requests; throws when unknown.
 * Falls back to `postgresql` when the client omits dialect (legacy default).
 */
export function resolveImportDialect(raw: string | undefined | null, options?: { required?: boolean }): string {
  const normalized = normalizeDialectId(String(raw ?? ''));
  if (!normalized) {
    if (options?.required) {
      throw new Error('dialect is required');
    }
    return 'postgresql';
  }
  if (!isSupportedDialect(normalized)) {
    throw new Error(
      `Unsupported dialect "${raw}". Supported: ${SUPPORTED_DIALECT_IDS.join(', ')}`,
    );
  }
  return normalized;
}

/** Resolve a dialect id to its display label, or the id when unknown. */
export function getDialectLabel(id: string): string {
  const normalized = normalizeDialectId(id);
  return DIALECTS.find((d) => d.id === normalized)?.label ?? id;
}

/** Parser family for documentation and diagnostics. */
export function getDialectParserFamily(id: string): string | undefined {
  const normalized = normalizeDialectId(id);
  return DIALECTS.find((d) => d.id === normalized)?.parserFamily;
}

/** True when the dialect supports live database file upload (not DDL paste only). */
export function isLiveSourceDialect(dialectId: string): boolean {
  const normalized = normalizeDialectId(dialectId);
  return DIALECTS.find((d) => d.id === normalized)?.live === true;
}

/** Non-SQLite bundled example domains that use DDL paste dialects. */
const EXAMPLE_DOMAIN_DIALECTS: Record<string, string> = {
  ledger: 'postgresql',
};

/**
 * Extract a canonical dialect id encoded in a structural model `source` label.
 * Returns undefined when the source does not imply a dialect.
 */
export function dialectFromModelSource(source: string): string | undefined {
  const trimmed = source.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith('ddl:')) {
    const id = normalizeDialectId(trimmed.slice(4));
    return isSupportedDialect(id) ? id : undefined;
  }

  if (trimmed.startsWith('example:')) {
    const exampleId = trimmed.slice('example:'.length);
    const dialectFileMatch = /^dialects\/([^./]+)\.(sql|ya?ml|json)$/i.exec(exampleId);
    if (dialectFileMatch) {
      const id = normalizeDialectId(dialectFileMatch[1]);
      return isSupportedDialect(id) ? id : undefined;
    }
    if (exampleId.startsWith('dynamodb/')) return 'dynamodb';
    if (exampleId.startsWith('oracle/')) return 'oracle';
    const domain = exampleId.split('/')[0]?.split('.')[0] ?? '';
    if (domain && EXAMPLE_DOMAIN_DIALECTS[domain]) {
      return EXAMPLE_DOMAIN_DIALECTS[domain];
    }
    if (domain && !exampleId.includes('.')) {
      return 'sqlite';
    }
  }

  if (/\.(db|sqlite|sqlite3)$/i.test(trimmed) || trimmed.includes('web-uploads')) {
    return 'sqlite';
  }

  return undefined;
}

/**
 * Infer schema dialect from the structural model source label and session state.
 * Imported models (`ddl:{dialect}`, `example:…`) win over the UI session default.
 */
export function inferSchemaDialect(
  model: { source: string } | null | undefined,
  sessionDialect: string,
): string {
  const fromSource = dialectFromModelSource(model?.source ?? '');
  if (fromSource) return fromSource;
  const session = normalizeDialectId(sessionDialect);
  if (session) return session;
  return 'postgresql';
}

/** MongoDB JSON and DocumentDB both load documents, not CSV tables. */
export function isMongoDocumentDialect(schemaDialect: string): boolean {
  const id = normalizeDialectId(schemaDialect);
  return id === 'mongodb-json' || id === 'documentdb';
}

/** Whether ETL row extraction uses CSV exports. MongoDB JSON loads documents directly. */
export function pipelineUsesCsvExports(schemaDialect: string): boolean {
  return !isMongoDocumentDialect(schemaDialect);
}

const MONGO_IMPORT_DIALECTS = new Set(['mongodb-json', 'documentdb', 'json-schema', 'dynamodb']);

/** Pipeline load uses mongoimport. SQL dialects stay on csvToAtlas. */
export function pipelineImportsWithMongoTools(schemaDialect: string): boolean {
  const id = normalizeDialectId(schemaDialect);
  return Boolean(id && MONGO_IMPORT_DIALECTS.has(id));
}

/** User-facing note for CSV data source in the pipeline dialog. */
export function getCsvSourceHint(schemaDialect: string): string {
  const label = getDialectLabel(schemaDialect);
  return `Export row data from ${label} as CSV files (one file per table, named after the table or collection).`;
}
