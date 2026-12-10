import type { LeadActivity, LeadStatus, ScoringWeights } from '../types';
import { LEAD_STATUSES, LEAD_SOURCES, RESTAURANT_CATEGORIES, CITIES } from '../models/Lead';
import { scoreLead } from './leadScoring';
import { uid } from '../lib/utils';

export { LEAD_STATUSES, LEAD_SOURCES, RESTAURANT_CATEGORIES, CITIES };

export function makeActivity(
  type: LeadActivity['type'],
  message: string,
  actor: string,
): LeadActivity {
  return {
    id: uid('act'),
    type,
    message,
    createdAt: new Date().toISOString(),
    actor,
  };
}

export function scoreForLead(input: {
  rating: number;
  reviewCount: number;
  phone?: string;
  email?: string;
  website?: string;
  address?: string;
  city?: string;
  area?: string;
  lat?: number;
  lng?: number;
  category?: string;
}, weights: ScoringWeights): number {
  return scoreLead(input, weights).score;
}

export function isLeadStatus(value: unknown): value is LeadStatus {
  return typeof value === 'string' && (LEAD_STATUSES as readonly string[]).includes(value);
}

export const TEAM_ROLES = [
  'Sales Lead',
  'Account Executive',
  'Field Sales',
  'Business Development',
] as const;
