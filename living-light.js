// Public pages and login share /work/'s app sky. An embedded view already has its host's sky.
if (document.documentElement.classList.contains('in-shell') && window.parent !== window) {
  // Only the same-origin /work/ host sets in-shell. Its manual choice can differ from the OS.
  import('/work/sky-backdrop.js').then(({ applyScheme }) => {
    const host = window.parent;
    const sync = () => applyScheme(host.document.documentElement.dataset.scheme);
    function follow() {
      host.addEventListener('crws-scheme', sync);
      sync();
    }
    window.addEventListener('pagehide', () => host.removeEventListener('crws-scheme', sync));
    window.addEventListener('pageshow', follow);
    follow();
  }).catch(() => {}); // The system colour scheme still works if the module is unavailable.
} else if (window.top === window) {
  import('/work/sky-backdrop.js').then(({ mountSky }) => {
    if (document.querySelector('canvas.work-sky')) return;
    document.body.classList.add('site-sky');
    mountSky({ document, window, api: async path => {
      const response = await fetch('https://api.sidekickagent.app' + path, {
        credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return null;
      return response.json();
    } });
  }).catch(() => {}); // A blocked texture or module must never block sign-in.
}
