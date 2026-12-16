/**
 * BTX Live Truth v4 — aktualne ceny i świece 5m dla KAŻDEGO instrumentu.
 * Źródła: Twelve Data → Yahoo (direct + CORS proxy) → localStorage last-good → seed.
 */
(function (global) {
  'use strict';
  if (global.__BTX_LIVE_TRUTH_V4__) return;
  global.__BTX_LIVE_TRUTH_V4__ = true;
  try { delete global.__BTX_LIVE_TRUTH_V3__; } catch (e0) {}

  var SPEC = {
    NVDA:    { td: 'NVDA',   exchange: 'NASDAQ', yahoo: 'NVDA',     ccy: 'USD', mkt: 'US', min: 80,    max: 400,  seed: 152,   dig: 2 },
    ANT:     { td: 'ANT',    exchange: 'NASDAQ', yahoo: 'ANT',      ccy: 'USD', mkt: 'US', min: 10,    max: 200,  seed: 112,   dig: 2 },
    TSLA:    { td: 'TSLA',   exchange: 'NASDAQ', yahoo: 'TSLA',     ccy: 'USD', mkt: 'US', min: 150,   max: 600,  seed: 425,   dig: 2 },
    META:    { td: 'META',   exchange: 'NASDAQ', yahoo: 'META',     ccy: 'USD', mkt: 'US', min: 300,   max: 900,  seed: 646,   dig: 2 },
    AAPL:    { td: 'AAPL',   exchange: 'NASDAQ', yahoo: 'AAPL',     ccy: 'USD', mkt: 'US', min: 120,   max: 450,  seed: 230,   dig: 2 },
    QQQ:     { td: 'QQQ',    exchange: 'NASDAQ', yahoo: 'QQQ',      ccy: 'USD', mkt: 'US', min: 300,   max: 800,  seed: 666,   dig: 2 },
    SPY:     { td: 'SPY',    exchange: 'NYSE',   yahoo: 'SPY',      ccy: 'USD', mkt: 'US', min: 400,   max: 900,  seed: 739,   dig: 2 },
    ASML:    { td: 'ASML',   mic: 'XAMS',        yahoo: 'ASML.AS',  ccy: 'EUR', mkt: 'EU', min: 1000,  max: 2000, seed: 1238.2,  dig: 2 },
    SAP:     { td: 'SAP',    mic: 'XETR',        yahoo: 'SAP.DE',   ccy: 'EUR', mkt: 'EU', min: 150,   max: 280,  seed: 180.36,   dig: 2 },
    'SIE.DE':{ td: 'SIE',    mic: 'XETR',        yahoo: 'SIE.DE',   ccy: 'EUR', mkt: 'EU', min: 220,   max: 320,  seed: 248.05,   dig: 2 },
    EURUSD:  { td: 'EUR/USD',                  yahoo: 'EURUSD=X', ccy: 'USD', mkt: 'FX', min: 0.90,  max: 1.30, seed: 1.084, dig: 5 },
    GBPUSD:  { td: 'GBP/USD',                  yahoo: 'GBPUSD=X', ccy: 'USD', mkt: 'FX', min: 1.05,  max: 1.50, seed: 1.298, dig: 5 },
    USDJPY:  { td: 'USD/JPY',                  yahoo: 'USDJPY=X', ccy: 'JPY', mkt: 'FX', min: 100,   max: 180,  seed: 160.4, dig: 3 }
  };
  SPEC.SIE = SPEC['SIE.DE'];

  var LS_KEY = 'BTX_TRUTH_LAST_V4';
  var Q = {};
  var busy = false;
  var lastFull = 0;
  var PROXY_I = 0;

  function now() { return Date.now(); }
  function dig(sym) { var s = SPEC[sym]; return s ? s.dig : 2; }
  function sane(sym, px) {
    var s = SPEC[sym] || SPEC[String(sym).replace(/\.DE$/, '')];
    if (!s || !(px > 0)) return false;
    return px >= s.min && px <= s.max;
  }
  function loadLast() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function saveLast() {
    try {
      var o = {};
      Object.keys(Q).forEach(function (k) {
        if (Q[k] && Q[k].live && sane(k, Q[k].px)) o[k] = { px: Q[k].px, ccy: Q[k].ccy, src: Q[k].src, at: Q[k].at };
      });
      localStorage.setItem(LS_KEY, JSON.stringify(o));
    } catch (e) {}
  }

  function getTdKey() {
    var ids = ['btx-tdkey-main', 'set-tdkey', 'td-key', 'twelve-key', 'set-twelve', 'cfg-tdkey', 'input-td-key'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && String(el.value || '').trim()) {
        var v = String(el.value).trim();
        try { localStorage.setItem('btx_twelve_key', v); } catch (e) {}
        return v;
      }
    }
    var keys = ['btx_twelve_key', 'BTX_TWELVE_KEY', 'twelve_key', 'tdKey', 'btx_td_key', 'TWELVE_API_KEY'];
    for (var j = 0; j < keys.length; j++) {
      try {
        var v2 = localStorage.getItem(keys[j]);
        if (v2 && String(v2).trim()) return String(v2).trim();
      } catch (e2) {}
    }
    try {
      var raw = localStorage.getItem('btx_v4');
      if (raw) {
        var o = JSON.parse(raw);
        var c = o && (o.CFG || o.cfg || o);
        if (c && (c.tdKey || c.twelveKey || c.apiKey || c.twelve)) return String(c.tdKey || c.twelveKey || c.apiKey || c.twelve).trim();
      }
    } catch (e3) {}
    try {
      if (global.BTX_LIVE && typeof global.BTX_LIVE.getKey === 'function') {
        var k = global.BTX_LIVE.getKey();
        if (k) return String(k).trim();
      }
    } catch (e4) {}
    var C = global.CFG || {};
    if (C.tdKey || C.twelveKey || C.apiKey) return String(C.tdKey || C.twelveKey || C.apiKey).trim();
    return '';
  }

  async function fetchJson(url, timeoutMs) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, timeoutMs || 10000) : null;
    try {
      var r = await fetch(url, { mode: 'cors', credentials: 'omit', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined, headers: { Accept: 'application/json,text/plain,*/*' } });
      if (!r.ok) return null;
      var txt = await r.text();
      try { return JSON.parse(txt); } catch (eP) { return null; }
    } catch (e) { return null; }
    finally { if (t) clearTimeout(t); }
  }

  function yahooUrls(symbol, withBars) {
    var range = withBars ? '5d' : '1d';
    var base1 = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(symbol) + '?interval=5m&range=' + range;
    var base2 = 'https://query2.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(symbol) + '?interval=5m&range=' + range;
    var list = [base1, base2];
    var proxies = [
      function (u) { return 'https://corsproxy.io/?' + encodeURIComponent(u); },
      function (u) { return 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u); },
      function (u) { return 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u); },
      function (u) { return 'https://corsproxy.org/?' + encodeURIComponent(u); }
    ];
    for (var i = 0; i < proxies.length; i++) list.push(proxies[(PROXY_I + i) % proxies.length](base1));
    PROXY_I = (PROXY_I + 1) % proxies.length;
    return list;
  }

  function parseYahoo(j) {
    if (!j) return null;
    if (j.contents && typeof j.contents === 'string') { try { j = JSON.parse(j.contents); } catch (e) { return null; } }
    if (!j.chart || !j.chart.result || !j.chart.result[0]) return null;
    var r0 = j.chart.result[0];
    var meta = r0.meta || {};
    var px = +(meta.regularMarketPrice || meta.previousClose || 0);
    var bars = null;
    if (r0.timestamp && r0.indicators && r0.indicators.quote && r0.indicators.quote[0]) {
      var q = r0.indicators.quote[0];
      bars = [];
      for (var i = 0; i < r0.timestamp.length; i++) {
        var c = +(q.close && q.close[i]);
        if (!(c > 0)) continue;
        bars.push({ t: r0.timestamp[i] * 1000, o: +(q.open && q.open[i]) || c, h: +(q.high && q.high[i]) || c, l: +(q.low && q.low[i]) || c, c: c, v: +(q.volume && q.volume[i]) || 0, live: true });
      }
      if (bars.length) px = bars[bars.length - 1].c;
    }
    if (!(px > 0)) return null;
    return { px: px, ccy: String(meta.currency || '').toUpperCase(), bars: bars };
  }

  async function fromYahoo(sym, withBars) {
    var s = SPEC[sym];
    if (!s || !s.yahoo) return null;
    var urls = yahooUrls(s.yahoo, withBars);
    for (var i = 0; i < urls.length; i++) {
      var j = await fetchJson(urls[i], 9000);
      var p = parseYahoo(j);
      if (!p || !sane(sym, p.px)) continue;
      if (s.ccy === 'EUR' && p.ccy && p.ccy !== 'EUR') continue;
      return { px: p.px, ccy: s.ccy, src: i < 2 ? 'yahoo' : 'yahoo-proxy', bars: p.bars };
    }
    return null;
  }

  async function fromTwelveQuote(sym) {
    var s = SPEC[sym]; if (!s) return null;
    var key = getTdKey(); if (!key) return null;
    var url = 'https://api.twelvedata.com/quote?symbol=' + encodeURIComponent(s.td) + '&apikey=' + encodeURIComponent(key);
    if (s.mic) url += '&mic_code=' + encodeURIComponent(s.mic);
    else if (s.exchange) url += '&exchange=' + encodeURIComponent(s.exchange);
    var j = await fetchJson(url, 8000);
    if (!j || j.status === 'error') return null;
    var px = +(j.close || j.price || j.last || 0);
    if (!(px > 0) && j.bid && j.ask) px = (+j.bid + +j.ask) / 2;
    if (!sane(sym, px)) return null;
    var ccy = String(j.currency || s.ccy || '').toUpperCase();
    if (s.ccy === 'EUR' && ccy && ccy !== 'EUR') return null;
    return { px: px, ccy: s.ccy, src: 'twelve-quote', bars: null };
  }

  async function fromTwelveSeries(sym) {
    var s = SPEC[sym]; if (!s) return null;
    var key = getTdKey(); if (!key) return null;
    var url = 'https://api.twelvedata.com/time_series?symbol=' + encodeURIComponent(s.td) + '&interval=5min&outputsize=120&timezone=Exchange&apikey=' + encodeURIComponent(key);
    if (s.mic) url += '&mic_code=' + encodeURIComponent(s.mic);
    else if (s.exchange) url += '&exchange=' + encodeURIComponent(s.exchange);
    var j = await fetchJson(url, 10000);
    if (!j || j.status === 'error' || !j.values || !j.values.length) return null;
    var bars = [];
    for (var i = j.values.length - 1; i >= 0; i--) {
      var v = j.values[i]; var c = +v.close; if (!(c > 0)) continue;
      bars.push({ t: Date.parse(String(v.datetime || '').replace(' ', 'T') + 'Z') || now(), o: +v.open || c, h: +v.high || c, l: +v.low || c, c: c, v: +v.volume || 0, live: true });
    }
    if (!bars.length) return null;
    var px = bars[bars.length - 1].c;
    if (!sane(sym, px)) return null;
    return { px: px, ccy: s.ccy, src: 'twelve-5m', bars: bars };
  }

  function applyPrice(sym, data) {
    if (!data || !sane(sym, data.px)) return false;
    var s = SPEC[sym];
    Q[sym] = { px: data.px, ccy: data.ccy || s.ccy, src: data.src, at: now(), live: true, bars: data.bars || (Q[sym] && Q[sym].bars) || null };
    if (sym === 'SIE.DE') Q.SIE = Q[sym];
    try {
      (global.SYMBOLS || []).forEach(function (m) {
        if (m.s === sym || (sym === 'SIE.DE' && m.s === 'SIE')) { m.b = data.px; m.ccy = s.ccy; m.mkt = s.mkt; }
      });
    } catch (e1) {}
    try {
      var ST = global.ST;
      if (ST) {
        ST.series = ST.series || {}; ST.lastLiveTs = now(); ST.liveSource = ST.liveSource || {}; ST.liveSource[sym] = now();
        if (data.bars && data.bars.length >= 10) ST.series[sym] = data.bars.slice();
        else {
          var a = ST.series[sym];
          if (!a || !a.length) ST.series[sym] = [{ t: now(), o: data.px, h: data.px, l: data.px, c: data.px, v: 0, live: true }];
          else { var last = a[a.length - 1]; last.c = data.px; last.h = Math.max(last.h || data.px, data.px); last.l = Math.min(last.l || data.px, data.px); last.live = true; last.t = now(); }
        }
        if (ST.pos && ST.pos[sym]) ST.pos[sym].cp = data.px;
        if (sym === 'SIE.DE' && ST.pos && ST.pos.SIE) ST.pos.SIE.cp = data.px;
      }
    } catch (e2) {}
    try {
      if (global.BTX_LIVE && global.BTX_LIVE.info) {
        global.BTX_LIVE.info[sym] = { ok: true, price: data.px, ccy: s.ccy, fetchedAt: now(), err: '', src: data.src };
        if (sym === 'SIE.DE') global.BTX_LIVE.info.SIE = global.BTX_LIVE.info[sym];
      }
    } catch (e3) {}
    try {
      if (global.BTX_ALL_QUOTES && global.BTX_ALL_QUOTES.Q) {
        global.BTX_ALL_QUOTES.Q[sym] = { px: data.px, live: true, at: now(), src: data.src };
        if (sym === 'SIE.DE') global.BTX_ALL_QUOTES.Q.SIE = global.BTX_ALL_QUOTES.Q[sym];
      }
    } catch (e4) {}
    return true;
  }

  async function refreshOne(sym) {
    var s = SPEC[sym]; if (!s) return;
    var key = getTdKey();
    var fns = key
      ? [function () { return fromTwelveSeries(sym); }, function () { return fromTwelveQuote(sym); }, function () { return fromYahoo(sym, true); }, function () { return fromYahoo(sym, false); }]
      : [function () { return fromYahoo(sym, true); }, function () { return fromYahoo(sym, false); }];
    for (var i = 0; i < fns.length; i++) {
      try {
        var d = await fns[i]();
        if (d && applyPrice(sym, d)) {
          if (global.log) global.log('TRUTH ' + sym + ' = ' + d.px.toFixed(dig(sym)) + ' ' + s.ccy + ' [' + d.src + ']', 'i');
          return;
        }
      } catch (e) {}
    }
    var lg = loadLast()[sym];
    if (lg && sane(sym, lg.px) && now() - (lg.at || 0) < 24 * 60 * 60 * 1000) {
      applyPrice(sym, { px: lg.px, ccy: lg.ccy || s.ccy, src: 'last-good', bars: null });
      return;
    }
    if (global.log) global.log('TRUTH ' + sym + ': brak LIVE — seed ' + s.seed, 'r');
  }

  async function refreshAll() {
    if (busy || document.hidden) return;
    if (global.BTX_RT && global.BTX_RT.isFresh && global.BTX_RT.isFresh(150000)) return; // BTX_RT jest autorytatywnym źródłem cen/świec
    if (now() - lastFull < 12000) return;
    busy = true; lastFull = now();
    try {
      var order = Object.keys(SPEC).filter(function (k) { return k !== 'SIE'; });
      for (var i = 0; i < order.length; i++) {
        await refreshOne(order[i]);
        await new Promise(function (r) { setTimeout(r, 200); });
      }
      saveLast(); badge();
      try { if (typeof global.render === 'function') global.render(); } catch (eR) {}
      try { if (typeof global.drawCandles === 'function') global.drawCandles(); } catch (eD) {}
    } finally { busy = false; }
  }

  function patchLast() {
    if (typeof global.last !== 'function' || global.last.__truth4) return;
    var prev = global.last;
    global.last = function (sym) {
      var q = Q[sym] || (sym === 'SIE' ? Q['SIE.DE'] : null);
      if (q && q.live && sane(sym, q.px) && now() - q.at < 45 * 60 * 1000)
        return { t: q.at, o: q.px, h: q.px, l: q.px, c: q.px, v: 0, live: true, src: q.src };
      var b = prev.apply(this, arguments);
      if (b && b.c > 0 && sane(sym, b.c)) return b;
      var s = SPEC[sym];
      if (s) return { t: now(), o: s.seed, h: s.seed, l: s.seed, c: s.seed, v: 0, live: false, stale: true };
      return b;
    };
    global.last.__truth4 = true;
  }

  function patchOpenPos() {
    if (typeof global.openPos !== 'function' || global.openPos.__truth4) return;
    var prev = global.openPos;
    global.openPos = function (g) {
      if (g && g.sym) {
        var q = Q[g.sym] || (g.sym === 'SIE' ? Q['SIE.DE'] : null);
        if (q && q.live && sane(g.sym, q.px)) g.price = q.px;
        else if (!q || !q.live || now() - (q.at || 0) > 30 * 60 * 1000) {
          if (global.log) global.log('BLOKADA ' + g.sym + ': brak świeżej LIVE — nie otwieram', 'r');
          return;
        }
      }
      return prev.apply(this, arguments);
    };
    global.openPos.__truth4 = true;
  }

  function forceSeeds() {
    try {
      (global.SYMBOLS || []).forEach(function (m) {
        var s = SPEC[m.s] || (m.s === 'SIE' ? SPEC['SIE.DE'] : null);
        if (!s) return;
        var q = Q[m.s] || (m.s === 'SIE' ? Q['SIE.DE'] : null);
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
    var el = document.getElementById('btx-live-truth-badge');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-live-truth-badge';
      el.style.cssText = 'position:fixed;top:44px;right:12px;z-index:8999;padding:4px 8px;border-radius:8px;font-size:9px;background:rgba(15,23,42,.88);border:1px solid rgba(52,211,153,.3);color:#cbd5e1;max-width:220px;max-height:72px;overflow:hidden;line-height:1.25;opacity:.88;pointer-events:none';
      document.body.appendChild(el);
    }
    var rows = [], liveN = 0;
    Object.keys(SPEC).filter(function (k) { return k !== 'SIE'; }).forEach(function (sym) {
      var s = SPEC[sym], q = Q[sym];
      if (q && q.live && now() - q.at < 45 * 60 * 1000) {
        liveN++;
        rows.push('<span style="color:#86efac">' + sym + '</span> ' + q.px.toFixed(s.dig) + ' ' + s.ccy + ' <span style="color:#64748b">' + q.src + '</span>');
      } else rows.push('<span style="color:#f87171">' + sym + '</span> seed ' + s.seed + ' <span style="color:#f87171">NO LIVE</span>');
    });
    var key = getTdKey();
    el.innerHTML = '<b style="color:#6ee7b7">BTX LIVE TRUTH</b> ' + liveN + '/13 · TD ' + (key ? 'klucz OK' : 'brak klucza') + '<br>' + rows.join('<br>') +
      '<br><span style="color:#94a3b8">ASML≈1226€ · SIE≈265€ · SAP≈187€ · NVDA≈152$</span>';
  }

  async function ensureChartSeries(sym) {
    if (!sym || !SPEC[sym]) return false;
    var q = Q[sym];
    if (q && q.bars && q.bars.length >= 20 && now() - q.at < 10 * 60 * 1000) {
      try { global.ST = global.ST || {}; global.ST.series = global.ST.series || {}; global.ST.series[sym] = q.bars.slice(); global.ST.liveSource = global.ST.liveSource || {}; global.ST.liveSource[sym] = now(); } catch (e) {}
      return true;
    }
    var d = getTdKey() ? await fromTwelveSeries(sym) : null;
    if (!d) d = await fromYahoo(sym, true);
    if (d && applyPrice(sym, d)) { saveLast(); return true; }
    return false;
  }

  function installChartHook() {
    try {
      var sel = document.getElementById('chart-sym');
      if (sel && !sel.__truth4Hook) {
        sel.addEventListener('change', function () {
          var sym = sel.value;
          ensureChartSeries(sym).then(function (ok) {
            try { if (typeof global.drawCandles === 'function') global.drawCandles(); } catch (e) {}
            try { if (typeof global.render === 'function') global.render(); } catch (e3) {}
            var info = document.getElementById('chart-info');
            if (info) info.innerHTML = ok ? '<span style="color:#86efac">LIVE 5m</span> · ' + sym : '<span style="color:#f87171">Brak LIVE</span> · ' + sym;
          });
        });
        sel.__truth4Hook = true;
      }
    } catch (e) {}
  }

  function install() { forceSeeds(); patchLast(); patchOpenPos(); installChartHook(); badge(); }

  function boot() {
    try {
      var lg = loadLast();
      Object.keys(lg).forEach(function (sym) {
        if (SPEC[sym] && sane(sym, lg[sym].px)) applyPrice(sym, { px: lg[sym].px, ccy: lg[sym].ccy, src: 'last-good', bars: null });
      });
    } catch (eH) {}
    install();
    setTimeout(function () { refreshAll(); }, 600);
    setInterval(function () { if (!document.hidden) refreshAll(); }, 75 * 1000);
    setInterval(install, 4000);
    setInterval(function () {
      try {
        var pane = document.getElementById('pane-chart');
        if (pane && pane.classList.contains('on')) {
          var sel = document.getElementById('chart-sym');
          if (sel && sel.value) ensureChartSeries(sel.value);
        }
      } catch (e) {}
    }, 20000);
  }

  global.BTX_LIVE_TRUTH = {
    Q: Q, SPEC: SPEC, refresh: refreshAll, refreshOne: refreshOne, ensureChart: ensureChartSeries,
    get: function (sym) { return Q[sym] || null; },
    isLive: function (sym) { var q = Q[sym] || (sym === 'SIE' ? Q['SIE.DE'] : null); return !!(q && q.live && now() - q.at < 30 * 60 * 1000 && sane(sym, q.px)); },
    price: function (sym) { var q = Q[sym] || (sym === 'SIE' ? Q['SIE.DE'] : null); if (q && q.live && sane(sym, q.px)) return q.px; var s = SPEC[sym]; return s ? s.seed : null; },
    getTdKey: getTdKey
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 250); });
  else setTimeout(boot, 250);
})(typeof window !== 'undefined' ? window : globalThis);
