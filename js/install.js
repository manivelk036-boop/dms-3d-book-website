/* Install DMS App button + service worker registration.
   Chrome/Edge/Android: opens the browser's own install prompt.
   iPhone/iPad: Apple provides no install prompt, so the button explains Add to Home Screen.
   Hidden when already running as the installed app, or where installing is not possible. */
(function () {
  'use strict';
  if ('serviceWorker' in navigator) {
    var register = function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); };
    if (document.readyState === 'complete') register(); else window.addEventListener('load', register);
  }
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;

  var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  var prompt = null, help = null;
  var btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'install-app'; btn.className = 'btn btn-primary install-app';
  btn.textContent = '\uD83D\uDCF2 Install DMS App'; btn.hidden = !ios;
  // In the page flow, so it never covers content: beside the hero buttons, else in the footer / page end.
  (document.querySelector('.hero-cta-row') || document.querySelector('.site-footer .container') || document.querySelector('main .container') || document.body).appendChild(btn);

  function closeHelp() { if (help) { help.remove(); help = null; btn.focus(); } }
  function openHelp() {
    help = document.createElement('div');
    help.className = 'install-help'; help.setAttribute('role', 'dialog'); help.setAttribute('aria-label', 'Install DMS App');
    help.innerHTML = 'To install DMS, tap the browser\u2019s <strong>Share</strong> button, then <strong>Add to Home Screen</strong>.<button type="button" aria-label="Close">&times;</button>';
    help.querySelector('button').addEventListener('click', closeHelp);
    document.body.appendChild(help);
  }

  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); prompt = e; btn.hidden = false; });
  window.addEventListener('appinstalled', function () { prompt = null; btn.hidden = true; });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeHelp(); });
  btn.addEventListener('click', function () {
    if (prompt) {
      var p = prompt; prompt = null; // a prompt event can only be used once
      p.prompt();
      p.userChoice.then(function () { btn.hidden = true; });
    } else if (ios) { if (help) closeHelp(); else openHelp(); }
  });
})();
