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
| Password reset implementation                   | NOT TESTED | Added email OTP issue/verify routes, Redis TTL and attempt cap, password confirmation, password hash update, and session revocation. No reset-flow test was run for this update.                                                          |
| Gmail SMTP authentication                       | PASS       | SMTP settings are stored in ignored `backend/.env`; Nodemailer verified the Gmail SMTP connection. No email was sent during this check.                                                                                                   |
| End-to-end password reset email                 | NOT TESTED | No OTP email has been sent end to end. Submit the forgot-password form to exercise delivery and reset with the configured SMTP account.                                                                                                   |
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

| Check                                                 | Status         | Evidence                                                                                                                                                                                                                                                      |
| ----------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma schema validation and client generation        | PASS           | `npm run db:validate -w backend` and `npm run db:generate -w backend` succeeded.                                                                                                                                                                              |
| ESLint                                                | PASS           | `npm run lint` succeeded after correcting a campaign UI branch.                                                                                                                                                                                               |
| PostgreSQL/Redis integration and Phase 1–3 regression | PASS           | All five integration suites passed: 23/23 tests. Includes real PostgreSQL 10/50/100 concurrent-bid checks, duplicate idempotency, proxy ties/privacy, anti-sniping, reserve outcomes, closure, API permissions, and committed realtime delivery.              |
| Backend/frontend unit tests                           | PASS           | Backend 11/11; frontend 3/3.                                                                                                                                                                                                                                  |
| Frontend production build                             | PASS           | Vite build succeeded. Main JavaScript chunk is 596.69 kB and triggers Vite's 500 kB advisory.                                                                                                                                                                 |
| Prisma migrations                                     | PASS           | Ten migrations deployed to the isolated local development and test databases.                                                                                                                                                                                 |
| Browser visual/e2e acquisition walkthrough            | NOT TESTED     | Production build and API integration passed; no interactive browser walkthrough was run.                                                                                                                                                                      |
| OAuth configuration                                   | PASS           | GIS credential flow and backend Google token verification are intact; local frontend/backend client IDs match and backend CORS allows both loopback origins. Vite now uses `http://localhost:5173`, the documented local origin for Google Identity Services. |
| Live Google sign-in and Cloud Console origin          | NOT TESTED     | Requires an interactive Google credential and Google Cloud Console access. The OAuth web client must list `http://localhost:5173` under Authorized JavaScript origins; restart Vite after changing local environment values.                                  |
| Gemini-dependent features                             | NOT APPLICABLE | Acquisition bidding makes no Gemini request. The key is not required for Phase 4.                                                                                                                                                                             |
| Live hosted deployment                                | NOT TESTED     | No deployment verification was performed.                                                                                                                                                                                                                     |

### Limits and pending work

The live Google sign-in cannot be exercised without browser interaction and confirmation of the authorized JavaScript origin in Google Cloud Console. Supporting documents/data room and Ask This Startup remain Phase 5. No payment, escrow, code transfer, or legal ownership transfer occurs. Test sources and local environment files remain excluded from Git.

## Phase 5 — Startup media, demonstrations, data rooms and RAG

Verification date: 18 December 2026.

### Completed

- Added startup image preview, drop selection, upload progress, six screenshot slots and replacement support. The API decodes images with Sharp, persists the Cloudinary public ID and secure URL, and signs delivery after checking listing access. Startup image credentials were valid. The originally reported failure did not reproduce on every file, so the refactor was verified with the actual browser and Cloudinary rather than attributed to credentials.
- Removed only the three identified legacy demo listings. Seeded eight fictional startups, eight closed example campaigns, 32 Cloudinary image assets and eight authenticated synthetic PDF briefs. Reruns created zero duplicates. Existing accounts were preserved.
- Added data room permissions, founder approval and revocation, stand-alone term-sheet recipient restrictions, authenticated PDF access, and deletion with worker reconciliation. Prisma applied the two additive migrations to development and isolated test databases.
- Added page-aware PDF.js ingestion, consent gating, background processing, pgvector and keyword rankings, reciprocal rank fusion, validated Gemini answers and authorized page-level citations. The local `gemini-3.8-flash` configuration timed out during generation probes. The local chat model was changed to the verified `gemini-3.5-flash-lite`. Live `gemini-embedding-001` requests returned the configured 768 dimensions.

### Verification

