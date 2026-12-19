# VentureBid project specification

**VentureBid – Intelligent Startup Funding, Partnership & Acquisition Marketplace**

Where innovation meets opportunity.

## Product objective

Students, developers, entrepreneurs, and founders can showcase startups and projects, compare competitive funding and partnership proposals, find co-founders and co-owners, and auction transferable software and startup assets through real-time bidding. Authorized investors can ask questions grounded in pitch decks, business plans, financial reports, and technical documentation. Funding and partnership proposals are non-binding. Acquisition and settlements are simulations. Securities transactions, payments, and ownership transfers are outside project scope.

## Architecture and stack

- One React/Vite JavaScript frontend with Tailwind CSS, JavaScript-configured shadcn/ui, React Router DOM, Axios, React Context, React Hook Form, Lucide, Sonner, and Recharts where it adds value.
- One JavaScript ESM Express modular monolith with Prisma/PostgreSQL, Redis, BullMQ, Socket.IO, Zod, bcrypt, JWT, Google Identity Services and Cloudinary. The BullMQ worker runs from the backend codebase as one separate process. PostgreSQL is authoritative. Redis supports request limiting, caching, and background work.
- Common campaign infrastructure will support FUNDING, PARTNERSHIP, and ACQUISITION. The LLM has no authority over bidding, campaign selection, ownership, or critical database mutations.
- Phase 5 uses Gemini through its REST API, PDF.js, a page-aware text splitter, pgvector, PostgreSQL full-text search, and Reciprocal Rank Fusion. The server owns retrieval, authorization and response validation.
- Vitest, Supertest, React Testing Library, Playwright and k6 cover the appropriate layers. Docker and Compose support repeatable local verification. Target Vercel, Railway or Render, Supabase PostgreSQL, and managed Redis.
- Source code uses JavaScript and JSX only. The project excludes TypeScript, Next.js, Python, MongoDB, Kafka, Kubernetes, custom ML models, deep learning, and unnecessary microservices.

## Engineering standards

Use meaningful English identifiers, UI text and API responses. Write simple JavaScript with async/await, early returns, small controllers, service-owned business logic, and distinct routes, middleware and validators. Avoid duplication, giant modules, magic numbers and unnecessary abstractions. Keep secrets in environment configuration, preserve security and correctness, and use ESLint and Prettier. Every important module starts with meaningful Roman-script Hinglish comments about purpose, execution time, technology choice, data flow and failure handling. Add Hinglish comments where a design choice needs explanation.

Add normalized models incrementally with real foreign keys, unique constraints, indexes, UTC timestamps, integer paise amounts and integer basis points. Document BigInt JSON serialization. Enable pgvector via a migration when the RAG schema arrives. See [the database plan](docs/database-architecture.md) for all planned models.

## Phase 1 requirements

