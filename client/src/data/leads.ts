import type { Lead, LeadActivity, LeadNote, LeadSource, LeadStatus } from '@/types';
import { daysAgo, uid } from '@/lib/utils';
import { sampleRestaurants } from '@/data/restaurants';
import { defaultSettings } from '@/data/settings';
import { scoreLead } from '@/services/leadScoringService';
import { DEFAULT_SCORING_WEIGHTS } from '@/services/leadScoringService';

interface LeadSeed {
  restaurant: string;
  status: LeadStatus;
  source: LeadSource;
  discoveredDaysAgo: number;
  lastContactedDaysAgo?: number;
  notes?: Array<{ body: string; daysAgo: number }>;
}

const seed: LeadSeed[] = [
  {
    restaurant: 'The Copper Skillet',
    status: 'Interested',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 186,
    lastContactedDaysAgo: 1,
    notes: [
      { body: 'Owner is evaluating two POS providers. Wants table-side ordering and M-Pesa reconciliation.', daysAgo: 12 },
      { body: 'Demo scheduled for Thursday at 3pm. Bring the lunch-rush reporting dashboard.', daysAgo: 1 },
    ],
  },
  {
    restaurant: "Mama Ngina's Kitchen",
    status: 'Converted',
    source: 'Referral',
    discoveredDaysAgo: 172,
    lastContactedDaysAgo: 6,
    notes: [
      { body: 'Signed a 12-month plan for two terminals. Onboarding call completed with the manager.', daysAgo: 6 },
    ],
  },
  {
    restaurant: 'Ember & Oak',
    status: 'Follow-up',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 158,
    lastContactedDaysAgo: 3,
    notes: [
      { body: 'GM likes the inventory module. Waiting on group finance approval before proceeding.', daysAgo: 3 },
    ],
  },
  {
    restaurant: 'Nyama House Grill',
    status: 'New',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 149,
  },
  {
    restaurant: 'Sahara Dhow',
    status: 'Contacted',
    source: 'Field Visit',
    discoveredDaysAgo: 141,
    lastContactedDaysAgo: 9,
    notes: [{ body: 'Spoke with the floor manager. Owner is away until next week; follow up then.', daysAgo: 9 }],
  },
  {
    restaurant: 'The Garden Table',
    status: 'Interested',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 133,
    lastContactedDaysAgo: 2,
    notes: [
      { body: 'Chef-owner wants stock control for the seasonal menu. Sent pricing for the growth plan.', daysAgo: 2 },
    ],
  },
  {
    restaurant: 'Bistro Mzuri',
    status: 'New',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 127,
  },
  {
    restaurant: 'Wok & Wander',
    status: 'Rejected',
    source: 'Website',
    discoveredDaysAgo: 118,
    lastContactedDaysAgo: 22,
    notes: [{ body: 'Uses a competing system bundled with their franchise agreement. Revisit at renewal in 9 months.', daysAgo: 22 }],
  },
  {
    restaurant: 'Chapati & Co.',
    status: 'Contacted',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 109,
    lastContactedDaysAgo: 7,
    notes: [{ body: 'Interested in a low-cost terminal for the counter. Needs a Swahili receipt template.', daysAgo: 7 }],
  },
  {
    restaurant: 'The Daily Grind',
    status: 'Converted',
    source: 'Referral',
    discoveredDaysAgo: 101,
    lastContactedDaysAgo: 4,
    notes: [{ body: 'Closed after a successful two-week trial. Two terminals plus the loyalty add-on.', daysAgo: 4 }],
  },
  {
    restaurant: 'Coral Court',
    status: 'Interested',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 94,
    lastContactedDaysAgo: 5,
    notes: [{ body: 'Finance lead asked for a formal quote covering three terminals and stock management.', daysAgo: 5 }],
  },
  {
    restaurant: 'Zilizopendwa Lounge',
    status: 'New',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 88,
  },
  {
    restaurant: 'Bahari Breeze',
    status: 'Follow-up',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 81,
    lastContactedDaysAgo: 2,
    notes: [{ body: 'General manager is comparing us with a local provider. Emphasise offline mode for peak weekends.', daysAgo: 2 }],
  },
  {
    restaurant: 'Spice Route',
    status: 'Converted',
    source: 'Referral',
    discoveredDaysAgo: 74,
    lastContactedDaysAgo: 11,
    notes: [{ body: 'Signed after a heritage-menu customisation request. Training booked for next week.', daysAgo: 11 }],
  },
  {
    restaurant: 'Nyali Palm Grill',
    status: 'New',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 68,
  },
  {
    restaurant: 'Dhow Deck',
    status: 'Contacted',
    source: 'Field Visit',
    discoveredDaysAgo: 61,
    lastContactedDaysAgo: 8,
    notes: [{ body: 'Walked in during a quiet afternoon. Manager asked for a WhatsApp brochure.', daysAgo: 8 }],
  },
  {
    restaurant: 'Swahili Plate',
    status: 'Rejected',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 55,
    lastContactedDaysAgo: 18,
    notes: [{ body: 'Owner is retiring and the business is up for sale. Not a fit right now.', daysAgo: 18 }],
  },
  {
    restaurant: 'Kizingo Cafe',
    status: 'New',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 48,
  },
  {
    restaurant: 'Beachcomber Bites',
    status: 'Rejected',
    source: 'Walk-in',
    discoveredDaysAgo: 42,
    lastContactedDaysAgo: 14,
    notes: [{ body: 'Too small for a full POS rollout. Revisit if they open the second outlet.', daysAgo: 14 }],
  },
  {
    restaurant: 'Fort Jesus Kitchen',
    status: 'Contacted',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 37,
    lastContactedDaysAgo: 6,
    notes: [{ body: 'Interested in a single terminal and digital receipts for tour groups.', daysAgo: 6 }],
  },
  {
    restaurant: 'Lakeview Terrace',
    status: 'Interested',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 33,
    lastContactedDaysAgo: 1,
    notes: [{ body: 'Requested a live demo for the events team. Strong fit for deposits and split bills.', daysAgo: 1 }],
  },
  {
    restaurant: 'Tilapia Point',
    status: 'Converted',
    source: 'Referral',
    discoveredDaysAgo: 29,
    lastContactedDaysAgo: 3,
    notes: [{ body: 'Closed the two-terminal plan. Owner referred two nearby beach restaurants.', daysAgo: 3 }],
  },
  {
    restaurant: "Oginga's Table",
    status: 'Follow-up',
    source: 'Field Visit',
    discoveredDaysAgo: 25,
    lastContactedDaysAgo: 4,
    notes: [{ body: 'Owner wants to consult the family board. Follow up after the weekend.', daysAgo: 4 }],
  },
  {
    restaurant: 'Impala Cafe',
    status: 'New',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 21,
  },
  {
    restaurant: 'Rondo Grill',
    status: 'Contacted',
    source: 'Website',
    discoveredDaysAgo: 18,
    lastContactedDaysAgo: 5,
    notes: [{ body: 'Filled in the website form. Called back and booked a discovery meeting.', daysAgo: 5 }],
  },
  {
    restaurant: 'Menengai View',
    status: 'Interested',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 15,
    lastContactedDaysAgo: 2,
    notes: [{ body: 'Very interested in table reservations and the kitchen display screen.', daysAgo: 2 }],
  },
  {
    restaurant: 'Flamingo Feast',
    status: 'New',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 12,
  },
  {
    restaurant: 'Acacia Flame Grill',
    status: 'Contacted',
    source: 'Field Visit',
    discoveredDaysAgo: 9,
    lastContactedDaysAgo: 3,
    notes: [{ body: 'Met the owner on site. Current cash register is unreliable; sending a quote.', daysAgo: 3 }],
  },
  {
    restaurant: 'Rift Valley Roasters',
    status: 'Converted',
    source: 'Referral',
    discoveredDaysAgo: 7,
    lastContactedDaysAgo: 1,
    notes: [{ body: 'Signed the cafe plan with loyalty and wholesale invoicing. Great reference for Nakuru.', daysAgo: 1 }],
  },
  {
    restaurant: 'Elgon Ales & Grill',
    status: 'New',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 5,
  },
  {
    restaurant: 'Kerio Valley Kitchen',
    status: 'Follow-up',
    source: 'Google Places (Demo)',
    discoveredDaysAgo: 4,
    lastContactedDaysAgo: 2,
    notes: [{ body: 'Wants to compare the annual and monthly plans before signing.', daysAgo: 2 }],
  },
  {
    restaurant: 'Rift Ridge Pizza',
    status: 'New',
    source: 'Website',
    discoveredDaysAgo: 2,
  },
];

