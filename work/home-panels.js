// The web home's wide panels beside the conversation page (work.js): the team (team/team-panel.js, #8579) of the picked
// project and the studio (studio/studio-panel.js, #8578) of the open conversation. The goals panel mounts itself
// (goals/goals-mount.js, #8580). work.js owns sign-in, the picker and the open thread; this module only follows them:
//   - the team shows while #work-home is shown (a project is open) and reads again on 새로고침;
//   - the studio follows the THREAD_EVENT work.js sends each time it draws the open conversation, and shows only when
//     that conversation has results. It sends with work.js's own request/scope, so it never reaches another account.
import { THREAD_EVENT } from './work.js';
import { mountTeam } from '../team/team-panel.js';
import { mountStudio } from '../studio/studio-panel.js';
import { threadResults } from '../studio/results.js';
import { APPROVAL, CARDS } from '../studio/contracts.js';

function panel(document, id, title) {
  const section = Object.assign(document.createElement('section'), { id, className: 'work-panel work-wide', hidden: true });
  const heading = Object.assign(document.createElement('h2'), { id: `${id}-title`, textContent: title });
  const host = document.createElement('div');
  section.setAttribute('aria-labelledby', heading.id);
  section.append(heading, host);
  return { section, host };
}

export function mountTeamOnWorkHome({ document, window, auth, errorCopy }) {
  const home = document.getElementById('work-home');
  const projects = document.getElementById('work-projects');
  const layout = document.getElementById('work-layout');
  if (!home || !projects || !layout || !auth) return null;
  const { section, host } = panel(document, 'work-team', '직원');
  layout.append(section);
  const scope = () => ({ token: auth.token() || '', userId: auth.user()?.id || '', projectId: projects.value || '' });
  const current = (captured) => captured.token === (auth.token() || '') && captured.userId === (auth.user()?.id || '') &&
    captured.projectId === (projects.value || '');
  const request = (captured, path, options = {}) => auth.api(path, { ...options, cache: 'no-store',
    headers: { ...options.headers, Authorization: `Bearer ${captured.token}` } });
  let shown = '';
  const hide = () => {
    shown = '';
    section.hidden = true;
    team.show(null);
  };
  const team = mountTeam({ document, host, request, current, errorCopy,
    failed: (error) => { if (error?.status === 401 || error?.status === 423) hide(); } });

  function follow({ again = false } = {}) {
    const captured = scope();
    if (home.hidden || !captured.token || !captured.userId || !captured.projectId) return shown ? hide() : undefined;
    const key = `${captured.userId}\n${captured.projectId}\n${captured.token}`;
    if (key === shown && !again) return undefined;
    shown = key;
    section.hidden = false;
    return team.show(captured);
  }

  new window.MutationObserver(() => follow()).observe(home, { attributes: true, attributeFilter: ['hidden'] });
  document.getElementById('work-refresh')?.addEventListener('click', () => follow({ again: true }));
  follow();
  return { section, follow };
}

export function mountStudioOnWorkThread({ document, window, errorCopy }) {
  const thread = document.getElementById('work-thread');
  const createRenderer = window.SidekickA2ui?.createRenderer;
  if (!thread || !createRenderer) return null;
  const renderer = createRenderer({ cards: CARDS, approval: APPROVAL });
  const { section, host } = panel(document, 'work-studio', '결과물');
  thread.after(section);
  let studio = null;
  let page = null;

  document.addEventListener(THREAD_EVENT, ({ detail }) => {
    if (detail.page !== page) {
      page = detail.page;
      studio = mountStudio({ document, window, host, renderer, renderFile: page.renderFile, request: page.request,
        scope: page.scope, current: page.current, failed: page.failed, errorCopy, onSent: page.reread });
    }
    const shown = detail.thread && threadResults(detail.thread.messages).length > 0 ? detail.thread : null;
    try {
      studio.show(shown);
      section.hidden = !shown;
    } catch {
      studio.show(null);
      section.hidden = true;
    }
  });
  return { section };
}

if (typeof window !== 'undefined' && window.SidekickAuth && !document.documentElement.classList.contains('in-app')) {
  const errorCopy = window.SidekickClientContracts?.errorCopy || ((_error, fallback) => fallback);
  mountStudioOnWorkThread({ document, window, errorCopy });
  mountTeamOnWorkHome({ document, window, auth: window.SidekickAuth, errorCopy });
}
