(function (global) {
  'use strict';
  if (global.__BTX_STREAK__) return;
  global.__BTX_STREAK__ = true;
  var KEY = 'BTX_STREAK_PAUSE_UNTIL', KEY_T = 'BTX_STREAK_LAST_T';
  function midnightPlus() { var d = new Date(); d.setHours(24, 0, 0, 0); return d.getTime(); }
  function isPaused() { try { return (+localStorage.getItem(KEY) || 0) > Date.now(); } catch (e) { return false; } }
  function setPause(why, newestT) {
    try { localStorage.setItem(KEY, String(midnightPlus())); localStorage.setItem(KEY_T, String(newestT || 0)); } catch (e) {}
    if (global.log) global.log('STREAK PAUSE: ' + why, 'warn');
  }
  // 1R w walucie konta: ryzyko na transakcję (kapitał × riskPct). Zamknięte transakcje nie niosą pola R, więc liczymy z pnl.
  function riskAmt() {
    var ST = global.ST || {}, P = global.BTX_STRATEGY_PRO || {};
    var eq = ST.dayStart || ST.equity || (global.CFG && global.CFG.capital) || 0;
    var rp = P.riskPct || (global.BTX_CANON && global.BTX_CANON.riskPct) || 0.35;
    return eq * rp / 100;
  }
  function rOf(t) {
    if (!t) return null;
    if (t.R != null) return +t.R;
    if (t.netR != null) return +t.netR;
    var ra = riskAmt();
    return ra > 0 && t.pnl != null ? t.pnl / ra : null;
  }
  /** ST.closed jest NAJNOWSZE-PIERWSZE. Wynik ~0R (BE/koszty) jest neutralny: nie przerywa serii i nie liczy się jako strata. */
  function evaluate(closed) {
    var streak = 0, sumR = 0, newestT = 0;
    for (var i = 0; i < closed.length && i < 10; i++) {
      var r = rOf(closed[i]);
      if (r == null) continue;
      if (!newestT) newestT = closed[i].t || 0;
      if (Math.abs(r) < 0.1) continue;
      if (r < 0) { streak++; sumR += r; } else break;
    }
    return { streak: streak, sumR: sumR, newestT: newestT };
  }
  function checkFromClosed(closedOverride) {
    var closed = closedOverride || ((global.ST || {}).closed) || [];
    if (!closed.length) return null;
    var e = evaluate(closed);
    var last = 0; try { last = +localStorage.getItem(KEY_T) || 0; } catch (e0) {}
    // reaguj raz na daną serię (nie odnawiaj pauzy co 7 s na tych samych transakcjach)
    if ((e.streak >= 3 || e.sumR <= -3) && e.newestT > last) setPause('serie ' + e.streak + ' sumaR ' + e.sumR.toFixed(2), e.newestT);
    return e;
  }
  global.BTX_STREAK = { isPaused: isPaused, check: checkFromClosed, evaluate: evaluate, rOf: rOf };
  function patchOpen() {
    if (typeof global.openPos !== 'function' || global.openPos.__streak) return;
    var prev = global.openPos;
    function wrapped(g) {
      if (isPaused()) { if (global.log) global.log('STREAK: blokada wejsc', 'warn'); return null; }
      return prev.apply(global, arguments);
    }
    wrapped.__streak = true;
    try {
      if (global.BTX_ENGINE && global.BTX_ENGINE.rawOpen && !global.BTX_ENGINE.rawOpen.__streak) {
        var ro = global.BTX_ENGINE.rawOpen;
        global.BTX_ENGINE.rawOpen = function (g) { if (isPaused()) return null; return ro.apply(global.BTX_ENGINE, arguments); };
        global.BTX_ENGINE.rawOpen.__streak = true;
      }
    } catch (e) {}
    try { global.openPos = wrapped; } catch (e2) {}
  }
  function panel() {
    var desk = document.getElementById('pane-desk');
    if (!desk) return;
    var el = document.getElementById('btx-streak-panel');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-streak-panel';
      el.style.cssText = 'margin:6px 0;padding:8px 10px;border-radius:8px;font-size:11px;border:1px solid #44403c;background:#1c1917;color:#e7e5e4';
      desk.appendChild(el);
    }
    el.textContent = isPaused() ? 'SERIA STRAT: PAUZA do polnocy' : 'SERIA STRAT: limit 3 straty lub -3R (OFF teraz)';
  }
  function boot() { patchOpen(); checkFromClosed(); panel(); setInterval(function () { patchOpen(); checkFromClosed(); panel(); }, 7000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 3000); });
  else setTimeout(boot, 3000);
})(typeof window !== 'undefined' ? window : globalThis);
