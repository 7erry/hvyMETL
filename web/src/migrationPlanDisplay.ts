import type { CollectionPlan, MigrationPlan } from './migrationPlanTypes';
import { normalizeMigrationPlan } from './normalizeCollectionPlan';
import { flattenSchemaFields, schemaFieldsFromCollection } from './schema/schemaFields';
import type { SchemaField } from './schema/schemaFields';
import type { SqlStructuralModel } from './types';
import { layoutMigrationPlan, MONGO_GRAPH_LAYOUT_OPTIONS } from './graphLayout';

export type { SchemaField } from './schema/schemaFields';
export { schemaFieldsFromCollection } from './schema/schemaFields';

/** One row shown on a collection node in the MongoDB diagram. */
export type CollectionFieldRow = {
  name: string;
  bsonType: string;
  tags: string[];
};

export type MongoCollectionEdge = {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  targetHandle?: string;
  label: string;
  kind: 'embed' | 'overflow' | 'extended' | 'archive' | 'reference';
};

/** Human-readable SQL → MongoDB transform line for the After diagram bar. */
export function formatTransformSummary(meta: {
  sqlTableCount: number;
  collectionCount: number;
  foldedTableCount: number;
}): string {
  const { sqlTableCount, collectionCount, foldedTableCount } = meta;
  if (foldedTableCount > 0) {
    return `${sqlTableCount} SQL tables → ${collectionCount} MongoDB collections (${foldedTableCount} folded)`;
  }
  return `${sqlTableCount} SQL tables → ${collectionCount} MongoDB collections`;
}

/** Derive transform summary from model + plan when server meta is unavailable. */
export function designMetaFromPlan(
  model: SqlStructuralModel,
  plan: MigrationPlan,
): {
  sqlTableCount: number;
  collectionCount: number;
  foldedTableCount: number;
  foldedTables: string[];
  hasRowStats: boolean;
  csvEnriched: boolean;
} {
  const sourceTables = new Set(plan.collections.map((collection) => collection.sourceTable));
  const foldedTables = model.tables.map((table) => table.name).filter((name) => !sourceTables.has(name));
  return {
    sqlTableCount: model.tables.length,
    collectionCount: plan.collections.length,
    foldedTableCount: foldedTables.length,
    foldedTables,
    hasRowStats: model.tables.some((table) => table.rowCount > 0),
    csvEnriched: false,
  };
}

export function parseMigrationPlan(planJson: string | null | undefined): MigrationPlan | null {
  if (!planJson?.trim()) return null;
  try {
    return normalizeMigrationPlan(JSON.parse(planJson) as MigrationPlan);
  } catch {
    return null;
  }
}

/**
 * Map a Before-view SQL table to the After-view collection that should be highlighted.
 * Embedded / folded tables resolve to their parent collection name.
 */
export function resolveCollectionNameForSqlTable(
  tableName: string,
  plan: MigrationPlan,
): string | null {
  const trimmed = tableName.trim();
  if (!trimmed) return null;

  const embedParent = plan.collections.find((collection) =>
    (collection.embeddedArrays ?? []).some((embed) => embed.sourceTable === trimmed),
  );
  if (embedParent) return embedParent.name;

  const foldHost = plan.collections.find(
    (collection) =>
      (collection.mergedTables ?? []).includes(trimmed) && collection.sourceTable !== trimmed,
  );
  if (foldHost) return foldHost.name;

  const asSource = plan.collections.find((collection) => collection.sourceTable === trimmed);
  if (asSource) return asSource.name;

  const byCollectionName = plan.collections.find((collection) => collection.name === trimmed);
  if (byCollectionName) return byCollectionName.name;

  return null;
}

/** Driver and telemetry fields stamped on migration-plan.json from the active workload profile. */
export type MigrationPlanProfilePatch = Pick<
  MigrationPlan,
  'profileId' | 'telemetry' | 'writeConcern' | 'readPreference' | 'compression' | 'pool'
>;

/** Apply workload profile driver settings to an existing migration plan JSON string. */
export function patchMigrationPlanJsonWithProfile(planJson: string, profile: MigrationPlanProfilePatch): string {
  const plan = parseMigrationPlan(planJson);
  if (!plan) return planJson;

  const next: MigrationPlan = {
    ...plan,
    profileId: profile.profileId,
    telemetry: profile.telemetry,
    writeConcern: profile.writeConcern,
    readPreference: profile.readPreference,
    compression: profile.compression,
    pool: profile.pool,
  };

  return JSON.stringify(next, null, 2);
}

