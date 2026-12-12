(function () {
  'use strict';
  // The signed-in web is one shell (/work/, #8786): the pages it opens in its middle (서비스 연결 · AI 연결) are views
  // of it, the way the app opens them over its own screen. This file is each such page's side of that, right after
  // /app-mode.js in <head>:
  //
  //   - Held by the shell (the page's frame guard admits only this site's /work/ as a direct frame of the top): the
  //     page takes .in-shell on <html> before its body is drawn, so /shell-embed.css drops the site header, footer and
  //     ground and the shell's sky shows through. Its own links to another view stay in the frame (the shell follows the
  //     frame); any other link of this site, or of another, leaves the shell and goes to the top window.
  //   - Opened on its own by a signed-in person (an old bookmark, a link from the app's web handoff, a provider coming
  //     back with ?code=), it goes to the shell instead: /work/?view=<name> with the page's own query and fragment,
  //     which the shell hands to the page it opens. Nothing more of the page runs: <html data-shell-leaving> tells the
  //     page script to stand down, so a one-time code is used once, in the frame.
  //   - It stays as it is when the app opens it (?in_app=1, /app-mode.js's .in-app) or nobody is signed in here (the page
  //     shows its own sign-in; the shell has nothing to show yet).
  var VIEWS = { '/connections/': 'connections', '/ai/': 'ai' };
  var SESSION_KEY = 'sidekick_web_session';
  var root = document.documentElement;
  var view = VIEWS[window.location.pathname];
  if (!view) return;

  var held = false;
  try {
    held = window.top !== window.self && window.parent === window.top
      && window.top.location.origin === window.location.origin && window.top.location.pathname === '/work/';
  } catch (_) { held = false; }

  if (held) {
    root.classList.add('in-shell');
    document.addEventListener('click', function (event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
      if (!link || (link.target && link.target !== '_self')) return;
      var url;
      try { url = new URL(link.getAttribute('href'), window.location.href); } catch (_) { return; }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
      if (url.origin === window.location.origin && VIEWS[url.pathname]) return;
      event.preventDefault();
      window.top.location.assign(url.href);
    });
    return;
  }

  if (window.top !== window.self || root.classList.contains('in-app')) return;
  var signedIn = false;
  try {
    var session = JSON.parse(window.localStorage.getItem(SESSION_KEY) || 'null');
    var expires = session && Number(session.expires_at);
    // The server writes seconds; a value in milliseconds is read as such.
    if (expires && expires < 1e12) expires *= 1000;
    signedIn = Boolean(session && session.token && expires && expires > Date.now());
  } catch (_) { signedIn = false; }
  if (!signedIn) return;

  var query = new URLSearchParams(window.location.search);
  query.delete('view');
  var address = '/work/?view=' + view + (query.toString() ? '&' + query.toString() : '') + window.location.hash;
  root.setAttribute('data-shell-leaving', '');
  root.style.setProperty('visibility', 'hidden');
  window.location.replace(address);
})();
