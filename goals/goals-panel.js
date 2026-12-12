// The web goals & routines panel: this project's goal tree (goals, sub-goals, progress, linked routines; a goal's title
// and rhythm edit through PATCH /goals/{id}, goal-tree-section.js), its routines with the next run and recent runs, and
// a rhythm change for one routine. It draws into the `root` element it is given and reads/writes only through `request`, the
// page's signed-in API call (`request(path, options) -> parsed JSON`, throws `{status, detail}`), so the page that
// hosts it owns sign-in, the project picker and the clock. Every value comes from the server's own answers
// (goals-model.js); a rhythm change is the app's preview -> PUT save, and the panel redraws from the saved row.
import { goalTreeView, withBudget } from './goal-tree-model.js';
import { mountGoalTree } from './goal-tree-section.js';
import {
  KIND_LABELS, RECURRENCE_KINDS, WEEKDAY_LABELS, goalView, rhythmOf, rhythmPreviewBody, rhythmSaveBody, routineViews,
} from './goals-model.js';

const COPY = Object.freeze({
  loading: '목표와 루틴을 불러오고 있어요.',
  failed: '목표와 루틴을 불러오지 못했어요.',
  noRoutines: '이 프로젝트에 루틴이 없어요.',
  noRuns: '아직 실행한 적이 없어요.',
  saveFailed: '리듬을 바꾸지 못했어요.',
  saved: '리듬을 바꿨어요.',
  conflict: '다른 곳에서 먼저 바뀌었어요. 새로 불러왔으니 다시 바꿔 주세요.',
  goalSaved: '목표를 바꿨어요.',
  goalSaveFailed: '목표를 바꾸지 못했어요.',
});

function formatter(locale, timeZone) {
  const format = new Intl.DateTimeFormat(locale, {
    month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit', ...(timeZone ? { timeZone } : {}),
  });
  return (stamp) => {
    const time = typeof stamp === 'string' ? Date.parse(stamp) : NaN;
    return Number.isFinite(time) ? format.format(time) : '';
  };
}

