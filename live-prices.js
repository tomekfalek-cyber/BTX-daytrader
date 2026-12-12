/**
 * Prawdziwe ceny LIVE (Twelve Data) — jedno zrodlo prawdy o swiezosci danych.
 */
(function (global) {
  'use strict';

  function orderedSymbols() {
    if (global.__BTX_LIVE_ORDER && global.__BTX_LIVE_ORDER.length) return global.__BTX_LIVE_ORDER.slice();
    return (global.SYMBOLS || []).map(function (m) { return m.s; });
  }

  if (global.BTX_LIVE) return;

  var FRESH_MS = 5 * 60 * 1000;
  var BAR_MAX_AGE_MS = 8 * 60 * 1000;
  var MIN_GAP_MS = 8600;
  var PER_MIN = 7;
  var DAY_LIMIT = 780;
  var BUDGET_LS = 'btx_live_budget';
  var KEY_LS = 'btx_twelve_key';

  // mic_code = ISO 10383. US: NASDAQ; EU: XAMS/XETR (nie Euronext — zly listing ADR).
  var TD_MAP = {
    'ANT': { symbol: 'ANT', exchange: 'NASDAQ', expectCcy: 'USD' },
    'NVDA': { symbol: 'NVDA', exchange: 'NASDAQ', expectCcy: 'USD' },
    'TSLA': { symbol: 'TSLA', exchange: 'NASDAQ', expectCcy: 'USD' },
    'META': { symbol: 'META', exchange: 'NASDAQ', expectCcy: 'USD' },
    'AAPL': { symbol: 'AAPL', exchange: 'NASDAQ', expectCcy: 'USD' },
    'QQQ': { symbol: 'QQQ', exchange: 'NASDAQ', expectCcy: 'USD' },
    'SPY': { symbol: 'SPY', exchange: 'NYSE', expectCcy: 'USD' },
    'EURUSD': { symbol: 'EUR/USD', expectCcy: 'USD' },
    'GBPUSD': { symbol: 'GBP/USD', expectCcy: 'USD' },
    'USDJPY': { symbol: 'USD/JPY', expectCcy: 'JPY' },
    'AUDUSD': { symbol: 'AUD/USD', expectCcy: 'USD' },
    'XAUUSD': { symbol: 'XAU/USD', expectCcy: 'USD' },
    'SIE.DE': { symbol: 'SIE', mic: 'XETR', exchange: 'XETR', expectCcy: 'EUR' },
    'SAP': { symbol: 'SAP', mic: 'XETR', exchange: 'XETR', expectCcy: 'EUR' },
    'ASML': { symbol: 'ASML', mic: 'XAMS', exchange: 'XAMS', expectCcy: 'EUR' }
  };

  function resolveTd(sym) {
    var p = Object.assign({}, TD_MAP[sym] || { symbol: sym });
    try {
      var list = (global.BTX_SYMBOLS && global.BTX_SYMBOLS.list) || global.SYMBOLS || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i].s === sym) {
          if (list[i].tdMic) p = Object.assign({}, p, { mic: list[i].tdMic, symbol: list[i].td || p.symbol });
          if (list[i].td) p.symbol = list[i].td;
          if (list[i].ccy) p.expectCcy = list[i].ccy;
          break;
        }
      }
    } catch (e) {}
    return p;
  }

  function tdParams(p) {
    var q = '';
    if (p.mic) q += '&mic_code=' + encodeURIComponent(p.mic);
    else if (p.exchange) q += '&exchange=' + encodeURIComponent(p.exchange);
    return q;
  }

  var REFRESH_MIN = { US: 5, EU: 5, FX: 5 };

  var info = {};
  var reqTimes = [];
  var cooldownUntil = 0;
  var lastReq = 0;
  var busy = false;

  function now() { return Date.now(); }
  function today() { return new Date().toISOString().slice(0, 10); }

  function budget() {
    var b = { day: today(), n: 0 };
    try {
      var r = JSON.parse(localStorage.getItem(BUDGET_LS) || 'null');
      if (r && r.day === b.day) b = r;
    } catch (e) {}
    return b;
  }
  function bumpBudget() {
    var b = budget();
    b.n++;
    try { localStorage.setItem(BUDGET_LS, JSON.stringify(b)); } catch (e) {}
  }

  function getKey() {
    var ids = ['btx-tdkey-main', 'set-tdkey', 'td-key', 'twelve-key', 'set-twelve'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && String(el.value || '').trim()) return String(el.value).trim();
    }
    var keys = ['btx_twelve_key', 'BTX_TWELVE_KEY', 'twelve_key', 'tdKey', 'btx_td_key'];
    for (var k = 0; k < keys.length; k++) {
      try {
        var v = localStorage.getItem(keys[k]);
        if (v && String(v).trim()) return String(v).trim();
      } catch (e) {}
    }
    try {
      var raw = localStorage.getItem('btx_v4');
      if (raw) {
        var o = JSON.parse(raw);
        var c = o && o.CFG;
        if (c && (c.tdKey || c.twelveKey || c.apiKey)) return String(c.tdKey || c.twelveKey || c.apiKey).trim();
      }
    } catch (e2) {}
    var C = global.CFG || {};
    var c2 = C.tdKey || C.twelveKey || C.apiKey;
    if (c2 && String(c2).trim()) return String(c2).trim();
    return '';
  }

  function symMeta(sym) {
    var list = global.SYMBOLS || [];
    for (var i = 0; i < list.length; i++) if (list[i].s === sym) return list[i];
    return null;
  }

  function sessionOpen(mkt) {
    try { if (typeof global.sessionOpen === 'function') return !!global.sessionOpen(mkt); } catch (e) {}
    return true;
  }

  function slog(msg, cls) { try { if (typeof global.log === 'function') global.log(msg, cls || 'i'); } catch (e) {} }

  function parseUtc(dt) {
    var s = String(dt || '').trim();
    if (!s) return NaN;
    if (s.length <= 10) s += ' 00:00:00';
    return Date.parse(s.replace(' ', 'T') + 'Z');
  }

  function checkLimits() {
    var t = now();
    reqTimes = reqTimes.filter(function (x) { return t - x < 60000; });
    if (t < cooldownUntil) throw new Error('limit zapytan Twelve — pauza ' + Math.ceil((cooldownUntil - t) / 1000) + ' s');
    if (reqTimes.length >= PER_MIN) throw new Error('limit 8 zapytan/min — odczekaj chwile');
    if (budget().n >= DAY_LIMIT) throw new Error('wyczerpany dzienny limit Twelve (' + DAY_LIMIT + ')');
  }

  async function fetchTwelve(sym) {
    var key = getKey();
    if (!key) {
      info[sym] = Object.assign(info[sym] || {}, { ok: false, err: 'brak klucza Twelve', errAt: now() });
      throw new Error('Brak klucza Twelve Data (Ustawienia)');
    }
    var force = !!(arguments[1] && arguments[1].force);
    var cur = info[sym];
    if (!force && cur && cur.ok && cur.fetchedAt) {
      var m0 = symMeta(sym);
      if (now() - cur.fetchedAt < 45000 || (m0 && !sessionOpen(m0.mkt))) return (global.ST && global.ST.series && global.ST.series[sym]) || [];
    }
    checkLimits();
    var p = resolveTd(sym);
    var url = 'https://api.twelvedata.com/time_series?symbol=' + encodeURIComponent(p.symbol) +
      tdParams(p) +
      '&interval=5min&outputsize=400&timezone=Exchange&apikey=' + encodeURIComponent(key);
    reqTimes.push(now());
    lastReq = now();
    bumpBudget();
    var j;
    try {
      var r = await fetch(url);
      j = await r.json();
    } catch (e) {
      info[sym] = Object.assign(info[sym] || {}, { ok: false, err: 'siec: ' + (e.message || e), errAt: now() });
      throw e;
    }
    if (!j || j.status === 'error' || !j.values || !j.values.length) {
      var msg = (j && j.message) || 'brak danych';
      var code = j && j.code;
      if (code === 429 || /run out of API credits|per minute/i.test(msg)) cooldownUntil = now() + 65000;
      var permanent = code === 400 || code === 401 || code === 403 || code === 404 || /plan|symbol|not found|exchange/i.test(msg);
      info[sym] = Object.assign(info[sym] || {}, { ok: false, err: msg, errAt: now(), permanent: permanent && code !== 429 });
      slog('Twelve [' + sym + ']: ' + msg, 'r');
      throw new Error('Twelve [' + sym + ']: ' + msg);
    }
    if (p.expectCcy && j.meta && j.meta.currency && String(j.meta.currency).toUpperCase() !== String(p.expectCcy).toUpperCase()) {
      var ccyMsg = 'zly listing: currency=' + j.meta.currency + ' (oczekiwano ' + p.expectCcy + ', mic=' + (p.mic || p.exchange || '?') + ')';
      info[sym] = Object.assign(info[sym] || {}, { ok: false, err: ccyMsg, errAt: now(), permanent: false });
      slog('Twelve [' + sym + ']: ' + ccyMsg, 'r');
      throw new Error('Twelve [' + sym + ']: ' + ccyMsg);
    }
    var bars = [];
    for (var i = j.values.length - 1; i >= 0; i--) {
      var v = j.values[i];
      var b = { t: parseUtc(v.datetime), o: +v.open, h: +v.high, l: +v.low, c: +v.close, v: +(v.volume || 0) };
      if (isFinite(b.t) && b.o > 0 && b.h > 0 && b.l > 0 && b.c > 0) bars.push(b);
    }
    if (bars.length < 20) {
      info[sym] = Object.assign(info[sym] || {}, { ok: false, err: 'za malo swiec (' + bars.length + ')', errAt: now() });
      throw new Error('Twelve [' + sym + ']: za malo swiec');
    }
    /* ASML (XAMS) zwykle >500 EUR. SAP/SIE (XETR) ~150–350 EUR — NIE wolno ich odrzucać tym filtrem (to psuło LIVE SAP). */
    if (sym === 'ASML' && bars[bars.length - 1].c > 0 && bars[bars.length - 1].c < 500) {
      var lowMsg = 'podejrzana cena ASML ' + bars[bars.length - 1].c + ' (oczekiwano listing XAMS EUR ~1000+)';
      info[sym] = Object.assign(info[sym] || {}, { ok: false, err: lowMsg, errAt: now(), permanent: false });
      slog('Twelve [' + sym + ']: ' + lowMsg, 'r');
      throw new Error('Twelve [' + sym + ']: ' + lowMsg);
    }
    var ST = global.ST;
    if (ST) {
      ST.series = ST.series || {};
      ST.series[sym] = bars;
      ST.liveSource = ST.liveSource || {};
      ST.liveSource[sym] = now();
    }
    var last = bars[bars.length - 1];
    var displayPx = last.c;
    var quoteSrc = 'bar5m';
    try {
      if (budget().n < DAY_LIMIT - 2 && now() >= cooldownUntil) {
        var qUrl = 'https://api.twelvedata.com/quote?symbol=' + encodeURIComponent(p.symbol) +
          tdParams(p) +
          '&apikey=' + encodeURIComponent(key);
        reqTimes.push(now()); lastReq = now(); bumpBudget();
        var qj = await (await fetch(qUrl)).json();
        if (qj && qj.status !== 'error') {
          if (!(p.expectCcy && qj.currency && String(qj.currency).toUpperCase() !== String(p.expectCcy).toUpperCase())) {
            var qp = +(qj.close || qj.price || qj.last || 0);
            if (!(qp > 0) && qj.bid && qj.ask) qp = (+qj.bid + +qj.ask) / 2;
            if (qp > 0 && !(sym === 'ASML' && qp < 500)) {
              displayPx = qp; quoteSrc = 'quote';
            }
          }
        } else if (qj && (qj.code === 429 || /per minute|credits/i.test(qj.message || ''))) {
          cooldownUntil = now() + 65000;
        }
      }
    } catch (eQ) {}
    info[sym] = { ok: true, price: displayPx, barC: last.c, barT: last.t, fetchedAt: now(), err: '', src: quoteSrc, ccy: (j.meta && j.meta.currency) || p.expectCcy || '' };
    if (ST) {
      ST.lastLiveTs = now();
      try {
        if (ST.pos && ST.pos[sym]) ST.pos[sym].cp = displayPx;
      } catch (eP) {}
    }
    return bars;
  }

  async function fetchHistory(sym, size) {
    var key = getKey();
    if (!key) throw new Error('Brak klucza Twelve Data (Ustawienia)');
    checkLimits();
    var p = resolveTd(sym);
    var url = 'https://api.twelvedata.com/time_series?symbol=' + encodeURIComponent(p.symbol) +
      tdParams(p) +
      '&interval=5min&outputsize=' + (size || 5000) + '&timezone=Exchange&apikey=' + encodeURIComponent(key);
    reqTimes.push(now()); lastReq = now(); bumpBudget();
    var j = await (await fetch(url)).json();
    if (!j || j.status === 'error' || !j.values || !j.values.length) {
      if (j && (j.code === 429 || /per minute|credits/i.test(j.message || ''))) cooldownUntil = now() + 65000;
      throw new Error('Twelve [' + sym + ']: ' + ((j && j.message) || 'brak danych'));
    }
    var bars = [];
    for (var i = j.values.length - 1; i >= 0; i--) {
      var v = j.values[i];
      var b = { t: parseUtc(v.datetime), o: +v.open, h: +v.high, l: +v.low, c: +v.close, v: +(v.volume || 0) };
      if (isFinite(b.t) && b.o > 0 && b.h > 0 && b.l > 0 && b.c > 0) bars.push(b);
    }
    return bars;
  }

  function providerIsTwelve() {
    var p = String((global.CFG && global.CFG.provider) || 'twelve');
    return p === 'twelve';
  }

  function refreshMs(m) {
    var base = (REFRESH_MIN[m.mkt] || 5) * 60000;
    var used = budget().n / DAY_LIMIT;
    if (used > 0.9) return base * 2;
    return base;
  }

  function pickNext() {
    var list = global.SYMBOLS || [];
    var t = now();
    var best = null, bestScore = -1;
    for (var i = 0; i < list.length; i++) {
      var m = list[i], inf = info[m.s];
      if (inf && inf.permanent && t - inf.errAt < 6 * 3600000) continue;
      if (inf && !inf.ok && inf.errAt && t - inf.errAt < 60000) continue;
      if (!sessionOpen(m.mkt) && inf && inf.ok) continue;
      try { var C0 = global.BTX_STRATEGY_CORE; if (C0 && inf && inf.ok && !C0.inSession(m.mkt || 'FX', t)) continue; } catch (e0) {}
      var age = inf && inf.fetchedAt ? t - inf.fetchedAt : Infinity;
      var needFast = false;
      try {
        if (global.ST && global.ST.pos && global.ST.pos[m.s]) needFast = true;
      } catch (e1) {}
      var score = age + (needFast ? 600000 : 0);
      if (score > bestScore) { bestScore = score; best = m; }
    }
    return best;
  }


  /* ── Yahoo quote (równolegle, bez limitu Twelve) — aktualna cena na skan ── */
  function yahooSymbol(sym) {
    var p = resolveTd(sym);
    var map = {
      NVDA: 'NVDA', ANT: 'ANT', TSLA: 'TSLA', META: 'META', AAPL: 'AAPL', QQQ: 'QQQ', SPY: 'SPY',
      ASML: 'ASML.AS', SAP: 'SAP.DE', 'SIE.DE': 'SIE.DE', SIE: 'SIE.DE',
      EURUSD: 'EURUSD=X', GBPUSD: 'GBPUSD=X', USDJPY: 'USDJPY=X'
    };
    return map[sym] || (p.mic === 'XETR' ? (p.symbol + '.DE') : (p.mic === 'XAMS' ? (p.symbol + '.AS') : p.symbol));
  }

  async function fetchYahooPrice(sym) {
    var ysym = yahooSymbol(sym);
    var urls = [
      'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(ysym) + '?interval=1m&range=1d',
      'https://corsproxy.io/?' + encodeURIComponent('https://query1.finance.yahoo.com/v8/finance/chart/' + ysym + '?interval=1m&range=1d'),
      'https://api.allorigins.win/raw?url=' + encodeURIComponent('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(ysym) + '?interval=1m&range=1d')
    ];
    var lastErr = null;
    for (var u = 0; u < urls.length; u++) {
      try {
        var r = await fetch(urls[u], { headers: { 'Accept': 'application/json' } });
        if (!r.ok) { lastErr = 'HTTP ' + r.status; continue; }
        var d = await r.json();
        var res = d && d.chart && d.chart.result && d.chart.result[0];
        if (!res || !res.meta) { lastErr = 'brak meta'; continue; }
        var px = +(res.meta.regularMarketPrice || res.meta.postMarketPrice || 0);
        if (!(px > 0) && res.indicators && res.indicators.quote && res.indicators.quote[0]) {
          var c = res.indicators.quote[0].close || [];
          for (var i = c.length - 1; i >= 0; i--) if (c[i] != null && +c[i] > 0) { px = +c[i]; break; }
        }
        if (!(px > 0)) { lastErr = 'px=0'; continue; }
        // ASML sanity only
        if (sym === 'ASML' && px < 500) { lastErr = 'ASML too low'; continue; }
        return { px: px, src: 'yahoo', ccy: res.meta.currency || '', ts: now() };
      } catch (e) { lastErr = e.message || String(e); }
    }
    throw new Error(lastErr || 'yahoo fail');
  }

  function applyLivePrice(sym, px, src) {
    if (!(px > 0)) return false;
    var ST = global.ST;
    if (ST) {
      ST.series = ST.series || {};
      ST.liveSource = ST.liveSource || {};
      var bars = ST.series[sym];
      if (bars && bars.length) {
        var last = bars[bars.length - 1];
        last.c = px;
        last.h = Math.max(last.h || px, px);
        last.l = Math.min(last.l || px, px);
        last.live = true;
        last.src = src || 'live';
      } else {
        // minimal series so evaluate has price; full history filled later by Twelve
        var seed = px;
        bars = [];
        for (var i = 0; i < 40; i++) bars.push({ t: now() - (40 - i) * 300000, o: seed, h: seed, l: seed, c: seed, v: 0, live: true, src: src });
        ST.series[sym] = bars;
      }
      ST.liveSource[sym] = now();
      try { if (ST.pos && ST.pos[sym]) ST.pos[sym].cp = px; } catch (e0) {}
    }
    var p = resolveTd(sym);
    info[sym] = {
      ok: true, price: px, barC: px, barT: now(), fetchedAt: now(),
      err: '', src: src || 'live', ccy: (p && p.expectCcy) || ''
    };
    return true;
  }

  /**
   * Obowiązkowe odświeżenie WSZYSTKICH instrumentów przed skanem.
   * 1) Yahoo równolegle (aktualna cena)
   * 2) Twelve time_series force dla braków serii / co N skanów
   */
  async function refreshAllForScan() {
    if (global.BTX_RT && global.BTX_RT.isFresh && global.BTX_RT.isFresh(60000)) return { ok: 0, fail: 0, details: ["rt"] }; // BTX_RT jest autorytatywnym źródłem cen/świec
    var list = global.SYMBOLS || [];
    if (!list.length) return { ok: 0, fail: 0 };
    var ok = 0, fail = 0, details = [];
    // Phase 1: parallel Yahoo
    await Promise.all(list.map(async function (m) {
      try {
        var q = await fetchYahooPrice(m.s);
        if (applyLivePrice(m.s, q.px, 'yahoo')) {
          ok++;
          details.push(m.s + '=' + q.px);
        } else { fail++; }
      } catch (e) {
        fail++;
        details.push(m.s + ':fail');
      }
    }));
    // Phase 2: Twelve series for symbols without enough bars (evaluate needs 30+)
    if (getKey() && now() >= cooldownUntil) {
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        var bars = global.ST && global.ST.series && global.ST.series[m.s];
        var needSeries = !bars || bars.length < 30;
        var inf = info[m.s];
        var seriesStale = inf && inf.src === 'yahoo' && needSeries;
        if (!needSeries && !seriesStale) continue;
        if (now() < cooldownUntil) break;
        try {
          if (now() - lastReq < 900) await new Promise(function (r) { setTimeout(r, 900); });
          await fetchTwelve(m.s, { force: true });
          ok++;
        } catch (e2) {
          // leave yahoo price if any
        }
      }
    }
    try {
      slog('SCAN prices LIVE ' + ok + '/' + list.length + (fail ? ' (fail ' + fail + ')' : ''), ok === list.length ? 'g' : 'i');
    } catch (e3) {}
    try { if (typeof global.render === 'function') global.render(); } catch (e4) {}
    return { ok: ok, fail: fail, details: details };
  }

  var wraps = 0;
  var scanBusy = false;

  function installGuards() {
    wraps++;
    // Wrap cycle: KAŻDY skan zaczyna od świeżych cen wszystkich instrumentów
    if (typeof global.cycle === 'function' && !global.cycle.__btxScanPrices) {
      var prevCycle = global.cycle;
      global.cycle = function () {
        var ctx = this, args = arguments;
        if (scanBusy) {
          // unikaj nakładania; i tak odpal poprzedni cycle po odświeżeniu w toku
          return prevCycle.apply(ctx, args);
        }
        scanBusy = true;
        var p = refreshAllForScan();
        // cycle może być sync — odpal po odświeżeniu
        return Promise.resolve(p).then(function () {
          try { return prevCycle.apply(ctx, args); }
          finally { scanBusy = false; }
        }).catch(function () {
          scanBusy = false;
          try { return prevCycle.apply(ctx, args); } catch (e) {}
        });
      };
      global.cycle.__btxScanPrices = true;
      try { slog('SCAN: odświeżanie cen wszystkich symboli włączone przed każdym cyklem', 'g'); } catch (e) {}
    }
  }

  async function tick() {
    if (busy || document.hidden) return;
    if (global.BTX_RT && global.BTX_RT.isFresh && global.BTX_RT.isFresh(150000)) return; // BTX_RT jest autorytatywnym źródłem cen/świec
    // Background: keep rotating Twelve history; scan uses Yahoo+force
    if (!providerIsTwelve()) return;
    var m = pickNext();
    if (!m) return;
    var inf = info[m.s];
    if (inf && inf.ok && now() - inf.fetchedAt < refreshMs(m)) return;
    if (now() - lastReq < MIN_GAP_MS) return;
    busy = true;
    try {
      await fetchTwelve(m.s);
    } catch (e) {
      slog('LIVE ' + m.s + ': ' + (e.message || e), 'r');
    } finally {
      busy = false;
    }
  }


  function status(m) {
    var inf = info[m.s] || {};
    var t = now();
    if (!inf.ok) return { ok: false, why: inf.err || 'brak danych' };
    if (t - inf.fetchedAt > FRESH_MS) return { ok: false, why: 'dane sprzed ' + Math.round((t - inf.fetchedAt) / 60000) + ' min' + (inf.err ? ' (' + inf.err + ')' : '') };
    if (sessionOpen(m.mkt) && t - inf.barT > BAR_MAX_AGE_MS) return { ok: false, why: 'ostatnia swieca sprzed ' + Math.round((t - inf.barT) / 60000) + ' min' };
    return { ok: true, why: '' };
  }

  function setFetch() {
    global.fetchTwelve = fetchTwelve;
  }

  var badge, panel;
  function ensureUi() {
    if (badge && document.body.contains(badge)) return;
    badge = document.createElement('div');
    badge.id = 'btx-live-badge';
    badge.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:9999;padding:6px 10px;border-radius:10px;' +
      'font:600 12px ui-monospace,Menlo,Consolas,monospace;cursor:pointer;background:#1e293b;color:#e2e8f0;' +
      'border:1px solid #334155;font-variant-numeric:tabular-nums;max-width:92vw';
    badge.title = 'Kliknij: szczegoly cen LIVE';
    panel = document.createElement('div');
    panel.id = 'btx-live-panel';
    panel.style.cssText = 'position:fixed;left:10px;bottom:46px;z-index:9999;display:none;padding:10px 12px;border-radius:10px;' +
      'font:12px ui-monospace,Menlo,Consolas,monospace;background:#0f172a;color:#e2e8f0;border:1px solid #334155;max-height:60vh;overflow:auto';
    badge.addEventListener('click', function () { panel.style.display = panel.style.display === 'none' ? 'block' : 'none'; renderUi(); });
    document.body.appendChild(panel);
    document.body.appendChild(badge);
  }

  function ago(ts) {
    if (!ts) return '\u2014';
    var m = Math.round((now() - ts) / 60000);
    return m < 1 ? '<1 min' : m + ' min';
  }

  function renderUi() {
    ensureUi();
    var list = global.SYMBOLS || [];
    var okN = 0, oldest = 0, rows = '';
    list.forEach(function (m) {
      var s = status(m), inf = info[m.s] || {};
      if (s.ok) { okN++; oldest = Math.max(oldest, now() - inf.fetchedAt); }
      var open = sessionOpen(m.mkt);
      rows += '<tr><td style="padding:1px 8px 1px 0">' + m.s + '</td><td style="padding:1px 8px;text-align:right">' +
        (inf.price ? inf.price.toFixed(inf.price < 10 ? 4 : 2) + (inf.ccy ? ' ' + inf.ccy : '') : '\u2014') + '</td><td style="padding:1px 8px">' + ago(inf.fetchedAt) +
        '</td><td style="padding:1px 0;color:' + (s.ok ? '#34d399' : (open ? '#f87171' : '#94a3b8')) + '">' +
        (s.ok ? 'LIVE' : (open ? 'BRAK: ' : 'rynek zamkniety \u2014 ') + s.why) + '</td></tr>';
    });
    var b = budget();
    var hasKey = !!getKey();
    var color = !hasKey ? '#7f1d1d' : (okN === 0 ? '#7f1d1d' : (okN < list.length ? '#78350f' : '#064e3b'));
    badge.style.background = color;
    badge.textContent = !hasKey ? 'CENY: BRAK KLUCZA \u2014 symulacja' :
      'CENY LIVE ' + okN + '/' + list.length + (okN ? ' \u00b7 najstarsza ' + Math.round(oldest / 60000) + ' min' : '') + ' \u00b7 API ' + b.n + '/' + DAY_LIMIT;
    if (panel.style.display !== 'none') {
      panel.innerHTML = '<table style="border-collapse:collapse">' + rows + '</table>' +
        '<div style="margin-top:6px;color:#94a3b8">Twelve != XTB CFD (spread/feed). ASML=XAMS EUR, US=NASDAQ. Symbol bez swiezej ceny = WAIT.</div>';
    }
  }

  function boot() {
    setFetch();
    ensureUi();
    renderUi();
    try {
      if (!global.__BTX_SIGNAL_LOCK__ && !document.querySelector('script[src="signal-lock.js"]')) {
        var sLock = document.createElement('script');
        sLock.src = 'signal-lock.js';
        (document.body || document.documentElement).appendChild(sLock);
      }
    } catch (e0) {}
    setTimeout(function () { setFetch(); installGuards(); }, 800);
    setTimeout(function () { installGuards(); }, 2500);
    setTimeout(function () { installGuards(); }, 6000);
    setInterval(function () { installGuards(); setFetch(); }, 5000);
    setInterval(tick, 3000);
    setInterval(renderUi, 5000);
  }

  global.BTX_LIVE = {
    info: info, status: status, fetchTwelve: fetchTwelve, fetchHistory: fetchHistory, getKey: getKey, budget: budget,
    refreshAllForScan: refreshAllForScan,
    isFresh: function (sym) { var m = symMeta(sym); return m ? status(m).ok : false; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
