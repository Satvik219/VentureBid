# VentureBid

_Where innovation meets opportunity._

VentureBid is a marketplace for people building startups and software projects. It gives founders a place to present what they’re building, find investors or co-founders, and compare the offers they receive. Developers who want to hand off a project can list it for acquisition.

- **Funding** — Investors propose a funding amount and the equity they’d want in return. Founders can compare those terms side by side.
- **Partnerships** — Founders can look for co-founders or business partners, and interested people can propose how they’d contribute.
- **Acquisitions** — Owners can start an auction immediately, schedule it, or compare private offers for a transferable software asset. Buyers can use manual or automatic bidding in auctions and negotiate in Open Marketplace.
- **Live Auctions** — Discover active, upcoming and closed auctions, save opportunities and bid from dedicated rooms. [Live Auctions](docs/LIVE_AUCTION_PLATFORM.md) · [Marketplace integration](docs/INTEGRATION.md)

Authorized investors can ask questions about documents a founder shares in the data room. Funding, partnership and acquisition decisions recorded in VentureBid are non-binding.

You can create an account, publish a startup listing, and search public listings by industry or stage. Founders can create funding, partnership, and software acquisition campaigns. Buyers can place manual or private proxy bids in acquisition auctions. No funds or assets transfer through VentureBid.

## Run locally

Use Node.js 24 or newer. From the repository root, run `npm install` once, then `npm run dev:local` to start the API and frontend. Open the frontend at `http://localhost:5173` so its origin matches the local Google Identity Services configuration. Use `npm run build` to create a production frontend build and `npm run lint` for lint checks. See [DESIGN_NOTES.md](DESIGN_NOTES.md) for the frontend structure and the central design tokens.

With remote PostgreSQL and Redis configured in `backend/.env`, run `npm run db:deploy` and `npm run db:generate` from the repository root. From `backend`, run `node --env-file=.env --watch src/server.js` and `node --env-file=.env src/worker.js` in separate terminals. From the repository root, run `npm run dev -w frontend`.

See [Campaign Engine](docs/CAMPAIGN_ENGINE.md) for funding and partnerships. For acquisitions, see [selling modes](docs/FLEXIBLE_SELLING_MODES.md), [private negotiations](docs/OPEN_MARKETPLACE_NEGOTIATION.md), [scheduled auctions](docs/SCHEDULED_AUCTIONS.md), and the [API reference](docs/API.md). Run the worker alongside the API for scheduled activation, offer expiry and notifications.

Password recovery sends a one-time email code and stores its HMAC in Redis. Configure all `SMTP_*` values in `backend/.env` to enable delivery. Run `npm run email:verify -w backend` to check the SMTP connection and authentication without sending a message. See the [API reference](docs/API.md) for the OTP and reset flow.

Phase 5 adds startup media, private PDF data rooms and Ask This Startup. With configured Postgres and Redis, deploy migrations with `npm run db:deploy`, generate Prisma with `npm run db:generate`, and run the worker alongside the web and API with `npm run worker -w backend`. Use `npm run seed:demos -w backend` and `npm run seed:demo-documents -w backend` for development demonstrations. [Media uploads](docs/CLOUDINARY_UPLOADS.md) · [Demo data](docs/DEMO_DATA.md) · [Data-room security](docs/DATA_ROOM_SECURITY.md) · [RAG pipeline](docs/RAG_PIPELINE.md)

## Screenshots

![VentureBid live auction directory](docs/images/venturebid-live-auctions.png)

![VentureBid sign-in screen](docs/images/venturebid-sign-in.png)

## Architecture

```mermaid
flowchart LR
  Web["React and Vite"] -->|REST| API["Express API"]
  Web <-->|Socket.IO| API
  API --> DB["PostgreSQL with pgvector"]
  API --> Redis["Redis and BullMQ"]
  Redis --> Worker["Node maintenance worker"]
  Worker --> DB
  Worker -->|Committed events| Redis
  API --> Cloudinary["Cloudinary"]
  Worker --> Cloudinary
  API --> Gemini["Gemini"]
  Worker --> Gemini
  API --> SMTP["SMTP through Nodemailer"]
```

```mermaid
erDiagram
  USER ||--o{ AUTH_SESSION : opens
  AUTH_SESSION ||--o{ REFRESH_TOKEN : rotates
  USER ||--o{ STARTUP : owns
  STARTUP ||--o{ CAMPAIGN : lists
  STARTUP ||--o{ STARTUP_IMAGE : displays
  STARTUP ||--o{ STARTUP_DOCUMENT : stores
  STARTUP ||--o{ DATA_ROOM_ACCESS : scopes
  USER ||--o{ DATA_ROOM_ACCESS : requests
  STARTUP_DOCUMENT ||--o{ DOCUMENT_CHUNK : indexes
  CAMPAIGN ||--o{ FUNDING_PROPOSAL : receives
  CAMPAIGN ||--o{ PARTNERSHIP_PROPOSAL : receives
  CAMPAIGN ||--o{ ACQUISITION_BID : receives
  CAMPAIGN ||--o{ PROXY_BID : configures
  CAMPAIGN ||--o{ ACQUISITION_OFFER : receives
  ACQUISITION_OFFER ||--o{ ACQUISITION_OFFER_REVISION : records
  USER ||--o{ NOTIFICATION : receives
```

Campaign mutations write an outbox event in the same transaction. The worker handles deadlines, document ingestion and notification delivery. The API uses the database to authorize actions and treats Socket.IO updates as notifications about committed state. [Architecture notes](docs/ARCHITECTURE.md) · [Database design](docs/database-architecture.md)

## Deployment and verification

The [deployment guide](docs/DEPLOYMENT.md) covers the full Docker stack and the Vercel, Render, Supabase and Redis setup. The [test report](TEST_REPORT.md) records scenarios and measured results. The [security audit](docs/SECURITY_AUDIT.md) records fixes and remaining production checks.

For a code walkthrough, start with the [codebase learning guide](LEARN_CODEBASE.md) and the [interview guide](docs/INTERVIEW_GUIDE.md).
