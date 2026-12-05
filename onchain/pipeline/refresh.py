#!/usr/bin/env python3
"""Daily refresh for the BTC / ETH / SOL on-chain dashboard.

Pulls free public APIs (no keys), writes one JSON file per dataset into OUT_DIR,
each shaped {rows, meta}, and prints a compact summary for the daily brief.

Usage: python3 refresh.py OUT_DIR
Sources: Coin Metrics Community API, DefiLlama, CoinGecko, alternative.me (Fear & Greed),
         mempool.space, Solana mainnet RPC.
"""
import json, os, sys, time, datetime as dt, urllib.request, urllib.parse

OUT = sys.argv[1] if len(sys.argv) > 1 else "out"
os.makedirs(OUT, exist_ok=True)
NOW = dt.datetime.now(dt.timezone.utc)
TODAY = NOW.date().isoformat()
UA = {"User-Agent": "Mozilla/5.0 onchain-dashboard", "Content-Type": "application/json"}
CODE = open(os.path.abspath(__file__)).read()


def get(url, body=None, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=json.dumps(body).encode() if body else None, headers=UA)
            return json.load(urllib.request.urlopen(req, timeout=90))
        except Exception as e:
            if i == tries - 1:
                raise RuntimeError(f"{url}: {e}")
            time.sleep(3 * (i + 1))


def f(x):
    try:
        return None if x is None or x == "" else float(x)
    except (TypeError, ValueError):
        return None


def r(x, n=2):
    return None if x is None else round(x, n)


def day(ts):
    return dt.datetime.fromtimestamp(int(ts), dt.timezone.utc).date().isoformat()


def write(name, rows, inputs):
    meta = ([{"label": "refresh.py", "value": CODE, "type": "code", "lang": "python"}] if os.environ.get("EMBED_CODE", "1") != "0" else []) + [
        {"label": "Inputs", "value": inputs},
        {"label": "Generated (UTC)", "value": NOW.strftime("%Y-%m-%d %H:%M")},
    ]
    with open(os.path.join(OUT, name + ".json"), "w") as fh:
        json.dump({"rows": rows, "meta": meta}, fh, separators=(",", ":"), allow_nan=False)


# ---------- Coin Metrics (BTC, ETH on-chain; SOL price) ----------
CM = "https://community-api.coinmetrics.io/v4/timeseries/asset-metrics"


def cm(assets, metrics, start):
    rows, url = [], CM + "?" + urllib.parse.urlencode({
        "assets": assets, "metrics": metrics, "frequency": "1d",
        "start_time": start, "page_size": 10000, "pretty": "false"})
    while url:
        d = get(url)
        rows += d["data"]
        url = d.get("next_page_url")
    return rows


M = ("AdrActCnt,CapMVRVCur,CapMrktCurUSD,FeeTotNtv,FlowInExNtv,FlowOutExNtv,HashRate,"
     "IssTotNtv,IssTotUSD,PriceUSD,SplyCur,SplyExNtv,TxCnt")
raw = cm("btc,eth", M, "2018-01-01")
sol_px = {x["time"][:10]: f(x.get("PriceUSD")) for x in cm("sol", "PriceUSD,CapMrktEstUSD", "2020-04-10")}
sol_mc = {}


def series(asset):
    out = []
    for x in raw:
        if x["asset"] != asset:
            continue
        g = {k: f(v) for k, v in x.items() if k not in ("asset", "time") and not k.endswith(("status", "status-time"))}
        g["date"] = x["time"][:10]
        out.append(g)
    return out


# ---------- DefiLlama ----------
LL = "https://api.llama.fi"


def ll_chart(url):
    d = get(url)
    pts = d.get("totalDataChart") or []
    return {day(t): f(v) for t, v in pts if day(t) < TODAY}


def ll_tvl(chain):
    return {day(p["date"]): f(p["tvl"]) for p in get(f"{LL}/v2/historicalChainTvl/{chain}") if day(p["date"]) < TODAY}


def ll_stables(chain):
    out = {}
    for p in get(f"https://stablecoins.llama.fi/stablecoincharts/{chain}"):
        d = day(p["date"])
        if d < TODAY:
            out[d] = f((p.get("totalCirculatingUSD") or {}).get("peggedUSD"))
    return out


llama = {}
for c in ("Ethereum", "Solana"):
    llama[c] = {
        "tvl": ll_tvl(c),
        "stables": ll_stables(c),
        "dex": ll_chart(f"{LL}/overview/dexs/{c}?excludeTotalDataChart=false&excludeTotalDataChartBreakdown=true"),
        "app_fees": ll_chart(f"{LL}/overview/fees/{c}?excludeTotalDataChart=false&excludeTotalDataChartBreakdown=true"),
    }
sol_chain_fees = ll_chart(f"{LL}/summary/fees/solana?dataType=dailyFees")
sol_chain_rev = ll_chart(f"{LL}/summary/fees/solana?dataType=dailyRevenue")

# ---------- Build daily tables ----------
btc_all, eth_all = series("btc"), series("eth")


def mvrv_block(g):
    p, m = g.get("PriceUSD"), g.get("CapMVRVCur")
    return p, m, (p / m if p and m else None)


btc_rows = []
for g in btc_all:
    p, m, rp = mvrv_block(g)
    hr = g.get("HashRate")  # TH/s
    rev = (g.get("IssTotUSD") or 0) + (g.get("FeeTotNtv") or 0) * (p or 0) if p else None
    sup, ex = g.get("SplyCur"), g.get("SplyExNtv")
    btc_rows.append({
        "date": g["date"], "price": r(p), "mvrv": r(m, 4), "realized_price": r(rp),
        "active_addr": g.get("AdrActCnt"), "tx_count": g.get("TxCnt"),
        "fees_usd": r((g.get("FeeTotNtv") or 0) * p, 0) if p else None,
        "hashrate_ehs": r(hr / 1e6, 1) if hr else None,
        "miner_rev_usd": r(rev, 0),
        "hashprice_usd_ph": r(rev / (hr / 1e3), 2) if rev and hr else None,
        "exch_supply": r(ex, 0), "exch_supply_pct": r(ex / sup * 100, 3) if ex and sup else None,
        "exch_netflow": r((g.get("FlowInExNtv") or 0) - (g.get("FlowOutExNtv") or 0), 1) if g.get("FlowInExNtv") is not None else None,
        "supply": r(sup, 0)})

eth_rows, prev_sup = [], None
L = llama["Ethereum"]
for g in eth_all:
    p, m, rp = mvrv_block(g)
    sup, ex, iss = g.get("SplyCur"), g.get("SplyExNtv"), g.get("IssTotNtv")
    dsup = sup - prev_sup if sup and prev_sup else None
    prev_sup = sup
    burn = iss - dsup if iss is not None and dsup is not None else None
    d = g["date"]
    eth_rows.append({
        "date": d, "price": r(p), "mvrv": r(m, 4), "realized_price": r(rp),
        "active_addr": g.get("AdrActCnt"), "tx_count": g.get("TxCnt"),
        "fees_eth": r(g.get("FeeTotNtv"), 2), "fees_usd": r((g.get("FeeTotNtv") or 0) * p, 0) if p else None,
        "supply": r(sup, 0), "issuance_eth": r(iss, 1), "burn_eth": r(burn, 1), "net_issuance_eth": r(dsup, 1),
        "exch_supply": r(ex, 0), "exch_supply_pct": r(ex / sup * 100, 3) if ex and sup else None,
        "exch_netflow": r((g.get("FlowInExNtv") or 0) - (g.get("FlowOutExNtv") or 0), 1) if g.get("FlowInExNtv") is not None else None,
        "tvl_usd": r(L["tvl"].get(d), 0), "dex_vol_usd": r(L["dex"].get(d), 0),
        "stables_usd": r(L["stables"].get(d), 0), "app_fees_usd": r(L["app_fees"].get(d), 0)})

S = llama["Solana"]
sol_dates = sorted(set(sol_px) | set(S["tvl"]) | set(S["dex"]))
sol_rows = [{
    "date": d, "price": r(sol_px.get(d), 3), "tvl_usd": r(S["tvl"].get(d), 0), "dex_vol_usd": r(S["dex"].get(d), 0),
    "stables_usd": r(S["stables"].get(d), 0), "chain_fees_usd": r(sol_chain_fees.get(d), 0),
    "chain_rev_usd": r(sol_chain_rev.get(d), 0), "app_fees_usd": r(S["app_fees"].get(d), 0)}
    for d in sol_dates if d >= "2020-04-10"]

# ---------- Point-in-time network stats ----------
SOL_RPC = "https://api.mainnet-beta.solana.com"


def rpc(method, params=None):
    return get(SOL_RPC, {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or []})["result"]


