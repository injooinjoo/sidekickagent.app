// The web goals panel's reading of GET /goals/tree (apps/backend/app/goal_tree.py, #8544): the open root goals, their
// sub-goals (two levels), progress (finished occurrences / occurred occurrences) and linked routines. The server owns
// every state, label and count; this module only checks the shape, names what it shows the way the app's goal sheet
// does (apps/mobile/app/data/goalTree.js), and builds the PATCH /goals/{id} body for a title or rhythm change. The
// limits below are packages/shared/contracts/goals.json's and goal_tree.py's; test_goal_tree.mjs keeps them equal.
export const GOAL_STATUSES = Object.freeze(['active', 'paused', 'completed', 'cleared']);
export const EDITABLE_STATUSES = Object.freeze(['active', 'paused']);
export const CADENCE_KINDS = Object.freeze(['daily', 'weekly', 'monthly']);
export const MAX_TITLE_CHARS = 120;
const CADENCE_LABELS = Object.freeze({ daily: '매일', weekly: '매주', monthly: '매월' });
// weekday 0..6 is Monday..Sunday, as in the routine rhythm (goals-model.js WEEKDAY_LABELS).
const WEEKDAYS = Object.freeze(['월', '화', '수', '목', '금', '토', '일']);

const text = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);
const inRange = (value, low, high) => Number.isInteger(value) && value >= low && value <= high;

/** { done, total } → { done, total, percent, label }; the app's words ('3/4회 완료 · 75%', '아직 회차 없음'). */
export function progressView(progress) {
  const total = count(progress?.total);
  const done = Math.min(count(progress?.done), total);
  const percent = total > 0 ? Math.round((done / total) * 100) : null;
  return { done, total, percent, label: total > 0 ? `${done}/${total}회 완료 · ${percent}%` : '아직 회차 없음' };
}

/** A stored cadence → { kind, weekday, monthDay } for the form, or null when the goal has no rhythm. */
export function cadenceOf(cadence) {
  if (!cadence || typeof cadence !== 'object' || !CADENCE_KINDS.includes(cadence.kind)) return null;
  return {
    kind: cadence.kind,
    weekday: inRange(cadence.weekday, 0, 6) ? cadence.weekday : null,
    monthDay: inRange(cadence.month_day, 1, 31) ? cadence.month_day : null,
  };
}

export function cadenceLabel(cadence) {
  const value = cadenceOf(cadence);
  if (!value) return '';
  if (value.kind === 'weekly' && value.weekday !== null) return `매주 ${WEEKDAYS[value.weekday]}요일`;
  if (value.kind === 'monthly' && value.monthDay !== null) return `매월 ${value.monthDay}일`;
  return CADENCE_LABELS[value.kind];
}

function nodeView(goal, routineNames) {
  if (!goal || typeof goal !== 'object' || typeof goal.id !== 'string' || !goal.id) return null;
  if (!GOAL_STATUSES.includes(goal.status)) return null;
  const title = text(goal.title) || text(goal.prompt);
  if (!title) return null;
  const routineIds = Array.isArray(goal.routine_ids) ? goal.routine_ids.filter((id) => typeof id === 'string' && id) : [];
  return {
    id: goal.id,
    title,
    status: goal.status,
    stateLabel: text(goal.state_label),
    editable: EDITABLE_STATUSES.includes(goal.status),
    progress: progressView(goal.progress),
    cadence: cadenceOf(goal.cadence),
    rhythm: cadenceLabel(goal.cadence),
    // Linked routines this person can see in this project, by name; a link to a routine that is gone is not drawn.
    routines: routineIds.filter((id) => routineNames.has(id)).map((id) => ({ id, name: routineNames.get(id) })),
  };
}

/**
 * { goals } from GET /goals/tree (or any goal write, which answers the same tree) → the roots the panel draws,
 * each { id, title, status, stateLabel, editable, progress, cadence, rhythm, routines, children: [same, no children] }.
 * routineNames: Map routine id → name, from this project's GET /scheduled-tasks rows.
 */
export function goalTreeView(answer, routineNames = new Map()) {
  if (!answer || typeof answer !== 'object' || !Array.isArray(answer.goals)) throw new Error('invalid_goal_tree');
  return answer.goals.map((root) => {
    const node = nodeView(root, routineNames);
    if (!node) return null;
    const children = (Array.isArray(root.children) ? root.children : [])
      .map((child) => nodeView(child, routineNames)).filter(Boolean);
    return { ...node, children };
  }).filter(Boolean);
}

/**
 * The roots with the budget of the goal GET /goals/current answered (goals-model.js goalView: { id, budget }) put on
 * the node with that id, as { total, remaining }; the tree answer itself has no budget. A goal not in the tree adds
 * nothing.
 */
export function withBudget(roots, currentGoal) {
  const budget = currentGoal?.budget;
  if (!budget) return roots;
  const put = (node) => (node.id === currentGoal.id ? { ...node, budget } : node);
  return roots.map((root) => ({ ...put(root), children: root.children.map(put) }));
}

/**
 * The PATCH /goals/{id} body for a title and rhythm edit: the scope plus only the fields that changed, in the app's
 * shape (apps/mobile/app/data/api/goals.js updateGoal). draft: { title, kind ('' = no rhythm), weekday, monthDay }.
 * Returns null when nothing changed; throws 'invalid_goal_edit' on a value the server would refuse.
 */
export function goalPatchBody(node, draft, scope) {
  if (!node?.editable) throw new Error('invalid_goal_edit');
  const title = text(draft?.title);
  if (!title || title.length > MAX_TITLE_CHARS) throw new Error('invalid_goal_edit');
  const kind = draft?.kind || '';
  let cadence = null;
  if (kind) {
    if (!CADENCE_KINDS.includes(kind)) throw new Error('invalid_goal_edit');
    cadence = { kind };
    if (kind === 'weekly') {
      if (!inRange(draft.weekday, 0, 6)) throw new Error('invalid_goal_edit');
      cadence.weekday = draft.weekday;
    }
    if (kind === 'monthly') {
      if (!inRange(draft.monthDay, 1, 31)) throw new Error('invalid_goal_edit');
      cadence.month_day = draft.monthDay;
    }
  }
  const changes = {};
  if (title !== node.title) changes.title = title;
  if (JSON.stringify(cadence) !== JSON.stringify(storedCadence(node.cadence))) changes.cadence = cadence;
  if (!Object.keys(changes).length) return null;
  return { workspace_id: scope.projectId, user_id: scope.userId, ...changes };
}

function storedCadence(value) {
  if (!value) return null;
  return {
    kind: value.kind,
    ...(value.kind === 'weekly' && value.weekday !== null ? { weekday: value.weekday } : {}),
    ...(value.kind === 'monthly' && value.monthDay !== null ? { month_day: value.monthDay } : {}),
  };
}
