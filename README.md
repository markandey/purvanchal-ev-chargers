# Purvanchal EV Chargers ⚡🗺️

An **offline-first Progressive Web App** that shows public EV charging stations across Purvanchal and its neighbours — centred on **Mau (Maunath Bhanjan)** and covering **Azamgarh, Varanasi, Ayodhya, Prayagraj (Allahabad), Lucknow and Patna**.

**Live app:** https://markandey.github.io/purvanchal-ev-chargers/

## Features

- **Offline road map** – a vector basemap (highways, main roads, local streets, rivers, place names) for the whole region, stored in the repo as a single PMTiles file and rendered with MapLibre GL JS. Zoom and pan freely; tiles go to zoom 13 and are over-zoomed up to 17.
- **Download for offline** – tap the app icon (⚙ settings) → **⬇ Offline map** → *Download map* (≈57 MB, with a progress bar). The file is saved in the browser's Cache Storage; the app shell, fonts, icons and charger list are cached automatically by the service worker. After that the app works with no network.
- **My location** – the ◎ button centres the map on you (blue dot + accuracy circle, keeps updating).
- **Compact nearby bar** – after locating, the nearby list collapses to a small bottom bar showing only the NEAREST charger (name, distance, direction), so the map stays visible. Expand it with the handle, the *List ⌃* button, the ≡ button or a swipe up; collapse it by tapping the map, the handle, *Hide ⌄* or a swipe down. Tapping a list item flies to that charger and collapses the list.
- **Operator chips** – the *Jio-bp* and *Tata Power* chips under the title bar (also in the ⚙ panel) hide or show all stations of that operator in one tap. They show the count and a *hidden* state, are saved on the device, and combine with individual hides (showing an operator again keeps chargers you hid one by one hidden). *Reset* in the ⚙ panel clears both.
- **Updates** – the service worker fetches the page, app code, styles and charger list from the network first (4 s timeout, then cache) and precaches with the HTTP cache bypassed. The app checks for a new version on load and whenever it comes back to the foreground, and reloads once when the new version takes over. The ⚙ panel shows the app version, build time and charger count.
- **Road distance when online (hybrid)** – after locating, the app asks the public OSRM demo server (`router.project-osrm.org`, table service) once for driving distance and time to the ~10 closest visible chargers. The NEAREST card then shows e.g. "7.8 km by road · 9 min" with "(6.2 km straight)" underneath, and the nearest charger is chosen by road distance. Results are cached per ~100 m location; a new request is made only after moving more than 300 m or when the visible charger set changes (debounced, 5 s timeout). Offline, or if the request fails, distances fall back to straight-line, shown with "~" and a "straight-line (offline)" note. No routes or navigation are drawn.
  - *Caveat:* the public OSRM demo server is a best-effort service with a usage policy (fair use, no heavy traffic) and no uptime guarantee; it is only called for the user's own location, at most once per significant move. Your location is sent to that server when online.
