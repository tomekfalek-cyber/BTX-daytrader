/**
 * XTB price align v2 — ceny EU = listing Xetra/Amsterdam (~XTB CFD).
 * Seed tylko awaryjnie. LIVE ma pierwszeństwo (RT / Yahoo / Twelve).
 */
(function (global) {
  'use strict';
  if (global.__BTX_XTB_PRICE__) return;   // moduł był ładowany dwa razy (index.html ?v=eu4 i btx-final-polish ?v=truth4) → dwa rozbieżne obiekty prices i podwójne timery
  global.__BTX_XTB_PRICE__ = true;

  var EU_MAP = {
    'ASML':  { td: 'ASML', mic: 'XAMS', yahoo: 'ASML.AS', stooq: 'asml.as', ccy: 'EUR', min: 1000, max: 2000, seed: 1237 },
    'SAP':   { td: 'SAP',  mic: 'XETR', yahoo: 'SAP.DE',  stooq: 'sap.de',  ccy: 'EUR', min: 150,  max: 280,  seed: 180 },
    'SIE.DE':{ td: 'SIE',  mic: 'XETR', yahoo: 'SIE.DE',  stooq: 'sie.de',  ccy: 'EUR', min: 220,  max: 320,  seed: 248 },
    'SIE':   { td: 'SIE',  mic: 'XETR', yahoo: 'SIE.DE',  stooq: 'sie.de',  ccy: 'EUR', min: 220,  max: 320,  seed: 248 }
  };

  var prices = {};
  function now() { return Date.now(); }

  function plMin() {
    try {
      var fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short'
      });
      var map = {};
      fmt.formatToParts(new Date()).forEach(function (p) { map[p.type] = p.value; });
      return {
        mi: parseInt(map.hour, 10) * 60 + parseInt(map.minute, 10),
        weekday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].indexOf(map.weekday) >= 0
      };
    } catch (e) {
      var d = new Date();
      return { mi: d.getHours() * 60 + d.getMinutes(), weekday: d.getDay() >= 1 && d.getDay() <= 5 };
    }
  }

  function euSessionOpen() {
    var t = plMin();
    return t.weekday && t.mi >= 9 * 60 && t.mi < 17 * 60 + 40;
  }
  function usSessionOpen() {
    var t = plMin();
    return t.weekday && t.mi >= 15 * 60 + 30 && t.mi < 22 * 60;
  }

  function patchSession() {
    var prevAt = global.sessionOpenAt;
    global.sessionOpenAt = function (mkt, ts) {
      if (mkt === 'EU') {
        // Zawsze Europe/Warsaw — nie strefa przeglądarki
        try {
          var d0 = ts ? new Date(ts) : new Date();
          var fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' });
          var map = {};
          fmt.formatToParts(d0).forEach(function (p) { map[p.type] = p.value; });
          if (['Mon','Tue','Wed','Thu','Fri'].indexOf(map.weekday) < 0) return false;
          var mi = parseInt(map.hour, 10) * 60 + parseInt(map.minute, 10);
          return mi >= 9 * 60 && mi < 17 * 60 + 40;
        } catch (eW) {
          var d = ts ? new Date(ts) : new Date();
          if (d.getDay() === 0 || d.getDay() === 6) return false;
          var mi2 = d.getHours() * 60 + d.getMinutes();
          return mi2 >= 9 * 60 && mi2 < 17 * 60 + 40;
        }
      }
      if (typeof prevAt === 'function') return prevAt(mkt, ts);
      return mkt === 'FX' ? true : usSessionOpen();
    };
    global.sessionOpen = function (mkt) {
      if (mkt === 'EU') return euSessionOpen();
      if (mkt === 'US') return usSessionOpen();
      if (typeof global.sessionOpenAt === 'function') return global.sessionOpenAt(mkt, Date.now());
      return true;
    };
  }

  function sane(sym, px) {
    var cfg = EU_MAP[sym];
    if (!cfg) return px > 0;
    return px >= cfg.min && px <= cfg.max;
  }

  function getKey() {
    try {
      if (global.BTX_LIVE && global.BTX_LIVE.getKey) {
        var k = global.BTX_LIVE.getKey();
        if (k) return k;
      }
    } catch (e) {}
    var ids = ['btx-tdkey-main', 'set-tdkey', 'td-key', 'twelve-key'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && el.value && el.value.trim()) return el.value.trim();
    }
    try {
      var v = localStorage.getItem('btx_twelve_key') || localStorage.getItem('BTX_TWELVE_KEY');
      if (v) return String(v).trim();
    } catch (e2) {}
    return '';
  }

  async function fetchTwelve(sym, cfg) {
    var key = getKey();
    if (!key) return null;
    var url = 'https://api.twelvedata.com/quote?symbol=' + encodeURIComponent(cfg.td) +
      '&mic_code=' + encodeURIComponent(cfg.mic) + '&apikey=' + encodeURIComponent(key);
    try {
      var j = await (await fetch(url)).json();
      if (!j || j.status === 'error') return null;
      var ccy = String(j.currency || '').toUpperCase();
      if (ccy && ccy !== 'EUR') return null;
      var px = +(j.close || j.price || j.last || 0);
      if (!(px > 0) && j.bid && j.ask) px = (+j.bid + +j.ask) / 2;
      if (!sane(sym, px)) return null;
      return { px: px, ccy: 'EUR', src: 'twelve-' + cfg.mic };
    } catch (e) { return null; }
  }

  async function fetchYahoo(sym, cfg) {
    var url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(cfg.yahoo) +
      '?interval=1m&range=1d';
    try {
      var r = await fetch(url, { mode: 'cors' });
      if (!r.ok) return null;
      var j = await r.json();
      var res = j && j.chart && j.chart.result && j.chart.result[0];
      if (!res) return null;
      var meta = res.meta || {};
      var px = +(meta.regularMarketPrice || 0);
      if (!(px > 0) && res.indicators && res.indicators.quote && res.indicators.quote[0]) {
        var c = res.indicators.quote[0].close || [];
        for (var i = c.length - 1; i >= 0; i--) if (c[i] != null) { px = +c[i]; break; }
      }
      if (!sane(sym, px)) return null;
      return { px: px, ccy: 'EUR', src: 'yahoo-' + cfg.yahoo };
    } catch (e) { return null; }
  }

  async function fetchStooq(sym, cfg) {
    var url = 'https://stooq.com/q/l/?s=' + encodeURIComponent(cfg.stooq) + '&f=sd2t2ohlcv&h&e=csv';
    try {
      var r = await fetch(url, { mode: 'cors' });
      if (!r.ok) return null;
      var txt = await r.text();
      var lines = txt.trim().split(/\r?\n/);
      if (lines.length < 2) return null;
      var cols = lines[1].split(',');
      var px = parseFloat(cols[6]);
      if (!sane(sym, px)) return null;
      return { px: px, ccy: 'EUR', src: 'stooq-' + cfg.stooq };
    } catch (e) { return null; }
  }

  function applyPrice(sym, px, ccy, src) {
    prices[sym] = { px: px, ccy: ccy, src: src, at: now(), live: true };
    try {
      if (global.BTX_LIVE && global.BTX_LIVE.info) {
        global.BTX_LIVE.info[sym] = {
          ok: true, price: px, ccy: ccy, fetchedAt: now(), err: '', src: src, permanent: false
        };
      }
    } catch (e) {}
    try {
      var ST = global.ST;
      if (ST) {
        ST.lastLiveTs = now();
        ST.liveSource = ST.liveSource || {};
        ST.liveSource[sym] = now();
        if (ST.pos && ST.pos[sym]) ST.pos[sym].cp = px;
        ST.series = ST.series || {};
        var a = ST.series[sym];
        if (!a || !a.length) {
          ST.series[sym] = [{ t: now(), o: px, h: px, l: px, c: px, v: 0, live: true }];
        } else {
          var last = a[a.length - 1];
          if (!sane(sym, last.c) || Math.abs(last.c - px) / px > 0.05) {
            last.o = px; last.h = px; last.l = px; last.c = px;
          } else {
            last.c = px;
            last.h = Math.max(last.h || px, px);
            last.l = Math.min(last.l || px, px);
          }
          last.live = true;
        }
      }
    } catch (e2) {}
    try {
      (global.SYMBOLS || []).forEach(function (m) {
        if (m.s === sym || (sym === 'SIE.DE' && m.s === 'SIE')) {
          m.b = px; m.ccy = 'EUR'; m.mkt = 'EU';
        }
      });
    } catch (e3) {}
  }

  function rtPx(sym) {
    try {
      var k = sym === 'SIE' ? 'SIE.DE' : sym;
      var q = global.BTX_RT && global.BTX_RT.Q && (global.BTX_RT.Q[k] || global.BTX_RT.Q[sym]);
      if (q && q.px > 0 && now() - (q.at || 0) < 10 * 60 * 1000) return q.px;
    } catch (e) {}
    return 0;
  }

  function forceSeedOnly(sym, cfg) {
    /* NIGDY nie wstawiaj seeda, gdy RT/embed ma cenę. */
    try {
      try {
        var emb = global.__BTX_EMBED_QUOTES__ && global.__BTX_EMBED_QUOTES__.quotes;
        var eq = emb && (emb[sym] || emb[sym === 'SIE' ? 'SIE.DE' : sym]);
        // embed to ceny zapisane w stronie przy deployu — LIVE tylko gdy są świeże (<10 min); starych NIE wolno oznaczać jako LIVE
        var ep = global.__BTX_EMBED_QUOTES__;
        if (eq && eq.px > 0 && ep && (now() - (ep.at || 0)) < 10 * 60 * 1000 && (now() - (ep.at || 0)) > -5 * 60 * 1000) { applyPrice(sym, +eq.px, eq.ccy || 'EUR', 'embed-block-seed'); return; }
      } catch (eE) {}
      var live = rtPx(sym);
      if (live && sane(sym, live)) {
        applyPrice(sym, live, 'EUR', 'rt-protect');
        return;
      }
      var p = prices[sym];
      if (p && p.live && p.px > 0 && now() - p.at < 45 * 60 * 1000) return;
      (global.SYMBOLS || []).forEach(function (m) {
        if (m.s === sym || (sym === 'SIE.DE' && m.s === 'SIE')) m.b = cfg.seed;
      });
      var ST = global.ST;
      if (ST && ST.series && ST.series[sym] && ST.series[sym].length) {
        var last = ST.series[sym][ST.series[sym].length - 1];
        if (!sane(sym, last.c)) {
          last.c = cfg.seed; last.o = cfg.seed; last.h = cfg.seed; last.l = cfg.seed;
          last.live = false;
        }
      }
    } catch (e) {}
  }

  async function refreshOne(sym) {
    var cfg = EU_MAP[sym];
    if (!cfg) return;
    var r = await fetchTwelve(sym, cfg);
    if (!r) r = await fetchYahoo(sym, cfg);
    if (!r) r = await fetchStooq(sym, cfg);
    if (r) {
      applyPrice(sym, r.px, r.ccy, r.src);
      if (global.log) global.log('XTB-ALIGN ' + sym + ' = ' + r.px.toFixed(2) + ' EUR [' + r.src + ']', 'g');
    } else {
      forceSeedOnly(sym, cfg);
      if (global.log) global.log('XTB-ALIGN ' + sym + ': BRAK LIVE — nie handluj po cenie demo', 'r');
    }
  }

  function euRtAllFresh(maxAge) {
    maxAge = maxAge || 120000;
    var syms = ['ASML', 'SAP', 'SIE.DE'];
    for (var i = 0; i < syms.length; i++) {
      var px = rtPx(syms[i]);
      if (!(px > 0)) return false;
      try {
        var k = syms[i];
        var q = global.BTX_RT.Q[k];
        if (!q || now() - (q.at || 0) > maxAge) return false;
      } catch (e) { return false; }
    }
    return true;
  }

  function pushEuFromRtToSeries() {
    /* Wymusza widok tabeli: ST.series z RT (renderMkt czyta ostatnie c). */
    var ST = global.ST; if (!ST) return;
    ST.series = ST.series || {};
    ['ASML', 'SAP', 'SIE.DE', 'SIE'].forEach(function (sym) {
      var px = rtPx(sym);
      if (!(px > 0)) {
        var p = prices[sym] || prices[sym === 'SIE' ? 'SIE.DE' : sym];
        if (p && p.live && p.px > 0) px = p.px; else return;
      }
      var a = ST.series[sym];
      if (!a || !a.length) {
        ST.series[sym] = [{ t: now(), o: px, h: px, l: px, c: px, v: 0, live: true }];
      } else {
        var last = a[a.length - 1];
        last.c = px; last.h = Math.max(last.h || px, px); last.l = Math.min(last.l || px, px); last.live = true;
      }
      try {
        (global.SYMBOLS || []).forEach(function (m) {
          if (m.s === sym || (sym === 'SIE.DE' && m.s === 'SIE')) m.b = px;
        });
      } catch (e1) {}
    });
  }

  async function refreshAll() {
    // Globalne BTX_RT.isFresh() kłamało: US świeże → pomijano EU (ASML/SAP/SIE zostawały na seedzie).
    if (euRtAllFresh(120000)) {
      pushEuFromRtToSeries();
      try { if (typeof global.render === 'function') global.render(); } catch (e0) {}
      badge();
      return;
    }
    var syms = ['ASML', 'SAP', 'SIE.DE'];
    for (var i = 0; i < syms.length; i++) {
      // najpierw RT tego symbolu
      var rpx = rtPx(syms[i]);
      if (rpx > 0) {
        applyPrice(syms[i], rpx, 'EUR', 'rt');
        continue;
      }
      try { await refreshOne(syms[i]); } catch (e) {}
      await new Promise(function (res) { setTimeout(res, 1200); });
    }
    pushEuFromRtToSeries();
    try {
      if (global.BTX_PRICE_GUARD && global.BTX_PRICE_GUARD.resync) global.BTX_PRICE_GUARD.resync();
    } catch (eR) {}
    try { if (typeof global.render === 'function') global.render(); } catch (e2) {}
    badge();
  }

  function patchLast() {
    if (typeof global.last !== 'function') return;
    var prev = global.last;
    global.last = function (s) {
      var rpx = rtPx(s);
      if (rpx > 0) {
        return { t: now(), o: rpx, h: rpx, l: rpx, c: rpx, v: 0, live: true, src: 'rt' };
      }
      var bar = prev.apply(this, arguments);
      var p = prices[s] || prices[s === 'SIE' ? 'SIE.DE' : s];
      if (p && p.live && p.px > 0 && now() - p.at < 25 * 60 * 1000) {
        if (!bar) return { t: now(), o: p.px, h: p.px, l: p.px, c: p.px, v: 0, live: true };
        return Object.assign({}, bar, {
          c: p.px, h: Math.max(bar.h || p.px, p.px), l: Math.min(bar.l || p.px, p.px), live: true
        });
      }
      // nie podstawiaj seeda gdy bar wygląda sensownie
      if (EU_MAP[s] && bar && !sane(s, bar.c)) {
        var seed = EU_MAP[s].seed;
        return Object.assign({}, bar, { c: seed, o: seed, h: seed, l: seed, live: false, stale: true });
      }
      return bar;
    };
  }

  function patchOpenPos() {
    if (typeof global.openPos !== 'function' || global.openPos.__xtbPx) return;
    var prev = global.openPos;
    global.openPos = function (g) {
      if (g && g.sym && EU_MAP[g.sym]) {
        var p = prices[g.sym];
        if (!p || !p.live || now() - p.at > 25 * 60 * 1000) {
          // btx-realtime.js jest autorytatywnym źródłem: jeśli ma świeże notowanie, przyjmij je do własnego obiektu prices
          var rtq = global.BTX_RT && global.BTX_RT.Q && global.BTX_RT.Q[g.sym === 'SIE' ? 'SIE.DE' : g.sym];
          if (rtq && rtq.px > 0 && now() - rtq.at < 25 * 60 * 1000) {
            p = prices[g.sym] = { px: rtq.px, ccy: rtq.ccy || 'EUR', src: rtq.src || 'rt', at: rtq.at, live: true };
          }
        }
        if (!p || !p.live || now() - p.at > 25 * 60 * 1000) {
          if (global.log) global.log('BLOKADA ' + g.sym + ': brak świeżej ceny LIVE — nie otwieram', 'r');
          return;
        }
        if (!sane(g.sym, g.price) && p.px) g.price = p.px;
      }
      return prev.apply(this, arguments);
    };
    global.openPos.__xtbPx = true;
  }

  function badge() {
    var el = document.getElementById('btx-xtb-price-badge');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-xtb-price-badge';
      el.style.cssText = 'position:fixed;bottom:48px;right:10px;z-index:9999;padding:8px 10px;border-radius:8px;font-size:11px;background:rgba(15,23,42,.94);border:1px solid rgba(52,211,153,.45);color:#a7f3d0;max-width:320px;line-height:1.45';
      document.body.appendChild(el);
    }
    var lines = [];
    ['ASML', 'SAP', 'SIE.DE'].forEach(function (sym) {
      var p = prices[sym];
      if (p && p.live) {
        lines.push(sym + ' <b style="color:#fff">' + p.px.toFixed(2) + ' €</b> <span style="color:#86efac">' + p.src + '</span>');
      } else {
        lines.push(sym + ' <span style="color:#f87171">BRAK LIVE — nie kopiuj na XTB</span>');
      }
    });
    el.innerHTML = '<b>Ceny jak XTB (EU)</b> · ' + (euSessionOpen() ? 'sesja EU open' : 'sesja EU closed') +
      '<br>' + lines.join('<br>') +
      '<br><span style="color:#94a3b8;font-size:10px">LIVE z RT/Yahoo; seed tylko gdy brak danych</span>';
  }

  function forceSeeds() {
    /* NIE nadpisuj LIVE seedem. Seed tylko gdy brak świeżej ceny (RT lub prices). */
    try {
      (global.SYMBOLS || []).forEach(function (m) {
        var cfg = EU_MAP[m.s] || (m.s === 'SIE' ? EU_MAP['SIE.DE'] : null);
        if (!cfg) return;
        m.ccy = 'EUR'; m.mkt = 'EU';
        var sk = m.s === 'SIE' ? 'SIE.DE' : m.s;
        var live = null;
        try {
          var rtq = global.BTX_RT && global.BTX_RT.Q && (global.BTX_RT.Q[sk] || global.BTX_RT.Q[m.s]);
          if (rtq && rtq.px > 0 && now() - (rtq.at || 0) < 45 * 60 * 1000) live = rtq.px;
        } catch (e0) {}
        if (!live) {
          var p = prices[sk] || prices[m.s];
          if (p && p.live && p.px > 0 && now() - (p.at || 0) < 45 * 60 * 1000) live = p.px;
        }
        if (live && sane(sk, live)) {
          m.b = live;
          return;
        }
        // brak LIVE — zostaw sensowną bazę (seed) tylko gdy m.b puste/niesensowne
        if (!m.b || !sane(sk, m.b)) m.b = cfg.seed;
      });
    } catch (e) {}
  }

  function install() {
    patchSession();
    patchLast();
    patchOpenPos();
    badge();
  }

  function boot() {
    forceSeeds(); // raz na start (respektuje LIVE)
    install();
    setTimeout(refreshAll, 1500);
    setInterval(function () { if (!document.hidden) refreshAll(); }, 20 * 1000);
    setInterval(install, 4000);
    // delikatna synchronizacja m.b z LIVE — bez nadpisywania seedem
    setInterval(function () { try { forceSeeds(); } catch (e) {} }, 15000);
  }

  global.BTX_XTB_PRICE = {
    prices: prices,
    refresh: refreshAll,
    euSessionOpen: euSessionOpen,
    isLive: function (sym) {
      var p = prices[sym];
      return !!(p && p.live && now() - p.at < 25 * 60 * 1000);
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 200); });
  } else {
    setTimeout(boot, 200);
  }
})(typeof window !== 'undefined' ? window : globalThis);
