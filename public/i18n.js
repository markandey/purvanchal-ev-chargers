/* Purvanchal EV Chargers - UI languages (English / simple Hindi) */
(function () {
  'use strict';
  const KEY = 'pev-lang-v1';
  const en = {
    map: 'Map',
    settingsTitleAttr: 'Settings, legend and about',
    filters: 'Filters', filtersN: 'Filters, {n} active', closeFilters: 'Close filters',
    trip: 'Trip', tripTitle: 'Trip: chargers along a route', clearTrip: 'Clear trip',
    fullScreen: 'Full-screen map', exitFullScreen: 'Exit full-screen map',
    pickDestLabel: 'Pick a trip destination', pickDest: 'Pick a destination', tapPin: 'tap a pin', exitPicker: 'Exit destination picker',
    recentTrips: 'Recent trips', recent: 'Recent',
    resumeTrip: 'Resume trip', dismissResume: 'Dismiss resume trip', resumeTripTo: 'Resume trip to {name}',
    myLocation: 'My location', jumpLocation: 'Jump to my location', nearbyList: 'Nearby list', showNearbyList: 'Show nearby chargers list',
    nearbyChargers: 'Nearby chargers',
    foldPanel: 'Fold the side panel', unfoldPanel: 'Unfold the side panel', foldTitle: 'Fold / unfold the side panel',
    expandList: 'Expand or collapse the nearby list', expandPeek: 'Expand the nearby list',
    listUp: 'List ⌃', hideDown: 'Hide ⌄',
    tapFind: 'Tap ◎ to find the nearest charger to you.',
    settingsManage: 'Settings · manage chargers', close: 'Close',
    loading: 'Loading…',
    legendDc: 'Car DC fast charger', legendNearest: 'Nearest',
    // map label: the map renderer does not shape Devanagari (the "i" vowel would show after its letter), so use a word without it
    mapNearest: 'Nearest', legendYou: 'You', legendHw: 'Purvanchal Expwy · NH 24 · divided highways',
    highways: 'Highways', highwaysTitle: 'Show or hide highlighted highways (Purvanchal Expressway, NH 24, divided highways)',
    hidden: 'hidden', offlineMapBtn: '⬇ Offline map', offlineReady: '✓ Offline ready',
    language: 'Language',
    corridorLabel: 'Trip corridor width ±', corridorAria: 'Trip corridor width', km: 'km',
    manageHint: 'Untick a charger to hide it from the map and from "nearest". Saved on this device.',
    searchPh: 'Search name, operator, city…', showAll: 'Show all', hideAll: 'Hide all', reset: 'Reset',
    offlineMap: 'Offline map', checking: 'Checking…', downloadMap: 'Download map', deleteMap: 'Delete offline map',
    offlineHelp: 'The app itself and the charger list are saved automatically. The road map covers Lucknow → Patna and Ayodhya → Prayagraj (zoom up to street level ~13, overzoom to 17). On iPhone: Share → Add to Home Screen.',
    mapCredit: 'Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, tiles by <a href="https://protomaps.com" target="_blank" rel="noopener">Protomaps</a>. Charger sources are listed on each charger.',
    // operators / chips
    showOp: 'Show {op} stations ({n})', hideOp: 'Hide {op} stations ({n})',
    opHidden: '{op} stations hidden', opShown: '{op} stations shown',
    hwShown: 'Highlighted highways shown', hwHidden: 'Highlighted highways hidden',
    dividedHighway: 'divided highway', highlightedHighway: 'Highlighted highway',
    // actions
    directions: 'Directions', call: 'Call', openApp: 'Open app', openAppTitle: 'Open {app} in the {store}',
    // charger kinds / specs
    carDcFast: 'Car DC fast', reportedInactive: 'Reported inactive',
    portsN: '{n} ports', port1: '1 port',
    // popup
    byRoad: 'by road', straightLineParen: '({d} straight-line)', straightFromYou: '~{d} straight-line from you',
    source: 'Source:', tripHere: '🔍 Trip here', hideThis: 'Hide this charger',
    hiddenRestore: 'Hidden. Restore it in Settings (app icon).',
    // sheet toggle
    // nearest card / list
    byRoadMin: '{d} by road · {t}', straight: '({d} straight)', straightLine: 'straight-line', offlineParen: '(offline)',
    nearestTag: 'NEAREST', tripTag: 'TRIP', allHiddenManage: 'All chargers are hidden. Open settings (app icon) to show some.',
    chargersNearCentre: 'Chargers near the map centre',
    nearbyRoad: 'Nearby chargers · road distance for the closest {n}, ~ = straight-line',
    nearbyStraight: 'Nearby chargers · ~ straight-line distance from you',
    gettingRoad: ' · getting road distances…', roadUnavailable: ' · road distances unavailable', offlineSuffix: ' (offline)',
    countTrip: '{n} chargers along trip to {name}', countShown: '{n} of {total} chargers shown',
    chargersWithinRoute: '{n} chargers within {km} km of the route',
    tripListHead: 'Chargers along the route, in travel order · km from start · distance off route',
    noChargersRoute: 'No visible chargers within {km} km of this route. Try a wider corridor in settings.',
    off: 'off',
    manageCount: '{shown} shown · {hidden} hidden', match: ' · {n} match', hiddenByOp: ' · hidden by operator toggle',
    // trip bar
    gettingRoute: 'Getting route…', routeUnavailable: 'Route unavailable', alreadyMau: "You're already in Mau",
    chargersWithin: '{n} chargers within {km} km', via: 'via {v}',
    yourLocation: 'Your location',
    whyOnline: 'routing unavailable', whyOffline: 'offline',
    noteSavedReturn: 'saved {name} → Mau route ({why})', noteStartsIn: '; starts in {name}, ~{km} km from you',
    noteStraightMau: 'straight line to Mau ({why}), not a road route',
    noteSavedMau: 'saved Mau route ({why})', noteStartsMau: '; starts from Mau, not your location',
    alreadyThere: 'You are already there', noteStraight: 'straight line ({why}), not a road route',
    routesUnavailable: 'Trip routes not available', tripCleared: 'Trip cleared',
    tripTo: 'Trip to {name}', mauHome: 'Mau (home)',
    // location
    gettingLocation: 'Getting your location…', noLocation: 'Location is not available on this device',
    locationDenied: 'Location permission denied. Allow location for this site in your browser settings.',
    locationFailed: 'Could not get your location',
    // offline panel
    mapSaved: '✅ Road map saved on this device ({mb} MB). Works with no network.', newerMap: '<br>A newer map ({mb} MB) is available.',
    mapNotSaved: 'The road map is not saved yet. Download it once on Wi-Fi to use the map with no network.',
    updateMap: 'Update map ({mb} MB)', redownload: 'Re-download', downloadMapMb: 'Download map ({mb} MB)',
    savedMb: 'Saved {mb} MB', mapSavedToast: 'Map saved for offline use',
    downloadFailed: 'Download failed: {err}. Try again on a better connection.', mapDeleted: 'Offline map deleted',
    // peek
    peekTrip: 'Trip:', peekNearest: 'Nearest:', chargersN: '{n} chargers',
    peekTap: 'Tap ◎ to find the nearest charger', peekAllHidden: 'All chargers are hidden',
    // version
    appVersion: 'App version {v} · {n} chargers in list', built: 'built {d}', unknown: 'unknown',
    updated: 'Updated to the latest version', failedStart: 'Failed to start: {err}',
    min: 'min', h: 'h', m: 'm',
  };
  const hi = {
    map: 'मैप',
    settingsTitleAttr: 'सेटिंग्स, लीजेंड और जानकारी',
    filters: 'फ़िल्टर', filtersN: 'फ़िल्टर, {n} चालू', closeFilters: 'फ़िल्टर बंद करें',
    trip: 'ट्रिप', tripTitle: 'ट्रिप: रास्ते के चार्जर', clearTrip: 'ट्रिप हटाएँ',
    fullScreen: 'पूरा मैप', exitFullScreen: 'पूरे मैप से बाहर आएँ',
    pickDestLabel: 'ट्रिप की जगह चुनें', pickDest: 'कहाँ जाना है?', tapPin: 'पिन पर टैप करें', exitPicker: 'चुनाव बंद करें',
    recentTrips: 'पिछली ट्रिप', recent: 'पिछली',
    resumeTrip: 'ट्रिप फिर से', dismissResume: 'यह हटाएँ', resumeTripTo: '{name} की ट्रिप फिर से',
    myLocation: 'मेरी जगह', jumpLocation: 'मेरी जगह पर जाएँ', nearbyList: 'पास के चार्जर की लिस्ट', showNearbyList: 'पास के चार्जर की लिस्ट दिखाएँ',
    nearbyChargers: 'पास के चार्जर',
    foldPanel: 'साइड पैनल छुपाएँ', unfoldPanel: 'साइड पैनल दिखाएँ', foldTitle: 'साइड पैनल छुपाएँ / दिखाएँ',
    expandList: 'लिस्ट खोलें या बंद करें', expandPeek: 'पास के चार्जर की लिस्ट खोलें',
    listUp: 'लिस्ट ⌃', hideDown: 'छुपाएँ ⌄',
    tapFind: 'अपने पास का चार्जर ढूँढने के लिए ◎ दबाएँ।',
    settingsManage: 'सेटिंग्स · चार्जर', close: 'बंद करें',
    loading: 'लोड हो रहा है…',
    legendDc: 'कार DC फ़ास्ट चार्जर', legendNearest: 'नज़दीकी',
    mapNearest: 'पास', legendYou: 'आप', legendHw: 'पूर्वांचल एक्सप्रेसवे · NH 24 · डिवाइडेड हाईवे',
    highways: 'हाईवे', highwaysTitle: 'हाईलाइट किए हाईवे दिखाएँ या छुपाएँ (पूर्वांचल एक्सप्रेसवे, NH 24, डिवाइडेड हाईवे)',
    hidden: 'छुपा है', offlineMapBtn: '⬇ ऑफ़लाइन मैप', offlineReady: '✓ ऑफ़लाइन तैयार',
    language: 'भाषा',
    corridorLabel: 'ट्रिप के दोनों तरफ़ ±', corridorAria: 'ट्रिप के दोनों तरफ़ की दूरी', km: 'किमी',
    manageHint: 'किसी चार्जर का टिक हटाएँ तो वह मैप और "नज़दीकी" से छुप जाएगा। इस फ़ोन पर सेव रहता है।',
    searchPh: 'नाम, ऑपरेटर या शहर खोजें…', showAll: 'सब दिखाएँ', hideAll: 'सब छुपाएँ', reset: 'रीसेट',
    offlineMap: 'ऑफ़लाइन मैप', checking: 'देख रहे हैं…', downloadMap: 'मैप डाउनलोड करें', deleteMap: 'ऑफ़लाइन मैप हटाएँ',
    offlineHelp: 'ऐप और चार्जर की लिस्ट अपने आप सेव हो जाती है। रोड मैप लखनऊ → पटना और अयोध्या → प्रयागराज तक है (गली तक ज़ूम ~13, आगे 17 तक)। iPhone पर: Share → Add to Home Screen।',
    mapCredit: 'मैप डेटा © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, टाइल <a href="https://protomaps.com" target="_blank" rel="noopener">Protomaps</a> से। हर चार्जर का स्रोत उसी पर लिखा है।',
    showOp: '{op} स्टेशन दिखाएँ ({n})', hideOp: '{op} स्टेशन छुपाएँ ({n})',
    opHidden: '{op} स्टेशन छुपा दिए', opShown: '{op} स्टेशन दिखा दिए',
    hwShown: 'हाईलाइट किए हाईवे दिखा दिए', hwHidden: 'हाईलाइट किए हाईवे छुपा दिए',
    dividedHighway: 'डिवाइडेड हाईवे', highlightedHighway: 'हाईलाइट किया हाईवे',
    directions: 'डायरेक्शन', call: 'कॉल', openApp: 'ऐप खोलें', openAppTitle: '{app} को {store} में खोलें',
    carDcFast: 'कार DC फ़ास्ट', reportedInactive: 'बंद बताया गया',
    portsN: '{n} पोर्ट', port1: '1 पोर्ट',
    byRoad: 'सड़क से', straightLineParen: '({d} सीधी दूरी)', straightFromYou: 'आपसे ~{d} सीधी दूरी',
    source: 'स्रोत:', tripHere: '🔍 यहाँ ट्रिप', hideThis: 'यह चार्जर छुपाएँ',
    hiddenRestore: 'छुपा दिया। सेटिंग्स (ऐप आइकन) से वापस लाएँ।',
    byRoadMin: 'सड़क से {d} · {t}', straight: '({d} सीधी दूरी)', straightLine: 'सीधी दूरी', offlineParen: '(ऑफ़लाइन)',
    nearestTag: 'नज़दीकी', tripTag: 'ट्रिप', allHiddenManage: 'सभी चार्जर छुपे हैं। कुछ दिखाने के लिए सेटिंग्स (ऐप आइकन) खोलें।',
    chargersNearCentre: 'मैप के बीच के पास के चार्जर',
    nearbyRoad: 'पास के चार्जर · सबसे पास के {n} की सड़क दूरी, ~ = सीधी दूरी',
    nearbyStraight: 'पास के चार्जर · आपसे ~ सीधी दूरी',
    gettingRoad: ' · सड़क दूरी ले रहे हैं…', roadUnavailable: ' · सड़क दूरी नहीं मिली', offlineSuffix: ' (ऑफ़लाइन)',
    countTrip: '{name} ट्रिप पर {n} चार्जर', countShown: '{total} में से {n} चार्जर दिख रहे हैं',
    chargersWithinRoute: 'रास्ते के {km} किमी के अंदर {n} चार्जर',
    tripListHead: 'रास्ते के चार्जर, जाने के क्रम में · शुरू से किमी · रास्ते से दूरी',
    noChargersRoute: 'इस रास्ते के {km} किमी के अंदर कोई चार्जर नहीं दिखा। सेटिंग्स में दूरी बढ़ाएँ।',
    off: 'दूर',
    manageCount: '{shown} दिख रहे · {hidden} छुपे', match: ' · {n} मिले', hiddenByOp: ' · ऑपरेटर बंद होने से छुपा',
    gettingRoute: 'रास्ता ढूँढ रहे हैं…', routeUnavailable: 'रास्ता नहीं मिला', alreadyMau: 'आप पहले से मऊ में हैं',
    chargersWithin: '{km} किमी के अंदर {n} चार्जर', via: '{v} होकर',
    yourLocation: 'आपकी जगह',
    whyOnline: 'रास्ता नहीं मिला', whyOffline: 'ऑफ़लाइन',
    noteSavedReturn: 'सेव किया {name} → मऊ रास्ता ({why})', noteStartsIn: '; {name} से शुरू, आपसे ~{km} किमी',
    noteStraightMau: 'मऊ तक सीधी लाइन ({why}), सड़क का रास्ता नहीं',
    noteSavedMau: 'सेव किया मऊ से रास्ता ({why})', noteStartsMau: '; मऊ से शुरू, आपकी जगह से नहीं',
    alreadyThere: 'आप पहले से वहीं हैं', noteStraight: 'सीधी लाइन ({why}), सड़क का रास्ता नहीं',
    routesUnavailable: 'ट्रिप के रास्ते उपलब्ध नहीं', tripCleared: 'ट्रिप हटा दी',
    tripTo: '{name} की ट्रिप', mauHome: 'मऊ (घर)',
    gettingLocation: 'आपकी जगह ढूँढ रहे हैं…', noLocation: 'इस फ़ोन पर लोकेशन उपलब्ध नहीं है',
    locationDenied: 'लोकेशन की अनुमति नहीं मिली। ब्राउज़र की सेटिंग्स में इस साइट के लिए लोकेशन चालू करें।',
    locationFailed: 'आपकी जगह नहीं मिली',
    mapSaved: '✅ रोड मैप इस फ़ोन पर सेव है ({mb} MB)। बिना नेटवर्क चलता है।', newerMap: '<br>नया मैप ({mb} MB) उपलब्ध है।',
    mapNotSaved: 'रोड मैप अभी सेव नहीं है। बिना नेटवर्क मैप चलाने के लिए एक बार Wi-Fi पर डाउनलोड करें।',
    updateMap: 'मैप अपडेट करें ({mb} MB)', redownload: 'फिर डाउनलोड करें', downloadMapMb: 'मैप डाउनलोड करें ({mb} MB)',
    savedMb: '{mb} MB सेव हुआ', mapSavedToast: 'मैप ऑफ़लाइन के लिए सेव हो गया',
    downloadFailed: 'डाउनलोड नहीं हुआ: {err}। बेहतर नेटवर्क पर फिर कोशिश करें।', mapDeleted: 'ऑफ़लाइन मैप हटा दिया',
    peekTrip: 'ट्रिप:', peekNearest: 'नज़दीकी:', chargersN: '{n} चार्जर',
    peekTap: 'नज़दीकी चार्जर ढूँढने के लिए ◎ दबाएँ', peekAllHidden: 'सभी चार्जर छुपे हैं',
    appVersion: 'ऐप वर्ज़न {v} · लिस्ट में {n} चार्जर', built: 'बना {d}', unknown: 'पता नहीं',
    updated: 'नया वर्ज़न आ गया', failedStart: 'शुरू नहीं हो पाया: {err}',
    min: 'मिनट', h: 'घंटे', m: 'मी',
  };
  const places = {
    lucknow: 'लखनऊ', varanasi: 'वाराणसी', prayagraj: 'प्रयागराज', patna: 'पटना', ayodhya: 'अयोध्या', azamgarh: 'आज़मगढ़',
    gorakhpur: 'गोरखपुर', ghazipur: 'ग़ाज़ीपुर', ballia: 'बलिया', jaunpur: 'जौनपुर', 'varanasi-airport': 'वाराणसी एयरपोर्ट',
    muzaffarpur: 'मुज़फ़्फ़रपुर', mau: 'मऊ', tanda: 'टांडा'
  };
  const placeNames = {
    Lucknow: 'lucknow', Varanasi: 'varanasi', Prayagraj: 'prayagraj', Patna: 'patna', Ayodhya: 'ayodhya', Azamgarh: 'azamgarh',
    Gorakhpur: 'gorakhpur', Ghazipur: 'ghazipur', Ballia: 'ballia', Jaunpur: 'jaunpur', 'Varanasi Airport': 'varanasi-airport',
    Muzaffarpur: 'muzaffarpur', Mau: 'mau', 'Mau (Maunath Bhanjan)': 'mau', 'Mau (home)': 'mau', Tanda: 'tanda'
  };
  const dict = { en, hi };
  function detect() {
    try { const s = localStorage.getItem(KEY); if (s === 'en' || s === 'hi') return s; } catch (e) {}
    const langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    return /^hi\b/i.test(String(langs[0] || '')) ? 'hi' : 'en';
  }
  let lang = detect();
  function t(key, vars) {
    let s = dict[lang][key];
    if (s == null) s = en[key];
    if (s == null) return key;
    if (vars) for (const k of Object.keys(vars)) s = s.split('{' + k + '}').join(String(vars[k]));
    return s;
  }
  // place by destination key (falls back to the English name); charger names pass through
  function place(key, name) {
    if (lang === 'hi') {
      if (key && places[key]) return places[key];
      const k = placeNames[name];
      if (k) return places[k];
    }
    return name;
  }
  function placeText(s) { // "Tanda" or "A, B" via lists, or a from-label
    if (lang !== 'hi' || !s) return s;
    if (s === 'Your location') return hi.yourLocation;
    return String(s).split(', ').map((x) => place(null, x)).join(', ');
  }
  function set(l, save) {
    if (l !== 'en' && l !== 'hi') return;
    lang = l;
    if (save) { try { localStorage.setItem(KEY, l); } catch (e) {} }
    document.documentElement.lang = l;
  }
  document.documentElement.lang = lang;
  window.PEV_I18N = { t, place, placeText, set, get lang() { return lang; }, dict, places, KEY };
})();
