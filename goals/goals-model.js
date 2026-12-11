// The web goals & routines panel's reading of the server's own answers: GET /goals/current (the app's home goal card)
// and GET /scheduled-tasks (the app's routine list, with each routine's next run and recent runs). The server decides
// every state and every label; this module checks the shape, keeps only the asked project's rows and names what it
// shows. Nothing here reads a title or a prompt to decide anything, and there is no web scheduler: a rhythm change is
// the app's own preview -> PUT /scheduled-tasks/{id} save, so the app reads the same row right after.
const IDENTIFIER = /^[a-z0-9][a-z0-9_.:-]{0,159}$/i;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
export const RECURRENCE_KINDS = Object.freeze(['manual', 'daily', 'weekly', 'monthly']);
export const KIND_LABELS = Object.freeze({ manual: '원할 때', daily: '매일', weekly: '매주', monthly: '매월' });
// weekday 0..6 is Monday..Sunday, the server's own order (routines/occurrences._schedule_recurrence_label).
export const WEEKDAY_LABELS = Object.freeze(['월', '화', '수', '목', '금', '토', '일']);
// The five display states of a run (routines/occurrence_progress.occurrence_run_state); anything else is not drawn.
const RUN_LABELS = Object.freeze({
  running: '진행 중', waiting_user: '확인 필요', failed: '마치지 못했어요', completed: '끝났어요', cancelled: '멈췄어요',
});
const STATUS_LABELS = Object.freeze({ active: '켜짐', paused: '멈춤' });
const DEFAULT_ROUTINE_NAME = '이름 없는 루틴';

const text = (value) => (typeof value === 'string' && value.trim()) || '';
const count = (value) => (Number.isInteger(value) && value >= 0 ? value : null);

// { goal } from GET /goals/current, as the panel shows it; null when the project has no open goal.
export function goalView(answer) {
  if (!answer || typeof answer !== 'object' || !('goal' in answer)) throw new Error('invalid_goal_answer');
  const goal = answer.goal;
  if (goal === null) return null;
  if (!IDENTIFIER.test(goal?.id ?? '')) throw new Error('invalid_goal_answer');
  const total = count(goal.budget_total);
  const remaining = count(goal.budget_remaining);
  return {
    id: goal.id,
    title: text(goal.title) || '목표',
    prompt: text(goal.prompt),
    state: text(goal.state),
    stateLabel: text(goal.state_label),
    budget: total !== null && remaining !== null && total > 0 ? { total, remaining: Math.min(remaining, total) } : null,
  };
}

function runView(occurrence, formatTime) {
  const label = RUN_LABELS[occurrence?.runState?.status];
  if (!IDENTIFIER.test(occurrence?.id ?? '') || !label) return null;
  const failure = text(occurrence.runState.failure?.message) || text(occurrence.errorMessage);
  return {
    id: occurrence.id,
    when: formatTime(occurrence.scheduledFor),
    label,
    topic: text(occurrence.chosenTopic),
    ...(occurrence.runState.status === 'failed' && failure ? { failure } : {}),
  };
}

// GET /scheduled-tasks rows of this person and project, as the panel shows them. formatTime(iso) -> string ('' when
// the stamp is not a time). Cancelled routines are not listed; the server already orders the rest.
export function routineViews(rows, scope, formatTime) {
  if (!Array.isArray(rows)) throw new Error('invalid_routine_list');
  const seen = new Set();
  const views = [];
  for (const row of rows) {
    if (!IDENTIFIER.test(row?.id ?? '') || seen.has(row.id) || row.userId !== scope.userId ||
        row.workspaceId !== scope.projectId || !STATUS_LABELS[row.status]) continue;
    seen.add(row.id);
    views.push({
      id: row.id,
      name: text(row.name) || DEFAULT_ROUTINE_NAME,
      rhythm: text(row.recurrenceLabel),
      status: row.status,
      statusLabel: STATUS_LABELS[row.status],
      pauseReason: row.status === 'paused' ? text(row.pauseReason) : '',
      nextRun: row.status === 'active' && row.nextRunAt ? formatTime(row.nextRunAt) : '',
      runs: (Array.isArray(row.recentOccurrences) ? row.recentOccurrences : [])
        .map((occurrence) => runView(occurrence, formatTime)).filter(Boolean),
      editable: RECURRENCE_KINDS.includes(row.recurrenceKind) && Number.isInteger(row.ruleRevision),
    });
  }
  return views;
}

// The rhythm a row has now, as the edit form starts from it.
export function rhythmOf(row) {
  return {
    kind: RECURRENCE_KINDS.includes(row?.recurrenceKind) ? row.recurrenceKind : 'manual',
    localTime: CLOCK.test(row?.localTime ?? '') ? row.localTime : '09:00',
    weekday: Number.isInteger(row?.weekday) && row.weekday >= 0 && row.weekday <= 6 ? row.weekday : 0,
    monthDay: Number.isInteger(row?.monthDay) && row.monthDay >= 1 && row.monthDay <= 31 ? row.monthDay : 1,
  };
}

// The preview body for `row` with a new rhythm, in the app's own shape (apps/mobile routineActions.routineRequestBody).
// Every other field is the stored row's, routineDefinition included, so only the rhythm changes. A routine without its
// own time zone takes this browser's, as the app takes the phone's. Throws on a rhythm the form must not send.
export function rhythmPreviewBody(row, rhythm, scope, browserTimeZone) {
  const kind = rhythm?.kind;
  if (!RECURRENCE_KINDS.includes(kind)) throw new Error('invalid_rhythm');
  if (kind !== 'manual' && !CLOCK.test(rhythm.localTime ?? '')) throw new Error('invalid_rhythm');
  if (kind === 'weekly' && !(Number.isInteger(rhythm.weekday) && rhythm.weekday >= 0 && rhythm.weekday <= 6)) {
    throw new Error('invalid_rhythm');
  }
  if (kind === 'monthly' && !(Number.isInteger(rhythm.monthDay) && rhythm.monthDay >= 1 && rhythm.monthDay <= 31)) {
    throw new Error('invalid_rhythm');
  }
  return {
    user_id: scope.userId,
    workspace_id: scope.projectId,
    agent_id: row.agentId,
    name: row.name,
    task_prompt: row.taskPrompt,
    recurrence_kind: kind,
    timezone: kind === 'manual' ? null : (row.timezone || browserTimeZone || null),
    local_time: kind === 'manual' ? null : rhythm.localTime,
    weekday: kind === 'weekly' ? rhythm.weekday : null,
    month_day: kind === 'monthly' ? rhythm.monthDay : null,
    ...(row.routineDefinition ? { routineDefinition: row.routineDefinition } : {}),
  };
}

// The PUT body: the previewed body plus the preview's key and the revisions the row was read at, so a change made
// elsewhere in between is refused (409) instead of overwritten.
export function rhythmSaveBody(previewBody, preview, row) {
  const key = text(preview?.previewKey);
  if (!key) throw new Error('invalid_preview');
  return {
    ...previewBody,
    previewKey: key,
    expectedRuleRevision: row.ruleRevision,
    ...(Number.isInteger(row.definitionRevision) ? { expectedDefinitionRevision: row.definitionRevision } : {}),
  };
}
