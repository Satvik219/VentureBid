# VentureBid production data migration

## Findings

The development database is the Supabase PostgreSQL project referenced by `DATABASE_URL` and `DIRECT_DATABASE_URL` in `backend/.env`. Both settings identified the same project. The deployed Vercel frontend uses the Render API. Its public startup endpoint reported zero results. The public endpoint cannot expose production table counts or establish which Supabase project backs it. [Deployed API](https://venturebid-api.onrender.com/api/v1/startups)

The read-only development inventory contains 3 users, 16 published startups, 16 campaigns, 52 images, 12 public-approved PDFs with 24 indexed chunks and one accepted auction bid. There were zero funding proposals, partnership proposals, marketplace acquisition offers and proxy bids. All 16 startups carry the fictional demo flag and belong to the same seeded account, **VentureBid demo**. The owner uses a seeded identity that does not qualify for automatic Google identity mapping. ShelfSignal has a separate bidder relationship to verify.

| Opportunity | Active                                                              | Closed                             |
| ----------- | ------------------------------------------------------------------- | ---------------------------------- |
| Funding     | ParcelNest                                                          | BuildWise, QueueLess, SkillBridge  |
| Partnership | StudioRelay                                                         | AgriConnect, EcoTrack, EventSphere |
| Acquisition | DockTrace, FieldKind, QuietDesk, ShelfSignal, TrailLedger, VoltCrew | FinPilot, SecurePulse              |

The image records include 48 Cloudinary public IDs and stored delivery URLs, plus four bundled demo cover references for DockTrace, FieldKind, QuietDesk and VoltCrew. All 48 stored Cloudinary URLs returned successful image responses in the development audit. The plan prints public IDs and delivery types for the selected records. Authenticated delivery URLs stay out of its report. Import preserves both the stored URL and public ID. Production needs access to the same Cloudinary assets, including private PDFs and any proposal attachments selected later.

The public showcase preserves `isDemo=true`. Set `PUBLIC_DEMO_STARTUP_IDS` in Render to the comma-separated UUIDs from the approved and verified production batch. Eligible records must also be published and public. Startup and opportunity pages label them as fictional. Public approved demo campaigns show browser-only practice proposal and auction controls; they do not create proposals or bids on the server. Signed-in visitors can open public-approved demo PDFs and ask questions using those approved documents. Private or participant-only documents, restricted recipients and term sheets stay outside this showcase access.

## Read-only review and backup

Run these commands from the repository root. The script reads the development endpoint from `backend/.env`. Set the production connection through `PRODUCTION_DATABASE_URL` or append `--target-env-file <private-env-file> --target-key <variable-name>` to the commands. Use the production project's direct or session-pooler connection. The script compares the normalized Supabase project and database identifiers and rejects a shared source and target. Never paste credentials into chat or check them in. [Supabase PostgreSQL connections](https://supabase.com/docs/guides/database/connecting-to-postgres)

```powershell
node backend/src/scripts/migrate-startups.js inventory
node backend/src/scripts/migrate-startups.js backup
node backend/src/scripts/migrate-startups.js plan --manifest <private-manifest.json>
```

The backup command creates a custom-format dump of the production `public` application schema outside the repository and validates that `pg_restore` can read its catalog. Keep the archive and receipt together in private storage. The archive includes production account and session records for recovery. The import never reads or restores those records. Native `pg_dump` and `pg_restore` must be compatible with the target PostgreSQL version. You can add `--docker-backup` to use PostgreSQL 17 tools in Docker when the database version and TLS configuration permit it. [Supabase backup guidance](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)

Use a JSON manifest stored outside the repository. Set `startups`, `campaigns` and `documents` to arrays of reviewed source UUIDs. At least one startup must be selected. Each campaign or document must belong to a selected startup. An empty campaign or document array excludes that category. Set `verifiedUsers` to a JSON object whose keys are source user UUIDs and whose values are existing production user UUIDs. Leave it empty to use automatic Google identity matches only.

The plan reports source and target counts, exact selected record IDs, startup owners, campaigns, documents, image public IDs, duplicate names and storage references, ID conflicts and unresolved account relationships. It includes the images from selected startups and the dependent proposal, offer and bid histories of selected campaigns. Review the returned IDs before approving the generated fingerprint. Source and target are read in read-only transactions during planning.

A verified Google subject can map automatically. Email matches require an explicit production user ID in the manifest and independent verification of the account by the operator. A conflicting Google identity blocks the mapping. If a record depends on a missing account, hold it until the owner or participant is verified in production or the user decides to skip it. The script never creates, modifies or merges accounts.

For the seeded demo owner, use `demoFounder: { "sourceId": "<seeded-owner-UUID>", "targetId": "<verified-dedicated-account-UUID>" }` after the operator verifies control of the dedicated production founder account. The script limits this mapping to the known demo seed and checks that the target is Google-linked and owns no genuine startups. Approve the exact mapping shown in the plan. Match the ShelfSignal bidder separately through their verified identity.

For the two-year showcase window, put the planned import date as an ISO UTC datetime in `demoImportDate`. The plan shows the resulting deadline for each active or scheduled fictional campaign. Auction, funding and partnership campaigns get an end date. Open marketplace campaigns get an offer deadline. Closed campaigns keep their historical dates and status.

## Apply and verify after approval

```powershell
node backend/src/scripts/migrate-startups.js apply --manifest <private-manifest.json> --approval <approved-fingerprint> --receipt <backup-receipt.json>
node backend/src/scripts/migrate-startups.js verify --approval <approved-fingerprint>
```

The import validates the backup receipt and compares the approved plan to fresh source rows. It checks user mappings and conflicts again inside a Prisma transaction and inserts the selected rows under their original IDs. Dependent references use the verified production user IDs. The script remaps bid registration numbers through the production sequence while maintaining relative order. It reads the imports back and records the result in a separate PostgreSQL migration ledger in the same transaction. Repeating an approved batch verifies the existing rows. An unexpected ID or media conflict stops the import.

Users, password hashes, JWT sessions, refresh tokens, idempotency records, watchlists, reminders, notifications, outbox history and data-room grants or chats are outside the import. The script preserves selected PDF references, visibility and extracted chunks. Production access still follows the app's existing permissions and storage configuration. Existing production records remain in place. The migration neither resets schema migrations nor schedules historical notifications.

Run post-import database verification, deploy the backend and frontend revision, and check each approved public startup detail, its images and campaign routes on the deployed website. Verify that private, draft and unapproved demo records stay out of public discovery. Pending storage or frontend checks should remain open in the migration report.

## Rehearsal and production status

The migration was rehearsed on two disposable PostgreSQL databases with VentureBid's existing schema. The rehearsal verified backup catalog validation, missing-owner rejection, verified identity remapping, preservation of original IDs and demo flags, proposal and revision relationships, PDF vector chunks, an acquisition bid and its highest bidder, duplicate detection, and repeat verification from the ledger.

The supplied production connection identifies the same Supabase project and database as both development connection settings. Read-only verification found all 16 demo startups and associated records already in that database. The seeded demo account owns all 16, and the ShelfSignal bid points to an existing account. The import command rejects the shared source and target. The live API still reports zero public startups. Keep the existing owner relationships until the operator approves the showcase rollout or requests an explicit ownership change.

A custom-format backup of the shared `public` schema was created through the session pooler with TLS hostname verification. The archive passed full read-back through `pg_restore` without connecting to a restore target. Keep the archive private because it contains production data.
