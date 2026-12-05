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
| `pipeline/brief.py` | Writes the daily brief — rules-based, or by Claude with news search if `ANTHROPIC_API_KEY` is set |
| `pipeline/publish.py` | Copies results into `site/data/`, never replaces good data with an empty file, appends the decision log |
| `pipeline/run_daily.sh` | Runs the three steps above |
| `.github/workflows/daily.yml` | GitHub Actions: runs daily at 10:50 Bangkok and commits new data (your host redeploys) |
| `.github/workflows/daily-pages.yml` | Alternative: same job, but deploys to GitHub Pages (for a subdomain) |
| `AGENT_INSTRUCTIONS.md` | Step-by-step deployment brief for an AI agent |
| `docs/STRATEGY.md` | The BUY / SELL / HOLD / WAIT rule, backtests (5 years and since 2012, with fees), caveats |
| `docs/DATA_SOURCES.md` | Every source, limits, and what breaks when one fails |
| `docs/AGENT_TRADING_SPEC.md` | How a trading agent should read `agent_signal.json` safely (paper trading first) |

## Try it locally (1 minute)

```bash
cd site
python3 -m http.server 8000
# open http://localhost:8000
```

Refresh the data yourself (5–8 minutes):

```bash
bash pipeline/run_daily.sh            # writes into site/data/
```

## Deploy — pick one

| Option | URL | Best for | Effort |
|---|---|---|---|
| **A. Subfolder of the React site** (recommended) | `wutcharin.com/onchain/` | One site, one repo; host (Vercel/Netlify/Cloudflare) redeploys after each daily data commit | Low |
| **B. Subdomain on GitHub Pages** | `onchain.wutcharin.com` | Zero changes to the main site's build; link to it from your nav | Low |
| C. Rebuild as React components | `wutcharin.com/onchain` | Full design integration | High — not worth it now |

Details for each are in `AGENT_INSTRUCTIONS.md`.

## Daily refresh

- Runs on GitHub Actions at **03:50 UTC (10:50 Bangkok)**; Coin Metrics publishes the previous UTC day's on-chain data by then.
- Optional secret `ANTHROPIC_API_KEY` → the brief is written by Claude (`claude-sonnet-5-5`, change with `BRIEF_MODEL`) with 2–4 news items. Without it you get a rules-based brief and no news rows. Cost with the key: roughly a few US cents per day.
- If a source fails, that dataset keeps yesterday's file and `site/data/_status.json` lists what was skipped.

## Important caveats

- Commentary, not investment advice. Backtests are past results, not forecasts (see `docs/STRATEGY.md`).
- Some exchange APIs (OKX, Deribit, Hyperliquid) may refuse US-based GitHub runners. The page still works; the positioning charts just keep their last good data. See `docs/DATA_SOURCES.md` for the fix (self-hosted runner in Thailand, or skip).
- Holder-group data (bitcoin-data.com) is rate-limited to ~15 calls a day and about a week behind.
