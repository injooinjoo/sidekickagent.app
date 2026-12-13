// The web home's wide panels beside the conversation page (work.js): the team (team/team-panel.js, #8579) of the picked
// project and the studio (studio/studio-panel.js, #8578) of the open conversation. The goals panel mounts itself
// (goals/goals-mount.js, #8580). work.js owns sign-in, the picker and the open thread; this module only follows them:
//   - the team shows while #work-home is shown (a project is open) and reads again on 새로고침;
//   - the team's roster read is told to the shell's list (ROSTER_EVENT), which names the employees' conversations by it;
//   - the studio follows the THREAD_EVENT work.js sends each time it draws the open conversation, and shows only when
//     that conversation has results. It sends with work.js's own request/scope, so it never reaches another account.
// It also adds the web starts (project-start.js, #8534) to the '처음 시작하기' block work.js shows to an account with no
// project: the same POST /projects/start as /use/<slug>/, landing on this page with the new project chosen.
import { THREAD_EVENT } from './work.js';
import { mountTeam } from '../team/team-panel.js';
import { rosterPath } from '../team/team-model.js';
import { ROSTER_EVENT } from './shell-model.js';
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

export function mountTeamOnWorkHome({ document, window, auth, ui, errorCopy }) {
  const home = document.getElementById('work-home');
  const projects = document.getElementById('work-projects');
  const layout = document.getElementById('work-layout');
  if (!home || !projects || !layout || !auth) return null;
  const { section, host } = panel(document, 'work-team', ui?.t('직원') || '직원');
  layout.append(section);
  const scope = () => ({ token: auth.token() || '', userId: auth.user()?.id || '', projectId: projects.value || '' });
  const current = (captured) => captured.token === (auth.token() || '') && captured.userId === (auth.user()?.id || '') &&
    captured.projectId === (projects.value || '');
  // The roster the team reads is also the names in the shell's list (shell.js): one read, told to it with its scope.
  const request = async (captured, path, options = {}) => {
    const body = await auth.api(path, { ...options, cache: 'no-store',
      headers: { ...options.headers, Authorization: `Bearer ${captured.token}` } });
    if (path === rosterPath(captured)) document.dispatchEvent(new window.CustomEvent(ROSTER_EVENT, { detail: { scope: captured, body } }));
    return body;
  };
  let shown = '';
  const hide = () => {
    shown = '';
    section.hidden = true;
    team.show(null);
  };
  const team = mountTeam({ document, host, ui, request, current, errorCopy,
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

export function mountStudioOnWorkThread({ document, window, ui, errorCopy }) {
  const thread = document.getElementById('work-thread');
  const createRenderer = window.SidekickA2ui?.createRenderer;
  if (!thread || !createRenderer) return null;
  const renderer = createRenderer({ cards: CARDS, approval: APPROVAL });
  const { section, host } = panel(document, 'work-studio', ui?.t('결과물') || '결과물');
  thread.after(section);
  let studio = null;
  if (ui) section.addEventListener('crws-open-result', ({ detail }) => {
    if (section.hidden || !studio?.openReference(detail)) return;
    section.tabIndex = -1;
    section.focus({ preventScroll: true });
    // Otherwise WebKit focuses the section before its result button on the next click.
    section.removeAttribute('tabindex');
  });
  let page = null;

  document.addEventListener(THREAD_EVENT, ({ detail }) => {
    if (detail.page !== page) {
      page = detail.page;
      studio = mountStudio({ document, window, host, ui, renderer, renderFile: page.renderFile, request: page.request,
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

// One button per web start beside '나의 크루즈와 시작하기'. While one start is out every button waits; a failure says one
// line and frees them. A session that ended signs out and shows sign-in the way work.js does.
export function mountProjectStarts({ document, window, auth, projectStart }) {
  const actions = document.querySelector('#work-start .work-start-actions');
  const status = document.getElementById('work-start-status');
  if (!actions || !status || !auth || !projectStart) return null;
  const buttons = Object.keys(projectStart.WEB_STARTS).filter((slug) => projectStart.WEB_START_LABELS[slug]).map((slug) => {
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'work-button work-secondary',
      textContent: projectStart.WEB_START_LABELS[slug] });
    button.dataset.projectStart = slug;
    actions.append(button);
    return button;
  });
  const start = projectStart.projectStarter({
    api: auth.api,
    go: (url) => window.location.assign(url),
    onState: (state, error) => {
      const busy = state === 'pending';
      buttons.forEach((button) => {
        button.disabled = busy;
        button.textContent = busy ? projectStart.START_PENDING : projectStart.WEB_START_LABELS[button.dataset.projectStart];
      });
      if (busy) { status.textContent = ''; return; }
      if (error?.status === 401 || error?.status === 423) {
        auth.signOut({ server: false, silent: true });
        document.getElementById('work-start').hidden = true;
        document.getElementById('work-sign-in').hidden = false;
        status.textContent = '';
        document.getElementById('work-status').textContent = error.status === 423 ? auth.DELETION_PENDING_COPY : auth.EXPIRED_COPY;
        return;
      }
      status.textContent = projectStart.startFailureCopy(error);
    },
  });
  buttons.forEach((button) => button.addEventListener('click', () => start(projectStart.WEB_STARTS[button.dataset.projectStart])));
  return { buttons };
}

if (typeof window !== 'undefined' && window.SidekickAuth && !document.getElementById('crws-work') && !document.documentElement.classList.contains('in-app')) {
  const errorCopy = window.SidekickClientContracts?.errorCopy || ((_error, fallback) => fallback);
  mountStudioOnWorkThread({ document, window, errorCopy });
  mountTeamOnWorkHome({ document, window, auth: window.SidekickAuth, errorCopy });
  mountProjectStarts({ document, window, auth: window.SidekickAuth, projectStart: window.SidekickProjectStart });
}
