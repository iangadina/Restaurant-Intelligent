import type { VenueResearch } from '@/types';
import { apiRequest } from '@/services/api';

export interface ResearchRequest {
  leadId?: string;
  name?: string;
  city?: string;
  website?: string;
  force?: boolean;
}

export interface ResearchResponse {
  research: VenueResearch;
  configured: {
    googlePlaces: boolean;
  };
}

/** Fetches public-web facts without saving them to the lead. */
export function researchVenue(input: ResearchRequest): Promise<ResearchResponse> {
  return apiRequest<ResearchResponse>('/api/research/venue', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
