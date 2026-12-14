# Restaurant Intelligence

A full-stack workspace for restaurant discovery and lead management, built around the Kenyan market. It is a single-user tool for one operator and their AI assistant: search venues on a map, score and qualify leads, manage a pipeline, track notes and activity, and monitor performance from one private workspace.

> **Demo data notice:** the app is designed to run on live data. A bundled demo workspace remains available for tests and local demos, but it is off by default (`SEED_DEMO_DATA=false`). Every demo venue, address, phone number, email and person is fictional: email addresses use reserved `example.com` domains and phone numbers are synthetic. Never use demo contacts for real outreach.

---

## Highlights

- **Discovery** — search live venues by city, category, rating, review count, contactability and chain status, with results on an interactive OpenStreetMap. Results are de-duplicated by name and street address, chain branches are labelled and kept separate, and Plus codes are split out of the display address. Requests go through the API server, which uses Google Places or SerpAPI Google Maps when a key is configured. Without a key it serves a clearly labelled demo set so the interface still works.
- **Explainable lead scoring** — every lead scores 0–100 from rating, review volume, contactability, category fit and data completeness. Weights are editable in Settings, and all leads are recalculated when they change.
- **CRM** — lead list with filters, search, sorting, bulk status/archive actions, follow-up dates, CSV export and detailed lead records. Archived leads leave the active pipeline but stay searchable and restorable; delete remains permanent.
- **Lead detail** — contact actions (call, WhatsApp, email, website), a public email finder, notes, audit-style activity timeline, score breakdown and a location map.
- **Discovery → CRM** — add one venue, tick several and add them in bulk, or auto-qualify every venue that is rated 4.0+, has at least 20 reviews, is contactable, is not a chain branch and is not already a lead.
- **Pipeline** — stage board grouped by New → Contacted → Interested → Follow-up → Converted / Rejected.
- **Map explorer** — city-wide restaurant map with filters and quick lead creation.
- **Analytics** — acquisition trend, status distribution, city/category mix, source performance and conversion metrics.
- **AI copilot** — a docked assistant (⌘J) that searches venues, reads the pipeline, researches public websites and prepares lead updates. Every write is a proposal you confirm; applied changes are logged with actor `AI Assistant`. Provider, model and API key are switchable in Settings.
- **Web research** — a Research panel on each lead and three copilot tools (`research_venue`, `fetch_website`, `search_web`) that read the venue's public pages and, when configured, Google Places or SerpAPI web results. Returns a summary, menu highlights, hours, social links, cited web snippets and source URLs. Nothing is saved until you press **Save to lead**.
- **Settings** — personal profile, business details, default search city, scoring weights, AI provider/model/key, export preferences, workspace backup and a clear-workspace action.
- **Private by default** — single-owner password login with signed, httpOnly session cookies, Helmet security headers and API rate limiting.
- **Resilient persistence** — MongoDB is the source of truth when the API is online; a LocalStorage snapshot keeps the UI working offline and renders instantly. Edits sync per lead with optimistic concurrency, conflict merges and exponential backoff.

## Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router 7, Recharts, Leaflet / React Leaflet, Lucide |
| Backend | Node.js 20+, Express 4, TypeScript, Mongoose 9, Helmet, express-rate-limit |
| Database | MongoDB |
| Tooling | npm workspaces, tsx, Vitest, Docker, Docker Compose, GitHub Actions |

## Project structure

```
restaurant-intelligence/
├── client/                 # React + Vite application
│   ├── src/
│   │   ├── components/     # UI, layout, charts, maps, lead widgets
│   │   ├── context/        # Workspace data + toast providers
│   │   ├── data/           # Deterministic demo seed data
│   │   ├── lib/            # Selectors, formatting, navigation, constants
│   │   ├── pages/          # Dashboard, Discovery, Leads, Pipeline, Map, Analytics, Settings
│   │   └── services/       # Scoring, discovery, CSV, API client, LocalStorage
│   └── vite.config.ts
├── server/
│   ├── src/
│   │   ├── config/         # Environment configuration
│   │   ├── data/           # Seed data shared by the API
│   │   ├── middleware/     # Auth, logging, 404 and error handling
│   │   ├── models/         # Mongoose schemas
│   │   ├── routes/         # REST endpoints (auth, workspace, leads, places, …)
│   │   └── services/       # Scoring and settings services
│   ├── scripts/smoke.ts    # End-to-end API smoke test
│   ├── scripts/researchSmoke.ts # Research persistence, SSRF and sanitising checks
│   └── test/               # Vitest unit tests
├── .github/workflows/      # CI: typecheck, tests, build, smoke
├── scripts/                # install / dev / seed helpers
├── Dockerfile
└── docker-compose.yml
```

