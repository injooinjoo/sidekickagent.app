// 웹 맡기기(#8535): 웹 홈 입력칸의 한 턴을 앱 홈 입력칸과 같은 길(POST /chat-relay, 출처 bottom_chat_relay)로 보내고,
// 답이 정해질 때까지 서버가 준 진행(GET /chat-relay/activity)과 업무(GET /runs/{id})를 따라간다.
// 누가 받을지·무엇을 할지는 서버(팀장)가 정한다. 이 모듈은 글을 읽어 아무것도 고르지 않고, 서버가 준 값을 그대로 보인다.
// DOM 은 모른다: delegate-panel.js 가 그린다. 탭 저장값에는 계정·프로젝트·요청 id·글만 두고 토큰은 두지 않는다.
// 진행·업무 묻기는 live-state.js 로 한다(#8572): 같은 턴을 연 탭들 가운데 보이는 탭 하나만 묻고 나머지는 나눠 받는다.
import { UNSUPPORTED_COPY, messageView } from './message-view.js';
import { liveState } from './live-state.js';

export const STORAGE_KEY = 'sidekick-work-delegate';
const SOURCE = 'bottom_chat_relay';
const RUN_SCHEMA = 'canonical_run.v1';
// 첫 요청이 이만큼 답이 없으면 같은 본문·같은 id 로 다시 묻는다(저장된 답이나 '처리 중'이 온다).
export const FIRST_WAIT = 30_000;
export const ACTIVITY_EVERY = 2_000;
export const RUN_EVERY = 3_000;
// '처리 중'을 받은 뒤 진행이 끝을 알려 주지 않아도 이 간격으로 같은 턴을 다시 묻는다.
export const REASK_EVERY = 15_000;
const READ_WAIT = 15_000;
const TERMINAL_RUN = new Set(['completed', 'approval_required', 'failed', 'cancelled']);
export const RUN_CLOSED_COPY = '이 일의 진행은 앱에서 확인해 주세요.';

const text = (value) => (typeof value === 'string' && value.trim()) || '';

export function delegateBody(scope, clientMessageId, message) {
  return { user_id: scope.userId, workspace_id: scope.projectId, message, client_message_id: clientMessageId,
    workspace_context: { source: SOURCE }, run_response_schema: RUN_SCHEMA };
}

// 거절은 웹 문구로 바꾼다. 크레딧 숫자나 안쪽 낱말은 쓰지 않는다. 앱 안 보기에서는 요금제·AI 엔진 링크를 걸지 않는다.
const ENTRY_COPY = {
  beta_access_required: '먼저 내 계정에서 초대 코드를 넣어 입장해 주세요.',
  beta_access_suspended: '지금은 이 계정으로 크루즈를 이용할 수 없어요. 내 계정에서 확인해 주세요.',
  ai_consent_required: '먼저 내 계정에서 AI 처리에 동의해 주세요.',
};
export const NETWORK_COPY = '연결이 끊겼어요. 인터넷 연결을 확인한 뒤 다시 맡겨 주세요.';

export function refusalView(error, { inApp = false } = {}) {
  const link = (href, label, inAppOk = true) => (inApp && !inAppOk ? null : { href, label });
  const code = text(error?.code);
  if (!error || error.network || !error.status) return { text: NETWORK_COPY, link: null };
  switch (error.status) {
    case 401: return { text: '로그인이 끝났어요. 다시 로그인해 주세요.', link: link('/account/', '내 계정에서 로그인') };
    case 428: return { text: ENTRY_COPY[code] || ENTRY_COPY.beta_access_required, link: link('/account/', '내 계정 열기') };
    case 402: return { text: '크레딧이 부족해요. 요금제를 확인해 주세요.', link: link('/membership/', '요금제 보기', false) };
    case 409: return code === 'free_model_consent_required'
      ? { text: '무료 AI를 쓰려면 먼저 사용 동의가 필요해요. 앱에서 동의한 뒤 다시 맡겨 주세요.', link: null }
      : { text: '지금 쓸 AI 엔진을 확인해 주세요.', link: link('/ai/', 'AI 엔진 확인', false) };
    case 429: return { text: '요청이 많아요. 잠시 뒤에 다시 맡겨 주세요.', link: null };
    case 503: return { text: '지금은 점검 중이에요. 잠시 뒤에 다시 맡겨 주세요.', link: null };
    default: return { text: '맡기지 못했어요. 잠시 뒤에 다시 맡겨 주세요.', link: null };
  }
}

