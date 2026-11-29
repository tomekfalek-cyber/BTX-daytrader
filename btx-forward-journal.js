/**
 * 3) Dziennik forward paper (4–8 tygodni): każda transakcja paper + czy skopiowana na XTB.
 * localStorage BTX_FORWARD_JOURNAL
 */
(function (global) {
  'use strict';
  if (global.__BTX_FWD_J__) return;
  global.__BTX_FWD_J__ = true;
  var KEY = 'BTX_FORWARD_JOURNAL';
  var START_KEY = 'BTX_FORWARD_START';

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (e) { return []; }
  }
  function save(a) {
    try { localStorage.setItem(KEY, JSON.stringify(a.slice(-500))); } catch (e) {}
  }
  function ensureStart() {
    try {
      if (!localStorage.getItem(START_KEY)) localStorage.setItem(START_KEY, new Date().toISOString());
    } catch (e) {}
  }
  function weeksRunning() {
    try {
      var s = localStorage.getItem(START_KEY);
      if (!s) return 0;
      return (Date.now() - Date.parse(s)) / (7 * 864e5);
    } catch (e) { return 0; }
  }

  function recordClose(pos, exitPx, why, netR) {
    ensureStart();
    var row = {
      t: Date.now(),
      sym: pos.sym || pos.s,
      side: pos.side,
      entry: pos.entry,
      exit: exitPx,
      why: why || '',
      netR: netR != null ? netR : null,
      setup: pos.setup || pos.why || '',
      copiedToXtb: !!pos.copiedToXtb,
      note: ''
    };
    var a = load();
    a.push(row);
    save(a);
    return row;
  }

  function patchClose() {
    if (typeof global.closePos !== 'function' || global.closePos.__fwd) return;
    var prev = global.closePos;
    global.closePos = function (sym, why, px) {
      var ST = global.ST, pos = ST && ST.pos && ST.pos[sym];
      var ret = prev.apply(global, arguments);
      if (pos) {
        try {
          var dir = pos.side === 'LONG' ? 1 : -1;
          var exitPx = px != null ? px : (pos.cp || pos.entry);
          var sd = pos.sd || pos.atr || (pos.entry * 0.01);
          var netR = sd > 0 ? dir * (exitPx - pos.entry) / sd : null;
          recordClose(Object.assign({ sym: sym }, pos), exitPx, why, netR);
        } catch (e) {}
      }
      return ret;
    };
    global.closePos.__fwd = true;
  }

  function summary() {
    var a = load();
    var n = a.length, wins = a.filter(function (x) { return (x.netR || 0) > 0; }).length;
    var sum = a.reduce(function (s, x) { return s + (x.netR || 0); }, 0);
    var xtb = a.filter(function (x) { return x.copiedToXtb; }).length;
    return { n: n, wins: wins, winrate: n ? wins / n : 0, sumaR: sum, xtbCopied: xtb, weeks: weeksRunning() };
  }

  function panel() {
    var desk = document.getElementById('pane-desk');
    if (!desk) return;
    var el = document.getElementById('btx-fwd-panel');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-fwd-panel';
      el.style.cssText = 'margin:8px 0;padding:10px 12px;border-radius:10px;border:1px solid #065f46;background:#022c22;color:#a7f3d0;font-size:12px;line-height:1.45';
      desk.appendChild(el);
    }
    ensureStart();
    var s = summary();
    var target = 4;
    var msg = s.weeks < target
      ? ('Forward paper: tydzień ' + s.weeks.toFixed(1) + ' / cel min. 4–8. Nie zwiększaj size na XTB przed końcem testu.')
      : ('Forward ≥4 tyg.: oceń wynik zanim podniesiesz ryzyko na XTB.');
    el.textContent = 'DZIENNIK FORWARD · n=' + s.n + ' · WR=' + (s.winrate * 100).toFixed(0) + '% · suma R=' + s.sumaR.toFixed(2) +
      ' · skopiowane XTB=' + s.xtbCopied + ' · ' + msg;
  }

  global.BTX_FORWARD = { load: load, recordClose: recordClose, summary: summary, panel: panel };

  function boot() {
    patchClose();
    panel();
    setInterval(function () { patchClose(); panel(); }, 10000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 3600); });
  else setTimeout(boot, 3600);
})(typeof window !== 'undefined' ? window : globalThis);
