import { Schema, model, type InferSchemaType } from 'mongoose';

const settingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'workspace' },
    profile: {
      name: { type: String, required: true },
      email: { type: String, required: true },
      role: { type: String, required: true },
      phone: { type: String, required: true },
    },
    business: {
      name: { type: String, required: true },
      email: { type: String, required: true },
      phone: { type: String, required: true },
      website: { type: String, required: true },
      address: { type: String, required: true },
      industry: { type: String, required: true },
    },
    defaultCity: { type: String, required: true, default: 'Nairobi' },
    scoring: {
      rating: { type: Number, required: true, default: 25 },
      reviews: { type: Number, required: true, default: 20 },
      contact: { type: Number, required: true, default: 20 },
      category: { type: Number, required: true, default: 15 },
      completeness: { type: Number, required: true, default: 20 },
    },
    export: {
      includeNotes: { type: Boolean, default: true },
      includeActivities: { type: Boolean, default: false },
    },
  },
  { timestamps: true, versionKey: false },
);

export type SettingsDoc = InferSchemaType<typeof settingsSchema>;
export const SettingsModel = model('Settings', settingsSchema);
