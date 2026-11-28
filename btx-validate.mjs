// btx-validate.mjs — uczciwa walidacja przewagi (nie zmienia strategii, tylko ją ocenia).
// Odpowiada na pytanie: "czy ta strategia ma dodatnią wartość oczekiwaną PO KOSZTACH poza próbą?"
// Elementy: walk-forward z doborem parametrów wyłącznie na oknie uczącym, wyniki per setup,
// testy odporności (2× koszty, bez 5% najlepszych transakcji), test losowego wejścia i werdykt z kryteriami.
import { backtest, randomBaseline, summarize, percentileOf, DEFAULT_COSTS } from './btx-core.mjs';

const DAY = 864e5, CONTEXT = 400; // świece kontekstu przed oknem (wskaźniki, trend 1H)

const avg = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

/** Wyniki per setup i kierunek. `wiarygodne` = co najmniej minN transakcji. */
export function perSetup(trades, minN = 30) {
  const key = t => `${t.setup}/${t.side}`;
  const groups = new Map();
  for (const t of trades) { const k = key(t); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
  const rows = [...groups.entries()].map(([k, g]) => {
    const wins = g.filter(t => t.netR > 0), gw = wins.reduce((s, t) => s + t.netR, 0), gl = -g.filter(t => t.netR <= 0).reduce((s, t) => s + t.netR, 0);
    return { setup: k, n: g.length, sredniaR: +avg(g.map(t => t.netR)).toFixed(3), winrate: +(100 * wins.length / g.length).toFixed(1), pf: gl ? +(gw / gl).toFixed(2) : null, sumaR: +g.reduce((s, t) => s + t.netR, 0).toFixed(2), wiarygodne: g.length >= minN };
  });
  return rows.sort((a, b) => b.n - a.n);
}

function withEntryT(res) { for (const t of res.trades) t.entryT = res.ctx.bars[t.entryIdx].t; return res.trades; }
function firstIdx(bars, t) { let lo = 0, hi = bars.length; while (lo < hi) { const m = (lo + hi) >> 1; if (bars[m].t < t) lo = m + 1; else hi = m; } return lo; }

/** Backtest na przedziale czasu [t0,t1) z kontekstem wskaźników z wcześniejszych świec; zwraca tylko wejścia z przedziału. */
export function runWindow(bars, mkt, over, t0, t1) {
  const s = firstIdx(bars, t0), e = firstIdx(bars, t1);
  const from = Math.max(0, s - CONTEXT);
  const res = backtest(bars.slice(from, e), mkt, over);
  const trades = withEntryT(res).filter(t => t.entryT >= t0 && t.entryT < t1);
  return { trades, skipped: res.skipped, res };
}

export const DEFAULT_GRID = { slAtr: [1.2, 1.5, 2], tpR: [1.5, 2, 3] };

/**
 * Walk-forward: dla każdego okna parametry wybierane są TYLKO na danych uczących (maks. średnia R, min. minTrain transakcji),
 * a następnie oceniane na kolejnym, niewidzianym oknie testowym. Okna testowe nie nakładają się.
 */
export function walkForward(bars, mkt, over = {}, opts = {}) {
  const { trainDays = 60, testDays = 20, grid = DEFAULT_GRID, minTrain = 20 } = opts;
  if (!bars.length) return { windows: [], oosTrades: [], oos: summarize([]) };
  const t0 = bars[0].t, tEnd = bars[bars.length - 1].t + 1;
  const combos = [];
  for (const sl of grid.slAtr) for (const tp of grid.tpR) combos.push({ slAtr: sl, tpR: tp });
  const windows = [], oosTrades = [];
  for (let start = t0; start + (trainDays + testDays) * DAY <= tEnd; start += testDays * DAY) {
    const trEnd = start + trainDays * DAY, teEnd = trEnd + testDays * DAY;
    let best = null;
    for (const c of combos) {
      const tr = runWindow(bars, mkt, { ...over, ...c }, start, trEnd).trades;
      if (tr.length < minTrain) continue;
      const a = avg(tr.map(t => t.netR));
      if (!best || a > best.avg) best = { ...c, avg: a, n: tr.length };
    }
    const chosen = best ? { slAtr: best.slAtr, tpR: best.tpR } : {};
    const te = runWindow(bars, mkt, { ...over, ...chosen }, trEnd, teEnd).trades;
    oosTrades.push(...te);
    windows.push({
      trening: `${new Date(start).toISOString().slice(0, 10)}…${new Date(trEnd - 1).toISOString().slice(0, 10)}`,
      test: `${new Date(trEnd).toISOString().slice(0, 10)}…${new Date(teEnd - 1).toISOString().slice(0, 10)}`,
      parametry: best ? `SL ${best.slAtr}×ATR, TP ${best.tpR}R` : 'domyślne (za mało transakcji w treningu)',
      trenSredniaR: best ? +best.avg.toFixed(3) : null, trenN: best ? best.n : 0,
      testN: te.length, testSredniaR: te.length ? +avg(te.map(t => t.netR)).toFixed(3) : null,
      testSumaR: +te.reduce((s, t) => s + t.netR, 0).toFixed(2), tStart: trEnd, tEnd: teEnd
    });
  }
  return { windows, oosTrades, oos: summarize(oosTrades, over.riskPct) };
}

/** Odporność: koszty ×2 oraz bez 5% najlepszych transakcji (czy wynik nie wisi na kilku strzałach). */
export function robustness(bars, mkt, over = {}) {
  const base = backtest(bars, mkt, over);
  const c0 = { ...(DEFAULT_COSTS[mkt] || DEFAULT_COSTS.US), ...(over.costs || {}) };
  const c2 = Object.fromEntries(Object.entries(c0).map(([k, v]) => [k, v * 2]));
  const x2 = backtest(bars, mkt, { ...over, costs: c2 });
  const sorted = [...base.trades].sort((a, b) => b.netR - a.netR);
  const drop = sorted.slice(Math.ceil(sorted.length * 0.05));
  const s = t => ({ n: t.length, sredniaR: t.length ? +avg(t.map(x => x.netR)).toFixed(3) : 0, sumaR: +t.reduce((a, x) => a + x.netR, 0).toFixed(2) });
  return { base: s(base.trades), koszty2x: s(x2.trades), bezTop5: s(drop), baseRes: base };
}

export const DEFAULT_CRITERIA = { minOosTrades: 100, minAvgR: 0.10, minPositiveWindows: 0.75, cost2xMinAvgR: 0, dropTop5MinSum: 0, minPercentile: 95 };

/** Werdykt: wszystkie kryteria muszą być spełnione. Brak danych = brak przewagi (nie "prawie"). */
export function verdict({ oos, windows, rob, percentile }, crit = DEFAULT_CRITERIA) {
  const valid = windows.filter(w => w.testN > 0);
  const pos = valid.filter(w => w.testSredniaR > 0).length;
  const checks = [
    { kryterium: `≥ ${crit.minOosTrades} transakcji poza próbą`, wartosc: oos.transakcje, ok: oos.transakcje >= crit.minOosTrades },
    { kryterium: `średnia R poza próbą ≥ +${crit.minAvgR}`, wartosc: oos.sredniaR, ok: oos.sredniaR >= crit.minAvgR },
    { kryterium: `≥ ${Math.round(crit.minPositiveWindows * 100)}% okien testowych na plusie`, wartosc: `${pos}/${valid.length}`, ok: valid.length > 0 && pos / valid.length >= crit.minPositiveWindows },
    { kryterium: 'po podwojeniu kosztów średnia R ≥ 0', wartosc: rob.koszty2x.sredniaR, ok: rob.koszty2x.n > 0 && rob.koszty2x.sredniaR >= crit.cost2xMinAvgR },
    { kryterium: 'bez 5% najlepszych transakcji suma R > 0', wartosc: rob.bezTop5.sumaR, ok: rob.bezTop5.n > 0 && rob.bezTop5.sumaR > crit.dropTop5MinSum },
    { kryterium: `lepsza niż ≥ ${crit.minPercentile}% losowych wejść`, wartosc: percentile, ok: percentile !== null && percentile >= crit.minPercentile }
  ];
  return { pass: checks.every(c => c.ok), checks };
}

/** Pełna walidacja jednego instrumentu. */
export function validate(bars, mkt, over = {}, opts = {}) {
  const wf = walkForward(bars, mkt, over, opts);
  const rob = robustness(bars, mkt, over);
  const bl = randomBaseline(rob.baseRes, opts.runs || 200);
  const percentile = bl.length ? percentileOf(summarize(rob.baseRes.trades).sumaR, bl) : null;
  const v = verdict({ oos: wf.oos, windows: wf.windows, rob, percentile }, opts.criteria || DEFAULT_CRITERIA);
  return { ...wf, rob, percentile, setups: perSetup(wf.oosTrades), verdict: v };
}
