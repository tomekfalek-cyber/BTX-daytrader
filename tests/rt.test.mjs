// BTX Realtime (btx-realtime.js): prawdziwe świece 5m, aktualna cena po każdym odświeżeniu i skanie,
// brak syntetycznych świec, odporność na błędy źródeł. Bez jsdom — moduł ładowany przez vm.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = readFileSync(join(ROOT, 'btx-realtime.js'), 'utf8');
const BAR = 300000;

function yahooJson({ base, T, n = 60, px, ccy = 'USD', rmt }) {
  const end = Math.floor(T / BAR) * BAR;
  const ts = [], o = [], h = [], l = [], c = [], v = [];
  for (let i = n - 1; i >= 0; i--) {
    const t = end - i * BAR; const k = base + Math.sin(t / 1e6) * base * 0.002;
    ts.push(t / 1000); o.push(k); h.push(k * 1.001); l.push(k * 0.999); c.push(k); v.push(1000);
  }
  c[c.length - 1] = px; h[h.length - 1] = Math.max(h[h.length - 1], px); l[l.length - 1] = Math.min(l[l.length - 1], px);
  return { chart: { result: [{ meta: { regularMarketPrice: px, regularMarketTime: rmt != null ? rmt / 1000 : T / 1000, currency: ccy }, timestamp: ts, indicators: { quote: [{ open: o, high: h, low: l, close: c, volume: v }] } }] } };
}

function makeEnv({ T = Date.UTC(2026, 11, 2, 15, 3, 20), responder } = {}) {
  const calls = [];
  const sb = {
    __T: T, console, setTimeout: (f) => 0, setInterval: () => 0, clearTimeout() {},
    CFG: {}, SYMBOLS: [{ s: 'NVDA', b: 140 }, { s: 'ASML', b: 1215 }, { s: 'EURUSD', b: 1.08 }],
    ST: { series: {}, n: 0, pos: {}, liveSource: {} },
    document: (() => { const els = {}; return { readyState: 'complete', hidden: false, addEventListener() {}, els,
      body: { appendChild(e) { els[e.id] = e; } }, getElementById: id => els[id] || null,
      createElement: () => ({ style: {}, innerHTML: '', title: '', id: '' }) }; })(),
    renders: 0,
  };
  sb.Date = class extends Date { constructor(...a) { if (a.length) super(...a); else super(sb.__T); } static now() { return sb.__T; } };
  sb.globalThis = sb; sb.window = sb;
  sb.fetch = async (url) => {
    calls.push(url);
    const r = responder(String(url), sb);
    if (r == null) return { ok: false, status: 500, text: async () => '' };
    return { ok: true, status: 200, text: async () => JSON.stringify(r) };
  };
  vm.createContext(sb);
  // minimalny silnik: jak w index.html, cycle() dokleja świece z nextBar()
  vm.runInContext(`
    function nextBar(m, prev){ var c = prev.c * 1.0007; return { t: prev.t + 300000, o: prev.c, h: c, l: prev.c, c: c, v: 1, legacy: true }; }
    function last(s){ var a = ST.series[s]; return a && a.length ? a[a.length-1] : null; }
    function render(){ renders++; }
    function cycle(){ ST.n++; for (var i=0;i<SYMBOLS.length;i++){ var m=SYMBOLS[i]; var a=ST.series[m.s]; if(!a||!a.length){ ST.series[m.s]=[{t:0,o:m.b,h:m.b,l:m.b,c:m.b,v:1}]; } else { a.push(nextBar(m,a[a.length-1])); if(a.length>400)a.shift(); } } render(); }
  `, sb);
  vm.runInContext(SRC, sb);
  return { sb, calls, rt: sb.BTX_RT, at(t) { sb.__T = t; } };
}

const okResponder = (px = { NVDA: 180.25, ASML: 1226.5, 'EURUSD=X': 1.16234 }, extra = {}) => (url, sb) => {
  const m = /chart\/([^?]+)\?/.exec(url); if (!m) return null;
  const sym = decodeURIComponent(m[1]);
  const base = { NVDA: 180, 'ASML.AS': 1225, 'EURUSD=X': 1.16 }[sym]; if (!base) return null;
  const p = px[sym] ?? px[sym.replace('.AS', '')] ?? base;
  return yahooJson({ base, T: sb.__T, px: p, ccy: sym === 'ASML.AS' ? (extra.asmlCcy || 'EUR') : (sym.endsWith('=X') ? 'USD' : 'USD'), rmt: extra.rmt });
};

