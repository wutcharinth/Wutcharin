#!/usr/bin/env python3
"""Inline SVG visual data flow generators for daily on-chain memo articles.

Every diagram renders pure semantic SVG using CSS custom properties from theme.css
(--color-bg, --color-panel, --color-fg, --color-fg-muted, --color-border-line,
--color-ok, --color-warn, --color-bad) so it adapts automatically to Dark
("The Black Console") and Light ("Daylight Console") themes with zero JS.
Standard library only.
"""
import html
import json
import math
import os


def _e(val):
    return html.escape("" if val is None else str(val), quote=True)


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


def _wrap_viz(title, subtitle, svg, caption=""):
    cap_html = f'\n      <p class="memo-viz-cap">{_e(caption)}</p>' if caption else ""
    return f"""    <figure class="memo-viz">
      <div class="memo-viz-head">
        <p class="memo-viz-title">{_e(title)}</p>
        <p class="memo-viz-sub">{_e(subtitle)}</p>
      </div>
      {svg}{cap_html}
    </figure>"""


def _parse_axis_inputs(raw):
    out = []
    for part in str(raw or "").split(";"):
        part = part.strip()
        if not part or " " not in part:
            continue
        name, val = part.rsplit(" ", 1)
        try:
            score = max(0.0, min(100.0, float(val)))
        except ValueError:
            continue
        short = (
            name.replace("Short-term holder ", "STH ")
            .replace("Fear & Greed (7d avg)", "Fear & Greed (7d)")
            .replace("Price vs 200-day average", "vs 200D SMA")
            .replace("30-day price change", "30d Momentum")
            .replace("Exchange net flow (30d, inverted)", "Exchange Flow")
            .replace("Stablecoin supply (30d change)", "Stablecoin Supply")
            .replace("Dollar index (30d change, inverted)", "US Dollar (inv)")
        )
        out.append((short[:19], score))
    return out


def extract_visuals(summary, site_dir):
    """Collect a compact, permanent snapshot of chart trails, macro, technicals, and metrics."""
    data_dir = os.path.join(site_dir, "data")

    def read_rows(name):
        p = os.path.join(data_dir, f"{name}.json")
        if not os.path.exists(p):
            return []
        try:
            doc = json.load(open(p))
            return doc.get("rows", []) if isinstance(doc, dict) else doc
        except Exception:
            return []

    def sample(rows, max_pts=36):
        if len(rows) <= max_pts:
            return rows
        step = (len(rows) - 1) / (max_pts - 1)
        return [rows[round(i * step)] for i in range(max_pts)]

    regime_rows = [
        r for r in read_rows("regime_daily")[-90:]
        if r.get("value_axis") is not None and r.get("flow_axis") is not None
    ]
    regime_trail = [
        {
            "d": r.get("date", ""),
            "v": round(float(r["value_axis"]), 1),
            "f": round(float(r["flow_axis"]), 1),
        }
        for r in sample(regime_rows, 30)
    ]

    btc_rows = [r for r in read_rows("btc_daily")[-90:] if r.get("price") is not None]
    ma_by_date = {r.get("date"): r.get("ma200") for r in regime_rows if r.get("ma200") is not None}
    btc_trail = [
        {
            "d": r.get("date", ""),
            "p": round(float(r["price"]), 1),
            "rp": round(float(r["realized_price"]), 1) if r.get("realized_price") is not None else None,
            "ma": round(float(ma_by_date[r["date"]]), 1) if r.get("date") in ma_by_date else None,
        }
        for r in sample(btc_rows, 45)
    ]

    # Derive short-term 20D/50D SMAs and 30D high/low directly from btc_daily
    prices = [float(r["price"]) for r in btc_rows]
    ma20 = round(sum(prices[-20:]) / 20.0, 1) if len(prices) >= 20 else None
    ma50 = round(sum(prices[-50:]) / 50.0, 1) if len(prices) >= 50 else None
    hi30 = round(max(prices[-30:]), 1) if len(prices) >= 5 else None
    lo30 = round(min(prices[-30:]), 1) if len(prices) >= 5 else None

    snap = {x["asset"]: x for x in summary.get("snapshot", []) if isinstance(x, dict) and x.get("asset")}
    kpis = summary.get("kpis") or {}
    mm = summary.get("market_map") or {}
    ag = summary.get("agent_signal") or {}
    fng = (summary.get("fear_greed_last_8") or [{}])[0]

    def kv(id_, field="value"):
        v = (kpis.get(id_) or {}).get(field)
        return None if v is None else float(v)

    macro = {
        "us10y": kv("us10y"),
        "us10y_chg_30d": kv("us10y", "chg_30d_pct"),
        "dxy": kv("dxy"),
        "dxy_chg_30d": kv("dxy", "chg_30d_pct"),
        "nasdaq": kv("nasdaq"),
        "nasdaq_chg_7d": kv("nasdaq", "chg_7d_pct"),
        "nasdaq_chg_30d": kv("nasdaq", "chg_30d_pct"),
        "sp500": kv("sp500"),
        "sp500_chg_30d": kv("sp500", "chg_30d_pct"),
        "gold": kv("gold"),
        "gold_chg_30d": kv("gold", "chg_30d_pct"),
        "ibit": kv("ibit"),
        "ibit_chg_7d": kv("ibit", "chg_7d_pct"),
        "ibit_dollar_vol": kv("ibit_dollar_vol"),
        "mstr": kv("mstr"),
        "mstr_chg_7d": kv("mstr", "chg_7d_pct"),
        "stables_total": kv("stables_total"),
        "stables_chg_30d": kv("stables_total", "chg_30d_pct"),
        "coinbase_premium_7d": kv("coinbase_premium_7d"),
    }

    # Macro pressure score: count headwinds vs tailwinds for crypto risk appetite
    score = 0
    if macro["us10y_chg_30d"] is not None:
        score += -1 if macro["us10y_chg_30d"] > 0.05 else 1 if macro["us10y_chg_30d"] < -0.05 else 0
    if macro["dxy_chg_30d"] is not None:
        score += -1 if macro["dxy_chg_30d"] > 1.0 else 1 if macro["dxy_chg_30d"] < -1.0 else 0
    if macro["nasdaq_chg_30d"] is not None:
        score += 1 if macro["nasdaq_chg_30d"] > 2.0 else -1 if macro["nasdaq_chg_30d"] < -2.0 else 0
    if macro["stables_chg_30d"] is not None:
        score += 1 if macro["stables_chg_30d"] > 1.0 else -1 if macro["stables_chg_30d"] < -1.0 else 0
    if macro["coinbase_premium_7d"] is not None:
        score += 1 if macro["coinbase_premium_7d"] > 0.02 else -1 if macro["coinbase_premium_7d"] < -0.02 else 0
    macro["pressure"] = "TAILWIND" if score >= 2 else "HEADWIND" if score <= -2 else "MIXED"
    macro["pressure_score"] = score

    return {
        "macro": macro,
        "regime_trail": regime_trail,
        "value_inputs": mm.get("value_inputs", ""),
        "flow_inputs": mm.get("flow_inputs", ""),
        "value_axis": mm.get("value_axis"),
        "flow_axis": mm.get("flow_axis"),
        "regime": mm.get("regime", "Neutral"),
        "recovery_flag": bool(mm.get("recovery_flag")),
        "btc_trail": btc_trail,
        "btc_spot": (snap.get("BTC") or {}).get("price_usd"),
        "btc_realized": kv("btc_realized_price"),
        "btc_sth_realized": kv("btc_sth_realized_price"),
        "btc_lth_realized": kv("btc_lth_realized_price"),
        "btc_ma20": ma20,
        "btc_ma50": ma50,
        "btc_ma200": ag.get("ma200") or mm.get("ma200"),
        "btc_hi30": hi30,
        "btc_lo30": lo30,
        "rsi14": ag.get("rsi14"),
        "vs_20d_pct": ag.get("vs_20d_pct"),
        "vs_50d_pct": ag.get("vs_50d_pct"),
        "golden_cross": ag.get("golden_cross"),
        "return_90d_pct": ag.get("return_90d_pct"),
        "last_200d_cross": ag.get("last_200d_cross"),
        "buy_trigger": ag.get("buy_trigger_price"),
        "sell_trigger": ag.get("sell_trigger_price"),
        "btc_vs_200d": mm.get("price_vs_200d_pct"),
        "action": ag.get("action", "WAIT"),
        "target_exposure_pct": ag.get("target_exposure_pct", 0.0),
        "trend_up": bool(ag.get("trend_up")),
        "assets": {
            a: {
                "chg_30d": (snap.get(a) or {}).get("chg_30d_pct"),
                "from_ath": (snap.get(a) or {}).get("from_ath_pct"),
            }
            for a in ("BTC", "ETH", "SOL")
        },
        "ecosystem": {
            "eth_tvl": kv("eth_tvl"),
            "sol_tvl": kv("sol_tvl"),
            "eth_stables": kv("eth_stables"),
            "sol_stables": kv("sol_stables"),
            "eth_dex_30d": kv("eth_dex_30d"),
            "sol_dex_30d": kv("sol_dex_30d"),
            "eth_app_fees_30d": kv("eth_app_fees_30d"),
            "sol_app_fees_30d": kv("sol_app_fees_30d"),
        },
        "fng_value": fng.get("value"),
        "fng_label": fng.get("label", ""),
        "fng_avg_30d": kv("fng_avg_30d"),
        "fng_xfear_365": kv("fng_xfear_365"),
        "funding": {
            "BTC": kv("btc_funding_7d"),
            "ETH": kv("eth_funding_7d"),
            "SOL": kv("sol_funding_7d"),
        },
        "dvol": {
            "BTC": kv("btc_dvol"),
            "ETH": kv("eth_dvol"),
        },
        "btc_ls_ratio": kv("btc_ls_ratio"),
    }


