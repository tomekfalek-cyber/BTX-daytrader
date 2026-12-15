// Podaje aplikacji notowania LIVE przez btx-realtime.js (tak jak w produkcji), na sztucznym zegarze testu.
// Bez notowań LIVE bramki openPos ("brak świeżej LIVE — nie otwieram") celowo nie pozwalają handlować na danych demo,
// więc testy "czy bot handluje" muszą zasilać RT — wtedy sprawdzają realną ścieżkę handlu.
export function makeLiveFeed(w, { seed = 4242 } = {}) {
  const BAR = 300000;
  let s = seed; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const px = {};
  w.SYMBOLS.forEach(m => { const a = w.ST.series[m.s]; px[m.s] = (a && a.length && a[a.length - 1].c) || m.b; });
  return function feed(T) {
    w.SYMBOLS.forEach(m => {
      const sym = m.s; px[sym] *= 1 + (rnd() - 0.5) * 0.004;
      const end = Math.floor(T / BAR) * BAR, bars = [];
      for (let i = 59; i >= 0; i--) { const c = px[sym] * (1 + Math.sin((T / BAR - i) / 7) * 0.002); bars.push({ t: end - i * BAR, o: c, h: c * 1.0006, l: c * 0.9994, c, v: 100 }); }
      w.BTX_RT._applyQuote(sym, { px: px[sym], ts: T, ccy: /^(ASML|SAP|SIE)/.test(sym) ? 'EUR' : 'USD', bars, src: 'test' });
    });
    w.BTX_RT._commit();
  };
}
