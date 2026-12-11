import { Router } from 'express';
import { AI_PRESETS, config } from '../config/env';
import { badRequest } from '../lib/errors';
import { asyncHandler } from '../lib/validate';
import { getAiConfig, getPublicAiConfig, saveAiConfig } from '../services/ai/config';
import { cancelPendingAction, takePendingAction } from '../services/ai/pending';
import { createAiProvider } from '../services/ai/provider';
import { executePendingAction } from '../services/ai/actions';
import { runCopilot, type CopilotHistoryTurn } from '../services/ai/loop';

export const aiRouter = Router();

const MODEL_SUGGESTIONS: Record<string, string[]> = {
  cerebras: ['qwen-3.8-27b', 'gpt-oss-120b', 'gemma-4-31b', 'zai-glm-5.3-flash', 'kimi-k3'],
  openai: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o', 'gpt-4.1'],
  gemini: ['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-pro'],
  ollama: ['llama3.1', 'qwen2.5', 'mistral', 'phi3'],
  mock: ['mock-copilot'],
};

const PROVIDER_LABELS: Record<string, string> = {
  cerebras: 'Cerebras',
  openai: 'OpenAI',
  gemini: 'Google Gemini',
  ollama: 'Ollama (local)',
  mock: 'Demo (no key)',
};

const PROVIDERS = Object.entries(AI_PRESETS).map(([id, preset]) => ({
  id,
  label: PROVIDER_LABELS[id] ?? id,
  requiresKey: preset.requiresKey,
  defaultModel: preset.model,
  defaultBaseUrl: preset.baseUrl,
  models: MODEL_SUGGESTIONS[id] ?? [],
}));

aiRouter.get(
  '/config',
  asyncHandler(async (_req, res) => {
    res.json({
      config: await getPublicAiConfig(),
      providers: PROVIDERS,
      limits: {
        maxIterations: config.ai.maxIterations,
        maxOutputTokens: config.ai.maxOutputTokens,
      },
    });
  }),
);

aiRouter.put(
  '/config',
  asyncHandler(async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const provider = String(body.provider ?? '').trim();
    if (!(provider in AI_PRESETS)) {
      throw badRequest(
        `provider must be one of: ${Object.keys(AI_PRESETS).join(', ')}.`,
      );
    }
    const model = typeof body.model === 'string' ? body.model.trim() : '';
    if (model.length > 120) throw badRequest('model must be 120 characters or fewer.');

    const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : '';
    if (baseUrl.length > 300) throw badRequest('baseUrl must be 300 characters or fewer.');
    if (baseUrl && !/^https?:\/\//i.test(baseUrl)) {
      throw badRequest('baseUrl must start with http:// or https://.');
    }

    let apiKey: string | null | undefined;
    if (body.clearApiKey === true) {
      apiKey = null;
    } else if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
      if (body.apiKey.trim().length > 400) throw badRequest('apiKey is too long.');
      apiKey = body.apiKey.trim();
    }

    const saved = await saveAiConfig({
      provider: provider as keyof typeof AI_PRESETS,
      model,
      baseUrl,
      apiKey,
    });

    res.json({ config: saved, providers: PROVIDERS });
  }),
);

aiRouter.post(
  '/test',
  asyncHandler(async (_req, res) => {
    const runtime = await getAiConfig();
    if (!runtime.configured || runtime.provider === 'none') {
      res.status(400).json({
        ok: false,
        error: 'The copilot is not configured yet. Choose a provider and add an API key.',
      });
      return;
    }

    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    let reply = '';

    try {
      const provider = createAiProvider({
        provider: runtime.provider,
        baseUrl: runtime.baseUrl,
        apiKey: runtime.apiKey,
        model: runtime.model,
      });
      for await (const event of provider.stream(
        [{ role: 'user', content: 'Reply with the single word: ready' }],
        [],
        controller.signal,
      )) {
        if (event.type === 'text') reply += event.text;
        if (reply.length > 120) break;
      }
      res.json({
        ok: true,
        provider: runtime.provider,
        model: runtime.model,
        latencyMs: Date.now() - started,
        reply: reply.trim().slice(0, 120),
      });
    } catch (error) {
      const message =
        error instanceof Error && error.name !== 'AbortError'
          ? error.message
          : 'The provider did not respond within 20 seconds.';
      res.json({ ok: false, error: message, provider: runtime.provider, model: runtime.model });
    } finally {
      clearTimeout(timer);
    }
  }),
);

function parseHistory(value: unknown): CopilotHistoryTurn[] {
  if (!Array.isArray(value)) throw badRequest('messages must be an array.');

  const turns: CopilotHistoryTurn[] = [];
  for (const raw of value.slice(-config.ai.contextMessages)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as { role?: unknown; content?: unknown };
    if (item.role !== 'user' && item.role !== 'assistant') continue;
    if (typeof item.content !== 'string' || !item.content.trim()) continue;
    turns.push({ role: item.role, content: item.content.trim().slice(0, 4000) });
  }

  if (turns.length === 0) throw badRequest('Send at least one message.');
  if (turns[turns.length - 1].role !== 'user') {
    throw badRequest('The last message must come from the user.');
  }
  return turns;
}

aiRouter.post(
  '/chat',
  asyncHandler(async (req, res) => {
    const runtime = await getAiConfig();
    if (!runtime.configured || runtime.provider === 'none') {
      res.status(503).json({
        error: 'The copilot is not configured. Add a provider and API key in Settings.',
        configured: false,
      });
      return;
    }

    const history = parseHistory((req.body as { messages?: unknown } | undefined)?.messages);

    const provider = createAiProvider({
      provider: runtime.provider,
      baseUrl: runtime.baseUrl,
      apiKey: runtime.apiKey,
      model: runtime.model,
    });

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const controller = new AbortController();
    const onClose = () => controller.abort();
    req.on('close', onClose);

    const send = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      for await (const event of runCopilot({
        history,
        provider,
        signal: controller.signal,
      })) {
        send(event.type, event);
        if (event.type === 'done') break;
      }
    } catch (error) {
      console.error('[ai] chat failed:', error instanceof Error ? error.message : error);
      send('error', { type: 'error', message: 'The copilot stopped unexpectedly. Try again.' });
      send('done', { type: 'done' });
    } finally {
      req.off('close', onClose);
      if (!res.writableEnded) res.end();
    }
  }),
);

aiRouter.post(
  '/actions/:id/confirm',
  asyncHandler(async (req, res) => {
    const action = takePendingAction(req.params.id);
    if (!action) {
      res.status(404).json({
        error: 'That action expired or was already handled. Ask the copilot to prepare it again.',
      });
      return;
    }

    try {
      const result = await executePendingAction(action);
      res.json(result);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'The action could not be applied.',
      });
    }
  }),
);

aiRouter.post(
  '/actions/:id/cancel',
  asyncHandler(async (req, res) => {
    const cancelled = cancelPendingAction(req.params.id);
    if (!cancelled) {
      res.status(404).json({ error: 'That action is no longer pending.' });
      return;
    }
    res.json({ cancelled: true });
  }),
);
