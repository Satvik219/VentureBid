# Acquisition auction engine

The same engine serves dedicated [auction rooms](LIVE_AUCTION_PLATFORM.md) and buyer-defined [automatic increments](PROXY_BIDDING.md).

Live Now and Scheduled Auction share this engine. Live Now starts at publication. Scheduled Auction starts through BullMQ and PostgreSQL reconciliation. Open Marketplace uses a separate private negotiation flow. [Selling modes](FLEXIBLE_SELLING_MODES.md) · [Negotiation](OPEN_MARKETPLACE_NEGOTIATION.md)

Phase 4 adds acquisition campaigns to the shared Campaign model. An acquisition campaign describes an existing transferable product or software asset. It is not a listing for an unbuilt idea. Sellers make an ownership declaration; VentureBid does not independently verify title, licensing, or transferability.

## Lifecycle

The founder must own a published startup whose stage is beyond `IDEA`. The founder creates an acquisition draft with included and excluded assets, rights and license statements, source-code status, demo and documentation links, business and market context, integer-paise prices, schedule, transfer conditions, reserve visibility, and the required ownership declaration. The reserve must be at least the starting price and the end must follow the start. Draft terms can be edited before publishing. Once published, critical terms are locked. Cancellation is allowed only before the scheduled start and before any bid.

At its deadline, a BullMQ job locks the campaign and asks PostgreSQL for the authoritative time. It selects the highest eligible bidder only when the reserve is met. Otherwise it records `NO_DEAL`. A selected person is a prospective buyer only; no money, source code, or legal ownership transfers. Duplicate and stale jobs safely recheck state. A periodic reconciler recovers missed jobs after worker or Redis interruptions.

## Bid validation, locking, and transactions

Manual and proxy writes use authenticated HTTP endpoints. The service locks the campaign row with parameterized Prisma raw SQL before reading the latest state and database clock. Yeh race condition rokta hai: bina row lock ke do requests ek hi purani price dekh kar invalid bids accept kar sakti hain. PostgreSQL row-level lock un requests ko serial order me chalata hai.

Bid, current price, leader, reserve state, anti-sniping deadline, version, idempotency response, notification, and outbox event commit in one ACID transaction. Iska matlab all related changes ek saath durable hote hain. Agar validation ya database write fail ho, rollback bid aur state update dono hata deta hai. Socket event commit ke baad outbox worker publish karta hai, taaki clients ko kabhi uncommitted bid na dikhe. Transactions me external HTTP, upload, ya LLM calls nahi hote.

Amounts are integer paise and must satisfy the current minimum. Sellers cannot bid on their own auction. The database is authoritative; Redis is only used to deliver work and events. Transient serialization/deadlock failures retry a bounded number of times.

## Idempotency and concurrency

Each logical write includes an `Idempotency-Key`. The durable PostgreSQL row stores a canonical payload fingerprint and result in the same transaction as the bid. Same key and same payload replays the original response; same key with a different payload returns conflict. A failed transaction leaves no stuck in-progress key. Idempotency answers “is this a retry of the same action?” Row locking answers “which concurrent action sees the latest state?” Both are required: a lock alone does not stop an HTTP retry from placing the same intent twice.

The browser creates a UUID per logical bid and keeps it across retries. It clears that key only after a confirmed successful response.

## Proxy pricing algorithm

Proxy limits are private and only the bidder can retrieve their own active maximum. For each transaction, the service combines active proxy maxima with the current public standing bid and any manual offer. It sorts by maximum descending, then a shared PostgreSQL registration sequence ascending, then bidder UUID ascending as a deterministic final tie-break. Equal maximum bids therefore stay with the earlier registered maximum even when requests arrive within the same millisecond.

With competing limits, the public price is the greater of the current price, starting price, and runner-up maximum plus one minimum increment, capped at the leader's maximum. If the leader's private cap can meet the reserve, the proxy bids up to the reserve when needed; it never exceeds its cap. A manual offer is a maximum the buyer is willing to pay; a competing proxy can raise the displayed price only as needed and never beyond that manual offer or the proxy leader's own maximum. With no competition and a cap below reserve, a proxy does not emit an unnecessary bid. A manual offer meeting the public minimum can become the standing price. Updating a proxy limit can raise the price or change the leader, but cannot retract accepted public bids. Cancelling a proxy stops future automatic responses while retaining the accepted public bid and history.

