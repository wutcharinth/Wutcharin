#!/usr/bin/env bash
# Daily refresh: pull data, write the brief, publish into the site's data folder.
# Usage: bash pipeline/run_daily.sh            (run from the repo root)
# Env:   SITE_DATA      where the site reads its JSON (default: site/data)
#        ANTHROPIC_API_KEY  optional; enables the Claude-written brief with news
#        BRIEF_MODEL    optional; default claude-sonnet-5-5
set -euo pipefail
cd "$(dirname "$0")/.."
SITE_DATA="${SITE_DATA:-site/data}"
OUT="$(mktemp -d)"
export EMBED_CODE=0   # keep the JSON files small (the script is in the repo anyway)

echo "== 1/3 refresh (5-8 minutes)"
if ! python3 pipeline/refresh.py "$OUT" > "$OUT/summary.json"; then
  echo "refresh failed once; retrying in 2 minutes" >&2
  sleep 120
  python3 pipeline/refresh.py "$OUT" > "$OUT/summary.json"
fi

echo "== 2/3 brief"
python3 pipeline/brief.py "$OUT/summary.json" "$OUT/daily_brief.json"

echo "== 3/3 publish to $SITE_DATA"
python3 pipeline/publish.py "$OUT" "$SITE_DATA"

python3 - "$OUT/summary.json" <<'PY'
import json, sys
s = json.load(open(sys.argv[1]))
a, m = s["agent_signal"], s["market_map"]
print(f"AGENT {a['action']} - {a['reason']}")
print(f"MAP {m['regime']} - cheap & fearful {m['value_axis']:.0f}, money coming back {m['flow_axis']:.0f} - Recovery flag {'ON' if m['recovery_flag'] else 'off'}")
for w in s.get("warnings", []):
    print("WARN", w)
PY