/** Flatten jsonSchema into display rows with pattern tags (includes nested dot paths). */
export function fieldsForCollection(collection: CollectionPlan, plan?: MigrationPlan | null): CollectionFieldRow[] {
  const tree = schemaFieldsFromCollection(collection, plan);
  return flattenSchemaFields(tree).map((row) => ({
    name: row.path,
    bsonType: row.type,
    tags: row.tags,
  }));
}

function collectionByName(plan: MigrationPlan): Map<string, CollectionPlan> {
  return new Map(plan.collections.map((c) => [c.name, c]));
}

function collectionForTable(plan: MigrationPlan, tableName: string): CollectionPlan | undefined {
  return plan.collections.find((c) => c.name === tableName || c.sourceTable === tableName);
}

/** Build relationship edges between MongoDB collections for the diagram. */
export function edgesForPlan(plan: MigrationPlan): MongoCollectionEdge[] {
  const names = new Set(plan.collections.map((c) => c.name));
  const byName = collectionByName(plan);
  const edges: MongoCollectionEdge[] = [];

  for (const collection of plan.collections) {
    for (const embed of collection.embeddedArrays ?? []) {
      if (embed.overflowCollection && names.has(embed.overflowCollection)) {
        edges.push({
          id: `${collection.name}.${embed.field}->overflow:${embed.overflowCollection}`,
          source: collection.name,
          target: embed.overflowCollection,
          sourceHandle: `${embed.field}-out`,
          targetHandle: `${embed.overflowCollection}-in`,
          label: `${embed.field}[] overflow`,
          kind: 'overflow',
        });
      } else {
        const child = collectionForTable(plan, embed.sourceTable);
        if (child && child.name !== collection.name && names.has(child.name)) {
          edges.push({
            id: `${collection.name}.${embed.field}->embed:${child.name}`,
            source: collection.name,
            target: child.name,
            sourceHandle: `${embed.field}-out`,
            targetHandle: `${child.name}-in`,
            label: `${embed.field}[] embed`,
            kind: 'embed',
          });
        }
      }
    }

    for (const ext of collection.extendedReferences ?? []) {
      const lookup = collectionForTable(plan, ext.sourceTable);
      if (lookup && lookup.name !== collection.name && names.has(lookup.name)) {
        edges.push({
          id: `${collection.name}.${ext.field}->ext:${lookup.name}`,
          source: collection.name,
          target: lookup.name,
          sourceHandle: `${ext.field}-out`,
          targetHandle: `${lookup.name}-in`,
          label: `${ext.field} denorm`,
          kind: 'extended',
        });
      }
    }

    if (collection.archive?.archiveCollection && names.has(collection.archive.archiveCollection)) {
      edges.push({
        id: `${collection.name}->archive:${collection.archive.archiveCollection}`,
        source: collection.name,
        target: collection.archive.archiveCollection,
        sourceHandle: `${collection.name}-archive-out`,
        targetHandle: `${collection.archive.archiveCollection}-in`,
        label: `archive (${collection.archive.archiveAfterDays}d)`,
        kind: 'archive',
      });
    }
  }

  // Reference edges: collections whose sourceTable is referenced via FK in merged parent
  for (const collection of plan.collections) {
    for (const merged of collection.mergedTables) {
      if (merged === collection.sourceTable) continue;
      const ref = byName.get(merged) ?? collectionForTable(plan, merged);
      if (ref && ref.name !== collection.name && names.has(ref.name)) {
        const edgeId = `${ref.name}->ref:${collection.name}`;
        if (!edges.some((e) => e.id === edgeId)) {
          edges.push({
            id: edgeId,
            source: ref.name,
            target: collection.name,
          sourceHandle: `${ref.name}-header-out`,
          targetHandle: `${collection.name}-in`,
            label: 'reference',
            kind: 'reference',
          });
        }
      }
    }
  }

  return edges;
}

/** Collections linked to the selection via embed, overflow, archive, or denorm edges. */
export function relatedCollectionNames(plan: MigrationPlan, selected: string | null): Set<string> {
  const related = new Set<string>();
  if (!selected) return related;
  related.add(selected);
  for (const edge of edgesForPlan(plan)) {
    if (edge.source === selected) related.add(edge.target);
    if (edge.target === selected) related.add(edge.source);
  }
  return related;
}

/** Initial canvas positions: relationship-aware layout when not manually placed. */
export function initialCollectionPositions(
  plan: MigrationPlan,
  _sqlPositions: Record<string, { x: number; y: number }>,
  saved: Record<string, { x: number; y: number }>,
  model?: SqlStructuralModel | null,
): Record<string, { x: number; y: number }> {
  if (plan.collections.every((collection) => saved[collection.name])) {
    return { ...saved };
  }
  const auto = layoutMigrationPlan(plan, MONGO_GRAPH_LAYOUT_OPTIONS, model ?? undefined);
  return { ...auto, ...saved };
}