| Check                                                | Status     | Evidence                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend and frontend unit tests                      | PASS       | 16 backend and 3 frontend tests passed. Includes blank and image-only PDFs, chunk boundaries, invalid evidence, provider error mapping and numerical evidence checks.                                                                                                                                                                                                                                                 |
| Postgres and Redis integration, including Phases 1–4 | PASS       | 25 tests in six suites. Includes current Google account-linking behavior under a mock, campaign deadlines, bids, access approval and rejection, revocation, cross-startup isolation, scoped term sheets, processing retries and deletion.                                                                                                                                                                             |
| Production build and Chromium regression             | PASS       | Vite build succeeded and all four account and marketplace browser regression tests passed. The existing JavaScript asset-size advisory remains.                                                                                                                                                                                                                                                                       |
| Live Cloudinary image workflow                       | PASS       | Chromium uploaded and displayed JPEG, PNG and WebP, used multiple screenshot slots, preserved media after reload, replaced and removed provider assets, rejected invalid bytes and denied a different owner.                                                                                                                                                                                                          |
| Demo seed and live artifact delivery                 | PASS       | Eight distinct logos, eight distinct covers, 16 product visuals, eight campaigns and eight ready PDFs. The repeat seed added no listings or PDFs.                                                                                                                                                                                                                                                                     |
| Live private PDFs and data room browser              | PASS       | Uploaded a synthetic PDF through the running API, produced two page vectors, fetched the authorized bytes, denied unsigned Cloudinary and anonymous API requests, deleted the document and verified worker cleanup. Chromium opened the authorized source for a live Gemini answer.                                                                                                                                   |
| Live RAG evaluation                                  | PASS       | Four answerable cases retrieved their expected page in the top three and returned four valid, supported citations. The unsupported case returned insufficient evidence with no citations. Across those cases retrieval including embedding took 1.49–1.86 s and end-to-end answers took 5.39–7.68 s. One evaluation run received a transient provider 503 on its final case. That case passed in a separate live run. |
| Live interactive Google sign-in                      | BLOCKED    | Google previously rejected the localhost origin for the configured client. The Phase 5 change did not alter Google OAuth configuration.                                                                                                                                                                                                                                                                               |
| Hosted deployment                                    | NOT TESTED | Verification used the local app, configured remote development services and an isolated local regression database.                                                                                                                                                                                                                                                                                                    |

### Decisions and operational limits

- [Upload architecture](docs/CLOUDINARY_UPLOADS.md), [demo data](docs/DEMO_DATA.md), [data-room security](docs/DATA_ROOM_SECURITY.md) and the [RAG pipeline](docs/RAG_PIPELINE.md) describe provider behavior, permissions, reindexing and known limitations. Scanned PDFs are flagged for OCR. Automatic OCR is outside this phase.
- The managed Redis instance reports `volatile-lru`. BullMQ recommends `noeviction` for durable queue operation. The provider setting was left unchanged. Reconciliation requeues pending document work after transient failures.
- Test fixtures and the five-case live evaluation script are kept in the ignored local test directories. The benchmark is a small synthetic smoke evaluation, so its results do not establish general answer quality.

## Phase 6 · Flexible acquisition selling and negotiations

Verification date: 18 December 2026.

- Added Live Now, Scheduled Auction and Open Marketplace to the shared acquisition campaign. Existing auctions keep their stored deadlines. New immediate auctions start at publication, and scheduled auctions activate through BullMQ or reconciliation.
- Added private buyer offers, a founder comparison panel, a buyer dashboard, counteroffers, optional proposal PDFs, append-only history, deadlines and transaction-safe acceptance. The marketplace submission deadline allows existing negotiations to finish. Accepted terms record non-binding intent.
- Added persistent notifications, authenticated private offer events, reminders and an offer-expiry worker. Watchlist reminders can be added if a watchlist becomes available. [Architecture](docs/ARCHITECTURE.md) · [Selling modes](docs/FLEXIBLE_SELLING_MODES.md) · [Offers API](docs/ACQUISITION_OFFERS.md)

