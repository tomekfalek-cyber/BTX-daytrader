// Ceny bota vs XTB: precyzja, kalibracja, źródło/wiek, nazwa instrumentu, brak doklejania syntetycznych świec do prawdziwych danych.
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

function sandbox({ T = Date.UTC(2026, 10, 30, 10, 0), live = {}, bars = {}, open = true } = {}) {
  const store = {};
  const sb = {
    Date: { now: () => sb.__T }, __T: T,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    SYMBOLS: [{ s: 'EURUSD', mkt: 'FX', xtb: 'EURUSD' }, { s: 'USDJPY', mkt: 'FX' }, { s: 'XAUUSD', mkt: 'FX' }, { s: 'NVDA', mkt: 'US' }, { s: 'QQQ', mkt: 'US', xtb: 'QQQ.US' }],
    ST: { series: bars, liveSource: live },
    BTX_COST: { table: { FX: { spreadPct: 0.01 }, US: { spreadPct: 0.04 } } },
    BTX_XTB_MAP: { map: s => ({ QQQ: 'QQQ.US', SPY: 'SPY.US', ASML: 'ASML.NL', SAP: 'SAP.DE' }[s] || s) },
    sessionOpen: () => open
  };
  sb.globalThis = sb; vm.createContext(sb);
  vm.runInContext(readFileSync(join(ROOT, 'btx-price-xtb.js'), 'utf8'), sb);
  return sb;
}

test('precyzja cen jak w xStation: FX 5, JPY 3, złoto 2, akcje 2', () => {
  const P = sandbox().BTX_PRICE;
  assert.equal(P.fmt('EURUSD', 1.084321), '1.08432');
  assert.equal(P.fmt('USDJPY', 150.12349), '150.123');
  assert.equal(P.fmt('XAUUSD', 2650.456), '2650.46');
  assert.equal(P.fmt('NVDA', 180.126), '180.13');
  assert.equal(P.fmt('NVDA', null), '—');
});

test('kalibracja do ceny XTB: współczynnik, przeliczenie poziomów i wygasanie po 2 h', () => {
  const sb = sandbox({ bars: { EURUSD: [{ t: 0, c: 1.08000 }] } }), P = sb.BTX_PRICE;
  assert.equal(P.hasCal('EURUSD'), false);
  assert.equal(P.fmtAdj('EURUSD', 1.08), '1.08000', 'bez kalibracji cena bez zmian');
  const r = P.setXtb('EURUSD', '1,0812');                                     // przecinek dziesiętny też działa
  assert.equal(r.ok, true);
  assert.equal(P.fmtAdj('EURUSD', 1.08), '1.08120');
  assert.equal(P.fmtAdj('EURUSD', 1.0790), '1.08020', 'poziomy (SL/TP) przeliczane tym samym współczynnikiem');
  assert.equal(P.hasCal('EURUSD'), true); assert.equal(P.calAge('EURUSD'), 0);
  sb.__T += 121 * 60000;
  assert.equal(P.hasCal('EURUSD'), false, 'kalibracja powinna wygasnąć po 2 h');
  assert.equal(P.fmtAdj('EURUSD', 1.08), '1.08000');
});

test('kalibracja odrzuca cenę z innej skali (np. indeks US100 zamiast ETF QQQ)', () => {
  const P = sandbox({ bars: { QQQ: [{ t: 0, c: 480 }] } }).BTX_PRICE;
  const r = P.setXtb('QQQ', 25000);
  assert.equal(r.ok, false);
  assert.match(r.error, /US100/);
  assert.equal(P.setXtb('QQQ', -1).ok, false);
});

test('źródło ceny: DEMO / LIVE / NIEAKTUALNE / rynek zamknięty', () => {
  const T = Date.UTC(2026, 10, 30, 10, 0), bars = { EURUSD: [{ t: T - 300000, c: 1.08 }] };
  assert.equal(sandbox({ T, bars }).BTX_PRICE.source('EURUSD').kind, 'DEMO');
  assert.equal(sandbox({ T, bars, live: { EURUSD: T - 10 * 60000 } }).BTX_PRICE.source('EURUSD').kind, 'LIVE');
  assert.equal(sandbox({ T, bars, live: { EURUSD: T - 120 * 60000 } }).BTX_PRICE.source('EURUSD').kind, 'STALE');
  assert.equal(sandbox({ T, bars, live: { EURUSD: T - 120 * 60000 }, open: false }).BTX_PRICE.source('EURUSD').kind, 'CLOSED');
});

