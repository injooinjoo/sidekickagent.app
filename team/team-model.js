// The web team (#8579): the project's employees as the app has them, and the app's own two ways of saving a name and a
// role. Pure: paths, the server's answers checked against the captured scope, and the save request. No DOM, no fetch.
//
//   rosterPath(scope)                     GET /workspaces/{project}/employees (read only; the app's roster and shape)
//   rosterFromResponse(body, scope)       the employees of that project, or throws when the answer is another project's
//   personaPath(id, scope)                GET /agents/{id}/persona (the employee's real criteria and its soulSha)
//   personaFromResponse(body, id)         { name, role, does?, prompt, soulSha } or null
//   employeeSave(employee, persona, edits, scope)
//                                          { path, method, body } — PUT .../persona with base_sha when the criteria's
//                                          soulSha is known, else POST /agents/{id} with every field the app sends
//   savedEmployee(employee, answer)       the employee after the server's answer (a foreign answer changes nothing)
//
// Voice and avatar state are shown read only: no server path changes them yet (#8545 brings it).

export const TEAM_UNSUPPORTED = '웹에서는 아직 볼 수 없어요.';
export const AVATAR_REASON = '직원 모습과 지금 상태는 앱의 사무실에서 볼 수 있어요.';
export const VOICE_EDIT_UNSUPPORTED = '목소리는 웹에서 아직 바꿀 수 없어요.';
export const NO_VOICE = '목소리가 아직 정해지지 않았어요.';
// The same words the app shows when another device saved first (apps/mobile/app/data/employeePersona.js).
export const PERSONA_CONFLICT_COPY = '다른 곳에서 먼저 바뀌었어요. 최신 내용을 불러왔어요.';

const SHA = /^[0-9a-f]{64}$/;
const GENDER = { 여: '여성', 남: '남성' };
const text = (value) => (typeof value === 'string' ? value : '');
const oneLine = (value) => text(value).replace(/\s+/g, ' ').trim();
const list = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string') : []);
const enc = encodeURIComponent;

export function rosterPath({ userId, projectId }) {
  return `/workspaces/${enc(projectId)}/employees?user_id=${enc(userId)}`;
}

function employeeFrom(row, projectId) {
  if (!row || typeof row !== 'object' || typeof row.id !== 'string' || !row.id) return null;
  if (row.workspace_id !== projectId) return null;
  const voice = row.voice && typeof row.voice === 'object' && text(row.voice.manner) ? row.voice : null;
  return {
    id: row.id,
    name: oneLine(row.name),
    role: oneLine(row.role),
    does: text(row.does),
    prompt: text(row.prompt),
    scope: list(row.scope),
    skills: list(row.skills),
    recommendedConnections: list(row.recommendedConnections),
    successSignal: text(row.successSignal) || null,
    agentPromptVersion: Number(row.agentPromptVersion) || 1,
    voice: voice ? { manner: text(voice.manner), gender: GENDER[voice.gender] || '' } : null,
  };
}

export function rosterFromResponse(body, { projectId }) {
  if (!body || body.workspaceId !== projectId || !Array.isArray(body.employees)) throw new Error('invalid_roster_scope');
  return body.employees.map((row) => employeeFrom(row, projectId)).filter(Boolean);
}

export function voiceLine(employee) {
  const voice = employee?.voice;
  if (!voice) return NO_VOICE;
  return voice.gender ? `${voice.gender} 목소리 · ${voice.manner}` : voice.manner;
}

export function personaPath(agentId, { userId, projectId }) {
  return `/agents/${enc(agentId)}/persona?workspace_id=${enc(projectId)}&user_id=${enc(userId)}`;
}

export function personaFromResponse(body, agentId) {
  if (!body || typeof body !== 'object' || body.agentId !== agentId) return null;
  const soulSha = text(body.soulSha).toLowerCase();
  return {
    name: oneLine(body.name),
    role: oneLine(body.role),
    ...(typeof body.does === 'string' ? { does: body.does } : {}),
    prompt: text(body.prompt),
    soulSha: SHA.test(soulSha) ? soulSha : null,
  };
}

export function employeeSave(employee, persona, edits, { userId, projectId }) {
  const name = oneLine(edits?.name).slice(0, 80);
  if (!name) throw new Error('name_required');
  const role = oneLine(edits?.role).slice(0, 200);
  const does = persona && typeof persona.does === 'string' ? persona.does : employee.does;
  const prompt = persona?.prompt || employee.prompt;
  if (persona?.soulSha) {
    return { path: `/agents/${enc(employee.id)}/persona`, method: 'PUT', body: {
      workspace_id: projectId, user_id: userId, name, role, does: does.trim() || null, prompt: prompt.trim(),
      base_sha: persona.soulSha } };
  }
  return { path: `/agents/${enc(employee.id)}`, method: 'POST', body: {
    user_id: userId, name, role, does: does || null, prompt: prompt || null, scope: employee.scope, skills: employee.skills,
    recommendedConnections: employee.recommendedConnections, successSignal: employee.successSignal } };
}

export function savedEmployee(employee, answer) {
  if (!answer || answer.id !== employee.id) return employee;
  return {
    ...employee,
    name: oneLine(answer.name) || employee.name,
    role: typeof answer.role === 'string' ? oneLine(answer.role) : employee.role,
    does: typeof answer.does === 'string' ? answer.does : employee.does,
    prompt: typeof answer.prompt === 'string' ? answer.prompt : employee.prompt,
    agentPromptVersion: Number(answer.agentPromptVersion) || employee.agentPromptVersion,
  };
}

export function savedSoulSha(answer) {
  const sha = text(answer?.soulSha).toLowerCase();
  return SHA.test(sha) ? sha : null;
}
