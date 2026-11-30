#!/usr/bin/env node
// node backtest.mjs --market FX --demo
// node backtest.mjs --market US dane.csv
import { readFileSync, writeFileSync } from 'node:fs';
import { backtest, randomBaseline, summarize, percentileOf, parseCsv, sessionInfo } from './btx-core.mjs';
import { validate, walkForward, verdict, perSetup, DEFAULT_CRITERIA } from './btx-validate.mjs';

const args = process.argv.slice(2);
const opt = { market: 'FX', runs: 300 }; const files = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--market') opt.market = args[++i];
  else if (a === '--sl') opt.slAtr = +args[++i];
  else if (a === '--tp') opt.tpR = +args[++i];
  else if (a === '--ts') opt.timeStopBars = +args[++i];
  else if (a === '--risk') opt.riskPct = +args[++i];
  else if (a === '--runs') opt.runs = +args[++i];
  else if (a === '--short') opt.allowShort = true;
  else if (a === '--noshort') opt.allowShort = false;
  else if (a === '--demo') opt.demo = true;
  else if (a === '--validate') opt.validate = true;
  else if (a === '--json') opt.json = args[++i];
  else if (a === '--train') opt.trainDays = +args[++i];
  else if (a === '--test') opt.testDays = +args[++i];
  else files.push(a);
}

function demoBars(mkt, days = 120, seed = 11) {
  let s = seed; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
  const out = []; let p = 100; const start = Date.UTC(2026, 0, 5);
  for (let t = start; t < start + days * 864e5; t += 3e5) {
    const si = sessionInfo(t, mkt); if (!si.open) continue;
    const u = 1 + 0.8 * Math.exp(-si.since / 30) + 0.5 * Math.exp(-si.left / 30);
    const ret = gauss() * 0.0012 * u, o = p; p = o * Math.exp(ret);
    out.push({ t, o, h: Math.max(o, p) * (1 + Math.abs(gauss()) * 0.0004), l: Math.min(o, p) * (1 - Math.abs(gauss()) * 0.0004), c: p, v: 1000 });
  }
  return out;
}

const sets = opt.demo ? [{ name: `DEMO-${opt.market}`, bars: demoBars(opt.market) }]
  : files.map(f => ({ name: f.split('/').pop(), bars: parseCsv(readFileSync(f, 'utf8')) }));
if (!sets.length) { console.error('Podaj pliki CSV albo --demo'); process.exit(1); }

const all = [];
for (const s of sets) {
  const res = backtest(s.bars, opt.market, opt);
  const bl = randomBaseline(res, opt.runs);
  const sum = summarize(res.trades, res.cfg.riskPct);
  console.log(`\n== ${s.name}: ${s.bars.length} świec, ${res.trades.length} transakcji, odrzucone:`, JSON.stringify(res.skipped));
  console.table([sum]);
  if (bl.length) {
    const med = [...bl].sort((a, b) => a - b)[Math.floor(bl.length / 2)];
    console.log(`Test losowego wejścia: strategia ${sum.sumaR}R vs mediana losowych ${med.toFixed(2)}R — strategia lepsza niż ${percentileOf(sum.sumaR, bl)}% losowych prób`);
  }
  all.push(...res.trades);
}
if (sets.length > 1) { console.log('\n== RAZEM'); console.table([summarize(all)]); }

if (opt.validate) {
  console.log('\n################ WALIDACJA (walk-forward, odporność, werdykt) ################');
  const pooledOos = [], pooledWin = [];
  for (const s of sets) {
    const r = validate(s.bars, opt.market, opt, { trainDays: opt.trainDays || 60, testDays: opt.testDays || 20, runs: opt.runs || 200 });
    console.log(`\n== ${s.name}: okna walk-forward (parametry dobrane tylko na treningu)`);
    console.table(r.windows.map(({ tStart, tEnd, ...w }) => w));
    console.log('Poza próbą (sklejone okna testowe):'); console.table([r.oos]);
    if (r.setups.length) { console.log('Per setup poza próbą (wiarygodne = ≥30 transakcji):'); console.table(r.setups); console.log('BTX_OOS.applyRows(' + JSON.stringify(r.setups) + ')'); }
    console.log('Odporność:'); console.table({ 'bazowo': r.rob.base, 'koszty ×2': r.rob.koszty2x, 'bez top 5%': r.rob.bezTop5 });
    console.table(r.verdict.checks);
    console.log(r.verdict.pass ? `WERDYKT ${s.name}: kryteria spełnione na tym instrumencie` : `WERDYKT ${s.name}: BRAK UDOWODNIONEJ PRZEWAGI`);
    pooledOos.push(...r.oosTrades); pooledWin.push(...r.windows);
  }
  if (opt.json) {
    const rows = perSetup(pooledOos);
    writeFileSync(opt.json, JSON.stringify({ generated: new Date().toISOString(), market: opt.market, setups: rows }, null, 2));
    console.log(`\nZapisano wyniki per setup do ${opt.json} — wczytaj w aplikacji: BTX_OOS.applyJson(<zawartość pliku>)`);
  }
  if (sets.length > 1) {
    const oos = summarize(pooledOos, opt.riskPct);
    const v = verdict({ oos, windows: pooledWin, rob: { koszty2x: { n: 1, sredniaR: NaN }, bezTop5: { n: 1, sumaR: NaN } }, percentile: null }, DEFAULT_CRITERIA);
    console.log(`\n== RAZEM poza próbą: ${oos.transakcje} transakcji, średnia R ${oos.sredniaR}, okien na plusie ${pooledWin.filter(w => w.testSredniaR > 0).length}/${pooledWin.filter(w => w.testN > 0).length}`);
    console.log('Przewaga wymaga potwierdzenia na ≥ 3 niezależnych instrumentach i w ≥ 3 okresach. Brak takiego dowodu = nie handluj realnymi pieniędzmi.');
  } else {
    console.log('OOS setupy: wklej w konsoli Pages BTX_OOS.applyRows([...]) — zobacz tabele setupow powyzej.');
    console.log('Uwaga: jeden instrument to za malo. Powtorz na >= 3 instrumentach (podaj kilka plikow CSV).');
  }
  // Po validate: wypisz JSON setupow z ostatniego instrumentu do OOS filtra
}

console.log('\nUwaga: wynik jest wiarygodny dopiero na prawdziwych danych, przy dodatniej średniej R po kosztach');
console.log('w co najmniej 3 niezależnych okresach (walk-forward). Sam percentyl testu losowego wejścia nie wystarcza:');
console.log('na danych czysto losowych bywa ≥95 w ok. 1 z 4 serii. To nie jest rekomendacja inwestycyjna.');
