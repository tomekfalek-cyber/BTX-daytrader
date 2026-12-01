/**
 * Pełne mapowanie BTX → XTB (US + EU + FX)
 */
(function (global) {
  var MAP = {
    NVDA: 'NVDA.US',
    ANT: 'ANT.US',
    TSLA: 'TSLA.US',
    META: 'META.US',
    AAPL: 'AAPL.US',
    QQQ: 'QQQ.US',   // ETF CFD w skali ceny ETF (US100 to indeks w punktach — inna skala)
    SPY: 'SPY.US',
    ASML: 'ASML.NL',
    SAP: 'SAP.DE',
    'SIE.DE': 'SIE.DE',
    EURUSD: 'EURUSD',
    GBPUSD: 'GBPUSD',
    USDJPY: 'USDJPY',
    'XAU/USD': 'GOLD',
    XAUUSD: 'GOLD'
  };

  function mapSym(sym) {
    return MAP[sym] || sym;
  }

  function apply() {
    if (global.BTX_QCAP) global.BTX_QCAP.mapSym = mapSym;
    if (global.BTX_SYMBOLS) global.BTX_SYMBOLS.mapXtb = mapSym;
  }

  apply();
  setInterval(apply, 3000);
  global.BTX_XTB_MAP = { map: mapSym, table: MAP };
})(typeof window !== 'undefined' ? window : globalThis);
