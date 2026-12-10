/**
 * LIVE day reset — po wyczerpaniu kredytów Twelve Data:
 * - nowy dzień UTC = świeży budżet + czyszczenie blokad
 * - błędy credits/429 NIE są „permanent”
 * - po odnowieniu kredytów bot sam pobiera prawdziwe ceny wszędzie
 */
(function (global) {
  'use strict';
  if (global.__BTX_LIVE_DAY_RESET__) return;
  global.__BTX_LIVE_DAY_RESET__ = true;

  var BUDGET_LS = 'btx_live_budget';
  var FLAG_LS = 'btx_live_day_flag';

  function utcDay() {
    return new Date().toISOString().slice(0, 10);
  }

  function clearBudgetIfNewDay() {
    var day = utcDay();
    try {
      var raw = localStorage.getItem(BUDGET_LS);
      var b = raw ? JSON.parse(raw) : null;
      if (!b || b.day !== day) {
        localStorage.setItem(BUDGET_LS, JSON.stringify({ day: day, n: 0 }));
        return true;
      }
    } catch (e) {
      try { localStorage.setItem(BUDGET_LS, JSON.stringify({ day: day, n: 0 })); } catch (e2) {}
      return true;
    }
    return false;
  }

  function clearPermanentFlags() {
    try {
      if (!global.BTX_LIVE || !global.BTX_LIVE.info) return 0;
      var info = global.BTX_LIVE.info;
      var n = 0;
      Object.keys(info).forEach(function (sym) {
        var inf = info[sym];
        if (!inf) return;
        var msg = String(inf.err || '');
        var isCredits = /credit|limit|429|run out|per minute|quota|exceeded/i.test(msg);
        if (inf.permanent || isCredits) {
          inf.permanent = false;
          if (isCredits) {
            inf.err = '';
            inf.ok = false;
            inf.errAt = 0;
          }
          n++;
        }
      });
      return n;
    } catch (e) { return 0; }
  }

  function forceRefetchAll() {
    try {
      if (!global.BTX_LIVE || !global.BTX_LIVE.info) return;
      var info = global.BTX_LIVE.info;
      Object.keys(info).forEach(function (sym) {
        var inf = info[sym];
        if (!inf) return;
        inf.fetchedAt = 0;
        inf.permanent = false;
      });
    } catch (e) {}
  }

  function patchCreditsNotPermanent() {
    try {
      if (!global.BTX_LIVE || !global.BTX_LIVE.info) return;
      var info = global.BTX_LIVE.info;
      Object.keys(info).forEach(function (sym) {
        var inf = info[sym];
        if (!inf || !inf.permanent) return;
        var msg = String(inf.err || '');
        if (/credit|limit|429|run out|per minute|quota|exceeded|plan/i.test(msg) &&
            !/not found|invalid symbol|unknown symbol/i.test(msg)) {
          inf.permanent = false;
        }
      });
    } catch (e) {}
  }

  function ensureSeedsSane() {
    var seeds = {
      ASML: 1225, SAP: 187.5, 'SIE.DE': 180,
      NVDA: 140, TSLA: 250, META: 580, AAPL: 230, QQQ: 480, SPY: 560, ANT: 83,
      EURUSD: 1.08, GBPUSD: 1.27, USDJPY: 150
    };
    try {
      (global.SYMBOLS || []).forEach(function (m) {
        if (seeds[m.s] != null) m.b = seeds[m.s];
      });
    } catch (e) {}
  }

  function noteUi(msg, ok) {
    var el = document.getElementById('btx-live-day-note');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-live-day-note';
      el.style.cssText = 'margin:8px 0;padding:8px 12px;border-radius:10px;font-size:12px;border:1px solid rgba(96,165,250,.35);background:rgba(30,58,138,.25);color:#bfdbfe';
      var desk = document.getElementById('pane-desk') || document.getElementById('pane-cfg');
      if (desk) desk.insertBefore(el, desk.firstChild);
      else return;
    }
    el.style.borderColor = ok ? 'rgba(52,211,153,.4)' : 'rgba(251,191,36,.4)';
    el.style.background = ok ? 'rgba(6,78,59,.35)' : 'rgba(120,53,15,.35)';
    el.style.color = ok ? '#a7f3d0' : '#fde68a';
    el.textContent = msg;
  }

  function tickDay() {
    var day = utcDay();
    var rolled = clearBudgetIfNewDay();
    var prev = '';
    try { prev = localStorage.getItem(FLAG_LS) || ''; } catch (e) {}

    patchCreditsNotPermanent();
    ensureSeedsSane();

    if (rolled || prev !== day) {
      clearPermanentFlags();
      forceRefetchAll();
      try { localStorage.setItem(FLAG_LS, day); } catch (e2) {}
      noteUi('Nowy dzień UTC (' + day + '): budżet Twelve wyzerowany. Bot pobierze prawdziwe ceny automatycznie (gdy kredyty wrócą).', true);
      if (global.log) global.log('LIVE day-reset ' + day + ' — budżet 0, bloki credits zdjęte', 'g');
      setTimeout(function () {
        try {
          if (global.BTX_LIVE && typeof global.BTX_LIVE.fetchTwelve === 'function') {
            var list = global.SYMBOLS || [];
            var i = 0;
            function one() {
              if (i >= list.length) {
                try { if (global.BTX_PRICE_GUARD) global.BTX_PRICE_GUARD.resync(); } catch (eR) {}
                try { if (typeof global.render === 'function') global.render(); } catch (e3) {}
                return;
              }
              var sym = list[i++].s;
              global.BTX_LIVE.fetchTwelve(sym).then(function () {
                setTimeout(one, 9000);
              }).catch(function () {
                setTimeout(one, 9000);
              });
            }
            one();
          }
        } catch (e4) {}
      }, 2500);
    } else {
      var cleared = clearPermanentFlags();
      if (cleared > 0 && global.log) global.log('LIVE: zdjęto ' + cleared + ' blokad credits/permanent', 'i');
    }

    try {
      var b = { n: 0, day: day };
      var raw = localStorage.getItem(BUDGET_LS);
      if (raw) b = JSON.parse(raw);
      var limit = 780;
      if (b.n >= limit * 0.95) {
        noteUi('Twelve Data: prawie limit dnia (' + b.n + '/' + limit + '). Jutro (nowy dzień UTC) budżet wróci — ceny LIVE znów we wszystkich zakładkach.', false);
      }
    } catch (e5) {}
  }

  function boot() {
    tickDay();
    setInterval(tickDay, 30000);
    setInterval(function () {
      var d = new Date();
      if (d.getUTCHours() === 0 && d.getUTCMinutes() < 8) tickDay();
    }, 60000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 800); });
  } else {
    setTimeout(boot, 800);
  }
})(typeof window !== 'undefined' ? window : globalThis);
