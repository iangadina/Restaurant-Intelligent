import type { RestaurantCategory, ScoreBreakdown, ScoreResult, ScoringWeights } from '@/types';
import { clamp } from '@/lib/utils';

export interface ScoringInput {
  rating: number;
  reviewCount: number;
  phone?: string;
  email?: string;
  website?: string;
  address?: string;
  city?: string;
  lat?: number;
  lng?: number;
  category?: RestaurantCategory | string;
}

export interface LeadScoringEngine {
  id: string;
  label: string;
  description: string;
  score(input: ScoringInput, weights: ScoringWeights): ScoreResult;
}

/**
 * Category fit for a restaurant POS product. Higher weight means the segment
 * typically has more tills, higher ticket volume and faster decision-making.
 */
const CATEGORY_FIT: Record<string, number> = {
  Kenyan: 0.95,
  Grill: 0.95,
  'Bar & Grill': 0.92,
  Seafood: 0.9,
  Steakhouse: 0.88,
  Bistro: 0.85,
  Continental: 0.84,
  Swahili: 0.82,
  Pizzeria: 0.8,
  'Fast Food': 0.78,
  Cafe: 0.74,
  Lounge: 0.72,
  'Asian Fusion': 0.7,
  'Middle Eastern': 0.68,
  'Farm-to-table': 0.66,
  Family: 0.64,
};

function categoryFit(category?: string): number {
  if (!category) return 0.4;
  return CATEGORY_FIT[category] ?? 0.6;
}

/**
 * Deterministic, explainable lead scoring. Every factor returns points within
 * the weight configured in Settings so the total is always 0–100.
 */
export const heuristicScoringEngine: LeadScoringEngine = {
  id: 'heuristic-v1',
  label: 'Heuristic scoring',
  description: 'Rule-based model using rating, reviews, contactability, category and data completeness.',
  score(input: ScoringInput, weights: ScoringWeights): ScoreResult {
    const safeRating = clamp(Number.isFinite(input.rating) ? input.rating : 0, 0, 5);
    const safeReviews = Math.max(0, input.reviewCount || 0);

    // Rating: a 4.6+ venue earns full marks.
    const ratingPoints = (safeRating / 5) * weights.rating;

    // Reviews: logarithmic so 50 → 500 reviews matters most.
    const reviewSignal = Math.log10(safeReviews + 1) / Math.log10(501);
    const reviewPoints = clamp(reviewSignal, 0, 1) * weights.reviews;

    // Contactability: phone is most useful, then website, then email.
    const contactChecks = [
      { present: Boolean(input.phone), weight: 0.5 },
      { present: Boolean(input.website), weight: 0.3 },
      { present: Boolean(input.email), weight: 0.2 },
    ];
    const contactRatio = contactChecks.reduce(
      (sum, check) => sum + (check.present ? check.weight : 0),
      0,
    );
    const contactPoints = contactRatio * weights.contact;

    // Category fit.
    const categoryPoints = categoryFit(input.category) * weights.category;

    // Completeness: address, city, coordinates, phone, website, email.
    const completenessChecks = [
      Boolean(input.address && input.address.trim().length > 4),
      Boolean(input.city),
      Number.isFinite(input.lat) && Number.isFinite(input.lng) && (input.lat !== 0 || input.lng !== 0),
      Boolean(input.phone),
      Boolean(input.website),
      Boolean(input.email),
    ];
    const completenessRatio = completenessChecks.filter(Boolean).length / completenessChecks.length;
    const completenessPoints = completenessRatio * weights.completeness;

    const breakdown: ScoreBreakdown = {
      rating: Math.round(ratingPoints * 10) / 10,
      reviews: Math.round(reviewPoints * 10) / 10,
      contact: Math.round(contactPoints * 10) / 10,
      category: Math.round(categoryPoints * 10) / 10,
      completeness: Math.round(completenessPoints * 10) / 10,
    };

    const total = Object.values(breakdown).reduce((sum, value) => sum + value, 0);
    const score = clamp(Math.round(total), 0, 100);

    return {
      score,
      tier: score >= 80 ? 'High Potential' : score >= 60 ? 'Medium Potential' : 'Low Potential',
      breakdown,
    };
  },
};

/**
 * Extension point for a future AI scoring service. Swap this engine in
 * `services/leadScoringService.ts` or provide it to the context provider.
 */
export interface AsyncLeadScoringEngine {
  id: string;
  label: string;
  score(input: ScoringInput, weights: ScoringWeights): Promise<ScoreResult>;
}

export const activeScoringEngine: LeadScoringEngine = heuristicScoringEngine;

export function scoreLead(input: ScoringInput, weights: ScoringWeights): ScoreResult {
  return activeScoringEngine.score(input, weights);
}

export function scoreTier(score: number): ScoreResult['tier'] {
  if (score >= 80) return 'High Potential';
  if (score >= 60) return 'Medium Potential';
  return 'Low Potential';
}

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  rating: 25,
  reviews: 20,
  contact: 20,
  category: 15,
  completeness: 20,
};
