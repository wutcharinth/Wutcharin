#!/usr/bin/env python3
"""Write daily_brief.json (the headline, regime label, per-asset notes, watch list, news).

Usage: python3 brief.py SUMMARY_JSON OUT_JSON

Two modes:
- With ANTHROPIC_API_KEY set: asks Claude (model from BRIEF_MODEL, default claude-sonnet-5-5) to write
  the brief from the summary numbers, with web search for 2-4 news items. Falls back to rules if anything fails.
- Without a key: a rules-based brief built only from the numbers (no news rows).

Output shape: {"rows": [{"date","kind","asset","text","url"}, ...], "meta": [...]}
kinds: headline (1), regime (1), asset (BTC, ETH, SOL), watch (3-4), news (0-4).
Standard library only.
"""
import json, os, sys, datetime as dt, urllib.request

SUMMARY, OUT = sys.argv[1], sys.argv[2]
S = json.load(open(SUMMARY))
BKK = dt.timezone(dt.timedelta(hours=7))
TODAY = dt.datetime.now(BKK).date().isoformat()
K = S.get("kpis", {})
MM, AG = S.get("market_map", {}), S.get("agent_signal", {})
SNAP = {x["asset"]: x for x in S.get("snapshot", [])}
FNG = (S.get("fear_greed_last_8") or [{}])[0]
KEYS = ("date", "kind", "asset", "text", "url")


def k(id_, field="value"):
    v = K.get(id_, {}).get(field)
    return None if v is None else float(v)


def usd(v, d=0):
    if v is None:
        return "n/a"
    a = abs(v)
    if a >= 1e9:
        return f"${v / 1e9:,.1f}B"
    if a >= 1e6:
        return f"${v / 1e6:,.0f}M"
    return f"${v:,.{d}f}"


def sp(v, d=1):
    return "n/a" if v is None else f"{v:+.{d}f}%"


def row(kind, text, asset=None, url=None):
    return {"date": TODAY, "kind": kind, "asset": asset, "text": text.replace("–", "-").replace("—", "-"), "url": url}


def rules_brief():
    rows = []
    regime, flag, action = MM.get("regime", "n/a"), bool(MM.get("recovery_flag")), AG.get("action", "n/a")
    fv, fl = FNG.get("value"), FNG.get("label", "")
    btc = SNAP.get("BTC", {})
    lvr = (S.get("live_price_vs_realized_pct") or {})
    rows.append(row("headline", f"Market map: {regime}, Recovery flag {'ON' if flag else 'off'}. Fear & Greed is {fv} ({fl}) and BTC trades "
                    f"{abs(lvr.get('BTC') or 0):.0f}% {'below' if (lvr.get('BTC') or 0) < 0 else 'above'} the average holder's cost. "
                    f"The published rule says {action}."))
    rows.append(row("regime", f"{regime} · {fl}" if fl else regime))
    # BTC
    sth = k("btc_sth_realized_price")
    t = (f"BTC is at {usd(btc.get('price_usd'))} ({sp(btc.get('chg_24h_pct'))} in 24 hours), {sp(lvr.get('BTC'), 0)} versus the realized price of "
         f"{usd(k('btc_realized_price'))} (what the average coin last moved at).")
    if sth:
        t += f" Recent buyers' average cost is {usd(sth)} (holder-group data runs about a week behind)."
    t += (f" Exchange net flow over 7 days: {k('btc_netflow_7d') or 0:+,.0f} BTC. Funding on OKX averages {sp(k('btc_funding_7d'))} a year"
          f" and implied volatility (DVOL) is {k('btc_dvol') or 0:.0f}.")
    if k("btc_diff_adj_pct") is not None:
        t += f" Hashprice is {usd(k('btc_hashprice'), 2)} per PH a day; the next difficulty change is estimated at {sp(k('btc_diff_adj_pct'))}."
    rows.append(row("asset", t, "BTC"))
    # ETH
    eth = SNAP.get("ETH", {})
    t = (f"ETH is at {usd(eth.get('price_usd'))} ({sp(eth.get('chg_24h_pct'))} in 24 hours), {sp(lvr.get('ETH'), 0)} versus its realized price of "
         f"{usd(k('eth_realized_price'))}. Over the last week about {k('eth_issuance') or 0:,.0f} ETH a day was issued and "
         f"{k('eth_burn') or 0:,.0f} burned; net supply is growing {k('eth_net_inflation_ann_pct') or 0:.2f}% a year. "
         f"Funding on OKX averages {sp(k('eth_funding_7d'))} a year.")
    rows.append(row("asset", t, "ETH"))
    # SOL
    sol = SNAP.get("SOL", {})
    t = (f"SOL is at {usd(sol.get('price_usd'), 2)} ({sp(sol.get('chg_24h_pct'))} in 24 hours). Over 30 days its DEX volume was {usd(k('sol_dex_30d'))} "
         f"({sp(k('sol_dex_30d', 'chg_30d_pct'))} vs the 30 days before) and apps earned {usd(k('sol_app_fees_30d'))} in fees. "
         f"Stablecoins on Solana: {usd(k('sol_stables'))}; DeFi TVL {usd(k('sol_tvl'))}. Funding {sp(k('sol_funding_7d'))} a year.")
    rows.append(row("asset", t, "SOL"))
    # watch list
    if AG.get("buy_trigger_price"):
        rows.append(row("watch", f"Agent BUY trigger: a daily close above {usd(AG['buy_trigger_price'])} (2% over the 200-day average), or the Recovery flag turning on.", "BTC"))
    elif AG.get("sell_trigger_price"):
        rows.append(row("watch", f"Agent SELL trigger: a daily close below {usd(AG['sell_trigger_price'])} (2% under the 200-day average) while the Recovery flag is off.", "BTC"))
    va, fa = MM.get("value_axis"), MM.get("flow_axis")
    if va is not None and fa is not None:
        weak = sorted(((p.rsplit(" ", 1)[0], float(p.rsplit(" ", 1)[1])) for p in (MM.get("flow_inputs") or "").split("; ") if p.strip()), key=lambda x: x[1])[:2]
        rows.append(row("watch", f"Market map: cheap & fearful {va:.0f} (65+ counts as cheap), money coming back {fa:.0f} (needs 50+ for Recovery). "
                        f"Weakest flow inputs: {', '.join(f'{n} {v:.0f}' for n, v in weak)}."))
    alerts = [s["alert_text"] for s in S.get("signals", []) if s.get("alert")]
    if MM.get("alert"):
        alerts.insert(0, MM.get("alert_text"))
    if alerts:
        rows.append(row("watch", "Alerts: " + "; ".join(a for a in alerts if a) + "."))
    rows.append(row("watch", f"Fear & Greed 30-day average is {k('fng_avg_30d') or 0:.0f}; {k('fng_xfear_365') or 0:.0f} of the last 365 days were Extreme Fear."))
    return rows