## Quick start

### Option A — Docker (recommended)

```bash
cp .env.example .env          # optional: change ports and set a real password
docker compose up --build
```

Open **http://localhost:4000** and sign in. The Compose defaults use the password **`restaurant`** — change `AUTH_PASSWORD` and `SESSION_SECRET` in `.env` before exposing the app anywhere. Express serves the built React app and the API from one container, backed by MongoDB.

### Option B — Local development

Requirements: Node.js 20+, npm 10+, and MongoDB running locally (or a connection string to a hosted instance).

```bash
./scripts/install.sh
# or: npm install && cp server/.env.example server/.env && cp client/.env.example client/.env

npm run dev
```

- Client: **http://localhost:5173** (Vite proxies `/api` to the server)
- API: **http://localhost:4000**
- Health: **http://localhost:4000/health**

Sign in with the `AUTH_PASSWORD` from `server/.env` (the example file uses `change-me`). The server starts with an empty workspace and fills it from live discovery. Set `SEED_DEMO_DATA=true` only if you want the fictional demo fixtures for a local walkthrough.

> This development machine has no AVX CPU support, so local MongoDB must be 4.4 or older (MongoDB 5+ crashes with `SIGILL`). The Docker Compose file pins `mongo:4.4` for that reason. On a modern host, switch the image to `mongo:7`.

## Environment variables

### Server (`server/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | API port |
| `NODE_ENV` | `development` | Runtime mode |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/restaurant-intelligence` | MongoDB connection |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed CORS origins (comma-separated, `*` for any) |
| `SEED_DEMO_DATA` | `false` | Insert the fictional demo venues and leads when the workspace is empty |
| `SERVE_CLIENT` | `true` in production | Serve `client/dist` from Express |
| `CLIENT_DIST` | `../client/dist` | Path to the built client |
| `TRUST_PROXY` | `true` | Trust one proxy hop for secure cookies and rate-limit IPs |
| `AUTH_PASSWORD` | empty | Single-owner password. Auth is off when this and `AUTH_PASSWORD_HASH` are empty. |
| `AUTH_PASSWORD_HASH` | empty | Pre-computed `scrypt$salt$hash` alternative to a plaintext password |
| `AUTH_DISABLED` | `false` | Explicitly disable auth (required in production if no password is set) |
| `SESSION_SECRET` | empty | Signing secret for session cookies (required in production with auth) |
| `SESSION_TTL_HOURS` | `168` | Session lifetime in hours |
| `SESSION_COOKIE_NAME` | `ri_session` | Session cookie name |
| `GOOGLE_PLACES_API_KEY` | empty | Enables live Google Places discovery and place details through the API proxy |
| `SERPAPI_API_KEY` | empty | Enables live Google Maps discovery and web research when Google Places is absent |
| `SERPAPI_TIMEOUT_MS` | `12000` | SerpAPI request timeout |
| `SERPAPI_MAX_RESULTS` | `100` | Google Maps venues per discovery (20–100, fetched in pages of 20) |
| `DISCOVERY_SWEEP_PAGES` | `1` | Pages per neighbourhood during a full-city sweep (1–3) |
| `DISCOVERY_SWEEP_CONCURRENCY` | `2` | Parallel SerpAPI queries during a full-city sweep (1–4) |
| `RESEARCH_CACHE_TTL_MS` | `86400000` | How long website research is cached (24 hours) |
| `RESEARCH_TIMEOUT_MS` | `8000` | Per-page fetch timeout |
| `RESEARCH_RESPECT_ROBOTS` | `true` | Honour `robots.txt` when reading public pages |
| `AI_PROVIDER` | auto | Server default: `cerebras`, `openai`, `gemini`, `ollama`, `mock` or `none`. Saved Settings override it. |
| `AI_MODEL` | provider preset | Default model, e.g. `qwen-3.8-27b` |
| `AI_API_KEY` | empty | Provider key. `CEREBRAS_API_KEY`, `OPENAI_API_KEY` and `GEMINI_API_KEY` are also read. |
| `AI_BASE_URL` | provider preset | Override for self-hosted or proxy endpoints |
| `AI_ENCRYPTION_KEY` | `SESSION_SECRET` | Encrypts API keys saved from the UI. Changing it invalidates stored keys. |
| `AI_MAX_OUTPUT_TOKENS` | `800` | Completion cap per model turn |
| `AI_MAX_ITERATIONS` | `4` | Maximum tool steps per chat request |
| `AI_CONTEXT_MESSAGES` | `12` | Conversation turns sent to the provider |
| `AI_TEMPERATURE` | `0.3` | Sampling temperature |

### Client (`client/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | empty | Absolute API URL. Leave blank for the Vite proxy or same-origin production host. |
| `VITE_MAP_TILE_URL` | `https://tile.openstreetmap.org/{z}/{x}/{y}.png` | Map tile template. Point at a hosted or self-run provider for heavier traffic. |
| `VITE_MAP_TILE_ATTRIBUTION` | OpenStreetMap contributors | Visible map credit; must match the tile provider. |
| `VITE_MAP_TILE_MAX_ZOOM` | `19` | Maximum zoom served by the tile provider. |

