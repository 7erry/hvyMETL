import { describe, expect, it } from 'vitest';
import { compilePipeline } from './compilePipeline';
import { importPipeline } from './importPipeline';

function compile(pipeline: Record<string, unknown>[]): Record<string, unknown>[] {
  const result = compilePipeline(importPipeline(pipeline));
  if (!result.ok) throw new Error(result.error);
  return result.pipeline;
}

describe('importPipeline', () => {
  it('opens simple $match filters in form mode and other stages in JSON mode', () => {
    const stages = importPipeline([{ $match: { status: 'completed' } }, { $limit: 5 }, { $unwind: '$items' }]);
    expect(stages.map((stage) => [stage.kind, stage.editMode, stage.enabled])).toEqual([
      ['match', 'form', true],
      ['limit', 'json', true],
      ['unwind', 'json', true],
    ]);
  });

  it('keeps form values and logic intact', () => {
    expect(
      compile([
        {
          $match: {
            code: '123',
            total: { $gte: 10, $lt: 50 },
            paid: true,
            note: null,
            $or: [{ tier: { $in: ['gold', 'silver'] } }, { a: 1, b: { $ne: 2 } }],
          },
        },
      ]),
    ).toEqual([
      {
        $match: {
          $and: [
            { code: '123' },
            { total: { $gte: 10 } },
            { total: { $lt: 50 } },
            { paid: true },
            { note: null },
            { $or: [{ tier: { $in: ['gold', 'silver'] } }, { $and: [{ a: 1 }, { b: { $ne: 2 } }] }] },
          ],
        },
      },
    ]);
  });

  it.each([
    { orderDate: { $gte: { $date: '2026-01-01T00:00:00Z' } } },
    { _id: { $oid: '6b3563b6997f3d570f5b730a' } },
    { $expr: { $gt: ['$a', '$b'] } },
    { tags: ['a'] },
    { name: { $regex: '^A' } },
  ])('falls back to JSON for %j', (filter) => {
    const [stage] = importPipeline([{ $match: filter }]);
    expect(stage?.editMode).toBe('json');
    expect(compile([{ $match: filter }])).toEqual([{ $match: filter }]);
  });

  it('rejects stages the builder cannot show', () => {
    expect(() => importPipeline([{ $facet: {} }])).toThrow(/\$facet/);
  });
});