export function mountGoalsPanel({ root, document, request, errorCopy = () => '', onAuthLost = () => {},
  locale = 'ko-KR', timeZone, browserTimeZone }) {
  const formatTime = formatter(locale, timeZone);
  const zone = browserTimeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const state = { generation: 0, scope: null, rows: [], tree: null, current: null, editing: '', saving: false, notice: '' };
  const make = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter((child) => child !== null && child !== undefined && child !== ''));
    return node;
  };

  const status = make('p', { className: 'goals-status', role: 'status' });
  const retry = make('button', { type: 'button', className: 'work-button work-secondary', textContent: '다시 시도', hidden: true });
  const goalSection = make('section', { className: 'goals-goal', hidden: true });
  const routineSection = make('section', { className: 'goals-routines', hidden: true });
  root.replaceChildren(status, retry, goalSection, routineSection);
  retry.addEventListener('click', () => state.scope && show(state.scope));

  const current = (generation, scope) => generation === state.generation && scope === state.scope;

  function failed(error, fallback) {
    if (error?.status === 401 || error?.status === 423) onAuthLost(error);
    status.textContent = errorCopy(error, fallback) || fallback;
  }

  const routineNames = () => new Map(routineViews(state.rows, state.scope, formatTime).map((view) => [view.id, view.name]));
  // The budget line keeps coming from GET /goals/current, the read the panel always used; the tree has no budget.
  const treeRoots = (tree) => withBudget(goalTreeView(tree, routineNames()), state.current);
  const drawGoals = (notice = '') => goalTree.show(treeRoots(state.tree), state.scope, notice);
  const goalTree = mountGoalTree({ section: goalSection, document, save: saveGoal });

  function rhythmForm(row) {
    const rhythm = rhythmOf(row);
    const id = (name) => `goals-${row.id}-${name}`;
    const kind = make('select', { id: id('kind') },
      ...RECURRENCE_KINDS.map((value) => make('option', { value, textContent: KIND_LABELS[value], selected: value === rhythm.kind })));
    const time = make('input', { id: id('time'), type: 'time', value: rhythm.localTime, required: true });
    const weekday = make('select', { id: id('weekday') },
      ...WEEKDAY_LABELS.map((label, value) => make('option', { value: String(value), textContent: `${label}요일`, selected: value === rhythm.weekday })));
    const monthDay = make('input', { id: id('day'), type: 'number', min: '1', max: '31', value: String(rhythm.monthDay), required: true });
    const field = (label, control) => make('div', { className: 'goals-field' }, make('label', { htmlFor: control.id, textContent: label }), control);
    const timeField = field('시각', time);
    const weekdayField = field('요일', weekday);
    const dayField = field('날짜', monthDay);
    const sync = () => {
      timeField.hidden = kind.value === 'manual';
      weekdayField.hidden = kind.value !== 'weekly';
      dayField.hidden = kind.value !== 'monthly';
    };
    kind.addEventListener('change', sync);
    sync();
    const save = make('button', { type: 'submit', className: 'work-button', textContent: state.saving ? '바꾸는 중' : '저장', disabled: state.saving });
    const cancel = make('button', { type: 'button', className: 'work-button work-secondary', textContent: '취소', disabled: state.saving });
    cancel.addEventListener('click', () => { state.editing = ''; drawRoutines(); });
    const form = make('form', { className: 'goals-rhythm-form' }, field('리듬', kind), timeField, weekdayField, dayField,
      make('div', { className: 'goals-actions' }, save, cancel));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      saveRhythm(row, { kind: kind.value, localTime: time.value, weekday: Number(weekday.value), monthDay: Number(monthDay.value) });
    });
    return form;
  }

  function drawRoutines() {
    const scope = state.scope;
    const rowsById = new Map(state.rows.map((row) => [row.id, row]));
    const views = routineViews(state.rows, scope, formatTime);
    const items = views.map((view) => {
      const runs = view.runs.length
        ? make('ol', { className: 'goals-runs', ariaLabel: '최근 실행' }, ...view.runs.map((run) => make('li', {},
          make('span', { textContent: [run.when, run.topic].filter(Boolean).join(' · ') }),
          make('strong', { textContent: run.label }),
          run.failure ? make('small', { textContent: run.failure }) : null)))
        : make('p', { className: 'goals-empty', textContent: COPY.noRuns });
      const facts = [view.rhythm, view.statusLabel, view.nextRun && `다음 실행 ${view.nextRun}`].filter(Boolean).join(' · ');
      const item = make('li', { className: 'goals-routine' },
        make('h3', { textContent: view.name }),
        make('p', { className: 'goals-facts', textContent: facts }),
        view.pauseReason ? make('p', { className: 'goals-pause', textContent: view.pauseReason }) : null,
        runs);
      if (view.editable && state.editing === view.id) item.append(rhythmForm(rowsById.get(view.id)));
      else if (view.editable) {
        const edit = make('button', { type: 'button', className: 'work-button work-secondary', textContent: '리듬 바꾸기', disabled: state.saving });
        edit.addEventListener('click', () => { state.editing = view.id; state.notice = ''; drawRoutines(); });
        item.append(edit);
      }
      return item;
    });
    // replaceChildren prints a null as the word "null", so a part with nothing to say is left out here.
    routineSection.replaceChildren(...[make('h2', { textContent: '루틴' }),
      state.notice ? make('p', { className: 'goals-notice', role: 'status', textContent: state.notice }) : null,
      items.length ? make('ul', { className: 'goals-routine-list' }, ...items)
        : make('p', { className: 'goals-empty', textContent: COPY.noRoutines })].filter(Boolean));
  }

  function query(scope) {
    return new URLSearchParams({ user_id: scope.userId, workspace_id: scope.projectId });
  }

  async function show(scope) {
    const generation = ++state.generation;
    state.scope = scope;
    state.editing = '';
    state.notice = '';
    retry.hidden = true;
    status.hidden = false;
    status.textContent = COPY.loading;
    try {
      const [tree, currentGoal, rows] = await Promise.all([
        request(`/goals/tree?${query(scope)}`),
        request(`/goals/current?${query(scope)}`),
        request(`/scheduled-tasks?${query(scope)}`),
      ]);
      if (!current(generation, scope)) return;
      routineViews(rows, scope, formatTime); // shape checks before anything is drawn
      goalTreeView(tree);
      state.current = goalView(currentGoal);
      state.tree = tree;
      state.rows = rows;
      status.hidden = true;
      goalSection.hidden = false;
      routineSection.hidden = false;
      drawGoals();
      drawRoutines();
    } catch (error) {
      if (!current(generation, scope)) return;
      goalSection.hidden = true;
      routineSection.hidden = true;
      retry.hidden = false;
      failed(error, COPY.failed);
    }
  }

  async function saveRhythm(row, rhythm) {
    const generation = state.generation;
    const scope = state.scope;
    let body;
    try {
      body = rhythmPreviewBody(row, rhythm, scope, zone);
    } catch {
      state.notice = '입력한 내용을 다시 확인해 주세요.';
      drawRoutines();
      return;
    }
    state.saving = true;
    drawRoutines();
    try {
      const preview = await request('/scheduled-tasks/preview', { method: 'POST', body: JSON.stringify(body) });
      if (!current(generation, scope)) return;
      const saved = await request(`/scheduled-tasks/${encodeURIComponent(row.id)}`, { method: 'PUT',
        body: JSON.stringify(rhythmSaveBody(body, preview, row)) });
      if (!current(generation, scope)) return;
      if (saved?.id !== row.id) throw new Error('invalid_saved_routine');
      state.rows = state.rows.map((item) => (item.id === row.id ? saved : item));
      state.saving = false;
      state.editing = '';
      state.notice = COPY.saved;
      drawRoutines();
    } catch (error) {
      if (!current(generation, scope)) return;
      state.saving = false;
      if (error?.status === 409) {
        await show(scope);
        if (current(state.generation, scope)) { state.notice = COPY.conflict; drawRoutines(); }
        return;
      }
      if (error?.status === 401 || error?.status === 423) onAuthLost(error);
      state.notice = errorCopy(error, COPY.saveFailed) || COPY.saveFailed;
      drawRoutines();
    }
  }

  // PATCH /goals/{id}, the app's own goal edit; the server answers the whole tree, which is drawn as it came back.
  async function saveGoal(node, body) {
    const generation = state.generation;
    const scope = state.scope;
    try {
      const tree = await request(`/goals/${encodeURIComponent(node.id)}`, { method: 'PATCH', body: JSON.stringify(body) });
      if (!current(generation, scope)) return null;
      const roots = treeRoots(tree);
      state.tree = tree;
      return { roots, notice: COPY.goalSaved };
    } catch (error) {
      if (!current(generation, scope)) return null;
      if (error?.status === 404 || error?.status === 409) {
        await show(scope);
        if (current(state.generation, scope)) goalTree.notify(COPY.conflict);
        return null;
      }
      if (error?.status === 401 || error?.status === 423) onAuthLost(error);
      return { notice: errorCopy(error, COPY.goalSaveFailed) || COPY.goalSaveFailed };
    }
  }

  return {
    show,
    clear() {
      state.generation += 1;
      state.scope = null;
      state.rows = [];
      state.tree = null;
      state.current = null;
      status.hidden = true;
      retry.hidden = true;
      goalSection.hidden = true;
      routineSection.hidden = true;
    },
  };
}
