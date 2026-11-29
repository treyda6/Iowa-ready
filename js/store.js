/* On-device storage for personal data. IndexedDB, with a localStorage fallback.
   Nothing here is ever sent to a server. */
(function () {
  "use strict";
  var DB = "iowa-ready-personal", STORE = "kv", dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      if (!("indexedDB" in window)) return reject(new Error("no indexedDB"));
      var req = indexedDB.open(DB, 1);
      req.onupgradeneeded = function () { req.result.createObjectStore(STORE); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbp;
  }
  function tx(mode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(STORE, mode), s = t.objectStore(STORE), out;
        out = fn(s);
        t.oncomplete = function () { resolve(out && "result" in out ? out.result : undefined); };
        t.onerror = function () { reject(t.error); };
      });
    });
  }
  var ls = {
    get: function (k) { try { return Promise.resolve(JSON.parse(localStorage.getItem("ir-p:" + k))); } catch (e) { return Promise.resolve(null); } },
    set: function (k, v) { localStorage.setItem("ir-p:" + k, JSON.stringify(v)); return Promise.resolve(); },
    keys: function () { return Promise.resolve(Object.keys(localStorage).filter(function (k) { return k.indexOf("ir-p:") === 0; }).map(function (k) { return k.slice(5); })); },
    clear: function () { Object.keys(localStorage).forEach(function (k) { if (k.indexOf("ir-p:") === 0) localStorage.removeItem(k); }); return Promise.resolve(); }
  };

  var IRStore = {
    get: function (k) { return tx("readonly", function (s) { return s.get(k); }).catch(function () { return ls.get(k); }); },
    set: function (k, v) { return tx("readwrite", function (s) { s.put(v, k); }).catch(function () { return ls.set(k, v); }); },
    keys: function () { return tx("readonly", function (s) { return s.getAllKeys(); }).catch(function () { return ls.keys(); }); },
    clear: function () { return tx("readwrite", function (s) { s.clear(); }).catch(function () { return ls.clear(); }); },
    /* Items expiring within `days` (and already expired) across go-bag and pantry. */
    expiring: function (days) {
      var now = new Date(); now.setHours(0, 0, 0, 0);
      var limit = new Date(now.getTime() + days * 86400000);
      return Promise.all([IRStore.get("gobag"), IRStore.get("pantry")]).then(function (r) {
        var out = [];
        [["Go-bag", r[0]], ["Pantry", r[1]]].forEach(function (pair) {
          ((pair[1] && pair[1].items) || []).forEach(function (it) {
            if (!it.exp) return;
            var d = new Date(it.exp + "T00:00:00");
            if (d <= limit) out.push({ where: pair[0], name: it.name, exp: it.exp, expired: d < now });
          });
        });
        return out.sort(function (a, b) { return a.exp < b.exp ? -1 : 1; });
      });
    }
  };
  window.IRStore = IRStore;
})();
