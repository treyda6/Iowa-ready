/* The "Your state" page: radio list writes IRRegion. */
(function () {
  "use strict";
  if (!window.IRRegion) return;
  var root = document.body.dataset.root || "./";
  var form = document.getElementById("region-form"), out = document.getElementById("region-current");
  function show() {
    var code = IRRegion.get();
    var input = form.querySelector('input[value="' + code + '"]');
    if (input) input.checked = true;
    IRRegion.info(code).then(function (i) {
      out.innerHTML = "";
      out.appendChild(document.createTextNode((IRRegion.chosen() ? "Your state: " : "Not chosen yet, showing ") + i.name + " · "));
      var a = document.createElement("a");
      a.href = root + "regions/" + i.region + "/";
      a.textContent = i.regionName + " guide";
      out.appendChild(a);
      if (i.pack) {
        out.appendChild(document.createTextNode(" · "));
        var b = document.createElement("a");
        b.href = root + "states/" + i.code + "/";
        b.textContent = i.name + " pack";
        out.appendChild(b);
      }
    }).catch(function () {});
  }
  form.addEventListener("change", function (e) { if (e.target.name === "region") IRRegion.set(e.target.value); });
  IRRegion.onChange(show);
  show();
})();
