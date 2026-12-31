import { describe, expect, it } from 'vitest';
import { ASSISTANT_ALLOWED_STAGES, validateAssistantPipeline } from './aggregationAssistantPipeline.js';

describe('validateAssistantPipeline', () => {
  it('accepts read-only pipelines with joins', () => {
    const pipeline = [
      { $match: { status: 'completed' } },
      { $group: { _id: '$customerId', revenue: { $sum: '$total' } } },
      { $sort: { revenue: -1 } },
      { $limit: 5 },
      { $lookup: { from: 'customers', localField: '_id', foreignField: '_id', as: 'customer' } },
      { $unwind: '$customer' },
      { $unionWith: 'archive' },
      { $unionWith: { coll: 'archive', pipeline: [{ $limit: 1 }] } },
    ];
    expect(validateAssistantPipeline(pipeline)).toEqual(pipeline);
    expect(ASSISTANT_ALLOWED_STAGES).not.toContain('$out');
  });

  it.each([
    ['non-array', {}],
    ['empty', []],
    ['too many stages', Array.from({ length: 21 }, () => ({ $limit: 1 }))],
    ['two operators', [{ $limit: 1, $skip: 1 }]],
    ['$out', [{ $out: 'x' }]],
    ['$merge', [{ $merge: { into: 'x' } }]],
    ['unknown stage', [{ $currentOp: {} }]],
    ['nested $out', [{ $lookup: { from: 'c', pipeline: [{ $out: 'x' }], as: 'c' } }]],
    ['nested $merge', [{ $unionWith: { coll: 'c', pipeline: [{ $merge: { into: 'x' } }] } }]],
    ['nested unknown stage', [{ $lookup: { from: 'c', pipeline: [{ $facet: {} }], as: 'c' } }]],
    ['$where', [{ $match: { $or: [{ $where: 'true' }] } }]],
    ['$function', [{ $project: { x: { $function: { body: '', args: [], lang: 'js' } } } }]],
    ['$accumulator', [{ $group: { _id: null, x: { $accumulator: {} } } }]],
    ['cross-database $lookup', [{ $lookup: { from: { db: 'other', coll: 'c' }, as: 'c' } }]],
    ['cross-database $unionWith', [{ $unionWith: { coll: { db: 'other', coll: 'c' } } }]],
    ['deep cross-database join', [{ $lookup: { from: 'c', pipeline: [{ $unionWith: { coll: { db: 'o' } } }], as: 'c' } }]],
  ])('rejects %s', (_name, pipeline) => {
    expect(() => validateAssistantPipeline(pipeline)).toThrow();
  });
});
