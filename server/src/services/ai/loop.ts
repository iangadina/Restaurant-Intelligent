import { config } from '../../config/env';
import { getWorkspaceSettings } from '../settingsService';
import { AiProviderError } from './provider';
import { buildSystemPrompt } from './prompt';
import { AI_TOOLS, TOOL_LABELS, executeTool, toolResultSummary, type ToolOutcome } from './tools';
import type { PendingAction } from './pending';
import type { AiMessage, AiProvider, AiToolCall } from './types';

export interface CopilotHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export type CopilotEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool_start'; id: string; name: string; label: string }
  | {
      type: 'tool_result';
      id: string;
      name: string;
      summary: string;
      ok: boolean;
    }
  | { type: 'pending_action'; action: PendingAction }
  | { type: 'error'; message: string }
  | { type: 'done' };

export interface RunCopilotOptions {
  history: CopilotHistoryTurn[];
  provider: AiProvider;
  signal: AbortSignal;
  maxIterations?: number;
  /** Injectable for tests. */
  execute?: (name: string, args: string) => Promise<ToolOutcome>;
  /** Injectable for tests; otherwise built from workspace settings. */
  systemPrompt?: string;
}

function friendlyError(error: unknown): string {
  if (error instanceof AiProviderError) return error.message;
  if (error instanceof Error && /abort/i.test(error.name)) return '';
  return 'The copilot could not finish that request. Check the provider settings and try again.';
}

export async function* runCopilot(
  options: RunCopilotOptions,
): AsyncGenerator<CopilotEvent, void, unknown> {
  const { history, provider, signal } = options;
  const execute = options.execute ?? executeTool;
  const maxIterations = options.maxIterations ?? Math.max(1, config.ai.maxIterations);

  const systemPrompt =
    options.systemPrompt ?? (await buildSystemPrompt(await getWorkspaceSettings()));

  const messages: AiMessage[] = [
    { role: 'system', content: systemPrompt },
    ...history.slice(-Math.max(1, config.ai.contextMessages)).map((turn) => ({
      role: turn.role,
      content: turn.content,
    })),
  ];

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    const calls: AiToolCall[] = [];
    let text = '';

    try {
      for await (const event of provider.stream(messages, AI_TOOLS, signal)) {
        if (event.type === 'text') {
          text += event.text;
          yield { type: 'text', delta: event.text };
        } else if (event.type === 'tool_calls') {
          calls.push(...event.calls);
        }
      }
    } catch (error) {
      if (signal.aborted) return;
      console.warn('[ai] provider error:', error instanceof Error ? error.message : error);
      const message = friendlyError(error);
      if (message) yield { type: 'error', message };
      yield { type: 'done' };
      return;
    }

    if (calls.length === 0) {
      if (!text.trim()) {
        yield { type: 'text', delta: 'I did not get a usable response from the model. Try again.' };
      }
      yield { type: 'done' };
      return;
    }

    messages.push({ role: 'assistant', content: text || null, tool_calls: calls });

    for (const call of calls) {
      const name = call.function.name;
      const id = call.id;
      const label = TOOL_LABELS[name] ?? name.replace(/_/g, ' ');
      yield { type: 'tool_start', id, name, label };

      const outcome = await execute(name, call.function.arguments);
      messages.push({ role: 'tool', tool_call_id: id, content: outcome.content });
      yield {
        type: 'tool_result',
        id,
        name,
        summary: toolResultSummary(outcome.content),
        ok: !outcome.content.includes('"error"'),
      };
      if (outcome.pending) {
        yield { type: 'pending_action', action: outcome.pending };
      }
    }
  }

  yield {
    type: 'text',
    delta:
      '\n\nI stopped after several tool steps. Narrow the request and I will continue from the current workspace.',
  };
  yield { type: 'done' };
}