// 답 한 말풍선: 누가 썼는지, 글, 파일 이름, 웹에서 못 그리는 것의 한 줄, 글 선택지.
export function answerView(message) {
  if (!message || typeof message !== 'object') return null;
  const base = messageView(message);
  const files = (Array.isArray(message.attachments) ? message.attachments : [])
    .map((file) => text(file?.name) || text(file?.filename)).filter(Boolean);
  const choices = (Array.isArray(message.quickReplyOptions) ? message.quickReplyOptions : [])
    .filter((option) => text(option?.label)).slice(0, 4)
    .map((option) => (option.action_type || option.action || option.route
      ? { label: text(option.label), note: '앱에서 고를 수 있어요.' }
      : { label: text(option.label), send: text(option.text) || text(option.label) }));
  return { author: base.author, text: base.text, files,
    note: base.unsupported ? `${UNSUPPORTED_COPY} ${base.unsupported}` : '', choices };
}

// 진행 묻기(또는 업무의 진행 흐름)에서 지금 한 줄·지금 단계·쓰는 중인 답·맡은 직원 이름.
export function progressView(flow, assignee) {
  const steps = Array.isArray(flow?.steps) ? flow.steps : [];
  const running = [...steps].reverse().find((step) => step?.state === 'running');
  return { line: text(flow?.now?.text), step: text(running?.label), draft: text(flow?.answer_draft?.text),
    who: text(assignee?.name) };
}

// 마크다운 일부만: 줄바꿈·목록·굵게·http(s) 링크. 나머지 링크(/do/·/connect/ 등)는 글로만 남는다.
const INLINE = /\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>()]+[^\s<>().,!?])/g;
const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/;

