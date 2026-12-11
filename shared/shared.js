// /shared/#<token>: one result someone shared by link (#8548). No account, read-only, nothing else of the workspace.
//
// The token lives only after '#', so no request line, Referer or server log ever carries it; this page sends it to the
// API once. The answer is blocks named in packages/shared/contracts/cards.json (the shared card contract, #8543), each
// carrying plain text; they are drawn with createElement and textContent only, never as markup.
export const API_ORIGIN = 'https://api.sidekickagent.app';
export const BLOCKS = ['h1', 'h2', 'h3', 'lead', 'paragraph', 'bullet_list', 'ordered_list', 'quote', 'code', 'divider', 'image', 'file'];
const TOKEN = /^[A-Za-z0-9_-]{22}$/;

export function tokenFrom(hash) {
  const token = String(hash || '').replace(/^#/, '').trim();
  return TOKEN.test(token) ? token : null;
}

export function statusMessage(status) {
  if (status === 410) return '이 링크는 기간이 지나 더 볼 수 없어요. 보낸 사람에게 새 링크를 부탁해 주세요.';
  if (status === 404) return '이 링크로는 볼 수 없어요. 보낸 사람이 링크를 끊었거나 주소가 잘못됐어요.';
  return '지금은 결과를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.';
}

function safeHttps(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' ? url.href : null;
  } catch (_) {
    return null;
  }
}

function textNode(doc, tag, text, className) {
  const node = doc.createElement(tag);
  node.textContent = String(text || '');
  if (className) node.className = className;
  return node;
}

/** One contract block -> one element, or null for a block this page does not draw. */
export function renderBlock(doc, block) {
  const type = block && block.type;
  if (type === 'h1' || type === 'h2' || type === 'h3') return textNode(doc, type, block.text);
  if (type === 'lead') return textNode(doc, 'p', block.text, 'shared-lead');
  if (type === 'paragraph') return textNode(doc, 'p', block.text);
  if (type === 'quote') return textNode(doc, 'blockquote', block.text);
  if (type === 'divider') return doc.createElement('hr');
  if (type === 'code') {
    const pre = doc.createElement('pre');
    pre.appendChild(textNode(doc, 'code', block.text));
    return pre;
  }
  if (type === 'bullet_list' || type === 'ordered_list') {
    const list = doc.createElement(type === 'bullet_list' ? 'ul' : 'ol');
    for (const item of Array.isArray(block.items) ? block.items : []) list.appendChild(textNode(doc, 'li', item));
    return list;
  }
  if (type === 'image') {
    const src = safeHttps(block.url);
    if (!src) return null;
    const image = doc.createElement('img');
    image.setAttribute('src', src);
    image.setAttribute('alt', String(block.alt || block.name || ''));
    image.setAttribute('loading', 'lazy');
    return image;
  }
  if (type === 'file') {
    const href = safeHttps(block.url);
    if (!href) return textNode(doc, 'p', block.name);
    const link = textNode(doc, 'a', block.name || '파일 받기', 'shared-file');
    link.setAttribute('href', href);
    link.setAttribute('rel', 'noopener noreferrer');
    link.setAttribute('target', '_blank');
    return link;
  }
  return null;
}

export function renderBlocks(doc, container, blocks) {
  for (const block of Array.isArray(blocks) ? blocks : []) {
    const node = renderBlock(doc, block);
    if (node) container.appendChild(node);
  }
}

/** Loads the shared result named by the address and draws it; returns what it showed ('artifact' or an HTTP status). */
export async function showShared({ doc, hash, fetchImpl }) {
  const status = doc.getElementById('shared-status');
  const article = doc.getElementById('shared-artifact');
  const token = tokenFrom(hash);
  if (!token) {
    status.textContent = statusMessage(404);
    return 404;
  }
  let response;
  try {
    response = await fetchImpl(`${API_ORIGIN}/shared/${token}`, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
  } catch (_) {
    status.textContent = statusMessage(0);
    return 0;
  }
  if (!response.ok) {
    status.textContent = statusMessage(response.status);
    return response.status;
  }
  const body = await response.json().catch(() => null);
  if (!body || !Array.isArray(body.blocks)) {
    status.textContent = statusMessage(0);
    return 0;
  }
  renderBlocks(doc, article, body.blocks);
  if (body.title) doc.title = `${body.title} · 사이드킥`;
  status.textContent = '';
  status.hidden = true;
  article.hidden = false;
  return 'artifact';
}

if (typeof document !== 'undefined' && document.getElementById('shared-artifact')) {
  void showShared({ doc: document, hash: window.location.hash, fetchImpl: window.fetch.bind(window) });
  window.addEventListener('hashchange', () => window.location.reload());
}