test('RT: po odświeżeniu seria to prawdziwe świece 5m, ostatnia = cena z rynku, liveSource i SYMBOLS[].b zaktualizowane', async () => {
  const e = makeEnv({ responder: okResponder() });
  const r = await e.rt.refresh(true);
  assert.ok(r.ok >= 3, 'wszystkie 3 symbole pobrane: ' + JSON.stringify(r));
  const a = e.sb.ST.series.NVDA;
  assert.ok(a.length >= 50, 'historia z Yahoo (5d)');
  assert.equal(a[a.length - 1].c, 180.25);
  assert.equal(a[a.length - 1].t % BAR, 0, 'świece wyrównane do siatki 5 min');
  assert.ok(a.every((b, i) => i === 0 || b.t > a[i - 1].t), 'czas rosnący, bez duplikatów');
  assert.equal(e.sb.ST.liveSource.NVDA, e.sb.__T);
  assert.equal(e.sb.SYMBOLS[0].b, 180.25);
  assert.equal(e.sb.ST.series.EURUSD.at(-1).c, 1.16234);
  assert.ok(e.sb.renders >= 1, 'wykres/UI przerysowane po odświeżeniu');
});

test('RT: skan (cycle) nie zostawia świec syntetycznych, a last() zwraca aktualną cenę', async () => {
  const e = makeEnv({ responder: okResponder() });
  await e.rt.refresh(true);
  e.rt._install(); e.rt._hookCycle();
  const before = e.sb.ST.series.NVDA.length, tLast = e.sb.ST.series.NVDA.at(-1).t;
  e.sb.cycle(); e.sb.cycle(); e.sb.cycle();
  const a = e.sb.ST.series.NVDA;
  assert.equal(a.length, before, 'liczba świec bez zmian po 3 skanach');
  assert.equal(a.at(-1).t, tLast);
  assert.ok(!a.some(b => b.syn || b.legacy), 'brak świec syntetycznych');
  const lb = vm.runInContext("last('NVDA')", e.sb);
  assert.equal(lb.c, 180.25);
  assert.equal(e.sb.ST.n, 3, 'skan nadal działa');
});

test('RT: nowa cena po kolejnym odświeżeniu aktualizuje trwającą świecę i otwiera nową po przekroczeniu 5 min', async () => {
  const e = makeEnv({ responder: okResponder() });
  await e.rt.refresh(true);
  // +40 s: ta sama świeca, wyższa cena i nowy szczyt
  e.at(e.sb.__T + 40000);
  e.sb.fetch = async (u) => ({ ok: true, status: 200, text: async () => JSON.stringify(okResponder({ NVDA: 181.4 })(String(u), e.sb)) });
  await e.rt.refresh(true);
  let a = e.sb.ST.series.NVDA;
  assert.equal(a.at(-1).c, 181.4);
  assert.ok(a.at(-1).h >= 181.4);
  // +3 min: Yahoo jeszcze nie zagregował nowej świecy (tik nowszy niż ostatnia świeca + 5 min)
  const lastT = a.at(-1).t, n0 = a.length;
  e.at(lastT + BAR + 90000);
  e.sb.fetch = async (u) => {
    // Yahoo zwraca świece do starej świecy, ale cena ostatniej transakcji (rmt) jest już w nowym przedziale 5 min
    const j = okResponder({ NVDA: 182.0 }, { rmt: lastT + BAR + 60000 })(String(u), e.sb);
    return { ok: true, status: 200, text: async () => JSON.stringify(j) };
  };
  await e.rt.refresh(true);
  a = e.sb.ST.series.NVDA;
  assert.ok(a.length >= n0, 'świeca nie znika');
  assert.equal(a.at(-1).c, 182.0);
  assert.ok(a.at(-1).t >= lastT, 'czas nie cofa się');
});

