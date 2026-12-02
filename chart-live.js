/**
 * Chart Live — zakładka Wykres: prawdziwe świece 5m zamiast demo.
 */
(function (global) {
  'use strict';
  if (global.__BTX_CHART_LIVE__) return;
  global.__BTX_CHART_LIVE__ = true;

  var cache = {};
  var busy = false;
  var lastSym = '';

  var TD = {
    NVDA: { symbol: 'NVDA', exchange: 'NASDAQ' },
    ANT: { symbol: 'ANT', exchange: 'NASDAQ' },
    TSLA: { symbol: 'TSLA', exchange: 'NASDAQ' },
    META: { symbol: 'META', exchange: 'NASDAQ' },
    AAPL: { symbol: 'AAPL', exchange: 'NASDAQ' },
    QQQ: { symbol: 'QQQ', exchange: 'NASDAQ' },
    SPY: { symbol: 'SPY', exchange: 'NYSE' },
    ASML: { symbol: 'ASML', mic: 'XAMS' },
    SAP: { symbol: 'SAP', mic: 'XETR' },
    'SIE.DE': { symbol: 'SIE', mic: 'XETR' },
    EURUSD: { symbol: 'EUR/USD' },
    GBPUSD: { symbol: 'GBP/USD' },
    USDJPY: { symbol: 'USD/JPY' }
  };

  function now() { return Date.now(); }

  function getKey() {
    try {
      if (global.BTX_LIVE && global.BTX_LIVE.getKey) {
        var k = global.BTX_LIVE.getKey();
        if (k) return k;
      }
    } catch (e) {}
    try {
      if (global.CFG && global.CFG.tdKey) return String(global.CFG.tdKey).trim();
    } catch (e2) {}
    var ids = ['btx-tdkey-main', 'set-tdkey', 'td-key', 'twelve-key'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el && el.value && el.value.trim()) return el.value.trim();
    }
    try {
      return (localStorage.getItem('btx_twelve_key') || localStorage.getItem('BTX_TWELVE_KEY') || '').trim();
    } catch (e3) { return ''; }
  }

  function setInfo(html) {
    var el = document.getElementById('chart-info');
    if (el) el.innerHTML = html;
  }

  function isLiveSeries(sym) {
    try {
      if (global.ST && global.ST.liveSource && global.ST.liveSource[sym]) {
        return now() - global.ST.liveSource[sym] < 10 * 60 * 1000;
      }
    } catch (e) {}
    var c = cache[sym];
    return !!(c && c.ok && now() - c.at < 10 * 60 * 1000);
  }

  function seriesAgeMin(sym) {
    try {
      var a = global.ST && global.ST.series && global.ST.series[sym];
      if (a && a.length) {
        var t = a[a.length - 1].t;
        if (t) return Math.round((now() - t) / 60000);
      }
    } catch (e) {}
    return null;
  }

  async function fetchBars(sym) {
    var key = getKey();
    if (!key) {
      setInfo('<span style="color:#f87171">Brak klucza Twelve — wykres DEMO. Wpisz klucz w Ustawieniach.</span>');
      return false;
    }
    if (busy) return false;
    var c = cache[sym];
    if (c && c.ok && now() - c.at < 3 * 60 * 1000) {
      setInfo('<span style="color:#86efac">LIVE 5m</span> · ' + sym + ' · cache ' + Math.round((now() - c.at) / 1000) + 's');
      return true;
    }

    if (global.BTX_LIVE && typeof global.BTX_LIVE.fetchTwelve === 'function') {
      busy = true;
      setInfo('<span style="color:#fbbf24">Pobieram świece 5m…</span> ' + sym);
      try {
        await global.BTX_LIVE.fetchTwelve(sym);
        cache[sym] = { at: now(), ok: true };
        var age = seriesAgeMin(sym);
        setInfo('<span style="color:#86efac">LIVE 5m</span> · ' + sym + (age != null ? ' · ostatnia świeca ' + age + ' min temu' : ''));
        if (typeof global.drawCandles === 'function') global.drawCandles();
        return true;
      } catch (e) {
        setInfo('<span style="color:#f87171">LIVE błąd:</span> ' + (e.message || e));
        cache[sym] = { at: now(), ok: false };
        return false;
      } finally { busy = false; }
    }

    busy = true;
    setInfo('<span style="color:#fbbf24">Pobieram świece 5m…</span> ' + sym);
    try {
      var p = TD[sym] || { symbol: sym };
      var url = 'https://api.twelvedata.com/time_series?symbol=' + encodeURIComponent(p.symbol) +
        '&interval=5min&outputsize=120&timezone=UTC&apikey=' + encodeURIComponent(key);
      if (p.mic) url += '&mic_code=' + encodeURIComponent(p.mic);
      else if (p.exchange) url += '&exchange=' + encodeURIComponent(p.exchange);
      var j = await (await fetch(url)).json();
      if (!j || j.status === 'error' || !j.values || !j.values.length) {
        throw new Error((j && j.message) || 'brak danych');
      }
      var bars = [];
      for (var i = j.values.length - 1; i >= 0; i--) {
        var v = j.values[i];
        var b = {
          t: new Date(String(v.datetime).replace(' ', 'T') + 'Z').getTime(),
          o: +v.open, h: +v.high, l: +v.low, c: +v.close, v: +(v.volume || 0), live: true
        };
        if (isFinite(b.t) && b.c > 0) bars.push(b);
      }
      if (bars.length < 10) throw new Error('za mało świec (' + bars.length + ')');
      if (!global.ST) global.ST = {};
      global.ST.series = global.ST.series || {};
      global.ST.series[sym] = bars;
      global.ST.liveSource = global.ST.liveSource || {};
      global.ST.liveSource[sym] = now();
      cache[sym] = { at: now(), ok: true };
      var age2 = seriesAgeMin(sym);
      setInfo('<span style="color:#86efac">LIVE 5m</span> · ' + sym + ' · ' + bars.length + ' świec' +
        (age2 != null ? ' · ostatnia ' + age2 + ' min temu' : ''));
      if (typeof global.drawCandles === 'function') global.drawCandles();
      if (typeof global.render === 'function') try { global.render(); } catch (eR) {}
      return true;
    } catch (e2) {
      setInfo('<span style="color:#f87171">Nie pobrano LIVE:</span> ' + (e2.message || e2) + ' · może być DEMO');
      cache[sym] = { at: now(), ok: false };
      return false;
    } finally { busy = false; }
  }

  function currentSym() {
    var sel = document.getElementById('chart-sym');
    return (sel && sel.value) || (global.SYMBOLS && global.SYMBOLS[0] && global.SYMBOLS[0].s) || 'NVDA';
  }

  function onChartVisible() {
    var pane = document.getElementById('pane-chart');
    if (pane && pane.classList.contains('on')) {
      var sym = currentSym();
      if (sym !== lastSym || !isLiveSeries(sym)) {
        lastSym = sym;
        fetchBars(sym);
      } else {
        var age = seriesAgeMin(sym);
        setInfo('<span style="color:#86efac">LIVE 5m</span> · ' + sym +
          (age != null ? ' · ostatnia świeca ' + age + ' min temu' : ''));
      }
    }
  }

  function wire() {
    var sel = document.getElementById('chart-sym');
    if (sel && !sel.__chartLive) {
      sel.__chartLive = true;
      sel.addEventListener('change', function () {
        lastSym = '';
        fetchBars(currentSym()).then(function () {
          if (typeof global.drawCandles === 'function') global.drawCandles();
        });
      });
    }
    document.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-tab="chart"], button[data-tab="chart"]');
      if (t) setTimeout(onChartVisible, 80);
    });
    if (typeof global.drawCandles === 'function' && !global.drawCandles.__liveWrap) {
      var prev = global.drawCandles;
      global.drawCandles = function () {
        prev.apply(this, arguments);
        var sym = currentSym();
        if (!isLiveSeries(sym)) {
          var el = document.getElementById('chart-info');
          if (el && !/LIVE|Pobieram|Brak klucza|Nie pobrano/.test(el.textContent || '')) {
            setInfo('<span style="color:#fbbf24">DEMO / lokalne świece</span> · ' + sym +
              ' · wybierz instrument ponownie lub „Pobierz realne dane”');
          }
        }
      };
      global.drawCandles.__liveWrap = true;
    }
    var btn = document.getElementById('btn-real');
    if (btn && !btn.__chartLive) {
      btn.__chartLive = true;
      btn.addEventListener('click', function () {
        lastSym = '';
        cache[currentSym()] = null;
        fetchBars(currentSym());
      });
    }
  }

  function boot() {
    wire();
    setTimeout(onChartVisible, 1000);
    setInterval(function () {
      wire();
      var pane = document.getElementById('pane-chart');
      if (pane && pane.classList.contains('on')) {
        var sym = currentSym();
        if (!isLiveSeries(sym)) fetchBars(sym);
      }
    }, 60000);
  }

  global.BTX_CHART_LIVE = { fetch: fetchBars, isLive: isLiveSeries };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 700); });
  } else {
    setTimeout(boot, 700);
  }
})(typeof window !== 'undefined' ? window : globalThis);
