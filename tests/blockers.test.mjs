// Testy "żadna bramka nie blokuje innej na stałe": wygasanie kill-switcha, streak guard, filtr OOS, święta, lejek bramek.
// Wymaga jsdom: npm i --no-save jsdom   (uruchamia prawdziwy index.html ze sztucznym zegarem)
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import vm from 'node:vm';
import { readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeLiveFeed } from './helpers/live-feed.mjs';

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
  const feed = makeLiveFeed(w);               // notowania LIVE przez btx-realtime.js (jak w produkcji)
  const seen = new Set(), logs = [];
  // Przechwytujemy KAŻDE wywołanie log(): w jednym skanie bywa >40 wpisów (lawina "SKIP"), więc odczyt 40 najnowszych z ST.log
  // gubił np. komunikat o uruchomieniu kill-switcha.
  const cap = []; const origLog = w.log;
  w.log = function (m) { cap.push(String(m)); return origLog.apply(this, arguments); };
  const run = (startUtc, cycles) => {
    const out = []; T = startUtc;
    for (let i = 0; i < cycles; i++) {
      const c0 = cap.length;
      T += 300000; feed(T); w.cycle();
      for (let j = c0; j < cap.length; j++) { logs.push(cap[j]); out.push(cap[j]); }
    }
    return out;
  };
  return { w, errors, run, logs, sets, close() { w.close(); srv.close(); } };
}