| Check                                            | Status     | Evidence                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live Now and selling-mode configuration          | PASS       | Verified draft isolation, database-time publication, configured duration, durable draft updates, and published mode locking.                                                                                                                                                                                  |
| Scheduled auctions and reminders                 | PASS       | Verified early bid rejection, duplicate activation, missed-job reconciliation, activation versus cancellation and deduplicated reminder events.                                                                                                                                                               |
| Open Marketplace                                 | PASS       | Verified deadline-free listings, optional submission cutoff, private prices, buyer eligibility, offer history and absence of auction-close jobs.                                                                                                                                                              |
| Offers, counters and final states                | PASS       | Verified revisions, counteroffers in both directions, acceptance by either recipient, rejection, withdrawal, expiry and closure.                                                                                                                                                                              |
| PostgreSQL concurrency                           | PASS       | 10, 50 and 100 simultaneous unique buyers submitted successfully. Concurrent replay, counter, accept, withdraw and listing-close races preserved a single coherent result.                                                                                                                                    |
| Access control, private notifications and PDFs   | PASS       | Verified private HTTP routes, Redis and Socket.IO user isolation, persistent notification deduplication, real authenticated Cloudinary file upload/download, and cleanup of the synthetic proposal.                                                                                                           |
| Phase 1–5 automated regressions                  | PASS       | 41 integration and 23 unit tests passed, including authentication and mocked Google identity linking, startup flows, Cloudinary image validation, funding and partnerships, auction and proxy bidding, anti-sniping, and data room retrieval and citation validation.                                         |
| Frontend workflow and production build           | PASS       | Five Chromium tests passed. The new test switched selling modes, published an Open Marketplace listing, confirmed a private minimum stayed hidden, and accepted a counteroffer in a mobile viewport. The Vite production build succeeded.                                                                     |
| Migration on the configured development database | PASS       | A rollback-only run verified the backfill with four legacy acquisition campaigns before the corrected Prisma migration was applied. The initial attempt rolled back because PostgreSQL required deferred trigger checks to finish before the next table alteration.                                           |
| Running app and worker with Docker off           | PASS       | Temporary listings verified real BullMQ activation, early bid rejection, bidding after activation, buyer activation notification, marketplace acceptance, and persistent notifications for both parties. The test records were removed. TrailLedger and ShelfSignal remained active through 18 December 2028. |
| Live Gemini document regression                  | FAIL       | A direct structured generation request returned HTTP 200. The app answered one QueueLess question with a validated source citation in 5.39 seconds, then returned `503 GEMINI_UNAVAILABLE` on the next case. The five-case live run did not complete. Automated document tests passed.                        |
| Interactive Google OAuth                         | NOT TESTED | The automated account-linking test uses a mock.                                                                                                                                                                                                                                                               |
| Hosted deployment                                | NOT TESTED | Browser verification targets the local app and isolated test database.                                                                                                                                                                                                                                        |

### Document AI follow-up

- Added bounded retries for generation timeouts and transient HTTP failures. The development API uses Gemini 3.6 Flash as the final fallback for Gemini 3.5 Flash-Lite. Both models use the same access and citation checks.
- Added keyword retrieval when query embeddings are unavailable and page-linked source excerpts when generation remains unavailable or the answer fails validation. The outage integration test verifies public and restricted excerpts and confirms that revoking access removes restricted excerpts from chat history.
- PASS for request availability and citation verification. All five live demo questions returned responses without an HTTP error, and every returned citation matched its original document. Three cases met the original answer benchmark. The funding-target and unsupported-question cases still missed that benchmark's outcome checks.
- PASS for 25 unit tests, two PostgreSQL data-room integration tests, lint, and the production frontend build. Docker was stopped after integration testing.

## Phase 7 · Live Auctions and marketplace integration

Verification date: 19 December 2026.

- Dedicated auction discovery and rooms, public bid aliases, presence, server-timed bidding, private automatic increments, and closed outcomes use the existing auction engine. Existing long-running demo auctions retain their December 2028 deadlines.
- Funding and partnership founders can compare two to six proposals. Funding comparisons calculate implied values in integer paise and support authorized term-sheet attachments and cited clause comparisons.
- Explore applies deterministic campaign and price filters and can rank public startup text with cached embeddings. The dashboard includes campaign, bidder, proposal, proxy, watchlist, data-room and notification activity. [Integration guide](docs/INTEGRATION.md)

