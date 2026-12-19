# Marketplace integration

| Entry point              | Workflow                                                                    |
| ------------------------ | --------------------------------------------------------------------------- |
| Live Auctions            | Discovery, auction rooms, bids, proxy settings and scheduled reminders      |
| Acquisitions             | Private Open Marketplace offers and auction listing links                   |
| Explore                  | Public searches, deterministic filters, optional semantic ranking and saves |
| Funding and Partnerships | Proposals, deterministic comparison and founder selection                   |
| Dashboard                | Private activity, watchlist, notifications and Data Room status             |

Apply the Prisma migrations and generate the client before starting the API and worker. The worker handles lifecycle events, notifications and document processing. Database, Redis, browser and provider checks are recorded in [project progress](../PROGRESS.md).

API aur worker alag processes hain. Redis events deliver karta hai. State ka final source PostgreSQL hai.
