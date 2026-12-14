import { Schema, model, type InferSchemaType } from 'mongoose';

const noteSchema = new Schema(
  {
    id: { type: String, required: true },
    body: { type: String, required: true },
    createdAt: { type: String, required: true },
    author: { type: String, required: true },
  },
  { _id: false, versionKey: false },
);

const activitySchema = new Schema(
  {
    id: { type: String, required: true },
    type: {
      type: String,
      enum: ['created', 'status', 'note', 'contacted', 'export', 'updated'],
      required: true,
    },
    message: { type: String, required: true },
    createdAt: { type: String, required: true },
    actor: { type: String, required: true },
  },
  { _id: false, versionKey: false },
);

export const LEAD_STATUSES = [
  'New',
  'Contacted',
  'Interested',
  'Follow-up',
  'Converted',
  'Rejected',
] as const;

export const LEAD_SOURCES = [
  'Google Places (Demo)',
  'Google Places',
  'SerpAPI',
  'Referral',
  'Field Visit',
  'Website',
  'Walk-in',
  'Manual',
] as const;

export const RESTAURANT_CATEGORIES = [
  'Kenyan',
  'Swahili',
  'Seafood',
  'Steakhouse',
  'Cafe',
  'Asian Fusion',
  'Middle Eastern',
  'Continental',
  'Grill',
  'Bar & Grill',
  'Bistro',
  'Pizzeria',
  'Fast Food',
  'Lounge',
  'Farm-to-table',
  'Family',
] as const;

export const CITIES = ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Eldoret'] as const;

const sourceSchema = new Schema(
  {
    title: { type: String, required: true },
    url: { type: String, required: true },
    kind: { type: String, enum: ['website', 'google-places', 'web-search'], required: true },
    fetchedAt: { type: String, required: true },
  },
  { _id: false, versionKey: false },
);

const webHighlightSchema = new Schema(
  {
    title: { type: String, required: true },
    url: { type: String, required: true },
    text: { type: String, required: true },
  },
  { _id: false, versionKey: false },
);

const researchSchema = new Schema(
  {
    summary: { type: String, required: true },
    highlights: { type: [String], default: [] },
    menuHighlights: { type: [String], default: [] },
    reviewHighlights: { type: [String], default: [] },
    hours: { type: [String], default: [] },
    priceRange: { type: String },
    phone: { type: String },
    website: { type: String },
    bookingUrl: { type: String },
    socialLinks: { type: [String], default: [] },
    sources: { type: [sourceSchema], default: [] },
    webHighlights: { type: [webHighlightSchema], default: [] },
    fetchedAt: { type: String, required: true },
    placeId: { type: String },
    warnings: { type: [String], default: [] },
  },
  { _id: false, versionKey: false },
);

const leadSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    restaurantId: { type: String, index: true },
    name: { type: String, required: true, index: true },
    category: { type: String, enum: RESTAURANT_CATEGORIES, required: true },
    phone: { type: String },
    email: { type: String },
    website: { type: String },
    address: { type: String, required: true },
    city: { type: String, enum: CITIES, required: true, index: true },
    area: { type: String },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    rating: { type: Number, required: true },
    reviewCount: { type: Number, required: true },
    score: { type: Number, required: true, min: 0, max: 100 },
    status: { type: String, enum: LEAD_STATUSES, required: true, index: true },
    discoveredAt: { type: String, required: true },
    lastContactedAt: { type: String },
    nextFollowUpAt: { type: String, index: true },
    archivedAt: { type: String },
    notes: { type: [noteSchema], default: [] },
    activities: { type: [activitySchema], default: [] },
    source: { type: String, enum: LEAD_SOURCES, required: true },
    research: { type: researchSchema },
  },
  { timestamps: true, versionKey: false },
);

leadSchema.index({ name: 'text', address: 'text', area: 'text' });

export type LeadDoc = InferSchemaType<typeof leadSchema>;
export const LeadModel = model('Lead', leadSchema);
