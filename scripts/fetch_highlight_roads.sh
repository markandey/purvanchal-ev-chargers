#!/usr/bin/env bash
# Download OpenStreetMap highway geometries for the yellow highlight layer via the Overpass API.
# Writes research/osm_highlight_raw.json (raw Overpass JSON with tags + geometry).
# Selection (bbox = app region, lon 80.6-85.6, lat 24.7-27.5):
#   * Purvanchal Expressway: ways whose name / name:en contains "Purvanchal Expressway"
#   * NH 24: highway ways whose ref contains NH24 / NH 24 / NH-24 (as a whole number)
#   * Divided / dual carriageways: motorway, trunk, primary ways with oneway=yes (each direction mapped
#     separately), plus secondary ways that are oneway AND carry an NH/SH ref (clearly divided highways)
# Then run: python3 scripts/build_highlight_roads.py
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p research
Q='[out:json][timeout:300];
(
  way["highway"]["name"~"Purvanchal Expressway",i](24.7,80.6,27.5,85.6);
  way["highway"]["name:en"~"Purvanchal Expressway",i](24.7,80.6,27.5,85.6);
  way["highway"]["ref"~"(^|; ?)NH ?-? ?24( *;|$)",i](24.7,80.6,27.5,85.6);
  way["highway"~"^(motorway|trunk|primary)$"]["oneway"~"^(yes|1|-1)$"](24.7,80.6,27.5,85.6);
  way["highway"~"^(motorway|trunk|primary)$"]["dual_carriageway"="yes"](24.7,80.6,27.5,85.6);
  way["highway"="secondary"]["oneway"~"^(yes|1|-1)$"]["ref"~"(^|; ?)(NH|SH)"](24.7,80.6,27.5,85.6);
);
out tags geom;'
for u in https://overpass.private.coffee/api/interpreter https://maps.mail.ru/osm/tools/overpass/api/interpreter https://overpass-api.de/api/interpreter; do
  for try in 1 2; do
    if curl -sf -m 300 -A "purvanchal-ev-chargers (github.com/markandey/purvanchal-ev-chargers)" --data-urlencode "data=$Q" "$u" -o research/osm_highlight_raw.tmp.json        && python3 -c "import json,sys; d=json.load(open('research/osm_highlight_raw.tmp.json')); sys.exit(1 if 'remark' in d or not d.get('elements') else 0)"; then
      mv research/osm_highlight_raw.tmp.json research/osm_highlight_raw.json
      echo "ok from $u: $(python3 -c "import json; print(len(json.load(open('research/osm_highlight_raw.json'))['elements']))") ways"
      exit 0
    fi
    sleep 10
  done
done
echo "all Overpass servers failed" >&2; exit 1
