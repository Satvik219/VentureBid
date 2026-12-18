# Acquisition offers API

Paths are relative to `/api/v1`. Offer endpoints require bearer authentication and scope access to the listing founder or the offer's buyer. Use positive integer-paise strings.

| Method | Path                                                    | Purpose                                                                    |
| ------ | ------------------------------------------------------- | -------------------------------------------------------------------------- |
| POST   | `/campaigns/:campaignId/acquisition-offers`             | Submit an amount, terms, reason, optional expiry and optional proposal PDF |
| GET    | `/campaigns/:campaignId/acquisition-offers`             | List all offers for the founder or the caller's offers for a buyer         |
| GET    | `/acquisition-offers/:offerId`                          | Read offer, buyer profile and history                                      |
| PATCH  | `/acquisition-offers/:offerId`                          | Revise buyer terms                                                         |
| POST   | `/acquisition-offers/:offerId/counter`                  | Counter the current proposal                                               |
| POST   | `/acquisition-offers/:offerId/{accept,reject,withdraw}` | Decide on the supplied revision                                            |
| GET    | `/acquisition-offers/:offerId/document`                 | Download the private proposal                                              |
| GET    | `/me/acquisition-offers`                                | Load the signed-in user's offers and marketplace listings                  |
| GET    | `/me/campaign-notifications`                            | Load up to 50 recent notifications for the signed-in user                  |

Submit JSON with `amountPaise`, `terms`, `reason` and optional ISO-8601 `expiresAt`. For PDFs, send a multipart `offer` field containing that JSON plus a single `document` file. The API accepts readable PDFs up to 10 MiB and 75 pages. The server validates bytes and stores the proposal in authenticated Cloudinary storage. Downloads use an authenticated, uncached server endpoint. Proposal PDFs are outside startup Data Room retrieval.

Send an `Idempotency-Key` for each mutation. Same-key and same-payload retries replay the original response for 24 hours. Changed payloads conflict. File submissions also fingerprint the attachment. Decisions require `revision`. Revisions and counters also carry `amountPaise`, `terms`, and optional `expiresAt`.

PostgreSQL amount aur revision ka source hai. Cloudinary upload DB lock se pehle hota hai. Agar upload commit ka hissa na bane, service DB reference check karke unused file delete karti hai.
