/** BTX final polish + discipline loader hook */
(function (global) {
  'use strict';
  if (global.__BTX_FINAL_POLISH__) return;
  global.__BTX_FINAL_POLISH__ = true;
  try {
    var s = document.createElement('script');
    s.src = 'btx-discipline-loader.js?v=all1';
    (document.head || document.documentElement).appendChild(s);
  } catch (e) {}
})(typeof window !== 'undefined' ? window : globalThis);