def svg_pipeline_flow(memo):
    """Visual 00: Automated AI data-to-memo architecture flow."""
    gen = memo.get("generator")
    if gen == "antigravity":
        synth_title = "Antigravity AI"
        synth_sub = (memo.get("model") or "Gemini Pro")[:16]
    elif gen == "gemini":
        synth_title = "Gemini AI"
        synth_sub = (memo.get("model") or "gemini-3.8-flash")[:16]
    else:
        synth_title = "Rules Engine"
        synth_sub = "Deterministic"
    issue = f"Memo #{memo.get('issue', 1):03d}"
    date_s = memo.get("date", "")
    nodes = [
        ("01 · INGEST", "12 Public APIs", "Macro · On-chain", False, False),
        ("02 · COMPUTE", "Python Engine", "19 JSON · 03:50Z", False, False),
        ("03 · SYNTHESIZE", synth_title, synth_sub, True, False),
        ("04 · ARCHIVE", issue, date_s, False, False),
        ("05 · PUBLISH", "Cloudflare", "Live + Agent JSON", False, True),
    ]
    w, h, gap, y0 = 126, 76, 22, 18
    parts = [
        '<svg viewBox="0 0 740 112" role="img" aria-label="Automated daily AI pipeline flow from 12 public APIs to published daily memo archive">',
        '<defs><marker id="mv-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">'
        '<path d="M0,1 L7,4 L0,7 Z" fill="var(--color-fg-muted)"/></marker></defs>',
    ]
    for i, (tag, title, sub, highlight, ok_dot) in enumerate(nodes):
        x = 11 + i * (w + gap)
        stroke = "var(--color-fg)" if highlight else "var(--color-border-line)"
        sw = "1.4" if highlight else "1"
        parts.append(
            f'<rect x="{x}" y="{y0}" width="{w}" height="{h}" rx="10" fill="var(--color-bg)" stroke="{stroke}" stroke-width="{sw}"/>'
        )
        if ok_dot:
            parts.append(f'<circle cx="{x + w - 14}" cy="{y0 + 16}" r="3.5" fill="var(--color-ok)"/>')
        parts.append(
            f'<text x="{x + 11}" y="{y0 + 21}" fill="var(--color-fg-muted)" font-size="9.5" '
            f'font-family="var(--font-mono)" letter-spacing="0.12em">{_e(tag)}</text>'
        )
        parts.append(
            f'<text x="{x + 11}" y="{y0 + 44}" fill="var(--color-fg)" font-size="13.5" font-weight="600">{_e(title)}</text>'
        )
        parts.append(
            f'<text x="{x + 11}" y="{y0 + 62}" fill="var(--color-fg-muted)" font-size="10.5" '
            f'font-family="var(--font-mono)">{_e(sub)}</text>'
        )
        if i < len(nodes) - 1:
            ax1 = x + w + 2
            ax2 = x + w + gap - 3
            ay = y0 + h / 2
            parts.append(
                f'<line x1="{ax1}" y1="{ay:.0f}" x2="{ax2}" y2="{ay:.0f}" '
                f'stroke="var(--color-fg-muted)" stroke-width="1.3" stroke-dasharray="3 2" marker-end="url(#mv-arr)"/>'
            )
    parts.append("</svg>")
    return _wrap_viz(
        "Automated Daily AI Pipeline Flow",
        "Zero-touch cron · 10:50 Bangkok",
        "".join(parts),
        "Every morning GitHub Actions pulls macro, rates, derivatives, and on-chain feeds, synthesizes a fresh memo, archives history permanently, and republishes.",
    )


