/**
 * Kalendarz świąt giełdowych (US/NYSE, EU/Xetra, PL/GPW, FX). Bot nie powinien otwierać pozycji w dni, gdy rynek stoi
 * (dane nieaktualne, płynność znikoma). Dni skróconych sesji (np. 24.12 w USA) nie są modelowane.
 * UMD: w przeglądarce window.BTX_HOLIDAYS, w Node module.exports.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BTX_HOLIDAYS = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var fmts = {};
  function ymd(ts, tz) {
    var f = fmts[tz] || (fmts[tz] = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }));
    return f.format(new Date(ts)); // YYYY-MM-DD
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function key(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }
  function dowOf(y, m, d) { return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); }
  function addDays(y, m, d, n) { var x = new Date(Date.UTC(y, m - 1, d) + n * 864e5); return key(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()); }
  function easter(y) { // algorytm Meeusa/Jonesa/Butchera (kalendarz gregoriański) → [miesiąc 1-12, dzień]
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
      g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
      l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
    return [mo, da];
  }
  function nthDow(y, m, dow, n) { // n = 1..4 albo -1 (ostatni)
    if (n > 0) return key(y, m, 1 + ((dow - dowOf(y, m, 1) + 7) % 7) + 7 * (n - 1));
    var ld = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return key(y, m, ld - ((dowOf(y, m, ld) - dow + 7) % 7));
  }
  function observed(y, m, d) { var w = dowOf(y, m, d); return w === 6 ? addDays(y, m, d, -1) : (w === 0 ? addDays(y, m, d, 1) : key(y, m, d)); }

  var cache = {};
  function setFor(mkt, y) {
    var ck = mkt + y; if (cache[ck]) return cache[ck];
    var e = easter(y), S = {}, gf = addDays(y, e[0], e[1], -2), em = addDays(y, e[0], e[1], 1), cc = addDays(y, e[0], e[1], 60);
    function add(k) { S[k] = 1; }
    if (mkt === 'US') {
      if (dowOf(y, 1, 1) === 0) add(key(y, 1, 2)); else if (dowOf(y, 1, 1) !== 6) add(key(y, 1, 1));
      add(nthDow(y, 1, 1, 3)); add(nthDow(y, 2, 1, 3)); add(gf); add(nthDow(y, 5, 1, -1));
      add(observed(y, 6, 19)); add(observed(y, 7, 4)); add(nthDow(y, 9, 1, 1)); add(nthDow(y, 11, 4, 4)); add(observed(y, 12, 25));
    } else if (mkt === 'EU') {
      [key(y, 1, 1), gf, em, key(y, 5, 1), key(y, 12, 24), key(y, 12, 25), key(y, 12, 26), key(y, 12, 31)].forEach(add);
    } else if (mkt === 'PL') {
      [key(y, 1, 1), key(y, 1, 6), gf, em, key(y, 5, 1), key(y, 5, 3), cc, key(y, 8, 15), key(y, 11, 1), key(y, 11, 11), key(y, 12, 24), key(y, 12, 25), key(y, 12, 26)].forEach(add);
    } else { // FX: tylko dni o znikomej płynności
      add(key(y, 1, 1)); add(key(y, 12, 25));
    }
    return (cache[ck] = S);
  }
  function isHoliday(mkt, ts) {
    var tz = mkt === 'US' ? 'America/New_York' : 'Europe/Warsaw';
    var d = ymd(ts == null ? Date.now() : ts, tz);
    return !!setFor(mkt, +d.slice(0, 4))[d];
  }
  return { isHoliday: isHoliday, setFor: setFor, easter: easter };
});