const STATUS_TRAIL: Record<LeadStatus, LeadStatus[]> = {
  New: [],
  Contacted: ['Contacted'],
  Interested: ['Contacted', 'Interested'],
  'Follow-up': ['Contacted', 'Interested', 'Follow-up'],
  Converted: ['Contacted', 'Interested', 'Converted'],
  Rejected: ['Contacted', 'Rejected'],
};

function makeActivities(
  restaurantName: string,
  leadId: string,
  seedLead: LeadSeed,
  statusTrail: LeadStatus[],
  notes: LeadNote[],
): { activities: LeadActivity[]; lastContactedAt?: string } {
  const activities: LeadActivity[] = [];
  const owner = defaultSettings.profile.name;
  const created = daysAgo(seedLead.discoveredDaysAgo, 9);

  activities.push({
    id: `${leadId}-created`,
    type: 'created',
    message: `Discovered ${restaurantName} and added it to your pipeline`,
    createdAt: created,
    actor: owner,
  });

  const lastContactedDays = seedLead.lastContactedDaysAgo ?? 0;
  const endDays = Math.max(0, lastContactedDays);
  const startDays = Math.max(endDays + 1, seedLead.discoveredDaysAgo - 2);
  let previous: LeadStatus = 'New';

  statusTrail.forEach((status, index) => {
    const ratio = (index + 1) / (statusTrail.length + 0.2);
    const days = Math.max(endDays, Math.round(startDays - (startDays - endDays) * ratio));
    const at = daysAgo(days, 11 + index);
    activities.push({
      id: `${leadId}-status-${index}`,
      type: 'status',
      message: `Status changed from ${previous} to ${status}`,
      createdAt: at,
      actor: owner,
    });
    previous = status;
  });

  if (statusTrail.length > 0) {
    activities.push({
      id: `${leadId}-call`,
      type: 'contacted',
      message: 'Logged an outbound call',
      createdAt: daysAgo(endDays, 14),
      actor: owner,
    });
  }

  notes.forEach((note, index) => {
    activities.push({
      id: `${leadId}-note-${index}`,
      type: 'note',
      message: 'Added a note',
      createdAt: note.createdAt,
      actor: note.author,
    });
  });

  activities.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return {
    activities,
    lastContactedAt: statusTrail.length > 0 ? daysAgo(endDays, 14) : undefined,
  };
}

