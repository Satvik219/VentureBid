# VentureBid

_Where innovation meets opportunity._

VentureBid is a marketplace for people building startups and software projects. It gives founders a place to present what they’re building, find investors or co-founders, and compare the offers they receive. Developers who want to hand off a project can list it for acquisition.

- **Funding** — Investors propose a funding amount and the equity they’d want in return. Founders can compare those terms side by side.
- **Partnerships** — Founders can look for co-founders or business partners, and interested people can propose how they’d contribute.
- **Acquisitions** — Owners can auction an existing transferable software asset, and interested buyers can place manual or private automatic bids.

The project also plans to let authorized investors ask questions about documents that a founder shares, such as a pitch deck or business plan. Funding and partnership offers are non-binding, and acquisitions are simulated.

You can create an account, publish a startup listing, and search public listings by industry or stage. Founders can create funding, partnership, and software acquisition campaigns. Buyers can place manual or private proxy bids in acquisition auctions. No funds or assets transfer through VentureBid.

## Run locally

Use Node.js 24 or newer. From the repository root, run `npm install` once, then `npm run dev:local` to start the API and frontend. Open the frontend at `http://localhost:5173` so its origin matches the local Google Identity Services configuration. Use `npm run build` to create a production frontend build and `npm run lint` for lint checks. See [DESIGN_NOTES.md](DESIGN_NOTES.md) for the frontend structure and the central design tokens.

See [Campaign Engine](docs/CAMPAIGN_ENGINE.md) for funding and partnership flows. See [Acquisition Engine](docs/ACQUISITION_ENGINE.md) and the [API reference](docs/API.md) for acquisition bidding, privacy, and recovery behavior.

Password recovery sends a one-time email code and stores its HMAC in Redis. Configure all `SMTP_*` values in `backend/.env` to enable delivery; see the [API reference](docs/API.md) for the OTP and reset flow.
