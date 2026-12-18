# VentureBid progress

## Phase 1 — Project foundation

Verification date: 18 December 2026.

### Completed

- React account portal with registration, login, a protected profile editor, session restore, logout, and optional Google Identity Services and Cloudinary integration.
- Password recovery UI and API accept an email OTP, new password, and confirmation. Redis stores an expiring HMAC code; successful resets update the bcrypt hash and revoke existing sessions.
- Express `/api/v1` with authentication, profile, avatar, liveness, and readiness endpoints. Helmet, exact-origin CORS, CSRF checks, Zod validation, Redis-backed rate limits, and centralized public errors.
- PostgreSQL migration for users, sessions, and hashed refresh tokens. Prisma supports local migration development and release deployment.
- BullMQ worker schedules and runs PostgreSQL cleanup for expired sessions. The same backend image can run the API or worker.
- Environment examples, Docker Compose, Dockerfile, Vercel routing config, and k6 smoke script. See the [project overview](README.md) and [database architecture](docs/database-architecture.md).

### Verification

| Check                                           | Status     | Evidence                                                                                                                                                                                                                                  |
| ----------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Registration and duplicate email rejection      | PASS       | Supertest with PostgreSQL verified normalization, a stored bcrypt hash, private response fields, and a 409 on duplicate email.                                                                                                            |
| Password login and incorrect password rejection | PASS       | Supertest verified successful login, the current-user endpoint, and 401 on incorrect credentials.                                                                                                                                         |
| Password reset implementation                   | NOT TESTED | Added email OTP issue/verify routes, Redis TTL and attempt cap, password confirmation, password hash update, and session revocation. No reset-flow test was run for this update.                                                                   |
| Live password reset email                        | BLOCKED    | SMTP settings are not present in the local backend environment. Configure the `SMTP_*` values from `backend/.env.example` to send real email.                                                                                                     |
| JWT verification and expiry                     | PASS       | Vitest exercised good signatures, wrong signatures and audiences, separate token types, and expired access and refresh tokens.                                                                                                            |
| Refresh token rotation and replay               | PASS       | Supertest verified replacement, hashed storage, one success under concurrent refresh, and replay revocation.                                                                                                                              |
| Logout and session revocation                   | PASS       | Supertest verified cookie clearing and revocation of the current access and refresh tokens while a separate session remained valid.                                                                                                       |
| Protected routes, CSRF and rate limits          | PASS       | Supertest covered missing and invalid bearer tokens, disallowed origins and missing custom headers, CORS preflight, HTTP 429, and the Redis counter TTL.                                                                                  |
| Google OAuth boundary                           | PASS       | Mocked Google SDK checked the audience argument. API tests verified invalid and unverified credentials, collision rejection, sign-in by verified subject, and new-account email policy.                                                   |
| Live Google OAuth                               | BLOCKED    | No Google OAuth web client configuration was available for a live test.                                                                                                                                                                   |
| Profile ownership and avatar boundary           | PASS       | Supertest verified per-user editing, rejection of ownership fields and corrupt images, conversion to WebP, and replacement cleanup. Vitest verified the mocked Cloudinary SDK calls.                                                      |
| Live Cloudinary upload                          | BLOCKED    | No Cloudinary credentials were available for a live upload or deletion.                                                                                                                                                                   |
| PostgreSQL, Redis and migrations                | PASS       | The pgvector-capable PostgreSQL 17 and Redis 7.4 containers were healthy. API readiness returned both dependencies up, Redis returned PONG, the migration applied to development and test databases, and Prisma reported no schema drift. |
| React UI tests                                  | PASS       | React Testing Library exercised sign-in, restore, logout, and recovery from an API outage.                                                                                                                                                |
| Browser account flow                            | PASS       | Playwright Chromium registered a test user, edited a profile, reloaded with the session intact, signed out, and verified protection.                                                                                                      |
| Frontend build and lint                         | PASS       | Vite built a production bundle and ESLint passed.                                                                                                                                                                                         |
| Worker                                          | PASS       | A BullMQ job purged a disposable expired session and retained an active session.                                                                                                                                                          |
| Backend Docker image and k6                     | PASS       | The final image built and reached readiness in production mode. A 10-second, two-VU smoke test passed all 40 liveness and readiness checks with zero failed HTTP requests.                                                                |
| Hosted deployment                               | NOT TESTED | Verification ran locally.                                                                                                                                                                                                                 |

