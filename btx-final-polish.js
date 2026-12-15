/** BTX final polish + loaders — live-truth v4 last */
(function (global) {
  'use strict';
  if (global.__BTX_FINAL_POLISH__) return;
  global.__BTX_FINAL_POLISH__ = true;
  function inject(src) {
    try {
      if (document.querySelector('script[src*="' + src.split('?')[0] + '"]')) return;
      var s = document.createElement('script');
      s.src = src;
      (document.head || document.documentElement).appendChild(s);
    } catch (e) {}
  }
  inject('btx-all-quotes.js?v=truth4');
  inject('btx-finance-guard.js?v=truth4');
  inject('btx-usd-display.js?v=truth4');
  inject('chart-live.js?v=truth4');
  inject('xtb-price-align.js?v=truth4');
  inject('price-guard.js?v=truth4');
  inject('live-day-reset.js?v=truth4');            // przywrócone: commit Live Truth v4 przypadkiem je zgubił
  inject('btx-discipline-loader.js?v=truth4');    // przywrócone: streak guard, GO/NO-GO, dziennik, pro-10, jakość egzekucji
  inject('live-eu-listing-fix.js?v=truth4');
  inject('btx-unify.js?v=truth4');
  inject('btx-live-truth.js?v=truth4');
})(typeof window !== 'undefined' ? window : globalThis);
