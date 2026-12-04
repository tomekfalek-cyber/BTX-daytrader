/**
 * Chart Live — świece 5m z BTX_LIVE_TRUTH (Yahoo/Twelve), nie demo.
 */
(function (global) {
  'use strict';
  if (global.__BTX_CHART_LIVE_V2__) return;
  global.__BTX_CHART_LIVE_V2__ = true;

  var busy = {};

  function now() { return Date.now(); }

  function setInfo(html) {
    var info = document.getElementById('chart-info');
    if (info) info.innerHTML = html;
  }

  function currentSym() {
    var sel = document.getElementById('chart-sym');
    return sel && sel.value ? sel.value : 'NVDA';
  }

  function fromTruth(sym) {
    try {
      if (!global.BTX_LIVE_TRUTH) return null;
      var q = global.BTX_LIVE_TRUTH.get && global.BTX_LIVE_TRUTH.get(sym);
      if ((!q || !q.bars || !q.bars.length) && sym === 'SIE') {
        q = global.BTX_LIVE_TRUTH.get('SIE.DE');
      }
      if (q && q.bars && q.bars.length >= 10) return q.bars.slice(-80);
    } catch (e) {}
    return null;
  }

  async function ensureBars(sym) {
    if (busy[sym]) return false;
    busy[sym] = true;
    try {
      var bars = fromTruth(sym);
      if (bars && bars.length >= 10) {
        global.ST = global.ST || {};
        global.ST.series = global.ST.series || {};
        global.ST.series[sym] = bars;
        setInfo('<span style="color:#86efac">LIVE 5m</span> · ' + sym + ' · ' + bars.length + ' świec · truth');
        return true;
      }

      if (global.BTX_LIVE_TRUTH && global.BTX_LIVE_TRUTH.refreshOne) {
        await global.BTX_LIVE_TRUTH.refreshOne(sym);
        bars = fromTruth(sym);
        if (bars && bars.length >= 10) {
          global.ST = global.ST || {};
          global.ST.series = global.ST.series || {};
          global.ST.series[sym] = bars;
          setInfo('<span style="color:#86efac">LIVE 5m</span> · ' + sym + ' · ' + bars.length + ' świec');
          return true;
        }
      }

      var yahooMap = {
        NVDA: 'NVDA', TSLA: 'TSLA', META: 'META', AAPL: 'AAPL', QQQ: 'QQQ', SPY: 'SPY', ANT: 'ANT',
        ASML: 'ASML.AS', SAP: 'SAP.DE', 'SIE.DE': 'SIE.DE', SIE: 'SIE.DE',
        EURUSD: 'EURUSD=X', GBPUSD: 'GBPUSD=X', USDJPY: 'USDJPY=X'
      };
      var ys = yahooMap[sym] || sym;
      var url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(ys) + '?interval=5m&range=5d';
      var proxies = [
        url,
        'https://proxy.cors.dev/' + url,
        'https://api.allorigins.win/raw?url=' + encodeURIComponent(url)
      ];
      for (var i = 0; i < proxies.length; i++) {
        try {
          var ctrl = new AbortController();
          var t = setTimeout(function () { ctrl.abort(); }, 8000);
          var r = await fetch(proxies[i], { mode: 'cors', signal: ctrl.signal, cache: 'no-store' });
          clearTimeout(t);
          if (!r.ok) continue;
          var j = await r.json();
          var r0 = j && j.chart && j.chart.result && j.chart.result[0];
          if (!r0 || !r0.timestamp) continue;
          var q = r0.indicators.quote[0];
          var out = [];
          for (var k = 0; k < r0.timestamp.length; k++) {
            var c = +(q.close && q.close[k]);
            if (!(c > 0)) continue;
            out.push({
              t: r0.timestamp[k] * 1000,
              o: +(q.open && q.open[k]) || c,
              h: +(q.high && q.high[k]) || c,
              l: +(q.low && q.low[k]) || c,
              c: c, v: +(q.volume && q.volume[k]) || 0, live: true
            });
          }
          if (out.length >= 10) {
            global.ST = global.ST || {};
            global.ST.series = global.ST.series || {};
            global.ST.series[sym] = out.slice(-80);
            setInfo('<span style="color:#86efac">LIVE 5m</span> · ' + sym + ' · ' + out.length + ' · yahoo');
            return true;
          }
        } catch (e2) {}
      }

      setInfo('<span style="color:#f87171">Brak LIVE 5m</span> · ' + sym + ' · seed/demo');
      return false;
    } finally {
      busy[sym] = false;
    }
  }

  function wire() {
    var sel = document.getElementById('chart-sym');
    if (sel && !sel.__chartLive2) {
      sel.addEventListener('change', function () {
        ensureBars(currentSym()).then(function () {
          try { if (typeof global.drawCandles === 'function') global.drawCandles(); } catch (e) {}
        });
      });
      sel.__chartLive2 = true;
    }

    if (typeof global.drawCandles === 'function' && !global.drawCandles.__live2) {
      var prev = global.drawCandles;
      global.drawCandles = function () {
        var sym = currentSym();
        var has = global.ST && global.ST.series && global.ST.series[sym] && global.ST.series[sym].length >= 10;
        if (!has) {
          ensureBars(sym).then(function () { prev.apply(global, arguments); });
          return;
        }
        return prev.apply(global, arguments);
      };
      global.drawCandles.__live2 = true;
    }

    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t) return;
      var txt = (t.textContent || '').trim();
      if (/Wykres/i.test(txt) || (t.getAttribute && t.getAttribute('data-pane') === 'chart')) {
        setTimeout(function () {
          ensureBars(currentSym()).then(function () {
            try { if (typeof global.drawCandles === 'function') global.drawCandles(); } catch (e3) {}
          });
        }, 300);
      }
    });
  }

  function boot() {
    wire();
    setTimeout(function () { ensureBars(currentSym()); }, 1200);
    setInterval(function () {
      try {
        var pane = document.getElementById('pane-chart');
        if (pane && (pane.classList.contains('on') || pane.style.display !== 'none')) {
          ensureBars(currentSym());
        }
      } catch (e) {}
      wire();
    }, 45000);
  }

  global.BTX_CHART_LIVE = { ensure: ensureBars, currentSym: currentSym };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 800); });
  } else {
    setTimeout(boot, 800);
  }
})(typeof window !== 'undefined' ? window : globalThis);