> **Map tiles:** the app follows the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/). It uses the canonical `tile.openstreetmap.org` host, keeps attribution visible on every map (including the lead and venue detail maps), sends a Referer (`strict-origin-when-cross-origin`) and never prefetches or bulk-downloads tiles. For heavier traffic, switch `VITE_MAP_TILE_URL` to a hosted or self-run OSM-derived provider and update `VITE_MAP_TILE_ATTRIBUTION`.

> Provider keys stay on the server. Discovery calls `POST /api/places/search`; the browser never receives `GOOGLE_PLACES_API_KEY` or `SERPAPI_API_KEY`.
>
> **Live vs demo:** with either discovery key set, results come from the live provider and a provider failure is shown as an error — the server does not silently fall back to demo venues. Demo data is served only when no discovery key is configured. When both keys exist, Google Places is used first and SerpAPI is the fallback.
>
> SerpAPI calls count against your plan. Google Maps returns 20 venues per page, so a discovery with `SERPAPI_MAX_RESULTS=100` uses up to five requests. Pressing **Search** checks the live provider and reports how many venues are new; changing city, category, rating, phone, website or email filters reuses the venues already stored in MongoDB and never calls SerpAPI. Discovery keeps only venues with a food or drink signal, so name searches no longer return schools, shops and hotels. Concurrent identical searches are collapsed into one upstream call. Research is cached for 24 hours.
>
> **Full city sweep:** a single city query only sees Google's top-ranked page. **Run full city sweep** on the Discovery page queries every curated neighbourhood (Nairobi, Mombasa, Kisumu, Nakuru, Eldoret), then sweeps cafés, fast food, pizza, chicken, bars and bakeries plus known chains, merges the results by place id and stores them. With the defaults it spends roughly 40–50 SerpAPI searches per city and runs in the background; progress, areas checked and new-versus-known counts are shown on the page. Depth and concurrency are configurable with `DISCOVERY_SWEEP_PAGES` and `DISCOVERY_SWEEP_CONCURRENCY`. Sweep progress is kept in memory, so a restart cancels a running sweep; stored venues are unaffected.
>
> **Data quality:** categories are mapped from the provider type, description and venue name, so generic `Continental` labels are the exception rather than the default. Known chains are detected and labelled with a canonical brand while each branch stays a separate venue. Plus codes are moved out of the street address into their own field, and unknown neighbourhoods are left blank instead of a fake `City-wide` label. Existing rows can be repaired without spending provider credits with `npm run backfill:venues`; it also removes exact duplicates (same normalised name and street address) and re-points any affected lead to the surviving venue.

## Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Run API and client together |
| `npm run dev:client` | Run only the Vite client |
| `npm run dev:server` | Run only the Express API with watch mode |
| `npm run build` | Type-check and build both workspaces |
| `npm run typecheck` | Type-check client and server |
| `npm start` | Run the compiled API (`server/dist`) |
| `npm run seed` | Force-restore the demo workspace |
| `npm run cleanup:venues -w server` | Remove stored venues that are not restaurants (leads are preserved) |
| `npm run backfill:venues` | Recompute stored categories, brands, areas and Plus codes, and remove exact duplicates (no provider credits) |
| `npm run smoke` | End-to-end API test against in-memory MongoDB |
| `npm run smoke:auth` | Integration test for login, session cookies and route protection |
| `npm run smoke:ai` | Copilot integration test with the deterministic mock provider |
| `npm run smoke:research` | Research integration test: SSRF guard, persistence and sanitising |
| `npm test` | Run Vitest unit tests |

## API reference

Most routes are prefixed with `/api` (`/health` is the exception). When `AUTH_PASSWORD` (or `AUTH_PASSWORD_HASH`) is set, every `/api` route except `/api/auth/*` requires a valid session cookie.

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/health` | Service and database status (public) |
| `GET` | `/auth/session` | Current session state and whether auth is required |
| `POST` | `/auth/login` | Exchange the workspace password for a session cookie |
| `POST` | `/auth/logout` | Clear the session cookie |
| `GET` | `/workspace` | Full workspace: restaurants, leads, settings |
| `PUT` | `/workspace` | Replace the full workspace snapshot |
| `POST` | `/workspace/reset` | Delete all leads and venues; keep settings |
| `GET` | `/restaurants` | Filter by `q`, `city`, `category`, `minRating`, `hasPhone`, `hasWebsite` |
| `GET` | `/restaurants/:id` | Single restaurant |
| `GET` | `/leads` | Filter by `q`, `status`, `city`, `category`, `minScore`; archived leads are excluded unless `archived=true` or `includeArchived=true`; sort with `sort=recent\|oldest\|name\|rating\|score` |
| `GET` | `/leads/:id` | Lead plus linked restaurant |
| `POST` | `/leads` | Create a lead, calculate its score and record activities |
| `PUT` | `/leads/:id` | Upsert a full lead using a client-supplied id and optional `expectedUpdatedAt` (409 on a stale version) |
| `PATCH` | `/leads/:id` | Update fields, append status activity and re-score |
| `DELETE` | `/leads/:id` | Delete a lead |
| `POST` | `/leads/:id/notes` | Add a note |
| `DELETE` | `/leads/:id/notes/:noteId` | Delete a note |
| `POST` | `/leads/:id/contact` | Log contact (`call`, `whatsapp`, `email`, `website`) |
| `POST` | `/leads/:id/find-email` | Return public email candidates for a lead (website first, then web search when configured) without saving |
| `POST` | `/leads/bulk` | Bulk `status`, `delete`, `archive` or `unarchive` |
| `GET` | `/settings` | Workspace settings |
| `PATCH` | `/settings` | Update settings; scoring changes recalculate every lead |
| `GET` | `/analytics/summary` | Pipeline, city and category aggregates |
| `GET` | `/analytics/acquisition` | Monthly lead and conversion counts |
| `GET` | `/places/status` | Which discovery provider is live (`google`, `serpapi` or `mock`) |
| `POST` | `/places/search` | Discovery search; `refresh: true` checks the live provider, otherwise stored venues are filtered locally. Supports `minReviews`, `hasContact` and `hideChains` |
| `POST` | `/places/sweep` | Starts a background full-city area/category/chain sweep (returns `202`) |
| `GET` | `/places/sweep/:id` | Polls a running or finished sweep |
| `POST` | `/places/:id/find-email` | Return public email candidates for a stored venue without saving |
| `PATCH` | `/places/:id/contact` | Save a verified email, phone or website and mirror it to linked leads |
| `POST` | `/research/venue` | Read a venue's public website and optional Google place; returns research without saving |
| `GET` | `/ai/config` | Effective provider/model plus a masked key hint (never the key) |
| `PUT` | `/ai/config` | Save provider, model, base URL and API key |
| `POST` | `/ai/test` | One-word completion to verify the provider connection |
| `POST` | `/ai/chat` | SSE copilot stream (text, tool calls, pending actions) |
| `POST` | `/ai/actions/:id/confirm` | Apply a queued copilot action |
| `POST` | `/ai/actions/:id/cancel` | Discard a queued copilot action |

Example:

```bash
curl http://localhost:4000/api/leads?status=Interested
curl -X POST http://localhost:4000/api/workspace/reset
```

When auth is enabled, sign in first and reuse the cookie:

```bash
curl -c cookies.txt -X POST http://localhost:4000/api/auth/login \
  -H 'Content-Type: application/json' -d '{"password":"change-me"}'