def svg_macro_transmission_flow(vis):
    """Visual 01: Rates/Fed + Equities -> Liquidity Channels -> Crypto Risk Pressure Flow."""
    m = vis.get("macro") or {}
    if not m or (m.get("us10y") is None and m.get("nasdaq") is None):
        return ""

    def tone_inv(val, thresh=0.0):
        if val is None:
            return "var(--color-fg-muted)"
        return "var(--color-bad)" if float(val) > thresh else "var(--color-ok)" if float(val) < -thresh else "var(--color-fg-muted)"

    def tone_dir(val, thresh=0.0):
        if val is None:
            return "var(--color-fg-muted)"
        return "var(--color-ok)" if float(val) > thresh else "var(--color-bad)" if float(val) < -thresh else "var(--color-fg-muted)"

    us10y_c = tone_inv(m.get("us10y_chg_30d"), 0.05)
    dxy_c = tone_inv(m.get("dxy_chg_30d"), 1.0)
    nq_c = tone_dir(m.get("nasdaq_chg_30d"), 2.0)
    st_c = tone_dir(m.get("stables_chg_30d"), 1.0)
    cb_c = tone_dir(m.get("coinbase_premium_7d"), 0.02)

    pressure = m.get("pressure", "MIXED")
    p_col = "var(--color-ok)" if pressure == "TAILWIND" else "var(--color-bad)" if pressure == "HEADWIND" else "var(--color-warn)"

    us10y_s = f"{m['us10y']:.2f}%" if m.get("us10y") is not None else "n/a"
    us10y_d = f"30d {m['us10y_chg_30d']:+.2f} pts" if m.get("us10y_chg_30d") is not None else "Fed / rates"
    dxy_s = f"{m['dxy']:.2f}" if m.get("dxy") is not None else "n/a"
    dxy_d = f"30d {_sp(m.get('dxy_chg_30d'))}"
    nq_s = f"{m['nasdaq']:,.0f}" if m.get("nasdaq") is not None else "n/a"
    nq_d = f"30d {_sp(m.get('nasdaq_chg_30d'))} · S&P {_sp(m.get('sp500_chg_30d'))}"
    gold_s = f"${m['gold']:,.0f}" if m.get("gold") is not None else "n/a"
    gold_d = f"30d {_sp(m.get('gold_chg_30d'))}"

    st_s = _usd(m.get("stables_total"))
    st_d = f"30d {_sp(m.get('stables_chg_30d'))}"
    ibit_s = _usd(m.get("ibit_dollar_vol"))
    ibit_d = f"IBIT 7d {_sp(m.get('ibit_chg_7d'))} · MSTR {_sp(m.get('mstr_chg_7d'))}"
    cb_s = _sp(m.get("coinbase_premium_7d"), 2)
    cb_d = "US spot demand (7d avg)"

    parts = [
        '<svg viewBox="0 0 740 236" role="img" aria-label="Macro to crypto liquidity transmission flow from Treasury yields, US Dollar, and Nasdaq through stablecoins and ETFs to crypto risk pressure">',
        # Column headers
        '<text x="10" y="14" fill="var(--color-fg-muted)" font-size="9.5" font-family="var(--font-mono)" letter-spacing="0.16em">01 · RATES, FED &amp; EQUITIES</text>',
        '<text x="274" y="14" fill="var(--color-fg-muted)" font-size="9.5" font-family="var(--font-mono)" letter-spacing="0.16em">02 · LIQUIDITY PIPES</text>',
        '<text x="536" y="14" fill="var(--color-fg-muted)" font-size="9.5" font-family="var(--font-mono)" letter-spacing="0.16em">03 · CRYPTO IMPACT</text>',
    ]

    # Column 1: 4 macro boxes
    col1 = [
        ("US 10Y YIELD", us10y_s, us10y_d, us10y_c),
        ("US DOLLAR (DXY)", dxy_s, dxy_d, dxy_c),
        ("NASDAQ / S&P", nq_s, nq_d, nq_c),
        ("GOLD FUTURES", gold_s, gold_d, "var(--color-warn)"),
    ]
    for idx, (lbl, val, sub, col) in enumerate(col1):
        y = 24 + idx * 52
        parts.append(
            f'<rect x="10" y="{y}" width="218" height="44" rx="8" fill="var(--color-bg)" stroke="{col}" stroke-opacity="0.7" stroke-width="1.1"/>'
            f'<text x="20" y="{y + 17}" fill="var(--color-fg-muted)" font-size="9" font-family="var(--font-mono)" letter-spacing="0.1em">{_e(lbl)}</text>'
            f'<text x="218" y="{y + 19}" text-anchor="end" fill="var(--color-fg)" font-size="14" font-weight="600" font-family="var(--font-anthropic-serif)">{_e(val)}</text>'
            f'<text x="20" y="{y + 34}" fill="{col}" font-size="10" font-family="var(--font-mono)">{_e(sub)}</text>'
        )

    # Column 2: 3 transmission pipes
    col2 = [
        ("STABLECOIN SUPPLY", st_s, st_d, st_c),
        ("US ETF / PROXIES", ibit_s, ibit_d, tone_dir(m.get("ibit_chg_7d"), 1.0)),
        ("COINBASE PREMIUM", cb_s, cb_d, cb_c),
    ]
    for idx, (lbl, val, sub, col) in enumerate(col2):
        y = 38 + idx * 62
        parts.append(
            f'<rect x="274" y="{y}" width="218" height="52" rx="8" fill="var(--color-bg)" stroke="{col}" stroke-opacity="0.75" stroke-width="1.1"/>'
            f'<text x="284" y="{y + 18}" fill="var(--color-fg-muted)" font-size="9" font-family="var(--font-mono)" letter-spacing="0.1em">{_e(lbl)}</text>'
            f'<text x="482" y="{y + 20}" text-anchor="end" fill="var(--color-fg)" font-size="14" font-weight="600" font-family="var(--font-anthropic-serif)">{_e(val)}</text>'
            f'<text x="284" y="{y + 39}" fill="{col}" font-size="10" font-family="var(--font-mono)">{_e(sub)}</text>'
        )

    # Flow curves: Col 1 -> Col 2
    c1_ys = [46, 98, 150, 202]
    c2_ys = [64, 126, 188]
    links_12 = [(0, 0, us10y_c), (1, 0, dxy_c), (2, 1, nq_c), (1, 2, dxy_c), (3, 1, "var(--color-border-line)")]
    for i1, i2, col in links_12:
        parts.append(
            f'<path d="M228,{c1_ys[i1]} C250,{c1_ys[i1]} 252,{c2_ys[i2]} 274,{c2_ys[i2]}" '
            f'fill="none" stroke="{col}" stroke-width="1.3" stroke-opacity="0.7"/>'
        )

    # Column 3: Net Macro Pressure Output Node
    parts.append(
        f'<rect x="536" y="54" width="194" height="140" rx="12" fill="var(--color-bg)" stroke="{p_col}" stroke-width="1.6"/>'
        f'<text x="633" y="78" text-anchor="middle" fill="var(--color-fg-muted)" font-size="9.5" font-family="var(--font-mono)" letter-spacing="0.14em">NET MACRO FLOW</text>'
        f'<text x="633" y="114" text-anchor="middle" fill="{p_col}" font-size="24" font-weight="600" font-family="var(--font-anthropic-serif)">{_e(pressure)}</text>'
        f'<text x="633" y="138" text-anchor="middle" fill="var(--color-fg-muted)" font-size="10.5" font-family="var(--font-mono)">Score {m.get("pressure_score", 0):+d} / 5 factors</text>'
        f'<line x1="556" y1="152" x2="710" y2="152" stroke="var(--color-border-line)"/>'
        f'<text x="633" y="170" text-anchor="middle" fill="var(--color-fg-muted)" font-size="10">Rates + DXY + Nasdaq</text>'
        f'<text x="633" y="185" text-anchor="middle" fill="var(--color-fg-muted)" font-size="10">+ Stables + US Spot</text>'
    )
    # Flow curves: Col 2 -> Col 3
    for idx, col in enumerate((st_c, tone_dir(m.get("ibit_chg_7d"), 1.0), cb_c)):
        parts.append(
            f'<path d="M492,{c2_ys[idx]} C514,{c2_ys[idx]} 514,124 536,124" '
            f'fill="none" stroke="{col}" stroke-width="1.5" stroke-opacity="0.8"/>'
        )

    parts.append("</svg>")
    return _wrap_viz(
        "Macro-to-Crypto Liquidity Transmission Flow",
        f"Rates · DXY · Nasdaq -> {pressure}",
        "".join(parts),
        "Tracks how US Treasury yields, Fed-sensitive dollar strength, and Nasdaq risk appetite flow through stablecoin liquidity and US spot/ETF demand.",
    )


