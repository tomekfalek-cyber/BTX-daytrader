/**
 * Radar — propozycje LONG/SHORT + skip + otwarte pozycje.
 * rankTop() zwraca tablicę sygnałów (nie {g,q}).
 */
(function (global) {
  'use strict';
  if (global.__BTX_SKIP_UI_V3__) return;
  global.__BTX_SKIP_UI_V3__ = true;
  global.__BTX_SKIP_UI__ = true;

  var ROOT = 'btx-skip-panel';
  var last = '';

  function ensureEl() {
    var pane = document.getElementById('pane-desk');
    if (!pane) return null;
    var el = document.getElementById(ROOT);
    if (!el) {
      el = document.createElement('div');
      el.id = ROOT;
      if (pane.firstChild) pane.insertBefore(el, pane.firstChild);
      else pane.appendChild(el);
    }
    el.classList.remove('btx-desk-hidden');
    el.removeAttribute('data-slim-off');
    el.style.cssText = [
      'display:block!important',
      'visibility:visible!important',
      'opacity:1!important',
      'margin:10px 0',
      'padding:14px 16px',
      'border-radius:12px',
      'border:2px solid #fbbf24',
      'background:linear-gradient(135deg,rgba(69,26,3,.95),rgba(20,15,0,.95))',
      'font-size:13px',
      'color:#fde68a',
      'line-height:1.5',
      'z-index:20',
      'position:relative'
    ].join(';');
    return el;
  }

  function asList(ranked) {
    if (!ranked || !ranked.length) return [];
    return ranked.map(function (r) {
      // rankTop → g; stare API → {g,q}
      return r && r.g ? r.g : r;
    }).filter(function (g) { return g && g.sym; });
  }

  function collect() {
    var list = [];
    try {
      if (global.BTX_ENTRY && typeof global.BTX_ENTRY.rankTop === 'function') {
        list = asList(global.BTX_ENTRY.rankTop());
      }
    } catch (e) {}
    if (!list.length && global.ST && global.ST.sig) {
      list = (global.ST.sig || [])
        .filter(function (g) { return g && (g.side === 'LONG' || g.side === 'SHORT'); })
        .slice()
        .sort(function (a, b) { return (b.strength || 0) - (a.strength || 0); });
    }
    // dopisz sticky-only (plan XTB), jeśli nie ma w liście
    try {
      (global.ST && global.ST.sig || []).forEach(function (g) {
        if (!g || (g.side !== 'LONG' && g.side !== 'SHORT')) return;
        if (!g.sticky && !g.stickyOnly) return;
        if (list.some(function (x) { return x.sym === g.sym && x.side === g.side; })) return;
        list.push(g);
      });
    } catch (e2) {}
    return list;
  }

  function posLines() {
    var ST = global.ST || {};
    var pos = ST.pos || {};
    var keys = Object.keys(pos);
    var lines = [];
    lines.push('<div style="margin-top:10px;padding-top:8px;border-top:1px solid rgba(251,191,36,.35)"></div>');
    if (!keys.length) {
      lines.push('<div><b style="color:#fef3c7">OTWARTE POZYCJE</b> · <span style="color:#a3a3a3">brak</span></div>');
      return lines;
    }
    lines.push('<div style="font-weight:800;color:#fef3c7;margin-bottom:4px">OTWARTE POZYCJE (' + keys.length + ')</div>');
    keys.forEach(function (sym) {
      var p = pos[sym];
      var px = p.entry;
      try {
        if (global.BTX_LIVE_TRUTH && BTX_LIVE_TRUTH.get) {
          var q = BTX_LIVE_TRUTH.get(sym);
          if (q && q.px != null) px = q.px;
        }
      } catch (e) {}
      try {
        if (typeof global.last === 'function') {
          var b = global.last(sym);
          if (b && b.c != null) px = b.c;
        }
      } catch (e2) {}
      var pnl = p.side === 'LONG' ? (px - p.entry) * (p.qty || 0) : (p.entry - px) * (p.qty || 0);
      if (p.rate) pnl *= p.rate;
      var col = pnl >= 0 ? '#4ade80' : '#f87171';
      lines.push(
        '<div style="margin:3px 0"><b style="color:#fff">' + sym + '</b> ' + p.side +
        ' ×' + p.qty + ' @ ' + Number(p.entry).toFixed(4) +
        ' → ' + Number(px).toFixed(4) +
        ' · P/L <span style="color:' + col + '">' + (pnl >= 0 ? '+' : '') + Number(pnl).toFixed(2) + '</span></div>'
      );
    });
    return lines;
  }

  function render() {
    var el = ensureEl();
    if (!el) return;

    var ranked = collect();
    var lines = [];
    lines.push('<div style="font-size:15px;font-weight:800;color:#fef3c7;margin-bottom:8px">RADAR SYGNAŁÓW → KOLEJKA OTWARCIA</div>');
    lines.push('<div style="color:#fcd34d;margin-bottom:8px;font-size:12px">Propozycje daytrade (paper / plan XTB). SKIP = nie wejdzie auto.</div>');

    if (!ranked.length) {
      lines.push('<div>Brak LONG/SHORT w tym cyklu — uruchom <b>Wykonaj cykl</b> / Auto albo poczekaj na sesję.</div>');
    } else {
      ranked.slice(0, 8).forEach(function (g, idx) {
        var skip = '';
        try {
          if (global.BTX_ENTRY && global.BTX_ENTRY.skipReason) skip = global.BTX_ENTRY.skipReason(g) || '';
        } catch (e2) {}
        var tag;
        if (g.stickyOnly || (g.sticky && skip)) {
          tag = '<span style="color:#38bdf8;font-weight:700">PLAN XTB (sticky)</span>';
        } else if (skip) {
          tag = '<span style="color:#f87171;font-weight:700">SKIP: ' + skip + '</span>';
        } else {
          tag = '<span style="color:#4ade80;font-weight:700">W KOLEJCE / może OPEN</span>';
        }
        var why = (g.why || '').toString().slice(0, 90);
        lines.push(
          '<div style="margin:6px 0;padding:6px 8px;border-radius:8px;background:rgba(0,0,0,.25)">' +
          (idx + 1) + '. <b style="color:#fff">' + g.sym + '</b> ' + g.side +
          ' · siła <b>' + (g.strength || 0) + '</b> — ' + tag +
          (why ? '<div style="color:#a8a29e;font-size:11px;margin-top:2px">' + why + '</div>' : '') +
          '</div>'
        );
      });
    }

    lines = lines.concat(posLines());

    var html = lines.join('');
    if (html === last) return;
    last = html;
    el.innerHTML = html;
  }

  function boot() {
    render();
    setInterval(render, 2000);
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t) return;
      if (t.id === 'btn-cycle' || (t.closest && t.closest('#btn-cycle'))) setTimeout(render, 400);
      var b = t.closest && t.closest('[data-tab="desk"]');
      if (b) setTimeout(render, 100);
    }, true);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 400); });
  else setTimeout(boot, 400);
})(typeof window !== 'undefined' ? window : globalThis);
