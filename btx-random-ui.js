(function (global) {
  'use strict';
  if (global.__BTX_RAND_UI__) return;
  global.__BTX_RAND_UI__ = true;
  function panel() {
    var desk = document.getElementById('pane-desk') || document.body;
    if (!desk) return;
    var el = document.getElementById('btx-random-panel');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-random-panel';
      el.style.cssText = 'margin:6px 0;padding:8px 10px;border-radius:8px;border:1px solid #312e81;background:#1e1b4b;color:#c7d2fe;font-size:11px';
      desk.appendChild(el);
    }
    var p = null;
    try { p = localStorage.getItem('BTX_RANDOM_PCT'); } catch (e) {}
    if (p == null || p === '') {
      el.textContent = 'vs RANDOM: brak — po validate: localStorage.setItem("BTX_RANDOM_PCT","xx.x") (cel >=90).';
    } else {
      var v = +p;
      el.textContent = 'vs RANDOM: percentyl ' + v + (v >= 90 ? ' OK bije losowe' : ' nie bije progu 90') + ' · CLI: node backtest.mjs --validate';
    }
  }
  function boot() { panel(); setInterval(panel, 12000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 4200); });
  else setTimeout(boot, 4200);
})(typeof window !== 'undefined' ? window : globalThis);