def svg_cycle_flow(vis):
    """Visual 02: 2-axis Market Map with 90-day trajectory flow + axis input bars."""
    trail = vis.get("regime_trail") or []
    va = vis.get("value_axis")
    fa = vis.get("flow_axis")
    if va is None or fa is None:
        return ""
    va, fa = float(va), float(fa)

    px0, py0, pw, ph = 42, 24, 336, 224
    sx = lambda v: px0 + (max(0.0, min(100.0, v)) / 100.0) * pw
    sy = lambda f: py0 + (1.0 - max(0.0, min(100.0, f)) / 100.0) * ph

    x35, x65, y50 = sx(35), sx(65), sy(50)
    parts = [
        '<svg viewBox="0 0 740 286" role="img" aria-label="Market Map 90-day trajectory and factor flow bars">',
        f'<rect x="{px0}" y="{py0}" width="{x35 - px0:.1f}" height="{y50 - py0:.1f}" fill="var(--color-warn)" fill-opacity="0.08"/>',
        f'<rect x="{x65:.1f}" y="{py0}" width="{px0 + pw - x65:.1f}" height="{y50 - py0:.1f}" fill="var(--color-ok)" fill-opacity="0.11"/>',
        f'<rect x="{x65:.1f}" y="{y50:.1f}" width="{px0 + pw - x65:.1f}" height="{py0 + ph - y50:.1f}" fill="var(--color-bad)" fill-opacity="0.10"/>',
        f'<rect x="{px0}" y="{py0}" width="{pw}" height="{ph}" rx="6" fill="none" stroke="var(--color-border-line)" stroke-width="1"/>',
        f'<line x1="{x35:.1f}" y1="{py0}" x2="{x35:.1f}" y2="{py0 + ph}" stroke="var(--color-border-line)" stroke-dasharray="4 4"/>',
        f'<line x1="{x65:.1f}" y1="{py0}" x2="{x65:.1f}" y2="{py0 + ph}" stroke="var(--color-fg-muted)" stroke-opacity="0.45" stroke-dasharray="4 3"/>',
        f'<line x1="{px0}" y1="{y50:.1f}" x2="{px0 + pw}" y2="{y50:.1f}" stroke="var(--color-fg-muted)" stroke-opacity="0.45" stroke-dasharray="4 3"/>',
        f'<text x="{px0 + 6}" y="{py0 + 15}" fill="var(--color-warn)" font-size="9" font-family="var(--font-mono)" opacity="0.85">EUPHORIA</text>',
        f'<text x="{(x35 + x65)/2:.1f}" y="{py0 + 15}" text-anchor="middle" fill="var(--color-fg-muted)" font-size="9" font-family="var(--font-mono)" opacity="0.7">NEUTRAL</text>',
        f'<text x="{px0 + pw - 6}" y="{py0 + 15}" text-anchor="end" fill="var(--color-ok)" font-size="9" font-family="var(--font-mono)" font-weight="600">RECOVERY</text>',
        f'<text x="{px0 + 6}" y="{py0 + ph - 7}" fill="var(--color-fg-muted)" font-size="9" font-family="var(--font-mono)" opacity="0.8">DISTRIBUTION</text>',
        f'<text x="{px0 + pw - 6}" y="{py0 + ph - 7}" text-anchor="end" fill="var(--color-bad)" font-size="9" font-family="var(--font-mono)" font-weight="600">CAPITULATION</text>',
    ]

    for tick in (0, 35, 65, 100):
        tx = sx(tick)
        parts.append(f'<text x="{tx:.1f}" y="{py0 + ph + 15}" text-anchor="middle" fill="var(--color-fg-muted)" font-size="9.5" font-family="var(--font-mono)">{tick}</text>')
    for tick in (0, 50, 100):
        ty = sy(tick)
        parts.append(f'<text x="{px0 - 7}" y="{ty + 3:.1f}" text-anchor="end" fill="var(--color-fg-muted)" font-size="9.5" font-family="var(--font-mono)">{tick}</text>')
    parts.append(
        f'<text x="{px0 + pw/2:.1f}" y="{py0 + ph + 31}" text-anchor="middle" fill="var(--color-fg-muted)" font-size="10" font-family="var(--font-mono)">CHEAP &amp; FEARFUL (PERCENTILE) &#8594;</text>'
    )
    parts.append(
        f'<text x="12" y="{py0 + ph/2:.1f}" text-anchor="middle" fill="var(--color-fg-muted)" font-size="10" font-family="var(--font-mono)" transform="rotate(-90 12 {py0 + ph/2:.1f})">MONEY COMING BACK &#8594;</text>'
    )

    if len(trail) >= 2:
        n = len(trail)
        for i in range(n - 1):
            p1, p2 = trail[i], trail[i + 1]
            op = 0.20 + 0.75 * ((i + 1) / (n - 1))
            sw = 1.2 + 1.4 * ((i + 1) / (n - 1))
            parts.append(
                f'<line x1="{sx(p1["v"]):.1f}" y1="{sy(p1["f"]):.1f}" x2="{sx(p2["v"]):.1f}" y2="{sy(p2["f"]):.1f}" '
                f'stroke="#F0A257" stroke-width="{sw:.1f}" stroke-opacity="{op:.2f}" stroke-linecap="round"/>'
            )
        p0 = trail[0]
        parts.append(f'<circle cx="{sx(p0["v"]):.1f}" cy="{sy(p0["f"]):.1f}" r="3" fill="var(--color-fg-muted)"/>')
        ox = 7 if p0["v"] < 80 else -7
        anc = "start" if ox > 0 else "end"
        parts.append(
            f'<text x="{sx(p0["v"]) + ox:.1f}" y="{sy(p0["f"]) + 3:.1f}" text-anchor="{anc}" '
            f'fill="var(--color-fg-muted)" font-size="9" font-family="var(--font-mono)">-90d</text>'
        )

    cx, cy = sx(va), sy(fa)
    parts.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="10" fill="#F0A257" fill-opacity="0.22"/>')
    parts.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="4.8" fill="#F0A257" stroke="var(--color-bg)" stroke-width="1.5"/>')
    lbl_anc = "end" if va > 62 else "start"
    lbl_dx = -12 if va > 62 else 12
    lbl_dy = -10 if fa < 85 else 16
    parts.append(
        f'<text x="{cx + lbl_dx:.1f}" y="{cy + lbl_dy:.1f}" text-anchor="{lbl_anc}" '
        f'fill="var(--color-fg)" font-size="10.5" font-weight="600" font-family="var(--font-mono)">NOW ({va:.0f}, {fa:.0f})</text>'
    )

    rx, rw = 412, 318
    parts.append(f'<line x1="{rx - 14}" y1="16" x2="{rx - 14}" y2="266" stroke="var(--color-border-line)"/>')

    def draw_input_group(title_txt, score_val, thresh, items, y_start, bar_color):
        parts.append(
            f'<text x="{rx}" y="{y_start}" fill="var(--color-fg)" font-size="10" font-weight="600" '
            f'font-family="var(--font-mono)" letter-spacing="0.1em">{_e(title_txt)}</text>'
        )
        parts.append(
            f'<text x="{rx + rw}" y="{y_start}" text-anchor="end" fill="{bar_color}" font-size="11" '
            f'font-weight="600" font-family="var(--font-mono)">{score_val:.0f} / 100</text>'
        )
        bx, bw = rx + 128, 152
        tx = bx + (thresh / 100.0) * bw
        gh = max(1, len(items)) * 22
        parts.append(
            f'<line x1="{tx:.1f}" y1="{y_start + 8}" x2="{tx:.1f}" y2="{y_start + 8 + gh}" '
            f'stroke="var(--color-fg-muted)" stroke-opacity="0.45" stroke-dasharray="3 3"/>'
        )
        for idx, (label, val) in enumerate(items):
            yy = y_start + 18 + idx * 22
            parts.append(f'<text x="{rx}" y="{yy + 4}" fill="var(--color-fg-muted)" font-size="10.5">{_e(label)}</text>')
            parts.append(f'<rect x="{bx}" y="{yy - 5}" width="{bw}" height="9" rx="4.5" fill="var(--color-border-line)"/>')
            fw = max(2.0, (val / 100.0) * bw)
            parts.append(f'<rect x="{bx}" y="{yy - 5}" width="{fw:.1f}" height="9" rx="4.5" fill="{bar_color}" fill-opacity="0.85"/>')
            parts.append(
                f'<text x="{rx + rw}" y="{yy + 4}" text-anchor="end" fill="var(--color-fg)" font-size="10.5" '
                f'font-family="var(--font-mono)">{val:.0f}</text>'
            )
        return y_start + 18 + len(items) * 22

    v_items = _parse_axis_inputs(vis.get("value_inputs"))
    f_items = _parse_axis_inputs(vis.get("flow_inputs"))
    y_next = draw_input_group("CHEAP & FEARFUL (NEED 65+)", va, 65, v_items, 26, "#E3B341")
    draw_input_group("MONEY COMING BACK (NEED 50+)", fa, 50, f_items, max(124, y_next + 16), "#60A5FA")

    parts.append("</svg>")
    return _wrap_viz(
        "Cycle Position & Signal-to-Regime Flow",
        f"90-day path -> {vis.get('regime', 'Neutral')}",
        "".join(parts),
        "Left: 90-day market map path into today's quadrant. Right: percentile inputs feeding each axis (dashed line marks Recovery thresholds: 65 value, 50 flow).",
    )


