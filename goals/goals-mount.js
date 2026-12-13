// Puts the goals & routines panel (goals-panel.js, #8580) under the web home's 오늘 section on /work/.
// The web home (work.js) owns sign-in, the project picker and the home lists; this module only follows them:
// while #work-home is shown it reads the picked project's goal and routines, a project change or 새로고침 reads again,
// and when the home hides (signed out, no project) the panel empties. Reads and writes go through the page's api() with
// the bearer captured for that read, so a switched account never sees the previous account's rows.
import { mountGoalsPanel } from './goals-panel.js';

export function mountGoalsOnWorkHome({ document, window, auth, ui, errorCopy = () => '' }) {
  const home = document.getElementById('work-home');
  const projects = document.getElementById('work-projects');
  if (!home || !projects || !auth) return null;
  const root = Object.assign(document.createElement('section'), { id: 'goals-panel', className: 'work-panel goals-panel', hidden: true });
  root.setAttribute('aria-label', ui?.t('목표와 루틴') || '목표와 루틴');
  home.after(root);
  let shown = '';
  let token = '';

  const request = (path, options = {}) => auth.api(path, { ...options, cache: 'no-store',
    headers: { ...options.headers, Authorization: `Bearer ${token}` } });
  const panel = mountGoalsPanel({ root, document, request, errorCopy, ui, locale: ui?.locale, onAuthLost: () => hide() });

  function hide() {
    shown = '';
    root.hidden = true;
    panel.clear();
  }

  function follow({ again = false } = {}) {
    const scope = { userId: auth.user()?.id || '', projectId: projects.value || '' };
    const bearer = auth.token() || '';
    if (home.hidden || !scope.userId || !scope.projectId || !bearer) return hide();
    const key = `${scope.userId}\n${scope.projectId}\n${bearer}`;
    if (key === shown && !again) return undefined;
    shown = key;
    token = bearer;
    root.hidden = false;
    return panel.show(scope);
  }

  new window.MutationObserver(() => follow()).observe(home, { attributes: true, attributeFilter: ['hidden'] });
  projects.addEventListener('change', () => follow());
  document.getElementById('work-refresh')?.addEventListener('click', () => follow({ again: true }));
  follow();
  return { root, follow };
}

if (typeof window !== 'undefined' && window.SidekickAuth && !document.getElementById('crws-work') && !document.documentElement.classList.contains('in-app')) {
  mountGoalsOnWorkHome({ document, window, auth: window.SidekickAuth, errorCopy: window.SidekickClientContracts?.errorCopy });
}
