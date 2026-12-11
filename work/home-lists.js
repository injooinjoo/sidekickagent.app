// The web home's three lists, read from the server's own project_activity.v1 answer (the one the app's home reads).
// The server decides every state; this module only places each item and names it. Nothing here reads a title or a
// message to decide anything.
const IDENTIFIER = /^[a-z0-9][a-z0-9_.:-]{0,119}$/i;
const VERSION = 'project_activity.v1';
const LIST_OF_STATE = { waiting_user: 'waiting', running: 'running', stopped: 'running', finished: 'finished' };
const DEFAULT_TITLE = '이름 없는 일';

const text = (value) => (typeof value === 'string' && value.trim()) || '';
const pad = (value) => String(Math.abs(value)).padStart(2, '0');

// Local midnight of the given moment with its own offset, e.g. 2026-12-11T00:00:00+09:00.
export function startOfToday(now) {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const offset = -midnight.getTimezoneOffset();
  const sign = offset < 0 ? '-' : '+';
  return `${midnight.getFullYear()}-${pad(midnight.getMonth() + 1)}-${pad(midnight.getDate())}T00:00:00` +
    `${sign}${pad(Math.trunc(offset / 60))}:${pad(offset % 60)}`;
}

// threads: the first page of the project's conversations as [{ id, title }] (thread-model listsForProject).
export function homeLists(activity, threads, projectId) {
  if (activity?.version !== VERSION || activity.workspace_id !== projectId ||
      !Array.isArray(activity.rounds) || !Array.isArray(activity.conversations)) {
    throw new Error('invalid_project_activity');
  }
  const titles = new Map(threads.map((thread) => [thread.id, thread.title]));
  const lists = { waiting: [], running: [], finished: [] };
  const seen = new Set();
  const place = (item, routineName) => {
    const list = LIST_OF_STATE[item?.state];
    if (!list) return;
    const threadId = IDENTIFIER.test(item.thread_id ?? '') ? item.thread_id : null;
    const key = threadId || item.occurrence_id;
    if (!key || seen.has(key)) return;
    seen.add(key);
    lists[list].push({ key, threadId, stopped: item.state === 'stopped',
      title: text(threadId && titles.get(threadId)) || text(routineName) || DEFAULT_TITLE });
  };
  activity.rounds.forEach((round) => place(round, round?.routine_name));
  activity.conversations.forEach((conversation) => place(conversation, ''));
  return lists;
}
