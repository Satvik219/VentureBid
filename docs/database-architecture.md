# Database architecture

## Phase 1 schema

| Model        | Keys and relationships                                                                                                                                     |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User         | UUID primary key; unique normalized email; optional unique Google subject; nullable bcrypt hash for Google-only accounts; profile and timestamps           |
| AuthSession  | UUID primary key and indexed user foreign key; fixed expiry and optional revocation; cascade on user deletion                                              |
| RefreshToken | JWT identifier as UUID primary key; indexed session foreign key; unique SHA-256 token hash and optional consumption timestamp; cascade on session deletion |

An account must have a password hash or Google subject. Authenticated API requests check the session in PostgreSQL. Refresh rotation locks the session row before consuming a token and issuing its replacement in the same transaction. If a consumed token is replayed, the entire session is revoked. Independent logins create separate sessions. An expiry-indexed worker job removes old sessions and their token history. Redis availability affects readiness and rate limiting while session validity stays in PostgreSQL.

## Phase 2 schema

`Startup` uses a UUID and an indexed owner foreign key to `User`. PostgreSQL checks lifecycle timestamps and public visibility. Discovery queries use a generated weighted search document and a partial GIN index on public, published records.

`StartupImage` belongs to a startup, stores a unique Cloudinary asset ID, and has a unique slot within each kind. Database constraints reserve one slot each for the logo and cover and five slots for screenshots. Owner actions lock the startup row before changing lifecycle state or image slots.

## Future models

| Model                      | Intended relationships and constraints                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Campaign                   | FK to Startup; discriminator and lifecycle; index on startup/status and status/window                                          |
| FundingCampaignDetails     | One-to-one PK/FK to Campaign; funding goal and equity constraints                                                              |
| PartnershipCampaignDetails | One-to-one PK/FK to Campaign; ownership terms and partner requirements                                                         |
| AcquisitionCampaignDetails | One-to-one PK/FK to Campaign; reserve amount, timing and auction terms                                                         |
| FundingProposal            | FK to FundingCampaignDetails and proposer User; indexed by campaign/status and proposer                                        |
| PartnershipProposal        | FK to PartnershipCampaignDetails and proposer User; indexed by campaign/status and proposer                                    |
| ProposalRevision           | FK to exactly one proposal table enforced by CHECK; unique revision number per proposal; immutable proposal terms              |
| AcquisitionBid             | FK to AcquisitionCampaignDetails and bidder User; index by campaign and creation order; accepted bids recorded transactionally |
| ProxyBid                   | FK to AcquisitionCampaignDetails and bidder User; unique campaign/bidder pair                                                  |
| StartupDocument            | FK to Startup and uploading User; private storage identifier, unique per provider account                                      |
| DataRoomAccess             | FKs to Startup, authorized User and granting User; unique startup/authorized-user pair; optional expiry/revocation             |
| DocumentChunk              | FK to StartupDocument; unique document/chunk index; vector and text search indexes                                             |
| ChatSession                | FKs to Startup and requesting User; scope access to the data room                                                              |
| ChatMessage                | FK to ChatSession; role, message content, timestamp and grounded source references                                             |
| IdempotencyRecord          | FK to User; unique user/action/key; request fingerprint and replayable outcome                                                 |
| Watchlist                  | FKs to User and Campaign; unique user/campaign pair                                                                            |
| Notification               | FK to recipient User; read status and timestamp indexes                                                                        |
| OutboxEvent                | Unique event identifier, payload and retry state; index pending events; insert with the originating mutation                   |

Use concrete foreign keys for typed relationships. Enforce campaign subtype consistency with a discriminator included in a composite parent key and matching subtype checks, or a constraint with equivalent semantics. Add checks that require nonnegative monetary values and bound valid equity at the database layer. Campaign and bid design will define transactional winner and proposal-selection invariants.

## Data representation and migrations

Store money in PostgreSQL `BIGINT` integer paise. Serialize Prisma/JavaScript `BigInt` as decimal strings at the API boundary and parse validated decimal strings on input. Avoid conversion to JavaScript `Number` for stored amounts. Store equity in integer basis points from 0 to 10,000. Use `TIMESTAMPTZ` and serialize dates as UTC ISO 8601. Use immutable ordered SQL migrations. Review generated SQL and test migrations on a new database before promotion.

The local image contains pgvector. The RAG migration will install the extension, set the vector dimensions to match the selected Gemini embedding model, and add vector and PostgreSQL full-text indexes.
