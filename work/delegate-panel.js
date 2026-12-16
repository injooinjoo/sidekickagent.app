// 웹 홈의 맡기기 칸(#8535)을 그린다. 판단은 delegate.js 와 서버가 한다. 글은 모두 textContent 로 넣고 HTML 문자열은 쓰지 않는다.
// 전송 즉시 대화 화면으로 이동한다. 대화 전환과 중단은 work.js가 맡는다.
import { delegateTurn, textBlocks } from './delegate.js';

const STATUS = { sending: '팀장에게 맡기고 있어요.', waiting: '처리 중이에요.' };

export function mountDelegatePanel({ document, window, auth }) {
  const $ = (name) => document.getElementById(`work-delegate-${name}`);
  const home = document.getElementById('work-home');
  const projects = document.getElementById('work-projects');
  const nodes = { form: $('form'), draft: $('message'), send: $('send'), status: $('status'), turn: $('turn') };
  if (!home || !projects || Object.values(nodes).some((node) => !node)) return null;
  const inApp = () => document.documentElement.classList.contains('in-app');
  let owner = null;

  const scope = () => ({ token: auth.token(), userId: auth.user()?.id || '', projectId: projects.value || '' });
  const ready = (captured) => Boolean(captured.token && captured.userId && captured.projectId);
  const request = (captured, path, options) => auth.api(path, { ...options, cache: 'no-store',
    headers: { ...options.headers, Authorization: `Bearer ${captured.token}` } });

  const element = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(Boolean));
    return node;
  };
  const pieces = (line) => line.map((piece) => {
    if (piece.href) return element('a', { href: piece.href, textContent: piece.text, target: '_blank', rel: 'noopener noreferrer' });
    return piece.bold ? element('b', { textContent: piece.text }) : document.createTextNode(piece.text);
  });
  function richText(value) {
    return textBlocks(value).map((block) => (block.list
      ? element('ul', { className: 'work-delegate-list' }, ...block.items.map((item) => element('li', {}, ...pieces(item))))
      : element('p', {}, ...block.lines.flatMap((line, index) => [index ? element('br') : null, ...pieces(line)]))));
  }

  function bubble(author, role, ...content) {
    const row = element('li', { className: 'work-message' }, element('strong', { textContent: author }), ...content);
    if (role) row.dataset.role = role;
    return row;
  }

  function answerRow(answer) {
    const files = answer.files.length ? element('ul', { className: 'work-files' },
      ...answer.files.map((name) => element('li', { textContent: name }))) : null;
    if (files) files.setAttribute('aria-label', '첨부 파일');
    const note = answer.note ? element('small', { className: 'work-unsupported', textContent: answer.note }) : null;
    const choices = answer.choices.length ? element('ul', { className: 'work-delegate-choices' }, ...answer.choices.map((choice) =>
      element('li', {}, choice.send
        ? element('button', { type: 'button', className: 'work-button work-secondary', textContent: choice.label,
          onclick: () => send(choice.send) })
        : element('span', { textContent: `${choice.label} · ${choice.note}` })))) : null;
    return bubble(answer.author, '', ...richText(answer.text), files, note, choices);
  }

  function draw(view) {
    const busy = turn.busy();
    nodes.draft.readOnly = busy;
    nodes.send.disabled = busy || !nodes.draft.value.trim();
    const rows = [];
    if (view.message) rows.push(bubble('나', 'user', element('p', { textContent: view.message })));
    if (busy && (view.line || view.step || view.draft || view.who)) {
      rows.push(bubble(view.who || '팀장', 'progress',
        view.line || view.step ? element('p', { className: 'work-delegate-now', textContent: view.line || view.step }) : null,
        view.line && view.step ? element('small', { textContent: view.step }) : null,
        view.draft ? element('p', { className: 'work-delegate-draft', textContent: view.draft }) : null));
    }
    // A routed turn gets its interactive choices only from the confirmed thread.
    if (view.answer) rows.push(answerRow(view.threadId ? { ...view.answer, choices: [] } : view.answer));
    nodes.turn.replaceChildren(...rows);
    nodes.turn.hidden = rows.length === 0 || view.phase === 'failed';
    if (busy && nodes.status.parentNode !== nodes.turn.parentNode) nodes.turn.before(nodes.status);
    else if (view.phase === 'failed' || view.phase === 'idle') nodes.form.after(nodes.status);
    const status = [document.createTextNode(STATUS[view.phase] || view.notice || '')];
    if (view.link) status.push(document.createTextNode(' '), element('a', { href: view.link.href, textContent: view.link.label }));
    if (view.retry) status.push(document.createTextNode(' '), element('button', { type: 'button',
      className: 'work-button work-secondary', textContent: '다시 맡기기', onclick: () => turn.retry(scope()) }));
    nodes.status.replaceChildren(...status);
    // 턴이 없는 거절이면 보낸 글을 입력칸에 돌려 고쳐 보낼 수 있게 한다.
    if (view.phase === 'failed' && !view.retry && !nodes.draft.value) nodes.draft.value = view.message || '';
    nodes.send.disabled = turn.busy() || !nodes.draft.value.trim();
    if (['sending', 'done', 'failed'].includes(view.phase)) document.dispatchEvent(new window.CustomEvent('work:delegate', {
      detail: { view, turn },
    }));
  }

  const turn = delegateTurn({ window, document, storage: window.sessionStorage, request, onChange: draw, inApp });

  function send(words) {
    const captured = scope();
    if (!ready(captured) || turn.busy() || turn.view().threadId) return;
    if (turn.start(captured, words) && words === nodes.draft.value.trim()) nodes.draft.value = '';
  }

  function homeChanged() {
    if (home.hidden) return;
    const captured = scope();
    if (!ready(captured)) return;
    if (captured.projectId !== owner?.projectId || captured.userId !== owner?.userId) {
      owner = { projectId: captured.projectId, userId: captured.userId };
      turn.stop();
      nodes.draft.value = '';
      turn.resume(captured);
    }
  }

  nodes.form.addEventListener('submit', (event) => {
    event.preventDefault();
    send(nodes.draft.value.trim());
  });
  nodes.draft.addEventListener('input', () => { nodes.send.disabled = turn.busy() || !nodes.draft.value.trim(); });
  new window.MutationObserver(homeChanged).observe(home, { attributes: true, attributeFilter: ['hidden'] });
  draw(turn.view());
  homeChanged();
  return turn;
}

if (typeof window !== 'undefined' && window.SidekickAuth && !document.documentElement.classList.contains('in-app')) {
  mountDelegatePanel({ document, window, auth: window.SidekickAuth });
}
