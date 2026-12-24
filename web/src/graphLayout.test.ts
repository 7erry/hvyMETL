import { describe, expect, it } from 'vitest';
import {
  layoutGraph,
  layoutMigrationPlan,
  layoutSqlModel,
  estimateTableNodeSize,
  estimateCollectionNodeSize,
  MONGO_GRAPH_LAYOUT_OPTIONS,
  DIAGRAM_TWO_DOT_GAP,
} from './graphLayout';
import type { CollectionPlan, MigrationPlan } from './migrationPlanTypes';
import type { SqlStructuralModel, TableModel } from './types';

function table(
  name: string,
  foreignKeys: { column: string; referencesTable: string }[] = [],
): TableModel {
  return {
    name,
    columns: [
      { name: 'id', sqlType: 'INT', nullable: false, isPrimaryKey: true },
      ...foreignKeys.map((fk) => ({
        name: fk.column,
        sqlType: 'INT',
        nullable: false,
        isPrimaryKey: false,
      })),
    ],
    primaryKey: ['id'],
    foreignKeys: foreignKeys.map((fk) => ({ ...fk, referencesColumn: 'id' })),
    rowCount: 0,
  } as TableModel;
}

function addColumns(item: TableModel, columns: { name: string; sqlType?: string }[]): TableModel {
  for (const column of columns) {
    item.columns.push({
      name: column.name,
      sqlType: column.sqlType ?? 'TEXT',
      nullable: true,
      isPrimaryKey: false,
    } as TableModel['columns'][number]);
  }
  return item;
}

function stackedHeight(model: SqlStructuralModel): number {
  const cards = model.tables.reduce((sum, item) => sum + estimateTableNodeSize(item).height, 0);
  return cards + DIAGRAM_TWO_DOT_GAP * (model.tables.length - 1);
}

function blockSpan(
  model: SqlStructuralModel,
  positions: Record<string, { x: number; y: number }>,
  names: string[],
): number {
  let top = Number.POSITIVE_INFINITY;
  let bottom = 0;
  for (const name of names) {
    const item = model.tables.find((entry) => entry.name === name);
    const point = positions[name];
    if (!item || !point) continue;
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y + estimateTableNodeSize(item).height);
  }
  return bottom - top;
}

function lookupModel(): SqlStructuralModel {
  const status = addColumns(table('status'), [{ name: 'code' }]);
  const category = addColumns(table('category'), [{ name: 'code' }]);
  const alpha = addColumns(
    table('alpha', [
      { column: 'status_id', referencesTable: 'status' },
      { column: 'category_id', referencesTable: 'category' },
    ]),
    [{ name: 'memo' }, { name: 'extra' }],
  );
  const beta = addColumns(
    table('beta', [
      { column: 'status_id', referencesTable: 'status' },
      { column: 'category_id', referencesTable: 'category' },
    ]),
    [{ name: 'memo' }, { name: 'extra' }],
  );
  return { source: 'test', tables: [status, category, alpha, beta] } as SqlStructuralModel;
}

function planFor(model: SqlStructuralModel): MigrationPlan {
  const collections: CollectionPlan[] = model.tables.map((item) => ({
    name: item.name,
    sourceTable: item.name,
    mergedTables: [item.name],
    idDerivation: { sourceColumns: ['id'], strategy: 'direct' },
    patterns: [],
    jsonSchema: { bsonType: 'object', properties: { id: { bsonType: 'string' } } },
    indexes: [],
    embeddedArrays: [],
    extendedReferences: [],
    computedFields: [],
  }));
  return {
    source: model.source,
    profileId: 'dev',
    generatedAt: '2026-01-01T00:00:00.000Z',
    collections,
  };
}

