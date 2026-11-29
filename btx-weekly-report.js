/**
 * 6) Raport tygodniowy na pulpicie: trade'y, suma R, vs losowe (jeśli dostępne).
 */
(function (global) {
  'use strict';
  if (global.__BTX_WEEKLY__) return;
  global.__BTX_WEEKLY__ = true;

  function weekKey(ts) {
    var d = new Date(ts || Date.now());
    var onejan = new Date(d.getFullYear(), 0, 1);
    var w = Math.ceil((((d - onejan) / 864e5) + onejan.getDay() + 1) / 7);
    return d.getFullYear() + '-W' + w;
  }

  function tradesThisWeek() {
    var ST = global.ST || {};
    var closed = ST.closed || [];
    var wk = weekKey();
    return closed.filter(function (t) {
      var t0 = t.tExit || t.t || t.exitT || 0;
      return weekKey(t0) === wk;
    });
  }

  function panel() {
    var desk = document.getElementById('pane-desk');
    if (!desk) return;
    var el = document.getElementById('btx-weekly-panel');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-weekly-panel';
      el.style.cssText = 'margin:8px 0;padding:10px 12px;border-radius:10px;border:1px solid #1e3a5f;background:#0c1929;color:#93c5fd;font-size:12px;line-height:1.45';
      desk.appendChild(el);
    }
    var tr = tradesThisWeek();
    var n = tr.length;
    var sumR = tr.reduce(function (s, t) { return s + (t.R != null ? t.R : t.netR || 0); }, 0);
    var wins = tr.filter(function (t) { return (t.R != null ? t.R : t.netR || 0) > 0; }).length;
    var oos = '';
    try {
      if (global.BTX_OOS && global.BTX_OOS.load) {
        var m = global.BTX_OOS.load();
        var keys = Object.keys(m);
        if (keys.length) {
          var on = keys.filter(function (k) { return m[k].allowed; }).length;
          oos = ' · OOS setupy ON ' + on + '/' + keys.length;
        }
      }
    } catch (e) {}
    var fwd = '';
    try {
      if (global.BTX_FORWARD) {
        var s = global.BTX_FORWARD.summary();
        fwd = ' · forward ' + s.weeks.toFixed(1) + ' tyg. (n=' + s.n + ')';
      }
    } catch (e2) {}
    el.textContent = 'RAPORT TYDZIEŃ ' + weekKey() + ' · transakcje ' + n + ' · WR ' + (n ? (100 * wins / n).toFixed(0) : 0) +
      '% · suma R ' + sumR.toFixed(2) + oos + fwd +
      ' · Walidacja: node backtest.mjs --market FX --validate twoje.csv (PASS zanim większy size XTB)';
  }

  function boot() {
    panel();
    setInterval(panel, 12000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 3800); });
  else setTimeout(boot, 3800);
})(typeof window !== 'undefined' ? window : globalThis);
