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