net = {}
try:
    sup = rpc("getSupply", [{"excludeNonCirculatingAccountsList": True}])["value"]
    va = rpc("getVoteAccounts")
    stake = sum(int(v["activatedStake"]) for v in va["current"] + va["delinquent"]) / 1e9
    perf = rpc("getRecentPerformanceSamples", [30])
    tps = sum(p["numNonVoteTransactions"] for p in perf) / sum(p["samplePeriodSecs"] for p in perf)
    net.update({
        "sol_total_supply": sup["total"] / 1e9, "sol_circ_supply": sup["circulating"] / 1e9,
        "sol_staked": stake, "sol_staked_pct": stake / (sup["total"] / 1e9) * 100,
        "sol_validators": len(va["current"]), "sol_tps_nonvote": tps,
        "sol_inflation_pct": rpc("getInflationRate")["total"] * 100})
except Exception as e:
    print("WARN solana rpc:", e, file=sys.stderr)
try:
    net["btc_fee_fast"] = get("https://mempool.space/api/v1/fees/recommended")["fastestFee"]
    net["btc_diff_adj_pct"] = get("https://mempool.space/api/v1/difficulty-adjustment")["difficultyChange"]
except Exception as e:
    print("WARN mempool:", e, file=sys.stderr)

# ---------- KPIs (latest value + comparisons) ----------
kpis = []


def vals(rows, key):
    return [(x["date"], x[key]) for x in rows if x.get(key) is not None]


def add(id_, asset, label, unit, rows, key, how="last", src="Coin Metrics"):
    v = vals(rows, key)
    if not v:
        return
    ds, xs = [d for d, _ in v], [x for _, x in v]
    n = {"last": 1, "avg7": 7, "sum7": 7, "sum30": 30}[how]
    agg = (lambda a: a[-1]) if how == "last" else (lambda a: sum(a[-n:]) / n) if how == "avg7" else (lambda a: sum(a[-n:]))

    def at(back):
        return agg(xs[:len(xs) - back]) if len(xs) - back >= n else None
    cur = agg(xs)
    p7, p30 = (at(7), at(30)) if how != "sum30" else (None, at(30))
    pct = lambda a, b: r((a / b - 1) * 100, 2) if a is not None and b not in (None, 0) else None
    kpis.append({"id": id_, "asset": asset, "label": label, "unit": unit, "value": r(cur, 4),
                 "prev_7d": r(p7, 4), "prev_30d": r(p30, 4), "chg_7d_pct": pct(cur, p7), "chg_30d_pct": pct(cur, p30),
                 "as_of": ds[-1], "window": how, "source": src, "ref_date": None})


def point(id_, asset, label, unit, value, src, as_of=None, ref=None):
    if value is not None:
        kpis.append({"id": id_, "asset": asset, "label": label, "unit": unit, "value": r(value, 4), "prev_7d": None,
                     "prev_30d": None, "chg_7d_pct": None, "chg_30d_pct": None, "as_of": as_of or TODAY, "window": "now", "source": src, "ref_date": ref})


for a, rows in (("BTC", btc_rows), ("ETH", eth_rows)):
    k = a.lower()
    add(f"{k}_mvrv", a, "MVRV ratio", "x", rows, "mvrv")
    add(f"{k}_realized_price", a, "Realized price", "USD", rows, "realized_price")
    add(f"{k}_close", a, "Daily close", "USD", rows, "price")
    last = [x for x in rows if x.get("mvrv")][-1]
    hist = [x["mvrv"] for x in rows if x.get("mvrv")]
    point(f"{k}_vs_realized_pct", a, "Price vs realized price", "%", (last["price"] / last["realized_price"] - 1) * 100, "Coin Metrics (derived)")
    point(f"{k}_mvrv_pctile", a, "Share of days since 2018 with a lower MVRV", "%", sum(1 for h in hist if h < last["mvrv"]) / len(hist) * 100, "Coin Metrics (derived)")
    kpis[-1]["as_of"] = kpis[-2]["as_of"] = last["date"]
    # cycle reference points (MVRV extremes) from full history since 2018
    full = [(x["date"], x["mvrv"]) for x in rows if x.get("mvrv")]
    for tag, lo, hi, fn, lab in (("low_2018", "2018-01-01", "2019-12-31", min, "MVRV low, 2018-19 bear"),
                                 ("low_2020", "2020-01-01", "2020-12-31", min, "MVRV low, March 2020 crash"),
                                 ("high_2021", "2021-01-01", "2021-12-31", max, "MVRV high, 2021 bull"),
                                 ("low_2022", "2022-01-01", "2023-12-31", min, "MVRV low, 2022 bear"),
                                 ("high_2024", "2024-01-01", "2099-12-31", max, "MVRV high, 2024-25 cycle")):
        w = [t for t in full if lo <= t[0] <= hi]
        if w:
            d, v = fn(w, key=lambda t: t[1])
            point(f"{k}_mvrv_{tag}", a, lab, "x", v, "Coin Metrics (derived)", as_of=last["date"], ref=d)
    # streak below MVRV 1 (price under realized price)
    streak, i = 0, len(full) - 1
    while i >= 0 and full[i][1] < 1:
        streak, i = streak + 1, i - 1
    point(f"{k}_under1_streak_days", a, "Days in a row with price below realized price", "days", streak,
          "Coin Metrics (derived)", as_of=last["date"], ref=full[i + 1][0] if streak else None)
    prev = next((d for d, v in reversed(full[:i + 1]) if v < 1), None)
    if prev:
        gap = (dt.date.fromisoformat(last["date"]) - dt.date.fromisoformat(prev)).days
        point(f"{k}_prev_under1", a, "Days since price was last below realized price (before this streak)", "days", gap,
              "Coin Metrics (derived)", as_of=last["date"], ref=prev)
    add(f"{k}_active_addr", a, "Active addresses (7d avg)", "addresses", rows, "active_addr", "avg7")
    add(f"{k}_tx", a, "Transactions (7d avg)", "tx/day", rows, "tx_count", "avg7")
    add(f"{k}_fees_usd", a, "Fees paid (7d avg)", "USD/day", rows, "fees_usd", "avg7")
    add(f"{k}_exch_supply", a, "Supply on exchanges", a, rows, "exch_supply")
    add(f"{k}_exch_supply_pct", a, "Supply on exchanges", "% of supply", rows, "exch_supply_pct")
    add(f"{k}_netflow_7d", a, "Exchange net flow (7d)", a, rows, "exch_netflow", "sum7")
    add(f"{k}_netflow_30d", a, "Exchange net flow (30d)", a, rows, "exch_netflow", "sum30")
add("btc_hashrate", "BTC", "Hash rate (7d avg)", "EH/s", btc_rows, "hashrate_ehs", "avg7")
hr7 = [(btc_rows[j]["date"], sum(x["hashrate_ehs"] or 0 for x in btc_rows[j - 6:j + 1]) / 7) for j in range(6, len(btc_rows))]
d_, v_ = max(hr7, key=lambda t: t[1])
point("btc_hashrate_ath", "BTC", "Record hash rate (7d avg)", "EH/s", v_, "Coin Metrics (derived)", as_of=btc_rows[-1]["date"], ref=d_)
add("btc_fees_30d", "BTC", "Network fees (30d)", "USD", btc_rows, "fees_usd", "sum30")
add("btc_hashprice", "BTC", "Hashprice (7d avg)", "USD/PH/day", btc_rows, "hashprice_usd_ph", "avg7")
add("btc_miner_rev", "BTC", "Miner revenue (7d avg)", "USD/day", btc_rows, "miner_rev_usd", "avg7")
add("eth_burn", "ETH", "ETH burned (7d avg)", "ETH/day", eth_rows, "burn_eth", "avg7")
add("eth_issuance", "ETH", "ETH issued (7d avg)", "ETH/day", eth_rows, "issuance_eth", "avg7")
add("eth_net_issuance_30d", "ETH", "Net new ETH (30d)", "ETH", eth_rows, "net_issuance_eth", "sum30")
add("eth_supply", "ETH", "ETH supply", "ETH", eth_rows, "supply")
merge = next(x["supply"] for x in eth_rows if x["date"] == "2022-09-15")
low = min((x for x in eth_rows if x["date"] >= "2022-09-15" and x.get("supply")), key=lambda x: x["supply"])
point("eth_supply_low", "ETH", "Lowest ETH supply since the Merge", "ETH", low["supply"], "Coin Metrics (derived)", as_of=eth_rows[-1]["date"], ref=low["date"])
point("eth_supply_since_merge_pct", "ETH", "Supply change since the Merge", "%", (eth_rows[-1]["supply"] / merge - 1) * 100, "Coin Metrics (derived)", as_of=eth_rows[-1]["date"], ref="2022-09-15")
n30 = sum(x["net_issuance_eth"] or 0 for x in eth_rows[-30:])
point("eth_net_inflation_ann_pct", "ETH", "Net supply inflation (30d, annualised)", "%", n30 * 365 / 30 / eth_rows[-1]["supply"] * 100, "Coin Metrics (derived)", as_of=eth_rows[-1]["date"])
for a, rows, src in (("ETH", eth_rows, "DefiLlama"), ("SOL", sol_rows, "DefiLlama")):
    k = a.lower()
    add(f"{k}_tvl", a, "DeFi TVL", "USD", rows, "tvl_usd", src=src)
    add(f"{k}_stables", a, "Stablecoins on chain", "USD", rows, "stables_usd", src=src)
    add(f"{k}_dex_30d", a, "DEX volume (30d)", "USD", rows, "dex_vol_usd", "sum30", src=src)
    add(f"{k}_app_fees_30d", a, "App fees (30d)", "USD", rows, "app_fees_usd", "sum30", src=src)
