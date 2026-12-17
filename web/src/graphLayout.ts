/**
 * Layout diagram nodes so related entities cluster together with readable spacing.
 */

import { edgesForPlan, type MongoCollectionEdge } from './migrationPlanDisplay';
import { analyzeMigrationRisks, guardrailsByTable } from './copilot/guardrails';
import { estimateDynamoTableNodeHeight } from './dynamoTableDisplay';
import type { MigrationPlan } from './migrationPlanTypes';
import type { SqlStructuralModel, TableModel } from './types';

export type GraphLayoutEdge = { source: string; target: string; via?: string };

export type GraphLayoutNodeSize = { width: number; height: number };

export type GraphLayoutOptions = {
  nodeWidth?: number;
  nodeHeight?: number;
  gapX?: number;
  gapY?: number;
  padding?: number;
  componentGapX?: number;
  componentGapY?: number;
  grid?: number;
  maxRowWidth?: number;
};

/** Canvas dot grid (px); two dots = minimum gap between stacked nodes. */
export const DIAGRAM_GRID_UNIT = 20;
export const DIAGRAM_TWO_DOT_GAP = DIAGRAM_GRID_UNIT * 2;

const DEFAULTS: Required<GraphLayoutOptions> = {
  nodeWidth: 280,
  nodeHeight: 200,
  gapX: 160,
  gapY: 72,
  padding: 48,
  componentGapX: 200,
  componentGapY: 140,
  grid: 20,
  maxRowWidth: 2600,
};

/** Tighter spacing for narrow viewports so diagrams remain readable on mobile. */
export const COMPACT_GRAPH_LAYOUT_OPTIONS: GraphLayoutOptions = {
  nodeWidth: 200,
  nodeHeight: 150,
  gapX: 72,
  gapY: 40,
  padding: 28,
  componentGapX: 88,
  componentGapY: DIAGRAM_TWO_DOT_GAP,
  maxRowWidth: 720,
};

/** Default After · MongoDB spacing — two grid dots (40px) between collections. */
export const MONGO_GRAPH_LAYOUT_OPTIONS: GraphLayoutOptions = {
  nodeWidth: 260,
  nodeHeight: 170,
  gapX: 40,
  gapY: DIAGRAM_TWO_DOT_GAP,
  padding: 40,
  componentGapX: 40,
  componentGapY: DIAGRAM_TWO_DOT_GAP,
  grid: DIAGRAM_GRID_UNIT,
  maxRowWidth: 1600,
};

/** Default Before · SQL spacing — aggressive horizontal cluster (edges still clear). */
export const SQL_GRAPH_LAYOUT_OPTIONS: GraphLayoutOptions = {
  nodeWidth: 280,
  nodeHeight: 200,
  gapX: 16,
  gapY: DIAGRAM_TWO_DOT_GAP,
  padding: 20,
  componentGapX: 16,
  componentGapY: DIAGRAM_TWO_DOT_GAP,
  grid: DIAGRAM_GRID_UNIT,
  maxRowWidth: 2600,
};

/** Schema Creator first layout — roomier canvas gaps; nodeHeight matches denser cards. */
export const SCHEMA_CREATOR_LAYOUT_OPTIONS: GraphLayoutOptions = {
  nodeWidth: 280,
  nodeHeight: 200,
  gapX: 120,
  gapY: 100,
  padding: 48,
  componentGapX: 140,
  componentGapY: 120,
  grid: DIAGRAM_GRID_UNIT,
  maxRowWidth: 2600,
};

type OutgoingLink = { target: string; via?: string };

type NodeFacts = {
  outgoing: OutgoingLink[];
  inDegree: number;
  columnCount: number;
  payloadCount: number;
  hasDate: boolean;
  rowCount?: number;
  pkIncludesFk: boolean;
};

type NodeRole = 'junction' | 'lookup' | 'child' | 'event' | 'anchor' | 'plain';

type PackedNode = {
  role: NodeRole;
  parent?: string;
  endpoints: string[];
};

type LayoutBox = {
  positions: Record<string, { x: number; y: number }>;
  right: number;
  bottom: number;
};

const EVENTS_PER_ROW = 4;

function snap(value: number, grid: number): number {
  return Math.round(value / grid) * grid;
}

/** Snap upward so stacked nodes keep at least the intended gap after grid align. */
function snapCeil(value: number, grid: number): number {
  return Math.ceil(value / grid) * grid;
}

