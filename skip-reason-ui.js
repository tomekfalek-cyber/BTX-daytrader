/**
 * Radar v4 — propozycje LONG/SHORT (naprawa rankTop bez .g)
 * Wymusza reinstall nawet gdy była starsza wersja.
 */
(function (global) {
  'use strict';
  // force reinstall
  global.__BTX_SKIP_UI_V4__ = true;
  global.__BTX_SKIP_UI_V3__ = true;
  global.__BTX_SKIP_UI_V2__ = true;
  global.__BTX_SKIP_UI__ = true;

  var ROOT = 'btx-skip-panel';
  var last = '';
  var timer = global.__BTX_SKIP_TIMER__;
  if (timer) try { clearInterval(timer); } catch (e) {}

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
    el.style.cssText = 'display:block!important;visibility:visible!important;opacity:1!important;margin:10px 0;padding:14px 16px;border-radius:12px;border:2px solid #fbbf24;background:linear-gradient(135deg,rgba(69,26,3,.95),rgba(20,15,0,.95));font-size:13px;color:#fde68a;line-height:1.5;z-index:20;position:relative';
    return el;
  }

  function collect() {
    var list = [];
    try {
      if (global.BTX_ENTRY && typeof global.BTX_ENTRY.rankTop === 'function') {
        var ranked = global.BTX_ENTRY.rankTop() || [];
        list = ranked.map(function (r) { return r && r.g ? r.g : r; }).filter(function (g) { return g && g.sym; });
      }
    } catch (e) {}
    if (!list.length && global.ST && global.ST.sig) {
      list = (global.ST.sig || [])
        .filter(function (g) { return g && (g.side === 'LONG' || g.side === 'SHORT'); })
        .slice()
        .sort(function (a, b) { return (b.strength || 0) - (a.strength || 0); });
    }
    try {
      (global.ST && global.ST.sig || []).forEach(function (g) {
        if (!g || (g.side !== 'LONG' && g.side !== 'SHORT')) return;
        if (!g.sticky && !g.stickyOnly) return;
        if (list.some(function (x) { return x.sym === g.sym; })) return;
        list.push(g);
      });
    } catch (e2) {}
    return list;
  }

  function posBlock() {
    var ST = global.ST || {};
    var pos = ST.pos || {};
    var keys = Object.keys(pos);
    var h = '<div style="margin-top:10px;padding-top:8px;border-top:1px solid rgba(251,191,36,.35)"></div>';
    if (!keys.length) return h + '<div><b style="color:#fef3c7">OTWARTE POZYCJE</b> · <span style="color:#a3a3a3">brak</span></div>';
    h += '<div style="font-weight:800;color:#fef3c7;margin-bottom:4px">OTWARTE POZYCJE (' + keys.length + ')</div>';
    keys.forEach(function (sym) {
      var p = pos[sym];
      var px = p.entry;
      try {
        if (global.BTX_LIVE_TRUTH && BTX_LIVE_TRUTH.get) {
          var q = BTX_LIVE_TRUTH.get(sym);
          if (q && q.px != null) px = q.px;
        }
      } catch (e) {}
      var pnl = p.side === 'LONG' ? (px - p.entry) * (p.qty || 0) : (p.entry - px) * (p.qty || 0);
      if (p.rate) pnl *= p.rate;
      var col = pnl >= 0 ? '#4ade80' : '#f87171';
      h += '<div style="margin:3px 0"><b style="color:#fff">' + sym + '</b> ' + p.side +
        ' ×' + p.qty + ' @ ' + Number(p.entry).toFixed(4) +
        ' → ' + Number(px).toFixed(4) +
        ' · P/L <span style="color:' + col + '">' + (pnl >= 0 ? '+' : '') + Number(pnl).toFixed(2) + '</span></div>';
    });
    return h;
  }

  function render() {
    var el = ensureEl();
    if (!el) return;
    var ranked = collect();
    var lines = [];
    lines.push('<div style="font-size:15px;font-weight:800;color:#fef3c7;margin-bottom:8px">RADAR SYGNAŁÓW → KOLEJKA OTWARCIA</div>');
    lines.push('<div style="color:#fcd34d;margin-bottom:8px;font-size:12px">Propozycje daytrade (paper / plan XTB). SKIP = nie wejdzie auto.</div>');
    if (!ranked.length) {
      lines.push('<div>Brak LONG/SHORT — kliknij <b>Wykonaj cykl</b> lub włącz Auto.</div>');
    } else {
      ranked.slice(0, 8).forEach(function (g, idx) {
        var skip = '';
        try {
          if (global.BTX_ENTRY && global.BTX_ENTRY.skipReason) skip = global.BTX_ENTRY.skipReason(g) || '';
        } catch (e2) {}
        var tag;
        if (g.stickyOnly || (g.sticky && skip && /sila|sticky/i.test(skip))) {
          tag = '<span style="color:#38bdf8;font-weight:700">PLAN XTB</span>';
        } else if (skip) {
          tag = '<span style="color:#f87171;font-weight:700">SKIP: ' + skip + '</span>';
        } else {
          tag = '<span style="color:#4ade80;font-weight:700">W KOLEJCE / może OPEN</span>';
        }
        var why = (g.why || '').toString().slice(0, 100);
        lines.push(
          '<div style="margin:6px 0;padding:6px 8px;border-radius:8px;background:rgba(0,0,0,.25)">' +
          (idx + 1) + '. <b style="color:#fff">' + g.sym + '</b> ' + g.side +
          ' · siła <b>' + (g.strength || 0) + '</b> — ' + tag +
          (why ? '<div style="color:#a8a29e;font-size:11px;margin-top:2px">' + why + '</div>' : '') +
          '</div>'
        );
      });
    }
    var html = lines.join('') + posBlock();
    if (html === last) return;
    last = html;
    el.innerHTML = html;
  }

  global.__BTX_SKIP_RENDER__ = render;
  render();
  global.__BTX_SKIP_TIMER__ = setInterval(render, 2000);
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t) return;
    if (t.id === 'btn-cycle' || (t.closest && t.closest('#btn-cycle'))) setTimeout(render, 350);
  }, true);
})(typeof window !== 'undefined' ? window : globalThis);