add("sol_chain_fees_30d", "SOL", "Network fees (30d)", "USD", sol_rows, "chain_fees_usd", "sum30", src="DefiLlama")
add("sol_chain_rev_30d", "SOL", "Network revenue (30d)", "USD", sol_rows, "chain_rev_usd", "sum30", src="DefiLlama")
add("eth_fees_30d", "ETH", "Network fees (30d)", "USD", eth_rows, "fees_usd", "sum30")
for id_, a, label, unit in (("sol_staked_pct", "SOL", "Share of SOL staked", "%"), ("sol_staked", "SOL", "SOL staked", "SOL"),
                            ("sol_validators", "SOL", "Active validators", "validators"), ("sol_tps_nonvote", "SOL", "Non-vote TPS (last ~30 min)", "tx/s"),
                            ("sol_inflation_pct", "SOL", "Current inflation rate", "%"), ("sol_circ_supply", "SOL", "Circulating supply", "SOL")):
    point(id_, a, label, unit, net.get(id_), "Solana RPC")
point("btc_fee_fast", "BTC", "Next-block fee", "sat/vB", net.get("btc_fee_fast"), "mempool.space")
point("btc_diff_adj_pct", "BTC", "Next difficulty adjustment (estimate)", "%", net.get("btc_diff_adj_pct"), "mempool.space")

# ---------- Market snapshot (CoinGecko) ----------
mk = get("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=bitcoin,ethereum,solana"
         "&price_change_percentage=24h,7d,30d,1y")
gl = get("https://api.coingecko.com/api/v3/global")["data"]
sym = {"bitcoin": "BTC", "ethereum": "ETH", "solana": "SOL"}
snap = []
for x in sorted(mk, key=lambda x: list(sym).index(x["id"])):
    s = sym[x["id"]]
    snap.append({"asset": s, "price_usd": x["current_price"], "chg_24h_pct": r(x.get("price_change_percentage_24h_in_currency"), 2),
                 "chg_7d_pct": r(x.get("price_change_percentage_7d_in_currency"), 2), "chg_30d_pct": r(x.get("price_change_percentage_30d_in_currency"), 2),
                 "chg_1y_pct": r(x.get("price_change_percentage_1y_in_currency"), 2), "mcap_usd": x["market_cap"],
                 "volume_24h_usd": x["total_volume"], "ath_usd": x["ath"], "ath_date": x["ath_date"][:10],
                 "from_ath_pct": r(x["ath_change_percentage"], 2), "dominance_pct": r(gl["market_cap_percentage"].get(s.lower()), 2),
                 "as_of": x["last_updated"][:16].replace("T", " ") + " UTC"})
snap.append({"asset": "Total crypto market", "price_usd": None, "chg_24h_pct": r(gl.get("market_cap_change_percentage_24h_usd"), 2),
             "chg_7d_pct": None, "chg_30d_pct": None, "chg_1y_pct": None, "mcap_usd": r(gl["total_market_cap"]["usd"], 0),
             "volume_24h_usd": r(gl["total_volume"]["usd"], 0), "ath_usd": None, "ath_date": None, "from_ath_pct": None,
             "dominance_pct": 100.0, "as_of": NOW.strftime("%Y-%m-%d %H:%M UTC")})

# ---------- Fear & Greed (alternative.me), newest first ----------
fng = [{"date": day(x["timestamp"]), "value": int(x["value"]), "label": x["value_classification"]}
       for x in get("https://api.alternative.me/fng/?limit=0&format=json")["data"]]

point("fng_avg_30d", "Market", "Fear & Greed, 30-day average", "index", sum(x["value"] for x in fng[:30]) / 30, "alternative.me (derived)", as_of=fng[0]["date"])
point("fng_xfear_365", "Market", "Days in Extreme Fear (index under 25), last 365 days", "days", sum(1 for x in fng[:365] if x["value"] < 25), "alternative.me (derived)", as_of=fng[0]["date"])
point("fng_prev_low", "Market", "Previous reading at or below today's", "index", next((x["value"] for x in fng[1:] if x["value"] <= fng[0]["value"]), None), "alternative.me (derived)", as_of=fng[0]["date"], ref=next((x["date"] for x in fng[1:] if x["value"] <= fng[0]["value"]), None))


# ================= v2: positioning, holder groups, macro, liquidity, scorecard =================
warn = []


