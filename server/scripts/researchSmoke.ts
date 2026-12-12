/**
 * Web research integration check: boots the API with an in-memory MongoDB and
 * verifies read-only research, SSRF rejection, source sanitising and lead
 * persistence. No external network access is required.
 *
 * Run with: npx tsx scripts/researchSmoke.ts
 */
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';

let base = '';
const results: string[] = [];

function ok(name: string, detail = ''): void {
  results.push(name);
  console.log(`  ✓ ${name}${detail ? ` (${detail})` : ''}`);
}

async function json<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const response = await fetch(base + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = (await response.json().catch(() => null)) as T;
  return { status: response.status, body };
}

async function main(): Promise<void> {
  // Keep the run deterministic and offline.
  process.env.GOOGLE_PLACES_API_KEY = '';
  process.env.SERPAPI_API_KEY = '';
  process.env.AUTH_PASSWORD = '';
  process.env.AUTH_DISABLED = 'true';

  console.log('Starting in-memory MongoDB…');
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const mongo = await MongoMemoryServer.create();

  const { connectDatabase, disconnectDatabase } = await import('../src/lib/db');
  await connectDatabase(mongo.getUri());

  const { seedDatabase } = await import('../src/data/seed');
  await seedDatabase(true);

  const { createApp } = await import('../src/app');
  const server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  console.log(`API listening on ${base}\n`);

  const created = await json<{
    lead: { id: string; name: string; website?: string; research?: unknown };
  }>('/api/leads', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Research Smoke Kitchen',
      category: 'Kenyan',
      address: '2 Test Road, Nairobi',
      city: 'Nairobi',
      area: 'Kilimani',
      lat: -1.29,
      lng: 36.78,
      rating: 4.4,
      reviewCount: 120,
      status: 'New',
      source: 'Manual',
    }),
  });
  assert.equal(created.status, 201);
  const leadId = created.body.lead.id;
  ok('Created a lead without a website');

  const guarded = await json<{
    research: { warnings: string[]; sources: unknown[]; summary: string };
    configured: { googlePlaces: boolean };
  }>('/api/research/venue', {
    method: 'POST',
    body: JSON.stringify({ leadId, website: 'http://127.0.0.1:4000/admin' }),
  });
  assert.equal(guarded.status, 200);
  assert.equal(guarded.body.configured.googlePlaces, false);
  assert.ok(
    guarded.body.research.warnings.some((warning) => /private or internal/i.test(warning)),
    JSON.stringify(guarded.body.research.warnings),
  );
  assert.equal(guarded.body.research.sources.length, 0);
  assert.equal(guarded.body.research.summary, 'No public summary was found for this venue.');
  ok('Research rejects loopback addresses and explains why');

  const noLead = await json<{ error: string }>('/api/research/venue', {
    method: 'POST',
    body: JSON.stringify({ leadId: 'lead_missing', name: 'Missing Venue' }),
  });
  assert.equal(noLead.status, 400);
  assert.match(noLead.body.error, /no longer exists/i);
  ok('Research rejects an unknown lead');

  const missingName = await json<{ error: string }>('/api/research/venue', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  assert.equal(missingName.status, 400);
  ok('Research requires a lead or a name');

  const saved = await json<{
    lead: {
      research?: {
        summary: string;
        sources: Array<{ title: string; url: string; kind: string }>;
        socialLinks: string[];
        warnings: string[];
        placeId?: string;
      };
    };
  }>(`/api/leads/${leadId}`, {
    method: 'PATCH',
    body: JSON.stringify({
      research: {
        summary: 'A neighbourhood grill known for nyama choma and live music.',
        highlights: ['Nyama choma', 'Live music'],
        menuHighlights: ['Beef ribs — KES 850'],
        reviewHighlights: ['Great service and generous portions.'],
        hours: ['Monday: 11:00–23:00'],
        priceRange: 'Mid-range',
        phone: '+254 700 111 222',
        website: 'https://research-smoke.example',
        bookingUrl: 'https://research-smoke.example/book',
        socialLinks: ['https://instagram.com/researchsmoke', 'javascript:alert(1)'],
        sources: [
          {
            title: 'Research Smoke Kitchen',
            url: 'https://research-smoke.example/',
            kind: 'website',
            fetchedAt: '2026-01-01T00:00:00.000Z',
          },
          {
            title: 'Bad source',
            url: 'javascript:alert(1)',
            kind: 'website',
            fetchedAt: '2026-01-01T00:00:00.000Z',
          },
          {
            title: 'Google Places',
            url: 'https://maps.google.com/?cid=123',
            kind: 'google-places',
            fetchedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        fetchedAt: '2026-01-01T00:00:00.000Z',
        placeId: 'ChIJ_smoke_place',
        warnings: ['Google Places was not checked.'],
        injected: 'must be dropped',
      },
      activityMessage: 'Saved public web research',
    }),
  });
  assert.equal(saved.status, 200);
  assert.equal(
    saved.body.lead.research?.summary,
    'A neighbourhood grill known for nyama choma and live music.',
  );
  assert.equal(saved.body.lead.research?.sources.length, 2);
  assert.equal(saved.body.lead.research?.socialLinks.length, 1);
  assert.equal(saved.body.lead.research?.placeId, 'ChIJ_smoke_place');
  assert.equal((saved.body.lead.research as Record<string, unknown>).injected, undefined);
  ok('PATCH /api/leads/:id persists sanitised research');

  const reread = await json<{
    lead: {
      research?: { summary: string; sources: Array<{ url: string }> };
      activities: Array<{ message: string }>;
    };
  }>(`/api/leads/${leadId}`);
  assert.equal(reread.status, 200);
  assert.equal(reread.body.lead.research?.summary?.includes('nyama choma'), true);
  assert.equal(reread.body.lead.research?.sources[0]?.url, 'https://research-smoke.example/');
  assert.equal(reread.body.lead.activities[0]?.message, 'Saved public web research');
  ok('GET /api/leads/:id returns saved research and the audit entry');

  const cleared = await json<{ lead: { research?: unknown } }>(`/api/leads/${leadId}`, {
    method: 'PATCH',
    body: JSON.stringify({ research: null }),
  });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.lead.research, undefined);
  ok('A null research payload clears saved research');

  server.close();
  await disconnectDatabase();
  await mongo.stop();
  console.log(`\n${results.length} research checks passed.`);
}

main().catch((error) => {
  console.error('\nResearch smoke failed:', error);
  process.exitCode = 1;
});
