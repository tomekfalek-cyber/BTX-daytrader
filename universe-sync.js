/**
 * Jedna lista instrumentów — nie nadpisuj LIVE seedami.
 */
(function (global) {
  'use strict';
  if (global.__BTX_UNI_SYNC_V2__) return;
  global.__BTX_UNI_SYNC_V2__ = true;
  global.__BTX_UNI_SYNC__ = true;

  var FULL = [
    { s: 'NVDA', n: 'NVIDIA', t: 'Akcja', b: 150, v: 0.0022, mkt: 'US', xtb: 'NVDA.US', ccy: 'USD' },
    { s: 'ANT', n: 'Anthropic', t: 'Akcja', b: 121, v: 0.0035, mkt: 'US', xtb: 'ANT.US', ccy: 'USD' },
    { s: 'TSLA', n: 'Tesla', t: 'Akcja', b: 425, v: 0.0024, mkt: 'US', xtb: 'TSLA.US', ccy: 'USD' },
    { s: 'META', n: 'Meta Platforms', t: 'Akcja', b: 628, v: 0.0018, mkt: 'US', xtb: 'META.US', ccy: 'USD' },
    { s: 'AAPL', n: 'Apple', t: 'Akcja', b: 347, v: 0.0014, mkt: 'US', xtb: 'AAPL.US', ccy: 'USD' },
    { s: 'QQQ', n: 'Nasdaq 100 ETF', t: 'ETF', b: 672, v: 0.0012, mkt: 'US', xtb: 'US100', ccy: 'USD' },
    { s: 'SPY', n: 'S&P 500 ETF', t: 'ETF', b: 739, v: 0.0009, mkt: 'US', xtb: 'US500', ccy: 'USD' },
    { s: 'ASML', n: 'ASML Holding', t: 'Akcja', b: 1247, v: 0.0018, mkt: 'EU', xtb: 'ASML.NL', ccy: 'EUR' },
    { s: 'SAP', n: 'SAP SE', t: 'Akcja', b: 191, v: 0.0015, mkt: 'EU', xtb: 'SAP.DE', ccy: 'EUR' },
    { s: 'SIE.DE', n: 'Siemens', t: 'Akcja', b: 268, v: 0.0014, mkt: 'EU', xtb: 'SIE.DE', ccy: 'EUR' },
    { s: 'EURUSD', n: 'EUR/USD', t: 'FX', b: 1.083, v: 0.00035, mkt: 'FX', xtb: 'EURUSD', ccy: 'USD' },
    { s: 'GBPUSD', n: 'GBP/USD', t: 'FX', b: 1.30, v: 0.0004, mkt: 'FX', xtb: 'GBPUSD', ccy: 'USD' },
    { s: 'USDJPY', n: 'USD/JPY', t: 'FX', b: 160.5, v: 0.0004, mkt: 'FX', xtb: 'USDJPY', ccy: 'JPY' }
  ];

  function livePx(sym) {
    try {
      if (global.BTX_LIVE_TRUTH && typeof global.BTX_LIVE_TRUTH.price === 'function') {
        var p = global.BTX_LIVE_TRUTH.price(sym);
        if (p > 0) return p;
      }
      if (global.BTX_LIVE_TRUTH && global.BTX_LIVE_TRUTH.get) {
        var q = global.BTX_LIVE_TRUTH.get(sym) || (sym === 'SIE' ? global.BTX_LIVE_TRUTH.get('SIE.DE') : null);
        if (q && q.px > 0) return q.px;
      }
    } catch (e) {}
    return null;
  }

  function clone() {
    return FULL.map(function (m) {
      var px = livePx(m.s);
      return {
        s: m.s, n: m.n, t: m.t,
        b: px != null ? px : m.b,
        v: m.v, mkt: m.mkt, xtb: m.xtb, ccy: m.ccy,
        td: m.s === 'EURUSD' ? 'EUR/USD' : (m.s === 'GBPUSD' ? 'GBP/USD' : (m.s === 'USDJPY' ? 'USD/JPY' : m.s))
      };
    });
  }

  function ensureSeries() {
    var ST = global.ST;
    if (!ST) return;
    ST.series = ST.series || {};
    clone().forEach(function (m) {
      if (!ST.series[m.s] && typeof global.initSeries === 'function') {
        try { ST.series[m.s] = global.initSeries(m, 150); } catch (e) {}
      }
    });
  }

  function fillSelects() {
    ['chart-sym', 'ai-sym'].forEach(function (id) {
      var sel = document.getElementById(id);
      if (!sel) return;
      var cur = sel.value;
      if (sel.options.length !== FULL.length) {
        sel.innerHTML = FULL.map(function (m) {
          return '<option value="' + m.s + '">' + m.s + ' — ' + m.n + ' (' + (m.ccy || '') + ')</option>';
        }).join('');
        if (FULL.some(function (m) { return m.s === cur; })) sel.value = cur;
      }
    });
  }

  function apply() {
    try {
      global.SYMBOLS = clone();
      if (global.CFG && global.CFG.scan) {
        global.CFG.scan.US = true;
        global.CFG.scan.EU = true;
        global.CFG.scan.FX = true;
      }
      ensureSeries();
      fillSelects();
    } catch (e) {}
  }

  function wrap(name) {
    if (typeof global[name] !== 'function') return;
    if (global[name].__uniSync) return;
    var orig = global[name];
    var wrapped = function () {
      apply();
      return orig.apply(this, arguments);
    };
    wrapped.__uniSync = true;
    if (orig.__sticky) wrapped.__sticky = true;
    if (orig.__kernel) wrapped.__kernel = true;
    if (orig.__elite) wrapped.__elite = true;
    if (orig.__u11) wrapped.__u11 = true;
    global[name] = wrapped;
  }

  function patchFns() {
    ['render', 'renderMkt', 'renderSig', 'cycle'].forEach(wrap);
    if (typeof global.signals === 'function' && !global.signals.__uniSync) {
      var sig = global.signals;
      var ws = function () {
        apply();
        return sig.apply(this, arguments);
      };
      ws.__uniSync = true;
      if (sig.__sticky) ws.__sticky = true;
      global.signals = ws;
    }
  }

  function boot() {
    apply();
    patchFns();
    setInterval(function () {
      apply();
      patchFns();
    }, 5000);
  }

  global.BTX_UNI_SYNC = { list: FULL, apply: apply };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 500); });
  else setTimeout(boot, 500);
})(typeof window !== 'undefined' ? window : globalThis);
