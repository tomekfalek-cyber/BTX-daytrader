/**
 * LIVE gate — preferuj LIVE z BTX_LIVE_TRUTH / DQ; bez LIVE obniż siłę sygnału.
 */
(function (global) {
  'use strict';
  if (global.__BTX_LIVE_HARD_GATE__) return;
  global.__BTX_LIVE_HARD_GATE__ = true;

  var MAX_AGE_MS = 20 * 60 * 1000;

  function isSymLive(sym) {
    try {
      if (global.BTX_LIVE_TRUTH && typeof global.BTX_LIVE_TRUTH.isLive === 'function') {
        if (global.BTX_LIVE_TRUTH.isLive(sym)) return true;
      }
      if (global.BTX_DQ && typeof global.BTX_DQ.quality === 'function') {
        var q = global.BTX_DQ.quality(sym);
        if (q && q.state === 'LIVE') return true;
      }
    } catch (e) {}
    var ST = global.ST;
    if (!ST || !ST.liveSource || !ST.liveSource[sym]) return false;
    return Date.now() - ST.liveSource[sym] < MAX_AGE_MS;
  }

  function anyLive() {
    try {
      if (global.BTX_LIVE_TRUTH && global.BTX_LIVE_TRUTH.SPEC) {
        var keys = Object.keys(global.BTX_LIVE_TRUTH.SPEC).filter(function (k) { return k !== 'SIE'; });
        for (var i = 0; i < keys.length; i++) {
          if (isSymLive(keys[i])) return true;
        }
      }
    } catch (e) {}
    var ST = global.ST;
    if (!ST || !ST.liveSource) return false;
    var t = Date.now();
    return Object.keys(ST.liveSource).some(function (k) {
      return t - ST.liveSource[k] < MAX_AGE_MS;
    });
  }

  function markFromSeries(sym) {
    var ST = global.ST || (global.ST = {});
    ST.liveSource = ST.liveSource || {};
    ST.liveSource[sym] = Date.now();
    global.__BTX_LAST_LIVE_TS = Date.now();
  }

  function patchEvaluate() {
    if (typeof global.evaluate !== 'function' || global.evaluate.__liveGate3) return;
    var orig = global.evaluate;
    global.evaluate = function (m) {
      var g = orig.apply(this, arguments);
      if (!g) return g;
      var sym = g.sym || (m && m.s);
      var live = sym && isSymLive(sym);
      try {
        if (sym && global.BTX_DQ && global.BTX_DQ.canTrade) {
          var chk = global.BTX_DQ.canTrade(sym);
          if (!chk.ok) {
            g.dqBlock = true;
            g.dqWhy = chk.why;
            g.why = (g.why || '') + (g.why ? ' · ' : '') + chk.why;
            if (g.side === 'LONG' || g.side === 'SHORT') {
              if ((g.strength || 0) > 1) g.strength = 1;
            }
          }
        }
      } catch (e) {}
      if (!live) {
        g.liveBlocked = !anyLive();
        if (g.side === 'LONG' || g.side === 'SHORT') {
          g.why = (g.why || '') + (g.why ? ' · ' : '') + (anyLive() ? 'seria (brak LIVE tego symbolu)' : 'paper/seria');
          if ((g.strength || 0) > 2) g.strength = 2;
        }
      } else {
        g.liveOk = true;
      }
      return g;
    };
    try { Object.keys(orig).forEach(function (k) { global.evaluate[k] = orig[k]; }); } catch (e) {}
    global.evaluate.__liveGate3 = true;
  }

  function patchFetch() {
    if (typeof global.fetchReal !== 'function' || global.fetchReal.__liveMark) return;
    var orig = global.fetchReal;
    global.fetchReal = async function (sym) {
      var r = await orig.apply(this, arguments);
      try { markFromSeries(sym); } catch (e) {}
      return r;
    };
    global.fetchReal.__liveMark = true;
  }

  function boot() {
    patchEvaluate();
    patchFetch();
    setInterval(function () { patchEvaluate(); patchFetch(); }, 4000);
  }

  global.BTX_LIVE_GATE = { isSymLive: isSymLive, mark: markFromSeries, anyLive: anyLive };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 600); });
  else setTimeout(boot, 600);
})(typeof window !== 'undefined' ? window : globalThis);