describe('graphLayout', () => {
  it('places a parent left of its child and keeps a disconnected table outside that pair', () => {
    const model = {
      source: 'test',
      tables: [
        table('users'),
        table('posts', [{ column: 'user_id', referencesTable: 'users' }]),
        table('inventory'),
      ],
    } as SqlStructuralModel;

    const positions = layoutSqlModel(model);
    expect(positions.users!.x).toBeLessThan(positions.posts!.x);
    const postsWidth = estimateTableNodeSize(model.tables[1]!).width;
    const columnStep = positions.posts!.x - positions.users!.x;
    expect(columnStep).toBeGreaterThanOrEqual(postsWidth);
    expect(columnStep).toBeLessThanOrEqual(postsWidth + 40);
    const pairDistance = Math.hypot(positions.posts!.x - positions.users!.x, positions.posts!.y - positions.users!.y);
    expect(pairDistance).toBeGreaterThan(200);
    expect(positions.inventory!.x).toBeGreaterThan(positions.posts!.x);
    const pairMidX = (positions.users!.x + positions.posts!.x) / 2;
    const pairMidY = (positions.users!.y + positions.posts!.y) / 2;
    const inventoryDistance = Math.hypot(positions.inventory!.x - pairMidX, positions.inventory!.y - pairMidY);
    expect(inventoryDistance).toBeGreaterThan(pairDistance);
  });

  it('places two children of one parent on the same row', () => {
    const model = {
      source: 'test',
      tables: [
        table('parents'),
        table('child_a', [{ column: 'parent_id', referencesTable: 'parents' }]),
        table('child_b', [{ column: 'parent_id', referencesTable: 'parents' }]),
      ],
    } as SqlStructuralModel;
    addColumns(model.tables[1]!, [
      { name: 'note' },
      { name: 'created_at', sqlType: 'TIMESTAMP' },
    ]);

    const positions = layoutSqlModel(model);
    expect(positions.child_a!.y).toBe(positions.child_b!.y);
    expect(positions.child_a!.x).toBeLessThan(positions.child_b!.x);
    const childWidth = estimateTableNodeSize(model.tables[1]!).width;
    expect(positions.child_b!.x - positions.child_a!.x).toBeGreaterThanOrEqual(childWidth);
  });

  it('keeps a two-column lookup at full card height on one row', () => {
    const model = lookupModel();
    const positions = layoutSqlModel(model);
    const status = model.tables.find((item) => item.name === 'status')!;
    expect(positions.status!.y).toBe(positions.category!.y);
    expect(positions.status!.x).not.toBe(positions.category!.x);
    expect(positions.alpha!.y - positions.status!.y).toBeGreaterThanOrEqual(estimateTableNodeSize(status).height);
  });

  it('places a payload-free two-key table between the tables it references', () => {
    const model = {
      source: 'test',
      tables: [
        table('customers'),
        table('products'),
        table('memberships', [
          { column: 'customer_id', referencesTable: 'customers' },
          { column: 'product_id', referencesTable: 'products' },
        ]),
      ],
    } as SqlStructuralModel;
    const positions = layoutSqlModel(model);
    expect(positions.memberships).toBeDefined();
    const left = Math.min(positions.customers!.x, positions.products!.x);
    const right = Math.max(positions.customers!.x, positions.products!.x);
    expect(positions.memberships!.x).toBeGreaterThan(left);
    expect(positions.memberships!.x).toBeLessThan(right);
  });

  it('packs an anchor and its children into a block shorter than one stack', () => {
    const account = addColumns(table('account'), [{ name: 'a' }, { name: 'b' }, { name: 'c' }, { name: 'd' }]);
    const profile = addColumns(table('profile'), [{ name: 'a' }, { name: 'b' }, { name: 'c' }, { name: 'd' }]);
    const link = addColumns(
      table('link', [
        { column: 'account_id', referencesTable: 'account' },
        { column: 'profile_id', referencesTable: 'profile' },
      ]),
      [{ name: 'memo' }, { name: 'extra' }],
    );
    const model = {
      source: 'test',
      tables: [
        account,
        profile,
        table('child_a', [{ column: 'account_id', referencesTable: 'account' }]),
        table('child_b', [{ column: 'account_id', referencesTable: 'account' }]),
        link,
      ],
    } as SqlStructuralModel;
    const positions = layoutSqlModel(model);
    expect(positions.child_a!.y).toBe(positions.child_b!.y);
    expect(positions.child_a!.x).toBeLessThan(positions.child_b!.x);
    expect(positions.child_a!.y).toBe(positions.account!.y);
    expect(blockSpan(model, positions, ['account', 'child_a', 'child_b'])).toBeLessThan(stackedHeight(model));
    expect(positions.account!.y).toBe(positions.profile!.y);
    expect(positions.profile!.x).toBeGreaterThan(positions.account!.x);
  });

  it('wraps parentless event cards four per row under the anchors', () => {
    const eventNames = ['event_a', 'event_b', 'event_c', 'event_d', 'event_e'];
    const events = eventNames.map((name) => addColumns(table(name), [{ name: 'occurred_at', sqlType: 'TIMESTAMP' }]));
    const hub = addColumns(table('hub'), [{ name: 'a' }, { name: 'b' }, { name: 'c' }, { name: 'd' }]);
    const bridge = addColumns(
      table('bridge', [
        { column: 'hub_id', referencesTable: 'hub' },
        ...events.map((item) => ({ column: `${item.name}_id`, referencesTable: item.name })),
      ]),
      [{ name: 'memo' }, { name: 'extra' }],
    );
    const model = { source: 'test', tables: [hub, bridge, ...events] } as SqlStructuralModel;
    const positions = layoutSqlModel(model);
    expect(positions.event_a!.y).toBe(positions.event_d!.y);
    expect(positions.event_b!.x).toBeGreaterThan(positions.event_a!.x);
    expect(positions.event_e!.x).toBe(positions.event_a!.x);
    expect(positions.event_e!.y).toBe(positions.hub!.y);
    expect(positions.hub!.x).toBeLessThan(positions.bridge!.x);
    expect(positions.event_e!.y - positions.event_a!.y).toBeGreaterThanOrEqual(estimateTableNodeSize(events[0]!).height);
  });

  it('classifies collections from reference edges when no SQL model is passed', () => {
    const properties = (fields: string[]): Record<string, unknown> => {
      const entries: Record<string, unknown> = {};
      for (const field of fields) entries[field] = { bsonType: 'string' };
      return entries;
    };
    const collection = (name: string, merged: string[], fields: string[]): CollectionPlan => ({
      name,
      sourceTable: name,
      mergedTables: merged,
      idDerivation: { sourceColumns: ['id'], strategy: 'direct' },
      patterns: [],
      jsonSchema: { bsonType: 'object', properties: properties(fields) },
      indexes: [],
      embeddedArrays: [],
      extendedReferences: [],
      computedFields: [],
    });
    const plan: MigrationPlan = {
      source: 'test',
      profileId: 'dev',
      generatedAt: '2026-01-01T00:00:00.000Z',
      collections: [
        collection('status', ['status', 'alpha', 'beta'], ['id', 'code']),
        collection('category', ['category', 'gamma', 'delta'], ['id', 'code']),
        collection('alpha', ['alpha'], ['id']),
        collection('beta', ['beta'], ['id']),
        collection('gamma', ['gamma'], ['id']),
        collection('delta', ['delta'], ['id']),
      ],
    };
    const positions = layoutMigrationPlan(plan, MONGO_GRAPH_LAYOUT_OPTIONS);
    expect(positions.status!.y).toBe(positions.category!.y);
    expect(positions.status!.x).not.toBe(positions.category!.x);
    expect(positions.alpha!.y).toBe(positions.beta!.y);
    expect(positions.alpha!.x).toBeLessThan(positions.beta!.x);
    expect(positions.alpha!.y).toBeGreaterThan(positions.status!.y);
  });

  it('gives a collection the role of its source table', () => {
    const model = lookupModel();
    const positions = layoutMigrationPlan(planFor(model), MONGO_GRAPH_LAYOUT_OPTIONS, model);
    const cardHeight = estimateCollectionNodeSize(1, 1).height;
    expect(positions.status!.y).toBe(positions.category!.y);
    expect(positions.status!.x).not.toBe(positions.category!.x);
    expect(positions.alpha!.y - positions.status!.y).toBeGreaterThanOrEqual(cardHeight);
  });

  it('keeps a chain of six tables inside two rows of four', () => {
    const names = ['n0', 'n1', 'n2', 'n3', 'n4', 'n5'];
    const tables = names.map((name, index) =>
      index === 0 ? table(name) : table(name, [{ column: 'parent_id', referencesTable: names[index - 1]! }]),
    );
    const model = { source: 'test', tables } as SqlStructuralModel;
    const positions = layoutSqlModel(model);
    expect(positions.n0!.y).toBe(positions.n3!.y);
    expect(positions.n3!.x).toBeGreaterThan(positions.n0!.x);
    expect(positions.n4!.y).toBe(positions.n5!.y);
    expect(positions.n4!.y).toBeGreaterThan(positions.n3!.y);
    expect(positions.n5!.x).toBeGreaterThan(positions.n4!.x);
    expect(positions.n4!.x).toBe(positions.n0!.x);
    expect(blockSpan(model, positions, names)).toBeLessThan(stackedHeight(model));
  });

  it('packs disconnected components apart', () => {
    const positions = layoutGraph(
      ['a', 'b', 'c'],
      [{ source: 'b', target: 'a' }],
      undefined,
      { nodeWidth: 200, nodeHeight: 120, gapX: 100, gapY: 40, padding: 20, componentGapX: 300 },
    );
    expect(positions.b!.x).toBeGreaterThan(positions.a!.x);
    expect(positions.c!.x - positions.b!.x).toBeGreaterThan(250);
  });

  it('uses forty pixel gaps for mongo default layout options', () => {
    const positions = layoutGraph(
      ['users', 'orders'],
      [{ source: 'orders', target: 'users' }],
      undefined,
      MONGO_GRAPH_LAYOUT_OPTIONS,
    );
    expect(positions.orders!.x - positions.users!.x).toBe(300);
  });
});
