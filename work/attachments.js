const STORAGE_ORIGIN = 'https://wdjlokfsehsnvcipkods.supabase.co';
const SIGNED_PATH = '/storage/v1/object/sign/';
const ATTACHMENT_ID = /^att_(?:[a-f0-9]{32}|[a-f0-9]{64})$/i;
// 404(지워진 결과물)는 여기 두지 않는다: 앱과 같은 공통 오류 표(errors.json → errorCopy)의 문구를 쓴다(#8573).
const ATTACHMENT_STATUS_COPY = {
  409: '아직 저장하고 있어요. 잠시 뒤 다시 눌러 주세요.',
  503: '지금은 파일을 열 수 없어요. 잠시 후 다시 시도해 주세요.',
};
const PREVIEW_ELEMENTS = new Map([
  ['image/avif', 'img'], ['image/gif', 'img'], ['image/jpeg', 'img'], ['image/png', 'img'], ['image/webp', 'img'],
  ['audio/aac', 'audio'], ['audio/mp4', 'audio'], ['audio/mpeg', 'audio'], ['audio/ogg', 'audio'],
  ['audio/wav', 'audio'], ['audio/x-wav', 'audio'], ['audio/webm', 'audio'],
  ['video/mp4', 'video'], ['video/webm', 'video'],
]);

const KIND_LABELS = { image: '그림', video: '영상', audio: '소리', document: '문서' };
const DOCUMENT_MIME_TYPES = new Set(['application/pdf', 'text/plain', 'text/markdown']);

function label(value, fallback = '') {
  return (typeof value === 'string' && value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 180)) || fallback;
}

// The server's artifact mediaType wins; older results carry only the file's MIME type.
function kindLabel(mediaType, mimeType) {
  const mime = label(mimeType).toLowerCase();
  return KIND_LABELS[label(mediaType) || (DOCUMENT_MIME_TYPES.has(mime) ? 'document' : mime.split('/')[0])] || '파일';
}

function routineOriginals(message, scope) {
  if (message?.s !== 'result' || message.status !== 'completed' || message.artifactSet != null ||
      message.mediaScopeVersion !== 1 || typeof message.runId !== 'string' || !Array.isArray(message.attachments)) return [];
  const files = new Map();
  for (const file of message.attachments) {
    const id = file?.attachmentId;
    if (typeof id !== 'string' || !ATTACHMENT_ID.test(id) || file.id !== id || file.mediaScopeVersion !== 1 ||
        file.runId !== message.runId || file.eventId !== `${message.runId}:assistant` ||
        file.userId !== scope.userId || file.workspaceId !== scope.projectId || file.threadId !== scope.threadId ||
        typeof file.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(file.sha256)) continue;
    files.set(id, { id, name: label(file.name, '첨부 파일'), download: true, kind: kindLabel('', file.mimeType),
      tag: PREVIEW_ELEMENTS.get(label(file.mimeType).toLowerCase()) });
  }
  return [...files.values()];
}

// 앱(data/artifactSet)과 같은 최신 규칙: 서버가 최신이라고 표시한 버전이 먼저, 그다음 번호가 큰 버전. 출력본마다 따로 고른다.
const newer = (a, b) => (a.version.isLatest === true) !== (b.version.isLatest === true)
  ? a.version.isLatest === true : a.version.n > b.version.n;
const latestKey = (artifact) => JSON.stringify([artifact.lineageId, artifact.variant?.key ?? 'default']);

export function threadAttachmentRows(messages, scope) {
  const candidates = [];
  const latest = new Map();
  const rows = new Map();
  for (const message of messages) {
    const set = message?.artifactSet;
    if (message?.s !== 'result') continue;
    if (set?.v !== 1 || !Array.isArray(set.items)) {
      const originals = routineOriginals(message, scope);
      if (originals.length) rows.set(message, originals);
      continue;
    }
    for (const artifact of set.items) {
      const version = artifact?.version;
      if (artifact?.v !== 1 || !Number.isSafeInteger(version?.n) || version.n < 1 ||
          !label(artifact.lineageId) || !label(artifact.versionId)) continue;
      const previous = latest.get(latestKey(artifact));
      if (!previous || newer(artifact, previous)) latest.set(latestKey(artifact), artifact);
      candidates.push({ message, artifact });
    }
  }
  const seen = new Set();
  for (const { message, artifact } of candidates) {
    if (latest.get(latestKey(artifact)).versionId !== artifact.versionId ||
        !['ready', 'stale'].includes(artifact.status) || !Array.isArray(artifact.files)) continue;
    const caps = Array.isArray(artifact.capabilities) ? artifact.capabilities : [];
    const known = new Map((Array.isArray(message.attachments) ? message.attachments : [])
      .map((file) => [file?.attachmentId || file?.id, file]));
    for (const file of artifact.files) {
      const id = file?.attachmentId;
      if (file?.role !== 'original' || typeof id !== 'string' || !ATTACHMENT_ID.test(id)) continue;
      const tag = caps.includes('view') ? PREVIEW_ELEMENTS.get(label(file.mimeType).toLowerCase()) : '';
      const download = caps.includes('download');
      if (!tag && !download) continue;
      const key = JSON.stringify([artifact.lineageId, artifact.versionId, artifact.variant?.key, id]);
      if (seen.has(key)) continue;
      seen.add(key);
      const files = rows.get(message) || [];
      const attachment = known.get(id);
      const name = label(attachment?.name || attachment?.filename, label(file.name));
      const output = label(artifact.title, '첨부 파일');
      const variant = artifact.variant?.key !== 'default' ? label(artifact.variant?.label) : '';
      files.push({ id, tag, download, versionId: artifact.versionId, kind: kindLabel(artifact.mediaType, file.mimeType),
        name: name || (artifact.files.length === 1 ? output : `${output} ${files.length + 1}`),
        version: [`버전 ${artifact.version.n}`, variant].filter(Boolean).join(' · ') });
      rows.set(message, files);
    }
  }
  return rows;
}

