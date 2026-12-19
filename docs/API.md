# API reference

## Phase 7 routes

| Endpoint                                                                                                                                     | Purpose                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| GET /auctions/live, /auctions/upcoming, /auctions/closed                                                                                     | Search and filter by status, industry, stage, dates, starting price and current bid. Price bounds are paise strings. |
| GET /auctions/:campaignId and /auctions/:campaignId/participants                                                                             | Public room metadata and approximate distinct viewers                                                                |
| PUT /campaigns/:campaignId/proxy-bid                                                                                                         | Existing private proxy maximum accepts optional incrementPaise                                                       |
| POST /campaigns/:campaignId/compare-proposals                                                                                                | Founder-only comparison of two to six proposalIds and an optional term-sheet question                                |
| GET, POST /watchlist and DELETE /watchlist/:id                                                                                               | Manage the caller's saved startupId or campaignId records                                                            |
| GET /notifications and PATCH /notifications/:id/read or /notifications/read-all                                                              | Private feed with unread count and read controls                                                                     |
| GET /dashboard/overview, /dashboard/my-startups, /dashboard/my-campaigns, /dashboard/my-proposals                                            | Owner and participant activity                                                                                       |
| GET /dashboard/my-bids, /dashboard/my-active-auctions, /dashboard/my-proxy-bids, /dashboard/my-acquisition-offers, /dashboard/selected-deals | Private auction and negotiation activity                                                                             |

Startup discovery also accepts sellingMode, campaignStatus, fundingMin, fundingMax, priceMin, priceMax, ending=1, and semantic=1.

Funding proposal submissions and revisions can include termSheetId for a PDF shared with that investor in the campaign's Data Room.

## Flexible acquisitions

- `POST /startups/:startupId/acquisition-campaigns` creates a draft with `sellingMode`, `title`, `description`, and transfer asset `details`. Required asset fields are included assets, seller rights, license terms, source code availability, demo and documentation URLs, business model, market research, transfer conditions, and the seller declaration.
- `GET /campaigns/:campaignId/selling-mode` returns the current campaign with its audience-scoped configuration. `PATCH` accepts the same body as creation and requires the founder's bearer token and an `Idempotency-Key`. Mode edits are draft-only.
- `LIVE_NOW` and `SCHEDULED_AUCTION` accept `durationMinutes`, `antiSniping` and auction prices in `details`. Scheduled auctions also require an ISO-8601 `startsAt`. Publish via `POST /campaigns/:campaignId/publish`.
- `OPEN_MARKETPLACE` accepts optional `expectedPricePaise`, `minimumOfferPaise`, their respective `expectedPricePublic` and `minimumOfferPublic` flags, `offersCloseAt`, `negotiationAllowed` and `marketplaceTerms`. Closing an active marketplace listing without a deal uses `POST /campaigns/:campaignId/no-deal`.
- `GET` and `PUT /campaigns/:campaignId/auction-reminder` read or subscribe the signed-in user to an upcoming auction reminder.
- Private offer routes, request formats, attachment access and notifications are documented in [Acquisition offers API](ACQUISITION_OFFERS.md).

## Phase 5 data rooms and documents

All routes are below `/api/v1` and require a bearer session. Founders manage requests and documents for their own listings. The data room and status responses expose metadata only.

