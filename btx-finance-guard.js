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
    QQQ: 660, SPY: 735, ASML: 1215, SAP: 188, 'SIE.DE': 258,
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
      return (global.CFG && global.CFG.rates && global.CFG.rates.JPY) || 0.0067;
    }
    return 1;
  }

  function inBand(sym, px) {
    var b = BANDS[sym];
    if (!b || !(px > 0)) return true;
    return px >= b[0] && px <= b[1];
  }

  function forceSeeds() {
    try {
      (global.SYMBOLS || []).forEach(function (m) {
        if (SEEDS[m.s] != null) {
          if (!m.b || !inBand(m.s, m.b)) m.b = SEEDS[m.s];
        }
        if (m.s === 'SIE.DE' || m.s === 'SAP' || m.s === 'ASML') {
          m.ccy = 'EUR'; m.mkt = 'EU';
        }
      });
    } catch (e) {}
  }

  function fixOpenPositions() {
    var ST = global.ST;
    if (!ST || !ST.pos) return;
    Object.keys(ST.pos).forEach(function (sym) {
      var p = ST.pos[sym];
      if (!p) return;
      var er = expectedRate(sym);
      if (!(p.rate > 0) || Math.abs(p.rate - er) / er > 0.15) p.rate = er;
      if (p.qty > 0 && p.entry > 0) {
        var lev = Math.max(1, +p.lev || 1);
        var notional = p.qty * p.entry * p.rate;
        var mrg = notional / lev;
        if (!(p.margin > 0) || Math.abs(p.margin - mrg) / mrg > 0.25) p.margin = mrg;
      }
      if (p.entry && !inBand(sym, p.entry)) {
        if (global.log) global.log('FINANCE: podejrzane entry ' + sym + '=' + p.entry, 'r');
      }
    });
    if (ST.cash != null && ST.cash < 0) ST.cash = 0;
  }

  function patchRateOf() {
    if (typeof global.rateOf !== 'function' || global.rateOf.__finGuard) return;
    var prev = global.rateOf;
    global.rateOf = function (m) {
      syncRates();
      if (!m) return 1;
      var sym = m.s || m.sym || '';
      var ccy = m.ccy || ccyOf(sym);
      if ((global.CFG && global.CFG.ccy) === 'USD' || !global.CFG) {
        if (m.mkt === 'US' || ccy === 'USD') return 1;
        if (m.mkt === 'EU' || ccy === 'EUR') return liveEurUsd();
        if (/JPY$/.test(sym) || ccy === 'JPY') {
          try {
            var b = typeof global.last === 'function' ? global.last('USDJPY') : null;
            if (b && b.c > 80) return 1 / b.c;
          } catch (e) {}
          return (global.CFG && global.CFG.rates && global.CFG.rates.JPY) || 0.0067;
        }
      }
      return prev.apply(this, arguments);
    };
    global.rateOf.__finGuard = true;
  }

  function patchSizePlan() {
    if (typeof global.sizePlan !== 'function' || global.sizePlan.__finGuard) return;
    var prev = global.sizePlan;
    global.sizePlan = function (m, price, a, eq, cash) {
      syncRates();
      var sym = m && m.s;
      if (sym && price > 0 && !inBand(sym, price)) {
        return { ok: false, reason: 'cena poza pasmem rynku (' + price + ')', qty: 0 };
      }
      var r = prev.apply(this, arguments);
      if (!r) return r;
      var er = expectedRate(sym);
      r.rate = er;
      if (r.qty > 0 && price > 0) {
        r.notional = r.qty * price * er;
        var lev = Math.max(1, +r.lev || 1);
        r.margin = r.notional / lev;
        if (cash > 0 && (r.margin + (r.feeIn || 0)) > cash) {
          r.ok = false; r.reason = 'margin+fee > cash'; r.qty = 0;
        }
        if (eq > 0 && r.margin > eq * 0.25) {
          var maxM = eq * 0.25;
          var maxQ = Math.floor((maxM * lev) / (price * er));
          if (maxQ < 1) { r.ok = false; r.reason = 'pozycja > 25% equity'; r.qty = 0; }
          else if (r.qty > maxQ) {
            r.qty = maxQ;
            r.notional = r.qty * price * er;
            r.margin = r.notional / lev;
          }
        }
      }
      return r;
    };
    global.sizePlan.__finGuard = true;
  }

  function patchOpenPnl() {
    if (typeof global.openPnl !== 'function' || global.openPnl.__finGuard) return;
    var prev = global.openPnl;
    global.openPnl = function (p) {
      if (p && p.sym) {
        var er = expectedRate(p.sym);
        if (!(p.rate > 0)) p.rate = er;
      }
      return prev.apply(this, arguments);
    };
    global.openPnl.__finGuard = true;
  }

  function patchOpenPos() {
    if (typeof global.openPos !== 'function' || global.openPos.__finGuard) return;
    var prev = global.openPos;
    global.openPos = function (g) {
      syncRates();
      if (g && g.sym && g.price > 0 && !inBand(g.sym, g.price)) {
        if (global.log) global.log('FINANCE BLOCK ' + g.sym + ': cena ' + g.price + ' poza pasmem', 'r');
        return;
      }
      var ST = global.ST;
      var cashBefore = ST ? +ST.cash : 0;
      var ret = prev.apply(this, arguments);
      try {
        if (ST && g && g.sym && ST.pos && ST.pos[g.sym]) {
          var p = ST.pos[g.sym];
          p.rate = expectedRate(g.sym);
          var lev = Math.max(1, +p.lev || 1);
          if (p.qty > 0 && p.entry > 0) p.margin = (p.qty * p.entry * p.rate) / lev;
          if (ST.cash < -0.01) {
            delete ST.pos[g.sym];
            ST.cash = cashBefore;
            if (global.log) global.log('FINANCE: cofnięto ' + g.sym + ' — cash < 0', 'r');
          }
        }
      } catch (e) {}
      return ret;
    };
    global.openPos.__finGuard = true;
  }

  function badge() {
    var el = document.getElementById('btx-finance-badge');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-finance-badge';
      el.style.cssText = 'position:fixed;top:40px;right:10px;z-index:9997;padding:6px 10px;border-radius:8px;font-size:10px;background:rgba(15,23,42,.92);border:1px solid rgba(52,211,153,.3);color:#a7f3d0;max-width:280px';
      document.body.appendChild(el);
    }
    var ST = global.ST || {};
    var n = ST.pos ? Object.keys(ST.pos).length : 0;
    el.innerHTML = '<b>Finance Guard</b> · konto USD · EURUSD ' + liveEurUsd().toFixed(4) +
      ' · poz. ' + n + ' · cash ' + (+ST.cash || 0).toFixed(2) + ' USD';
  }

  function install() {
    syncRates();
    forceSeeds();
    patchRateOf();
    patchSizePlan();
    patchOpenPnl();
    patchOpenPos();
    fixOpenPositions();
    badge();
  }

  function boot() {
    install();
    setInterval(install, 3000);
  }

  global.BTX_FINANCE = {
    liveEurUsd: liveEurUsd,
    expectedRate: expectedRate,
    inBand: inBand,
    SEEDS: SEEDS
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 400); });
  } else {
    setTimeout(boot, 400);
  }
})(typeof window !== 'undefined' ? window : globalThis);
