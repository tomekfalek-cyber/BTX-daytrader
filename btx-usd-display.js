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
    return '<span class="num">' + fmtUsd(x) + '</span> <span class="mut">USD</span>';
  }

  function patchFpx() {
    global.fpx = function (sym, x) {
      if (x === null || x === undefined || isNaN(x)) return '—';
      var ccy = ccyOf(sym);
      var nat = fmtNative(sym, x);
      if (ccy === 'USD') return nat + ' USD';
      var u = toUsd(sym, x);
      return nat + ' ' + ccy + ' (≈' + fmtUsd(u) + ' USD)';
    };
  }

  function ensureAccountUsd() {
    try {
      if (global.CFG) {
        global.CFG.ccy = 'USD';
        global.CFG.accountCcy = 'USD';
      }
    } catch (e) {}
  }

  function SPEC_HAS(sym) {
    try {
      if (global.BTX_ALL_QUOTES && global.BTX_ALL_QUOTES.SPEC) return !!global.BTX_ALL_QUOTES.SPEC[sym];
    } catch (e) {}
    var list = global.SYMBOLS || [];
    for (var i = 0; i < list.length; i++) if (list[i].s === sym) return true;
    return false;
  }

  function enhanceMarketTable() {
    var roots = [
      document.getElementById('market-table'),
      document.getElementById('tab-market'),
      document.querySelector('#pane-market table'),
      document.querySelector('[data-tab="market"] table')
    ].filter(Boolean);
    roots.forEach(function (root) {
      var table = root.tagName === 'TABLE' ? root : root.querySelector('table');
      if (!table) return;
      table.querySelectorAll('tbody tr, tr').forEach(function (tr) {
        var td0 = tr.querySelector('td');
        if (!td0) return;
        var txt = (td0.textContent || '').trim();
        var sym = txt.split(/\s|·|—|-/)[0];
        if (!sym || sym.length > 12) return;
        if (!SPEC_HAS(sym)) return;
        if (td0.querySelector('.btx-ccy-tag')) return;
        var tag = document.createElement('span');
        tag.className = 'btx-ccy-tag mut';
        tag.style.cssText = 'margin-left:6px;font-size:10px;opacity:.85';
        var ccy = ccyOf(sym);
        tag.textContent = ccy === 'USD' ? 'USD' : ccy + '→USD';
        td0.appendChild(tag);
      });
    });
  }

  function patchRenderPos() {
    if (typeof global.renderPos !== 'function') return;
    if (global.renderPos.__usdDisp) return;
    var prev = global.renderPos;
    global.renderPos = function () {
      var r = prev.apply(this, arguments);
      try {
        var host = document.getElementById('pos-box') || document.getElementById('positions') ||
          document.querySelector('#tab-positions') || document.querySelector('#pane-positions');
        if (host && !document.getElementById('btx-usd-pos-note')) {
          var n = document.createElement('div');
          n.id = 'btx-usd-pos-note';
          n.className = 'mut';
          n.style.cssText = 'font-size:11px;margin:6px 0;color:#94a3b8';
          n.textContent = 'Konto XTB w USD: margin / P&L w USD. Ceny EU: waluta giełdy (EUR) + przybliżenie USD (× EURUSD).';
          host.insertBefore(n, host.firstChild);
        }
      } catch (e) {}
      return r;
    };
    global.renderPos.__usdDisp = true;
  }

  function badge() {
    var el = document.getElementById('btx-usd-badge');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-usd-badge';
      el.style.cssText = 'position:fixed;top:8px;right:10px;z-index:9998;padding:6px 10px;border-radius:8px;font-size:11px;background:rgba(15,23,42,.9);border:1px solid rgba(52,211,153,.35);color:#a7f3d0';
      document.body.appendChild(el);
    }
    el.innerHTML = 'Konto <b>USD</b> (XTB) · EURUSD ' + eurusd().toFixed(4) +
      ' · EU: cena EUR + ≈USD';
  }

  global.BTX_USD = {
    ccyOf: ccyOf,
    eurusd: eurusd,
    toUsd: toUsd,
    priceCell: priceCell,
    moneyUsd: moneyUsd,
    fmtNative: fmtNative
  };

  function install() {
    ensureAccountUsd();
    patchFpx();
    patchRenderPos();
    enhanceMarketTable();
    badge();
  }

  function boot() {
    install();
    setInterval(install, 4000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 600); });
  } else {
    setTimeout(boot, 600);
  }
})(typeof window !== 'undefined' ? window : globalThis);
