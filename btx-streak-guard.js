(function (global) {
  'use strict';
  if (global.__BTX_STREAK__) return;
  global.__BTX_STREAK__ = true;
  var KEY = 'BTX_STREAK_PAUSE_UNTIL';
  function midnightPlus() { var d = new Date(); d.setHours(24, 0, 0, 0); return d.getTime(); }
  function isPaused() { try { return (+localStorage.getItem(KEY) || 0) > Date.now(); } catch (e) { return false; } }
  function setPause(why) {
    try { localStorage.setItem(KEY, String(midnightPlus())); } catch (e) {}
    if (global.log) global.log('STREAK PAUSE: ' + why, 'warn');
  }
  function checkFromClosed() {
    var ST = global.ST || {}, closed = ST.closed || [];
    if (!closed.length) return;
    var streak = 0, sumR = 0;
    for (var i = closed.length - 1; i >= 0 && i >= closed.length - 10; i--) {
      var r = closed[i].R != null ? closed[i].R : closed[i].netR;
      if (r == null) continue;
      if (r <= 0) { streak++; sumR += r; } else break;
    }
    if (streak >= 3 || sumR <= -3) setPause('serie ' + streak + ' sumaR ' + sumR.toFixed(2));
  }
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
