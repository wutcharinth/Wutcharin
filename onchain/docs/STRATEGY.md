# Agent strategy: BUY / SELL / HOLD / WAIT

**Recommendation:** use rule **S2** for BTC. It is the rule the dashboard publishes each day in `agent_signal.json`.

## The rule (S2)

- **Be 100% in BTC** while either is true:
  - **Uptrend (with a 2% band):** enter after a daily close **above 1.02 × the 200-day average**; once in, stay until a daily close **below 0.98 × the 200-day average**.
  - **Recovery flag is on:** the market map shows *Recovery* — cheap & fearful axis ≥ 65 and money-coming-back axis ≥ 50.
- **Otherwise be 0% (cash/stablecoin).**
- Decide on each **UTC daily close**; trade at the **next** daily close (no look-ahead).
- Actions: **BUY** (0 → 100%), **SELL** (100 → 0%), **HOLD** (stay in), **WAIT** (stay out).
- Fees in the tests: **0.30% per side** (0.25% exchange fee + 0.05% slippage). Stress test: 0.60%.

## Market map (the two axes)

Each input is turned into its percentile among all earlier days (expanding window, at least 365 days of history, no look-ahead). Inputs are averaged per axis and smoothed with a 7-day EMA.

| Axis | Inputs (high = …) |
|---|---|
| Cheap & fearful (value) | low MVRV, low Fear & Greed (7-day avg), low short-term-holder MVRV |
| Money coming back (flow) | price vs 200-day average, 30-day price change, coins leaving exchanges (30d), stablecoin supply growth (30d), weaker US dollar (30d) |

Regimes: value ≥ 65 → **Recovery** (flow ≥ 50) or **Capitulation**; value < 35 → **Euphoria** (flow ≥ 50) or **Distribution**; otherwise **Neutral, trend up/down**.

## What the tests say — honestly

- **No reliable 1–3 month prediction.** Cheap-and-fearful readings improved the odds over ~1 year, not the next few weeks.
- **The real edge is drawdown control.** The trend filter sits out most of each bear market (2018, 2022, 2026) and gives back some upside in strong bull years.
- **The Recovery flag is a small add-on.** It helped over the full history, but its last 3 episodes failed (BTC fell further after the flag).
- **ETH and SOL:** the same rules were mixed (worse than the plain trend rule on ETH over 5 years). The published signal is BTC only.
- Rules were set once and not tuned to these results, but this is still a **backtest, not a live track record**. The live record starts 2026-12-05 in `decision_log.json`.

## Backtest results ($1,000 start, after fees)

Generated from `site/data/strategy_stats.json` on 2026-12-05. The pipeline recomputes them every day.

### BTC, last 5 years, fee 0.30% per trade

| Strategy | Window | End value of $1,000 | Per year | Max drawdown | Sharpe | Trades | Fees paid | Time in market |
|---|---|---|---|---|---|---|---|---|
| Buy & hold | 2021-12-04 to 2026-12-04 | $913 | -1.8% | -69.0% | 0.22 | 1 | $3 | 100.0% |
| S0 Trend (200-day average) | 2021-12-04 to 2026-12-04 | $1,785 | +12.3% | -37.0% | 0.58 | 40 | $211 | 53.0% |
| S1 Trend or Recovery flag | 2021-12-04 to 2026-12-04 | $2,022 | +15.1% | -38.4% | 0.67 | 52 | $293 | 55.0% |
| S2 Trend (2% band) or Recovery flag | 2021-12-04 to 2026-12-04 | $2,092 | +15.9% | -41.3% | 0.65 | 30 | $175 | 55.0% |
| S3 S2, half position when euphoric | 2021-12-04 to 2026-12-04 | $1,781 | +12.2% | -40.3% | 0.59 | 38 | $179 | 55.0% |
| DCA: equal weekly buys | 2021-12-04 to 2026-12-04 | $1,050 | - | - | - | 261 | $3 | - |

### BTC, last 5 years, fee 0.60% per trade (stress)

