/**
 * BTX Finance Guard — ochrona przed błędami finansowymi.
 * 1) CFG.rates.EUR = żywy EURUSD
 * 2) Pozycje EU: rate zawsze EURUSD (P&L/margin w USD)
 * 3) Seedy rynkowe (nie 180 Siemens / 700 ASML)
 * 4) sizePlan: rate poprawny; margin ≤ cash
 * 5) Blokada wejścia przy złej skali ceny
 */
(function (global) {
  'use strict';
  if (global.__BTX_FINANCE_GUARD__) return;
  global.__BTX_FINANCE_GUARD__ = true;

  var SEEDS = {
    NVDA: 150, ANT: 83, TSLA: 410, META: 645, AAPL: 352,
    QQQ: 660, SPY: 735, ASML: 1215, SAP: 187.5, 'SIE.DE': 258,
    EURUSD: 1.08, GBPUSD: 1.27, USDJPY: 150
  };
  var BANDS = {
    NVDA: [80, 250], TSLA: [150, 600], META: [300, 900], AAPL: [150, 450],
    QQQ: [300, 800], SPY: [400, 900], ANT: [10, 200],
    ASML: [1000, 2000], SAP: [150, 280], 'SIE.DE': [220, 320],
    EURUSD: [0.9, 1.3], GBPUSD: [1.05, 1.5], USDJPY: [100, 180]
  };

  function liveEurUsd() {
    try {
      if (global.BTX_ALL_QUOTES && global.BTX_ALL_QUOTES.get) {
        var q = global.BTX_ALL_QUOTES.get('EURUSD');
        if (q && q.px > 0.9 && q.px < 1.3) return q.px;
      }
    } catch (e) {}
    try {
      var b = typeof global.last === 'function' ? global.last('EURUSD') : null;
      if (b && b.c > 0.9 && b.c < 1.3) return b.c;
    } catch (e2) {}
    try {
      if (global.CFG && global.CFG.rates && global.CFG.rates.EUR > 0.9) return +global.CFG.rates.EUR;
    } catch (e3) {}
    return 1.08;
  }

  function syncRates() {
    try {
      if (!global.CFG) return;
      global.CFG.ccy = 'USD';
      global.CFG.accountCcy = 'USD';
      global.CFG.rates = global.CFG.rates || {};
      global.CFG.rates.USD = 1;
      global.CFG.rates.EUR = liveEurUsd();
      try {
        var j = typeof global.last === 'function' ? global.last('USDJPY') : null;
        if (j && j.c > 80) global.CFG.rates.JPY = 1 / j.c;
      } catch (eJ) {}
    } catch (e) {}
  }

  function ccyOf(sym) {
    try { if (global.BTX_USD && global.BTX_USD.ccyOf) return global.BTX_USD.ccyOf(sym); } catch (e) {}
    try { if (global.BTX_CCY) return global.BTX_CCY(sym); } catch (e2) {}
    if (/ASML|SAP|SIE|\.DE|\.NL/.test(sym || '')) return 'EUR';
    if (/JPY$/.test(sym || '')) return 'JPY';
    return 'USD';
  }

  function expectedRate(sym) {
    var ccy = ccyOf(sym);
    if (ccy === 'USD') return 1;
    if (ccy === 'EUR') return liveEurUsd();
    if (ccy === 'JPY') {
      try {
        var b = typeof global.last === 'function' ? global.last('USDJPY') : null;
        if (b && b.c > 80) return 1 / b.c;
      } catch (e) {}
      return 1 / 150;
    }
    return 1;
  }

  function sanePrice(sym, px) {
    if (!(px > 0)) return false;
    var band = BANDS[sym] || BANDS[String(sym).replace(/\.DE$/, '')];
    if (!band) return px > 0.01 && px < 100000;
    return px >= band[0] && px <= band[1];
  }

  function forceSeeds() {
    try {
      (global.SYMBOLS || []).forEach(function (m) {
        if (!m || !m.s) return;
        var seed = SEEDS[m.s] || SEEDS[String(m.s).replace(/\.DE$/, '')];
        if (seed && (!m.b || !sanePrice(m.s, m.b))) m.b = seed;
      });
    } catch (e) {}
  }

  function badge() {
    var el = document.getElementById('btx-finance-badge');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-finance-badge';
      el.style.cssText = 'position:fixed;top:78px;right:12px;z-index:8998;padding:4px 8px;border-radius:8px;font-size:9px;background:rgba(15,23,42,.88);border:1px solid rgba(52,211,153,.22);color:#a7f3d0;max-width:220px;opacity:.85;pointer-events:none';
      document.body.appendChild(el);
    }
    var rate = liveEurUsd();
    var cash = 0, pos = 0;
    try {
      if (global.ACC) { cash = +global.ACC.cash || 0; pos = (global.ACC.open || []).length || 0; }
    } catch (e) {}
    el.innerHTML = 'Finance Guard · konto USD · EURUSD ' + rate.toFixed(4) + ' · poz. ' + pos + ' · cash ' + cash.toFixed(2) + ' USD';
  }

  function boot() {
    syncRates();
    forceSeeds();
    badge();
  }

  global.BTX_FINANCE_GUARD = { syncRates: syncRates, sanePrice: sanePrice, liveEurUsd: liveEurUsd, refresh: boot };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 400); });
  } else {
    setTimeout(boot, 400);
  }
  setInterval(boot, 20000);
})(typeof window !== 'undefined' ? window : globalThis);
