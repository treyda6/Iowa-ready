/* Home page "Where you live" cards follow the chosen state. */
(function () {
  "use strict";
  if (!window.IRRegion) return;
  var root = document.body.dataset.root || "./";
  function $(id) { return document.getElementById(id); }
  function paint() {
    IRRegion.data().then(function (d) {
      var code = IRRegion.get(), s = d.states[code];
      if (!s) return;
      $("home-region-guide").href = root + "regions/" + s.region + "/";
      $("home-region-name").textContent = d.regions[s.region];
      var pack = $("home-state-pack");
      pack.parentNode.hidden = !s.pack;
      if (s.pack) {
        pack.href = root + "states/" + code + "/";
        $("home-state-name").textContent = s.name;
        $("home-state-blurb").textContent = s.blurb || "";
      }
      $("home-region-hint").textContent = IRRegion.chosen()
        ? "Set to " + s.name + "." + (s.pack ? "" : " A full " + s.name + " pack is not built yet, so you get the " + d.regions[s.region] + " guide plus every general topic.")
        : "Showing Iowa. Pick your own state so the guides match where you live.";
    }).catch(function () {});
  }
  IRRegion.onChange(paint);
  paint();
})();
