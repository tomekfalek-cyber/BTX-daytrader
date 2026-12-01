/**
 * BTX UNIFY — jedna dźwignia, jedna cena, wszystkie zakładki.
 * Łata: sizePlan, buildPos, renderPos, renderClosed, istniejące pozycje, ceny LIVE.
 */
(function (global) {
  'use strict';
  if (global.__BTX_UNIFY__) return;
  global.__BTX_UNIFY__ = true;

  function f2(x, d) {
    if (typeof global.f2 === 'function') return global.f2(x, d);
    var n = Number(x);
    if (!isFinite(n)) return '—';
    return n.toFixed(d != null ? d : 2);
  }
  // cena instrumentu: precyzja jak w xStation (FX 5, JPY 3, akcje 2) + przeliczenie na cenę XTB po kalibracji (btx-price-xtb.js)
  function pxs(sym, x, d) { return typeof global.fpx === 'function' ? global.fpx(sym, x) : f2(x, d); }
  function money(x) {
    var ccy = (global.CFG && global.CFG.ccy) || 'USD';
    return f2(x) + ' ' + ccy;
  }
  function mktOf(m) {
    if (typeof global.mktOf === 'function') return global.mktOf(m);
    return (m && m.mkt) || 'US';
  }
  function symM(sym) {
    if (typeof global.symM === 'function') return global.symM(sym);
    var list = global.SYMBOLS || [];
    for (var i = 0; i < list.length; i++) if (list[i].s === sym) return list[i];
    return { s: sym, mkt: 'US', ccy: 'USD' };
  }
  function last(sym) {
    if (typeof global.last === 'function') return global.last(sym);
    var a = global.ST && global.ST.series && global.ST.series[sym];
    return a && a.length ? a[a.length - 1] : null;
  }
  function openPnl(p) {
    if (typeof global.openPnl === 'function') return global.openPnl(p);
    var b = last(p.sym);
    var c = b ? b.c : p.entry;
    var d = p.side === 'LONG' ? (c - p.entry) : (p.entry - c);
    return d * p.qty * (p.rate || 1);
  }

  function levFor(m) {
    var CFG = global.CFG || {};
    var mk = mktOf(m);
    if (mk === 'FX') return Math.max(1, Math.min(30, +(CFG.fxLev || 20) || 20));
    return Math.max(1, Math.min(10, +(CFG.eqLev || 1) || 1));
  }

  function ensurePosLev(p, m) {
    if (!p) return 1;
    if (p.lev != null && +p.lev > 0) return +p.lev;
    var lev = levFor(m || symM(p.sym));
    p.lev = lev;
    if (!(p.margin > 0) && p.qty > 0 && p.entry > 0) {
      var rate = p.rate || 1;
      p.margin = (p.qty * p.entry * rate) / Math.max(1, lev);
    }
    return lev;
  }

  function patchSizePlan() {
    if (typeof global.sizePlan !== 'function') return;
    if (global.sizePlan.__unify) return;
    var prev = global.sizePlan;
    global.sizePlan = function (m, price, a, eq, cash) {
      var r = prev.apply(this, arguments);
      if (!r) return r;
      var lev = levFor(m);
      r.lev = lev;
      if (r.qty > 0 && price > 0) {
        var rate = r.rate || 1;
        r.notional = r.qty * price * rate;
        r.margin = r.notional / Math.max(1, lev);
      }
      return r;
    };
    global.sizePlan.__unify = true;
  }

  function patchBuildPos() {
    if (typeof global.buildPos !== 'function') return;
    if (global.buildPos.__unify) return;
    var prev = global.buildPos;
    global.buildPos = function (o, m, bar, cash) {
      var r = prev.apply(this, arguments);
      if (r && r.ok && r.p) {
        var lev = levFor(m);
        r.p.lev = lev;
        if (r.p.qty > 0 && r.p.entry > 0) {
          var rate = r.p.rate || 1;
          r.p.margin = (r.p.qty * r.p.entry * rate) / Math.max(1, lev);
        }
      }
      return r;
    };
    global.buildPos.__unify = true;
  }

  function patchOpenPos() {
    if (typeof global.openPos !== 'function') return;
    if (global.openPos.__unifyLev) return;
    var prev = global.openPos;
    global.openPos = function (g) {
      var ret = prev.apply(this, arguments);
      try {
        var ST = global.ST;
        if (ST && ST.pos && g && g.sym && ST.pos[g.sym]) {
          ensurePosLev(ST.pos[g.sym], symM(g.sym));
        }
      } catch (e) {}
      return ret;
    };
    global.openPos.__unifyLev = true;
  }

  function priceOf(sym) {
    try {
      if (global.BTX_LIVE && global.BTX_LIVE.info && global.BTX_LIVE.info[sym]) {
        var inf = global.BTX_LIVE.info[sym];
        if (inf.ok && inf.price > 0 && global.BTX_LIVE.status) {
          var m = symM(sym);
          var st = global.BTX_LIVE.status(m);
          if (st && st.ok) return +inf.price;
        }
        if (inf.ok && inf.price > 0 && inf.fetchedAt && Date.now() - inf.fetchedAt < 8 * 60 * 1000) {
          return +inf.price;
        }
      }
    } catch (e) {}
    var b = last(sym);
    if (b && b.c > 0) return +b.c;
    var m2 = symM(sym);
    if (m2 && m2.b > 0) return +m2.b;
    return 0;
  }

  function ccyOf(sym) {
    if (global.BTX_CCY) return global.BTX_CCY(sym);
    var m = symM(sym);
    return (m && m.ccy) || 'USD';
  }

  function levLabel(lev) {
    lev = +lev || 1;
    return lev <= 1 ? '1×' : (Math.round(lev) + '×');
  }

  function renderPosUnified() {
    var ST = global.ST;
    if (!ST || !ST.pos) return;
    var tbl = document.getElementById('tbl-pos');
    if (!tbl) return;

    var keys = Object.keys(ST.pos);
    if (!keys.length) {
      tbl.innerHTML = '<div class="mut">Brak otwartych pozycji.</div>';
      return;
    }

    var html = '<table class="tbl" style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr>';
    var cols = ['Symbol', 'Strona', 'Dźwignia', 'Margin', 'Nominał', 'Qty', 'Wejście', 'Cena', 'Stop', 'Target', 'Wiek', 'P&L'];
    cols.forEach(function (c) {
      html += '<th style="padding:8px 6px;text-align:left;border-bottom:1px solid rgba(255,255,255,.08)">' + c + '</th>';
    });
    html += '</tr></thead><tbody>';

    keys.forEach(function (sym) {
      var p = ST.pos[sym];
      var m = symM(sym);
      var lev = ensurePosLev(p, m);
      var px = priceOf(sym) || p.entry;
      var rate = p.rate || 1;
      var notional = p.qty * px * rate;
      var margin = (p.margin != null && +p.margin > 0) ? +p.margin : (notional / Math.max(1, lev));
      var pnl = openPnl(p);
      var pnlCls = pnl >= 0 ? 'pos' : 'neg';
      var sideCls = p.side === 'LONG' ? 'buy' : 'sell';
      var levCol = lev > 1 ? '#fbbf24' : '#94a3b8';
      var ccy = ccyOf(sym);

      html += '<tr>';
      html += '<td style="padding:8px 6px"><b>' + sym + '</b> <span class="mut" style="font-size:10px">' + ccy + '</span></td>';
      html += '<td style="padding:8px 6px"><span class="pill ' + sideCls + '">' + p.side + '</span></td>';
      html += '<td style="padding:8px 6px;color:' + levCol + ';font-weight:800">' + levLabel(lev) + '</td>';
      html += '<td style="padding:8px 6px;color:#fde68a"><b>' + money(margin) + '</b></td>';
      html += '<td style="padding:8px 6px">' + money(notional) + '</td>';
      html += '<td style="padding:8px 6px">' + (m.mkt === 'FX' ? f2(p.qty / 100000, 2) + ' lot' : p.qty) + '</td>';
      html += '<td style="padding:8px 6px">' + pxs(sym, p.entry) + '</td>';
      html += '<td style="padding:8px 6px">' + pxs(sym, px) + ' <span class="mut">' + ccy + '</span></td>';
      html += '<td style="padding:8px 6px">' + pxs(sym, p.stop) + '</td>';
      html += '<td style="padding:8px 6px">' + pxs(sym, p.target) + '</td>';
      html += '<td style="padding:8px 6px">' + (p.bars || 0) + ' św.</td>';
      html += '<td style="padding:8px 6px" class="' + pnlCls + '"><b>' + (pnl >= 0 ? '+' : '') + money(pnl) + '</b></td>';
      html += '</tr>';
    });
    html += '</tbody></table>';
    html += '<div class="mut" style="margin-top:8px;font-size:11px">Dźwignia, margin i nominał są te same na Pulpicie i w Pozycjach. Margin = część salda zablokowana; nominał = ekspozycja rynkowa.</div>';
    tbl.innerHTML = html;
  }

  function patchRenderPos() {
    global.renderPos = function () {
      renderPosUnified();
      try {
        var ST = global.ST;
        if (!ST || !ST.pend) return;
        var keys = Object.keys(ST.pend);
        if (!keys.length) return;
        var tbl = document.getElementById('tbl-pos');
        if (!tbl) return;
        var h = keys.map(function (k) {
          var o = ST.pend[k];
          var long = o.side === 'LONG';
          return '<div class="pcard" style="border-style:dashed;margin-top:10px"><div class="ph"><div><b class="sym">' + k +
            '</b> <span class="mut">zlecenie oczekujące</span></div><span class="pill ' + (long ? 'buy' : 'sell') + '">' +
            (long ? 'BUY' : 'SELL') + '</span></div><div class="mut">Realizacja po otwarciu następnej świecy · SL ' +
            pxs(k, o.stop) + ' · TP ' + pxs(k, o.target) + '</div></div>';
        }).join('');
        tbl.innerHTML += h;
      } catch (e) {}
    };
    global.renderPos.__unify = true;
  }

  function patchRender() {
    if (typeof global.render !== 'function') return;
    if (global.render.__unify) return;
    var prev = global.render;
    global.render = function () {
      try {
        var ST = global.ST;
        if (ST && ST.pos) {
          Object.keys(ST.pos).forEach(function (sym) {
            ensurePosLev(ST.pos[sym], symM(sym));
          });
        }
      } catch (e) {}
      var ret = prev.apply(this, arguments);
      try { renderPosUnified(); } catch (e2) {}
      try { syncDeskLev(); } catch (e3) {}
      return ret;
    };
    global.render.__unify = true;
  }

  function syncDeskLev() {
    var ST = global.ST;
    if (!ST || !ST.pos) return;
    var box = document.getElementById('btx-hero-lev');
    var keys = Object.keys(ST.pos);
    if (!keys.length) {
      if (box) box.style.display = 'none';
      return;
    }
    if (!box) {
      box = document.createElement('div');
      box.id = 'btx-hero-lev';
      box.style.cssText = 'margin:8px 0;padding:12px 14px;border-radius:12px;border:1px solid rgba(251,191,36,.45);background:rgba(69,26,3,.45);font-size:13px;color:#fde68a';
      var desk = document.getElementById('pane-desk');
      var cards = document.getElementById('btx-session-cards');
      if (cards && cards.parentNode) cards.after(box);
      else if (desk) desk.insertBefore(box, desk.firstChild);
      else return;
    }
    box.style.display = 'block';
    var html = '<b style="color:#fef3c7">Otwarte pozycje (to samo co w zakładce Pozycje)</b>';
    keys.forEach(function (sym) {
      var p = ST.pos[sym];
      var m = symM(sym);
      var lev = ensurePosLev(p, m);
      var px = priceOf(sym) || p.entry;
      var rate = p.rate || 1;
      var notional = p.qty * px * rate;
      var margin = (p.margin > 0) ? +p.margin : notional / Math.max(1, lev);
      var pnl = openPnl(p);
      var pnlCls = pnl >= 0 ? '#34d399' : '#f87171';
      html += '<div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:rgba(0,0,0,.25);line-height:1.55">';
      html += '<b style="color:#fff">' + sym + '</b> · ' + p.side +
        ' · <span style="color:#fbbf24;font-weight:800">DŹWIGNIA ' + levLabel(lev) + '</span>';
      html += '<br>Margin: <b style="color:#fde68a">' + money(margin) + '</b> · nominał ' + money(notional) +
        ' · cena ' + pxs(sym, px) + ' ' + ccyOf(sym);
      html += '<br>P&L: <b style="color:' + pnlCls + '">' + (pnl >= 0 ? '+' : '') + money(pnl) + '</b> · wejście ' + pxs(sym, p.entry) +
        ' · SL ' + pxs(sym, p.stop) + ' · TP ' + pxs(sym, p.target);
      html += '</div>';
    });
    box.innerHTML = html;
  }

  function fixSeeds() {
    var seeds = {
      ASML: 1225, SAP: 220, 'SIE.DE': 180,
      NVDA: 140, TSLA: 250, META: 580, AAPL: 230, QQQ: 480, SPY: 560, ANT: 83,
      EURUSD: 1.08, GBPUSD: 1.27, USDJPY: 150
    };
    function patchList(list) {
      if (!list || !list.length) return;
      list.forEach(function (m) {
        if (seeds[m.s] != null) m.b = seeds[m.s];
      });
    }
    try {
      patchList(global.SYMBOLS);
      if (global.BTX_SYMBOLS && global.BTX_SYMBOLS.list) patchList(global.BTX_SYMBOLS.list);
      if (global.BTX_UNI && global.BTX_UNI.list) patchList(global.BTX_UNI.list);
      if (global.BTX_UNI_SYNC && global.BTX_UNI_SYNC.list) patchList(global.BTX_UNI_SYNC.list);
    } catch (e) {}
  }

  function install() {
    fixSeeds();
    patchSizePlan();
    patchBuildPos();
    patchOpenPos();
    patchRenderPos();
    patchRender();
    try {
      var ST = global.ST;
      if (ST && ST.pos) {
        Object.keys(ST.pos).forEach(function (sym) {
          ensurePosLev(ST.pos[sym], symM(sym));
        });
      }
    } catch (e) {}
    try { renderPosUnified(); } catch (e2) {}
    try { syncDeskLev(); } catch (e3) {}
  }

  function boot() {
    install();
    setInterval(install, 5000);
    setInterval(function () {
      try { renderPosUnified(); } catch (e) {}
      try { syncDeskLev(); } catch (e2) {}
    }, 4000);
  }

  global.BTX_UNIFY = {
    levFor: levFor,
    ensurePosLev: ensurePosLev,
    priceOf: priceOf,
    renderPos: renderPosUnified
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 600); });
  } else {
    setTimeout(boot, 600);
  }
})(typeof window !== 'undefined' ? window : globalThis);
