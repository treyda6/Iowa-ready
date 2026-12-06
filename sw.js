/* Handcrank service worker. Version and shell list are filled in by build/build.py. */
"use strict";
var VERSION = "b9e52b48d0ed";
var SHELL = ["./", "css/app.css", "css/print.css", "favicon.svg", "glossary.json", "icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-32.png", "icons/icon-512.png", "icons/maskable-512.png", "icons/sprite.svg", "js/app.js", "js/barcode.js", "js/course.js", "js/home-household.js", "js/home-region.js", "js/household.js", "js/manuals.js", "js/map.js", "js/offline.js", "js/region-pick.js", "js/region.js", "js/search.js", "js/status.js", "js/store.js", "js/tools.js", "js/vehicles.js", "manifest.webmanifest", "maps/ak-counties.json", "maps/al-counties.json", "maps/ar-counties.json", "maps/az-counties.json", "maps/ca-counties.json", "maps/co-counties.json", "maps/ct-counties.json", "maps/dc-counties.json", "maps/de-counties.json", "maps/fl-counties.json", "maps/ga-counties.json", "maps/hi-counties.json", "maps/ia-counties.json", "maps/id-counties.json", "maps/il-counties.json", "maps/in-counties.json", "maps/ks-counties.json", "maps/ky-counties.json", "maps/la-counties.json", "maps/ma-counties.json", "maps/md-counties.json", "maps/me-counties.json", "maps/mi-counties.json", "maps/mn-counties.json", "maps/mo-counties.json", "maps/ms-counties.json", "maps/mt-counties.json", "maps/nc-counties.json", "maps/nd-counties.json", "maps/ne-counties.json", "maps/nh-counties.json", "maps/nj-counties.json", "maps/nm-counties.json", "maps/nv-counties.json", "maps/ny-counties.json", "maps/oh-counties.json", "maps/ok-counties.json", "maps/or-counties.json", "maps/pa-counties.json", "maps/ri-counties.json", "maps/sc-counties.json", "maps/sd-counties.json", "maps/states.json", "maps/tn-counties.json", "maps/tx-counties.json", "maps/ut-counties.json", "maps/va-counties.json", "maps/vt-counties.json", "maps/wa-counties.json", "maps/wi-counties.json", "maps/wv-counties.json", "maps/wy-counties.json", "offline/", "region/", "regions.json", "search-index.json", "search/", "vendor/minisearch.LICENSE.txt", "vendor/minisearch.min.js"];
var SHELL_CACHE = "ir-shell-" + VERSION;
var CONTENT_CACHE = "ir-content"; // kept across builds; refreshed by "Download everything" and background revalidation
var MAPS_CACHE = "ir-maps";
var LIVE_CACHE = "ir-live";
var scope = self.registration.scope;

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(SHELL_CACHE).then(function (c) {
    return c.addAll(SHELL.map(function (u) { return new Request(new URL(u, scope).href, { cache: "reload" }); }));
  }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf("ir-shell-") === 0 && k !== SHELL_CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("message", function (e) { if (e.data === "skip-waiting") self.skipWaiting(); });

// Check this build's shell first so an older copy in another cache never shadows it.
function fromCaches(req) {
  var opts = { ignoreSearch: req.mode === "navigate" };
  return caches.open(SHELL_CACHE).then(function (c) { return c.match(req, opts); })
    .then(function (hit) { return hit || caches.match(req, opts); });
}

function revalidate(req) {
  return fetch(req).then(function (res) {
    if (res && res.status === 200 && res.type === "basic") {
      var copy = res.clone();
      caches.open(CONTENT_CACHE).then(function (c) { c.put(req, copy); });
    }
    return res;
  });
}

// Blobs from the cache are backed by disk, so slicing them does not load the whole
// map file into memory. Keep one blob per file while the worker is alive.
var blobs = {};
function cachedBlob(url) {
  if (!blobs[url]) {
    blobs[url] = caches.match(url).then(function (hit) {
      if (!hit) { delete blobs[url]; return null; }
      return hit.blob().then(function (b) { return { blob: b, type: hit.headers.get("Content-Type") }; });
    });
  }
  return blobs[url];
}

function rangeResponse(req, range) {
  return cachedBlob(req.url).then(function (hit) {
    if (!hit) return fetch(req);
    var buf = hit.blob;
    {
      var m = /bytes=(\d*)-(\d*)/.exec(range);
      var size = buf.size;
      var start = m && m[1] !== "" ? parseInt(m[1], 10) : 0;
      var end = m && m[2] !== "" ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
      if (m && m[1] === "" && m[2] !== "") { start = Math.max(0, size - parseInt(m[2], 10)); end = size - 1; }
      if (start >= size || start > end) {
        return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
      }
      return new Response(buf.slice(start, end + 1), {
        status: 206,
        headers: {
          "Content-Type": hit.type || "application/octet-stream",
          "Content-Range": "bytes " + start + "-" + end + "/" + size,
          "Content-Length": String(end - start + 1),
          "Accept-Ranges": "bytes"
        }
      });
    }
  });
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== location.origin || !req.url.startsWith(scope)) return; // live data APIs handled later (step 7)
  // Map tiles (PMTiles) are read with HTTP Range requests. Serve the slice from the
  // saved file when we have it, so the map works with no network.
  var range = req.headers.get("range");
  if (range) {
    e.respondWith(rangeResponse(req, range));
    return;
  }
  if (url.pathname.endsWith("/offline-manifest.json")) {
    e.respondWith(fetch(req).catch(function () { return fromCaches(req); }));
    return;
  }
  // Cache first, then network (and keep a copy). Offline navigations fall back to the offline page.
  e.respondWith(fromCaches(req).then(function (hit) {
    if (hit) {
      if (self.navigator.onLine) e.waitUntil(revalidate(req).catch(function () {}));
      return hit;
    }
    return revalidate(req).catch(function () {
      if (req.mode === "navigate") return caches.match(new URL("offline/", scope).href);
      return new Response("", { status: 504, statusText: "Offline" });
    });
  }));
});
