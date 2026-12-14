/**
 * End-to-end API smoke test against an ephemeral MongoDB instance.
 * Run with: npx tsx scripts/smoke.ts
 */
import './testEnv';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { AddressInfo } from 'node:net';
import { connectDatabase, disconnectDatabase } from '../src/lib/db';
import { seedDatabase } from '../src/data/seed';
import { createApp } from '../src/app';
import type { Restaurant } from '../src/types';

const results: string[] = [];

function ok(name: string): void {
  results.push(name);
  console.log(`  ✓ ${name}`);
}

async function json<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const response = await fetch(base + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = (await response.json().catch(() => null)) as T;
  return { status: response.status, body };
}

let base = '';

async function main(): Promise<void> {
  console.log('Starting in-memory MongoDB…');
  const mongo = await MongoMemoryServer.create();
  await connectDatabase(mongo.getUri());
  await seedDatabase(true);

  const server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  console.log(`API listening on ${base}\n`);

  const health = await json<{ status: string; database: string }>('/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.database, 'connected');
  ok('GET /health reports a connected database');

  const healthResponse = await fetch(`${base}/health`);
  assert.equal(
    healthResponse.headers.get('referrer-policy'),
    'strict-origin-when-cross-origin',
  );
  ok('Responses send a Referer so OSM tile requests are accepted');

  const session = await json<{ authenticated: boolean; authRequired: boolean }>('/api/auth/session');
  assert.equal(session.status, 200);
  assert.equal(session.body.authenticated, true);
  assert.equal(session.body.authRequired, false);
  ok('GET /api/auth/session reports authentication state');

  const placesStatus = await json<{ live: boolean; provider: string }>('/api/places/status');
  assert.equal(placesStatus.status, 200);
  assert.equal(placesStatus.body.provider, 'mock');
  assert.equal(placesStatus.body.live, false);
  ok('GET /api/places/status reports demo discovery without a key');

  const places = await json<{ restaurants: unknown[]; meta: { isDemo: boolean } }>(
    '/api/places/search',
    { method: 'POST', body: JSON.stringify({ city: 'Nairobi', minRating: 4 }) },
  );
  assert.equal(places.status, 200);
  assert.ok(places.body.restaurants.length > 0);
  assert.equal(places.body.meta.isDemo, true);
  ok('POST /api/places/search serves demo venues when live discovery is absent');

  const hasEmail = await json<{ restaurants: Array<{ email?: string }> }>('/api/places/search', {
    method: 'POST',
    body: JSON.stringify({ city: 'Nairobi', hasEmail: true }),
  });
  assert.equal(hasEmail.status, 200);
  assert.ok(hasEmail.body.restaurants.length > 0);
  assert.ok(hasEmail.body.restaurants.every((restaurant) => Boolean(restaurant.email)));
  ok('POST /api/places/search filters venues with an email');

  const missingEmail = await json<{ restaurants: Array<{ email?: string }> }>('/api/places/search', {
    method: 'POST',
    body: JSON.stringify({ city: 'Nairobi', missingEmail: true }),
  });
  assert.equal(missingEmail.status, 200);
  assert.ok(missingEmail.body.restaurants.length > 0);
  assert.ok(missingEmail.body.restaurants.every((restaurant) => !restaurant.email));
  ok('POST /api/places/search filters venues without an email');

  const contactable = await json<{
    restaurants: Array<{ phone?: string; website?: string; email?: string }>;
  }>('/api/places/search', {
    method: 'POST',
    body: JSON.stringify({ city: 'Nairobi', hasContact: true }),
  });
  assert.equal(contactable.status, 200);
  assert.ok(contactable.body.restaurants.length > 0);
  assert.ok(
    contactable.body.restaurants.every((restaurant) =>
      Boolean(restaurant.phone || restaurant.website || restaurant.email),
    ),
  );
  ok('POST /api/places/search keeps only contactable venues');

  const reviewed = await json<{ restaurants: Array<{ reviewCount: number }> }>('/api/places/search', {
    method: 'POST',
    body: JSON.stringify({ city: 'Nairobi', minReviews: 50 }),
  });
  assert.equal(reviewed.status, 200);
  assert.ok(reviewed.body.restaurants.every((restaurant) => restaurant.reviewCount >= 50));
  ok('POST /api/places/search filters by minimum review count');

  const noChains = await json<{ restaurants: Array<{ chain?: boolean }> }>('/api/places/search', {
    method: 'POST',
    body: JSON.stringify({ city: 'Nairobi', hideChains: true }),
  });
  assert.equal(noChains.status, 200);
  assert.ok(noChains.body.restaurants.every((restaurant) => !restaurant.chain));
  ok('POST /api/places/search can hide chain branches');

  const workspace = await json<{
    restaurants: unknown[];
    leads: Array<{ id: string; name: string; score: number; status: string }>;
    settings: { scoring: Record<string, number> };
  }>('/api/workspace');
  assert.equal(workspace.status, 200);
  assert.equal(workspace.body.restaurants.length, 40);
  assert.equal(workspace.body.leads.length, 32);
  assert.equal(
    Object.values(workspace.body.settings.scoring).reduce((sum, value) => sum + value, 0),
    100,
  );
  ok('GET /api/workspace returns seeded restaurants, leads and settings');

  const lead = workspace.body.leads[0];
  assert.ok(lead.score >= 0 && lead.score <= 100);
  ok('Seeded leads carry calculated scores');

  const cityFilter = await json<{ restaurants: Array<{ city: string }>; total: number }>(
    '/api/restaurants?city=Mombasa&minRating=4.3',
  );
  assert.ok(cityFilter.body.restaurants.length > 0);
  assert.ok(cityFilter.body.restaurants.every((restaurant) => restaurant.city === 'Mombasa'));
  ok('GET /api/restaurants filters by city and rating');

  const leadFilter = await json<{ leads: Array<{ status: string }>; total: number }>(
    '/api/leads?status=Converted',
  );
  assert.ok(leadFilter.body.leads.length > 0);
  assert.ok(leadFilter.body.leads.every((item) => item.status === 'Converted'));
  ok('GET /api/leads filters by pipeline status');

  const created = await json<{ lead: { id: string; name: string; score: number } }>('/api/leads', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Smoke Test Kitchen',
      category: 'Kenyan',
      phone: '+254 700 999 000',
      email: 'hello@smoke.example.com',
      website: 'https://smoke.example.com',
      address: '1 Test Road, Nairobi',
      city: 'Nairobi',
      area: 'Westlands',
      lat: -1.26,
      lng: 36.8,
      rating: 4.6,
      reviewCount: 320,
      status: 'New',
      source: 'Manual',
      initialNote: 'Created by the smoke test.',
    }),
  });
  assert.equal(created.status, 201);
  assert.ok(created.body.lead.score > 60);
  ok(`POST /api/leads creates and scores a lead (${created.body.lead.score}/100)`);

  const duplicate = await json<{ existed: boolean }>('/api/leads', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Smoke Test Kitchen',
      category: 'Kenyan',
      address: '1 Test Road, Nairobi',
      city: 'Nairobi',
      lat: -1.26,
      lng: 36.8,
      rating: 4.6,
      reviewCount: 320,
      source: 'Manual',
    }),
  });
  assert.equal(duplicate.body.existed, true);
  ok('POST /api/leads is idempotent by business name');

  const patched = await json<{ lead: { status: string; activities: Array<{ type: string }> } }>(
    `/api/leads/${created.body.lead.id}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status: 'Interested' }),
    },
  );
  assert.equal(patched.body.lead.status, 'Interested');
  assert.equal(patched.body.lead.activities[0]?.type, 'status');
  ok('PATCH /api/leads/:id changes status and records an activity');

  const versioned = await json<{
    lead: {
      id: string;
      status: string;
      updatedAt?: string;
      name: string;
      category: string;
      address: string;
      city: string;
      lat: number;
      lng: number;
      rating: number;
      reviewCount: number;
      source: string;
      discoveredAt: string;
      notes: unknown[];
      activities: unknown[];
    };
  }>(`/api/leads/${created.body.lead.id}`);
  assert.ok(versioned.body.lead.updatedAt);
  ok('GET /api/leads/:id exposes the concurrency version');

  const upserted = await json<{ lead: { status: string } }>(
    `/api/leads/${created.body.lead.id}`,
    {
      method: 'PUT',
      body: JSON.stringify({
        lead: { ...versioned.body.lead, status: 'Follow-up' },
        expectedUpdatedAt: versioned.body.lead.updatedAt,
      }),
    },
  );
  assert.equal(upserted.status, 200);
  assert.equal(upserted.body.lead.status, 'Follow-up');
  ok('PUT /api/leads/:id upserts a full lead with the current version');

  const stale = await json<{ error: string }>(`/api/leads/${created.body.lead.id}`, {
    method: 'PUT',
    body: JSON.stringify({
      lead: { ...versioned.body.lead, status: 'Rejected' },
      expectedUpdatedAt: versioned.body.lead.updatedAt,
    }),
  });
  assert.equal(stale.status, 409);
  ok('PUT /api/leads/:id rejects a stale version');

  const forced = await json<{ lead: { status: string } }>(
    `/api/leads/${created.body.lead.id}`,
    {
      method: 'PUT',
      body: JSON.stringify({
        lead: { ...versioned.body.lead, status: 'Rejected' },
        force: true,
      }),
    },
  );
  assert.equal(forced.status, 200);
  assert.equal(forced.body.lead.status, 'Rejected');
  ok('PUT /api/leads/:id can force an overwrite after a conflict');

  const clientIdLead = await json<{ lead: { id: string }; created: boolean }>(
    '/api/leads/lead_smoke_upsert',
    {
      method: 'PUT',
      body: JSON.stringify({
        lead: {
          id: 'lead_smoke_upsert',
          name: 'Upsert Test Kitchen',
          category: 'Kenyan',
          address: '2 Test Road, Nairobi',
          city: 'Nairobi',
          lat: -1.27,
          lng: 36.81,
          rating: 4.4,
          reviewCount: 120,
          status: 'New',
          source: 'Manual',
          discoveredAt: new Date().toISOString(),
          notes: [],
          activities: [],
        },
      }),
    },
  );
  assert.equal(clientIdLead.status, 201);
  assert.equal(clientIdLead.body.created, true);
  assert.equal(clientIdLead.body.lead.id, 'lead_smoke_upsert');
  ok('PUT /api/leads/:id creates a lead with a client-supplied id');

  const removedClientLead = await json<{ deleted: string }>('/api/leads/lead_smoke_upsert', {
    method: 'DELETE',
  });
  assert.equal(removedClientLead.status, 200);
  ok('DELETE /api/leads/:id removes the upserted lead');

  const noted = await json<{ note: { body: string } }>(`/api/leads/${created.body.lead.id}/notes`, {
    method: 'POST',
    body: JSON.stringify({ body: 'Follow up on Tuesday.' }),
  });
  assert.equal(noted.status, 201);
  assert.equal(noted.body.note.body, 'Follow up on Tuesday.');
  ok('POST /api/leads/:id/notes appends a note');

  const contacted = await json<{ lead: { lastContactedAt?: string } }>(
    `/api/leads/${created.body.lead.id}/contact`,
    { method: 'POST', body: JSON.stringify({ channel: 'call' }) },
  );
  assert.ok(contacted.body.lead.lastContactedAt);
  ok('POST /api/leads/:id/contact stamps last contacted time');

  const followUp = await json<{ lead: { nextFollowUpAt?: string } }>(
    `/api/leads/${created.body.lead.id}`,
    { method: 'PATCH', body: JSON.stringify({ nextFollowUpAt: '2026-12-20' }) },
  );
  assert.equal(followUp.body.lead.nextFollowUpAt, '2026-12-20');
  ok('PATCH /api/leads/:id records a follow-up date');

  const archivedLead = await json<{ lead: { archivedAt?: string } }>(
    `/api/leads/${created.body.lead.id}`,
    { method: 'PATCH', body: JSON.stringify({ archivedAt: new Date().toISOString() }) },
  );
  assert.ok(archivedLead.body.lead.archivedAt);
  const activeList = await json<{ leads: Array<{ id: string }> }>('/api/leads');
  assert.ok(!activeList.body.leads.some((item) => item.id === created.body.lead.id));
  const archivedList = await json<{ leads: Array<{ id: string }> }>('/api/leads?archived=true');
  assert.ok(archivedList.body.leads.some((item) => item.id === created.body.lead.id));
  ok('Archived leads are hidden from the default list and visible on request');

  const restoredLead = await json<{ lead: { archivedAt?: string } }>(
    `/api/leads/${created.body.lead.id}`,
    { method: 'PATCH', body: JSON.stringify({ archivedAt: null }) },
  );
  assert.equal(restoredLead.body.lead.archivedAt, undefined);
  const afterRestore = await json<{ leads: Array<{ id: string }> }>('/api/leads');
  assert.ok(afterRestore.body.leads.some((item) => item.id === created.body.lead.id));
  ok('Restoring a lead removes the archive marker');

  const bulkArchived = await json<{ action: string; updated: number }>('/api/leads/bulk', {
    method: 'POST',
    body: JSON.stringify({ ids: [created.body.lead.id], action: 'archive' }),
  });
  assert.equal(bulkArchived.body.action, 'archive');
  assert.equal(bulkArchived.body.updated, 1);
  const bulkArchivedList = await json<{ leads: Array<{ id: string }> }>('/api/leads?archived=true');
  assert.ok(bulkArchivedList.body.leads.some((item) => item.id === created.body.lead.id));
  const bulkRestored = await json<{ action: string; updated: number }>('/api/leads/bulk', {
    method: 'POST',
    body: JSON.stringify({ ids: [created.body.lead.id], action: 'unarchive' }),
  });
  assert.equal(bulkRestored.body.action, 'unarchive');
  assert.equal(bulkRestored.body.updated, 1);
  const bulkRestoredList = await json<{ leads: Array<{ id: string }> }>('/api/leads');
  assert.ok(bulkRestoredList.body.leads.some((item) => item.id === created.body.lead.id));
  ok('POST /api/leads/bulk archives and restores leads');

  const invalidSettings = await json<{ error: string }>('/api/settings', {
    method: 'PATCH',
    body: JSON.stringify({ scoring: { rating: 50 } }),
  });
  assert.equal(invalidSettings.status, 400);
  ok('PATCH /api/settings rejects scoring weights that do not total 100');

  const validSettings = await json<{ recalculatedLeads: boolean }>('/api/settings', {
    method: 'PATCH',
    body: JSON.stringify({
      scoring: { rating: 30, reviews: 20, contact: 15, category: 15, completeness: 20 },
    }),
  });
  assert.equal(validSettings.body.recalculatedLeads, true);
  ok('PATCH /api/settings accepts valid weights and recalculates leads');

  const bulk = await json<{ action: string; updated: number }>('/api/leads/bulk', {
    method: 'POST',
    body: JSON.stringify({ ids: [created.body.lead.id], action: 'status', status: 'Follow-up' }),
  });
  assert.equal(bulk.body.action, 'status');
  assert.equal(bulk.body.updated, 1);
  ok('POST /api/leads/bulk updates status in bulk');

  const summary = await json<{ leads: { total: number; byStatus: Record<string, number> } }>(
    '/api/analytics/summary',
  );
  assert.ok(summary.body.leads.total > 30);
  assert.ok(summary.body.leads.byStatus.New > 0);
  ok('GET /api/analytics/summary aggregates pipeline metrics');

  const synced = await json<{ data: { leads: unknown[] } }>('/api/workspace', {
    method: 'PUT',
    body: JSON.stringify(workspace.body),
  });
  assert.equal(synced.status, 200);
  assert.equal(synced.body.data.leads.length, 32);
  ok('PUT /api/workspace restores a full snapshot');

  const { storeDiscoveredRestaurants } = await import('../src/services/discoveryStore');
  const storedSeed = workspace.body.restaurants[0] as Restaurant;
  const storedFixtures: Restaurant[] = [
    {
      ...storedSeed,
      id: 'test-stored-venue-1',
      name: 'Storage Test Kitchen',
      source: 'serpapi',
      isDemo: false,
      placeId: 'test-place-1',
    },
    {
      ...storedSeed,
      id: 'test-stored-venue-2',
      name: 'Storage Test Cafe',
      source: 'serpapi',
      isDemo: false,
      placeId: 'test-place-2',
    },
    {
      ...storedSeed,
      id: 'test-stored-venue-3',
      name: 'Storage Contact Kitchen',
      source: 'serpapi',
      isDemo: false,
      placeId: 'test-place-3',
      website: undefined,
      email: undefined,
    },
  ];
  const firstStore = await storeDiscoveredRestaurants(storedFixtures);
  assert.equal(firstStore.newCount, 3);
  assert.equal(firstStore.existingCount, 0);
  const secondStore = await storeDiscoveredRestaurants(storedFixtures);
  assert.equal(secondStore.newCount, 0);
  assert.equal(secondStore.existingCount, 3);
  ok('Discovery storage reports new venues once, then existing');

  const emailCandidates = await json<{ emails: unknown[]; website?: string }>(
    '/api/places/test-stored-venue-3/find-email',
    { method: 'POST' },
  );
  assert.equal(emailCandidates.status, 200);
  assert.ok(Array.isArray(emailCandidates.body.emails));
  ok('POST /api/places/:id/find-email returns a candidate list');

  const linkedLead = await json<{ lead: { id: string; email?: string } }>('/api/leads', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Storage Contact Lead',
      category: 'Kenyan',
      address: '3 Test Road, Nairobi',
      city: 'Nairobi',
      restaurantId: 'test-stored-venue-3',
      lat: -1.28,
      lng: 36.82,
      rating: 4.2,
      reviewCount: 80,
      status: 'New',
      source: 'SerpAPI',
    }),
  });
  const savedContact = await json<{ restaurant: { email?: string } }>(
    '/api/places/test-stored-venue-3/contact',
    { method: 'PATCH', body: JSON.stringify({ email: 'owner@storage.example' }) },
  );
  assert.equal(savedContact.body.restaurant.email, 'owner@storage.example');
  const mirroredLead = await json<{ lead: { email?: string } }>(
    `/api/leads/${linkedLead.body.lead.id}`,
  );
  assert.equal(mirroredLead.body.lead.email, 'owner@storage.example');
  ok('PATCH /api/places/:id/contact mirrors a saved email to linked leads');

  const reset = await json<{ data: { leads: unknown[]; restaurants: unknown[] } }>(
    '/api/workspace/reset',
    { method: 'POST' },
  );
  assert.equal(reset.status, 200);
  assert.equal(reset.body.data.leads.length, 0);
  assert.equal(reset.body.data.restaurants.length, 0);
  ok('POST /api/workspace/reset clears every lead and venue');

  const missing = await json<{ error: string }>('/api/leads/does-not-exist');
  assert.equal(missing.status, 404);
  ok('Unknown lead ids return a 404 JSON error');

  await new Promise<void>((resolve) => server.close(() => resolve()));
  await disconnectDatabase();
  await mongo.stop();

  console.log(`\nAll ${results.length} API checks passed.`);
}

main().catch((error) => {
  console.error('\nSmoke test failed:', error);
  process.exit(1);
});
