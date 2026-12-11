// The results (artifacts) of one conversation as the web studio shows them (#8578): every lineage the server put in the
// thread read's result messages (artifactSet v1), each with all the versions the app shows, newest version last.
// Everything comes from the server's own values (lineageId, versionId, version.n, capabilities, files); nothing here
// reads a title or text to decide anything, and nothing here sends a request.
import { threadAttachmentRows } from '../work/attachments.js';
import { turnBody } from '../work/thread-model.js';

// The server's mediaType values; anything else is "글·기타". Only the filter's words live here.
export const MEDIA_FILTERS = Object.freeze([
  { key: '', label: '전체' },
  { key: 'video', label: '영상' },
  { key: 'audio', label: '소리' },
  { key: 'image', label: '그림' },
  { key: 'other', label: '글·기타' },
]);
const MEDIA_KEYS = new Set(['video', 'audio', 'image']);
const TARGET_LABEL_MAX = 120; // threads/artifacts.py resolve_target

const text = (value) => (typeof value === 'string' && value.trim()) || '';

export function mediaKey(result) {
  return MEDIA_KEYS.has(result.mediaType) ? result.mediaType : 'other';
}

/**
 * messages: a scope-checked thread's messages (work/thread-model reconcileThread).
 * → [{ lineageId, title, mediaType, versions: [{ n, versionId, isLatest, status, revisable, previewText, surface,
 *      card, files }] }] in the order each result first appears, versions by n.
 */
// The same file rows the conversation view draws (attachments.js), for exactly this version: attachments.js keeps the
// latest version only, so the one version is handed over as the latest of a one-item set.
function versionFiles(message, item) {
  const single = { ...message, artifactSet: { v: 1, items: [{ ...item, version: { ...item.version, isLatest: true } }] } };
  return threadAttachmentRows([single], {}).get(single) || [];
}

export function threadResults(messages) {
  const results = new Map();
  for (const message of messages) {
    const set = message?.artifactSet;
    if (message?.s !== 'result' || set?.v !== 1 || !Array.isArray(set.items)) continue;
    for (const item of set.items) {
      const n = item?.version?.n;
      if (item?.v !== 1 || !text(item.lineageId) || !text(item.versionId) || !Number.isSafeInteger(n) || n < 1) continue;
      const result = results.get(item.lineageId) || { lineageId: item.lineageId, versions: new Map() };
      results.set(item.lineageId, result);
      if (result.versions.has(item.versionId)) continue;
      const capabilities = Array.isArray(item.capabilities) ? item.capabilities : [];
      const card = message.resultCard && typeof message.resultCard === 'object' ? message.resultCard : null;
      result.versions.set(item.versionId, {
        n, versionId: item.versionId, isLatest: item.version.isLatest === true, status: text(item.status),
        title: text(item.title) || '결과물', mediaType: text(item.mediaType),
        revisable: capabilities.includes('revise'), previewText: text(item.preview?.text),
        surface: item.surface && typeof item.surface === 'object' ? item.surface : null,
        card: Array.isArray(card?.blocks) ? card : null,
        files: versionFiles(message, item),
      });
    }
  }
  return [...results.values()].map(({ lineageId, versions }) => {
    const ordered = [...versions.values()].sort((a, b) => a.n - b.n);
    const shown = ordered.find((version) => version.isLatest) || ordered.at(-1);
    return { lineageId, title: shown.title, mediaType: shown.mediaType, versions: ordered };
  });
}

export function filterResults(results, key) {
  return key ? results.filter((result) => mediaKey(result) === key) : results;
}

/** What render.js draws for one version: the server's storyboard surface, else the run's result card. */
export function versionCard(version) {
  if (version.surface) return { createSurface: version.surface };
  return { title: version.title, summary: version.previewText || text(version.card?.summary),
    blocks: version.card?.blocks || [] };
}

/** The revision target /chat-relay checks against this conversation (resolve_target), or null when not revisable. */
export function revisionTarget(result, version) {
  if (!version?.revisable) return null;
  const mark = version.isLatest ? '' : ` (버전 ${version.n})`;
  const label = `${version.title.slice(0, TARGET_LABEL_MAX - mark.length)}${mark}`;
  return { lineageId: result.lineageId, versionId: version.versionId, label };
}

/** The ordinary conversation send (work/thread-model turnBody) with the revision target — no new run path. */
export function revisionTurn(scope, thread, clientMessageId, message, target) {
  return { ...turnBody(scope, thread, clientMessageId, message), target };
}
