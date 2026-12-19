# Deploy VentureBid

## Local options

Use Node.js 24 and run `npm ci` at the repository root. With PostgreSQL and Redis already configured in `backend/.env`, run `npm run db:deploy` and `npm run db:generate`, then run `npm run dev` and `npm run worker -w backend` in separate terminals. The frontend uses port 5173 and the API defaults to 4000. Docker is optional with this setup.

The full Compose stack builds the API and worker from one image and serves the Vite build through Nginx. Create an ignored `backend/.env.docker` with two different 32-byte random secrets for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`. The stack supplies the local database, Redis and origin settings. Copy optional provider settings from your own development configuration when needed. Add the Docker web origin to the Google web client and pass `VITE_GOOGLE_CLIENT_ID` to Compose at build time to enable its sign-in button.

```sh
docker compose --profile app up --build -d --wait
curl -f http://localhost:8080/api/v1/ready
docker compose --profile app logs migrate worker
docker compose --profile app stop
```

Open `http://localhost:8080`. Set `WEB_PORT`, `POSTGRES_PORT` and `REDIS_PORT` if those ports are in use. Prisma deploys migrations in a one-shot service before the API or worker starts. PostgreSQL and Redis store data in named volumes that survive a stop and restart. `npm run seed:demos -w backend` and `npm run seed:demo-documents -w backend` are for development.

## Hosted topology

1. Provision a dedicated Supabase database and enable `vector`. Use TLS for the application and the migration connection. Set `DIRECT_DATABASE_URL` to the direct endpoint, or to a session-mode endpoint when the host cannot reach the direct address. Use a persistent session-mode connection for Prisma when pooling is needed. Choose the pool size against the total API and worker instance count. Back up the database before deploying schema changes. [Supabase SSL enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement)
2. Provision a persistent managed Redis instance with a `rediss://` URL and a no-eviction policy. BullMQ needs regular Redis connections, a blocking connection and pub/sub. Point both Render services to the same instance.
3. Import `render.yaml` as a Render Blueprint. It defines paid Starter API and worker services and uses the repository root as the Docker build context. Enter the database, Redis and exact frontend origins when prompted. Add the provider settings below to the shared environment group. Deploy the API first so the pre-deploy migration completes. Verify `/api/v1/ready`, then deploy the worker and check its startup and repeat jobs. The blueprint disables automatic deployments so the operator can promote a verified revision. [Render Blueprint specification](https://render.com/docs/blueprint-spec) · [Render deployment steps](https://render.com/docs/deploys)
4. Import the repository in Vercel with the repository root as the project root and Node.js 24. Set the public build variables below and deploy the same revision as the API. The root `vercel.json` specifies the workspace output and SPA rewrites. Load a deep link directly to verify the rewrite. [Vercel project configuration](https://vercel.com/docs/project-configuration/vercel-json)
5. Use HTTPS for both sites. With sibling custom hosts such as `app.example.com` and `api.example.com`, start with `COOKIE_SAME_SITE=lax` and use the exact app origin in `CLIENT_ORIGINS`. Unrelated provider domains require `COOKIE_SAME_SITE=none` for a cross-site refresh cookie and browsers may still block it. The Google Identity Services button uses an authorized JavaScript origin on the Google web client and posts an ID credential to the API. Set the exact deployed frontend origin. This button flow uses no redirect URI.
6. Verify a fresh registration, reload and refresh, logout, Google sign-in, SMTP OTP recovery, Cloudinary image and PDF uploads, a live auction update and a grounded Gemini answer with a synthetic document. Check the worker separately and verify that the anonymous production listing excludes demos.

| Scope                  | Variables                                                                                                                                                                                                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel builds          | `VITE_API_BASE_URL=https://api.example.com/api/v1`, `VITE_SOCKET_URL=https://api.example.com`, `VITE_GOOGLE_CLIENT_ID`                                                                                                                                                                                  |
| API and worker         | `DATABASE_URL`, `REDIS_URL`, `CLIENT_ORIGINS`, `NODE_ENV=production`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `COOKIE_SAME_SITE`, `TRUST_PROXY_HOPS`                                                                                                                                                 |
| API migration/provider | `DIRECT_DATABASE_URL`, platform `PORT`, `HOST=0.0.0.0`, `GOOGLE_CLIENT_ID`, all six `SMTP_*` values, the three `CLOUDINARY_*` values                                                                                                                                                                    |
| AI and ingestion       | `GEMINI_API_KEY`, `GEMINI_CHAT_MODEL`, `GEMINI_CHAT_FALLBACK_MODEL`, `GEMINI_EMBEDDING_MODEL` and `EMBEDDING_DIMENSION`. Match the dimension used in the existing vector index and regenerate embeddings when changing the embedding model. The worker also needs Cloudinary credentials for ingestion. |

Keep server-side credentials in the hosting dashboard. Treat every Vite variable as browser-visible. A single API process owns connected Socket.IO room presence. Redis fans out committed events, but multi-instance presence and transport routing need additional work before horizontal scaling.

For rollback, redeploy the last verified frontend, API and worker revision. Check schema compatibility first. A previous image does not reverse Prisma migrations. Keep the prior backup available and use a reviewed forward fix if the old image cannot use the new schema.