test('RT: skok >25% wymaga potwierdzenia drugim odczytem; zły listing EU (USD) odrzucony', async () => {
  const e = makeEnv({ responder: okResponder() });
  await e.rt.refresh(true);
  e.sb.fetch = async (u) => ({ ok: true, status: 200, text: async () => JSON.stringify(okResponder({ NVDA: 270 })(String(u), e.sb)) });
  await e.rt.refresh(true);
  assert.equal(e.rt.Q.NVDA.px, 180.25, 'pierwszy odczyt z dziwnym skokiem odrzucony');
  await e.rt.refresh(true);
  assert.equal(e.rt.Q.NVDA.px, 270, 'drugi zgodny odczyt przyjęty');

  const bad = makeEnv({ responder: okResponder({}, { asmlCcy: 'USD' }) });
  await bad.rt.refresh(true);
  assert.ok(!bad.rt.Q.ASML, 'ASML w USD odrzucony (to nie listing Euronext)');
  assert.ok(bad.rt.Q.NVDA, 'pozostałe symbole działają');
});

test('RT: awaria źródeł nie psuje skanu — działa dotychczasowa ścieżka (bez zmian w logice)', async () => {
  const e = makeEnv({ responder: () => null });
  const r = await e.rt.refresh(true);
  assert.equal(r.ok, 0);
  e.rt._install(); e.rt._hookCycle();
  e.sb.cycle(); e.sb.cycle();
  assert.equal(e.sb.ST.n, 2);
  assert.equal(e.sb.ST.series.NVDA.length, 2, 'stara ścieżka: ziarno + 1 dokładka (RT nie ingeruje bez danych)');
  assert.ok(e.sb.ST.series.NVDA.at(-1).legacy, 'dokładka z dotychczasowego nextBar');
  assert.equal(e.rt.isFresh(60000), false);
});

test('RT: fallback na proxy gdy bezpośredni Yahoo jest zablokowany (CORS)', async () => {
  const e = makeEnv({ responder: (url, sb) => (url.includes('finance.yahoo.com') && !url.includes('corsproxy') && !url.includes('allorigins') && !url.includes('codetabs') ? null : okResponder()(decodeURIComponent(url.replace(/^.*?(https:\/\/query1)/, '$1')), sb)) });
  await e.rt.refresh(true);
  assert.ok(e.rt.Q.NVDA, 'cena pobrana przez proxy');
  assert.equal(e.rt.Q.NVDA.src, 'yahoo-proxy');
});

test('RT: Worker /quotes jest pierwszym źródłem (jedno zapytanie), a gdy padnie — Yahoo bezpośrednio', async () => {
  const e = makeEnv({
    responder: (url, sb) => {
      if (url.startsWith('https://w.example/quotes')) {
        const q = {}; ['NVDA', 'ASML.AS', 'EURUSD=X'].forEach(y => { const j = okResponder()('chart/' + y + '?', sb).chart.result[0]; q[y] = { px: j.meta.regularMarketPrice, ts: j.meta.regularMarketTime * 1000, ccy: j.meta.currency, bars: j.timestamp.map((t, i) => [t * 1000, j.indicators.quote[0].open[i], j.indicators.quote[0].high[i], j.indicators.quote[0].low[i], j.indicators.quote[0].close[i], 1]) }; });
        return { ok: true, quotes: q };
      }
      return okResponder()(url, sb);
    }
  });
  e.sb.CFG.workerUrl = 'https://w.example/';
  await e.rt.refresh(true);
  assert.equal(e.rt.Q.NVDA.src, 'worker');
  assert.equal(e.calls.filter(u => u.startsWith('https://w.example/quotes')).length, 1, 'jedno zapytanie dla wszystkich symboli');

  const down = makeEnv({ responder: (url, sb) => (url.startsWith('https://w.example/') ? null : okResponder()(url, sb)) });
  down.sb.CFG.workerUrl = 'https://w.example';
  await down.rt.refresh(true);
  assert.equal(down.rt.Q.NVDA.src, 'yahoo', 'fallback na Yahoo');
  assert.ok(down.rt.status().workerDownUntil > down.sb.__T, 'Worker odłożony na kilka minut');
});