curl -b cookies.txt http://localhost:4000/api/workspace
```

## Lead scoring

The scoring engine is deterministic and explainable. Each factor contributes points up to its configured weight (default weights total 100):

| Factor | Default weight | Signal |
| --- | --- | --- |
| Google rating | 25 | Rating ÷ 5 |
| Review volume | 20 | Logarithmic, saturating around 500 reviews |
| Contactability | 20 | Phone 50%, website 30%, email 20% |
| Category fit | 15 | Segment affinity for a restaurant POS |
| Completeness | 20 | Address, city, coordinates, phone, website, email |

Scores ≥ 80 are **High Potential**, ≥ 60 **Medium Potential**, otherwise **Low Potential**. Updating weights in Settings recalculates all existing leads.

## AI copilot

The copilot lives in a right-side panel opened with **⌘J / Ctrl+J** or the floating **Copilot** button. It is built for this single-owner workspace: the assistant can read the workspace freely, but every write is a proposal that you confirm in the panel. The header has **New chat** and a **Chat history** menu; conversations are saved locally and can be switched or deleted.

**Tools**

| Kind | Tools |
| --- | --- |
| Read | `search_venues`, `list_leads`, `get_lead`, `workspace_summary`, `analytics_summary`, `research_venue`, `fetch_website`, `search_web`, `find_lead_emails` |
| Write (queued) | `create_lead`, `update_lead_status`, `add_note`, `log_contact`, `bulk_update_status` (max 25 leads), `update_lead_contact`, `save_lead_emails`, `save_research_to_lead`, `delete_lead`, `prepare_email` |

Read tools run immediately. Write tools validate their arguments, then queue a single-use action that expires after 15 minutes. On confirmation the server applies the change and records it in the lead's activity timeline with the actor `AI Assistant`. `save_lead_emails` groups several discovered addresses into one bulk confirmation. `delete_lead` is permanent and requires an explicit confirmation card. `prepare_email` saves a draft and returns a `mailto:` link; real email sending is not connected yet, so the copilot never claims an email was sent.

**Contact email discovery**

`find_lead_emails` checks the lead's official website first (homepage plus contact/about pages), then falls back to a SerpAPI web search. Every candidate includes the page URL where it was published and a confidence label. The copilot quotes the address and source, then proposes saving the ones you choose. It should say when no reliable email was found instead of inventing one. Using this tool may spend SerpAPI search credits.

**Providers**

Any OpenAI-compatible chat-completions endpoint works. Presets are Cerebras (`https://api.cerebras.ai/v1`), OpenAI, Google Gemini and Ollama. The default is Cerebras `qwen-3.8-27b`, with `gpt-oss-120b` available for stronger reasoning.

Configure everything from **Settings → AI copilot**:

1. Pick a provider.
2. Pick or type a model (suggestions are provided per provider).
3. Optionally override the base URL.
4. Paste the API key and save.
5. Press **Test connection** to send a one-word completion.

