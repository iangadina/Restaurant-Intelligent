import type { AppSettings } from '@/types';
import { DEFAULT_SCORING_WEIGHTS } from '@/services/leadScoringService';

export const defaultSettings: AppSettings = {
  profile: {
    name: 'Amina Wanjiru',
    email: 'amina.wanjiru@example.com',
    role: 'Owner',
    phone: '+254 700 200 001',
  },
  business: {
    name: 'Savanna POS',
    email: 'sales@savannapos.example.com',
    phone: '+254 700 200 010',
    website: 'https://savannapos.example.com',
    address: 'Westlands Business Park, Nairobi',
    industry: 'Restaurant technology & POS',
  },
  defaultCity: 'Nairobi',
  scoring: DEFAULT_SCORING_WEIGHTS,
  export: {
    includeNotes: true,
    includeActivities: false,
  },
};