function signedAttachment(response, download) {
  const raw = response?.url;
  const expires = response?.expires_in;
  if (typeof raw !== 'string' || raw.length > 8192 || !Number.isSafeInteger(expires) || expires < 1 || expires > 900) {
    throw new Error('invalid_attachment_url');
  }
  const url = new URL(raw);
  const path = decodeURIComponent(url.pathname);
  const tokens = url.searchParams.getAll('token');
  const names = url.searchParams.getAll('download');
  if (url.origin !== STORAGE_ORIGIN || url.username || url.password || url.hash || !path.startsWith(SIGNED_PATH) ||
      path.slice(SIGNED_PATH.length).split('/').length < 2 ||
      path.split('/').slice(1).some((part) => !part || part === '.' || part === '..') ||
      /[\\\u0000-\u001f\u007f]/.test(path) || tokens.length !== 1 || !tokens[0] ||
      names.length !== Number(download) || (download && !names[0]) ||
      [...url.searchParams.keys()].some((key) => key !== 'token' && key !== 'download')) {
    throw new Error('invalid_attachment_url');
  }
  return { url: url.href, expires };
}

/** 결과 파일을 열거나 내려받지 못했을 때의 한 줄. 화면 고유 문구 → 연결 끊김 → 공통 오류 표 순서. */
export function attachmentErrorCopy(error, { fallback, errorCopy, networkCopy = '' }) {
  return ATTACHMENT_STATUS_COPY[error?.status] || (error?.network && networkCopy) || errorCopy(error, fallback);
}

export function attachmentView({ document, window, scope, current, sign, errorCopy, failed, networkCopy, deletionCopy }) {
  let active = null;

  function close() {
    const prior = active;
    active = null;
    if (!prior) return;
    window.clearTimeout(prior.timer);
    if (prior.media) {
      prior.media.pause?.();
      prior.media.removeAttribute('src');
      prior.media.load?.();
      prior.media.remove();
    }
    prior.button.disabled = false;
    if (!prior.download) {
      prior.button.textContent = '미리보기';
      prior.button.setAttribute('aria-expanded', 'false');
    }
    prior.status.textContent = '';
  }

  function render(file) {
    const row = document.createElement('li');
    row.className = 'work-file';
    if (file.versionId) row.dataset.versionId = file.versionId;
    const title = document.createElement('strong');
    title.textContent = file.name;
    row.append(title);
    const details = [file.kind, file.version].filter(Boolean).join(' · ');
    if (details) {
      const version = document.createElement('small');
      version.textContent = details;
      row.append(version);
    }
    if (!file.tag && file.download) {
      const hint = document.createElement('small');
      hint.textContent = '여기서는 볼 수 없어요. 내려받아 주세요.';
      row.append(hint);
    }
    const actions = document.createElement('div');
    actions.className = 'work-file-actions';
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    row.append(actions, status);

    async function select(button, download) {
      if (active?.button === button) {
        close();
        return;
      }
      const captured = scope();
      if (!row.isConnected || !current(captured)) return;
      close();
      const action = { button, download, status };
      active = action;
      const stillActive = () => active === action && row.isConnected && current(captured);
      status.textContent = '첨부 파일을 확인하고 있어요.';
      if (download) button.disabled = true;
      else button.textContent = '미리보기 닫기';
      try {
        const response = await sign(captured, file.id, download);
        if (!stillActive()) return;
        const { url, expires } = signedAttachment(response, download);
        if (download) {
          const link = document.createElement('a');
          link.href = url;
          link.download = '';
          link.rel = 'noreferrer';
          link.referrerPolicy = 'no-referrer';
          row.append(link);
          link.click();
          link.remove();
          close();
          return;
        }
        const media = document.createElement(file.tag);
        media.className = 'work-file-preview';
        if (file.tag === 'img') {
          media.alt = file.name;
          media.referrerPolicy = 'no-referrer';
        } else {
          media.controls = true;
          media.preload = 'metadata';
          media.playsInline = true;
          media.setAttribute('aria-label', file.name);
        }
        function expire(text) {
          if (!stillActive()) return;
          close();
          status.textContent = text;
        }
        media.addEventListener('error', () => expire('미리보기를 열지 못했어요. 다시 시도해 주세요.'), { once: true });
        action.media = media;
        action.timer = window.setTimeout(() => expire('미리보기가 만료됐어요. 다시 열어 주세요.'), expires * 1000);
        status.textContent = '';
        button.setAttribute('aria-expanded', 'true');
        media.src = url;
        row.append(media);
      } catch (error) {
        if (!stillActive()) return;
        close();
        const fallback = download ? '다운로드를 시작하지 못했어요. 다시 시도해 주세요.' : '미리보기를 열지 못했어요. 다시 시도해 주세요.';
        if (error?.status === 401 || error?.status === 423) {
          failed(error, error.status === 423 ? deletionCopy || fallback : fallback);
        } else {
          status.textContent = attachmentErrorCopy(error, { fallback, errorCopy, networkCopy });
        }
      }
    }

    function addButton(text, download) {
      const button = document.createElement('button');
      button.className = 'work-button work-secondary';
      button.type = 'button';
      button.textContent = text;
      if (!download) button.setAttribute('aria-expanded', 'false');
      button.addEventListener('click', () => select(button, download));
      actions.append(button);
    }
    if (file.tag) addButton('미리보기', false);
    if (file.download) addButton('다운로드', true);
    return row;
  }

  return { close, render };
}
