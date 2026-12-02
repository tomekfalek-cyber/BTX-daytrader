// Wykres i dane: czy to, co widać na wykresie (i na czym decyduje bot), jest prawdziwe i aktualne.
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

test('wykres: stan danych jest widoczny (DEMO / NIEAKTUALNE / zamknięty / aktualne), bramka i priorytet odświeżania', { skip, timeout: 280000 }, async () => {
  const srv = await serve(), texts = [], vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = await JSDOM.fromURL(`http://127.0.0.1:${srv.address().port}/index.html`, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => k === 'fillText' ? (s) => { texts.push(String(s)); } : (k === 'measureText' ? () => ({ width: 80 }) : (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {})), set: () => true });
    }
  });
  const w = dom.window;
  await new Promise(r => setTimeout(r, 14000));
  try {
    const Real = w.Date; let T = Date.UTC(2030, 11, 3, 10, 0);                    // wtorek 10:00 UTC = 11:00 Warszawa (FX i EU otwarte)
    w.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T; } };
    const sel = w.document.getElementById('chart-sym'), draw = (sym) => { texts.length = 0; sel.value = sym; w.drawCandles(); return texts.join(' | '); };
    const m = s => w.SYMBOLS.find(x => x.s === s);
    const realBars = (lastT, n = 150) => Array.from({ length: n }, (_, i) => { const p = 1.0843 + (i % 9) * 0.00003; return { t: lastT - (n - 1 - i) * 300000, o: p, h: p + 0.0001, l: p - 0.0001, c: p, v: 100 }; });
    w.ST.liveSource = w.ST.liveSource || {};

    // 1) DEMO
    assert.match(draw('EURUSD'), /DEMO — dane syntetyczne/, 'wykres danych DEMO powinien to jawnie pokazywać');
    assert.match(w.document.getElementById('chart-info').textContent, /DEMO/);

    // 2) prawdziwe, ale nieaktualne (2 h) w trakcie sesji
    w.ST.series.EURUSD = realBars(T - 120 * 60000); w.ST.liveSource.EURUSD = T - 120 * 60000;
    assert.match(draw('EURUSD'), /NIEAKTUALNE: ostatnia prawdziwa świeca \d\d:\d\d \(\d+ min temu\)/);

    // 3) prawdziwe i aktualne: bez ostrzeżeń, a źródło w nagłówku
    w.ST.series.EURUSD = realBars(T - 5 * 60000); w.ST.liveSource.EURUSD = T - 3 * 60000;
    const ok = draw('EURUSD');
    assert.doesNotMatch(ok, /NIEAKTUALNE|DEMO/); assert.match(w.document.getElementById('chart-info').textContent, /LIVE/);
    assert.match(ok, /\d\d:\d\d/, 'oś czasu z godzinami');

    // 4) świece wygenerowane w ogonie są policzone i nie udają prawdziwych
    const bars = realBars(T - 60 * 60000); for (let i = 1; i <= 3; i++) bars.push({ t: bars[bars.length - 1].t + 300000, o: 1.0843, h: 1.0843, l: 1.0843, c: 1.0843, v: 0, synth: true });
    w.ST.series.EURUSD = bars; w.ST.liveSource.EURUSD = T - 60 * 60000;
    const rb = w.BTX_PRICE.realBar('EURUSD'); assert.equal(rb.synthTail, 3);
    assert.match(draw('EURUSD'), /NIEAKTUALNE/);

    // 5) rynek zamknięty (sobota) — informacja, nie alarm
    T = Date.UTC(2030, 11, 7, 10, 0);
    w.ST.series.EURUSD = realBars(T - 20 * 3600000); w.ST.liveSource.EURUSD = T - 20 * 3600000;
    assert.match(draw('EURUSD'), /rynek zamknięty — ostatnia świeca/);

    // 6) priorytet odświeżania instrumentu otwartego na wykresie i pacing dla pozostałych
    T = Date.UTC(2030, 11, 3, 5, 55);
    w.localStorage.setItem('btx_live_budget', JSON.stringify({ day: '2030-12-03', n: 0 }));
    const f = w.BTX_LIVE.pacing().factor; assert.ok(f > 1.4, 'pacing: ' + f);
    w.BTX_LIVE.focus('EURUSD');
    assert.equal(w.BTX_LIVE.refreshMs(m('EURUSD')), 5 * 60000, 'instrument z wykresu odświeżany co 5 min');
    assert.ok(w.BTX_LIVE.refreshMs(m('GBPUSD')) > 5 * 60000, 'pozostałe wolniej, żeby budżet starczył na dzień');

    // 7) bramka decyzji: dane starsze niż okno świeżości blokują wejście
    T = Date.UTC(2030, 11, 3, 10, 0);
    const G = w.BTX_STRATEGY_CORE.gateCheck, g = { sym: 'EURUSD', side: 'LONG', strength: 5, price: 1.0843, atrD: 0.0004, strengthMax: 5 };
    w.ST.liveSource.EURUSD = T - 20 * 60000; const stale = G(g, m('EURUSD'), w.ST, T);
    assert.match(String(stale.reason), /nieaktualne/, 'sygnał na cenie sprzed 20 min nie może być wykonany: ' + JSON.stringify(stale));
    w.ST.liveSource.EURUSD = T - 4 * 60000; const fresh = G(g, m('EURUSD'), w.ST, T);
    assert.doesNotMatch(String(fresh.reason || ''), /nieaktualne/, 'świeża cena nie powinna być blokowana jako nieaktualna');
  } finally { w.close(); srv.close(); }
});
