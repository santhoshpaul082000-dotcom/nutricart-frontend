# NutriCart AI Frontend

React, Vite, and Tailwind CSS frontend for NutriCart AI.

## Local development

```sh
npm ci
npm run dev
```

The browser always calls relative `/api` URLs in Vite development. Vite proxies those requests to `DEV_API_PROXY_TARGET`, falling back to `VITE_API_BASE_URL` for existing local `.env` setups, then `http://localhost:8000`. The proxy lets JavaScript read the non-HttpOnly CSRF cookie at the frontend origin. The backend must allow the exact `http://localhost:5173` origin. Production builds use `/api` even if a stale external `VITE_API_BASE_URL` is configured; only the Docker Compose build explicitly opts into its local API URL. Do not put credentials or API keys in `VITE_*` variables; Vite embeds them in the browser bundle.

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

The committed Vercel rewrite sends `/api/*` to `https://nutricart-backend-vercel.vercel.app/api/*` before the SPA fallback. Leave `VITE_API_BASE_URL` empty in Vercel. The rewrite preserves backend response cookies and forwards browser request headers, including `Cookie` and `X-CSRF-Token`; verify the deployed behavior after deployment.

Configure the backend's `CORS_ORIGIN` as a comma-separated list of exact frontend origins (for example, `https://nutricart-frontend.vercel.app,https://your-preview.vercel.app`). The API client uses credentialed cookie requests and CSRF headers; do not use wildcard origins. Cookies are host-only and belong to the frontend origin through the proxy; do not set a cookie Domain. Production cookies use `SameSite=None` and `Secure`.

For the backend's direct origin in Docker Compose, the frontend image is built with `VITE_API_BASE_URL=http://localhost:8000`; normal Vite development uses the same-origin Vite proxy.

## Local authentication verification

Run `npm run dev` from the frontend and run the backend on port 8000 with `CORS_ORIGIN=http://localhost:5173`. In browser DevTools, submit a login and confirm the `/api/auth/login` response has `nc_access`, `nc_refresh`, and `nc_csrf` Set-Cookie headers. Confirm all three are stored under `http://localhost:5173`, the access and refresh cookies are HttpOnly, `document.cookie` includes `nc_csrf`, and a mutation includes an identical `X-CSRF-Token`. Refresh, logout, and logout-all should succeed; remove the header or change its value and verify the backend returns 403. These checks against localhost do not verify Vercel's deployed proxy.

## Vercel deployment

Deploy the backend project first and retain its existing MongoDB Atlas, GitHub Actions, and reservation worker settings. Set the backend `CORS_ORIGIN` to the exact frontend Production origin and any Preview origins that need access. In the frontend Vercel project, leave `VITE_API_BASE_URL` empty and deploy `vercel.json` with the frontend. After deployment, repeat the authentication checks in DevTools on the frontend origin; verify stored cookie host, all cookie attributes, forwarding on refresh/logout requests, and 403 responses for missing or mismatched CSRF tokens. No live Vercel verification is implied by local tests.

For production deployment through GitHub Actions, configure `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID` in the GitHub `production` environment. Only successful pushes to `main` deploy production; `dev` and pull requests run validation only. Disable or gate automatic Vercel Git deployments if Actions must be the production validation gate.

## Related documentation

The backend repository contains the shared architecture specification and decisions:
[`docs/architecture`](https://github.com/santhoshpaul082000-dotcom/nutricart-backend/tree/main/docs/architecture).
