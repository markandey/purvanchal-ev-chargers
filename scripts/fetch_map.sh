#!/usr/bin/env bash
# Re-extract the offline basemap from the public Protomaps daily build.
# Needs the go-pmtiles CLI: https://github.com/protomaps/go-pmtiles/releases
set -euo pipefail
cd "$(dirname "$0")/.."
DATE=${1:-$(date -d yesterday +%Y%m%d)}
PMTILES=${PMTILES:-pmtiles}
"$PMTILES" extract "https://build.protomaps.com/$DATE.pmtiles" public/map/purvanchal-z13.pmtiles \
  --bbox=80.6,24.7,85.6,27.5 --maxzoom=13
MAP_BUILD_DATE=$DATE node scripts/build-site.mjs
ls -la public/map
