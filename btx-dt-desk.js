/**
 * BTX DT Desk — kompaktowy status daytradera na pulpicie.
 */
(function (global) {
  'use strict';
  if (global.__BTX_DT_DESK_V1__) return;
  global.__BTX_DT_DESK_V1__ = true;

  var recentSkips = [];

  function pushSkip(sym, why) {
    recentSkips.unshift({ t: Date.now(), sym: sym, why: why });
    if (recentSkips.length > 8) recentSkips.pop();
  }

  function ensure() {
    var pane = document.getElementById('pane-desk');
    if (!pane) return null;
    var el = document.getElementById('btx-dt-desk');
    if (!el) {
      el = document.createElement('div');
      el.id = 'btx-dt-desk';
      el.style.cssText = 'margin:10px 0;padding:12px 14px;border-radius:12px;border:1px solid rgba(56,189,248,.4);background:rgba(15,23,42,.9);color:#e2e8f0;font-size:12px;line-height:1.45';
      var radar = document.getElementById('btx-skip-panel');
      if (radar && radar.parentNode) radar.parentNode.insertBefore(el, radar.nextSibling);
      else if (pane.firstChild) pane.insertBefore(el, pane.firstChild);
      else pane.appendChild(el);
    }
    return el;
  }

  function phase() {
    try {
      if (global.BTX_DT_BOOST && BTX_DT_BOOST.phase) return BTX_DT_BOOST.phase();
    } catch (e) {}
    return { phase: '?', min: 0 };
  }

  function riskLine() {
    var base = 0.35, mult = 1;
    try {
      if (global.BTX_DT_BOOST && BTX_DT_BOOST.riskMult) mult = BTX_DT_BOOST.riskMult();
      if (global.BTX_DT_BOOST && BTX_DT_BOOST.CFG) base = BTX_DT_BOOST.CFG.riskPctBase || 0.35;
    } catch (e) {}
    var CFG = global.CFG || {};
    return (CFG.risk != null ? CFG.risk : base * mult).toFixed(2);
  }

  function posN() {
    var ST = global.ST || {};
    return ST.pos ? Object.keys(ST.pos).length : 0;
  }

  function dayStats() {
    var ST = global.ST || {};
    var trades = ST.dayTrades || 0;
    var start = ST.dayStartEq || ST.startEquity || (global.CFG && global.CFG.capital) || 6800;
    var eq = ST.equity != null ? ST.equity : start;
    var pnl = eq - start;
    var pnlPct = start ? (pnl / start) * 100 : 0;
    return { trades: trades, pnl: pnl, pnlPct: pnlPct, eq: eq };
  }

  function topSignal() {
    try {
      if (global.BTX_ENTRY && BTX_ENTRY.rankTop) {
        var r = BTX_ENTRY.rankTop() || [];
        if (r[0]) {
          var g = r[0].g || r[0];
          var skip = '';
          try { skip = BTX_ENTRY.skipReason ? (BTX_ENTRY.skipReason(g) || '') : ''; } catch (e) {}
          return { g: g, skip: skip };
        }
      }
    } catch (e2) {}
    return null;
  }

  function render() {
    var el = ensure();
    if (!el) return;
    var ph = phase();
    var ds = dayStats();
    var top = topSignal();
    var col = ds.pnl >= 0 ? '#4ade80' : '#f87171';
    var html = '';
    html += '<div style="font-weight:800;color:#7dd3fc;margin-bottom:6px">DAYTRADE DESK</div>';
    html += '<div>Faza: <b style="color:#fde68a">' + (ph.phase || '?') + '</b>';
    html += ' · risk <b>' + riskLine() + '%</b>';
    html += ' · poz. <b>' + posN() + '/2</b>';
    html += ' · dziś tradeów <b>' + ds.trades + '</b>';
    html += ' · P/L <b style="color:' + col + '">' + (ds.pnl >= 0 ? '+' : '') + ds.pnl.toFixed(2) + ' (' + ds.pnlPct.toFixed(2) + '%)</b></div>';
    if (top && top.g) {
      html += '<div style="margin-top:6px">Top setup: <b>' + top.g.sym + ' ' + top.g.side + '</b> siła ' + (top.g.strength || 0);
      if (top.skip) html += ' — <span style="color:#f87171">SKIP: ' + top.skip + '</span>';
      else html += ' — <span style="color:#4ade80">może OPEN</span>';
      html += '</div>';
    } else {
      html += '<div style="margin-top:6px;color:#94a3b8">Brak LONG/SHORT w rankingu — czekam na cykl / sesję.</div>';
    }
    if (recentSkips.length) {
      html += '<div style="margin-top:6px;color:#94a3b8;font-size:11px">Ostatnie skip: ';
      html += recentSkips.slice(0, 4).map(function (s) { return s.sym + ' (' + s.why + ')'; }).join(' · ');
      html += '</div>';
    }
    html += '<div style="margin-top:4px;color:#64748b;font-size:10px">Paper · BE@1R · partial@1.2R · trail 0.6ATR · EOD flat · cool po STOP</div>';
    el.innerHTML = html;
  }

  function patch() {
    if (typeof global.openPos === 'function' && !global.openPos.__dtDesk) {
      var prev = global.openPos;
      global.openPos = function (g) {
        try {
          if (g && global.BTX_ENTRY && BTX_ENTRY.skipReason) {
            var why = BTX_ENTRY.skipReason(g);
            if (why) pushSkip(g.sym, why);
          }
        } catch (e) {}
        return prev.apply(this, arguments);
      };
      global.openPos.__dtDesk = true;
    }
    if (global.BTX_ENTRY && typeof BTX_ENTRY.skipReason === 'function' && !BTX_ENTRY.skipReason.__dtDeskLog) {
      var ps = BTX_ENTRY.skipReason;
      BTX_ENTRY.skipReason = function (g) {
        var why = ps.apply(this, arguments);
        if (why && g && g.sym) pushSkip(g.sym, why);
        return why;
      };
      BTX_ENTRY.skipReason.__dtDeskLog = true;
    }
  }

  function tick() {
    try { patch(); render(); } catch (e) {}
  }

  global.BTX_DT_DESK = { render: render, skips: function () { return recentSkips.slice(); } };
  setInterval(tick, 2500);
  setTimeout(tick, 1000);
})(typeof window !== 'undefined' ? window : globalThis);
