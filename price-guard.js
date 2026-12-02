/**
 * PRICE GUARD — ceny jak na XTB, nie demo random-walk.
 * 1) last() bierze LIVE z Twelve gdy świeże
 * 2) cycle/nextBar NIE niszczy serii LIVE
 * 3) ASML/SAP/SIE tylko listing EU (900–2000 EUR dla ASML)
 * 4) UI wszędzie pokazuje tę samą cenę
 */
(function (global) {
  'use strict';
  if (global.__BTX_PRICE_GUARD__) return;
  global.__BTX_PRICE_GUARD__ = true;

  var LIVE_MAX_AGE = 12 * 60 * 1000;

  function now() { return Date.now(); }

  function liveInfo(sym) {
    try {
      if (!global.BTX_LIVE || !global.BTX_LIVE.info) return null;
      return global.BTX_LIVE.info[sym] || null;
    } catch (e) { return null; }
  }

  // okno świeżości ceny LIVE: nie krótsze niż 12 min i nie krótsze niż 1,8 × bieżący interwał odświeżania (pacing budżetu Twelve)
  function maxAgeFor(sym) {
    try {
      var m = (global.SYMBOLS || []).filter(function (x) { return x.s === sym; })[0];
      if (m && global.BTX_LIVE && global.BTX_LIVE.freshMs) return Math.max(LIVE_MAX_AGE, global.BTX_LIVE.freshMs(m));
    } catch (e) {}
    return LIVE_MAX_AGE;
  }
  function isLiveFresh(sym) {
    var inf = liveInfo(sym);
    if (!inf || !inf.ok || !(inf.price > 0)) return false;
    var maxAge = maxAgeFor(sym);
    if (inf.fetchedAt && now() - inf.fetchedAt < maxAge) return true;
    try {
      var ST = global.ST;
      if (ST && ST.liveSource && ST.liveSource[sym] && now() - ST.liveSource[sym] < maxAge) return true;
    } catch (e) {}
    return false;
  }

  function sanePrice(sym, px, ccy) {
    px = +px;
    if (!(px > 0)) return false;
    var s = String(sym || '').toUpperCase();
    if (s === 'ASML') {
      if (px < 900 || px > 2200) return false;
      if (ccy && String(ccy).toUpperCase() === 'USD' && px < 900) return false;
    }
    if (s === 'SAP' && (px < 80 || px > 400)) return false;
    if ((s === 'SIE.DE' || s === 'SIE') && (px < 80 || px > 400)) return false;
    if (s === 'NVDA' && (px < 20 || px > 500)) return false;
    if (s === 'TSLA' && (px < 50 || px > 800)) return false;
    if (s === 'AAPL' && (px < 50 || px > 500)) return false;
    if (s === 'META' && (px < 100 || px > 1200)) return false;
    if (s === 'QQQ' && (px < 100 || px > 900)) return false;
    if (s === 'SPY' && (px < 100 || px > 900)) return false;
    if (s === 'EURUSD' && (px < 0.8 || px > 1.5)) return false;
    if (s === 'GBPUSD' && (px < 0.9 || px > 1.8)) return false;
    if (s === 'USDJPY' && (px < 80 || px > 200)) return false;
    return true;
  }

  function livePrice(sym) {
    var inf = liveInfo(sym);
    if (inf && inf.ok && inf.price > 0 && sanePrice(sym, inf.price, inf.ccy)) {
      if (isLiveFresh(sym)) return +inf.price;
      if (inf.fetchedAt && now() - inf.fetchedAt < 30 * 60 * 1000) return +inf.price;
    }
    return null;
  }

  function patchLast() {
    if (typeof global.last !== 'function') return;
    if (global.last.__priceGuard) return;
    var prev = global.last;
    global.last = function (s) {
      var bar = prev.apply(this, arguments);
      var px = livePrice(s);
      if (px != null) {
        if (!bar) {
          return { t: now(), o: px, h: px, l: px, c: px, v: 0, live: true };
        }
        return Object.assign({}, bar, { c: px, h: Math.max(bar.h || px, px), l: Math.min(bar.l || px, px), live: true });
      }
      return bar;
    };
    global.last.__priceGuard = true;
  }

  function patchNextBar() {
    if (typeof global.nextBar !== 'function') return;
    if (global.nextBar.__priceGuard) return;
    var prev = global.nextBar;
    global.nextBar = function (m, prevBar) {
      var sym = m && m.s;
      var px = livePrice(sym);
      if (px != null) {
        var base = prevBar || { t: now() - 300000, o: px, h: px, l: px, c: px, v: 0 };
        return {
          t: (base.t || now()) + 300000,
          o: base.c || px,
          h: Math.max(base.c || px, px),
          l: Math.min(base.c || px, px),
          c: px,
          v: base.v || 0,
          live: true
        };
      }
      // Prawdziwa historia bez świeżej ceny (błąd API, limit, rynek zamknięty): nie losuj — świeca płaska z ostatniej prawdziwej ceny,
      // inaczej cena odpływa od rynku i od XTB (wejścia na takiej cenie blokuje gateCheck: "dane nieaktualne").
      var hist = global.ST && global.ST.liveSource && sym && global.ST.liveSource[sym];
      if (hist && prevBar) return { t: (prevBar.t || now()) + 300000, o: prevBar.c, h: prevBar.c, l: prevBar.c, c: prevBar.c, v: 0, synth: true };
      if (m && m.s === 'ASML' && m.b < 900) m.b = 1225;
      var bar = prev.apply(this, arguments);
      if (bar && typeof bar === 'object') bar.synth = true;   // losowa świeca demo — oznaczona, żeby wykres jej nie podawał za prawdziwą
      if (sym === 'ASML' && bar && bar.c < 900) {
        bar.c = 1225; bar.o = 1225; bar.h = 1225; bar.l = 1225;
      }
      return bar;
    };
    global.nextBar.__priceGuard = true;
  }

  function patchInitSeries() {
    if (typeof global.initSeries !== 'function') return;
    if (global.initSeries.__priceGuard) return;
    var prev = global.initSeries;
    global.initSeries = function (m, n) {
      if (m && m.s === 'ASML' && (!(m.b > 0) || m.b < 900)) m.b = 1225;
      if (m && m.s === 'SAP' && (!(m.b > 0) || m.b < 80)) m.b = 220;
      if (m && (m.s === 'SIE.DE' || m.s === 'SIE') && (!(m.b > 0) || m.b < 80)) m.b = 180;
      return prev.apply(this, arguments);
    };
    global.initSeries.__priceGuard = true;
  }

  function patchCycle() {
    if (typeof global.cycle !== 'function') return;
    if (global.cycle.__priceGuard) return;
    var prev = global.cycle;
    global.cycle = function () {
      resyncSeriesFromLive();
      var ret = prev.apply(this, arguments);
      resyncSeriesFromLive();
      return ret;
    };
    global.cycle.__priceGuard = true;
  }

  function resyncSeriesFromLive() {
    var ST = global.ST;
    if (!ST || !ST.series) return;
    var list = global.SYMBOLS || [];
    for (var i = 0; i < list.length; i++) {
      var sym = list[i].s;
      var px = livePrice(sym);
      if (px == null) continue;
      var a = ST.series[sym];
      if (!a || !a.length) {
        ST.series[sym] = [{ t: now(), o: px, h: px, l: px, c: px, v: 0, live: true }];
        continue;
      }
      var last = a[a.length - 1];
      if (!last.live && Math.abs(last.c - px) / px > 0.03) {
        last.c = px;
        last.h = Math.max(last.h || px, px);
        last.l = Math.min(last.l || px, px);
        last.live = true;
      } else if (isLiveFresh(sym)) {
        last.c = px;
        last.h = Math.max(last.h || px, px);
        last.l = Math.min(last.l || px, px);
        last.live = true;
      }
    }
  }

  function forceSeeds() {
    var seeds = {
      ASML: 1225, SAP: 220, 'SIE.DE': 180,
      NVDA: 140, TSLA: 250, META: 580, AAPL: 230, QQQ: 480, SPY: 560, ANT: 83,
      EURUSD: 1.08, GBPUSD: 1.27, USDJPY: 150
    };
    function patch(list) {
      if (!list) return;
      for (var i = 0; i < list.length; i++) {
        if (seeds[list[i].s] != null) list[i].b = seeds[list[i].s];
      }
    }
    try {
      patch(global.SYMBOLS);
      if (global.BTX_SYMBOLS) patch(global.BTX_SYMBOLS.list);
      if (global.BTX_UNI) patch(global.BTX_UNI.list);
    } catch (e) {}
  }

  function badge() {
    var el = document.getElementById('btx-price-guard-badge');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-price-guard-badge';
      el.style.cssText = 'position:fixed;bottom:10px;right:10px;z-index:9999;padding:6px 10px;border-radius:8px;font-size:11px;background:rgba(15,23,42,.9);border:1px solid rgba(52,211,153,.4);color:#a7f3d0;max-width:280px';
      document.body.appendChild(el);
    }
    var live = 0, total = 0, bad = [];
    var list = global.SYMBOLS || [];
    for (var i = 0; i < list.length; i++) {
      total++;
      var sym = list[i].s;
      if (isLiveFresh(sym)) live++;
      else {
        var bar = null;
        try { bar = global.ST && global.ST.series && global.ST.series[sym]; bar = bar && bar[bar.length - 1]; } catch (e) {}
        if (bar && !sanePrice(sym, bar.c)) bad.push(sym);
      }
    }
    el.innerHTML = 'Ceny: <b>' + live + '/' + total + ' LIVE</b>' +
      (bad.length ? ' · <span style="color:#f87171">podejrzane: ' + bad.join(', ') + '</span>' : ' · XTB-aligned');
  }

  function install() {
    forceSeeds();
    patchLast();
    patchNextBar();
    patchInitSeries();
    patchCycle();
    resyncSeriesFromLive();
    badge();
  }

  function boot() {
    install();
    setInterval(install, 4000);
    setInterval(resyncSeriesFromLive, 3000);
    setInterval(badge, 5000);
  }

  global.BTX_PRICE_GUARD = {
    livePrice: livePrice,
    isLiveFresh: isLiveFresh,
    sanePrice: sanePrice,
    resync: resyncSeriesFromLive
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 400); });
  } else {
    setTimeout(boot, 400);
  }
})(typeof window !== 'undefined' ? window : globalThis);
