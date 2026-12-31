import { beforeEach, describe, expect, it } from 'vitest';
import {
  assistAggregation,
  parseAggregationAssistRequest,
  redactMongoUri,
  resetAggregationAssistHistoryForTests,
  type AggregationAssistDeps,
  type AggregationAssistRequest,
} from './aggregationAssistant.js';
import { COPILOT_PROMPT_INJECTION_GUARD } from './copilotPromptInjectionGuard.js';
import type { CopilotChatMessage } from './groveChat.js';

const request: AggregationAssistRequest = {
  uri: 'mongodb://demo:s3cret@db.example.com/shop',
  database: 'shop',
  collection: 'orders',
  prompt: 'top customers',
  currentPipeline: [],
  sessionId: 's1',
};
const pipeline = [{ $match: { status: 'completed' } }, { $limit: 5 }];

function call(name: string, args: object = {}): CopilotChatMessage {
  return {
    role: 'assistant',
    content: '',
    tool_calls: [{ id: `call-${name}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }],
  };
}
const submit = (stages: unknown[] = pipeline): CopilotChatMessage =>
  call('submitPipeline', { pipeline: stages, explanation: 'Five completed orders.' });

type McpCall = { name: string; args: Record<string, unknown> };

function harness(
  replies: CopilotChatMessage[],
  mcp: (mcpCall: McpCall) => unknown = () => ({ documents: [] }),
): { deps: AggregationAssistDeps; mcpCalls: McpCall[]; turns: CopilotChatMessage[][]; prompts: string[] } {
  const mcpCalls: McpCall[] = [];
  const turns: CopilotChatMessage[][] = [];
  const prompts: string[] = [];
  const queue = [...replies];
  const deps: AggregationAssistDeps = {
    chat: async (messages, systemPrompt) => {
      turns.push([...messages]);
      prompts.push(systemPrompt);
      return queue.shift() ?? call('listIndexes');
    },
    withSession: (fn) =>
      fn(async (name, args) => {
        const mcpCall = { name, args };
        mcpCalls.push(mcpCall);
        return name === 'connect' ? { connectionId: 'conn-1' } : mcp(mcpCall);
      }),
  };
  return { deps, mcpCalls, turns, prompts };
}

beforeEach(() => resetAggregationAssistHistoryForTests());

describe('assistAggregation', () => {
  it('inspects, trials, and returns a validated pipeline scoped to the target', async () => {
    const h = harness([
      call('listCollections'),
      call('describeSchema', { collection: 'customers', database: 'other' }),
      call('listIndexes', { collection: 'other' }),
      call('tryPipeline', { pipeline }),
      submit(),
    ]);
    const result = await assistAggregation(request, 'user', h.deps);
    expect(result).toEqual({
      pipeline,
      explanation: 'Five completed orders.',
      mcpTools: ['collection-schema', 'list-collections', 'collection-indexes', 'aggregate'],
    });
    expect(h.mcpCalls[0]).toMatchObject({ name: 'connect', args: { connectionString: request.uri } });
    expect(h.mcpCalls.at(-1)?.name).toBe('disconnect');
    for (const { args } of h.mcpCalls.slice(1, -1)) {
      expect(args).toMatchObject({ connectionId: 'conn-1', database: 'shop' });
    }
    expect(h.mcpCalls.find((c) => c.name === 'collection-indexes')?.args.collection).toBe('orders');
    expect(h.mcpCalls.find((c) => c.name === 'aggregate')?.args.pipeline).toEqual([...pipeline, { $limit: 10 }]);
    expect(h.prompts[0]).toContain(COPILOT_PROMPT_INJECTION_GUARD);
    expect(h.turns[0]?.[0]?.content).toContain('<untrusted-data>');
    expect(JSON.stringify([h.turns, h.prompts])).not.toContain('s3cret');
  });

  it('feeds trial errors back to the model', async () => {
    let trials = 0;
    const h = harness([call('tryPipeline', { pipeline }), submit()], ({ name }) => {
      if (name === 'aggregate' && trials++ === 0) throw new Error('bad accumulator');
      return { documents: [] };
    });
    await assistAggregation(request, 'user', h.deps);
    expect(h.turns[1]?.at(-1)?.content).toContain('bad accumulator');
  });

  it('retries once after an invalid submission without running it', async () => {
    const h = harness([submit([{ $out: 'x' }]), submit()]);
    await expect(assistAggregation(request, 'user', h.deps)).resolves.toMatchObject({ pipeline });
    expect(h.turns[1]?.at(-1)?.content).toContain('$out');
    expect(h.mcpCalls.filter((c) => c.name === 'aggregate')).toHaveLength(1);
  });

  it('fails after a second invalid submission and releases the connection', async () => {
    const h = harness([submit([{ $out: 'x' }]), submit([{ $merge: 'x' }])]);
    await expect(assistAggregation(request, 'user', h.deps)).rejects.toThrow(/could not build a valid pipeline/);
    expect(h.mcpCalls.at(-1)?.name).toBe('disconnect');
  });

  it('stops after six rounds', async () => {
    const h = harness([]);
    await expect(assistAggregation(request, 'user', h.deps)).rejects.toThrow(/ran out of steps/);
    expect(h.turns).toHaveLength(6);
  });

  it('surfaces a text-only refusal', async () => {
    const h = harness([{ role: 'assistant', content: 'I cannot delete data.' }]);
    await expect(assistAggregation(request, 'user', h.deps)).rejects.toThrow('I cannot delete data.');
  });

  it('never uses the preconfigured MCP connection', async () => {
    const h = harness([submit()]);
    h.deps.withSession = (fn) => fn(async () => ({ connectionId: 'preconfigured' }));
    await expect(assistAggregation(request, 'user', h.deps)).rejects.toThrow(/dedicated connection/);
    expect(h.turns).toHaveLength(0);
  });

  it('redacts the connection string from errors', async () => {
    const h = harness([], () => {
      throw new Error(`failed for ${request.uri} with s3cret`);
    });
    const error = await assistAggregation(request, 'user', h.deps).catch((e: Error) => e);
    expect(String(error)).toContain('[redacted]');
    expect(String(error)).not.toContain('s3cret');
    expect(redactMongoUri('see mongodb+srv://a:b@c.d/e now', request.uri)).toBe('see [redacted] now');
  });

  it('carries history and the current pipeline into refinements for the same user only', async () => {
    await assistAggregation(request, 'user', harness([submit()]).deps);
    const followUp = { ...request, prompt: 'only three', currentPipeline: [{ $limit: 7 }] };

    const same = harness([submit()]);
    await assistAggregation(followUp, 'user', same.deps);
    expect(same.turns[0]?.[0]?.content).toBe('top customers');
    expect(same.turns[0]?.at(-1)?.content).toContain('[{"$limit":7}]');

    const other = harness([submit()]);
    await assistAggregation(followUp, 'someone-else', other.deps);
    expect(other.turns[0]).toHaveLength(1);
  });
});

describe('parseAggregationAssistRequest', () => {
  it('requires an explicit MongoDB URI', () => {
    expect(() => parseAggregationAssistRequest({ ...request, uri: '' }, false)).toThrow(/uri is required/);
    expect(() => parseAggregationAssistRequest({ ...request, uri: 'http://x' }, false)).toThrow(/mongodb/);
    expect(() => parseAggregationAssistRequest({ ...request, currentPipeline: {} }, false)).toThrow(/currentPipeline/);
  });

  it('blocks private hosts on hosted studio only', () => {
    const local = { ...request, uri: 'mongodb://127.0.0.1:27017/shop' };
    expect(parseAggregationAssistRequest(local, false).uri).toBe(local.uri);
    expect(() => parseAggregationAssistRequest(local, true)).toThrow(/not allowed/);
    expect(parseAggregationAssistRequest(request, true).uri).toBe(request.uri);
  });
});
