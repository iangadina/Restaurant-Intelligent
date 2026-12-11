import {
  AI_PRESETS,
  config,
  envApiKeyForProvider,
  type AiProviderName,
} from '../../config/env';
import { AiConfigModel } from '../../models/AiConfig';
import { decryptSecret, encryptSecret, maskSecret } from '../../lib/secrets';

export type AiConfigSource = 'workspace' | 'env' | 'none';

export interface AiRuntimeConfig {
  provider: AiProviderName;
  model: string;
  baseUrl: string;
  apiKey: string;
  configured: boolean;
  source: AiConfigSource;
}

export interface AiPublicConfig {
  provider: AiProviderName;
  model: string;
  baseUrl: string;
  configured: boolean;
  source: AiConfigSource;
  hasApiKey: boolean;
  apiKeyHint: string;
  requiresKey: boolean;
  updatedAt: string | null;
}

function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

export async function getAiConfig(): Promise<AiRuntimeConfig> {
  const doc = await AiConfigModel.findOne({ key: 'ai' }).lean();
  if (doc) {
    const provider = doc.provider as Exclude<AiProviderName, 'none'>;
    const preset = AI_PRESETS[provider];
    const storedKey = doc.apiKeyEncrypted ? decryptSecret(doc.apiKeyEncrypted) : null;
    const apiKey = (storedKey ?? envApiKeyForProvider(provider)).trim();
    return {
      provider,
      model: (doc.model || preset.model).trim(),
      baseUrl: stripTrailingSlash((doc.baseUrl || preset.baseUrl).trim()),
      apiKey,
      configured: provider === 'mock' || !preset.requiresKey || Boolean(apiKey),
      source: 'workspace',
    };
  }

  if (config.ai.provider === 'none') {
    return {
      provider: 'none',
      model: '',
      baseUrl: '',
      apiKey: '',
      configured: false,
      source: 'none',
    };
  }

  return {
    provider: config.ai.provider,
    model: config.ai.model,
    baseUrl: stripTrailingSlash(config.ai.baseUrl),
    apiKey: config.ai.apiKey,
    configured: config.ai.enabled,
    source: 'env',
  };
}

export async function getPublicAiConfig(): Promise<AiPublicConfig> {
  const runtime = await getAiConfig();
  const doc = await AiConfigModel.findOne({ key: 'ai' }).lean();
  const requiresKey =
    runtime.provider === 'none' ? true : AI_PRESETS[runtime.provider].requiresKey;

  return {
    provider: runtime.provider,
    model: runtime.model,
    baseUrl: runtime.baseUrl,
    configured: runtime.configured,
    source: runtime.source,
    hasApiKey: Boolean(runtime.apiKey),
    apiKeyHint: maskSecret(runtime.apiKey),
    requiresKey,
    updatedAt: doc ? (doc.updatedAt as Date).toISOString() : null,
  };
}

export interface SaveAiConfigInput {
  provider: Exclude<AiProviderName, 'none'>;
  model: string;
  baseUrl?: string;
  /** undefined keeps the stored key, null or '' clears it. */
  apiKey?: string | null;
}

export async function saveAiConfig(input: SaveAiConfigInput): Promise<AiPublicConfig> {
  const preset = AI_PRESETS[input.provider];
  const update: Record<string, unknown> = {
    provider: input.provider,
    model: input.model.trim() || preset.model,
    baseUrl: stripTrailingSlash((input.baseUrl ?? '').trim() || preset.baseUrl),
  };

  if (input.apiKey !== undefined) {
    const trimmed = (input.apiKey ?? '').trim();
    update.apiKeyEncrypted = trimmed ? encryptSecret(trimmed) : '';
  }

  await AiConfigModel.findOneAndUpdate(
    { key: 'ai' },
    { $set: update },
    { upsert: true, returnDocument: 'after' },
  );

  return getPublicAiConfig();
}