- **Highlighted highways** – the **Highways** toggle in settings (app icon; it has a yellow line swatch) shows or hides a yellow highlight, saved on the device. It covers the **Purvanchal Expressway** (Lucknow → near Ghazipur), **NH 24** as currently tagged in OpenStreetMap (Sonauli on the Nepal border → Gorakhpur → Mau → Ghazipur → Chandauli, plus the part of the Lucknow Outer Ring Road tagged NH 24), and **divided highways** (dual carriageways mapped as separate one-way carriageways: motorway/trunk/primary with `oneway=yes`, plus one-way secondary roads with an NH/SH ref; connected groups under 2 km and 1-lane one-way stretches are left out). Both carriageways of a divided road are drawn. Tap a highlighted road to see its name. The geometry is bundled as `public/data/highlight-roads.geojson` (about 0.4 MB) and cached by the service worker, so it works offline and needs no map re-download; it comes with the app update. Data © OpenStreetMap contributors (ODbL), from `scripts/fetch_highlight_roads.sh` (Overpass) and `scripts/build_highlight_roads.py`.
- **One-tap charger actions** – the charger popup and the NEAREST card have **Directions** (opens Google Maps directions to the charger; on iPhone it opens the Google Maps app if installed), **Call** (only when the data has a phone number: 127 of 511 chargers, mostly operator helplines) and **Open app** for Tata Power EZ Charge, Jio-bp pulse, HPCL (HP eCharge app), BPCL (eDrive BPCL app), ChargeZone and Statiq. The link goes to the App Store on iPhone/iPad and to Google Play otherwise; other operators get no app button.
- **Trip: chargers along a route** – the **Trip** button (magnifying glass, top row) opens a destination picker on the main map: the map fits all trip destinations (Lucknow, Varanasi, Prayagraj, Patna, Ayodhya, Azamgarh, Gorakhpur, Ghazipur, Ballia, Jaunpur). Online, the driving route is fetched from OSRM (route service), starting at your location if known, otherwise at Mau. A faint blue line shows the route (no turn-by-turn), and the map and list show only visible chargers within a corridor of 1 (default), 3, 5 or 10 km around it (the width is set in settings), in order along the route, with km from the start and distance off the route. ✕ on the trip bar clears the trip. The destination list also has **Varanasi Airport** (Lal Bahadur Shastri International Airport, Babatpur) and **Mau (Maunath Bhanjan)** for the trip home. For Mau, online routing starts at your current location. Offline, if you are within 3 km of Mau it says "You're already in Mau"; if you are within 15 km of one of the saved towns it uses that town's saved route reversed; otherwise it draws a straight line to Mau and says it is not a road route. Offline, the app uses saved routes from Mau (`public/data/trip-routes.json`, precomputed by `scripts/build_trip_routes.py`) and says so; if you are not near Mau it also notes that the route starts from Mau. The destination list also has **Muzaffarpur** (Bihar). A destination can have a `via` list (name, coordinates, optional `max_ratio`, default 1.25) in `trip-routes.json`: **Ayodhya** has `via` Tanda (Ambedkar Nagar), so the saved Mau → Ayodhya route goes through Tanda (185.6 km, 147 min). Online, the app asks OSRM for both the direct route and the route through the via-point and uses the via route only if it is no more than `max_ratio` times the direct distance, so e.g. Lucknow → Ayodhya is not forced through Tanda. On the way home to Mau, the via-points of a destination are used only when you start within 40 km of that destination (e.g. near Ayodhya). The trip bar shows "via Tanda" when a via-point is used.
- **Nearest charger** – the nearest *visible* charger is highlighted in orange on the map with a "NEAREST" card; a list below shows nearby chargers sorted by straight-line distance (and direction). Tap any item to fly to it and see details. *No routing / navigation by design.*
- **Curate your list** – ☰ opens *Manage chargers*: search, tick/untick to show/hide, *Show all*, *Hide all* (applies to the current search results), *Reset*. You can also hide a charger from its popup. Hidden chargers disappear from the map and are ignored for "nearest". Saved in `localStorage` on the device. (2 stations reported as no longer active are hidden by default.)
- **Installable** – manifest + icons. On iPhone: Safari → Share → *Add to Home Screen*.

## Data

### Charger data – `public/data/chargers.json`
**511 car DC fast charging stations** inside the bounding box lon 80.6–85.6, lat 24.7–27.5. Every station carries its source link(s); nothing is invented. Merged and de-duplicated (identical coordinates, or within 120 m when the operator matches or is unstated) from:

