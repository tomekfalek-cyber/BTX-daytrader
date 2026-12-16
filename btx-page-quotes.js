/**
 * BTX Page Quotes — ceny z data/live-quotes.json (ten sam origin, BEZ CORS).
 * Aktualizowane przez GitHub Action co ~10 min (scripts/fetch-live-quotes.mjs).
 * To jest niezawodny fallback, gdy Yahoo w przeglądarce nie działa.
 */
(function (global) {
  'use strict';
  if (global.__BTX_PAGE_QUOTES__) return;
  global.__BTX_PAGE_QUOTES__ = true;

  var URLS = [
    'data/live-quotes.json',
    './data/live-quotes.json',
    'https://tomekfalek-cyber.github.io/BTX-daytrader/data/live-quotes.json'
  ];
  var last = null;
  var lastAt = 0;

  function now() { return Date.now(); }

  function apply(pack) {
    if (!pack || !pack.quotes) return 0;
    var ST = global.ST;
    var n = 0;
    Object.keys(pack.quotes).forEach(function (sym) {
      var q = pack.quotes[sym];
      if (!q || !(q.px > 0)) return;
      var px = +q.px, ccy = q.ccy || '', ts = q.ts || pack.at || now();
      n++;
      try {
        if (ST) {
          ST.series = ST.series || {};
          ST.liveSource = ST.liveSource || {};
          var a = ST.series[sym];
          if (!a || !a.length) {
            ST.series[sym] = [{ t: ts, o: px, h: px, l: px, c: px, v: 0, live: true, src: 'page-json' }];
          } else {
            var lastB = a[a.length - 1];
            lastB.c = px;
            lastB.h = Math.max(lastB.h || px, px);
            lastB.l = Math.min(lastB.l || px, px);
            lastB.live = true;
            lastB.src = 'page-json';
          }
          ST.liveSource[sym] = now();
          if (ST.pos && ST.pos[sym]) ST.pos[sym].cp = px;
        }
        (global.SYMBOLS || []).forEach(function (m) {
          if (m.s === sym || (sym === 'SIE.DE' && m.s === 'SIE')) {
            m.b = px;
            if (ccy === 'EUR') { m.ccy = 'EUR'; m.mkt = 'EU'; }
          }
        });
        // RT Q
        if (global.BTX_RT && global.BTX_RT.Q) {
          global.BTX_RT.Q[sym] = { px: px, ts: ts, at: now(), src: 'page-json', ccy: ccy };
          if (sym === 'SIE.DE') global.BTX_RT.Q.SIE = global.BTX_RT.Q[sym];
        }
        // all-quotes / live-truth
        [global.BTX_ALL_QUOTES, global.BTX_LIVE_TRUTH].forEach(function (mod) {
          try {
            if (!mod || !mod.Q) return;
            mod.Q[sym] = { px: px, ccy: ccy, src: 'page-json', at: now(), live: true, ts: ts };
            if (sym === 'SIE.DE') mod.Q.SIE = mod.Q[sym];
          } catch (e0) {}
        });
        // xtb align prices
        try {
          if (global.BTX_XTB_PRICE && global.BTX_XTB_PRICE.prices) {
            global.BTX_XTB_PRICE.prices[sym] = { px: px, ccy: ccy || 'EUR', src: 'page-json', at: now(), live: true };
            if (sym === 'SIE.DE') global.BTX_XTB_PRICE.prices.SIE = global.BTX_XTB_PRICE.prices[sym];
          }
        } catch (e1) {}
        // BTX_LIVE.info
        try {
          if (global.BTX_LIVE && global.BTX_LIVE.info) {
            global.BTX_LIVE.info[sym] = { ok: true, price: px, barC: px, barT: ts, fetchedAt: now(), err: '', src: 'page-json', ccy: ccy };
          }
        } catch (e2) {}
      } catch (e) {}
    });
    last = pack;
    lastAt = now();
    try { if (typeof global.render === 'function') global.render(); } catch (e3) {}
    badge(n, pack);
    return n;
  }

  function badge(n, pack) {
    try {
      var el = document.getElementById('btx-page-quotes-badge');
      if (!el) {
        el = document.createElement('div');
        el.id = 'btx-page-quotes-badge';
        el.style.cssText = 'position:fixed;bottom:10px;right:10px;z-index:9997;padding:6px 10px;border-radius:8px;font:11px/1.35 Inter,system-ui,sans-serif;background:rgba(15,23,42,.94);border:1px solid rgba(52,211,153,.4);color:#a7f3d0;max-width:280px';
        document.body.appendChild(el);
      }
      var eu = ['ASML', 'SAP', 'SIE.DE'].map(function (s) {
        var q = pack.quotes[s];
        return q ? (s + ' ' + Number(q.px).toFixed(2) + '€') : (s + ' —');
      }).join(' · ');
      var age = Math.round((now() - (pack.at || now())) / 60000);
      el.innerHTML = '<b style="color:#6ee7b7">PAGE QUOTES</b> · ' + n + ' symboli · plik ' + age + ' min<br><span style="color:#e2e8f0">' + eu + '</span>';
    } catch (e) {}
  }

  async function pull() {
    var err = '';
    for (var i = 0; i < URLS.length; i++) {
      try {
        var r = await fetch(URLS[i] + (URLS[i].indexOf('?') >= 0 ? '&' : '?') + 't=' + now(), { cache: 'no-store' });
        if (!r.ok) { err = 'HTTP ' + r.status; continue; }
        var j = await r.json();
        if (j && j.quotes && apply(j) > 0) return true;
        err = 'puste quotes';
      } catch (e) { err = (e && e.message) || String(e); }
    }
    try { if (global.log) global.log('PAGE-QUOTES: ' + err, 'r'); } catch (e2) {}
    return false;
  }

  function boot() {
    pull();
    setInterval(pull, 60 * 1000);
    // po starcie RT / innych warstw — jeszcze raz wbij w series
    setTimeout(pull, 4000);
    setTimeout(pull, 12000);
  }

  global.BTX_PAGE_QUOTES = { pull: pull, last: function () { return last; }, lastAt: function () { return lastAt; } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 1500); });
  else setTimeout(boot, 1500);
})(typeof window !== 'undefined' ? window : globalThis);
