/**
 * BTX Data Quality — jawna jakość danych per instrument.
 * Stany: LIVE | STALE | SEED | DEAD
 * - Baner z przyczyną
 * - Blokada sygnałów / open na danych niewiarygodnych (tryb LIVE)
 */
(function (global) {
  'use strict';
  if (global.__BTX_DATA_QUALITY__) return;
  global.__BTX_DATA_QUALITY__ = true;

  var MAX_LIVE_MS = 15 * 60 * 1000;
  var MAX_STALE_MS = 4 * 60 * 60 * 1000;
  var BLOCK_ON = { SEED: true, DEAD: true };

  function now() { return Date.now(); }

  function getQ(sym) {
    try {
      if (global.BTX_LIVE_TRUTH && global.BTX_LIVE_TRUTH.get) {
        var q = global.BTX_LIVE_TRUTH.get(sym);
        if (q) return q;
        if (sym === 'SIE') return global.BTX_LIVE_TRUTH.get('SIE.DE');
      }
    } catch (e) {}
    return null;
  }

  function quality(sym) {
    var q = getQ(sym);
    if (!q || !(q.px > 0)) {
      return { state: 'DEAD', reason: 'brak kwotowania', px: null, ageMs: null, src: null };
    }
    var age = now() - (q.at || 0);
    var src = q.src || '';
    if (q.live && age <= MAX_LIVE_MS && src !== 'seed' && src !== 'last-good') {
      return { state: 'LIVE', reason: src || 'live', px: q.px, ageMs: age, src: src };
    }
    if (age <= MAX_STALE_MS && (src === 'last-good' || q.live === false || age > MAX_LIVE_MS)) {
      return { state: 'STALE', reason: 'nieaktualne (' + Math.round(age / 60000) + ' min)', px: q.px, ageMs: age, src: src || 'stale' };
    }
    if (src === 'seed' || !q.live) {
      return { state: 'SEED', reason: 'syntetyczne/seed', px: q.px, ageMs: age, src: 'seed' };
    }
    return { state: 'DEAD', reason: 'za stare / niewiarygodne', px: q.px, ageMs: age, src: src };
  }

  function isTrusted(sym) {
    var q = quality(sym);
    return q.state === 'LIVE' || q.state === 'STALE';
  }

  function canTrade(sym) {
    var q = quality(sym);
    if (BLOCK_ON[q.state]) return { ok: false, why: 'dane ' + q.state + ': ' + q.reason, quality: q };
    return { ok: true, why: '', quality: q };
  }

  function color(state) {
    if (state === 'LIVE') return '#4ade80';
    if (state === 'STALE') return '#fbbf24';
    if (state === 'SEED') return '#f87171';
    return '#94a3b8';
  }

  function banner() {
    var el = document.getElementById('btx-dq-banner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-dq-banner';
      el.style.cssText = 'position:fixed;bottom:10px;left:10px;z-index:10002;padding:8px 10px;border-radius:8px;font-size:10px;background:rgba(15,23,42,.96);border:1px solid rgba(251,191,36,.45);color:#e2e8f0;max-width:420px;max-height:38vh;overflow:auto;line-height:1.4';
      document.body.appendChild(el);
    }

    var syms = [];
    try {
      if (global.BTX_LIVE_TRUTH && global.BTX_LIVE_TRUTH.SPEC) {
        syms = Object.keys(global.BTX_LIVE_TRUTH.SPEC).filter(function (k) { return k !== 'SIE'; });
      }
    } catch (e) {}
    if (!syms.length) {
      syms = ['NVDA', 'TSLA', 'META', 'AAPL', 'QQQ', 'SPY', 'ASML', 'SAP', 'SIE.DE', 'EURUSD', 'GBPUSD', 'USDJPY', 'ANT'];
    }

    var counts = { LIVE: 0, STALE: 0, SEED: 0, DEAD: 0 };
    var rows = [];
    syms.forEach(function (sym) {
      var q = quality(sym);
      counts[q.state] = (counts[q.state] || 0) + 1;
      var c = color(q.state);
      rows.push(
        '<span style="color:' + c + '">' + sym + '</span> ' +
        '<b style="color:' + c + '">' + q.state + '</b> ' +
        (q.px != null ? q.px : '—') +
        ' <span style="color:#64748b">' + (q.reason || '') + '</span>'
      );
    });

    var blockN = (counts.SEED || 0) + (counts.DEAD || 0);
    el.innerHTML =
      '<b style="color:#fbbf24">DATA QUALITY</b> ' +
      '<span style="color:#4ade80">L' + counts.LIVE + '</span>/' +
      '<span style="color:#fbbf24">S' + counts.STALE + '</span>/' +
      '<span style="color:#f87171">X' + blockN + '</span>' +
      (blockN ? ' · <span style="color:#f87171">sygnały SEED/DEAD zablokowane</span>' : '') +
      '<br>' + rows.join('<br>');
  }

  function patchOpen() {
    if (typeof global.openPos !== 'function' || global.openPos.__dq) return;
    var prev = global.openPos;
    global.openPos = function (g) {
      try {
        var sym = g && (g.sym || g.s || g.symbol);
        if (sym) {
          var chk = canTrade(sym);
          if (!chk.ok) {
            if (global.log) global.log('DQ BLOCK OPEN ' + sym + ' — ' + chk.why, 'r');
            return null;
          }
        }
      } catch (e) {}
      return prev.apply(this, arguments);
    };
    global.openPos.__dq = true;
  }

  function patchSignals() {
    try {
      if (!global.ST || !Array.isArray(global.ST.sig)) return;
      global.ST.sig.forEach(function (g) {
        if (!g || !g.sym) return;
        var chk = canTrade(g.sym);
        if (!chk.ok) {
          g.dqBlock = true;
          g.dqWhy = chk.why;
        } else {
          g.dqBlock = false;
          g.dqWhy = '';
        }
      });
    } catch (e) {}
  }

  function patchElite() {
    try {
      if (!global.BTX_ELITE || typeof global.BTX_ELITE.canAutoOpen !== 'function') return;
      if (global.BTX_ELITE.canAutoOpen.__dq) return;
      var prev = global.BTX_ELITE.canAutoOpen;
      global.BTX_ELITE.canAutoOpen = function (g) {
        try {
          var sym = g && (g.sym || g.s);
          if (sym) {
            var chk = canTrade(sym);
            if (!chk.ok) return { ok: false, why: chk.why };
          }
        } catch (e) {}
        return prev.apply(this, arguments);
      };
      global.BTX_ELITE.canAutoOpen.__dq = true;
    } catch (e2) {}
  }

  function tick() {
    patchOpen();
    patchElite();
    patchSignals();
    banner();
  }

  global.BTX_DQ = {
    quality: quality,
    isTrusted: isTrusted,
    canTrade: canTrade,
    refresh: tick,
    MAX_LIVE_MS: MAX_LIVE_MS,
    MAX_STALE_MS: MAX_STALE_MS
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(tick, 1200); });
  } else {
    setTimeout(tick, 1200);
  }
  setInterval(tick, 12000);
})(typeof window !== 'undefined' ? window : globalThis);
