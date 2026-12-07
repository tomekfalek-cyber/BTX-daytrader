/**
 * BTX Signal Sticky v4
 * - Plan XTB 12 min, bez powielania "STICKY plan XTB" w why
 * - defineProperty na cycle
 */
(function (global) {
  'use strict';
  if (global.__BTX_SIGNAL_STICKY_V4__) return;
  global.__BTX_SIGNAL_STICKY_V4__ = true;
  global.__BTX_SIGNAL_STICKY_V3__ = true;
  global.__BTX_SIGNAL_STICKY_V2__ = true;
  global.__BTX_SIGNAL_STICKY__ = true;

  var TTL_MS = 12 * 60 * 1000;
  var MIN_SHOW = 2;
  var MIN_AUTO = 3;
  var _cycleImpl = null;
  var _cycleTrapped = false;

  function now() { return Date.now(); }

  function store() {
    var ST = global.ST || (global.ST = {});
    if (!ST.stickySig) ST.stickySig = {};
    return ST.stickySig;
  }

  function cleanWhy(w) {
    w = (w || '').toString();
    w = w.replace(/(?:\s*·\s*)?(?:STICKY plan XTB\s*\(~?\d+\s*min\)|okno XTB\s*~\d+\s*min)/gi, '');
    var parts = w.split(/\s*·\s*/).map(function (x) { return x.trim(); }).filter(Boolean);
    var seen = {}, out = [];
    parts.forEach(function (p) {
      var k = p.toLowerCase();
      if (seen[k]) return;
      if (/^sticky/i.test(p)) return;
      seen[k] = 1;
      out.push(p);
    });
    return out.slice(0, 6).join(' · ');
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
        if (q && q.bars && q.bars.length >= 10) ST.series[sym] = q.bars.slice(-80);
      });
    } catch (e) {}
  }

  function syncSymbolPrices() {
    try {
      if (global.BTX_PRICE_UNIFY && typeof global.BTX_PRICE_UNIFY.tick === 'function') {
        global.BTX_PRICE_UNIFY.tick();
        return;
      }
    } catch (e0) {}
    try {
      if (!global.BTX_LIVE_TRUTH || !global.BTX_LIVE_TRUTH.get) return;
      (global.SYMBOLS || []).forEach(function (m) {
        if (!m || !m.s) return;
        var q = global.BTX_LIVE_TRUTH.get(m.s);
        if (q && q.px > 0) m.b = q.px;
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
      bag[g.sym] = {
        side: g.side,
        strength: Math.max((prev && prev.side === g.side && prev.strength) || 0, g.strength || 0),
        why: cleanWhy(g.why || (prev && prev.why) || ''),
        price: g.price, atr: g.atr, htf: g.htf,
        name: g.name, type: g.type, mkt: g.mkt,
        since: (prev && prev.side === g.side && prev.since) || t,
        until: t + TTL_MS
      };
    });
    Object.keys(bag).forEach(function (sym) {
      if (t >= bag[sym].until) delete bag[sym];
    });
  }

  function mergeSticky(sigList) {
    var bag = store();
    var t = now();
    var bySym = {};
    (sigList || []).forEach(function (g) { if (g && g.sym) bySym[g.sym] = g; });
    Object.keys(bag).forEach(function (sym) {
      var s = bag[sym];
      if (t >= s.until) { delete bag[sym]; return; }
      var leftMin = Math.max(0, Math.ceil((s.until - t) / 60000));
      var ageMin = Math.round((t - s.since) / 60000);
      var cur = bySym[sym];
      if (cur && (cur.side === 'LONG' || cur.side === 'SHORT')) {
        cur.sticky = true;
        cur.stickyLeftMin = leftMin;
        cur.why = cleanWhy(cur.why || s.why || '');
        return;
      }
      var g = {
        sym: sym, name: s.name || sym, type: s.type, mkt: s.mkt,
        price: s.price, atr: s.atr, htf: s.htf,
        trend: s.side === 'LONG' ? 'UP' : 'DN',
        side: s.side, strength: s.strength,
        why: cleanWhy(s.why || ''),
        sticky: true, stickyOnly: true, stickyLeftMin: leftMin, stickyAgeMin: ageMin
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

  function paintPlan() {
    try {
      var ST = global.ST;
      var g = ST && ST.xtbPlan;
      var el = document.getElementById('btx-xtb-sticky-plan');
      if (!el) {
        el = document.createElement('div');
        el.id = 'btx-xtb-sticky-plan';
        el.style.cssText = 'position:fixed;bottom:140px;right:12px;z-index:9988;max-width:280px;max-height:160px;overflow:hidden;padding:10px 12px;border-radius:10px;font-size:11px;line-height:1.35;background:rgba(15,23,42,.96);border:1px solid rgba(251,191,36,.45);color:#fde68a;box-shadow:0 4px 20px rgba(0,0,0,.4)';
        document.body.appendChild(el);
      }
      if (!g) {
        el.innerHTML = '<b style="color:#94a3b8">PLAN XTB</b><br><span style="color:#94a3b8">Brak aktywnego sygnału (siła≥2).</span>';
        el.style.borderColor = 'rgba(148,163,184,.35)';
        return;
      }
      var sideCol = g.side === 'LONG' ? '#86efac' : '#fca5a5';
      el.style.borderColor = g.side === 'LONG' ? 'rgba(52,211,153,.5)' : 'rgba(248,113,113,.5)';
      var whyShort = cleanWhy(g.why || '');
      if (whyShort.length > 140) whyShort = whyShort.slice(0, 137) + '…';
      el.innerHTML = '<b style="color:#fbbf24">PLAN XTB</b> · <span style="color:' + sideCol + '"><b>' +
        g.side + ' ' + g.sym + '</b></span> · siła ' + (g.strength || 0) + '/3' +
        (g.stickyOnly ? ' · sticky' : ' · świeży') +
        '<br>Cena ~' + (g.price != null ? Number(g.price).toFixed(4) : '—') +
        (g.stickyLeftMin != null ? ' · jeszcze ~' + g.stickyLeftMin + ' min' : '') +
        (whyShort ? '<br><span style="color:#cbd5e1">' + whyShort + '</span>' : '') +
        '<br><span style="color:#94a3b8;font-size:10px">Paper ≠ XTB. Kopiuj tylko gdy setup widać u brokera.</span>';
    } catch (e) {}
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

  function afterCycleWork() {
    restoreLiveSeries();
    syncSymbolPrices();
    if (typeof global.signals === 'function') {
      try { global.ST.sig = global.signals(); } catch (e) {}
    }
    applyToST();
    try { if (typeof global.render === 'function') global.render(); } catch (eR) {}
  }

  function wrapCycleFn(fn) {
    if (typeof fn !== 'function') return fn;
    if (fn.__stickyCore) return fn;
    var prev = fn;
    var wrapped = function () {
      var ret = prev.apply(this, arguments);
      try { afterCycleWork(); } catch (e) {}
      return ret;
    };
    wrapped.__sticky = true;
    wrapped.__stickyCore = true;
    wrapped.__kernel = true;
    wrapped.__elite = true;
    wrapped.__uniSync = true;
    wrapped.__u11 = true;
    return wrapped;
  }

  function trapCycle() {
    if (_cycleTrapped) return;
    try {
      _cycleImpl = typeof global.cycle === 'function' ? wrapCycleFn(global.cycle) : null;
      Object.defineProperty(global, 'cycle', {
        configurable: true,
        enumerable: true,
        get: function () { return _cycleImpl; },
        set: function (fn) { _cycleImpl = wrapCycleFn(fn); }
      });
      _cycleTrapped = true;
    } catch (e) {
      if (typeof global.cycle === 'function' && !global.cycle.__sticky) {
        global.cycle = wrapCycleFn(global.cycle);
      }
    }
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

  function patchOpenFilter() {
    if (typeof global.openPos !== 'function' || global.openPos.__stickyMin) return;
    var op = global.openPos;
    global.openPos = function (g) {
      if (g && g.stickyOnly) return;
      if (g && (g.strength || 0) < MIN_AUTO) return;
      return op.apply(this, arguments);
    };
    global.openPos.__stickyMin = true;
  }

  function boot() {
    trapCycle();
    patchSignals();
    patchOpenFilter();
    restoreLiveSeries();
    syncSymbolPrices();
    applyToST();
    paintPlan();
  }

  global.BTX_STICKY = {
    TTL_MS: TTL_MS,
    apply: applyToST,
    restore: restoreLiveSeries,
    syncPrices: syncSymbolPrices,
    store: store,
    cleanWhy: cleanWhy
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 1000); });
  } else {
    setTimeout(boot, 1000);
  }
  setInterval(function () {
    trapCycle();
    patchSignals();
    patchOpenFilter();
    syncSymbolPrices();
    applyToST();
  }, 4000);
})(typeof window !== 'undefined' ? window : globalThis);
