/**
 * BTX Live Truth v4 — aktualne ceny i świece 5m dla KAŻDEGO instrumentu.
 * Źródła: Twelve Data → Yahoo (direct + proxy.cors.dev) → last-good/seed.
 */
(function (global) {
  'use strict';
  if (global.__BTX_LIVE_TRUTH_V4__) return;
  global.__BTX_LIVE_TRUTH_V4__ = true;

  var SPEC = {
    NVDA:    { td: 'NVDA',   exchange: 'NASDAQ', yahoo: 'NVDA',     ccy: 'USD', mkt: 'US', min: 80,    max: 250,  seed: 152,   dig: 2 },
    ANT:     { td: 'ANT',    exchange: 'NASDAQ', yahoo: 'ANT',      ccy: 'USD', mkt: 'US', min: 10,    max: 200,  seed: 112,   dig: 2 },
    TSLA:    { td: 'TSLA',   exchange: 'NASDAQ', yahoo: 'TSLA',     ccy: 'USD', mkt: 'US', min: 150,   max: 600,  seed: 425,   dig: 2 },
    META:    { td: 'META',   exchange: 'NASDAQ', yahoo: 'META',     ccy: 'USD', mkt: 'US', min: 300,   max: 900,  seed: 646,   dig: 2 },
    AAPL:    { td: 'AAPL',   exchange: 'NASDAQ', yahoo: 'AAPL',     ccy: 'USD', mkt: 'US', min: 150,   max: 450,  seed: 351,   dig: 2 },
    QQQ:     { td: 'QQQ',    exchange: 'NASDAQ', yahoo: 'QQQ',      ccy: 'USD', mkt: 'US', min: 300,   max: 800,  seed: 666,   dig: 2 },
    SPY:     { td: 'SPY',    exchange: 'NYSE',   yahoo: 'SPY',      ccy: 'USD', mkt: 'US', min: 400,   max: 900,  seed: 739,   dig: 2 },
    ASML:    { td: 'ASML',   mic: 'XAMS',        yahoo: 'ASML.AS',  ccy: 'EUR', mkt: 'EU', min: 1000,  max: 2000, seed: 1226,  dig: 2 },
    SAP:     { td: 'SAP',    mic: 'XETR',        yahoo: 'SAP.DE',   ccy: 'EUR', mkt: 'EU', min: 150,   max: 280,  seed: 187,   dig: 2 },
    'SIE.DE':{ td: 'SIE',    mic: 'XETR',        yahoo: 'SIE.DE',   ccy: 'EUR', mkt: 'EU', min: 220,   max: 320,  seed: 265,   dig: 2 },
    EURUSD:  { td: 'EUR/USD',                  yahoo: 'EURUSD=X', ccy: 'USD', mkt: 'FX', min: 0.90,  max: 1.30, seed: 1.084, dig: 5 },
    GBPUSD:  { td: 'GBP/USD',                  yahoo: 'GBPUSD=X', ccy: 'USD', mkt: 'FX', min: 1.05,  max: 1.50, seed: 1.298, dig: 5 },
    USDJPY:  { td: 'USD/JPY',                  yahoo: 'USDJPY=X', ccy: 'JPY', mkt: 'FX', min: 100,   max: 180,  seed: 160.4, dig: 3 }
  };
  SPEC.SIE = SPEC['SIE.DE'];

  var Q = {};
  var LS_KEY = 'btx_live_truth_v4';
  var busy = false;

  function now() { return Date.now(); }
  function dig(sym) { var s = SPEC[sym]; return s ? s.dig : 2; }
  function sane(sym, px) {
    var s = SPEC[sym] || SPEC[String(sym).replace(/\.DE$/, '')];
    if (!s || !(px > 0)) return false;
    return px >= s.min && px <= s.max;
  }

  function loadCache() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      Object.keys(o || {}).forEach(function (k) {
        if (o[k] && sane(k, o[k].px)) Q[k] = o[k];
      });
    } catch (e) {}
  }
  function saveCache() {
    try {
      var out = {};
      Object.keys(Q).forEach(function (k) {
        if (Q[k] && Q[k].live && sane(k, Q[k].px)) out[k] = { px: Q[k].px, ccy: Q[k].ccy, src: Q[k].src, at: Q[k].at, live: true };
      });
      localStorage.setItem(LS_KEY, JSON.stringify(out));
    } catch (e) {}
  }

  function getTdKey() {
    try {
      if (global.BTX_LIVE && typeof global.BTX_LIVE.getKey === 'function') {
        var k = global.BTX_LIVE.getKey();
        if (k) return String(k).trim();
      }
    } catch (e) {}
    var ids = ['btx-tdkey-main', 'set-tdkey', 'td-key', 'twelve-key'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && String(el.value || '').trim()) return String(el.value).trim();
    }
    var keys = ['btx_twelve_key', 'BTX_TWELVE_KEY', 'twelve_key', 'tdKey'];
    for (var j = 0; j < keys.length; j++) {
      try {
        var v = localStorage.getItem(keys[j]);
        if (v && String(v).trim()) return String(v).trim();
      } catch (e2) {}
    }
    try {
      var C = global.CFG || {};
      if (C.tdKey || C.twelveKey || C.apiKey) return String(C.tdKey || C.twelveKey || C.apiKey).trim();
    } catch (e3) {}
    return '';
  }

  async function fetchJson(url, timeoutMs) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, timeoutMs || 9000) : null;
    try {
      var r = await fetch(url, {
        mode: 'cors', credentials: 'omit', cache: 'no-store',
        signal: ctrl ? ctrl.signal : undefined,
        headers: { Accept: 'application/json' }
      });
      if (!r.ok) return null;
      return await r.json();
    } catch (e) { return null; }
    finally { if (t) clearTimeout(t); }
  }

  function yahooUrls(symbol, withBars) {
    var range = withBars ? '5d' : '1d';
    var base1 = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(symbol) + '?interval=5m&range=' + range;
    var base2 = 'https://query2.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(symbol) + '?interval=5m&range=' + range;
    var list = [base1, base2];
    var proxies = [
      function (u) { return 'https://proxy.cors.dev/' + u; },
      function (u) { return 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u); },
      function (u) { return 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u); }
    ];
    for (var i = 0; i < proxies.length; i++) list.push(proxies[i](base1));
    return list;
  }

  function parseYahoo(j) {
    if (!j || !j.chart || !j.chart.result || !j.chart.result[0]) return null;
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
        bars.push({
          t: r0.timestamp[i] * 1000,
          o: +(q.open && q.open[i]) || c,
          h: +(q.high && q.high[i]) || c,
          l: +(q.low && q.low[i]) || c,
          c: c, v: +(q.volume && q.volume[i]) || 0, live: true
        });
      }
      if (bars.length) px = bars[bars.length - 1].c;
    }
    if (!(px > 0)) return null;
    return { px: px, bars: bars, currency: meta.currency };
  }

  async function fromYahoo(sym, withBars) {
    var s = SPEC[sym];
    if (!s || !s.yahoo) return null;
    var urls = yahooUrls(s.yahoo, withBars);
    for (var i = 0; i < urls.length; i++) {
      var j = await fetchJson(urls[i], 8000);
      var p = parseYahoo(j);
      if (!p || !sane(sym, p.px)) continue;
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
    return { px: px, ccy: s.ccy, src: 'twelve-quote', bars: null };
  }

  async function fromTwelveSeries(sym) {
    var s = SPEC[sym]; if (!s) return null;
    var key = getTdKey(); if (!key) return null;
    var url = 'https://api.twelvedata.com/time_series?symbol=' + encodeURIComponent(s.td) +
      '&interval=5min&outputsize=80&apikey=' + encodeURIComponent(key);
    if (s.mic) url += '&mic_code=' + encodeURIComponent(s.mic);
    else if (s.exchange) url += '&exchange=' + encodeURIComponent(s.exchange);
    var j = await fetchJson(url, 10000);
    if (!j || j.status === 'error' || !j.values || !j.values.length) return null;
    var bars = [];
    for (var i = j.values.length - 1; i >= 0; i--) {
      var v = j.values[i];
      var c = +v.close;
      if (!(c > 0)) continue;
      bars.push({
        t: Date.parse((v.datetime || '').replace(' ', 'T') + 'Z') || now(),
        o: +v.open || c, h: +v.high || c, l: +v.low || c, c: c, v: +v.volume || 0, live: true
      });
    }
    if (!bars.length) return null;
    var px = bars[bars.length - 1].c;
    if (!sane(sym, px)) return null;
    return { px: px, ccy: s.ccy, src: 'twelve-5m', bars: bars };
  }

  function applyPrice(sym, data) {
    if (!data || !sane(sym, data.px)) return false;
    var s = SPEC[sym];
    Q[sym] = {
      px: data.px, ccy: data.ccy || s.ccy, src: data.src, at: now(), live: true,
      bars: data.bars || (Q[sym] && Q[sym].bars) || null
    };
    try {
      (global.SYMBOLS || []).forEach(function (m) {
        if (m.s === sym || (sym === 'SIE.DE' && m.s === 'SIE')) {
          m.b = data.px; m.ccy = s.ccy; m.mkt = s.mkt;
        }
      });
    } catch (e) {}
    try {
      if (global.ST && global.ST.series && data.bars && data.bars.length) {
        global.ST.series[sym] = data.bars.slice(-80);
      }
    } catch (e2) {}
    return true;
  }

  async function refreshOne(sym) {
    var s = SPEC[sym]; if (!s) return;
    var key = getTdKey();
    var chain = key
      ? [function () { return fromTwelveSeries(sym); }, function () { return fromTwelveQuote(sym); }, function () { return fromYahoo(sym, true); }, function () { return fromYahoo(sym, false); }]
      : [function () { return fromYahoo(sym, true); }, function () { return fromYahoo(sym, false); }];
    for (var i = 0; i < chain.length; i++) {
      try {
        var d = await chain[i]();
        if (d && applyPrice(sym, d)) {
          if (global.log) global.log('TRUTH ' + sym + ' = ' + d.px.toFixed(dig(sym)) + ' ' + s.ccy + ' [' + d.src + ']', 'i');
          return;
        }
      } catch (e) {}
    }
    if (!Q[sym] || !sane(sym, Q[sym].px)) {
      Q[sym] = { px: s.seed, ccy: s.ccy, src: 'seed', at: now(), live: false, bars: null };
    }
  }

  async function refreshAll() {
    if (busy) return;
    busy = true;
    try {
      var order = Object.keys(SPEC).filter(function (k) { return k !== 'SIE'; });
      for (var i = 0; i < order.length; i++) {
        await refreshOne(order[i]);
        await new Promise(function (r) { setTimeout(r, 120); });
      }
      saveCache();
      badge();
    } finally { busy = false; }
  }

  function badge() {
    var el = document.getElementById('btx-live-truth-badge');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-live-truth-badge';
      el.style.cssText = 'position:fixed;bottom:10px;left:10px;z-index:10001;padding:8px 10px;border-radius:8px;font-size:10px;background:rgba(15,23,42,.96);border:1px solid rgba(52,211,153,.5);color:#e2e8f0;max-width:440px;max-height:42vh;overflow:auto;line-height:1.4';
      document.body.appendChild(el);
    }
    var rows = [];
    var liveN = 0;
    Object.keys(SPEC).filter(function (k) { return k !== 'SIE'; }).forEach(function (sym) {
      var s = SPEC[sym];
      var q = Q[sym];
      if (q && q.live && now() - q.at < 45 * 60 * 1000) {
        liveN++;
        rows.push('<span style="color:#86efac">' + sym + '</span> ' + q.px.toFixed(s.dig) + ' ' + s.ccy +
          ' <span style="color:#64748b">' + (q.src || '') + '</span>');
      } else {
        rows.push('<span style="color:#f87171">' + sym + '</span> seed ' + s.seed + ' <span style="color:#f87171">NO LIVE</span>');
      }
    });
    var hasKey = !!getTdKey();
    el.innerHTML = '<b style="color:#6ee7b7">BTX LIVE TRUTH</b> ' + liveN + '/13' +
      (hasKey ? '' : ' · TD brak klucza') + '<br>' + rows.join('<br>') +
      '<br><span style="color:#94a3b8">ASML≈1226€ · SIE≈265€ · SAP≈187€ · NVDA≈152$</span>';
  }

  function forceSeeds() {
    try {
      (global.SYMBOLS || []).forEach(function (m) {
        var s = SPEC[m.s] || (m.s === 'SIE' ? SPEC['SIE.DE'] : null);
        if (!s) return;
        if (!m.b || !sane(m.s, m.b)) m.b = s.seed;
        m.ccy = s.ccy; m.mkt = s.mkt;
      });
    } catch (e) {}
  }

  function patchLast() {
    if (typeof global.last !== 'function' || global.last.__truth) return;
    var prev = global.last;
    global.last = function (sym) {
      var q = Q[sym] || (sym === 'SIE' ? Q['SIE.DE'] : null);
      if (q && sane(sym, q.px)) {
        return { t: q.at || now(), o: q.px, h: q.px, l: q.px, c: q.px, v: 0, live: !!q.live };
      }
      return prev ? prev.apply(this, arguments) : null;
    };
    global.last.__truth = true;
  }

  global.BTX_LIVE_TRUTH = {
    refresh: refreshAll,
    get: function (sym) { return Q[sym] || null; },
    Q: Q,
    SPEC: SPEC
  };

  loadCache();
  forceSeeds();
  patchLast();
  badge();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      setTimeout(function () { forceSeeds(); patchLast(); refreshAll(); }, 800);
    });
  } else {
    setTimeout(function () { forceSeeds(); patchLast(); refreshAll(); }, 800);
  }
  setInterval(refreshAll, 90 * 1000);
  setInterval(badge, 15 * 1000);
})(typeof window !== 'undefined' ? window : globalThis);
