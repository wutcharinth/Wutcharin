#!/usr/bin/env bash
# Daily refresh: pull data, write the brief, publish into the site's data folder.
# Usage: bash pipeline/run_daily.sh            (run from the repo root)
# Env:   SITE_DATA      where the site reads its JSON (default: site/data)
#        GEMINI_API_KEY optional; enables the Gemini-written brief with Google Search news
#        BRIEF_MODEL    optional; default gemini-3.8-flash
set -euo pipefail
cd "$(dirname "$0")/.."
SITE_DATA="${SITE_DATA:-site/data}"
SITE_DIR="${SITE_DIR:-$(dirname "$SITE_DATA")}"
OUT="$(mktemp -d)"
export EMBED_CODE=0   # keep the JSON files small (the script is in the repo anyway)

echo "== 1/4 refresh (5-8 minutes)"
if ! python3 pipeline/refresh.py "$OUT" > "$OUT/summary.json"; then
  echo "refresh failed once; retrying in 2 minutes" >&2
  sleep 120
  python3 pipeline/refresh.py "$OUT" > "$OUT/summary.json"
fi

echo "== 2/4 brief"
python3 pipeline/brief.py "$OUT/summary.json" "$OUT/daily_brief.json"

echo "== 3/4 publish to $SITE_DATA"
python3 pipeline/publish.py "$OUT" "$SITE_DATA"

echo "== 4/4 daily memo archive in $SITE_DIR/memo"
python3 pipeline/memo.py "$OUT/summary.json" "$OUT/daily_brief.json" "$SITE_DIR"

python3 - "$OUT/summary.json" <<'PY'
import json, sys
s = json.load(open(sys.argv[1]))
a, m = s["agent_signal"], s["market_map"]
print(f"AGENT {a['action']} - {a['reason']}")
print(f"MAP {m['regime']} - cheap & fearful {m['value_axis']:.0f}, money coming back {m['flow_axis']:.0f} - Recovery flag {'ON' if m['recovery_flag'] else 'off'}")
for w in s.get("warnings", []):
    print("WARN", w)
PY
