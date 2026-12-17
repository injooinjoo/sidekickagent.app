import {
  THREAD_PAGE_SIZE, accountSidekickStart, hasConfirmedTurn, listsForProject, pickerGroups, projectsForAccount, reconcileThread, turnBody,
  resumeThreadId, sidekickFromLaunch, turnWasAccepted,
} from './thread-model.js';
import { attachmentView, threadAttachmentRows } from './attachments.js';
import { turnActivity, progressView } from './delegate.js';
import { threadRefresh } from './thread-refresh.js';
import { homeLists, startOfToday } from './home-lists.js';
import { UNSUPPORTED_COPY, messageView } from './message-view.js';
import { messageCards } from './message-cards.js';
import { decisionPanel } from './approval-decision.js';
import { callFoldPlan, callFoldRow } from './call-fold.js';

const READ_TIMEOUT = 15_000;
// The home lists are read on open, on 새로고침, and when the tab comes back a minute or more after the last read.
const HOME_STALE_AFTER = 60_000;
const HOME_EMPTY = { waiting: '확인할 일이 없어요.', running: '진행 중인 일이 없어요.', finished: '오늘 끝난 일이 없어요.' };
const MISSING_THREAD = '대화를 찾을 수 없어요.';
const TURN_TIMEOUT = 240_000;
const DECISION_TIMEOUT = 60_000;
const START_TIMEOUT = 60_000;
// Panels beside the page (home-panels.js) follow the open conversation through this event on the document.
export const THREAD_EVENT = 'work:thread';