function verticalGap(options: Required<GraphLayoutOptions>): number {
  return Math.max(options.gapY, options.grid * 2);
}

function connectedComponents(nodeIds: string[], edges: GraphLayoutEdge[]): string[][] {
  const adj = new Map<string, Set<string>>();
  for (const id of nodeIds) adj.set(id, new Set());
  for (const edge of edges) {
    if (!adj.has(edge.source) || !adj.has(edge.target) || edge.source === edge.target) continue;
    adj.get(edge.source)?.add(edge.target);
    adj.get(edge.target)?.add(edge.source);
  }

  const seen = new Set<string>();
  const components: string[][] = [];
  for (const id of nodeIds) {
    if (seen.has(id)) continue;
    const stack = [id];
    const component: string[] = [];
    seen.add(id);
    while (stack.length > 0) {
      const current = stack.pop()!;
      component.push(current);
      for (const neighbor of adj.get(current) ?? []) {
        if (!seen.has(neighbor)) {
          seen.add(neighbor);
          stack.push(neighbor);
        }
      }
    }
    components.push(component);
  }
  return components;
}

function boundingBox(
  positions: Record<string, { x: number; y: number }>,
  nodeIds: string[],
  sizes: Map<string, GraphLayoutNodeSize>,
  options: Required<GraphLayoutOptions>,
): { width: number; height: number } {
  let maxX = 0;
  let maxY = 0;
  for (const id of nodeIds) {
    const pos = positions[id];
    if (!pos) continue;
    const size = sizes.get(id) ?? { width: options.nodeWidth, height: options.nodeHeight };
    maxX = Math.max(maxX, pos.x + size.width);
    maxY = Math.max(maxY, pos.y + size.height);
  }
  return { width: maxX, height: maxY };
}

function viaStem(via: string): string {
  let stem = via;
  if (stem.endsWith('_id')) stem = stem.slice(0, -3);
  else if (stem.endsWith('Id')) stem = stem.slice(0, -2);
  return stem.replace(/_/g, '').toLowerCase();
}

function normalizeName(name: string): string {
  return name.replace(/_/g, '').toLowerCase();
}

/** Plural suffix only, so status_id does not own a lookup table that merely ends in that word. */
function stemMatchesTarget(via: string, target: string): boolean {
  const stem = viaStem(via);
  const name = normalizeName(target);
  if (stem.length === 0 || name.length === 0) return false;
  if (stem === name || name === `${stem}s` || name === `${stem}es` || stem === `${name}s` || stem === `${name}es`) {
    return true;
  }
  if (name.endsWith(`${stem}s`) || name.endsWith(`${stem}es`)) return true;
  const singular = name.endsWith('s') ? name.slice(0, -1) : name;
  return singular.length > 0 && stem.length > singular.length && stem.endsWith(singular);
}

function isDateType(typeName: string | undefined): boolean {
  if (!typeName) return false;
  return /date|timestamp/i.test(typeName);
}

function byName(a: string, b: string): number {
  return a.localeCompare(b);
}

function classifyFact(fact: NodeFacts): NodeRole {
  const outDegree = fact.outgoing.length;
  if (outDegree >= 2 && fact.payloadCount <= 1) return 'junction';
  if (outDegree === 0 && fact.inDegree >= 2 && fact.columnCount <= 4) {
    if (fact.rowCount !== undefined && fact.rowCount >= 1000) return 'anchor';
    return 'lookup';
  }
  if (fact.inDegree === 0 && outDegree === 1) return 'child';
  if (fact.pkIncludesFk && fact.inDegree === 0) return 'child';
  if (fact.hasDate && fact.inDegree <= 1) return 'event';
  if (fact.inDegree > outDegree) return 'anchor';
  return 'plain';
}

function primaryParent(outgoing: OutgoingLink[]): string | undefined {
  const owned = outgoing.filter((link) => link.via === undefined || stemMatchesTarget(link.via, link.target));
  if (owned.length > 0) return owned[0]!.target;
  if (outgoing.length === 1) return outgoing[0]!.target;
  return undefined;
}

function distinctTargets(outgoing: OutgoingLink[]): string[] {
  const targets: string[] = [];
  for (const link of outgoing) {
    if (!targets.includes(link.target)) targets.push(link.target);
  }
  return targets;
}

