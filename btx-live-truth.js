/**
 * BTX Live Truth v5 — aktualne ceny + backoff budżetu zapytań.
 * EU zostaje (sesja europejska).
 * Źródła: Twelve → Yahoo (proxy.cors.dev) → last-good → seed.
 * Backoff: instrumenty które nie odpowiadają są odpytywane rzadziej.
 */
(function (global) {
  'use strict';
  if (global.__BTX_LIVE_TRUTH_V5__) return;
  global.__BTX_LIVE_TRUTH_V5__ = true;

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
  var FAILS = {};
  var TD_BUDGET = { used: 0, window: 0, maxPerWindow: 36, windowMs: 15 * 60 * 1000 };
  var LS_KEY = 'btx_live_truth_v5';
  var busy = false;
  var lastFull = 0;
  var rotateOffset = 0;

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
        if (Q[k] && sane(k, Q[k].px)) {
          out[k] = { px: Q[k].px, ccy: Q[k].ccy, src: Q[k].src, at: Q[k].at, live: !!Q[k].live };
        }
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

  function tdBudgetOk() {
    var t = now();
    if (t - TD_BUDGET.window > TD_BUDGET.windowMs) {
      TD_BUDGET.used = 0;
      TD_BUDGET.window = t;
    }
    return TD_BUDGET.used < TD_BUDGET.maxPerWindow;
  }
  function tdBudgetSpend() { TD_BUDGET.used++; }

  function failInfo(sym) {
    if (!FAILS[sym]) FAILS[sym] = { n: 0, lastFail: 0, cooldownUntil: 0 };
    return FAILS[sym];
  }
  function markFail(sym) {
    var f = failInfo(sym);
    f.n = Math.min(12, (f.n || 0) + 1);
    f.lastFail = now();
    var sec = Math.min(20 * 60, 30 * Math.pow(2, Math.max(0, f.n - 1)));
    f.cooldownUntil = now() + sec * 1000;
  }
  function markOk(sym) {
    var f = failInfo(sym);
    f.n = 0;
    f.cooldownUntil = 0;
  }
  function inCooldown(sym) {
    return now() < (failInfo(sym).cooldownUntil || 0);
  }

  async function fetchJson(url, timeoutMs) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, timeoutMs || 8000) : null;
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
      var j = await fetchJson(urls[i], 7000);
      var p = parseYahoo(j);
      if (!p || !sane(sym, p.px)) continue;
      return { px: p.px, ccy: s.ccy, src: i < 2 ? 'yahoo' : 'yahoo-proxy', bars: p.bars };
    }
    return null;
  }

  async function fromTwelveQuote(sym) {
    if (!tdBudgetOk()) return null;
    var s = SPEC[sym]; if (!s) return null;
    var key = getTdKey(); if (!key) return null;
    tdBudgetSpend();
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
    if (!tdBudgetOk()) return null;
    var s = SPEC[sym]; if (!s) return null;
    var key = getTdKey(); if (!key) return null;
    tdBudgetSpend();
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
    var live = data.src !== 'seed' && data.src !== 'last-good';
    Q[sym] = {
      px: data.px, ccy: data.ccy || s.ccy, src: data.src, at: now(), live: live,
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
    var s = SPEC[sym]; if (!s) return false;
    if (inCooldown(sym)) return false;

    var key = getTdKey();
    var chain;
    if (key && tdBudgetOk()) {
      chain = [
        function () { return fromTwelveSeries(sym); },
        function () { return fromTwelveQuote(sym); },
        function () { return fromYahoo(sym, true); },
        function () { return fromYahoo(sym, false); }
      ];
    } else {
      chain = [
        function () { return fromYahoo(sym, true); },
        function () { return fromYahoo(sym, false); }
      ];
    }

    for (var i = 0; i < chain.length; i++) {
      try {
        var d = await chain[i]();
        if (d && applyPrice(sym, d)) {
          markOk(sym);
          if (global.log) global.log('TRUTH ' + sym + ' = ' + d.px.toFixed(dig(sym)) + ' ' + s.ccy + ' [' + d.src + ']', 'i');
          return true;
        }
      } catch (e) {}
    }

    if (Q[sym] && sane(sym, Q[sym].px) && now() - (Q[sym].at || 0) < 24 * 60 * 60 * 1000) {
      Q[sym].src = Q[sym].src === 'seed' ? 'seed' : 'last-good';
      Q[sym].live = false;
      markFail(sym);
      return false;
    }
    Q[sym] = { px: s.seed, ccy: s.ccy, src: 'seed', at: now(), live: false, bars: null };
    markFail(sym);
    if (global.log) global.log('TRUTH ' + sym + ': brak LIVE — seed ' + s.seed, 'r');
    return false;
  }

  async function refreshAll() {
    if (busy || document.hidden) return;
    if (now() - lastFull < 25000) return;
    busy = true;
    lastFull = now();
    try {
      var order = Object.keys(SPEC).filter(function (k) { return k !== 'SIE'; });
      rotateOffset = (rotateOffset + 1) % order.length;
      var rotated = order.slice(rotateOffset).concat(order.slice(0, rotateOffset));
      rotated.sort(function (a, b) {
        var ca = inCooldown(a) ? 1 : 0;
        var cb = inCooldown(b) ? 1 : 0;
        if (ca !== cb) return ca - cb;
        var ta = (Q[a] && Q[a].at) || 0;
        var tb = (Q[b] && Q[b].at) || 0;
        return ta - tb;
      });

      for (var i = 0; i < rotated.length; i++) {
        if (inCooldown(rotated[i])) continue;
        await refreshOne(rotated[i]);
        await new Promise(function (r) { setTimeout(r, 200); });
      }
      saveCache();
      badge();
    } finally {
      busy = false;
    }
  }

  function badge() {
    var el = document.getElementById('btx-live-truth-badge');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-live-truth-badge';
      el.style.cssText = 'position:fixed;bottom:10px;right:10px;z-index:10001;padding:8px 10px;border-radius:8px;font-size:10px;background:rgba(15,23,42,.96);border:1px solid rgba(52,211,153,.5);color:#e2e8f0;max-width:360px;max-height:40vh;overflow:auto;line-height:1.35';
      document.body.appendChild(el);
    }
    var rows = [];
    var liveN = 0;
    Object.keys(SPEC).filter(function (k) { return k !== 'SIE'; }).forEach(function (sym) {
      var s = SPEC[sym];
      var q = Q[sym];
      var f = failInfo(sym);
      var cd = inCooldown(sym) ? ' cd' + Math.round((f.cooldownUntil - now()) / 1000) + 's' : '';
      if (q && q.live && now() - q.at < 20 * 60 * 1000) {
        liveN++;
        rows.push('<span style="color:#86efac">' + sym + '</span> ' + q.px.toFixed(s.dig) + ' ' + s.ccy +
          ' <span style="color:#64748b">' + (q.src || '') + cd + '</span>');
      } else if (q && q.src === 'last-good') {
        rows.push('<span style="color:#fbbf24">' + sym + '</span> ' + q.px.toFixed(s.dig) + ' stale' + cd);
      } else {
        rows.push('<span style="color:#f87171">' + sym + '</span> seed ' + s.seed + cd);
      }
    });
    var hasKey = !!getTdKey();
    el.innerHTML = '<b style="color:#6ee7b7">BTX LIVE TRUTH v5</b> ' + liveN + '/13' +
      (hasKey ? ' · TD ' + TD_BUDGET.used + '/' + TD_BUDGET.maxPerWindow : ' · TD brak klucza') +
      '<br>' + rows.join('<br>');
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
    if (typeof global.last !== 'function' || global.last.__truth5) return;
    var prev = global.last;
    global.last = function (sym) {
      var q = Q[sym] || (sym === 'SIE' ? Q['SIE.DE'] : null);
      if (q && sane(sym, q.px)) {
        return { t: q.at || now(), o: q.px, h: q.px, l: q.px, c: q.px, v: 0, live: !!q.live, src: q.src };
      }
      return prev ? prev.apply(this, arguments) : null;
    };
    global.last.__truth5 = true;
  }

  global.BTX_LIVE_TRUTH = {
    refresh: refreshAll,
    refreshOne: refreshOne,
    get: function (sym) { return Q[sym] || (sym === 'SIE' ? Q['SIE.DE'] : null); },
    isLive: function (sym) {
      var q = Q[sym] || (sym === 'SIE' ? Q['SIE.DE'] : null);
      return !!(q && q.live && now() - q.at < 20 * 60 * 1000 && sane(sym, q.px));
    },
    price: function (sym) {
      var q = Q[sym] || (sym === 'SIE' ? Q['SIE.DE'] : null);
      if (q && sane(sym, q.px)) return q.px;
      var s = SPEC[sym]; return s ? s.seed : null;
    },
    Q: Q,
    SPEC: SPEC,
    FAILS: FAILS,
    getTdKey: getTdKey,
    tdBudget: function () { return { used: TD_BUDGET.used, max: TD_BUDGET.maxPerWindow }; }
  };

  loadCache();
  forceSeeds();
  patchLast();
  badge();

  function boot() {
    forceSeeds();
    patchLast();
    setTimeout(function () { refreshAll(); }, 700);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 300); });
  } else {
    setTimeout(boot, 300);
  }
  setInterval(function () { if (!document.hidden) refreshAll(); }, 80 * 1000);
  setInterval(badge, 12 * 1000);
})(typeof window !== 'undefined' ? window : globalThis);
