/* Home state: the one setting the whole app adapts to (region guide, state pack, map).
   Stored on this device only, as a lowercase USPS code. Shared with the map.
   API: IRRegion.get() -> "ia", IRRegion.set("tx"), IRRegion.chosen() -> bool,
        IRRegion.onChange(fn(code)), IRRegion.info() -> Promise<{code, name, region, regionName, pack}> */
(function () {
  "use strict";
  var KEY = "ir-region", DEFAULT = "ia", listeners = [], data = null;
  var root = (document.body && document.body.dataset.root) || "./";

  function read() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function load() {
    if (!data) data = fetch(root + "regions.json").then(function (r) { return r.json(); });
    return data;
  }

  var IRRegion = {
    get: function () { return read() || DEFAULT; },
    chosen: function () { return !!read(); },
    set: function (code) {
      code = String(code || "").toLowerCase();
      try { localStorage.setItem(KEY, code); } catch (e) {}
      listeners.forEach(function (fn) { try { fn(code); } catch (e) {} });
      paintChip();
    },
    onChange: function (fn) { listeners.push(fn); },
    data: load,
    info: function (code) {
      code = code || IRRegion.get();
      return load().then(function (d) {
        var s = d.states[code] || d.states[DEFAULT];
        return { code: code, name: s.name, region: s.region, regionName: d.regions[s.region], pack: s.pack };
      });
    }
  };
  window.IRRegion = IRRegion;

  // Another tab changed it.
  window.addEventListener("storage", function (e) {
    if (e.key !== KEY) return;
    listeners.forEach(function (fn) { try { fn(IRRegion.get()); } catch (x) {} });
    paintChip();
  });

  function paintChip() {
    var chip = document.getElementById("region-chip");
    if (chip) chip.textContent = IRRegion.get().toUpperCase();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", paintChip);
  else paintChip();
})();