function packFact(fact: NodeFacts): PackedNode {
  return {
    role: classifyFact(fact),
    parent: primaryParent(fact.outgoing),
    endpoints: distinctTargets(fact.outgoing),
  };
}

function packFacts(facts: Map<string, NodeFacts>): Map<string, PackedNode> {
  const packed = new Map<string, PackedNode>();
  for (const [id, fact] of facts) packed.set(id, packFact(fact));
  return packed;
}

/** One column until a third child so two siblings keep the same x. */
function columnsOf(ids: string[]): string[][] {
  if (ids.length === 0) return [];
  if (ids.length <= 2) return [ids];
  const splitAt = Math.ceil(ids.length / 2);
  return [ids.slice(0, splitAt), ids.slice(splitAt)];
}

function shiftToOrigin(positions: Record<string, { x: number; y: number }>, ids: string[]): void {
  let minX = 0;
  let minY = 0;
  for (const id of ids) {
    const pos = positions[id];
    if (!pos) continue;
    if (pos.x < minX) minX = pos.x;
    if (pos.y < minY) minY = pos.y;
  }
  if (minX === 0 && minY === 0) return;
  for (const id of ids) {
    const pos = positions[id];
    if (!pos) continue;
    positions[id] = { x: pos.x - minX, y: pos.y - minY };
  }
}

function anchorRowRole(role: NodeRole): boolean {
  switch (role) {
    case 'anchor':
    case 'plain':
    case 'child':
      return true;
    case 'lookup':
    case 'event':
    case 'junction':
      return false;
    default: {
      const exhaustive: never = role;
      return exhaustive;
    }
  }
}