def ms_day(ts):
    return day(int(ts) // 1000)


def series_of(rows, key):
    return {x["date"]: x[key] for x in rows if x.get(key) is not None}


def at_or_before(sr, d, tol=5):
    """value at date d, or the latest value up to `tol` days earlier (weekends, lags)"""
    base = dt.date.fromisoformat(d)
    for k in range(tol + 1):
        v = sr.get((base - dt.timedelta(days=k)).isoformat())
        if v is not None:
            return v
    return None


def ago(sr, d, days, tol=5):
    return at_or_before(sr, (dt.date.fromisoformat(d) - dt.timedelta(days=days)).isoformat(), tol)


def window(sr, d, n):
    base = dt.date.fromisoformat(d)
    xs = [sr.get((base - dt.timedelta(days=k)).isoformat()) for k in range(n)]
    return [x for x in xs if x is not None]


def pctrank(sr, d, lookback):
    """share of the previous `lookback` days with a lower value than day d (no look-ahead)"""
    v = sr.get(d)
    hist = window(sr, d, lookback)[1:]
    if v is None or len(hist) < 60:
        return None
    return sum(1 for h in hist if h < v) / len(hist) * 100


# ---------- Positioning: OKX perpetual futures, Hyperliquid, Deribit options ----------
OKX = "https://www.okx.com/api/v5"


def okx(path):
    d = get(OKX + path)
    if str(d.get("code")) != "0":
        raise RuntimeError(f"OKX {path}: {d.get('msg')}")
    return d["data"]


deriv = {}


def drow(d, a):
    return deriv.setdefault((d, a), {"date": d, "asset": a, "funding_apr_pct": None, "oi_usd": None,
                                     "perp_vol_usd": None, "long_short_ratio": None, "dvol": None})


now_ms = NOW.timestamp() * 1000
for a in ("BTC", "ETH", "SOL"):
    try:
        rates, after = [], ""
        for _ in range(7):  # ~7 x 33 days of 8-hourly funding
            page = okx(f"/public/funding-rate-history?instId={a}-USDT-SWAP&limit=100" + (f"&after={after}" if after else ""))
            if not page:
                break
            rates += page
            after = page[-1]["fundingTime"]
            time.sleep(0.3)
        byday = {}
        for x in rates:
            byday.setdefault(ms_day(x["fundingTime"]), []).append(float(x.get("realizedRate") or x["fundingRate"]))
        for d in sorted(byday)[1:]:  # first day may be partial
            if d < TODAY:
                drow(d, a)["funding_apr_pct"] = r(sum(byday[d]) * 365 * 100, 2)
        for ts, oi, vol in okx(f"/rubik/stat/contracts/open-interest-volume?ccy={a}&period=1D"):
            row = drow(ms_day(ts), a)
            row["oi_usd"] = r(float(oi), 0)
            if int(ts) + 864e5 <= now_ms:
                row["perp_vol_usd"] = r(float(vol), 0)
        for ts, ratio in okx(f"/rubik/stat/contracts/long-short-account-ratio?ccy={a}&period=1D"):
            drow(ms_day(ts), a)["long_short_ratio"] = r(float(ratio), 3)
    except Exception as e:
        warn.append(f"okx {a}: {e}")
for a in ("BTC", "ETH"):
    try:
        end, pts = int(now_ms), []
        for _ in range(3):
            res = get(f"https://www.deribit.com/api/v2/public/get_volatility_index_data?currency={a}&resolution=1D"
                      f"&start_timestamp=1609459200000&end_timestamp={end}")["result"]
            pts += res["data"]
            end = res.get("continuation")
            if not end:
                break
        for ts, o, h, l, c in pts:
            drow(ms_day(ts), a)["dvol"] = r(c, 2)
        bs = get(f"https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency={a}&kind=option")["result"]
        put = [x for x in bs if x["instrument_name"].endswith("-P")]
        call = [x for x in bs if x["instrument_name"].endswith("-C")]
        net[f"{a.lower()}_put_call_oi"] = sum(x["open_interest"] for x in put) / sum(x["open_interest"] for x in call)
        cv = sum(x.get("volume") or 0 for x in call)
        if cv:
            net[f"{a.lower()}_put_call_vol"] = sum(x.get("volume") or 0 for x in put) / cv
    except Exception as e:
        warn.append(f"deribit {a}: {e}")
try:
    meta_, ctx = get("https://api.hyperliquid.xyz/info", {"type": "metaAndAssetCtxs"})
    for u, x in zip(meta_["universe"], ctx):
        if u["name"] in ("BTC", "ETH", "SOL"):
            k = u["name"].lower()
            net[f"{k}_hl_funding_apr"] = float(x["funding"]) * 24 * 365 * 100
            net[f"{k}_hl_oi_usd"] = float(x["openInterest"]) * float(x["markPx"])
except Exception as e:
    warn.append(f"hyperliquid: {e}")
deriv_rows = sorted(deriv.values(), key=lambda x: (x["date"], x["asset"]))

# ---------- Bitcoin holder groups (bitcoin-data.com, free tier: ~10 calls/hour) ----------
BD = "https://bitcoin-data.com/v1/"
coh, coh_ok = {}, True
for ep, key, col_ in (("sth-realized-price", "sthRealizedPrice", "sth_realized_price"), ("lth-realized-price", "lthRealizedPrice", "lth_realized_price"),
                      ("sth-mvrv", "sthMvrv", "sth_mvrv"), ("lth-mvrv", "lthMvrv", "lth_mvrv"), ("sopr", "sopr", "sopr"), ("nupl", "nupl", "nupl")):
    try:
        cache = os.environ.get("BD_CACHE")
        data_ = json.load(open(os.path.join(cache, ep + ".json"))) if cache else get(BD + ep, tries=2)
        for x in data_:
            coh.setdefault(x["d"], {"date": x["d"]})[col_] = r(f(x[key]), 2 if "price" in col_ else 4)
    except Exception as e:
        coh_ok = False
        warn.append(f"bitcoin-data {ep}: {e}")
btc_px = series_of(btc_rows, "price")
btc_rp = series_of(btc_rows, "realized_price")
coh_rows = []
for d in sorted(coh):
    x = coh[d]
    coh_rows.append({"date": d, "price": btc_px.get(d), "realized_price": btc_rp.get(d), "sth_realized_price": x.get("sth_realized_price"),
                     "lth_realized_price": x.get("lth_realized_price"), "sth_mvrv": x.get("sth_mvrv"), "lth_mvrv": x.get("lth_mvrv"),
                     "sopr": x.get("sopr"), "nupl": x.get("nupl")})

# ---------- Macro (Yahoo Finance) and liquidity (stablecoins, Coinbase premium) ----------
macro = {}
YH = "https://query1.finance.yahoo.com/v8/finance/chart/"
for sym_, col_ in (("^TNX", "us10y"), ("DX-Y.NYB", "dxy"), ("^IXIC", "nasdaq"), ("^GSPC", "sp500"), ("GC=F", "gold"),
                   ("IBIT", "ibit_close"), ("MSTR", "mstr_close")):
    try:
        res = get(YH + urllib.parse.quote(sym_) + "?range=5y&interval=1d")["chart"]["result"][0]
        q = res["indicators"]["quote"][0]
        for i, ts in enumerate(res["timestamp"]):
            c = q["close"][i]
            if c is None:
                continue
            row = macro.setdefault(day(ts), {})
            row[col_] = r(c, 3)
            if col_ == "ibit_close" and (q.get("volume") or [None])[i]:
                row["ibit_dollar_vol"] = r(c * q["volume"][i], 0)
    except Exception as e:
        warn.append(f"yahoo {sym_}: {e}")
try:
    for p in get("https://stablecoins.llama.fi/stablecoincharts/all"):
        d = day(p["date"])
        if d < TODAY:
            macro.setdefault(d, {})["stables_total_usd"] = r(f((p.get("totalCirculatingUSD") or {}).get("peggedUSD")), 0)
except Exception as e:
    warn.append(f"stablecoins: {e}")
try:
    cb = {day(x[0]): x[4] for x in get("https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400")}
    ok, after = {}, ""
    for _ in range(4):
        page = okx("/market/history-candles?instId=BTC-USDT&bar=1Dutc&limit=100" + (f"&after={after}" if after else ""))
        if not page:
            break
        for x in page:
            if x[8] == "1":
                ok[ms_day(x[0])] = float(x[4])
        after = page[-1][0]
        time.sleep(0.3)
    for d, c in cb.items():
        if d < TODAY and ok.get(d):
            macro.setdefault(d, {})["coinbase_premium_pct"] = r((c / ok[d] - 1) * 100, 4)
except Exception as e:
    warn.append(f"coinbase premium: {e}")
MCOLS = ("us10y", "dxy", "nasdaq", "sp500", "gold", "ibit_close", "ibit_dollar_vol", "mstr_close", "stables_total_usd", "coinbase_premium_pct")
macro_rows = [dict({"date": d, "btc_price": btc_px.get(d)}, **{c: macro[d].get(c) for c in MCOLS}) for d in sorted(macro) if d >= "2021-01-01"]

# ---------- KPIs for the new groups ----------
def drows(a):
    return [x for x in deriv_rows if x["asset"] == a]


for a in ("BTC", "ETH", "SOL"):
    k = a.lower()
    add(f"{k}_funding_7d", a, "Funding rate, OKX (7d avg, annualised)", "%", drows(a), "funding_apr_pct", "avg7", src="OKX")
    add(f"{k}_oi", a, "Open interest, OKX perpetuals", "USD", drows(a), "oi_usd", src="OKX")
    add(f"{k}_ls_ratio", a, "Long/short account ratio, OKX", "ratio", drows(a), "long_short_ratio", src="OKX")
    point(f"{k}_hl_funding", a, "Funding rate, Hyperliquid (now, annualised)", "%", net.get(f"{k}_hl_funding_apr"), "Hyperliquid")
    point(f"{k}_hl_oi", a, "Open interest, Hyperliquid", "USD", net.get(f"{k}_hl_oi_usd"), "Hyperliquid")
for a in ("BTC", "ETH"):
    k = a.lower()
    add(f"{k}_dvol", a, "Implied volatility (Deribit DVOL)", "%", drows(a), "dvol", src="Deribit")
    point(f"{k}_put_call_oi", a, "Put/call ratio, open interest", "ratio", net.get(f"{k}_put_call_oi"), "Deribit")
    point(f"{k}_put_call_vol", a, "Put/call ratio, 24h volume", "ratio", net.get(f"{k}_put_call_vol"), "Deribit")
if coh_rows:
    for c, lab, unit in (("sth_realized_price", "Short-term holder cost basis", "USD"), ("lth_realized_price", "Long-term holder cost basis", "USD"),
                         ("sth_mvrv", "Short-term holder MVRV", "x"), ("lth_mvrv", "Long-term holder MVRV", "x"),
                         ("sopr", "SOPR (daily)", "ratio"), ("nupl", "NUPL", "ratio")):
        add(f"btc_{c}", "BTC", lab, unit, coh_rows, c, src="bitcoin-data.com")
    add("btc_sopr_7d", "BTC", "SOPR (7d avg)", "ratio", coh_rows, "sopr", "avg7", src="bitcoin-data.com")
mser = {c: {x["date"]: x[c] for x in macro_rows if x.get(c) is not None} for c in MCOLS}


def macro_point(id_, label, unit, c, how="pct", src="Yahoo Finance"):
    sr = mser[c]
    if not sr:
        return
    d = max(sr)
    v, p30, p7 = sr[d], ago(sr, d, 30), ago(sr, d, 7)
    chg = (lambda b: r(v - b, 3)) if how == "pts" else (lambda b: r((v / b - 1) * 100, 2))
    kpis.append({"id": id_, "asset": "Macro", "label": label, "unit": unit, "value": r(v, 4), "prev_7d": p7, "prev_30d": p30,
                 "chg_7d_pct": chg(p7) if p7 else None, "chg_30d_pct": chg(p30) if p30 else None, "as_of": d,
                 "window": "last" if how == "pct" else "last (changes in points)", "source": src, "ref_date": None})


macro_point("us10y", "US 10-year Treasury yield", "%", "us10y", "pts")
macro_point("dxy", "US dollar index (DXY)", "index", "dxy")
macro_point("nasdaq", "Nasdaq Composite", "index", "nasdaq")
macro_point("sp500", "S&P 500", "index", "sp500")
macro_point("gold", "Gold futures", "USD/oz", "gold")
macro_point("ibit", "BlackRock iShares Bitcoin Trust (IBIT)", "USD", "ibit_close")
macro_point("ibit_dollar_vol", "IBIT dollar volume (last session)", "USD", "ibit_dollar_vol")
macro_point("mstr", "Strategy (MSTR)", "USD", "mstr_close")
macro_point("stables_total", "Stablecoins, all chains", "USD", "stables_total_usd", src="DefiLlama")
if mser["coinbase_premium_pct"]:
    sr = mser["coinbase_premium_pct"]
    d = max(sr)
    w7 = window(sr, d, 7)
    point("coinbase_premium_7d", "BTC", "Coinbase premium (7d avg)", "%", sum(w7) / len(w7), "Coinbase + OKX (derived)", as_of=d)
    point("coinbase_premium", "BTC", "Coinbase premium (last day)", "%", sr[d], "Coinbase + OKX (derived)", as_of=d)

# ---------- Signal scorecard: fixed, published rules; lean +2 (supportive) .. -2 (stretched) ----------
def band(v, cuts):
    """cuts: list of (upper_bound_exclusive, lean, reading); last item catches the rest"""
    for ub, lean, txt in cuts:
        if ub is None or v < ub:
            return lean, txt


S = {
    "btc_mvrv": series_of(btc_rows, "mvrv"), "eth_mvrv": series_of(eth_rows, "mvrv"),
    "sth_mvrv": series_of(coh_rows, "sth_mvrv"), "sopr": series_of(coh_rows, "sopr"),
    "fng": {x["date"]: x["value"] for x in fng},
    "funding": series_of(drows("BTC"), "funding_apr_pct"), "oi": series_of(drows("BTC"), "oi_usd"),
    "ls": series_of(drows("BTC"), "long_short_ratio"), "dvol": series_of(drows("BTC"), "dvol"),
    "flow": series_of(btc_rows, "exch_netflow"), "prem": mser["coinbase_premium_pct"], "stables": mser["stables_total_usd"],
    "us10y": mser["us10y"], "dxy": mser["dxy"],
}


def avg_n(sr, d, n, need):
    w = window(sr, d, n)
    return sum(w) / len(w) if len(w) >= need else None


def sum_n(sr, d, n):
    w = window(sr, d, n)
    return sum(w) if len(w) == n else None


def chg_pct(sr, d, days):
    v, b = at_or_before(sr, d, 4), ago(sr, d, days)
    return (v / b - 1) * 100 if v is not None and b else None


SIGNALS = [
    # id, group, asset, label, fmt, value(d), rule text, cuts, alert(v)
    ("btc_mvrv", "Valuation", "BTC", "BTC MVRV (price vs average cost basis)", "x", lambda d: at_or_before(S["btc_mvrv"], d, 1),
     "Under 0.8 deep value, under 1 below cost basis, 1-2.4 fair, 2.4-3.2 expensive, over 3.2 overheated",
     [(0.8, 2, "Deep value"), (1, 1, "Below cost basis"), (2.4, 0, "Fair"), (3.2, -1, "Expensive"), (None, -2, "Overheated")],
     lambda v: v < 0.9 or v > 3.2),
    ("eth_mvrv", "Valuation", "ETH", "ETH MVRV", "x", lambda d: at_or_before(S["eth_mvrv"], d, 1),
     "Under 0.7 deep value, under 1 below cost basis, 1-1.8 fair, 1.8-2.2 expensive, over 2.2 overheated",
     [(0.7, 2, "Deep value"), (1, 1, "Below cost basis"), (1.8, 0, "Fair"), (2.2, -1, "Expensive"), (None, -2, "Overheated")],
     lambda v: v < 0.7 or v > 2.2),
    ("btc_sth_mvrv", "Valuation", "BTC", "Short-term holder MVRV (recent buyers)", "x", lambda d: at_or_before(S["sth_mvrv"], d, 10),
     "Under 0.8 recent buyers deep under water, under 1 under water, 1-1.3 normal, 1.3-1.5 rich, over 1.5 froth",
     [(0.8, 2, "Recent buyers deep under water"), (1, 1, "Recent buyers under water"), (1.3, 0, "Normal"), (1.5, -1, "Rich"), (None, -2, "Froth")],
     lambda v: v < 0.75),
    ("btc_sopr_7d", "Flows", "BTC", "SOPR, 7-day average (coins sold at profit or loss)", "dec3", lambda d: avg_n(S["sopr"], d, 7, 5) if at_or_before(S["sopr"], d, 10) is not None else None,
     "Under 0.97 selling at a loss (capitulation), 0.97-1.05 normal, over 1.05 heavy profit taking",
     [(0.97, 1, "Selling at a loss"), (1.05, 0, "Normal"), (None, -1, "Heavy profit taking")], lambda v: False),
    ("fng", "Sentiment", "Market", "Fear & Greed Index", "int", lambda d: S["fng"].get(d),
     "10 or under extreme panic, under 25 extreme fear, 25-74 normal, 75-89 greed, 90+ euphoria",
     [(11, 2, "Extreme panic"), (25, 1, "Extreme fear"), (75, 0, "Normal"), (90, -1, "Greed"), (None, -2, "Euphoria")],
     lambda v: v <= 10 or v >= 90),
    ("btc_funding_7d", "Positioning", "BTC", "BTC funding rate, OKX (7d avg, annualised)", "spct", lambda d: avg_n(S["funding"], d, 7, 5),
     "Under -10% shorts crowded, under 0% shorts paying, 0-15% normal, 15-30% longs crowded, over 30% overheated",
     [(-10, 2, "Shorts crowded"), (0, 1, "Shorts paying longs"), (15, 0, "Normal"), (30, -1, "Longs crowded"), (None, -2, "Overheated leverage")],
     lambda v: v < -10 or v > 30),
    ("btc_oi_30d", "Positioning", "BTC", "BTC open interest, OKX (30-day change)", "spct", lambda d: chg_pct(S["oi"], d, 30),
     "Down over 25% leverage flushed, up over 25% leverage building, otherwise normal",
     [(-25, 1, "Leverage flushed"), (25, 0, "Normal"), (None, -1, "Leverage building")], lambda v: False),
    ("btc_ls_pctile", "Positioning", "BTC", "OKX long/short account ratio vs last 180 days", "pct0", lambda d: pctrank(S["ls"], d, 180),
     "Top 10% of the last 180 days: accounts crowded long; bottom 10%: crowded short",
     [(10, 1, "Crowded short"), (90, 0, "Normal"), (None, -1, "Crowded long")], lambda v: False),
    ("btc_dvol_pctile", "Positioning", "BTC", "BTC implied volatility (DVOL) vs last 365 days", "pct0", lambda d: pctrank(S["dvol"], d, 365),
     "Top 10% of the last year: stress (options pricing big moves); bottom 10%: complacency",
     [(10, -1, "Complacency"), (90, 0, "Normal"), (None, 1, "Stress")], lambda v: False),
    ("btc_netflow_7d", "Flows", "BTC", "BTC exchange net flow (7 days)", "snum", lambda d: sum_n(S["flow"], d, 7),
     "Over +20K BTC onto exchanges: sell pressure; over 20K off exchanges: accumulation",
     [(-20000, 1, "Coins leaving exchanges"), (20000, 0, "Normal"), (None, -1, "Coins moving to exchanges")], lambda v: v > 50000),
    ("coinbase_premium_7d", "Flows", "BTC", "Coinbase premium (7d avg)", "spct3", lambda d: avg_n(S["prem"], d, 7, 5),
     "Over +0.1%: US buyers paying up; under -0.1%: US selling",
     [(-0.1, -1, "US selling"), (0.1, 0, "Normal"), (None, 1, "US demand")], lambda v: False),
    ("stables_30d", "Flows", "Market", "Stablecoin supply, all chains (30-day change)", "spct", lambda d: chg_pct(S["stables"], d, 30),
     "Over +3%: new cash arriving; under -2%: cash leaving",
     [(-2, -1, "Cash leaving"), (3, 0, "Normal"), (None, 1, "New cash arriving")], lambda v: False),
    ("us10y_30d", "Macro", "Macro", "US 10-year yield (30-day change, points)", "spts", lambda d: (lambda v, b: v - b if v is not None and b is not None else None)(at_or_before(S["us10y"], d, 4), ago(S["us10y"], d, 30)),
     "Up over 0.3 points: tighter money (headwind); down over 0.3: easing (tailwind)",
     [(-0.3, 1, "Yields falling"), (0.3, 0, "Stable"), (None, -1, "Yields rising")], lambda v: False),
    ("dxy_30d", "Macro", "Macro", "US dollar index (30-day change)", "spct", lambda d: chg_pct(S["dxy"], d, 30),
     "Up over 2%: strong dollar (headwind); down over 2%: weak dollar (tailwind)",
     [(-2, 1, "Dollar weakening"), (2, 0, "Stable"), (None, -1, "Dollar strengthening")], lambda v: False),
]


signals = []
for sid, grp, a, lab, fm, fn_, rule, cuts, alert in SIGNALS:
    for back in range(0, 12):  # each signal at its own latest available day
        d = (dt.date.fromisoformat(TODAY) - dt.timedelta(days=back)).isoformat()
        try:
            v = fn_(d)
        except Exception:
            v = None
        if v is not None:
            lean, txt = band(v, cuts)
            al = bool(alert(v))
            signals.append({"id": sid, "group": grp, "asset": a, "signal": lab, "value": r(v, 4), "fmt": fm, "reading": txt, "lean": lean,
                            "rule": rule, "alert": al, "alert_text": f"{lab}: {txt}" if al else None, "as_of": d})
            break
GORDER = ["Valuation", "Sentiment", "Positioning", "Flows", "Macro"]
signals.sort(key=lambda x: GORDER.index(x["group"]))
# ================= v3: market map (value vs money/trend), Recovery flag, tested on BTC history since 2012 =================
import bisect
lraw = cm("btc", "PriceUSD,CapMVRVCur,FlowInExNtv,FlowOutExNtv", "2010-07-18")
lpx = {x["time"][:10]: f(x.get("PriceUSD")) for x in lraw if f(x.get("PriceUSD"))}
lmv = {x["time"][:10]: f(x.get("CapMVRVCur")) for x in lraw if f(x.get("CapMVRVCur"))}
lfl = {x["time"][:10]: f(x.get("FlowInExNtv")) - f(x.get("FlowOutExNtv")) for x in lraw
       if f(x.get("FlowInExNtv")) is not None and f(x.get("FlowOutExNtv")) is not None}
ldays = sorted(lpx)
stab_all = {d: v["stables_total_usd"] for d, v in macro.items() if v.get("stables_total_usd")}
fng_s = {x["date"]: x["value"] for x in fng}
sth_s = series_of(coh_rows, "sth_mvrv")
ma = {}
for n in (50, 200):
    ma[n], acc = {}, 0.0
    for i, d in enumerate(ldays):
        acc += lpx[d]
        if i >= n:
            acc -= lpx[ldays[i - n]]
        if i >= n - 1:
            ma[n][d] = acc / n
neg = lambda v: -v if v is not None else None
# HIGH value axis = cheap / fearful; HIGH flow axis = money returning / trend up
VALUE_IN = {"MVRV": lambda d: neg(lmv.get(d)),
            "Fear & Greed (7d avg)": lambda d: neg(avg_n(fng_s, d, 7, 5)),
            "Short-term holder MVRV": lambda d: neg(at_or_before(sth_s, d, 10))}
FLOW_IN = {"Price vs 200-day average": lambda d: lpx[d] / ma[200][d] - 1 if d in ma[200] else None,
           "30-day price change": lambda d: (lambda b: lpx[d] / b - 1 if b else None)(ago(lpx, d, 30)),
           "Exchange net flow (30d, inverted)": lambda d: neg(sum_n(lfl, d, 30)),
           "Stablecoin supply (30d change)": lambda d: (lambda x, b: x / b - 1 if x and b else None)(at_or_before(stab_all, d, 3), ago(stab_all, d, 30)),
           "Dollar index (30d change, inverted)": lambda d: (lambda x, b: -(x / b - 1) if x and b else None)(at_or_before(mser["dxy"], d, 4), ago(mser["dxy"], d, 30))}


def expanding_pct(fn, minhist=365):
    """percentile of each day's value among all earlier days (no look-ahead)"""
    out, hist = {}, []
    for d in ldays:
        v = fn(d)
        if v is None:
            continue
        if len(hist) >= minhist:
            out[d] = bisect.bisect_left(hist, v) / len(hist) * 100
        bisect.insort(hist, v)
    return out


def combine_ema(P, n=7):
    out, e, k = {}, None, 2 / (n + 1)
    for d in ldays:
        xs = [P[c][d] for c in P if d in P[c]]
        if not xs:
            continue
        m = sum(xs) / len(xs)
        e = m if e is None else k * m + (1 - k) * e
        out[d] = e
    return out


PV = {c: expanding_pct(fn) for c, fn in VALUE_IN.items()}
PF = {c: expanding_pct(fn) for c, fn in FLOW_IN.items()}
VAX, FAX = combine_ema(PV), combine_ema(PF)


def regime_of(v, fl):
    if v >= 65:
        return "Recovery" if fl >= 50 else "Capitulation"
    if v < 35:
        return "Euphoria" if fl >= 50 else "Distribution"
    return "Neutral, trend up" if fl >= 50 else "Neutral, trend down"


reg_rows = []
for d in ldays:
    if d >= "2012-01-01" and d in VAX and d in FAX:
        reg_rows.append({"date": d, "btc_price": r(lpx[d], 2), "ma200": r(ma[200].get(d), 2), "value_axis": r(VAX[d], 1),
                         "flow_axis": r(FAX[d], 1), "regime": regime_of(VAX[d], FAX[d]),
                         "recovery_flag": VAX[d] >= 65 and FAX[d] >= 50, "above_200d": bool(ma[200].get(d) and lpx[d] > ma[200][d])})


def fwd(d, k):
    t = (dt.date.fromisoformat(d) + dt.timedelta(days=k)).isoformat()
    return lpx[t] / lpx[d] - 1 if t in lpx else None


def med(xs):
    xs = sorted(xs)
    n = len(xs)
    return (xs[n // 2] if n % 2 else (xs[n // 2 - 1] + xs[n // 2]) / 2) if n else None


def episodes(ds):
    """first day of each run, runs separated by more than 30 days"""
    out, last = [], None
    for d in ds:
        if last is None or (dt.date.fromisoformat(d) - dt.date.fromisoformat(last)).days > 30:
            out.append(d)
        last = d
    return out


REGS = ["Recovery", "Capitulation", "Neutral, trend up", "Neutral, trend down", "Euphoria", "Distribution"]
stats_rows = []
for pname, a_, b_ in (("2020-now", "2020-01-01", "2099-12-31"), ("2012-2019", "2012-01-01", "2019-12-31"), ("All since 2012", "2012-01-01", "2099-12-31")):
    ds_all = [x for x in reg_rows if a_ <= x["date"] <= b_]
    for grp in ["All days"] + REGS + ["Above 200-day average", "Below 200-day average"]:
        sel = [x for x in ds_all if grp == "All days" or x["regime"] == grp or
               (grp == "Above 200-day average" and x["above_200d"]) or (grp == "Below 200-day average" and not x["above_200d"])]
        row = {"period": pname, "group": grp, "days": len(sel), "episodes": len(episodes([x["date"] for x in sel])) if grp in REGS else None}
        for H in (30, 90, 180, 365):
            xs = [y for y in (fwd(x["date"], H) for x in sel) if y is not None]
            row[f"median_{H}d_pct"] = r(med(xs) * 100, 1) if xs else None
            row[f"up_{H}d_pct"] = r(sum(1 for y in xs if y > 0) / len(xs) * 100, 0) if xs else None
            row[f"n_{H}d"] = len(xs)
        stats_rows.append(row)

flag_days = [x["date"] for x in reg_rows if x["recovery_flag"]]
eps = episodes(flag_days)
ep_rows = []
for i, s0 in enumerate(eps):
    nxt = eps[i + 1] if i + 1 < len(eps) else "9999"
    on = [d for d in flag_days if s0 <= d < nxt]
    win = [lpx[t] for t in ((dt.date.fromisoformat(s0) + dt.timedelta(days=k)).isoformat() for k in range(1, 91)) if t in lpx]
    pc = lambda v: r(v * 100, 1) if v is not None else None
    ep_rows.append({"start": s0, "last_flag_day": on[-1], "days_flagged": len(on), "btc_price": r(lpx[s0], 2),
                    "fwd_90d_pct": pc(fwd(s0, 90)), "fwd_180d_pct": pc(fwd(s0, 180)), "fwd_365d_pct": pc(fwd(s0, 365)),
                    "worst_90d_pct": pc(min(win) / lpx[s0] - 1) if win else None})
ep_rows.reverse()

def strategy(start):
    """hold BTC only while the previous close was above its 200-day average, vs buy and hold"""
    ds = [d for d in ldays if d >= start]
    eq = eqb = peak = peakb = 1.0
    dd = ddb = 0.0
    for i in range(1, len(ds)):
        g_ = lpx[ds[i]] / lpx[ds[i - 1]]
        if ds[i - 1] in ma[200] and lpx[ds[i - 1]] > ma[200][ds[i - 1]]:
            eq *= g_
        eqb *= g_
        peak, peakb = max(peak, eq), max(peakb, eqb)
        dd, ddb = min(dd, eq / peak - 1), min(ddb, eqb / peakb - 1)
    yrs = (dt.date.fromisoformat(ds[-1]) - dt.date.fromisoformat(ds[0])).days / 365.25
    return r((eq ** (1 / yrs) - 1) * 100, 0), r(dd * 100, 0), r((eqb ** (1 / yrs) - 1) * 100, 0), r(ddb * 100, 0)


tf12, tf20 = strategy("2012-01-01"), strategy("2020-01-01")
cur, prev = reg_rows[-1], reg_rows[-2]
since = cur["date"]
for x in reversed(reg_rows):
    if x["regime"] != cur["regime"]:
        break
    since = x["date"]
odds = {p_: next(s_ for s_ in stats_rows if s_["period"] == p_ and s_["group"] == cur["regime"]) for p_ in ("All since 2012", "2020-now")}
changed = prev["regime"] != cur["regime"]
flag_text = " - Recovery flag is ON" if cur["recovery_flag"] else (" - Recovery flag switched OFF" if prev["recovery_flag"] else "")
market_map = [{
    "date": cur["date"], "regime": cur["regime"], "value_axis": cur["value_axis"], "flow_axis": cur["flow_axis"],
    "regime_since": since, "days_in_regime": (dt.date.fromisoformat(cur["date"]) - dt.date.fromisoformat(since)).days + 1,
    "previous_regime": prev["regime"] if changed else None, "recovery_flag": cur["recovery_flag"], "above_200d": cur["above_200d"],
    "price_vs_200d_pct": r((lpx[cur["date"]] / ma[200][cur["date"]] - 1) * 100, 1), "ma200": r(ma[200][cur["date"]], 0),
    "price_vs_50d_pct": r((lpx[cur["date"]] / ma[50][cur["date"]] - 1) * 100, 1),
    "last_flag_start": eps[-1] if eps else None, "flag_episodes_since_2012": len(eps),
    "value_inputs": "; ".join(f"{c} {PV[c][cur['date']]:.0f}" for c in PV if cur["date"] in PV[c]),
    "flow_inputs": "; ".join(f"{c} {PF[c][cur['date']]:.0f}" for c in PF if cur["date"] in PF[c]),
    "hist_median_90d_pct": odds["All since 2012"]["median_90d_pct"], "hist_up_90d_pct": odds["All since 2012"]["up_90d_pct"],
    "hist_median_365d_pct": odds["All since 2012"]["median_365d_pct"], "hist_up_365d_pct": odds["All since 2012"]["up_365d_pct"],
    "recent_median_90d_pct": odds["2020-now"]["median_90d_pct"], "recent_up_90d_pct": odds["2020-now"]["up_90d_pct"],
    "tf_cagr_2012_pct": tf12[0], "tf_maxdd_2012_pct": tf12[1], "bh_cagr_2012_pct": tf12[2], "bh_maxdd_2012_pct": tf12[3],
    "tf_cagr_2020_pct": tf20[0], "tf_maxdd_2020_pct": tf20[1], "bh_cagr_2020_pct": tf20[2], "bh_maxdd_2020_pct": tf20[3],
    "alert": changed, "alert_text": f"Market map moved from {prev['regime']} to {cur['regime']}{flag_text}" if changed else None,
}]


# ================= v4: agent strategy (BUY / SELL / HOLD / WAIT), 5-year backtest with fees, technical panel =================
import math, statistics
FEE_BASE, FEE_STRESS, BAND = 0.003, 0.006, 0.02   # per side: 0.25% exchange fee + 0.05% slippage; stress = double; 2% band around the 200-day average
regd = {x["date"]: x for x in reg_rows}


def sma_map(px, n):
    ds, out, acc = sorted(px), {}, 0.0
    for i, d in enumerate(ds):
        acc += px[d]
        if i >= n:
            acc -= px[ds[i - n]]
        if i >= n - 1:
            out[d] = acc / n
    return out


def rules(px, ma200):
    flag = lambda d: bool(regd.get(d, {}).get("recovery_flag"))
    trend = lambda d: d in ma200 and px[d] > ma200[d]

    def banded(d, w):
        if d not in ma200:
            return False
        return px[d] > ma200[d] * (1 - BAND) if w > 0 else px[d] > ma200[d] * (1 + BAND)
    return {
        "Buy & hold": lambda d, w: 1.0,
        "S0 Trend (200-day average)": lambda d, w: 1.0 if trend(d) else 0.0,
        "S1 Trend or Recovery flag": lambda d, w: 1.0 if trend(d) or flag(d) else 0.0,
        "S2 Trend (2% band) or Recovery flag": lambda d, w: 1.0 if banded(d, w) or flag(d) else 0.0,
        "S3 S2, half position when euphoric": lambda d, w: ((0.5 if regd.get(d, {}).get("value_axis", 50) < 20 and not flag(d) else 1.0)
                                                            if banded(d, w) or flag(d) else 0.0),
    }


def backtest(px, fn, start, end, fee, cap=1000.0):
    """decide at each daily close, trade at the next day's close; fee charged on the traded amount"""
    ds = [d for d in sorted(px) if start <= d <= end]
    eq, w, pend, peak, mdd, fees, n_tr, inmk, rets, curve, log = cap, 0.0, None, cap, 0.0, 0.0, 0, 0, [], [], []
    for i, d in enumerate(ds):
        if i:
            new = eq * (1 + w * (px[d] / px[ds[i - 1]] - 1))
            rets.append(new / eq - 1)
            eq = new
            inmk += w > 0
        if pend is not None and abs(pend - w) > 1e-9:
            cost = abs(pend - w) * eq * fee
            eq -= cost
            fees += cost
            n_tr += 1
            log.append({"date": d, "action": "BUY" if pend > w else "SELL", "from_exposure_pct": r(w * 100, 0), "to_exposure_pct": r(pend * 100, 0),
                        "btc_price": r(px[d], 2), "fee_usd": r(cost, 2), "equity_after_usd": None})
            w = pend
            log[-1]["equity_after_usd"] = r(eq, 2)
        pend = fn(d, w)
        peak, mdd = max(peak, eq), min(mdd, eq / peak - 1)
        curve.append((d, eq, w))
    yrs = (dt.date.fromisoformat(ds[-1]) - dt.date.fromisoformat(ds[0])).days / 365.25
    sd = statistics.pstdev(rets) if rets else 0
    return {"end_value_usd": r(eq, 0), "total_return_pct": r((eq / cap - 1) * 100, 1), "cagr_pct": r(((eq / cap) ** (1 / yrs) - 1) * 100, 1),
            "max_drawdown_pct": r(mdd * 100, 1), "sharpe": r(statistics.mean(rets) / sd * math.sqrt(365), 2) if sd else None,
            "trades": n_tr, "fees_usd": r(fees, 0), "in_market_pct": r(inmk / max(1, len(ds) - 1) * 100, 0)}, curve, log, w, pend


def dca(px, start, end, fee, cap=1000.0):
    ds = [d for d in sorted(px) if start <= d <= end]
    buys = ds[::7]
    per, coins, fees = cap / len(buys), 0.0, 0.0
    for d in buys:
        fees += per * fee
        coins += per * (1 - fee) / px[d]
    end_v = coins * px[ds[-1]]
    return {"end_value_usd": r(end_v, 0), "total_return_pct": r((end_v / cap - 1) * 100, 1), "cagr_pct": None, "max_drawdown_pct": None,
            "sharpe": None, "trades": len(buys), "fees_usd": r(fees, 0), "in_market_pct": None}


END_D = ldays[-1]
START_D = (dt.date.fromisoformat(END_D) - dt.timedelta(days=round(5 * 365.25))).isoformat()
ma200_b = ma[200]
R_B = rules(lpx, ma200_b)
strat_rows, curves, s2_log, s2_w, s2_pend = [], {}, [], 0.0, 0.0
for table, fee in (("BTC, last 5 years, fee 0.30% per trade", FEE_BASE), ("BTC, last 5 years, fee 0.60% per trade (stress)", FEE_STRESS)):
    for name, fn in R_B.items():
        res, curve, log, w_end, pend = backtest(lpx, fn, START_D, END_D, fee)
        strat_rows.append(dict({"table": table, "strategy": name, "window": f"{START_D} to {END_D}", "fee_pct": fee * 100}, **res))
        if fee == FEE_BASE:
            curves[name] = curve
            if name.startswith("S2"):
                s2_log, s2_w, s2_pend = log, w_end, pend
    strat_rows.append(dict({"table": table, "strategy": "DCA: equal weekly buys", "window": f"{START_D} to {END_D}", "fee_pct": fee * 100}, **dca(lpx, START_D, END_D, fee)))
for asset, rows_ in (("ETH", eth_rows), ("SOL", sol_rows)):
    apx = {x["date"]: x["price"] for x in rows_ if x.get("price")}
    R_A = rules(apx, sma_map(apx, 200))
    for name in ("Buy & hold", "S0 Trend (200-day average)", "S2 Trend (2% band) or Recovery flag"):
        res = backtest(apx, R_A[name], START_D, min(END_D, max(apx)), FEE_BASE)[0]
        strat_rows.append(dict({"table": f"{asset}, same rules (own 200-day average, BTC market map flag), fee 0.30%", "strategy": name,
                                "window": f"{START_D} to {min(END_D, max(apx))}", "fee_pct": FEE_BASE * 100}, **res))
LONG_START = "2012-01-01"
long_curves, long_logs = {}, {}
for table, fee in (("BTC, since 2012, fee 0.30% per trade", FEE_BASE), ("BTC, since 2012, fee 0.60% per trade (stress)", FEE_STRESS)):
    for name, fn in R_B.items():
        res, curve, log, _, _ = backtest(lpx, fn, LONG_START, END_D, fee)
        strat_rows.append(dict({"table": table, "strategy": name, "window": f"{LONG_START} to {END_D}", "fee_pct": fee * 100}, **res))
        if fee == FEE_BASE:
            long_curves[name], long_logs[name] = curve, log
for name in ("Buy & hold", "S0 Trend (200-day average)", "S2 Trend (2% band) or Recovery flag"):
    curve, log = long_curves[name], long_logs[name]
    prev_eq = curve[0][1]
    for yr in sorted({d[:4] for d, _, _ in curve}):
        pts = [(d, e, w) for d, e, w in curve if d[:4] == yr]
        pk, dd = prev_eq, 0.0
        for _, e, _ in pts:
            pk = max(pk, e)
            dd = min(dd, e / pk - 1)
        yl = [x for x in log if x["date"][:4] == yr]
        strat_rows.append({"table": "BTC, year by year (one continuous run since 2012), fee 0.30%", "strategy": name, "window": yr, "fee_pct": FEE_BASE * 100,
                           "end_value_usd": None, "total_return_pct": r((pts[-1][1] / prev_eq - 1) * 100, 1),
                           "cagr_pct": r((pts[-1][1] / prev_eq - 1) * 100, 1), "max_drawdown_pct": r(dd * 100, 1), "sharpe": None,
                           "trades": len(yl), "fees_usd": None, "in_market_pct": r(sum(1 for _, _, w in pts if w > 0) / len(pts) * 100, 0)})
        prev_eq = pts[-1][1]
y_end = dt.date.fromisoformat(END_D)
for k in range(5, 0, -1):
    e_ = (y_end - dt.timedelta(days=round(k * 365.25))).isoformat()
    s_ = (dt.date.fromisoformat(e_) - dt.timedelta(days=round(5 * 365.25))).isoformat()
    for name in ("Buy & hold", "S2 Trend (2% band) or Recovery flag"):
        res = backtest(lpx, R_B[name], s_, e_, FEE_BASE)[0]
        strat_rows.append(dict({"table": "BTC, earlier 5-year windows, fee 0.30%", "strategy": name, "window": f"{s_[:4]} to {e_[:4]}", "fee_pct": FEE_BASE * 100}, **res))

eq_rows = []
bh, s0c, s2c = curves["Buy & hold"], curves["S0 Trend (200-day average)"], curves["S2 Trend (2% band) or Recovery flag"]
for (d, e1, _), (_, e2, _), (_, e3, w3) in zip(bh, s0c, s2c):
    eq_rows.append({"date": d, "btc_price": r(lpx[d], 2), "buy_hold_usd": r(e1, 2), "s0_trend_usd": r(e2, 2), "s2_usd": r(e3, 2), "s2_in_market": w3 > 0})

# today's decision, from the S2 rules applied to the latest close (executed at the next refresh)
last = END_D
cur_w, target = s2_w, s2_pend
action = "BUY" if target > cur_w else "SELL" if target < cur_w else ("HOLD" if cur_w > 0 else "WAIT")
ma200_last, flag_last = ma200_b[last], bool(regd[last]["recovery_flag"])
in_band_trend = lpx[last] > ma200_last * (1 - BAND) if cur_w > 0 else lpx[last] > ma200_last * (1 + BAND)
if action == "BUY":
    why = "Recovery flag is on" if flag_last else f"BTC closed more than {BAND*100:.0f}% above its 200-day average"
elif action == "SELL":
    why = f"BTC closed more than {BAND*100:.0f}% below its 200-day average and the Recovery flag is off"
elif action == "HOLD":
    why = "Still in an uptrend" + (" and the Recovery flag is on" if flag_last else f" (above {100 - BAND*100:.0f}% of the 200-day average)")
else:
    why = f"Downtrend: BTC is {abs(lpx[last] / ma200_last - 1) * 100:.0f}% below its 200-day average and the Recovery flag is off"
R14, ag, al = {}, None, None
for i in range(1, len(ldays)):
    ch = lpx[ldays[i]] - lpx[ldays[i - 1]]
    g_, l_ = max(ch, 0), max(-ch, 0)
    if i <= 14:
        ag, al = (ag or 0) + g_ / 14, (al or 0) + l_ / 14
    else:
        ag, al = (ag * 13 + g_) / 14, (al * 13 + l_) / 14
    if i >= 14:
        R14[ldays[i]] = 100 - 100 / (1 + ag / al) if al else 100
ma20 = sma_map(lpx, 20)
li = len(ldays) - 1
above = lambda d: lpx[d] > ma200_b[d]
cross_day = next((ldays[j] for j in range(li, 0, -1) if ldays[j - 1] in ma200_b and above(ldays[j]) != above(ldays[j - 1])), None)
last_trade = s2_log[-1] if s2_log else {}
agent_signal = [{
    "date": last, "action": action, "reason": why, "current_exposure_pct": r(cur_w * 100, 0), "target_exposure_pct": r(target * 100, 0),
    "btc_close": r(lpx[last], 2), "ma200": r(ma200_last, 0),
    "buy_trigger_price": r(ma200_last * (1 + BAND), 0) if cur_w == 0 else None,
    "sell_trigger_price": r(ma200_last * (1 - BAND), 0) if cur_w > 0 else None,
    "recovery_flag": flag_last, "confirmed_recovery": flag_last and lpx[last] > ma200_last,
    "rsi14": r(R14.get(last), 1), "vs_20d_pct": r((lpx[last] / ma20[last] - 1) * 100, 1), "vs_50d_pct": r((lpx[last] / ma[50][last] - 1) * 100, 1),
    "vs_200d_pct": r((lpx[last] / ma200_last - 1) * 100, 1), "new_50d_high": lpx[last] >= max(lpx[d] for d in ldays[li - 49:li + 1]),
    "return_90d_pct": r((lpx[last] / lpx[ldays[li - 90]] - 1) * 100, 1), "golden_cross": ma[50][last] > ma200_last,
    "last_200d_cross": cross_day, "trend_up": lpx[last] > ma200_last,
    "last_trade_date": last_trade.get("date"), "last_trade_action": last_trade.get("action"), "last_trade_price": last_trade.get("btc_price"),
    "backtest_start": START_D, "fee_pct": FEE_BASE * 100, "band_pct": BAND * 100,
}]

# ---------- Write ----------
since = "2020-01-01"
write("snapshot", snap, "CoinGecko /coins/markets and /global (live at run time)")
write("fear_greed", fng, "alternative.me Crypto Fear & Greed Index, full history, newest first")
write("btc_daily", [x for x in btc_rows if x["date"] >= since], "Coin Metrics Community API (btc, daily)")
write("eth_daily", [x for x in eth_rows if x["date"] >= since], "Coin Metrics Community API (eth, daily) + DefiLlama (TVL, DEX volume, stablecoins, app fees)")
write("sol_daily", sol_rows, "Coin Metrics Community API (sol price) + DefiLlama (TVL, DEX volume, stablecoins, network fees/revenue, app fees)")
write("kpis", kpis, "Derived from the daily tables above, plus Solana mainnet RPC and mempool.space (live at run time)")
write("derivs_daily", deriv_rows, "OKX public API (funding rate history, open interest and volume, long/short account ratio) + Deribit (DVOL)")
if coh_ok and coh_rows:
    write("cohorts_btc", coh_rows, "bitcoin-data.com free API (short/long-term holder cost basis and MVRV, SOPR, NUPL); BTC price and realized price from Coin Metrics")
write("macro_daily", macro_rows, "Yahoo Finance daily closes; DefiLlama stablecoins (all chains); Coinbase BTC-USD vs OKX BTC-USDT daily closes")
write("signals", signals, "Rules in SIGNALS inside refresh.py, applied to the files above")
write("market_map", market_map, "Value and money/trend axes for the latest daily close; rules in the v3 section of refresh.py")
write("regime_daily", reg_rows, "Coin Metrics BTC history since 2010 + Fear & Greed, holder groups, stablecoins and dollar index where available; percentiles use only earlier days")
write("regime_stats", stats_rows, "BTC price change after each day in each regime, by period, from regime_daily")
write("flag_episodes", ep_rows, "Every Recovery flag episode since 2012 and what BTC did next")
write("agent_signal", agent_signal, "Today's BUY / SELL / HOLD / WAIT from rule S2, plus the technical panel; rules in the v4 section of refresh.py")
write("strategy_stats", strat_rows, "5-year backtests with fees (decide at a daily close, trade at the next close), from Coin Metrics prices")
write("strategy_equity", eq_rows, "Value of $1,000 under buy and hold, S0 and S2 over the last 5 years, after fees")
write("strategy_trades", s2_log[::-1], "Every S2 trade in the last 5 years, newest first, with fees")

# ---------- Summary for the daily brief ----------
kv = {k["id"]: k for k in kpis}
live_vs_rp = {a: r((next(x["price_usd"] for x in snap if x["asset"] == a) / kv[a.lower() + "_realized_price"]["value"] - 1) * 100, 2)
              for a in ("BTC", "ETH") if a.lower() + "_realized_price" in kv}
summary = {"run_utc": NOW.isoformat(timespec="minutes"), "snapshot": snap, "fear_greed_last_8": fng[:8],
           "live_price_vs_realized_pct": live_vs_rp,
           "market_map": market_map[0],
           "agent_signal": agent_signal[0],
           "strategy_5y": [{k_: x_[k_] for k_ in ("strategy", "end_value_usd", "cagr_pct", "max_drawdown_pct", "trades", "fees_usd")} for x_ in strat_rows if x_["table"].startswith("BTC, last 5 years, fee 0.30%")],
           "regime_odds": {p_: {k_: v_ for k_, v_ in o_.items() if k_.startswith(("median", "up", "days", "episodes"))} for p_, o_ in odds.items()},
           "signals": [{x: g[x] for x in ("id", "signal", "value", "reading", "lean", "alert", "alert_text")} for g in signals],
           "files_skipped": [] if (coh_ok and coh_rows) else ["cohorts_btc (holder-group source unavailable; keep yesterday's file)"],
           "warnings": warn,
           "kpis": {k["id"]: {x: k[x] for x in ("label", "unit", "value", "chg_7d_pct", "chg_30d_pct", "as_of", "ref_date")} for k in kpis}}
print(json.dumps(summary, indent=1))
