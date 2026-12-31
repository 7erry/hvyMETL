import { buildCopilotSystemPrompt } from './copilotPrompt.js';
import { conversationNeedsArchitectureInstructions } from './copilotArchitectureMode.js';
import { COPILOT_OPENAI_TOOLS } from './agentToolSchemas.js';
import type { CopilotDatasetScaleContext } from './copilotDatasetScale.js';

const DEFAULT_GROVE_URL =
  'https://grove-gateway-prod.azure-api.net/grove-foundry-prod/openai/v1/chat/completions';
const DEFAULT_GROVE_MODEL = 'gpt-5.6-luna';
/** Default Grove chat timeout — Architecture Review + tool rounds can exceed 60s gateway limits. */
export const DEFAULT_GROVE_CHAT_TIMEOUT_MS = 300_000;

/** Reads Grove chat timeout from GROVE_CHAT_TIMEOUT_MS (milliseconds). */
export function readGroveChatTimeoutMs(): number {
  const raw = process.env.GROVE_CHAT_TIMEOUT_MS?.trim();
  if (!raw) return DEFAULT_GROVE_CHAT_TIMEOUT_MS;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_GROVE_CHAT_TIMEOUT_MS;
}

export type CopilotChatRole = 'system' | 'user' | 'assistant' | 'tool';

export type CopilotSchemaContext = {
  tables: { name: string; columnCount: number; rowCount?: number }[];
  relationships: import('./formatRelationshipCardinality.js').CopilotRelationshipCardinality[];
  guardrailIssues: {
    tableName: string;
    label: string;
    detail: string;
    severity: string;
  }[];
  cardinalityOverrides: Record<string, number>;
  forceEmbedOverrides: Record<string, boolean>;
  collections?: { name: string; sourceTable: string }[];
  datasetScale?: CopilotDatasetScaleContext;
  haTopology?: import('./copilotHaTopology.js').CopilotHaTopologyContext;
  /** Logical MongoDB database name for Atlas imports (used in architecture review titles). */
  targetDatabase?: string;
  /** autoEmbed vector search indexes created in Migration Studio this session. */
  vectorSearchIndexes?: import('./copilotVectorSearchContext.js').CopilotVectorSearchIndexRecord[];
  /** Lexical MongoDB Search indexes created in Migration Studio this session. */
  atlasSearchIndexes?: import('./copilotAtlasSearchContext.js').CopilotAtlasSearchIndexRecord[];
  /** Field-level Atlas Search vs Vector Search hints from the migration plan schema. */
  searchFieldHints?: CopilotSearchFieldHint[];
};

export type CopilotSearchFieldHint = {
  collection: string;
  field: string;
  kind: string;
  summary: string;
};

export type CopilotChatMessage = {
  role: CopilotChatRole;
  content: string;
  tool_call_id?: string;
  tool_calls?: OpenAiToolCall[];
};

export type OpenAiToolCall = {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
};

export type GroveChatRequest = {
  messages: CopilotChatMessage[];
  schemaContext: CopilotSchemaContext;
  toolsEnabled?: boolean;
  /** Replaces the default copilot system prompt. */
  systemPrompt?: string;
  /** Replaces the default copilot tool set. */
  tools?: readonly object[];
};

export type GroveChatResponse = {
  message: CopilotChatMessage;
  finishReason: string | null;
  confirmations?: { confirmationId: string; toolCallId: string; tool: string }[];
};

export type GroveConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
};

/** Reads Grove API settings from environment variables. */
export function readGroveConfig(): GroveConfig | null {
  const apiKey = process.env.GROVE_API_KEY?.trim();
  if (!apiKey) return null;
  return {
    apiKey,
    baseUrl: process.env.GROVE_API_URL?.trim() || DEFAULT_GROVE_URL,
    model: process.env.GROVE_MODEL?.trim() || DEFAULT_GROVE_MODEL,
  };
}

/** Returns whether the Grove copilot backend is configured. */
export function isGroveConfigured(): boolean {
  return readGroveConfig() !== null;
}

type OpenAiCompletionResponse = {
  choices?: Array<{
    message?: {
      role?: string;
      content?: string | null;
      tool_calls?: OpenAiToolCall[];
    };
    finish_reason?: string | null;
  }>;
  error?: { message?: string };
};

/** Calls the Grove OpenAI-compatible chat completions endpoint. */
export async function callGroveChat(request: GroveChatRequest, config?: GroveConfig): Promise<GroveChatResponse> {
  const grove = config ?? readGroveConfig();
  if (!grove) {
    throw new Error('Grove copilot is not configured. Set GROVE_API_KEY in .env.');
  }

  const systemPrompt =
    request.systemPrompt ??
    buildCopilotSystemPrompt(request.schemaContext, {
      includeArchitectureInstructions: conversationNeedsArchitectureInstructions(request.messages),
    });
  const payload: Record<string, unknown> = {
    model: grove.model,
    messages: [{ role: 'system', content: systemPrompt }, ...request.messages],
  };

  if (request.toolsEnabled !== false) {
    payload.tools = request.tools ?? COPILOT_OPENAI_TOOLS;
    payload.tool_choice = 'auto';
  }

  const timeoutMs = readGroveChatTimeoutMs();

  let response: Response;
  try {
    response = await fetch(grove.baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': grove.apiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new Error(
        `Grove API request timed out after ${Math.round(timeoutMs / 1000)}s. Architecture Review can take several minutes — retry in a moment.`,
      );
    }
    throw error;
  }

  const contentType = response.headers.get('content-type') ?? '';
  const rawBody = await response.text();
  let body: OpenAiCompletionResponse;
  try {
    if (
      !contentType.includes('application/json') &&
      (rawBody.trim().startsWith('<') || rawBody.includes('<html'))
    ) {
      throw new Error(
        `Grove API returned HTML instead of JSON (HTTP ${response.status}). The gateway may be unavailable — retry in a moment.`,
      );
    }
    body = JSON.parse(rawBody) as OpenAiCompletionResponse;
  } catch (error) {
    if (error instanceof Error && error.message.includes('Grove API returned HTML')) {
      throw error;
    }
    throw new Error(
      `Grove API returned invalid JSON (HTTP ${response.status}). ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (!response.ok) {
    const message = body.error?.message ?? response.statusText;
    throw new Error(`Grove API error (${response.status}): ${message}`);
  }

  const choice = body.choices?.[0];
  const assistant = choice?.message;
  if (!assistant) {
    throw new Error('Grove API returned no assistant message.');
  }

  return {
    message: {
      role: 'assistant',
      content: assistant.content ?? '',
      tool_calls: assistant.tool_calls,
    },
    finishReason: choice.finish_reason ?? null,
  };
}
