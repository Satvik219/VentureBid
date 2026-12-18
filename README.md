# VentureBid

_Where innovation meets opportunity._

VentureBid is a marketplace for startup funding, partnerships, and project acquisitions. A founder could compare how much investors offer and the equity they ask for. A developer who can no longer maintain a project could list it for acquisition.

**Phase 1 is ready to run.** You can create an account, edit your profile, and stay signed in when you reload. Google sign-in and profile photo uploads work with your own provider credentials. Listings, proposals, and bidding are planned for later phases.

![VentureBid sign-in screen with the account form and marketplace introduction](docs/images/venturebid-sign-in.png)

## Run it locally

You’ll need **Node.js 24**, **npm**, and **Docker with Compose**.

**1. Clone the repo and start PostgreSQL and Redis.**

```sh
git clone https://github.com/Satvik219/Ventura.git
cd Ventura
npm ci
docker compose up -d --wait
```

Compose uses ports `5432` and `6379` by default. If either is taken, set `POSTGRES_PORT` or `REDIS_PORT` before starting Compose and use the matching port in `backend/.env`.

**2. Configure the backend.**

Copy `backend/.env.example` to `backend/.env` if you’re setting up the project for the first time. Run the command below twice. Use the first value for `JWT_ACCESS_SECRET` and the second for `JWT_REFRESH_SECRET`.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

**3. Apply the migration and start the app.**

```sh
npm run db:generate
npm run db:deploy
npm run dev
```

Open [VentureBid](http://localhost:5173) and create an account. To check whether the API can reach PostgreSQL and Redis, open [the readiness endpoint](http://127.0.0.1:4000/api/v1/ready).

Run `npm run worker -w backend` in a second terminal to enable expired-session cleanup.

<details>
<summary>Set up Google sign-in and profile photos</summary>

- **Google sign-in** — Create a Google OAuth web application client and add your frontend URL to its authorized JavaScript origins. Set `GOOGLE_CLIENT_ID` in `backend/.env`. Copy `frontend/.env.example` to `frontend/.env` and set `VITE_GOOGLE_CLIENT_ID` to the same public client ID. Restart both processes. New Google sign-ins require a Google-managed email address. Existing accounts use their original sign-in method.
- **Profile photos** — Set the three `CLOUDINARY_*` values in `backend/.env` and restart the API. The profile editor accepts JPEG, PNG, and WebP files up to 5 MB. Cloudinary credentials stay on the backend.

</details>

## How it fits together

```mermaid
flowchart LR
    Web["React and Vite"] -->|HTTP| API["Express API"]
    API -->|Users and sessions| DB[("PostgreSQL")]
    API -->|Rate limits| Redis[("Redis")]
    Redis -->|Scheduled jobs| Worker["BullMQ worker"]
    Worker -->|Delete expired sessions| DB
```

The browser keeps the short-lived access token in memory. The refresh token sits in an HTTP-only cookie, and PostgreSQL stores its hash. Each refresh replaces the previous token. If an already-used refresh token turns up again, the API revokes that session.

The [database notes](docs/database-architecture.md) explain the account schema and how it will grow to support campaigns.

## API reference

The local API starts at `http://127.0.0.1:4000/api/v1`.

| Method  | Route                   | What it does                                                                      |
| ------- | ----------------------- | --------------------------------------------------------------------------------- |
| `POST`  | `/auth/register`        | Create an account with `name`, `email`, and `password` (201).                     |
| `POST`  | `/auth/login`           | Sign in with `email` and `password` (200).                                        |
| `POST`  | `/auth/google`          | Sign in with a Google `credential` (200).                                         |
| `POST`  | `/auth/refresh`         | Rotate the refresh cookie and return a new access token (200).                    |
| `POST`  | `/auth/logout`          | Revoke the session and clear its cookie (204).                                    |
| `GET`   | `/auth/me`, `/users/me` | Read the signed-in user's profile (200).                                          |
| `PATCH` | `/users/me`             | Update profile fields (200).                                                      |
| `POST`  | `/users/me/avatar`      | Upload a multipart file named `avatar` (200).                                     |
| `GET`   | `/health`, `/ready`     | Check whether the API is running and its dependencies are reachable (200 or 503). |

Auth POST requests need an allowed `Origin` and the `X-VentureBid-Request: 1` header. Use credentials with browser requests to send and receive the refresh cookie. Sign-in and refresh responses include an `accessToken` for the `Authorization: Bearer <token>` header on protected routes. API errors include an `error.code` and `error.message`, with field details when validation fails.

## Verification

GitHub Actions runs the formatting, lint, build, and migration checks. These commands also work from a fresh clone.

```sh
npm run format:check
npm run lint
npm run build
```

<details>
<summary>Run the tests from the local development workspace</summary>

The test sources, runner configs, and k6 scripts stay in the development workspace. Run `npm test` there for the backend and React tests.

For integration and browser testing, create a separate database once. The example below uses PowerShell and the default Compose ports.

```powershell
docker compose exec -T postgres createdb -U venturebid venturebid_test
$env:DATABASE_URL = 'postgresql://venturebid:venturebid@127.0.0.1:5432/venturebid_test'
$env:TEST_DATABASE_URL = $env:DATABASE_URL
$env:TEST_REDIS_URL = 'redis://127.0.0.1:6379/1'
npm run db:deploy
npm run test:integration
```

Stop the dev servers before running `npm run test:e2e`. Playwright starts its own API and frontend on ports `4000` and `5173`. Run `npx playwright install chromium` once, or set `$env:PLAYWRIGHT_CHANNEL = 'msedge'` to use an installed Edge browser. With k6 installed and the API running, use `k6 run load-tests/health.js` to check liveness and readiness. Set `API_BASE_URL` if the API uses another address.

</details>

## Deployment notes

- **Frontend** — Set Vercel’s root directory to `frontend`, runtime to Node.js 24, and output to `dist`. Allow the build to read the workspace lockfile outside the frontend directory. Set `VITE_API_BASE_URL` to the HTTPS API URL ending in `/api/v1`. [Vercel monorepo setup](https://vercel.com/docs/monorepos)
- **API and worker** — Build `backend/Dockerfile` from the repository root. Run `npm run db:deploy` during release and use `/api/v1/ready` for the API health check. Start the worker separately from the same image with `npm run worker -w backend`. Set `NODE_ENV=production`, `HOST=0.0.0.0`, the platform port, and the exact `CLIENT_ORIGINS` in the host’s environment. Set `TRUST_PROXY_HOPS` to match the host’s proxy setup.
- **Database and sessions** — Set `DATABASE_URL` for the API and `DIRECT_DATABASE_URL` if migrations need a separate connection. Use a BullMQ-compatible Redis service with `noeviction` and TLS where available. HTTPS frontend and API subdomains under the same site can use the default `COOKIE_SAME_SITE=lax`. Cross-site cookies require `COOKIE_SAME_SITE=none` and depend on browser policy.

See the [project specification](PROJECT_SPEC.md) for the planned marketplace features and the [progress log](PROGRESS.md) for test results and remaining work.
