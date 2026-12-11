import { Schema, model, type InferSchemaType } from 'mongoose';

export const AI_PROVIDERS = ['openai', 'cerebras', 'gemini', 'ollama', 'mock'] as const;
export type StoredAiProvider = (typeof AI_PROVIDERS)[number];

const aiConfigSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'ai' },
    provider: { type: String, enum: AI_PROVIDERS, required: true },
    model: { type: String, required: true },
    baseUrl: { type: String, default: '' },
    // AES-256-GCM payload from lib/secrets.ts. Never serialised to clients.
    apiKeyEncrypted: { type: String, default: '' },
  },
  { timestamps: true, versionKey: false },
);

export type AiConfigDoc = InferSchemaType<typeof aiConfigSchema>;
export const AiConfigModel = model('AiConfig', aiConfigSchema);
