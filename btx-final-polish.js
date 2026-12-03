/** BTX final polish + loaders — live-truth na końcu = autorytatywne ceny */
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
  inject('btx-all-quotes.js?v=truth3');
  inject('btx-finance-guard.js?v=truth3');
  inject('btx-usd-display.js?v=truth3');
  inject('btx-capital-lock.js?v=truth3');
  inject('chart-live.js?v=truth3');
  inject('xtb-price-align.js?v=truth3');
  inject('price-guard.js?v=truth3');
  inject('live-day-reset.js?v=truth3');
  inject('btx-discipline-loader.js?v=truth3');
  inject('live-eu-listing-fix.js?v=truth3');
  inject('btx-unify.js?v=truth3');
  // OSTATNI — nadpisuje wszystko, jedno źródło prawdy
  inject('btx-live-truth.js?v=truth3');
})(typeof window !== 'undefined' ? window : globalThis);
