/**
 * BTX UI — zwijane chmurki DATA QUALITY / LIVE TRUTH (nie zasłaniają UI).
 */
(function (global) {
  'use strict';
  if (global.__BTX_UI_OVERLAYS__) return;
  global.__BTX_UI_OVERLAYS__ = true;

  var KEY_DQ = 'btx_dq_expanded';
  var KEY_LT = 'btx_lt_expanded';
  var cache = { dq: '', lt: '' };

  function isOpen(key) {
    try { return localStorage.getItem(key) === '1'; } catch (e) { return false; }
  }
  function setOpen(key, v) {
    try { localStorage.setItem(key, v ? '1' : '0'); } catch (e) {}
  }

  function bind(el, key) {
    if (!el || el.__ovBound) return;
    el.__ovBound = true;
    el.addEventListener('click', function () {
      setOpen(key, !isOpen(key));
      apply(el, key);
    });
  }

  function apply(el, key) {
    if (!el) return;
    var open = isOpen(key);
    el.style.position = 'fixed';
    el.style.bottom = '12px';
    el.style.zIndex = '9000';
    el.style.cursor = 'pointer';
    el.style.boxShadow = '0 4px 18px rgba(0,0,0,.45)';
    el.style.borderRadius = '10px';
    el.style.fontSize = '11px';
    el.style.lineHeight = '1.35';
    el.style.color = '#e2e8f0';
    el.style.background = 'rgba(15,23,42,.96)';
    if (key === KEY_DQ) {
      el.style.left = '12px';
      el.style.right = 'auto';
      el.style.border = '1px solid rgba(251,191,36,.5)';
    } else {
      el.style.right = '12px';
      el.style.left = 'auto';
      el.style.border = '1px solid rgba(52,211,153,.5)';
    }
    if (!open) {
      el.style.maxWidth = '210px';
      el.style.maxHeight = '42px';
      el.style.overflow = 'hidden';
      el.style.padding = '8px 12px';
      var src = key === KEY_DQ ? cache.dq : cache.lt;
      var summary = key === KEY_DQ
        ? ((src.match(/L\d+/) || ['L?'])[0] + '/' + (src.match(/S\d+/) || ['S?'])[0] + '/' + (src.match(/X\d+/) || ['X?'])[0])
        : ((src.match(/\d+\s*\/\s*13/) || ['?/13'])[0] + ' · kliknij');
      var title = key === KEY_DQ
        ? '<span style="color:#fbbf24;font-weight:700">DATA QUALITY</span>'
        : '<span style="color:#6ee7b7;font-weight:700">LIVE TRUTH</span>';
      el.innerHTML = '<div style="display:flex;gap:8px;align-items:center;white-space:nowrap">' + title +
        ' <span style="opacity:.9">' + summary + '</span><span style="opacity:.6">▾</span></div>';
    } else {
      el.style.maxWidth = '300px';
      el.style.maxHeight = '26vh';
      el.style.overflow = 'auto';
      el.style.padding = '10px 12px';
      var body = key === KEY_DQ ? cache.dq : cache.lt;
      el.innerHTML = '<div style="text-align:right;opacity:.7;margin-bottom:4px;font-size:10px">kliknij aby zwinąć ▴</div>' + body;
    }
  }

  function capture() {
    var dq = document.getElementById('btx-dq-banner');
    var lt = document.getElementById('btx-live-truth-badge');
    if (dq && !isOpen(KEY_DQ)) {
      if ((dq.innerHTML.indexOf('DEAD') >= 0 || dq.innerHTML.indexOf('LIVE') >= 0 || dq.innerHTML.indexOf('SEED') >= 0) &&
          dq.innerHTML.length > 60 && dq.innerHTML.indexOf('kliknij') < 0) {
        cache.dq = dq.innerHTML;
      }
    }
    if (lt && !isOpen(KEY_LT)) {
      if ((lt.innerHTML.indexOf('yahoo') >= 0 || lt.innerHTML.indexOf('/13') >= 0 || lt.innerHTML.indexOf('seed') >= 0) &&
          lt.innerHTML.length > 60 && lt.innerHTML.indexOf('kliknij') < 0) {
        cache.lt = lt.innerHTML;
      }
    }
    if (dq) { bind(dq, KEY_DQ); apply(dq, KEY_DQ); }
    if (lt) { bind(lt, KEY_LT); apply(lt, KEY_LT); }
  }

  function watch() {
    ['btx-dq-banner', 'btx-live-truth-badge'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el || el.__ovWatch) return;
      el.__ovWatch = true;
      var mo = new MutationObserver(function () {
        if (el.innerHTML.indexOf('kliknij aby zwinąć') >= 0) return;
        if (el.innerHTML.indexOf('DATA QUALITY</span>') >= 0 && el.innerHTML.length < 120) return;
        if (id === 'btx-dq-banner' && el.innerHTML.length > 60) cache.dq = el.innerHTML;
        if (id === 'btx-live-truth-badge' && el.innerHTML.length > 60) cache.lt = el.innerHTML;
        apply(el, id === 'btx-dq-banner' ? KEY_DQ : KEY_LT);
      });
      mo.observe(el, { childList: true, subtree: true, characterData: true });
    });
  }

  function loop() {
    try { watch(); capture(); } catch (e) {}
  }

  setInterval(loop, 1200);
  setTimeout(loop, 600);
  setTimeout(loop, 2000);
})(typeof window !== 'undefined' ? window : globalThis);
