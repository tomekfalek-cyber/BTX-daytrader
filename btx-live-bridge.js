/**
 * BTX Live Bridge — CENY LIVE bierze EU/US/FX z LIVE TRUTH (Yahoo), gdy brak Twelve.
 */
(function (global) {
  'use strict';
  if (global.__BTX_LIVE_BRIDGE__) return;
  global.__BTX_LIVE_BRIDGE__ = true;

  function now() { return Date.now(); }

  function truthQuote(sym) {
    try {
      if (!global.BTX_LIVE_TRUTH || !global.BTX_LIVE_TRUTH.get) return null;
      var q = global.BTX_LIVE_TRUTH.get(sym);
      if (!q || !(q.px > 0)) return null;
      return q;
    } catch (e) { return null; }
  }

  function sync() {
    var LIVE = global.BTX_LIVE;
    if (!LIVE || !LIVE.info) return 0;
    var n = 0;
    (global.SYMBOLS || []).forEach(function (m) {
      if (!m || !m.s) return;
      var q = truthQuote(m.s);
      if (!q) return;
      var prev = LIVE.info[m.s] || {};
      if (prev.ok && prev.src === 'twelve' && prev.fetchedAt && now() - prev.fetchedAt < 120000) return;
      LIVE.info[m.s] = {
        ok: true,
        price: q.px,
        barT: q.at || now(),
        fetchedAt: q.at || now(),
        err: '',
        src: q.src || 'yahoo',
        bars: q.bars ? q.bars.length : (prev.bars || 0)
      };
      n++;
    });
    return n;
  }

  function patchStatus() {
    var LIVE = global.BTX_LIVE;
    if (!LIVE || typeof LIVE.status !== 'function' || LIVE.status.__bridge) return;
    var prev = LIVE.status;
    LIVE.status = function (m) {
      sync();
      var sym = m && (m.s || m.sym);
      var q = sym ? truthQuote(sym) : null;
      if (q && q.px > 0) return { ok: true, why: '', src: q.src || 'yahoo' };
      return prev.apply(this, arguments);
    };
    LIVE.status.__bridge = true;
    LIVE.syncFromTruth = sync;
    LIVE.__v2 = true;
  }

  function refreshBadge() {
    var badge = document.getElementById('btx-live-badge');
    if (!badge) return;
    sync();
    var list = global.SYMBOLS || [];
    var ok = 0, yahooN = 0;
    list.forEach(function (m) {
      try {
        var s = global.BTX_LIVE && BTX_LIVE.status(m);
        if (s && s.ok) {
          ok++;
          var inf = BTX_LIVE.info[m.s];
          if (inf && String(inf.src || '').indexOf('yahoo') >= 0) yahooN++;
        }
      } catch (e) {}
    });
    if (ok > 0) {
      badge.style.background = ok >= list.length ? '#064e3b' : '#78350f';
      badge.textContent = 'CENY LIVE ' + ok + '/' + list.length + (yahooN ? ' · Yahoo ' + yahooN : '');
    }
    var panel = document.getElementById('btx-live-panel');
    if (panel && panel.style.display !== 'none') {
      var rows = '';
      list.forEach(function (m) {
        var inf = (global.BTX_LIVE && BTX_LIVE.info[m.s]) || {};
        var s = global.BTX_LIVE ? BTX_LIVE.status(m) : { ok: false, why: '?' };
        var px = inf.price != null ? Number(inf.price).toFixed(Number(inf.price) < 10 ? 4 : 2) : '—';
        var label = s.ok ? ('LIVE · ' + (inf.src || s.src || 'yahoo')) : ('BRAK: ' + (s.why || ''));
        rows += '<tr><td style="padding:1px 8px 1px 0">' + m.s + '</td><td style="padding:1px 8px;text-align:right">' + px +
          '</td><td style="padding:1px 0;color:' + (s.ok ? '#34d399' : '#f87171') + '">' + label + '</td></tr>';
      });
      panel.innerHTML = '<table style="border-collapse:collapse">' + rows + '</table>' +
        '<div style="margin-top:6px;color:#94a3b8">EU (ASML/SAP/SIE.DE) z Yahoo LIVE TRUTH — bez klucza Twelve.</div>';
    }
  }

  function tick() {
    try { patchStatus(); sync(); refreshBadge(); } catch (e) {}
  }

  setInterval(tick, 2000);
  setTimeout(tick, 600);
  setTimeout(tick, 2000);
})(typeof window !== 'undefined' ? window : globalThis);
