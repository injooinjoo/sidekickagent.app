// How one stored conversation message reads on the web: who said it, its words, and -- for what the web cannot draw
// yet (an app card, a made-space screen, a confirmation request) -- one reason line. Text only; the caller sets it
// with textContent, so nothing in a message becomes markup or a link.
const ACTOR_LABELS = { user: '나', system: '안내', result: '결과' };
const APP_CARDS = ['a2ui', 'spaceOpen', 'meetingOpen', 'connectOffer', 'routineEdit', 'routineStepStopped'];
export const UNSUPPORTED_COPY = '웹에서는 아직 볼 수 없어요.';

const text = (value) => (typeof value === 'string' && value.trim()) || '';

function unsupportedReason(message) {
  if (message.s === 'result' && message.status === 'pending') return '확인 요청은 아직 앱에서만 답할 수 있어요.';
  if (APP_CARDS.some((field) => message[field])) return '앱 화면으로 만든 카드예요.';
  return '';
}

export function messageView(message) {
  const author = Object.hasOwn(ACTOR_LABELS, message.s) ? ACTOR_LABELS[message.s]
    : text(message.who) || text(message.metadata?.handoff?.agent_name) || 'AI 직원';
  const words = text(message.c) || (message.s === 'result' ? text(message.summary) : '');
  return { author, text: words, unsupported: unsupportedReason(message) };
}
