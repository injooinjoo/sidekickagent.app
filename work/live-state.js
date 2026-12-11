// 웹 실시간 상태(#8572): 같은 브라우저에서 같은 계정·같은 대상을 연 탭들이 서버 상태를 한 번만 읽고 나눠 본다.
//
// 웹 1단계의 연결 방식 (2026-12-11 결정: 폴링으로 출시, 실시간은 필요가 측정된 화면에만)
//   화면                         방식                               읽는 길
//   웹 홈 목록(/work/)            한 번 읽고, 1분 넘게 숨었다 돌아오면 다시 읽기(work.js)  GET /threads, /project-activity
//   열린 대화                     폴링 12초, 탭 간 공유(thread-refresh.js)  GET /threads/{id} (ETag)
//   맡긴 일 진행·답(#8535)        폴링, 탭 간 공유(이 모듈)            GET /chat-relay/activity, GET /runs/{id}
//   WebSocket(/runs/{id}/stream)  웹에서 쓰지 않음                   -
//
// 규칙
// - 읽는 것은 서버의 '지금 모습'(스냅샷)이다. 끊겼다 다시 이어지면 지금 모습을 한 번 더 읽어 덮으므로,
//   따로 되살릴 '누락 이벤트'가 없다(이벤트를 이어 받지 않는다).
// - 같은 열쇠(토큰·계정·프로젝트·대상)를 연 탭들 가운데 보이는 탭 하나만 읽고(navigator.locks), 받은 모습을
//   BroadcastChannel 로 나머지 탭에 준다. 채널 이름에는 열쇠의 SHA-256 만 쓴다(토큰을 이름에 두지 않는다).
// - 숨은 탭·오프라인 탭은 읽지 않는다. 읽던 탭이 숨으면 보이는 다른 탭이 이어 읽되, 마지막 모습이 아직 새것이면
//   그만큼 기다린다(넘겨받을 때 두 번 읽지 않는다). 다시 온라인이 되면 오래된 모습을 곧바로 다시 읽는다.
// - 연결이 실패하면 간격을 두 배씩 늘려(최대 MAX_BACKOFF) 다시 묻는다.
// - 서버가 401·403·404·423 으로 거절하면(로그인 끝·권한 회수) 모든 탭이 'denied' 를 받고 읽기를 멈춘다.
// - 이 API 가 없는 브라우저에서는 탭마다 혼자 읽는다.
//
// DOM 을 모른다. read(captured, signal) 은 인증을 붙여 읽고 실패를 { status } 로 던진다.
// receive(captured, update) 는 모든 탭(읽은 탭 포함)에서 { kind: 'snapshot', payload, at } 또는
// { kind: 'denied', status } 를 받는다. 같은 모습이 두 번 오면 한 번만 받는다.

export const DENIED_STATUSES = Object.freeze([401, 403, 404, 423]);
export const MAX_BACKOFF = 60_000;

export async function liveChannelName(window, prefix, key) {
  const digest = await window.crypto.subtle.digest('SHA-256', new window.TextEncoder().encode(key));
  return `${prefix}:${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

export function liveState({ window, document, prefix, every, read, receive }) {
  let followed = null;
  let active = null;

  const usable = () => document.visibilityState === 'visible' && window.navigator.onLine !== false;

  function stop() {
    followed = null;
    cancel();
  }

  function deliver(selection, update) {
    if (followed !== selection || !update) return;
    if (update.kind === 'snapshot') {
      if (selection.latest && !(update.at > selection.latest.at)) return;
      selection.latest = update;
      receive(selection.captured, update);
    } else if (update.kind === 'denied') {
      stop();
      receive(selection.captured, update);
    }
  }

  function cancel() {
    const job = active;
    active = null;
    job?.abort.abort();
    job?.channel?.close();
  }

  async function start() {
    if (!followed || active || !usable()) return;
    const selection = followed;
    const job = { abort: new window.AbortController(), channel: null };
    const { signal } = job.abort;
    active = job;
    const share = (update) => {
      if (!signal.aborted) job.channel?.postMessage(update);
    };

    const lead = () => new Promise((release) => {
      if (signal.aborted) return release();
      job.leader = true;
      if (selection.latest) share(selection.latest);
      let timer = 0;
      let failures = 0;
      async function tick() {
        timer = 0;
        let delay = every;
        try {
          const payload = await read(selection.captured, signal);
          if (signal.aborted) return;
          failures = 0;
          const update = { kind: 'snapshot', payload, at: window.Date.now() };
          share(update);
          deliver(selection, update);
        } catch (error) {
          if (signal.aborted) return;
          if (DENIED_STATUSES.includes(error?.status)) {
            const update = { kind: 'denied', status: error.status };
            share(update);
            return deliver(selection, update);
          }
          failures += 1;
          delay = Math.min(every * 2 ** failures, MAX_BACKOFF);
        }
        if (!signal.aborted) timer = window.setTimeout(tick, delay);
      }
      signal.addEventListener('abort', () => { window.clearTimeout(timer); release(); }, { once: true });
      const age = selection.latest ? window.Date.now() - selection.latest.at : Infinity;
      timer = window.setTimeout(tick, Math.max(0, every - age));
    });

    try {
      const locks = window.navigator.locks;
      if (locks && window.BroadcastChannel && window.crypto?.subtle) {
        const name = await liveChannelName(window, prefix, selection.key);
        if (signal.aborted) return;
        job.channel = new window.BroadcastChannel(name);
        job.channel.onmessage = ({ data }) => {
          if (signal.aborted) return;
          if (data?.kind === 'sync') {
            if (job.leader && selection.latest) share(selection.latest);
          } else {
            deliver(selection, data);
          }
        };
        job.channel.postMessage({ kind: 'sync' });
        await locks.request(name, { signal }, lead);
        return;
      }
    } catch {
      job.channel?.close();
      job.channel = null;
    }
    if (!signal.aborted) await lead();
  }

  function resume() {
    if (usable()) void start();
    else cancel();
  }

  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  window.addEventListener('offline', cancel);

  return {
    // key 는 토큰·계정·프로젝트·대상을 모두 담아야 한다: 다른 계정의 탭과 나누지 않는다.
    follow(key, captured, payload) {
      if (followed?.key === key) return;
      cancel();
      followed = { key, captured, latest: payload === undefined ? null : { kind: 'snapshot', payload, at: window.Date.now() } };
      void start();
    },
    stop,
    following: () => followed?.key || null,
  };
}