Vitest totals were 11 backend tests, 3 React tests, and 8 API integration tests. Playwright passed its 1 browser test.

ESLint and Prettier passed. A local Chromium smoke check also rendered the sign-in screen at the development URL. npm validated the lockfile with `npm ci --dry-run`, and `npm audit` reported zero vulnerabilities.

### Decisions and known limitations

- One user can participate in all marketplace roles. The database is authoritative for session state. A refresh replay revokes its session, and a short-lived access token is checked against that session on protected requests.
- Google sign-in uses the stable Google subject for returning users. Verified Gmail and Google Workspace email matches link to an existing account transactionally; non-authoritative email matches and conflicting Google identities are rejected.
- Avatar replacement uses a unique object ID and locks the user row during metadata updates. A Cloudinary cleanup failure is logged and can leave an unreferenced provider object.
- The lockfile pins Prisma's Effect dependency to a patched 3.x release. Prisma Client generation and migrations were verified with that version.
- This workspace uses loopback ports `55432` for PostgreSQL and `56379` for Redis to avoid a conflict with the pre-existing PostgreSQL service. The frontend and API use ports 5173 and 4000.

### Pending at the end of Phase 1

Startup listings, campaigns, funding and partnership proposals, revisions and comparison, real-time acquisitions and bidding, documents and data room access, RAG, watchlists, notifications, idempotency, and the outbox. The database architecture document records their proposed relationships. Continue only when the next phase is requested.

### Repository publication

Phase releases go to `Satvik219/VentureBid`. The local workspace retains test sources, runner configs, results, load-test scripts, and private environment files. Verification runs locally while the GitHub Actions workflow is paused.

## Phase 2 — Frontend and startup marketplace

### Completed

- Public landing page, Explore Startups, startup details, and How It Works. The marketplace uses the purple palette and locally served Inter, with sticky horizontal navigation and a mobile disclosure menu.
- Owner dashboard with listing counts from PostgreSQL, My Startups, and profile settings. The editor supports drafts, public previews, publishing, updates, withdrawal to draft, archiving, and image management.
- Weighted PostgreSQL keyword search, industry and stage filters, a 30-day recency filter, sorting, and pagination. The public API reads published public listings and excludes development demos in production.
- One logo, one cover, and up to five screenshots per listing. The API validates decoded image bytes and stores authenticated WebP assets through Cloudinary. Signed delivery links are scoped by the startup API's visibility rules.
- Phase 1 account and profile flows continue to use the existing API and session model. An expired protected request shares one refresh operation and retries once.

### Verification

| Check                                                           | Status     | Evidence                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 1 regression                                              | PASS       | 11 backend unit tests, 3 React tests, 8 Phase 1 integration tests, and the existing Chromium account and profile flow passed.                                                                                                                                                   |
| Registration, password login, logout, private routes            | PASS       | Chromium exercised account creation, login return, profile editing, session restoration, and sign-out.                                                                                                                                                                          |
| Refresh and failed refresh redirect                             | PASS       | Chromium exercised a protected 401, one refresh, and one retry. A rejected refresh returned the user to sign-in.                                                                                                                                                                |
| Startup creation, draft saving, preview, publish, edit, archive | PASS       | Chromium completed the founder lifecycle against the test API. Integration tests checked incomplete publication, withdrawal to draft, and archived read-only state.                                                                                                             |
| Ownership, visibility, and URL validation                       | PASS       | Integration tests rejected unauthenticated creation, non-owner writes and previews, private public reads, and malformed or credential-bearing URLs.                                                                                                                             |
| Upload types, sizes, counts, and replacement                    | PASS       | Integration tests used real image decoding and a mocked Cloudinary boundary. They checked invalid bytes, multipart and size rejection, replacement cleanup, and concurrent competition for the last screenshot slot. Chromium verified the editor displays invalid-file errors. |
| Live Cloudinary delivery                                        | BLOCKED    | No live credentials were available. Signed delivery and configured provider upload remain pending a live credential check.                                                                                                                                                      |
| Google login integration                                        | PASS       | Phase 1 backend tests exercised Google credential and account handling through the mocked SDK.                                                                                                                                                                                  |
| Live Google sign-in                                             | BLOCKED    | No Google OAuth web client configuration was available.                                                                                                                                                                                                                         |
| Search, filters, sorting, and pagination                        | PASS       | PostgreSQL integration tests covered indexed search, industry, stage, recency, campaign-filter empty results, sorting, and pagination. Chromium exercised search and filter controls.                                                                                           |
| Dashboard and navigation                                        | PASS       | Chromium exercised listing counts, dashboard actions, protected navigation, mobile menu controls, keyboard dismissal, and live links.                                                                                                                                           |
| Desktop, tablet, and mobile layouts                             | PASS       | Inspected real Chromium screenshots of landing, Explore, details, dashboard, and editor. The browser checked 1440, 820, 390, and 320-pixel public layouts for horizontal overflow. The checked text and button palette pairs meet WCAG AA contrast.                             |
| Loading, empty, error, and recovery states                      | PASS       | Chromium observed the loading skeleton, API error, retry, and empty state.                                                                                                                                                                                                      |
| Migration, frontend build, local Docker and readiness           | PASS       | The new migration applied to development and test DBs, Prisma detected no schema drift, Vite built the app, and the production-mode image started. All 40 k6 health and readiness checks passed.                                                                                |
| Hosted deployment                                               | NOT TESTED | This phase was verified locally.                                                                                                                                                                                                                                                |

