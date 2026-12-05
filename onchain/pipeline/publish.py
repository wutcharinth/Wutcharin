#!/usr/bin/env python3
"""Copy this run's files into the site's data folder and append today's agent decision to the log.

Usage: python3 publish.py OUT_DIR SITE_DATA_DIR

- A file with zero rows (a source failed) never replaces yesterday's good file.
- decision_log.json gets one row per Bangkok day (id = YYYY-MM-DD). An existing day is never overwritten.
- Writes _status.json with the run time and anything skipped.
"""
import json, os, sys, glob, datetime as dt

OUT, DATA = sys.argv[1], sys.argv[2]
os.makedirs(DATA, exist_ok=True)
BKK = dt.timezone(dt.timedelta(hours=7))
now = dt.datetime.now(dt.timezone.utc)
today = now.astimezone(BKK).date().isoformat()

copied, skipped = [], []
for path in sorted(glob.glob(os.path.join(OUT, "*.json"))):
    name = os.path.basename(path)
    if name in ("summary.json",):
        continue
    try:
        doc = json.load(open(path))
    except Exception as e:
        skipped.append(f"{name} (unreadable: {e})")
        continue
    if not isinstance(doc, dict) or not doc.get("rows"):
        skipped.append(f"{name} (no rows this run, kept the previous file)")
        continue
    tmp = os.path.join(DATA, name + ".tmp")
    json.dump(doc, open(tmp, "w"), separators=(",", ":"), ensure_ascii=False)
    os.replace(tmp, os.path.join(DATA, name))
    copied.append(name)

# decision log
log_path = os.path.join(DATA, "decision_log.json")
log = json.load(open(log_path)) if os.path.exists(log_path) else {"rows": [], "meta": []}
ids = {r["id"] for r in log["rows"]}
sig_path, mm_path = os.path.join(OUT, "agent_signal.json"), os.path.join(OUT, "market_map.json")
if today not in ids and os.path.exists(sig_path) and os.path.exists(mm_path):
    a = json.load(open(sig_path))["rows"][0]
    m = json.load(open(mm_path))["rows"][0]
    log["rows"].append({
        "id": today, "decided_on_close": a["date"], "action": a["action"],
        "current_exposure_pct": a["current_exposure_pct"], "target_exposure_pct": a["target_exposure_pct"],
        "btc_close": a["btc_close"], "ma200": a["ma200"], "buy_trigger_price": a["buy_trigger_price"],
        "sell_trigger_price": a["sell_trigger_price"], "recovery_flag": a["recovery_flag"], "regime": m["regime"],
        "value_axis": m["value_axis"], "flow_axis": m["flow_axis"], "reason": a["reason"],
        "recorded_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"), "recorded_by": "pipeline/publish.py"})
    log["rows"].sort(key=lambda r: r["id"])
    log["meta"] = [{"label": "Inputs", "value": "One row per Bangkok day, appended by pipeline/publish.py; never overwritten"}]
    json.dump(log, open(log_path, "w"), indent=1)
    copied.append("decision_log.json (+1 row)")

json.dump({"refreshed_at_utc": now.strftime("%Y-%m-%d %H:%M"), "bangkok_date": today, "copied": copied, "skipped": skipped},
          open(os.path.join(DATA, "_status.json"), "w"), indent=1)
print(json.dumps({"copied": len(copied), "skipped": skipped}))
