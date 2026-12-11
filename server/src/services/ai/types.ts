export interface AiToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export type AiMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: AiToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface AiToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export type ProviderEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_calls'; calls: AiToolCall[] }
  | { type: 'done'; finishReason: string };

export interface AiProvider {
  readonly name: string;
  readonly model: string;
  stream(
    messages: AiMessage[],
    tools: AiToolDefinition[],
    signal?: AbortSignal,
  ): AsyncGenerator<ProviderEvent, void, unknown>;
}
