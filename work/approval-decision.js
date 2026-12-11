// The web home's decision on one confirmation request (#8536): 승인 · 수정 요청 · 거절 by approval id, through the same
// POST /approvals/{id} the app's home card uses -- the decision and a note only, never the conversation-card surface
// header or an auth method, so a held external run stays refused by the server (428) exactly as from the app's home.
// The server decides everything; this module reads its stored structure (needs_owner_reason, the pending result's
// approvalId / memoryHoldApproval) and words its answer. Nothing here reads message words to decide anything.
// Text only: every server string is set with textContent, and only an https address becomes a link.
const APPROVAL_ID = /^approval_[a-z0-9_-]{1,120}$/i;
const HTTPS_ADDRESS = /https:\/\/[^\s<>"'`]+/g;
export const NOTE_LIMIT = 1500;
const ENTRY_COPY = {
  beta_access_required: '먼저 내 계정에서 초대 코드를 넣어 입장해 주세요.',
  beta_access_suspended: '지금은 이 계정으로 크루즈를 이용할 수 없어요. 내 계정에서 확인해 주세요.',
  ai_consent_required: '먼저 내 계정에서 AI 처리에 동의해 주세요.',
  entry_required: '먼저 내 계정에서 초대 코드를 넣어 입장해 주세요.',
};
// 08 PENDING 8: an approval the server keeps for the conversation's approval card.
export const HELD_COPY = '이 일은 앱의 대화에서 실행할 내용을 모두 확인한 뒤 승인할 수 있어요.';
export const REJECT_CONFIRM_COPY = '이 일을 멈출까요? 되돌릴 수 없어요';
const UNCHANGED = '아무것도 바뀌지 않았어요.';
const SUCCESS = {
  approved: '승인했어요. 이 일은 완료됐어요.',
  revision_requested: '고칠 점을 전했어요. 같은 일을 다시 하고 있어요.',
  rejected: '이 일을 멈췄어요.',
};
const WAIT_REASON = {
  memory: '기억해 둘 내용의 확인은 앱의 대화에서 해 주세요.',
  approval: '이 대화의 확인 요청은 앱에서 처리해 주세요.',
  routine_step: '루틴 단계 확인은 아직 앱에서만 할 수 있어요.',
  question: '직원의 질문은 아래에 글로 답하거나 앱에서 골라 주세요.',
};

const label = (value, limit = 180) =>
  (typeof value === 'string' && value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, limit)) || '';
const list = (value) => (Array.isArray(value) ? value : []);

function fileNames(message) {
  const names = [
    ...list(message.artifacts).map((artifact) => artifact?.title || artifact?.name),
    ...list(message.attachments).map((file) => file?.name || file?.filename),
    ...list(message.artifactSet?.items).map((artifact) => artifact?.title),
  ].map((name) => label(name)).filter(Boolean);
  return [...new Set(names)].slice(0, 10);
}

/**
 * What the open conversation waits on, from the server's own fields.
 * @returns {null | { kind: 'decide', key, approvalId, title, points, files } | { kind: 'app', reason }}
 */
export function ownerWait(thread) {
  const reason = thread?.needs_owner_reason;
  if (reason === 'routine_step' || reason === 'question') return { kind: 'app', reason: WAIT_REASON[reason] };
  if (reason !== 'approval') return null;
  const message = list(thread.messages).findLast((row) => row?.s === 'result' && row.status === 'pending');
  if (message?.memoryHoldApproval === true) return { kind: 'app', reason: WAIT_REASON.memory };
  const approvalId = message?.approvalId;
  if (typeof approvalId !== 'string' || !APPROVAL_ID.test(approvalId)) return { kind: 'app', reason: WAIT_REASON.approval };
  return {
    kind: 'decide',
    key: `${thread.id}:${approvalId}`,
    approvalId,
    title: label(message.summary, 300) || label(message.resultCard?.title, 300) || '확인 요청',
    points: list(message.items).map((item) => label(item, 500)).filter(Boolean).slice(0, 8),
    files: fileNames(message),
  };
}

/**
 * The decisions the shared contract allows (packages/shared/contracts/approval.json `decision`, generated into
 * /shared-contracts.js). No contract, no decision: the panel offers no button and sends nothing.
 */
export function contractDecisions(contracts) {
  const values = contracts?.approval?.decision;
  return Array.isArray(values) ? values.filter((value) => typeof value === 'string' && value) : [];
}