| Check                                          | Status     | Evidence                                                                                                                                                                                                         |
| ---------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auction directory, room and filters            | PASS       | PostgreSQL discovery tests covered live, scheduled, cancelled, private and marketplace separation. Chromium opened the dedicated mobile room and recorded a manual bid.                                          |
| Proxy increments, privacy and closure          | PASS       | Verified different increments, caps, cancellation, idempotent replay, concurrent manual and automatic bidding, forced transaction rollback, 10, 50 and 100 simultaneous bids, anti-sniping and expiry selection. |
| Socket.IO, participant count and notifications | PASS       | Real Redis and Socket.IO integration covered multiple tabs, disconnect and reconnect, committed bid updates, private automatic and outbid events, deduplication and owner-scoped read controls.                  |
| Selling modes and watchlist                    | PASS       | Scheduled and Open Marketplace regressions passed. Verified idempotent saves, private ownership, dashboard links and saves from the live room.                                                                   |
| Funding and partnership comparison             | PASS       | Verified founder-only proposals, missing term-sheet handling, deterministic pre-money and post-money values, zero equity handling, and partnership terms.                                                        |
| Startup discovery and dashboards               | PASS       | PostgreSQL tested deterministic filters before optional vector ranking with mocked embeddings. Browser and API tests covered private proxy settings, activity and saved opportunities.                           |
| Automated regression                           | PASS       | 25 unit tests, 47 PostgreSQL and Redis integration tests, and six Chromium workflows passed. Lint and production build passed.                                                                                   |
| Development deployment                         | PASS       | Applied Phase 7 migrations to local test databases and the configured development database. Restarted the API and worker. TrailLedger and ShelfSignal remained active.                                           |
| Live Cloudinary term sheets                    | PASS       | Uploaded and downloaded two fictional PDFs through the development API and confirmed each assigned investor's access was isolated.                                                                               |
| Live Gemini term-sheet comparison              | PASS       | The development worker indexed both fictional PDFs and the comparison returned a supported answer with two validated citations. The synthetic listings, documents and accounts were removed.                     |
| Interactive Google OAuth and hosted deployment | NOT TESTED | Google account linking was tested with a mock. Deployment checks used the local app and configured development services.                                                                                         |

## Phase 8 · Verification and deployment preparation

- Hardened the campaign and startup lifecycle, production demo visibility, Socket.IO origin checks and remote transaction error handling. Fixed Google sign-in overflow on small screens and restored the declared palette and solid primary buttons.
- Added the full local Docker profile and prepared GitHub Actions, Vercel and Render configuration. Docker verified Linux builds, database migrations, worker startup and Postgres and Redis persistence.
- Local k6 checks completed 480 requests with zero unexpected errors. Development providers verified real Cloudinary images and private PDFs, five live Gemini RAG cases and SMTP authentication.
- [Test report](TEST_REPORT.md) records the observed results and coverage gaps. [Security audit](docs/SECURITY_AUDIT.md) and [deployment guide](docs/DEPLOYMENT.md) cover the operational changes and hosted prerequisites.

## Single-service Render Free deployment

- Replaced the two Starter services in the Blueprint with one Free Docker web service. Prisma migrations run before the existing API, Socket.IO and BullMQ processes start. The worker retries three times after failure, then leaves the API operating on its own.
- Verified with local Docker limited to 512 MiB and 0.1 CPU. The image applied all 16 migrations, passed liveness and readiness, and accepted a Socket.IO handshake. Observed memory samples were 325 MiB after the initial startup and 161 MiB after the wake test. These are snapshots from a synthetic workload.
- Forced four worker exits. Three recoveries succeeded, and the API remained ready after retries were exhausted. An unexpected API exit stopped the service with code 1. Graceful shutdown with both processes exited with code 0. Also verified API-only startup and failure before API startup when migrations could not run.
- Simulated a sleeping service with overdue records in a disposable PostgreSQL database. On restart, the worker activated one scheduled auction, closed another, and processed both outbox events. A hosted Render deployment and provider limits under real traffic remain unverified.
- Lint, 25 unit tests, and 48 PostgreSQL and Redis integration tests passed.

### Render Free pre-deployment review · December 19, 2026

- Reviewed `38c40d7` and confirmed that the Blueprint defines a single Free Docker web service. The Docker build also passed without cached layers. With the container limited to 512 MiB and 0.1 CPU, all 16 migrations completed before one API and one BullMQ worker started. The API bound to `0.0.0.0` on the supplied port and passed liveness, readiness and a Socket.IO transport handshake.
- Readiness briefly returned 503 for Redis on cold startup, then passed five consecutive checks. Deliberately stopping the test Redis reproduced the 503, and restarting Redis restored readiness. The supervisor shut down both children and exited with code 0 in about two seconds. A separate API child crash shut down the worker and exited with code 1. A failed migration blocked both children, and `RENDER_RUN_WORKER=false` left a ready API with no worker process.
- Four forced worker crashes produced exactly three restarts after 1, 5 and 15 seconds. The API survived. A readiness probe reported Redis down under the Free CPU cap after the final crash. A separate 1-CPU control run returned 200 on five consecutive checks after retries were exhausted. The configured development PostgreSQL runtime endpoint, Prisma migration endpoint and Redis all passed read-only connectivity probes.
- A simulated wake activated and closed overdue auctions, expired an offer and dispatched outbox events. The document worker attempted ingestion for a recovered pending PDF and recorded the expected failure without provider credentials. Real Cloudinary retrieval and Gemini embedding were outside this isolated test.
- Docker reported 336 MiB after cold startup and 173 MiB after the wake workload. The observed cold-start cgroup peak was 400 MiB including cached pages. Hosted connectivity, provider credentials, and memory under concurrent uploads and PDF processing still need verification. Render was left untouched.
- Updated the deployment guide with the server environment inventory. The local SMTP configuration uses a port blocked by Render Free and needs a compatible provider configuration for hosted password recovery.

