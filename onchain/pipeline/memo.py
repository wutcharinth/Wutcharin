#!/usr/bin/env python3
"""Generate and archive daily on-chain memo articles (Benjamin Cowen-style data-first notes).

Usage:
  python3 pipeline/memo.py SUMMARY_JSON BRIEF_JSON SITE_DIR [--force]
  python3 pipeline/memo.py --from-data SITE_DIR [--force]

Outputs:
  <SITE_DIR>/data/memos/YYYY-MM-DD.json   Frozen daily memo record + visuals + AI agent context
  <SITE_DIR>/data/memos/index.json        Newest-first index of all archived memos
  <SITE_DIR>/memo/YYYY-MM-DD/index.html   Permanent static article page per day
  <SITE_DIR>/memo/index.html              Daily Memos hub (latest article + searchable archive)

Combines macro (Nasdaq, S&P 500, US 10Y yield, DXY, Gold, Fed anticipation), market sentiment,
short-term technicals (RSI-14, 20D/50D/200D SMA, cross), on-chain valuation, cross-chain flows,
grounded news, and systematic S2 AI-agent signals with embedded inline SVG visual data flows.
Standard library only.
"""
import datetime as dt
import glob
import html
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import memo_viz as viz

SITE_ORIGIN = "https://wutcharin.com"
BKK = dt.timezone(dt.timedelta(hours=7))


def _esc(val):
    return html.escape("" if val is None else str(val), quote=True)


def _clean(text):
    return str(text or "").replace("–", "-").replace("—", "-").strip()


def _usd(v, d=0):
    if v is None:
        return "n/a"
    v = float(v)
    a = abs(v)
    if a >= 1e9:
        return f"${v / 1e9:,.1f}B"
    if a >= 1e6:
        return f"${v / 1e6:,.0f}M"
    if a >= 1000 and d == 0:
        return f"${v:,.0f}"
    return f"${v:,.{d}f}"


def _sp(v, d=1):
    return "n/a" if v is None else f"{float(v):+.{d}f}%"


def _pct(v, d=1):
    return "n/a" if v is None else f"{float(v):.{d}f}%"


def _fmt_date(iso_date):
    try:
        return dt.date.fromisoformat(iso_date).strftime("%b %d, %Y")
    except Exception:
        return iso_date


def _host_of(url):
    try:
        host = urllib.parse.urlparse(url).netloc.lower()
        return host[4:] if host.startswith("www.") else host
    except Exception:
        return "source"


def _load_summary_from_data(site_dir):
    data_dir = os.path.join(site_dir, "data")

    def read_rows(name):
        p = os.path.join(data_dir, f"{name}.json")
        if not os.path.exists(p):
            return []
        doc = json.load(open(p))
        return doc.get("rows", []) if isinstance(doc, dict) else doc

    snap = read_rows("snapshot")
    kpis_list = read_rows("kpis")
    kpis = {r["id"]: r for r in kpis_list if isinstance(r, dict) and r.get("id")}
    fng = read_rows("fear_greed")
    fng_last_8 = (
        (
            fng[:8]
            if len(fng) >= 2 and str(fng[0].get("date", "")) >= str(fng[-1].get("date", ""))
            else list(reversed(fng[-8:]))
        )
        if fng
        else []
    )
    mm_rows = read_rows("market_map")
    ag_rows = read_rows("agent_signal")
    macro = read_rows("macro_daily")

    lvr = {}
    snap_map = {x["asset"]: x for x in snap if isinstance(x, dict) and x.get("asset")}
    for asset in ("BTC", "ETH"):
        p = (snap_map.get(asset) or {}).get("price_usd")
        rp = (kpis.get(f"{asset.lower()}_realized_price") or {}).get("value")
        if p and rp:
            lvr[asset] = (float(p) / float(rp) - 1.0) * 100.0

    brief_rows = read_rows("daily_brief")
    return {
        "snapshot": snap,
        "kpis": kpis,
        "fear_greed_last_8": fng_last_8,
        "live_price_vs_realized_pct": lvr,
        "market_map": mm_rows[0] if mm_rows else {},
        "agent_signal": ag_rows[0] if ag_rows else {},
        "regime_odds": read_rows("regime_stats"),
        "signals": read_rows("signals"),
        "macro_latest": macro[-1] if macro else {},
        "warnings": [],
    }, {"rows": brief_rows}


