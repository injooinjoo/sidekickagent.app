// The web team panel (#8579): the project's employees in a list, one opened with its role, work, voice and an edit of
// its name and role. The data is the app's (team-model.js); nothing here guesses a state the server did not give.
//
//   const team = mountTeam({ document, host, request, current, failed, errorCopy })
//   team.show(scope)   scope = { generation, token, userId, projectId } of the signed-in page, or null to clear
//
// Reading sends GET /workspaces/{project}/employees once per show and GET /agents/{id}/persona when an employee is
// opened (as the app's editor does). Saving sends exactly one request, the app's own: PUT .../persona with base_sha, or
// POST /agents/{id} when the criteria's fingerprint is unknown. A save another device beat (409) reloads the criteria.
import {
  AVATAR_REASON, PERSONA_CONFLICT_COPY, TEAM_UNSUPPORTED, VOICE_EDIT_UNSUPPORTED, employeeSave, personaFromResponse,
  personaPath, rosterFromResponse, rosterPath, savedEmployee, savedSoulSha, voiceLine,
} from './team-model.js';

const SAVE_FAILED = '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
const NOT_ALLOWED = '이 직원을 고칠 권한이 없어요.';

export function mountTeam({ document, host, request, current, failed = () => {}, errorCopy = (_e, fallback) => fallback }) {
  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(Boolean));
    return node;
  };
  const state = { scope: null, employees: [], openedId: '', persona: null, saving: false };
  const status = el('p', { className: 'team-status' });
  status.setAttribute('role', 'status');
  const list = el('ul', { className: 'team-list' });
  list.setAttribute('aria-label', '직원 목록');
  const empty = el('p', { className: 'team-empty', textContent: '이 프로젝트에는 아직 직원이 없어요.', hidden: true });
  const detail = el('section', { className: 'team-detail', hidden: true });
  detail.setAttribute('aria-label', '직원 정보');
  host.classList.add('team');
  host.replaceChildren(el('div', { className: 'team-side' }, list, empty), el('div', { className: 'team-main' }, detail, status));

  const live = (captured) => captured === state.scope && current(captured);
  const opened = () => state.employees.find((employee) => employee.id === state.openedId) || null;

  function drawList() {
    list.replaceChildren(...state.employees.map((employee) => {
      const open = el('button', { type: 'button', className: 'team-item',
        textContent: employee.role ? `${employee.name} · ${employee.role}` : employee.name });
      if (employee.id === state.openedId) open.setAttribute('aria-current', 'true');
      open.addEventListener('click', () => openEmployee(employee.id));
      return el('li', {}, open);
    }));
    empty.hidden = !state.scope || state.employees.length !== 0;
  }

  function drawDetail() {
    const employee = opened();
    detail.hidden = !employee;
    if (!employee) return detail.replaceChildren();
    const name = el('input', { id: 'team-name', value: employee.name, maxLength: 80, required: true, autocomplete: 'off' });
    const role = el('input', { id: 'team-role', value: employee.role, maxLength: 200, autocomplete: 'off' });
    const save = el('button', { type: 'submit', className: 'work-button', textContent: state.saving ? '저장하는 중' : '저장' });
    const sync = () => { save.disabled = state.saving || !name.value.trim(); };
    name.addEventListener('input', sync);
    sync();
    const form = el('form', { className: 'team-edit' },
      el('label', { htmlFor: 'team-name', textContent: '이름' }), name,
      el('label', { htmlFor: 'team-role', textContent: '역할' }), role, save);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      saveEmployee(employee, { name: name.value, role: role.value });
    });
    detail.replaceChildren(
      el('h3', { className: 'team-title', textContent: employee.name }),
      employee.does ? el('p', { className: 'team-does', textContent: employee.does }) : null,
      el('p', { className: 'team-voice', textContent: `목소리: ${voiceLine(employee)}` }),
      el('small', { className: 'work-unsupported', textContent: VOICE_EDIT_UNSUPPORTED }),
      el('small', { className: 'work-unsupported', textContent: `${TEAM_UNSUPPORTED} ${AVATAR_REASON}` }),
      form);
  }

  function replace(employee) {
    state.employees = state.employees.map((item) => (item.id === employee.id ? employee : item));
  }

  async function readPersona(captured, id) {
    try {
      const persona = personaFromResponse(await request(captured, personaPath(id, captured)), id);
      if (!live(captured) || state.openedId !== id) return;
      state.persona = persona;
      // The criteria are newer than the roster row (the app's editor swaps them in the same way).
      if (persona && !state.saving) replace({ ...opened(), name: persona.name || opened().name, role: persona.role,
        ...(typeof persona.does === 'string' ? { does: persona.does } : {}), prompt: persona.prompt || opened().prompt });
      drawList();
      drawDetail();
    } catch (_error) {
      // No criteria (old server, busy runtime): the roster row stands and a save takes the row path, as in the app.
    }
  }

  function openEmployee(id) {
    if (state.saving) return;
    Object.assign(state, { openedId: id, persona: null });
    status.textContent = '';
    drawList();
    drawDetail();
    readPersona(state.scope, id);
  }

  async function saveEmployee(employee, edits) {
    const captured = state.scope;
    if (state.saving || !captured || !live(captured)) return;
    let save;
    try {
      save = employeeSave(employee, state.persona, edits, captured);
    } catch (_error) {
      status.textContent = '이름을 적어 주세요.';
      return;
    }
    state.saving = true;
    drawDetail();
    status.textContent = '저장하고 있어요.';
    try {
      const answer = await request(captured, save.path, { method: save.method, body: JSON.stringify(save.body) });
      if (!live(captured)) return;
      replace(savedEmployee(employee, answer));
      if (state.persona) state.persona = { ...state.persona, name: opened().name, role: opened().role, soulSha: savedSoulSha(answer) };
      status.textContent = '저장했어요.';
    } catch (error) {
      if (!live(captured)) return;
      if (error?.status === 409) {
        status.textContent = PERSONA_CONFLICT_COPY;
        readPersona(captured, employee.id);
      } else if (error?.status === 403) status.textContent = NOT_ALLOWED;
      else {
        failed(error);
        status.textContent = errorCopy(error, SAVE_FAILED);
      }
    } finally {
      if (live(captured)) {
        state.saving = false;
        drawList();
        drawDetail();
      }
    }
  }

  async function show(captured) {
    Object.assign(state, { scope: captured || null, employees: [], openedId: '', persona: null, saving: false });
    drawList();
    drawDetail();
    status.textContent = captured ? '직원을 불러오고 있어요.' : '';
    if (!captured) return;
    try {
      const employees = rosterFromResponse(await request(captured, rosterPath(captured)), captured);
      if (!live(captured)) return;
      state.employees = employees;
      status.textContent = '';
    } catch (error) {
      if (!live(captured)) return;
      failed(error);
      status.textContent = errorCopy(error, '직원을 불러오지 못했어요.');
    }
    drawList();
  }

  return { show };
}
