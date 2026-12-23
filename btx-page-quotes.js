/**
 * BTX Page Quotes + Scan Prices — OBOWIĄZKOWE świeże ceny przy każdym skanie.
 *
 * Źródła (kolejno, bez CORS-pułapki Yahoo w przeglądarce):
 *  1) data/live-quotes.json (ten sam origin — GitHub Action / serwer)
 *  2) Twelve Data /quote (jeśli jest klucz w Ustawieniach)
 *  3) CFG.workerUrl + /quotes (jeśli Worker)
 *
 * Opakowuje cycle(): PRZED skanem ładuje ceny → skan → PO skanie znowu wbija ceny
 * w ST.series (usuwa efekt syntetycznego nextBar), potem render().
 */
(function (global) {
  'use strict';
  if (global.__BTX_PAGE_QUOTES_V2__) return;
  global.__BTX_PAGE_QUOTES_V2__ = true;
  global.__BTX_PAGE_QUOTES__ = true;

  var JSON_URLS = [
    'data/live-quotes.json',
    './data/live-quotes.json',
    'https://tomekfalek-cyber.github.io/BTX-daytrader/data/live-quotes.json',
    'https://raw.githubusercontent.com/tomekfalek-cyber/BTX-daytrader/main/data/live-quotes.json'
  ];

  var YMAP = {
    NVDA: 'NVDA', ANT: 'ANT', TSLA: 'TSLA', META: 'META', AAPL: 'AAPL', QQQ: 'QQQ', SPY: 'SPY',
    ASML: 'ASML.AS', SAP: 'SAP.DE', 'SIE.DE': 'SIE.DE', SIE: 'SIE.DE',
    EURUSD: 'EURUSD=X', GBPUSD: 'GBPUSD=X', USDJPY: 'USDJPY=X'
  };
  var TD_MAP = {
    NVDA: { s: 'NVDA', ex: 'NASDAQ' }, TSLA: { s: 'TSLA', ex: 'NASDAQ' }, META: { s: 'META', ex: 'NASDAQ' },
    AAPL: { s: 'AAPL', ex: 'NASDAQ' }, QQQ: { s: 'QQQ', ex: 'NASDAQ' }, SPY: { s: 'SPY', ex: 'NYSE' },
    ASML: { s: 'ASML', mic: 'XAMS' }, SAP: { s: 'SAP', mic: 'XETR' }, 'SIE.DE': { s: 'SIE', mic: 'XETR' },
    EURUSD: { s: 'EUR/USD' }, GBPUSD: { s: 'GBP/USD' }, USDJPY: { s: 'USD/JPY' }
  };

  // CZAS DANYCH, nie czas odczytu: dane z pliku/embed mają wiek = moment wygenerowania (j.at), a nie "teraz".
  // Wcześniej każde notowanie dostawało at: now(), więc kilkugodzinny plik z GitHub Actions wyglądał dla bota jak LIVE.
  var MAX_AGE_MS = 10 * 60 * 1000;
  function rtFresh() {
    try { return !!(global.BTX_RT && global.BTX_RT.isFresh && global.BTX_RT.isFresh(150000)); } catch (e) { return false; }
  }
  // Świeże = wygenerowane w ciągu ostatnich 10 min. Dane z PRZYSZŁOŚCI względem zegara (>5 min) są niepoprawne, nie świeże.
  function isFreshAt(at) { var age = now() - at; return age >= -5 * 60 * 1000 && age <= MAX_AGE_MS; }
  // true, gdy w magazynie jest już NOWSZE notowanie (nie nadpisuj świeższych starszymi)
  function newer(cur, at) { return !!(cur && cur.at > at); }

  var PX = {}; // sym -> { px, ccy, src, at, ts }
  var busy = false;
  var lastPackAt = 0;
  var wraps = 0;

  function now() { return Date.now(); }
  function key(s) { return s === 'SIE' ? 'SIE.DE' : s; }

  function getTdKey() {
    try {
      if (global.BTX_LIVE && typeof global.BTX_LIVE.getKey === 'function') {
        var k = global.BTX_LIVE.getKey();
        if (k) return String(k).trim();
      }
    } catch (e0) {}
    var ids = ['set-tdkey', 'btx-tdkey-main', 'td-key', 'twelve-key'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && el.value && el.value.trim()) return el.value.trim();
    }
    try {
      return (localStorage.getItem('btx_twelve_key') || localStorage.getItem('BTX_TWELVE_KEY') || '').trim();
    } catch (e1) { return ''; }
  }

  function workerBase() {
    try {
      var u = String((global.CFG && global.CFG.workerUrl) || '').trim().replace(/\/+$/, '');
      return /^https?:\/\//i.test(u) ? u : '';
    } catch (e) { return ''; }
  }

  function commitSym(sym, px, ccy, src, ts, at) {
    if (!(px > 0)) return;
    sym = key(sym);
    var t = ts || now();
    at = at || now();
    PX[sym] = { px: px, ccy: ccy || '', src: src || 'live', at: at, ts: t };
    if (sym === 'SIE.DE') PX.SIE = PX[sym];
    // Dane starsze niż 10 min NIE są LIVE: zostają tylko w PX (do plakietki), nie trafiają do serii, bramek ani liveSource.
    if (!isFreshAt(at)) return;
    // Gdy btx-realtime.js ma świeże ceny z sieci, plik/embed/Twelve nie mają prawa ich zastępować.
    if (rtFresh() && (src === 'page-json' || src === 'embed' || src === 'twelve')) return;

    var ST = global.ST;
    if (ST) {
      ST.series = ST.series || {};
      ST.liveSource = ST.liveSource || {};
      var a = ST.series[sym];
      if (!a || !a.length) {
        var bars = [];
        for (var i = 0; i < 40; i++) {
          bars.push({ t: t - (40 - i) * 300000, o: px, h: px, l: px, c: px, v: 0, live: true, src: src });
        }
        ST.series[sym] = bars;
      } else {
        var last = a[a.length - 1];
        last.c = px;
        last.h = Math.max(+last.h || px, px);
        last.l = Math.min(+last.l || px, px);
        last.live = true;
        last.src = src;
        // jeśli cycle() dokleił syntetyczną świecę — popraw też poprzednią
        if (a.length >= 2 && a[a.length - 2] && a[a.length - 2].syn) {
          a[a.length - 2].c = px;
        }
      }
      if (sym === 'SIE.DE') ST.series.SIE = ST.series[sym];
      ST.liveSource[sym] = at;
      if (sym === 'SIE.DE') ST.liveSource.SIE = at;
      try { if (ST.pos && ST.pos[sym]) ST.pos[sym].cp = px; } catch (eP) {}
      try { if (sym === 'SIE.DE' && ST.pos && ST.pos.SIE) ST.pos.SIE.cp = px; } catch (eP2) {}
    }

    try {
      (global.SYMBOLS || []).forEach(function (m) {
        if (key(m.s) === sym) {
          m.b = px;
          if (ccy === 'EUR') { m.ccy = 'EUR'; m.mkt = 'EU'; }
        }
      });
    } catch (eS) {}

    try {
      if (global.BTX_RT && global.BTX_RT.Q && !newer(global.BTX_RT.Q[sym], at)) {
        global.BTX_RT.Q[sym] = { px: px, ts: t, at: at, src: src, ccy: ccy || '' };
        if (sym === 'SIE.DE') global.BTX_RT.Q.SIE = global.BTX_RT.Q[sym];
      }
    } catch (eR) {}

    [global.BTX_ALL_QUOTES, global.BTX_LIVE_TRUTH].forEach(function (mod) {
      try {
        if (!mod || !mod.Q || newer(mod.Q[sym], at)) return;
        mod.Q[sym] = { px: px, ccy: ccy, src: src, at: at, live: true, ts: t };
        if (sym === 'SIE.DE') mod.Q.SIE = mod.Q[sym];
      } catch (eM) {}
    });

    try {
      if (global.BTX_XTB_PRICE && global.BTX_XTB_PRICE.prices && !newer(global.BTX_XTB_PRICE.prices[sym], at)) {
        global.BTX_XTB_PRICE.prices[sym] = { px: px, ccy: ccy || 'EUR', src: src, at: at, live: true };
        if (sym === 'SIE.DE') global.BTX_XTB_PRICE.prices.SIE = global.BTX_XTB_PRICE.prices[sym];
      }
    } catch (eX) {}

    try {
      if (global.BTX_LIVE && global.BTX_LIVE.info) {
        global.BTX_LIVE.info[sym] = {
          ok: true, price: px, barC: px, barT: t, fetchedAt: at, err: '', src: src, ccy: ccy || ''
        };
      }
    } catch (eL) {}
  }

  async function loadJsonFile() {
    for (var i = 0; i < JSON_URLS.length; i++) {
      try {
        var u = JSON_URLS[i] + (JSON_URLS[i].indexOf('?') >= 0 ? '&' : '?') + 't=' + now();
        var r = await fetch(u, { cache: 'no-store', mode: 'cors' });
        if (!r.ok) continue;
        var j = await r.json();
        if (!j || !j.quotes) continue;
        var n = 0;
        Object.keys(j.quotes).forEach(function (sym) {
          var q = j.quotes[sym];
          if (q && q.px > 0) {
            commitSym(sym, +q.px, q.ccy || '', 'page-json', q.ts || j.at, j.at);
            n++;
          }
        });
        if (n > 0) {
          lastPackAt = j.at || now();
          return n;
        }
      } catch (e) {}
    }
    return 0;
  }

  async function loadWorker() {
    var base = workerBase();
    if (!base) return 0;
    var syms = Object.keys(YMAP).filter(function (s) { return s !== 'SIE' && s !== 'ANT'; });
    var ysyms = syms.map(function (s) { return YMAP[s]; });
    try {
      var r = await fetch(base + '/quotes?symbols=' + encodeURIComponent(ysyms.join(',')) + '&range=1d', {
        cache: 'no-store', mode: 'cors'
      });
      if (!r.ok) return 0;
      var j = await r.json();
      if (!j || !j.quotes) return 0;
      var n = 0;
      syms.forEach(function (sym) {
        var y = YMAP[sym];
        var q = j.quotes[y];
        if (q && q.px > 0) {
          commitSym(sym, +q.px, q.ccy || '', 'worker', q.ts);
          n++;
        }
      });
      return n;
    } catch (e) { return 0; }
  }

  async function loadTwelve() {
    var key = getTdKey();
    if (!key) return 0;
    var list = (global.SYMBOLS || []).map(function (m) { return key(m.s); });
    var seen = {}, n = 0;
    for (var i = 0; i < list.length; i++) {
      var sym = list[i];
      if (seen[sym]) continue;
      seen[sym] = 1;
      var td = TD_MAP[sym];
      if (!td) continue;
      try {
        var url = 'https://api.twelvedata.com/quote?symbol=' + encodeURIComponent(td.s) +
          '&apikey=' + encodeURIComponent(key);
        if (td.mic) url += '&mic_code=' + encodeURIComponent(td.mic);
        else if (td.ex) url += '&exchange=' + encodeURIComponent(td.ex);
        var r = await fetch(url);
        var j = await r.json();
        if (j && j.status !== 'error') {
          var px = +(j.close || j.price || j.last || 0);
          if (!(px > 0) && j.bid && j.ask) px = (+j.bid + +j.ask) / 2;
          var ccy = String(j.currency || '').toUpperCase();
          if (px > 0) {
            commitSym(sym, px, ccy, 'twelve', now());
            n++;
          }
        }
      } catch (e) {}
      await new Promise(function (res) { setTimeout(res, 350); });
    }
    return n;
  }

  function loadEmbed() {
    try {
      var pack = global.__BTX_EMBED_QUOTES__;
      if (!pack || !pack.quotes) return 0;
      var n = 0;
      Object.keys(pack.quotes).forEach(function (sym) {
        var q = pack.quotes[sym];
        if (q && q.px > 0) {
          commitSym(sym, +q.px, q.ccy || '', 'embed', q.ts || pack.at, pack.at);
          n++;
        }
      });
      if (n > 0) lastPackAt = pack.at || now();
      return n;
    } catch (e) { return 0; }
  }

  /** Pełne odświeżenie przed/po skanie */
  async function refreshForScan() {
    if (rtFresh()) return Object.keys(PX).length;   // btx-realtime.js ma świeże ceny — ten moduł jest tylko zapasowy
    if (busy) return Object.keys(PX).length;
    busy = true;
    var total = 0;
    try {
      total += loadEmbed();
      total += await loadJsonFile();
      var w = await loadWorker();
      total += w;
      // Twelve tylko gdy brakuje symboli albo chcemy świeższe niż plik
      var needTd = false;
      (global.SYMBOLS || []).forEach(function (m) {
        var q = PX[key(m.s)];
        if (!q || now() - q.at > 3 * 60 * 1000) needTd = true;
      });
      if (needTd && getTdKey()) total += await loadTwelve();
    } finally {
      busy = false;
    }
    badge();
    return total;
  }

  function reapplyAll() {
    Object.keys(PX).forEach(function (sym) {
      if (sym === 'SIE') return;
      var q = PX[sym];
      if (q && q.px > 0) commitSym(sym, q.px, q.ccy, q.src, q.ts, q.at);   // zachowaj ORYGINALNY czas danych (wcześniej każdy reapply odmładzał stare ceny)
    });
  }

  function badge() {
    try {
      var el = document.getElementById('btx-page-quotes-badge');
      if (!el) {
        el = document.createElement('div');
        el.id = 'btx-page-quotes-badge';
        el.style.cssText = 'position:fixed;bottom:10px;right:10px;z-index:10001;padding:8px 10px;border-radius:8px;font:11px/1.35 Inter,system-ui,sans-serif;background:rgba(7,16,28,.96);border:1px solid rgba(52,211,153,.5);color:#a7f3d0;max-width:300px';
        document.body.appendChild(el);
      }
      var eu = ['ASML', 'SAP', 'SIE.DE'].map(function (s) {
        var q = PX[s];
        return q ? (s.replace('.DE', '') + ' ' + Number(q.px).toFixed(2) + '€') : s + ' —';
      }).join(' · ');
      var n = Object.keys(PX).filter(function (k) { return k !== 'SIE'; }).length;
      var age = lastPackAt ? Math.round((now() - lastPackAt) / 60000) : '—';
      el.innerHTML = '<b style="color:#6ee7b7">SCAN PRICES</b> · ' + n + ' symb · json~' + age + 'm<br><span style="color:#f8fafc">' + eu + '</span>';
    } catch (e) {}
  }


  function installNextBar() {
    if (typeof global.nextBar !== 'function' || global.nextBar.__pageQuotesV2) return;
    var prev = global.nextBar;
    global.nextBar = function (m, prevBar) {
      if (rtFresh()) return prev.apply(this, arguments);
      var k = m && key(m.s);
      var q = k && PX[k];
      if (q && q.px > 0) {
        var px = q.px;
        return { t: (prevBar && prevBar.t ? prevBar.t : now()) + 300000, o: px, h: px, l: px, c: px, v: 0, live: true, src: q.src, syn: false };
      }
      return prev.apply(this, arguments);
    };
    global.nextBar.__pageQuotesV2 = true;
  }

  function installRender() {
    if (typeof global.render !== 'function' || global.render.__pageQuotesV2) return;
    var prev = global.render;
    global.render = function () {
      reapplyAll();
      return prev.apply(this, arguments);
    };
    global.render.__pageQuotesV2 = true;
  }

  function installCycle() {
    if (typeof global.cycle !== 'function') return;
    if (global.cycle.__pageQuotesV2) return;
    var prev = global.cycle;
    global.cycle = function () {
      var ctx = this, args = arguments;
      if (rtFresh()) return prev.apply(ctx, args);   // RT: skan synchroniczny, bez dodatkowego odświeżania z pliku
      var run = function () {
        var r;
        try { r = prev.apply(ctx, args); } catch (e) { throw e; }
        // PO skanie: syntetyczne świece nie mogą zostać w tabeli
        reapplyAll();
        try { if (typeof global.render === 'function') global.render(); } catch (e2) {}
        badge();
        return r;
      };
      // PRZED skanem — świeże ceny
      return Promise.resolve(refreshForScan()).then(function () {
        var r = run();
        // dodatkowe dociągnięcie w tle (nie blokuje)
        setTimeout(function () {
          refreshForScan().then(function () {
            reapplyAll();
            try { if (typeof global.render === 'function') global.render(); } catch (e3) {}
          });
        }, 500);
        return r;
      }).catch(function () {
        return run();
      });
    };
    global.cycle.__pageQuotesV2 = true;
    wraps++;
    try { if (global.log) global.log('SCAN PRICES: ceny obowiązkowe przed/po każdym skanie', 'g'); } catch (e) {}
  }

  // last() — zawsze preferuj nasze PX
  function installLast() {
    if (typeof global.last !== 'function') return;
    if (global.last.__pageQuotesV2) return;
    var prev = global.last;
    global.last = function (s) {
      var k = key(s);
      var q = PX[k];
      if (!rtFresh() && q && q.px > 0 && isFreshAt(q.at)) {
        return { t: q.ts || q.at, o: q.px, h: q.px, l: q.px, c: q.px, v: 0, live: true, src: q.src };
      }
      return prev.apply(this, arguments);
    };
    global.last.__pageQuotesV2 = true;
  }

  function boot() {
    installLast();
    installNextBar();
    installRender();
    installCycle();
    loadEmbed();
    reapplyAll();
    try { if (typeof global.render === 'function') global.render(); } catch (e0) {}
    refreshForScan().then(function () {
      reapplyAll();
      try { if (typeof global.render === 'function') global.render(); } catch (e) {}
    });
    setInterval(function () {
      installLast();
      installNextBar();
      installRender();
      installCycle();
    }, 3000);
    setInterval(function () {
      if (!document.hidden) {
        refreshForScan().then(function () {
          reapplyAll();
          try { if (typeof global.render === 'function') global.render(); } catch (e) {}
        });
      }
    }, 60 * 1000);
  }

  global.BTX_PAGE_QUOTES = {
    refreshForScan: refreshForScan,
    reapply: reapplyAll,
    PX: PX,
    pull: refreshForScan,
    _commit: commitSym,
    MAX_AGE_MS: MAX_AGE_MS
  };

  // NATYCHMIAST — nie czekaj 800ms (pierwszy render inaczej pokazuje seedy)
  try {
    if (typeof loadEmbed === 'function') {
      loadEmbed();
      reapplyAll();
    }
  } catch (eImm) {}

  function whenReady(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }
  whenReady(function () {
    boot();
    // agresywnie co 2s dopóki ST nie gotowe
    var n = 0;
    var tIv = setInterval(function () {
      n++;
      try {
        loadEmbed();
        reapplyAll();
        installLast();
        installNextBar();
        installRender();
        installCycle();
        if (global.ST && global.ST.series && typeof global.render === 'function') {
          global.render();
        }
      } catch (e) {}
      if (n > 15) clearInterval(tIv);
    }, 2000);
  });
})(typeof window !== 'undefined' ? window : globalThis);
