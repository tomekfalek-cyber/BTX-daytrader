(function (global) {
  'use strict';
  if (global.__BTX_EXECQ__) return;
  global.__BTX_EXECQ__ = true;
  var KEY = 'BTX_EXEC_QUALITY';
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (e) { return []; } }
  function save(a) { try { localStorage.setItem(KEY, JSON.stringify(a.slice(-200))); } catch (e) {} }
  function noteFill(sym, fillPx, planPx) {
    planPx = planPx || (global.BTX_LAST_PLAN && global.BTX_LAST_PLAN.entry) || null;
    if (planPx == null || fillPx == null || !planPx) return null;
    var slipBps = ((fillPx - planPx) / planPx) * 10000;
    var side = (global.BTX_LAST_PLAN && global.BTX_LAST_PLAN.side) || '';
    var row = { t: Date.now(), sym: sym, side: side, plan: planPx, fill: fillPx, slipBps: +slipBps.toFixed(2) };
    var a = load(); a.push(row); save(a);
    if (global.log) global.log('EXEC slip ' + sym + ' ' + row.slipBps + ' bps', 'i');
    return row;
  }
  function avgSlipBps() {
    var a = load();
    if (!a.length) return null;
    return a.reduce(function (s, r) { return s + (r.slipBps || 0); }, 0) / a.length;
  }
  function panel() {
    var desk = document.getElementById('pane-desk') || document.body;
    if (!desk) return;
    var el = document.getElementById('btx-execq-panel');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-execq-panel';
      el.style.cssText = 'margin:6px 0;padding:8px 10px;border-radius:8px;border:1px solid #365314;background:#14532d;color:#dcfce7;font-size:11px';
      desk.appendChild(el);
    }
    var avg = avgSlipBps();
    var n = load().length;
    el.textContent = n
      ? ('EGZEKUCJA XTB: n=' + n + ' · sredni poslizg ' + avg.toFixed(1) + ' bps · BTX_EXEC.noteFill(sym, fillPx)')
      : 'EGZEKUCJA XTB: brak filli — po transakcji: BTX_EXEC.noteFill("NVDA", cenaFill)';
  }
  global.BTX_EXEC = { noteFill: noteFill, load: load, avgSlipBps: avgSlipBps };
  function boot() { panel(); setInterval(panel, 15000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 5000); });
  else setTimeout(boot, 5000);
})(typeof window !== 'undefined' ? window : globalThis);
