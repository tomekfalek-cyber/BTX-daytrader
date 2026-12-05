/**
 * BTX Boot Live — truth + quality + unify + canon + chart + sticky signals
 */
(function (global) {
  'use strict';
  if (global.__BTX_BOOT_LIVE__) return;
  global.__BTX_BOOT_LIVE__ = true;

  var scripts = [
    'btx-finance-guard.js?v=gp8',
    'btx-usd-display.js?v=gp8',
    'btx-live-truth.js?v=gp8',
    'btx-data-quality.js?v=gp8',
    'btx-price-unify.js?v=gp8',
    'btx-canon-enforce.js?v=gp8',
    'chart-live.js?v=gp8',
    'btx-signal-sticky.js?v=gp8'
  ];

  function loadNext(i) {
    if (i >= scripts.length) {
      setInterval(function () {
        ['btx-usd-badge', 'btx-finance-badge'].forEach(function (id) {
          var el = document.getElementById(id);
          if (!el) return;
          el.style.setProperty('top', 'auto', 'important');
          el.style.setProperty('bottom', id.indexOf('finance') >= 0 ? '92px' : '52px', 'important');
          el.style.setProperty('right', '12px', 'important');
        });
      }, 1500);
      return;
    }
    var s = document.createElement('script');
    s.src = scripts[i];
    s.async = false;
    s.onload = function () { loadNext(i + 1); };
    s.onerror = function () { loadNext(i + 1); };
    document.head.appendChild(s);
  }

  var st = document.createElement('style');
  st.id = 'btx-badge-fix-style';
  st.textContent = '#btx-usd-badge,#btx-finance-badge{top:auto!important;bottom:52px!important;right:12px!important;left:auto!important;z-index:9990!important;max-width:260px!important}#btx-finance-badge{bottom:92px!important}';
  document.head.appendChild(st);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(function () { loadNext(0); }, 300); });
  } else {
    setTimeout(function () { loadNext(0); }, 300);
  }
})(typeof window !== 'undefined' ? window : this);