## Production demo showcase migration

- Audited the development Supabase project without exposing credentials. It has 16 demo startups, 16 campaigns, 52 image references, 12 PDFs and one ShelfSignal auction bid. All 48 Cloudinary image URLs returned images. Four covers use the bundled demo asset route.
- Prepared a verified dedicated-founder mapping and a separate verified bidder mapping for the existing migration script. The reviewed import plan sets deadlines for active and scheduled demos two years after the planned import date. Closed campaigns retain their historical state.
- Added an opt-in production allowlist for published public demo startups, campaigns and auction previews. The frontend labels them as fictional and uses read-only campaign previews. The allowlist keeps data rooms private and grants no bidding or proposal access.
- Production-mode tests with disposable PostgreSQL verified discovery, private and unapproved listing exclusion, campaign and auction details, bundled cover delivery, and authenticated document isolation. A second fixture verified the dedicated founder mapping, independent bidder mapping, missing-account rejection, and two-year deadline.
- Production backup, owner approval and import await the production Supabase connection setting. No production records were written during this work.
- Pushed the showcase rollout in `300d119` and verified that the live Vercel JavaScript includes the new demo UI. The existing Render API returned health 200 and zero public startups. The Render backend rollout and showcase allowlist activation remain pending.
- Compared the supplied production project and database with both local PostgreSQL settings. They identify the same Supabase database. A new read-only check confirmed that it already contains 16 demo startups, 16 campaigns, 52 image references, 12 PDFs, and the ShelfSignal bid. All demo startups are owned by the dedicated seed identity, and the bid points to an existing bidder. The live API still reports zero public startups. A copy between these endpoints would be redundant.
- Backed up the shared PostgreSQL `public` schema through the Supabase session pooler and verified that `pg_restore` could read the entire archive. No production records were changed. Approval and Render access are pending for the showcase rollout.
- Rechecked the shared Supabase database and the live deployment. The migration ledger table is absent, so the import script has no recorded committed batch. All 16 demo startups are already published and public in the database, with 16 public campaigns, 52 image references, 12 PDFs, one linked ShelfSignal bid, and one verified seed owner. Render readiness returned HTTP 200, public discovery returned zero rows, and BuildWise's public detail returned HTTP 404. Vercel serves the demo-capable frontend. The running Render revision and its allowlist are still unverified because authenticated Render access is unavailable. No copy, ownership change, deadline update, or Render deployment was performed.
- The owner approved publishing all 16 records as read-only demos and deferred deadline changes. Rechecked the eligible record set and created an ignored local environment file containing only the 16 approved startup IDs for Render. The verified database backup is still present. No Render API token was found in the local environment files checked, so backend deployment and live listing verification remain pending.

## Demo documents and Ask This Startup

- The live Render API now returns all 16 approved demos. The ParcelNest campaign was marked as a demo preview, and the live frontend suppressed its Data Room and Ask This Startup panels.
- Restored both panels for approved demo startups and campaigns. The backend allows signed-in visitors to read and ask questions about public-approved demo PDFs. Production-mode PostgreSQL tests verified PDF access, RAG citations, rejection of private PDFs and term sheets, unapproved-demo exclusion, and read-only demo permissions.
- The frontend waits for the deployed backend to advertise demo document support before showing the panels. The database has 12 eligible PDFs, all ready for Ask This Startup, across 12 demos.
- After the owner explicitly approved the deadline change, updated exactly eight active production demo campaigns to December 19, 2028, including two marketplace offer deadlines. Saved the prior dates and verified that all eight closed campaigns kept their dates and statuses.
- Added and indexed the four missing fictional due-diligence briefs for DockTrace, FieldKind, QuietDesk and VoltCrew. All 16 approved demos returned their own indexed sources in a RAG retrieval check. Gemini generated validated cited answers for each new brief, and the live Render API confirmed demo document support.