| Method | Path                                   | Behavior                                                                                                                      |
| ------ | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/startups/:startupId/data-room`       | Returns the caller's visible documents, room role and request status.                                                         |
| POST   | `/startups/:startupId/access-requests` | Creates or returns the caller's existing access request.                                                                      |
| GET    | `/startups/:startupId/access-requests` | Lists access requests for the founder.                                                                                        |
| PATCH  | `/access-requests/:requestId`          | Accepts `status` of `APPROVED`, `REJECTED` or `REVOKED`.                                                                      |
| POST   | `/startups/:startupId/documents`       | Accepts PDF multipart fields `file`, `type`, `visibility` and `allowAi`. Private term sheets also require `restrictedUserId`. |
| GET    | `/startups/:startupId/documents`       | Lists current authorized document metadata.                                                                                   |
| GET    | `/documents/:documentId/status`        | Returns authorized document metadata and indexing status.                                                                     |
| GET    | `/documents/:documentId/access`        | Proxies authorized PDF bytes without exposing a provider URL.                                                                 |
| DELETE | `/documents/:documentId`               | Invalidates a founder-owned document and queues provider cleanup.                                                             |
| POST   | `/startups/:startupId/chat`            | Takes `question` and returns an answer, evidence status, citations, limitations and suggestions.                              |
| GET    | `/startups/:startupId/chat/history`    | Returns a bounded history filtered by current source permissions.                                                             |

Startup media uses `GET /startups/image-limits`, `POST /startups/:id/images/:kind`, and `DELETE /startups/:id/images/:imageId`. Send one `image` file per POST, and include `?replace=<imageId>` to replace an existing slot. `DELETE /startups/:id` applies to owner drafts with no campaigns or documents. See [media uploads](CLOUDINARY_UPLOADS.md) and [data room security](DATA_ROOM_SECURITY.md).

The API base path is `/api/v1`. Authenticated routes use the existing VentureBid bearer access token. Successful writes return JSON; validation errors use the shared API error structure. Currency inputs and outputs are decimal strings representing integer paise.

## Password reset

| Method | Path                    | Body                                                                                                                           | Notes                                                                                                                                |
| ------ | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `POST` | `/auth/forgot-password` | `{ "email": "founder@example.com" }`                                                                                           | Sends a six-digit code when the account exists. The same generic `202` response is returned for unknown emails.                      |
| `POST` | `/auth/reset-password`  | `{ "email": "founder@example.com", "otp": "123456", "password": "new-long-password", "confirmPassword": "new-long-password" }` | Code expires after 10 minutes, allows at most five attempts, and is consumed once. A successful reset revokes all existing sessions. |

Redis stores only an HMAC of each OTP. The API also rate-limits reset requests by IP and applies a per-email resend cooldown. Configure all `SMTP_*` values in `backend/.env` before enabling email delivery; keep the credentials private.

## Acquisition campaigns

Create an acquisition draft with `POST /startups/:startupId/campaigns`. Send `type: "ACQUISITION"`, common campaign fields, and `details` containing `assetsIncluded`, `assetsExcluded`, `sellerOwnershipRights`, `licenseInformation`, `sourceCodeAvailability`, `demoUrl`, `technicalDocumentationUrl`, `businessModel`, `marketResearch`, `transferConditions`, `ownershipDeclarationAccepted: true`, `startingPricePaise`, `reservePricePaise`, `reservePricePublic`, and `minimumBidIncrementPaise`. The authenticated user must own a published startup beyond the idea stage. `reservePricePaise` must be greater than or equal to `startingPricePaise`; schedule end must follow start.

Use existing campaign management endpoints:

- `GET /campaigns?type=ACQUISITION` lists public auctions.
- `GET /campaigns/:campaignId` returns the permitted campaign state and server time.
- `PATCH /campaigns/:campaignId` edits eligible draft terms.
- `POST /campaigns/:campaignId/publish` publishes or schedules the auction.
- `POST /campaigns/:campaignId/cancel` cancels only an auction that has not started and has no bids.

## Bids and proxy bidding

| Method   | Path                               | Body                            | Notes                                                                                         |
| -------- | ---------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------- |
| `POST`   | `/campaigns/:campaignId/bids`      | `{ "amountPaise": "5000000" }`  | Authenticated manual bid. Requires `Idempotency-Key`.                                         |
| `GET`    | `/campaigns/:campaignId/bids`      | —                               | Pseudonymous committed bid history, current bid, minimum next bid, and reserve-met flag.      |
| `GET`    | `/campaigns/:campaignId/proxy-bid` | —                               | Authenticated bidder's own private maximum only.                                              |
| `PUT`    | `/campaigns/:campaignId/proxy-bid` | `{ "maximumPaise": "7500000" }` | Create/update private maximum. Requires `Idempotency-Key`.                                    |
| `DELETE` | `/campaigns/:campaignId/proxy-bid` | —                               | Cancel future automatic bidding, preserving accepted public bids. Requires `Idempotency-Key`. |

The client must keep the same UUID idempotency key when retrying one logical operation, and use a new key for a changed payload. The same key with different content returns `409`. A bid below the current minimum returns `422`; a scheduled, closed, or expired auction returns `409`; a seller self-bid returns `403`.

Private reserve values are returned only to the campaign owner; public users receive `reserveMet`. Proxy maximums are returned only to their owner. Bid history uses aliases and does not expose bidder IDs.

## Realtime events

Authenticated Socket.IO clients join with `campaign:join` and a campaign ID. Room access follows campaign visibility and participation. The outbox broadcasts committed `acquisition:bid-accepted`, `acquisition:extended`, `acquisition:result`, `campaign:updated`, and `campaign:closed` events with a monotonically increasing campaign version. Clients discard older events and reload authoritative campaign state after a newer event or reconnection.

See [Acquisition Engine](ACQUISITION_ENGINE.md) for lifecycle, concurrency, pricing, reserve, soft-close, worker recovery, and privacy details. See [Campaign Engine](CAMPAIGN_ENGINE.md) for funding and partnership APIs.
