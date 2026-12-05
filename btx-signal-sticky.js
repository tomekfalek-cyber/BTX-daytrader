/**
 * BTX Signal Sticky + ochrona serii LIVE
 * 1) Sygnały LONG/SHORT (siła≥2) trzymają się min. 12 min (plan XTB nie znika co cykl)
 * 2) Po cycle() przywraca ST.series z BTX_LIVE_TRUTH (bez losowych nextBar)
 * 3) minStrength: auto-open paper tylko siła ≥3 (CANON); sticky pokazuje ≥2
 */
(function (global) {
  'use strict';
  if (global.__BTX_SIGNAL_STICKY__) return;
  global.__BTX_SIGNAL_STICKY__ = true;

  var TTL_MS = 12 * 60 * 1000;
  var MIN_SHOW = 2;
  var MIN_AUTO = 3;

  function now() { return Date.now(); }

  function store() {
    var ST = global.ST || (global.ST = {});
    if (!ST.stickySig) ST.stickySig = {};
    return ST.stickySig;
  }

  function restoreLiveSeries() {
    try {
      if (!global.BTX_LIVE_TRUTH || !global.BTX_LIVE_TRUTH.get) return;
      var ST = global.ST || (global.ST = {});
      ST.series = ST.series || {};
      var SPEC = global.BTX_LIVE_TRUTH.SPEC || {};
      Object.keys(SPEC).forEach(function (sym) {
        if (sym === 'SIE') return;
        var q = global.BTX_LIVE_TRUTH.get(sym);
        if (q && q.bars && q.bars.length >= 10) {
          ST.series[sym] = q.bars.slice(-80);
        }
      });
    } catch (e) {}
  }

  function ingestFresh(sigList) {
    var bag = store();
    var t = now();
    (sigList || []).forEach(function (g) {
      if (!g || !g.sym) return;
      if (g.side !== 'LONG' && g.side !== 'SHORT') return;
      if ((g.strength || 0) < MIN_SHOW) return;
      var prev = bag[g.sym];
      if (prev && prev.side === g.side && t < prev.until) {
        bag[g.sym] = {
          side: g.side,
          strength: Math.max(prev.strength || 0, g.strength || 0),
          why: g.why || prev.why,
          price: g.price,
          atr: g.atr,
          htf: g.htf,
          name: g.name,
          type: g.type,
          mkt: g.mkt,
          since: prev.since || t,
          until: t + TTL_MS,
          fresh: true
        };
      } else {
        bag[g.sym] = {
          side: g.side,
          strength: g.strength || 0,
          why: g.why || '',
          price: g.price,
          atr: g.atr,
          htf: g.htf,
          name: g.name,
          type: g.type,
          mkt: g.mkt,
          since: t,
          until: t + TTL_MS,
          fresh: true
        };
      }
    });
    Object.keys(bag).forEach(function (sym) {
      if (t >= bag[sym].until) delete bag[sym];
    });
  }

  function mergeSticky(sigList) {
    var bag = store();
    var t = now();
    var bySym = {};
    (sigList || []).forEach(function (g) {
      if (g && g.sym) bySym[g.sym] = g;
    });
    Object.keys(bag).forEach(function (sym) {
      var s = bag[sym];
      if (t >= s.until) { delete bag[sym]; return; }
      var ageMin = Math.round((t - s.since) / 60000);
      var leftMin = Math.max(0, Math.ceil((s.until - t) / 60000));
      var cur = bySym[sym];
      if (cur && (cur.side === 'LONG' || cur.side === 'SHORT')) {
        cur.sticky = true;
        cur.stickyAgeMin = ageMin;
        cur.stickyLeftMin = leftMin;
        cur.why = (cur.why || '') + (cur.why ? ' · ' : '') + 'okno XTB ~' + leftMin + ' min';
        return;
      }
      var g = {
        sym: sym,
        name: s.name || sym,
        type: s.type,
        mkt: s.mkt,
        price: s.price,
        atr: s.atr,
        htf: s.htf,
        trend: s.side === 'LONG' ? 'UP' : 'DN',
        side: s.side,
        strength: s.strength,
        why: (s.why || '') + ' · STICKY plan XTB (jeszcze ~' + leftMin + ' min, wiek ' + ageMin + ' min)',
        sticky: true,
        stickyOnly: true,
        stickyAgeMin: ageMin,
        stickyLeftMin: leftMin
      };
      try {
        if (typeof global.last === 'function') {
          var bar = global.last(sym);
          if (bar && bar.c > 0) g.price = bar.c;
        }
      } catch (e) {}
      bySym[sym] = g;
    });
    var out = [];
    Object.keys(bySym).forEach(function (k) { out.push(bySym[k]); });
    return out;
  }

  function applyToST() {
    var ST = global.ST || (global.ST = {});
    var raw = ST.sig || [];
    ingestFresh(raw);
    ST.sig = mergeSticky(raw);
    var act = ST.sig.filter(function (g) {
      return g && (g.side === 'LONG' || g.side === 'SHORT') && (g.strength || 0) >= MIN_SHOW;
    }).sort(function (a, b) { return (b.strength || 0) - (a.strength || 0); });
    ST.xtbPlan = act[0] || null;
    paintPlan();
  }

  function paintPlan() {
    try {
      var ST = global.ST;
      var g = ST && ST.xtbPlan;
      var el = document.getElementById('btx-xtb-sticky-plan');
      if (!el) {
        el = document.createElement('div');
        el.id = 'btx-xtb-sticky-plan';
        el.style.cssText = 'position:fixed;bottom:140px;right:12px;z-index:9988;max-width:300px;padding:10px 12px;border-radius:10px;font-size:11px;line-height:1.35;background:rgba(15,23,42,.96);border:1px solid rgba(251,191,36,.45);color:#fde68a;box-shadow:0 4px 20px rgba(0,0,0,.4)';
        document.body.appendChild(el);
      }
      if (!g) {
        el.innerHTML = '<b style="color:#94a3b8">PLAN XTB</b><br><span style="color:#94a3b8">Brak aktywnego sygnału (siła≥2). Czekaj na ORB/SMC.</span>';
        el.style.borderColor = 'rgba(148,163,184,.35)';
        return;
      }
      var sideCol = g.side === 'LONG' ? '#86efac' : '#fca5a5';
      el.style.borderColor = g.side === 'LONG' ? 'rgba(52,211,153,.5)' : 'rgba(248,113,113,.5)';
      el.innerHTML = '<b style="color:#fbbf24">PLAN XTB</b> · ' +
        '<span style="color:' + sideCol + '"><b>' + g.side + ' ' + g.sym + '</b></span> · siła ' + (g.strength || 0) + '/3' +
        (g.stickyOnly ? ' · <span style="color:#fde68a">sticky</span>' : ' · <span style="color:#86efac">świeży</span>') +
        '<br>Cena ~' + (g.price != null ? Number(g.price).toFixed(4) : '—') +
        (g.stickyLeftMin != null ? ' · ważne jeszcze ~' + g.stickyLeftMin + ' min' : '') +
        '<br><span style="color:#cbd5e1">' + (g.why || '') + '</span>' +
        '<br><span style="color:#94a3b8;font-size:10px">Paper nie = XTB. Skopiuj ręcznie tylko gdy setup nadal ważny na wykresie brokera.</span>';
    } catch (e) {}
  }

  function patchSignals() {
    if (typeof global.signals !== 'function' || global.signals.__sticky) return;
    var prev = global.signals;
    global.signals = function () {
      restoreLiveSeries();
      var list = prev.apply(this, arguments) || [];
      ingestFresh(list);
      var merged = mergeSticky(list);
      try {
        var ST = global.ST || (global.ST = {});
        ST.sig = merged;
        var act = merged.filter(function (g) {
          return g && (g.side === 'LONG' || g.side === 'SHORT') && (g.strength || 0) >= MIN_SHOW;
        }).sort(function (a, b) { return (b.strength || 0) - (a.strength || 0); });
        ST.xtbPlan = act[0] || null;
      } catch (e) {}
      paintPlan();
      return merged;
    };
    global.signals.__sticky = true;
  }

  function patchCycle() {
    if (typeof global.cycle !== 'function' || global.cycle.__sticky) return;
    var prev = global.cycle;
    global.cycle = function () {
      var ret = prev.apply(this, arguments);
      try {
        restoreLiveSeries();
        if (typeof global.signals === 'function') global.ST.sig = global.signals();
        applyToST();
        if (typeof global.render === 'function') try { global.render(); } catch (eR) {}
      } catch (e) {}
      return ret;
    };
    global.cycle.__sticky = true;
  }

  function patchOpenFilter() {
    try {
      if (global.BTX_ENTRY && typeof global.BTX_ENTRY.skipReason === 'function' && !global.BTX_ENTRY.skipReason.__sticky) {
        var prev = global.BTX_ENTRY.skipReason;
        global.BTX_ENTRY.skipReason = function (g) {
          if (g && g.stickyOnly) return 'sticky (tylko plan XTB — brak świeżego setupu)';
          if (g && (g.strength || 0) < MIN_AUTO) return 'sila < ' + MIN_AUTO + ' (CANON)';
          return prev.apply(this, arguments);
        };
        global.BTX_ENTRY.skipReason.__sticky = true;
      }
    } catch (e) {}
    if (typeof global.openPos === 'function' && !global.openPos.__stickyMin) {
      var op = global.openPos;
      global.openPos = function (g) {
        if (g && g.stickyOnly) {
          try { if (typeof global.log === 'function') global.log('SKIP paper ' + g.sym + ' — sticky tylko do kopiowania XTB', 'i'); } catch (e) {}
          return;
        }
        if (g && (g.strength || 0) < MIN_AUTO) {
          try { if (typeof global.log === 'function') global.log('SKIP paper ' + g.sym + ' — siła ' + (g.strength || 0) + ' < ' + MIN_AUTO, 'i'); } catch (e2) {}
          return;
        }
        return op.apply(this, arguments);
      };
      global.openPos.__stickyMin = true;
    }
  }

  function boot() {
    patchSignals();
    patchCycle();
    patchOpenFilter();
    restoreLiveSeries();
    applyToST();
    paintPlan();
  }

  global.BTX_STICKY = { TTL_MS: TTL_MS, apply: applyToST, restore: restoreLiveSeries, store: store };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 1200); });
  } else {
    setTimeout(boot, 1200);
  }
  setInterval(function () {
    patchSignals();
    patchCycle();
    patchOpenFilter();
    applyToST();
  }, 5000);
})(typeof window !== 'undefined' ? window : globalThis);
