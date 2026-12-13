/**
 * Copilot integration check: boots the API with the deterministic mock provider
 * and verifies config, SSE streaming, pending-action confirmation and guards.
 *
 * Run with: npx tsx scripts/aiSmoke.ts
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
  // Force the offline provider before importing configuration.
  process.env.AI_PROVIDER = 'mock';
  process.env.AI_MODEL = 'mock-copilot';
  process.env.AI_API_KEY = '';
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
  const { createPendingAction, clearPendingActions } = await import(
    '../src/services/ai/pending'
  );

  const server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  console.log(`API listening on ${base}\n`);

  const config = await json<{
    config: {
      provider: string;
      model: string;
      configured: boolean;
      source: string;
      apiKeyHint: string;
      hasApiKey: boolean;
    };
    providers: Array<{ id: string; requiresKey: boolean }>;
  }>('/api/ai/config');
  assert.equal(config.status, 200);
  assert.equal(config.body.config.provider, 'mock');
  assert.equal(config.body.config.configured, true);
  assert.equal(config.body.config.source, 'env');
  assert.equal(config.body.providers.length, 5);
  assert.equal(config.body.config.hasApiKey, false);
  ok('GET /api/ai/config reports the configured provider without a key');

  const saved = await json<{ config: { provider: string; model: string; source: string } }>(
    '/api/ai/config',
    {
      method: 'PUT',
      body: JSON.stringify({ provider: 'mock', model: 'mock-copilot' }),
    },
  );
  assert.equal(saved.status, 200);
  assert.equal(saved.body.config.provider, 'mock');
  assert.equal(saved.body.config.source, 'workspace');
  ok('PUT /api/ai/config saves provider and model choices');

  const rejected = await json<{ error: string }>('/api/ai/config', {
    method: 'PUT',
    body: JSON.stringify({ provider: 'not-a-provider', model: 'x' }),
  });
  assert.equal(rejected.status, 400);
  ok('PUT /api/ai/config rejects unknown providers');

  const chat = await fetch(`${base}/api/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'user', content: 'Find venues in Nairobi' }],
    }),
  });
  assert.equal(chat.status, 200);
  assert.match(chat.headers.get('content-type') ?? '', /text\/event-stream/);
  const stream = await chat.text();
  assert.match(stream, /event: tool_start/);
  assert.match(stream, /search_venues/);
  assert.match(stream, /event: tool_result/);
  assert.match(stream, /event: text/);
  assert.match(stream, /event: done/);
  ok('POST /api/ai/chat streams tool calls and text over SSE');

  const badHistory = await json<{ error: string }>('/api/ai/chat', {
    method: 'POST',
    body: JSON.stringify({ messages: [{ role: 'assistant', content: 'No user turn' }] }),
  });
  assert.equal(badHistory.status, 400);
  ok('POST /api/ai/chat validates the conversation shape');

  // Queue a note outside the model loop, then confirm it through the API.
  const noteAction = createPendingAction({
    tool: 'add_note',
    label: 'Add a note to lead-001',
    args: { leadId: 'lead-001', body: 'Confirmed via AI smoke test' },
    preview: { leadId: 'lead-001', leadName: 'Smoke Kitchen' },
  });

  const confirmed = await json<{ summary: string; leads: Array<{ id: string; notes: unknown[] }> }>(
    `/api/ai/actions/${noteAction.id}/confirm`,
    { method: 'POST' },
  );
  assert.equal(confirmed.status, 200);
  assert.match(confirmed.body.summary, /note/i);
  assert.equal(confirmed.body.leads[0]?.id, 'lead-001');
  ok('POST /api/ai/actions/:id/confirm applies a queued action');

  const contactAction = createPendingAction({
    tool: 'update_lead_contact',
    label: 'Update contact details for lead-001',
    args: {
      leadId: 'lead-001',
      email: 'info@smoke.example.com',
      website: 'https://smoke.example.com',
    },
    preview: { leadId: 'lead-001', email: 'info@smoke.example.com' },
  });
  const contact = await json<{
    summary: string;
    leads: Array<{ id: string; email?: string; website?: string }>;
  }>(`/api/ai/actions/${contactAction.id}/confirm`, { method: 'POST' });
  assert.equal(contact.status, 200);
  assert.equal(contact.body.leads[0]?.email, 'info@smoke.example.com');
  assert.match(contact.body.leads[0]?.website ?? '', /smoke\.example\.com/);
  ok('Confirmed contact edits save email and website');

  const emailAction = createPendingAction({
    tool: 'save_lead_emails',
    label: 'Save email addresses for two leads',
    args: {
      emails: [
        { leadId: 'lead-001', email: 'hello@smoke.example.com', source: 'https://smoke.example.com' },
        { leadId: 'lead-002', email: 'orders@smoke.example.com', source: 'https://smoke.example.com/contact' },
      ],
    },
    preview: { addresses: ['hello@smoke.example.com', 'orders@smoke.example.com'] },
  });
  const emails = await json<{ summary: string; leads: Array<{ id: string; email?: string }> }>(
    `/api/ai/actions/${emailAction.id}/confirm`,
    { method: 'POST' },
  );
  assert.equal(emails.status, 200);
  assert.equal(emails.body.leads.length, 2);
  assert.equal(emails.body.leads[0]?.email, 'hello@smoke.example.com');
  ok('Confirmed bulk email enrichment saves every approved address');

  const emailDraft = createPendingAction({
    tool: 'prepare_email',
    label: 'Prepare an email to lead-001',
    args: {
      leadId: 'lead-001',
      to: 'hello@smoke.example.com',
      subject: 'Lunch meeting',
      body: 'Hello, could we meet next week?',
    },
    preview: { to: 'hello@smoke.example.com', subject: 'Lunch meeting' },
  });
  const draft = await json<{ summary: string; mailtoUrl?: string }>(
    `/api/ai/actions/${emailDraft.id}/confirm`,
    { method: 'POST' },
  );
  assert.equal(draft.status, 200);
  assert.match(draft.body.mailtoUrl ?? '', /^mailto:hello@smoke\.example\.com/);
  assert.match(draft.body.summary, /not connected yet/i);
  ok('Confirmed email drafts return a mailto link without claiming a send');

  const researchAction = createPendingAction({
    tool: 'save_research',
    label: 'Save web research for lead-001',
    args: {
      leadId: 'lead-001',
      research: {
        summary: 'A smoke-test research summary.',
        highlights: ['Open for lunch'],
        menuHighlights: [],
        reviewHighlights: [],
        hours: [],
        socialLinks: [],
        sources: [
          {
            title: 'Smoke site',
            url: 'https://smoke.example.com',
            kind: 'website',
            fetchedAt: new Date().toISOString(),
          },
        ],
        webHighlights: [],
        fetchedAt: new Date().toISOString(),
        warnings: [],
      },
    },
    preview: { leadName: 'lead-001' },
  });
  const research = await json<{
    summary: string;
    leads: Array<{ id: string; research?: { summary: string } }>;
  }>(`/api/ai/actions/${researchAction.id}/confirm`, { method: 'POST' });
  assert.equal(research.status, 200);
  assert.equal(research.body.leads[0]?.research?.summary, 'A smoke-test research summary.');
  ok('Confirmed research actions save the research payload');

  const reused = await json<{ error: string }>(`/api/ai/actions/${noteAction.id}/confirm`, {
    method: 'POST',
  });
  assert.equal(reused.status, 404);
  ok('A confirmed action cannot be applied twice');

  const cancelled = createPendingAction({
    tool: 'update_lead_status',
    label: 'Move lead-001 to Interested',
    args: { leadId: 'lead-001', status: 'Interested' },
    preview: { leadId: 'lead-001' },
  });
  await json(`/api/ai/actions/${cancelled.id}/cancel`, { method: 'POST' });
  const afterCancel = await json<{ error: string }>(
    `/api/ai/actions/${cancelled.id}/confirm`,
    { method: 'POST' },
  );
  assert.equal(afterCancel.status, 404);
  ok('Cancelled actions cannot be confirmed');

  const createAction = createPendingAction({
    tool: 'create_lead',
    label: 'Create a lead for Smoke Test Bistro',
    args: {
      name: 'Smoke Test Bistro',
      category: 'Kenyan',
      address: '12 Smoke Road',
      city: 'Nairobi',
      area: 'Westlands',
      lat: -1.26,
      lng: 36.8,
      rating: 4.6,
      reviewCount: 210,
      status: 'New',
      note: 'Created by the copilot smoke test',
    },
    preview: { name: 'Smoke Test Bistro' },
  });
  const created = await json<{
    summary: string;
    leads: Array<{ id: string; name: string; score: number }>;
  }>(`/api/ai/actions/${createAction.id}/confirm`, { method: 'POST' });
  assert.equal(created.status, 200);
  assert.equal(created.body.leads[0]?.name, 'Smoke Test Bistro');
  assert.ok((created.body.leads[0]?.score ?? 0) > 0);
  ok('Confirmed create_lead actions score the new lead');

  const deleteAction = createPendingAction({
    tool: 'delete_lead',
    label: 'Permanently delete Smoke Test Bistro',
    args: { leadId: created.body.leads[0]?.id },
    preview: { leadName: 'Smoke Test Bistro' },
  });
  const deleted = await json<{ summary: string; deletedLeadIds?: string[] }>(
    `/api/ai/actions/${deleteAction.id}/confirm`,
    { method: 'POST' },
  );
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body.deletedLeadIds, [created.body.leads[0]?.id]);
  ok('Confirmed delete actions remove the lead and report its id');

  clearPendingActions();

  console.log(`\nAll ${results.length} copilot checks passed.\n`);
  server.close();
  await disconnectDatabase();
  await mongo.stop();
}

main().catch(async (error) => {
  console.error('\nCopilot smoke failed:', error);
  process.exit(1);
});