export function createSeedLeads(): Lead[] {
  return seed.flatMap((seedLead, index) => {
    const restaurant = sampleRestaurants.find((item) => item.name === seedLead.restaurant);
    if (!restaurant) return [];
    const leadId = `lead-${String(index + 1).padStart(3, '0')}`;
    const notes: LeadNote[] = (seedLead.notes ?? []).map((note, noteIndex) => ({
      id: `${leadId}-note-${noteIndex}`,
      body: note.body,
      createdAt: daysAgo(note.daysAgo, 15),
      author: defaultSettings.profile.name,
    }));

    const score = scoreLead(restaurant, DEFAULT_SCORING_WEIGHTS);
    const { activities, lastContactedAt } = makeActivities(
      restaurant.name,
      leadId,
      seedLead,
      STATUS_TRAIL[seedLead.status],
      notes,
    );

    return [
      {
        id: leadId,
        restaurantId: restaurant.id,
        name: restaurant.name,
        category: restaurant.category,
        phone: restaurant.phone,
        email: restaurant.email,
        website: restaurant.website,
        address: restaurant.address,
        city: restaurant.city,
        area: restaurant.area,
        lat: restaurant.lat,
        lng: restaurant.lng,
        rating: restaurant.rating,
        reviewCount: restaurant.reviewCount,
        score: score.score,
        status: seedLead.status,
        discoveredAt: daysAgo(seedLead.discoveredDaysAgo, 9),
        lastContactedAt,
        notes,
        activities,
        source: seedLead.source,
      } satisfies Lead,
    ];
  });
}

export const sampleLeads = createSeedLeads();

export function makeActivity(type: LeadActivity['type'], message: string, actor: string): LeadActivity {
  return {
    id: uid('act'),
    type,
    message,
    createdAt: new Date().toISOString(),
    actor,
  };
}
