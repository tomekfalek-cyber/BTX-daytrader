(function (global) {
  'use strict';
  if (global.__BTX_GONOGO__) return;
  global.__BTX_GONOGO__ = true;
  var KEY_RAND = 'BTX_RANDOM_PCT', KEY_STREAK = 'BTX_STREAK_PAUSE_UNTIL';
  function oosOk() {
    try {
      if (!global.BTX_OOS || !global.BTX_OOS.load) return { ok: null, detail: 'brak OOS (validate)' };
      var m = global.BTX_OOS.load(), keys = Object.keys(m);
      if (!keys.length) return { ok: null, detail: 'brak OOS (validate)' };
      var on = keys.filter(function (k) { return m[k].allowed; });
      if (!on.length) return { ok: false, detail: 'wszystkie setupy OOS OFF' };
      return { ok: true, detail: 'OOS ON ' + on.length + '/' + keys.length };
    } catch (e) { return { ok: null, detail: 'OOS blad' }; }
  }
  function forwardOk() {
    try {
      if (!global.BTX_FORWARD || !global.BTX_FORWARD.summary) return { ok: null, detail: 'brak forward' };
      var s = global.BTX_FORWARD.summary();
      if (s.weeks < 4) return { ok: false, detail: 'forward ' + s.weeks.toFixed(1) + ' tyg. < 4' };
      if (s.n < 20) return { ok: false, detail: 'forward n=' + s.n + ' < 20' };
      if (s.sumaR <= 0) return { ok: false, detail: 'forward suma R <= 0' };
      return { ok: true, detail: 'forward OK R=' + s.sumaR.toFixed(2) };
    } catch (e) { return { ok: null, detail: 'forward blad' }; }
  }
  function riskOk() {
    var r = (global.CFG && global.CFG.risk) || (global.BTX_CANON && global.BTX_CANON.riskPct) || 0.35;
    if (r > 1.0) return { ok: false, detail: 'risk ' + r + '% > 1%' };
    return { ok: true, detail: 'risk ' + r + '% OK' };
  }
  function streakOk() {
    try {
      var until = +localStorage.getItem(KEY_STREAK) || 0;
      if (until > Date.now()) return { ok: false, detail: 'pauza serii do ' + new Date(until).toLocaleString('pl-PL') };
    } catch (e) {}
    return { ok: true, detail: 'brak pauzy serii' };
  }
  function randomOk() {
    try {
      var p = localStorage.getItem(KEY_RAND);
      if (p == null || p === '') return { ok: null, detail: 'RANDOM: BTX_RANDOM_PCT' };
      p = +p;
      if (p < 90) return { ok: false, detail: 'RANDOM ' + p + ' < 90' };
      return { ok: true, detail: 'RANDOM ' + p };
    } catch (e) { return { ok: null, detail: 'RANDOM n/a' }; }
  }
  function decide() {
    var parts = [oosOk(), forwardOk(), riskOk(), streakOk(), randomOk()];
    var hardFail = parts.some(function (x) { return x.ok === false; });
    var unknown = parts.some(function (x) { return x.ok === null; });
    return { status: hardFail ? 'NO-GO' : (unknown ? 'PAPER-ONLY' : 'GO'), parts: parts };
  }
  function panel() {
    var desk = document.getElementById('pane-desk') || document.body;
    if (!desk) return;
    var el = document.getElementById('btx-gonogo-panel');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-gonogo-panel';
      el.style.cssText = 'margin:8px 0;padding:12px 14px;border-radius:12px;font-size:12px;line-height:1.45;font-weight:600';
      desk.insertBefore(el, desk.firstChild);
    }
    var d = decide();
    el.style.background = d.status === 'GO' ? '#022c22' : (d.status === 'NO-GO' ? '#450a0a' : '#1c1917');
    el.style.border = '1px solid ' + (d.status === 'GO' ? '#065f46' : (d.status === 'NO-GO' ? '#7f1d1d' : '#854d0e'));
    el.style.color = d.status === 'GO' ? '#a7f3d0' : (d.status === 'NO-GO' ? '#fecaca' : '#fde68a');
    el.textContent = 'SIZE DECISION: ' + d.status + ' — wiekszy size XTB tylko przy GO. ' +
      d.parts.map(function (p) { return (p.ok === true ? 'OK' : (p.ok === false ? 'X' : '?')) + ' ' + p.detail; }).join(' · ');
    global.BTX_GONOGO = d;
  }
  function boot() { panel(); setInterval(panel, 8000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 4000); });
  else setTimeout(boot, 4000);
})(typeof window !== 'undefined' ? window : globalThis);