## Reserve and anti-sniping

The seller reserve is the minimum acceptable acquisition price. A below-reserve final bid results in `NO_DEAL`, which protects the seller from being treated as having accepted an undesirable amount. Public reserve mode can expose the amount. Private mode exposes only `reserveMet`; the amount and bidder IDs are stripped from API and socket payloads. Proxy maxima never enter public responses or outbox payloads.

The default soft close watches the final 30 seconds. An eligible bid extends the deadline to 60 seconds from database time, up to 10 times, and never shortens it. Backend time controls fairness; a browser clock only renders the server deadline. Proxy responses generated by one logical operation create at most one extension. Closure jobs include the scheduled deadline, and stale jobs recheck PostgreSQL state before closing.

## API and realtime events

All paths are under `/api/v1`:

| Method and path                           | Purpose                                                                      |
| ----------------------------------------- | ---------------------------------------------------------------------------- |
| `POST /startups/:startupId/campaigns`     | Create acquisition draft with `type: ACQUISITION` and acquisition `details`. |
| `PATCH /campaigns/:campaignId`            | Edit eligible draft terms.                                                   |
| `POST /campaigns/:campaignId/publish`     | Publish or schedule after review.                                            |
| `POST /campaigns/:campaignId/cancel`      | Cancel only before start and before bids.                                    |
| `POST /campaigns/:campaignId/bids`        | Submit a manual bid; requires `Idempotency-Key`.                             |
| `GET /campaigns/:campaignId/bids`         | Read permitted pseudonymous public bid history.                              |
| `GET /campaigns/:campaignId/proxy-bid`    | Read the signed-in user's own proxy maximum.                                 |
| `PUT /campaigns/:campaignId/proxy-bid`    | Create or update a private maximum; requires `Idempotency-Key`.              |
| `DELETE /campaigns/:campaignId/proxy-bid` | Cancel future proxy behavior; requires `Idempotency-Key`.                    |

Committed outbox events are `acquisition:bid-accepted`, `acquisition:extended`, `acquisition:result`, `campaign:updated`, and `campaign:closed`. Authenticated room joins check campaign visibility and participation. Socket payloads use campaign versions, omit private maximums, reserve values in private mode, internal idempotency rows, and direct buyer identity. On reconnect the page fetches the current API representation; listeners are removed on unmount.

## Recovery and trade-offs

PostgreSQL remains the final authority when queue scheduling is delayed or duplicated. The worker schedules a new deadline after an extension and reconciliation re-enqueues due lifecycle work. The outbox records the committed state before Redis publication, so transient failures retry without losing the database result. This favors correctness over an instantaneous event: a client may briefly wait for the outbox poll, then receives a safe event.

Proxy resolution is deterministic and deliberately uses a single campaign lock for a short transaction. This limits throughput for one unusually busy auction but avoids price, leader, and history divergence. The current UI uses server-confirmed data and browser polling through HTTP refresh after versioned events; no payment, escrow, legal closing, private document data room, or Ask This Startup feature is included in Phase 4.

## Hinglish recap

- Seller sirf existing aur transferable software asset list karta hai; ownership checkbox seller ki declaration hai, independent proof nahi.
- Race condition tab hoti hai jab simultaneous bids ek purani price padhte hain. Campaign row lock un bids ko one-by-one chalata hai.
- ACID transaction me bid, price, leader, deadline, idempotency aur outbox saath commit hote hain. Failure aaye toh rollback sab changes hata deta hai.
- Idempotency same request retry ko pehchanta hai; row lock different buyers ki competing requests ko latest state ke against check karta hai.
- Reserve seller ka minimum acceptable amount hai. Proxy cap reserve tak nahi pahunchti toh seller ko low bid accept nahi maana jaata.
- Proxy maximum private hota hai; equal limits me shared PostgreSQL sequence pehle registered limit ko jeetata hai.
- Anti-sniping backend deadline extend karta hai, kyunki browser clock authoritative nahi hoti.
- BullMQ job duplicate ya late ho sakti hai; closure pehle PostgreSQL state lock karke recheck karta hai.
- Winner sirf prospective buyer hai. Agreement, due diligence, payment, ya ownership transfer VentureBid me nahi hota.
