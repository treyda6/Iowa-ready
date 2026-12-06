/* "Download everything for offline": reads offline-manifest.json and fills the caches. */
(function () {
  "use strict";
  var root = document.body.dataset.root || "./";
  var base = new URL(root, location.href);
  var $ = function (id) { return document.getElementById(id); };
  var CACHE = { core: "ir-content", content: "ir-content", maps: "ir-maps" };
  function cacheOf(p) { return CACHE[p] || (p.indexOf("map-") === 0 ? "ir-maps" : "ir-content"); }
  var PACK_LABEL = { core: "App and search", content: "Encyclopedia topics", maps: "Map viewer and state outlines" };
  var manifest = null;

  function fmt(bytes) {
    if (bytes > 1048576) return (bytes / 1048576).toFixed(1) + " MB";
    return Math.max(1, Math.round(bytes / 1024)) + " KB";
  }
  function getJSON(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function setJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function showStorage() {
    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then(function (est) {
        $("off-used").textContent = fmt(est.usage || 0) + " / " + fmt(est.quota || 0);
      });
    } else { $("off-used").textContent = "UNKNOWN"; }
  }

  function selectedPacks() {
    return Array.prototype.map.call(document.querySelectorAll("#off-packs input:checked, #off-states input:checked"), function (i) { return i.value; });
  }
  // A state pack counts as saved when any of its files has been downloaded before.
  function isSaved(p, hashes) { return manifest.packs[p].files.some(function (f) { return hashes[f.url]; }); }
  function wantedStates() {
    var out = [];
    try { var h = window.IRRegion && IRRegion.get ? IRRegion.get() : null; out.push(h || manifest.defaultState); } catch (e) { out.push(manifest.defaultState); }
    getJSON("ir-map-states", []).forEach(function (c) { out.push(c); });
    return out;
  }

  function updateSize() {
    if (!manifest) return;
    var hashes = getJSON("ir-offline-hashes", {});
    var total = 0, todo = 0;
    selectedPacks().forEach(function (p) {
      manifest.packs[p].files.forEach(function (f) { total += f.bytes; if (hashes[f.url] !== f.hash) todo += f.bytes; });
    });
    $("off-size").textContent = fmt(total) + (todo < total ? " (" + fmt(todo) + " NEW)" : "");
    var removable = Object.keys(manifest.packs).filter(function (p) {
      return manifest.packs[p].state && selectedPacks().indexOf(p) === -1 && isSaved(p, hashes);
    });
    $("off-remove").hidden = !removable.length;
    $("off-remove").textContent = "Remove " + removable.length + " unticked state map" + (removable.length === 1 ? "" : "s") + " from this device";
  }

  var last = localStorage.getItem("ir-offline-saved");
  $("off-last").textContent = last ? new Date(last).toLocaleString() : "NEVER";
  showStorage();

  fetch(root + "offline-manifest.json", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (m) {
    manifest = m;
    $("off-build").textContent = new Date(m.built).toLocaleString();
    var fs = $("off-packs"), sb = $("off-states");
    var hashes = getJSON("ir-offline-hashes", {});
    var want = wantedStates();
    var states = Object.keys(m.packs).filter(function (p) { return m.packs[p].state; })
      .sort(function (a, b) { return m.packs[a].label < m.packs[b].label ? -1 : 1; });
    if (states.length && !want.some(function (c) { return m.packs["map-" + c]; })) want.push(states[0].slice(4));
    Object.keys(m.packs).forEach(function (p) {
      if (m.packs[p].state) return;
      var lab = document.createElement("label");
      lab.innerHTML = '<input type="checkbox" value="' + p + '" checked> <span>' + (PACK_LABEL[p] || p) +
        ' <span class="dim mono small">' + fmt(m.packs[p].bytes) + "</span></span>";
      fs.appendChild(lab);
    });
    states.forEach(function (p) {
      var pk = m.packs[p], saved = isSaved(p, hashes);
      var lab = document.createElement("label");
      lab.dataset.name = pk.label.toLowerCase();
      lab.innerHTML = '<input type="checkbox" value="' + p + '"' + (saved || want.indexOf(pk.state) !== -1 ? " checked" : "") + "> <span>" +
        pk.label + ' <span class="dim mono small">' + fmt(pk.bytes) + (saved ? " · SAVED" : "") + "</span></span>";
      sb.appendChild(lab);
    });
    $("off-states-box").hidden = !states.length;
    $("off-states-filter").addEventListener("input", function () {
      var q = this.value.trim().toLowerCase();
      sb.querySelectorAll("label").forEach(function (l) { l.hidden = q && l.dataset.name.indexOf(q) === -1; });
    });
    fs.addEventListener("change", updateSize);
    sb.addEventListener("change", updateSize);
    updateSize();
  }).catch(function () {
    $("off-msg").textContent = "YOU ARE OFFLINE. CONNECT TO CHECK FOR UPDATES.";
    $("off-download").disabled = true;
  });

  $("off-remove").addEventListener("click", function () {
    if (!manifest || !("caches" in window)) return;
    var hashes = getJSON("ir-offline-hashes", {}), urls = [];
    Object.keys(manifest.packs).forEach(function (p) {
      if (!manifest.packs[p].state || selectedPacks().indexOf(p) !== -1) return;
      manifest.packs[p].files.forEach(function (f) { if (hashes[f.url]) { urls.push(new URL(f.url, base).href); delete hashes[f.url]; } });
    });
    caches.open("ir-maps").then(function (c) {
      return Promise.all(urls.map(function (u) { return c.delete(u); }));
    }).then(function () {
      setJSON("ir-offline-hashes", hashes);
      document.querySelectorAll("#off-states .mono").forEach(function (el) {
        var box = el.closest("label").querySelector("input");
        if (!box.checked) el.textContent = el.textContent.replace(" · SAVED", "");
      });
      $("off-msg").textContent = "REMOVED " + urls.length + " FILES.";
      updateSize(); showStorage();
    });
  });

  $("off-download").addEventListener("click", function () {
    if (!manifest || !("caches" in window)) { $("off-msg").textContent = "THIS BROWSER CANNOT SAVE OFFLINE DATA."; return; }
    var btn = this, bar = $("off-progress");
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    var hashes = getJSON("ir-offline-hashes", {});
    var jobs = [];
    selectedPacks().forEach(function (p) {
      manifest.packs[p].files.forEach(function (f) { if (hashes[f.url] !== f.hash) jobs.push({ f: f, cache: cacheOf(p) }); });
    });
    var total = jobs.reduce(function (s, j) { return s + j.f.bytes; }, 0) || 1, done = 0, failed = 0, i = 0;
    btn.disabled = true; bar.hidden = false; bar.value = 0;
    $("off-msg").textContent = "DOWNLOADING " + jobs.length + " FILES…";

    function worker() {
      if (i >= jobs.length) return Promise.resolve();
      var j = jobs[i++];
      var url = new URL(j.f.url, base).href;
      return fetch(url, { cache: "no-cache" }).then(function (res) {
        if (!res.ok) throw new Error(res.status);
        return caches.open(j.cache).then(function (c) { return c.put(url, res); });
      }).then(function () { hashes[j.f.url] = j.f.hash; }, function () { failed++; })
        .then(function () { done += j.f.bytes; bar.value = Math.round(done / total * 100); return worker(); });
    }
    Promise.all([worker(), worker(), worker(), worker()]).then(function () {
      setJSON("ir-offline-hashes", hashes);
      btn.disabled = false;
      if (failed) { $("off-msg").textContent = failed + " FILES FAILED. TAP AGAIN TO RETRY."; return; }
      var now = new Date().toISOString();
      localStorage.setItem("ir-offline-saved", now);
      $("off-last").textContent = new Date(now).toLocaleString();
      $("off-msg").textContent = "ALL SET. THIS DEVICE NOW WORKS OFFLINE.";
      updateSize(); showStorage();
    });
  });
})();
