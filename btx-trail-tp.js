/**
 * BTX Trail + Partial TP — daytrade management po wejściu.
 * - po BE: trail SL o 0.6 ATR za ceną
 * - partial: 50% qty przy +1.2R (jeśli silnik wspiera qty)
 * Nie zamyka przed min-hold (hold-discipline).
 */
(function (global) {
  'use strict';
  if (global.__BTX_TRAIL_TP_V1__) return;
  global.__BTX_TRAIL_TP_V1__ = true;

  function log(msg, c) {
    try { if (global.log) global.log(msg, c || 'i'); } catch (e) {}
  }

  function pxOf(sym, fallback) {
    try {
      if (global.BTX_LIVE_TRUTH && BTX_LIVE_TRUTH.get) {
        var q = BTX_LIVE_TRUTH.get(sym);
        if (q && q.px > 0) return q.px;
      }
    } catch (e) {}
    try {
      if (typeof global.last === 'function') {
        var b = global.last(sym);
        if (b && b.c > 0) return b.c;
      }
    } catch (e2) {}
    return fallback;
  }

  function atrOf(sym) {
    try {
      var a = global.ST && ST.series && ST.series[sym];
      if (!a || a.length < 15) return null;
      var s = 0, n = 14;
      for (var i = a.length - n; i < a.length; i++) {
        var x = a[i], pc = a[i - 1].c;
        s += Math.max(x.h - x.l, Math.abs(x.h - pc), Math.abs(x.l - pc));
      }
      return s / n;
    } catch (e) { return null; }
  }

  function manage() {
    var ST = global.ST || {};
    var pos = ST.pos || {};
    Object.keys(pos).forEach(function (sym) {
      var p = pos[sym];
      if (!p) return;
      var entry = +p.entry || 0;
      if (!entry) return;
      var px = pxOf(sym, entry);
      var risk = +p.risk0 || Math.abs(entry - (+p.stop || entry)) || 0;
      if (!(risk > 0)) {
        var atr = atrOf(sym) || entry * 0.004;
        risk = atr * 1.2;
        p.risk0 = risk;
      }
      var fav = p.side === 'LONG' ? (px - entry) : (entry - px);
      var rMultiple = fav / risk;

      if (!p.partialDone && rMultiple >= 1.2 && p.qty && p.qty > 1) {
        var cut = Math.max(1, Math.floor(p.qty * 0.5));
        if (cut < p.qty) {
          var left = p.qty - cut;
          var pnlPart = p.side === 'LONG' ? (px - entry) * cut : (entry - px) * cut;
          if (p.rate) pnlPart *= p.rate;
          try {
            ST.cash = (ST.cash || 0) + (p.margin || 0) * (cut / p.qty) + pnlPart;
          } catch (e0) {}
          p.qty = left;
          p.partialDone = true;
          p.margin = (p.margin || 0) * (left / (left + cut));
          log('PARTIAL TP ' + sym + ' 50%@' + rMultiple.toFixed(2) + 'R qty→' + left, 'g');
        }
      }

      if (p.be || rMultiple >= 1.0) {
        if (!p.be) {
          p.stop = entry;
          p.be = true;
          log('TRAIL BE ' + sym, 'g');
        }
        var atr2 = atrOf(sym) || risk / 1.2;
        var trail = atr2 * 0.6;
        if (p.side === 'LONG') {
          var ns = px - trail;
          if (ns > p.stop) p.stop = ns;
        } else {
          var ns2 = px + trail;
          if (ns2 < p.stop) p.stop = ns2;
        }
      }
    });
  }

  setInterval(manage, 4000);
  setTimeout(manage, 1500);
  global.BTX_TRAIL_TP = { manage: manage };
})(typeof window !== 'undefined' ? window : globalThis);
