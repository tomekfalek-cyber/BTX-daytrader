(function (global) {
  'use strict';
  if (global.__BTX_FINAL_POLISH__) return;
  global.__BTX_FINAL_POLISH__ = true;
  function log(msg, c) { if (global.log) global.log(msg, c || 'i'); }
  function costPct(sym) {
    var mkt = 'US';
    try {
      var list = global.SYMBOLS || [];
      for (var i = 0; i < list.length; i++) if (list[i].s === sym) { mkt = list[i].mkt || 'US'; break; }
    } catch (e) {}
    var map = { US: 0.0007, EU: 0.0011, PL: 0.0015, FX: 0.0002 };
    return map[mkt] != null ? map[mkt] : 0.0008;
  }
  function applyOpenCost(p, sym) {
    if (!p || p.costApplied) return;
    var notional = Math.abs((p.entry || 0) * (p.qty || 0) * (p.rate || 1));
    var c = notional * costPct(sym);
    p.openCost = c; p.costApplied = true;
    var ST = global.ST;
    if (ST) { ST.cash = (ST.cash || 0) - c; ST.equity = (ST.equity || 0) - c; }
    log('Koszt wejscia XTB~ ' + sym + ' -' + c.toFixed(2), 'i');
  }
  function family(sym) {
    if (/EURUSD|GBPUSD|USDJPY|XAU|GOLD/.test(sym)) return 'FX_MAJOR';
    if (/AAPL|MSFT|GOOGL|AMZN|META|NVDA|TSLA|AMD|NFLX|ANT/.test(sym)) return 'US_TECH';
    if (/ASML|SAP|SIE/.test(sym)) return 'EU_BLUE';
    if (/SPY|QQQ|IWM|DIA/.test(sym)) return 'ETF_IDX';
    return 'OTHER_' + sym;
  }
  function corrBlocked(sym) {
    var ST = global.ST;
    if (!ST || !ST.pos) return false;
    var fam = family(sym);
    for (var s in ST.pos) { if (s !== sym && family(s) === fam) return true; }
    return false;
  }
  function patchOpen() {
    if (typeof global.openPos !== 'function' || global.openPos.__polish) return;
    var prev = global.openPos;
    global.openPos = function (g) {
      if (g && g.sym && corrBlocked(g.sym)) { log('SKIP OPEN ' + g.sym + ' — limit korelacji', 'i'); return null; }
      var ST = global.ST;
      var before = ST && ST.pos ? Object.keys(ST.pos).slice() : [];
      var r = prev.apply(this, arguments);
      try {
        if (ST && g && ST.pos && ST.pos[g.sym] && before.indexOf(g.sym) < 0) applyOpenCost(ST.pos[g.sym], g.sym);
      } catch (e) {}
      return r;
    };
    global.openPos.__polish = true;
  }
  function boot() {
    patchOpen();
    setInterval(patchOpen, 6000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 1000); });
  else setTimeout(boot, 1000);
})(typeof window !== 'undefined' ? window : globalThis);

(function () {
  function moveBadges() {
    ['btx-usd-badge', 'btx-finance-badge'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.style.setProperty('top', 'auto', 'important');
      el.style.setProperty('bottom', id.indexOf('finance') >= 0 ? '92px' : '52px', 'important');
      el.style.setProperty('right', '12px', 'important');
    });
  }
  setInterval(moveBadges, 1500);
})();

(function () {
  if (!document.querySelector('script[src*="btx-boot-live"]')) {
    var s = document.createElement('script');
    s.src = 'btx-boot-live.js?v=gp13';
    s.async = false;
    document.head.appendChild(s);
  }
  var r = document.createElement('script');
  r.src = 'skip-reason-ui.js?v=radar4';
  r.async = false;
  document.head.appendChild(r);
  var o = document.createElement('script');
  o.src = 'btx-ui-overlays.js?v=ui1';
  o.async = false;
  document.head.appendChild(o);
  if (!document.querySelector('script[src*="btx-live-bridge"]')) {
    var b = document.createElement('script');
    b.src = 'btx-live-bridge.js?v=lb1';
    b.async = false;
    document.head.appendChild(b);
  }
  if (!document.querySelector('script[src*="btx-daytrader-boost"]')) {
    var d = document.createElement('script');
    d.src = 'btx-daytrader-boost.js?v=dtb2';
    d.async = false;
    document.head.appendChild(d);
  }
  if (!document.querySelector('script[src*="btx-trail-tp"]')) {
    var t = document.createElement('script');
    t.src = 'btx-trail-tp.js?v=tt1';
    t.async = false;
    document.head.appendChild(t);
  }
})();