| Strategy | Window | End value of $1,000 | Per year | Max drawdown | Sharpe | Trades | Fees paid | Time in market |
|---|---|---|---|---|---|---|---|---|
| Buy & hold | 2021-12-04 to 2026-12-04 | $910 | -1.9% | -69.0% | 0.22 | 1 | $6 | 100.0% |
| S0 Trend (200-day average) | 2021-12-04 to 2026-12-04 | $1,582 | +9.6% | -39.2% | 0.58 | 40 | $396 | 53.0% |
| S1 Trend or Recovery flag | 2021-12-04 to 2026-12-04 | $1,728 | +11.6% | -41.4% | 0.67 | 52 | $539 | 55.0% |
| S2 Trend (2% band) or Recovery flag | 2021-12-04 to 2026-12-04 | $1,911 | +13.8% | -43.1% | 0.65 | 30 | $334 | 55.0% |
| S3 S2, half position when euphoric | 2021-12-04 to 2026-12-04 | $1,607 | +10.0% | -42.9% | 0.59 | 38 | $340 | 55.0% |
| DCA: equal weekly buys | 2021-12-04 to 2026-12-04 | $1,047 | - | - | - | 261 | $6 | - |

### ETH, same rules (own 200-day average, BTC market map flag), fee 0.30%

| Strategy | Window | End value of $1,000 | Per year | Max drawdown | Sharpe | Trades | Fees paid | Time in market |
|---|---|---|---|---|---|---|---|---|
| Buy & hold | 2021-12-04 to 2026-12-04 | $336 | -19.6% | -77.6% | 0.02 | 1 | $3 | 100.0% |
| S0 Trend (200-day average) | 2021-12-04 to 2026-12-04 | $1,128 | +2.4% | -46.1% | 0.3 | 28 | $87 | 45.0% |
| S2 Trend (2% band) or Recovery flag | 2021-12-04 to 2026-12-04 | $748 | -5.6% | -60.6% | 0.11 | 32 | $92 | 47.0% |

### SOL, same rules (own 200-day average, BTC market map flag), fee 0.30%

| Strategy | Window | End value of $1,000 | Per year | Max drawdown | Sharpe | Trades | Fees paid | Time in market |
|---|---|---|---|---|---|---|---|---|
| Buy & hold | 2021-12-04 to 2026-12-04 | $291 | -21.9% | -95.2% | 0.19 | 1 | $3 | 100.0% |
| S0 Trend (200-day average) | 2021-12-04 to 2026-12-04 | $1,364 | +6.4% | -63.4% | 0.43 | 44 | $182 | 43.0% |
| S2 Trend (2% band) or Recovery flag | 2021-12-04 to 2026-12-04 | $2,337 | +18.5% | -62.3% | 0.62 | 46 | $327 | 46.0% |

### BTC, since 2012, fee 0.30% per trade

| Strategy | Window | End value of $1,000 | Per year | Max drawdown | Sharpe | Trades | Fees paid | Time in market |
|---|---|---|---|---|---|---|---|---|
| Buy & hold | 2012-01-01 to 2026-12-04 | $8,652,031 | +83.6% | -84.5% | 1.19 | 1 | $3 | 100.0% |
| S0 Trend (200-day average) | 2012-01-01 to 2026-12-04 | $7,535,465 | +81.9% | -71.4% | 1.3 | 104 | $1,138,316 | 62.0% |
| S1 Trend or Recovery flag | 2012-01-01 to 2026-12-04 | $13,777,460 | +89.4% | -76.8% | 1.36 | 110 | $2,385,318 | 65.0% |
| S2 Trend (2% band) or Recovery flag | 2012-01-01 to 2026-12-04 | $14,374,470 | +89.9% | -77.4% | 1.35 | 74 | $1,437,368 | 65.0% |
| S3 S2, half position when euphoric | 2012-01-01 to 2026-12-04 | $3,478,435 | +72.7% | -74.3% | 1.3 | 108 | $465,400 | 65.0% |

### BTC, since 2012, fee 0.60% per trade (stress)

