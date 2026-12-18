# Funding and partnership campaigns

Phase 3 adds PostgreSQL-backed funding and partnership campaigns. Campaigns belong to a published startup and its founder. Funding terms store integer paise and equity basis points; partnership terms describe the role and expected contribution. Offers are non-binding.

## Lifecycle and concurrency

Campaigns move through `DRAFT`, `SCHEDULED`, `ACTIVE`, `CLOSED`, `SELECTED`, `CANCELLED`, or `NO_DEAL`. The database checks valid transitions, required type-specific detail, and selection consistency. A partial unique index allows one scheduled or active campaign per startup. PostgreSQL row locks serialize publication, cancellation, proposal submission, revision, closure, and selection. The database clock decides whether a campaign is open. Scheduled transitions are reconciled by a BullMQ worker so missed timers recover after restarts.

Founders may edit terms until the first proposal. Proposal revisions retain immutable snapshots and are allowed while the campaign is open. A founder can select one active proposal after closure; there is no automatic highest-offer winner. Selection and campaign state changes commit together.

Each proposal submission or revision requires an `Idempotency-Key`. Its canonical request fingerprint and response are stored transactionally with the proposal. Repeating the same key and request replays the saved response; reusing it with different data returns a conflict. Outbox rows are written in the same database transaction as campaign changes. Workers publish committed events through Redis to authenticated Socket.IO clients and create deduplicated notifications.

Private campaign details are available only to the founder and proposal participants. Public terms may be shown to anyone. Socket room joins repeat that access check; emitted proposal events omit offer contents and participant identity.

## API

All routes are under `/api/v1`.

| Method and path                                       | Purpose                                                                              |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `GET /campaigns?type=FUNDING\|PARTNERSHIP&search=...` | List public campaigns; authenticated users may also see their own private campaigns. |
| `POST /startups/:startupId/campaigns`                 | Create a founder-owned draft.                                                        |
| `GET /campaigns/:campaignId`                          | Read campaign details allowed by visibility.                                         |
| `PATCH /campaigns/:campaignId`                        | Edit a founder-owned draft or editable campaign.                                     |
| `POST /campaigns/:campaignId/publish`                 | Publish or schedule a campaign.                                                      |
| `POST /campaigns/:campaignId/cancel`                  | Cancel a founder-owned campaign.                                                     |
| `POST /campaigns/:campaignId/no-deal`                 | Close with no selected proposal.                                                     |
| `GET /campaigns/:campaignId/funding-proposals`        | Read proposals allowed to the caller.                                                |
| `POST /campaigns/:campaignId/funding-proposals`       | Submit a funding proposal (`Idempotency-Key` required).                              |
| `PATCH /funding-proposals/:proposalId`                | Revise an owned proposal (`Idempotency-Key` required).                               |
| `POST /funding-proposals/:proposalId/select`          | Select a proposal as the founder after close.                                        |
| `GET /campaigns/:campaignId/partnership-proposals`    | Read proposals allowed to the caller.                                                |
| `POST /campaigns/:campaignId/partnership-proposals`   | Submit a partnership proposal (`Idempotency-Key` required).                          |
| `PATCH /partnership-proposals/:proposalId`            | Revise an owned proposal (`Idempotency-Key` required).                               |
| `POST /partnership-proposals/:proposalId/select`      | Select a proposal as the founder after close.                                        |

The campaign detail response includes proposal history only where the caller has access. Funding amounts are serialized as decimal strings to preserve integer precision.

## User interface and limits

The public Funding and Partnerships pages list campaigns. Founders create campaigns from a published startup, edit and publish them, view proposals, and select a proposal after closing. Investors and partners submit proposals and revise their own offers. The campaign page receives live updates and displays dates using the browser clock; the API remains authoritative for all mutations.

Acquisition campaigns and bidding are implemented in Phase 4; see [Acquisition Engine](ACQUISITION_ENGINE.md) and [API reference](API.md). Proposal document attachments, shortlisting, and a notification inbox are still pending. Notifications are persisted and emitted but have no dedicated inbox UI. There is no binding contract, escrow, payment, securities transaction, or ownership transfer. Integration test sources remain local and are excluded from the repository.
