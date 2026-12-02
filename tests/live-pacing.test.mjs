// Symulacja całego dnia odświeżania cen LIVE (Twelve Data) na sztucznym zegarze i mocku API.
// Pilnuje: dzienny budżet (780) starcza do końca ostatniej sesji, limit 7 zapytań/min, ceny w sesji są "świeże" przez większość czasu.
// Regres: stałe 5 min × 13 instrumentów × 2 zapytania wyczerpywało budżet po ok. 3 h i do północy UTC ceny były nieaktualne.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = await import('jsdom')); } catch { /* brak jsdom */ }
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };
const skip = !JSDOM && 'brak jsdom (npm i --no-save jsdom)';

function serve() {
  const srv = http.createServer((req, res) => {
    const path = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
    const f = join(ROOT, path === '/' ? 'index.html' : path);
    if (!f.startsWith(ROOT) || !existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f));
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

test('budżet Twelve starcza na cały dzień, a ceny w sesji pozostają świeże (pacing)', { skip, timeout: 290000 }, async () => {
  const srv = await serve(), vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = await JSDOM.fromURL(`http://127.0.0.1:${srv.address().port}/index.html`, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.HTMLCanvasElement.prototype.getContext = () => new Proxy(function () {}, { get: () => () => ({ addColorStop() {} }), set: () => true });
      w.localStorage.setItem('btx_twelve_key', 'test-key');
    }
  });
  const w = dom.window;
  await new Promise(r => setTimeout(r, 12000));
  try {
    const Real = w.Date; let T = Date.UTC(2030, 11, 3, 5, 55);                  // wtorek 3.12.2030, 06:55 w Warszawie (data późniejsza niż zegar systemowy)
    w.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T; } };
    w.localStorage.setItem('btx_live_budget', JSON.stringify({ day: '2030-12-03', n: 0 }));
    w.CFG.provider = 'twelve';

    // --- mock Twelve Data: licznik kredytów (time_series=1, quote=1) i limit na minutę ---
    const meta = {}; for (const m of w.SYMBOLS) meta[m.td || m.s] = m;
    let credits = 0, quotes = 0, perMin = {}, maxPerMin = 0;
    const px = (m, t) => m.b * (1 + 0.002 * Math.sin(t / 3.6e6 + m.b));
    w.fetch = async (url) => {
      const u = new URL(String(url)), sym = u.searchParams.get('symbol'), m = meta[sym] || meta[sym && sym.split(':')[0]];
      const key = Math.floor(T / 60000); perMin[key] = (perMin[key] || 0) + 1; maxPerMin = Math.max(maxPerMin, perMin[key]); credits++;
      if (!m) return { json: async () => ({ status: 'error', code: 404, message: 'symbol not found' }) };
      if (u.pathname === '/quote') { quotes++; return { json: async () => ({ close: String(px(m, T)), currency: m.ccy || 'USD' }) }; }
      const n = Math.min(+u.searchParams.get('outputsize') || 400, 400), last = Math.floor(T / 300000) * 300000, values = [];
      for (let i = 0; i < n; i++) { const t = last - i * 300000, p = px(m, t); values.push({ datetime: new Date(t).toISOString().slice(0, 19).replace('T', ' '), open: String(p), high: String(p * 1.0004), low: String(p * 0.9996), close: String(p), volume: '1000' }); }
      return { json: async () => ({ status: 'ok', meta: { currency: m.ccy || 'USD' }, values }) };
    };

    const p0 = w.BTX_LIVE.pacing();
    assert.ok(p0.factor >= 1.4, 'popyt wyraźnie przekracza budżet, więc pacing musi rozciągnąć interwał: ' + JSON.stringify(p0));

    // --- symulacja 06:55 → 22:30 czasu warszawskiego, tick co 3 s jak w aplikacji ---
    const end = Date.UTC(2030, 11, 3, 21, 30);
    let inSess = 0, fresh = 0, firstDry = null;
    while (T < end) {
      T += 3000; await w.BTX_LIVE.tick();
      if (T % 300000 < 3000 && T > Date.UTC(2030, 11, 3, 7, 30)) {                 // próbkuj co 5 min po rozgrzewce
        for (const m of w.SYMBOLS) {
          if (!w.sessionOpen(m.mkt)) continue;
          inSess++; if (w.BTX_LIVE.status(m).ok) fresh++;
        }
      }
      if (!firstDry && w.BTX_LIVE.budget().n >= 780) firstDry = T;
    }
    const used = w.BTX_LIVE.budget().n, frac = fresh / inSess;
    assert.ok(used <= 780, `przekroczono budżet: ${used}`);
    assert.equal(firstDry, null, 'budżet wyczerpany przed końcem dnia: ' + (firstDry && new Date(firstDry).toISOString()));
    assert.ok(used >= 450, `budżet prawie niewykorzystany (${used}) — odświeżanie zbyt rzadkie`);
    assert.ok(maxPerMin <= 7, `więcej niż 7 zapytań/min: ${maxPerMin}`);
    assert.ok(frac >= 0.85, `w sesji świeże tylko ${(frac * 100).toFixed(0)}% próbek (kredyty ${credits}, w tym quote ${quotes})`);
    assert.equal((w.ST.log || []).filter(l => /wyczerpany dzienny limit/.test(l.m)).length, 0);
    console.log(`# pacing: kredyty ${used}/780 (quote ${quotes}), świeże w sesji ${(frac * 100).toFixed(0)}%, start: ${JSON.stringify(p0)}`);
  } finally { w.close(); srv.close(); }
});
