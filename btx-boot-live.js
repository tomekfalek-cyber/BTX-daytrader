/**
 * BTX Boot Live gp14 — boost + trail + desk + stop-cool
 */
(function (global) {
  'use strict';
  if (global.__BTX_BOOT_LIVE_GP14__) return;
  global.__BTX_BOOT_LIVE_GP14__ = true;
  global.__BTX_BOOT_LIVE_GP13__ = true;
  global.__BTX_BOOT_LIVE__ = true;

  function neutralizeUniverse() {
    try {
      function livePx(sym) {
        try {
          if (global.BTX_LIVE_TRUTH && global.BTX_LIVE_TRUTH.get) {
            var q = global.BTX_LIVE_TRUTH.get(sym);
            if (q && q.px > 0) return q.px;
          }
        } catch (e) {}
        return null;
      }
      (global.SYMBOLS || []).forEach(function (m) {
        if (!m || !m.s) return;
        var px = livePx(m.s);
        if (px != null) m.b = px;
      });
    } catch (e) {}
  }

  var scripts = [
    'btx-finance-guard.js?v=gp10',
    'btx-usd-display.js?v=gp10',
    'btx-live-truth.js?v=gp10',
    'btx-data-quality.js?v=gp10',
    'btx-price-unify.js?v=gp10',
    'btx-canon-enforce.js?v=gp10',
    'chart-live.js?v=gp10',
    'universe-sync.js?v=live2',
    'btx-signal-sticky.js?v=sticky4',
    'skip-reason-ui.js?v=radar4',
    'btx-ui-overlays.js?v=ui1',
    'btx-live-bridge.js?v=lb1',
    'btx-daytrader-boost.js?v=dtb2',
    'btx-trail-tp.js?v=tt1',
    'btx-stop-cool.js?v=sc1',
    'btx-dt-desk.js?v=desk1'
  ];

  function loadNext(i) {
    if (i >= scripts.length) {
      neutralizeUniverse();
      setInterval(neutralizeUniverse, 3000);
      return;
    }
    var s = document.createElement('script');
    s.src = scripts[i];
    s.async = false;
    s.onload = function () { loadNext(i + 1); };
    s.onerror = function () { loadNext(i + 1); };
    document.head.appendChild(s);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(function () { loadNext(0); }, 300); });
  } else {
    setTimeout(function () { loadNext(0); }, 300);
  }
})(typeof window !== 'undefined' ? window : this);
