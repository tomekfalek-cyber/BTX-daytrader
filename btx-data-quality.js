/**
 * Jakość danych per instrument i ochrona decyzji bota.
 * Problem: gdy feed dla instrumentu nie działa (np. europejskie akcje na darmowym planie Twelve Data albo Yahoo/Stooq blokowane przez CORS),
 * aplikacja rysuje wykres SYNTETYCZNY od ceny seed. Wygląda wiarygodnie, a sygnały liczone są na losowych świecach.
 * Ten moduł: (1) klasyfikuje każdy instrument, (2) pokazuje baner z przyczyną i wyjściem, (3) w trybie LIVE (jest klucz)
 * zeruje sygnały instrumentów bez wiarygodnych danych, żeby nie wpływały na decyzje ani nie wprowadzały w błąd.
 */
(function (global) {
  'use strict';
  if (global.BTX_DQ) return;

  function meta(sym) { var l = global.SYMBOLS || []; for (var i = 0; i < l.length; i++) if (l[i].s === sym) return l[i]; return null; }
  function live() { return global.BTX_LIVE || null; }
  function keyPresent() { try { return !!(live() && live().getKey && live().getKey()); } catch (e) { return false; } }
  function sessionOpen(m) { try { return typeof global.sessionOpen === 'function' ? !!global.sessionOpen(m.mkt) : true; } catch (e) { return true; } }

  function reasonText(err) {
    var e = String(err || '');
    if (/plan|upgrade|grow|pro\b|subscription|available/i.test(e)) return 'plan Twelve Data nie obejmuje tej giełdy (darmowy plan: USA, FX, krypto; EU wymaga planu płatnego)';
    if (/not found|symbol|404/i.test(e)) return 'Twelve Data nie zna tego symbolu na wskazanej giełdzie';
    if (/waluta|currency/i.test(e)) return 'niezgodna waluta notowania';
    if (/siec|network|fetch|CORS|failed/i.test(e)) return 'brak połączenia z feedem (sieć/CORS)';
    return e ? e.slice(0, 80) : 'brak odpowiedzi z feedu';
  }

  /** Klasy: LIVE (świece 5m ze świeżym pobraniem), CLOSED (rynek zamknięty, ostatnie dane), STALE (rynek otwarty, dane stare),
   *  QUOTE (tylko cena z innego źródła, wykres syntetyczny), SEED (brak jakichkolwiek danych — wykres syntetyczny), DEMO (brak klucza). */
  function status(sym) {
    var m = meta(sym); if (!m) return { grade: 'SEED', label: 'nieznany instrument', decide: false };
    var L = live(), inf = L && L.info && L.info[sym], ST = global.ST || {}, ls = ST.liveSource && ST.liveSource[sym];
    var fresh = 0; try { fresh = L && L.freshMs ? L.freshMs(m) : 15 * 60000; } catch (e) { fresh = 15 * 60000; }
    var open = sessionOpen(m), t = Date.now();
    if (!keyPresent()) return { grade: 'DEMO', label: 'DEMO (brak klucza — dane syntetyczne)', decide: true, synthetic: true };
    var candles = !!(inf && inf.ok && inf.fetchedAt);
    if (candles) {
      var age = t - inf.fetchedAt;
      if (age <= fresh) return { grade: 'LIVE', label: 'LIVE 5m (' + Math.round(age / 60000) + ' min temu)', decide: true };
      return open ? { grade: 'STALE', label: 'NIEAKTUALNE (' + Math.round(age / 60000) + ' min)', decide: false, reason: 'ceny nie odświeżone w oknie sesji' }
                  : { grade: 'CLOSED', label: 'rynek zamknięty — ostatnie dane', decide: false };
    }
    if (ls && t - ls <= 20 * 60000) return { grade: 'QUOTE', label: 'tylko kwotowanie (wykres syntetyczny)', decide: false, synthetic: true, reason: 'brak świec 5m dla tego instrumentu' };
    return { grade: 'SEED', label: 'BRAK DANYCH — wykres syntetyczny', decide: false, synthetic: true, reason: reasonText(inf && inf.err) };
  }

  function bad() {
    var out = [];
    (global.SYMBOLS || []).forEach(function (m) {
      var s = status(m.s);
      if (keyPresent() && (s.grade === 'SEED' || s.grade === 'QUOTE' || s.grade === 'STALE')) out.push({ sym: m.s, grade: s.grade, reason: s.reason || s.label, mkt: m.mkt });
    });
    return out;
  }

  // ---------- zerowanie sygnałów bez wiarygodnych danych (tylko w trybie LIVE) ----------
  function wrapSignals(prev) {
    if (!prev || prev.__dq) return prev;
    function w() {
      var r = prev.apply(this, arguments);
      try {
        if (Array.isArray(r) && keyPresent()) {
          r.forEach(function (g) {
            if (!g || !g.sym) return;
            var s = status(g.sym);
            if (s.synthetic || s.grade === 'STALE') {
              g.side = 'WAIT'; g.strength = 0; g.dataBlocked = s.grade;
              g.why = 'dane niewiarygodne (' + s.grade + ') — sygnał wyzerowany';
            }
          });
        }
      } catch (e) {}
      return r;
    }
    w.__dq = true;
    return w;
  }
  function patch() { if (typeof global.signals === 'function' && !global.signals.__dq) global.signals = wrapSignals(global.signals); }

  // ---------- baner ----------
  function banner() {
    var doc = global.document; if (!doc) return;
    ['pane-desk', 'pane-chart'].forEach(function (id) {
      var host = doc.getElementById(id); if (!host) return;
      var bid = 'btx-dq-banner-' + id, el = doc.getElementById(bid), list = bad();
      if (!list.length) { if (el) el.remove(); return; }
      if (!el) {
        el = doc.createElement('div'); el.id = bid;
        el.style.cssText = 'margin:8px 0;padding:10px 12px;border-radius:10px;border:1px solid #b45309;background:#2a1a05;color:#fde68a;font-size:12px;line-height:1.5';
        host.insertBefore(el, host.firstChild);
      }
      var reasons = {}; list.forEach(function (x) { (reasons[x.reason] = reasons[x.reason] || []).push(x.sym); });
      el.textContent = '⚠ Wykresy i ceny niewiarygodne (syntetyczne lub nieaktualne), bot ich nie używa do decyzji: ' +
        Object.keys(reasons).map(function (r) { return reasons[r].join(', ') + ' — ' + r; }).join(' | ') +
        '. Rozwiązanie: płatny plan Twelve Data z giełdami EU albo wyłącz skanowanie EU w Ustawieniach.';
    });
  }

  global.BTX_DQ = { wrap: wrapSignals, status: status, bad: bad, canDecide: function (s) { return status(s).decide; }, keyPresent: keyPresent, reasonText: reasonText, banner: banner };
  if (global.document && typeof global.setInterval === 'function') {
    var boot = function () { setTimeout(function () { try { patch(); banner(); } catch (e) {} setInterval(function () { try { patch(); banner(); } catch (e) {} }, 3000); }, 3300); };
    if (global.document.readyState === 'loading') global.document.addEventListener('DOMContentLoaded', boot); else boot();
  }
})(typeof window !== 'undefined' ? window : globalThis);
