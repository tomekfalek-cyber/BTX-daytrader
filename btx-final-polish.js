/** BTX final polish + loaders */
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
  inject('btx-all-quotes.js?v=1');
  inject('btx-finance-guard.js?v=1');
  inject('btx-usd-display.js?v=1');
  inject('btx-capital-lock.js?v=1');
  inject('chart-live.js?v=1');
  inject('xtb-price-align.js?v=2');
  inject('price-guard.js?v=3');
  inject('live-day-reset.js?v=1');
  inject('btx-discipline-loader.js?v=all2');
  inject('live-eu-listing-fix.js?v=4');
  inject('btx-unify.js?v=3');
})(typeof window !== 'undefined' ? window : globalThis);
