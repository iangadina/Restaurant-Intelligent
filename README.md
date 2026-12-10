# Restaurant Intelligence

A full-stack workspace for restaurant discovery and lead management, built around the Kenyan market. It is a single-user tool for one operator and their AI assistant: search venues on a map, score and qualify leads, manage a pipeline, track notes and activity, and monitor performance from one private workspace.

> **Demo data notice:** every venue, address, phone number, email and person in this project is fictional. Email addresses use reserved `example.com` domains and phone numbers are synthetic. Nothing here is intended for real outreach.

---

## Highlights

- **Discovery** — search the bundled 40-venue dataset by city, category, rating and contactability, with results on an interactive OpenStreetMap. Requests go through the API server, which switches to live Google Places automatically when `GOOGLE_PLACES_API_KEY` is set.
- **Explainable lead scoring** — every lead scores 0–100 from rating, review volume, contactability, category fit and data completeness. Weights are editable in Settings, and all leads are recalculated when they change.
- **CRM** — lead list with filters, search, sorting, bulk status actions, CSV export and detailed lead records.
- **Lead detail** — contact actions (call, WhatsApp, email, website), notes, audit-style activity timeline, score breakdown and a location map.
- **Pipeline** — stage board grouped by New → Contacted → Interested → Follow-up → Converted / Rejected.
- **Map explorer** — city-wide restaurant map with filters and quick lead creation.
- **Analytics** — acquisition trend, status distribution, city/category mix, source performance and conversion metrics.
- **Settings** — personal profile, business details, default search city, scoring weights, export preferences, workspace backup and demo reset.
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

Sign in with the `AUTH_PASSWORD` from `server/.env` (the example file uses `change-me`). The server inserts the demo workspace automatically on first start (`SEED_ON_START=true`).

> This development machine has no AVX CPU support, so local MongoDB must be 4.4 or older (MongoDB 5+ crashes with `SIGILL`). The Docker Compose file pins `mongo:4.4` for that reason. On a modern host, switch the image to `mongo:7`.

## Environment variables

### Server (`server/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | API port |
| `NODE_ENV` | `development` | Runtime mode |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/restaurant-intelligence` | MongoDB connection |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed CORS origins (comma-separated, `*` for any) |
| `SEED_ON_START` | `true` | Insert demo data when the workspace is empty |
| `SERVE_CLIENT` | `true` in production | Serve `client/dist` from Express |
| `CLIENT_DIST` | `../client/dist` | Path to the built client |
| `TRUST_PROXY` | `true` | Trust one proxy hop for secure cookies and rate-limit IPs |
| `AUTH_PASSWORD` | empty | Single-owner password. Auth is off when this and `AUTH_PASSWORD_HASH` are empty. |
| `AUTH_PASSWORD_HASH` | empty | Pre-computed `scrypt$salt$hash` alternative to a plaintext password |
| `AUTH_DISABLED` | `false` | Explicitly disable auth (required in production if no password is set) |
| `SESSION_SECRET` | empty | Signing secret for session cookies (required in production with auth) |
| `SESSION_TTL_HOURS` | `168` | Session lifetime in hours |
| `SESSION_COOKIE_NAME` | `ri_session` | Session cookie name |
| `GOOGLE_PLACES_API_KEY` | empty | Enables live Google Places discovery through the API proxy |
| `PLACES_CACHE_TTL_MS` | `300000` | In-memory discovery cache lifetime |

### Client (`client/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | empty | Absolute API URL. Leave blank for the Vite proxy or same-origin production host. |

> The Google Places key stays on the server. Discovery calls `POST /api/places/search`; the browser never receives the key.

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
| `npm run smoke` | End-to-end API test against in-memory MongoDB |
| `npm run smoke:auth` | Integration test for login, session cookies and route protection |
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
| `POST` | `/workspace/reset` | Re-seed the demo workspace |
| `GET` | `/restaurants` | Filter by `q`, `city`, `category`, `minRating`, `hasPhone`, `hasWebsite` |
| `GET` | `/restaurants/:id` | Single restaurant |
| `GET` | `/leads` | Filter by `q`, `status`, `city`, `category`, `minScore`; sort with `sort=recent\|oldest\|name\|rating\|score` |
| `GET` | `/leads/:id` | Lead plus linked restaurant |
| `POST` | `/leads` | Create a lead, calculate its score and record activities |
| `PUT` | `/leads/:id` | Upsert a full lead using a client-supplied id and optional `expectedUpdatedAt` (409 on a stale version) |
| `PATCH` | `/leads/:id` | Update fields, append status activity and re-score |
| `DELETE` | `/leads/:id` | Delete a lead |
| `POST` | `/leads/:id/notes` | Add a note |
| `DELETE` | `/leads/:id/notes/:noteId` | Delete a note |
| `POST` | `/leads/:id/contact` | Log contact (`call`, `whatsapp`, `email`, `website`) |
| `POST` | `/leads/bulk` | Bulk `status` or `delete` |
| `GET` | `/settings` | Workspace settings |
| `PATCH` | `/settings` | Update settings; scoring changes recalculate every lead |
| `GET` | `/analytics/summary` | Pipeline, city and category aggregates |
| `GET` | `/analytics/acquisition` | Monthly lead and conversion counts |
| `GET` | `/places/status` | Whether live Google Places is configured |
| `POST` | `/places/search` | Discovery search: live when a key exists, demo data otherwise |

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

## Persistence model

1. The client renders immediately from a LocalStorage snapshot, falling back to bundled demo data on first visit.
2. On load it requests `GET /api/workspace`. When the API answers, MongoDB becomes the source of truth and its records become the sync baseline.
3. Each edit is debounced and saved to LocalStorage. The sync layer then diffs against the baseline and sends only what changed:
   - changed or new leads go to `PUT /api/leads/:id` using a client-generated id;
   - deleted leads go to `DELETE /api/leads/:id`;
   - settings go to `PATCH /api/settings`.
4. Every lead write carries the last known `updatedAt`. If another session changed the same lead first, the API returns `409` with the current record; the client merges notes and activity, keeps the local scalar edits and retries once. Other leads are unaffected.
5. Failed syncs retry with exponential backoff. An expired session stops syncing and returns you to the login screen.

The full-snapshot `PUT /api/workspace` route remains for demo resets and API consumers, but the browser no longer uses it for normal edits.

## Testing

```bash
npm run typecheck
npm test
npm run build
npm run smoke
npm run smoke:auth
```

`npm test` runs Vitest unit tests for the scoring engine, password hashing, session tokens and security configuration.

`npm run smoke:auth` boots the API with a password configured and verifies that protected routes reject anonymous requests, login issues a session cookie, and logout clears it.

`npm run smoke` starts an ephemeral MongoDB via `mongodb-memory-server`, seeds it, boots the Express app, and exercises 26 checks covering health, session state, workspace loading, filtering, lead creation/scoring/idempotency, per-lead upserts, stale-version conflicts, notes, contact logging, settings validation and recalculation, bulk updates, analytics, snapshot sync, reset, 404 handling and both demo and live-ready discovery endpoints.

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
- Set `GOOGLE_PLACES_API_KEY` to enable live discovery. Results are cached in memory for five minutes to limit quota use.
- The scoring engine is intentionally rule-based. `server/src/services/leadScoring.ts` exposes an engine interface so an AI or ML scorer can be swapped in without touching the API surface.
- Multi-tenancy and bite-sized audit retention are out of scope; this is a private single-owner workspace.

## License

MIT — demo/prototype use.
