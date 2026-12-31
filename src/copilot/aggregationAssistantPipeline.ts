/** Validation for pipelines produced by the natural-language aggregation assistant. */

import { MAX_AGGREGATION_STAGES } from './mongoAnalyzePipeline.js';

export type AggregationStage = Record<string, unknown>;

/** Read-only subset of the stages the Aggregation Builder palette can display. */
export const ASSISTANT_ALLOWED_STAGES = [
  '$match',
  '$limit',
  '$skip',
  '$sample',
  '$count',
  '$project',
  '$addFields',
  '$set',
  '$unset',
  '$sort',
  '$unwind',
  '$group',
  '$lookup',
  '$unionWith',
] as const;

const ALLOWED_STAGES = new Set<string>(ASSISTANT_ALLOWED_STAGES);
const BLOCKED_OPERATORS = new Set(['$where', '$function', '$accumulator', '$out', '$merge']);
const MAX_NESTING_DEPTH = 40;

export class AggregationPipelineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AggregationPipelineError';
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertSafeValue(value: unknown, depth: number): void {
  if (depth > MAX_NESTING_DEPTH) {
    throw new AggregationPipelineError('Aggregation pipeline is nested too deeply.');
  }
  if (Array.isArray(value)) {
    for (const item of value) assertSafeValue(item, depth + 1);
    return;
  }
  if (!isRecord(value)) return;
  for (const [key, child] of Object.entries(value)) {
    if (BLOCKED_OPERATORS.has(key)) {
      throw new AggregationPipelineError(`Operator "${key}" is not allowed in generated pipelines.`);
    }
    assertSafeValue(child, depth + 1);
  }
}

function assertSameDatabaseCollection(target: unknown, operator: string): void {
  if (typeof target !== 'string' || !target.trim()) {
    throw new AggregationPipelineError(
      `${operator} must name a collection in the selected database. Cross-database joins are not allowed.`,
    );
  }
}

function assertJoinStage(operator: string, body: unknown, depth: number): void {
  if (operator === '$unionWith' && typeof body === 'string') {
    assertSameDatabaseCollection(body, operator);
    return;
  }
  if (!isRecord(body)) throw new AggregationPipelineError(`${operator} must be an object.`);
  assertSameDatabaseCollection(operator === '$lookup' ? body.from : body.coll, operator);
  if (body.pipeline !== undefined) validateStages(body.pipeline, depth + 1);
}

function validateStages(raw: unknown, depth: number): AggregationStage[] {
  if (!Array.isArray(raw)) throw new AggregationPipelineError('Aggregation pipeline must be an array of stages.');
  if (raw.length > MAX_AGGREGATION_STAGES) {
    throw new AggregationPipelineError(`Aggregation pipeline exceeds the ${MAX_AGGREGATION_STAGES}-stage limit.`);
  }
  return raw.map((stage: unknown, index) => {
    if (!isRecord(stage) || Object.keys(stage).length !== 1) {
      throw new AggregationPipelineError(`Aggregation stage ${index + 1} must be an object with exactly one operator.`);
    }
    const operator = Object.keys(stage)[0]!;
    if (!ALLOWED_STAGES.has(operator)) {
      throw new AggregationPipelineError(
        `Aggregation stage "${operator}" is not allowed. Use one of: ${ASSISTANT_ALLOWED_STAGES.join(', ')}.`,
      );
    }
    const body = stage[operator];
    assertSafeValue(body, depth);
    if (operator === '$lookup' || operator === '$unionWith') assertJoinStage(operator, body, depth);
    return stage;
  });
}

/** Returns the pipeline unchanged when every stage is read-only and displayable in the builder. */
export function validateAssistantPipeline(raw: unknown): AggregationStage[] {
  const pipeline = validateStages(raw, 0);
  if (pipeline.length === 0) {
    throw new AggregationPipelineError('Aggregation pipeline must contain at least one stage.');
  }
  return pipeline;
}
