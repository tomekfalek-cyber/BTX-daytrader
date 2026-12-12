/**
 * BTX quotes Worker (opcjonalny, ale zalecany) — notowania i świece 5m z Yahoo, po stronie serwera.
 *
 * Po co: przeglądarka nie może niezawodnie wołać Yahoo (CORS), a publiczne proxy (corsproxy, allorigins)
 * bywają limitowane/wyłączone. Ten Worker robi jedno zapytanie na wszystkie symbole i zwraca je z CORS.
 *
 * Wdrożenie (Cloudflare → Workers → Create → wklej ten plik → Deploy), potem w aplikacji:
 *   Ustawienia → Worker URL: https://twoj-worker.workers.dev
 * btx-realtime.js sam zacznie używać /quotes (gdy Worker nie odpowiada, wraca do Yahoo bezpośrednio).
 *
 * GET /quotes?symbols=NVDA,ASML.AS,EURUSD=X&range=1d|5d
 *   → { ok:true, ts, quotes: { "<symbol Yahoo>": { px, ts, ccy, bars:[[t,o,h,l,c,v],...] } }, errors:{...} }
 * GET /health → { ok:true }
 *
 * Bez kluczy API, tylko publiczne dane. Dozwolone symbole: [A-Za-z0-9.=^-]{1,15}, maks. 20 na zapytanie.
 */
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': '*',
  'access-control-max-age': '86400'
};

function json(body, status, extra) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, CORS, extra || {})
  });
}

async function fetchOne(sym, range) {
  const q = '/v8/finance/chart/' + encodeURIComponent(sym) + '?interval=5m&range=' + range + '&includePrePost=false';
  let lastErr = 'brak odpowiedzi';
  for (const host of ['query1', 'query2']) {
    try {
      const r = await fetch('https://' + host + '.finance.yahoo.com' + q, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BTX-quotes/1.0)', 'Accept': 'application/json' },
        cf: { cacheTtl: 5, cacheEverything: true }
      });
      if (!r.ok) { lastErr = 'HTTP ' + r.status; continue; }
      const j = await r.json();
      const r0 = j && j.chart && j.chart.result && j.chart.result[0];
      if (!r0 || !r0.meta) { lastErr = 'brak danych'; continue; }
      const qd = r0.indicators && r0.indicators.quote && r0.indicators.quote[0];
      const ts = r0.timestamp || [];
      const bars = [];
      if (qd) {
        for (let i = 0; i < ts.length; i++) {
          const c = +(qd.close && qd.close[i]);
          if (!(c > 0)) continue;
          const o = +(qd.open && qd.open[i]) || c;
          bars.push([ts[i] * 1000, o, +(qd.high && qd.high[i]) || Math.max(o, c), +(qd.low && qd.low[i]) || Math.min(o, c), c, +(qd.volume && qd.volume[i]) || 0]);
        }
      }
      let px = +r0.meta.regularMarketPrice || 0;
      let t = (+r0.meta.regularMarketTime || 0) * 1000;
      if (!(px > 0) && bars.length) { px = bars[bars.length - 1][4]; t = bars[bars.length - 1][0]; }
      if (!(px > 0)) { lastErr = 'brak ceny'; continue; }
      return { ok: true, quote: { px, ts: t || Date.now(), ccy: String(r0.meta.currency || '').toUpperCase(), bars } };
    } catch (e) { lastErr = String((e && e.message) || e); }
  }
  return { ok: false, error: lastErr };
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(request.url);
    if (url.pathname === '/health') return json({ ok: true, ts: Date.now() });
    if (url.pathname !== '/quotes') return json({ ok: false, error: 'not found' }, 404);

    const syms = String(url.searchParams.get('symbols') || '').split(',').map(s => s.trim()).filter(Boolean);
    if (!syms.length || syms.length > 20 || syms.some(s => !/^[A-Za-z0-9.=^-]{1,15}$/.test(s))) {
      return json({ ok: false, error: 'bad symbols' }, 400);
    }
    const range = url.searchParams.get('range') === '5d' ? '5d' : '1d';
    const results = await Promise.all(syms.map(s => fetchOne(s, range)));
    const quotes = {}, errors = {};
    syms.forEach((s, i) => { if (results[i].ok) quotes[s] = results[i].quote; else errors[s] = results[i].error; });
    return json({ ok: Object.keys(quotes).length > 0, ts: Date.now(), quotes, errors });
  }
};
