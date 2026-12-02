/**
 * Ceny bota vs XTB.
 * Dlaczego ceny się różnią: (1) feed Twelve Data to zamknięcie ostatniej świecy 5m (opóźnienie 5–15 min), a xStation pokazuje bid/ask na żywo;
 * (2) CFD na XTB ma spread/markup wliczony w cenę; (3) wcześniej ceny FX były wyświetlane z 2 miejscami po przecinku;
 * (4) dane DEMO są syntetyczne. Ten moduł: poprawia precyzję, pokazuje źródło i wiek ceny, pozwala skalibrować cenę do tej z xStation
 * (współczynnik ważny 2 h) i podaje właściwy symbol XTB.
 * UMD-lite: w przeglądarce window.BTX_PRICE; w testach ładowany przez vm z własnymi globalami.
 */
(function (global) {
  'use strict';
  if (global.BTX_PRICE) return;
  var LS = 'BTX_XTB_CAL_V1', TTL_MS = 120 * 60000, MAX_DEV = 0.05, STALE_MIN = 45;

  function meta(sym) { var l = global.SYMBOLS || []; for (var i = 0; i < l.length; i++) if (l[i].s === sym) return l[i]; return null; }
  function lastBar(sym) {
    try { if (typeof global.last === 'function') { var b = global.last(sym); if (b && b.c > 0) return b; } } catch (e) {}   // last() uwzględnia cenę LIVE (price-guard)
    var a = global.ST && global.ST.series && global.ST.series[sym]; return a && a.length ? a[a.length - 1] : null;
  }

  /** Liczba miejsc po przecinku jak w xStation: FX 5, pary z JPY 3, złoto/srebro 2, akcje i ETF 2. */
  function digits(sym) {
    if (/JPY$/.test(sym)) return 3;
    if (/^XA[UG]/.test(sym)) return 2;
    var m = meta(sym);
    if (m && m.mkt === 'FX') return 5;
    return 2;
  }
  function fmt(sym, x) { return (x === null || x === undefined || isNaN(x)) ? '—' : Number(x).toFixed(digits(sym)); }

  function load() { try { return JSON.parse(global.localStorage.getItem(LS) || '{}') || {}; } catch (e) { return {}; } }
  function save(o) { try { global.localStorage.setItem(LS, JSON.stringify(o)); } catch (e) {} }
  function entry(sym) { var c = load()[sym]; return c && c.ratio > 0 && (Date.now() - c.ts) <= TTL_MS ? c : null; }
  function hasCal(sym) { return !!entry(sym); }
  function calAge(sym) { var c = entry(sym); return c ? Math.round((Date.now() - c.ts) / 60000) : null; }
  function ratio(sym) { var c = entry(sym); return c ? c.ratio : 1; }
  function adj(sym, x) { return Number(x) * ratio(sym); }
  function fmtAdj(sym, x) { return fmt(sym, adj(sym, x)); }

  /** Podaj cenę z xStation (środek bid/ask lub dowolna strona) — liczymy współczynnik względem ostatniej ceny bota. */
  function setXtb(sym, xtbPrice) {
    var b = lastBar(sym), x = Number(String(xtbPrice).replace(',', '.'));
    if (!b || !(b.c > 0)) return { ok: false, error: 'brak ceny bota dla ' + sym };
    if (!(x > 0)) return { ok: false, error: 'podaj dodatnią cenę z xStation' };
    var r = x / b.c;
    if (Math.abs(r - 1) > MAX_DEV) {
      return { ok: false, error: 'cena XTB różni się o ' + (Math.abs(r - 1) * 100).toFixed(1) + '% (> ' + (MAX_DEV * 100) + '%) — sprawdź symbol/skalę (np. QQQ.US to ETF, US100 to indeks w punktach) albo odśwież dane' };
    }
    var o = load(); o[sym] = { ratio: r, ts: Date.now(), xtb: x, bot: b.c }; save(o);
    return { ok: true, ratio: r };
  }
  function clear(sym) { var o = load(); if (sym) delete o[sym]; else o = {}; save(o); }

  /** Źródło i wiek ceny. DEMO = syntetyczne; LIVE = ostatnie pobranie < 45 min; po zamknięciu sesji ostatnia cena jest normalna. */
  function source(sym) {
    var ST = global.ST || {}, ls = ST.liveSource && ST.liveSource[sym], b = lastBar(sym), m = meta(sym);
    try { var inf = global.BTX_LIVE && global.BTX_LIVE.info && global.BTX_LIVE.info[sym]; if (inf && inf.ok && inf.fetchedAt && (!ls || inf.fetchedAt > ls)) ls = inf.fetchedAt; } catch (e) {}
    var barAge = b && b.t ? (Date.now() - b.t) / 60000 : null;
    if (!ls) return { kind: 'DEMO', label: 'DEMO (syntetyczne — nie do zleceń)', ageMin: null, barAgeMin: barAge, stale: true };
    var age = (Date.now() - ls) / 60000, open = true;
    try { if (m && typeof global.sessionOpen === 'function') open = !!global.sessionOpen(m.mkt); } catch (e) {}
    if (age <= STALE_MIN) return { kind: 'LIVE', label: 'LIVE (pobrano ' + Math.round(age) + ' min temu)', ageMin: age, barAgeMin: barAge, stale: false };
    return { kind: open ? 'STALE' : 'CLOSED', label: open ? 'NIEAKTUALNE (' + Math.round(age) + ' min) — brak świeżych cen' : 'rynek zamknięty — ostatnia cena', ageMin: age, barAgeMin: barAge, stale: open };
  }

  function halfSpread(sym) {
    var m = meta(sym), t = global.BTX_COST && global.BTX_COST.table, c = t && m ? (t[m.mkt] || t.US) : null;
    return c && c.spreadPct ? c.spreadPct / 200 : 0;   // spreadPct jest w %, połowa spreadu jako ułamek
  }
  /** Szacowany bid/ask na XTB: cena (po kalibracji) ± połowa spreadu. */
  function quote(sym) {
    var b = lastBar(sym); if (!b) return null;
    var mid = adj(sym, b.c), h = halfSpread(sym);
    return { mid: mid, bid: mid * (1 - h), ask: mid * (1 + h), calibrated: hasCal(sym) };
  }
  function xtbName(sym) {
    var m = meta(sym), mp = global.BTX_XTB_MAP && global.BTX_XTB_MAP.map ? global.BTX_XTB_MAP.map(sym) : null;
    return (mp && mp !== sym) ? mp : ((m && m.xtb) || sym);
  }

  // ---------- wykres: czy dane są prawdziwe i aktualne ----------
  var tf = null;
  function hhmm(t) {
    try { tf = tf || new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); return tf.format(new Date(t)); } catch (e) { return '--:--'; }
  }
  function lastRealIdx(bars) { for (var i = bars.length - 1; i >= 0; i--) if (!bars[i].synth) return i; return -1; }
  /** Ostatnia prawdziwa (nie wygenerowana) świeca instrumentu: {t, ageMin, synthTail}. */
  function realBar(sym) {
    var a = global.ST && global.ST.series && global.ST.series[sym]; if (!a || !a.length) return null;
    var i = lastRealIdx(a); if (i < 0) return null;
    return { t: a[i].t, ageMin: a[i].t ? (Date.now() - a[i].t) / 60000 : null, synthTail: a.length - 1 - i };
  }
  /** Komunikat o stanie danych na wykresie (null = dane aktualne). */
  function chartNotice(sym, bars) {
    var src = source(sym), m = meta(sym);
    if (src.kind === 'DEMO') return { text: 'DEMO — dane syntetyczne (nie do decyzji ani zleceń)', level: 'warn' };
    var i = lastRealIdx(bars);
    if (i < 0) return { text: 'brak prawdziwych świec', level: 'warn' };
    var age = (Date.now() - bars[i].t) / 60000, lim = 15;
    try { if (m && global.BTX_LIVE && global.BTX_LIVE.freshMs) lim = Math.max(15, global.BTX_LIVE.freshMs(m) / 60000); } catch (e) {}
    if (src.kind === 'CLOSED') return { text: 'rynek zamknięty — ostatnia świeca ' + hhmm(bars[i].t), level: 'info' };
    if (src.kind === 'STALE' || age > lim + 5) return { text: 'NIEAKTUALNE: ostatnia prawdziwa świeca ' + hhmm(bars[i].t) + ' (' + Math.round(age) + ' min temu)', level: 'warn' };
    return null;
  }
  function chartAnnotate(ctx, w, hh, view, sym) {
    var n = view.length, pad = 14, bw = (w - pad * 2) / n;
    ctx.fillStyle = '#64748B'; ctx.font = '9px JetBrains Mono';
    [0, 0.33, 0.66, 1].forEach(function (f) { var i = Math.min(n - 1, Math.round(f * (n - 1))); if (view[i] && view[i].t) ctx.fillText(hhmm(view[i].t), Math.max(2, Math.min(w - 30, pad + i * bw)), hh - 2); });
    var nt = chartNotice(sym, view);
    if (nt) {
      ctx.font = '600 12px Inter'; var tw = ctx.measureText(nt.text); var wd = (tw && tw.width ? tw.width : nt.text.length * 7) + 16;
      ctx.fillStyle = 'rgba(2,6,23,.8)'; ctx.fillRect(8, 22, wd, 20);
      ctx.fillStyle = nt.level === 'warn' ? '#f59e0b' : '#94a3b8'; ctx.fillText(nt.text, 14, 36);
    }
  }

  // ---------- panel "Ceny vs XTB" ----------
  function el(tag, txt, css) { var e = global.document.createElement(tag); if (txt != null) e.textContent = txt; if (css) e.style.cssText = css; return e; }
  function render() {
    var doc = global.document; if (!doc) return;
    var host = doc.getElementById('pane-desk'); if (!host) return;
    var box = doc.getElementById('btx-price-panel');
    if (!box) {
      box = doc.createElement('details'); box.id = 'btx-price-panel';
      box.style.cssText = 'margin:8px 0;padding:10px 12px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#cbd5e1;font-size:12px';
      host.appendChild(box);
    }
    var active = doc.activeElement; if (active && active.className === 'btx-px-in' && box.contains(active)) return; // nie przerywaj wpisywania
    var open = box.open; box.textContent = '';
    var syms = (global.SYMBOLS || []).map(function (m) { return m.s; });
    var demo = syms.filter(function (s) { return source(s).kind === 'DEMO'; }).length;
    var sum = el('summary', 'Ceny vs XTB' + (demo ? ' · ⚠ ' + demo + ' instrumentów na danych DEMO (syntetycznych)' : ''), 'cursor:pointer;font-weight:600');
    box.appendChild(sum);
    box.appendChild(el('div', 'Cena bota to ostatnia świeca 5 min z feedu, a xStation pokazuje bid/ask na żywo, więc różnica kilku groszy/pipsów jest normalna. Wpisz cenę z xStation, a bot przeliczy poziomy (wejście, SL, TP) na ceny XTB na 2 h.', 'margin:6px 0;color:#94a3b8'));
    var t = el('table', null, 'width:100%;border-collapse:collapse');
    var hr = el('tr'); ['Instrument (XTB)', 'Cena bota', 'Źródło', 'Ostatnia prawdziwa świeca', 'Szac. bid / ask', 'Cena z xStation', ''].forEach(function (h) { hr.appendChild(el('th', h, 'text-align:left;padding:3px 6px;color:#94a3b8')); });
    t.appendChild(hr);
    syms.forEach(function (s) {
      var b = lastBar(s), src = source(s), q = quote(s), tr = el('tr');
      var cell = function (txt, css) { var td = el('td', txt, 'padding:3px 6px;' + (css || '')); tr.appendChild(td); return td; };
      cell(xtbName(s) + (s !== xtbName(s) ? ' (' + s + ')' : ''));
      cell(b ? fmt(s, b.c) : '—');
      cell(src.label, 'color:' + (src.kind === 'LIVE' ? '#34d399' : (src.kind === 'CLOSED' ? '#94a3b8' : '#f59e0b')));
      var rb = realBar(s); cell(rb ? hhmm(rb.t) + ' (' + Math.round(rb.ageMin) + ' min)' + (rb.synthTail ? ' + ' + rb.synthTail + ' wygener.' : '') : '—');
      cell(q ? fmt(s, q.bid) + ' / ' + fmt(s, q.ask) + (q.calibrated ? ' ✓kal.' : '') : '—');
      var td = el('td', null, 'padding:3px 6px;'); var inp = el('input', null, 'width:90px;background:#020617;color:#e2e8f0;border:1px solid #334155;border-radius:6px;padding:2px 4px');
      inp.className = 'btx-px-in'; inp.placeholder = digits(s) + ' msc.'; td.appendChild(inp); tr.appendChild(td);
      var td2 = el('td', null, 'padding:3px 6px;white-space:nowrap'); var btn = el('button', 'Kalibruj', 'margin-right:4px'); var msg = el('span', null, 'color:#f59e0b');
      btn.onclick = function () { var r = setXtb(s, inp.value); if (r.ok) { msg.textContent = ''; render(); } else msg.textContent = r.error; };
      var clr = el('button', 'Wyczyść'); clr.onclick = function () { clear(s); render(); };
      td2.appendChild(btn); td2.appendChild(clr); td2.appendChild(msg); tr.appendChild(td2); t.appendChild(tr);
    });
    box.appendChild(t); box.open = open;
  }

  global.BTX_PRICE = { digits: digits, fmt: fmt, adj: adj, fmtAdj: fmtAdj, ratio: ratio, hasCal: hasCal, calAge: calAge, setXtb: setXtb, clear: clear, source: source, quote: quote, xtbName: xtbName, render: render, chartAnnotate: chartAnnotate, chartNotice: chartNotice, realBar: realBar };
  if (global.document && typeof global.setInterval === 'function') {
    var boot = function () { setTimeout(function () { try { render(); } catch (e) {} setInterval(function () { try { render(); } catch (e) {} }, 5000);
      setInterval(function () { try { var c = global.document.getElementById('candles'); if (c && c.offsetParent !== null && typeof global.drawCandles === 'function') global.drawCandles(); } catch (e) {} }, 20000); }, 3500); };
    if (global.document.readyState === 'loading') global.document.addEventListener('DOMContentLoaded', boot); else boot();
  }
})(typeof window !== 'undefined' ? window : globalThis);