def svg_btc_valuation_flow(vis):
    """Visual 03: 90-day BTC Price vs 20D/50D/200D SMAs + Cost-Basis Ladder + Short-Term RSI Bar."""
    trail = vis.get("btc_trail") or []
    spot = vis.get("btc_spot")
    if not trail or spot is None:
        return ""
    spot = float(spot)

    raw_levels = []
    if vis.get("buy_trigger"):
        raw_levels.append(("S2 BUY Trigger", float(vis["buy_trigger"]), "var(--color-ok)", True))
    if vis.get("sell_trigger"):
        raw_levels.append(("S2 SELL Trigger", float(vis["sell_trigger"]), "var(--color-bad)", True))
    if vis.get("btc_ma200"):
        raw_levels.append(("200-Day SMA", float(vis["btc_ma200"]), "var(--color-fg-muted)", False))
    if vis.get("btc_ma50"):
        raw_levels.append(("50-Day SMA", float(vis["btc_ma50"]), "#E3B341", False))
    if vis.get("btc_ma20"):
        raw_levels.append(("20-Day SMA", float(vis["btc_ma20"]), "#9D8CFF", False))
    if vis.get("btc_realized"):
        raw_levels.append(("Realized Price", float(vis["btc_realized"]), "#60A5FA", False))
    raw_levels.append(("BTC Spot Now", spot, "#F0A257", True))
    if vis.get("btc_lth_realized"):
        raw_levels.append(("LTH Cost Basis", float(vis["btc_lth_realized"]), "#3DD5C0", False))

    all_vals = [r["p"] for r in trail]
    all_vals += [r["rp"] for r in trail if r.get("rp")]
    all_vals += [r["ma"] for r in trail if r.get("ma")]
    all_vals += [lvl[1] for lvl in raw_levels]
    ymin, ymax = min(all_vals) * 0.93, max(all_vals) * 1.05
    if ymax <= ymin:
        return ""

    cx0, cy0, cw, ch = 54, 22, 404, 198
    n = len(trail)
    sx = lambda i: cx0 + (i / max(1, n - 1)) * cw
    sy = lambda v: cy0 + (1.0 - (v - ymin) / (ymax - ymin)) * ch

    parts = ['<svg viewBox="0 0 740 302" role="img" aria-label="90-day Bitcoin price vs moving averages, cost-basis ladder, and short-term RSI momentum strip">']

    for step in range(5):
        val = ymin + (ymax - ymin) * (step / 4.0)
        yy = sy(val)
        parts.append(f'<line x1="{cx0}" y1="{yy:.1f}" x2="{cx0 + cw}" y2="{yy:.1f}" stroke="var(--cds-chart-grid)" stroke-width="1"/>')
        parts.append(
            f'<text x="{cx0 - 7}" y="{yy + 3.5:.1f}" text-anchor="end" fill="var(--color-fg-muted)" '
            f'font-size="9.5" font-family="var(--font-mono)">${val / 1000:.0f}k</text>'
        )

    for idx in (0, n // 2, n - 1):
        d = trail[idx]["d"][5:] if len(trail[idx]["d"]) >= 10 else trail[idx]["d"]
        parts.append(
            f'<text x="{sx(idx):.1f}" y="{cy0 + ch + 15}" text-anchor="middle" fill="var(--color-fg-muted)" '
            f'font-size="9.5" font-family="var(--font-mono)">{_e(d)}</text>'
        )

    area_pts = [f"{sx(0):.1f},{cy0 + ch:.1f}"] + [f"{sx(i):.1f},{sy(r['p']):.1f}" for i, r in enumerate(trail)] + [f"{sx(n - 1):.1f},{cy0 + ch:.1f}"]
    parts.append(f'<polygon points="{" ".join(area_pts)}" fill="#F0A257" fill-opacity="0.09"/>')

    ma_pts = [(sx(i), sy(r["ma"])) for i, r in enumerate(trail) if r.get("ma")]
    if len(ma_pts) >= 2:
        parts.append(f'<polyline points="{" ".join(f"{x:.1f},{y:.1f}" for x, y in ma_pts)}" fill="none" stroke="var(--color-fg-muted)" stroke-width="1.5" stroke-dasharray="5 4"/>')

    rp_pts = [(sx(i), sy(r["rp"])) for i, r in enumerate(trail) if r.get("rp")]
    if len(rp_pts) >= 2:
        parts.append(f'<polyline points="{" ".join(f"{x:.1f},{y:.1f}" for x, y in rp_pts)}" fill="none" stroke="#60A5FA" stroke-width="1.5" stroke-opacity="0.9"/>')

    btc_pts = " ".join(f"{sx(i):.1f},{sy(r['p']):.1f}" for i, r in enumerate(trail))
    parts.append(f'<polyline points="{btc_pts}" fill="none" stroke="#F0A257" stroke-width="2.2" stroke-linejoin="round"/>')
    parts.append(f'<circle cx="{sx(n - 1):.1f}" cy="{sy(spot):.1f}" r="4.5" fill="#F0A257" stroke="var(--color-bg)" stroke-width="1.5"/>')

    levels_sorted = sorted(raw_levels, key=lambda item: item[1], reverse=True)
    placed = []
    min_gap = 26.0
    for name, val, color, bold in levels_sorted:
        raw_y = sy(val)
        y_lbl = raw_y
        if placed and y_lbl - placed[-1]["y_lbl"] < min_gap:
            y_lbl = placed[-1]["y_lbl"] + min_gap
        placed.append({"name": name, "val": val, "color": color, "bold": bold, "raw_y": raw_y, "y_lbl": y_lbl})

    max_y = cy0 + ch + 10
    if placed and placed[-1]["y_lbl"] > max_y:
        shift = placed[-1]["y_lbl"] - max_y
        for item in placed:
            item["y_lbl"] -= shift
        for idx in range(len(placed) - 2, -1, -1):
            if placed[idx + 1]["y_lbl"] - placed[idx]["y_lbl"] < min_gap:
                placed[idx]["y_lbl"] = placed[idx + 1]["y_lbl"] - min_gap

    lx_card = 492
    for item in placed:
        ry, ly, col = item["raw_y"], item["y_lbl"], item["color"]
        diff_pct = (item["val"] / spot - 1.0) * 100.0
        diff_s = "SPOT" if abs(diff_pct) < 0.05 else f"{diff_pct:+.0f}%"
        parts.append(
            f'<path d="M{cx0 + cw},{ry:.1f} C{cx0 + cw + 16},{ry:.1f} {lx_card - 16},{ly:.1f} {lx_card - 2},{ly:.1f}" '
            f'fill="none" stroke="{col}" stroke-width="1.15" stroke-opacity="0.7" stroke-dasharray="3 2"/>'
        )
        parts.append(f'<circle cx="{cx0 + cw}" cy="{ry:.1f}" r="2.3" fill="{col}"/>')
        fw = "600" if item["bold"] else "500"
        stroke_box = col if item["bold"] else "var(--color-border-line)"
        parts.append(
            f'<rect x="{lx_card}" y="{ly - 10.5:.1f}" width="236" height="21" rx="6" '
            f'fill="var(--color-bg)" stroke="{stroke_box}" stroke-width="1"/>'
        )
        parts.append(f'<circle cx="{lx_card + 10}" cy="{ly:.1f}" r="3" fill="{col}"/>')
        parts.append(f'<text x="{lx_card + 20}" y="{ly + 3.5:.1f}" fill="var(--color-fg)" font-size="10.2" font-weight="{fw}">{_e(item["name"])}</text>')
        parts.append(
            f'<text x="{lx_card + 174}" y="{ly + 3.5:.1f}" text-anchor="end" fill="var(--color-fg)" font-size="10.2" '
            f'font-weight="{fw}" font-family="var(--font-mono)">{_e(_usd(item["val"]))}</text>'
        )
        parts.append(
            f'<text x="{lx_card + 228}" y="{ly + 3.5:.1f}" text-anchor="end" fill="{col}" font-size="9.5" '
            f'font-family="var(--font-mono)">{_e(diff_s)}</text>'
        )

    # Bottom Strip: Short-Term Technical Pulse (RSI-14 bar + MA Cross + 30d Range)
    sy0 = 250
    parts.append(f'<line x1="12" y1="{sy0 - 6}" x2="728" y2="{sy0 - 6}" stroke="var(--color-border-line)"/>')
    rsi = vis.get("rsi14")
    rsi_f = max(0.0, min(100.0, float(rsi))) if rsi is not None else 50.0
    rsi_lbl = "OVERSOLD" if rsi_f < 30 else "OVERBOUGHT" if rsi_f > 70 else "NEUTRAL"
    rsi_col = "var(--color-ok)" if rsi_f < 30 else "var(--color-bad)" if rsi_f > 70 else "var(--color-fg)"
    parts.append(f'<text x="14" y="{sy0 + 13}" fill="var(--color-fg-muted)" font-size="9.5" font-family="var(--font-mono)" letter-spacing="0.12em">SHORT-TERM RSI(14)</text>')
    parts.append(f'<text x="152" y="{sy0 + 13}" fill="{rsi_col}" font-size="11.5" font-weight="600" font-family="var(--font-mono)">{_e(f"{rsi_f:.1f}" if rsi is not None else "n/a")} ({rsi_lbl})</text>')
    # RSI gauge track (0-30 green/oversold, 30-70 neutral, 70-100 red/overbought)
    rx0, rw = 14, 266
    parts.append(f'<rect x="{rx0}" y="{sy0 + 22}" width="{rw * 0.30:.1f}" height="8" rx="4" fill="var(--color-ok)" fill-opacity="0.35"/>')
    parts.append(f'<rect x="{rx0 + rw * 0.30:.1f}" y="{sy0 + 22}" width="{rw * 0.40:.1f}" height="8" fill="var(--color-border-line)"/>')
    parts.append(f'<rect x="{rx0 + rw * 0.70:.1f}" y="{sy0 + 22}" width="{rw * 0.30:.1f}" height="8" rx="4" fill="var(--color-bad)" fill-opacity="0.35"/>')
    parts.append(f'<circle cx="{rx0 + (rsi_f / 100.0) * rw:.1f}" cy="{sy0 + 26}" r="5" fill="{rsi_col}" stroke="var(--color-bg)" stroke-width="1.5"/>')
    parts.append(f'<text x="{rx0}" y="{sy0 + 43}" fill="var(--color-fg-muted)" font-size="8.5" font-family="var(--font-mono)">0</text>')
    parts.append(f'<text x="{rx0 + rw * 0.30:.1f}" y="{sy0 + 43}" text-anchor="middle" fill="var(--color-fg-muted)" font-size="8.5" font-family="var(--font-mono)">30</text>')
    parts.append(f'<text x="{rx0 + rw * 0.70:.1f}" y="{sy0 + 43}" text-anchor="middle" fill="var(--color-fg-muted)" font-size="8.5" font-family="var(--font-mono)">70</text>')
    parts.append(f'<text x="{rx0 + rw}" y="{sy0 + 43}" text-anchor="end" fill="var(--color-fg-muted)" font-size="8.5" font-family="var(--font-mono)">100</text>')

    # Moving average distances + 50/200 cross chip
    gc = vis.get("golden_cross")
    cross_s = "GOLDEN CROSS (50D > 200D)" if gc else "DEATH CROSS (50D < 200D)"
    cross_c = "var(--color-ok)" if gc else "var(--color-bad)"
    parts.append(f'<text x="310" y="{sy0 + 13}" fill="var(--color-fg-muted)" font-size="9.5" font-family="var(--font-mono)" letter-spacing="0.12em">MA STRUCTURE</text>')
    parts.append(f'<text x="310" y="{sy0 + 30}" fill="{cross_c}" font-size="11" font-weight="600" font-family="var(--font-mono)">{_e(cross_s)}</text>')
    parts.append(
        f'<text x="310" y="{sy0 + 45}" fill="var(--color-fg-muted)" font-size="9.8" font-family="var(--font-mono)">'
        f'20D {_e(_sp(vis.get("vs_20d_pct")))} · 50D {_e(_sp(vis.get("vs_50d_pct")))} · 200D {_e(_sp(vis.get("btc_vs_200d")))}</text>'
    )

    # 30d Range
    parts.append(f'<text x="596" y="{sy0 + 13}" fill="var(--color-fg-muted)" font-size="9.5" font-family="var(--font-mono)" letter-spacing="0.12em">30D RANGE</text>')
    parts.append(f'<text x="596" y="{sy0 + 30}" fill="var(--color-fg)" font-size="11" font-weight="600" font-family="var(--font-mono)">{_e(_usd(vis.get("btc_lo30")))} - {_e(_usd(vis.get("btc_hi30")))}</text>')
    parts.append(f'<text x="596" y="{sy0 + 45}" fill="var(--color-fg-muted)" font-size="9.8" font-family="var(--font-mono)">90d mom: {_e(_sp(vis.get("return_90d_pct")))}</text>')

    parts.append("</svg>")
    return _wrap_viz(
        "Short-Term Technicals & Bitcoin Valuation Ladder",
        "90d price · 20D/50D/200D SMA · Cost basis · RSI(14)",
        "".join(parts),
        "Combines short-term technical resistance/momentum (20D/50D SMA, RSI-14, 30d range) with medium-term network cost basis (Realized Price, LTH, 200D SMA).",
    )


def svg_ecosystem_flow(vis):
    """Visual 04: ETH vs SOL capital/fee flow meters + cross-asset drawdown comparison."""
    eco = vis.get("ecosystem") or {}
    assets = vis.get("assets") or {}
    metrics = [
        ("DeFi TVL", eco.get("eth_tvl"), eco.get("sol_tvl")),
        ("Stablecoins", eco.get("eth_stables"), eco.get("sol_stables")),
        ("30d DEX Vol", eco.get("eth_dex_30d"), eco.get("sol_dex_30d")),
        ("30d App Fees", eco.get("eth_app_fees_30d"), eco.get("sol_app_fees_30d")),
    ]
    parts = [
        '<svg viewBox="0 0 740 218" role="img" aria-label="Ethereum versus Solana fundamental flows and BTC ETH SOL drawdown comparison">',
        '<text x="10" y="18" fill="var(--color-fg)" font-size="10" font-weight="600" font-family="var(--font-mono)" letter-spacing="0.12em">ETH VS SOL ON-CHAIN ACTIVITY</text>',
        '<circle cx="298" cy="14" r="4" fill="#9D8CFF"/>'
        '<text x="307" y="18" fill="var(--color-fg-muted)" font-size="10" font-family="var(--font-mono)">ETH</text>'
        '<circle cx="348" cy="14" r="4" fill="#3DD5C0"/>'
        '<text x="357" y="18" fill="var(--color-fg-muted)" font-size="10" font-family="var(--font-mono)">SOL</text>',
    ]
    bx, bw = 104, 212
    for idx, (label, ev, sv) in enumerate(metrics):
        y = 40 + idx * 45
        ev_f = float(ev) if ev is not None else 0.0
        sv_f = float(sv) if sv is not None else 0.0
        hi = max(ev_f, sv_f, 1.0)
        parts.append(f'<text x="10" y="{y + 13}" fill="var(--color-fg-muted)" font-size="11">{_e(label)}</text>')
        ew = max(2.0, (ev_f / hi) * bw) if ev is not None else 0.0
        parts.append(f'<rect x="{bx}" y="{y}" width="{bw}" height="9" rx="4.5" fill="var(--color-border-line)"/>')
        if ew > 0:
            parts.append(f'<rect x="{bx}" y="{y}" width="{ew:.1f}" height="9" rx="4.5" fill="#9D8CFF"/>')
        parts.append(f'<text x="{bx + bw + 8}" y="{y + 8}" fill="var(--color-fg)" font-size="10.5" font-family="var(--font-mono)">{_e(_usd(ev))}</text>')
        sw = max(2.0, (sv_f / hi) * bw) if sv is not None else 0.0
        parts.append(f'<rect x="{bx}" y="{y + 14}" width="{bw}" height="9" rx="4.5" fill="var(--color-border-line)"/>')
        if sw > 0:
            parts.append(f'<rect x="{bx}" y="{y + 14}" width="{sw:.1f}" height="9" rx="4.5" fill="#3DD5C0"/>')
        parts.append(f'<text x="{bx + bw + 8}" y="{y + 22}" fill="var(--color-fg-muted)" font-size="10.5" font-family="var(--font-mono)">{_e(_usd(sv))}</text>')

    parts.append('<line x1="416" y1="10" x2="416" y2="206" stroke="var(--color-border-line)"/>')

    rx = 438
    parts.append(
        f'<text x="{rx}" y="18" fill="var(--color-fg)" font-size="10" font-weight="600" font-family="var(--font-mono)" letter-spacing="0.12em">CYCLE DRAWDOWN &amp; 30D MOVE</text>'
    )
    palette = {"BTC": "#F0A257", "ETH": "#9D8CFF", "SOL": "#3DD5C0"}
    bar_x, bar_w = rx + 42, 188
    for idx, sym in enumerate(("BTC", "ETH", "SOL")):
        y = 48 + idx * 54
        info = assets.get(sym) or {}
        ath = info.get("from_ath")
        c30 = info.get("chg_30d")
        col = palette[sym]
        parts.append(f'<text x="{rx}" y="{y + 15}" fill="{col}" font-size="12" font-weight="600" font-family="var(--font-mono)">{sym}</text>')
        ath_mag = min(100.0, abs(float(ath))) if ath is not None else 0.0
        parts.append(f'<rect x="{bar_x}" y="{y}" width="{bar_w}" height="10" rx="5" fill="var(--color-border-line)"/>')
        parts.append(f'<rect x="{bar_x}" y="{y}" width="{max(2.0, ath_mag / 100.0 * bar_w):.1f}" height="10" rx="5" fill="{col}" fill-opacity="0.38"/>')
        parts.append(f'<text x="{bar_x + bar_w + 8}" y="{y + 9}" fill="var(--color-fg-muted)" font-size="10" font-family="var(--font-mono)">ATH {_e(_sp(ath, 0))}</text>')
        c30_mag = min(100.0, abs(float(c30))) if c30 is not None else 0.0
        c30_col = "var(--color-ok)" if (c30 is not None and float(c30) >= 0) else col
        parts.append(f'<rect x="{bar_x}" y="{y + 15}" width="{bar_w}" height="10" rx="5" fill="var(--color-border-line)"/>')
        parts.append(f'<rect x="{bar_x}" y="{y + 15}" width="{max(2.0, c30_mag / 100.0 * bar_w):.1f}" height="10" rx="5" fill="{c30_col}"/>')
        parts.append(f'<text x="{bar_x + bar_w + 8}" y="{y + 24}" fill="var(--color-fg)" font-size="10" font-family="var(--font-mono)">30d {_e(_sp(c30, 0))}</text>')
    parts.append("</svg>")
    return _wrap_viz(
        "Cross-Chain Capital Flow & Cycle Drawdowns",
        "ETH vs SOL ecosystem · BTC/ETH/SOL beta",
        "".join(parts),
        "Proportional comparison of Ethereum and Solana DeFi liquidity, fees, and volume alongside 30-day momentum and peak-to-trough drawdowns.",
    )


def svg_positioning_flow(vis):
    """Visual 05: Fear & Greed semicircular gauge + OKX Funding diverging bars + DVOL."""
    fng_val = vis.get("fng_value")
    fng_f = max(0.0, min(100.0, float(fng_val))) if fng_val is not None else 50.0
    fng_lbl = vis.get("fng_label") or "Neutral"
    avg30 = vis.get("fng_avg_30d")

    cx, cy, r = 136, 134, 84

    def arc_pt(val, rad=r):
        ang = math.pi * (1.0 - max(0.0, min(100.0, val)) / 100.0)
        return cx + rad * math.cos(ang), cy - rad * math.sin(ang)

    def arc_seg(v1, v2, color):
        x1, y1 = arc_pt(v1)
        x2, y2 = arc_pt(v2)
        return f'<path d="M{x1:.1f},{y1:.1f} A{r},{r} 0 0,1 {x2:.1f},{y2:.1f}" fill="none" stroke="{color}" stroke-width="14" stroke-linecap="butt"/>'

    parts = [
        '<svg viewBox="0 0 740 206" role="img" aria-label="Fear and Greed gauge, perpetual funding flow, and implied volatility">',
        '<text x="16" y="18" fill="var(--color-fg)" font-size="10" font-weight="600" font-family="var(--font-mono)" letter-spacing="0.12em">SENTIMENT GAUGE</text>',
        arc_seg(0, 25, "var(--color-bad)"),
        arc_seg(25, 45, "var(--color-warn)"),
        arc_seg(45, 55, "var(--color-border-line)"),
        arc_seg(55, 75, "#3DD5C0"),
        arc_seg(75, 100, "var(--color-ok)"),
    ]
    if avg30 is not None:
        tx1, ty1 = arc_pt(float(avg30), r - 12)
        tx2, ty2 = arc_pt(float(avg30), r + 12)
        parts.append(f'<line x1="{tx1:.1f}" y1="{ty1:.1f}" x2="{tx2:.1f}" y2="{ty2:.1f}" stroke="var(--color-fg)" stroke-width="1.5" stroke-dasharray="2 2"/>')

    nx, ny = arc_pt(fng_f, r - 16)
    parts.append(f'<line x1="{cx}" y1="{cy}" x2="{nx:.1f}" y2="{ny:.1f}" stroke="var(--color-fg)" stroke-width="2.5" stroke-linecap="round"/>')
    parts.append(f'<circle cx="{cx}" cy="{cy}" r="5" fill="var(--color-fg)"/>')
    parts.append(f'<text x="{cx - r - 2}" y="{cy + 16}" text-anchor="middle" fill="var(--color-fg-muted)" font-size="9.5" font-family="var(--font-mono)">0</text>')
    parts.append(f'<text x="{cx + r + 2}" y="{cy + 16}" text-anchor="middle" fill="var(--color-fg-muted)" font-size="9.5" font-family="var(--font-mono)">100</text>')
    parts.append(f'<text x="{cx}" y="{cy + 34}" text-anchor="middle" fill="var(--color-fg)" font-size="24" font-weight="600" font-family="var(--font-anthropic-serif)">{_e(int(round(fng_f)) if fng_val is not None else "n/a")}</text>')
    sub_fng = f"{fng_lbl} · 30d avg {float(avg30):.0f}" if avg30 is not None else fng_lbl
    parts.append(f'<text x="{cx}" y="{cy + 53}" text-anchor="middle" fill="var(--color-fg-muted)" font-size="10.5" font-family="var(--font-mono)">{_e(sub_fng)}</text>')

    parts.append('<line x1="278" y1="10" x2="278" y2="194" stroke="var(--color-border-line)"/>')

    rx = 300
    parts.append(f'<text x="{rx}" y="18" fill="var(--color-fg)" font-size="10" font-weight="600" font-family="var(--font-mono)" letter-spacing="0.12em">OKX 7D FUNDING (ANNUALIZED)</text>')
    funding = vis.get("funding") or {}
    f_vals = [abs(float(v)) for v in funding.values() if v is not None]
    f_scale = max(25.0, max(f_vals) * 1.15 if f_vals else 25.0)
    mid_x, half_w = 500, 140
    parts.append(f'<line x1="{mid_x}" y1="30" x2="{mid_x}" y2="112" stroke="var(--color-fg-muted)" stroke-opacity="0.55" stroke-dasharray="3 3"/>')
    parts.append(f'<text x="{mid_x}" y="124" text-anchor="middle" fill="var(--color-fg-muted)" font-size="9" font-family="var(--font-mono)">0%</text>')
    for idx, sym in enumerate(("BTC", "ETH", "SOL")):
        y = 38 + idx * 26
        val = funding.get(sym)
        parts.append(f'<text x="{rx}" y="{y + 10}" fill="var(--color-fg-muted)" font-size="11" font-family="var(--font-mono)">{sym}</text>')
        parts.append(f'<rect x="{mid_x - half_w}" y="{y + 2}" width="{half_w * 2}" height="9" rx="4.5" fill="var(--color-border-line)" fill-opacity="0.5"/>')
        if val is not None:
            fv = float(val)
            bw = max(2.5, min(half_w, abs(fv) / f_scale * half_w))
            col = "var(--color-ok)" if fv >= 0 else "var(--color-bad)"
            bx = mid_x if fv >= 0 else mid_x - bw
            parts.append(f'<rect x="{bx:.1f}" y="{y + 2}" width="{bw:.1f}" height="9" rx="4.5" fill="{col}"/>')
        parts.append(f'<text x="726" y="{y + 10}" text-anchor="end" fill="var(--color-fg)" font-size="10.5" font-family="var(--font-mono)">{_e(_sp(val, 1))}</text>')

    dvol = vis.get("dvol") or {}
    parts.append(f'<text x="{rx}" y="148" fill="var(--color-fg)" font-size="10" font-weight="600" font-family="var(--font-mono)" letter-spacing="0.12em">IMPLIED VOL (DVOL) &amp; POSITIONING</text>')
    for idx, (lbl, val, col) in enumerate((("BTC DVOL", dvol.get("BTC"), "#F0A257"), ("ETH DVOL", dvol.get("ETH"), "#9D8CFF"))):
        x0 = rx + idx * 142
        parts.append(f'<text x="{x0}" y="168" fill="var(--color-fg-muted)" font-size="10" font-family="var(--font-mono)">{lbl}</text>')
        parts.append(f'<text x="{x0 + 124}" y="168" text-anchor="end" fill="var(--color-fg)" font-size="11" font-weight="600" font-family="var(--font-mono)">{_e(f"{float(val):.0f}" if val is not None else "n/a")}</text>')
        parts.append(f'<rect x="{x0}" y="176" width="124" height="8" rx="4" fill="var(--color-border-line)"/>')
        if val is not None:
            vw = max(2.0, min(124.0, float(val) / 100.0 * 124.0))
            parts.append(f'<rect x="{x0}" y="176" width="{vw:.1f}" height="8" rx="4" fill="{col}"/>')

    ls = vis.get("btc_ls_ratio")
    ls_x = rx + 288
    parts.append(f'<text x="{ls_x}" y="168" fill="var(--color-fg-muted)" font-size="10" font-family="var(--font-mono)">BTC L/S</text>')
    parts.append(f'<text x="{ls_x + 138}" y="168" text-anchor="end" fill="var(--color-fg)" font-size="11" font-weight="600" font-family="var(--font-mono)">{_e(f"{float(ls):.2f}x" if ls is not None else "n/a")}</text>')
    parts.append(f'<rect x="{ls_x}" y="176" width="138" height="8" rx="4" fill="var(--color-bad)" fill-opacity="0.65"/>')
    if ls is not None and float(ls) > 0:
        long_share = float(ls) / (1.0 + float(ls))
        parts.append(f'<rect x="{ls_x}" y="176" width="{long_share * 138:.1f}" height="8" rx="4" fill="var(--color-ok)"/>')

    parts.append("</svg>")
    return _wrap_viz(
        "Sentiment, Perpetual Funding & Volatility Flow",
        "Fear & Greed · OKX perps · Deribit DVOL",
        "".join(parts),
        "Left: Fear & Greed reading vs 30-day average tick. Right: annualized perp funding flow around zero, 30-day implied volatility, and OKX BTC long/short account balance.",
    )


def svg_s2_decision_flow(vis):
    """Visual 06: Live S2 systematic rule decision flowchart tracing today's gates -> action."""
    action = str(vis.get("action") or "WAIT").upper()
    trend_up = bool(vis.get("trend_up"))
    rec_on = bool(vis.get("recovery_flag"))
    stay_in = trend_up or rec_on
    vs200 = vis.get("btc_vs_200d")
    va = float(vis["value_axis"]) if vis.get("value_axis") is not None else 0.0
    fa = float(vis["flow_axis"]) if vis.get("flow_axis") is not None else 0.0
    va_ok = va >= 65.0
    fa_ok = fa >= 50.0

    t_col = "var(--color-ok)" if trend_up else "var(--color-bad)"
    r_col = "var(--color-ok)" if rec_on else "var(--color-fg-muted)"
    gate_col = "var(--color-ok)" if stay_in else "var(--color-warn)"

    t_dash = '' if trend_up else ' stroke-dasharray="4 3"'
    r_dash = '' if rec_on else ' stroke-dasharray="4 3"'
    parts = [
        '<svg viewBox="0 0 740 218" role="img" aria-label="Live S2 rule decision flowchart showing trend gate, recovery flag gate, and active action">',
        f'<rect x="10" y="14" width="234" height="84" rx="10" fill="var(--color-bg)" stroke="{t_col}" stroke-width="1.3"/>',
        '<text x="22" y="34" fill="var(--color-fg-muted)" font-size="9.5" font-family="var(--font-mono)" letter-spacing="0.14em">GATE 1 · 200D TREND</text>',
        f'<text x="232" y="34" text-anchor="end" fill="{t_col}" font-size="10" font-weight="600" font-family="var(--font-mono)">{"UPTREND" if trend_up else "DOWNTREND"}</text>',
        f'<text x="22" y="61" fill="var(--color-fg)" font-size="20" font-weight="600" font-family="var(--font-anthropic-serif)">{_e(_sp(vs200, 1))}</text>',
        f'<text x="118" y="60" fill="var(--color-fg-muted)" font-size="10.5">vs 200D SMA ({_e(_usd(vis.get("btc_ma200")))})</text>',
        '<text x="22" y="82" fill="var(--color-fg-muted)" font-size="10" font-family="var(--font-mono)">Band: +2% enter · -2% exit</text>',

        f'<rect x="10" y="118" width="234" height="86" rx="10" fill="var(--color-bg)" stroke="{r_col}" stroke-width="1.2"/>',
        '<text x="22" y="138" fill="var(--color-fg-muted)" font-size="9.5" font-family="var(--font-mono)" letter-spacing="0.14em">GATE 2 · RECOVERY FLAG</text>',
        f'<text x="232" y="138" text-anchor="end" fill="{r_col}" font-size="10" font-weight="600" font-family="var(--font-mono)">{"ON" if rec_on else "OFF"}</text>',
        # Mini Value progress bar
        f'<text x="22" y="160" fill="var(--color-fg-muted)" font-size="10" font-family="var(--font-mono)">Value {va:.0f}/65</text>',
        '<rect x="104" y="152" width="90" height="8" rx="4" fill="var(--color-border-line)"/>',
        f'<rect x="104" y="152" width="{min(90.0, va / 100.0 * 90.0):.1f}" height="8" rx="4" fill="{"var(--color-ok)" if va_ok else "var(--color-warn)"}"/>',
        f'<line x1="{104 + 65 / 100.0 * 90:.1f}" y1="150" x2="{104 + 65 / 100.0 * 90:.1f}" y2="162" stroke="var(--color-fg)" stroke-width="1"/>',
        f'<text x="234" y="160" text-anchor="end" fill="{"var(--color-ok)" if va_ok else "var(--color-bad)"}" font-size="10" font-family="var(--font-mono)">{"PASS" if va_ok else "NO"}</text>',
        # Mini Flow progress bar
        f'<text x="22" y="185" fill="var(--color-fg-muted)" font-size="10" font-family="var(--font-mono)">Flow {fa:.0f}/50</text>',
        '<rect x="104" y="177" width="90" height="8" rx="4" fill="var(--color-border-line)"/>',
        f'<rect x="104" y="177" width="{min(90.0, fa / 100.0 * 90.0):.1f}" height="8" rx="4" fill="{"var(--color-ok)" if fa_ok else "var(--color-bad)"}"/>',
        f'<line x1="{104 + 50 / 100.0 * 90:.1f}" y1="175" x2="{104 + 50 / 100.0 * 90:.1f}" y2="187" stroke="var(--color-fg)" stroke-width="1"/>',
        f'<text x="234" y="185" text-anchor="end" fill="{"var(--color-ok)" if fa_ok else "var(--color-bad)"}" font-size="10" font-family="var(--font-mono)">{"PASS" if fa_ok else "NO"}</text>',

        f'<path d="M244,56 C272,56 274,98 302,98" fill="none" stroke="{t_col}" stroke-width="{"2" if trend_up else "1.2"}"{t_dash}/>',
        f'<path d="M244,161 C272,161 274,118 302,118" fill="none" stroke="{r_col}" stroke-width="{"2" if rec_on else "1.2"}"{r_dash}/>',

        f'<rect x="302" y="68" width="144" height="80" rx="12" fill="var(--color-bg)" stroke="{gate_col}" stroke-width="1.5"/>',
        '<text x="374" y="90" text-anchor="middle" fill="var(--color-fg-muted)" font-size="9.5" font-family="var(--font-mono)" letter-spacing="0.14em">S2 OR GATE</text>',
        '<text x="374" y="111" text-anchor="middle" fill="var(--color-fg)" font-size="12" font-weight="600">Trend OR Flag?</text>',
        f'<text x="374" y="132" text-anchor="middle" fill="{gate_col}" font-size="11" font-weight="600" font-family="var(--font-mono)">{"YES -> 100% BTC" if stay_in else "NO -> 0% BTC"}</text>',
    ]

    actions = [
        ("BUY", "Enter 100% BTC", "var(--color-ok)"),
        ("HOLD", "Stay 100% BTC", "var(--color-fg)"),
        ("SELL", "Exit to 0% BTC", "var(--color-bad)"),
        ("WAIT", "Stay 0% Cash", "var(--color-warn)"),
    ]
    for idx, (act, desc, col) in enumerate(actions):
        y = 14 + idx * 49
        ym = y + 20
        is_on = act == action
        stroke = col if is_on else "var(--color-border-line)"
        op = "1" if is_on else "0.42"
        dash_attr = '' if is_on else ' stroke-dasharray="3 3"'
        parts.append(
            f'<path d="M446,108 C472,108 474,{ym} 504,{ym}" fill="none" stroke="{col if is_on else "var(--color-border-line)"}" '
            f'stroke-width="{"2.2" if is_on else "1"}"{dash_attr}/>'
        )
        parts.append(
            f'<g opacity="{op}">'
            f'<rect x="504" y="{y}" width="226" height="40" rx="9" fill="var(--color-bg)" stroke="{stroke}" stroke-width="{"1.8" if is_on else "1"}"/>'
            f'<circle cx="520" cy="{ym}" r="4.5" fill="{col if is_on else "var(--color-border-line)"}"/>'
            f'<text x="534" y="{ym + 4}" fill="{col if is_on else "var(--color-fg)"}" font-size="13.5" font-weight="600" font-family="var(--font-anthropic-serif)">{act}</text>'
            f'<text x="718" y="{ym + 3.5}" text-anchor="end" fill="var(--color-fg-muted)" font-size="10.5" font-family="var(--font-mono)">{_e(desc)}</text>'
            f'</g>'
        )
    parts.append("</svg>")

    trig_cap = (
        f"Active path highlighted: {action}. Next BUY trigger is a daily UTC close above {_usd(vis.get('buy_trigger'))} or Recovery flag ON."
        if vis.get("buy_trigger")
        else f"Active path highlighted: {action}. Next SELL trigger is a daily UTC close below {_usd(vis.get('sell_trigger'))} with Recovery flag off."
        if vis.get("sell_trigger")
        else f"Active path highlighted: {action}."
    )
    return _wrap_viz(
        "Systematic S2 Decision Flow (AI Agent Gate)",
        f"Live evaluation -> {action}",
        "".join(parts),
        trig_cap + " Benchmark rule shown for AI-agent & educational tracking only, not investment advice.",
    )
