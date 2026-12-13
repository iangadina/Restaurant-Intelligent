import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  cancelPendingAction,
  clearPendingActions,
  createPendingAction,
  pendingActionCount,
  takePendingAction,
} from '../src/services/ai/pending';
import { AI_TOOLS, parseToolArguments, toolResultSummary } from '../src/services/ai/tools';
import { runCopilot, type CopilotEvent } from '../src/services/ai/loop';
import { AiProviderError } from '../src/services/ai/provider';
import type { AiProvider, ProviderEvent } from '../src/services/ai/types';

function scriptedProvider(scripts: ProviderEvent[][]): AiProvider {
  let call = 0;
  return {
    name: 'test',
    model: 'test-model',
    async *stream() {
      const events = scripts[call] ?? [{ type: 'done', finishReason: 'stop' }];
      call += 1;
      for (const event of events) yield event;
    },
  };
}

async function collect(
  generator: AsyncGenerator<CopilotEvent, void, unknown>,
): Promise<CopilotEvent[]> {
  const events: CopilotEvent[] = [];
  for await (const event of generator) events.push(event);
  return events;
}

describe('pending AI actions', () => {
  beforeEach(() => clearPendingActions());
  afterEach(() => {
    clearPendingActions();
    vi.useRealTimers();
  });

  it('queues, takes and cancels actions', () => {
    const action = createPendingAction({
      tool: 'add_note',
      label: 'Add a note',
      args: { leadId: 'lead-1', body: 'Hello' },
      preview: { leadName: 'Demo Kitchen' },
    });

    expect(pendingActionCount()).toBe(1);
    expect(takePendingAction(action.id)?.label).toBe('Add a note');
    expect(takePendingAction(action.id)).toBeNull();

    const second = createPendingAction({
      tool: 'update_lead_status',
      label: 'Move lead',
      args: {},
      preview: {},
    });
    expect(cancelPendingAction(second.id)).toBe(true);
    expect(pendingActionCount()).toBe(0);
  });

  it('expires actions after 15 minutes', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const action = createPendingAction({
      tool: 'add_note',
      label: 'Add a note',
      args: {},
      preview: {},
    });
    vi.setSystemTime(new Date('2026-01-01T00:15:01Z'));
    expect(takePendingAction(action.id)).toBeNull();
  });

  it('caps the number of pending actions', () => {
    for (let index = 0; index < 45; index += 1) {
      createPendingAction({
        tool: 'add_note',
        label: `Note ${index}`,
        args: {},
        preview: {},
      });
    }
    expect(pendingActionCount()).toBeLessThanOrEqual(40);
  });
});

describe('tool argument parsing', () => {
  it('accepts an object and a blank payload', () => {
    expect(parseToolArguments('')).toEqual({});
    expect(parseToolArguments('{"city":"Nairobi"}')).toEqual({ city: 'Nairobi' });
  });

  it('rejects malformed or non-object payloads', () => {
    expect(() => parseToolArguments('{')).toThrow(/valid JSON/);
    expect(() => parseToolArguments('[1,2]')).toThrow(/JSON object/);
    expect(() => parseToolArguments('"text"')).toThrow(/JSON object/);
  });

  it('summarises results and errors', () => {
    expect(toolResultSummary('{"summary":"Found 3 venues"}')).toBe('Found 3 venues');
    expect(toolResultSummary('{"error":"No lead found"}')).toBe('No lead found');
    expect(
      toolResultSummary('{"status":"awaiting_confirmation","summary":"Add a note to X"}'),
    ).toBe('Add a note to X (awaiting confirmation)');
  });

  it('exposes a read-only web search tool', () => {
    const tool = AI_TOOLS.find((item) => item.function.name === 'search_web');
    expect(tool).toBeDefined();
    expect(tool?.function.parameters.required).toContain('query');
  });

  it('exposes email enrichment, contact editing and deletion tools', () => {
    const names = AI_TOOLS.map((item) => item.function.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'find_lead_emails',
        'save_lead_emails',
        'update_lead_contact',
        'save_research_to_lead',
        'delete_lead',
        'prepare_email',
      ]),
    );

    const saveEmails = AI_TOOLS.find((item) => item.function.name === 'save_lead_emails');
    expect(saveEmails?.function.parameters.required).toContain('emails');
  });
});