def _call_gemini(key, model, prompt, use_search=True):
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{urllib.parse.quote(model, safe='')}:generateContent"
    body = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"maxOutputTokens": 6500},
    }
    if use_search:
        body["tools"] = [{"google_search": {}}]
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode(),
        headers={"x-goog-api-key": key, "content-type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=180) as resp:
        return json.load(resp)


def _find_grounded_url(text, candidate):
    meta = candidate.get("groundingMetadata") or {}
    chunks = meta.get("groundingChunks") or []
    supports = meta.get("groundingSupports") or []
    needle = text.strip().lower()[:60]
    for sup in supports:
        seg = ((sup.get("segment") or {}).get("text") or "").strip().lower()
        if not seg or (needle not in seg and seg[:40] not in text.lower()):
            continue
        for idx in sup.get("groundingChunkIndices") or []:
            if 0 <= idx < len(chunks):
                uri = ((chunks[idx].get("web") or {}).get("uri") or "").strip()
                if uri.startswith("https://"):
                    return uri
    return None


def _build_telemetry(summary, visuals):
    snap = {x["asset"]: x for x in summary.get("snapshot", []) if isinstance(x, dict) and x.get("asset")}
    kpis = summary.get("kpis") or {}
    mm = summary.get("market_map") or {}
    ag = summary.get("agent_signal") or {}
    fng = (summary.get("fear_greed_last_8") or [{}])[0]
    macro = visuals.get("macro") or {}

    def kv(id_, field="value"):
        v = (kpis.get(id_) or {}).get(field)
        return None if v is None else float(v)

    btc = snap.get("BTC") or {}
    eth = snap.get("ETH") or {}
    sol = snap.get("SOL") or {}
    return {
        "prices_as_of": btc.get("as_of", ""),
        "onchain_as_of": (kpis.get("btc_mvrv") or {}).get("as_of", ""),
        "btc_price": btc.get("price_usd"),
        "btc_chg_24h": btc.get("chg_24h_pct"),
        "btc_chg_30d": btc.get("chg_30d_pct"),
        "btc_from_ath": btc.get("from_ath_pct"),
        "eth_price": eth.get("price_usd"),
        "eth_chg_24h": eth.get("chg_24h_pct"),
        "sol_price": sol.get("price_usd"),
        "sol_chg_24h": sol.get("chg_24h_pct"),
        "btc_vs_200d_pct": mm.get("price_vs_200d_pct"),
        "btc_mvrv": kv("btc_mvrv"),
        "btc_realized_price": kv("btc_realized_price"),
        "rsi14": ag.get("rsi14"),
        "us10y": macro.get("us10y"),
        "nasdaq_chg_30d": macro.get("nasdaq_chg_30d"),
        "macro_pressure": macro.get("pressure", "MIXED"),
        "fng_value": fng.get("value"),
        "fng_label": fng.get("label", ""),
        "regime": mm.get("regime", "Neutral"),
        "days_in_regime": mm.get("days_in_regime"),
        "value_axis": mm.get("value_axis"),
        "flow_axis": mm.get("flow_axis"),
        "recovery_flag": bool(mm.get("recovery_flag")),
        "action": ag.get("action", "WAIT"),
        "buy_trigger_price": ag.get("buy_trigger_price"),
        "sell_trigger_price": ag.get("sell_trigger_price"),
        "ma200": ag.get("ma200"),
    }


def _build_agent_context(today, telemetry, visuals):
    """Structured machine-readable state snapshot for autonomous AI agents & short/medium-term readers."""
    macro = visuals.get("macro") or {}
    rsi = visuals.get("rsi14")
    st_state = (
        "deeply_oversold_below_ma"
        if (rsi is not None and float(rsi) < 30 and not visuals.get("trend_up"))
        else "overbought_extended"
        if (rsi is not None and float(rsi) > 70)
        else "uptrend_momentum"
        if visuals.get("trend_up")
        else "downtrend_compression"
    )
    return {
        "schema": "wutcharin.onchain.memo.v2",
        "date_bangkok": today,
        "disclaimer": "AI automation showcase; commentary, not investment advice.",
        "s2_rule": {
            "action": telemetry["action"],
            "target_exposure_pct": visuals.get("target_exposure_pct", 0.0),
            "trend_up": bool(visuals.get("trend_up")),
            "recovery_flag": bool(telemetry["recovery_flag"]),
            "buy_trigger_price": telemetry.get("buy_trigger_price"),
            "sell_trigger_price": telemetry.get("sell_trigger_price"),
        },
        "horizons": {
            "short_term": {
                "state": st_state,
                "rsi14": rsi,
                "vs_20d_sma_pct": visuals.get("vs_20d_pct"),
                "vs_50d_sma_pct": visuals.get("vs_50d_pct"),
                "golden_cross": visuals.get("golden_cross"),
                "btc_funding_7d_ann_pct": (visuals.get("funding") or {}).get("BTC"),
                "btc_dvol": (visuals.get("dvol") or {}).get("BTC"),
                "coinbase_premium_7d_pct": macro.get("coinbase_premium_7d"),
            },
            "medium_term": {
                "regime": telemetry["regime"],
                "days_in_regime": telemetry.get("days_in_regime"),
                "value_axis_pctile": telemetry.get("value_axis"),
                "flow_axis_pctile": telemetry.get("flow_axis"),
                "btc_mvrv": telemetry.get("btc_mvrv"),
                "vs_200d_sma_pct": telemetry.get("btc_vs_200d_pct"),
                "macro_pressure": macro.get("pressure"),
                "us10y_pct": macro.get("us10y"),
                "dxy": macro.get("dxy"),
                "nasdaq_30d_pct": macro.get("nasdaq_chg_30d"),
                "stables_30d_pct": macro.get("stables_chg_30d"),
            },
        },
    }


def _rules_memo(today, summary, brief_doc, telemetry, visuals):
    snap = {x["asset"]: x for x in summary.get("snapshot", []) if isinstance(x, dict) and x.get("asset")}
    kpis = summary.get("kpis") or {}
    mm = summary.get("market_map") or {}
    ag = summary.get("agent_signal") or {}
    fng = (summary.get("fear_greed_last_8") or [{}])[0]
    lvr = summary.get("live_price_vs_realized_pct") or {}
    macro = visuals.get("macro") or {}

    def kv(id_, field="value"):
        v = (kpis.get(id_) or {}).get(field)
        return None if v is None else float(v)

    regime = telemetry["regime"]
    action = telemetry["action"]
    flag_txt = "ON" if telemetry["recovery_flag"] else "off"
    btc = snap.get("BTC") or {}
    eth = snap.get("ETH") or {}
    sol = snap.get("SOL") or {}
    va = mm.get("value_axis")
    fa = mm.get("flow_axis")
    vs200 = mm.get("price_vs_200d_pct")
    days_in = mm.get("days_in_regime")
    since = _fmt_date(mm.get("regime_since", "")) if mm.get("regime_since") else "recent sessions"

    us10y_sub = f"{macro['us10y']:.2f}%" if macro.get("us10y") is not None else "n/a"
    title = f"{regime} Watch: BTC at {_usd(btc.get('price_usd'))} as Macro Rates & Technicals Compress"
    subtitle = (
        f"Macro pressure reads {macro.get('pressure', 'MIXED')} (US 10Y at {us10y_sub}), "
        f"cycle regime stays in {regime} (day {days_in or '?'}), and the S2 rule holds {action}."
    )

    # Section 1: Macro, Interest Rates, Fed Anticipation & Equities
    us10y_s = f"{macro['us10y']:.2f}%" if macro.get("us10y") is not None else "n/a"
    us10y_d = f"{macro['us10y_chg_30d']:+.2f} pts" if macro.get("us10y_chg_30d") is not None else "n/a"
    dxy_s = f"{macro['dxy']:.2f}" if macro.get("dxy") is not None else "n/a"
    nq_s = f"{macro['nasdaq']:,.0f}" if macro.get("nasdaq") is not None else "n/a"
    sp_s = f"{macro['sp500']:,.0f}" if macro.get("sp500") is not None else "n/a"
    gold_s = f"${macro['gold']:,.0f}/oz" if macro.get("gold") is not None else "n/a"

    p_m1 = (
        f"Global macro liquidity currently leans {macro.get('pressure', 'MIXED')} for risk assets. "
        f"The US 10-year Treasury yield sits at {us10y_s} ({us10y_d} over 30 days) while the US Dollar Index (DXY) "
        f"trades at {dxy_s} ({_sp(macro.get('dxy_chg_30d'))} over 30 days), reflecting tight financial conditions and "
        f"cautious interest-rate pricing around Federal Reserve policy expectations. In equities, the Nasdaq Composite "
        f"closed at {nq_s} ({_sp(macro.get('nasdaq_chg_7d'))} 7d, {_sp(macro.get('nasdaq_chg_30d'))} 30d), alongside "
        f"the S&P 500 at {sp_s} ({_sp(macro.get('sp500_chg_30d'))} 30d) and Gold at {gold_s} ({_sp(macro.get('gold_chg_30d'))} 30d)."
    )
    p_m2 = (
        f"Through crypto's liquidity pipes, total stablecoin supply across all chains stands at "
        f"{_usd(macro.get('stables_total'))} ({_sp(macro.get('stables_chg_30d'))} over 30 days). Institutional proxy "
        f"activity shows IBIT at {_usd(macro.get('ibit'), 2)} ({_sp(macro.get('ibit_chg_7d'))} 7d, "
        f"{_usd(macro.get('ibit_dollar_vol'))} last-session dollar volume), MSTR at {_usd(macro.get('mstr'), 2)} "
        f"({_sp(macro.get('mstr_chg_7d'))} 7d), and a 7-day average Coinbase premium of {_sp(macro.get('coinbase_premium_7d'), 2)} "
        f"indicating {'net US spot demand' if (macro.get('coinbase_premium_7d') or 0) > 0 else 'cautious US spot participation'}. "
        f"When GEMINI_API_KEY is active, live FOMC / Fed speaker headlines are synthesized directly into this macro block."
    )

    # Section 2: Cycle Position & Medium-Term Market Map
    p1a = (
        f"On the medium-term Market Map, Bitcoin remains in {regime} (since {since}, day {days_in or 'n/a'}). "
        f"The Cheap & Fearful axis sits at {f'{va:.0f}' if va is not None else 'n/a'}/100 (65+ marks historically compressed "
        f"valuation and fear), while Money Coming Back reads {f'{fa:.0f}' if fa is not None else 'n/a'}/100 "
        f"(requiring 50+ to confirm returning capital flows)."
    )
    p1b = (
        f"Across prior cycles since 2012, days spent in {regime} registered a historical 90-day median change of "
        f"{_sp(mm.get('hist_median_90d_pct'), 1)} (higher {_pct(mm.get('hist_up_90d_pct'), 0)} of the time) and a "
        f"1-year median of {_sp(mm.get('hist_median_365d_pct'), 1)}. In the post-2020 out-of-sample window, the 90-day "
        f"median has been {_sp(mm.get('recent_median_90d_pct'), 1)} (higher {_pct(mm.get('recent_up_90d_pct'), 0)} of the time). "
        f"These base rates frame historical risk asymmetry rather than predicting near-term direction."
    )

    # Section 3: Short-Term Technicals & Bitcoin Valuation
    sth = kv("btc_sth_realized_price")
    lth = kv("btc_lth_realized_price")
    btc_mvrv = kv("btc_mvrv")
    btc_mvrv_s = f"{btc_mvrv:.2f}x" if btc_mvrv is not None else "n/a"
    rsi = visuals.get("rsi14")
    rsi_s = f"{float(rsi):.1f}" if rsi is not None else "n/a"
    cross_txt = "Golden Cross (50D above 200D)" if visuals.get("golden_cross") else "Death Cross (50D below 200D)"
    p2a = (
        f"For short-term structure, BTC trades at {_usd(btc.get('price_usd'))} ({_sp(btc.get('chg_24h_pct'))} 24h, "
        f"{_sp(btc.get('chg_7d_pct'))} 7d, {_sp(btc.get('chg_30d_pct'))} 30d), stretched {_sp(visuals.get('vs_20d_pct'))} "
        f"from its 20-day SMA ({_usd(visuals.get('btc_ma20'))}), {_sp(visuals.get('vs_50d_pct'))} from its 50-day SMA "
        f"({_usd(visuals.get('btc_ma50'))}), and {_sp(vs200)} from its 200-day SMA ({_usd(ag.get('ma200'))}) under a "
        f"{cross_txt}. Daily RSI(14) prints {rsi_s} "
        f"({'deeply oversold below 30, creating tactical mean-reversion bounce risk inside a broader downtrend' if (rsi is not None and float(rsi) < 30) else 'overbought above 70' if (rsi is not None and float(rsi) > 70) else 'in neutral momentum territory'})."
    )
    cohort_bits = []
    if sth is not None:
        cohort_bits.append(f"short-term holders near {_usd(sth)}")
    if lth is not None:
        cohort_bits.append(f"long-term holders near {_usd(lth)}")
    cohort_sent = f" Holder cohorts (lagging ~1 week) place {', and '.join(cohort_bits)}." if cohort_bits else ""
    p2b = (
        f"On medium-term valuation, BTC MVRV reads {btc_mvrv_s}, placing spot {_sp(lvr.get('BTC'), 1)} relative to the "
        f"aggregate realized price of {_usd(kv('btc_realized_price'))}.{cohort_sent} Tracked exchange wallets saw "
        f"{kv('btc_netflow_7d') or 0:+,.0f} BTC in 7-day net flows ({_pct(kv('btc_exch_supply_pct'), 2)} of supply on exchanges), "
        f"while miner hashprice sits at {_usd(kv('btc_hashprice'), 2)}/PH/day"
        + (f" with the next difficulty adjustment estimated at {_sp(kv('btc_diff_adj_pct'))}." if kv("btc_diff_adj_pct") is not None else ".")
    )

    # Section 4: Sentiment & Derivatives Positioning
    btc_ls = kv("btc_ls_ratio")
    btc_ls_s = f"{btc_ls:.2f}" if btc_ls is not None else "n/a"
    p4a = (
        f"Market sentiment remains stressed with Crypto Fear & Greed at {fng.get('value', 'n/a')} ({fng.get('label', 'n/a')}), "
        f"compared with a 30-day average of {kv('fng_avg_30d') or 0:.0f} and {kv('fng_xfear_365') or 0:.0f} Extreme Fear "
        f"days across the past year."
    )
    p4b = (
        f"Perpetual positioning on OKX shows 7-day annualized funding at {_sp(kv('btc_funding_7d'))} (BTC), "
        f"{_sp(kv('eth_funding_7d'))} (ETH), and {_sp(kv('sol_funding_7d'))} (SOL), alongside {_usd(kv('btc_oi'))} in "
        f"BTC open interest and an account long/short ratio of {btc_ls_s}. Options implied volatility (Deribit DVOL) "
        f"tracks at {kv('btc_dvol') or 0:.0f} for BTC and {kv('eth_dvol') or 0:.0f} for ETH."
    )

    # Section 5: Cross-Chain Fundamentals (ETH & SOL)
    eth_mvrv = kv("eth_mvrv")
    eth_mvrv_s = f"{eth_mvrv:.2f}x" if eth_mvrv is not None else "n/a"
    p3a = (
        f"Ethereum trades at {_usd(eth.get('price_usd'))} ({_sp(eth.get('chg_24h_pct'))} 24h, {_sp(eth.get('chg_30d_pct'))} 30d, "
        f"{_sp(eth.get('from_ath_pct'))} from high), sitting {_sp(lvr.get('ETH'), 1)} vs its realized price of "
        f"{_usd(kv('eth_realized_price'))} (MVRV {eth_mvrv_s}). Issuance averaged {kv('eth_issuance') or 0:,.0f} ETH/day vs "
        f"{kv('eth_burn') or 0:,.0f} ETH/day burned ({kv('eth_net_inflation_ann_pct') or 0:.2f}% annualized net supply growth), "
        f"supporting {_usd(kv('eth_tvl'))} in DeFi TVL and {_usd(kv('eth_app_fees_30d'))} in 30-day app fees."
    )
    p3b = (
        f"Solana trades at {_usd(sol.get('price_usd'), 2)} ({_sp(sol.get('chg_24h_pct'))} 24h, {_sp(sol.get('chg_30d_pct'))} 30d, "
        f"{_sp(sol.get('from_ath_pct'))} from high). Over the last 30 days Solana processed {_usd(kv('sol_dex_30d'))} in DEX "
        f"volume ({_sp(kv('sol_dex_30d', 'chg_30d_pct'))} vs the prior 30 days) and {_usd(kv('sol_app_fees_30d'))} in app fees, "
        f"backed by {_usd(kv('sol_stables'))} in on-chain stablecoins and {_usd(kv('sol_tvl'))} in TVL."
    )

    # Section 6: Systematic S2 Rule & AI Agent Levels
    if ag.get("buy_trigger_price"):
        trig = (
            f"The systematic S2 rule reads {action} (0% target BTC exposure). Returning to BUY requires either a daily "
            f"UTC close above {_usd(ag['buy_trigger_price'])} (+2% above the 200D SMA) or the Recovery flag turning ON."
        )
    elif ag.get("sell_trigger_price"):
        trig = (
            f"The systematic S2 rule reads {action} (100% target BTC exposure). An exit to SELL triggers on a daily UTC "
            f"close below {_usd(ag['sell_trigger_price'])} (-2% under the 200D SMA) while the Recovery flag is off."
        )
    else:
        trig = f"The systematic S2 rule reads {action}: {ag.get('reason', '')}."

    weak_parts = []
    for item in (mm.get("flow_inputs") or "").split("; "):
        if item.strip() and " " in item:
            name, score = item.rsplit(" ", 1)
            try:
                weak_parts.append((name, float(score)))
            except ValueError:
                pass
    weak_parts.sort(key=lambda x: x[1])
    weak_txt = f" Weakest flow inputs: {', '.join(f'{n} ({s:.0f})' for n, s in weak_parts[:2])}." if weak_parts else ""
    alerts = [s["alert_text"] for s in summary.get("signals", []) if s.get("alert") and s.get("alert_text")]
    if mm.get("alert") and mm.get("alert_text"):
        alerts.insert(0, mm["alert_text"])
    alert_txt = f" Active alerts: {'; '.join(alerts)}." if alerts else " No extreme single-signal alerts fired today."
    p5b = (
        f"For medium-term recovery confirmation, Cheap & Fearful must hold >= 65 (now {f'{va:.0f}' if va is not None else 'n/a'}) "
        f"while Money Coming Back climbs >= 50 (now {f'{fa:.0f}' if fa is not None else 'n/a'}).{weak_txt}{alert_txt} "
        f"Downstream AI agents can consume the structured JSON payload below directly."
    )

    takeaways = [
        f"Macro & Rates ({macro.get('pressure', 'MIXED')}): US 10Y at {us10y_s}, DXY at {dxy_s}, Nasdaq {_sp(macro.get('nasdaq_chg_30d'))} (30d), global stables {_sp(macro.get('stables_chg_30d'))}.",
        f"Short-Term Technicals: BTC RSI(14) at {rsi_s}, {_sp(visuals.get('vs_20d_pct'))} vs 20D SMA ({_usd(visuals.get('btc_ma20'))}), {cross_txt}.",
        f"Medium-Term Cycle: {regime} (day {days_in or '?'}); BTC MVRV {btc_mvrv_s}, {_sp(lvr.get('BTC'), 1)} vs realized price ({_usd(kv('btc_realized_price'))}).",
        (
            f"AI Agent S2 Rule ({action}): 0% exposure until daily close > {_usd(ag['buy_trigger_price'])} or Recovery flag ON."
            if ag.get("buy_trigger_price")
            else f"AI Agent S2 Rule ({action}): 100% exposure; SELL below {_usd(ag['sell_trigger_price'])} if Recovery flag is off."
            if ag.get("sell_trigger_price")
            else f"AI Agent S2 Rule ({action}): {ag.get('reason', '')}"
        ),
    ]

    brief_news = []
    for r in (brief_doc or {}).get("rows", []):
        if r.get("kind") == "news" and r.get("text") and isinstance(r.get("url"), str) and r["url"].startswith("https://"):
            brief_news.append({"text": _clean(r["text"]), "url": r["url"]})

    sections = [
        {"key": "macro", "heading": "Macro, Interest Rates, Fed & Equities", "paragraphs": [p_m1, p_m2]},
        {"key": "cycle", "heading": "Cycle Position & Medium-Term Regime", "paragraphs": [p1a, p1b]},
        {"key": "btc", "heading": "Short-Term Technicals & Bitcoin Valuation", "paragraphs": [p2a, p2b]},
        {"key": "positioning", "heading": "Market Sentiment & Derivatives Positioning", "paragraphs": [p4a, p4b]},
        {"key": "ecosystem", "heading": "Cross-Chain Fundamentals: ETH & SOL", "paragraphs": [p3a, p3b]},
        {"key": "s2", "heading": "Systematic S2 Rule & AI Agent Levels", "paragraphs": [trig, p5b]},
    ]
    return {
        "title": _clean(title),
        "subtitle": _clean(subtitle),
        "takeaways": [_clean(t) for t in takeaways],
        "sections": sections,
        "news": brief_news,
        "generator": "rules",
        "model": "rules-engine",
        "used_search": False,
        "written_by": "Rules-based analytical memo generated from today's refreshed metrics (no news search). AI automation showcase - commentary, not investment advice.",
    }


def _gemini_memo(today, summary, brief_doc, visuals):
    key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not key:
        return None
    model = os.environ.get("BRIEF_MODEL", "gemini-3.8-flash")
    kpis = summary.get("kpis") or {}
    slim = {x: summary.get(x) for x in ("snapshot", "fear_greed_last_8", "live_price_vs_realized_pct", "market_map", "agent_signal", "regime_odds", "signals", "warnings")}
    slim["kpis"] = {i: {f: v for f, v in d.items() if f in ("label", "unit", "value", "chg_7d_pct", "chg_30d_pct", "as_of")} for i, d in kpis.items()}
    slim["macro_summary"] = visuals.get("macro")
    slim["short_term_technicals"] = {
        "ma20": visuals.get("btc_ma20"),
        "ma50": visuals.get("btc_ma50"),
        "hi30": visuals.get("btc_hi30"),
        "lo30": visuals.get("btc_lo30"),
        "rsi14": visuals.get("rsi14"),
        "vs_20d_pct": visuals.get("vs_20d_pct"),
        "vs_50d_pct": visuals.get("vs_50d_pct"),
        "golden_cross": visuals.get("golden_cross"),
    }

    def build_prompt(with_search):
        search_inst = (
            "Use Google Search to gather 3-4 factual news items from the last 24-48 hours covering: "
            "(1) Federal Reserve / FOMC rate expectations, inflation/jobs data, or Treasury yields, "
            "(2) Nasdaq / equity risk sentiment, and (3) Bitcoin, Ethereum, Solana, or crypto ETF/regulatory developments. "
            "Weave the Fed/macro context into Section 1 and cite exact https URLs in `news`.\n"
            if with_search
            else "Do not invent news items; set `news` to an empty list [].\n"
        )
        return f"""You write a comprehensive daily crypto & macro research memo in the sober, quantitative, cycle-aware editorial style of Benjamin Cowen (Into The Cryptoverse) — useful for BOTH short-term traders, medium-term cycle investors, and downstream AI agents.
Today is {today} (Bangkok). This publication is an AI automation showcase demonstrating ongoing automated research pipelines — NEVER financial advice.
{search_inst}Return ONLY a valid JSON object (no prose outside JSON, no markdown code fences) with these exact keys:
- "title": crisp analytical headline (8-14 words, connects macro/regime/technicals, zero clickbait)
- "subtitle": 1-sentence italicized editorial thesis (under 30 words)
- "takeaways": array of 4 concise takeaways covering (1) Macro/Rates/Fed/Nasdaq, (2) Short-term technicals, (3) Medium-term cycle/valuation, (4) S2 AI Agent rule state
- "sections": array of exactly 6 objects, each {{"key": string, "heading": string, "paragraphs": [2 concise paragraphs of 2-4 sentences each]}}:
  1. key="macro", heading="Macro, Interest Rates, Fed & Equities" (US 10Y yield, DXY, Nasdaq, S&P 500, Gold, Fed rate expectations/anticipation, stablecoin liquidity, IBIT/MSTR, Coinbase premium)
  2. key="cycle", heading="Cycle Position & Medium-Term Regime" (Market Map axes, regime duration, historical 90d/1y base rates framed strictly as past data)
  3. key="btc", heading="Short-Term Technicals & Bitcoin Valuation" (RSI-14, 20D/50D/200D SMAs, Death/Golden cross, 30d range for short-term; MVRV, Realized Price, STH/LTH cohorts ~1w lag, exchange flows, hashprice for medium-term)
  4. key="positioning", heading="Market Sentiment & Derivatives Positioning" (Fear & Greed vs 30d avg, OKX funding/OI/long-short ratio, Deribit DVOL)
  5. key="ecosystem", heading="Cross-Chain Fundamentals: ETH & SOL" (ETH realized price, issuance/burn, inflation, TVL/fees; SOL DEX volume, app fees, stablecoins, TVL)
  6. key="s2", heading="Systematic S2 Rule & AI Agent Levels" (exact S2 action BUY/SELL/HOLD/WAIT, exact trigger price, Recovery Flag distance to 65/50, weakest flow inputs, active alerts)
- "news": array of 0-4 objects {{"text": "one neutral paraphrased sentence", "url": "https://..."}} (never invent URLs)

Strict rules:
- Every figure must come from DATA below (rounded cleanly) or a cited search result.
- Note that on-chain closes lag live prices by ~1 day and holder-group cohorts lag by ~1 week.
- Treat historical returns and backtests strictly as past context, never forecasts or price targets.
- No investment advice, no hype, ASCII hyphens only.
DATA:
{json.dumps(slim, separators=(",", ":"))}"""

    used_search = True
    try:
        res = _call_gemini(key, model, build_prompt(with_search=True), use_search=True)
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")[:300]
        print(f"WARN Gemini memo search grounding failed (HTTP {e.code}), retrying without search: {err_body}", file=sys.stderr)
        used_search = False
        res = _call_gemini(key, model, build_prompt(with_search=False), use_search=False)

    cand = (res.get("candidates") or [{}])[0]
    parts = (cand.get("content") or {}).get("parts") or []
    text = "".join(p.get("text", "") for p in parts if isinstance(p, dict) and p.get("text") and not p.get("thought")).strip()
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("memo from Gemini did not contain JSON")
    parsed = json.loads(text[start:end + 1])

    title = _clean(parsed.get("title"))
    subtitle = _clean(parsed.get("subtitle"))
    takeaways = [_clean(x) for x in (parsed.get("takeaways") or []) if _clean(x)][:5]
    default_keys = ["macro", "cycle", "btc", "positioning", "ecosystem", "s2"]
    sections = []
    for idx, sec in enumerate(parsed.get("sections") or []):
        heading = _clean(sec.get("heading"))
        paras = [_clean(p) for p in (sec.get("paragraphs") or []) if _clean(p)]
        skey = _clean(sec.get("key") or (default_keys[idx] if idx < len(default_keys) else f"sec{idx}"))
        if heading and paras:
            sections.append({"key": skey, "heading": heading, "paragraphs": paras})
    if not title or len(sections) < 4:
        raise ValueError("memo from Gemini is missing title or sections")

    news = []
    for item in parsed.get("news") or []:
        ntxt = _clean(item.get("text"))
        nurl = item.get("url") if isinstance(item.get("url"), str) and item["url"].startswith("https://") else None
        if ntxt and not nurl and used_search:
            nurl = _find_grounded_url(ntxt, cand)
        if ntxt and nurl:
            news.append({"text": ntxt, "url": nurl})

    if not news:
        for r in (brief_doc or {}).get("rows", []):
            if r.get("kind") == "news" and r.get("text") and isinstance(r.get("url"), str) and r["url"].startswith("https://"):
                news.append({"text": _clean(r["text"]), "url": r["url"]})

    return {
        "title": title,
        "subtitle": subtitle,
        "takeaways": takeaways,
        "sections": sections,
        "news": news[:4],
        "generator": "gemini",
        "model": model,
        "used_search": used_search,
        "written_by": (
            f"Gemini ({model}), synthesizing live macro, Fed/news search, technicals, and on-chain metrics. AI automation showcase - commentary, not investment advice."
            if used_search
            else f"Gemini ({model}), from today's refreshed macro, technical, and on-chain metrics (no news search). AI automation showcase - commentary, not investment advice."
        ),
    }


def _reading_time(memo):
    words = len(memo.get("title", "").split()) + len(memo.get("subtitle", "").split())
    for t in memo.get("takeaways", []):
        words += len(t.split())
    for s in memo.get("sections", []):
        words += len(s.get("heading", "").split())
        for p in s.get("paragraphs", []):
            words += len(p.split())
    return words, max(2, round(words / 210))


def _pill_class(text):
    k = str(text or "").strip().lower()
    if k in ("buy", "recovery", "tailwind"):
        return "memo-pill memo-pill-recovery"
    if k in ("sell", "capitulation", "distribution", "headwind"):
        return "memo-pill memo-pill-capitulation"
    if k in ("wait", "euphoria", "mixed"):
        return "memo-pill memo-pill-wait"
    return "memo-pill"


def _section_viz_html(sec_key, visuals):
    if not visuals:
        return ""
    if sec_key == "macro":
        return viz.svg_macro_transmission_flow(visuals)
    if sec_key == "cycle":
        return viz.svg_cycle_flow(visuals)
    if sec_key == "btc":
        return viz.svg_btc_valuation_flow(visuals)
    if sec_key == "positioning":
        return viz.svg_positioning_flow(visuals)
    if sec_key == "ecosystem":
        return viz.svg_ecosystem_flow(visuals)
    if sec_key == "s2":
        return viz.svg_s2_decision_flow(visuals)
    return ""


def _render_horizons_html(memo):
    tel = memo.get("telemetry") or {}
    vis = memo.get("visuals") or {}
    macro = vis.get("macro") or {}
    rsi = vis.get("rsi14")
    rsi_txt = f"RSI(14) {float(rsi):.1f}" if rsi is not None else "RSI n/a"
    st_head = "Oversold / Bounce Risk" if (rsi is not None and float(rsi) < 30) else "Overbought / Extended" if (rsi is not None and float(rsi) > 70) else "Trend Momentum"
    st_body = (
        f"{rsi_txt} · 20D {_sp(vis.get('vs_20d_pct'))} · 50D {_sp(vis.get('vs_50d_pct'))} · "
        f"BTC funding {_sp((vis.get('funding') or {}).get('BTC'))} · Coinbase prem {_sp(macro.get('coinbase_premium_7d'), 2)}."
    )

    mt_head = f"{tel.get('regime', 'Neutral')} · Macro {macro.get('pressure', 'MIXED')}"
    mvrv_s = f"{tel['btc_mvrv']:.2f}x" if tel.get("btc_mvrv") is not None else "n/a"
    us10y_s = f"{macro['us10y']:.2f}%" if macro.get("us10y") is not None else "n/a"
    mt_body = (
        f"200D SMA {_sp(tel.get('btc_vs_200d_pct'))} · MVRV {mvrv_s} · "
        f"US 10Y {us10y_s} · Nasdaq 30d {_sp(macro.get('nasdaq_chg_30d'))}."
    )

    act = tel.get("action", "WAIT")
    exp = vis.get("target_exposure_pct", 0.0)
    ai_head = f"S2 Signal: {act} ({float(exp):.0f}% BTC)"
    trig_txt = (
        f"BUY trigger > {_usd(tel.get('buy_trigger_price'))} or Recovery flag ON."
        if tel.get("buy_trigger_price")
        else f"SELL trigger < {_usd(tel.get('sell_trigger_price'))} (flag off)."
        if tel.get("sell_trigger_price")
        else "Evaluated daily at UTC close."
    )
    ai_body = f"{trig_txt} Machine-readable JSON archived at data/memos/{memo['date']}.json."

    return f"""    <section class="memo-horizons" aria-label="Short-term, medium-term, and AI agent views">
      <div class="memo-lens">
        <p class="memo-lens-k"><span>Short-Term</span><span>Days - Weeks</span></p>
        <p class="memo-lens-v">{_esc(st_head)}</p>
        <p>{_esc(st_body)}</p>
      </div>
      <div class="memo-lens">
        <p class="memo-lens-k"><span>Medium-Term</span><span>Weeks - Months</span></p>
        <p class="memo-lens-v">{_esc(mt_head)}</p>
        <p>{_esc(mt_body)}</p>
      </div>
      <div class="memo-lens">
        <p class="memo-lens-k"><span>AI Agent Feed</span><span>JSON · S2</span></p>
        <p class="memo-lens-v">{_esc(ai_head)}</p>
        <p>{_esc(ai_body)}</p>
      </div>
    </section>"""


def _render_article_html(memo, prev_memo=None, next_memo=None, show_back_to_archive=True):
    tel = memo.get("telemetry") or {}
    vis = memo.get("visuals") or {}
    issue_str = f"Memo #{memo.get('issue', 1):03d}"
    date_label = _fmt_date(memo["date"])
    if memo.get("generator") == "antigravity":
        gen_label = f"Antigravity · {memo.get('model') or 'Gemini Pro'}"
    elif memo.get("generator") == "gemini":
        gen_label = f"Gemini · {memo.get('model', '')}"
    else:
        gen_label = "Rules Engine"

    vs200 = tel.get("btc_vs_200d_pct")
    vs200_cls = "memo-good" if (vs200 is not None and vs200 >= 0) else "memo-bad" if vs200 is not None else ""
    chg24 = tel.get("btc_chg_24h")
    chg24_cls = "memo-good" if (chg24 is not None and chg24 >= 0) else "memo-bad" if chg24 is not None else ""
    action = tel.get("action", "WAIT")
    act_cls = "memo-good" if action == "BUY" else "memo-bad" if action == "SELL" else "memo-warn" if action == "WAIT" else ""
    macro_p = tel.get("macro_pressure", "MIXED")

    us10y_v = f"{tel['us10y']:.2f}%" if tel.get("us10y") is not None else "n/a"
    rsi_v = f"{float(tel['rsi14']):.1f}" if tel.get("rsi14") is not None else "n/a"
    btc_mvrv_v = f"{tel['btc_mvrv']:.2f}x" if tel.get("btc_mvrv") is not None else "n/a"

    telemetry_html = f"""    <div class="memo-telemetry" aria-label="Frozen daily telemetry snapshot">
      <div class="memo-metric">
        <p class="memo-metric-k">BTC Spot</p>
        <p class="memo-metric-v">{_esc(_usd(tel.get("btc_price")))}</p>
        <p class="memo-metric-s {chg24_cls}">24h {_esc(_sp(chg24))} · ETH {_esc(_usd(tel.get("eth_price")))}</p>
      </div>
      <div class="memo-metric">
        <p class="memo-metric-k">vs 200D SMA</p>
        <p class="memo-metric-v {vs200_cls}">{_esc(_sp(vs200, 1))}</p>
        <p class="memo-metric-s">RSI(14) {_esc(rsi_v)} · MVRV {_esc(btc_mvrv_v)}</p>
      </div>
      <div class="memo-metric">
        <p class="memo-metric-k">US 10Y / Macro</p>
        <p class="memo-metric-v">{_esc(us10y_v)}</p>
        <p class="memo-metric-s">Nasdaq 30d {_esc(_sp(tel.get("nasdaq_chg_30d")))} · {_esc(macro_p)}</p>
      </div>
      <div class="memo-metric">
        <p class="memo-metric-k">Fear &amp; Greed</p>
        <p class="memo-metric-v">{_esc(tel.get("fng_value", "n/a"))}</p>
        <p class="memo-metric-s">{_esc(tel.get("fng_label") or "Daily index")}</p>
      </div>
      <div class="memo-metric">
        <p class="memo-metric-k">Market Map</p>
        <p class="memo-metric-v">{_esc(tel.get("regime", "n/a"))}</p>
        <p class="memo-metric-s">Value {_esc(f'{tel["value_axis"]:.0f}' if tel.get("value_axis") is not None else "n/a")} · Flow {_esc(f'{tel["flow_axis"]:.0f}' if tel.get("flow_axis") is not None else "n/a")}</p>
      </div>
      <div class="memo-metric">
        <p class="memo-metric-k">S2 Rule</p>
        <p class="memo-metric-v {act_cls}">{_esc(action)}</p>
        <p class="memo-metric-s">Recovery flag {"ON" if tel.get("recovery_flag") else "off"}</p>
      </div>
    </div>"""

    pipeline_html = viz.svg_pipeline_flow(memo)
    horizons_html = _render_horizons_html(memo)

    takeaways_html = ""
    if memo.get("takeaways"):
        items = "\n".join(f"        <li>{_esc(t)}</li>" for t in memo["takeaways"])
        takeaways_html = f"""    <section class="memo-takeaways" aria-label="Key takeaways">
      <p class="memo-takeaways-t">Key takeaways</p>
      <ul>
{items}
      </ul>
    </section>"""

    sec_blocks = []
    fallback_keys = ["macro", "cycle", "btc", "positioning", "ecosystem", "s2"]
    for idx, sec in enumerate(memo.get("sections", []), 1):
        skey = sec.get("key") or (fallback_keys[idx - 1] if idx - 1 < len(fallback_keys) else "")
        fig_html = _section_viz_html(skey, vis)
        paras = "\n".join(f"        <p>{_esc(p)}</p>" for p in sec.get("paragraphs", []))
        agent_box = ""
        if skey == "s2" and memo.get("agent_context"):
            agent_json = json.dumps(memo["agent_context"], indent=2)
            agent_box = f"""
        <details class="memo-agent-box">
          <summary><span>AI Agent Machine-Readable Context (JSON)</span><span>Click to expand &darr;</span></summary>
          <pre>{_esc(agent_json)}</pre>
          <div class="memo-agent-links">
            <a href="/onchain/data/memos/{_esc(memo['date'])}.json">Raw Memo JSON</a>
            <a href="/onchain/data/agent_signal.json">Live S2 Agent Signal JSON</a>
            <a href="/onchain/data/memos/index.json">Archive Index JSON</a>
          </div>
        </details>"""
        sec_blocks.append(
            f"""      <section class="memo-sec">
        <p class="memo-sec-num">{idx:02d} / Analysis</p>
        <h2>{_esc(sec.get("heading", ""))}</h2>
{fig_html}
{paras}{agent_box}
      </section>"""
        )

    news_html = ""
    if memo.get("news"):
        cards = []
        for n in memo["news"]:
            cards.append(
                f"""        <a class="memo-news-item" href="{_esc(n["url"])}" target="_blank" rel="noopener noreferrer">
          <p>{_esc(n["text"])}</p>
          <span class="memo-news-host">{_esc(_host_of(n["url"]))} &nearr;</span>
        </a>"""
            )
        sec_num = len(memo.get("sections", [])) + 1
        news_html = f"""      <section class="memo-sec">
        <p class="memo-sec-num">{sec_num:02d} / News &amp; Fed Catalysts</p>
        <h2>In the news</h2>
        <div class="memo-news">
{chr(10).join(cards)}
        </div>
      </section>"""

    pager_items = []
    if prev_memo:
        pager_items.append(
            f"""      <a href="/onchain/memo/{_esc(prev_memo['date'])}/">
        <span class="memo-pager-dir">&larr; Previous · {_esc(_fmt_date(prev_memo['date']))}</span>
        <span class="memo-pager-title">{_esc(prev_memo['title'])}</span>
      </a>"""
        )
    if next_memo:
        pager_items.append(
            f"""      <a href="/onchain/memo/{_esc(next_memo['date'])}/">
        <span class="memo-pager-dir">Next · {_esc(_fmt_date(next_memo['date']))} &rarr;</span>
        <span class="memo-pager-title">{_esc(next_memo['title'])}</span>
      </a>"""
        )
    if show_back_to_archive and not pager_items:
        pager_items.append(
            """      <a href="/onchain/memo/">
        <span class="memo-pager-dir">&larr; Archive</span>
        <span class="memo-pager-title">All Daily Memos</span>
      </a>"""
        )
        pager_items.append(
            """      <a href="/onchain/">
        <span class="memo-pager-dir">Interactive Charts &rarr;</span>
        <span class="memo-pager-title">Open Live On-Chain Dashboard</span>
      </a>"""
        )
    pager_html = (
        f"""    <nav class="memo-pager" aria-label="Memo navigation">
{chr(10).join(pager_items)}
    </nav>"""
        if pager_items
        else ""
    )

    return f"""  <article class="memo-article-shell">
    <header class="memo-hero">
      <div class="memo-eyebrow">
        <span>{_esc(issue_str)}</span>
        <span>&middot;</span>
        <time datetime="{_esc(memo['date'])}">{_esc(date_label)} (Bangkok)</time>
        <span class="{_pill_class(tel.get('regime'))}">{_esc(tel.get('regime', 'Neutral'))}</span>
        <span class="{_pill_class(macro_p)}">Macro: {_esc(macro_p)}</span>
        <span class="{_pill_class(action)}">Rule: {_esc(action)}</span>
      </div>
      <h1 class="memo-h1">{_esc(memo['title'])}</h1>
      <p class="memo-dek">{_esc(memo['subtitle'])}</p>
      <p class="memo-byline">
        <span>{_esc(gen_label)}</span>
        <span>&middot;</span>
        <span>{_esc(memo.get('reading_minutes', 4))} min read ({_esc(memo.get('word_count', 0))} words)</span>
        <span>&middot;</span>
        <span>Prices as of {_esc(tel.get('prices_as_of') or memo['date'])}</span>
      </p>
      <aside class="oc-showcase-bar" aria-label="Showcase disclaimer">
        <div class="oc-showcase-copy">
          <p class="oc-showcase-tag"><span class="oc-showcase-dot" aria-hidden="true"></span>AI Automation Showcase · Not Financial Advice</p>
          <p>Automated daily research publication demonstrating how Python data pipelines and Gemini AI synthesize macro, technicals, sentiment, and on-chain data while preserving permanent history. Commentary, not investment advice.</p>
        </div>
        <a href="/onchain/" class="oc-showcase-cta">Interactive Charts &rarr;</a>
      </aside>
      <div class="memo-flow-wrap">
{pipeline_html}
      </div>
    </header>
{telemetry_html}
{horizons_html}
{takeaways_html}
    <div class="memo-body">
{chr(10).join(sec_blocks)}
{news_html}
    </div>
    <aside class="memo-meta-box">
      <strong>Pipeline note:</strong> {_esc(memo.get('written_by', 'Commentary, not investment advice.'))}
      On-chain closes run ~1 day behind live spot prices; holder-group cohorts run ~1 week behind.
      Explore the interactive D3 charts on the <a href="/onchain/">On-Chain Dashboard</a>.
    </aside>
{pager_html}
  </article>"""


def _render_shell(title, description, canonical, content_html, extra_script=""):
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<meta name="theme-color" content="#050505">
<title>{_esc(title)}</title>
<meta name="description" content="{_esc(description)}">
<meta name="author" content="Wutcharin Thatan">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">
<link rel="canonical" href="{_esc(canonical)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Wutcharin Thatan">
<meta property="og:url" content="{_esc(canonical)}">
<meta property="og:title" content="{_esc(title)}">
<meta property="og:description" content="{_esc(description)}">
<meta property="og:image" content="{SITE_ORIGIN}/portrait.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:url" content="{_esc(canonical)}">
<meta name="twitter:title" content="{_esc(title)}">
<meta name="twitter:description" content="{_esc(description)}">
<meta name="twitter:image" content="{SITE_ORIGIN}/portrait.jpg">
<link rel="preload" href="/fonts/ClashDisplay-Variable.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/JetBrainsMono-Variable.woff2" as="font" type="font/woff2" crossorigin>
<script>try{{if(localStorage.getItem('wt-theme')==='light')document.documentElement.classList.add('light');}}catch(e){{}}</script>
<link rel="stylesheet" href="/onchain/assets/theme.css">
<link rel="stylesheet" href="/onchain/assets/memo.css">
</head>
<body>
<main class="dash-root">
<div class="memo-wrap">
  <nav class="oc-sitebar" aria-label="Site">
    <div class="oc-sitebar-left">
      <a href="/" class="oc-brand" aria-label="Wutcharin Thatan home">WT.</a>
      <a href="/" class="oc-back">&larr; wutcharin.com</a>
    </div>
    <div class="oc-sitebar-tabs" role="navigation" aria-label="On-chain views">
      <a href="/onchain/" class="oc-sitebar-tab">Dashboard</a>
      <a href="/onchain/memo/" class="oc-sitebar-tab" aria-current="page">Daily Memos</a>
    </div>
    <div class="oc-sitebar-right">
      <button type="button" class="oc-theme-btn" id="oc-theme-btn" aria-label="Toggle light or dark theme">Light</button>
    </div>
  </nav>
{content_html}
  <footer class="oc-footer">
    <span>AI automation showcase &middot; Commentary, not investment advice.</span>
    <a href="/">Wutcharin Thatan &middot; wutcharin.com</a>
  </footer>
</div>
</main>
<script>
(function () {{
  const themeBtn = document.getElementById('oc-theme-btn');
  const syncTheme = () => {{
    const isLight = document.documentElement.classList.contains('light');
    if (themeBtn) themeBtn.textContent = isLight ? 'Dark' : 'Light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isLight ? '#f5f5f5' : '#050505');
  }};
  syncTheme();
  if (themeBtn) {{
    themeBtn.addEventListener('click', () => {{
      const nextLight = !document.documentElement.classList.contains('light');
      document.documentElement.classList.toggle('light', nextLight);
      try {{ localStorage.setItem('wt-theme', nextLight ? 'light' : 'dark'); }} catch (e) {{}}
      syncTheme();
    }});
  }}
}})();
{extra_script}
</script>
</body>
</html>
"""


def _render_archive_section(memos_desc):
    regimes = []
    for m in memos_desc:
        reg = (m.get("telemetry") or {}).get("regime") or "Neutral"
        if reg not in regimes:
            regimes.append(reg)

    filter_btns = ['<button type="button" class="memo-filter-btn" data-regime="all" aria-pressed="true">All</button>']
    for reg in regimes:
        filter_btns.append(
            f'<button type="button" class="memo-filter-btn" data-regime="{_esc(reg.lower())}" aria-pressed="false">{_esc(reg)}</button>'
        )

    rows = []
    for m in memos_desc:
        tel = m.get("telemetry") or {}
        reg = tel.get("regime") or "Neutral"
        act = tel.get("action") or "WAIT"
        search_blob = f"{m['date']} {m['title']} {m['subtitle']} {reg} {act} {tel.get('macro_pressure', '')}".lower()
        rows.append(
            f"""      <li class="memo-row" data-regime="{_esc(reg.lower())}" data-search="{_esc(search_blob)}">
        <a href="/onchain/memo/{_esc(m['date'])}/">
          <div class="memo-row-date">
            <time datetime="{_esc(m['date'])}">{_esc(m['date'])}</time>
            <span class="memo-row-issue">Memo #{m.get('issue', 1):03d}</span>
          </div>
          <div>
            <p class="memo-row-title">{_esc(m['title'])}</p>
            <p class="memo-row-sub">{_esc(m['subtitle'])}</p>
          </div>
          <div class="memo-row-right">
            <span class="{_pill_class(reg)}">{_esc(reg)}</span>
            <span>BTC {_esc(_usd(tel.get('btc_price')))} · F&amp;G {_esc(tel.get('fng_value', 'n/a'))} · {_esc(act)}</span>
          </div>
        </a>
      </li>"""
        )

    count_label = f"{len(memos_desc)} daily {'memo' if len(memos_desc) == 1 else 'memos'} archived"
    return f"""  <section class="memo-archive" id="archive" aria-label="Daily memo archive">
    <div class="memo-archive-head">
      <div>
        <p class="memo-sec-num">Historical log</p>
        <h2>Daily Memo Archive</h2>
      </div>
      <p class="memo-byline"><span>{_esc(count_label)} &middot; Updated daily at 10:50 Bangkok</span></p>
    </div>
    <div class="memo-archive-controls">
      <input type="search" id="memo-search" class="memo-search" placeholder="Filter by date, regime, or topic..." aria-label="Filter memos">
      <div class="memo-filters" role="group" aria-label="Filter by regime">
        {"".join(filter_btns)}
      </div>
    </div>
    <ul class="memo-list" id="memo-list">
{chr(10).join(rows)}
    </ul>
    <p class="memo-empty" id="memo-empty" hidden>No archived memos match that filter.</p>
  </section>"""


ARCHIVE_JS = """(function () {
  var input = document.getElementById('memo-search');
  var list = document.getElementById('memo-list');
  var empty = document.getElementById('memo-empty');
  var btns = Array.prototype.slice.call(document.querySelectorAll('.memo-filter-btn'));
  if (!list) return;
  var activeRegime = 'all';
  function apply() {
    var q = (input && input.value ? input.value : '').trim().toLowerCase();
    var items = list.querySelectorAll('.memo-row');
    var shown = 0;
    for (var i = 0; i < items.length; i++) {
      var el = items[i];
      var matchReg = activeRegime === 'all' || el.getAttribute('data-regime') === activeRegime;
      var matchQ = !q || (el.getAttribute('data-search') || '').indexOf(q) >= 0;
      var ok = matchReg && matchQ;
      el.hidden = !ok;
      if (ok) shown++;
    }
    if (empty) empty.hidden = shown > 0;
  }
  if (input) input.addEventListener('input', apply);
  btns.forEach(function (b) {
    b.addEventListener('click', function () {
      activeRegime = b.getAttribute('data-regime') || 'all';
      btns.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      apply();
    });
  });
})();"""


def _load_content_json(path):
    raw = json.load(open(path))
    title = _clean(raw.get("title"))
    subtitle = _clean(raw.get("subtitle"))
    takeaways = [_clean(x) for x in (raw.get("takeaways") or []) if _clean(x)][:5]
    default_keys = ["macro", "cycle", "btc", "positioning", "ecosystem", "s2"]
    sections = []
    for idx, sec in enumerate(raw.get("sections") or []):
        heading = _clean(sec.get("heading"))
        paras = [_clean(p) for p in (sec.get("paragraphs") or []) if _clean(p)]
        skey = _clean(sec.get("key") or (default_keys[idx] if idx < len(default_keys) else f"sec{idx}"))
        if heading and paras:
            sections.append({"key": skey, "heading": heading, "paragraphs": paras})
    if not title or len(sections) < 4:
        raise ValueError("content-json is missing title or sections")
    news = []
    for item in raw.get("news") or []:
        ntxt = _clean(item.get("text"))
        nurl = item.get("url") if isinstance(item.get("url"), str) and item["url"].startswith("https://") else None
        if ntxt and nurl:
            news.append({"text": ntxt, "url": nurl})
    gen = _clean(raw.get("generator") or "antigravity")
    model = _clean(raw.get("model") or "Gemini Pro (Neon)")
    return {
        "title": title,
        "subtitle": subtitle,
        "takeaways": takeaways,
        "sections": sections,
        "news": news[:5],
        "generator": gen,
        "model": model,
        "used_search": bool(raw.get("used_search", bool(news))),
        "written_by": _clean(
            raw.get("written_by")
            or f"Antigravity ({model}), synthesizing live macro, Fed/news search, technicals, and on-chain metrics. AI automation showcase - commentary, not investment advice."
        ),
    }


def main():
    raw_args = list(sys.argv[1:])
    force = "--force" in raw_args
    content_json_path = None
    args = []
    i = 0
    while i < len(raw_args):
        if raw_args[i] == "--force":
            i += 1
        elif raw_args[i] == "--content-json" and i + 1 < len(raw_args):
            content_json_path = raw_args[i + 1]
            i += 2
        else:
            args.append(raw_args[i])
            i += 1

    if len(args) >= 2 and args[0] == "--from-data":
        site_dir = args[1]
        summary, brief_doc = _load_summary_from_data(site_dir)
    elif len(args) >= 3:
        summary_path, brief_path, site_dir = args[0], args[1], args[2]
        summary = json.load(open(summary_path))
        brief_doc = json.load(open(brief_path)) if os.path.exists(brief_path) else {"rows": []}
    else:
        print("Usage: memo.py SUMMARY_JSON BRIEF_JSON SITE_DIR [--content-json FILE] [--force] | memo.py --from-data SITE_DIR [--content-json FILE] [--force]", file=sys.stderr)
        sys.exit(2)

    memos_data_dir = os.path.join(site_dir, "data", "memos")
    memos_html_dir = os.path.join(site_dir, "memo")
    os.makedirs(memos_data_dir, exist_ok=True)
    os.makedirs(memos_html_dir, exist_ok=True)

    now = dt.datetime.now(dt.timezone.utc)
    today = now.astimezone(BKK).date().isoformat()
    today_path = os.path.join(memos_data_dir, f"{today}.json")

    has_gemini_key = bool(os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY"))
    existing_today = json.load(open(today_path)) if os.path.exists(today_path) else None
    should_generate = (
        force
        or content_json_path is not None
        or existing_today is None
        or (existing_today.get("generator") == "rules" and has_gemini_key)
        or not existing_today.get("visuals")
    )

    if should_generate:
        visuals = viz.extract_visuals(summary, site_dir)
        telemetry = _build_telemetry(summary, visuals)
        agent_context = _build_agent_context(today, telemetry, visuals)
        memo_body = None
        if content_json_path:
            memo_body = _load_content_json(content_json_path)
        elif has_gemini_key:
            try:
                memo_body = _gemini_memo(today, summary, brief_doc, visuals)
            except Exception as e:
                print("WARN Gemini memo failed, using rules-based memo:", e, file=sys.stderr)
        if not memo_body:
            memo_body = _rules_memo(today, summary, brief_doc, telemetry, visuals)

        words, mins = _reading_time(memo_body)
        record = {
            "date": today,
            "generated_at_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "title": memo_body["title"],
            "subtitle": memo_body["subtitle"],
            "takeaways": memo_body["takeaways"],
            "sections": memo_body["sections"],
            "news": memo_body["news"],
            "telemetry": telemetry,
            "visuals": visuals,
            "agent_context": agent_context,
            "generator": memo_body["generator"],
            "model": memo_body["model"],
            "used_search": memo_body["used_search"],
            "written_by": memo_body["written_by"],
            "word_count": words,
            "reading_minutes": mins,
        }
        tmp = today_path + ".tmp"
        json.dump(record, open(tmp, "w"), ensure_ascii=False, indent=2)
        os.replace(tmp, today_path)
        print(f"daily_memo: wrote {today}.json ({record['generator']}, {words} words)")
    else:
        print(f"daily_memo: kept existing {today}.json ({existing_today.get('generator')})")

    all_memos = []
    for path in sorted(glob.glob(os.path.join(memos_data_dir, "????-??-??.json"))):
        try:
            doc = json.load(open(path))
            if doc.get("date") and doc.get("title"):
                all_memos.append(doc)
        except Exception as e:
            print(f"WARN unreadable memo {path}: {e}", file=sys.stderr)

    all_memos.sort(key=lambda m: m["date"])
    for idx, m in enumerate(all_memos, 1):
        m["issue"] = idx

    for i, m in enumerate(all_memos):
        prev_m = all_memos[i - 1] if i > 0 else None
        next_m = all_memos[i + 1] if i + 1 < len(all_memos) else None
        day_dir = os.path.join(memos_html_dir, m["date"])
        os.makedirs(day_dir, exist_ok=True)
        article_html = _render_article_html(m, prev_memo=prev_m, next_memo=next_m, show_back_to_archive=True)
        page_title = f"{m['title']} — On-Chain Memo #{m['issue']:03d} | Wutcharin Thatan"
        page_desc = f"{m['subtitle']} AI automation showcase — commentary, not investment advice."
        canonical = f"{SITE_ORIGIN}/onchain/memo/{m['date']}/"
        full_html = _render_shell(page_title, page_desc, canonical, article_html)
        with open(os.path.join(day_dir, "index.html"), "w", encoding="utf-8") as f:
            f.write(full_html)

    memos_desc = list(reversed(all_memos))
    index_rows = []
    for m in memos_desc:
        tel = m.get("telemetry") or {}
        index_rows.append({
            "issue": m["issue"],
            "date": m["date"],
            "url": f"/onchain/memo/{m['date']}/",
            "json_url": f"/onchain/data/memos/{m['date']}.json",
            "title": m["title"],
            "subtitle": m["subtitle"],
            "regime": tel.get("regime"),
            "macro_pressure": tel.get("macro_pressure"),
            "action": tel.get("action"),
            "btc_price": tel.get("btc_price"),
            "fng_value": tel.get("fng_value"),
            "generator": m.get("generator"),
            "model": m.get("model"),
            "reading_minutes": m.get("reading_minutes"),
        })
    idx_tmp = os.path.join(memos_data_dir, "index.json.tmp")
    json.dump({"updated_at_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"), "count": len(index_rows), "memos": index_rows},
              open(idx_tmp, "w"), ensure_ascii=False, indent=2)
    os.replace(idx_tmp, os.path.join(memos_data_dir, "index.json"))

    if memos_desc:
        latest = memos_desc[0]
        prev_of_latest = memos_desc[1] if len(memos_desc) > 1 else None
        hub_body = (
            _render_article_html(latest, prev_memo=prev_of_latest, next_memo=None, show_back_to_archive=False)
            + "\n"
            + _render_archive_section(memos_desc)
        )
        hub_title = "BTC · ETH · SOL Daily Market Memos | Wutcharin Thatan"
        hub_desc = (
            "Daily macro, technical, sentiment, and on-chain market memos generated automatically with Gemini AI and archived by date. "
            "AI automation showcase — commentary, not investment advice."
        )
        hub_html = _render_shell(hub_title, hub_desc, f"{SITE_ORIGIN}/onchain/memo/", hub_body, extra_script=ARCHIVE_JS)
        with open(os.path.join(memos_html_dir, "index.html"), "w", encoding="utf-8") as f:
            f.write(hub_html)
    print(f"daily_memo: built archive ({len(memos_desc)} issues) in {memos_html_dir}")


if __name__ == "__main__":
    main()
