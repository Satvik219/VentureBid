# VentureBid

_Where innovation meets opportunity._

VentureBid is a marketplace for people building startups and software projects. It gives founders a place to present what they’re building, find investors or co-founders, and compare the offers they receive. Developers who want to hand off a project can list it for acquisition.

- **Funding** — Investors propose a funding amount and the equity they’d want in return. Founders can compare those terms side by side.
- **Partnerships** — Founders can look for co-founders or business partners, and interested people can propose how they’d contribute.
- **Acquisitions** — Developers can list a project or software asset, and interested buyers can bid on it.

The project also plans to let authorized investors ask questions about documents that a founder shares, such as a pitch deck or business plan. Funding and partnership offers are non-binding, and acquisitions are simulated.

You can create an account, publish a startup listing, and search public listings by industry or stage. Founders can create funding and partnership campaigns, receive and revise proposals, and compare them before selecting one. Acquisitions and document Q&A remain planned.

## Run locally

Use Node.js 24 or newer. From the repository root, run `npm install` once, then `npm run dev:local` to start the API and frontend. The frontend is available at `http://127.0.0.1:5173`. Use `npm run build` to create a production frontend build and `npm run lint` for lint checks. See [DESIGN_NOTES.md](DESIGN_NOTES.md) for the frontend structure and the central design tokens.

See [Campaign Engine](docs/CAMPAIGN_ENGINE.md) for the Phase 3 funding and partnership flows, API routes, and known limits.
