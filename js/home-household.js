/* Home page "For your household" section, from the on-device household profile. */
(function () {
  "use strict";
  var H = window.IRHousehold;
  if (!H || !window.IRStore) return;
  var root = document.body.dataset.root || "./";
  var ICON = { hens: "ag", garden: "food", rain: "water", gas: "food", electric: "food", city: "community",
    rural: "navigation", well: "water", generator: "power", solar: "power" };
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  H.get().then(function (p) {
    if (!H.isSet(p)) return;
    var s = H.stats(p), bits = [];
    if (s.feedDays != null) bits.push("Flock feed lasts about " + s.feedDays + " day" + (s.feedDays === 1 ? "" : "s"));
    else if (s.feedPerDay) bits.push("Your flock eats about " + s.feedPerDay + " lb of feed a day");
    if (s.rainGal) bits.push(s.rainGal + " gallons of rain storage" + (s.perInch ? ", refilled by about " + s.perInch + " gallons per inch of rain" : ""));
    $("home-hh-line").textContent = bits.length ? bits.join(". ") + "." : "";
    $("home-hh-line").hidden = !bits.length;
    $("home-hh-cards").innerHTML = H.guides(p)
      // the main guide for each thing this home has comes first, then the rest
      .map(function (g, i) { g.i = i; return g; })
      .sort(function (a, b) { return a.rank - b.rank || a.i - b.i; })
      .slice(0, 8).map(function (g) {
      return '<li><a class="card" href="' + root + esc(g.url) + '">' +
        '<span class="card-icon" aria-hidden="true"><svg class="ico"><use href="' + root + 'icons/sprite.svg#i-' + (ICON[g.when] || "home") + '"/></svg></span>' +
        '<span class="card-title">' + esc(g.title) + '<span class="dim block small">' + esc(g.label) + "</span></span>" +
        '<svg class="ico chev" aria-hidden="true"><use href="' + root + 'icons/sprite.svg#i-chev"/></svg></a></li>';
    }).join("");
    $("home-household").hidden = false;
    $("home-hh-setup-text").textContent = "Your household profile is set. Edit it any time; it stays on this phone.";
  }).catch(function () {});
})();
