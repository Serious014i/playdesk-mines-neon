/* Ad breaks, handled by the PlayDesk page that hosts the game. */
(function () {
  "use strict";

  var GF = (window.GF = window.GF || {});
  var TIMEOUT_MS = 20000;
  var pending = null;
  var serial = 0;

  function finish(status) {
    if (!pending) return;
    var current = pending;
    pending = null;
    window.clearTimeout(current.timer);
    current.resolve(status);
  }

  window.addEventListener("message", function (event) {
    var data = event.data;
    if (event.source !== window.parent || !data || data.type !== "playdesk:ad-result") return;
    if (!pending || data.requestId !== pending.id) return;
    finish(data.status === "completed" || data.status === "skipped" ? data.status : "unavailable");
  });

  /* Resolves with "completed", "skipped" or "unavailable". Never rejects. */
  function request(placement, reason) {
    if (window.parent === window || pending) return Promise.resolve("unavailable");
    serial += 1;
    var id = "glintfield-" + Date.now() + "-" + serial;
    return new Promise(function (resolve) {
      pending = {
        id: id,
        resolve: resolve,
        timer: window.setTimeout(function () {
          finish("unavailable");
        }, TIMEOUT_MS)
      };
      try {
        window.parent.postMessage(
          { type: "playdesk:ad-break", requestId: id, placement: placement, reason: reason },
          "*"
        );
      } catch (error) {
        finish("unavailable");
      }
    });
  }

  GF.ads = {
    request: request,
    giveUp: function () {
      finish("unavailable");
    },
    hosted: function () {
      return window.parent !== window;
    }
  };
})();