function placeComponent(
  ids: string[],
  sizes: Map<string, GraphLayoutNodeSize>,
  options: Required<GraphLayoutOptions>,
  nodes: Map<string, PackedNode>,
): Record<string, { x: number; y: number }> {
  const positions: Record<string, { x: number; y: number }> = {};
  const seen = new Set<string>();
  const members = new Set(ids);
  const gap = verticalGap(options);

  function sizeOf(id: string): GraphLayoutNodeSize {
    return sizes.get(id) ?? { width: options.nodeWidth, height: options.nodeHeight };
  }

  function dependents(parent: string): string[] {
    const kids: string[] = [];
    for (const id of members) {
      const node = nodes.get(id);
      if (!node || node.parent !== parent) continue;
      if (node.role !== 'child' && node.role !== 'event') continue;
      kids.push(id);
    }
    kids.sort(byName);
    return kids;
  }

  function placeColumns(kids: string[], originX: number, originY: number): LayoutBox {
    const columnPositions: Record<string, { x: number; y: number }> = {};
    let cursorX = originX;
    let right = originX;
    let bottom = originY;
    for (const column of columnsOf(kids)) {
      let cursorY = originY;
      let colRight = cursorX;
      for (const kid of column) {
        const box = placeTree(kid, cursorX, cursorY);
        if (!box) continue;
        Object.assign(columnPositions, box.positions);
        cursorY = box.bottom + gap;
        colRight = Math.max(colRight, box.right);
        bottom = Math.max(bottom, box.bottom);
      }
      right = Math.max(right, colRight);
      cursorX = colRight + options.gapX;
    }
    return { positions: columnPositions, right, bottom };
  }

  function placeTree(id: string, originX: number, originY: number): LayoutBox | undefined {
    if (seen.has(id)) return undefined;
    seen.add(id);
    const size = sizeOf(id);
    const x = snap(originX, options.grid);
    const y = snapCeil(originY, options.grid);
    const card: LayoutBox = {
      positions: { [id]: { x, y } },
      right: x + size.width,
      bottom: y + size.height,
    };
    const kids = dependents(id);
    if (kids.length === 0) return card;
    const columns = placeColumns(kids, x + size.width + options.gapX, originY);
    return {
      positions: { ...card.positions, ...columns.positions },
      right: Math.max(card.right, columns.right),
      bottom: Math.max(card.bottom, columns.bottom),
    };
  }

  function placeRow(rowIds: string[], originY: number): LayoutBox {
    const rowPositions: Record<string, { x: number; y: number }> = {};
    let cursorX = 0;
    let right = 0;
    let bottom = originY;
    for (const id of rowIds) {
      const box = placeTree(id, cursorX, originY);
      if (!box) continue;
      Object.assign(rowPositions, box.positions);
      cursorX = box.right + options.gapX;
      right = Math.max(right, box.right);
      bottom = Math.max(bottom, box.bottom);
    }
    return { positions: rowPositions, right, bottom };
  }

  function contentBottom(): number {
    let bottom = 0;
    for (const id of ids) {
      const pos = positions[id];
      if (!pos) continue;
      bottom = Math.max(bottom, pos.y + sizeOf(id).height);
    }
    return bottom;
  }

  function placeJunction(id: string): boolean {
    if (positions[id]) return true;
    const endpoints = nodes.get(id)?.endpoints ?? [];
    const ready = endpoints.filter((target) => target !== id && positions[target] !== undefined);
    if (ready.length >= 2) {
      const leftId = ready[0]!;
      const rightId = ready[1]!;
      const left = positions[leftId]!;
      const right = positions[rightId]!;
      const leftSize = sizeOf(leftId);
      const rightSize = sizeOf(rightId);
      const size = sizeOf(id);
      const midX = (left.x + leftSize.width / 2 + right.x + rightSize.width / 2) / 2;
      const midY = (left.y + leftSize.height / 2 + right.y + rightSize.height / 2) / 2;
      positions[id] = {
        x: snap(midX - size.width / 2, options.grid),
        y: snap(midY - size.height / 2, options.grid),
      };
      seen.add(id);
      return true;
    }
    if (endpoints.length < 2 && ready.length === 1) {
      const targetId = ready[0]!;
      const target = positions[targetId]!;
      positions[id] = {
        x: snap(target.x + sizeOf(targetId).width + options.gapX, options.grid),
        y: target.y,
      };
      seen.add(id);
      return true;
    }
    return false;
  }

  function placeDependentsOf(parentId: string): void {
    const pos = positions[parentId];
    if (!pos) return;
    const kids = dependents(parentId).filter((id) => !seen.has(id));
    if (kids.length === 0) return;
    const box = placeColumns(kids, pos.x + sizeOf(parentId).width + options.gapX, pos.y);
    Object.assign(positions, box.positions);
  }

  const besideParent = (id: string): boolean => {
    const node = nodes.get(id);
    if (!node?.parent || !members.has(node.parent)) return false;
    return node.role === 'child' || node.role === 'event';
  };
  const roots = ids.filter((id) => !besideParent(id) && nodes.get(id)?.role !== 'junction');
  const lookups = roots.filter((id) => nodes.get(id)?.role === 'lookup').sort(byName);
  const anchors = roots.filter((id) => anchorRowRole(nodes.get(id)?.role ?? 'plain')).sort(byName);
  const events = roots.filter((id) => nodes.get(id)?.role === 'event').sort(byName);

  let y = 0;
  if (lookups.length > 0) {
    const row = placeRow(lookups, y);
    Object.assign(positions, row.positions);
    y = row.bottom + gap;
  }
  if (anchors.length > 0) {
    const row = placeRow(anchors, y);
    Object.assign(positions, row.positions);
    y = row.bottom + gap;
  }
  for (let index = 0; index < events.length; index += EVENTS_PER_ROW) {
    const row = placeRow(events.slice(index, index + EVENTS_PER_ROW), y);
    Object.assign(positions, row.positions);
    y = row.bottom + gap;
  }

  let pending = ids.filter((id) => nodes.get(id)?.role === 'junction').sort(byName);
  let progressed = true;
  while (progressed && pending.length > 0) {
    progressed = false;
    const still: string[] = [];
    for (const id of pending) {
      if (placeJunction(id)) progressed = true;
      else still.push(id);
    }
    pending = still;
  }
  if (pending.length > 0) {
    const originY = ids.some((id) => positions[id]) ? contentBottom() + gap : 0;
    const row = placeRow(pending, originY);
    Object.assign(positions, row.positions);
  }
  for (const id of ids) {
    if (nodes.get(id)?.role === 'junction') placeDependentsOf(id);
  }

  const missing = ids.filter((id) => !positions[id]).sort(byName);
  if (missing.length > 0) {
    const originY = ids.some((id) => positions[id]) ? contentBottom() + gap : 0;
    const row = placeRow(missing, originY);
    Object.assign(positions, row.positions);
  }
  shiftToOrigin(positions, ids);
  return positions;
}

