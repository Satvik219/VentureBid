# VentureBid design notes

## Design system

The global palette, brand gradient, radii, and shadow values live in `frontend/src/styles/index.css` under `:root`. Change those variables to retheme the app. Inter Variable is loaded by the frontend entry point and used as the shared interface font. The stylesheet also contains shared layout classes, motion effects, and the reduced-motion override.

## Frontend structure

- `frontend/src/pages/` contains route-level screens.
- `frontend/src/components/` contains shared marketplace, navigation, and form components.
- `frontend/src/components/ui/` contains reusable primitives such as Button.
- `frontend/src/layouts/` contains shared page shells such as the auth panel.
- `frontend/src/lib/` contains shared frontend helpers and marketplace data.
- `frontend/src/styles/` contains global tokens and base styles.

## Adding pages and components

Add a page in `frontend/src/pages/` and register its route in `frontend/src/routes/SessionRoutes.jsx`. Put reusable controls in `frontend/src/components/` or `frontend/src/components/ui/`. Keep data loading in the existing `useResource` hook and API calls in `frontend/src/services/api.js` so route behavior stays consistent.

## Changing content and colors

The main landing page text is in `LandingPage.jsx`, opportunity content is in `frontend/src/lib/marketplace.js`, and filter options are shared from `shared/startup-options.js`. Palette changes belong in the `:root` variables in `index.css`; avoid page-specific color literals when extending the design.

## Commands

From the repository root, use `npm run dev:local` to start the local app and API, `npm run build` to build the frontend, and `npm run lint` to run ESLint.
