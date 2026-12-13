import type { Lead } from '@/types';
import { ApiError, UNAUTHORIZED_EVENT, apiBaseUrl } from '@/services/api';

export type AiProviderId = 'openai' | 'cerebras' | 'gemini' | 'ollama' | 'mock';

export interface AiProviderInfo {
  id: AiProviderId;
  label: string;
  requiresKey: boolean;
  defaultModel: string;
  defaultBaseUrl: string;
  models: string[];
}

export interface AiConfig {
  provider: AiProviderId | 'none';
  model: string;
  baseUrl: string;
  configured: boolean;
  source: 'workspace' | 'env' | 'none';
  hasApiKey: boolean;
  apiKeyHint: string;
  requiresKey: boolean;
  updatedAt: string | null;
}

export interface AiConfigResponse {
  config: AiConfig;
  providers: AiProviderInfo[];
  limits: { maxIterations: number; maxOutputTokens: number };
}

export interface PendingAction {
  id: string;
  tool: string;
  label: string;
  args: Record<string, unknown>;
  preview: Record<string, unknown>;
  createdAt: string;
  expiresAt: number;
}

export interface ConfirmedAction {
  summary: string;
  leads: Lead[];
  createdLeadId?: string;
  deletedLeadIds?: string[];
  mailtoUrl?: string;
}

export interface AiTestResult {
  ok: boolean;
  provider?: string;
  model?: string;
  latencyMs?: number;
  reply?: string;
  error?: string;
}

export interface CopilotTurn {
  role: 'user' | 'assistant';
  content: string;
}

export type CopilotStreamEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool_start'; id: string; name: string; label: string }
  | { type: 'tool_result'; id: string; name: string; summary: string; ok: boolean }
  | { type: 'pending_action'; action: PendingAction }
  | { type: 'error'; message: string }
  | { type: 'done' };

export function fetchAiConfig(): Promise<AiConfigResponse> {
  return apiRequestJson<AiConfigResponse>('/api/ai/config');
}

export function saveAiConfig(input: {
  provider: AiProviderId;
  model: string;
  baseUrl?: string;
  apiKey?: string;
  clearApiKey?: boolean;
}): Promise<AiConfigResponse> {
  return apiRequestJson<AiConfigResponse>('/api/ai/config', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function testAiConnection(): Promise<AiTestResult> {
  return apiRequestJson<AiTestResult>('/api/ai/test', { method: 'POST' });
}

export function confirmAiAction(id: string): Promise<ConfirmedAction> {
  return apiRequestJson<ConfirmedAction>(`/api/ai/actions/${encodeURIComponent(id)}/confirm`, {
    method: 'POST',
  });
}

export function cancelAiAction(id: string): Promise<{ cancelled: boolean }> {
  return apiRequestJson<{ cancelled: boolean }>(`/api/ai/actions/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
  });
}

async function apiRequestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });

  const text = await response.text().catch(() => '');
  let payload: unknown;
  try {
    payload = text ? JSON.parse(text) : undefined;
  } catch {
    payload = undefined;
  }

  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : text || response.statusText;
    if (response.status === 401) window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    throw new ApiError(response.status, message, payload);
  }

  return payload as T;
}

interface StreamOptions {
  messages: CopilotTurn[];
  signal: AbortSignal;
  onEvent: (event: CopilotStreamEvent) => void;
}

/** POST-based SSE reader (EventSource cannot send a JSON body or cookies). */
export async function streamCopilotChat({
  messages,
  signal,
  onEvent,
}: StreamOptions): Promise<void> {
  const response = await fetch(`${apiBaseUrl}/api/ai/chat`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages }),
    signal,
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    let payload: unknown;
    try {
      payload = text ? JSON.parse(text) : undefined;
    } catch {
      payload = undefined;
    }
    const message =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : 'The copilot could not start. Check the AI settings.';
    if (response.status === 401) window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    throw new ApiError(response.status, message, payload);
  }

  if (!response.body) throw new ApiError(502, 'The copilot returned an empty stream.');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatch = (block: string) => {
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length === 0) return;
    let payload: unknown;
    try {
      payload = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }
    if (!payload || typeof payload !== 'object') return;
    const event = payload as CopilotStreamEvent;
    if (event.type === eventName || eventName === 'message') onEvent(event);
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    buffer = buffer.replace(/\r\n/g, '\n');
    let boundary = buffer.indexOf('\n\n');
    while (boundary >= 0) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      if (block.trim()) dispatch(block);
      boundary = buffer.indexOf('\n\n');
    }
  }

  if (buffer.trim()) dispatch(buffer);
}