function placeComponents(
  nodeIds: string[],
  edges: GraphLayoutEdge[],
  sizes: Map<string, GraphLayoutNodeSize>,
  options: Required<GraphLayoutOptions>,
  nodes: Map<string, PackedNode>,
): Record<string, { x: number; y: number }> {
  if (nodeIds.length === 0) return {};
  const components = connectedComponents(nodeIds, edges).sort((a, b) => b.length - a.length);
  const allPositions: Record<string, { x: number; y: number }> = {};
  let cursorX = options.padding;
  let cursorY = options.padding;
  let rowMaxHeight = 0;

  for (const component of components) {
    const local = placeComponent(component, sizes, options, nodes);
    const bbox = boundingBox(local, component, sizes, options);
    if (cursorX + bbox.width > options.maxRowWidth && cursorX > options.padding) {
      cursorX = options.padding;
      cursorY += rowMaxHeight + options.componentGapY;
      rowMaxHeight = 0;
    }
    for (const id of component) {
      const point = local[id];
      if (!point) continue;
      allPositions[id] = {
        x: snap(cursorX + point.x, options.grid),
        y: snap(cursorY + point.y, options.grid),
      };
    }
    cursorX += bbox.width + options.componentGapX;
    rowMaxHeight = Math.max(rowMaxHeight, bbox.height);
  }
  return allPositions;
}

/** Layout nodes by relationship edges; unrelated groups are packed in separate clusters. */
export function layoutGraph(
  nodeIds: string[],
  edges: GraphLayoutEdge[],
  sizes?: Map<string, GraphLayoutNodeSize>,
  opts?: GraphLayoutOptions,
): Record<string, { x: number; y: number }> {
  const options: Required<GraphLayoutOptions> = { ...DEFAULTS, ...opts };
  const nodes = packFacts(factsFromEdges(nodeIds, edges));
  return placeComponents(nodeIds, edges, sizes ?? new Map<string, GraphLayoutNodeSize>(), options, nodes);
}

export function estimateTableNodeSize(
  table: TableModel,
  options?: { hasGuardrailBadge?: boolean },
): GraphLayoutNodeSize {
  if (table.dynamoDb) {
    const guardrailSlack = options?.hasGuardrailBadge ? 22 : 0;
    return {
      width: 400,
      height: estimateDynamoTableNodeHeight(table) + guardrailSlack,
    };
  }

  const headerHeight = 52;
  const guardrailSlack = options?.hasGuardrailBadge ? 22 : 0;
  const duplicateControlSlack = 8;
  const listPadding = 16;
  const rowHeight = 30;
  const borderSlack = 2;
  return {
    width: 280,
    height:
      headerHeight
      + guardrailSlack
      + duplicateControlSlack
      + listPadding
      + table.columns.length * rowHeight
      + borderSlack,
  };
}

export function estimateCollectionNodeSize(fieldCount: number, mergedCount: number): GraphLayoutNodeSize {
  const mergedLines = mergedCount > 1 ? 1 : 0;
  const headerAndMeta = 58;
  const rowHeight = 22;
  return { width: 340, height: headerAndMeta + mergedLines * 12 + fieldCount * rowHeight };
}

function sqlEdges(model: SqlStructuralModel): GraphLayoutEdge[] {
  const names = new Set(model.tables.map((table) => table.name));
  const edges: GraphLayoutEdge[] = [];
  for (const table of model.tables) {
    for (const fk of table.foreignKeys) {
      if (!names.has(fk.referencesTable) || fk.referencesTable === table.name) continue;
      edges.push({ source: table.name, target: fk.referencesTable, via: fk.column });
    }
  }
  return edges;
}

/** Layout SQL tables as full cards: lookup row, anchor blocks, events, and junctions. */
export function layoutSqlModel(model: SqlStructuralModel, opts?: GraphLayoutOptions): Record<string, { x: number; y: number }> {
  const options: Required<GraphLayoutOptions> = { ...DEFAULTS, ...SQL_GRAPH_LAYOUT_OPTIONS, ...opts };
  const guardrailMap = guardrailsByTable(analyzeMigrationRisks(model));
  const sizes = new Map<string, GraphLayoutNodeSize>();
  for (const table of model.tables) {
    const hasGuardrailBadge = (guardrailMap.get(table.name)?.length ?? 0) > 0;
    sizes.set(table.name, estimateTableNodeSize(table, { hasGuardrailBadge }));
  }
  const ids = model.tables.map((table) => table.name);
  return placeComponents(ids, sqlEdges(model), sizes, options, packFacts(factsFromTables(model)));
}

