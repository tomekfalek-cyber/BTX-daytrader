import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionInfo } from '../btx-core.mjs';
import { perSetup, walkForward, robustness, validate, verdict, DEFAULT_CRITERIA } from '../btx-validate.mjs';

function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function noise(mkt, seed, days = 150) {
  const r = mulberry32(seed), g = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
  const out = []; let p = 100; const s0 = Date.UTC(2026, 0, 5);
  for (let t = s0; t < s0 + days * 864e5; t += 3e5) {
    const si = sessionInfo(t, mkt); if (!si.open) continue;
    const u = 1 + 0.8 * Math.exp(-si.since / 30) + 0.5 * Math.exp(-si.left / 30);
    const o = p; p = o * Math.exp(g() * 0.0012 * u);
    out.push({ t, o, h: Math.max(o, p) * (1 + Math.abs(g()) * 0.0004), l: Math.min(o, p) * (1 - Math.abs(g()) * 0.0004), c: p, v: 1000 });
  }
  return out;
}

test('perSetup: grupuje po setupie i kierunku, oznacza małe próby', () => {
  const t = [{ setup: 'sweep', side: 'LONG', netR: 1 }, { setup: 'sweep', side: 'LONG', netR: -1 }, { setup: 'vwap', side: 'SHORT', netR: 2 }];
  const rows = perSetup(t, 2);
  assert.equal(rows.length, 2);
  const sw = rows.find(r => r.setup === 'sweep/LONG');
  assert.equal(sw.n, 2); assert.equal(sw.sredniaR, 0); assert.equal(sw.wiarygodne, true);
  assert.equal(rows.find(r => r.setup === 'vwap/SHORT').wiarygodne, false);
});

test('walk-forward: okna testowe nie nakładają się, a wejścia leżą w oknie testowym', () => {
  const bars = noise('FX', 3);
  const wf = walkForward(bars, 'FX', {}, { trainDays: 60, testDays: 20 });
  assert.ok(wf.windows.length >= 3);
  for (let i = 1; i < wf.windows.length; i++) assert.ok(wf.windows[i].tStart >= wf.windows[i - 1].tEnd, 'okna testowe się nakładają');
  for (const t of wf.oosTrades) assert.ok(wf.windows.some(w => t.entryT >= w.tStart && t.entryT < w.tEnd), 'transakcja poza oknem testowym');
});

test('brak look-ahead: zmiana danych PO oknie uczącym nie zmienia wybranych parametrów', () => {
  const bars = noise('FX', 5);
  const a = walkForward(bars, 'FX', {}, { trainDays: 60, testDays: 20 });
  const cut = a.windows[0].tStart; // początek okna testowego 1
  const b2 = bars.map(x => (x.t >= cut ? { ...x, o: 100, h: 100.01, l: 99.99, c: 100 } : x));
  const b = walkForward(b2, 'FX', {}, { trainDays: 60, testDays: 20 });
  assert.equal(b.windows[0].parametry, a.windows[0].parametry);
  assert.equal(b.windows[0].trenSredniaR, a.windows[0].trenSredniaR);
});

test('odporność: koszty ×2 i usunięcie top 5% nie poprawiają wyniku', () => {
  const rob = robustness(noise('FX', 7), 'FX', {});
  assert.ok(rob.koszty2x.sredniaR <= rob.base.sredniaR + 1e-9);
  assert.ok(rob.bezTop5.sumaR <= rob.base.sumaR + 1e-9);
});

test('werdykt: brak danych lub za mało transakcji = brak przewagi', () => {
  const v = verdict({ oos: { transakcje: 0, sredniaR: 0 }, windows: [], rob: { koszty2x: { n: 0, sredniaR: 0 }, bezTop5: { n: 0, sumaR: 0 } }, percentile: null }, DEFAULT_CRITERIA);
  assert.equal(v.pass, false);
});

test('kontrola fałszywych alarmów: na czystym szumie werdykt "jest przewaga" zdarza się rzadko (≤ 1 z 6)', { timeout: 280000 }, () => {
  let passes = 0;
  for (let seed = 21; seed < 27; seed++) {
    const r = validate(noise('FX', seed), 'FX', {}, { trainDays: 60, testDays: 20, runs: 60 });
    if (r.verdict.pass) passes++;
  }
  assert.ok(passes <= 1, `za dużo fałszywych alarmów na szumie: ${passes}/6`);
});