test('szacowany bid/ask i nazwa instrumentu XTB (QQQ.US to ETF, nie indeks US100)', () => {
  const P = sandbox({ bars: { EURUSD: [{ t: 0, c: 1.08 }] } }).BTX_PRICE;
  const q = P.quote('EURUSD'); assert.ok(q.bid < q.mid && q.mid < q.ask);
  assert.equal(P.xtbName('QQQ'), 'QQQ.US'); assert.equal(P.xtbName('SPY'), 'SPY.US');
  assert.equal(P.xtbName('ASML'), 'ASML.NL'); assert.equal(P.xtbName('SAP'), 'SAP.DE');
});

// ---------- aplikacja (jsdom) ----------
function serve() {
  const srv = http.createServer((req, res) => {
    const path = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
    const f = join(ROOT, path === '/' ? 'index.html' : path);
    if (!f.startsWith(ROOT) || !existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); res.end(readFileSync(f));
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

// warstwa wyświetlania dokleja HTML/waluty/przeliczenia (np. '150.123 JPY ≈1.00'): porównujemy samą liczbę
const numPart = x => String(x).replace(/<[^>]+>/g, '').trim().split(/\s+/)[0];
test('aplikacja: nazwy XTB, precyzja FX, brak syntetycznych świec na nieaktualnych prawdziwych danych, brak wejść na starej cenie', { skip, timeout: 280000 }, async () => {
  const srv = await serve(), errors = [], vc = new VirtualConsole();
  vc.on('jsdomError', e => { const m = (e.detail && e.detail.message) || e.message || ''; if (!/getContext|googleapis|canvas|dynamic import|ERR_VM|Not implemented/i.test(m)) errors.push(m); });
  const dom = await JSDOM.fromURL(`http://127.0.0.1:${srv.address().port}/index.html`, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.HTMLCanvasElement.prototype.getContext = () => new Proxy(function () {}, { get: () => () => ({ addColorStop() {} }), set: () => true }); }
  });
  const w = dom.window;
  await new Promise(r => setTimeout(r, 32000));
  try {
    const m = s => w.SYMBOLS.find(x => x.s === s);
    assert.equal(w.xtbSym(m('QQQ')), 'QQQ.US'); assert.equal(w.xtbSym(m('SPY')), 'SPY.US');
    assert.equal(w.xtbSym(m('ASML')), 'ASML.NL'); assert.equal(w.xtbSym(m('SAP')), 'SAP.DE');
    assert.equal(numPart(w.fpx('EURUSD', 1.084321)), '1.08432'); assert.equal(numPart(w.fpx('USDJPY', 150.12349)), '150.123'); assert.equal(numPart(w.fpx('NVDA', 180.126)), '180.13');
    assert.equal(numPart(w.pf(1.084321, m('EURUSD'))), '1.08432');

    const Real = w.Date; let T = Date.UTC(2026, 10, 30, 7, 0);
    w.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T; } };
    // prawdziwe (nieaktualne o 2 h) dane EURUSD: seria ma pozostać nietknięta, a bot nie może na niej handlować
    const real = Array.from({ length: 150 }, (_, i) => ({ t: T - (150 - i) * 300000, o: 1.0843, h: 1.0845, l: 1.0841, c: 1.0843 + (i % 7) * 0.00002, v: 100 }));
    w.ST.series.EURUSD = real.slice(); w.ST.liveSource = w.ST.liveSource || {}; w.ST.liveSource.EURUSD = T - 120 * 60000;
    const n0 = w.ST.series.EURUSD.length, c0 = w.ST.series.EURUSD[n0 - 1].c, opens = [];
    const seen = new Set();
    for (let i = 0; i < 216; i++) {
      T += 300000; w.cycle();
      for (const x of w.ST.log.slice(0, 40)) { const k = x.t + '|' + x.m; if (!seen.has(k)) { seen.add(k); const o = x.m.match(/^OTWARCIE (LONG|SHORT) EURUSD/); if (o) opens.push(x.m); } }
    }
    const added = w.ST.series.EURUSD.slice(n0);
    assert.ok(added.every(b => b.c === c0 && b.h === c0 && b.l === c0 && b.o === c0), 'do prawdziwej serii dodano świece z ruchem ceny (syntetyczne) zamiast płaskich');
    assert.equal(w.ST.series.EURUSD[n0 - 1].c, c0, 'ostatnia prawdziwa cena została zmieniona');
    assert.equal(opens.length, 0, 'bot otworzył pozycję na nieaktualnej cenie EURUSD: ' + opens.join(' | '));
    assert.deepEqual(errors, [], 'błędy JS: ' + errors.join(' || '));
  } finally { w.close(); srv.close(); }
});
