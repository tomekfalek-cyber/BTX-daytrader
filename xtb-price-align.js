/**
 * XTB price align — EU sesja 9–17:40 PL + ceny XAMS/XETR (nie ADR ~700).
 */
(function (global) {
  'use strict';
  if (global.__BTX_XTB_PRICE__) return;
  global.__BTX_XTB_PRICE__ = true;

  var EU_MAP = {
    'ASML': { td: 'ASML', mic: 'XAMS', yahoo: 'ASML.AS', ccy: 'EUR', min: 900, max: 2200, seed: 1215 },
    'SAP': { td: 'SAP', mic: 'XETR', yahoo: 'SAP.DE', ccy: 'EUR', min: 80, max: 400, seed: 220 },
    'SIE.DE': { td: 'SIE', mic: 'XETR', yahoo: 'SIE.DE', ccy: 'EUR', min: 80, max: 400, seed: 180 },
    'SIE': { td: 'SIE', mic: 'XETR', yahoo: 'SIE.DE', ccy: 'EUR', min: 80, max: 400, seed: 180 }
  };

  var prices = {};

  function now() { return Date.now(); }

  function plMin() {
    try {
      var fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' });
      var map = {};
      fmt.formatToParts(new Date()).forEach(function (p) { map[p.type] = p.value; });
      var day = map.weekday;
      var mi = parseInt(map.hour, 10) * 60 + parseInt(map.minute, 10);
      var isWd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].indexOf(day) >= 0;
      return { mi: mi, weekday: isWd, day: day };
    } catch (e) {
      var d = new Date();
      return { mi: d.getHours() * 60 + d.getMinutes(), weekday: d.getDay() >= 1 && d.getDay() <= 5, day: '' };
    }
  }

  function euSessionOpen() {
    var t = plMin();
    if (!t.weekday) return false;
    return t.mi >= 9 * 60 && t.mi < 17 * 60 + 40;
  }

  function usSessionOpen() {
    var t = plMin();
    if (!t.weekday) return false;
    return t.mi >= 15 * 60 + 30 && t.mi < 22 * 60;
  }

  function patchSession() {
    var prevAt = global.sessionOpenAt;
    global.sessionOpenAt = function (mkt, ts) {
      if (mkt === 'EU') {
        var d = ts ? new Date(ts) : new Date();
        var day = d.getDay();
        if (day === 0 || day === 6) return false;
        var mi = d.getHours() * 60 + d.getMinutes();
        return mi >= 9 * 60 && mi < 17 * 60 + 40;
      }
      if (typeof prevAt === 'function') return prevAt(mkt, ts);
      if (mkt === 'FX') return true;
      if (mkt === 'PL') {
        var d2 = ts ? new Date(ts) : new Date();
        var mi2 = d2.getHours() * 60 + d2.getMinutes();
        return d2.getDay() >= 1 && d2.getDay() <= 5 && mi2 >= 9 * 60 && mi2 < 17 * 60;
      }
      return usSessionOpen();
    };

    global.sessionOpen = function (mkt) {
      if (mkt === 'EU') return euSessionOpen();
      if (mkt === 'US') return usSessionOpen();
      if (typeof global.sessionOpenAt === 'function') return global.sessionOpenAt(mkt, Date.now());
      return true;
    };

    var prevM = global.minsToClose;
    global.minsToClose = function (mkt, ts) {
      if (mkt === 'EU') {
        var d = ts ? new Date(ts) : new Date();
        var mi = d.getHours() * 60 + d.getMinutes();
        return (17 * 60 + 30) - mi;
      }
      if (typeof prevM === 'function') return prevM(mkt, ts);
      return 999;
    };
  }

  function sane(sym, px) {
    var cfg = EU_MAP[sym];
    if (!cfg) return px > 0;
    return px >= cfg.min && px <= cfg.max;
  }

  function getKey() {
    try {
      if (global.BTX_LIVE && typeof global.BTX_LIVE.getKey === 'function') {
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
      if (v) return v.trim();
    } catch (e2) {}
    return '';
  }

  async function fetchTwelve(sym, cfg) {
    var key = getKey();
    if (!key) return null;
    var url = 'https://api.twelvedata.com/quote?symbol=' + encodeURIComponent(cfg.td) +
      '&mic_code=' + encodeURIComponent(cfg.mic) + '&apikey=' + encodeURIComponent(key);
    var r = await fetch(url);
    var j = await r.json();
    if (!j || j.status === 'error') return null;
    var ccy = String(j.currency || '').toUpperCase();
    if (ccy && ccy !== 'EUR') return null;
    var px = +(j.close || j.price || j.last || 0);
    if (!(px > 0) && j.bid && j.ask) px = (+j.bid + +j.ask) / 2;
    if (!sane(sym, px)) return null;
    return { px: px, ccy: 'EUR', src: 'twelve-' + cfg.mic };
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
      var px = +(meta.regularMarketPrice || meta.postMarketPrice || 0);
      if (!(px > 0) && res.indicators && res.indicators.quote && res.indicators.quote[0]) {
        var c = res.indicators.quote[0].close || [];
        for (var i = c.length - 1; i >= 0; i--) if (c[i] != null) { px = +c[i]; break; }
      }
      if (!sane(sym, px)) return null;
      return { px: px, ccy: 'EUR', src: 'yahoo-' + cfg.yahoo };
    } catch (e) {
      return null;
    }
  }

  function applyPrice(sym, px, ccy, src) {
    prices[sym] = { px: px, ccy: ccy, src: src, at: now() };
    try {
      if (global.BTX_LIVE && global.BTX_LIVE.info) {
        global.BTX_LIVE.info[sym] = Object.assign({}, global.BTX_LIVE.info[sym] || {}, {
          ok: true, price: px, ccy: ccy, fetchedAt: now(), err: '', src: src, permanent: false
        });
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
          last.c = px;
          last.h = Math.max(last.h || px, px);
          last.l = Math.min(last.l || px, px);
          last.live = true;
        }
      }
    } catch (e2) {}
    try {
      (global.SYMBOLS || []).forEach(function (m) {
        if (m.s === sym) m.b = px;
      });
    } catch (e3) {}
  }

  async function refreshOne(sym) {
    var cfg = EU_MAP[sym];
    if (!cfg) return;
    var r = await fetchTwelve(sym, cfg);
    if (!r) r = await fetchYahoo(sym, cfg);
    if (r) {
      applyPrice(sym, r.px, r.ccy, r.src);
      if (global.log) global.log('XTB-ALIGN ' + sym + ' = ' + r.px.toFixed(2) + ' EUR (' + r.src + ')', 'g');
    } else if (!(prices[sym] && now() - prices[sym].at < 30 * 60 * 1000)) {
      if (global.log) global.log('XTB-ALIGN ' + sym + ': brak LIVE — seed ' + cfg.seed, 'i');
    }
  }

  async function refreshAll() {
    var syms = Object.keys(EU_MAP).filter(function (s) { return s !== 'SIE'; });
    for (var i = 0; i < syms.length; i++) {
      try { await refreshOne(syms[i]); } catch (e) {}
      await new Promise(function (res) { setTimeout(res, 2500); });
    }
    try {
      if (global.BTX_PRICE_GUARD && global.BTX_PRICE_GUARD.resync) global.BTX_PRICE_GUARD.resync();
    } catch (eR) {}
    try { if (typeof global.render === 'function') global.render(); } catch (e2) {}
    badge();
  }

  function patchLast() {
    if (typeof global.last !== 'function' || global.last.__xtbAlign) return;
    var prev = global.last;
    global.last = function (s) {
      var bar = prev.apply(this, arguments);
      var p = prices[s];
      if (p && p.px > 0 && now() - p.at < 20 * 60 * 1000) {
        if (!bar) return { t: now(), o: p.px, h: p.px, l: p.px, c: p.px, v: 0, live: true };
        return Object.assign({}, bar, { c: p.px, h: Math.max(bar.h || p.px, p.px), l: Math.min(bar.l || p.px, p.px), live: true });
      }
      return bar;
    };
    global.last.__xtbAlign = true;
  }

  function badge() {
    var el = document.getElementById('btx-xtb-price-badge');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-xtb-price-badge';
      el.style.cssText = 'position:fixed;bottom:48px;right:10px;z-index:9999;padding:8px 10px;border-radius:8px;font-size:11px;background:rgba(15,23,42,.92);border:1px solid rgba(96,165,250,.4);color:#bfdbfe;max-width:300px;line-height:1.4';
      document.body.appendChild(el);
    }
    var lines = [];
    ['ASML', 'SAP', 'SIE.DE'].forEach(function (sym) {
      var p = prices[sym];
      if (p) lines.push(sym + ' <b>' + p.px.toFixed(2) + ' €</b> <span style="color:#94a3b8">(' + p.src + ')</span>');
      else lines.push(sym + ' <span style="color:#f87171">brak LIVE</span>');
    });
    var sess = euSessionOpen() ? 'EU sesja OTWARTA' : 'EU sesja zamknięta';
    el.innerHTML = '<b>XTB EU prices</b> · ' + sess + '<br>' + lines.join('<br>');
  }

  function forceSeeds() {
    try {
      (global.SYMBOLS || []).forEach(function (m) {
        if (EU_MAP[m.s] && (!(m.b > 0) || !sane(m.s, m.b))) m.b = EU_MAP[m.s].seed;
        if (m.s === 'ASML') { m.mkt = 'EU'; m.ccy = 'EUR'; }
      });
    } catch (e) {}
  }

  function install() {
    patchSession();
    patchLast();
    forceSeeds();
    badge();
  }

  function boot() {
    install();
    setTimeout(function () { refreshAll(); }, 2000);
    setInterval(function () {
      if (euSessionOpen() || usSessionOpen()) refreshAll();
      else badge();
    }, 120000);
    setInterval(install, 5000);
  }

  global.BTX_XTB_PRICE = { prices: prices, refresh: refreshAll, euSessionOpen: euSessionOpen };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 300); });
  } else {
    setTimeout(boot, 300);
  }
})(typeof window !== 'undefined' ? window : globalThis);
