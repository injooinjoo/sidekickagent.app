// The web team panel (#8579): the project's employees in a list, one opened with its role, work, voice and an edit of
// its name and role. The data is the app's (team-model.js); nothing here guesses a state the server did not give.
//
//   const team = mountTeam({ document, host, ui, request, current, failed, errorCopy })
//   team.show(scope)   scope = { generation, token, userId, projectId } of the signed-in page, or null to clear
//
// Reading sends GET /workspaces/{project}/employees once per show; opening an employee reads its criteria
// (GET /agents/{id}/persona, as the app's editor does) and its identity (GET /employees/{id}: the server's state and
// voice), and the voices the server offers once (GET /employees/voices). Saving a name and role sends exactly one
// request, the app's own: PUT .../persona with base_sha, or POST /agents/{id} when the criteria's fingerprint is
// unknown; a save another device beat (409) reloads the criteria. Picking a voice sends POST /employees/{id}/identity.
import {
  AVATAR_REASON, PERSONA_CONFLICT_COPY, TEAM_UNSUPPORTED, employeeSave, personaFromResponse, personaPath, rosterFromResponse,
  rosterPath, savedEmployee, savedSoulSha, voiceLine,
} from './team-model.js';
import { VOICES_PATH, identityFromResponse, identityPath, stateLine, voiceSave, voicesFromResponse } from './team-identity.js';

const SAVE_FAILED = '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
const NOT_ALLOWED = '이 직원을 고칠 권한이 없어요.';
const VOICE_SAVED = '목소리를 바꿨어요.';
const VOICE_REFUSED = '고를 수 없는 목소리예요.';