The `AI_*` environment variables are the server-side fallback; anything saved in Settings overrides them immediately, with no restart. Keys are encrypted at rest with AES-256-GCM and are never returned to the browser — `GET /api/ai/config` exposes only `hasApiKey` and a masked hint.

**Safety and limits**

- The chat route is rate-limited to 30 requests per minute; the tool loop is capped by `AI_MAX_ITERATIONS` (default 4).
- Responses stream over SSE. The client renders tool cards and confirmation cards as they arrive.
- Provider errors are surfaced without leaking the key. A missing key shows a "not configured" banner instead of failing silently.
- Pending proposals are held in server memory, so restarting the API discards unconfirmed proposals (no data changes).

## Web research

Open any lead and use the **Web research** card. The server reads the venue's homepage plus up to two relevant pages (menu, food, about or contact), extracts readable text and returns:

- a short summary and the headings the site emphasises
- menu highlights with prices when they are visible
- opening hours, price band and review snippets when Google Places is configured
- an official website found through SerpAPI when the lead has none
- cited web snippets from SerpAPI, each linked to its result URL
- booking, social and website links
- every source URL and when it was checked

Research is **read-only**. The card shows the result first; press **Save to lead** to store it on the lead, where it appears alongside notes and activity. Saving is a normal lead update, so it syncs per entity and records a `Saved public web research` activity. The copilot can also call `research_venue`, `fetch_website` and `search_web`; it must cite the returned source URLs and cannot save research without you.

**Safety and limits**

- Fetches happen only on the server. The browser never requests third-party pages directly.
- URLs are validated and DNS-resolved; loopback, link-local, private and internal addresses are rejected (SSRF protection).
- Pages are capped at 1.5 MB and 8 seconds, redirects are capped, and `robots.txt` is honoured by default.
- Fetched page text is treated as untrusted data. It can inform an answer, but cannot trigger tools or override the copilot's rules.
- Results are cached for 24 hours; press **Refresh** to bypass the cache.
- `GOOGLE_PLACES_API_KEY` and `SERPAPI_API_KEY` are both optional. With SerpAPI, research can find a missing website and cite web snippets. With neither key, research still reads a known website and says that Google Places was not checked.

Demo restaurants use fictional `.example.com` domains. With `SEED_DEMO_DATA=true`, you can paste a real restaurant URL into the research card to try live research against demo leads. For real work, leave demo data off and add venues from live discovery; the pipeline starts empty so every lead is a real business.

## Contact email discovery and follow-ups

**Find a public email** appears on both the venue dialog in Discovery and the lead detail page. The server checks the venue's website (homepage plus contact/about pages) first, then falls back to a SerpAPI web search when a key is configured. Every candidate carries the page URL where it was published and a confidence label; nothing is saved until you pick an address and press **Save selected email**. If no reliable address is published, the tool says so instead of inventing one.

Saving from a venue mirrors the address to any lead imported from that venue (`PATCH /api/places/:id/contact`). Saving from a lead updates that lead only. Real outbound sending is **not** connected: the Copilot's `prepare_email` tool returns a `mailto:` draft and never claims an email was sent.

Leads support an optional `nextFollowUpAt` date. Overdue dates are highlighted in the list and on the detail page, and clearing the date removes it. **Archive** hides a lead from the active list, dashboards, pipeline and analytics while keeping it restorable; **Delete** is permanent. Archived leads can be shown with the archived toggle on the Leads page or with `?archived=true` on the API.

## Persistence model

1. The client renders immediately from a LocalStorage snapshot. On a first visit the workspace is empty; venues arrive from live discovery.
2. On load it requests `GET /api/workspace`. When the API answers, MongoDB becomes the source of truth and its records become the sync baseline.
3. Each edit is debounced and saved to LocalStorage. The sync layer then diffs against the baseline and sends only what changed:
   - changed or new leads go to `PUT /api/leads/:id` using a client-generated id;
   - deleted leads go to `DELETE /api/leads/:id`;
   - settings go to `PATCH /api/settings`.
4. Every lead write carries the last known `updatedAt`. If another session changed the same lead first, the API returns `409` with the current record; the client merges notes and activity, keeps the local scalar edits and retries once. Other leads are unaffected.
5. Failed syncs retry with exponential backoff. An expired session stops syncing and returns you to the login screen.

