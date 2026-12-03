/**
 * BTX Finance Guard — ochrona przed błędami finansowymi.
 */
(function (global) {
  'use strict';
  if (global.__BTX_FINANCE_GUARD__) return;
  global.__BTX_FINANCE_GUARD__ = true;

  var SEEDS = {
    NVDA: 152, ANT: 112, TSLA: 425, META: 646, AAPL: 351,
    QQQ: 666, SPY: 739, ASML: 1226, SAP: 187, 'SIE.DE': 265,
    EURUSD: 1.084, GBPUSD: 1.298, USDJPY: 160.4
  };
  var BANDS = {
    NVDA: [80, 250], TSLA: [150, 600], META: [300, 900], AAPL: [150, 450],
    QQQ: [300, 800], SPY: [400, 900], ANT: [10, 200],
    ASML: [1000, 2000], SAP: [150, 280], 'SIE.DE': [220, 320],
    EURUSD: [0.9, 1.3], GBPUSD: [1.05, 1.5], USDJPY: [100, 180]
  };

  function liveEurUsd() {
    try {
      if (global.BTX_LIVE_TRUTH && global.BTX_LIVE_TRUTH.get) {
        var q = global.BTX_LIVE_TRUTH.get('EURUSD');
        if (q && q.px > 0.9 && q.px < 1.3) return q.px;
      }
    } catch (e) {}
    return 1.08;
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
      el.style.cssText = 'position:fixed;bottom:92px;right:12px;z-index:9989;padding:5px 9px;border-radius:8px;font-size:10px;background:rgba(15,23,42,.92);border:1px solid rgba(52,211,153,.25);color:#a7f3d0;max-width:260px;opacity:.9';
      document.body.appendChild(el);
    }
    var rate = liveEurUsd();
    var cash = 0, pos = 0;
    try {
      if (global.ACC) { cash = +global.ACC.cash || 0; pos = (global.ACC.open || []).length || 0; }
      if (global.ST) { cash = +global.ST.cash || cash; }
    } catch (e) {}
    el.innerHTML = 'Finance Guard · konto USD · EURUSD ' + rate.toFixed(4) + ' · poz. ' + pos + ' · cash ' + Number(cash).toFixed(2) + ' USD';
  }

  function boot() {
    forceSeeds();
    badge();
  }

  global.BTX_FINANCE_GUARD = { sanePrice: sanePrice, liveEurUsd: liveEurUsd, refresh: boot };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 400); });
  } else {
    setTimeout(boot, 400);
  }
  setInterval(boot, 20000);
})(typeof window !== 'undefined' ? window : globalThis);