def claude_brief():
    key = os.environ.get("ANTHROPIC_API_KEY")
    if not key:
        return None
    slim = {x: S.get(x) for x in ("snapshot", "fear_greed_last_8", "live_price_vs_realized_pct", "market_map", "agent_signal", "regime_odds", "signals", "warnings")}
    slim["kpis"] = {i: {f: v for f, v in d.items() if f in ("label", "unit", "value", "chg_7d_pct", "chg_30d_pct", "as_of")} for i, d in K.items()}
    instructions = f"""You write the daily brief for a BTC / ETH / SOL on-chain dashboard. Today is {TODAY} (Bangkok).
Use web search 2-3 times for crypto market news from the last 24-48 hours (Bitcoin, Ethereum, Solana, macro or regulation).
Return ONLY a JSON object {{"rows": [...]}} - no prose, no code fences. Each row has exactly the keys date, kind, asset, text, url.
Rows in order: 1 "headline" (under 55 words; name market_map.regime, whether the Recovery flag is on, and agent_signal.action);
1 "regime" (2-4 words starting with market_map.regime, e.g. "Capitulation · Extreme Fear");
3 "asset" rows with asset BTC, ETH, SOL (2-4 plain sentences each from the numbers);
3-4 "watch" rows (always the agent trigger price - buy_trigger_price when out, sell_trigger_price when in - and how far flow_axis is from 50 and value_axis from 65, plus any alert);
2-4 "news" rows, one paraphrased sentence each, url = an https URL your search returned (never invent URLs).
asset and url are null where they do not apply; date is "{TODAY}".
Rules: every number comes from the data below (rounded) or a cited article; on-chain data runs about a day behind prices and holder-group data about a week;
describe backtests and regime history as past results, never forecasts; neutral tone; no advice beyond reporting what the published rule says; no price predictions;
plain words; ASCII hyphens only.
DATA:
{json.dumps(slim, separators=(",", ":"))}"""
    body = {"model": os.environ.get("BRIEF_MODEL", "claude-sonnet-5-5"), "max_tokens": 4000,
            "tools": [{"type": "web_search_20250305", "name": "web_search", "max_uses": 3}],
            "messages": [{"role": "user", "content": instructions}]}
    req = urllib.request.Request("https://api.anthropic.com/v1/messages", data=json.dumps(body).encode(),
                                 headers={"x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"})
    res = json.load(urllib.request.urlopen(req, timeout=180))
    text = "".join(b.get("text", "") for b in res.get("content", []) if b.get("type") == "text").strip()
    text = text[text.find("{"): text.rfind("}") + 1]
    rows = json.loads(text)["rows"]
    out = []
    for r in rows:
        if r.get("kind") not in ("headline", "regime", "asset", "watch", "news") or not r.get("text"):
            continue
        url = r.get("url") if isinstance(r.get("url"), str) and r["url"].startswith("https://") else None
        if r["kind"] == "news" and not url:
            continue
        out.append({"date": TODAY, "kind": r["kind"], "asset": r.get("asset"), "text": str(r["text"]), "url": url})
    if not any(r["kind"] == "headline" for r in out) or sum(r["kind"] == "asset" for r in out) < 3:
        raise ValueError("brief from Claude is missing rows")
    return out


written_by = "Rules-based summary of this run's numbers (no news search). Commentary, not investment advice."
try:
    rows = claude_brief()
    if rows:
        written_by = "Claude, from this run's refreshed numbers and a news search. Commentary, not investment advice."
except Exception as e:
    print("WARN Claude brief failed, using rules:", e, file=sys.stderr)
    rows = None
rows = rows or rules_brief()
meta = [{"label": "Written by", "value": written_by},
        {"label": "Prices as of", "value": SNAP.get("BTC", {}).get("as_of", "")},
        {"label": "On-chain data through", "value": K.get("btc_mvrv", {}).get("as_of", "")}]
json.dump({"rows": [{x: r.get(x) for x in KEYS} for r in rows], "meta": meta}, open(OUT, "w"), ensure_ascii=False, indent=1)
print(f"daily_brief: {len(rows)} rows ({written_by.split(',')[0]})")