| Source | Stations citing it |
|---|---|
| [Zevvy](https://thezevvy.tech) station pages (full sitemap crawl, `scripts/fetch_zevvy.py`) | 378 |
| India's BEE public-charger registry, via [evgoo.io](https://evgoo.io) station pages | 149 |
| [Emitter](https://emitter.in) station pages | 133 |
| Google Maps listings (checked by search) | 17 |

Main operators: BPCL 177, HPCL / HP e-Charge 110, Tata Power 79, Jio-bp pulse 49, Adani TotalEnergies 29, ChargeZone 11, IndianOil 9, Statiq 7.

**DC fast only.** The app ships only car DC fast chargers (CCS2, plus clearly DC car-fast CCS1/CHAdeMO/GB-T at ≥ 20 kW). From the 561 merged stations, 50 were left out: 29 two-wheeler (Ather, Suzuki), 12 AC / slow, 3 slow DC under 20 kW, 2 Bharat DC-001 15 kW, 2 reported inactive, 2 with no connector type listed. The full merged list is kept in `research/chargers_all_merged.json`. HPCL e-Charge stations are kept even if their type is unlisted (marked "type not listed (HPCL e-Charge)"); currently every HPCL station in the list has a listed CCS2 DC charger.

**Kopaganj HP e-Charge.** The earlier Zevvy crawl only visited stations whose URL town was in a fixed list, so stations in small towns such as Kopaganj were never collected. `scripts/fetch_zevvy.py` now crawls every Zevvy station URL and keeps those in the bbox.

Data was collected in December 2026. Stations open, close and change; always confirm with the operator's app before relying on a charger.

### Map data – `public/map/purvanchal-z13.pmtiles`
Extracted from the public [Protomaps](https://protomaps.com) daily planet build (OpenStreetMap data, © OpenStreetMap contributors, ODbL) for bbox 80.6,24.7,85.6,27.5, zoom 0–13. Fonts/sprites from [protomaps/basemaps-assets](https://github.com/protomaps/basemaps-assets) (Noto fonts, OFL).

## Updating data

```bash
npm install
# 1. map (needs the go-pmtiles CLI on PATH, or PMTILES=/path/to/pmtiles)
./scripts/fetch_map.sh 20261211
# 2. OpenStreetMap chargers
./scripts/fetch_osm_chargers.sh
# 2b. Zevvy stations in the bbox (full sitemap crawl)
python3 scripts/fetch_zevvy.py
# 3. merge research files in research/ into public/data/chargers.json (applies the DC-fast filter)
python3 scripts/build_chargers.py
# 3b. highlighted highways (Overpass -> public/data/highlight-roads.geojson)
./scripts/fetch_highlight_roads.sh && python3 scripts/build_highlight_roads.py
# 3c. saved trip routes from Mau (OSRM, 10 requests)
python3 scripts/build_trip_routes.py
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
- On desktop the side panel starts below the top row (the height of the top buttons and trip bar is measured).
- Distances are road distances only for the ~10 closest chargers and only when online; otherwise they are straight-line (marked "~").
- Map detail stops at zoom 13 (beyond that it is magnified); building outlines and the smallest lanes are not included, to keep the download small.
- Charger availability, pricing and live status are not shown (no live API).

## More map area (compact UI)
- **Top row** – a round app-icon button (opens settings: shown count, legend, offline map, manage chargers), a **Filters** button, a **Trip** button (magnifying-glass icon, opens the trip picker) and a full-screen button ⛶. The Filters menu holds only the Jio-bp and Tata Power toggles; its badge counts hidden operators. The **Highways** toggle (yellow road highlight) is in the settings sheet, next to the legend and the Offline map button.
- **Peek bar** – on phones the bottom sheet starts collapsed as a slim bar: "Nearest: … · km · min" with **Directions** (in trip mode: the trip summary). Tap or swipe it up for the full list; swipe down or tap the map to collapse.
- **Desktop panel** – ◀/▶ folds the side panel to a thin strip; the state is remembered on the device.
- **Full-screen map** – ⛶ hides all UI (including the Trip button) except the map, locate, zoom and the exit button; charger popups still work. Real browser fullscreen is requested where supported (not on iOS). Not remembered across reloads.
- **Legend** – the colour key is in the settings panel and is shown on the map for a few seconds only on the first launch.
- **Trip picker** – 🔍 shows every trip destination (including Mau (home), Varanasi Airport and Muzaffarpur) as a big labelled pin on the main map, fitted together with your location. Tap a pin to start that trip and zoom to the route; ✕ leaves the picker. A thin row above shows your last trips (up to 3, saved on the device) as one-tap chips, plus a **Mau** chip when you are more than 3 km from Mau. Works offline.
- **Trip here** – every charger popup has a **Trip here** button that routes to that charger (OSRM when online; offline a straight line with a note).
- **Resume trip** – after a trip is cleared, a bar above the bottom sheet offers "Resume trip to …" for the last trip. An active trip stays until ✕.
- **Corridor width** – 1 (default), 3, 5 or 10 km, chosen in settings (app icon) and remembered. Starting a trip never asks for it.
- **Language (English / हिंदी)** – settings (app icon) has a **Language** switch with **English** and **हिंदी**. The choice is saved on the device (`pev-lang-v1`) and applies straight away, without a reload; `<html lang>` is set to `en` or `hi`. On the first visit the app uses Hindi if the browser language starts with `hi`, otherwise English. The Hindi is everyday spoken Hindi and keeps common words like चार्जर, ट्रिप, मैप, सेटिंग्स, फ़िल्टर, ऑफ़लाइन, किमी, डायरेक्शन and कॉल. Operator names and charger names/addresses stay as in the data; trip towns are shown in Hindi (मऊ, वाराणसी, लखनऊ, …, टांडा). Strings live in a small dictionary in `public/i18n.js` (keys `en` and `hi`); static labels in `index.html` use `data-i18n`, `data-i18n-aria`, `data-i18n-title`, `data-i18n-ph` and `data-i18n-html`. Devanagari uses system fonts (Noto Sans Devanagari, Nirmala UI, Mangal), so nothing extra is downloaded; the map's "नज़दीकी" label uses the bundled Noto Sans Devanagari glyphs.