test('worker-quotes.js: walidacja symboli, CORS i format odpowiedzi zgodny z btx-realtime.js', async () => {
  const mod = await import(join(ROOT, 'worker-quotes.js'));
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => {
    const T = Date.UTC(2026, 11, 2, 15, 3, 20);
    if (/chart\/BAD/.test(String(u))) return new Response('{}', { status: 404 });
    return new Response(JSON.stringify(yahooJson({ base: 180, T, px: 180.5 })), { status: 200 });
  };
  try {
    const bad = await mod.default.fetch(new Request('https://w/quotes?symbols=NVDA;DROP'));
    assert.equal(bad.status, 400);
    const ok = await mod.default.fetch(new Request('https://w/quotes?symbols=NVDA,BAD&range=5d'));
    assert.equal(ok.headers.get('access-control-allow-origin'), '*');
    const j = await ok.json();
    assert.equal(j.ok, true);
    assert.equal(j.quotes.NVDA.px, 180.5);
    assert.equal(j.quotes.NVDA.bars.length, 60);
    assert.equal(j.quotes.NVDA.bars[0].length, 6, 'świece jako [t,o,h,l,c,v]');
    assert.ok(j.errors.BAD, 'błąd pojedynczego symbolu nie psuje reszty');
    const pre = await mod.default.fetch(new Request('https://w/quotes', { method: 'OPTIONS' }));
    assert.equal(pre.status, 204);
  } finally { globalThis.fetch = realFetch; }
});


test('RT: bez ustawień aplikacja próbuje domyślnego Workera btx-quotes, a gdy go nie ma — działa dalej na Yahoo', async () => {
  const e = makeEnv({ responder: okResponder() });
  await e.rt.refresh(true);
  assert.ok(e.calls.some(u => u.startsWith('https://btx-quotes.tomek-falek.workers.dev/quotes')), 'domyślny Worker został wypróbowany');
  assert.equal(e.rt.Q.NVDA.src, 'yahoo', 'brak Workera nie psuje cen');
});

test('RT: gdy ceny nie są na żywo, pokazuje się czerwony baner z diagnozą i linkiem do wdrożenia Workera; znika po przywróceniu danych', async () => {
  const e = makeEnv({ responder: () => null });
  e.rt._start();                                   // rozruch (w produkcji robi to timer po 3 s)
  await e.rt.refresh(true);
  assert.equal(e.rt._banner(), null, 'w pierwszych 15 s trwa rozruch — bez alarmu');
  e.at(e.sb.__T + 20000);
  const st = e.rt._banner();
  assert.ok(st && st.fresh === 0, 'baner aktywny, 0 świeżych symboli');
  const el = e.sb.document.getElementById('btx-rt-banner');
  assert.ok(el && el.style.display === 'block');
  assert.match(el.innerHTML, /CENY NIE SĄ NA ŻYWO/);
  assert.match(el.innerHTML, /deploy\.workers\.cloudflare\.com/, 'link do wdrożenia Workera');
  assert.match(el.innerHTML, /Worker:/, 'diagnoza źródeł');
  // dane wracają
  e.sb.fetch = async (u) => ({ ok: true, status: 200, text: async () => JSON.stringify(okResponder()(String(u), e.sb)) });
  await e.rt.refresh(true);
  assert.equal(e.rt._banner(), null);
  assert.equal(e.sb.document.getElementById('btx-rt-banner').style.display, 'none', 'baner schowany po powrocie danych');
});

test('RT: błąd sieci/CORS jest tłumaczony na zrozumiały komunikat', () => {
  const e = makeEnv({ responder: () => null });
  assert.match(e.rt._humanErr('Failed to fetch'), /CORS/);
  assert.match(e.rt._humanErr('The operation was aborted'), /czas/);
  assert.equal(e.rt._humanErr('HTTP 403'), 'HTTP 403');
});

test('worker-quotes/index.js (wdrożenie jednym kliknięciem) jest identyczny z worker-quotes.js i ma wrangler.toml', () => {
  const a = readFileSync(join(ROOT, 'worker-quotes.js'), 'utf8');
  const b = readFileSync(join(ROOT, 'worker-quotes', 'index.js'), 'utf8');
  assert.equal(a, b, 'kopie muszą być identyczne (zmieniaj oba pliki naraz)');
  const toml = readFileSync(join(ROOT, 'worker-quotes', 'wrangler.toml'), 'utf8');
  assert.match(toml, /name = "btx-quotes"/);
  assert.match(toml, /main = "index\.js"/);
});
