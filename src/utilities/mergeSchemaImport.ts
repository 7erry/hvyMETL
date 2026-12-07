import type { SqlStructuralModel } from '../types.js';

/**
 * Add tables from a later paste onto an import session.
 * shortcut: the same table name is replaced, not column-merged.
 */
export function mergeStructuralModels(
  base: SqlStructuralModel | null | undefined,
  incoming: SqlStructuralModel,
): SqlStructuralModel {
  if (!base || base.tables.length === 0) return incoming;

  const incomingByName = new Map(incoming.tables.map((table) => [table.name, table]));
  const seen = new Set<string>();
  const tables = base.tables.map((table) => {
    const replacement = incomingByName.get(table.name);
    if (!replacement) return table;
    seen.add(table.name);
    return replacement;
  });
  for (const table of incoming.tables) {
    if (!seen.has(table.name)) tables.push(table);
  }

  const names = new Set(tables.map((table) => table.name));
  const keptRelationships = base.relationships.filter(
    (relationship) =>
      names.has(relationship.parentTable) &&
      names.has(relationship.childTable) &&
      !seen.has(relationship.childTable) &&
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
