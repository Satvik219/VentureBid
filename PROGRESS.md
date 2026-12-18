# VentureBid progress

## Phase 1 — Project foundation

Verification date: 18 December 2026.

### Completed

- React account portal with registration, login, a protected profile editor, session restore, logout, and optional Google Identity Services and Cloudinary integration.
- Express `/api/v1` with authentication, profile, avatar, liveness, and readiness endpoints. Helmet, exact-origin CORS, CSRF checks, Zod validation, Redis-backed rate limits, and centralized public errors.
- PostgreSQL migration for users, sessions, and hashed refresh tokens. Prisma supports local migration development and release deployment.
- BullMQ worker schedules and runs PostgreSQL cleanup for expired sessions. The same backend image can run the API or worker.
- Environment examples, Docker Compose, Dockerfile, GitHub Actions workflow, Vercel routing config, and k6 smoke script. See [setup and deployment](README.md) and [database architecture](docs/database-architecture.md).

### Verification

| Check                                           | Status     | Evidence                                                                                                                                                                                                                                  |
| ----------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Registration and duplicate email rejection      | PASS       | Supertest with PostgreSQL verified normalization, a stored bcrypt hash, private response fields, and a 409 on duplicate email.                                                                                                            |
| Password login and incorrect password rejection | PASS       | Supertest verified successful login, the current-user endpoint, and 401 on incorrect credentials.                                                                                                                                         |
| JWT verification and expiry                     | PASS       | Vitest exercised good signatures, wrong signatures and audiences, separate token types, and expired access and refresh tokens.                                                                                                            |
| Refresh token rotation and replay               | PASS       | Supertest verified replacement, hashed storage, one success under concurrent refresh, and replay revocation.                                                                                                                              |
| Logout and session revocation                   | PASS       | Supertest verified cookie clearing and revocation of the current access and refresh tokens while a separate session remained valid.                                                                                                       |
| Protected routes, CSRF and rate limits          | PASS       | Supertest covered missing and invalid bearer tokens, disallowed origins and missing custom headers, CORS preflight, HTTP 429, and the Redis counter TTL.                                                                                  |
| Google OAuth boundary                           | PASS       | Mocked Google SDK checked the audience argument. API tests verified invalid and unverified credentials, collision rejection, sign-in by verified subject, and new-account email policy.                                                   |
| Live Google OAuth                               | BLOCKED    | No Google OAuth web client configuration was available for a live test.                                                                                                                                                                   |
| Profile ownership and avatar boundary           | PASS       | Supertest verified per-user editing, rejection of ownership fields and corrupt images, conversion to WebP, and replacement cleanup. Vitest verified the mocked Cloudinary SDK calls.                                                      |
| Live Cloudinary upload                          | BLOCKED    | No Cloudinary credentials were available for a live upload or deletion.                                                                                                                                                                   |
| PostgreSQL, Redis and migrations                | PASS       | The pgvector-capable PostgreSQL 17 and Redis 7.4 containers were healthy. API readiness returned both dependencies up, Redis returned PONG, the migration applied to development and test databases, and Prisma reported no schema drift. |
| React UI tests                                  | PASS       | React Testing Library exercised sign-in, restore, logout, and recovery from an API outage.                                                                                                                                                |
| Browser account flow                            | PASS       | Playwright Chromium registered a test user, edited a profile, reloaded with the session intact, signed out, and verified protection.                                                                                                      |
| Frontend build and lint                         | PASS       | Vite built a production bundle and ESLint passed.                                                                                                                                                                                         |
| Worker                                          | PASS       | A BullMQ job purged a disposable expired session and retained an active session.                                                                                                                                                          |
| Backend Docker image and k6                     | PASS       | The final image built and reached readiness in production mode. A 10-second, two-VU smoke test passed all 40 liveness and readiness checks with zero failed HTTP requests.                                                                |
| Hosted deployment and GitHub Actions run        | NOT TESTED | The deployment setup and workflow are present. Verification ran locally.                                                                                                                                                                  |

Vitest totals were 11 backend tests, 3 React tests, and 8 API integration tests. Playwright passed its 1 browser test.

ESLint and Prettier passed. A local Chromium smoke check also rendered the sign-in screen at the development URL. npm validated the lockfile with `npm ci --dry-run`, and `npm audit` reported zero vulnerabilities.

### Decisions and known limitations

- One user can participate in all marketplace roles. The database is authoritative for session state. A refresh replay revokes its session, and a short-lived access token is checked against that session on protected requests.
- Google sign-in uses the stable Google subject for returning users. First-time Google sign-in requires a Google-managed email address and keeps existing password accounts separate.
- Avatar replacement uses a unique object ID and locks the user row during metadata updates. A Cloudinary cleanup failure is logged and can leave an unreferenced provider object.
- The lockfile pins Prisma's Effect dependency to a patched 3.x release. Prisma Client generation and migrations were verified with that version.
- This workspace uses loopback ports `55432` for PostgreSQL and `56379` for Redis to avoid a conflict with the pre-existing PostgreSQL service. The frontend and API use ports 5173 and 4000.

### Pending for later phases

Startup listings, campaigns, funding and partnership proposals, revisions and comparison, real-time acquisitions and bidding, documents and data room access, RAG, watchlists, notifications, idempotency, and the outbox. The database architecture document records their proposed relationships. Continue only when the next phase is requested.

### Repository publication

Phase releases go to `Satvik219/Ventura`. The local workspace retains test sources, runner configs, results, and load-test scripts. GitHub CI runs the build, lint, formatting, and migration checks. Private environment files stay local.
