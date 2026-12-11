// Poll committed thread snapshots only while a selected thread is visible and online.
const INTERVAL = 12_000;

function scopeKey(scope) {
  return JSON.stringify([scope.token, scope.userId, scope.projectId, scope.threadId]);
}

async function sessionChannelName(window, key) {
  const digest = await window.crypto.subtle.digest('SHA-256', new window.TextEncoder().encode(key));
  const suffix = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return 'sidekick-work-thread:' + suffix;
}

export function threadRefresh({ window, document, poll, receive }) {
  let selected = null;
  let active = null;

  function cancel() {
    const job = active;
    active = null;
    job?.abort.abort();
    job?.channel?.close();
  }

  async function start(immediate) {
    if (!selected || active || document.visibilityState !== 'visible' || window.navigator.onLine === false) return;
    const selection = selected;
    const { captured, key } = selection;
    const job = { abort: new window.AbortController(), channel: null, leader: false };
    const { signal } = job.abort;
    active = job;
    const publish = (update) => {
      if (signal.aborted) return;
      if (update.kind === 'snapshot') selection.latest = update;
      job.channel?.postMessage(update);
    };

    // Keep one foreground poller for this signed-in session, project and thread.
    // A waiting tab takes the lease when its current owner closes or goes to the background.
    const lead = () => new Promise((release) => {
      if (signal.aborted) return release();
      job.leader = true;
      publish(selection.latest);
      let timer;
      const schedule = (delay) => { timer = window.setTimeout(tick, delay); };
      async function tick() {
        try {
          await poll(captured, signal, publish);
        } finally {
          if (!signal.aborted) schedule(INTERVAL);
        }
      }
      signal.addEventListener('abort', () => { window.clearTimeout(timer); release(); }, { once: true });
      schedule(immediate ? 0 : INTERVAL);
    });

    try {
      const locks = window.navigator.locks;
      if (locks && window.BroadcastChannel && window.crypto?.subtle) {
        const name = await sessionChannelName(window, key);
        if (signal.aborted) return;
        job.channel = new window.BroadcastChannel(name);
        job.channel.onmessage = ({ data }) => {
          if (signal.aborted) return;
          if (data?.kind === 'sync') {
            if (job.leader) publish(selection.latest);
          } else {
            receive(captured, data);
          }
        };
        job.channel.postMessage({ kind: 'sync' });
        await locks.request(name, { signal }, lead);
        return;
      }
    } catch {
      // Browsers that restrict these same-origin coordination APIs still refresh their open thread.
      job.channel?.close();
      job.channel = null;
    }
    if (!signal.aborted) await lead();
  }

  function resume() {
    if (document.visibilityState === 'visible' && window.navigator.onLine !== false) void start(true);
    else cancel();
  }

  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  window.addEventListener('offline', cancel);
  return {
    follow(captured, payload) {
      const key = scopeKey(captured);
      const update = { kind: 'snapshot', payload };
      if (selected?.key === key) {
        selected.latest = update;
        active?.channel?.postMessage(update);
        return;
      }
      cancel();
      selected = { captured, key, latest: update };
      void start(false);
    },
    stop() {
      selected = null;
      cancel();
    },
  };
}
