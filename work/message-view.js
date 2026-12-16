// How one stored conversation message reads on the web: who said it, its words, and -- for what the web cannot draw
// yet (an app card, a made-space screen, a confirmation request the web cannot decide) -- one reason line. Text only; the caller sets it
// with textContent, so nothing in a message becomes markup or a link.
const ACTOR_LABELS = { user: '나', system: '안내', result: '결과' };
const APP_CARDS = ['a2ui', 'spaceOpen', 'meetingOpen', 'connectOffer', 'routineEdit'];
export const UNSUPPORTED_COPY = '웹에서는 아직 볼 수 없어요.';

const text = (value) => (typeof value === 'string' && value.trim()) || '';
// A pending result the web decides itself (approval-decision.js): it has an approval id and is not a memory card.
const WEB_DECIDES = (message) => typeof message.approvalId === 'string' && /^approval_[a-z0-9_-]{1,120}$/i.test(message.approvalId) &&
  message.memoryHoldApproval !== true;

function unsupportedReason(message) {
  if (message.s === 'result' && message.status === 'pending' && !WEB_DECIDES(message)) {
    return '확인 요청은 아직 앱에서만 답할 수 있어요.';
  }
  // A stopped-step marker identifies the accompanying explanation, not a separate surface.
  if ((message.routineStepStopped && !text(message.c)) || APP_CARDS.some((field) => message[field])) return '앱 화면으로 만든 카드예요.';
  return '';
}

// A retry can have a current step before its clock starts. Show only its label.
function routineLabel(flow) {
  if (flow?.schema_version !== 'progress_flow.v1' || flow.status !== 'running' ||
      !text(flow.routine_occurrence_id) || !text(flow.current_step_id) || !Array.isArray(flow.steps)) return '';
  const step = flow.steps.find(item => item?.step_id === flow.current_step_id &&
    item.attempt === flow.attempt && ['planned', 'running'].includes(item.state));
  return text(step?.user_label) || text(step?.label);
}

export function messageView(message) {
  const label = message.s === 'progress' && !text(message.c) ? routineLabel(message.flow) : '';
  const author = Object.hasOwn(ACTOR_LABELS, message.s) ? ACTOR_LABELS[message.s]
    : text(message.who) || text(message.metadata?.handoff?.agent_name) || (label && text(message.flow.lead?.name)) || 'AI 직원';
  const words = text(message.c) || (message.s === 'result' ? text(message.summary) : '');
  return { author, text: words || label, unsupported: unsupportedReason(message) };
}
