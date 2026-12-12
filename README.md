# Purvanchal EV Chargers ⚡🗺️

An **offline-first Progressive Web App** that shows public EV charging stations across Purvanchal and its neighbours — centred on **Mau (Maunath Bhanjan)** and covering **Azamgarh, Varanasi, Ayodhya, Prayagraj (Allahabad), Lucknow and Patna**.

**Live app:** https://markandey.github.io/purvanchal-ev-chargers/

## Features

- **Offline road map** – a vector basemap (highways, main roads, local streets, rivers, place names) for the whole region, stored in the repo as a single PMTiles file and rendered with MapLibre GL JS. Zoom and pan freely; tiles go to zoom 13 and are over-zoomed up to 17.
- **Download for offline** – tap **⬇ Offline map** → *Download map* (≈57 MB, with a progress bar). The file is saved in the browser's Cache Storage; the app shell, fonts, icons and charger list are cached automatically by the service worker. After that the app works with no network.
- **My location** – the ◎ button centres the map on you (blue dot + accuracy circle, keeps updating).
- **Nearest charger** – the nearest *visible* charger is highlighted in orange on the map with a "NEAREST" card; a list below shows nearby chargers sorted by straight-line distance (and direction). Tap any item to fly to it and see details. *No routing / navigation by design.*
- **Curate your list** – ☰ opens *Manage chargers*: search, tick/untick to show/hide, *Show all*, *Hide all* (applies to the current search results), *Reset*. You can also hide a charger from its popup. Hidden chargers disappear from the map and are ignored for "nearest". Saved in `localStorage` on the device. (2 stations reported as no longer active are hidden by default.)
- **Installable** – manifest + icons. On iPhone: Safari → Share → *Add to Home Screen*.

## Data

### Charger data – `public/data/chargers.json`
390 stations inside the bounding box lon 80.6–85.6, lat 24.7–27.5. Every station carries its source link(s); nothing is invented. Merged and de-duplicated (same spot within 120 m + same operator) from:

| Source | Stations citing it |
|---|---|
| India's BEE public-charger registry, via [evgoo.io](https://evgoo.io) station pages | 165 |
| [Zevvy](https://zevvy.app) station pages | 155 |
| [Emitter](https://emitter.in) station pages | 145 |
| Google Maps listings (checked by search) | 17 |
| [OpenStreetMap](https://www.openstreetmap.org) `amenity=charging_station` (Overpass) | 3 |

Main operators: BPCL, Tata Power EZ Charge, Jio-bp pulse, HPCL, Adani TotalEnergies, Ather (2-wheeler), ChargeZone, IndianOil, Statiq. Colours: green = car DC fast (CCS2), purple = slow / 2-wheeler / non-CCS2, grey = type not listed.

Data was collected in early December 2026. Stations open, close and change; always confirm with the operator's app before relying on a charger.

### Map data – `public/map/purvanchal-z13.pmtiles`
Extracted from the public [Protomaps](https://protomaps.com) daily planet build (OpenStreetMap data, © OpenStreetMap contributors, ODbL) for bbox 80.6,24.7,85.6,27.5, zoom 0–13. Fonts/sprites from [protomaps/basemaps-assets](https://github.com/protomaps/basemaps-assets) (Noto fonts, OFL).

## Updating data

```bash
npm install
# 1. map (needs the go-pmtiles CLI on PATH, or PMTILES=/path/to/pmtiles)
./scripts/fetch_map.sh 20261211
# 2. OpenStreetMap chargers
./scripts/fetch_osm_chargers.sh
# 3. merge research files in research/ into public/data/chargers.json
python3 scripts/build_chargers.py
# 4. regenerate the service worker precache list + map.json
node scripts/build-site.mjs
```

`research/` holds the raw research files the merge script reads. `scripts/research-crawlers/` holds the one-off scripts used to collect the evgoo / Emitter / Zevvy pages (kept for reference; they need their input URL lists and the target sites may change — be polite, low request rates).

## Develop & test

```bash
npm install
npx playwright install chromium
node scripts/serve.mjs 8080        # static server with HTTP Range support (PMTiles needs it)
npx playwright test                # map renders, markers, nearest (mock Mau), hide/restore persistence, offline mode
```

Deployment: GitHub Actions (`.github/workflows/pages.yml`) publishes the `public/` folder to GitHub Pages on every push to `main`.

## Limitations
- Distances are straight-line, not road distance.
- Map detail stops at zoom 13 (beyond that it is magnified); building outlines and the smallest lanes are not included, to keep the download small.
- Charger availability, pricing and live status are not shown (no live API).
