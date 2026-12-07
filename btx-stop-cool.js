/**
 * Po STOP — cooldown symbolu (3 bary).
 */
(function (global) {
  'use strict';
  if (global.__BTX_STOP_COOL_V1__) return;
  global.__BTX_STOP_COOL_V1__ = true;

  var BARS = 3;

  function patchClose() {
    if (typeof global.closePos !== 'function' || global.closePos.__stopCool) return;
    var prev = global.closePos;
    global.closePos = function (sym, reason, px) {
      var r = prev.apply(this, arguments);
      try {
        var why = String(reason || '').toLowerCase();
        if (why.indexOf('stop') >= 0 || why === 'sl') {
          var ST = global.ST || (global.ST = {});
          ST.cool = ST.cool || {};
          ST.cool[sym] = Math.max(ST.cool[sym] || 0, BARS);
          if (global.log) global.log('COOLDOWN ' + sym + ' po STOP → ' + BARS + ' barów', 'i');
        }
      } catch (e) {}
      return r;
    };
    global.closePos.__stopCool = true;
  }

  setInterval(patchClose, 3000);
  setTimeout(patchClose, 800);
})(typeof window !== 'undefined' ? window : globalThis);
