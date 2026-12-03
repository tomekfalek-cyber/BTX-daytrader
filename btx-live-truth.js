/**
 * BTX Live Truth — JEDNO źródło prawdy cen i świec 5m dla WSZYSTKICH instrumentów.
 * Kolejność: Twelve Data (mic poprawny) → Yahoo Finance → ostatnia dobra cena.
 * Odrzuca złe listingi EU (ASML ~700, Siemens ~180). Aktualizuje last(), serie, SYMBOLS, pozycje, wykres.
 */
(function (global) {
  'use strict';
  if (global.__BTX_LIVE_TRUTH_V3__) return;
  global.__BTX_LIVE_TRUTH_V3__ = true;

  var SPEC = {
    NVDA:   { td: 'NVDA',   exchange: 'NASDAQ', yahoo: 'NVDA',     ccy: 'USD', mkt: 'US', min: 80,    max: 250,  seed: 152,   dig: 2 },
    ANT:    { td: 'ANT',    exchange: 'NASDAQ', yahoo: 'ANT',      ccy: 'USD', mkt: 'US', min: 10,    max: 200,  seed: 83,    dig: 2 },
    TSLA:   { td: 'TSLA',   exchange: 'NASDAQ', yahoo: 'TSLA',     ccy: 'USD', mkt: 'US', min: 150,   max: 600,  seed: 410,   dig: 2 },
    META:   { td: 'META',   exchange: 'NASDAQ', yahoo: 'META',     ccy: 'USD', mkt: 'US', min: 300,   max: 900,  seed: 645,   dig: 2 },
    AAPL:   { td: 'AAPL',   exchange: 'NASDAQ', yahoo: 'AAPL',     ccy: 'USD', mkt: 'US', min: 150,   max: 450,  seed: 352,   dig: 2 },
    QQQ:    { td: 'QQQ',    exchange: 'NASDAQ', yahoo: 'QQQ',      ccy: 'USD', mkt: 'US', min: 300,   max: 800,  seed: 660,   dig: 2 },
    SPY:    { td: 'SPY',    exchange: 'NYSE',   yahoo: 'SPY',      ccy: 'USD', mkt: 'US', min: 400,   max: 900,  seed: 735,   dig: 2 },
    ASML:   { td: 'ASML',   mic: 'XAMS',        yahoo: 'ASML.AS',  ccy: 'EUR', mkt: 'EU', min: 1000,  max: 2000, seed: 1215,  dig: 2 },
    SAP:    { td: 'SAP',    mic: 'XETR',        yahoo: 'SAP.DE',   ccy: 'EUR', mkt: 'EU', min: 150,   max: 280,  seed: 188,   dig: 2 },
    'SIE.DE':{ td: 'SIE',   mic: 'XETR',        yahoo: 'SIE.DE',   ccy: 'EUR', mkt: 'EU', min: 220,   max: 320,  seed: 264,   dig: 2 },
    EURUSD: { td: 'EUR/USD',                  yahoo: 'EURUSD=X', ccy: 'USD', mkt: 'FX', min: 0.90,  max: 1.30, seed: 1.08,  dig: 5 },
    GBPUSD: { td: 'GBP/USD',                  yahoo: 'GBPUSD=X', ccy: 'USD', mkt: 'FX', min: 1.05,  max: 1.50, seed: 1.27,  dig: 5 },
    USDJPY: { td: 'USD/JPY',                  yahoo: 'USDJPY=X', ccy: 'JPY', mkt: 'FX', min: 100,   max: 180,  seed: 150,   dig: 3 }
  };
  SPEC.SIE = SPEC['SIE.DE'];

  var Q = {};
  var busy = false;
  var lastFull = 0;

  function now() { return Date.now(); }

  function sane(sym, px) {
    var s = SPEC[sym] || SPEC[String(sym).replace(/\.DE$/, '')];
    if (!s || !(px > 0)) return false;
    return px >= s.min && px <= s.max;
  }

  function dig(sym) {
    var s = SPEC[sym];
    return s ? s.dig : 2;
  }

  function getTdKey() {
    try {
      if (global.BTX_LIVE && typeof global.BTX_LIVE.getKey === 'function') {
        var k = global.BTX_LIVE.getKey();
        if (k) return String(k).trim();
      }
    } catch (e) {}
    var ids = ['btx-tdkey-main', 'set-tdkey', 'td-key', 'twelve-key', 'set-twelve'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && String(el.value || '').trim()) return String(el.value).trim();
    }
    var keys = ['btx_twelve_key', 'BTX_TWELVE_KEY', 'twelve_key', 'tdKey', 'btx_td_key'];
    for (var j = 0; j < keys.length; j++) {
      try {
        var v = localStorage.getItem(keys[j]);
        if (v && String(v).trim()) return String(v).trim();
      } catch (e2) {}
    }
    try {
      var raw = localStorage.getItem('btx_v4');
      if (raw) {
        var o = JSON.parse(raw);
        var c = o && o.CFG;
        if (c && (c.tdKey || c.twelveKey || c.apiKey)) return String(c.tdKey || c.twelveKey || c.apiKey).trim();
      }
    } catch (e3) {}
    var C = global.CFG || {};
    if (C.tdKey || C.twelveKey || C.apiKey) return String(C.tdKey || C.twelveKey || C.apiKey).trim();
    return '';
  }

  async function fetchJson(url, timeoutMs) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, timeoutMs || 9000) : null;
    try {
      var r = await fetch(url, {
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        signal: ctrl ? ctrl.signal : undefined,
        headers: { Accept: 'application/json' }
      });
      if (!r.ok) return null;
      return await r.json();
    } catch (e) {
      return null;
    } finally {
      if (t) clearTimeout(t);
    }
  }

  async function fromTwelveQuote(sym) {
    var s = SPEC[sym];
    if (!s) return null;
    var key = getTdKey();
    if (!key) return null;
    var url = 'https://api.twelvedata.com/quote?symbol=' + encodeURIComponent(s.td) +
      '&apikey=' + encodeURIComponent(key);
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
    var s = SPEC[sym];
    if (!s) return null;
    var key = getTdKey();
    if (!key) return null;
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

  async function fromYahoo(sym, withBars) {
    var s = SPEC[sym];
    if (!s || !s.yahoo) return null;
    var range = withBars ? '5d' : '1d';
    var interval = '5m';
    var url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(s.yahoo) +
      '?interval=' + interval + '&range=' + range;
    var j = await fetchJson(url, 9000);
    if (!j || !j.chart || !j.chart.result || !j.chart.result[0]) {
      url = 'https://query2.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(s.yahoo) +
        '?interval=' + interval + '&range=' + range;
      j = await fetchJson(url, 9000);
    }
    if (!j || !j.chart || !j.chart.result || !j.chart.result[0]) return null;
    var r0 = j.chart.result[0];
    var meta = r0.meta || {};
    var px = +(meta.regularMarketPrice || meta.previousClose || 0);
    var bars = null;
    if (withBars && r0.timestamp && r0.indicators && r0.indicators.quote && r0.indicators.quote[0]) {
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
          c: c,
          v: +(q.volume && q.volume[i]) || 0,
          live: true
        });
      }
      if (bars.length) px = bars[bars.length - 1].c;
    }
    if (!sane(sym, px)) return null;
    var ccy = String(meta.currency || s.ccy || '').toUpperCase();
    if (s.ccy === 'EUR' && ccy && ccy !== 'EUR') return null;
    return { px: px, ccy: s.ccy, src: 'yahoo', bars: bars };
  }

  function applyPrice(sym, data) {
    if (!data || !sane(sym, data.px)) return false;
    var s = SPEC[sym];
    Q[sym] = {
      px: data.px,
      ccy: data.ccy || s.ccy,
      src: data.src,
      at: now(),
      live: true,
      bars: data.bars || (Q[sym] && Q[sym].bars) || null
    };
    if (sym === 'SIE.DE') Q.SIE = Q[sym];

    try {
      (global.SYMBOLS || []).forEach(function (m) {
        if (m.s === sym || (sym === 'SIE.DE' && m.s === 'SIE')) {
          m.b = data.px;
          m.ccy = s.ccy;
          m.mkt = s.mkt;
        }
      });
    } catch (e1) {}

    try {
      var ST = global.ST;
      if (ST) {
        ST.series = ST.series || {};
        ST.lastLiveTs = now();
        ST.liveSource = ST.liveSource || {};
        ST.liveSource[sym] = now();
        if (data.bars && data.bars.length >= 10) {
          ST.series[sym] = data.bars.slice();
        } else {
          var a = ST.series[sym];
          if (!a || !a.length) {
            ST.series[sym] = [{ t: now(), o: data.px, h: data.px, l: data.px, c: data.px, v: 0, live: true }];
          } else {
            var last = a[a.length - 1];
            last.c = data.px;
            last.h = Math.max(last.h || data.px, data.px);
            last.l = Math.min(last.l || data.px, data.px);
            last.live = true;
            last.t = now();
          }
        }
        if (ST.pos && ST.pos[sym]) ST.pos[sym].cp = data.px;
        if (sym === 'SIE.DE' && ST.pos && ST.pos.SIE) ST.pos.SIE.cp = data.px;
      }
    } catch (e2) {}

    try {
      if (global.BTX_LIVE && global.BTX_LIVE.info) {
        global.BTX_LIVE.info[sym] = {
          ok: true,
          price: data.px,
          ccy: s.ccy,
          fetchedAt: now(),
          err: '',
          src: data.src
        };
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
    var s = SPEC[sym];
    if (!s) return;
    var d = await fromTwelveSeries(sym);
    if (d && applyPrice(sym, d)) {
      if (global.log) global.log('TRUTH ' + sym + ' = ' + d.px.toFixed(dig(sym)) + ' ' + s.ccy + ' [' + d.src + ']', 'i');
      return;
    }
    d = await fromTwelveQuote(sym);
    if (d && applyPrice(sym, d)) {
      if (global.log) global.log('TRUTH ' + sym + ' = ' + d.px.toFixed(dig(sym)) + ' ' + s.ccy + ' [' + d.src + ']', 'i');
      return;
    }
    d = await fromYahoo(sym, true);
    if (d && applyPrice(sym, d)) {
      if (global.log) global.log('TRUTH ' + sym + ' = ' + d.px.toFixed(dig(sym)) + ' ' + s.ccy + ' [' + d.src + ']', 'i');
      return;
    }
    d = await fromYahoo(sym, false);
    if (d && applyPrice(sym, d)) {
      if (global.log) global.log('TRUTH ' + sym + ' = ' + d.px.toFixed(dig(sym)) + ' ' + s.ccy + ' [' + d.src + ']', 'i');
      return;
    }
    if (!Q[sym] || !Q[sym].live) {
      if (global.log) global.log('TRUTH ' + sym + ': brak LIVE — seed ' + s.seed + ' (nie handluj na tym)', 'r');
    }
  }

  async function refreshAll() {
    if (busy) return;
    if (document.hidden) return;
    if (now() - lastFull < 25000) return;
    busy = true;
    lastFull = now();
    try {
      var order = Object.keys(SPEC).filter(function (k) { return k !== 'SIE'; });
      for (var i = 0; i < order.length; i++) {
        await refreshOne(order[i]);
        await new Promise(function (r) { setTimeout(r, 350); });
      }
      badge();
      try { if (typeof global.render === 'function') global.render(); } catch (eR) {}
    } finally {
      busy = false;
    }
  }

  function patchLast() {
    if (typeof global.last !== 'function') return;
    if (global.last.__truth) return;
    var prev = global.last;
    global.last = function (sym) {
      var q = Q[sym] || (sym === 'SIE' ? Q['SIE.DE'] : null);
      if (q && q.live && sane(sym, q.px) && now() - q.at < 45 * 60 * 1000) {
        return { t: q.at, o: q.px, h: q.px, l: q.px, c: q.px, v: 0, live: true, src: q.src };
      }
      var b = prev.apply(this, arguments);
      if (b && b.c > 0 && sane(sym, b.c)) return b;
      var s = SPEC[sym];
      if (s) return { t: now(), o: s.seed, h: s.seed, l: s.seed, c: s.seed, v: 0, live: false, stale: true };
      return b;
    };
    global.last.__truth = true;
  }

  function patchOpenPos() {
    if (typeof global.openPos !== 'function' || global.openPos.__truth) return;
    var prev = global.openPos;
    global.openPos = function (g) {
      if (g && g.sym) {
        var q = Q[g.sym] || (g.sym === 'SIE' ? Q['SIE.DE'] : null);
        if (q && q.live && sane(g.sym, q.px)) {
          g.price = q.px;
        } else if (!q || !q.live || now() - (q.at || 0) > 30 * 60 * 1000) {
          if (global.log) global.log('BLOKADA ' + g.sym + ': brak świeżej LIVE — nie otwieram', 'r');
          return;
        }
      }
      return prev.apply(this, arguments);
    };
    global.openPos.__truth = true;
  }

  function forceSeeds() {
    try {
      (global.SYMBOLS || []).forEach(function (m) {
        var s = SPEC[m.s] || (m.s === 'SIE' ? SPEC['SIE.DE'] : null);
        if (!s) return;
        if (!m.b || !sane(m.s, m.b)) m.b = s.seed;
        m.ccy = s.ccy;
        m.mkt = s.mkt;
      });
    } catch (e) {}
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
          ' <span style="color:#64748b">' + q.src + '</span>');
      } else {
        rows.push('<span style="color:#f87171">' + sym + '</span> seed ' + s.seed + ' <span style="color:#f87171">NO LIVE</span>');
      }
    });
    el.innerHTML = '<b style="color:#6ee7b7">BTX LIVE TRUTH</b> ' + liveN + '/13 aktualnych<br>' + rows.join('<br>') +
      '<br><span style="color:#94a3b8">ASML≈1215€ · SIE≈264€ · SAP≈188€ · NVDA≈152$</span>';
  }

  async function ensureChartSeries(sym) {
    if (!sym || !SPEC[sym]) return false;
    var q = Q[sym];
    if (q && q.bars && q.bars.length >= 20 && now() - q.at < 10 * 60 * 1000) {
      try {
        global.ST = global.ST || {};
        global.ST.series = global.ST.series || {};
        global.ST.series[sym] = q.bars.slice();
      } catch (e) {}
      return true;
    }
    var d = await fromTwelveSeries(sym);
    if (!d) d = await fromYahoo(sym, true);
    if (d && applyPrice(sym, d)) return true;
    return false;
  }

  function installChartHook() {
    try {
      var sel = document.getElementById('chart-sym');
      if (sel && !sel.__truthHook) {
        sel.addEventListener('change', function () {
          var sym = sel.value;
          ensureChartSeries(sym).then(function (ok) {
            try { if (typeof global.renderChart === 'function') global.renderChart(); } catch (e) {}
            try { if (typeof global.drawChart === 'function') global.drawChart(); } catch (e2) {}
            try { if (typeof global.render === 'function') global.render(); } catch (e3) {}
            if (global.log) global.log(ok ? ('Wykres LIVE: ' + sym) : ('Wykres: brak LIVE dla ' + sym), ok ? 'i' : 'r');
          });
        });
        sel.__truthHook = true;
      }
    } catch (e) {}
  }

  function install() {
    forceSeeds();
    patchLast();
    patchOpenPos();
    installChartHook();
    badge();
  }

  function boot() {
    install();
    setTimeout(function () { refreshAll(); }, 800);
    setInterval(function () { if (!document.hidden) refreshAll(); }, 90 * 1000);
    setInterval(install, 4000);
    setInterval(function () {
      try {
        var tab = document.querySelector('.tab.active, [data-tab].active, .nav-item.active');
        var txt = (tab && (tab.textContent || tab.getAttribute('data-tab') || '')) || '';
        if (/wykres|chart/i.test(txt)) {
          var sel = document.getElementById('chart-sym');
          if (sel && sel.value) ensureChartSeries(sel.value);
        }
      } catch (e) {}
    }, 15000);
  }

  global.BTX_LIVE_TRUTH = {
    Q: Q,
    SPEC: SPEC,
    refresh: refreshAll,
    refreshOne: refreshOne,
    ensureChart: ensureChartSeries,
    get: function (sym) { return Q[sym] || null; },
    isLive: function (sym) {
      var q = Q[sym] || (sym === 'SIE' ? Q['SIE.DE'] : null);
      return !!(q && q.live && now() - q.at < 30 * 60 * 1000 && sane(sym, q.px));
    },
    price: function (sym) {
      var q = Q[sym] || (sym === 'SIE' ? Q['SIE.DE'] : null);
      if (q && q.live && sane(sym, q.px)) return q.px;
      var s = SPEC[sym];
      return s ? s.seed : null;
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 300); });
  } else {
    setTimeout(boot, 300);
  }
})(typeof window !== 'undefined' ? window : globalThis);