- One account that can participate as a founder, investor, prospective co-founder or buyer.
- Email/password registration and login with normalized unique email and bcrypt. Google login verifies signature, issuer, audience, expiry and verified email server-side and issues VentureBid JWTs. Verified Gmail and Google Workspace identities link to a matching existing account; conflicting Google identities require the account's existing sign-in method.
- Password recovery sends a short-lived one-time code through configured SMTP, stores only an HMAC of the code in Redis, validates a new password and confirmation, and revokes existing sessions after a successful reset.
- Short-lived bearer access JWT in browser memory and rotating refresh JWT in an HTTP-only cookie. Store hashes only. Support revocation, logout, protected routes and current-user endpoints. Use validated environment settings, secure cookies, exact CORS origins, CSRF checks, Helmet, rate limiting and centralized public errors.
- Profile name, photo, professional headline, bio, skills, experience, interests and portfolio links. Cloudinary serves uploaded profile photographs.
- API prefix `/api/v1`, with POST `/auth/register`, `/auth/login`, `/auth/google`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/refresh`, `/auth/logout`, GET `/auth/me`, GET/PATCH `/users/me`, POST `/users/me/avatar`, and GET `/health` and `/ready`.
- Provide env examples, Docker and Compose with a pgvector-capable PostgreSQL image and Redis, Prisma migration, local scripts and setup instructions.
- Execute tests for registration, duplicate email, login, wrong password, JWT verification and expiry, rotation, logout, protected routes, invalid Google credentials, profile ownership, database connectivity, Redis connectivity and migrations. Verify live Google/Cloudinary where credentials exist, otherwise mock the integration boundaries and report the live checks as blocked.

Read this file and [PROGRESS.md](PROGRESS.md) at the start of every future phase. Preserve previously implemented features. Start the next phase only after the user provides its prompt.

## Phase 2 implementation

- The marketplace uses purple, white, and black with locally hosted Inter. Powder blue (`#E5EFFF`) and soft rose (`#F9E5EF`) accent public sections, while purple remains the primary action color. Public pages have horizontal navigation, responsive mobile menus, a landing page, startup discovery, public listing details, and How It Works. Signed-in founders have a dashboard, listing editor, and protected previews.
- Startup records belong to one user. Drafts default to private. Publishing validates required fields and public visibility. Setting a live listing to private withdraws it to draft. Published listings can be archived and remain available to their owner as read-only previews. Founder reports are identified as such.
- Listing images are decoded, resized, and stored in Cloudinary as authenticated WebP assets. A founder can upload one logo, one cover, and five screenshots. The API signs time-limited delivery links only after checking listing access.
- Discovery uses PostgreSQL weighted keyword search with industry, stage, campaign type, recency, sorting, and pagination. Only public published records are discoverable. Development demos are labeled and excluded from production. Campaign filtering has no matching results until real campaigns exist.
- The centralized Axios client retains Phase 1 cookie and JWT handling with one shared refresh attempt and one retry per protected request. Platform activity, watchlists, notifications, data rooms, and Ask This Startup remain pending. See [startup marketplace flows](docs/STARTUP_MARKETPLACE.md).

