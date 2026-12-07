/**
 * BTX DayTrader Boost v1.1 — handlowe udoskonalenie daytrade.
 * Fazy sesji, jakość wejść, risk ladder, EOD flat, BE@1R.
 */
(function (global) {
  'use strict';
  if (global.__BTX_DT_BOOST_V1_1__) return;
  global.__BTX_DT_BOOST_V1_1__ = true;
  global.__BTX_DT_BOOST_V1__ = true;

  var CFG_DT = {
    minStrengthAuto: 3,
    minStrengthPlan: 2,
    maxPos: 2,
    maxDayTrades: 6,
    dailyLossPct: 1.25,
    maxConsecLoss: 3,
    riskPctBase: 0.35,
    riskAfter1Loss: 0.28,
    riskAfter2Loss: 0.20,
    coolBarsAfterStop: 3,
    eodFlatMin: 16 * 60 + 45,
    usEodFlatMin: 21 * 60 + 45,
    lunchStart: 12 * 60 + 15,
    lunchEnd: 13 * 60 + 45,
    openDriveMin: 30,
    minRvol: 0.55,
    maxChaseAtr: 1.35,
    minHoldBars: 4,
    timeStopBars: 24
  };

  function log(msg, c) {
    try { if (global.log) global.log(msg, c || 'i'); } catch (e) {}
  }

  function warsaw() {
    var fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Warsaw',
      hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short'
    });
    var map = {};
    fmt.formatToParts(new Date()).forEach(function (p) { map[p.type] = p.value; });
    var min = parseInt(map.hour, 10) * 60 + parseInt(map.minute, 10);
    var wd = map.weekday || '';
    return { min: min, weekend: /Sat|Sun/i.test(wd), wd: wd };
  }

  function mktOf(sym) {
    var list = global.SYMBOLS || [];
    for (var i = 0; i < list.length; i++) if (list[i].s === sym) return list[i].mkt || 'US';
    if (/ASML|SAP|SIE/.test(sym || '')) return 'EU';
    if (/EURUSD|GBPUSD|USDJPY|XAU|AUD/.test(sym || '')) return 'FX';
    if (/SPY|QQQ|IWM/.test(sym || '')) return 'US';
    return 'US';
  }

  function sessionPhase() {
    var w = warsaw();
    if (w.weekend) return { phase: 'CLOSED', allow: {}, label: 'weekend' };
    var m = w.min;
    var allow = { EU: false, US: false, FX: false };
    if (m >= 7 * 60 && m < 21 * 60 + 30) allow.FX = true;
    if (m >= 9 * 60 && m < 17 * 60 + 30) allow.EU = true;
    if (m >= 15 * 60 + 30 && m < 22 * 60) allow.US = true;
    var phase = 'OFF';
    if (m >= 9 * 60 && m < 9 * 60 + 45) phase = 'EU_OPEN';
    else if (m >= 9 * 60 + 45 && m < CFG_DT.lunchStart) phase = 'EU_MID';
    else if (m >= CFG_DT.lunchStart && m < CFG_DT.lunchEnd) phase = 'LUNCH';
    else if (m >= CFG_DT.lunchEnd && m < 15 * 60 + 30) phase = 'EU_AFTER';
    else if (m >= 15 * 60 + 30 && m < 17 * 60) phase = 'OVERLAP';
    else if (m >= 17 * 60 && m < 20 * 60) phase = 'US_POWER';
    else if (m >= 20 * 60 && m < 22 * 60) phase = 'US_LATE';
    else if (m >= 7 * 60 && m < 9 * 60) phase = 'FX_ASIA_LON';
    else phase = 'OFF';
    return { phase: phase, allow: allow, min: m, label: phase };
  }

  function barsOf(sym) {
    try {
      if (global.ST && global.ST.series && global.ST.series[sym]) return global.ST.series[sym];
    } catch (e) {}
    return null;
  }

  function atrOf(sym, n) {
    var a = barsOf(sym);
    n = n || 14;
    if (!a || a.length < n + 1) return null;
    var s = 0;
    for (var i = a.length - n; i < a.length; i++) {
      var x = a[i], pc = a[i - 1].c;
      s += Math.max(x.h - x.l, Math.abs(x.h - pc), Math.abs(x.l - pc));
    }
    return s / n;
  }

  function rvolOf(sym) {
    var a = barsOf(sym);
    if (!a || a.length < 20) return 1;
    var sum = 0, n = 0;
    for (var i = a.length - 20; i < a.length - 1; i++) {
      sum += a[i].v || 1; n++;
    }
    var avg = n ? sum / n : 1;
    var last = a[a.length - 1].v || 1;
    return avg > 0 ? last / avg : 1;
  }

  function regimeOf(sym) {
    var a = barsOf(sym);
    if (!a || a.length < 16) return 'NA';
    var slice = a.slice(-16);
    var ch = (slice[slice.length - 1].c - slice[0].c) / (slice[0].c || 1);
    if (ch > 0.002) return 'UP';
    if (ch < -0.002) return 'DOWN';
    return 'CHOP';
  }

  function chaseDist(sym) {
    var a = barsOf(sym);
    if (!a || a.length < 6) return 0;
    var slice = a.slice(-6);
    var avg = 0;
    for (var i = 0; i < slice.length - 1; i++) avg += slice[i].c;
    avg /= (slice.length - 1);
    var last = slice[slice.length - 1].c;
    var atr = atrOf(sym, 14) || (last * 0.004);
    return Math.abs(last - avg) / (atr || 1);
  }

  function consecLoss() {
    var ST = global.ST || {};
    var closed = ST.closed || ST.trades || ST.journal || [];
    if (!closed || !closed.length) return ST.consecLoss || 0;
    var n = 0;
    for (var i = closed.length - 1; i >= 0 && i >= closed.length - 8; i--) {
      var t = closed[i];
      var pnl = t.pnl != null ? t.pnl : t.pl;
      if (pnl == null) break;
      if (pnl < 0) n++;
      else break;
    }
    return Math.max(n, ST.consecLoss || 0);
  }

  function dayPnlPct() {
    var ST = global.ST || {};
    var start = ST.dayStartEq || ST.startEquity || (global.CFG && global.CFG.capital) || 6800;
    var eq = ST.equity != null ? ST.equity : start;
    return start > 0 ? ((eq - start) / start) * 100 : 0;
  }

  function riskMult() {
    var cl = consecLoss();
    if (cl >= 2) return CFG_DT.riskAfter2Loss / CFG_DT.riskPctBase;
    if (cl >= 1) return CFG_DT.riskAfter1Loss / CFG_DT.riskPctBase;
    return 1;
  }

  function alignCanon() {
    try {
      var CFG = global.CFG || (global.CFG = {});
      CFG.minHold = CFG_DT.minHoldBars;
      CFG.timeStop = CFG_DT.timeStopBars;
      CFG.maxPos = CFG_DT.maxPos;
      CFG.maxTrades = CFG_DT.maxDayTrades;
      CFG.dailyLoss = CFG_DT.dailyLossPct;
      CFG.maxConsec = CFG_DT.maxConsecLoss;
      CFG.risk = CFG_DT.riskPctBase * riskMult();
      if (global.PRO) {
        global.PRO.minHoldBars = CFG_DT.minHoldBars;
        global.PRO.timeStopBars = CFG_DT.timeStopBars;
        global.PRO.minStrengthOpen = CFG_DT.minStrengthAuto;
        global.PRO.riskPct = CFG.risk;
        global.PRO.maxPos = CFG_DT.maxPos;
        global.PRO.maxDayTrades = CFG_DT.maxDayTrades;
        global.PRO.dailyLossPct = CFG_DT.dailyLossPct;
        global.PRO.beR = global.PRO.beR != null ? global.PRO.beR : 1.0;
        global.PRO.partialR = global.PRO.partialR != null ? global.PRO.partialR : 1.0;
        global.PRO.tpR = global.PRO.tpR != null ? global.PRO.tpR : 2.0;
      }
    } catch (e) {}
  }

  function manageOpenPositions() {
    var ST = global.ST || {};
    var pos = ST.pos || {};
    Object.keys(pos).forEach(function (sym) {
      var p = pos[sym];
      if (!p || p.be) return;
      var px = p.entry;
      try {
        if (global.BTX_LIVE_TRUTH && BTX_LIVE_TRUTH.get) {
          var q = BTX_LIVE_TRUTH.get(sym);
          if (q && q.px) px = q.px;
        } else if (typeof global.last === 'function') {
          var b = global.last(sym);
          if (b && b.c) px = b.c;
        }
      } catch (e) {}
      var risk = p.risk0 || Math.abs((p.entry || 0) - (p.stop || 0)) || 0;
      if (!(risk > 0)) return;
      var fav = p.side === 'LONG' ? (px - p.entry) : (p.entry - px);
      if (fav >= risk * 1.0) {
        p.stop = p.entry;
        p.be = true;
        log('DT BE: ' + sym + ' SL→entry', 'g');
      }
    });
  }

  function marketAllowed(sym) {
    var ph = sessionPhase();
    var mkt = mktOf(sym);
    if (ph.weekend) return { ok: false, why: 'weekend' };
    if (!ph.allow[mkt] && mkt !== 'FX') return { ok: false, why: 'poza sesją ' + mkt };
    if (mkt === 'FX' && !ph.allow.FX) return { ok: false, why: 'FX poza oknem' };
    if (ph.phase === 'LUNCH' && mkt === 'EU') return { ok: false, why: 'lunch EU — brak nowych' };
    if (mkt === 'EU' && ph.min >= CFG_DT.eodFlatMin) return { ok: false, why: 'EOD EU — flat/manage' };
    if (mkt === 'US' && ph.min >= CFG_DT.usEodFlatMin) return { ok: false, why: 'EOD US — flat/manage' };
    return { ok: true, phase: ph.phase };
  }

  function qualityGate(g) {
    if (!g || !g.sym) return { ok: false, why: 'brak sygnału' };
    if (g.side !== 'LONG' && g.side !== 'SHORT') return { ok: false, why: 'brak kierunku' };
    if (g.stickyOnly) return { ok: false, why: 'sticky (tylko plan XTB)' };
    var ma = marketAllowed(g.sym);
    if (!ma.ok) return ma;
    var str = g.strength || 0;
    if (str < CFG_DT.minStrengthAuto) return { ok: false, why: 'siła ' + str + ' < ' + CFG_DT.minStrengthAuto };
    var reg = regimeOf(g.sym);
    if (reg === 'CHOP' && str < 4) return { ok: false, why: 'chop — za słaby setup' };
    if (reg === 'UP' && g.side === 'SHORT' && str < 4) return { ok: false, why: 'SHORT vs reżim UP' };
    if (reg === 'DOWN' && g.side === 'LONG' && str < 4) return { ok: false, why: 'LONG vs reżim DOWN' };
    var rv = rvolOf(g.sym);
    if (rv < CFG_DT.minRvol && mktOf(g.sym) !== 'FX') {
      return { ok: false, why: 'RVOL ' + rv.toFixed(2) + ' < ' + CFG_DT.minRvol };
    }
    var ch = chaseDist(g.sym);
    if (ch > CFG_DT.maxChaseAtr) return { ok: false, why: 'chase ' + ch.toFixed(2) + ' ATR — spóźniony' };
    var ph = sessionPhase();
    var dp = dayPnlPct();
    if (dp <= -CFG_DT.dailyLossPct) return { ok: false, why: 'limit dnia ' + dp.toFixed(2) + '%' };
    if (consecLoss() >= CFG_DT.maxConsecLoss) return { ok: false, why: 'max strat z rzędu' };
    var ST = global.ST || {};
    if ((ST.dayTrades || 0) >= CFG_DT.maxDayTrades) return { ok: false, why: 'max tradeów/dzień' };
    return { ok: true, reg: reg, rvol: rv, phase: ph.phase };
  }

  function scoreBoost(g) {
    var q = (g.strength || 0) * 20;
    var mkt = mktOf(g.sym);
    var ph = sessionPhase();
    if (ph.phase.indexOf('EU') === 0 && mkt === 'EU') q += 15;
    if (ph.phase === 'OVERLAP' && (mkt === 'EU' || mkt === 'FX')) q += 12;
    if ((ph.phase === 'US_POWER' || ph.phase === 'US_LATE') && mkt === 'US') q += 15;
    if (mkt === 'FX' && (ph.phase === 'FX_ASIA_LON' || ph.phase === 'OVERLAP')) q += 10;
    var reg = regimeOf(g.sym);
    if (reg === 'UP' && g.side === 'LONG') q += 12;
    if (reg === 'DOWN' && g.side === 'SHORT') q += 12;
    if (reg === 'CHOP') q -= 10;
    if (g.htf === 'UP' && g.side === 'LONG') q += 8;
    if (g.htf === 'DN' && g.side === 'SHORT') q += 8;
    var rv = rvolOf(g.sym);
    if (rv >= 1.2) q += 8;
    if (rv < 0.5) q -= 8;
    q -= Math.min(20, chaseDist(g.sym) * 8);
    return q;
  }

  function patchEntry() {
    if (!global.BTX_ENTRY) return;
    var E = global.BTX_ENTRY;
    if (typeof E.skipReason === 'function' && !E.skipReason.__dtBoost) {
      var prevSkip = E.skipReason;
      E.skipReason = function (g) {
        var base = prevSkip.apply(this, arguments);
        if (base) return base;
        var q = qualityGate(g);
        if (!q.ok) return q.why;
        return '';
      };
      E.skipReason.__dtBoost = true;
    }
    if (typeof E.rankTop === 'function' && !E.rankTop.__dtBoost) {
      var prevRank = E.rankTop;
      E.rankTop = function () {
        var list = prevRank.apply(this, arguments) || [];
        return list.map(function (g) { return { g: g, q: scoreBoost(g) }; })
          .sort(function (a, b) { return b.q - a.q; })
          .map(function (x) { return x.g; });
      };
      E.rankTop.__dtBoost = true;
    }
  }

  function patchOpen() {
    if (typeof global.openPos !== 'function' || global.openPos.__dtBoost) return;
    var prev = global.openPos;
    global.openPos = function (g) {
      alignCanon();
      if (g && g.sym) {
        var q = qualityGate(g);
        if (!q.ok) {
          log('DT BOOST SKIP ' + g.sym + ' — ' + q.why, 'i');
          return null;
        }
        try {
          if (global.CFG) global.CFG.risk = CFG_DT.riskPctBase * riskMult();
        } catch (e) {}
      }
      return prev.apply(this, arguments);
    };
    global.openPos.__dtBoost = true;
  }

  function eodFlatTick() {
    var ST = global.ST || {};
    var pos = ST.pos || {};
    var keys = Object.keys(pos);
    if (!keys.length) return;
    var ph = sessionPhase();
    keys.forEach(function (sym) {
      var mkt = mktOf(sym);
      var force = false;
      if (mkt === 'EU' && ph.min >= CFG_DT.eodFlatMin) force = true;
      if (mkt === 'US' && ph.min >= CFG_DT.usEodFlatMin) force = true;
      if (!force) return;
      try {
        if (typeof global.closePos === 'function') {
          var px = pos[sym].entry;
          try {
            if (global.BTX_LIVE_TRUTH && BTX_LIVE_TRUTH.get) {
              var qq = BTX_LIVE_TRUTH.get(sym);
              if (qq && qq.px) px = qq.px;
            }
          } catch (e0) {}
          global.closePos(sym, 'EOD-flat', px);
          log('EOD FLAT ' + sym + ' @ ' + px, 'i');
        }
      } catch (e) {}
    });
  }

  function paintBadge() {
    try {
      var el = document.getElementById('btx-dt-boost-badge');
      if (!el) {
        el = document.createElement('div');
        el.id = 'btx-dt-boost-badge';
        el.style.cssText = 'position:fixed;top:48px;left:50%;transform:translateX(-50%);z-index:9970;padding:4px 12px;border-radius:8px;font-size:11px;background:rgba(15,23,42,.92);border:1px solid rgba(56,189,248,.45);color:#7dd3fc;pointer-events:none';
        document.body.appendChild(el);
      }
      var ph = sessionPhase();
      var cl = consecLoss();
      var rm = riskMult();
      el.textContent = 'DT ' + ph.phase +
        ' · risk ' + (CFG_DT.riskPctBase * rm).toFixed(2) + '%' +
        (cl ? ' · strat z rzędu ' + cl : '') +
        ' · hold' + CFG_DT.minHoldBars + '/TS' + CFG_DT.timeStopBars;
    } catch (e) {}
  }

  function tick() {
    alignCanon();
    patchEntry();
    patchOpen();
    eodFlatTick();
    manageOpenPositions();
    paintBadge();
  }

  global.BTX_DT_BOOST = {
    CFG: CFG_DT,
    phase: sessionPhase,
    quality: qualityGate,
    score: scoreBoost,
    riskMult: riskMult,
    align: alignCanon
  };

  setInterval(tick, 3000);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(tick, 900); });
  } else {
    setTimeout(tick, 900);
  }
})(typeof window !== 'undefined' ? window : globalThis);