/** The one request a decision sends: the decision and a note, nothing else. */
export function decisionRequest(approvalId, decision, note = null,
  decisions = contractDecisions(globalThis.SidekickClientContracts)) {
  if (!APPROVAL_ID.test(approvalId ?? '') || !decisions.includes(decision)) throw new Error('invalid_decision');
  const text = decision === 'revision_requested' && typeof note === 'string' ? note.trim().slice(0, NOTE_LIMIT) : '';
  return {
    path: `/approvals/${encodeURIComponent(approvalId)}`,
    init: { method: 'POST', body: JSON.stringify({ decision, user_note: text || null }) },
  };
}

/**
 * How the page answers one decision's result. `reread` asks the page to read the conversation and home again,
 * `holdApproval` keeps only 승인 closed, `signIn` hands the error to the page's sign-out path.
 */
export function decisionOutcome(decision, { answer, error } = {}, { inApp = false, errorCopy } = {}) {
  const decided = (code, next) => ({ text: `${errorCopy({ code })} ${UNCHANGED} ${next}`, reread: true });
  if (!error) {
    if (answer?.status === decision) return { text: SUCCESS[decision], reread: true };
    return decided('approval_already_decided', '대화를 다시 불러왔어요.');
  }
  const status = error.status;
  if (status === 404) return decided('approval_already_decided', '대화를 다시 불러왔어요.');
  if (status === 410) return decided('approval_expired', '필요하면 대화에서 다시 맡겨 주세요.');
  if (status === 409) {
    const line = label(error.detail, 200) || errorCopy(error, '');
    return { text: `${line} ${UNCHANGED}`.trim() };
  }
  if (status === 402) {
    return { text: `${UNCHANGED} ${errorCopy({ status: 402 })}`,
      ...(inApp ? {} : { link: { href: '/membership/', text: '요금제 보기' } }) };
  }
  if (status === 428 && Object.hasOwn(ENTRY_COPY, error.code)) {
    return { text: ENTRY_COPY[error.code], ...(inApp ? {} : { link: { href: '/account/', text: '내 계정 열기' } }) };
  }
  if (status === 428) return { text: HELD_COPY, holdApproval: true };
  if (status === 401 || status === 423) return { text: '다시 로그인한 뒤 눌러 주세요.', signIn: true };
  if (status === 403) return { text: errorCopy({ status: 403 }) };
  if (error.maintenance) return { text: `${UNCHANGED} 점검 중이에요. 잠시 뒤 다시 눌러 주세요.` };
  return { text: `${UNCHANGED} 연결을 확인하고 다시 눌러 주세요.` };
}

/** Text as nodes: only an https address becomes a link, the rest stays text. */
export function textWithLinks(document, text) {
  const nodes = [];
  let at = 0;
  for (const match of text.matchAll(HTTPS_ADDRESS)) {
    const address = match[0].replace(/[).,!?]+$/, '');
    let url = null;
    try { url = new URL(address); } catch { /* stays text */ }
    if (!url || url.protocol !== 'https:' || url.username || url.password) continue;
    if (match.index > at) nodes.push(document.createTextNode(text.slice(at, match.index)));
    const link = Object.assign(document.createElement('a'),
      { href: url.href, textContent: address, rel: 'noopener noreferrer', target: '_blank', referrerPolicy: 'no-referrer' });
    nodes.push(link);
    at = match.index + address.length;
  }
  if (at < text.length) nodes.push(document.createTextNode(text.slice(at)));
  return nodes;
}

/**
 * The decision panel. The page owns its session: `scope()` captures it, `current(captured)` says whether a late answer
 * still belongs to it, `send(captured, request)` sends, `settled()` re-reads, `failed(error, text)` signs out.
 * Call show(thread) after every draw and reset() when the conversation changes.
 */
