// The signed-in web as one shell (#8786, stage 1, as the owner approved the mockup 12-12): a left list like the app's
// left project menu and the conversation in the middle. work.js still owns sign-in, the projects, the conversations and
// the open thread; its two pickers (#work-projects, #work-threads) stay the one source of what is chosen. This module
// only follows them:
//   - the site header gives way: the wordmark and the search (SearchField) stand at the top of the list, and the head
//     of the middle is the app's — the title pill (the employee's face, name · role) with ↻ and the right menu;
//   - it draws the list from the pickers' options (projects as the app's menu orders them, then the project's 팀 and
//     작업과 대화 — shell-model.js) and chooses by setting a picker and sending 'change', so every check work.js makes
//     on a choice still runs;
//   - the team rows carry what the app's rows carry: the character (GET /employees/states, the app's one read of every
//     employee's state and chosen look; else the app's roster assignment), the status line (the app's rule, from that
//     state and the conversation's activity_summary / needs_owner in GET /threads) and a dot when it waits for the owner;
//   - names come from the team panel's roster read (GET /workspaces/{project}/employees), told by home-panels.js;
//   - in the conversation, an employee's first card of a run shows the face and name, the rest only their words;
//   - on a narrow window the list is a menu that slides in from the left, the way the app's menu does;
//   - the signed-in pages the app opens over its screen (서비스 연결 · AI 연결 · 내 계정 · 멤버십) open in the middle as views
//     (shell-views.js, stage 2): their rows close the list, the title pill names the open one, and choosing a
//     conversation closes it.
// Faces and sizes are the design system's (docs/design-system) — shell.css.
import { THREAD_EVENT } from './work.js';
import {
  ROSTER_EVENT, THREADS_LABEL, characterImage, charactersFor, conversationSections, employeeLine, leadOf, rosterFrom,
  statesFrom, statesPath, threadLine,
} from './shell-model.js';
import { brand, face, icon, listRow as domRow, moreMenu, sectionGroup as domGroup } from './shell-parts.js';
import { mountSky } from './sky-backdrop.js';
import { VIEWS, mountViews } from './shell-views.js';

const NARROW = '(max-width: 860px)';

// Only unsent text lives here, in memory for the current signed-in project.
export function conversationDrafts() {
  const drafts = new Map();
  let owner, active;
  return {
    select(scope, visible) {
      if (!owner || owner.token !== scope.token || owner.userId !== scope.userId || owner.projectId !== scope.projectId) {
        drafts.clear();
      }
      owner = scope;
      if (!visible) drafts.delete(scope.threadId);
      active = visible && scope.userId && scope.token && scope.projectId && scope.threadId;
      return drafts.get(active) || '';
    },
    write(value) {
      if (!active) return;
      if (!value) drafts.delete(active);
      else drafts.set(active, value);
    },
  };
}

// The React owner registers before the authenticated shell starts. Plain
// site pages continue to mount their own controllers.
const panelHosts = new WeakMap();
export function registerPanels(document, start) {
  panelHosts.set(document, start);
  return () => panelHosts.delete(document);
}

export function mountWorkSky({ document, window, auth }) {
  return mountSky({ document, window, api: (path) => auth.api(path, { cache: 'no-store' }) });
}

