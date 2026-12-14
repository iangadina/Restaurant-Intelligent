import { Schema, model, type InferSchemaType } from 'mongoose';

const restaurantSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, index: true },
    category: { type: String, required: true, index: true },
    city: { type: String, required: true, index: true },
    area: { type: String, required: true },
    address: { type: String, required: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    rating: { type: Number, required: true },
    reviewCount: { type: Number, required: true },
    phone: { type: String },
    email: { type: String },
    website: { type: String },
    priceLevel: { type: Number, enum: [1, 2, 3, 4], required: true },
    discoveredAt: { type: String, required: true },
    source: { type: String, enum: ['demo', 'google', 'serpapi'], required: true, default: 'demo' },
    isDemo: { type: Boolean, default: true },
    description: { type: String },
    placeId: { type: String, index: true },
    discoveryArea: { type: String },
    brand: { type: String, index: true },
    chain: { type: Boolean, default: false, index: true },
    plusCode: { type: String },
    lastSeenAt: { type: String },
    seenCount: { type: Number, default: 0 },
  },
  { timestamps: true, versionKey: false },
);

restaurantSchema.index({ name: 'text', area: 'text', address: 'text', description: 'text' });

export type RestaurantDoc = InferSchemaType<typeof restaurantSchema>;
export const RestaurantModel = model('Restaurant', restaurantSchema);
