// xtb-price-align.js (ceny EU: ASML/SAP/SIE): cena zastępcza z "embed" (zapisana w stronie przy deployu) nie może być LIVE,
// jeśli jest stara; moduł nie może się wykonać dwa razy (dwa rozbieżne obiekty prices).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = readFileSync(join(ROOT, 'xtb-price-align.js'), 'utf8');
const T0 = Date.UTC(2026, 11, 18, 15, 0, 0), MIN = 60000;
const settle = () => new Promise(r => setImmediate(() => setImmediate(() => setImmediate(r))));

function makeEnv(embed) {
  const sb = {
    __T: T0, console, setTimeout: (f) => { setImmediate(f); return 0; }, setInterval: () => 0, clearInterval() {},   // sleep() w module ma się wykonać od razu
    SYMBOLS: [{ s: 'ASML', b: 1215 }, { s: 'SAP', b: 187 }, { s: 'SIE.DE', b: 260 }],
    ST: { series: {}, liveSource: {}, pos: {}, n: 0 }, CFG: {},
    document: { readyState: 'complete', hidden: false, addEventListener() {}, getElementById: () => null, createElement: () => ({ style: {} }), body: { appendChild() {} } },
    localStorage: { getItem: () => null }, __BTX_EMBED_QUOTES__: embed
  };
  sb.Date = class extends Date { constructor(...a) { if (a.length) super(...a); else super(sb.__T); } static now() { return sb.__T; } };
  sb.globalThis = sb; sb.window = sb;
  sb.fetch = async () => ({ ok: false, status: 404, text: async () => '', json: async () => ({}) });   // wszystkie źródła sieciowe padają
  vm.createContext(sb); vm.runInContext(SRC, sb);
  return sb;
}
const pack = at => ({ ok: true, at, quotes: { ASML: { px: 1226, ccy: 'EUR' }, SAP: { px: 188, ccy: 'EUR' }, 'SIE.DE': { px: 261, ccy: 'EUR' } } });

test('xtb-price-align: stary embed (2 dni) NIE jest oznaczany jako LIVE, gdy źródła sieciowe zawodzą', async () => {
  const sb = makeEnv(pack(T0 - 2 * 24 * 60 * MIN));
  await sb.BTX_XTB_PRICE.refresh(); await settle();
  assert.equal(sb.ST.liveSource.ASML, undefined, 'ASML nie jest LIVE na podstawie starego embeda');
  assert.equal(sb.ST.liveSource.SAP, undefined);
  assert.ok(!(sb.BTX_XTB_PRICE.prices.ASML && sb.BTX_XTB_PRICE.prices.ASML.live), 'tabela cen EU bez wpisu LIVE');
});

test('xtb-price-align: świeży embed (2 min) jest akceptowany', async () => {
  const sb = makeEnv(pack(T0 - 2 * MIN));
  await sb.BTX_XTB_PRICE.refresh(); await settle();
  assert.ok(sb.ST.liveSource.ASML, 'świeży embed → LIVE');
});

test('xtb-price-align: drugie wczytanie modułu jest pomijane (jeden obiekt prices)', async () => {
  const sb = makeEnv(pack(T0 - 2 * MIN));
  const first = sb.BTX_XTB_PRICE;
  vm.runInContext(SRC, sb);
  assert.equal(sb.BTX_XTB_PRICE, first, 'ten sam obiekt po ponownym wczytaniu');
});
