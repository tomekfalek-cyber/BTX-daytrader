/**
 * BTX DT-CONFIG — APEX daytrading (mały portfel USD).
 * risk 0.35%, TP 2R, max 2 poz., max 6/dzień, limit dnia 1.25%.
 */
(function (global) {
  'use strict';
  var VERSION = 'apex-2026-12-07';
  var LS_VER = 'BTX_DT_PROFILE_VERSION';
  var LS_OVR = 'BTX_DT_OVERRIDES';

  var PROFILE = {
    capital: 6800,
    pro: {
      riskPct: 0.35,
      maxPos: 2,
      maxDayTrades: 6,
      dailyLossPct: 1.25,
      maxConsecLoss: 3,
      scoreMin: 3,
      primeExtra: 0,
      minStrengthOpen: 3,
      minRvol: 0.35,
      minNetRR: 1.1,
      strictCore: false,
      requireTrend: false,
      allowShort: true,
      tpR: 2.0,
      beR: 1.0,
      partialR: 1.0,
      partialFrac: 0.5,
      coolBars: 1,
      minHoldBars: 4,
      timeStopBars: 24,
      stopMinAtr: 1.0,
      stopMaxAtr: 2.0,
      stopAtr: { US: [0.9, 1.5], EU: [0.9, 1.5], FX: [1.5, 2.5] },
      newsPadMin: 10,
      closeBufferMin: 15,
      flatBeforeCloseMin: 12,
      marketFilter: true,
      orBars: 6
    },
    newsWindows: [
      { label: 'US dane 14:30 PL', min: 13 * 60 + 30 },
      { label: 'US dane 16:00 PL', min: 15 * 60 }
    ],
    fxSession: {
      open: 7 * 60, close: 20 * 60,
      prime: [[7 * 60 + 30, 11 * 60], [14 * 60 + 30, 17 * 60 + 30]]
    },
    cfg: {
      risk: 0.35, maxPos: 2, maxTrades: 6, dailyLoss: 1.25, maxConsec: 3,
      minHold: 4, timeStop: 24, autoSec: 120, allowShort: true,
      fxLev: 30, slip: 0.004, ccy: 'USD',
      scan: { US: true, EU: true, PL: false, FX: true },
      rates: { USD: 1, JPY: 0.0067, EUR: 1.08 },
      fracStep: 0.01
    },
    fxFees: { comm: 0, conv: 0, spread: 0.012, slip: 0.004 },
    priority: ['SPY', 'QQQ', 'EURUSD', 'ANT', 'NVDA', 'AAPL', 'META', 'TSLA', 'GBPUSD', 'ASML', 'USDJPY', 'SAP', 'SIE.DE']
  };

  function merge(dst, src) { Object.keys(src || {}).forEach(function (k) { dst[k] = src[k]; }); return dst; }
  function overrides() {
    try { return JSON.parse(global.localStorage.getItem(LS_OVR) || 'null') || {}; } catch (e) { return {}; }
  }

  function applyTo(PRO, CFG, force) {
    var o = overrides();
    if (PRO) {
      merge(PRO, PROFILE.pro);
      PRO.newsWindows = PROFILE.newsWindows.slice();
      if (PRO.sessions) PRO.sessions.FX = merge({}, PROFILE.fxSession);
      merge(PRO, o.pro || {});
    }
    if (CFG) {
      var c = PROFILE.cfg;
      ['risk', 'maxPos', 'maxTrades', 'dailyLoss', 'maxConsec', 'minHold', 'timeStop', 'autoSec', 'allowShort', 'fxLev'].forEach(function (k) { CFG[k] = c[k]; });
      if (c.scan) CFG.scan = merge(CFG.scan || {}, c.scan);
      if (c.rates) CFG.rates = merge(CFG.rates || {}, c.rates);
      if (c.slip != null) CFG.slip = c.slip;
      if (c.ccy) CFG.ccy = c.ccy;
      if (c.fracStep != null) CFG.fracStep = c.fracStep;
      merge(CFG, o.cfg || {});
    }
    return true;
  }

  function apply(force) {
    try {
      if (global.PRO || global.CFG) applyTo(global.PRO, global.CFG, force);
    } catch (e) {}
  }

  function migrate() {
    var ls = global.localStorage;
    if (!ls) return false;
    try {
      if (ls.getItem(LS_VER) === VERSION) return false;
    } catch (e) { return false; }
    apply(true);
    try {
      if (typeof global.log === 'function') global.log('APEX ' + VERSION + ': ' + PROFILE.capital + ' USD · risk 0.35% · TP 2R · max 6/dzień · minHold 4', 'g');
    } catch (e3) {}
    try { ls.setItem(LS_VER, VERSION); } catch (e4) {}
    return true;
  }

  global.BTX_DT = { VERSION: VERSION, PROFILE: PROFILE, applyTo: applyTo, apply: apply, migrate: migrate, priority: PROFILE.priority };
  try { migrate(); apply(true); } catch (e) {}
  setInterval(function () { try { apply(false); } catch (e) {} }, 15000);
})(typeof window !== 'undefined' ? window : globalThis);
