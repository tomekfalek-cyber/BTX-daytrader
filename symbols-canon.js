/**
 * BTX Symbols Canon — lista instrumentów + realistyczne seedy (nie nadpisuj LIVE).
 */
(function (global) {
  'use strict';
  if (global.__BTX_SYMBOLS_CANON__) return;
  global.__BTX_SYMBOLS_CANON__ = true;

  var LIST = [
    { s: 'NVDA', n: 'NVIDIA', t: 'Akcja', b: 150, v: 0.0018, mkt: 'US', ccy: 'USD', xtb: 'NVDA.US', td: 'NVDA' },
    { s: 'ANT', n: 'ANT (proxy)', t: 'Akcja', b: 121, v: 0.0020, mkt: 'US', ccy: 'USD', xtb: 'ANT.US', td: 'ANT' },
    { s: 'TSLA', n: 'Tesla', t: 'Akcja', b: 425, v: 0.0022, mkt: 'US', ccy: 'USD', xtb: 'TSLA.US', td: 'TSLA' },
    { s: 'META', n: 'Meta Platforms', t: 'Akcja', b: 628, v: 0.0016, mkt: 'US', ccy: 'USD', xtb: 'META.US', td: 'META' },
    { s: 'AAPL', n: 'Apple', t: 'Akcja', b: 347, v: 0.0014, mkt: 'US', ccy: 'USD', xtb: 'AAPL.US', td: 'AAPL' },
    { s: 'QQQ', n: 'Nasdaq 100 ETF', t: 'ETF', b: 672, v: 0.0012, mkt: 'US', ccy: 'USD', xtb: 'US100', td: 'QQQ' },
    { s: 'SPY', n: 'S&P 500 ETF', t: 'ETF', b: 739, v: 0.0009, mkt: 'US', ccy: 'USD', xtb: 'US500', td: 'SPY' },
    { s: 'ASML', n: 'ASML Holding', t: 'Akcja', b: 1249, v: 0.0018, mkt: 'EU', ccy: 'EUR', xtb: 'ASML.NL', td: 'ASML' },
    { s: 'SAP', n: 'SAP SE', t: 'Akcja', b: 190, v: 0.0015, mkt: 'EU', ccy: 'EUR', xtb: 'SAP.DE', td: 'SAP' },
    { s: 'SIE.DE', n: 'Siemens', t: 'Akcja', b: 267, v: 0.0014, mkt: 'EU', ccy: 'EUR', xtb: 'SIE.DE', td: 'SIE.DE' },
    { s: 'EURUSD', n: 'EUR/USD', t: 'FX', b: 1.081, v: 0.00035, mkt: 'FX', ccy: 'USD', xtb: 'EURUSD', td: 'EUR/USD' },
    { s: 'GBPUSD', n: 'GBP/USD', t: 'FX', b: 1.295, v: 0.0004, mkt: 'FX', ccy: 'USD', xtb: 'GBPUSD', td: 'GBP/USD' },
    { s: 'USDJPY', n: 'USD/JPY', t: 'FX', b: 161.0, v: 0.0004, mkt: 'FX', ccy: 'JPY', xtb: 'USDJPY', td: 'USD/JPY' }
  ];

  function ccyOf(sym) {
    if (!sym) return '—';
    for (var i = 0; i < LIST.length; i++) {
      if (LIST[i].s === sym || LIST[i].xtb === sym || LIST[i].td === sym) return LIST[i].ccy || '—';
    }
    if (/ASML|SAP|SIE|\.DE|\.NL|\.PA/.test(sym)) return 'EUR';
    if (/JPY$/.test(sym)) return 'JPY';
    return 'USD';
  }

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

  function toSym(m) {
    var px = livePx(m.s);
    return {
      s: m.s, n: m.n, t: m.t,
      b: px != null ? px : m.b,
      v: m.v, mkt: m.mkt, ccy: m.ccy, xtb: m.xtb, td: m.td
    };
  }

  function apply() {
    try {
      var prev = {};
      try {
        (global.SYMBOLS || []).forEach(function (m) {
          if (m && m.s && m.b > 0) prev[m.s] = m.b;
        });
      } catch (e0) {}

      global.SYMBOLS = LIST.map(function (m) {
        var row = toSym(m);
        var lp = livePx(m.s);
        if (lp != null) row.b = lp;
        else if (prev[m.s] > 0) {
          var seed = m.b;
          if (Math.abs(prev[m.s] - seed) / seed > 0.08) row.b = prev[m.s];
        }
        return row;
      });

      ['chart-sym', 'ai-sym'].forEach(function (id) {
        var sel = document.getElementById(id);
        if (!sel) return;
        var cur = sel.value;
        var have = {};
        for (var i = 0; i < sel.options.length; i++) have[sel.options[i].value] = true;
        LIST.forEach(function (m) {
          if (!have[m.s]) {
            var o = document.createElement('option');
            o.value = m.s; o.textContent = m.s + ' — ' + m.n;
            sel.appendChild(o);
          }
        });
        if (cur) sel.value = cur;
      });
    } catch (e) {}
  }

  global.BTX_SYMBOLS = {
    list: LIST,
    ccyOf: ccyOf,
    apply: apply,
    mapXtb: function (sym) {
      for (var i = 0; i < LIST.length; i++) if (LIST[i].s === sym) return LIST[i].xtb || sym;
      return sym;
    }
  };
  global.BTX_CCY = ccyOf;
  apply();
  setInterval(apply, 10000);
})(typeof window !== 'undefined' ? window : globalThis);
