// Jakość danych per instrument: klasyfikacja, przyczyny, zerowanie sygnałów niewiarygodnych (tylko w trybie LIVE).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
function mk({ key = true, info = {}, liveSource = {}, open = true } = {}) {
  const T = Date.UTC(2026, 11, 2, 10, 0), sb = { Date: { now: () => T }, setInterval: undefined };
  Object.assign(sb, {
    SYMBOLS: [{ s: 'EURUSD', mkt: 'FX' }, { s: 'NVDA', mkt: 'US' }, { s: 'ASML', mkt: 'EU' }, { s: 'SAP', mkt: 'EU' }],
    ST: { liveSource }, sessionOpen: () => open,
    BTX_LIVE: { getKey: () => (key ? 'k' : ''), info, freshMs: () => 15 * 60000 }
  });
  sb.window = undefined; sb.globalThis = sb; vm.createContext(sb);
  vm.runInContext(readFileSync(join(ROOT, 'btx-data-quality.js'), 'utf8'), sb);
  return { DQ: sb.BTX_DQ, T };
}
const live = T => ({ ok: true, fetchedAt: T - 3 * 60000 });

test('bez klucza: DEMO (dane syntetyczne dozwolone, bo użytkownik wie, że to demo)', () => {
  const { DQ } = mk({ key: false });
  assert.equal(DQ.status('ASML').grade, 'DEMO'); assert.equal(DQ.canDecide('ASML'), true); assert.equal(JSON.stringify(DQ.bad()), '[]');
});

test('z kluczem: LIVE / NIEAKTUALNE / rynek zamknięty / kwotowanie / brak danych', () => {
  const T = Date.UTC(2026, 11, 2, 10, 0);
  assert.equal(mk({ info: { EURUSD: live(T) } }).DQ.status('EURUSD').grade, 'LIVE');
  assert.equal(mk({ info: { EURUSD: { ok: true, fetchedAt: T - 40 * 60000 } } }).DQ.status('EURUSD').grade, 'STALE');
  assert.equal(mk({ info: { EURUSD: { ok: true, fetchedAt: T - 40 * 60000 } }, open: false }).DQ.status('EURUSD').grade, 'CLOSED');
  assert.equal(mk({ liveSource: { ASML: T - 5 * 60000 } }).DQ.status('ASML').grade, 'QUOTE');
  const s = mk({ info: { ASML: { ok: false, err: 'This symbol is available with the Grow plan' } } }).DQ.status('ASML');
  assert.equal(s.grade, 'SEED'); assert.match(s.reason, /plan Twelve Data/); assert.equal(s.decide, false);
});

test('sygnały instrumentów bez wiarygodnych danych są zerowane, pozostałe nietknięte', () => {
  const T = Date.UTC(2026, 11, 2, 10, 0), { DQ } = mk({ info: { EURUSD: live(T), ASML: { ok: false, err: 'plan' } }, liveSource: {} });
  const out = DQ.wrap(() => [{ sym: 'ASML', side: 'LONG', strength: 5 }, { sym: 'EURUSD', side: 'LONG', strength: 5 }])();
  const a = out.find(x => x.sym === 'ASML'), e = out.find(x => x.sym === 'EURUSD');
  assert.equal(a.side, 'WAIT'); assert.equal(a.strength, 0); assert.equal(a.dataBlocked, 'SEED');
  assert.equal(e.side, 'LONG'); assert.equal(e.strength, 5);
  assert.equal(JSON.stringify(DQ.bad().map(x => x.sym).sort()), JSON.stringify(['ASML', 'NVDA', 'SAP']));
});

test('w trybie DEMO sygnały nie są zerowane', () => {
  const { DQ } = mk({ key: false });
  const out = DQ.wrap(() => [{ sym: 'ASML', side: 'LONG', strength: 4 }])();
  assert.equal(out[0].side, 'LONG');
});
