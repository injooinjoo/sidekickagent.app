// An ended call reads as one '통화 끝남' card on the web too, the same rule as the app (owner 2026-12-11, #8710;
// app: apps/mobile/app/data/callTranscriptFold.js). During a call the server writes one conversation line per turn,
// voice-call-<call>-u<n> (person) / -a<n> (employee), and at the end may add voice-call-<call>-summary.
//   - Folding is display only: stored lines are never changed or removed.
//   - Other lines written during the call (work, decisions) are not folded; they stay in place below the card.
//   - The card shows the server's summary line, or the call's first few lines when there is none. No word rules.
// Text only: every string is set with textContent, so nothing in a message becomes markup or a link.
const LINE = /^voice-call-(.+)-(u|a)(\d+)$/;
const SUMMARY = /^voice-call-(.+)-summary$/;
const FALLBACK_LINES = 3;

const textOf = (message) => (typeof message?.c === 'string' ? message.c.replace(/\s+/g, ' ').trim() : '');

function partOf(message) {
  for (const name of [message?.clientMessageId, message?.client_message_id, message?.id]) {
    if (typeof name !== 'string') continue;
    const line = LINE.exec(name);
    if (line) return { callId: line[1], side: line[2] === 'u' ? 'user' : 'agent' };
    const summary = SUMMARY.exec(name);
    if (summary) return { callId: summary[1], side: 'summary' };
  }
  return null;
}

function timeOf(message) {
  const ms = Date.parse(String(message?.at || message?.created_at || message?.createdAt || ''));
  return Number.isFinite(ms) ? ms : null;
}

function foldOf(callId, entries, messages) {
  const lines = entries.filter((entry) => entry.side !== 'summary' && textOf(entry.message))
    .map((entry) => ({ side: entry.side, text: textOf(entry.message), at: timeOf(entry.message) }));
  const summary = textOf(entries.find((entry) => entry.side === 'summary' && textOf(entry.message))?.message);
  // The call record line (the device's measured call length) is exact; otherwise first to last line.
  const record = messages.find((message) => message?.guide === 'voice_call' && message.voiceCall?.callId === callId)?.voiceCall;
  const exact = record && Number.isFinite(record.startedAt) && Number.isFinite(record.endedAt);
  const times = lines.map((line) => line.at).filter((at) => at !== null);
  const startedAt = exact ? record.startedAt : (times.length ? Math.min(...times) : null);
  const endedAt = exact ? record.endedAt : (times.length ? Math.max(...times) : null);
  const seconds = startedAt !== null && endedAt !== null ? Math.max(0, Math.floor((endedAt - startedAt) / 1000)) : 0;
  const speaker = String(entries.find((entry) => entry.side === 'agent')?.message?.who || '').trim() || 'AI 직원';
  return { callId, lines, speaker, startedAt, seconds,
    preview: summary || lines.slice(0, FALLBACK_LINES).map((line) => line.text).join(' ') };
}

/** Map of each call line (message object) to { fold } for the call's first line or { hidden: true }; others draw as usual. */
export function callFoldPlan(messages) {
  const list = Array.isArray(messages) ? messages : [];
  const byCall = new Map();
  for (const message of list) {
    const part = partOf(message);
    if (!part) continue;
    if (!byCall.has(part.callId)) byCall.set(part.callId, []);
    byCall.get(part.callId).push({ message, side: part.side });
  }
  const plan = new Map();
  for (const [callId, entries] of byCall) {
    if (!entries.some((entry) => entry.side !== 'summary')) continue;
    const fold = foldOf(callId, entries, list);
    entries.forEach((entry, index) => plan.set(entry.message, index === 0 ? { fold } : { hidden: true }));
  }
  return plan;
}

// '와' after a final vowel, '과' after a final consonant (Hangul syllables); other names take '와'.
function withParticle(name) {
  const code = name.charCodeAt(name.length - 1) - 0xac00;
  return `${name}${code >= 0 && code < 11172 && code % 28 ? '과' : '와'} 통화`;
}

function clockOf(startedAt, now) {
  if (!Number.isFinite(startedAt)) return '';
  const d = new Date(startedAt);
  const n = new Date(now);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const today = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  return today ? `오늘 ${hm}` : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}

/** One conversation row for an ended call: the card is a button that opens and closes its full transcript below it. */
export function callFoldRow(document, fold, { now = Date.now() } = {}) {
  const el = (tag, text, className) => Object.assign(document.createElement(tag), text ? { textContent: text } : {},
    className ? { className } : {});
  const minutes = Math.floor(fold.seconds / 60);
  const row = el('li', '', 'work-message');
  // Existing work-page parts only (no new styles): the card is a home-list item button, the transcript a message list.
  const toggle = el('button', '', 'work-home-item');
  toggle.setAttribute('type', 'button');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.append(el('strong', `통화 끝남 · ${minutes}분`));
  if (fold.preview) toggle.append(el('p', fold.preview));
  const sheet = el('div');
  sheet.setAttribute('role', 'region');
  sheet.setAttribute('aria-label', '통화 대화록');
  sheet.hidden = true;
  const length = `${minutes}분 ${fold.seconds % 60}초`;
  sheet.append(el('strong', withParticle(fold.speaker)), el('small', [clockOf(fold.startedAt, now), length].filter(Boolean).join(' · ')));
  const transcript = el('ol', '', 'work-messages');
  for (const line of fold.lines) {
    const item = el('li', '', 'work-message');
    if (line.side === 'user') item.dataset.role = 'user';
    item.append(el('strong', line.side === 'user' ? '나' : fold.speaker), el('p', line.text));
    transcript.append(item);
  }
  sheet.append(transcript);
  toggle.addEventListener('click', () => {
    sheet.hidden = !sheet.hidden;
    toggle.setAttribute('aria-expanded', String(!sheet.hidden));
  });
  row.append(toggle, sheet);
  return row;
}