export function mountWorkPage({ auth, document, window, mergeVersionedMessageFields, canonicalMessageSequence, errorCopy, ui }) {
  // Keep old bookmarks usable, but remove their project hint before authentication or any reads.
  const entry = new URL(window.location.href);
  let requested = window.SidekickProjectStart?.takeProject?.() || entry.searchParams.get('project');
  if (entry.searchParams.has('project')) {
    entry.searchParams.delete('project');
    window.history.replaceState(window.history.state, '', entry.pathname + entry.search + entry.hash);
  }
  const $ = (name) => document.getElementById(`work-${name}`);
  const nodes = {
    status: $('status'), refresh: $('refresh'), signIn: $('sign-in'), layout: $('layout'),
    projects: $('projects'), threads: $('threads'), detail: $('thread'), heading: $('thread-title'),
    messages: $('messages'), empty: $('empty'), approval: $('approval'), form: $('composer'),
    draft: $('message'), send: $('send'), home: $('home'), homeRetry: $('home-retry'),
    lists: { waiting: $('list-waiting'), running: $('list-running'), finished: $('list-finished') },
    start: $('start'), startButton: $('start-sidekick'),
  };
  const state = { generation: 0, read: 0, userId: '', projectId: '', threadId: '', projects: [], threads: [],
    thread: null, etag: null, pending: null, booted: false,
    homeRead: 0, homeReadAt: 0, homeThreads: new Set() };
  let delegated = null;
  function leaveDelegate() {
    if (!delegated) return;
    delegated.turn.stop();
    delegated = null;
    nodes.home.hidden = false;
  }

  let cardGeneration = 0;
  let sendingCard = false;
  const answered = new Set();
  let cardDrafts = new Map();
  const requests = new Set();
  let reading = 0;
  const refresh = threadRefresh({ window, document,
    poll: (captured, signal, publish) => sendingCard || state.pending?.sending || reading || !current(captured)
      ? undefined : readThread({ signal, publish }),
    receive: receiveThreadRefresh,
  });
  const notice = (text) => { nodes.status.textContent = text; };
  const inApp = () => document.documentElement.classList.contains('in-app');
  const attachments = attachmentView({ document, window, scope, current, errorCopy, failed,
    networkCopy: auth.NETWORK_COPY, deletionCopy: auth.DELETION_PENDING_COPY,
    sign: (captured, id, download) =>
      request(captured, `/attachments/${encodeURIComponent(id)}/preview${download ? '?download=1' : ''}`,
        { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' }),
  });
  // 승인 · 수정 요청 · 거절 for the open conversation's confirmation request (#8536). It replaces the app-only line.
  const decision = decisionPanel({ document, window, errorCopy, inApp, scope, current, failed,
    send: (captured, { path, init }) => request(captured, path, init, DECISION_TIMEOUT),
    settled: () => {
      if (state.threadId) readThread();
      if (state.projectId) readProject();
    },
  });
  decision.element.id = 'work-decision';
  nodes.approval.replaceWith(decision.element);
  // What a panel needs to read, send and draw files for the open conversation the way this page does.
  const page = Object.freeze({ scope, current, request, renderFile: (file) => attachments.render(file),
    failed: (error) => failed(error, '요청을 확인하지 못했어요.'), reread: () => readThread() });

  function scope() {
    return { generation: state.generation, token: auth.token(), userId: state.userId,
      projectId: state.projectId, threadId: state.threadId };
  }

  function current(captured) {
    return captured.generation === state.generation && captured.token === auth.token() &&
      captured.userId === auth.user()?.id && captured.projectId === state.projectId && captured.threadId === state.threadId;
  }

  const followUp = turnActivity(window, document,
    (job, path, { signal }) => request(job.scope, path, {}, READ_TIMEOUT, signal),
    (job, change) => {
      if (!current(job.scope) || state.pending !== job.record || !job.record.sending) return;
      const body = change.payload;
      if (change.kind === 'snapshot' && body?.client_message_id !== job.record.id) return;
      const draft = change.kind === 'snapshot' ? progressView(body.flow).draft : '';
      job.preview.textContent = draft;
      job.preview.hidden = !draft;
    });

  function invalidate() {
    followUp.stop();
    leaveDelegate();
    state.generation += 1;
    sendingCard = false;
    answered.clear();
    cardDrafts.clear();
    refresh.stop();
    requests.forEach((controller) => controller.abort());
    requests.clear();
  }

  async function request(captured, path, options = {}, timeout = READ_TIMEOUT, signal) {
    const controller = new window.AbortController();
    requests.add(controller);
    const cancel = () => controller.abort();
    if (signal?.aborted) cancel();
    else signal?.addEventListener('abort', cancel, { once: true });
    const timer = window.setTimeout(() => controller.abort(), timeout);
    try {
      return await auth.api(path, { ...options, signal: controller.signal, cache: 'no-store',
        headers: { ...options.headers, Authorization: `Bearer ${captured.token}` } });
    } finally {
      window.clearTimeout(timer);
      requests.delete(controller);
      signal?.removeEventListener('abort', cancel);
    }
  }

  function query(captured, extra = {}) {
    return new URLSearchParams({ user_id: captured.userId, workspace_id: captured.projectId, ...extra });
  }

  // groups: [{ label, rows }] from pickerGroups; a group without a label adds its options directly.
  function pickedOptions(select, rows, placeholder, groups = [{ label: '', rows }]) {
    const option = (id, label) => Object.assign(document.createElement('option'), { value: id, textContent: label });
    // A DM keeps its employee, and every conversation its state now, on the option for the shell's list (shell.js).
    const options = (list) => list.map((row) => { const node = option(row.id, row.title || '대화');
      for (const key of ['agent', 'activityKind', 'activity']) if (row[key]) node.dataset[key] = row[key];
      if (row.needsOwner) node.dataset.needsOwner = 'true'; return node; });
    select.replaceChildren(option('', placeholder), ...groups.flatMap(({ label, rows: list }) => {
      if (!label) return options(list);
      const group = Object.assign(document.createElement('optgroup'), { label });
      group.append(...options(list));
      return [group];
    }));
    select.disabled = rows.length === 0 && (select !== nodes.threads || (!delegated && !state.threadId));
  }

  function needsApproval() {
    return state.thread?.needs_owner_reason === 'approval';
  }

  function updateComposer() {
    nodes.form.hidden = !state.thread || needsApproval();
    nodes.draft.readOnly = Boolean(state.pending);
    nodes.send.disabled = sendingCard || nodes.form.hidden || Boolean(state.pending?.sending) || !nodes.draft.value.trim();
    const label = state.pending?.sending ? '보내는 중' : state.pending ? '다시 보내기' : '보내기';
    nodes.send.textContent = ui ? ui.t(label) : label;
    nodes.refresh.disabled = sendingCard || Boolean(state.pending?.sending);
  }

  // Keep card submissions separate from the composer's text, retry id and draft.
  function cardContext() {
    const captured = scope();
    const thread = state.thread;
    const generation = ++cardGeneration;
    // Only carry inputs across consecutive snapshots of the same stored card.
    const previous = cardDrafts;
    cardDrafts = new Map();
    const active = value => generation === cardGeneration && current(value);
    return {
      scope: captured, current: active, request, getThread: () => thread,
      busy: id => Boolean(state.pending) || answered.has(id),
      draft(id, message) {
        const signature = JSON.stringify([message.id, message.a2ui]);
        const old = previous.get(id);
        const values = old?.signature === signature ? old.values : new Map();
        if (!answered.has(id)) cardDrafts.set(id, { signature, values });
        return values;
      },
      async press(id, action, component) {
        if (!active(captured) || sendingCard || answered.has(id)) return 'ignored';
        sendingCard = true;
        updateComposer();
        try {
          const outcome = await action.press(component);
          if (!current(captured)) return 'ignored';
          if (outcome === 'sent' || outcome === 'expired') {
            answered.add(id);
            cardDrafts.delete(id);
            await readThread({ sent: outcome === 'sent' });
          }
          return outcome;
        } catch (error) {
          if (current(captured) && (error?.status === 401 || error?.status === 423)) {
            failed(error, '요청을 확인하지 못했어요.');
            return 'ignored';
          }
          throw error;
        } finally {
          if (current(captured)) {
            sendingCard = false;
            updateComposer();
          }
        }
      },
    };
  }

  function drawThread() {
    if (state.thread) leaveDelegate();
    attachments.close();
    nodes.detail.hidden = !state.thread && !delegated;
    nodes.heading.textContent = state.thread?.title || (delegated ? '대화' : '');
    const messages = state.thread?.messages || [];
    const filesByMessage = threadAttachmentRows(messages, scope());
    const rows = [];
    const sources = ui?.sources(state.thread, page);
    const captured = scope();
    // Only legacy choices use the composer. A structured action must never become a text turn.
    const onReply = (message, label) => {
      if (message.a2ui?.version !== 'v0.9' || !current(captured) || !state.thread?.messages.includes(message) ||
          sendingCard || nodes.form.hidden || state.pending || nodes.draft.value) return;
      nodes.draft.value = label;
      nodes.form.requestSubmit();
    };
    const calls = callFoldPlan(messages);
    if (sources) sources.actions = cardContext();
    for (const message of messages) {
      const call = calls.get(message);
      if (call) {
        if (call.fold) rows.push(callFoldRow(document, call.fold));
        continue;
      }
      const view = messageView(message);
      const files = filesByMessage.get(message);
      const reply = label => onReply(message, label);
      const cards = ui?.surface(message, sources, reply) ?? messageCards({ document, window, inlineSegments: ui?.inlineSegments, onReply: reply })(message);
      if (!view.text && !view.unsupported && !files?.length && !cards.drawn) continue;
      const row = document.createElement('li');
      row.className = 'work-message';
      // Only the known roles control layout. Never insert message HTML. The web renderer checks each link.
      if (message.s === 'user') row.dataset.role = 'user';
      if (['result', 'system', 'progress'].includes(message.s)) row.dataset.kind = message.s;
      const author = document.createElement('strong');
      author.textContent = view.author;
      row.append(author);
      if (view.text) {
        const content = ui ? ui.message(view.text, message.s) : document.createElement('p');
        if (!ui) content.textContent = view.text;
        row.append(content);
      }
      row.append(...cards.nodes);
      if (view.unsupported && !cards.drawn) {
        const note = document.createElement('small');
        note.className = 'work-unsupported';
        note.textContent = `${UNSUPPORTED_COPY} ${view.unsupported}`;
        row.append(note);
      }
      if (files?.length) {
        const list = document.createElement('ul');
        list.className = 'work-files';
        list.setAttribute('aria-label', '결과 첨부 파일');
        list.append(...files.map(attachments.render));
        row.append(list);
      }
      rows.push(row);
    }
    nodes.messages.replaceChildren(...rows);
    ui?.commitMessages();
    nodes.empty.hidden = Boolean(delegated) || rows.length !== 0;
    decision.show(state.thread);
    updateComposer();
    document.dispatchEvent(new window.CustomEvent(THREAD_EVENT, { detail: { thread: state.thread, page, delegating: Boolean(delegated) } }));
  }

  function clearTurn() {
    state.pending = null;
    nodes.draft.value = '';
  }

  function eraseThread() {
    state.threadId = '';
    state.thread = null;
    state.etag = null;
    clearTurn();
    decision.reset();
    drawThread();
  }

  function eraseAccount() {
    invalidate();
    state.userId = '';
    state.projectId = '';
    state.projects = [];
    state.threads = [];
    eraseThread();
    drawHome(null);
    pickedOptions(nodes.projects, [], '프로젝트 선택');
    pickedOptions(nodes.threads, [], '대화 선택');
    nodes.layout.hidden = true;
    nodes.signIn.hidden = true;
    nodes.start.hidden = true;
  }

  function failed(error, fallback) {
    if (error?.status === 401 || error?.status === 423) {
      auth.signOut({ server: false, silent: true });
      eraseAccount();
      nodes.signIn.hidden = false;
      nodes.refresh.hidden = true;
    }
    notice(errorCopy(error, fallback));
  }

  // Only a verified detail read can establish a resume target. Never persist messages or credentials.
  function rememberThread(threadId) {
    const { crwsThread, ...rest } = window.history.state || {};
    if (threadId) rest.crwsThread = { userId: state.userId, projectId: state.projectId, threadId };
    window.history.replaceState(rest, '');
  }

  function applyThreadSnapshot(captured, payload, background = false) {
    const next = reconcileThread(state.thread, payload, captured, mergeVersionedMessageFields, canonicalMessageSequence);
    // A repeated poll must not replace DOM nodes and close an attachment already open.
    const changed = !background || JSON.stringify(state.thread) !== JSON.stringify(next);
    // Keep the message identities captured by the current card handlers on an unchanged poll.
    if (!state.thread) rememberThread(next.id);
    if (changed) state.thread = next;
    const confirmed = state.pending && !state.pending.sending && hasConfirmedTurn(next, state.pending.id);
    if (confirmed) clearTurn();
    if (changed) drawThread();
    else if (confirmed) updateComposer();
    return confirmed;
  }

  function clearDeniedThread() {
    invalidate();
    rememberThread('');
    state.threadId = '';
    nodes.threads.value = '';
    state.thread = null;
    state.etag = null;
    clearTurn();
    drawThread();
  }

  function receiveThreadRefresh(captured, update) {
    if (!current(captured) || !state.thread) return;
    if (update?.kind === 'denied' && [401, 403, 404, 423].includes(update.status)) {
      clearDeniedThread();
      threadFailed({ status: update.status }, '대화를 확인하지 못했어요.');
    } else if (update?.kind === 'snapshot') {
      try {
        const confirmed = applyThreadSnapshot(captured, update.payload, true);
        if (confirmed) notice('메시지를 보냈어요.');
      } catch { /* Keep the verified thread if a peer payload has a different scope or shape. */ }
    }
  }

  async function readThread({ focus = false, alignTurn = false, sent = false, signal, publish } = {}) {
    const captured = scope();
    const read = ++state.read;
    const background = Boolean(signal);
    if (!background) {
      reading += 1;
      notice('대화를 불러오고 있어요.');
    }
    const validator = background ? state.etag : null;
    let etag = null;
    try {
      const options = {
        ...(validator ? { headers: { 'If-None-Match': validator } } : {}),
        onResponseHeaders: (headers) => { etag = headers.get('etag'); },
      };
      const get = (path, init) => request(captured, path, init, READ_TIMEOUT, signal);
      const payload = ui
        ? await ui.readThread({ ...captured, workspaceId: captured.projectId }, get, options)
        : await get(`/threads/${encodeURIComponent(captured.threadId)}?${query(captured)}`, options);
      if (!current(captured) || signal?.aborted) return;
      const confirmed = applyThreadSnapshot(captured, payload, background);
      if (read === state.read) state.etag = etag;
      if (background) {
        publish({ kind: 'snapshot', payload: { ...state.thread, revision: state.thread.thread_revision } });
        if (!etag && read === state.read) refresh.stop();
        if (confirmed && read === state.read) notice('메시지를 보냈어요.');
        return;
      }
      if (read !== state.read) return;
      // The backend is rolled out before the site. Older servers still support manual reads.
      if (state.etag) refresh.follow(captured, { ...state.thread, revision: state.thread.thread_revision });
      else refresh.stop();
      notice(sent || confirmed ? '메시지를 보냈어요.' : '');
      if (focus) nodes.heading.focus();
      if (alignTurn) document.dispatchEvent(new window.CustomEvent('work:turn-ready'));
    } catch (error) {
      if (!current(captured) || read !== state.read || signal?.aborted) return;
      if (validator && error?.status === 304) return;
      const localDenial = error?.message === 'invalid_thread_scope';
      const denied = [401, 403, 404, 423].includes(error?.status);
      if (denied || localDenial) {
        if (denied) publish?.({ kind: 'denied', status: error.status });
        clearDeniedThread();
      }
      if (!background || denied || localDenial) {
        threadFailed(localDenial ? { status: 404 } : error, sent ? '메시지는 보냈어요. 새로고침해서 대화를 다시 확인해 주세요.' : '대화를 확인하지 못했어요.');
      }
    } finally {
      if (!background) reading -= 1;
    }
  }

  function drawHome(lists) {
    nodes.home.hidden = Boolean(delegated) || !lists;
    nodes.homeRetry.hidden = true;
    state.homeThreads = new Set();
    for (const [name, list] of Object.entries(nodes.lists)) {
      const rows = (lists?.[name] || []).map((item) => {
        const row = document.createElement('li');
        const label = item.stopped ? `${item.title} · ${ui ? ui.t('멈췄어요') : '멈췄어요'}` : item.title;
        if (item.threadId) {
          state.homeThreads.add(item.threadId);
          const open = Object.assign(document.createElement('button'),
            { type: 'button', className: 'work-home-item', textContent: label });
          open.addEventListener('click', () => {
            nodes.threads.value = state.threads.some((thread) => thread.id === item.threadId) ? item.threadId : '';
            selectThread(item.threadId);
          });
          row.append(open);
        } else {
          row.textContent = `${label} · 열 수 있는 대화가 없어요`;
        }
        return row;
      });
      list.replaceChildren(...(rows.length ? rows : [Object.assign(document.createElement('li'),
        { className: 'work-home-empty', textContent: HOME_EMPTY[name] })]));
    }
  }

  // One read of the project's first conversation page and its activity since local midnight, nothing repeating.
  async function readProject({ sidebarOnly = false } = {}) {
    const captured = scope();
    const read = ++state.homeRead;
    const fresh = () => current(captured) && read === state.homeRead;
    if (!sidebarOnly && !state.threadId) notice('오늘 할 일을 불러오고 있어요.');
    try {
      const threads = await request(captured, `/threads?${query(captured, { limit: String(THREAD_PAGE_SIZE), sidebar: 'true' })}`);
      if (!fresh()) return;
      state.threads = listsForProject(threads, captured);
      pickedOptions(nodes.threads, state.threads, '대화 선택');
      if (state.threadId) nodes.threads.value = state.threadId;
      if (sidebarOnly) return;
      const since = startOfToday(new window.Date());
      const activity = await request(captured, `/project-activity?${query(captured, { since })}`);
      if (!fresh()) return;
      drawHome(homeLists(activity, state.threads, captured.projectId));
      state.homeReadAt = window.Date.now();
      if (!state.threadId) notice('');
    } catch (error) {
      if (!fresh()) return;
      if (sidebarOnly && ![401, 403, 423].includes(error?.status)) return;
      drawHome(null);
      failed(error, '오늘 할 일을 불러오지 못했어요.');
      nodes.homeRetry.hidden = nodes.layout.hidden;
    }
  }

  function threadFailed(error, fallback) {
    if (error?.status === 403 || error?.status === 404) notice(MISSING_THREAD);
    else failed(error, fallback);
  }

  async function selectProject(id, saved) {
    invalidate();
    eraseThread();
    state.projectId = state.projects.find((project) => project.id === id)?.id || '';
    state.threads = [];
    state.homeReadAt = 0;
    drawHome(null);
    pickedOptions(nodes.threads, [], '대화 선택');
    // This history entry survives reload. Copying the URL carries no project or account id.
    state.threadId = resumeThreadId(saved, state.userId, state.projectId);
    const entry = { ...window.history.state, crwsProject: state.projectId };
    if (!state.threadId) delete entry.crwsThread;
    window.history.replaceState(entry, '', window.location.pathname);
    if (state.threadId) {
      // Start with the selected detail, even if it is outside the first page.
      const target = scope();
      await readThread({ alignTurn: true });
      if (!current(target)) {
        if (!state.threadId && state.projectId === id && state.userId === target.userId && !state.homeReadAt) await readProject();
        return;
      }
    }
    if (state.projectId) await readProject();
    else notice('');
  }

  async function selectThread(id) {
    invalidate();
    eraseThread();
    state.threadId = state.threads.some((thread) => thread.id === id) || state.homeThreads.has(id) ? id : '';
    rememberThread('');
    if (state.threadId) await readThread({ focus: true });
    else notice('');
  }

  async function boot() {
    state.booted = true;
    eraseAccount();
    const token = auth.token();
    nodes.refresh.hidden = !token;
    if (!token) {
      if (window.history.state?.crwsProject) {
        const { crwsProject, crwsThread, ...rest } = window.history.state;
        window.history.replaceState(rest, '');
      }
      nodes.signIn.hidden = false;
      notice('');
      return;
    }
    notice('프로젝트를 불러오고 있어요.');
    const generation = state.generation;
    try {
      const user = auth.user() || await auth.whoami();
      if (token !== auth.token() || generation !== state.generation) return;
      if (!user?.id || user.id !== auth.user()?.id) throw new Error('unverified_account');
      state.userId = user.id;
      const captured = scope();
      const payload = await request(captured, '/workspaces/ai-engine-targets');
      if (!current(captured)) return;
      state.projects = projectsForAccount(payload);
      if (!state.projects.length) {
        nodes.start.hidden = false;
        notice('이 계정에 기존 프로젝트가 없어요.');
        return;
      }
      await openProjects();
    } catch (error) {
      if (token === auth.token() && generation === state.generation) failed(error, '프로젝트를 불러오지 못했어요.');
    }
  }

  // Restore to the existing team lead composer after its project reset. Never submit.
  function restoreHomeDraft(owner) {
    const field = $('delegate-message');
    if (!field || field.value || field.disabled || field.readOnly) return;
    try {
      const stored = window.sessionStorage.getItem('crws:home-draft');
      if (!stored) return;
      window.sessionStorage.removeItem('crws:home-draft');
      const draft = JSON.parse(stored);
      if (draft.owner !== owner || !Number.isFinite(draft.expires) || draft.expires <= Date.now() ||
        typeof draft.message !== 'string' || !draft.message.trim() || draft.message.length > 1200) return;
      field.value = draft.message;
      field.dispatchEvent(new window.Event('input', { bubbles: true }));
    } catch { /* Storage may be unavailable. Keep the normal composer usable. */ }
  }

  async function openProjects() {
    pickedOptions(nodes.projects, state.projects, '프로젝트 선택', pickerGroups(state.projects));
    nodes.layout.hidden = false;
    const saved = requested ? null : window.history.state?.crwsThread;
    const asked = requested || window.history.state?.crwsProject;
    requested = null;
    const project = state.projects.find((item) => item.id === asked) || state.projects.find((item) => item.recent) ||
      state.projects[0];
    nodes.projects.value = project.id;
    const owner = state.userId;
    const token = auth.token();
    await selectProject(project.id, saved);
    if (token && token === auth.token() && owner === state.userId && state.projectId === project.id &&
        !state.threadId && !nodes.home.hidden) restoreHomeDraft(owner);
  }

  // An account with no project opens its own crws the app's way (POST /app-bootstrap) and works in it.
  async function startSidekick() {
    const captured = scope();
    if (!captured.userId || nodes.startButton.disabled) return;
    nodes.startButton.disabled = true;
    notice('나의 크루즈를 열고 있어요.');
    try {
      const answer = await request(captured, '/app-bootstrap',
        { method: 'POST', body: JSON.stringify(accountSidekickStart(captured.userId)) }, START_TIMEOUT);
      if (!current(captured)) return;
      state.projects = [sidekickFromLaunch(answer)];
      nodes.start.hidden = true;
      await openProjects();
    } catch (error) {
      if (current(captured)) failed(error, '나의 크루즈를 열지 못했어요. 다시 시도해 주세요.');
    } finally {
      nodes.startButton.disabled = false;
    }
  }

  async function send(event) {
    event.preventDefault();
    const captured = scope();
    if (sendingCard || !state.thread || needsApproval() || !current(captured) || state.pending?.sending) return;
    const text = state.pending?.body.message ?? nodes.draft.value.trim();
    if (!text) return;
    // Retry the identical message in the identical conversation. The server owns deduplication.
    const id = state.pending?.id ?? `web:${window.crypto.randomUUID()}`;
    const pending = state.pending || { id, body: turnBody(captured, state.thread, id, text) };
    state.pending = pending;
    pending.sending = true;
    updateComposer();
    nodes.form.dispatchEvent(new window.CustomEvent('work:turn-pending'));
    notice('메시지를 보내고 있어요.');
    const question = document.createElement('li');
    question.className = 'work-message';
    question.dataset.role = 'user';
    const message = document.createElement('p');
    message.textContent = text;
    question.append(message);
    const preview = document.createElement('li');
    preview.className = 'work-message work-delegate-draft';
    preview.dataset.kind = 'progress';
    preview.hidden = true;

    nodes.draft.value = '';
    nodes.messages.append(question, preview);
    nodes.empty.hidden = true;
    document.dispatchEvent(new window.CustomEvent('work:turn-ready', { detail: { pending: true } }));
    const timer = window.setTimeout(() => {
      if (current(captured) && state.pending === pending && pending.sending) {
        followUp.follow(JSON.stringify([captured.token, captured.userId, captured.projectId, id]),
          { scope: captured, record: pending, preview });
      }
    }, 1200);
    try {
      let answer;
      try {
        const body = JSON.stringify(pending.body);
        answer = await request(captured, '/chat-relay', { method: 'POST', body }, TURN_TIMEOUT);
      } finally {
        window.clearTimeout(timer);
        if (current(captured)) followUp.stop();
      }
      if (!current(captured) || state.pending !== pending) return;
      if (!turnWasAccepted(answer, captured, pending.id)) throw new Error('invalid_turn_receipt');
      clearTurn();
      updateComposer();
      await readThread({ sent: true, alignTurn: true });
    } catch (error) {
      if (!current(captured) || state.pending !== pending) return;
      pending.sending = false;
      nodes.draft.value = text;
      updateComposer();
      failed(error, '전송을 확인하지 못했어요. 새로고침하거나 같은 메시지를 다시 보내 주세요.');
    } finally {
      question.remove();
      preview.remove();
      if (current(captured) && !nodes.messages.children.length) nodes.empty.hidden = false;
    }
  }

  // The home relay owns the request until the server identifies the destination.
  // A temporary conversation has no thread id and cannot send follow-ups.
  document.addEventListener('work:delegate', ({ detail: { view, turn } }) => {
    if (!delegated && view.phase === 'sending' && !state.threadId && !nodes.home.hidden) {
      delegated = { turn, captured: scope() };
      nodes.threads.disabled = false;
      nodes.home.hidden = true;
      drawThread();
      nodes.heading.focus();
    }
    if (delegated?.turn !== turn || !current(delegated.captured)) return;
    if (view.phase === 'failed') {
      delegated = null;
      nodes.home.hidden = false;
      drawThread();
    } else if (view.phase === 'done' && view.threadId) {
      state.threadId = view.threadId;
      nodes.threads.value = state.threadId;
      const target = scope();
      readThread({ alignTurn: true }).then(() => {
        if (current(target) && state.thread) readProject();
      });
    }
  });

  nodes.projects.addEventListener('change', () => selectProject(nodes.projects.value));
  nodes.threads.addEventListener('change', () => selectThread(nodes.threads.value));
  nodes.draft.addEventListener('input', updateComposer);
  nodes.form.addEventListener('submit', send);
  nodes.refresh.addEventListener('click', () => {
    if (state.threadId) readThread();
    if (state.projectId) readProject();
    else boot();
  });
  nodes.homeRetry.addEventListener('click', () => readProject());
  nodes.startButton.addEventListener('click', startSidekick);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || window.navigator.onLine === false || !state.projectId ||
        !state.homeReadAt || delegated) return;
    // A different device may have opened a new conversation even during a short app switch.
    readProject({ sidebarOnly: window.Date.now() - state.homeReadAt < HOME_STALE_AFTER });
  });
  window.addEventListener('pagehide', eraseAccount);
  window.addEventListener('pageshow', (event) => { if (event.persisted && !inApp()) boot(); });

  if (inApp()) {
    notice('브라우저에서 대화를 열어 주세요.');
    return Promise.resolve();
  }
  return auth.init({ onSignedIn: boot, onSignedOut: boot, onNotice: notice }).then(() => {
    if (!state.booted) return boot();
  });
}
