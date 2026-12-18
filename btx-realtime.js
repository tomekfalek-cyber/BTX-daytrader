/**
 * BTX Realtime v1 — jedno, autorytatywne źródło cen i świec 5m (jak xStation).
 *
 * Problem, który to naprawia:
 *  - cycle() doklejał co skan SYNTETYCZNĄ świecę (t = poprzednia + 5 min), więc wykres nie był prawdziwymi
 *    świecami 5m, a czas na osi odpływał;
 *  - kilka warstw cen (live-truth, all-quotes, price-guard, live-prices) odpytywało API sekwencyjnie, nadpisywało
 *    serię opóźnionymi świecami Twelve i zwracało z last() cenę starszą nawet o 45 min.
 *
 * Co robi:
 *  1) Pobiera RÓWNOLEGLE wszystkie symbole: Worker /quotes (jeśli CFG.workerUrl go obsługuje) → Yahoo bezpośrednio
 *     → Yahoo przez proxy. Z jednej odpowiedzi bierze cenę ostatniej transakcji ORAZ prawdziwe świece 5m
 *     (razem z trwającą świecą, z prawdziwym high/low).
 *  2) Trzyma własną serię świec (BARS) i po każdym odświeżeniu oraz po każdym skanie wpisuje ją do ST.series
 *     (usuwa świece syntetyczne), aktualizuje ST.liveSource, SYMBOLS[].b, cp otwartych pozycji i przerysowuje wykres.
 *  3) Opakowuje last() i nextBar() na samej górze: gdy mamy świeżą cenę RT, last() zwraca ją, a skan nie dokłada
 *     fałszywej świecy. Gdy RT nie ma danych, wszystko działa jak dotychczas (zero zmian w logice strategii).
 *
 * Konfiguracja (opcjonalnie): CFG.workerUrl (Worker z worker-quotes.js), CFG.rtSec (3–120 s, domyślnie 8 s z
 * Workerem / 15 s bez).
 */
