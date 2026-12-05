# Trading agent spec (for later — not part of the website deploy)

**Recommendation:** paper-trade S2 for at least 4–8 weeks, then go live with a small amount and human approval on every order. The signal changes rarely (30 trades in 5 years), so speed does not matter — safety does.

## Input contract: `data/agent_signal.json` → `rows[0]`

| Field | Meaning |
|---|---|
| `date` | UTC daily close the decision is based on (YYYY-MM-DD) |
| `action` | `BUY` · `SELL` · `HOLD` · `WAIT` |
| `current_exposure_pct` / `target_exposure_pct` | 0 or 100 (S2 is all-in / all-out) |
| `reason` | One plain sentence |
| `btc_close`, `ma200` | Close and 200-day average used |
| `buy_trigger_price` | When out: the close that would trigger BUY (1.02 × 200-day average) |
| `sell_trigger_price` | When in: the close that would trigger SELL (0.98 × 200-day average) |
| `recovery_flag`, `confirmed_recovery` | Market map flag; flag plus price above the 200-day average |
| `rsi14`, `vs_20d_pct`, `vs_50d_pct`, `vs_200d_pct`, `new_50d_high`, `return_90d_pct`, `golden_cross`, `last_200d_cross`, `trend_up` | Technical context (not used by the rule) |
| `last_trade_date`, `last_trade_action`, `last_trade_price` | Last backtest trade |
| `fee_pct`, `band_pct`, `backtest_start` | Test settings |

Note: `current_exposure_pct` is the **backtest's** position. The agent must use its **own** account position and act only on `target_exposure_pct`.

## Execution rules

1. Run once a day after the data refresh (e.g. 11:00 Bangkok).
2. **Stale-data guard:** skip if `date` is more than 2 days old, or `_status.json` shows `agent_signal.json` was skipped.
3. Compare the account's BTC exposure with `target_exposure_pct`. Act only if they differ by more than 5 percentage points.
4. **Idempotency:** one order per `date`. Store the last processed `date`; never act twice on the same one.
5. Spot only. No leverage, no shorting, no margin.
6. Limit orders near the mid price; cancel and retry at most 3 times; then alert the owner.
7. Keep a fixed reserve for fees (e.g. 1%).
8. Log every decision and order (time, price, size, fee, order id) and post a short message to the owner.

## Guardrails

- **Kill switch:** an environment flag that stops all orders.
- **Human approval** for every order during the first live month.
- **Max loss stop:** if the account falls 30% from its high, stop and ask the owner (S2 itself had −41% drawdowns in 5 years).
- API key with **trade permission only — no withdrawals**, IP-whitelisted.
- Use an exchange licensed by Thailand's SEC with an API; check its spot fee (the backtest assumes 0.30% per side incl. slippage).
- Taxes and reporting in Thailand are the owner's responsibility; keep the logs.

## Paper-trading checklist

- [ ] Daily job runs for 20 straight days without manual fixes
- [ ] Paper fills within 0.3% of the next daily close
- [ ] Decision log matches `decision_log.json` on the dashboard
- [ ] Owner reviewed every BUY/SELL message before going live

Commentary, not investment advice. Backtests are past results, not forecasts.