export function mountTeam({ document, host, ui, request, current, failed = () => {}, errorCopy = (_e, fallback) => fallback }) {
  const t = ui?.t || (key => key);
  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(Boolean));
    return node;
  };
  const state = { scope: null, pending: null, employees: [], openedId: '', persona: null, identity: null, voices: [], saving: false };
  const status = el('p', { className: 'team-status' });
  status.setAttribute('role', 'status');
  const list = el('ul', { className: 'team-list' });
  list.setAttribute('aria-label', t('직원 목록'));
  const empty = el('p', { className: 'team-empty', textContent: t('이 프로젝트에는 아직 직원이 없어요.'), hidden: true });
  const detail = el('section', { className: 'team-detail', hidden: true });
  detail.setAttribute('aria-label', t('직원 정보'));
  host.classList.add('team');
  host.replaceChildren(el('div', { className: 'team-side' }, list, empty), el('div', { className: 'team-main' }, detail, status));

  const live = (captured) => captured === state.scope && current(captured);
  const opened = () => state.employees.find((employee) => employee.id === state.openedId) || null;

  function drawList() {
    if (ui) ui.items(list, 'team', state.employees.map(({ id, name, role }) =>
      ({ id, title: role ? `${name} · ${role}` : name })), state.openedId, openEmployee);
    else list.replaceChildren(...state.employees.map((employee) => {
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
    const loading = Boolean(state.pending);
    detail.hidden = !employee;
    if (ui) return ui.employee(detail, employee, {
      revision: state.persona?.soulSha, loading, saving: state.saving, identity: state.identity && stateLine(state.identity.state),
      voice: employee && voiceField(employee), unsupported: [TEAM_UNSUPPORTED, AVATAR_REASON],
      save: edits => saveEmployee(employee, edits),
    });
    if (!employee) return detail.replaceChildren();
    const name = el('input', { id: 'team-name', disabled: loading || state.saving, value: employee.name, maxLength: 80, required: true, autocomplete: 'off' });
    const role = el('input', { id: 'team-role', disabled: loading || state.saving, value: employee.role, maxLength: 200, autocomplete: 'off' });
    const save = el('button', { type: 'submit', className: 'work-button', textContent: state.saving ? '저장하는 중' : '저장' });
    const sync = () => { save.disabled = loading || state.saving || !name.value.trim(); };
    name.addEventListener('input', sync);
    sync();
    const form = el('form', { className: 'team-edit' },
      el('label', { htmlFor: 'team-name', textContent: t('이름') }), name,
      el('label', { htmlFor: 'team-role', textContent: t('역할') }), role, save);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      saveEmployee(employee, { name: name.value, role: role.value });
    });
    // A missing part is left out (the DOM would print a null as the word "null").
    detail.replaceChildren(...[
      el('h3', { className: 'team-title', textContent: employee.name }),
      employee.does ? el('p', { className: 'team-does', textContent: employee.does }) : null,
      state.identity ? el('p', { className: 'team-state', textContent: `지금: ${stateLine(state.identity.state)}` }) : null,
      voiceField(employee),
      el('small', { className: 'work-unsupported', textContent: `${TEAM_UNSUPPORTED} ${AVATAR_REASON}` }),
      form].filter(Boolean));
  }

  // The stored voice as a line; with the server's voices, a choice among them that saves on pick.
  function voiceField(employee) {
    const line = employee.voice ? `${t('목소리')}: ${voiceLine(employee.voice)}` : t(voiceLine(null));
    if (!state.voices.length) return el('p', { className: 'team-voice', textContent: line });
    const pick = el('select', { id: 'team-voice', disabled: Boolean(state.pending) || state.saving });
    if (!employee.voice) pick.append(el('option', { value: '', textContent: t(voiceLine(null)), selected: true, disabled: true }));
    pick.append(...state.voices.map((voice) => el('option', { value: voice.id, textContent: voiceLine(voice),
      selected: voice.id === employee.voice?.id })));
    pick.value = employee.voice?.id || '';
    pick.addEventListener('change', () => saveVoice(employee, pick.value));
    return el('div', { className: 'team-edit' }, el('label', { htmlFor: 'team-voice', textContent: t('목소리') }), pick);
  }

  function replace(employee) {
    state.employees = state.employees.map((item) => (item.id === employee.id ? employee : item));
  }

  const quietly = (promise) => promise.catch(() => null);

  // The criteria, the identity and (once) the voices are read side by side and drawn together.
  async function readOpened(captured, id, pending) {
    const [persona, identity, voices] = await Promise.all([
      readPersona(captured, id),
      quietly(request(captured, identityPath(id, captured))).then((body) => identityFromResponse(body, id)),
      state.voices.length ? state.voices : quietly(request(captured, VOICES_PATH)).then(voicesFromResponse),
    ]);
    if (!live(captured) || state.pending !== pending) return;
    state.pending = null;
    state.voices = voices;
    takeIdentity(identity);
    if (persona !== undefined) takePersona(persona);
    drawList();
    drawDetail();
  }

  function takeIdentity(identity) {
    if (!identity) return;
    state.identity = identity;
    replace({ ...opened(), voice: identity.voice });
  }

  // undefined when the criteria could not be read: the roster row stands and a save takes the row path, as in the app.
  async function readPersona(captured, id) {
    try {
      return personaFromResponse(await request(captured, personaPath(id, captured)), id);
    } catch (_error) {
      return undefined;
    }
  }

  async function reloadPersona(captured, id) {
    const pending = {};
    state.pending = pending;
    const persona = await readPersona(captured, id);
    if (!live(captured) || state.pending !== pending) return;
    state.pending = null;
    if (persona !== undefined) takePersona(persona);
    drawList();
    drawDetail();
  }

  function takePersona(persona) {
    state.persona = persona;
    // The criteria are newer than the roster row (the app's editor swaps them in the same way).
    if (persona && !state.saving) replace({ ...opened(), name: persona.name || opened().name, role: persona.role,
      ...(typeof persona.does === 'string' ? { does: persona.does } : {}), prompt: persona.prompt || opened().prompt });
  }

  function openEmployee(id) {
    if (state.saving) return;
    // A → B → A can leave two reads for A in flight. Only the last one owns the editor.
    Object.assign(state, { pending: {}, openedId: id, persona: null, identity: null });
    status.textContent = '';
    drawList();
    drawDetail();
    readOpened(state.scope, id, state.pending);
  }

  async function saveVoice(employee, voiceId) {
    const captured = state.scope;
    if (state.pending || state.saving || !captured || !live(captured) || employee !== opened() || !voiceId || voiceId === employee.voice?.id) return;
    const save = voiceSave(employee.id, voiceId, captured);
    state.saving = true;
    status.textContent = t('저장하고 있어요.');
    try {
      const identity = identityFromResponse(await request(captured, save.path, { method: save.method, body: JSON.stringify(save.body) }), employee.id);
      if (!live(captured)) return;
      if (identity?.voice?.id !== voiceId) {
        status.textContent = t(SAVE_FAILED);
        return;
      }
      takeIdentity(identity);
      status.textContent = t(VOICE_SAVED);
    } catch (error) {
      if (!live(captured)) return;
      if (error?.status === 400) status.textContent = t(VOICE_REFUSED);
      else if (error?.status === 403) status.textContent = t(NOT_ALLOWED);
      else {
        failed(error);
        status.textContent = errorCopy(error, SAVE_FAILED);
      }
    } finally {
      if (live(captured)) {
        state.saving = false;
        drawDetail();
      }
    }
  }

  async function saveEmployee(employee, edits) {
    const captured = state.scope;
    if (state.pending || state.saving || !captured || !live(captured) || employee !== opened()) return;
    let save;
    try {
      save = employeeSave(employee, state.persona, edits, captured);
    } catch (_error) {
      status.textContent = t('이름을 적어 주세요.');
      return;
    }
    state.saving = true;
    drawDetail();
    status.textContent = t('저장하고 있어요.');
    try {
      const answer = await request(captured, save.path, { method: save.method, body: JSON.stringify(save.body) });
      if (!live(captured)) return;
      const updated = savedEmployee(employee, answer);
      if (updated === employee || (answer.workspace_id != null && answer.workspace_id !== captured.projectId) ||
          typeof answer.name !== 'string' || !answer.name.trim() || (state.persona?.soulSha && !savedSoulSha(answer))) {
        status.textContent = t(SAVE_FAILED);
        return;
      }
      replace(updated);
      if (state.persona) state.persona = { ...state.persona, name: opened().name, role: opened().role, soulSha: savedSoulSha(answer) };
      status.textContent = t('저장했어요.');
    } catch (error) {
      if (!live(captured)) return;
      if (error?.status === 409) {
        status.textContent = t(PERSONA_CONFLICT_COPY);
        reloadPersona(captured, employee.id);
      } else if (error?.status === 403) status.textContent = t(NOT_ALLOWED);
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
    Object.assign(state, { scope: captured || null, pending: null, employees: [], openedId: '', persona: null, identity: null, saving: false });
    drawList();
    drawDetail();
    status.textContent = captured ? t('직원을 불러오고 있어요.') : '';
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
