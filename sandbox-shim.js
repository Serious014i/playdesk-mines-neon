/*
 * Loads before every other script. Inside the PlayDesk sandbox the page has an
 * opaque origin, so touching storage or history throws. This swaps in safe
 * fallbacks and records whether saves will survive a reload.
 */
(function () {
  "use strict";

  function memoryStorage() {
    var data = new Map();
    return {
      get length() {
        return data.size;
      },
      key: function (index) {
        var keys = Array.from(data.keys());
        return index < keys.length ? keys[index] : null;
      },
      getItem: function (key) {
        return data.has(String(key)) ? data.get(String(key)) : null;
      },
      setItem: function (key, value) {
        data.set(String(key), String(value));
      },
      removeItem: function (key) {
        data.delete(String(key));
      },
      clear: function () {
        data.clear();
      }
    };
  }

  var persistent = false;
  try {
    var probe = "__glintfield_probe__";
    window.localStorage.setItem(probe, "1");
    window.localStorage.removeItem(probe);
    persistent = true;
  } catch (error) {
    persistent = false;
  }

  if (!persistent) {
    try {
      Object.defineProperty(window, "localStorage", {
        configurable: true,
        value: memoryStorage()
      });
    } catch (error) {
      window.glintMemoryStorage = memoryStorage();
    }
  }
  window.glintStoragePersists = persistent;

  ["pushState", "replaceState"].forEach(function (name) {
    try {
      var original = window.history[name];
      window.history[name] = function () {
        try {
          return original.apply(window.history, arguments);
        } catch (error) {
          return undefined;
        }
      };
    } catch (error) {
      /* History is unavailable here; the game never depends on it. */
    }
  });
})();
