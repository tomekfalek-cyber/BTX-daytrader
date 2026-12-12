/**
 * Chart Live v2 (audit) — świece 5m z Twelve Data z poprawnym listingiem.
 * Nie zmienia reguł sygnałów ani risku — tylko ST.series + etykieta LIVE/DEMO/STALE.
 * Uwaga: to NIE jest feed XTB CFD; różnica vs xStation może wynikać ze spredu/CFD.
 */
(function (global) {
  'use strict';
  if (global.__BTX_CHART_LIVE_V2__) return;
  global.__BTX_CHART_LIVE_V2__ = true;
  global.__BTX_CHART_LIVE__ = true;

  var cache = {};
  var busy = false;
  var lastSym = '';

  /** Ta sama mapa co fetchReal / live-truth — unika złej giełdy (np. SAP bez XETR). */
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
    SIE: { symbol: 'SIE', mic: 'XETR' },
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

  function buildTdUrl(sym, key) {
    var p = TD[sym] || { symbol: sym };
    var url = 'https://api.twelvedata.com/time_series?symbol=' + encodeURIComponent(p.symbol) +
      '&interval=5min&outputsize=120&timezone=Exchange&apikey=' + encodeURIComponent(key);
    if (p.mic) url += '&mic_code=' + encodeURIComponent(p.mic);
    else if (p.exchange) url += '&exchange=' + encodeURIComponent(p.exchange);
    return url;
  }

  function parseBars(values) {
    var bars = [];
    for (var i = values.length - 1; i >= 0; i--) {
      var v = values[i];
      var ds = String(v.datetime || '').replace(' ', 'T');
      var t = new Date(ds).getTime();
      if (!isFinite(t)) t = new Date(ds + 'Z').getTime();
      var b = {
        t: t,
        o: +v.open, h: +v.high, l: +v.low, c: +v.close,
        v: +(v.volume || 0),
        live: true,
        src: 'twelve'
      };
      if (isFinite(b.t) && b.c > 0) bars.push(b);
    }
    return bars;
  }

  async function fetchBars(sym) {
    if (global.BTX_RT && global.BTX_RT.isFresh && global.BTX_RT.isFresh(150000)) return; // BTX_RT jest autorytatywnym źródłem cen/świec
    var key = getKey();
    if (!key) {
      setInfo('<span style="color:#f87171">Brak klucza Twelve — wykres DEMO (nie porównuj z XTB).</span>');
      return false;
    }
    if (busy) return false;
    var c = cache[sym];
    if (c && c.ok && now() - c.at < 3 * 60 * 1000) {
      setInfo('<span style="color:#86efac">LIVE 5m · Twelve Data</span> · ' + sym +
        ' · cache ' + Math.round((now() - c.at) / 1000) + 's · ≠ feed XTB CFD');
      return true;
    }

    // Prefer wspólny fetch z BTX_LIVE (ta sama seria co skaner)
    if (global.BTX_LIVE && typeof global.BTX_LIVE.fetchTwelve === 'function') {
      busy = true;
      setInfo('<span style="color:#fbbf24">Pobieram świece 5m…</span> ' + sym);
      try {
        await global.BTX_LIVE.fetchTwelve(sym);
        cache[sym] = { at: now(), ok: true };
        var age = seriesAgeMin(sym);
        setInfo('<span style="color:#86efac">LIVE 5m · Twelve Data</span> · ' + sym +
          (age != null ? ' · ostatnia świeca ~' + age + ' min' : '') +
          ' · źródło ≠ XTB CFD');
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
      var url = buildTdUrl(sym, key);
      var j = await (await fetch(url)).json();
      if (!j || j.status === 'error' || !j.values || !j.values.length) {
        throw new Error((j && j.message) || 'brak danych');
      }
      var bars = parseBars(j.values);
      if (bars.length < 10) throw new Error('za mało świec (' + bars.length + ')');
      if (!global.ST) global.ST = {};
      global.ST.series = global.ST.series || {};
      global.ST.series[sym] = bars;
      global.ST.liveSource = global.ST.liveSource || {};
      global.ST.liveSource[sym] = now();
      cache[sym] = { at: now(), ok: true };
      var age2 = seriesAgeMin(sym);
      setInfo('<span style="color:#86efac">LIVE 5m · Twelve Data</span> · ' + sym +
        (age2 != null ? ' · ostatnia świeca ~' + age2 + ' min' : '') +
        ' · źródło ≠ XTB CFD');
      if (typeof global.drawCandles === 'function') global.drawCandles();
      return true;
    } catch (e2) {
      setInfo('<span style="color:#f87171">Nie pobrano LIVE:</span> ' + (e2.message || e2) +
        ' · zostaje DEMO/lokalne');
      cache[sym] = { at: now(), ok: false };
      return false;
    } finally { busy = false; }
  }

  function currentSym() {
    var sel = document.getElementById('chart-sym');
    if (sel && sel.value) return sel.value;
    try {
      if (global.SYMBOLS && global.SYMBOLS[0]) return global.SYMBOLS[0].s;
    } catch (e) {}
    return 'NVDA';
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
        setInfo('<span style="color:#86efac">LIVE 5m · Twelve Data</span> · ' + sym +
          (age != null ? ' · ostatnia świeca ~' + age + ' min' : '') +
          ' · źródło ≠ XTB CFD');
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
              ' · nie porównuj z XTB · klucz Twelve w Ustawieniach');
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

  global.BTX_CHART_LIVE = {
    fetch: fetchBars,
    isLive: isLiveSeries,
    buildTdUrl: buildTdUrl,
    TD_MAP: TD
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 700); });
  } else {
    setTimeout(boot, 700);
  }
})(typeof window !== 'undefined' ? window : globalThis);
