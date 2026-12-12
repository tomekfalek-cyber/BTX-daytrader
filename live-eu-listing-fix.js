/**
 * Naprawa listingów EU pod XTB:
 * ASML.NL = Euronext Amsterdam (XAMS) EUR ~1225 — NIE zły listing ~700–800.
 * SAP.DE / SIE.DE = XETRA (XETR) EUR.
 */
(function (global) {
  'use strict';
  if (global.__BTX_EU_LISTING_FIX__) return;
  global.__BTX_EU_LISTING_FIX__ = true;

  var EU = {
    ASML: { symbol: 'ASML', mic: 'XAMS', exchange: 'Euronext Amsterdam', expectCcy: 'EUR' },
    SAP: { symbol: 'SAP', mic: 'XETR', exchange: 'XETRA', expectCcy: 'EUR' },
    'SIE.DE': { symbol: 'SIE', mic: 'XETR', exchange: 'XETRA', expectCcy: 'EUR' }
  };

  async function fetchEuCorrect(sym) {
    var cfg = EU[sym];
    if (!cfg) return null;
    var key = '';
    try {
      if (global.BTX_LIVE && typeof global.BTX_LIVE.getKey === 'function') key = global.BTX_LIVE.getKey() || '';
    } catch (e) {}
    if (!key) {
      var ids = ['btx-tdkey-main', 'set-tdkey', 'td-key', 'twelve-key'];
      for (var i = 0; i < ids.length; i++) {
        var el = document.getElementById(ids[i]);
        if (el && el.value) { key = String(el.value).trim(); break; }
      }
    }
    if (!key) {
      try { key = localStorage.getItem('btx_twelve_key') || localStorage.getItem('BTX_TWELVE_KEY') || ''; } catch (e2) {}
    }
    if (!key) return null;

    async function q(extra) {
      var url = 'https://api.twelvedata.com/quote?symbol=' + encodeURIComponent(cfg.symbol) + extra +
        '&apikey=' + encodeURIComponent(key);
      return await (await fetch(url)).json();
    }

    var j = await q('&mic_code=' + encodeURIComponent(cfg.mic));
    if (!j || j.status === 'error') j = await q('&exchange=' + encodeURIComponent(cfg.exchange));
    if (!j || j.status === 'error') return null;

    var ccy = String(j.currency || (j.meta && j.meta.currency) || '').toUpperCase();
    var px = +(j.close || j.price || j.last || 0);
    if (!(px > 0) && j.bid && j.ask) px = (+j.bid + +j.ask) / 2;
    if (!(px > 0)) return null;
    if (cfg.expectCcy && ccy && ccy !== cfg.expectCcy) {
      if (global.log) global.log('EU listing ' + sym + ': waluta ' + ccy + ' != ' + cfg.expectCcy, 'r');
      return null;
    }
    // ASML.NL na XTB ~1000–1500 EUR (2026) — odrzucamy ~700 z złego listingu
    if (sym === 'ASML' && (px < 900 || px > 2000)) {
      if (global.log) global.log('EU ASML odrzut ceny ' + px + ' ' + ccy + ' (XTB ASML.NL ~1225 EUR)', 'r');
      return null;
    }
    return { price: px, ccy: ccy || cfg.expectCcy, exchange: j.exchange || cfg.exchange, src: 'eu-xams-xetr' };
  }

  async function tickEu() {
    if (document.hidden) return;
    if (global.BTX_RT && global.BTX_RT.isFresh && global.BTX_RT.isFresh(150000)) return; // BTX_RT jest autorytatywnym źródłem cen/świec
    var syms = Object.keys(EU);
    for (var i = 0; i < syms.length; i++) {
      var sym = syms[i];
      try {
        var r = await fetchEuCorrect(sym);
        if (!r) continue;
        if (global.BTX_LIVE && global.BTX_LIVE.info) {
          var prev = global.BTX_LIVE.info[sym] || {};
          global.BTX_LIVE.info[sym] = Object.assign({}, prev, {
            ok: true, price: r.price, ccy: r.ccy, exchange: r.exchange,
            fetchedAt: Date.now(), err: '', src: r.src
          });
        }
        if (global.ST) {
          global.ST.lastLiveTs = Date.now();
          if (global.ST.pos && global.ST.pos[sym]) global.ST.pos[sym].cp = r.price;
          try {
            var series = global.ST.series && global.ST.series[sym];
            if (series && series.length) {
              series[series.length - 1].c = r.price;
              series[series.length - 1].h = Math.max(series[series.length - 1].h || r.price, r.price);
              series[series.length - 1].l = Math.min(series[series.length - 1].l || r.price, r.price);
            }
          } catch (eS) {}
        }
        if (global.log) global.log('EU FIX ' + sym + ' = ' + r.price + ' ' + r.ccy + ' (' + r.exchange + ')', 'i');
      } catch (e) {}
      await new Promise(function (res) { setTimeout(res, 9000); });
    }
    try { if (typeof global.render === 'function') global.render(); } catch (eR) {}
  }

  function boot() {
    setTimeout(tickEu, 5000);
    setInterval(tickEu, 180000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
