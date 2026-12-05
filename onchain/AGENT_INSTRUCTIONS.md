# Instructions for the deploying AI agent

You are deploying a static crypto dashboard onto the owner's personal website **wutcharin.com** (a React site; it has an `SEO.tsx` component). Everything you need is in this folder. Work in small, verifiable steps, and ask the owner before anything irreversible (DNS changes, deleting files, force pushes).

## Goal and acceptance criteria

1. The dashboard is live at `https://wutcharin.com/onchain/` (Option A) or `https://onchain.wutcharin.com` (Option B).
2. It loads with **no console errors**, shows today's numbers, and every chart draws on desktop and on a 380px-wide phone.
3. A GitHub Actions job refreshes the data every day at 03:50 UTC and the live site shows the new data without manual steps.
4. The main site links to the dashboard (nav item or a card), with title/description/OG tags via the site's existing SEO pattern.
5. The page and footer keep the line "Commentary, not investment advice."

## Step 0 — Inspect the website repo (do not change anything yet)

Find out and write down:
- Framework and build tool (Vite, CRA, Next.js, Astro...), and where static files live (`public/` for Vite/CRA/Next).
- Host (Vercel, Netlify, Cloudflare Pages, GitHub Pages) and whether it auto-deploys on push to the main branch.
- How client-side routing is configured: a catch-all rewrite to `/index.html` (SPA) could swallow `/onchain/`.
- Whether the repo is public or private (affects nothing below, but note it).

Then pick **Option A** unless the host cannot serve a static subfolder or the owner prefers a subdomain.

## Option A — subfolder of the React site (recommended)

1. Copy the package into the website repo:
   - `site/` → `public/onchain/` (so `public/onchain/index.html`, `public/onchain/assets/`, `public/onchain/data/`).
   - `pipeline/` → `onchain/pipeline/` (keep it out of `public/`).
   - `docs/`, `README.md`, `AGENT_INSTRUCTIONS.md` → `onchain/`.
   - `.github/workflows/daily.yml` → the repo's `.github/workflows/onchain-daily.yml`.
2. Edit the workflow step "Refresh data and brief":
   - `working-directory: onchain`
   - `SITE_DATA: ../public/onchain/data`
3. Make sure the SPA router does not capture `/onchain/`:
   - **Vercel:** static files win over rewrites. Add to `vercel.json` → `"rewrites": [{ "source": "/onchain", "destination": "/onchain/index.html" }]` placed before any catch-all.
   - **Netlify:** in `public/_redirects`, put `/onchain  /onchain/index.html  200` and `/onchain/*  /onchain/:splat  200` *above* `/*  /index.html  200`.
   - **Cloudflare Pages:** static files are served first; add `/onchain /onchain/index.html 200` to `public/_redirects` if needed.
   - **Next.js:** add a redirect from `/onchain` to `/onchain/index.html` in `next.config.js` (files in `public/` are served as-is).
   - React Router itself needs no route: the page is plain HTML. Link to it with a normal `<a href="/onchain/">`, not `<Link>` (a client-side route would not load the static file).
4. Add a nav item or card "Crypto on-chain daily" → `/onchain/`. Use the site's SEO component for the page that links to it; the dashboard's own `<head>` already has a title and description — add `<link rel="canonical" href="https://wutcharin.com/onchain/">` and OG tags there.
5. Match the brand: edit only `public/onchain/assets/theme.css` (fonts and colors). Keep `oc.css` and the JS untouched.
6. Commit, push, wait for the host deploy, then verify (see "Verify").

## Option B — subdomain on GitHub Pages

1. Create a new repo `onchain-dashboard` and push this folder as-is.
2. Repo Settings → Pages → Source: **GitHub Actions**. Use `.github/workflows/daily-pages.yml` and delete `daily.yml` (only one should run).
3. Add a custom domain `onchain.wutcharin.com` in Pages settings, and ask the owner to add a DNS `CNAME onchain → <user>.github.io`. Tick "Enforce HTTPS" once the certificate is issued.
4. Run the workflow once by hand (Actions → Run workflow).
5. On the main site, add a nav item linking to `https://onchain.wutcharin.com`.

## Secrets and settings (both options)

- Optional: repo secret `GEMINI_API_KEY` for the Gemini-written brief with Google Search news. Without it the brief is rules-based. Ask the owner; never commit a key.
- Settings → Actions → General → Workflow permissions: **Read and write** (the job commits data).
- First run: trigger the workflow manually and read the log. It prints `AGENT <action>` and `MAP <regime>`, plus any `WARN` lines.

## Verify

- `https://<site>/onchain/data/_status.json` shows today's `bangkok_date` after the job runs.
- Open the page with DevTools: no errors, no 404s for `data/*.json`; the header line "Prices as of ..." shows today.
- Check at 380px wide: no horizontal scroll; charts readable.
- Lighthouse: no blocking errors. The page loads d3 from jsDelivr; if the site has a Content-Security-Policy, allow `https://cdn.jsdelivr.net` for scripts (or copy d3 v7 into `assets/` and change the `<script>` tag).

## If something breaks

- A dataset shows "n/a" or a chart says it did not load: open `data/_status.json` and the Action log. A source failed; the previous file is kept automatically.
- Exchange data (OKX, Deribit, Hyperliquid) failing from US runners: expected on some days. See `docs/DATA_SOURCES.md` → "Runner location".
- The page is blank: check the browser console for a 404 on `assets/` (wrong subpath) or a CSP block on d3.

## Do not

- Do not change `pipeline/refresh.py` rules, thresholds or fees without the owner's approval — the backtests in `docs/STRATEGY.md` depend on them.
- Do not connect any exchange API or place trades. Trading is a separate project; see `docs/AGENT_TRADING_SPEC.md`.
- Do not remove the "not investment advice" wording.
