// Registers /sw.js so the site can be installed and opens offline (#8590).
//
// Only on the site's own hosts, and never inside the app: a page opened from the app with ?in_app=1
// (app-mode.js remembers that for the tab) is part of the app, not an installable web app.
// Not in an automated browser either (navigator.webdriver: tests, crawlers): nobody installs there, and a worker left
// registered would answer requests other page tests stub or fail on purpose (merge lane, #8840).
// test_pwa.mjs, the one test that wants the worker, hides webdriver before the page loads.
// The worker URL carries the deployed source sha from /publish-manifest.json, so every deploy installs a
// new worker with its own cache; without a manifest (a local checkout) it is "dev".
(function () {
  'use strict';
  var HOSTS = ['sidekickagent.app', 'www.sidekickagent.app', 'crws.ai', 'www.crws.ai', 'localhost', '127.0.0.1'];
  if (!('serviceWorker' in navigator) || navigator.webdriver || HOSTS.indexOf(window.location.hostname) === -1) return;
  var inApp = false;
  try { inApp = new URLSearchParams(window.location.search).get('in_app') === '1'; } catch (_) { inApp = false; }
  try { inApp = inApp || window.sessionStorage.getItem('sidekick_in_app') === '1'; } catch (_) { /* no storage: the link decides */ }
  if (inApp || document.documentElement.classList.contains('in-app')) return;

  function register(version) {
    navigator.serviceWorker.register('/sw.js?v=' + encodeURIComponent(version), { scope: '/', updateViaCache: 'none' })
      .catch(function () { /* the site works the same without it */ });
  }

  fetch('/publish-manifest.json', { cache: 'no-store' })
    .then(function (response) { return response.ok ? response.json() : null; })
    .then(function (value) {
      var sha = value && typeof value.source_sha === 'string' && /^[0-9a-f]{40}$/.test(value.source_sha) ? value.source_sha : '';
      register(sha ? sha.slice(0, 12) : 'dev');
    })
    .catch(function () { /* offline: the worker already installed keeps serving */ });
})();
