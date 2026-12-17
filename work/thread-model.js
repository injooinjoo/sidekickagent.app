import { isOlderThreadSnapshot } from './thread-message-merge.js';

const IDENTIFIER = /^[a-z0-9][a-z0-9_.:-]{0,119}$/i;

const validId = (value) => typeof value === 'string' && IDENTIFIER.test(value);
const titleOf = (value, fallback) => (typeof value === 'string' && value.trim()) || fallback;

export const THREAD_PAGE_SIZE = 20;

export function resumeThreadId(saved, userId, projectId) {
  return saved?.userId === userId && saved.projectId === projectId && validId(saved.threadId) ? saved.threadId : '';
}

// The account's own crws is the workspace whose server id starts with acctsk_ (account_sidekick.py). Ordinary
// projects have kind 'personal' too and a name is the person's own words, so neither of those decides it.
const ACCOUNT_SIDEKICK_PREFIX = 'acctsk_';
const SIDEKICK_TITLE = '나의 크루즈';

export function projectsForAccount(payload) {
  if (!Array.isArray(payload?.workspaces)) throw new Error('invalid_project_list');
  const projects = new Map();
  for (const row of payload.workspaces) {
    if (!validId(row?.id) || projects.has(row.id)) continue;
    const sidekick = row.id.startsWith(ACCOUNT_SIDEKICK_PREFIX);
    projects.set(row.id, { id: row.id, title: titleOf(row.name, sidekick ? SIDEKICK_TITLE : '이름 없는 프로젝트'),
      recent: row.recent === true, ...(sidekick ? { sidekick } : {}) });
  }
  return [...projects.values()];
}

// An account with no project opens its own crws the way the app does: POST /app-bootstrap with this body. That
// route alone makes the acctsk_ row (once per account) and answers the same row on every later call.
export function accountSidekickStart(userId) {
  if (typeof userId !== 'string' || !userId.trim()) throw new Error('unverified_account');
  return { user_id: userId, start_account_sidekick: true };
}

// The launch answer becomes the one picker entry. Anything but the own crws is refused, never shown as it.
export function sidekickFromLaunch(payload) {
  const row = payload?.workspace;
  if (!validId(row?.id) || !row.id.startsWith(ACCOUNT_SIDEKICK_PREFIX)) throw new Error('invalid_account_sidekick');
  return { id: row.id, title: titleOf(row.name, SIDEKICK_TITLE), recent: true, sidekick: true };
}

// The picker keeps the own crws apart from companies and projects. Without one it stays a single plain list.
export function pickerGroups(projects) {
  const sidekick = projects.filter((project) => project.sidekick);
  const others = projects.filter((project) => !project.sidekick);
  if (!sidekick.length) return [{ label: '', rows: others }];
  return [{ label: SIDEKICK_TITLE, rows: sidekick }, ...(others.length ? [{ label: '회사·프로젝트', rows: others }] : [])];
}

function belongsToProject(row, scope) {
  return row && row.user_id === scope.userId && row.workspace_id === scope.projectId && !row.deleted_at;
}

export function listsForProject(payload, scope) {
  if (!Array.isArray(payload)) throw new Error('invalid_thread_list');
  const threads = new Map();
  for (const row of payload) {
    if (!belongsToProject(row, scope) || !validId(row.id) || threads.has(row.id)) continue;
    // An untitled conversation keeps an empty title so the home can name it by its routine (home-lists.js). An employee's
    // own conversation (DM) keeps that employee's id, so the shell's list (shell.js) can stand it beside the team lead.
    // It also keeps what the app's list says about the conversation now: whether it waits for the owner (needs_owner)
    // and what is being done (activity_kind, activity_summary) — the shell's status lines.
    const kind = typeof row.activity_kind === 'string' ? row.activity_kind.trim().slice(0, 40) : '';
    const activity = typeof row.activity_summary === 'string' ? row.activity_summary.trim().slice(0, 120) : '';
    threads.set(row.id, { id: row.id, title: titleOf(row.title, ''),
      ...(validId(row.direct_agent_id) ? { agent: row.direct_agent_id } : {}),
      ...(row.needs_owner === true ? { needsOwner: true } : {}),
      ...(kind ? { activityKind: kind } : {}), ...(activity ? { activity } : {}) });
  }
  return [...threads.values()];
}

function requireScope(row, scope) {
  if (!validId(scope.threadId) || !belongsToProject(row, scope) || row.id !== scope.threadId) {
    throw new Error('invalid_thread_scope');
  }
}

function messageKeys(row) {
  return [row?.id, row?.server_event_id, row?.serverEventId].filter(validId);
}

function mergeMessages(previous, incoming, threadId, mergeVersionedMessageFields, canonicalMessageSequence, options) {
  // The web reads committed rows from one thread. Freshness and field precedence belong to the shared merger.
  const rows = [...previous];
  const positions = new Map();
  rows.forEach((row, index) => messageKeys(row).forEach((key) => positions.set(key, index)));
  for (const row of incoming) {
    const keys = messageKeys(row);
    if (!keys.length || (row.thread_id && row.thread_id !== threadId)) continue;
    const known = keys.map((key) => positions.get(key)).find((index) => index !== undefined);
    const index = known ?? rows.length;
    rows[index] = known === undefined ? row : mergeVersionedMessageFields(rows[index], row, options).message;
    keys.forEach((key) => positions.set(key, index));
  }
  const ordered = rows.filter((row) => canonicalMessageSequence(row) !== null)
    .sort((a, b) => canonicalMessageSequence(a) - canonicalMessageSequence(b));
  let next = 0;
  return rows.map((row) => canonicalMessageSequence(row) === null ? row : ordered[next++]);
}

export function reconcileThread(previous, payload, scope, mergeVersionedMessageFields, canonicalMessageSequence) {
  requireScope(payload, scope);
  if (!Array.isArray(payload.messages)) throw new Error('invalid_thread_messages');
  const detail = {
    id: payload.id,
    user_id: payload.user_id,
    workspace_id: payload.workspace_id,
    title: titleOf(payload.title, '대화'),
    agent_id: validId(payload.direct_agent_id) ? payload.direct_agent_id : validId(payload.agent_id) ? payload.agent_id : '',
    needs_owner_reason: payload.needs_owner_reason || '',
    thread_revision: payload.revision,
  };
  const thread = previous ? mergeVersionedMessageFields(previous, detail).message : detail;
  const options = { olderSnapshot: isOlderThreadSnapshot(previous?.thread_revision, detail.thread_revision) };
  return { ...thread, messages: mergeMessages(previous?.messages || [], payload.messages, detail.id,
    mergeVersionedMessageFields, canonicalMessageSequence, options) };
}

export function turnBody(scope, thread, clientMessageId, message) {
  requireScope(thread, scope);
  return {
    user_id: scope.userId,
    workspace_id: scope.projectId,
    thread_id: scope.threadId,
    ...(thread.agent_id ? { agent_id: thread.agent_id } : {}),
    client_message_id: clientMessageId,
    message,
  };
}

export function turnWasAccepted(payload, scope, clientMessageId) {
  return payload?.thread_id === scope.threadId && payload.client_message_id === clientMessageId;
}

export function hasConfirmedTurn(thread, clientMessageId) {
  return thread.messages.some((row) => row.s === 'user' &&
    [row.client_message_id, row.clientMessageId, row.metadata?.client_message_id].includes(clientMessageId));
}
