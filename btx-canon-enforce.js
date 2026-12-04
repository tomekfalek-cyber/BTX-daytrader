/**
 * BTX CANON enforce — ujednolica parametry runtime + backtest do BTX_CANON.
 * timeStopBars=24, atrSlMult=1.2, minHoldBars=4 (nie 8 / 36 / 1.5).
 */
(function (global) {
  'use strict';
  if (global.__BTX_CANON_ENFORCE__) return;
  global.__BTX_CANON_ENFORCE__ = true;

  var MASTER = {
    riskPct: 0.35,
    maxPos: 2,
    maxDayTrades: 6,
    dailyLossPct: 1.25,
    maxConsecLoss: 3,
    minStrengthOpen: 3,
    coolBars: 1,
    minHoldBars: 4,
    minHoldMin: 6,
    timeStopBars: 24,
    tpR: 2.0,
    beR: 1.0,
    partialR: 1.0,
    partialFrac: 0.5,
    atrSlMult: 1.2,
    minNetRR: 1.05,
    requireTrend: false,
    allowShort: true,
    closeBufferMin: 15,
    flatBeforeCloseMin: 12,
    autoSec: 180,
    fxLev: 10,
    eqLev: 1,
    version: 'CANON-2026-12'
  };

  function applyTo(obj) {
    if (!obj || typeof obj !== 'object') return;
    Object.keys(MASTER).forEach(function (k) {
      obj[k] = MASTER[k];
    });
  }

  function enforce() {
    global.BTX_CANON = MASTER;

    global.CFG = global.CFG || {};
    var C = global.CFG;
    C.risk = MASTER.riskPct;
    C.maxPos = MASTER.maxPos;
    C.maxTrades = MASTER.maxDayTrades;
    C.dailyLoss = MASTER.dailyLossPct;
    C.maxConsec = MASTER.maxConsecLoss;
    C.minHold = MASTER.minHoldBars;
    C.minHoldMin = MASTER.minHoldMin;
    C.timeStop = MASTER.timeStopBars;
    C.autoSec = C.autoSec || MASTER.autoSec;
    C.fxLev = C.fxLev || MASTER.fxLev;
    C.eqLev = C.eqLev != null ? C.eqLev : MASTER.eqLev;
    C.allowShort = MASTER.allowShort;
    C.atrSlMult = MASTER.atrSlMult;
    C.tpR = MASTER.tpR;
    C.beR = MASTER.beR;

    try {
      if (global.BTX_KERNEL && global.BTX_KERNEL.CANON) applyTo(global.BTX_KERNEL.CANON);
      if (global.BTX_KERNEL && global.BTX_KERNEL.params) applyTo(global.BTX_KERNEL.params);
    } catch (e) {}

    try {
      if (global.BTX_STRATEGY_PRO) applyTo(global.BTX_STRATEGY_PRO);
    } catch (e2) {}

    try {
      if (global.BTX_ENTRY && global.BTX_ENTRY.params) applyTo(global.BTX_ENTRY.params);
    } catch (e3) {}

    try {
      if (global.BTX_BT && global.BTX_BT.defaults) applyTo(global.BTX_BT.defaults);
      if (global.BTX_BACKTEST && global.BTX_BACKTEST.P) applyTo(global.BTX_BACKTEST.P);
      if (typeof global.getBacktestParams === 'function' && !global.getBacktestParams.__canon) {
        var prev = global.getBacktestParams;
        global.getBacktestParams = function () {
          var p = prev.apply(this, arguments) || {};
          applyTo(p);
          return p;
        };
        global.getBacktestParams.__canon = true;
      }
    } catch (e4) {}

    try {
      var el = document.getElementById('btx-canon-badge');
      if (!el) {
        el = document.createElement('div');
        el.id = 'btx-canon-badge';
        el.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:9970;padding:4px 10px;border-radius:8px;font-size:10px;background:rgba(15,23,42,.9);border:1px solid rgba(96,165,250,.35);color:#93c5fd;opacity:.92;pointer-events:none';
        document.body.appendChild(el);
      }
      el.textContent = 'CANON ' + MASTER.version + ' · TS ' + MASTER.timeStopBars + '×5m · SL ' + MASTER.atrSlMult + '×ATR · hold≥' + MASTER.minHoldBars;
    } catch (e5) {}
  }

  global.BTX_CANON_ENFORCE = { apply: enforce, MASTER: MASTER };
  enforce();
  setInterval(enforce, 12000);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(enforce, 500); });
  }
})(typeof window !== 'undefined' ? window : globalThis);
