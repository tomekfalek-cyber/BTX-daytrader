/**
 * BTX Data Contract (audit) — spójność ceny listowej z ostatnią świecą LIVE.
 * Nie zmienia evaluate/openPos/risk — tylko czytelność i synchronizacja ST po LIVE.
 */
(function (global) {
  'use strict';
  if (global.__BTX_DATA_CONTRACT__) return;
  global.__BTX_DATA_CONTRACT__ = true;

  function lastClose(sym) {
    try {
      var a = global.ST && global.ST.series && global.ST.series[sym];
      if (a && a.length) return a[a.length - 1];
    } catch (e) {}
    return null;
  }

  function markLive(sym) {
    try {
      if (!global.ST) return;
      global.ST.liveSource = global.ST.liveSource || {};
      global.ST.liveSource[sym] = Date.now();
    } catch (e) {}
  }

  /** Jeśli lista pokazuje inną „środkową” niż ostatnia świeca LIVE — preferuj świecę (ta sama seria co sygnały). */
  function preferSeriesMid(sym, px) {
    var b = lastClose(sym);
    if (!b || !(b.c > 0)) return px;
    if (!b.live && !(global.ST && global.ST.liveSource && global.ST.liveSource[sym])) return px;
    if (!(px > 0)) return b.c;
    var dev = Math.abs(px / b.c - 1);
    // Duży rozjazd list vs seria przy LIVE → seria wygrywa (ten sam pipeline co score)
    if (dev > 0.015) return b.c;
    return px;
  }

  function badgeFor(sym) {
    try {
      if (global.BTX_PRICE && typeof global.BTX_PRICE.source === 'function') {
        return global.BTX_PRICE.source(sym);
      }
    } catch (e) {}
    var ls = global.ST && global.ST.liveSource && global.ST.liveSource[sym];
    if (!ls) return { kind: 'DEMO', label: 'DEMO' };
    var age = (Date.now() - ls) / 60000;
    if (age <= 45) return { kind: 'LIVE', label: 'LIVE Twelve ~' + Math.round(age) + 'm' };
    return { kind: 'STALE', label: 'STALE ~' + Math.round(age) + 'm' };
  }

  global.BTX_DATA = {
    lastClose: lastClose,
    markLive: markLive,
    preferSeriesMid: preferSeriesMid,
    badgeFor: badgeFor,
    note: 'Wykres i sygnały: Twelve Data 5m (timezone=Exchange). XTB CFD może różnić się spreadem/feedem.',
    version: 'audit2'
  };
})(typeof window !== 'undefined' ? window : globalThis);