export function inlinePieces(line) {
  const pieces = [];
  let at = 0;
  for (const match of line.matchAll(INLINE)) {
    if (match.index > at) pieces.push({ text: line.slice(at, match.index) });
    const [, bold, label, target, bare] = match;
    if (bold) pieces.push({ text: bold, bold: true });
    else if (label) pieces.push(/^https?:\/\//.test(target) ? { text: label, href: target } : { text: label });
    else pieces.push({ text: bare, href: bare });
    at = match.index + match[0].length;
  }
  if (at < line.length) pieces.push({ text: line.slice(at) });
  return pieces;
}

export function textBlocks(value) {
  const blocks = [];
  for (const line of text(value).split('\n')) {
    const item = line.match(LIST_ITEM);
    const last = blocks[blocks.length - 1];
    if (item) {
      if (last?.list) last.items.push(inlinePieces(item[1]));
      else blocks.push({ list: true, items: [inlinePieces(item[1])] });
    } else if (!line.trim()) {
      if (last && !last.closed) last.closed = true;
    } else if (last && !last.list && !last.closed) {
      last.lines.push(inlinePieces(line));
    } else {
      blocks.push({ list: false, lines: [inlinePieces(line)] });
    }
  }
  return blocks.map(({ closed, ...block }) => block);
}

// 한 번에 한 턴. request(scope, path, options, timeout) 는 인증을 붙여 부르고 실패를 auth.api 처럼 던진다.
// onChange(view) 는 바뀔 때마다 지금 모습을 받는다.
export function delegateTurn({ window, document, storage, request, onChange, inApp = () => false }) {
  let turn = null;
  let view = { phase: 'idle' };

  const publish = (next) => { view = next; onChange(view); };
  const visible = () => document.visibilityState === 'visible';
  const save = (record) => { try { storage.setItem(STORAGE_KEY, JSON.stringify(record)); } catch { /* 저장 못 해도 이 탭에서는 이어진다 */ } };
  const forget = () => { try { storage.removeItem(STORAGE_KEY); } catch { /* 없음 */ } };
  function stored() {
    try {
      const record = JSON.parse(storage.getItem(STORAGE_KEY) || 'null');
      return record && text(record.id) && text(record.message) && text(record.userId) && text(record.projectId) ? record : null;
    } catch { return null; }
  }

  // 탭 간에 나눌 열쇠: 토큰·계정·프로젝트·턴. 다른 계정이나 다른 턴의 탭과는 나누지 않는다.
  const turnKey = (job) => JSON.stringify([job.scope.token || '', job.scope.userId, job.scope.projectId, job.record.id]);
  const activity = liveState({ window, document, prefix: 'sidekick-delegate-activity', every: ACTIVITY_EVERY,
    read: (job, signal) => call(job, `/chat-relay/activity?${new URLSearchParams({ workspace_id: job.scope.projectId,
      user_id: job.scope.userId, client_message_id: job.record.id })}`, { signal }),
    receive: (job, change) => activityChanged(job, change) });
  const runs = liveState({ window, document, prefix: 'sidekick-delegate-run', every: RUN_EVERY,
    read: (job, signal) => call(job, `/runs/${encodeURIComponent(job.run.run_id)}`, { signal }),
    receive: (job, change) => void runChanged(job, change) });

  function end(job) {
    if (turn !== job) return false;
    window.clearTimeout(job.reaskTimer);
    job.reaskTimer = 0;
    activity.stop();
    runs.stop();
    job.controllers.forEach((controller) => controller.abort());
    job.controllers.clear();
    turn = null;
    return true;
  }

  function update(job, patch) {
    if (turn === job) publish({ ...view, ...patch });
  }

  async function call(job, path, { signal: outer, ...options } = {}, timeout = READ_WAIT) {
    const controller = new window.AbortController();
    if (outer?.aborted) controller.abort();
    else outer?.addEventListener('abort', () => controller.abort(), { once: true });
    job.controllers.add(controller);
    let timedOut = false;
    const timer = window.setTimeout(() => { timedOut = true; controller.abort(); }, timeout);
    try {
      return await request(job.scope, path, { ...options, signal: controller.signal }, timeout);
    } catch (error) {
      if (timedOut) throw Object.assign(new Error('timed_out'), { timedOut: true });
      throw error;
    } finally {
      window.clearTimeout(timer);
      job.controllers.delete(controller);
    }
  }

  function finish(job, patch) {
    if (!end(job)) return;
    forget();
    publish({ ...view, ...patch, phase: 'done', line: '', step: '', draft: '' });
  }

  function refused(job, error) {
    if (!end(job)) return;
    // 연결이 끊긴 턴은 서버가 받았을 수 있다: 같은 id 로 다시 맡길 수 있게 저장값을 둔다. 그 밖의 거절은 턴이 없다.
    const network = Boolean(error?.network || !error?.status);
    if (!network) forget();
    const refusal = refusalView(error, { inApp: inApp() });
    publish({ ...view, phase: 'failed', notice: refusal.text, link: refusal.link, retry: network,
      line: '', step: '', draft: '' });
  }

  async function ask(job) {
    window.clearTimeout(job.reaskTimer);
    job.reaskTimer = 0;
    if (job.asking) return;
    job.asking = true;
    let payload;
    try {
      payload = await call(job, '/chat-relay', { method: 'POST', body: JSON.stringify(job.body) }, FIRST_WAIT);
    } catch (error) {
      job.asking = false;
      if (turn !== job) return;
      if (error?.timedOut) return void ask(job);
      return refused(job, error);
    }
    job.asking = false;
    if (turn !== job) return;
    if (payload?.client_message_id !== job.record.id) return refused(job, { status: 500 });
    if (payload.kind === 'run') return followRun(job, payload);
    if (payload.status === 'processing') {
      job.processing = true;
      update(job, { phase: 'waiting' });
      if (visible()) job.reaskTimer = window.setTimeout(() => ask(job), REASK_EVERY);
      return;
    }
    const answer = answerView(Array.isArray(payload.messages) ? payload.messages[0] : null);
    finish(job, { answer, notice: answer ? '' : '답을 받지 못했어요. 다시 맡겨 주세요.' });
  }

  // 진행은 보조다: 읽기 실패는 live-state 가 간격을 늘려 다시 묻고, 거절되면 진행 줄만 멈춘다(턴은 답 묻기가 끝낸다).
  function activityChanged(job, change) {
    if (turn !== job || job.run || change.kind !== 'snapshot') return;
    const body = change.payload;
    if (body?.client_message_id !== job.record.id) return;
    const progress = progressView(body.flow, body.assignee);
    update(job, { ...progress, who: progress.who || view.who });
    if (job.processing && body.flow?.status === 'completed') {
      activity.stop();
      ask(job);
    }
  }

  async function runAnswer(job, run) {
    try {
      const query = new URLSearchParams({ user_id: job.scope.userId, workspace_id: job.scope.projectId });
      const thread = await call(job, `/threads/${encodeURIComponent(job.run.thread_id)}?${query}`);
      const messages = Array.isArray(thread?.messages) ? thread.messages : [];
      const last = [...messages].reverse().find((message) => message?.s !== 'user');
      return answerView(last) || null;
    } catch {
      const summary = text(run?.normalized_response?.summary);
      return summary ? { author: view.who || 'AI 직원', text: summary, files: [], note: '', choices: [] } : null;
    }
  }

  async function runChanged(job, change) {
    if (turn !== job) return;
    if (change.kind === 'denied') {
      // 로그인이 끝났으면 로그인 문구, 그 밖의 거절(권한 회수·없어짐)은 앱에서 확인하라는 끝맺음.
      if (change.status === 401) return refused(job, { status: 401 });
      return finish(job, { answer: null, notice: RUN_CLOSED_COPY });
    }
    const run = change.payload;
    const status = text(run?.status);
    if (!TERMINAL_RUN.has(status)) return update(job, progressView(run?.progress_flow, null));
    runs.stop();
    if (status === 'completed') {
      const answer = await runAnswer(job, run);
      return finish(job, { answer, notice: answer ? '' : '일을 마쳤어요. 결과는 앱에서 확인해 주세요.' });
    }
    return finish(job, { answer: null, notice: {
      approval_required: '확인 요청이 왔어요. 앱에서 확인해 주세요.',
      failed: '일을 마치지 못했어요. 다시 맡겨 주세요.',
      cancelled: '일이 취소됐어요.',
    }[status] });
  }

  function followRun(job, ack) {
    activity.stop();
    job.run = { run_id: text(ack.run_id), thread_id: text(ack.thread_id) };
    if (!job.run.run_id || !job.run.thread_id) return refused(job, { status: 500 });
    const who = text(ack.assignee?.name) || view.who || 'AI';
    update(job, { phase: 'run', who, notice: `${who} 직원이 일을 시작했어요`, line: '', draft: '' });
    runs.follow(turnKey(job), job);
  }

  function begin(scope, record) {
    const job = { scope, record, body: delegateBody(scope, record.id, record.message), controllers: new Set(),
      reaskTimer: 0, asking: false, processing: false, run: null };
    turn = job;
    publish({ phase: 'sending', message: record.message, who: '', line: '', step: '', draft: '', notice: '',
      link: null, retry: false, answer: null });
    ask(job);
    activity.follow(turnKey(job), job);
  }

  // 탭이 숨으면 다시 묻기를 멈추고(앱 알림이 가도록), 다시 보이면 바로 한 번 묻는다.
  // 진행·업무 묻기의 숨김·다시 보임은 live-state 가 맡는다.
  document.addEventListener('visibilitychange', () => {
    const job = turn;
    if (!job) return;
    window.clearTimeout(job.reaskTimer);
    job.reaskTimer = 0;
    if (visible() && !job.run && job.processing) ask(job);
  });

  return {
    busy: () => Boolean(turn),
    view: () => view,
    start(scope, message) {
      const words = text(message);
      if (turn || !words) return false;
      const record = { userId: scope.userId, projectId: scope.projectId, id: `web:${window.crypto.randomUUID()}`, message: words };
      save(record);
      begin(scope, record);
      return true;
    },
    // 새로고침하거나 프로젝트로 돌아오면 같은 계정·프로젝트의 마지막 턴을 같은 id 로 다시 묻는다.
    resume(scope) {
      const record = stored();
      if (turn || !record || record.userId !== scope.userId || record.projectId !== scope.projectId) return false;
      begin(scope, record);
      return true;
    },
    // 연결이 끊긴 턴을 같은 id·같은 글로 다시 맡긴다.
    retry(scope) {
      return this.resume(scope);
    },
    // 프로젝트를 떠나거나 로그아웃: 묻기를 멈춘다. 저장값은 두어 돌아오면 이어 본다.
    stop() {
      if (turn) end(turn);
      publish({ phase: 'idle' });
    },
  };
}