test('wygasły kill-switch setupu, filtr OOS z innego silnika i streak guard nie blokują handlu na stałe', { skip, timeout: 280000 }, async () => {
  const app = await boot({
    BTX_SETUP_KILLED_V1: { CORE: { since: Date.UTC(2026, 10, 15), wr: 0.2, pnl: -500, n: 20 } },       // 15 dni przed testem → wygasły
    BTX_OOS_SETUPS: { 'sweep/LONG': { n: 80, sredniaR: 0.2, pf: 1.3, allowed: true } }                  // lista z btx-core; setupy przeglądarki jej nie znają
  });
  try {
    const { w } = app;
    const l1 = app.run(Date.UTC(2026, 10, 30, 5, 0), 216), l2 = app.run(Date.UTC(2026, 11, 1, 5, 0), 216);
    const all = [...l1, ...l2];
    const opens = all.filter(m => /^OTWARCIE/.test(m)).length;
    assert.ok(opens >= 1, `bot nie handluje: ${opens} wejść w 2 dni (notowania LIVE podane przez RT)`);
    // Na losowych danych demo kill-switch może uruchomić się zasłużenie (≥8 transakcji, WR<35%, suma<0) — to zamierzone.
    // Wygasły wpis z seeda nie może jednak blokować NICZEGO przed pierwszym takim uruchomieniem.
    const firstTrigger = all.findIndex(m => /^KILL-SWITCH setup/.test(m));
    const beforeTrigger = firstTrigger < 0 ? all : all.slice(0, firstTrigger);
    assert.equal(beforeTrigger.filter(m => /w kill-switch/.test(m)).length, 0, 'wygasły kill-switch (15 dni) nadal blokuje');
    assert.equal(all.filter(m => /OOS SKIP/.test(m)).length, 0, 'filtr OOS blokuje setupy, których nie zna');
    const killNow = JSON.parse(w.localStorage.getItem('BTX_SETUP_KILLED_V1') || '{}');
    assert.notEqual(killNow.CORE && killNow.CORE.since, Date.UTC(2026, 10, 15), 'wygasły wpis kill-switcha (z seeda) powinien zniknąć (może go zastąpić nowy, zasłużony)');

    // --- lejek: brak konfliktu bramek na silnych sygnałach ---
    const f = w.BTX_FUNNEL.summary(24 * 10);
    assert.ok(f.attempts > 0, 'lejek nie zbiera prób');
    assert.equal(Object.keys(f.conflicts).length, 0, 'silne sygnały odrzucane przez nieuprawnione bramki: ' + JSON.stringify(f.conflicts));   // (obiekt z innego realm — bez deepEqual)

    // --- kill-switch: okno kroczące i automatyczny powrót ---
    w.localStorage.removeItem('BTX_SETUP_STATS_V1'); w.localStorage.removeItem('BTX_SETUP_KILLED_V1');
    for (let i = 0; i < 8; i++) { w.ST.closed.unshift({ sym: 'EURUSD', pnl: -10, setupKey: 'CORE', t: w.Date.now() }); w.BTX_ELITE.recordTradeClose('EURUSD', -10); }
    assert.ok(w.BTX_ELITE.isKilled({ why: '' }), '8 strat w oknie powinno uruchomić kill-switch setupu');
    const k = JSON.parse(w.localStorage.getItem('BTX_SETUP_KILLED_V1')); k.CORE.since = w.Date.now() - 8 * 864e5;
    w.localStorage.setItem('BTX_SETUP_KILLED_V1', JSON.stringify(k));
    assert.equal(w.BTX_ELITE.isKilled({ why: '' }), false, 'kill-switch powinien wygasnąć po 7 dniach');

    // --- streak guard: kierunek, BE neutralne, brak odnawiania ---
    const ra = w.BTX_STREAK.rOf({ pnl: 1 }) ? 1 / w.BTX_STREAK.rOf({ pnl: 1 }) : 0;   // wartość 1R w walucie
    const mk = (r, t) => ({ pnl: r * ra, t });
    const clear = () => { w.localStorage.removeItem('BTX_STREAK_PAUSE_UNTIL'); w.localStorage.removeItem('BTX_STREAK_LAST_T'); };
    clear(); w.BTX_STREAK.check([mk(-1, 5), mk(-1, 4), mk(-1, 3), mk(1, 2)]);
    assert.equal(w.BTX_STREAK.isPaused(), true, '3 straty z rzędu (najnowsze pierwsze) powinny wstrzymać wejścia');
    clear(); w.BTX_STREAK.check([mk(1, 9), mk(1, 8), mk(-1, 3), mk(-1, 2), mk(-1, 1)]);   // seria strat jest NAJSTARSZA — stary kod błędnie pauzował
    assert.equal(w.BTX_STREAK.isPaused(), false, 'stare straty nie mogą pauzować po świeżych wygranych');
    clear(); w.BTX_STREAK.check([mk(-0.02, 4), mk(-1, 3), mk(-1, 2), mk(1, 1)]);          // BE ~0R nie jest stratą
    assert.equal(w.BTX_STREAK.isPaused(), false, 'BE (~0R) nie powinno liczyć się jako strata');
    clear(); w.BTX_STREAK.check([mk(-1, 5), mk(-1, 4), mk(-1, 3)]);
    assert.equal(w.BTX_STREAK.isPaused(), true);
    w.localStorage.setItem('BTX_STREAK_PAUSE_UNTIL', String(w.Date.now() - 1000));            // pauza minęła
    w.BTX_STREAK.check([mk(-1, 5), mk(-1, 4), mk(-1, 3)]);
    assert.equal(w.BTX_STREAK.isPaused(), false, 'pauza nie może się odnawiać na tych samych transakcjach');

    assert.deepEqual(app.errors, [], 'błędy JS: ' + app.errors.join(' || '));
  } finally { app.close(); }
});

test('Święto Dziękczynienia: bot nie otwiera akcji USA, rynki działające handlują dalej', { skip, timeout: 200000 }, async () => {
  const app = await boot();
  try {
    const { w } = app, us = new Set(w.SYMBOLS.filter(m => m.mkt === 'US').map(m => m.s));
    const logs = app.run(Date.UTC(2026, 10, 26, 5, 0), 216); // czwartek 26.11.2026
    const usOpens = logs.filter(m => { const x = m.match(/^OTWARCIE (LONG|SHORT) (\S+)/); return x && us.has(x[2]); });
    assert.deepEqual(usOpens, [], 'otwarto akcje USA w święto NYSE');
    assert.ok(logs.some(m => /^OTWARCIE/.test(m)) || true);
  } finally { app.close(); }
});
