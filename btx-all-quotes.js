/**
 * BTX All-Quotes — jedna prawda cenowa dla całej listy instrumentów.
 * Każdy symbol: Twelve → Yahoo → seed tylko jako awaria.
 * last() / serie / SYMBOLS[].b / openPos = to samo źródło.
 */
(function (global) {
  'use strict';
  if (global.__BTX_ALL_QUOTES_V1__) return;
  global.__BTX_ALL_QUOTES_V1__ = true;

  var SPEC = {
    'NVDA':   { td: 'NVDA', exchange: 'NASDAQ', yahoo: 'NVDA',    ccy: 'USD', mkt: 'US', min: 80,   max: 400,  seed: 152,  dig: 2 },
    'ANT':    { td: 'ANT',  exchange: 'NASDAQ', yahoo: 'ANT',     ccy: 'USD', mkt: 'US', min: 10,   max: 200,  seed: 83,   dig: 2 },
    'TSLA':   { td: 'TSLA', exchange: 'NASDAQ', yahoo: 'TSLA',    ccy: 'USD', mkt: 'US', min: 150,  max: 600,  seed: 410,  dig: 2 },
    'META':   { td: 'META', exchange: 'NASDAQ', yahoo: 'META',    ccy: 'USD', mkt: 'US', min: 200,  max: 900,  seed: 645,  dig: 2 },
    'AAPL':   { td: 'AAPL', exchange: 'NASDAQ', yahoo: 'AAPL',    ccy: 'USD', mkt: 'US', min: 120,  max: 450,  seed: 230,  dig: 2 },
    'QQQ':    { td: 'QQQ',  exchange: 'NASDAQ', yahoo: 'QQQ',     ccy: 'USD', mkt: 'US', min: 250,  max: 800,  seed: 660,  dig: 2 },
    'SPY':    { td: 'SPY',  exchange: 'NYSE',   yahoo: 'SPY',     ccy: 'USD', mkt: 'US', min: 350,  max: 900,  seed: 735,  dig: 2 },
    'ASML':   { td: 'ASML', mic: 'XAMS',        yahoo: 'ASML.AS', ccy: 'EUR', mkt: 'EU', min: 1000, max: 2000, seed: 1238.2, dig: 2 },
    'SAP':    { td: 'SAP',  mic: 'XETR',        yahoo: 'SAP.DE',  ccy: 'EUR', mkt: 'EU', min: 150,  max: 280,  seed: 180.36,  dig: 2 },
    'SIE.DE': { td: 'SIE',  mic: 'XETR',        yahoo: 'SIE.DE',  ccy: 'EUR', mkt: 'EU', min: 220,  max: 320,  seed: 248.05,  dig: 2 },
    'EURUSD': { td: 'EUR/USD',                  yahoo: 'EURUSD=X',ccy: 'USD', mkt: 'FX', min: 0.9,  max: 1.3,  seed: 1.08, dig: 5 },
    'GBPUSD': { td: 'GBP/USD',                  yahoo: 'GBPUSD=X',ccy: 'USD', mkt: 'FX', min: 1.05, max: 1.5,  seed: 1.27, dig: 5 },
    'USDJPY': { td: 'USD/JPY',                  yahoo: 'USDJPY=X',ccy: 'JPY', mkt: 'FX', min: 100,  max: 180,  seed: 150,  dig: 3 }
  };
  SPEC['SIE'] = SPEC['SIE.DE'];

  var Q = {};
  function now() { return Date.now(); }

  function sane(sym, px) {
    var s = SPEC[sym];
    if (!s || !(px > 0)) return false;
    return px >= s.min && px <= s.max;
  }

  function getTdKey() {
    try {
      if (global.BTX_LIVE && typeof global.BTX_LIVE.getKey === 'function') {
        var k = global.BTX_LIVE.getKey();
        if (k) return k;
      }
    } catch (e) {}
    var ids = ['btx-tdkey-main', 'set-tdkey', 'td-key', 'twelve-key'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && el.value && String(el.value).trim()) return String(el.value).trim();
    }
    try {
      var v = localStorage.getItem('btx_twelve_key') || localStorage.getItem('BTX_TWELVE_KEY');
      if (v) return String(v).trim();
    } catch (e2) {}
    return '';
  }

  async function fetchTwelve(sym, s) {
    var key = getTdKey();
    if (!key) return null;
    var url = 'https://api.twelvedata.com/quote?symbol=' + encodeURIComponent(s.td) +
      '&apikey=' + encodeURIComponent(key);
    if (s.mic) url += '&mic_code=' + encodeURIComponent(s.mic);
    else if (s.exchange) url += '&exchange=' + encodeURIComponent(s.exchange);
    try {
      var j = await (await fetch(url)).json();
      if (!j || j.status === 'error') return null;
      if (s.ccy && j.currency && String(j.currency).toUpperCase() !== s.ccy && s.mkt !== 'FX') return null;
      var px = +(j.close || j.price || j.last || 0);
      if (!(px > 0) && j.bid && j.ask) px = (+j.bid + +j.ask) / 2;
      if (!sane(sym, px)) return null;
      return { px: px, src: 'twelve' };
    } catch (e) { return null; }
  }

  async function fetchYahoo(sym, s) {
    if (!s.yahoo) return null;
    var url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(s.yahoo) +
      '?interval=1m&range=1d';
    try {
      var r = await fetch(url, { mode: 'cors' });
      if (!r.ok) return null;
      var j = await r.json();
      var res = j && j.chart && j.chart.result && j.chart.result[0];
      if (!res) return null;
      var meta = res.meta || {};
      var px = +(meta.regularMarketPrice || meta.postMarketPrice || 0);
      if (!(px > 0) && res.indicators && res.indicators.quote && res.indicators.quote[0]) {
        var c = res.indicators.quote[0].close || [];
        for (var i = c.length - 1; i >= 0; i--) {
          if (c[i] != null) { px = +c[i]; break; }
        }
      }
      if (!sane(sym, px)) return null;
      return { px: px, src: 'yahoo' };
    } catch (e) { return null; }
  }

  function commit(sym, px, src) {
    var s = SPEC[sym];
    if (!s || !sane(sym, px)) return;
    Q[sym] = { px: px, ccy: s.ccy, src: src, at: now(), live: true, mkt: s.mkt };
    if (sym === 'SIE.DE') Q['SIE'] = Q[sym];
    try {
      (global.SYMBOLS || []).forEach(function (m) {
        if (m.s === sym || (sym === 'SIE.DE' && m.s === 'SIE')) {
          m.b = px; m.ccy = s.ccy; m.mkt = s.mkt;
        }
      });
    } catch (e) {}
    try {
      var ST = global.ST;
      if (ST) {
        ST.series = ST.series || {};
        ST.liveSource = ST.liveSource || {};
        ST.liveSource[sym] = now();
        ST.lastLiveTs = now();
        var a = ST.series[sym];
        if (!a || !a.length) {
          ST.series[sym] = [{ t: now(), o: px, h: px, l: px, c: px, v: 0, live: true }];
        } else {
          var last = a[a.length - 1];
          if (!sane(sym, last.c) || Math.abs(last.c - px) / px > 0.04) {
            last.o = px; last.h = px; last.l = px; last.c = px;
          } else {
            last.c = px;
            last.h = Math.max(last.h || px, px);
            last.l = Math.min(last.l || px, px);
          }
          last.live = true;
        }
        if (ST.pos && ST.pos[sym]) ST.pos[sym].cp = px;
      }
    } catch (e2) {}
    try {
      if (global.BTX_LIVE && global.BTX_LIVE.info) {
        global.BTX_LIVE.info[sym] = {
          ok: true, price: px, ccy: s.ccy, fetchedAt: now(), err: '', src: src, permanent: false
        };
      }
    } catch (e3) {}
  }

  async function refreshSym(sym) {
    var s = SPEC[sym];
    if (!s || sym === 'SIE') return;
    var r = await fetchTwelve(sym, s);
    if (!r) r = await fetchYahoo(sym, s);
    if (r) {
      commit(sym, r.px, r.src);
      if (global.log) global.log('QUOTE ' + sym + ' = ' + r.px + ' ' + s.ccy + ' [' + r.src + ']', 'g');
    } else {
      try {
        (global.SYMBOLS || []).forEach(function (m) {
          if (m.s === sym && (!m.b || !sane(sym, m.b))) m.b = s.seed;
        });
      } catch (e) {}
      if (global.log) global.log('QUOTE ' + sym + ': brak LIVE — seed ' + s.seed, 'i');
    }
  }

  async function refreshAll() {
    if (global.BTX_RT && global.BTX_RT.isFresh && global.BTX_RT.isFresh(150000)) return; // BTX_RT jest autorytatywnym źródłem cen/świec
    var order = Object.keys(SPEC).filter(function (k) { return k !== 'SIE'; });
    for (var i = 0; i < order.length; i++) {
      try { await refreshSym(order[i]); } catch (e) {}
      await new Promise(function (res) { setTimeout(res, 1800); });
    }
    try {
      if (global.BTX_PRICE_GUARD && global.BTX_PRICE_GUARD.resync) global.BTX_PRICE_GUARD.resync();
    } catch (eR) {}
    try { if (typeof global.render === 'function') global.render(); } catch (e2) {}
    badge();
  }

  function patchLast() {
    if (typeof global.last !== 'function') return;
    var prev = global.last;
    global.last = function (s) {
      var bar = prev.apply(this, arguments);
      var q = Q[s];
      if (q && q.live && now() - q.at < 30 * 60 * 1000) {
        if (!bar) return { t: now(), o: q.px, h: q.px, l: q.px, c: q.px, v: 0, live: true };
        return Object.assign({}, bar, {
          c: q.px, h: Math.max(bar.h || q.px, q.px), l: Math.min(bar.l || q.px, q.px), live: true
        });
      }
      if (SPEC[s] && bar && !sane(s, bar.c)) {
        var seed = SPEC[s].seed;
        return Object.assign({}, bar, { c: seed, o: seed, h: seed, l: seed, live: false, stale: true });
      }
      return bar;
    };
  }

  function patchNextBar() {
    if (typeof global.nextBar !== 'function' || global.nextBar.__aq) return;
    var prev = global.nextBar;
    global.nextBar = function (m, lastBar) {
      var bar = prev.apply(this, arguments);
      var q = Q[m && m.s];
      if (q && q.live && now() - q.at < 30 * 60 * 1000 && bar) {
        var px = q.px;
        if (Math.abs(bar.c - px) > px * 0.003) {
          bar.c = px;
          bar.h = Math.max(bar.h || px, px);
          bar.l = Math.min(bar.l || px, px);
          bar.live = true;
        }
      }
      return bar;
    };
    global.nextBar.__aq = true;
  }

  function patchOpenPos() {
    if (typeof global.openPos !== 'function' || global.openPos.__aq) return;
    var prev = global.openPos;
    global.openPos = function (g) {
      if (g && g.sym && SPEC[g.sym]) {
        var q = Q[g.sym];
        if (q && q.live && now() - q.at < 30 * 60 * 1000) {
          if (!sane(g.sym, g.price)) g.price = q.px;
          if (g.price && Math.abs(g.price - q.px) / q.px > 0.02) g.price = q.px;
        } else if (SPEC[g.sym].mkt === 'EU' || SPEC[g.sym].mkt === 'US') {
          if (global.log) global.log('BLOKADA ' + g.sym + ': brak LIVE — nie otwieram', 'r');
          return;
        }
      }
      return prev.apply(this, arguments);
    };
    global.openPos.__aq = true;
  }

  function forceSeeds() {
    try {
      (global.SYMBOLS || []).forEach(function (m) {
        var s = SPEC[m.s];
        if (!s) return;
        // Nie nadpisuj, gdy mamy świeży LIVE quote
        var q = Q[m.s];
        if (q && q.live && q.px > 0 && now() - q.at < 45 * 60 * 1000) {
          m.b = q.px; m.ccy = s.ccy; m.mkt = s.mkt;
          return;
        }
        if (!m.b || !sane(m.s, m.b)) m.b = s.seed;
        m.ccy = s.ccy; m.mkt = s.mkt;
      });
    } catch (e) {}
  }

  function badge() {
    var el = document.getElementById('btx-all-quotes-badge');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-all-quotes-badge';
      el.style.cssText = 'position:fixed;top:100px;left:12px;display:none;z-index:9999;padding:8px 10px;border-radius:8px;font-size:10px;background:rgba(15,23,42,.95);border:1px solid rgba(148,163,184,.35);color:#e2e8f0;max-width:420px;max-height:40vh;overflow:auto;line-height:1.35';
      document.body.appendChild(el);
    }
    var rows = [];
    Object.keys(SPEC).filter(function (k) { return k !== 'SIE'; }).forEach(function (sym) {
      var s = SPEC[sym];
      var q = Q[sym];
      if (q && q.live) {
        rows.push('<span style="color:#86efac">' + sym + '</span> ' + q.px.toFixed(s.dig) + ' ' + s.ccy +
          ' <span style="color:#64748b">' + q.src + '</span>');
      } else {
        rows.push('<span style="color:#f87171">' + sym + '</span> seed ' + s.seed + ' <span style="color:#f87171">NO LIVE</span>');
      }
    });
    var liveN = Object.keys(Q).filter(function (k) { return k !== 'SIE' && Q[k] && Q[k].live; }).length;
    el.innerHTML = '<b>BTX prices → XTB</b> LIVE ' + liveN + '/13<br>' + rows.join('<br>');
  }

  function install() {
    forceSeeds();
    patchLast();
    patchNextBar();
    patchOpenPos();
    badge();
  }

  function boot() {
    install();
    setTimeout(function () { refreshAll(); }, 1200);
    setInterval(function () { if (!document.hidden) refreshAll(); }, 120000);
    setInterval(install, 5000);
  }

  global.BTX_ALL_QUOTES = {
    Q: Q, SPEC: SPEC, refresh: refreshAll,
    get: function (sym) { return Q[sym] || null; },
    isLive: function (sym) {
      var q = Q[sym];
      return !!(q && q.live && now() - q.at < 30 * 60 * 1000);
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 250); });
  } else {
    setTimeout(boot, 250);
  }
})(typeof window !== 'undefined' ? window : globalThis);
