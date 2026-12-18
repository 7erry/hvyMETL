import type { ColumnModel, ForeignKeyModel, SqlStructuralModel, TableModel } from '../types.js';

function unionColumns(existing: ColumnModel[], incoming: ColumnModel[]): ColumnModel[] {
  const columns = existing.map((column) => ({ ...column }));
  const indexByName = new Map(columns.map((column, index) => [column.name, index]));
  for (const column of incoming) {
    const index = indexByName.get(column.name);
    if (index === undefined) {
      indexByName.set(column.name, columns.length);
      columns.push(column);
      continue;
    }
    const prior = columns[index];
    if (!prior) continue;
    if (prior.bsonType === column.bsonType) {
      columns[index] = { ...prior, nullable: prior.nullable || column.nullable };
      continue;
    }
    const types = [
      ...new Set([...(prior.observedBsonTypes ?? [prior.bsonType]), ...(column.observedBsonTypes ?? [column.bsonType])]),
    ]
      .filter((type) => type !== 'mixed')
      .sort();
    columns[index] = {
      ...prior,
      nullable: prior.nullable || column.nullable,
      bsonType: 'mixed',
      sqlType: 'JSON',
      observedBsonTypes: types,
    };
  }
  return columns;
}

function unionForeignKeys(existing: ForeignKeyModel[], incoming: ForeignKeyModel[]): ForeignKeyModel[] {
  const keys = existing.map((fk) => ({ ...fk }));
  const seen = new Set(keys.map((fk) => fk.column));
  for (const fk of incoming) {
    if (!seen.has(fk.column)) keys.push(fk);
  }
  return keys;
}

function unionTable(existing: TableModel, incoming: TableModel): TableModel {
  return {
    ...existing,
    columns: unionColumns(existing.columns, incoming.columns),
    primaryKey: existing.primaryKey.length > 0 ? existing.primaryKey : incoming.primaryKey,
    foreignKeys: unionForeignKeys(existing.foreignKeys, incoming.foreignKeys),
    rowCount: existing.rowCount + incoming.rowCount,
    dynamoDb: existing.dynamoDb ?? incoming.dynamoDb,
  };
}

function sourceBaseName(source: string): string {
  return source.split(/[/\\]/).pop() ?? source;
}

/** One JSON document or file. A multi-table DDL script still unions on the same name. */
function isSingleJsonDocument(model: SqlStructuralModel): boolean {
  if (model.tables.length !== 1) return false;
  const base = sourceBaseName(model.source);
  return /\.(json|ndjson)$/i.test(base) || base === 'ddl:mongodb-json' || base === 'ddl:documentdb';
}

function uniqueTableName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name;
  let suffix = 2;
  while (taken.has(`${name}_${suffix}`)) suffix += 1;
  return `${name}_${suffix}`;
}

/**
 * Add tables from a later paste onto an import session.
 * The same SQL table name keeps every field from both pastes.
 * A single JSON document stays its own table; a taken name is suffixed.
 */
export function mergeStructuralModels(
  base: SqlStructuralModel | null | undefined,
  incoming: SqlStructuralModel,
): SqlStructuralModel {
  if (!base || base.tables.length === 0) return incoming;

  const incomingTables = isSingleJsonDocument(incoming)
    ? incoming.tables.map((table) => {
        const name = uniqueTableName(table.name, new Set(base.tables.map((item) => item.name)));
        return name === table.name ? table : { ...table, name };
      })
    : incoming.tables;

  const incomingByName = new Map(incomingTables.map((table) => [table.name, table]));
  const seen = new Set<string>();
  const tables = base.tables.map((table) => {
    const addition = incomingByName.get(table.name);
    if (!addition) return table;
    seen.add(table.name);
    return unionTable(table, addition);
  });
  for (const table of incomingTables) {
    if (!seen.has(table.name)) tables.push(table);
  }

  const names = new Set(tables.map((table) => table.name));
  const keptRelationships = base.relationships.filter(
    (relationship) =>
      names.has(relationship.parentTable) &&
      names.has(relationship.childTable) &&
      !incoming.relationships.some(
        (item) =>
          item.parentTable === relationship.parentTable &&
          item.childTable === relationship.childTable &&
          item.fkColumn === relationship.fkColumn,
      ),
  );

  return {
    source: base.source || incoming.source,
    tables,
    relationships: [...keptRelationships, ...incoming.relationships],
  };
}
