/**
 * 4) Przypomnienie ryzyka XTB: przy małym kapitale ≤0.5–1%, paper CANON 0.35%.
 */
(function (global) {
  'use strict';
  if (global.__BTX_RISK_BANNER__) return;
  global.__BTX_RISK_BANNER__ = true;
  function panel() {
    var desk = document.getElementById('pane-desk');
    if (!desk) return;
    var el = document.getElementById('btx-risk-banner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-risk-banner';
      el.style.cssText = 'margin:8px 0;padding:10px 12px;border-radius:10px;border:1px solid #854d0e;background:#1c1917;color:#fde68a;font-size:12px;line-height:1.4';
      desk.insertBefore(el, desk.firstChild);
    }
    var r = (global.CFG && global.CFG.risk) || (global.BTX_CANON && global.BTX_CANON.riskPct) || 0.35;
    el.textContent = 'RYZYKO XTB: paper ' + r + '% / pozycja (CANON). Na prawdziwym koncie przy małym kapitale trzymaj ≤0,5–1% i nigdy nie zwiększaj size bez PASS walk-forward + ≥4 tyg. forward.';
  }
  function boot() { panel(); setInterval(panel, 15000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 500); });
  else setTimeout(boot, 500);
})(typeof window !== 'undefined' ? window : globalThis);
