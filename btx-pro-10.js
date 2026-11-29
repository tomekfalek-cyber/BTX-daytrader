/**
 * BTX PRO-10 — warstwa komercyjna: zdrowie, LIVE, SIZE GO, eksport journal CSV
 */
(function (global) {
  'use strict';
  if (global.__BTX_PRO10__) return;
  global.__BTX_PRO10__ = true;

  function dataFreshness() {
    try {
      var ST = global.ST || {};
      var age = ST.lastLiveTs ? (Date.now() - ST.lastLiveTs) : null;
      if (age == null && global.LIVE_TS) age = Date.now() - global.LIVE_TS;
      if (age == null) return { ok: null, detail: 'LIVE: brak znacznika czasu' };
      if (age > 180000) return { ok: false, detail: 'LIVE nieswieze (' + Math.round(age / 1000) + 's)' };
      return { ok: true, detail: 'LIVE swieze (' + Math.round(age / 1000) + 's)' };
    } catch (e) {
      return { ok: null, detail: 'LIVE n/a' };
    }
  }

  function sessionOk() {
    try {
      if (typeof global.isSessionOpen === 'function') {
        return global.isSessionOpen()
          ? { ok: true, detail: 'sesja otwarta' }
          : { ok: false, detail: 'poza sesja — daytrade OFF' };
      }
    } catch (e) {}
    return { ok: null, detail: 'sesja: brak API' };
  }

  function riskCanonOk() {
    var r = (global.CFG && global.CFG.risk) || 0.35;
    var mp = (global.CFG && global.CFG.maxPos) || 2;
    if (r > 1.01) return { ok: false, detail: 'risk ' + r + '% za wysoki' };
    if (mp > 3) return { ok: false, detail: 'maxPos ' + mp + ' za wysoki' };
    return { ok: true, detail: 'risk ' + r + '% / maxPos ' + mp };
  }

  function goStatus() {
    try {
      if (global.BTX_GONOGO && global.BTX_GONOGO.status) {
        return { ok: global.BTX_GONOGO.status === 'GO', detail: 'SIZE ' + global.BTX_GONOGO.status };
      }
    } catch (e) {}
    return { ok: null, detail: 'SIZE: panel laduje sie...' };
  }

  function health() {
    var parts = [riskCanonOk(), sessionOk(), dataFreshness(), goStatus()];
    var bad = parts.filter(function (p) { return p.ok === false; }).length;
    var unk = parts.filter(function (p) { return p.ok === null; }).length;
    var grade = bad ? 'BLOKADA' : (unk ? 'OSTROZNIE' : 'PRO OK');
    return { grade: grade, parts: parts };
  }

  function exportCopyJournalCsv() {
    var rows = [];
    try {
      if (global.BTX_COPY && global.BTX_COPY.load) rows = global.BTX_COPY.load();
    } catch (e) {}
    var lines = ['t,sym,side,entry,sl,tp,size,xtb,executed,why'];
    rows.forEach(function (r) {
      lines.push([
        new Date(r.t || 0).toISOString(),
        r.sym || '', r.side || '', r.entry || '', r.sl || '', r.tp || '',
        r.size || '', r.xtb || '', r.executed ? 1 : 0,
        String(r.why || '').replace(/,/g, ';')
      ].join(','));
    });
    return lines.join('\n');
  }

  function downloadJournal() {
    try {
      var csv = exportCopyJournalCsv();
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'btx-xtb-journal-' + new Date().toISOString().slice(0, 10) + '.csv';
      a.click();
      if (global.log) global.log('PRO-10: eksport journal XTB CSV', 'i');
    } catch (e) {
      if (global.log) global.log('PRO-10 export fail: ' + e.message, 'err');
    }
  }

  function panel() {
    var desk = document.getElementById('pane-desk') || document.body;
    if (!desk) return;
    var el = document.getElementById('btx-pro10-panel');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-pro10-panel';
      el.style.cssText = 'margin:8px 0;padding:12px 14px;border-radius:12px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-size:12px;line-height:1.45';
      desk.insertBefore(el, desk.firstChild);
      var btn = document.createElement('button');
      btn.textContent = 'Eksport journal XTB CSV';
      btn.style.cssText = 'margin-top:8px;padding:6px 10px;border-radius:8px;border:1px solid #64748b;background:#1e293b;color:#f8fafc;cursor:pointer;font-size:11px';
      btn.onclick = downloadJournal;
      el.appendChild(document.createElement('div'));
      el.appendChild(btn);
    }
    var h = health();
    var col = h.grade === 'PRO OK' ? '#a7f3d0' : (h.grade === 'BLOKADA' ? '#fecaca' : '#fde68a');
    var head = el.firstChild;
    if (!head || head.tagName === 'BUTTON') {
      head = document.createElement('div');
      el.insertBefore(head, el.firstChild);
    }
    head.style.color = col;
    head.textContent = 'BTX PRO-10 · ' + h.grade + ' · ' +
      h.parts.map(function (p) {
        return (p.ok === true ? 'OK' : (p.ok === false ? 'X' : '?')) + ' ' + p.detail;
      }).join(' · ') +
      ' · Size+ tylko przy SIZE GO + swieze LIVE + sesja';
    global.BTX_PRO10 = h;
  }

  function boot() {
    panel();
    setInterval(panel, 7000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 4500); });
  else setTimeout(boot, 4500);
})(typeof window !== 'undefined' ? window : globalThis);
