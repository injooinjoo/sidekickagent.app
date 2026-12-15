// The web studio panel (#8578): the results of the open conversation as a list with a kind filter, one result opened
// wide with its versions, drawn by the shared A2UI renderer (a2ui/render.js), and a revision request.
//
//   const studio = mountStudio({ document, window, host, ui, renderer, renderFile, request, scope, current, failed,
//     errorCopy, onSent })
//   studio.show(thread)   a thread work/thread-model reconcileThread checked for this scope (or null to clear)
//
// Drawing, filtering, opening and switching versions send nothing (so no model is ever called by viewing); a file
// signs its own address only when pressed (renderFile, work/attachments.js). A revision request is the ordinary
// conversation send — POST /chat-relay in the same conversation with the server-checked `target` — and nothing else.
import { MEDIA_FILTERS, filterResults, revisionTarget, revisionTurn, threadResults, versionCard } from './results.js';
import { turnWasAccepted } from '../work/thread-model.js';

const TURN_TIMEOUT = 240_000;
export const STUDIO_UNSUPPORTED = '웹에서는 아직 볼 수 없어요.';
const NOT_REVISABLE = '이 결과물은 지금 수정 요청을 받지 않아요.';

export function mountStudio({ document, window, host, ui, renderer, renderFile, request, scope, current, failed, errorCopy,
  onSent = () => {} }) {
  const t = ui?.t || (key => key);
  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(Boolean));
    return node;
  };
  const state = { thread: null, results: [], filter: '', lineageId: '', versionId: '', sending: null };
  // Only keep drafts in this conversation, including the id of an unconfirmed send.
  const drafts = new Map();
  const versionKey = target => JSON.stringify([target.lineageId, target.versionId]);
  let editor = null;
  const status = el('p', { className: 'studio-status' });
  status.setAttribute('role', 'status');
  const filter = el('select', { id: 'studio-filter' });
  filter.append(...MEDIA_FILTERS.map(({ key, label }) => el('option', { value: key, textContent: t(ui && !key ? '전체 보기' : label) })));
  const list = el('ul', { className: 'studio-list' });
  list.setAttribute('aria-label', t('결과물 목록'));
  const detail = el('section', { className: 'studio-detail', hidden: true });
  detail.setAttribute('aria-label', t('결과물 보기'));
  const empty = el('p', { className: 'studio-empty', textContent: t('이 대화에는 아직 결과물이 없어요.'), hidden: true });
  host.classList.add('studio');
  host.replaceChildren(
    el('div', { className: 'studio-side' }, el('label', { htmlFor: 'studio-filter', textContent: t('종류') }), filter, list, empty),
    el('div', { className: 'studio-main' }, detail, status));

  const opened = () => state.results.find((result) => result.lineageId === state.lineageId) || null;
  const openedVersion = (result) => result?.versions.find((version) => version.versionId === state.versionId) || null;

  function drawList() {
    const shown = filterResults(state.results, state.filter);
    if (ui) ui.items(list, 'studio', shown.map(result => ({
      id: result.lineageId, title: result.title, version: result.versions.length > 1 ? result.versions.at(-1).n : null,
    })), state.lineageId, openResult);
    else list.replaceChildren(...shown.map((result) => {
      const latest = result.versions.at(-1);
      const open = el('button', { type: 'button', className: 'studio-item',
        textContent: result.versions.length > 1 ? `${result.title} · 버전 ${latest.n}` : result.title });
      if (result.lineageId === state.lineageId) open.setAttribute('aria-current', 'true');
      open.addEventListener('click', () => openResult(result.lineageId));
      return el('li', {}, open);
    }));
    empty.hidden = shown.length !== 0;
    empty.textContent = t(state.results.length ? '이 종류의 결과물이 없어요.' : '이 대화에는 아직 결과물이 없어요.');
  }

  function drawDetail() {
    const result = opened();
    const version = openedVersion(result);
    detail.hidden = !version;
    if (!version) editor = null;
    if (ui) return ui.result(detail, version && {
      result, version, openVersion, card: renderer.render(versionCard(version), { document }),
      files: version.files.map(renderFile), revision: revisionForm(result, version),
    });
    if (!version) {
      detail.replaceChildren();
      return;
    }
    const versions = el('select', { id: 'studio-version' });
    versions.append(...result.versions.map((item) => el('option', { value: item.versionId,
      textContent: `버전 ${item.n}${item.isLatest ? ' · 최신' : ''}`, selected: item.versionId === version.versionId })));
    versions.addEventListener('change', () => openVersion(versions.value));
    const parts = [el('h3', { className: 'studio-title', textContent: result.title }),
      el('label', { htmlFor: 'studio-version', textContent: t('버전') }), versions,
      renderer.render(versionCard(version), { document })];
    if (version.files.length) {
      const files = el('ul', { className: 'work-files' }, ...version.files.map(renderFile));
      files.setAttribute('aria-label', t('결과 첨부 파일'));
      parts.push(files);
    }
    parts.push(revisionForm(result, version));
    detail.replaceChildren(...parts);
  }

  function revisionForm(result, version) {
    const target = revisionTarget(result, version);
    if (!target) {
      editor = null;
      return el('p', { className: 'work-unsupported', textContent: `${t(STUDIO_UNSUPPORTED)} ${t(NOT_REVISABLE)}` });
    }
    const key = versionKey(target);
    const entry = drafts.get(key);
    const pending = entry?.id ? entry : null;
    // Keep the mounted input (selection and IME composition) during a background refresh.
    if (ui && editor?.key === key && editor.locale === ui.locale && editor.pending === pending && editor.sending === state.sending) {
      editor.target = target;
      return editor.form;
    }
    const draft = el('textarea', { id: 'studio-revision', rows: 3, required: true,
      value: entry?.text || '', readOnly: Boolean(pending) });
    const send = el('button', { type: 'submit', className: 'work-button',
      textContent: t(pending && pending === state.sending ? '보내는 중' : pending ? '다시 보내기' : '수정 요청 보내기') });
    const sync = () => { send.disabled = Boolean(state.sending) || !draft.value.trim(); };
    draft.addEventListener('input', () => {
      if (editor?.form !== form || pending) return;
      if (draft.value) drafts.set(key, { text: draft.value });
      else drafts.delete(key);
      sync();
    });
    sync();
    const form = el('form', { className: 'work-composer studio-revision' },
      el('label', { htmlFor: 'studio-revision', textContent: t('수정 요청') }), draft, send);
    editor = { key, form, target, pending, locale: ui?.locale, sending: state.sending };
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (editor?.form === form) requestRevision(editor.target, draft.value.trim());
    });
    return form;
  }

  async function requestRevision(target, words) {
    const captured = scope();
    const thread = state.thread;
    if (!thread || !words || state.sending || !current(captured)) return;
    // A retry resends the identical request with the identical id; the server owns deduplication.
    const key = versionKey(target);
    const entry = drafts.get(key);
    const pending = entry?.id ? entry : { target, text: words, id: `web:${window.crypto.randomUUID()}` };
    drafts.set(key, pending);
    state.sending = pending;
    drawDetail();
    status.textContent = t('수정 요청을 보내고 있어요.');
    try {
      const body = JSON.stringify(revisionTurn(captured, thread, pending.id, pending.text, pending.target));
      const answer = await request(captured, '/chat-relay', { method: 'POST', body }, TURN_TIMEOUT);
      if (!current(captured) || state.sending !== pending) return;
      if (!turnWasAccepted(answer, captured, pending.id)) throw new Error('invalid_turn_receipt');
      state.sending = null;
      drafts.delete(key);
      drawDetail();
      status.textContent = t('수정 요청을 보냈어요. 새 버전이 오면 여기에 보여요.');
      onSent();
    } catch (error) {
      if (!current(captured) || state.sending !== pending) return;
      state.sending = null;
      drawDetail();
      failed?.(error);
      status.textContent = errorCopy(error, '수정 요청을 확인하지 못했어요. 같은 요청을 다시 보내 주세요.');
    }
  }

  function openVersion(versionId) {
    state.versionId = versionId;
    drawDetail();
  }

  function openResult(lineageId) {
    state.lineageId = lineageId;
    state.versionId = opened()?.versions.at(-1).versionId || '';
    drawList();
    drawDetail();
  }

  function show(thread) {
    const captured = scope();
    if (thread && (thread.id !== captured.threadId || thread.workspace_id !== captured.projectId ||
        thread.user_id !== captured.userId)) throw new Error('invalid_thread_scope');
    if (!thread || !state.thread || thread.id !== state.thread.id || thread.workspace_id !== state.thread.workspace_id ||
        thread.user_id !== state.thread.user_id) {
      Object.assign(state, { lineageId: '', versionId: '', sending: null });
      drafts.clear();
      editor = null;
      status.textContent = '';
    }
    state.thread = thread;
    state.results = thread ? threadResults(thread.messages) : [];
    if (drafts.size || editor) {
      const available = new Set();
      for (const result of state.results) for (const version of result.versions) {
        if (version.revisable) available.add(versionKey({ lineageId: result.lineageId, versionId: version.versionId }));
      }
      for (const key of drafts.keys()) if (!available.has(key)) drafts.delete(key);
      if (editor && !available.has(editor.key)) editor = null;
      if (state.sending && !available.has(versionKey(state.sending.target))) {
        state.sending = null;
        status.textContent = '';
      }
    }
    // A refreshed thread keeps what is open; a version that no longer exists falls back to the newest one.
    if (!opened()) state.lineageId = '';
    if (state.lineageId && !openedVersion(opened())) state.versionId = opened().versions.at(-1).versionId;
    drawList();
    drawDetail();
  }

  filter.addEventListener('change', () => {
    state.filter = filter.value;
    if (state.lineageId && !filterResults(state.results, state.filter).some(row => row.lineageId === state.lineageId)) {
      state.lineageId = '';
      state.versionId = '';
      drawDetail();
    }
    drawList();
  });

  function openReference({ threadId, lineageId, versionId } = {}) {
    if (!state.thread || state.thread.id !== threadId || scope().threadId !== threadId) return false;
    const result = state.results.find(row => row.lineageId === lineageId);
    if (!result) return false;
    const version = versionId === undefined
      ? result.versions.find(item => item.isLatest) || result.versions.at(-1)
      : result.versions.find(item => item.versionId === versionId);
    if (!version) return false;
    if (state.lineageId === lineageId && state.versionId === version.versionId) return true;
    if (!filterResults([result], state.filter).length) filter.value = state.filter = '';
    state.lineageId = lineageId;
    state.versionId = version.versionId;
    drawList();
    drawDetail();
    return true;
  }

  return { show, openReference };
}