The final integration run passed 12 tests across both phases. The final Chromium run passed all four browser tests.

### Decisions and pending integrations

- Publishing is the founder's approval to make a listing public. Phase 2 has no independent verification or moderation badge. Traction and optional revenue are founder-reported.
- Changing visibility to Private returns a published record to draft. Archiving is available for published listings and preserves a read-only owner preview.
- Signed startup image links expire after 15 minutes. Live delivery depends on Cloudinary configuration. Existing provider cleanup failures are logged and may leave an unreferenced asset.
- Campaigns, funding and partnership proposals, acquisitions and bids, selected deals, watchlists, notifications, data rooms, and Ask This Startup remain pending. Their pages explain the planned behavior. Public campaign filtering returns no results until actual campaign records exist.
- Three local demo listings were used during inspection. They are labeled in development. A production-mode Docker check confirmed those fixtures were excluded from discovery. Test and seed sources remain local.
- No unresolved defects were observed in the verified flows. Live provider checks remain blocked. See [the startup marketplace guide](docs/STARTUP_MARKETPLACE.md) for implementation details.

## Phase 3 — Funding and partnership campaigns

### Completed

- PostgreSQL campaign, subtype terms, proposal, immutable revision, idempotency, notification, and outbox records with foreign keys, indexes, lifecycle triggers, and concurrency constraints.
- Founder campaign create/edit/publish/schedule/cancel/no-deal flows and investor/partner proposal submit/revise/history/selection flows. Proposal retries are idempotent. A campaign closes before a founder can select one proposal.
- Public Funding and Partnerships directories, campaign details, create and proposal forms, founder comparison and selection controls, and Socket.IO live updates.
- BullMQ campaign date reconciliation, close/activate jobs, transactional outbox dispatch, Redis pub/sub, and authenticated Socket.IO room access.
- Campaign discovery filters in startup search and updated navigation and product copy. See [Campaign Engine](docs/CAMPAIGN_ENGINE.md).

### Verification

| Check                                            | Status     | Evidence                                                                                                                                                                                |
| ------------------------------------------------ | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma schema and migrations                     | PASS       | Schema validation/generation passed; campaign migrations were applied to local development and integration databases.                                                                   |
| Backend and frontend unit tests                  | PASS       | Backend 11/11; frontend 3/3.                                                                                                                                                            |
| Campaign lifecycle and concurrency               | PASS       | Dedicated integration case checked permissions, validation, duplicate and conflicting idempotency keys, revisions, term freeze, closure, and concurrent single-proposal selection.      |
| Socket authentication and committed outbox event | PASS       | Dedicated integration case authenticated a socket, joined an authorized campaign room, dispatched an outbox event, and checked that payloads omit offer terms and participant identity. |
| Existing Phase 1/2 integration coverage          | PASS       | Foundation (8) and startup marketplace (4) integration cases passed in the full-run output.                                                                                             |
| ESLint                                           | PASS       | `npm run lint`.                                                                                                                                                                         |
| Frontend production build                        | PASS       | Vite build succeeded. Vite reports the main JavaScript chunk exceeds its 500 kB advisory threshold.                                                                                     |
| Browser visual/e2e campaign verification         | NOT TESTED | No campaign browser walkthrough was run in this phase.                                                                                                                                  |

