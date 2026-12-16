(function () {
  'use strict';
  // The signed-in web is one shell (/work/, #8786): the pages it opens in its middle (서비스 연결 · AI 연결 · 내 계정 ·
  // 멤버십) are views of it, the way the app opens them over its own screen. This file is each such page's side of that,
  // right after the frame guard (and /app-mode.js where the page has it) in <head>:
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
  //   - 멤버십's payment step runs in the top window: Toss's card window cannot open inside a frame on a phone (its
  //     windowTarget 'iframe' is PC-only, and 'self' would move only the frame, away from the card apps), and on a wide
  //     screen it would be squeezed into the middle. So in the shell a plan's or an item's button takes the whole window
  //     to the page on its own (/membership/, the plan still chosen), once, where the same button opens the same window
  //     as before; Toss comes back to /membership/?..., which leads into the shell's 멤버십 view to finish there.
  var VIEWS = { '/connections/': 'connections', '/ai/': 'ai', '/account/': 'account', '/membership/': 'membership' };
  var SESSION_KEY = 'sidekick_web_session';
  // One visit of a view's page on its own, asked for by the shell's own view (the payment step); used once.
  var STANDALONE_KEY = 'sidekick_shell_standalone';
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
    var detail = {};
    window.frameElement.dispatchEvent(new CustomEvent('crws-view-ready', { detail: detail, bubbles: true }));
    if (typeof detail.render === 'function') window.crwsRender = detail.render;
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
    if (view === 'membership') {
      // The profile dialog has no work-view renderer. Translate the full plan cards here.
      if (window.frameElement.closest('.crws-profile')) localizePage(window.parent.document.documentElement.lang);
      // Before the page's own handlers (capture): the payment step goes to the top window, as above.
      document.addEventListener('click', function (event) {
        var button = event.target && event.target.closest ? event.target.closest('[data-buy], [data-buy-item]') : null;
        if (!button || button.disabled) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        var card = button.closest('[data-plan]');
        var plan = card && /^[a-z]+$/.test(card.getAttribute('data-plan') || '') ? card.getAttribute('data-plan') : '';
        try { window.sessionStorage.setItem(STANDALONE_KEY, window.location.pathname); } catch (_) { /* the shell again */ }
        window.top.location.assign(window.location.pathname + (plan ? '?plan=' + plan : ''));
      }, true);
    }
    return;
  }

  if (window.top !== window.self || root.classList.contains('in-app')) return;
  var asked = '';
  try { asked = new URLSearchParams(window.location.search).get('in_app') || ''; } catch (_) { asked = ''; }
  if (asked === '1') return;
  // Signed-out bookmarks and top-level visits from a shell whose frame was denied.
  // Only change presentation, keeping authentication and provider parameters intact.
  function localizeStandalone() {
    // Use the same preference as /work/. Do not send language or provider data between tabs.
    var language;
    var preferences = navigator.languages?.length ? navigator.languages : [navigator.language || 'ko'];
    var korean = [...preferences, navigator.language, Intl.DateTimeFormat().resolvedOptions().locale].some(tag => /^ko\b|[-_]KR\b/i.test(tag));
    try {
      language = window.localStorage.getItem('crws.language');
      if (korean && language === 'en' && window.localStorage.getItem('crws.language.explicit') !== 'en') language = 'ko';
    } catch (_) {}
    if (!['en', 'ja', 'ko'].includes(language)) language = korean ? 'ko' : preferences[0].split('-')[0];
    localizePage(language);
  }

  function localizePage(language) {
    if (language === 'en' || language === 'ja') {
      document.addEventListener('DOMContentLoaded', function () {
        const module = view === 'membership' ? import('/membership/copy.js') : import('/shell-copy.js');
        module.then(function (copy) {
          copy.translateStandalone(document, window.location.pathname, language);
        }).catch(function () { /* The original Korean controls remain usable offline. */ });
      }, { once: true });
    }
  }

  var direct = new URL(window.location.href);
  if (view !== 'membership' && direct.searchParams.get('crws_page') === '1') {
    direct.searchParams.delete('crws_page');
    localizeStandalone();
    window.history.replaceState(window.history.state, '', direct.pathname + direct.search + direct.hash);
    return;
  }
  var standalone = '';
  try {
    standalone = window.sessionStorage.getItem(STANDALONE_KEY) || '';
    window.sessionStorage.removeItem(STANDALONE_KEY);
  } catch (_) { standalone = ''; }
  if (standalone === window.location.pathname) return;
  var signedIn = false;
  try {
    var session = JSON.parse(window.localStorage.getItem(SESSION_KEY) || 'null');
    var expires = session && Number(session.expires_at);
    // The server writes seconds; a value in milliseconds is read as such.
    if (expires && expires < 1e12) expires *= 1000;
    signedIn = Boolean(session && session.token && expires && expires > Date.now());
  } catch (_) { signedIn = false; }
  if (!signedIn) {
    localizeStandalone();
    return;
  }

  var query = new URLSearchParams(window.location.search);
  query.delete('view');
  var address = '/work/?view=' + view + (query.toString() ? '&' + query.toString() : '') + window.location.hash;
  root.setAttribute('data-shell-leaving', '');
  root.style.setProperty('visibility', 'hidden');
  window.location.replace(address);
})();
