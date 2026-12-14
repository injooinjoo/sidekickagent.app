// Public pages and login share /work/'s app sky. An embedded view already has its host's sky.
if (window.top === window && !document.documentElement.classList.contains('in-shell')) {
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
