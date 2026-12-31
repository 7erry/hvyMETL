import { parseFormValue } from './compilePipeline';
import {
  newId,
  STAGE_PALETTE,
  type MatchCompareOp,
  type MatchLogic,
  type MatchNode,
  type PipelineStage,
} from './types';

const COMPARE_OPS: MatchCompareOp[] = ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'in', 'nin'];
const LOGICS: MatchLogic[] = ['and', 'or', 'nor'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isScalar(value: unknown): boolean {
  return value === null || ['string', 'number', 'boolean'].includes(typeof value);
}

/** Form text that compiles back to the same value, or null when the form cannot hold it. */
function toFormValue(value: unknown, op: MatchCompareOp): string | null {
  if (op === 'in' || op === 'nin') {
    return Array.isArray(value) && value.every(isScalar) ? JSON.stringify(value) : null;
  }
  if (!isScalar(value)) return null;
  if (typeof value === 'string' && value !== '' && parseFormValue(value) === value) return value;
  return JSON.stringify(value);
}

function expression(field: string, op: MatchCompareOp, value: unknown): MatchNode | null {
  const formValue = toFormValue(value, op);
  return formValue === null ? null : { id: newId(), kind: 'expr', field, op, value: formValue };
}

function fieldNodes(field: string, value: unknown): MatchNode[] | null {
  if (isScalar(value)) {
    const node = expression(field, 'eq', value);
    return node ? [node] : null;
  }
  if (!isRecord(value) || Object.keys(value).length === 0) return null;
  const nodes: MatchNode[] = [];
  for (const [key, operand] of Object.entries(value)) {
    const op = COMPARE_OPS.find((candidate) => `$${candidate}` === key);
    const node = op ? expression(field, op, operand) : null;
    if (!node) return null;
    nodes.push(node);
  }
  return nodes;
}

function filterNodes(filter: Record<string, unknown>): MatchNode[] | null {
  const nodes: MatchNode[] = [];
  for (const [key, value] of Object.entries(filter)) {
    const logic = LOGICS.find((candidate) => `$${candidate}` === key);
    if (logic) {
      const group = groupNode(logic, value);
      if (!group) return null;
      nodes.push(group);
      continue;
    }
    if (key.startsWith('$')) return null;
    const children = fieldNodes(key, value);
    if (!children) return null;
    nodes.push(...children);
  }
  return nodes;
}

function groupNode(logic: MatchLogic, branches: unknown): MatchNode | null {
  if (!Array.isArray(branches)) return null;
  const children: MatchNode[] = [];
  for (const branch of branches) {
    const nodes = isRecord(branch) ? filterNodes(branch) : null;
    if (!nodes || nodes.length === 0) return null;
    children.push(nodes.length === 1 ? nodes[0]! : { id: newId(), kind: 'group', logic: 'and', children: nodes });
  }
  return { id: newId(), kind: 'group', logic, children };
}

/** Form tree for a $match filter, or null when the filter needs the JSON editor. */
export function matchTreeFromFilter(filter: unknown): MatchNode | null {
  if (!isRecord(filter)) return null;
  const nodes = filterNodes(filter);
  if (!nodes) return null;
  if (nodes.length === 1 && nodes[0]!.kind === 'group') return nodes[0]!;
  return { id: newId(), kind: 'group', logic: 'and', children: nodes };
}

/** Convert aggregation pipeline JSON into builder stages. */
export function importPipeline(pipeline: Record<string, unknown>[]): PipelineStage[] {
  return pipeline.map((stage, index) => {
    const operators = Object.keys(stage);
    const item = operators.length === 1 ? STAGE_PALETTE.find((entry) => entry.mongoOp === operators[0]) : undefined;
    if (!item) throw new Error(`Stage ${index + 1} (${operators.join(', ')}) is not supported by the builder.`);
    const body = stage[item.mongoOp];
    const matchTree = item.kind === 'match' ? matchTreeFromFilter(body) : null;
    return {
      id: newId(),
      kind: item.kind,
      enabled: true,
      editMode: matchTree ? 'form' : 'json',
      jsonText: JSON.stringify(body, null, 2),
      ...(matchTree ? { matchTree } : {}),
    };
  });
}