export function mountShell({ document, window, auth, ui, sky = mountWorkSky({ document, window, auth }) }) {
  const { listRow, sectionGroup, t } = ui ?? { listRow: domRow, sectionGroup: domGroup, t: (key) => key };
  const main = document.querySelector('main.work-shell');
  const layout = document.getElementById('work-layout');
  const picker = document.querySelector('#work-layout > .work-picker');
  const projects = document.getElementById('work-projects');
  const threads = document.getElementById('work-threads');
  const heading = document.querySelector('.work-heading');
  const messages = document.getElementById('work-messages');
  if (!main || !layout || !picker || !projects || !threads || !heading || !messages || !auth) return null;

  if (ui) panelHosts.get(document)?.(t);

  // Fixed template labels only, before any account or conversation content is mounted.
  if (ui) {
    for (const node of document.querySelectorAll(
      '.site-header .nav a, .work-heading h1, #work-sign-in a, #work-start > p, #work-empty, #work-status, .work-shell footer a'
    )) node.textContent = t(node.textContent);
    for (const node of document.querySelectorAll('.site-header .nav, #work-messages, #work-delegate-turn')) {
      node.setAttribute('aria-label', t(node.getAttribute('aria-label')));
    }
    const logo = document.querySelector('.site-header .brand img');
    if (logo) logo.alt = t(logo.alt);
  }

  const list = Object.assign(document.createElement('nav'), { id: 'work-sidebar', className: 'work-sidebar' });
  list.setAttribute('aria-label', t('목록'));
  // The list is the way to choose; the pickers stay out of the tab order.
  projects.tabIndex = -1;
  threads.tabIndex = -1;
  const search = Object.assign(document.createElement('label'), { className: 'work-sidebar-search' });
  const field = Object.assign(document.createElement('input'), { type: 'search', placeholder: '대화 검색', autocomplete: 'off' });
  field.setAttribute('aria-label', '대화 검색');
  search.append(icon(document, 'search'), field);
  picker.append(brand(document), search, list);
  const noMatch = Object.assign(document.createElement('p'), { hidden: true, textContent: t('일치하는 내용 없음') });
  noMatch.setAttribute('role', 'status');
  noMatch.setAttribute('data-on-sky', '');
  noMatch.className = 'work-sidebar-label';
  list.after(noMatch);
  for (const label of document.querySelectorAll('#work-home > h3, #work-home > ul, #work-home-title')) {
    label.setAttribute('data-on-sky', '');
  }
  // The app's composer asks the same question (Composer: '무슨 일을 맡길까요?').
  const message = document.getElementById('work-message');
  if (message && !message.placeholder) message.placeholder = t('무슨 일을 맡길까요?');
  const delegate = document.getElementById('work-delegate-message');
  if (delegate && !delegate.placeholder) delegate.placeholder = t('팀장에게 맡길 일을 적어 주세요');
  // The send button keeps its words (work.js rewrites them: 보내기 · 보내는 중 · 다시 보내기) for a screen reader;
  // the app's arrow stands over it, beside it in the composer, so a rewrite never drops it.
  const send = document.getElementById('work-send');
  if (send) {
    const arrow = icon(document, 'send');
    arrow.classList.add('work-send-icon');
    send.after(arrow);
  }
  // The list leaves the conversation's column and stands beside everything else on the page.
  main.prepend(picker);

  // The head of the middle: ☰ (narrow) · title pill · ↻ · ⋯. The page's own h1 stays for a screen reader.
  const toggle = Object.assign(document.createElement('button'), { type: 'button', id: 'work-menu', className: 'work-menu-button work-circle' });
  toggle.setAttribute('aria-label', t('목록'));
  toggle.setAttribute('aria-controls', list.id);
  toggle.setAttribute('aria-expanded', 'false');
  toggle.append(icon(document, 'menu'));
  const title = Object.assign(document.createElement('p'), { className: 'work-title-pill' });
  const refresh = document.getElementById('work-refresh');
  refresh?.classList.add('work-circle');
  refresh?.append(icon(document, 'refresh'));
  heading.prepend(toggle, title);
  const more = moreMenu(document, ui ? null : Object.values(VIEWS));
  if (ui) for (const link of more.querySelectorAll('[role="menuitem"]')) link.textContent = t(link.textContent);
  heading.append(more);
  // The static shell uses the right menu for profile links. Astryx has its own profile dialog.
  more.querySelector('[role="menu"]').addEventListener('click', () => more.querySelector('button').click());
  const scrim = Object.assign(document.createElement('button'), { type: 'button', className: 'work-scrim', tabIndex: -1 });
  scrim.setAttribute('aria-label', t('목록 닫기'));
  main.append(scrim);
  main.dataset.shell = '';
  document.body.dataset.shell = '';

  const views = mountViews({ document, window, layout, t, onChange: () => {
    layout.dataset.view = views?.current() ? 'page' : state.openThread !== '' ? 'thread' : 'home';
    draw();
  } });
  const state = { openThread: '', roster: { key: '', employees: [] }, states: { key: '', map: new Map() }, faces: new Map() };
  const narrow = () => window.matchMedia(NARROW).matches;

  function setMenu(open) {
    // Rewrapping a long thread on desktop changes the height above the reader.
    // Follow the bottom only when already there, otherwise keep the same turn.
    const reading = ui && !narrow() && layout.dataset.view === 'thread' && !layout.dataset.detail;
    const atEnd = reading && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    const edge = reading && heading.getBoundingClientRect().bottom;
    const anchor = reading && !atEnd && [...messages.children].find(row => row.getBoundingClientRect().bottom > edge + 32);
    const top = anchor && anchor.getBoundingClientRect().top;
    main.toggleAttribute('data-menu-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (atEnd) window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    else if (anchor) window.scrollBy({ top: anchor.getBoundingClientRect().top - top, behavior: 'instant' });
    if (ui && open) sky.redraw();
    if (open) (list.querySelector('[aria-current="true"]') || list.querySelector('button'))?.focus();
  }

  function closeMenu() {
    if (!narrow()) return;
    setMenu(false);
    toggle.focus();
  }

  function choose(select, value) {
    closeMenu();
    views.close();
    if (select.value === value && (select !== threads || value === state.openThread)) return;
    select.value = value;
    select.dispatchEvent(new window.Event('change'));
  }

  const optionRows = (parent) => [...parent.children].filter((node) => node.tagName === 'OPTION' && node.value)
    .map((node) => ({ id: node.value, title: node.textContent, agent: node.dataset.agent || '',
      needsOwner: node.dataset.needsOwner === 'true', activityKind: node.dataset.activityKind || '', activity: node.dataset.activity || '' }));

  const roster = () => (state.roster.key === rosterKey() ? state.roster.employees : []);
  const states = () => (state.states.key === rosterKey() ? state.states.map : new Map());

  if (ui) ui.roster = roster;

  // A redrawn list has new words on the sky: colour them for the sky behind them now.
  function draw() {
    views.settle();
    views.keepAddress();
    drawList();
    sky.redraw();
  }
  function drawList() {
    picker.hidden = layout.hidden;
    main.toggleAttribute('data-shell-list', !layout.hidden);
    const projectGroups = [{ label: '', rows: optionRows(projects) },
      ...[...projects.querySelectorAll('optgroup')].map((node) => {
        const rows = optionRows(node);
        // 나의 크루즈 needs no heading: the row's own name says it (the app's menu does the same).
        return { rows, label: rows.every((project) => project.id.startsWith('acctsk_')) ? '' : node.label };
      })]
      .filter((entry) => entry.rows.length);
    const sections = projectGroups.map(({ label, rows }) => sectionGroup(document, label, rows.map((project) =>
      listRow(document, { id: project.id, title: project.title, current: project.id === projects.value }, () => choose(projects, project.id)))));
    const staff = roster();
    state.faces = charactersFor(staff, states());
    if (projects.value) {
      const threadRows = optionRows(threads);
      const byId = new Map(threadRows.map((row) => [row.id, row]));
      const lead = leadOf(staff);
      const pick = (row) => () => choose(threads, row.id);
      const sectionsOf = conversationSections(threadRows, staff);
      const team = sectionsOf.find((section) => section.key === 'team');
      const others = sectionsOf.find((section) => section.key === 'threads');
      if (team) {
        sections.push(sectionGroup(document, team.label, team.rows.map((row) => {
          const employee = staff.find((person) => person.id === row.agent);
          const thread = byId.get(row.id);
          const line = employee ? employeeLine(employee, { state: states().get(employee.id)?.state, thread, lead: employee === lead, t })
            : { text: row.detail || '' };
          return listRow(document, { id: row.id, title: row.title, detail: line.text, tone: line.tone, dot: thread?.needsOwner,
            face: characterImage(state.faces.get(row.agent)), current: row.id === state.openThread && !views.current() }, pick(row));
        })));
      }
      // 오늘 (the project's home) leads the work and conversations, so the home is always one row away.
      const home = listRow(document, { id: '', title: t('오늘'), current: state.openThread === '' && !views.current() }, () => choose(threads, ''));
      sections.push(sectionGroup(document, t(THREADS_LABEL), [home, ...(others?.rows || []).map((row) => {
        const line = threadLine(byId.get(row.id), t);
        return listRow(document, { id: row.id, title: row.title, detail: line?.text, tone: line?.tone,
          current: row.id === state.openThread && !views.current() }, pick(row));
      })]));
    }
    if (ui) ui.renderList(list, sections);
    else list.replaceChildren(...sections);
    filterRows();
    drawTitle();
    dressMessages();
  }

  // The head's title pill: the open conversation's employee (face, name · role), else its title; 오늘 on the home.
  function drawTitle() {
    const page = views.current();
    // Browser history and tab previews must never include a message or account name.
    if (ui) {
      const label = t(page ? VIEWS[page].title : '내 일');
      const tab = label + (document.documentElement.lang === 'ko' ? ' · 크루즈' : ' · crws');
      if (document.title !== tab) document.title = tab;
      if (page && views.frame.title !== label) views.frame.title = label;
    }
    if (page) {
      title.replaceChildren(Object.assign(document.createElement('span'), { className: 'work-title-name', textContent: t(VIEWS[page].title) }));
      return;
    }
    const open = optionRows(threads).find((row) => row.id === state.openThread);
    const staff = roster();
    const employee = open?.agent ? staff.find((person) => person.id === open.agent) : null;
    const parts = [];
    if (employee) parts.push(face(document, characterImage(state.faces.get(employee.id)), 28));
    parts.push(Object.assign(document.createElement('span'), { className: 'work-title-name',
      textContent: employee?.name || (state.openThread !== '' ? open?.title || t('대화') : t('오늘')) }));
    if (employee) {
      parts.push(Object.assign(document.createElement('span'), { className: 'work-title-role',
        textContent: `· ${employee === leadOf(staff) ? t('팀장') : employee.role || t('직원')}` }));
    }
    title.replaceChildren(...parts);
  }

  // An employee's run of cards shows the face and name once, on the first (README decision 34), as the app does.
  function dressMessages() {
    const staff = roster();
    let previous = '';
    for (const row of messages.children) {
      const author = row.querySelector(':scope > strong');
      const plain = row.classList.contains('work-message') && !row.dataset.role && !row.dataset.kind && author;
      const name = plain ? author.textContent : '';
      // The turn's tool and result cards stand inside the employee's run; my words or a note end it.
      if (row.dataset.kind === 'result') {
        // Only static labels marked by the result renderer, never payload values.
        for (const node of row.querySelectorAll('.work-brief [data-copy]')) {
          const label = t(node.dataset.copy);
          if (node.textContent !== label) node.textContent = label;
        }
        continue;
      }
      if (row.dataset.kind === 'progress') continue;
      const follow = Boolean(name) && name === previous;
      row.toggleAttribute('data-follow', follow);
      if (follow) author.querySelector('.work-face')?.remove();
      else if (plain && !author.querySelector('.work-face')) {
        const employee = staff.find((person) => person.name === name);
        if (employee) author.prepend(face(document, characterImage(state.faces.get(employee.id)), 24));
      }
      previous = name;
    }
  }

  // The search narrows rows by name; a group with no row left hides its heading too.
  function filterRows() {
    const words = field.value.trim().toLowerCase();
    let found = false;
    for (const section of list.querySelectorAll('section')) {
      let shown = 0;
      for (const item of section.querySelectorAll('li')) {
        const hit = !words || item.textContent.toLowerCase().includes(words);
        item.hidden = !hit;
        shown += hit ? 1 : 0;
      }
      section.hidden = !shown;
      if (shown) found = true;
    }
    noMatch.hidden = !words || found;
    if (!noMatch.hidden) sky.redraw();
  }
  field.addEventListener('input', filterRows);

  function rosterKey() {
    return `${auth.user()?.id || ''}\n${projects.value || ''}\n${auth.token() || ''}`;
  }

  // Every employee's state and chosen look, once per project (the app's office reads the same).
  async function readStates(scope) {
    const key = `${scope.userId}\n${scope.projectId}\n${scope.token}`;
    if (state.states.key === key) return;
    try {
      const body = await auth.api(statesPath(scope), { cache: 'no-store',
        headers: { Authorization: `Bearer ${scope.token}` } });
      if (key !== rosterKey()) return;
      state.states = { key, map: statesFrom(body) };
      draw();
    } catch {
      // Without states the list still names everyone; faces fall back to the roster assignment.
    }
  }

  const drafts = conversationDrafts();
  const choiceHint = document.createElement('p');
  choiceHint.className = 'work-status';
  choiceHint.setAttribute('role', 'status');
  message.form.before(choiceHint);
  message.addEventListener('input', () => {
    choiceHint.textContent = '';
    drafts.write(message.value);
  });
  // The controller marks a submitted turn read-only synchronously.
  message.form.addEventListener('submit', () => window.queueMicrotask(() => {
    if (message.readOnly) drafts.write('');
  }));
  messages.addEventListener('click', event => {
    if (!message.value || !event.target.closest('.crws-choices button, .a2ui-choice button')) return;
    event.preventDefault();
    event.stopPropagation();
    message.focus();
    choiceHint.textContent = t('입력한 내용을 다시 확인해 주세요.');
  }, true);
  document.addEventListener(THREAD_EVENT, ({ detail }) => {
    choiceHint.textContent = '';
    const draft = drafts.select(detail.page.scope(), !!detail.thread);
    if (draft && !message.value && !message.readOnly) {
      message.value = draft;
      message.dispatchEvent(new window.Event('input', { bubbles: true }));
    }
    if (detail.delegating && state.openThread !== null) beginTurn();
    if (state.openThread !== detail.thread?.id) messages.style.removeProperty('min-height');
    state.openThread = detail.delegating ? null : detail.thread?.id || '';
    layout.dataset.view = views.current() ? 'page' : state.openThread !== '' ? 'thread' : 'home';
    draw();
  });
  document.addEventListener(ROSTER_EVENT, ({ detail }) => {
    const { scope, body } = detail || {};
    if (!scope || `${scope.userId}\n${scope.projectId}\n${scope.token}` !== rosterKey()) return;
    state.roster = { key: rosterKey(), employees: rosterFrom(body, scope.projectId) };
    draw();
    readStates(scope);
  });
  // A short reply needs enough space below it for the question to reach the header.
  const composer = document.getElementById('work-composer');
  let followQuestion = false;
  function beginTurn() { followQuestion = true; }
  function stopFollowing() { followQuestion = false; }
  composer.addEventListener('submit', beginTurn);
  window.addEventListener('wheel', stopFollowing, { passive: true });
  window.addEventListener('touchmove', stopFollowing, { passive: true });
  window.addEventListener('keydown', event => {
    if (['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(event.key)) stopFollowing();
  });
  document.addEventListener('work:turn-ready', event => {
    const opened = state.openThread;
    window.requestAnimationFrame(() => {
      if (!followQuestion || !opened || opened !== state.openThread || layout.dataset.view !== 'thread' || layout.dataset.detail) return;
      if (!event.detail?.pending) stopFollowing();
      const question = [...messages.children].findLast(row => row.dataset.role === 'user');
      if (!question) return;
      const gap = parseFloat(window.getComputedStyle(messages).rowGap);
      const top = heading.getBoundingClientRect().bottom + gap;
      const offset = question.getBoundingClientRect().top - messages.getBoundingClientRect().top;
      messages.style.minHeight = 'calc(100dvh + ' + (offset - top - composer.offsetHeight) + 'px)';
      window.scrollBy({ top: question.getBoundingClientRect().top - top, behavior: 'instant' });
    });
  });

  // Only an explicit thread selection focuses the heading. A refresh or
  // return from Studio must leave the reader at their current message.
  document.getElementById('work-thread-title').addEventListener('focus', () => {
    const opened = state.openThread;
    window.requestAnimationFrame(() => {
      if (opened && opened === state.openThread && layout.dataset.view === 'thread' && !layout.dataset.detail) {
        document.getElementById('work-thread').scrollIntoView({ block: 'end', behavior: 'instant' });
      }
    });
  });
  const watch = new window.MutationObserver(draw);
  watch.observe(projects, { childList: true, subtree: true });
  watch.observe(threads, { childList: true, subtree: true });
  watch.observe(layout, { attributes: true, attributeFilter: ['hidden'] });
  new window.MutationObserver(dressMessages).observe(messages, { childList: true });
  toggle.addEventListener('click', () => setMenu(!main.hasAttribute('data-menu-open')));
  scrim.addEventListener('click', () => { setMenu(false); toggle.focus(); });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && main.hasAttribute('data-menu-open')) {
      if (ui && (event.defaultPrevented || layout.hasAttribute('data-detail') || more.contains(event.target))) return;
      setMenu(false);
      toggle.focus();
    }
  });
  layout.dataset.view = 'home';
  draw();
  return { list, toggle, draw, sky, views };
}

if (typeof window !== 'undefined' && !document.getElementById('crws-work') && window.SidekickAuth) {
  const args = { document, window, auth: window.SidekickAuth };
  if (document.documentElement.classList.contains('in-app')) mountWorkSky(args);
  else mountShell(args);
}