function embedFieldStem(edge: MongoCollectionEdge): string {
  const handle = edge.sourceHandle ?? '';
  if (handle === `${edge.source}-header-out` || handle.endsWith('-archive-out') || !handle.endsWith('-out')) return '';
  return handle.slice(0, -'-out'.length);
}

function viaForPlanEdge(edge: MongoCollectionEdge): string {
  switch (edge.kind) {
    case 'embed':
    case 'overflow':
      return embedFieldStem(edge);
    case 'extended':
    case 'archive':
    case 'reference':
      return '';
    default: {
      const exhaustive: never = edge.kind;
      return exhaustive;
    }
  }
}

function mongoEdges(plan: MigrationPlan): GraphLayoutEdge[] {
  return edgesForPlan(plan).map((edge) => ({
    source: edge.source,
    target: edge.target,
    via: viaForPlanEdge(edge),
  }));
}

function tableToCollection(plan: MigrationPlan): Map<string, string> {
  const map = new Map<string, string>();
  for (const collection of plan.collections) {
    if (!map.has(collection.sourceTable)) map.set(collection.sourceTable, collection.name);
  }
  for (const collection of plan.collections) {
    for (const table of collection.mergedTables) {
      if (!map.has(table)) map.set(table, collection.name);
    }
  }
  return map;
}

function factsFromEdges(nodeIds: string[], edges: GraphLayoutEdge[]): Map<string, NodeFacts> {
  const names = new Set(nodeIds);
  const outgoing = new Map<string, OutgoingLink[]>();
  const incoming = new Map<string, number>();
  for (const id of nodeIds) {
    outgoing.set(id, []);
    incoming.set(id, 0);
  }
  for (const edge of edges) {
    if (!names.has(edge.source) || !names.has(edge.target) || edge.source === edge.target) continue;
    outgoing.get(edge.source)?.push({ target: edge.target, via: edge.via });
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
  }
  const facts = new Map<string, NodeFacts>();
  for (const id of nodeIds) {
    facts.set(id, {
      outgoing: outgoing.get(id) ?? [],
      inDegree: incoming.get(id) ?? 0,
      columnCount: 0,
      payloadCount: 0,
      hasDate: false,
      pkIncludesFk: false,
    });
  }
  return facts;
}

function factsFromTables(model: SqlStructuralModel): Map<string, NodeFacts> {
  const names = new Set(model.tables.map((table) => table.name));
  const outgoing = new Map<string, OutgoingLink[]>();
  const incoming = new Map<string, number>();
  for (const table of model.tables) {
    outgoing.set(table.name, []);
    incoming.set(table.name, 0);
  }
  for (const table of model.tables) {
    const links = outgoing.get(table.name);
    if (!links) continue;
    for (const fk of table.foreignKeys) {
      if (!names.has(fk.referencesTable) || fk.referencesTable === table.name) continue;
      links.push({ target: fk.referencesTable, via: fk.column });
      incoming.set(fk.referencesTable, (incoming.get(fk.referencesTable) ?? 0) + 1);
    }
  }
  const facts = new Map<string, NodeFacts>();
  for (const table of model.tables) {
    const fkCols = new Set(table.foreignKeys.map((fk) => fk.column));
    const pkCols = new Set(table.primaryKey);
    let payloadCount = 0;
    let hasDate = false;
    for (const column of table.columns) {
      if (isDateType(column.sqlType) || isDateType(column.bsonType)) hasDate = true;
      if (!pkCols.has(column.name) && !fkCols.has(column.name)) payloadCount += 1;
    }
    facts.set(table.name, {
      outgoing: outgoing.get(table.name) ?? [],
      inDegree: incoming.get(table.name) ?? 0,
      columnCount: table.columns.length,
      payloadCount,
      hasDate,
      rowCount: typeof table.rowCount === 'number' ? table.rowCount : undefined,
      pkIncludesFk: table.primaryKey.some((column) => fkCols.has(column)),
    });
  }
  return facts;
}

