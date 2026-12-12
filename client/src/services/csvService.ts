import type { AppData, Lead } from '@/types';
import { csvEscape, downloadFile, formatDate } from '@/lib/utils';

export function buildLeadsCsv(
  leads: Lead[],
  options?: { includeNotes?: boolean; includeActivities?: boolean },
): string {
  const headers = [
    'Lead ID',
    'Restaurant Name',
    'Category',
    'Phone',
    'Email',
    'Website',
    'Address',
    'City',
    'Area',
    'Latitude',
    'Longitude',
    'Google Rating',
    'Reviews',
    'Lead Score',
    'Status',
    'Source',
    'Discovered',
    'Last Contacted',
  ];

  if (options?.includeNotes) headers.push('Notes');
  if (options?.includeActivities) headers.push('Activity Count');

  const rows = leads.map((lead) => {
    const row = [
      lead.id,
      lead.name,
      lead.category,
      lead.phone ?? '',
      lead.email ?? '',
      lead.website ?? '',
      lead.address,
      lead.city,
      lead.area ?? '',
      lead.lat,
      lead.lng,
      lead.rating,
      lead.reviewCount,
      lead.score,
      lead.status,
      lead.source,
      formatDate(lead.discoveredAt),
      lead.lastContactedAt ? formatDate(lead.lastContactedAt) : '',
    ];
    if (options?.includeNotes) {
      row.push(lead.notes.map((note) => `${formatDate(note.createdAt)} — ${note.author}: ${note.body}`).join(' | '));
    }
    if (options?.includeActivities) {
      row.push(lead.activities.length);
    }
    return row.map(csvEscape).join(',');
  });

  return [headers.map(csvEscape).join(','), ...rows].join('\r\n');
}

export function exportLeadsCsv(
  leads: Lead[],
  options?: { includeNotes?: boolean; includeActivities?: boolean },
  filename = `restaurant-intelligence-leads-${new Date().toISOString().slice(0, 10)}.csv`,
): void {
  downloadFile(filename, `\uFEFF${buildLeadsCsv(leads, options)}`);
}

export function exportWorkspaceJson(data: AppData): void {
  downloadFile(
    `restaurant-intelligence-backup-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2),
    'application/json',
  );
}

export function exportRestaurantsCsv(restaurants: AppData['restaurants']): void {
  const headers = [
    'Restaurant ID',
    'Name',
    'Category',
    'City',
    'Area',
    'Address',
    'Latitude',
    'Longitude',
    'Rating',
    'Reviews',
    'Phone',
    'Email',
    'Website',
    'Source',
    'Discovered',
  ];
  const rows = restaurants.map((restaurant) =>
    [
      restaurant.id,
      restaurant.name,
      restaurant.category,
      restaurant.city,
      restaurant.area,
      restaurant.address,
      restaurant.lat,
      restaurant.lng,
      restaurant.rating,
      restaurant.reviewCount,
      restaurant.phone ?? '',
      restaurant.email ?? '',
      restaurant.website ?? '',
      restaurant.isDemo ? 'DEMO DATA' : 'LIVE',
      formatDate(restaurant.discoveredAt),
    ]
      .map(csvEscape)
      .join(','),
  );
  downloadFile(
    `restaurant-intelligence-restaurants-${new Date().toISOString().slice(0, 10)}.csv`,
    `\uFEFF${[headers.join(','), ...rows].join('\r\n')}`,
  );
}