(function (global) {
  'use strict';
  if (global.__BTX_RT__) return;
  global.__BTX_RT__ = true;

  var BAR_MS = 300000;
  var MAX_BARS = 400;
  var FRESH_MS = 10 * 60 * 1000;       // dłużej niż to = oddajemy last() starszym warstwom
  var HIDDEN_MS = 45 * 1000;           // karta w tle: rzadziej, ale skany muszą mieć świeże dane
  var SLOW_AGE_MS = 45 * 60 * 1000;    // rynek zamknięty (cena stara) → odpytuj ten symbol rzadko
  var SLOW_EVERY_MS = 90 * 1000;
  var JUMP = 0.25;                     // skok >25% między odczytami wymaga potwierdzenia drugim odczytem

  var YMAP = {
    NVDA: 'NVDA', ANT: 'ANT', TSLA: 'TSLA', META: 'META', AAPL: 'AAPL', QQQ: 'QQQ', SPY: 'SPY',
    ASML: 'ASML.AS', SAP: 'SAP.DE', 'SIE.DE': 'SIE.DE', SIE: 'SIE.DE',
    EURUSD: 'EURUSD=X', GBPUSD: 'GBPUSD=X', USDJPY: 'USDJPY=X'
  };
  var EUR_SYMS = { ASML: 1, SAP: 1, 'SIE.DE': 1, SIE: 1 };

  var Q = {};          // sym -> { px, ts, at, src, ccy }
  var BARS = {};       // sym -> [{ t,o,h,l,c,v,live,rt }]
  var HIST = {};       // sym -> true gdy mamy pełną historię (5d)
  var PEND = {};       // sym -> { px, n } potwierdzenie dużych skoków
  var LASTTRY = {};    // sym -> ts ostatniej próby (dla trybu wolnego)
  var busy = null;
  var lastTry = 0, okAt = 0, okCount = 0, total = 0, lastSrc = '—', lastErr = '';
  var workerDownUntil = 0, proxyI = 0;
  var lastRender = 0, seenN = -1, hookN = -1, lastHookAt = 0;
  var baseLast = null, baseNextBar = null;
  var started = false, startedAt = 0;

  function now() { return Date.now(); }
  function key(s) { return s === 'SIE' ? 'SIE.DE' : s; }
  function CFGv(k) { try { return global.CFG ? global.CFG[k] : undefined; } catch (e) { return undefined; } }

  function symList() {
    var out = [], seen = {}, list = global.SYMBOLS || [];
    for (var i = 0; i < list.length; i++) {
      var s = key(list[i].s);
      if (!YMAP[s] || seen[s]) continue;
      seen[s] = 1; out.push(s);
    }
    // EU najpierw — szybciej świeże ASML/SAP/SIE (wcześniej ginęły za US)
    out.sort(function (a, b) {
      var eu = { ASML: 1, SAP: 1, 'SIE.DE': 1, SIE: 1 };
      return (eu[b] ? 1 : 0) - (eu[a] ? 1 : 0);
    });
    return out;
  }

  // Domyślny adres Workera (wdrożenie jednym kliknięciem z folderu worker-quotes/): aplikacja sama go próbuje,
  // więc po wdrożeniu nic nie trzeba wpisywać. Gdy Worker nie istnieje, jest odkładany na 5 min i używamy Yahoo bezpośrednio.
  var DEFAULT_WORKER = 'https://btx-quotes.tomek-falek.workers.dev';
  var DEPLOY_URL = 'https://deploy.workers.cloudflare.com/?url=https://github.com/tomekfalek-cyber/BTX-daytrader/tree/main/worker-quotes';
  var DIAG = { worker: '', direct: '', proxy: '' };   // ostatni błąd każdego źródła (do czerwonego baneru)

  function workerBase() {
    var u = String(CFGv('workerUrl') || '').trim().replace(/\/+$/, '');
    return /^https?:\/\//i.test(u) ? u : DEFAULT_WORKER;
  }

  function intervalMs() {
    var c = +CFGv('rtSec');
    if (c >= 3 && c <= 120) return c * 1000;
    return (workerBase() && now() > workerDownUntil) ? 8000 : 15000;
  }

  /* ───────────── sieć ───────────── */
  async function fetchJson(url, ms, tag) {
    if (typeof fetch !== 'function') return null;
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, ms || 7000) : null;
    try {
      var r = await fetch(url, { mode: 'cors', credentials: 'omit', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined, headers: { Accept: 'application/json,text/plain,*/*' } });
      if (!r || !r.ok) { lastErr = 'HTTP ' + (r && r.status); if (tag) DIAG[tag] = lastErr; return null; }
      var txt = await r.text();
      var j = JSON.parse(txt);
      if (j && typeof j.contents === 'string') { try { j = JSON.parse(j.contents); } catch (e1) { return null; } }
      return j;
    } catch (e) { lastErr = (e && e.message) || String(e); if (tag) DIAG[tag] = lastErr; return null; }
    finally { if (t) clearTimeout(t); }
  }

  function yahooUrls(ysym, range) {
    var q = '/v8/finance/chart/' + encodeURIComponent(ysym) + '?interval=5m&range=' + range + '&includePrePost=false';
    var b1 = 'https://query1.finance.yahoo.com' + q;
    var b2 = 'https://query2.finance.yahoo.com' + q;
    var px = [
      function (u) { return 'https://corsproxy.io/?' + encodeURIComponent(u); },
      function (u) { return 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u); },
      function (u) { return 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u); }
    ];
    var list = [{ u: b1, src: 'yahoo' }, { u: b2, src: 'yahoo' }];
    for (var i = 0; i < px.length; i++) list.push({ u: px[(proxyI + i) % px.length](b1), src: 'yahoo-proxy' });
    return list;
  }

  // Yahoo chart → { px, ts, ccy, bars[] }
  function parseYahoo(j) {
    var r0 = j && j.chart && j.chart.result && j.chart.result[0];
    if (!r0) return null;
    var meta = r0.meta || {};
    var bars = [];
    var qd = r0.indicators && r0.indicators.quote && r0.indicators.quote[0];
    var ts = r0.timestamp || [];
    if (qd) {
      for (var i = 0; i < ts.length; i++) {
        var c = +(qd.close && qd.close[i]);
        if (!(c > 0)) continue;
        var o = +(qd.open && qd.open[i]) || c, h = +(qd.high && qd.high[i]) || Math.max(o, c), l = +(qd.low && qd.low[i]) || Math.min(o, c);
        bars.push({ t: ts[i] * 1000, o: o, h: Math.max(h, o, c), l: Math.min(l, o, c), c: c, v: +(qd.volume && qd.volume[i]) || 0 });
      }
    }
    var px = +meta.regularMarketPrice || 0;
    var tms = (+meta.regularMarketTime || 0) * 1000;
    if (!(px > 0) && bars.length) { px = bars[bars.length - 1].c; tms = bars[bars.length - 1].t; }
    if (!(px > 0)) return null;
    return { px: px, ts: tms || now(), ccy: String(meta.currency || '').toUpperCase(), bars: bars };
  }

  async function fromYahoo(sym) {
    var ys = YMAP[sym];
    var range = HIST[sym] ? '1d' : '5d';
    var urls = yahooUrls(ys, range);
    for (var i = 0; i < urls.length; i++) {
      var d = parseYahoo(await fetchJson(urls[i].u, 7000, urls[i].src === 'yahoo' ? 'direct' : 'proxy'));
      if (!d && urls[i].src === 'yahoo' && !DIAG.direct) DIAG.direct = 'brak danych';
      if (d) {
        d.src = urls[i].src;
        if (urls[i].src === 'yahoo-proxy') proxyI = (proxyI + 1) % 3;
        return d;
      }
    }
    return null;
  }

  // Worker: jedno zapytanie dla wszystkich symboli → { SYM: {px, ts, ccy, bars[]} }
  async function fromWorker(syms) {
    var base = workerBase();
    if (!base || now() < workerDownUntil) return null;
    var ys = syms.map(function (s) { return YMAP[s]; });
    var needHist = syms.some(function (s) { return !HIST[s]; });
    var j = await fetchJson(base + '/quotes?symbols=' + encodeURIComponent(ys.join(',')) + '&range=' + (needHist ? '5d' : '1d'), 9000, 'worker');
    if (!j || !j.quotes) { workerDownUntil = now() + 5 * 60 * 1000; if (!DIAG.worker) DIAG.worker = 'nie odpowiada'; return null; }
    DIAG.worker = '';
    var out = {};
    syms.forEach(function (s) {
      var q = j.quotes[YMAP[s]];
      if (q && q.px > 0) out[s] = { px: +q.px, ts: +q.ts || now(), ccy: String(q.ccy || '').toUpperCase(), bars: normBars(q.bars), src: 'worker' };
    });
    return out;
  }

  function normBars(a) {
    var out = [];
    (a || []).forEach(function (b) {
      if (!b) return;
      if (Array.isArray(b)) b = { t: b[0], o: b[1], h: b[2], l: b[3], c: b[4], v: b[5] };
      var c = +b.c; if (!(c > 0) || !(+b.t > 0)) return;
      var o = +b.o || c;
      out.push({ t: +b.t, o: o, h: Math.max(+b.h || c, o, c), l: Math.min(+b.l || c, o, c), c: c, v: +b.v || 0 });
    });
    return out;
  }

  /* ───────────── serie i ceny ───────────── */
  function accept(sym, d) {
    if (!d || !(d.px > 0)) return false;
    if (EUR_SYMS[sym] && d.ccy && d.ccy !== 'EUR') return false;      // zły listing (np. USD ADR)
    var prev = Q[sym];
    if (prev && prev.px > 0 && Math.abs(d.px / prev.px - 1) > JUMP) {
      var p = PEND[sym];
      if (p && Math.abs(d.px / p.px - 1) < 0.02) { delete PEND[sym]; }  // drugi zgodny odczyt → przyjmij
      else { PEND[sym] = { px: d.px, n: 1 }; return false; }
    } else { delete PEND[sym]; }
    return true;
  }

  function mergeBars(sym, d) {
    var map = {}, cur = BARS[sym] || [];
    var i, b;
    for (i = 0; i < cur.length; i++) map[cur[i].t] = cur[i];
    for (i = 0; i < d.bars.length; i++) { b = d.bars[i]; map[b.t] = { t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, live: true, rt: true }; }
    var arr = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b2) { return a.t - b2.t; });
    // tik nowszy niż ostatnia świeca Yahoo (Yahoo agreguje z opóźnieniem) → trwająca świeca z ceny ostatniej transakcji
    var last = arr[arr.length - 1];
    var tk = d.ts, px = d.px;
    if (last && tk >= last.t) {
      if (tk < last.t + BAR_MS) {
        last.c = px; last.h = Math.max(last.h, px); last.l = Math.min(last.l, px);
      } else if (now() - tk < 3 * 60 * 1000) {
        var bt = Math.floor(tk / BAR_MS) * BAR_MS;
        arr.push({ t: bt, o: last.c, h: Math.max(last.c, px), l: Math.min(last.c, px), c: px, v: 0, live: true, rt: true });
      }
    } else if (!last) {
      arr.push({ t: Math.floor((tk || now()) / BAR_MS) * BAR_MS, o: px, h: px, l: px, c: px, v: 0, live: true, rt: true });
    }
    if (arr.length > MAX_BARS) arr = arr.slice(arr.length - MAX_BARS);
    BARS[sym] = arr;
    if (d.bars.length >= 20) HIST[sym] = true;
  }

  function applyQuote(sym, d) {
    if (!accept(sym, d)) return false;
    mergeBars(sym, d);
    Q[sym] = { px: d.px, ts: d.ts || now(), at: now(), src: d.src, ccy: d.ccy };
    return true;
  }

  // Wpisuje prawdę RT do struktur, z których czyta reszta aplikacji.
  function commit(syms) {
    var ST = global.ST; if (!ST) return;
    ST.series = ST.series || {}; ST.liveSource = ST.liveSource || {};
    (syms || Object.keys(Q)).forEach(function (sym) {
      var q = Q[sym], bars = BARS[sym];
      if (!q || !bars || bars.length < 5) return;
      ST.series[sym] = bars.slice();
      if (sym === 'SIE.DE') ST.series.SIE = ST.series[sym];
      ST.liveSource[sym] = q.at; if (sym === 'SIE.DE') ST.liveSource.SIE = q.at;
      try { (global.SYMBOLS || []).forEach(function (m) { if (key(m.s) === sym) m.b = q.px; }); } catch (e1) {}
      try {
        [sym, sym === 'SIE.DE' ? 'SIE' : null].forEach(function (k) { if (k && ST.pos && ST.pos[k]) ST.pos[k].cp = q.px; });
      } catch (e2) {}
      try { if (global.BTX_LIVE && global.BTX_LIVE.info) global.BTX_LIVE.info[sym] = { ok: true, price: q.px, barC: q.px, barT: q.ts, fetchedAt: q.at, err: '', src: q.src, ccy: q.ccy }; } catch (e3) {}
      // Bramki openPos w btx-live-truth.js i btx-all-quotes.js sprawdzają WŁASNE obiekty Q ("brak świeżej LIVE — nie otwieram").
      // Skoro RT wyłącza ich odświeżanie, musi je sam zasilać — inaczej bot nigdy nie otworzyłby pozycji.
      var qq = { px: q.px, ccy: q.ccy, src: q.src, at: q.at, live: true, ts: q.ts, bars: bars };
      // trzecia bramka (EU: ASML/SAP/SIE) czyta BTX_XTB_PRICE.prices w xtb-price-align.js
      try {
        var xp = global.BTX_XTB_PRICE && global.BTX_XTB_PRICE.prices;
        if (xp) { var xo = { px: q.px, ccy: q.ccy, src: q.src, at: q.at, live: true }; xp[sym] = xo; if (sym === 'SIE.DE') xp.SIE = xo; }
      } catch (e5) {}
      [global.BTX_ALL_QUOTES, global.BTX_LIVE_TRUTH].forEach(function (mod) {
        try {
          if (!mod || !mod.Q) return;
          var o = { px: qq.px, ccy: qq.ccy || (mod.SPEC && mod.SPEC[sym] && mod.SPEC[sym].ccy), src: qq.src, at: qq.at, live: true, ts: qq.ts, bars: qq.bars, mkt: mod.SPEC && mod.SPEC[sym] && mod.SPEC[sym].mkt };
          mod.Q[sym] = o;
          if (sym === 'SIE.DE') mod.Q.SIE = o;
        } catch (e4) {}
      });
    });
    ST.lastLiveTs = now();
    okAt = now();   // dane RT właśnie zastosowane → starsze odświeżacze (guardy isFresh) mają odpuścić
  }

  // Przywraca prawdziwe świece (usuwa syntetyczne dokładki z cycle()/nextBar()).
  function sync() {
    var ST = global.ST; if (!ST || !ST.series) return;
    Object.keys(BARS).forEach(function (sym) {
      if (!Q[sym] || BARS[sym].length < 5) return;
      ST.series[sym] = BARS[sym].slice();
      if (sym === 'SIE.DE') ST.series.SIE = ST.series[sym];
    });
  }

  function redraw(force) {
    var t = now();
    if (!force && t - lastRender < 1500) return;
    lastRender = t;
    try { if (typeof global.render === 'function') global.render(); else if (typeof global.drawCandles === 'function') global.drawCandles(); } catch (e) {}
    badge();
  }

  /* ───────────── odświeżanie ───────────── */
  function due(sym) {
    var q = Q[sym];
    if (!q) return true;
    if (now() - q.ts > SLOW_AGE_MS) return now() - (LASTTRY[sym] || 0) >= SLOW_EVERY_MS; // rynek zamknięty
    return true;
  }

  function refreshAll(force) {
    if (busy) return busy;
    var all = symList();
    var syms = force ? all : all.filter(due);
    total = all.length;
    if (!syms.length) return Promise.resolve({ ok: 0, fail: 0 });
    lastTry = now();
    busy = (async function () {
      var ok = 0, fail = 0, applied = [];
      try {
        var wk = await fromWorker(syms);
        var rest = [];
        syms.forEach(function (s) {
          LASTTRY[s] = now();
          if (wk && wk[s] && applyQuote(s, wk[s])) { ok++; applied.push(s); lastSrc = 'worker'; }
          else rest.push(s);
        });
        await Promise.all(rest.map(async function (s) {
          var d = null;
          try { d = await fromYahoo(s); } catch (e) { d = null; }
          if (d && applyQuote(s, d)) { ok++; applied.push(s); lastSrc = d.src; DIAG[d.src === 'yahoo' ? 'direct' : 'proxy'] = ''; }
          else fail++;
        }));
        if (ok > 0) { okAt = now(); commit(applied); redraw(false); }
        okCount = Object.keys(Q).filter(function (s) { return now() - Q[s].at < FRESH_MS; }).length;
      } finally { busy = null; }
      return { ok: ok, fail: fail };
    })();
    return busy;
  }

  function isFresh(maxAgeMs) { return okAt > 0 && now() - okAt < (maxAgeMs || 60000); }

  /* ───────────── nakładki (na samej górze) ───────────── */
  function rtLast(s) {
    var k = key(s), q = Q[k];
    if (q && BARS[k] && now() - q.at < FRESH_MS) {
      var px = q.px;
      return { t: q.ts || q.at, o: px, h: px, l: px, c: px, v: 0, live: true, src: q.src, rt: true };
    }
    return baseLast ? baseLast.apply(this, arguments) : null;
  }
  rtLast.__rt = true; rtLast.__priceGuard = true; rtLast.__truth4 = true;

  function rtNextBar(m, prevBar) {
    var k = m && key(m.s), q = k && Q[k];
    if (q && BARS[k] && now() - q.at < FRESH_MS) {
      // cycle() i tak to dopisze i usunie sync(): zwracamy duplikat ostatniej świecy zamiast losowej/syntetycznej
      var b = BARS[k][BARS[k].length - 1];
      return { t: b.t, o: b.c, h: b.c, l: b.c, c: b.c, v: 0, live: true, syn: true };
    }
    return baseNextBar ? baseNextBar.apply(this, arguments) : prevBar;
  }
  rtNextBar.__rt = true; rtNextBar.__priceGuard = true; rtNextBar.__aq = true;

  function install() {
    if (typeof global.last === 'function' && global.last !== rtLast) {
      if (!baseLast) baseLast = global.last;
      global.last = rtLast;
    }
    if (typeof global.nextBar === 'function' && global.nextBar !== rtNextBar) {
      if (!baseNextBar) baseNextBar = global.nextBar;
      global.nextBar = rtNextBar;
    }
  }

  function hookCycle() {
    if (typeof global.cycle !== 'function' || global.cycle.__rt) return;
    var prev = global.cycle;
    var w = function () {
      sync();
      var r;
      try { r = prev.apply(this, arguments); }
      finally { sync(); hookN = global.ST ? global.ST.n : -1; }
      if (r && typeof r.then === 'function') {
        r.then(function () { hookN = global.ST ? global.ST.n : -1; sync(); redraw(true); }, function () { sync(); });
      } else redraw(true);
      // kolejne odświeżenie od razu po skanie (dane na następny skan / wykres)
      try { refreshAll(false); } catch (e) {}
      return r;
    };
    w.__rt = true;
    global.cycle = w;
  }

  /* ───────────── pętla i status ───────────── */
  function loop() {
    try {
      install();
      sync();
      var ST = global.ST;
      // jeśli ktoś nadpisał cycle() po nas: wykryj skan, którego nie obsłużyliśmy
      if (ST && typeof ST.n === 'number') {
        if (seenN >= 0 && ST.n !== seenN && ST.n !== hookN && now() - lastHookAt > 60000) {
          lastHookAt = now();
          try { if (!global.cycle.__rt) hookCycle(); } catch (e0) {}
        }
        seenN = ST.n;
      }
      var iv = document.hidden ? Math.max(intervalMs(), HIDDEN_MS) : intervalMs();
      if (!busy && now() - lastTry >= iv) refreshAll(false);
      banner();
    } catch (e) {}
  }


  // Czerwony baner na górze: gdy ceny NIE są na żywo, użytkownik ma to widzieć od razu (a nie tylko w małej plakietce).
  function humanErr(e) {
    e = String(e || '');
    if (!e) return 'brak odpowiedzi';
    if (/failed to fetch|networkerror|load failed|cors/i.test(e)) return 'zablokowane przez przeglądarkę (CORS/sieć)';
    if (/abort/i.test(e)) return 'przekroczono czas';
    return e;
  }
  function bannerState() {
    var t = now();
    if (!startedAt || t - startedAt < 15000) return null;            // rozruch
    var list = symList(), fresh = 0;
    list.forEach(function (s) { var q = Q[s]; if (q && t - q.at < 3 * 60 * 1000) fresh++; });
    if (list.length && fresh >= Math.ceil(list.length * 0.5)) return null;
    return { fresh: fresh, total: list.length };
  }
  function banner() {
    try {
      if (typeof document === 'undefined' || !document.body) return null;
      var st = bannerState();
      var el = document.getElementById('btx-rt-banner');
      if (!st) { if (el) el.style.display = 'none'; return null; }
      if (!el) {
        el = document.createElement('div');
        el.id = 'btx-rt-banner';
        el.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;padding:8px 14px;background:#b91c1c;color:#fff;font:600 13px/1.4 Inter,system-ui,sans-serif;text-align:center;box-shadow:0 2px 10px rgba(0,0,0,.5)';
        document.body.appendChild(el);
      }
      var why = [];
      if (DIAG.worker) why.push('Worker: ' + humanErr(DIAG.worker));
      if (DIAG.direct) why.push('Yahoo bezpośrednio: ' + humanErr(DIAG.direct));
      if (DIAG.proxy) why.push('proxy: ' + humanErr(DIAG.proxy));
      var msg = '⚠ CENY NIE SĄ NA ŻYWO (' + st.fresh + '/' + st.total + ' symboli świeżych) — wykresy są nieaktualne, a bot nie otworzy nowych pozycji.';
      el.innerHTML = msg + (why.length ? '<div style="font-weight:400;font-size:12px;opacity:.95">' + why.join(' · ') + '</div>' : '') +
        '<div style="font-weight:400;font-size:12px">Naprawa: <a href="' + DEPLOY_URL + '" target="_blank" rel="noopener" style="color:#fde68a;font-weight:700">wdróż Worker jednym kliknięciem</a> (nazwa „btx-quotes”) — albo wpisz jego adres w Ustawienia → Worker URL.</div>';
      el.style.display = 'block';
      return st;
    } catch (e) { return null; }
  }

  function badge() {
    try {
      if (typeof document === 'undefined' || !document.body) return;
      var el = document.getElementById('btx-rt-badge');
      if (!el) {
        el = document.createElement('div');
        el.id = 'btx-rt-badge';
        el.style.cssText = 'position:fixed;bottom:10px;left:10px;z-index:9998;padding:5px 9px;border-radius:8px;font:11px/1.3 Inter,system-ui,sans-serif;background:rgba(15,23,42,.9);border:1px solid rgba(148,163,184,.35);color:#cbd5e1;pointer-events:auto;cursor:default';
        document.body.appendChild(el);
      }
      var list = symList(), fresh = 0, rows = [];
      list.forEach(function (s) {
        var q = Q[s]; if (!q) { rows.push(s + ': brak'); return; }
        var age = Math.round((now() - q.at) / 1000), mk = Math.round((now() - q.ts) / 60000);
        if (now() - q.at < 2 * intervalMs() + 5000) fresh++;
        rows.push(s + ' ' + q.px + ' [' + q.src + '] pobr. ' + age + 's temu' + (mk > 20 ? ' · notowanie sprzed ' + mk + ' min (rynek zamknięty?)' : ''));
      });
      var col = fresh === list.length && list.length ? '#34d399' : (fresh > 0 ? '#fbbf24' : '#f87171');
      var d = new Date(okAt || now());
      var hh = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2);
      el.innerHTML = '<span style="color:' + col + '">●</span> RT ' + fresh + '/' + list.length + ' · ' + lastSrc + ' · ' + (okAt ? hh : 'brak danych');
      el.title = rows.join('\n') + (lastErr ? '\nOstatni błąd: ' + lastErr : '');
    } catch (e) {}
  }

  function start() {
    if (started) return; started = true; startedAt = now();
    install(); hookCycle();
    refreshAll(true);
    setInterval(loop, 1000);
    badge();
  }

  global.BTX_RT = {
    Q: Q, BARS: BARS,
    refresh: function (force) { return refreshAll(force !== false); },
    isFresh: isFresh,
    isSymFresh: function (sym, maxAgeMs) {
      var q = Q[key(sym)];
      return !!(q && q.px > 0 && now() - q.at < (maxAgeMs || 120000));
    },
    sync: sync,
    status: function () { return { okAt: okAt, ok: okCount, total: total, src: lastSrc, err: lastErr, workerDownUntil: workerDownUntil }; },
    active: function () { return okAt > 0 && now() - okAt < FRESH_MS; },
    _start: start, _banner: banner, _diag: DIAG, _humanErr: humanErr, _parseYahoo: parseYahoo, _applyQuote: applyQuote, _commit: commit, _install: install, _hookCycle: hookCycle
  };

  // start po inicjalizacji pozostałych modułów (price-guard/live-truth instalują się po ~400 ms; strategy-pro ~24 s)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(start, 3000); });
  else setTimeout(start, 3000);
})(typeof window !== 'undefined' ? window : globalThis);
