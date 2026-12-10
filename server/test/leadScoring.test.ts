import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCORING_WEIGHTS,
  scoreLead,
  scoreTier,
  type ScoringInput,
} from '../src/services/leadScoring';
import type { ScoringWeights } from '../src/types';

const completeLead: ScoringInput = {
  rating: 4.8,
  reviewCount: 420,
  phone: '+254 700 123 456',
  email: 'owner@example.com',
  website: 'https://venue.example.com',
  address: '12 Riverside Drive, Westlands, Nairobi',
  city: 'Nairobi',
  lat: -1.26,
  lng: 36.8,
  category: 'Kenyan',
};

describe('lead scoring engine', () => {
  it('ships default weights that total 100', () => {
    const total = Object.values(DEFAULT_SCORING_WEIGHTS).reduce((sum, value) => sum + value, 0);
    expect(total).toBe(100);
  });

  it('keeps scores within 0–100 and returns a complete breakdown', () => {
    const result = scoreLead(completeLead, DEFAULT_SCORING_WEIGHTS);

    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
    expect(Object.keys(result.breakdown)).toEqual([
      'rating',
      'reviews',
      'contact',
      'category',
      'completeness',
    ]);

    const breakdownTotal = Object.values(result.breakdown).reduce((sum, value) => sum + value, 0);
    expect(Math.round(breakdownTotal)).toBe(result.score);
  });

  it('rewards contactable, complete leads over sparse ones', () => {
    const sparse: ScoringInput = {
      rating: 4.8,
      reviewCount: 420,
      address: '12 Riverside Drive, Westlands, Nairobi',
      city: 'Nairobi',
      lat: -1.26,
      lng: 36.8,
      category: 'Kenyan',
    };

    const full = scoreLead(completeLead, DEFAULT_SCORING_WEIGHTS);
    const bare = scoreLead(sparse, DEFAULT_SCORING_WEIGHTS);

    expect(full.score).toBeGreaterThan(bare.score);
    expect(full.breakdown.contact).toBeGreaterThan(bare.breakdown.contact);
    expect(full.breakdown.completeness).toBeGreaterThan(bare.breakdown.completeness);
  });

  it('scores stronger ratings and review volumes higher', () => {
    const strong = scoreLead(completeLead, DEFAULT_SCORING_WEIGHTS);
    const weak = scoreLead(
      { ...completeLead, rating: 2.5, reviewCount: 8 },
      DEFAULT_SCORING_WEIGHTS,
    );

    expect(strong.score).toBeGreaterThan(weak.score);
    expect(strong.breakdown.rating).toBeGreaterThan(weak.breakdown.rating);
    expect(strong.breakdown.reviews).toBeGreaterThan(weak.breakdown.reviews);
  });

  it('respects category fit order', () => {
    const kenyan = scoreLead({ ...completeLead, category: 'Kenyan' }, DEFAULT_SCORING_WEIGHTS);
    const cafe = scoreLead({ ...completeLead, category: 'Cafe' }, DEFAULT_SCORING_WEIGHTS);
    const family = scoreLead({ ...completeLead, category: 'Family' }, DEFAULT_SCORING_WEIGHTS);

    expect(kenyan.breakdown.category).toBeGreaterThan(cafe.breakdown.category);
    expect(cafe.breakdown.category).toBeGreaterThan(family.breakdown.category);
  });

  it('scales each factor by its configured weight', () => {
    const ratingOnly: ScoringWeights = {
      rating: 100,
      reviews: 0,
      contact: 0,
      category: 0,
      completeness: 0,
    };
    const result = scoreLead({ ...completeLead, rating: 5 }, ratingOnly);

    expect(result.breakdown.rating).toBe(100);
    expect(result.score).toBe(100);
  });

  it('maps score tiers at the documented thresholds', () => {
    expect(scoreTier(80)).toBe('High Potential');
    expect(scoreTier(79)).toBe('Medium Potential');
    expect(scoreTier(60)).toBe('Medium Potential');
    expect(scoreTier(59)).toBe('Low Potential');
  });

  it('clamps invalid numeric input instead of producing NaN', () => {
    const result = scoreLead(
      { ...completeLead, rating: Number.NaN, reviewCount: -50 },
      DEFAULT_SCORING_WEIGHTS,
    );

    expect(Number.isFinite(result.score)).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(0);
  });
});
