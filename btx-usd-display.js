/**
 * BTX USD display — konto XTB w USD
 */
(function (global) {
  'use strict';
  if (global.__BTX_USD_DISPLAY__) return;
  global.__BTX_USD_DISPLAY__ = true;

  function eurusd() {
    try {
      if (global.BTX_ALL_QUOTES && global.BTX_ALL_QUOTES.get) {
        var q = global.BTX_ALL_QUOTES.get('EURUSD');
        if (q && q.px > 0.5 && q.px < 2) return q.px;
      }
    } catch (e) {}
    return 1.08;
  }

  function badge() {
    var el = document.getElementById('btx-usd-badge');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-usd-badge';
      el.style.cssText = 'position:fixed;bottom:52px;right:12px;z-index:9990;padding:5px 9px;border-radius:8px;font-size:10px;background:rgba(15,23,42,.92);border:1px solid rgba(52,211,153,.3);color:#a7f3d0;max-width:260px;opacity:.95';
      document.body.appendChild(el);
    }
    el.innerHTML = 'Konto USD (XTB) · EURUSD ' + eurusd().toFixed(4) + ' · EU: cena EUR + ≈USD';
  }

  function tick() { badge(); }
  global.BTX_USD = { eurusd: eurusd, refresh: tick };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(tick, 400); });
  else setTimeout(tick, 400);
  setInterval(tick, 15000);
})(typeof window !== 'undefined' ? window : this);
