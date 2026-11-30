/**
 * 2) Filtr setupów po walk-forward: wyłącza setupy z ujemnym OOS.
 * Zapis: localStorage BTX_OOS_SETUPS = JSON { "sweep/LONG": {n, sredniaR, allowed}, ... }
 * Uzupełnij wynikiem: node backtest.mjs --demo --market FX --validate  (lub CSV)
 * albo ręcznie w konsoli: BTX_OOS.applyFromVerdict(obj)
 */
(function (global) {
  'use strict';
  if (global.__BTX_OOS_FILTER__) return;
  global.__BTX_OOS_FILTER__ = true;
  var KEY = 'BTX_OOS_SETUPS';

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function save(map) {
    try { localStorage.setItem(KEY, JSON.stringify(map)); } catch (e) {}
  }

  /** map from perSetup rows */
  function applyRows(rows) {
    var map = {};
    (rows || []).forEach(function (r) {
      var ok = r.wiarygodne && r.sredniaR > 0 && (r.pf == null || r.pf >= 1);
      map[r.setup] = { n: r.n, sredniaR: r.sredniaR, pf: r.pf, allowed: !!ok };
    });
    save(map);
    return map;
  }

  function strict() { try { return localStorage.getItem('BTX_OOS_STRICT') === '1'; } catch (e) { return false; } }
  var warned = {};
  function isAllowed(setup, side) {
    var map = load();
    var keys = Object.keys(map);
    if (!keys.length) return true; // brak walidacji = nie blokuj (paper discovery)
    var k = (setup || 'unknown') + '/' + (side || 'LONG');
    if (map[k]) return !!map[k].allowed;
    // Setup nieobjęty walidacją (np. nazwy z silnika przeglądarki ORB/HTF/VPVR/CORE vs sweep/vwap z btx-core):
    // domyślnie NIE blokujemy (inaczej jedna lista z innego silnika wyłączyłaby cały handel). Tryb ostry: BTX_OOS_STRICT=1.
    if (!warned[k] && global.log) { warned[k] = 1; global.log('OOS: setup ' + k + ' bez walidacji — ' + (strict() ? 'BLOKADA (tryb ostry)' : 'dozwolony (paper)'), 'i'); }
    return !strict();
  }

  /** Wczytaj wynik `backtest.mjs --validate --json plik.json` (obiekt z polem setups albo sama tablica wierszy). */
  function applyJson(text) {
    var o = typeof text === 'string' ? JSON.parse(text) : text;
    return applyRows(Array.isArray(o) ? o : (o.setups || []));
  }

  function gateSignal(g) {
    if (!g || (g.side !== 'LONG' && g.side !== 'SHORT')) return { ok: false, why: 'brak strony' };
    var setup = g.setup || g.why || (g._pro && g._pro.setup) || 'core';
    var s = String(setup);
    if (/sweep/i.test(s)) s = 'sweep';
    else if (/vwap/i.test(s)) s = 'vwap';
    else if (/ORB/.test(s)) s = 'orb';
    else if (/RSI\(2\)|RSI2/i.test(s)) s = 'rsi2';
    else if (/HTF/.test(s)) s = 'htf';
    else if (/VPVR|POC/.test(s)) s = 'vpvr';
    else s = 'core';
    if (!isAllowed(s, g.side)) return { ok: false, why: 'OOS filter: setup ' + s + '/' + g.side + ' wyłączony (ujemny/niepewny OOS)' };
    return { ok: true };
  }

  function wrapFn(prev) {
    if (!prev || prev.__oos) return prev;
    function wrapped(g) {
      var x = gateSignal(g);
      if (!x.ok) {
        if (global.log) global.log('OOS SKIP ' + (g && g.sym) + ' — ' + x.why, 'i');
        return null;
      }
      return prev.apply(global, arguments);
    }
    wrapped.__oos = true;
    return wrapped;
  }
  function patchOpen() {
    try {
      if (global.BTX_ENGINE && global.BTX_ENGINE.rawOpen && !global.BTX_ENGINE.rawOpen.__oos) {
        global.BTX_ENGINE.rawOpen = wrapFn(global.BTX_ENGINE.rawOpen);
      }
    } catch (e0) {}
    if (typeof global.openPos === 'function' && !global.openPos.__oos) {
      var prev = global.openPos;
      var wrapped = wrapFn(prev);
      // zwykłe przypisanie (bez zamrażania gettera/settera): inne nakładki mogą dalej owijać openPos,
      // a nasz interwał dopina filtr ponownie, gdyby został nadpisany
      global.openPos = wrapped;
    }
  }

  function panel() {
    var desk = document.getElementById('pane-desk');
    if (!desk) return;
    var el = document.getElementById('btx-oos-panel');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-oos-panel';
      el.style.cssText = 'margin:8px 0;padding:10px 12px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#cbd5e1;font-size:12px;line-height:1.4';
      desk.appendChild(el);
    }
    var map = load();
    var keys = Object.keys(map);
    if (!keys.length) {
      el.textContent = 'OOS filtr: brak danych walidacji — wszystkie setupy dozwolone. Uruchom: node backtest.mjs --market FX --validate pliki.csv';
      return;
    }
    var lines = keys.map(function (k) {
      var r = map[k];
      return k + ': ' + (r.allowed ? 'ON' : 'OFF') + ' (n=' + r.n + ' R=' + r.sredniaR + ')';
    });
    el.textContent = 'OOS filtr setupów: ' + lines.join(' · ');
  }

  global.BTX_OOS = { load: load, save: save, applyRows: applyRows, applyJson: applyJson, isAllowed: isAllowed, gateSignal: gateSignal, panel: panel };

  function boot() {
    patchOpen();
    panel();
    setInterval(function () { patchOpen(); panel(); }, 8000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 3500); });
  else setTimeout(boot, 3500);
})(typeof window !== 'undefined' ? window : globalThis);
