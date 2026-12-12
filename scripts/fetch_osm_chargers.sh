#!/usr/bin/env bash
# Refresh OpenStreetMap charging stations for the app's bounding box (Overpass API).
set -euo pipefail
cd "$(dirname "$0")/.."
for u in https://overpass-api.de/api/interpreter https://z.overpass-api.de/api/interpreter https://overpass.private.coffee/api/interpreter; do
  if curl -sf -m 200 -A "purvanchal-ev-chargers (github.com/markandey/purvanchal-ev-chargers)" --data-urlencode data@scripts/overpass.ql "$u" -o research/osm.tmp.json \
     && grep -q '"elements"' research/osm.tmp.json; then mv research/osm.tmp.json research/osm.json; echo "OK from $u"; exit 0; fi
  echo "failed: $u"; sleep 5
done
exit 1