describe('copilot tool loop', () => {
  const signal = new AbortController().signal;

  it('streams text, executes a tool and finishes', async () => {
    const provider = scriptedProvider([
      [
        { type: 'text', text: 'Let me look. ' },
        {
          type: 'tool_calls',
          calls: [
            {
              id: 'call_1',
              type: 'function',
              function: { name: 'search_venues', arguments: '{"city":"Nairobi"}' },
            },
          ],
        },
        { type: 'done', finishReason: 'tool_calls' },
      ],
      [
        { type: 'text', text: 'Found 2 good venues.' },
        { type: 'done', finishReason: 'stop' },
      ],
    ]);

    const events = await collect(
      runCopilot({
        history: [{ role: 'user', content: 'Find venues in Nairobi' }],
        provider,
        signal,
        systemPrompt: 'test prompt',
        execute: async () => ({
          content: JSON.stringify({ summary: 'Found 2 venues', count: 2 }),
        }),
      }),
    );

    expect(events.filter((event) => event.type === 'text').map((event) => (event as { delta: string }).delta)).toEqual([
      'Let me look. ',
      'Found 2 good venues.',
    ]);
    expect(events).toContainEqual({
      type: 'tool_start',
      id: 'call_1',
      name: 'search_venues',
      label: 'Searching venues',
    });
    expect(events).toContainEqual({
      type: 'tool_result',
      id: 'call_1',
      name: 'search_venues',
      summary: 'Found 2 venues',
      ok: true,
    });
    expect(events[events.length - 1]).toEqual({ type: 'done' });
  });

  it('surfaces queued mutations as pending actions', async () => {
    const pending = createPendingAction({
      tool: 'add_note',
      label: 'Add a note to Demo Kitchen',
      args: { leadId: 'lead-1', body: 'Called owner' },
      preview: { leadName: 'Demo Kitchen' },
    });

    const provider = scriptedProvider([
      [
        {
          type: 'tool_calls',
          calls: [
            {
              id: 'call_note',
              type: 'function',
              function: { name: 'add_note', arguments: '{"leadId":"lead-1","body":"Called owner"}' },
            },
          ],
        },
        { type: 'done', finishReason: 'tool_calls' },
      ],
      [{ type: 'text', text: 'I queued that note for you.' }, { type: 'done', finishReason: 'stop' }],
    ]);

    const events = await collect(
      runCopilot({
        history: [{ role: 'user', content: 'Add a note saying I called the owner' }],
        provider,
        signal,
        systemPrompt: 'test prompt',
        execute: async () => ({
          content: JSON.stringify({
            status: 'awaiting_confirmation',
            summary: pending.label,
          }),
          pending,
        }),
      }),
    );

    expect(events.some((event) => event.type === 'pending_action')).toBe(true);
    expect(events.some((event) => event.type === 'text' && event.delta.includes('queued'))).toBe(true);
  });

  it('reports provider errors without throwing', async () => {
    const failing: AiProvider = {
      name: 'test',
      model: 'test',
      // eslint-disable-next-line require-yield
      async *stream() {
        throw new AiProviderError(401, 'The AI provider rejected the API key.');
      },
    };

    const events = await collect(
      runCopilot({
        history: [{ role: 'user', content: 'Hello' }],
        provider: failing,
        signal,
        systemPrompt: 'test prompt',
        execute: async () => ({ content: '{}' }),
      }),
    );

    expect(events).toContainEqual({
      type: 'error',
      message: 'The AI provider rejected the API key.',
    });
    expect(events[events.length - 1]).toEqual({ type: 'done' });
  });

  it('stops after the iteration limit', async () => {
    const provider = scriptedProvider(
      Array.from({ length: 5 }, () => [
        {
          type: 'tool_calls' as const,
          calls: [
            {
              id: 'call_loop',
              type: 'function' as const,
              function: { name: 'workspace_summary', arguments: '{}' },
            },
          ],
        },
        { type: 'done' as const, finishReason: 'tool_calls' },
      ]),
    );

    const events = await collect(
      runCopilot({
        history: [{ role: 'user', content: 'Loop forever' }],
        provider,
        signal,
        systemPrompt: 'test prompt',
        maxIterations: 2,
        execute: async () => ({ content: JSON.stringify({ summary: 'ok' }) }),
      }),
    );

    expect(events.some((event) => event.type === 'text' && event.delta.includes('stopped'))).toBe(
      true,
    );
    expect(events[events.length - 1]).toEqual({ type: 'done' });
  });
});
