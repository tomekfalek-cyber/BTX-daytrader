(function () {
  var files = [
    'btx-go-nogo.js?v=all2',
    'btx-copy-journal.js?v=all2',
    'btx-streak-guard.js?v=all2',
    'btx-random-ui.js?v=all2',
    'btx-pro-10.js?v=1',
    'btx-execution-quality.js?v=1'
  ];
  files.forEach(function (src) {
    var base = src.split('?')[0];
    if (document.querySelector('script[src*="' + base + '"]')) return;
    var s = document.createElement('script');
    s.src = src;
    s.async = false;
    (document.head || document.documentElement).appendChild(s);
  });
})();
