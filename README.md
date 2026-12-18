# VentureBid

**Intelligent Startup Funding, Partnership & Acquisition Marketplace**

Where innovation meets opportunity.

Phase 1 provides a React account portal, an Express API, a BullMQ maintenance worker, PostgreSQL migrations, and Redis-backed request limits. See [PROJECT_SPEC.md](PROJECT_SPEC.md) for the roadmap and [PROGRESS.md](PROGRESS.md) for the verification record.

## Local development

Use Node.js 24 LTS, npm, and Docker with Compose. Run these commands from the repository root.

```powershell
npm ci
docker compose up -d --wait
Copy-Item backend/.env.example backend/.env
node -e "const c=require('node:crypto'); for (const key of ['JWT_ACCESS_SECRET','JWT_REFRESH_SECRET']) console.log(key+'='+c.randomBytes(32).toString('hex'))"
```

Add the two separately generated secrets to `backend/.env`. If another local service uses port 5432 or 6379, set the Compose variables `POSTGRES_PORT` or `REDIS_PORT` before starting it and match the corresponding URLs in `backend/.env`.

```powershell
npm run db:generate
npm run db:deploy
npm run dev
```

Open [VentureBid](http://localhost:5173), [API liveness](http://127.0.0.1:4000/api/v1/health), and [API readiness](http://127.0.0.1:4000/api/v1/ready). Use `npm run worker -w backend` in another terminal for the maintenance worker. Use `npm run db:migrate -- --name change-name` to create and apply local schema changes.

### Optional provider configuration

- For Google Identity Services, create a Google OAuth **Web application** client. Add the frontend origin to the authorized JavaScript origins, set `GOOGLE_CLIENT_ID` in `backend/.env`, copy `frontend/.env.example` to `frontend/.env`, and set `VITE_GOOGLE_CLIENT_ID` to the same public ID. Restart both processes. New Google accounts use Google-managed email. Existing VentureBid accounts retain their original sign-in method.
- For avatars, set all three `CLOUDINARY_*` values in `backend/.env`. The API accepts one JPEG, PNG, or WebP file of up to 5 MB and serves the resulting Cloudinary delivery URL. Backend credentials stay server-side.

## API

All routes use `/api/v1`. Errors have the shape `{"error":{"code":"...","message":"..."}}`, with field-level `details` for validation failures.

| Method and path       | Request or purpose                              | Success   |
| --------------------- | ----------------------------------------------- | --------- |
| POST /auth/register   | `name`, `email`, `password`                     | 201       |
| POST /auth/login      | `email`, `password`                             | 200       |
| POST /auth/google     | Google Identity Services `credential`           | 200       |
| POST /auth/refresh    | Rotate the current refresh cookie               | 200       |
| POST /auth/logout     | Revoke the current session and clear its cookie | 204       |
| GET /auth/me          | Current user via bearer access token            | 200       |
| GET /users/me         | Current profile via bearer access token         | 200       |
| PATCH /users/me       | Partial profile fields via bearer access token  | 200       |
| POST /users/me/avatar | Multipart `avatar` via bearer access token      | 200       |
| GET /health           | API liveness                                    | 200       |
| GET /ready            | PostgreSQL and Redis readiness                  | 200 / 503 |

Auth POSTs require an allowed `Origin` and the `X-VentureBid-Request: 1` header. Browser clients send credentials so the HTTP-only refresh cookie can be stored. Registration, login, and refresh return a short-lived `accessToken` with the public user. Send it as `Authorization: Bearer <token>` on protected endpoints.

## Verification

The GitHub workflow checks formatting, linting, the production build, and PostgreSQL migrations. Test sources, runner configs, and k6 scripts are kept in the local development workspace. Run the test commands below from a workspace that contains those files.

```powershell
npm run lint
npm run format:check
npm test
npm run build
```

Run the API integration suite against a dedicated test database and Redis DB. The database must have the migrations applied. Use a dedicated Redis DB so rate-limit counters are separate from development.

```powershell
docker compose exec -T postgres createdb -U venturebid venturebid_test
$env:DATABASE_URL = 'postgresql://venturebid:venturebid@127.0.0.1:5432/venturebid_test'
$env:TEST_DATABASE_URL = $env:DATABASE_URL
$env:TEST_REDIS_URL = 'redis://127.0.0.1:6379/1'
npm run db:deploy
npm run test:integration
npx playwright install chromium
npm run test:e2e
```

Run Playwright with a local backend config and use the test database because the browser test registers an account. Playwright starts the API on port 4000 and serves the production frontend build through Vite preview on port 5173. Stop development servers before running it. To use an installed Microsoft Edge browser in PowerShell, set `$env:PLAYWRIGHT_CHANNEL = 'msedge'`. If installed, run `k6 run load-tests/health.js` against a running API. Set `API_BASE_URL` for a different endpoint.

## Deployment setup

- **Frontend** — configure Vercel for the npm workspace, with Node.js 24, the project root set to `frontend`, and the output directory set to `dist`. Enable access to files outside the root directory so the workspace lockfile can be used. Set `VITE_API_BASE_URL` to the HTTPS API origin followed by `/api/v1` and optionally set the public Google web client ID. [Vercel monorepo setup](https://vercel.com/docs/monorepos) · [Vite routing on Vercel](https://vercel.com/docs/frameworks/frontend/vite#using-vite-to-make-spas)
- **API and worker** — use the repository-root build context and `backend/Dockerfile` on Railway or Render. Run `npm run db:deploy` as a one-time release step. The default command starts the API. Run a separate process from the same image with `npm run worker -w backend`. Configure `NODE_ENV=production`, `HOST=0.0.0.0`, the platform port, exact `CLIENT_ORIGINS`, and all credentials via platform secrets. Set `TRUST_PROXY_HOPS` only after confirming the platform proxy topology. Route health checks to `/api/v1/ready`.
- **Data services** — use Supabase PostgreSQL with a migration-capable direct or session connection in `DIRECT_DATABASE_URL`. Use a connection suitable for the long-running API in `DATABASE_URL`. Redis Cloud or another Redis service should support BullMQ, use a `rediss://` URL where offered, and use the `noeviction` policy.
- **Browser sessions** — use HTTPS frontend and API subdomains under the same registrable domain with `COOKIE_SAME_SITE=lax` for reliable browser cookie delivery. Cross-site cookies require `COOKIE_SAME_SITE=none` and depend on the browser's third-party cookie settings.
