(function (global) {
  'use strict';
  if (global.__BTX_BOOT_LIVE__) return;
  global.__BTX_BOOT_LIVE__ = true;
  var scripts = [
    'btx-finance-guard.js?v=gp10',
    'btx-usd-display.js?v=gp10',
    'btx-live-truth.js?v=gp10',
    'btx-data-quality.js?v=gp10',
    'btx-price-unify.js?v=gp10',
    'btx-canon-enforce.js?v=gp10',
    'chart-live.js?v=gp10',
    'btx-signal-sticky.js?v=gp10'
  ];
  function loadNext(i) {
    if (i >= scripts.length) return;
    var s = document.createElement('script');
    s.src = scripts[i]; s.async = false;
    s.onload = function () { loadNext(i + 1); };
    s.onerror = function () { loadNext(i + 1); };
    document.head.appendChild(s);
  }
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', function () { setTimeout(function () { loadNext(0); }, 300); });
  else setTimeout(function () { loadNext(0); }, 300);
})(typeof window !== 'undefined' ? window : this);
