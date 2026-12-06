/**
 * BTX Boot Live gp10 + neutralizacja starego universe-sync (seed 700)
 */
(function (global) {
  'use strict';
  if (global.__BTX_BOOT_LIVE__) return;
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
      function fixList(list) {
        if (!list || !list.length) return;
        list.forEach(function (m) {
          if (!m || !m.s) return;
          var px = livePx(m.s);
          if (px != null) m.b = px;
          if (m.s === 'ASML' && m.b < 900) m.b = px || 1247;
          if (m.s === 'SAP' && (m.b < 150 || m.b > 250)) m.b = px || 191;
          if (m.s === 'SIE.DE' && m.b < 200) m.b = px || 268;
        });
      }
      if (global.BTX_UNI_SYNC) {
        if (global.BTX_UNI_SYNC.list) fixList(global.BTX_UNI_SYNC.list);
        global.BTX_UNI_SYNC.apply = function () {
          try {
            fixList(global.BTX_UNI_SYNC.list);
            if (global.BTX_UNI_SYNC.list) {
              global.SYMBOLS = global.BTX_UNI_SYNC.list.map(function (m) {
                var px = livePx(m.s);
                return {
                  s: m.s, n: m.n, t: m.t,
                  b: px != null ? px : m.b,
                  v: m.v, mkt: m.mkt, xtb: m.xtb, ccy: m.ccy
                };
              });
            }
          } catch (e) {}
        };
      }
      if (global.BTX_UNI && global.BTX_UNI.list) {
        fixList(global.BTX_UNI.list);
        global.BTX_UNI.apply = function () {
          try {
            fixList(global.BTX_UNI.list);
            global.SYMBOLS = global.BTX_UNI.list.map(function (m) {
              var px = livePx(m.s);
              return { s: m.s, n: m.n, t: m.t, b: px != null ? px : m.b, v: m.v, mkt: m.mkt, xtb: m.xtb, ccy: m.ccy };
            });
          } catch (e) {}
        };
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
    'btx-signal-sticky.js?v=gp10'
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
