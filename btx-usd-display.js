/**
 * BTX USD display — konto XTB w USD:
 * - znacznik waluty instrumentu
 * - ceny EU: EUR + ≈USD (× EURUSD)
 * - equity, margin, cash zawsze USD
 */
(function (global) {
  'use strict';
  if (global.__BTX_USD_DISPLAY__) return;
  global.__BTX_USD_DISPLAY__ = true;

  function ccyOf(sym) {
    try {
      if (global.BTX_CCY) return global.BTX_CCY(sym) || 'USD';
    } catch (e) {}
    try {
      var list = (global.BTX_SYMBOLS && global.BTX_SYMBOLS.list) || global.SYMBOLS || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i].s === sym) return list[i].ccy || 'USD';
      }
    } catch (e2) {}
    if (/ASML|SAP|SIE|\.DE|\.NL|\.PA/.test(sym || '')) return 'EUR';
    if (/JPY$/.test(sym || '')) return 'JPY';
    return 'USD';
  }

  function eurusd() {
    try {
      if (global.BTX_ALL_QUOTES && global.BTX_ALL_QUOTES.get) {
        var q = global.BTX_ALL_QUOTES.get('EURUSD');
        if (q && q.px > 0.5 && q.px < 2) return q.px;
      }
    } catch (e) {}
    try {
      var b = typeof global.last === 'function' ? global.last('EURUSD') : null;
      if (b && b.c > 0.5 && b.c < 2) return b.c;
    } catch (e2) {}
    try {
      var list = global.SYMBOLS || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i].s === 'EURUSD' && list[i].b > 0.5) return list[i].b;
      }
    } catch (e3) {}
    return 1.08;
  }

  function toUsd(sym, px) {
    if (!(px > 0)) return null;
    var ccy = ccyOf(sym);
    if (ccy === 'USD') return px;
    if (ccy === 'EUR') return px * eurusd();
    if (ccy === 'JPY') return px / 150;
    return px;
  }

  function fmtNative(sym, px) {
    if (px == null || isNaN(px)) return '—';
    var dig = 2;
    if (/^(EUR|GBP)/.test(sym)) dig = 5;
    if (/JPY$/.test(sym)) dig = 3;
    return Number(px).toFixed(dig);
  }

  function fmtUsd(x) {
    if (x == null || isNaN(x)) return '—';
    return Number(x).toFixed(2);
  }

  function priceCell(sym, px) {
    var ccy = ccyOf(sym);
    var nat = fmtNative(sym, px);
    if (ccy === 'USD') return '<span class="num">' + nat + '</span> <span class="mut">USD</span>';
    var u = toUsd(sym, px);
    return '<span class="num">' + nat + '</span> <span class="mut">' + ccy + '</span>' +
      ' <span class="mut" style="opacity:.85">≈' + fmtUsd(u) + ' USD</span>';
  }

  function moneyUsd(x) {
    /* TYLKO zwykły tekst — render() używa textContent (HTML wyświetlałoby się jako kod). */
    if (x == null || isNaN(x)) return '— USD';
    return Number(x).toLocaleString('pl-PL', { maximumFractionDigits: 2, minimumFractionDigits: 2 }) + ' USD';
  }

  function patchFpx() {
    global.fpx = function (sym, x) {
      if (x === null || x === undefined || isNaN(x)) return '—';
      return priceCell(sym, +x);
    };
  }

  function patchMoney() {
    if (typeof global.money === 'function' && !global.money.__usd) {
      var prev = global.money;
      global.money = function (x) {
        try {
          return moneyUsd(+x);
        } catch (e) {
          return prev.apply(this, arguments);
        }
      };
      global.money.__usd = true;
    }
  }

  function notePositions() {
    try {
      var host = document.getElementById('tbl-pos') || document.querySelector('#pane-pos .card');
      if (host && !document.getElementById('btx-usd-pos-note')) {
        var n = document.createElement('div');
        n.id = 'btx-usd-pos-note';
        n.style.cssText = 'font-size:11px;color:#94a3b8;margin:6px 0 10px';
        n.textContent = 'Pozycje i P&L w USD (konto XTB). Instrumenty EU: cena w EUR + ≈USD.';
        host.parentNode && host.parentNode.insertBefore(n, host);
      }
    } catch (e) {}
  }

  function badge() {
    var el = document.getElementById('btx-usd-badge');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-usd-badge';
      el.style.cssText = 'position:fixed;top:12px;right:12px;z-index:9000;padding:4px 8px;border-radius:8px;font-size:10px;background:rgba(15,23,42,.9);border:1px solid rgba(52,211,153,.25);color:#a7f3d0;max-width:240px;opacity:.9;pointer-events:none';
      document.body.appendChild(el);
    }
    var rate = eurusd();
    el.innerHTML = 'Konto USD (XTB) · EURUSD ' + rate.toFixed(4) + ' · EU: cena EUR + ≈USD';
  }

  function tick() {
    patchFpx();
    patchMoney();
    notePositions();
    badge();
  }

  global.BTX_USD = {
    ccyOf: ccyOf,
    eurusd: eurusd,
    toUsd: toUsd,
    priceCell: priceCell,
    moneyUsd: moneyUsd,
    refresh: tick
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(tick, 400); });
  } else {
    setTimeout(tick, 400);
  }
  setInterval(tick, 15000);
})(typeof window !== 'undefined' ? window : this);
