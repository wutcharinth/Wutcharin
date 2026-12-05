# Data sources

All free, no API keys. `pipeline/refresh.py` uses only the Python standard library.

| Source | What it provides | Limits / notes | If it fails |
|---|---|---|---|
| Coin Metrics Community API | BTC/ETH price, MVRV, realized price, exchange flows and balances, supply, issuance, fees, hash rate; BTC history since 2010; SOL price | Free tier, generous; data for a UTC day lands the next morning | **Run fails** (core source) — retried once after 2 min |
| DefiLlama | TVL, DEX volume, app fees, stablecoins (Ethereum, Solana, all chains); Solana network fees/revenue | Free | Run fails (core source) |
| CoinGecko | Live prices, 24h/7d/30d/1y change, market cap, all-time high, dominance | Free, ~30 calls/min | Run fails (core source) |
| alternative.me | Fear & Greed Index, full history | Free; updates once a day (00:00 UTC) | Run fails (core source) |
| mempool.space | BTC next-block fee, difficulty estimate | Free | Those two KPIs are missing |
| Solana mainnet RPC | Supply, staking, validators, TPS, inflation | Public endpoint, occasionally rate-limited | Those KPIs are missing |
| OKX public API | Funding history, open interest, long/short ratio (BTC/ETH/SOL perps); BTC-USDT daily candles | May refuse some US IPs | `derivs_daily` keeps yesterday's file; warning logged |
| Deribit | DVOL (implied volatility), put/call ratios | May refuse some US IPs | DVOL missing; warning logged |
| Hyperliquid | Current funding, open interest | Free | Those KPIs are missing |
| bitcoin-data.com | Short/long-term holder cost basis and MVRV, SOPR, NUPL | **~10 calls/hour, ~15/day**; about a week behind | `cohorts_btc` keeps yesterday's file; value axis uses the other two inputs |
| Yahoo Finance (unofficial) | US 10-year yield, DXY, Nasdaq, S&P 500, gold, IBIT, MSTR | Unofficial endpoint, can change without notice | `macro_daily` keeps yesterday's file |
| Coinbase Exchange | BTC-USD daily candles (Coinbase premium vs OKX) | Free | Premium missing |

**Not included** (need keys or paid plans, or blocked): Binance, Bybit, ETF flows (Farside, SoSoValue), ETH staking (beaconcha.in), Glassnode/CryptoQuant cohorts.

## Runner location

GitHub-hosted runners are in the US. If OKX or Deribit refuse them on most days:
1. Accept it — the page keeps the last good positioning data and says when it is from; or
2. Run the workflow on a **self-hosted runner** in Thailand (any always-on machine), `runs-on: self-hosted`; or
3. Run `bash pipeline/run_daily.sh` from cron on a small VPS in Singapore and push the data.

## Timing

- Prices are live at run time; on-chain data runs about a day behind; holder-group data about a week behind.
- The daily job runs at 03:50 UTC (10:50 Bangkok), after Coin Metrics has published the previous day.

## Files written (`site/data/`)

`snapshot`, `kpis`, `fear_greed`, `btc_daily`, `eth_daily`, `sol_daily`, `derivs_daily`, `cohorts_btc`, `macro_daily`, `signals`, `market_map`, `regime_daily`, `regime_stats`, `flag_episodes`, `agent_signal`, `strategy_stats`, `strategy_equity`, `strategy_trades`, `daily_brief`, `decision_log`, plus `_status.json`. Each is `{"rows": [...], "meta": [...]}`.
