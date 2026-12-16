#!/usr/bin/env node
/**
 * Server-side quotes for GitHub Pages (no browser CORS).
 * Writes data/live-quotes.json — same-origin for the app.
 */
import { writeFileSync, mkdirSync } from 'fs';

const MAP = {
  NVDA: 'NVDA', TSLA: 'TSLA', META: 'META', AAPL: 'AAPL', QQQ: 'QQQ', SPY: 'SPY',
  ASML: 'ASML.AS', SAP: 'SAP.DE', 'SIE.DE': 'SIE.DE',
  EURUSD: 'EURUSD=X', GBPUSD: 'GBPUSD=X', USDJPY: 'USDJPY=X'
};

async function one(ysym) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ysym)}?interval=1m&range=1d&includePrePost=false`;
  const r = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 BTX-quotes/1.0', Accept: 'application/json' }
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  const r0 = j?.chart?.result?.[0];
  if (!r0?.meta) throw new Error('no meta');
  const px = +r0.meta.regularMarketPrice || 0;
  const ts = (+r0.meta.regularMarketTime || 0) * 1000;
  const ccy = String(r0.meta.currency || '').toUpperCase();
  if (!(px > 0)) throw new Error('no px');
  return { px, ts: ts || Date.now(), ccy, ysym };
}

const out = { ok: true, at: Date.now(), src: 'yahoo-actions', quotes: {}, errors: {} };
for (const [sym, ysym] of Object.entries(MAP)) {
  try {
    out.quotes[sym] = await one(ysym);
    if (sym === 'SIE.DE') out.quotes.SIE = out.quotes[sym];
    console.log('OK', sym, out.quotes[sym].px, out.quotes[sym].ccy);
  } catch (e) {
    out.errors[sym] = String(e.message || e);
    console.log('FAIL', sym, e.message);
  }
  await new Promise((r) => setTimeout(r, 400));
}
out.ok = Object.keys(out.quotes).length > 0;
mkdirSync('data', { recursive: true });
writeFileSync('data/live-quotes.json', JSON.stringify(out, null, 2));
console.log('wrote', Object.keys(out.quotes).length, 'quotes');
