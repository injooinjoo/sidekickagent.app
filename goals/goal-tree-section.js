// The goal tree part of the web goals panel (#8580): each open goal with its sub-goals, progress, rhythm and linked
// routines, and a title/rhythm edit for an open goal. It draws into the `section` it is given and never calls the
// server itself: `save(node, body)` is the panel's PATCH /goals/{id}, resolving to { roots, notice } (the redrawn tree
// from the server's answer) or { notice } (nothing saved), or null when the panel already redrew everything.
import { CADENCE_KINDS, MAX_TITLE_CHARS, goalPatchBody } from './goal-tree-model.js';

const KIND_LABELS = Object.freeze({ '': '없음', daily: '매일', weekly: '매주', monthly: '매월' });
const WEEKDAYS = Object.freeze(['월', '화', '수', '목', '금', '토', '일']);
const COPY = Object.freeze({
  noGoal: '이 프로젝트에 걸어 둔 목표가 없어요.',
  invalid: '입력한 내용을 다시 확인해 주세요.',
});

export function mountGoalTree({ section, document, save }) {
  // draft keeps what was typed while a save is refused, so a redraw does not undo it.
  const state = { roots: [], editing: '', draft: null, saving: false, notice: '' };
  const make = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter((child) => child !== null && child !== undefined && child !== ''));
    return node;
  };
  const field = (label, control) => make('div', { className: 'goals-field' },
    make('label', { htmlFor: control.id, textContent: label }), control);

  function editForm(node) {
    const id = (name) => `goal-${node.id}-${name}`;
    const start = state.draft || { title: node.title, kind: node.cadence?.kind || '', weekday: node.cadence?.weekday ?? 0,
      monthDay: node.cadence?.monthDay ?? 1 };
    const title = make('input', { id: id('title'), type: 'text', value: start.title, maxLength: MAX_TITLE_CHARS, required: true });
    const kind = make('select', { id: id('kind') }, ...['', ...CADENCE_KINDS].map((value) =>
      make('option', { value, textContent: KIND_LABELS[value], selected: value === start.kind })));
    const weekday = make('select', { id: id('weekday') }, ...WEEKDAYS.map((label, value) =>
      make('option', { value: String(value), textContent: `${label}요일`, selected: value === start.weekday })));
    const monthDay = make('input', { id: id('day'), type: 'number', min: '1', max: '31', value: String(start.monthDay), required: true });
    const weekdayField = field('요일', weekday);
    const dayField = field('날짜', monthDay);
    const sync = () => {
      weekdayField.hidden = kind.value !== 'weekly';
      dayField.hidden = kind.value !== 'monthly';
      monthDay.required = kind.value === 'monthly';
    };
    kind.addEventListener('change', sync);
    sync();
    const submit = make('button', { type: 'submit', className: 'work-button', textContent: state.saving ? '바꾸는 중' : '저장', disabled: state.saving });
    const cancel = make('button', { type: 'button', className: 'work-button work-secondary', textContent: '취소', disabled: state.saving });
    cancel.addEventListener('click', () => { state.editing = ''; state.draft = null; draw(); });
    const form = make('form', { className: 'goals-rhythm-form' }, field('목표 이름', title), field('목표 리듬', kind),
      weekdayField, dayField, make('div', { className: 'goals-actions' }, submit, cancel));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      edit(node, { title: title.value, kind: kind.value, weekday: Number(weekday.value), monthDay: Number(monthDay.value) });
    });
    return form;
  }

  function goalItem(node, children = null) {
    const facts = [node.stateLabel, node.rhythm && `리듬 ${node.rhythm}`].filter(Boolean).join(' · ');
    const progress = make('p', { className: 'goals-progress', textContent: node.progress.label });
    if (node.progress.total > 0) {
      progress.prepend(make('progress', { max: node.progress.total, value: node.progress.done, title: node.progress.label }));
    }
    const budget = node.budget
      ? make('p', { className: 'goals-budget', textContent: `남은 예산 ${node.budget.remaining} / ${node.budget.total}회` })
      : null;
    budget?.prepend(make('progress', { max: node.budget.total, value: node.budget.total - node.budget.remaining,
      title: `${node.budget.total}회 중 ${node.budget.total - node.budget.remaining}회 사용` }));
    const item = make('li', { className: 'goals-tree-node' },
      make(children ? 'h3' : 'h4', { className: 'goals-goal-title', textContent: node.title }),
      facts ? make('p', { className: 'goals-facts', textContent: facts }) : null,
      progress,
      budget,
      node.routines.length
        ? make('p', { className: 'goals-linked', textContent: `연결 루틴 · ${node.routines.map((routine) => routine.name).join(', ')}` })
        : null);
    if (node.editable && state.editing === node.id) item.append(editForm(node));
    else if (node.editable) {
      const button = make('button', { type: 'button', className: 'work-button work-secondary', textContent: '목표 바꾸기',
        disabled: state.saving });
      button.setAttribute('aria-label', `${node.title} 바꾸기`);
      button.addEventListener('click', () => { state.editing = node.id; state.draft = null; state.notice = ''; draw(); });
      item.append(button);
    }
    if (children?.length) {
      const list = make('ul', { className: 'goals-tree-children' }, ...children.map((child) => goalItem(child)));
      list.setAttribute('aria-label', '하위 목표');
      item.append(list);
    }
    return item;
  }

  function draw() {
    // replaceChildren prints a null as the word "null", so a part with nothing to say is left out here.
    section.replaceChildren(...[make('h2', { textContent: '목표' }),
      state.notice ? make('p', { className: 'goals-notice', role: 'status', textContent: state.notice }) : null,
      state.roots.length
        ? make('ul', { className: 'goals-tree' }, ...state.roots.map((root) => goalItem(root, root.children)))
        : make('p', { className: 'goals-empty', textContent: COPY.noGoal })].filter(Boolean));
  }

  async function edit(node, draft) {
    state.draft = draft;
    let body;
    try {
      body = goalPatchBody(node, draft, state.scope);
    } catch {
      state.notice = COPY.invalid;
      draw();
      return;
    }
    if (!body) { state.editing = ''; state.draft = null; draw(); return; }
    state.saving = true;
    draw();
    const result = await save(node, body);
    if (!result) return;
    state.saving = false;
    if (result.roots) { state.roots = result.roots; state.editing = ''; state.draft = null; }
    state.notice = result.notice || '';
    draw();
  }

  return {
    show(roots, scope, notice = '') {
      Object.assign(state, { roots, scope, editing: '', draft: null, saving: false, notice });
      draw();
    },
    notify(notice) {
      state.notice = notice;
      draw();
    },
  };
}
