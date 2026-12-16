// The cards a conversation message carries besides its words (#8786), drawn the app's way on the web:
//
//   toolCards(flow)                    a turn's tool calls (message s='progress', flow progress_flow.v1) as
//                                      [{ key, service, state, label }] — apps/mobile/app/data/toolActivityCards.js
//   messageCards({ document, window, onReply })
//                                      → (message) => { nodes: Element[], drawn } (drawn: a card stands for the message)
//       progress  one ToolActivityCard pill per tool call: the service's mark, its name, what it did, ✓ when done
//       a2ui      the A2UI card itself (a2ui/render.js, the app's shared contract). A choice is answered the way the
//                 app answers it — as the person's own reply — by onReply(label), which puts it in the composer.
//
// Every string from the payload stays text (textContent or render.js, which never makes markup from a payload).
import { APPROVAL, CARDS } from '../studio/contracts.js';

const SERVICE_ID = /^[a-z][a-z0-9_]{1,39}$/;
const STATES = new Set(['pending', 'running', 'completed', 'failed']);
const STATE_WORDS = { pending: '대기', running: '진행 중', completed: '완료', failed: '실패' };
// The app's built-in tools (toolActivityCards.js BUILTIN_GROUPS): a step with a call but no service of its own.
const BUILTIN = {
  searching: '웹 검색', web_browse: '웹 검색', file_reading: '파일', writing: '파일', coding: '명령 실행',
  image_generation: '만들기 도구', video_generation: '만들기 도구', audio_processing: '만들기 도구',
};
const text = (value, max = 80) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

function serviceName(step, tool) {
  const id = text(tool?.service?.id, 40);
  if (SERVICE_ID.test(id)) {
    return text(tool.service.name, 40) || id.split('_').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
  }
  return text(tool?.call) ? BUILTIN[step?.activity] || '' : '';
}

export function toolCards(flow) {
  const steps = Array.isArray(flow?.steps) ? flow.steps : [];
  const cards = [];
  steps.forEach((step, index) => {
    const tool = step?.tool_card;
    const service = serviceName(step, tool);
    const raw = text(step?.state, 20);
    const state = raw === 'queued' ? 'pending' : raw;
    if (!service || !STATES.has(state)) return;
    cards.push({ key: text(tool.call) || `${service}-${index}`, service, state, label: text(step?.user_label) || STATE_WORDS[state] });
  });
  return cards;
}

export function messageCards({ document, window, onReply, inlineSegments }) {
  const createRenderer = window.SidekickA2ui?.createRenderer;
  let renderer = null;

  function tools(message) {
    const cards = toolCards(message.flow);
    if (!cards.length) return [];
    const list = Object.assign(document.createElement('ul'), { className: 'work-tools' });
    list.setAttribute('aria-label', '도구 사용');
    for (const card of cards) {
      const item = Object.assign(document.createElement('li'), { className: 'work-tool' });
      item.dataset.state = card.state;
      const mark = Object.assign(document.createElement('span'), { className: 'work-tool-mark', textContent: card.service.charAt(0) });
      mark.setAttribute('aria-hidden', 'true');
      const status = STATE_WORDS[card.state];
      const action = card.label === card.service || card.label.startsWith(`${card.service} `)
        ? card.label : `${card.service} ${card.label}`;
      const words = card.state === 'completed' || card.label === status || card.label.endsWith(` ${status}`)
        ? action : `${action} · ${status}`;
      item.append(mark, Object.assign(document.createElement('span'), { textContent: words }));
      list.append(item);
    }
    // Fold only consecutive completed calls. Keep failures and active calls in their original positions.
    const rows = Array.from(list.children);
    for (let start = 0; start < rows.length;) {
      if (cards[start].state !== 'completed') { start += 1; continue; }
      let end = start + 1;
      while (end < rows.length && cards[end].state === 'completed') end += 1;
      if (end - start >= 4) {
        const group = document.createElement('li');
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.className = 'work-tool';
        summary.textContent = `${list.getAttribute('aria-label')} (${end - start}) ✓ ▾`;
        const history = list.cloneNode(false);
        rows[start].before(group);
        history.append(...rows.slice(start, end));
        details.append(summary, history);
        group.append(details);
      }
      start = end;
    }
    return [list];
  }

  function a2ui(message) {
    // Only a surface of the catalogs the web renderer reads; anything else keeps the "open it in the app" line.
    const surface = message.a2ui?.createSurface;
    const catalogs = [window.SidekickA2ui?.RESULTS_CATALOG_ID, window.SidekickA2ui?.SERVER_CATALOG_ID];
    if (!createRenderer || !surface || typeof surface !== 'object' || !catalogs.includes(surface.catalogId)) return [];
    renderer ||= createRenderer({ cards: CARDS, approval: APPROVAL });
    return [renderer.render(message, {
      document, inlineSegments: surface.catalogId === window.SidekickA2ui.RESULTS_CATALOG_ID ? inlineSegments : null,
      onAction: (intent) => { if (intent?.kind === 'reply' && text(intent.label)) onReply(text(intent.label, 200)); },
    })];
  }

  // The app's legacy completed result (ConversationMessageRow). Structured
  // results and attachment storage text have their own renderers.
  function resultBrief(m) {
    if (m.s !== 'result' || !document.getElementById?.('crws-work') || m.status !== 'completed' || m.errorCode || m.approvalId ||
        m.resultCard || m.a2ui || m.attachments?.length || !text(m.summary)) return [];
    const items = Array.isArray(m.items) ? m.items : [];
    const value = v => typeof v === 'string' ? v.trim() : '';
    const brief = m.brief || {};
    const list = Object.assign(document.createElement('dl'), { className: 'work-brief' });
    function add(label, content, fallback) {
      if (!content && !fallback) return;
      const term = document.createElement('dt');
      const detail = document.createElement('dd');
      term.dataset.copy = term.textContent = label;
      if (content) detail.textContent = content;
      else detail.dataset.copy = detail.textContent = fallback;
      list.append(term, detail);
    }
    add('요구 사항', value(brief.requirement) || value(items[0]), '요청을 확인했어요.');
    add('고민 사항', value(brief.concern) || value(items[1]));
    const result = value(brief.result) || value(items[2]);
    if (result !== value(m.summary)) add('결과', result);
    add('이렇게 진행', value(brief.decision) || value(items[3]) || value(m.reco), '원하면 이어서 할 수 있어요.');
    return [list];
  }

  // The cards of one message, and whether one was drawn (so the "the web cannot draw this" line is not needed).
  return (message) => {
    const nodes = message.s === 'progress' ? tools(message) : message.a2ui ? a2ui(message) : resultBrief(message);
    return { nodes, drawn: nodes.length > 0 };
  };
}
