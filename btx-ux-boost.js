/**
 * BTX UX Boost — wersja bezpieczna: BEZ napisów DEMO przy instrumentach,
 * BEZ dużych badge na dole (nie zasłaniają ikon).
 * Nie zmienia logiki handlowej.
 */
(function (global) {
  'use strict';
  if (global.__BTX_UX_BOOST_SAFE__) return;
  global.__BTX_UX_BOOST_SAFE__ = true;

  function stripDemoDots() {
    try {
      document.querySelectorAll('.btx-live-dot').forEach(function (n) { n.remove(); });
      var b = document.getElementById('btx-data-mode-badge');
      if (b) b.remove();
    } catch (e) {}
  }

  function boot() {
    stripDemoDots();
    setInterval(stripDemoDots, 3000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 400); });
  } else {
    setTimeout(boot, 400);
  }
})(typeof window !== 'undefined' ? window : globalThis);
