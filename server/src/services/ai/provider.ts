import { config, type AiProviderName } from '../../config/env';
import type { AiMessage, AiProvider, AiToolCall, AiToolDefinition, ProviderEvent } from './types';

export class AiProviderError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'AiProviderError';
    this.status = status;
  }
}

export interface ProviderConfig {
  provider: Exclude<AiProviderName, 'none'>;
  baseUrl: string;
  apiKey: string;
  model: string;
}

function friendlyStatus(status: number, detail: string): string {
  if (status === 401 || status === 403) return 'The AI provider rejected the API key.';
  if (status === 404) return `The provider or model was not found. ${detail}`.trim();
  if (status === 429) return 'The AI provider rate limit was reached. Wait a moment and retry.';
  if (status >= 500) return 'The AI provider is unavailable right now.';
  return detail || `The AI provider returned HTTP ${status}.`;
}

/** Extracts a readable message without ever echoing the API key. */
async function upstreamError(response: Response): Promise<AiProviderError> {
  const text = await response.text().catch(() => '');
  let detail = text.slice(0, 400);
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
    const message = typeof parsed.error === 'string' ? parsed.error : parsed.error?.message ?? parsed.message;
    if (typeof message === 'string' && message.trim()) detail = message.trim().slice(0, 400);
  } catch {
    // Keep the raw text.
  }
  return new AiProviderError(response.status, friendlyStatus(response.status, detail));
}

function combinedSignal(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(90_000);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

function createOpenAiCompatibleProvider(cfg: ProviderConfig): AiProvider {
  return {
    name: cfg.provider,
    model: cfg.model,
    async *stream(
      messages: AiMessage[],
      tools: AiToolDefinition[],
      signal?: AbortSignal,
    ): AsyncGenerator<ProviderEvent, void, unknown> {
      const payload: Record<string, unknown> = {
        model: cfg.model,
        messages,
        stream: true,
        temperature: config.ai.temperature,
        max_tokens: config.ai.maxOutputTokens,
      };
      if (tools.length > 0) {
        payload.tools = tools;
        payload.tool_choice = 'auto';
      }
      if (cfg.provider === 'cerebras') {
        // Keep routine CRM tool calls cheap and fast. gpt-oss requires a
        // supported effort level; qwen and gemma accept "none".
        payload.reasoning_effort = /gpt-oss/i.test(cfg.model) ? 'low' : 'none';
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;

      const response = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: combinedSignal(signal),
      });

      if (!response.ok) throw await upstreamError(response);
      if (!response.body) throw new AiProviderError(502, 'The AI provider returned an empty stream.');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const calls = new Map<number, { id?: string; name?: string; args: string }>();
      let buffer = '';
      let finishReason = 'stop';

      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let newline = buffer.indexOf('\n');
          while (newline >= 0) {
            const line = buffer.slice(0, newline).replace(/\r$/, '');
            buffer = buffer.slice(newline + 1);
            newline = buffer.indexOf('\n');

            if (!line.startsWith('data:')) continue;
            const data = line.slice(5).trim();
            if (!data || data === '[DONE]') continue;

            let parsed: {
              choices?: Array<{
                delta?: {
                  content?: unknown;
                  tool_calls?: Array<{
                    index?: number;
                    id?: string;
                    function?: { name?: string; arguments?: string };
                  }>;
                };
                finish_reason?: string | null;
              }>;
            };
            try {
              parsed = JSON.parse(data);
            } catch {
              continue;
            }

            const choice = parsed.choices?.[0];
            if (!choice) continue;

            const content = choice.delta?.content;
            if (typeof content === 'string' && content.length > 0) {
              yield { type: 'text', text: content };
            }

            for (const part of choice.delta?.tool_calls ?? []) {
              const index = part.index ?? 0;
              const current = calls.get(index) ?? { args: '' };
              if (part.id) current.id = part.id;
              if (part.function?.name) current.name = part.function.name;
              if (part.function?.arguments) current.args += part.function.arguments;
              calls.set(index, current);
            }

            if (choice.finish_reason) finishReason = choice.finish_reason;
          }
        }
      } finally {
        reader.releaseLock();
      }

      if (calls.size > 0) {
        const assembled: AiToolCall[] = [...calls.entries()]
          .sort(([a], [b]) => a - b)
          .flatMap(([index, call]) => {
            if (!call.name) return [];
            return [
              {
                id: call.id ?? `call_${index}`,
                type: 'function' as const,
                function: { name: call.name, arguments: call.args || '{}' },
              },
            ];
          });
        if (assembled.length > 0) {
          yield { type: 'tool_calls', calls: assembled };
          yield { type: 'done', finishReason: 'tool_calls' };
          return;
        }
      }

      yield { type: 'done', finishReason };
    },
  };
}

/**
 * Deterministic provider used by tests and offline demos. It understands a
 * small set of prompts so the full tool loop can be exercised without a key.
 */
export function createMockProvider(model = 'mock-copilot'): AiProvider {
  return {
    name: 'mock',
    model,
    async *stream(messages: AiMessage[]): AsyncGenerator<ProviderEvent, void, unknown> {
      const last = messages[messages.length - 1];
      if (last?.role === 'tool') {
        let count = 0;
        try {
          const payload = JSON.parse(last.content) as {
            venues?: unknown[];
            leads?: unknown[];
            count?: number;
          };
          count = payload.count ?? payload.venues?.length ?? payload.leads?.length ?? 0;
        } catch {
          // Ignore malformed tool payloads.
        }
        yield {
          type: 'text',
          text: `I checked the workspace and found ${count} result${count === 1 ? '' : 's'}. This is the offline demo copilot — add a provider key in Settings for live answers.`,
        };
        yield { type: 'done', finishReason: 'stop' };
        return;
      }

      const text =
        [...messages].reverse().find((message) => message.role === 'user')?.content ?? '';
      if (/find|search|discover|venue|restaurant/i.test(text)) {
        const city =
          ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Eldoret'].find((candidate) =>
            text.toLowerCase().includes(candidate.toLowerCase()),
          ) ?? 'Nairobi';
        yield {
          type: 'tool_calls',
          calls: [
            {
              id: 'mock_call_1',
              type: 'function',
              function: {
                name: 'search_venues',
                arguments: JSON.stringify({ city, minRating: 4 }),
              },
            },
          ],
        };
        yield { type: 'done', finishReason: 'tool_calls' };
        return;
      }

      yield {
        type: 'text',
        text: 'This is the offline demo copilot. I can search venues and read leads, but add a provider key in Settings for live answers.',
      };
      yield { type: 'done', finishReason: 'stop' };
    },
  };
}

export function createAiProvider(cfg: ProviderConfig): AiProvider {
  if (cfg.provider === 'mock') return createMockProvider(cfg.model);
  return createOpenAiCompatibleProvider(cfg);
}
