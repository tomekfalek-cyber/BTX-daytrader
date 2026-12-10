/**
 * BTX UX Boost (audit2) — czytelność danych LIVE/DEMO na pulpicie.
 * Nie zmienia evaluate / openPos / risk / score.
 */
(function (global) {
  'use strict';
  if (global.__BTX_UX_BOOST__) return;
  global.__BTX_UX_BOOST__ = true;

  function dataMode() {
    var ST = global.ST || {};
    var ls = ST.liveSource || {};
    var syms = (global.SYMBOLS || []).map(function (m) { return m.s; });
    if (!syms.length) return { kind: 'UNKNOWN', label: 'Dane: —', color: '#94a3b8' };
    var live = 0, n = syms.length, now = Date.now();
    for (var i = 0; i < n; i++) {
      var t = ls[syms[i]];
      if (t && now - t < 45 * 60 * 1000) live++;
    }
    if (live === 0) return { kind: 'DEMO', label: 'Dane: DEMO / brak LIVE — nie kopiuj ślepo na XTB', color: '#fbbf24' };
    if (live < n) return { kind: 'MIXED', label: 'Dane: LIVE ' + live + '/' + n + ' (Twelve 5m ≠ XTB CFD)', color: '#86efac' };
    return { kind: 'LIVE', label: 'Dane: LIVE Twelve 5m · ' + n + ' symboli · ≠ feed XTB CFD', color: '#4ade80' };
  }

  function ensureBadge() {
    var el = document.getElementById('btx-data-mode-badge');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'btx-data-mode-badge';
    el.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:9980;max-width:320px;padding:8px 10px;border-radius:10px;font:12px/1.35 system-ui,sans-serif;background:rgba(15,23,42,.92);border:1px solid rgba(148,163,184,.35);color:#e2e8f0;pointer-events:none;';
    document.body.appendChild(el);
    return el;
  }

  function tick() {
    try {
      var m = dataMode();
      var el = ensureBadge();
      el.textContent = m.label;
      el.style.borderColor = m.color;
      el.style.color = m.color;
    } catch (e) {}
  }

  // Patch renderMkt rows with tiny LIVE/DEMO mark when possible
  function patchRenderMkt() {
    if (typeof global.renderMkt !== 'function' || global.renderMkt.__uxBoost) return;
    var prev = global.renderMkt;
    global.renderMkt = function () {
      prev.apply(this, arguments);
      try {
        var tbl = document.getElementById('tbl-mkt');
        if (!tbl) return;
        var ST = global.ST || {};
        var ls = ST.liveSource || {};
        var now = Date.now();
        var rows = tbl.querySelectorAll('tr');
        for (var i = 0; i < rows.length; i++) {
          var cells = rows[i].querySelectorAll('td');
          if (!cells.length) continue;
          var sym = (cells[0].textContent || '').trim();
          if (!sym || sym === 'Symbol') continue;
          var ok = ls[sym] && now - ls[sym] < 45 * 60 * 1000;
          if (!cells[0].querySelector('.btx-live-dot')) {
            var span = document.createElement('span');
            span.className = 'btx-live-dot';
            span.style.cssText = 'margin-left:6px;font-size:10px;font-weight:700;';
            cells[0].appendChild(span);
          }
          var dot = cells[0].querySelector('.btx-live-dot');
          if (dot) {
            dot.textContent = ok ? 'LIVE' : 'DEMO';
            dot.style.color = ok ? '#4ade80' : '#fbbf24';
          }
        }
      } catch (e2) {}
    };
    global.renderMkt.__uxBoost = true;
  }

  function boot() {
    patchRenderMkt();
    tick();
    setInterval(function () { patchRenderMkt(); tick(); }, 15000);
    // After cycles
    if (typeof global.render === 'function' && !global.render.__uxBoost) {
      var pr = global.render;
      global.render = function () {
        pr.apply(this, arguments);
        patchRenderMkt();
        tick();
      };
      global.render.__uxBoost = true;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 1200); });
  } else {
    setTimeout(boot, 1200);
  }
})(typeof window !== 'undefined' ? window : globalThis);
