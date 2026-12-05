/**
 * BTX Entry Engine — jeden kanoniczny pipeline wejscia.
 * Kolejnosc: flagi -> limity -> ranking -> openPos
 */
(function (global) {
  'use strict';
  if (global.__BTX_ENTRY_ENGINE__) return;
  global.__BTX_ENTRY_ENGINE__ = true;

  function log(msg, c) {
    if (global.log) global.log(msg, c || 'i');
  }

  function forceFlags() {
    try {
      localStorage.setItem('BTX_AUTONOMY_ON', '1');
      localStorage.setItem('BTX_ALLOW_STOP_DAY', '0');
      localStorage.setItem('BTX_TRADE_MODE', 'trade');
      localStorage.setItem('BTX_REQUIRE_LIVE', '0');
      localStorage.setItem('BTX_KILL_SWITCH', '0');
    } catch (e) {}
    if (global.ST) {
      global.ST.blocked = false;
      global.ST.stopForDay = false;
    }
  }

  function skipReason(g) {
    var ST = global.ST || {};
    var CFG = global.CFG || {};
    if (!g || (g.side !== 'LONG' && g.side !== 'SHORT')) return 'brak kierunku';
    if (g.stickyOnly) return 'sticky (tylko plan XTB)';
    if (ST.blocked) return 'blokada dnia';
    var maxP = CFG.maxPos || 2;
    var n = ST.pos ? Object.keys(ST.pos).length : 0;
    if (n >= maxP) return 'max pozycji ' + n + '/' + maxP;
    if (ST.pos && ST.pos[g.sym]) return 'juz otwarte ' + g.sym;
    if (ST.cool && ST.cool[g.sym] > 0) return 'cooldown ' + g.sym;
    if (!(ST.cash > 0)) return 'brak cash';
    if ((g.strength || 0) < 3) return 'sila < 3 (CANON)';
    try {
      if (global.BTX_ELITE && global.BTX_ELITE.canAutoOpen) {
        var cg = global.BTX_ELITE.canAutoOpen(g);
        if (!cg.ok) return cg.why;
      }
    } catch (eE) {}
    return '';
  }

  function rankTop() {
    var sig = (global.ST && global.ST.sig) || [];
    return sig
      .filter(function (g) { return g && (g.side === 'LONG' || g.side === 'SHORT') && !g.stickyOnly; })
      .map(function (g) {
        var q = (g.strength || 0) * 20;
        if (g.htf === 'UP' && g.side === 'LONG') q += 10;
        if (g.htf === 'DN' && g.side === 'SHORT') q += 10;
        return { g: g, q: q };
      })
      .sort(function (a, b) { return b.q - a.q; })
      .map(function (x) { return x.g; });
  }

  function tryOpenBest() {
    forceFlags();
    var ranked = rankTop();
    for (var i = 0; i < ranked.length; i++) {
      var g = ranked[i];
      var why = skipReason(g);
      if (why) {
        log('SKIP: ' + (g.sym || '?') + ' — ' + why, 'i');
        continue;
      }
      if (typeof global.openPos !== 'function') {
        log('SKIP: brak openPos', 'r');
        return null;
      }
      global.openPos(g);
      var ST = global.ST || {};
      if (ST.pos && ST.pos[g.sym]) {
        log('OPEN: ' + g.side + ' ' + g.sym + ' siła ' + (g.strength || 0), 'g');
        return g;
      }
      log('SKIP: ' + g.sym + ' — openPos nie utworzyl pozycji (sizing/sesja/capital)', 'i');
    }
    return null;
  }

  function boot() {
    forceFlags();
    setInterval(function () {
      forceFlags();
      try { tryOpenBest(); } catch (e) {}
    }, 15000);
  }

  global.BTX_ENTRY = { tryOpenBest: tryOpenBest, skipReason: skipReason, rankTop: rankTop };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 2000); });
  else setTimeout(boot, 2000);
})(typeof window !== 'undefined' ? window : globalThis);
