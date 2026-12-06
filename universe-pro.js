/**
 * Uniwersum PRO — lista daytrade; ceny z LIVE gdy dostępne.
 */
(function (global) {
  'use strict';
  if (global.__BTX_UNI_PRO_V2__) return;
  global.__BTX_UNI_PRO_V2__ = true;

  var UNI = [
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
      if (global.BTX_LIVE_TRUTH && global.BTX_LIVE_TRUTH.get) {
        var q = global.BTX_LIVE_TRUTH.get(sym);
        if (q && q.px > 0) return q.px;
      }
    } catch (e) {}
    return null;
  }

  function apply() {
    global.SYMBOLS = UNI.map(function (m) {
      var px = livePx(m.s);
      return { s: m.s, n: m.n, t: m.t, b: px != null ? px : m.b, v: m.v, mkt: m.mkt, xtb: m.xtb, ccy: m.ccy };
    });
    if (global.ST && typeof global.initSeries === 'function') {
      global.ST.series = global.ST.series || {};
      UNI.forEach(function (m) {
        if (!global.ST.series[m.s]) {
          try { global.ST.series[m.s] = global.initSeries(m, 150); } catch (e) {}
        }
      });
    }
    var sel = document.getElementById('chart-sym');
    if (sel && sel.options.length !== UNI.length) {
      var cur = sel.value;
      sel.innerHTML = UNI.map(function (m) {
        return '<option value="' + m.s + '">' + m.s + ' — ' + m.n + ' (' + (m.ccy || '') + ')</option>';
      }).join('');
      if (UNI.some(function (m) { return m.s === cur; })) sel.value = cur;
    }
  }

  function patch() {
    apply();
    if (typeof global.render === 'function' && !global.render.__u11) {
      var r = global.render;
      var wr = function () { apply(); return r.apply(this, arguments); };
      wr.__u11 = true;
      if (r.__sticky) wr.__sticky = true;
      if (r.__uniSync) wr.__uniSync = true;
      global.render = wr;
    }
    if (typeof global.cycle === 'function' && !global.cycle.__u11) {
      var c = global.cycle;
      var wc = function () { apply(); return c.apply(this, arguments); };
      wc.__u11 = true;
      if (c.__sticky) wc.__sticky = true;
      if (c.__kernel) wc.__kernel = true;
      if (c.__elite) wc.__elite = true;
      if (c.__uniSync) wc.__uniSync = true;
      global.cycle = wc;
    }
  }

  function boot() {
    patch();
    setTimeout(patch, 400);
    setTimeout(patch, 1200);
  }

  global.BTX_UNI = { list: UNI, apply: apply };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
