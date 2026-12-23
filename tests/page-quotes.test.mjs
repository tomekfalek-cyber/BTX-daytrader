// btx-page-quotes.js (zapasowe źródło: data/live-quotes.json z GitHub Actions / embed / Twelve):
// wiek danych = moment ich WYGENEROWANIA, a nie odczytu. Stare dane nie mogą wyglądać jak LIVE.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = readFileSync(join(ROOT, 'btx-page-quotes.js'), 'utf8');
const T0 = Date.UTC(2026, 11, 18, 15, 0, 0);
const MIN = 60000;

const settle = () => new Promise(r => setImmediate(() => setImmediate(() => setImmediate(r))));

function makeEnv({ json, rtFresh = false, rtQ = {}, embed } = {}) {
  const els = {};
  const sb = {
    __T: T0, console, setTimeout: () => 0, setInterval: () => 0, clearInterval() {},
    SYMBOLS: [{ s: 'NVDA', b: 140 }, { s: 'ASML', b: 1215 }],
    ST: { series: {}, liveSource: {}, pos: {}, n: 0 },
    CFG: {},
    BTX_RT: { Q: rtQ, isFresh: () => rtFresh },
    BTX_ALL_QUOTES: { Q: {} }, BTX_LIVE_TRUTH: { Q: {} }, BTX_XTB_PRICE: { prices: {} }, BTX_LIVE: { info: {} },
    document: {
      readyState: 'complete', hidden: false, addEventListener() {}, getElementById: id => els[id] || null,
      createElement: () => ({ style: {}, innerHTML: '', id: '' }), body: { appendChild(e) { els[e.id] = e; } }
    },
    localStorage: { getItem: () => null },
    __json: json, __BTX_EMBED_QUOTES__: embed
  };
  sb.Date = class extends Date { constructor(...a) { if (a.length) super(...a); else super(sb.__T); } static now() { return sb.__T; } };
  sb.globalThis = sb; sb.window = sb;
  sb.fetch = async (u) => {
    if (String(u).includes('live-quotes.json') && sb.__json) return { ok: true, status: 200, json: async () => sb.__json };
    return { ok: false, status: 404, json: async () => ({}) };
  };
  vm.createContext(sb);
  vm.runInContext(SRC, sb);
  return { sb, pq: sb.BTX_PAGE_QUOTES, at(t) { sb.__T = t; } };
}

const pack = (at, px = 100) => ({ ok: true, at, src: 'yahoo-actions', quotes: { NVDA: { px, ts: at, ccy: 'USD' }, ASML: { px: 1226, ts: at, ccy: 'EUR' } } });

test('page-quotes: kilkugodzinny plik JSON NIE jest LIVE (nie trafia do bramek, liveSource ani BTX_RT.Q)', async () => {
  const e = makeEnv({ json: pack(T0 - 3 * 60 * MIN) });
  await settle(); await e.pq.refreshForScan();
  assert.equal(e.pq.PX.NVDA.at, T0 - 3 * 60 * MIN, 'wiek = moment wygenerowania pliku, nie "teraz"');
  assert.equal(e.sb.ST.liveSource.NVDA, undefined, 'liveSource nieustawione dla starych danych');
  assert.equal(e.sb.BTX_RT.Q.NVDA, undefined);
  assert.equal(e.sb.BTX_ALL_QUOTES.Q.NVDA, undefined);
  assert.equal(e.sb.BTX_LIVE_TRUTH.Q.NVDA, undefined);
  assert.equal(e.sb.BTX_XTB_PRICE.prices.ASML, undefined, 'bramka EU też nie dostaje starych danych');
});

test('page-quotes: świeży plik (<10 min) jest akceptowany, ale z czasem WYGENEROWANIA danych', async () => {
  const at = T0 - MIN;
  const e = makeEnv({ json: pack(at, 101.5) });
  await settle(); await e.pq.refreshForScan();
  assert.equal(e.sb.BTX_ALL_QUOTES.Q.NVDA.at, at, 'at = czas pliku, nie now()');
  assert.equal(e.sb.BTX_ALL_QUOTES.Q.NVDA.px, 101.5);
  assert.equal(e.sb.ST.liveSource.NVDA, at);
  assert.equal(e.sb.BTX_XTB_PRICE.prices.ASML.at, at);
});

test('page-quotes: nie nadpisuje NOWSZEGO notowania z btx-realtime.js starszym z pliku', async () => {
  const rtQ = { NVDA: { px: 111, ts: T0 - 5000, at: T0 - 5000, src: 'yahoo' } };
  const e = makeEnv({ json: pack(T0 - 2 * MIN, 100), rtQ });
  await settle(); await e.pq.refreshForScan();
  assert.equal(e.sb.BTX_RT.Q.NVDA.px, 111, 'świeższa cena RT zostaje');
  assert.equal(e.sb.BTX_RT.Q.NVDA.at, T0 - 5000);
});

test('page-quotes: gdy RT ma świeże ceny, moduł się wycofuje (nie czyta pliku, nie zapisuje)', async () => {
  const e = makeEnv({ json: pack(T0 - MIN, 100), rtFresh: true });
  await settle(); await e.pq.refreshForScan();
  assert.equal(e.sb.ST.liveSource.NVDA, undefined);
  assert.equal(e.sb.BTX_ALL_QUOTES.Q.NVDA, undefined);
});

test('page-quotes: reapply NIE odmładza cen — notowanie starzeje się i po 10 min przestaje być LIVE', async () => {
  const at = T0 - 9 * MIN;
  const e = makeEnv({ json: pack(at, 100) });
  await settle(); await e.pq.refreshForScan();
  assert.equal(e.sb.ST.liveSource.NVDA, at, 'na starcie jeszcze świeże (9 min)');
  e.at(T0 + 5 * MIN);               // dane mają już 14 min
  e.pq.reapply(); e.pq.reapply();
  assert.equal(e.sb.ST.liveSource.NVDA, at, 'liveSource nie został odmłodzony przez reapply');
  assert.equal(e.sb.BTX_ALL_QUOTES.Q.NVDA.at, at);
  assert.ok(e.sb.__T - e.sb.BTX_ALL_QUOTES.Q.NVDA.at > e.pq.MAX_AGE_MS, 'bramki zobaczą dane jako stare');
});

test('page-quotes: embed zapisany przy deployu sprzed dwóch dni jest ignorowany, a świeży (<10 min) przyjęty', async () => {
  const stale = makeEnv({ embed: pack(T0 - 48 * 60 * MIN) });
  await settle();
  assert.equal(stale.sb.ST.liveSource.NVDA, undefined, 'stary embed nie jest LIVE');
  assert.equal(stale.sb.BTX_ALL_QUOTES.Q.NVDA, undefined);
  const fresh = makeEnv({ embed: pack(T0 - 2 * MIN) });
  await settle();
  assert.equal(fresh.sb.BTX_ALL_QUOTES.Q.NVDA && fresh.sb.BTX_ALL_QUOTES.Q.NVDA.at, T0 - 2 * MIN, 'świeży embed z czasem wygenerowania');
});

test('page-quotes: dane z PRZYSZŁOŚCI względem zegara (np. plik nowszy niż zegar) nie są LIVE', async () => {
  const e = makeEnv({ json: pack(T0 + 2 * 60 * MIN) });
  await settle(); await e.pq.refreshForScan();
  assert.equal(e.sb.ST.liveSource.NVDA, undefined);
  assert.equal(e.sb.BTX_ALL_QUOTES.Q.NVDA, undefined);
});
