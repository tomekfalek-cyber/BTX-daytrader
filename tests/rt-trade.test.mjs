// Testy "żadna bramka nie blokuje innej na stałe": wygasanie kill-switcha, streak guard, filtr OOS, święta, lejek bramek.
// Wymaga jsdom: npm i --no-save jsdom   (uruchamia prawdziwy index.html ze sztucznym zegarem)
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import vm from 'node:vm';
import { readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = await import('jsdom')); } catch { /* brak jsdom */ }
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };
const skip = !JSDOM && 'brak jsdom (npm i --no-save jsdom)';

// ---------- święta (czysty kod, bez przeglądarki) ----------
function holidays() {
  const sb = { Intl, Date }; sb.self = sb; vm.createContext(sb);
  vm.runInContext(readFileSync(join(ROOT, 'btx-holidays.js'), 'utf8'), sb);
  return sb.BTX_HOLIDAYS;
}
test('święta: NYSE, Xetra, GPW i FX', () => {
  const H = holidays(), t = (s, m) => H.isHoliday(m, Date.parse(s));
  assert.equal(t('2026-11-26T16:00:00Z', 'US'), true, 'Thanksgiving');
  assert.equal(t('2026-11-27T16:00:00Z', 'US'), false, 'dzień po Thanksgiving to normalna sesja');
  assert.equal(t('2026-07-03T15:00:00Z', 'US'), true, '4 lipca 2026 to sobota → obserwowane w piątek 3.07');
  assert.equal(t('2027-03-26T12:00:00Z', 'US') && t('2027-03-26T12:00:00Z', 'EU') && t('2027-03-26T12:00:00Z', 'PL'), true, 'Wielki Piątek 2027');
  assert.equal(t('2027-03-29T12:00:00Z', 'PL') && t('2027-03-29T12:00:00Z', 'EU'), true, 'Poniedziałek Wielkanocny 2027');
  assert.equal(t('2027-03-29T15:00:00Z', 'US'), false, 'Poniedziałek Wielkanocny: NYSE otwarta');
  assert.equal(t('2026-06-04T10:00:00Z', 'PL'), true, 'Boże Ciało 2026');
  assert.equal(t('2026-11-11T10:00:00Z', 'PL'), true, 'Święto Niepodległości');
  assert.equal(t('2026-12-25T12:00:00Z', 'FX'), true);
  assert.equal(t('2026-11-30T10:00:00Z', 'PL') || t('2026-11-30T16:00:00Z', 'US'), false, 'zwykły poniedziałek');
});

function serve() {
  const srv = http.createServer((req, res) => {
    const path = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
    const f = join(ROOT, path === '/' ? 'index.html' : path);
    if (!f.startsWith(ROOT) || !existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f));
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

async function boot(seed = {}) {
  const srv = await serve(), errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { const m = (e.detail && e.detail.message) || e.message || ''; if (!/getContext|googleapis|canvas|dynamic import|ERR_VM|Not implemented/i.test(m)) errors.push(m); });
  const dom = await JSDOM.fromURL(`http://127.0.0.1:${srv.address().port}/index.html`, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.HTMLCanvasElement.prototype.getContext = () => new Proxy(function () {}, { get: () => () => ({ addColorStop() {} }), set: () => true });
      for (const [k, v] of Object.entries(seed)) w.localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    }
  });
  const w = dom.window;
  await new Promise(r => setTimeout(r, 32000)); // strategy-pro nadpisuje openPos przez ~24 s po starcie; dopiero potem nakładki (OOS, streak, lejek) się utrzymują
  const Real = w.Date; let T = 0;
  w.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T; } };
  const sets = t => { T = t; };
  const seen = new Set(), logs = [];
  const run = (startUtc, cycles) => {
    const out = []; T = startUtc;
    for (let i = 0; i < cycles; i++) {
      T += 300000; w.cycle();
      for (const x of w.ST.log.slice(0, 40)) { const k = x.t + '|' + x.m; if (!seen.has(k)) { seen.add(k); logs.push(x.m); out.push(x.m); } }
    }
    return out;
  };
  return { w, errors, run, logs, sets, close() { w.close(); srv.close(); } };
}

// RT zasila bramki openPos (btx-live-truth.js / btx-all-quotes.js): z notowaniami RT bot ma dochodzić do otwarć,
// a nie zatrzymywać się na "BLOKADA <sym>: brak świeżej LIVE — nie otwieram".
test('RT + handel: bramki LIVE nie blokują otwierania pozycji, gdy notowania pochodzą z btx-realtime.js', { skip, timeout: 290000 }, async () => {
  const app = await boot({});
  try {
    const { w } = app;
    const BAR = 300000;
    let seed = 12345; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const px = {}; w.SYMBOLS.forEach(m => { const a = w.ST.series[m.s]; px[m.s] = (a && a.length && a[a.length - 1].c) || m.b; });
    const feed = T => {
      w.SYMBOLS.forEach(m => {
        const s = m.s; px[s] *= 1 + (rnd() - 0.5) * 0.004;
        const end = Math.floor(T / BAR) * BAR, bars = [];
        for (let i = 59; i >= 0; i--) { const c = px[s] * (1 + Math.sin((T / BAR - i) / 7) * 0.002); bars.push({ t: end - i * BAR, o: c, h: c * 1.0006, l: c * 0.9994, c, v: 100 }); }
        w.BTX_RT._applyQuote(s, { px: px[s], ts: T, ccy: /^(ASML|SAP|SIE)/.test(s) ? 'EUR' : 'USD', bars, src: 'test' });
      });
      w.BTX_RT._commit();
    };
    const all = [];
    for (const day of [Date.UTC(2026, 10, 30, 13, 0), Date.UTC(2026, 11, 1, 13, 0)]) {
      for (let i = 0; i < 96; i++) { const t0 = day + i * BAR; app.sets(t0 + BAR); feed(t0 + BAR); all.push(...app.run(t0, 1)); /* zegar strony ustawiony PRZED podaniem notowań */ }
    }
    const blok = all.filter(m => /^BLOKADA .*LIVE/.test(m));
    const opens = all.filter(m => /^OTWARCIE/.test(m));
    console.log('# RT-handel: otwarcia =', opens.length, '| BLOKADA…LIVE =', blok.length, '| próbki:', JSON.stringify(blok.slice(0, 3)));
    assert.equal(blok.length, 0, 'bramka "brak świeżej LIVE" nadal blokuje mimo notowań RT: ' + blok.slice(0, 3).join(' | '));
    assert.ok(w.BTX_LIVE_TRUTH.Q.NVDA && w.BTX_LIVE_TRUTH.Q.NVDA.live, 'BTX_LIVE_TRUTH.Q zasilone przez RT');
    assert.ok(w.BTX_ALL_QUOTES.Q.NVDA && w.BTX_ALL_QUOTES.Q.NVDA.live, 'BTX_ALL_QUOTES.Q zasilone przez RT');
    assert.deepEqual(app.errors, [], 'błędy JS: ' + app.errors.join(' || '));
  } finally { app.close(); }
});
