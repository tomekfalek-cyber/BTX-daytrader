(function(){
  var files=['btx-go-nogo.js?v=all1','btx-copy-journal.js?v=all1','btx-streak-guard.js?v=all1','btx-random-ui.js?v=all1'];
  files.forEach(function(src){
    var base=src.split('?')[0];
    if(document.querySelector('script[src*="'+base+'"]')) return;
    var s=document.createElement('script'); s.src=src; s.async=false;
    (document.head||document.documentElement).appendChild(s);
  });
})();