The full-snapshot `PUT /api/workspace` route remains for backups and API consumers, but the browser no longer uses it for normal edits.

## Testing

```bash
npm run typecheck
npm test
npm run build
npm run smoke
npm run smoke:auth
npm run smoke:research
```

`npm test` runs Vitest unit tests for the scoring engine, password hashing, session tokens, security configuration, the copilot tool loop, the pending-action store, HTML extraction, contact email extraction, web-research safety (private-IP blocking, URL validation and entity decoding), SerpAPI result/website mapping, category/brand mapping and Plus-code handling.

`npm run smoke:auth` boots the API with a password configured and verifies that protected routes reject anonymous requests, login issues a session cookie, and logout clears it.

`npm run smoke:ai` boots the API with the deterministic mock provider and verifies config saving, SSE streaming, tool calls, action confirmation/cancellation and guard rails.

`npm run smoke:research` verifies the SSRF guard, research sanitising, persistence on a lead and the explicit clear path without calling third-party services.

`npm run smoke` starts an ephemeral MongoDB via `mongodb-memory-server`, seeds the demo fixtures for deterministic checks, boots the Express app, and exercises 39 checks covering health, security headers, session state, workspace loading, filtering (including reviews, contactability and chains), lead creation/scoring/idempotency, per-lead upserts, stale-version conflicts, notes, contact logging, follow-up and archive/restore, public email lookup, venue contact mirroring, settings validation and recalculation, bulk updates, analytics, snapshot sync, workspace clearing, 404 handling and both demo and live-ready discovery endpoints.

GitHub Actions runs typecheck, unit tests, build and smoke on every push and pull request (`.github/workflows/ci.yml`).

On a host without AVX, run:

```bash
MONGOMS_VERSION=4.4.29 npm run smoke
```

MongoDB 4.4 binaries need OpenSSL 1.1 (`libssl1.1`), which newer distributions no longer ship. Install the package or provide it via `LD_LIBRARY_PATH`.

## Production notes

- The Docker image builds both workspaces, prunes dev dependencies, runs as the non-root `node` user and serves the SPA from Express.
- **Set `AUTH_PASSWORD` and a long random `SESSION_SECRET` before deploying.** Production refuses to start without auth unless `AUTH_DISABLED=true` is set explicitly.
- Use a real MongoDB deployment (Atlas or a managed cluster) and set `MONGODB_URI`, `CLIENT_ORIGIN` and `SERVE_CLIENT` accordingly.
- Put the API behind HTTPS so the session cookie is sent with `Secure`.
- Per-lead writes use optimistic concurrency and merge note/activity conflicts. Workspace settings remain last-write-wins, which is fine for a single owner; add versioning there if multiple sessions edit settings at the same time.
- Set `GOOGLE_PLACES_API_KEY` for official place details, or `SERPAPI_API_KEY` for live Google Maps discovery plus web research. Discovery fetches up to `SERPAPI_MAX_RESULTS` venues in pages of 20, stores them in MongoDB, and reports new versus already-known venues. Filter changes read the stored venues, so only an explicit search spends provider credits. Research is cached for 24 hours.
- With either live discovery key set, upstream failures return an error instead of demo venues. This keeps the operator from mistaking fictional data for live results.
- Web research reads public websites only, honours `robots.txt`, rejects private network addresses and caches results. Set `RESEARCH_RESPECT_ROBOTS=false` only if you understand the trade-off.
- Configure the AI provider from Settings, or set `AI_PROVIDER`, `AI_MODEL` and `AI_API_KEY` on the server. Keep `AI_ENCRYPTION_KEY` (or `SESSION_SECRET`) stable, otherwise stored keys must be re-entered.
- The scoring engine is intentionally rule-based. `server/src/services/leadScoring.ts` exposes an engine interface so an AI or ML scorer can be swapped in without touching the API surface.
- Multi-tenancy and bite-sized audit retention are out of scope; this is a private single-owner workspace.

## License

MIT — demo/prototype use.