export function decisionPanel({ document, window, errorCopy, inApp = () => false, scope, current, send, settled, failed }) {
  const element = document.createElement('section');
  element.className = 'work-decision work-composer';
  element.setAttribute('aria-label', '확인 요청');
  element.hidden = true;
  const framed = (() => { try { return window.top !== window.self; } catch { return true; } })();
  const decisions = contractDecisions(window.SidekickClientContracts);
  let wait = null;
  let mode = 'idle';
  let busy = false;
  let holdApproval = false;
  let outcome = null;
  let attempt = 0;

  const make = (tag, props = {}) => Object.assign(document.createElement(tag), props);
  const button = (text, onClick, secondary = true) => {
    const node = make('button', { type: 'button', className: secondary ? 'work-button work-secondary' : 'work-button',
      textContent: text, disabled: busy });
    node.addEventListener('click', onClick);
    return node;
  };

  function draw() {
    const rows = [];
    if (wait?.kind === 'app') {
      rows.push(make('p', { className: 'work-unsupported', textContent: wait.reason }));
    } else if (wait?.kind === 'decide' && !framed) {
      const heading = make('h3', { textContent: wait.title });
      rows.push(heading);
      if (wait.points.length) {
        const points = make('ul');
        points.append(...wait.points.map((point) => {
          const row = make('li');
          row.append(...textWithLinks(document, point));
          return row;
        }));
        rows.push(points);
      }
      if (wait.files.length) {
        const files = make('ul', { className: 'work-files' });
        files.setAttribute('aria-label', '결과 파일');
        files.append(...wait.files.map((name) => make('li', { className: 'work-file', textContent: name })));
        rows.push(files);
      }
      const actions = make('div', { className: 'work-file-actions' });
      if (mode === 'revise') {
        const field = make('label', { htmlFor: 'work-decision-note', textContent: '고칠 점 (비워도 돼요)' });
        const note = make('textarea', { id: 'work-decision-note', rows: 3, maxLength: NOTE_LIMIT, readOnly: busy });
        note.value = element.querySelector('#work-decision-note')?.value || '';
        actions.append(button('고칠 점 보내기', () => decide('revision_requested', note.value), false),
          button('취소', () => { mode = 'idle'; draw(); }));
        rows.push(field, note, actions);
      } else if (mode === 'reject') {
        rows.push(make('p', { textContent: REJECT_CONFIRM_COPY }));
        actions.append(button('멈추기', () => decide('rejected'), false), button('취소', () => { mode = 'idle'; draw(); }));
        rows.push(actions);
      } else {
        if (decisions.includes('approved')) {
          const approve = button('승인', () => decide('approved'), false);
          if (holdApproval) approve.disabled = true;
          actions.append(approve);
        }
        if (decisions.includes('revision_requested')) actions.append(button('수정 요청', () => { mode = 'revise'; draw(); }));
        if (decisions.includes('rejected')) actions.append(button('거절', () => { mode = 'reject'; draw(); }));
        if (actions.childElementCount) rows.push(actions);
      }
    }
    if (outcome || busy) {
      const status = make('p', { className: 'work-status', textContent: busy ? '결정을 보내고 있어요.' : outcome.text });
      status.setAttribute('role', 'status');
      if (!busy && outcome.link) {
        status.append(' ', make('a', { href: outcome.link.href, textContent: outcome.link.text }));
      }
      rows.push(status);
    }
    element.replaceChildren(...rows);
    element.hidden = rows.length === 0;
  }

  async function decide(decision, note = null) {
    if (busy || wait?.kind !== 'decide') return;
    const captured = scope();
    if (!current(captured)) return;
    const key = wait.key;
    const request = decisionRequest(wait.approvalId, decision, note, decisions);
    const mine = ++attempt;
    busy = true;
    outcome = null;
    draw();
    let result;
    try {
      result = { answer: await send(captured, request) };
    } catch (error) {
      result = { error };
    }
    // A late answer for another account, project, conversation or request is dropped.
    if (mine !== attempt || !current(captured) || wait?.key !== key) return;
    busy = false;
    const next = decisionOutcome(decision, result, { inApp: inApp(), errorCopy });
    if (next.signIn) {
      failed(result.error, next.text);
      return;
    }
    if (next.holdApproval) holdApproval = true;
    mode = 'idle';
    outcome = next;
    draw();
    if (next.reread) settled();
  }

  function show(thread) {
    const next = ownerWait(thread);
    // The same request keeps its open form, its lock and its last answer across background redraws.
    if (next?.kind === 'decide' && wait?.kind === 'decide' && next.key === wait.key) return;
    // Another request (or none): a decision still on its way no longer applies. The last answer line stays.
    attempt += 1;
    busy = false;
    mode = 'idle';
    holdApproval = false;
    wait = next;
    draw();
  }

  function reset() {
    attempt += 1;
    wait = null;
    mode = 'idle';
    busy = false;
    holdApproval = false;
    outcome = null;
    draw();
  }

  return { element, show, reset };
}