| Strategy | Window | End value of $1,000 | Per year | Max drawdown | Sharpe | Trades | Fees paid | Time in market |
|---|---|---|---|---|---|---|---|---|
| Buy & hold | 2012-01-01 to 2026-12-04 | $8,625,997 | +83.5% | -84.5% | 1.19 | 1 | $6 | 100.0% |
| S0 Trend (200-day average) | 2012-01-01 to 2026-12-04 | $5,508,046 | +78.1% | -72.3% | 1.3 | 104 | $1,797,863 | 62.0% |
| S1 Trend or Recovery flag | 2012-01-01 to 2026-12-04 | $9,890,176 | +85.2% | -78.2% | 1.36 | 110 | $3,759,320 | 65.0% |
| S2 Trend (2% band) or Recovery flag | 2012-01-01 to 2026-12-04 | $11,501,185 | +87.1% | -78.2% | 1.35 | 74 | $2,429,690 | 65.0% |
| S3 S2, half position when euphoric | 2012-01-01 to 2026-12-04 | $2,644,452 | +69.6% | -75.2% | 1.3 | 108 | $761,569 | 65.0% |

### BTC, year by year (one continuous run since 2012), fee 0.30%

| Year | Buy & hold return (max drawdown) | S0 Trend (200-day average) return (max drawdown) | S2 Trend (2% band) or Recovery flag return (max drawdown) |
|---|---|---|---|
| 2012 | +159.5% (-42%) | +37.8% (-55%) | +112.8% (-47%) |
| 2013 | +5286.0% (-71%) | +4501.2% (-71%) | +4445.7% (-71%) |
| 2014 | -56.0% (-66%) | -45.5% (-56%) | -48.1% (-59%) |
| 2015 | +34.0% (-45%) | +47.7% (-30%) | +28.2% (-33%) |
| 2016 | +125.5% (-31%) | +125.5% (-31%) | +125.5% (-31%) |
| 2017 | +1336.7% (-36%) | +1336.7% (-36%) | +1336.7% (-36%) |
| 2018 | -73.5% (-81%) | -45.6% (-60%) | -46.0% (-60%) |
| 2019 | +94.4% (-49%) | +50.3% (-42%) | +50.3% (-42%) |
| 2020 | +304.9% (-52%) | +174.2% (-27%) | +238.3% (-30%) |
| 2021 | +59.7% (-53%) | +2.1% (-53%) | +13.9% (-49%) |
| 2022 | -64.4% (-67%) | +0.0% (0%) | +0.0% (0%) |
| 2023 | +155.5% (-20%) | +72.3% (-22%) | +84.6% (-18%) |
| 2024 | +121.2% (-26%) | +53.8% (-37%) | +43.1% (-41%) |
| 2025 | -6.3% (-32%) | -18.9% (-30%) | -10.7% (-34%) |
| 2026 | -48.4% (-54%) | -7.4% (-22%) | -6.6% (-22%) |

### BTC, earlier 5-year windows, fee 0.30%

| Strategy | Window | End value of $1,000 | Per year | Max drawdown | Sharpe | Trades | Fees paid | Time in market |
|---|---|---|---|---|---|---|---|---|
| Buy & hold | 2016 to 2021 | $65,118 | +130.6% | -83.8% | 1.45 | 1 | $3 | 100.0% |
| S2 Trend (2% band) or Recovery flag | 2016 to 2021 | $60,400 | +127.1% | -65.1% | 1.58 | 25 | $2,232 | 65.0% |
| Buy & hold | 2017 to 2022 | $1,454 | +7.8% | -83.8% | 0.49 | 1 | $3 | 100.0% |
| S2 Trend (2% band) or Recovery flag | 2017 to 2022 | $3,700 | +29.9% | -65.1% | 0.78 | 26 | $157 | 47.0% |
| Buy & hold | 2018 to 2023 | $11,264 | +62.3% | -76.7% | 1.06 | 1 | $3 | 100.0% |
| S2 Trend (2% band) or Recovery flag | 2018 to 2023 | $10,613 | +60.4% | -55.1% | 1.23 | 21 | $282 | 56.0% |
| Buy & hold | 2019 to 2024 | $13,090 | +67.3% | -76.7% | 1.13 | 1 | $3 | 100.0% |
| S2 Trend (2% band) or Recovery flag | 2019 to 2024 | $10,779 | +60.9% | -48.6% | 1.28 | 27 | $425 | 62.0% |
| Buy & hold | 2020 to 2025 | $4,809 | +36.9% | -76.7% | 0.83 | 1 | $3 | 100.0% |
| S2 Trend (2% band) or Recovery flag | 2020 to 2025 | $4,102 | +32.6% | -48.6% | 0.9 | 32 | $290 | 64.0% |
