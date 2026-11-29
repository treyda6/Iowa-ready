/* Live status: NWS alerts, NOAA river gauges and air quality for your county,
   rolled into a 1 (severe) to 5 (normal) level. The last reading is kept on
   this device so it still shows offline. */
(function () {
  "use strict";
  var root = document.body.dataset.root || "./";
  var $ = function (id) { return document.getElementById(id); };
  var KEY_COUNTY = "ir-county", KEY_SNAP = "ir-status";
  // The home state comes from the shared setting (site/js/region.js).
  var STATE = window.IRRegion ? IRRegion.get() : "ia", ST = STATE.toUpperCase(), stateName = ST;
  var BBOX = "";
  var NAMES = { 1: "SEVERE", 2: "HIGH", 3: "ELEVATED", 4: "ADVISORY", 5: "NORMAL" };
  var counties = [];

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function msg(t, cls) { $("status-msg").textContent = t; $("status-msg").className = "mono small " + (cls || ""); }
  function km(a, b) {
    var R = 6371, r = Math.PI / 180, dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function ago(iso) {
    var m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 1) return "JUST NOW";
    if (m < 60) return m + " MIN AGO";
    if (m < 48 * 60) return Math.round(m / 60) + " H AGO";
    return Math.round(m / 1440) + " DAYS AGO";
  }
  function county() {
    var f = $("county").value;
    return counties.filter(function (c) { return c.fips === f; })[0];
  }

  // ---------------------------------------------------------------- level rules
  function alertLevel(p) {
    var ev = p.event || "";
    if (/Tornado Warning|Extreme Wind Warning|Flash Flood Emergency/i.test(ev) || p.severity === "Extreme") return 1;
    if (/Warning/i.test(ev)) return 2;
    if (/Watch/i.test(ev)) return 3;
    return 4;
  }
  var FLOOD = { major: 1, moderate: 2, minor: 3, action: 4 };
  function aqiLevel(aqi) { return aqi > 200 ? 2 : aqi > 150 ? 3 : aqi > 100 ? 4 : 5; }
  function aqiName(aqi) {
    return aqi > 300 ? "Hazardous" : aqi > 200 ? "Very unhealthy" : aqi > 150 ? "Unhealthy" : aqi > 100 ? "Unhealthy for sensitive groups" : aqi > 50 ? "Moderate" : "Good";
  }

  function compute(snap) {
    var level = 5, why = [];
    (snap.alerts || []).forEach(function (a) {
      var l = alertLevel(a);
      if (l < level) level = l;
      why.push({ l: l, t: a.event });
    });
    (snap.rivers || []).forEach(function (g) {
      var l = FLOOD[g.cat];
      if (l) { if (l < level) level = l; why.push({ l: l, t: g.name + ": " + g.cat + " flood stage" }); }
    });
    if (snap.aqi != null) {
      var l = aqiLevel(snap.aqi);
      if (l < 5) { if (l < level) level = l; why.push({ l: l, t: "Air quality " + snap.aqi + " (" + aqiName(snap.aqi) + ")" }); }
    }
    why.sort(function (a, b) { return a.l - b.l; });
    return { level: level, why: why };
  }

  // ---------------------------------------------------------------- render
  function render(snap) {
    if (!snap) return;
    var r = compute(snap);
    var el = $("level");
    el.dataset.level = r.level;
    $("level-num").textContent = r.level;
    $("level-name").textContent = "LEVEL " + r.level + " · " + NAMES[r.level] + (snap.countyName ? " · " + snap.countyName.toUpperCase() + " CO." : "");
    $("level-why").textContent = r.why.length ? r.why.slice(0, 3).map(function (w) { return w.t; }).join(" · ") : "No active alerts, flooding or unhealthy air near you.";
    $("level-age").textContent = "UPDATED " + ago(snap.at) + (navigator.onLine ? "" : " · OFFLINE, SHOWING LAST READING");

    $("alerts").innerHTML = snap.alerts && snap.alerts.length ? snap.alerts.map(function (a) {
      var l = alertLevel(a);
      return '<details class="alert lvl-' + l + '"><summary><strong>' + esc(a.event) + "</strong>" +
        '<span class="block mono small dim">' + (a.ends || a.expires ? "UNTIL " + esc(new Date(a.ends || a.expires).toLocaleString()) : "") + "</span></summary>" +
        (a.headline ? "<p><strong>" + esc(a.headline) + "</strong></p>" : "") +
        (a.instruction ? '<p class="amber">' + esc(a.instruction).replace(/\n\n/g, "<br><br>") + "</p>" : "") +
        (a.description ? "<p>" + esc(a.description).replace(/\n\n/g, "<br><br>") + "</p>" : "") +
        '<p class="small dim">' + esc(a.areaDesc) + "</p></details>";
    }).join("") : '<p class="green mono small">NO ACTIVE ALERTS FOR THIS COUNTY.</p>';

    $("rivers").innerHTML = snap.rivers && snap.rivers.length ? '<ul class="list">' + snap.rivers.map(function (g) {
      var cat = g.cat && g.cat !== "no_flooding" ? g.cat.replace(/_/g, " ").toUpperCase() : "NORMAL";
      var cls = FLOOD[g.cat] ? (FLOOD[g.cat] <= 2 ? "red" : "amber") : "green";
      return '<li><a href="https://water.noaa.gov/gauges/' + esc(g.lid.toLowerCase()) + '" rel="noopener"><strong>' + esc(g.name) + "</strong>" +
        '<span class="block mono small"><span class="' + cls + '">' + cat + "</span> · " +
        (g.stage != null && g.stage > -900 ? esc(g.stage) + " " + esc(g.unit || "ft") : "no reading") + " · " + Math.round(g.km * 0.621371) + " MI AWAY</span></a></li>";
    }).join("") + "</ul>" : '<p class="dim small">No river gauges found near this county.</p>';

    $("air").innerHTML = snap.aqi != null ? '<p class="mono"><span class="' + (snap.aqi > 150 ? "red" : snap.aqi > 100 ? "amber" : "green") +
      '">US AQI ' + snap.aqi + "</span> · " + aqiName(snap.aqi).toUpperCase() + "</p>" : '<p class="dim small">No reading.</p>';
  }

  // ---------------------------------------------------------------- fetch
  function getJSON(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function refresh() {
    var c = county();
    if (!c) { msg("CHOOSE YOUR COUNTY FIRST.", "amber"); return; }
    if (!navigator.onLine) { msg("OFFLINE. SHOWING THE LAST SAVED READING.", "amber"); return; }
    msg("UPDATING…");
    var snap = { at: new Date().toISOString(), state: STATE, county: c.fips, countyName: c.name, alerts: null, rivers: null, aqi: null };
    var errs = [];
    var a = getJSON("https://api.weather.gov/alerts/active?area=" + ST).then(function (d) {
      snap.alerts = d.features.map(function (f) { return f.properties; }).filter(function (p) {
        return ((p.geocode && p.geocode.SAME) || []).indexOf(c.same) >= 0 && p.status === "Actual";
      }).map(function (p) {
        return { event: p.event, severity: p.severity, headline: p.headline, description: p.description,
          instruction: p.instruction, areaDesc: p.areaDesc, expires: p.expires, ends: p.ends };
      });
    }).catch(function () { errs.push("alerts"); });
    var g = getJSON("https://api.water.noaa.gov/nwps/v1/gauges?" + BBOX).then(function (d) {
      snap.rivers = (d.gauges || []).filter(function (x) { return x.state && x.state.abbreviation === ST; })
        .map(function (x) {
          var o = (x.status && x.status.observed) || {};
          return { lid: x.lid, name: x.name, km: km(c.center, [x.longitude, x.latitude]), cat: o.floodCategory,
            stage: o.primary, unit: o.primaryUnit };
        }).filter(function (x) { return x.km <= 40; })
        .sort(function (p, q) { return (FLOOD[p.cat] || 9) - (FLOOD[q.cat] || 9) || p.km - q.km; }).slice(0, 6);
    }).catch(function () { errs.push("rivers"); });
    var q = getJSON("https://air-quality-api.open-meteo.com/v1/air-quality?latitude=" + c.center[1] + "&longitude=" + c.center[0] + "&current=us_aqi")
      .then(function (d) { snap.aqi = d.current && d.current.us_aqi != null ? Math.round(d.current.us_aqi) : null; })
      .catch(function () { errs.push("air quality"); });
    Promise.all([a, g, q]).then(function () {
      var old = load();
      // Keep the previous reading for any source that failed this time
      if (old && old.county === c.fips && old.state === STATE) {
        if (snap.alerts === null) snap.alerts = old.alerts;
        if (snap.rivers === null) snap.rivers = old.rivers;
        if (snap.aqi === null) snap.aqi = old.aqi;
      }
      snap.level = compute(snap).level;
      try { localStorage.setItem(KEY_SNAP, JSON.stringify(snap)); } catch (e) {}
      render(snap);
      msg(errs.length ? "COULD NOT REACH: " + errs.join(", ").toUpperCase() + ". OTHER DATA UPDATED." : "UPDATED.", errs.length ? "amber" : "green");
    });
  }
  // A reading saved for a different home state is not shown.
  function load() {
    try { var s = JSON.parse(localStorage.getItem(KEY_SNAP)); return s && (s.state || "ia") === STATE ? s : null; } catch (e) { return null; }
  }
  // Saved county per state, so switching states and back keeps each choice.
  function savedCounty() {
    try { var m = JSON.parse(localStorage.getItem(KEY_COUNTY + "s") || "{}"); return m[STATE] || (STATE === "ia" ? localStorage.getItem(KEY_COUNTY) : null); } catch (e) { return null; }
  }
  function saveCounty(f) {
    try { var m = JSON.parse(localStorage.getItem(KEY_COUNTY + "s") || "{}"); m[STATE] = f; localStorage.setItem(KEY_COUNTY + "s", JSON.stringify(m)); } catch (e) {}
  }

  // ---------------------------------------------------------------- setup
  $("refresh").addEventListener("click", refresh);
  $("county").addEventListener("change", function () {
    saveCounty($("county").value);
    refresh();
  });
  $("use-gps").addEventListener("click", function () {
    if (!navigator.geolocation || !counties.length) return;
    msg("GETTING LOCATION…");
    navigator.geolocation.getCurrentPosition(function (pos) {
      var me = [pos.coords.longitude, pos.coords.latitude];
      var best = counties.slice().sort(function (a, b) { return km(me, a.center) - km(me, b.center); })[0];
      $("county").value = best.fips;
      saveCounty(best.fips);
      msg("NEAREST COUNTY CENTER: " + best.name.toUpperCase() + ". CHANGE IT IF THAT IS WRONG.");
      refresh();
    }, function () { msg("COULD NOT GET YOUR LOCATION.", "amber"); }, { timeout: 20000, maximumAge: 600000 });
  });

  if (window.IRRegion) IRRegion.info(STATE).then(function (i) {
    stateName = i.name;
    var n = document.querySelectorAll(".state-name");
    for (var k = 0; k < n.length; k++) n[k].textContent = i.name;
    var po = $("outage-link");
    if (po) po.href = "https://poweroutage.us/area/state/" + i.name.toLowerCase().replace(/ /g, "%20");
  }).catch(function () {});
  // Changing the home state on another page or tab reloads this page for the new state.
  if (window.IRRegion) IRRegion.onChange(function (code) { if (code !== STATE) location.reload(); });

  fetch(root + "maps/" + STATE + "-counties.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
    counties = d.counties;
    // River gauge search box: the state's own bbox when the data has one, else county centers plus a margin.
    if (d.bbox && d.bbox.length === 4) {
      BBOX = "bbox.xmin=" + d.bbox[0] + "&bbox.ymin=" + d.bbox[1] + "&bbox.xmax=" + d.bbox[2] + "&bbox.ymax=" + d.bbox[3] + "&srid=EPSG_4326";
    } else {
    var xs = counties.map(function (c) { return c.center[0]; }), ys = counties.map(function (c) { return c.center[1]; });
    BBOX = "bbox.xmin=" + (Math.min.apply(null, xs) - 0.6).toFixed(2) + "&bbox.ymin=" + (Math.min.apply(null, ys) - 0.6).toFixed(2) +
      "&bbox.xmax=" + (Math.max.apply(null, xs) + 0.6).toFixed(2) + "&bbox.ymax=" + (Math.max.apply(null, ys) + 0.6).toFixed(2) + "&srid=EPSG_4326";
    }
    $("county").innerHTML = '<option value="">Choose your county…</option>' + counties.map(function (c) {
      return '<option value="' + c.fips + '">' + esc(c.name) + "</option>";
    }).join("");
    var saved = savedCounty();
    if (saved) $("county").value = saved;
    var snap = load();
    render(snap);
    if (saved && navigator.onLine && (!snap || Date.now() - new Date(snap.at).getTime() > 10 * 60000)) refresh();
  }).catch(function () {
    msg(navigator.onLine ? "THE COUNTY LIST FOR " + stateName.toUpperCase() + " IS NOT BUILT YET. WEATHER ALERTS FOR YOUR AREA ARE AT WEATHER.GOV."
      : "COUNTY LIST NOT SAVED ON THIS DEVICE. CONNECT ONCE OR DOWNLOAD EVERYTHING FROM OFFLINE SETTINGS.", "amber");
    render(load());
  });
})();