function schemaProperties(schema: Record<string, unknown>): Record<string, unknown> {
  const properties = schema.properties;
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) return {};
  return properties as Record<string, unknown>;
}

function isDateSchema(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const bsonType = (value as { bsonType?: unknown }).bsonType;
  if (typeof bsonType === 'string') return isDateType(bsonType);
  if (!Array.isArray(bsonType)) return false;
  return bsonType.some((item) => typeof item === 'string' && isDateType(item));
}

function factsFromCollections(plan: MigrationPlan): Map<string, NodeFacts> {
  const facts = factsFromEdges(plan.collections.map((collection) => collection.name), mongoEdges(plan));
  for (const collection of plan.collections) {
    const fact = facts.get(collection.name);
    if (!fact) continue;
    const properties = schemaProperties(collection.jsonSchema);
    const names = Object.keys(properties);
    fact.columnCount = names.length;
    const fkFields = new Set(fact.outgoing.map((link) => link.via).filter((via): via is string => Boolean(via)));
    let payloadCount = 0;
    let hasDate = false;
    let pkIncludesFk = false;
    for (const name of names) {
      const isPk = name === 'id' || name === '_id';
      const isFk = fkFields.has(name);
      if (isDateSchema(properties[name])) hasDate = true;
      if (isPk && isFk) pkIncludesFk = true;
      if (!isPk && !isFk) payloadCount += 1;
    }
    fact.payloadCount = payloadCount;
    fact.hasDate = hasDate;
    fact.pkIncludesFk = pkIncludesFk;
  }
  return facts;
}

function packCollections(plan: MigrationPlan, model?: SqlStructuralModel): Map<string, PackedNode> {
  if (!model) return packFacts(factsFromCollections(plan));
  const tables = packFacts(factsFromTables(model));
  const toCollection = tableToCollection(plan);
  let fallback: Map<string, NodeFacts> | undefined;
  const packed = new Map<string, PackedNode>();
  for (const collection of plan.collections) {
    const source = tables.get(collection.sourceTable);
    if (!source) {
      fallback ??= factsFromCollections(plan);
      const fact = fallback.get(collection.name);
      packed.set(collection.name, fact ? packFact(fact) : { role: 'plain', endpoints: [] });
      continue;
    }
    const endpoints: string[] = [];
    for (const target of source.endpoints) {
      const name = toCollection.get(target);
      if (!name || name === collection.name || endpoints.includes(name)) continue;
      endpoints.push(name);
    }
    const parentName = source.parent ? toCollection.get(source.parent) : undefined;
    const parent = parentName && parentName !== collection.name ? parentName : undefined;
    packed.set(collection.name, { role: source.role, parent, endpoints });
  }
  return packed;
}

function collectionEdgesFromModel(plan: MigrationPlan, model: SqlStructuralModel): GraphLayoutEdge[] {
  const toCollection = tableToCollection(plan);
  const edges: GraphLayoutEdge[] = [];
  const seen = new Set<string>();
  for (const edge of sqlEdges(model)) {
    const source = toCollection.get(edge.source);
    const target = toCollection.get(edge.target);
    if (!source || !target || source === target) continue;
    const key = `${source}->${target}:${edge.via ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push({ source, target, via: edge.via });
  }
  return edges;
}

function collectionSizes(plan: MigrationPlan): Map<string, GraphLayoutNodeSize> {
  const sizes = new Map<string, GraphLayoutNodeSize>();
  for (const collection of plan.collections) {
    const fieldCount = Object.keys(
      (collection.jsonSchema as { properties?: Record<string, unknown> }).properties ?? {},
    ).length;
    sizes.set(collection.name, estimateCollectionNodeSize(fieldCount, collection.mergedTables.length));
  }
  return sizes;
}

/** Layout collections by source-table role when a SQL model is passed, otherwise by collection edges. */
export function layoutMigrationPlan(
  plan: MigrationPlan,
  opts?: GraphLayoutOptions,
  model?: SqlStructuralModel,
): Record<string, { x: number; y: number }> {
  const options: Required<GraphLayoutOptions> = { ...DEFAULTS, ...opts };
  const nodeIds = plan.collections.map((collection) => collection.name);
  const sizes = collectionSizes(plan);
  const edges = model ? collectionEdgesFromModel(plan, model) : mongoEdges(plan);
  return placeComponents(nodeIds, edges, sizes, options, packCollections(plan, model));
}