After verifying each phase, commit and push the latest shareable files to [Satvik219/VentureBid](https://github.com/Satvik219/VentureBid). Keep test sources, test runner configs, test results, load-test scripts, local environment files, secrets, and private configuration out of Git. Public `.env.example` templates may be committed with placeholders and local development defaults. Run the full test suite locally. Leave GitHub Actions workflows out of the repository until the user requests them.

## Phase 3 implementation

- Funding and partnership campaigns use PostgreSQL-backed draft, scheduled, active, closed, selected, cancelled, and no-deal states. Founders can publish, edit before proposals arrive, cancel, and close without selecting. PostgreSQL locks serialize lifecycle actions and proposal selection; database time determines campaign windows.
- Investors and prospective partners can submit proposals, revise them while a campaign is open, and view their revision history. Founders can compare active offers and select one only after closure. Offers are non-binding and selection does not imply payment, legal agreement, or ownership transfer.
- Proposal submission and revision require an `Idempotency-Key`; request fingerprints and stored responses make retries safe. Campaign mutations write an outbox row in the same transaction. BullMQ workers reconcile campaign dates and dispatch notifications and Socket.IO events through Redis.
- Public and private campaign visibility is enforced on API and socket room joins. Funding amounts use integer paise and ownership uses integer basis points. See [Campaign Engine](docs/CAMPAIGN_ENGINE.md) for API details and current limits.
- Acquisition auctions use the shared Campaign model and `AcquisitionCampaignDetails`, integer-paise manual/proxy bids, row-locked PostgreSQL transactions, durable idempotency, private reserve/proxy limits, anti-sniping, worker closure, and committed Socket.IO updates. They select a prospective buyer only; no money, code, or ownership transfers. See [Acquisition Engine](docs/ACQUISITION_ENGINE.md).

## Phase 4 implementation

- Founders can create a transferable software asset auction from an eligible published startup, make the required seller ownership declaration, publish or schedule the campaign, and edit or cancel only while eligible.
- Authenticated manual bids and private proxy limits use PostgreSQL row locks, DB time, durable idempotency, bounded transaction retries, paise integers, reserve protection, deterministic tie-breaking, anti-sniping, campaign versioning, notification/outbox writes, and post-commit broadcasts.
- BullMQ closes acquisition campaigns idempotently, selects a reserve-qualified prospective buyer or records `NO_DEAL`, and reconciles missed deadlines. See [Acquisition Engine](docs/ACQUISITION_ENGINE.md) and [API reference](docs/API.md).
- Supporting documents and Ask This Startup use the Phase 5 data room below.

## Phase 5 implementation

- Startup media uses validated JPEG, PNG or WebP, authenticated Cloudinary delivery and a database-backed logo, cover and six screenshot slots. Selection previews, upload progress, retry, replacement and removal use the existing startup editor and endpoints.
- The repeatable development seed identifies the old demos by their verified synthetic owner and known IDs. It provides eight labeled startups with original product artwork, closed example campaigns and optional fictional diligence PDFs.
- Data rooms require authenticated requests. Founders control participant approval, document visibility and separate Gemini consent. Term sheets require a single approved recipient. Postgres constraints, row-level security and server authorization protect document metadata, chunks and chat history. Private PDF bytes flow through an authorized server endpoint.
- BullMQ ingestion extracts page text, chunks it without crossing pages and verifies Gemini embedding dimensions before writing to pgvector. Ask This Startup uses authorized semantic and keyword rankings, reciprocal rank fusion, structured output and authoritative page citations. Answers remain founder-reported evidence summaries and carry limitations when sources do not establish a claim.

## Phase 6 implementation

- Acquisition founders can publish immediately, schedule an auction or open a private offer listing. The existing auction engine serves both auction modes. Open Marketplace has no auction countdown, public bids or auction closure job.
- Private negotiations use append-only revisions, idempotency keys and optimistic revision checks. PostgreSQL locks and uniqueness constraints keep offer acceptance and campaign closure consistent.
- BullMQ handles scheduled activation, reminders and offer expiry. Private notifications use authenticated user rooms. Proposal PDFs use private Cloudinary delivery and are outside data room retrieval.
- See [selling modes](docs/FLEXIBLE_SELLING_MODES.md) and [verification](PROGRESS.md).

## Phase 7 implementation

- Dedicated auction discovery and rooms share the existing PostgreSQL bidding, reserve, anti-sniping and closure engine. Buyers can set a private automatic increment, and room presence deduplicates authenticated viewers.
- Funding and partnership comparisons use integer valuation calculations and restrict term-sheet review to authorized sources for selected investors.
- Public startup discovery supports deterministic campaign filters and optional semantic ranking. Authenticated watchlists, dashboards and notifications read actual user-scoped data. [Integration](docs/INTEGRATION.md) · [Verification](PROGRESS.md)

## Phase 8 implementation

- Campaign publication and startup visibility changes share the startup lock. Campaign reads, proposal and bid submission, and campaign socket joins account for parent visibility and the production demo policy.
- The local Compose app profile runs the database, Redis, migration task, API, maintenance worker and Nginx frontend. A configured remote database and Redis still allow running the app without Docker.
- GitHub Actions checks lint, formatting, Prisma schema and migrations, API and worker startup, focused unit assertions, the Linux frontend build and production dependencies. Run the private full test suites locally.
- [Test report](TEST_REPORT.md) · [Security audit](docs/SECURITY_AUDIT.md) · [Deployment guide](docs/DEPLOYMENT.md) · [Codebase guide](LEARN_CODEBASE.md) · [Interview guide](docs/INTERVIEW_GUIDE.md)

## Render Free deployment

- The Blueprint provisions one Free Docker web service for the API, Socket.IO and BullMQ. It uses external PostgreSQL and Redis. The existing static frontend deployment remains separate.
- The Docker supervisor applies Prisma migrations, starts a single API and worker, and forwards shutdown signals. Three bounded worker retries protect API availability. An unexpected API exit terminates the service. Local development and standalone worker commands retain their original entry points.
- A stopped service cannot process background jobs. On startup, the worker reconciles campaign deadlines, offer expiry, outbox events and pending documents using the existing PostgreSQL states and BullMQ jobs. See the [deployment guide](docs/DEPLOYMENT.md) for provider requirements, resource limits and the API-only setting.
