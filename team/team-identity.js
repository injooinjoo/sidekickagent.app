// An employee's identity on the web (#8579 over #8545): the state the server computed and the voice, read from
// GET /employees/{id}, the voices the server offers (GET /employees/voices), and the app's own voice change
// (POST /employees/{id}/identity). Pure: paths, answers checked against the opened employee, and the save request.
//
//   identityPath(agentId, scope)            GET /employees/{id}?workspace_id=&user_id=
//   identityFromResponse(body, agentId)     { state, voice } or null (another employee's answer, unknown shape)
//   VOICES_PATH / voicesFromResponse(body)  [{ id, manner, gender }] in the server's order, no duplicates
//   voiceSave(agentId, voiceId, scope)      { path, method, body } — the body the app sends (data/api/employeeIdentity.js)
//   stateLine(state)                        the app's office words for the server's state (officeCopy officeStateLabel)
//
// The state is never guessed here: an unknown value reads as idle, as in the app (data/employeeIdentity.js).

export const IDENTITY_SCHEMA = 'employee_identity.v1';
export const VOICES_PATH = '/employees/voices';
const STATES = Object.freeze({ idle: '쉬는 중', working: '작업 중', approval: '확인 요청', report: '방금 끝냈어요' });

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const enc = encodeURIComponent;

// The roster row carries { voice, manner, gender }, identity and the voice list carry { id, manner, gender }.
export function voiceFrom(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = text(raw.id) || text(raw.voice);
  const manner = text(raw.manner);
  return id && manner ? { id, manner, gender: text(raw.gender) } : null;
}

export function identityPath(agentId, { userId, projectId }) {
  return `/employees/${enc(agentId)}?workspace_id=${enc(projectId)}&user_id=${enc(userId)}`;
}

export function identityFromResponse(body, agentId) {
  if (!body || body.schema !== IDENTITY_SCHEMA || body.agentId !== agentId) return null;
  return { state: Object.hasOwn(STATES, body.state) ? body.state : 'idle', voice: voiceFrom(body.voice) };
}

export function voicesFromResponse(body) {
  const seen = new Set();
  return (Array.isArray(body?.voices) ? body.voices : []).map(voiceFrom).filter((voice) => {
    if (!voice || seen.has(voice.id)) return false;
    seen.add(voice.id);
    return true;
  });
}

export function voiceSave(agentId, voiceId, { userId, projectId }) {
  const voice = text(voiceId);
  if (!voice) throw new Error('voice_required');
  return { path: `/employees/${enc(agentId)}/identity`, method: 'POST',
    body: { workspace_id: projectId, user_id: userId, voice_id: voice } };
}

export function stateLine(state) {
  return STATES[state] || STATES.idle;
}