### Scope limits

Funding and partnership selections remain non-binding; no contracts, payments, or ownership transfers occur. Acquisition auctions are implemented in Phase 4 below. Proposal document attachments, shortlisting, and a user-facing notification inbox remain pending. Integration test sources remain local and are excluded from the repository.

## Phase 4 — Real-time acquisition auction engine

### Implemented

- Reused the Campaign model and added acquisition details, bid, and proxy bid records with constraints, indexes, foreign keys, and a migration. Campaign creation validates startup ownership, non-idea stage, seller declaration, transfer details, integer-paise price rules, reserve minimum, and schedule.
- Implemented manual bidding and proxy updates through authenticated HTTP routes. PostgreSQL campaign row locking, database time, transactional durable idempotency, bounded retries, reserve protection, deterministic proxy tie-breaking, anti-sniping, version increments, and transactional outbox writes are shared by both flows.
- Added pseudonymous bid history, owner-only proxy maximum reads, private reserve filtering, soft-close extension, deadline reconciliation, idempotent closure, reserve-qualified prospective buyer selection, and `NO_DEAL` results.
- Added safe Socket.IO event delivery for bid, extension, result, campaign update, and campaign closure. Auction UI includes listing creation, manual and proxy bids, server-time countdown, public history, seller-reported rights, asset/transfer fields, and the Phase 5 documents placeholder.
- Added [Acquisition Engine](docs/ACQUISITION_ENGINE.md) and [API reference](docs/API.md). Gemini is not used by acquisition bidding; its absent key does not block this phase.

### Verification

| Check                                                 | Status         | Evidence                                                                                                                                                                                                                                         |
| ----------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Prisma schema validation and client generation        | PASS           | `npm run db:validate -w backend` and `npm run db:generate -w backend` succeeded.                                                                                                                                                                 |
| ESLint                                                | PASS           | `npm run lint` succeeded after correcting a campaign UI branch.                                                                                                                                                                                  |
| PostgreSQL/Redis integration and Phase 1–3 regression | PASS           | All five integration suites passed: 23/23 tests. Includes real PostgreSQL 10/50/100 concurrent-bid checks, duplicate idempotency, proxy ties/privacy, anti-sniping, reserve outcomes, closure, API permissions, and committed realtime delivery. |
| Backend/frontend unit tests                           | PASS           | Backend 11/11; frontend 3/3.                                                                                                                                                                                                                     |
| Frontend production build                             | PASS           | Vite build succeeded. Main JavaScript chunk is 596.69 kB and triggers Vite's 500 kB advisory.                                                                                                                                                    |
| Prisma migrations                                     | PASS           | Ten migrations deployed to the isolated local development and test databases.                                                                                                                                                                    |
| Browser visual/e2e acquisition walkthrough            | NOT TESTED     | Production build and API integration passed; no interactive browser walkthrough was run.                                                                                                                                                         |
| OAuth configuration                                   | PASS           | GIS credential flow and backend Google token verification are intact; local frontend/backend client IDs match and backend CORS allows both loopback origins. Vite now uses `http://localhost:5173`, the documented local origin for Google Identity Services. |
| Live Google sign-in and Cloud Console origin          | NOT TESTED     | Requires an interactive Google credential and Google Cloud Console access. The OAuth web client must list `http://localhost:5173` under Authorized JavaScript origins; restart Vite after changing local environment values.                            |
| Gemini-dependent features                             | NOT APPLICABLE | Acquisition bidding makes no Gemini request. The key is not required for Phase 4.                                                                                                                                                                |
| Live hosted deployment                                | NOT TESTED     | No deployment verification was performed.                                                                                                                                                                                                        |

### Limits and pending work

The live Google sign-in cannot be exercised without browser interaction and confirmation of the authorized JavaScript origin in Google Cloud Console. Supporting documents/data room and Ask This Startup remain Phase 5. No payment, escrow, code transfer, or legal ownership transfer occurs. Test sources and local environment files remain excluded from Git.
