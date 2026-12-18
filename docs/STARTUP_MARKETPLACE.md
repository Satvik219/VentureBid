# Startup marketplace

VentureBid Phase 2 covers public discovery and owner-managed startup listings. Visitors can read published profiles. A signed-in founder can save a draft, preview it, publish it, edit it, or archive it.

## Create and publish a listing

1. Choose **List Your Startup**. Sign in or create an account if prompted. VentureBid returns you to the form after authentication.
2. Enter a startup name and choose **Save Draft**. Private drafts do not appear in the public API. Saved drafts appear under **My Startups**.
3. Fill in the tagline, industry, stage, problem, solution, product description, and founder information. The form also accepts team size, technical stack, target customers, business model, traction, optional revenue, and links to a demo, a public website, or GitHub.
4. Upload a logo, cover, and product screenshots from the saved draft. **Preview** shows the current form content without publishing it. The dashboard also provides a protected preview of the saved record.
5. Set visibility to **Public** and choose **Publish**. The API checks the required fields again before making the listing discoverable.

A published listing can be updated in place. Changing its visibility to **Private** returns it to draft and withdraws it from discovery in the same database transaction. **Archive** is available for published listings. Archived records remain visible to the owner in the dashboard as read-only previews. Owner approval is the publish action in this phase. Public profiles label company traction and revenue as founder-reported information.

## Image uploads

The editor sends one multipart `image` file at a time. It accepts JPEG, PNG, and WebP up to 5 MB each. A listing can have one logo, one cover, and up to five product screenshots. Logo and cover uploads replace their existing images, while a founder can remove individual screenshots.

The API checks the image bytes, decoded format, pixel count, and frame count before re-encoding to WebP. PostgreSQL row locks and unique slots protect the limits during concurrent uploads. Cloudinary stores authenticated assets. The API issues signed image URLs for owner previews and eligible public records with a 15-minute lifetime. Previously issued links can remain usable until expiry. The API keeps the Cloudinary secret on the server and returns signed delivery links. [Cloudinary media access documentation](https://cloudinary.com/documentation/control_access_to_media)

## Discovery

**Explore Startups** keeps the search term, industry, stage, recency, sort, and page in the URL. PostgreSQL ranks keyword matches using a weighted full-text index over names, taglines, industry, descriptions, problems, solutions, and target customers. A deterministic ID tie-breaker keeps pagination stable. The recent filter covers the last 30 days.

Discovery reads public, published listings. Seed fixtures carry a visible **Demo listing** label in development and are excluded from the production public API. Campaign filters show an empty state until campaigns have real records. Founder-supplied URLs are validated as HTTP or HTTPS links and shown as links only.

## Routing and authentication

| Route                                                                           | Access                       |
| ------------------------------------------------------------------------------- | ---------------------------- |
| `/`, `/explore`, `/startups/:startupId`, `/how-it-works`                        | Public                       |
| `/login`, `/register`                                                           | Sign-in and account creation |
| `/startups/new`, `/dashboard`, `/dashboard/startups`, `/profile`                | Signed-in users              |
| `/dashboard/startups/:startupId/edit`, `/dashboard/startups/:startupId/preview` | Listing owner                |

The same Axios client handles all API calls. Phase 1 keeps access tokens in memory and refresh tokens in HTTP-only cookies. Protected requests share a refresh attempt and retry once after an expired access token. A failed refresh returns protected screens to sign-in. Public browsing works independently of session restoration.

The API is mounted at `/api/v1/startups`. `GET /` and `GET /:id` serve the directory and public details. `GET /mine` and `GET /:id/preview` serve owner views. Creation uses `POST /`, editing uses `PATCH /:id`, and lifecycle changes use `POST /:id/publish` and `POST /:id/archive`. Upload one image with `POST /:id/images/:kind` and remove it with `DELETE /:id/images/:imageId`.

## Local setup

Start Docker Desktop, then run `npm run dev:local` from the repository root with Node.js 24. The launcher creates `backend/.env` with local settings and random JWT secrets on first run. It installs dependencies when needed, starts PostgreSQL and Redis on the configured ports, applies migrations, and launches the API, frontend, and worker. Open [VentureBid](http://localhost:5173). Cloudinary credentials in `backend/.env` enable image uploads. The full test suite and demo seed script stay in the local development workspace.

## Landing image

The landing photograph lives in `frontend/src/assets/marketplace-hero.webp`. It was generated with the built-in ImageGen tool as an editorial illustration of founders at work.

> Photorealistic editorial photograph for the right half of a premium startup marketplace landing page. Landscape 4:3 crop. Two young startup cofounders (woman in cream knit, man in charcoal shirt) work together at a table in a contemporary coworking studio, candid focused expressions, open laptop and a few workshop notes, large windows with soft afternoon light, calm warm neutral and muted lavender tones with deep charcoal accents. High-end editorial business photography, balanced composition, eye-level 35mm, real textures, no staged handshake, no readable text, no logos, no watermarks, no color effects.
