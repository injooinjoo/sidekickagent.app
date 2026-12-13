// What the web shell's left list (shell.js, #8786) shows, in the app's order. Pure: no DOM, no fetch.
//
// The app's left project menu (WorkspaceSwitcherSheet presentation="menu") stands 나의 크루즈 first, then 회사·프로젝트.
// Under the open project the web adds what the app reaches from its home: the team lead's conversation, each employee's
// own conversation (DM, a thread row with direct_agent_id), then the other conversations.
//
//   rosterFrom(body, projectId)       the project's active employees [{ id, name, role }] from
//                                      GET /workspaces/{project}/employees (the app's roster); [] for another project
//   leadOf(employees)                 the team lead, the app's own rule (apps/mobile/app/data/projectLead.js leadEmployeeOf,
//                                      the server's team_lead.lead_of): the first whose role is a lead seat, else the first
//   conversationSections(threads, employees)
//                                      [{ key, label, rows: [{ id, title, detail? }] }] — 팀 (팀장 first, then each
//                                      employee's own conversation) · 작업과 대화 (README decision 26), empty ones left out

// home-panels.js tells the shell the team panel's roster answer through this document event: { scope, body }.
export const ROSTER_EVENT = 'work:roster';
// The app's one name for the list of work and conversations (README decision 26).
export const THREADS_LABEL = '작업과 대화';

// The same reading of a lead seat as projectLead.LEAD_SEAT_TEXT (and the server's home_chat_routing LEAD line).
const LEAD_SEAT_TEXT = /(?<![A-Za-z])PM(?![A-Za-z])|매니저|총괄|리드|(?<![a-zA-Z])[Ll][Ee][Aa][Dd](?![a-zA-Z])/;
const RETIRED = /^(archived|deleted|removed|retired|disabled|inactive|merged)$/;
const oneLine = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

export function rosterFrom(body, projectId) {
  if (!body || body.workspaceId !== projectId || !Array.isArray(body.employees)) return [];
  return body.employees
    .filter((row) => row && typeof row.id === 'string' && row.id && row.workspace_id === projectId &&
      !RETIRED.test(oneLine(row.status).toLowerCase()))
    .map((row) => ({ id: row.id, name: oneLine(row.name), role: oneLine(row.role) }));
}

export function leadOf(employees) {
  const staff = Array.isArray(employees) ? employees.filter(Boolean) : [];
  return staff.find((employee) => LEAD_SEAT_TEXT.test(oneLine(employee.role))) || staff[0] || null;
}

// threads: [{ id, title, agent? }] in the server's order (newest first). A DM is named by its employee when the roster
// knows them; an employee the roster does not know (left the team, or the roster could not be read) keeps the
// conversation's own title under 직원.
export function conversationSections(threads, employees = []) {
  const rows = Array.isArray(threads) ? threads.filter((row) => row && row.id) : [];
  const staff = Array.isArray(employees) ? employees : [];
  const lead = leadOf(staff);
  const dmOf = new Map(rows.filter((row) => row.agent).map((row) => [row.agent, row]));
  const dmRow = (employee, thread) => ({ id: thread.id, title: employee?.name || thread.title || '대화', agent: thread.agent,
    ...(employee?.role ? { detail: employee.role } : {}) });
  const leadRows = lead && dmOf.has(lead.id) ? [{ ...dmRow(lead, dmOf.get(lead.id)), detail: '팀장' }] : [];
  const known = new Set(staff.map((employee) => employee.id));
  const staffRows = [
    ...staff.filter((employee) => employee !== lead && dmOf.has(employee.id)).map((employee) => dmRow(employee, dmOf.get(employee.id))),
    ...rows.filter((row) => row.agent && !known.has(row.agent)).map((row) => dmRow(null, row)),
  ];
  const others = rows.filter((row) => !row.agent).map((row) => ({ id: row.id, title: row.title || '대화' }));
  return [
    { key: 'team', label: '팀', rows: [...leadRows, ...staffRows] },
    { key: 'threads', label: THREADS_LABEL, rows: others },
  ].filter((section) => section.rows.length);
}

