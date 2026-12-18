# API reference

The API base path is `/api/v1`. Authenticated routes use the existing VentureBid bearer access token. Successful writes return JSON; validation errors use the shared API error structure. Currency inputs and outputs are decimal strings representing integer paise.

## Password reset

| Method | Path | Body | Notes |
| ------ | ---- | ---- | ----- |
| `POST` | `/auth/forgot-password` | `{ "email": "founder@example.com" }` | Sends a six-digit code when the account exists. The same generic `202` response is returned for unknown emails. |
| `POST` | `/auth/reset-password` | `{ "email": "founder@example.com", "otp": "123456", "password": "new-long-password", "confirmPassword": "new-long-password" }` | Code expires after 10 minutes, allows at most five attempts, and is consumed once. A successful reset revokes all existing sessions. |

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
