/**
 * Lejek bramek i detektor konfliktów: odpowiada na "dlaczego bot nie handluje mimo wysokiego score".
 * Owija openPos (zwykłe przypisanie, ponawiane co 8 s), zapisuje każdą próbę otwarcia z siłą sygnału i powodem odmowy.
 * Odmowy "uprawnione" (limity, sesja, koszty, cooldown, korelacja) są oczekiwane; odmowy z innych bramek
 * (kill-switch, filtr OOS, grade, bias, seria strat) przy SILNYM sygnale (>=4) są raportowane jako KONFLIKT.
 */
(function (global) {
  'use strict';
  if (global.__BTX_FUNNEL__) return;
  global.__BTX_FUNNEL__ = true;
  var rows = []; // {t, sym, strength, opened, reason}
  var LEGIT = /limit pozycji|limit transakcji|max pozycji|poza sesj|okno tylko|cooldown|korelacj|koszty zjadaj|za malo wolnych|pozycja juz otwarta|blokada news|veto|rezerwa ostatnich|limit straty dnia|blokada dnia|sygnal za slaby|rdzen: score|w kill-switch|brak LIVE|koszt za duzy/i;   // kill-switch jest jawny w logu i wygasa po 7 dniach

  function reasonFor(sym, logBefore) {
    var ST = global.ST || {}, L = ST.log || [];
    var fresh = L.length && (L[0] !== logBefore) ? L.slice(0, Math.min(8, L.length)) : [];
    for (var i = 0; i < fresh.length; i++) {
      var m = String(fresh[i].m || fresh[i].msg || '');
      if (/^EDGE PASS|^Autonomia OPEN/.test(m)) continue; // wpisy o PRZEPUSZCZENIU sygnału nie są powodem odmowy
      if (m.indexOf(sym) > -1 && /SKIP|POMINIETO|STREAK|OOS|kill-switch|nie utworzyl|za slab|CHOP|koszt za duzy|brak LIVE/i.test(m)) return m.replace(/^.*?—\s*/, '').replace(/\s+/g, ' ').slice(0, 90);
    }
    return fresh.length ? String(fresh[0].m || fresh[0].msg || '').slice(0, 90) : '(brak wpisu)';
  }

  function wrap(prev) {
    if (!prev || prev.__funnel) return prev;
    function w(g) {
      var ST = global.ST || {}, had = !!(ST.pos && g && ST.pos[g.sym]), L0 = (ST.log || [])[0];
      var r = prev.apply(this, arguments);
      try {
        if (g && (g.side === 'LONG' || g.side === 'SHORT') && !had) {
          var opened = !!(ST.pos && ST.pos[g.sym]);
          rows.push({ t: Date.now(), sym: g.sym, strength: g.strength || 0, opened: opened, reason: opened ? '' : reasonFor(g.sym, L0) });
          if (rows.length > 600) rows.splice(0, rows.length - 600);
        }
      } catch (e) {}
      return r;
    }
    w.__funnel = true;
    return w;
  }
  function patch() { if (typeof global.openPos === 'function' && !global.openPos.__funnel) global.openPos = wrap(global.openPos); }

  function summary(hours) {
    var cut = Date.now() - (hours || 24) * 3600000, byReason = {}, conflicts = {}, n = 0, opened = 0, strong = 0, strongOpened = 0;
    rows.forEach(function (r) {
      if (r.t < cut) return;
      n++; if (r.opened) opened++;
      if (r.strength >= 4) { strong++; if (r.opened) strongOpened++; }
      if (r.opened) return;
      var k = r.reason.replace(/[0-9]+(\.[0-9]+)?/g, '#');
      byReason[k] = (byReason[k] || 0) + 1;
      if (r.strength >= 4 && !LEGIT.test(r.reason)) conflicts[k] = (conflicts[k] || 0) + 1;
    });
    return { attempts: n, opened: opened, strong: strong, strongOpened: strongOpened, byReason: byReason, conflicts: conflicts };
  }

  function panel() {
    var desk = document.getElementById('pane-desk'); if (!desk) return;
    var el = document.getElementById('btx-funnel-panel');
    if (!el) {
      el = document.createElement('div'); el.id = 'btx-funnel-panel';
      el.style.cssText = 'margin:8px 0;padding:10px 12px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#cbd5e1;font-size:12px;line-height:1.45';
      desk.appendChild(el);
    }
    var s = summary(24), top = Object.keys(s.byReason).sort(function (a, b) { return s.byReason[b] - s.byReason[a]; }).slice(0, 4).map(function (k) { return s.byReason[k] + '× ' + k; });
    var cf = Object.keys(s.conflicts).map(function (k) { return s.conflicts[k] + '× ' + k; });
    el.textContent = 'LEJEK 24h: ' + s.attempts + ' prób, otwarto ' + s.opened + ' (silne ≥4: ' + s.strongOpened + '/' + s.strong + ')' +
      (top.length ? ' · najczęstsze odmowy: ' + top.join(' · ') : '') +
      (cf.length ? ' · ⚠ KONFLIKT BRAMEK (silny sygnał odrzucony przez: ' + cf.join(', ') + ')' : '');
    el.style.borderColor = cf.length ? '#b45309' : '#334155';
    if (cf.length && global.log && Date.now() - (panel._warnAt || 0) > 3600000) { panel._warnAt = Date.now(); global.log('KONFLIKT BRAMEK: silne sygnaly odrzucone przez ' + cf.join(', '), 'warn'); }
  }

  global.BTX_FUNNEL = { summary: summary, rows: function () { return rows.slice(); } };
  function boot() { patch(); panel(); setInterval(function () { patch(); panel(); }, 3000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 3200); });
  else setTimeout(boot, 3200);
})(typeof window !== 'undefined' ? window : globalThis);
