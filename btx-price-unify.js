/**
 * BTX Price Unify — jedno źródło ceny: BTX_LIVE_TRUTH.
 */
(function (global) {
  'use strict';
  if (global.__BTX_PRICE_UNIFY__) return;
  global.__BTX_PRICE_UNIFY__ = true;

  function now() { return Date.now(); }

  function truthQ(sym) {
    try {
      if (!global.BTX_LIVE_TRUTH || !global.BTX_LIVE_TRUTH.get) return null;
      return global.BTX_LIVE_TRUTH.get(sym) || (sym === 'SIE' ? global.BTX_LIVE_TRUTH.get('SIE.DE') : null);
    } catch (e) { return null; }
  }

  function syncSymbols() {
    try {
      (global.SYMBOLS || []).forEach(function (m) {
        if (!m || !m.s) return;
        var q = truthQ(m.s);
        if (q && q.px > 0) {
          m.b = q.px;
          if (q.ccy) m.ccy = q.ccy;
        }
      });
    } catch (e) {}
    try {
      if (global.BTX_KERNEL && Array.isArray(global.BTX_KERNEL.list)) {
        global.BTX_KERNEL.list.forEach(function (m) {
          if (!m || !m.s) return;
          var q = truthQ(m.s);
          if (q && q.px > 0) m.b = q.px;
        });
      }
    } catch (e2) {}
  }

  function syncLiveSource() {
    try {
      var ST = global.ST || (global.ST = {});
      ST.liveSource = ST.liveSource || {};
      if (!global.BTX_LIVE_TRUTH || !global.BTX_LIVE_TRUTH.SPEC) return;
      Object.keys(global.BTX_LIVE_TRUTH.SPEC).forEach(function (sym) {
        if (sym === 'SIE') return;
        var q = truthQ(sym);
        if (q && q.live && q.at && now() - q.at < 20 * 60 * 1000) {
          ST.liveSource[sym] = q.at;
          if (sym === 'SIE.DE') ST.liveSource.SIE = q.at;
        }
      });
    } catch (e) {}
  }

  function patchLast() {
    if (typeof global.last !== 'function') return;
    if (global.last.__unify) return;
    var prev = global.last;
    global.last = function (sym) {
      var q = truthQ(sym);
      if (q && q.px > 0) {
        return {
          t: q.at || now(),
          o: q.px, h: q.px, l: q.px, c: q.px, v: 0,
          live: !!q.live, src: q.src || 'truth'
        };
      }
      return prev.apply(this, arguments);
    };
    global.last.__unify = true;
  }

  function patchGate() {
    try {
      if (!global.BTX_LIVE_GATE) return;
      var prev = global.BTX_LIVE_GATE.isSymLive;
      global.BTX_LIVE_GATE.isSymLive = function (sym) {
        try {
          if (global.BTX_LIVE_TRUTH && typeof global.BTX_LIVE_TRUTH.isLive === 'function') {
            if (global.BTX_LIVE_TRUTH.isLive(sym)) return true;
          }
          if (global.BTX_DQ && typeof global.BTX_DQ.quality === 'function') {
            var q = global.BTX_DQ.quality(sym);
            if (q && q.state === 'LIVE') return true;
          }
        } catch (e) {}
        return prev ? prev(sym) : false;
      };
    } catch (e2) {}
  }

  function tick() {
    syncSymbols();
    syncLiveSource();
    patchLast();
    patchGate();
  }

  global.BTX_PRICE_UNIFY = { tick: tick, truthQ: truthQ };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(tick, 1500); });
  } else {
    setTimeout(tick, 1500);
  }
  setInterval(tick, 3000);
})(typeof window !== 'undefined' ? window : globalThis);
