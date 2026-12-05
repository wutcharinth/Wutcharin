# BTC · ETH · SOL On-Chain Daily — deployable package

A static dashboard (HTML + JS + JSON, no server) plus a daily Python pipeline that refreshes its data. Built to be dropped into **wutcharin.com** (React) or hosted on its own subdomain.

> Give this whole folder to your AI coding agent with: **"Read AGENT_INSTRUCTIONS.md and deploy this to my website."**

## What's inside

| Path | What it is |
|---|---|
| `site/index.html` | The dashboard page (standalone — works from any folder or subpath) |
| `site/assets/` | `oc.css` + `oc*.js` (charts and tables), `theme.css` (colors/fonts — edit to match your brand), `dash-shim.js` (tiny data loader) |
| `site/data/*.json` | Today's data snapshot (20 files, ~5 MB; gzip makes it ~1 MB over the wire) |
| `pipeline/refresh.py` | Pulls ~12 free public APIs, computes everything, writes the JSON files (standard library only) |
| `pipeline/brief.py` | Writes the daily brief — rules-based, or by Gemini with Google Search news if `GEMINI_API_KEY` is set (overridden by Antigravity during scheduled runs) |
| `pipeline/memo.py` + `memo_viz.py` | Builds archived daily memos (`/onchain/memo/YYYY-MM-DD/`), 7 inline SVG visual data flows, and machine-readable `agent_context` JSON (`--content-json` accepts Antigravity's search-grounded draft) |
| `pipeline/publish.py` | Copies results into `site/data/`, never replaces good data with an empty file, appends the decision log |
| `pipeline/run_daily.sh` | Runs the four pipeline steps above |
| Antigravity Daily Trigger | Runs every morning at **10:50 Bangkok** on the **Pro** tier with live web search, updates data + daily brief + memo archive, and merges via PR to deploy Cloudflare Pages |
| `.github/workflows/onchain-daily.yml` | Self-healing fallback at **11:20 Bangkok** (skips automatically if Antigravity already published today) + manual `workflow_dispatch` |
| `AGENT_INSTRUCTIONS.md` | Step-by-step deployment brief for an AI agent |
| `docs/STRATEGY.md` | The BUY / SELL / HOLD / WAIT rule, backtests (5 years and since 2012, with fees), caveats |
| `docs/DATA_SOURCES.md` | Every source, limits, and what breaks when one fails |
| `docs/AGENT_TRADING_SPEC.md` | How a trading agent should read `agent_signal.json` safely (paper trading first) |

## Try it locally (1 minute)

```bash
cd public/onchain
python3 -m http.server 8000
# open http://localhost:8000
```

Refresh the data yourself (5–8 minutes):

```bash
bash onchain/pipeline/run_daily.sh public/onchain
```

## Deploy — pick one

| Option | URL | Best for | Effort |
|---|---|---|---|
| **A. Subfolder of the React site** (active) | `wutcharin.com/onchain/` | One site, one repo; Cloudflare Pages redeploys after each daily PR merge | Low |
| **B. Subdomain on GitHub Pages** | `onchain.wutcharin.com` | Zero changes to the main site's build; link to it from your nav | Low |
| C. Rebuild as React components | `wutcharin.com/onchain` | Full design integration | High — not worth it now |

Details for each are in `AGENT_INSTRUCTIONS.md`.

## Daily refresh

- **Primary (Antigravity):** Scheduled at **10:50 Bangkok (03:50 UTC)** on the **Pro** tier (no external `GEMINI_API_KEY` required). Each run refreshes the 19 data JSONs, searches live Fed/macro and crypto news, authors `daily_brief.json` and the new dated memo in `public/onchain/memo/YYYY-MM-DD/`, and merges a daily PR into `main` so Cloudflare Pages deploys automatically.
- **Self-healing fallback (GitHub Actions):** `.github/workflows/onchain-daily.yml` runs 30 minutes later (**11:20 Bangkok / 04:20 UTC**) and automatically skips if Antigravity has already published today's memo on `main`. If Antigravity hasn't run yet (or failed), GitHub Actions refreshes the data and memo so the site never goes stale. Manual **Run workflow** (`workflow_dispatch`) always runs.
- If a source fails, that dataset keeps yesterday's file and `public/onchain/data/_status.json` lists what was skipped.

## Important caveats

- AI automation showcase — commentary, not investment advice. Backtests are past results, not forecasts (see `docs/STRATEGY.md`).
- Some exchange APIs (OKX, Deribit, Hyperliquid) may refuse US-based runners. The page still works; the positioning charts just keep their last good data. See `docs/DATA_SOURCES.md` for details.
- Holder-group data (bitcoin-data.com) is rate-limited to ~15 calls a day and about a week behind.