// ── Faces and status lines (the app's rules, ported; pure) ──────────────────────────────────────────────────────────
//
//   STATES_EVENT / statesPath(scope)     GET /employees/states — the app's one read of every employee's state and look
//   statesFrom(body)                     Map agentId → { state, character? } (employee_states.v1)
//   charactersFor(employees, states)     Map id → character key: the person's choice (avatarState), else the roster
//                                        assignment, else the seed — apps/mobile/app/data/employeeAppearance.js
//   characterImage(key)                  the app's still of that character, shipped under /work/img/characters/
//   employeeLine(employee, { state, thread, lead })   { text, tone? } — employeeStatusPresentation.employeeOfficeStatusLine
//   threadLine(thread)                   { text, tone } | null — 확인 필요 / what is being done now

export const CHARACTERS = Object.freeze(['01-idea', '02-plan', '03-record', '04-organize', '05-cheer',
  '06-inspire', '07-focus', '08-explore', '09-remind']);
const IDENTITY_STATES = ['idle', 'working', 'approval', 'report'];
export const NEEDS_OWNER_LINE = '대표님 확인을 기다리는 중';
export const WORKING_LINE = '작업 진행 중';
const QUIET_KINDS = new Set(['idle', 'completed', 'approval', 'blocked']);
const UNSAFE_ACTIVITY = /(agent_|run_|thread_|https?:\/\/|[{}<>]|traceback|exception)/i;

export function statesPath({ userId, projectId }) {
  return `/employees/states?workspace_id=${encodeURIComponent(projectId)}&user_id=${encodeURIComponent(userId)}`;
}

export function seedOf(key) {
  const value = oneLine(key);
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) hash = (hash * 31 + value.charCodeAt(index)) | 0;
  return Math.abs(hash);
}

function chosenCharacter(look) {
  if (!look || typeof look !== 'object') return null;
  const keys = new Set(IDENTITY_STATES.map((state) => oneLine(look[state]).split(':')[0]));
  const [only] = keys;
  return keys.size === 1 && CHARACTERS.includes(only) ? only : null;
}

export function statesFrom(body) {
  const out = new Map();
  if (!body || body.schema !== 'employee_states.v1' || !Array.isArray(body.employees)) return out;
  for (const row of body.employees) {
    if (!row || typeof row.agentId !== 'string' || !row.agentId) continue;
    const character = chosenCharacter(row.avatarState);
    out.set(row.agentId, { state: IDENTITY_STATES.includes(row.state) ? row.state : 'idle', ...(character ? { character } : {}) });
  }
  return out;
}

export function charactersFor(employees, states = new Map()) {
  const ids = [...new Set((Array.isArray(employees) ? employees : []).map((employee) => oneLine(employee?.id)).filter(Boolean))].sort();
  const counts = CHARACTERS.map(() => 0);
  const out = new Map();
  for (const id of ids) {
    const minimum = Math.min(...counts);
    let index = seedOf(id) % CHARACTERS.length;
    while (counts[index] !== minimum) index = (index + 1) % counts.length;
    counts[index] += 1;
    out.set(id, states.get(id)?.character || CHARACTERS[index]);
  }
  return out;
}

export function characterImage(key) {
  return CHARACTERS.includes(key) ? `/work/img/characters/${key}.png` : '';
}

function activityOf(thread) {
  const summary = oneLine(thread?.activity);
  if (!summary || summary.length > 60 || UNSAFE_ACTIVITY.test(summary) || !/[가-힣]/.test(summary)) return '';
  return summary;
}
const activeThread = (thread) => Boolean(thread?.activityKind) && !QUIET_KINDS.has(thread.activityKind);

export function employeeLine(employee, { state = 'idle', thread = null, lead = false, t = key => key } = {}) {
  if (thread?.needsOwner || state === 'approval') return { text: t(NEEDS_OWNER_LINE), tone: 'attention' };
  if (state === 'working' || activeThread(thread)) {
    return { text: (activeThread(thread) && activityOf(thread)) || t(WORKING_LINE), tone: 'working' };
  }
  return { text: lead ? t('팀장') : oneLine(employee?.role) || t('대기 중') };
}

export function threadLine(thread, t = key => key) {
  if (thread?.needsOwner) return { text: t('확인 필요'), tone: 'attention' };
  if (activeThread(thread)) return { text: activityOf(thread) || t('진행 중'), tone: 'working' };
  return null;
}
