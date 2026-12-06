/* "My household" profile: what this home has (hens, garden, rain barrels, stove, setting).
   Stored only on this device, in IRStore key "household", so it is part of the encrypted backup.
   Rules (content/household.yml) are embedded in the page as JSON by the build. */
(function () {
  "use strict";
  var KEY = "household";
  var listeners = [];

  function num(v) { var n = parseFloat(v); return isFinite(n) && n > 0 ? n : 0; }

  /* The set of `when` tags this profile matches. */
  function tags(p) {
    var t = {};
    if (!p) return t;
    if (num(p.hens)) t.hens = true;
    if (p.garden) t.garden = true;
    if (num(p.rainGal)) t.rain = true;
    if (p.stove === "gas" || p.stove === "propane") t.gas = true;
    if (p.stove === "electric") t.electric = true;
    if (p.setting === "city" || p.setting === "suburb") t.city = true;
    if (p.setting === "rural") t.rural = true;
    if (p.water === "well") t.well = true;
    if (p.generator) t.generator = true;
    if (p.solar) t.solar = true;
    return t;
  }

  /* Numbers worth showing for the profile. */
  function stats(p) {
    var hens = num(p && p.hens), feed = num(p && p.feedLb), rain = num(p && p.rainGal), roof = num(p && p.roofSqft);
    var out = {};
    if (hens) {
      out.feedPerDay = hens * 0.25;               // about 1/4 lb per laying hen per day
      out.feedDays = feed ? Math.floor(feed / out.feedPerDay) : null;
      out.waterPerDay = hens / 8;                 // about 1 pint per hen per day, in gallons
      out.eggsPerWeek = Math.round(hens * 5);     // about 4 to 6 eggs per hen per week in season
    }
    if (rain) out.rainGal = rain;
    if (roof) out.perInch = Math.round(roof * 0.623); // gallons per inch of rain on the roof footprint
    return out;
  }

  /* Recommended guides for the profile, from the embedded rules, de-duplicated. */
  function guides(p) {
    var el = document.getElementById("household-rules"), rules = [];
    try { rules = JSON.parse(el ? el.textContent : "[]"); } catch (e) { rules = []; }
    var t = tags(p), seen = {}, out = [];
    rules.forEach(function (r) {
      if (!t[r.when]) return;
      r.topics.forEach(function (topic, i) {
        if (seen[topic.key]) return;
        seen[topic.key] = true;
        out.push({ rank: i, when: r.when, label: r.label, key: topic.key, title: topic.title, summary: topic.summary, url: topic.url });
      });
    });
    return out;
  }

  window.IRHousehold = {
    get: function () { return window.IRStore.get(KEY).then(function (v) { return v || null; }); },
    set: function (p) {
      p.updated = new Date().toISOString();
      return window.IRStore.set(KEY, p).then(function () { listeners.forEach(function (fn) { fn(p); }); });
    },
    onChange: function (fn) { listeners.push(fn); },
    isSet: function (p) { return !!(p && Object.keys(tags(p)).length); },
    tags: tags,
    stats: stats,
    guides: guides
  };
})();
