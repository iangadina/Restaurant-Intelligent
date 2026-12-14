export const LEAD_STATUSES = [
  'New',
  'Contacted',
  'Interested',
  'Follow-up',
  'Converted',
  'Rejected',
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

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

export type LeadSource = (typeof LEAD_SOURCES)[number];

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

export type RestaurantCategory = (typeof RESTAURANT_CATEGORIES)[number];

export const CITIES = ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Eldoret'] as const;
export type City = (typeof CITIES)[number];

export interface Restaurant {
  id: string;
  name: string;
  category: RestaurantCategory;
  city: City;
  area: string;
  address: string;
  lat: number;
  lng: number;
  rating: number;
  reviewCount: number;
  phone?: string;
  email?: string;
  website?: string;
  priceLevel: 1 | 2 | 3 | 4;
  discoveredAt: string;
  source: 'demo' | 'google' | 'serpapi';
  isDemo: boolean;
  description?: string;
  /** Google Places place id for live venues. */
  placeId?: string;
  /** Neighbourhood or scope of the discovery query that found this venue. */
  discoveryArea?: string;
  /** Canonical chain/brand name when the venue belongs to a known group. */
  brand?: string;
  /** True when the venue is one branch of a known chain. */
  chain?: boolean;
  /** Plus code supplied by the provider, split out of `address` for display. */
  plusCode?: string;
  /** Last time a live discovery search returned this venue. */
  lastSeenAt?: string;
  /** How many live searches have returned this venue. */
  seenCount?: number;
}

export interface ResearchSource {
  title: string;
  url: string;
  kind: 'website' | 'google-places' | 'web-search';
  fetchedAt: string;
}

export interface ResearchWebHighlight {
  title: string;
  url: string;
  text: string;
}

/** Public-web facts saved to a lead after the owner reviews them. */
export interface VenueResearch {
  summary: string;
  highlights: string[];
  menuHighlights: string[];
  reviewHighlights: string[];
  hours: string[];
  priceRange?: string;
  phone?: string;
  website?: string;
  bookingUrl?: string;
  socialLinks: string[];
  sources: ResearchSource[];
  webHighlights: ResearchWebHighlight[];
  fetchedAt: string;
  placeId?: string;
  warnings: string[];
}

export type ActivityType = 'created' | 'status' | 'note' | 'contacted' | 'export' | 'updated';

export interface LeadNote {
  id: string;
  body: string;
  createdAt: string;
  author: string;
}

export interface LeadActivity {
  id: string;
  type: ActivityType;
  message: string;
  createdAt: string;
  actor: string;
}

export interface Lead {
  id: string;
  restaurantId?: string;
  name: string;
  category: RestaurantCategory;
  phone?: string;
  email?: string;
  website?: string;
  address: string;
  city: City;
  area?: string;
  lat: number;
  lng: number;
  rating: number;
  reviewCount: number;
  score: number;
  status: LeadStatus;
  discoveredAt: string;
  lastContactedAt?: string;
  /** Owner-set date for the next follow-up. */
  nextFollowUpAt?: string;
  /** Archived leads stay in the workspace but are hidden from the default list. */
  archivedAt?: string;
  notes: LeadNote[];
  activities: LeadActivity[];
  source: LeadSource;
  /** Reviewed public-web facts; optional legacy records may not have it. */
  research?: VenueResearch;
  /** Server-side version stamp used for optimistic concurrency. */
  updatedAt?: string;
}

export interface ScoringWeights {
  rating: number;
  reviews: number;
  contact: number;
  category: number;
  completeness: number;
}

export interface UserProfile {
  name: string;
  email: string;
  role: string;
  phone: string;
}

export interface BusinessProfile {
  name: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  industry: string;
}

export interface AppSettings {
  profile: UserProfile;
  business: BusinessProfile;
  defaultCity: City;
  scoring: ScoringWeights;
  export: {
    includeNotes: boolean;
    includeActivities: boolean;
  };
}

export interface AppData {
  restaurants: Restaurant[];
  leads: Lead[];
  settings: AppSettings;
}

export interface DiscoveryFilters {
  query?: string;
  city?: City | 'All';
  category?: RestaurantCategory | 'All';
  minRating?: number;
  hasPhone?: boolean;
  hasWebsite?: boolean;
  /** Only venues with no website, used by the discovery filter. */
  missingWebsite?: boolean;
  hasEmail?: boolean;
  /** Only venues with no email, used by the discovery filter. */
  missingEmail?: boolean;
  /** Minimum number of reviews, used to hide low-signal venues. */
  minReviews?: number;
  /** Only venues with at least one of phone, website or email. */
  hasContact?: boolean;
  /** Hide branches belonging to known chains. */
  hideChains?: boolean;
  /** Ask the API to check SerpAPI instead of reading stored venues. */
  refresh?: boolean;
}

export interface DiscoveryResult {
  restaurants: Restaurant[];
  meta: {
    provider: 'mock' | 'google' | 'serpapi';
    query: string;
    city: string;
    durationMs: number;
    isDemo: boolean;
    /** True when results came from stored venues instead of a live request. */
    stored?: boolean;
    newCount?: number;
    existingCount?: number;
    checkedAt?: string;
    note: string;
  };
}

export interface DiscoverySweep {
  id: string;
  city: City;
  status: 'running' | 'done' | 'error';
  totalSteps: number;
  completedSteps: number;
  current: string;
  searches: number;
  uniqueVenues: number;
  areasCovered: number;
  categoriesChecked: number;
  brandsChecked: number;
  newCount?: number;
  existingCount?: number;
  checkedAt?: string;
  startedAt: string;
  finishedAt?: string;
  warnings: string[];
  error?: string;
}

export interface LeadFormValues {
  name: string;
  category: RestaurantCategory;
  phone: string;
  email: string;
  website: string;
  address: string;
  city: City;
  area: string;
  lat: string;
  lng: string;
  rating: string;
  reviewCount: string;
  status: LeadStatus;
  source: LeadSource;
  note: string;
}

export interface LeadInput {
  name: string;
  category: RestaurantCategory;
  phone?: string;
  email?: string;
  website?: string;
  address: string;
  city: City;
  area?: string;
  lat: number;
  lng: number;
  rating: number;
  reviewCount: number;
  status: LeadStatus;
  source: LeadSource;
  restaurantId?: string;
  initialNote?: string;
}

export interface ScoreBreakdown {
  rating: number;
  reviews: number;
  contact: number;
  category: number;
  completeness: number;
}

export interface ScoreResult {
  score: number;
  tier: 'High Potential' | 'Medium Potential' | 'Low Potential';
  breakdown: ScoreBreakdown;
}
