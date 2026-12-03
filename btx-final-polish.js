/**
 * Final polish + boot live price engine
 */
(function (global) {
  'use strict';
  if (global.__BTX_FINAL_POLISH__) return;
  global.__BTX_FINAL_POLISH__ = true;

  function log(msg, c) {
    if (global.log) global.log(msg, c || 'i');
  }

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
    p.openCost = c;
    p.costApplied = true;
    var ST = global.ST;
    if (ST) {
      ST.cash = (ST.cash || 0) - c;
      ST.equity = (ST.equity || 0) - c;
    }
    log('Koszt wejscia XTB~ ' + sym + ' -' + c.toFixed(2), 'i');
  }

  function family(sym) {
    if (/EURUSD|GBPUSD|USDJPY|XAU|GOLD|AUDUSD|USDCHF/.test(sym)) return 'FX_MAJOR';
    if (/AAPL|MSFT|GOOGL|AMZN|META|NVDA|TSLA|AMD|NFLX|ANTHROPIC|ANT/.test(sym)) return 'US_TECH';
    if (/ASML|SAP|SIE/.test(sym)) return 'EU_BLUE';
    if (/SPY|QQQ|IWM|DIA/.test(sym)) return 'ETF_IDX';
    return 'OTHER_' + sym;
  }

  function corrBlocked(sym) {
    var ST = global.ST;
    if (!ST || !ST.pos) return false;
    var fam = family(sym);
    for (var s in ST.pos) {
      if (s === sym) continue;
      if (family(s) === fam) return true;
    }
    return false;
  }

  function patchOpen() {
    if (typeof global.openPos !== 'function' || global.openPos.__polish) return;
    var prev = global.openPos;
    global.openPos = function (g) {
      if (g && g.sym && corrBlocked(g.sym)) {
        log('SKIP OPEN ' + g.sym + ' — limit korelacji', 'i');
        return null;
      }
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

  function patchClose() {
    if (typeof global.closePos !== 'function' || global.closePos.__polishCost) return;
    var prev = global.closePos;
    global.closePos = function (sym, why, px) {
      var r = prev.apply(this, arguments);
      return r;
    };
    global.closePos.__polishCost = true;
  }

  function boot() {
    patchOpen();
    patchClose();
    setInterval(function () { patchOpen(); patchClose(); }, 6000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 1000); });
  else setTimeout(boot, 1000);
})(typeof window !== 'undefined' ? window : globalThis);

/* Badge layout fix — never cover top buttons */
(function(){
  function moveBadges(){
    var style = document.getElementById('btx-badge-fix-style');
    if(!style){
      style = document.createElement('style');
      style.id = 'btx-badge-fix-style';
      style.textContent = '#btx-usd-badge,#btx-finance-badge{top:auto!important;bottom:52px!important;right:12px!important;left:auto!important;z-index:9990!important;max-width:260px!important}#btx-finance-badge{bottom:92px!important}';
      document.head.appendChild(style);
    }
    ['btx-usd-badge','btx-finance-badge'].forEach(function(id){
      var el = document.getElementById(id);
      if(!el) return;
      el.style.setProperty('top','auto','important');
      el.style.setProperty('bottom', id.indexOf('finance')>=0 ? '92px' : '52px', 'important');
      el.style.setProperty('right','12px','important');
    });
  }
  setInterval(moveBadges, 1500);
  setTimeout(moveBadges, 300);
  setTimeout(moveBadges, 1000);
})();

/* CRITICAL: load LIVE price engine on gh-pages */
(function(){
  if (document.querySelector('script[src*="btx-boot-live"]')) return;
  var s = document.createElement('script');
  s.src = 'btx-boot-live.js?v=gp3';
  s.async = false;
  document.head.appendChild(s);
})();
