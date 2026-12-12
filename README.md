# NutriCart AI Frontend

React, Vite, and Tailwind CSS frontend for NutriCart AI.

## Local development

```sh
npm ci
npm run dev
```

Set `VITE_API_BASE_URL` in `.env` to the browser-reachable backend URL. The example defaults to `http://localhost:8000` for local development. Do not put credentials or API keys in `VITE_*` variables; Vite embeds them in the browser bundle.

## Tests and build

```sh
npm test
npm run build
```

The GitHub Actions workflow runs dependency installation, tests, a production build, and a basic `dist` output check.

## Vercel deployment

Create a Vercel project connected to this repository with:

- Root directory: `.`
- Framework preset: Vite
- Install command: `npm ci`
- Build command: `npm run build`
- Output directory: `dist`

Configure `VITE_API_BASE_URL` in Vercel for both Production and Preview environments with the HTTPS URL of the deployed backend. This is a public URL, not a secret. The committed Vercel rewrite supports React Router deep links.

Configure the backend's `CORS_ORIGIN` to the exact frontend origin. The API client uses credentialed cookie requests and CSRF headers; do not use wildcard origins. Preview deployments must also use an origin permitted by the backend.

## Related documentation

The backend repository contains the shared architecture specification and decisions:
[`docs/architecture`](https://github.com/santhoshpaul082000-dotcom/nutricart-backend/tree/main/docs/architecture).
