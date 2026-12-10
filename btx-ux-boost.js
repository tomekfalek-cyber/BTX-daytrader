/**
 * Safe UX — usuwa DEMO labels, nie dodaje nic na rynku.
 */
(function (global) {
  'use strict';
  if (global.__BTX_UX_BOOST_SAFE__) return;
  global.__BTX_UX_BOOST_SAFE__ = true;
  function clean() {
    try {
      document.querySelectorAll('.btx-live-dot').forEach(function (n) { n.remove(); });
      var b = document.getElementById('btx-data-mode-badge');
      if (b) b.remove();
    } catch (e) {}
  }
  setInterval(clean, 1500);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', clean);
  else clean();
})(typeof window !== 'undefined' ? window : globalThis);
