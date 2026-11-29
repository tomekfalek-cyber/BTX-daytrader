(function (global) {
  'use strict';
  if (global.__BTX_COPY_J__) return;
  global.__BTX_COPY_J__ = true;
  var KEY = 'BTX_COPY_JOURNAL';
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '[]') || []; } catch (e) { return []; } }
  function save(a) { try { localStorage.setItem(KEY, JSON.stringify(a.slice(-300))); } catch (e) {} }
  function record(plan, executed) {
    var row = { t: Date.now(), sym: plan.sym || plan.symbol || '', side: plan.side || '', entry: plan.entry || plan.price || null, sl: plan.sl || null, tp: plan.tp || null, size: plan.size || plan.qty || null, lev: plan.lev || null, why: plan.why || '', xtb: plan.xtb || '', executed: !!executed };
    var a = load(); a.push(row); save(a); return row;
  }
  function markPlan(plan) {
    global.BTX_LAST_PLAN = plan || {};
    try {
      var el = document.getElementById('btx-copy-journal-hint');
      if (!el) {
        var desk = document.getElementById('pane-desk') || document.body;
        el = document.createElement('div');
        el.id = 'btx-copy-journal-hint';
        el.style.cssText = 'margin:6px 0;padding:8px 10px;border-radius:8px;border:1px solid #1e3a5f;background:#0c1929;color:#93c5fd;font-size:11px';
        desk.appendChild(el);
      }
      var p = plan || {};
      var xtb = p.xtb || (global.BTX_SYMBOLS && global.BTX_SYMBOLS.mapXtb && global.BTX_SYMBOLS.mapXtb(p.sym)) || p.sym || '';
      el.textContent = 'PLAN XTB 1:1 → ' + xtb + ' | ' + (p.side || '') + ' | size=' + (p.size || p.qty || '?') + ' | SL=' + (p.sl || '?') + ' | TP=' + (p.tp || '?') + ' | BTX_COPY.record(plan,true) po XTB';
    } catch (e) {}
  }
  function bindCopyButtons() {
    document.querySelectorAll('[data-xtb-copy], .xtb-copy, #btn-copy-xtb, button.copy-plan').forEach(function (btn) {
      if (btn.__copyJ) return;
      btn.__copyJ = true;
      btn.addEventListener('click', function () {
        var plan = global.BTX_LAST_PLAN || global.LAST_XTB_PLAN || {};
        var ok = true;
        try { ok = confirm('Dziennik XTB 1:1? ' + (plan.sym || '') + ' ' + (plan.side || '')); } catch (e) {}
        record(plan, ok);
      });
    });
  }
  global.BTX_COPY = { load: load, record: record, markPlan: markPlan };
  function boot() { bindCopyButtons(); setInterval(bindCopyButtons, 5000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 2500); });
  else setTimeout(boot, 2500);
})(typeof window !== 'undefined' ? window : globalThis);
