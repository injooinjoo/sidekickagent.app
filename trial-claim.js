(() => {
  'use strict';
  // The first trial on the web (owner 2026-12-13, #8848): one per Korean 010 number, any device, the web included.
  // The same way in as the app (apps/mobile FirstTrialClaimLine / CreditRefusalCard): the server says whether this
  // account may still claim (GET /v1/billing/trial/claim?platform=web -> { status: 'claimable'|'claimed'|'ineligible'|'off',
  // phone_verified }), and only 'claimable' draws anything. An account with no verified 010 number proves one here
  // while it stays signed in: the existing number-link code (POST /notification-sms/phone/start and /verify, a
  // 6-digit code bound to this account; it does not sign in and does not turn text alerts on). Then
  // POST /v1/billing/trial/claim { platform: 'web' } -- no device proof, the server decides. A refusal is one line in
  // the app's words for its code. No credit number is shown (owner 2026-10-27), no banner, no popup.
  //
  // Used by /account/ (the credits card of a plan with no included usage) and /membership/ (one line under the intro).
  // window.SidekickTrialClaim.mount(container, { api, classes, onGranted }) -> Promise<boolean> (shown or not).
  const PATH = '/v1/billing/trial/claim';
  const GRANTED = new Set(['granted', 'already_granted']);
  const TITLE = '휴대폰 인증하고 무료 체험 받기';
  const LINE = '휴대폰 번호(010) 하나에 한 번 받을 수 있어요. 앱과 웹 어디서든 같아요.';
  const SAFE_ID = /^[A-Za-z0-9._:-]{1,160}$/;

  // The app's refusal lines (apps/mobile/app/data/firstTrialOffer.js firstTrialRefusalNote), by the server's code only.
  function refusalNote(code) {
    if (code === 'budget_paused' || code === 'network_cap') return '오늘 체험이 마감됐어요. 내일 다시 받을 수 있어요';
    if (code === 'phone_used') return '이 번호로는 이미 체험을 받았어요';
    if (code === 'already_received') return '이미 체험을 받은 계정이에요';
    if (code === 'phone_not_mobile') return '010 휴대폰 번호로 인증해야 받을 수 있어요';
    return '지금은 무료 체험을 받을 수 없어요';
  }

  // The app's number-link lines (apps/mobile/app/data/smsNotifications.js smsErrorPresentation).
  function codeNote(error) {
    const code = error && typeof error.code === 'string' ? error.code : '';
    if (code === 'invalid_phone') return '휴대폰 번호를 다시 확인해 주세요. 010으로 시작하는 번호만 받을 수 있어요';
    if (code === 'rate_limited') return '인증번호를 너무 자주 요청했어요. 잠시 뒤에 다시 받아 주세요';
    if (code === 'invalid_code') return '인증번호가 맞지 않아요. 다시 입력해 주세요';
    if (code === 'expired') return '인증번호의 시간이 지났어요. 새로 받아 주세요';
    if (code === 'too_many_attempts') return '여러 번 틀려서 이 인증번호는 더 쓸 수 없어요. 새로 받아 주세요';
    if (error && error.network) return '연결이 잠시 불안정해요. 잠시 뒤 다시 시도해 주세요';
    return '지금은 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요';
  }

  function digits(value) { return String(value || '').replace(/\D/g, ''); }
  function koreanMobile(value) { return /^010\d{8}$/.test(digits(value)); }

  async function fetchOffer(api) {
    try {
      const answer = await api(`${PATH}?platform=web`, { method: 'GET' });
      if (!answer || typeof answer !== 'object' || typeof answer.status !== 'string') return null;
      return { claimable: answer.status === 'claimable', phoneVerified: answer.phone_verified === true };
    } catch (_) {
      return null;
    }
  }

  // { granted: true } or { granted: false, code }.
  async function claim(api) {
    try {
      const answer = await api(PATH, { method: 'POST', body: JSON.stringify({ platform: 'web' }) });
      if (answer && GRANTED.has(answer.status)) return { granted: true };
      return { granted: false, code: '' };
    } catch (error) {
      return { granted: false, code: error && (error.status === 403 || error.status === 400) ? String(error.code || '') : '' };
    }
  }

  // The number-link routes are scoped to a project the account can open; any one of its projects will do.
  async function workspaceId(api) {
    const answer = await api('/workspaces/ai-engine-targets', { method: 'GET' });
    const rows = answer && Array.isArray(answer.workspaces) ? answer.workspaces : [];
    const usable = rows.filter((row) => row && SAFE_ID.test(String(row.id || '')));
    const pick = usable.find((row) => row.recent === true) || usable[0];
    return pick ? String(pick.id) : '';
  }

  function el(tag, props) {
    const node = document.createElement(tag);
    Object.entries(props || {}).forEach(([key, value]) => {
      if (value === null || value === undefined || value === false || value === '') return;
      if (key === 'text') node.textContent = String(value);
      else if (key === 'className') node.className = value;
      else node.setAttribute(key, value === true ? '' : String(value));
    });
    return node;
  }

  async function mount(container, options = {}) {
    const { api, onGranted = null, isCurrent = () => true } = options;
    const classes = { button: '', row: '', note: '', ...(options.classes || {}) };
    if (!container || typeof api !== 'function' || !isCurrent()) return false;
    container.hidden = true;
    container.replaceChildren();
    const offer = await fetchOffer(api);
    if (!isCurrent()) return false;
    if (!offer || !offer.claimable) { container.replaceChildren(); return false; }

    const flow = { step: offer.phoneVerified ? 'claim' : 'phone', busy: false, challenge: '', workspace: '', phone: '', draft: '' };
    const note = el('p', { className: classes.note, 'aria-live': 'polite', 'data-trial-note': true });
    const say = (text) => { note.textContent = text || ''; note.hidden = !text; };

    async function finishClaim() {
      const result = await claim(api);
      if (!isCurrent()) return;
      if (!result.granted) { say(refusalNote(result.code)); return; }
      container.replaceChildren(el('p', { className: classes.note, text: '무료 체험을 받았어요.', 'data-trial-done': true }));
      if (typeof onGranted === 'function') onGranted();
    }

    async function act(input) {
      if (flow.busy || !isCurrent()) return;
      flow.busy = true;
      flow.draft = flow.step === 'phone' && input ? String(input.value || '') : '';
      say('');
      draw();
      try {
        if (flow.step === 'claim') { await finishClaim(); return; }
        if (flow.step === 'phone') {
          const phone = digits(input && input.value);
          if (!koreanMobile(phone)) { say(codeNote({ code: 'invalid_phone' })); return; }
          if (!flow.workspace) flow.workspace = await workspaceId(api);
          if (!isCurrent()) return;
          if (!flow.workspace) { say('앱에서 같은 계정으로 프로젝트를 하나 만든 뒤 받을 수 있어요'); return; }
          const started = await api('/notification-sms/phone/start', { method: 'POST',
            body: JSON.stringify({ workspace_id: flow.workspace, phone }) });
          if (!isCurrent()) return;
          flow.challenge = started && typeof started.challenge_id === 'string' ? started.challenge_id : '';
          if (!flow.challenge) { say(codeNote(null)); return; }
          flow.phone = phone;
          flow.step = 'code';
          return;
        }
        const code = digits(input && input.value);
        if (code.length !== 6) { say(codeNote({ code: 'invalid_code' })); return; }
        await api('/notification-sms/phone/verify', { method: 'POST',
          body: JSON.stringify({ workspace_id: flow.workspace, challenge_id: flow.challenge, code }) });
        if (!isCurrent()) return;
        flow.step = 'claim';
        await finishClaim();
      } catch (error) {
        if (!isCurrent()) return;
        if (error && (error.code === 'expired' || error.code === 'too_many_attempts')) { flow.step = 'phone'; flow.challenge = ''; }
        say(codeNote(error));
      } finally {
        flow.busy = false;
        if (isCurrent() && container.querySelector('[data-trial-done]') === null) draw(true);
      }
    }

    function draw(afterSubmit = false) {
      const keep = note.textContent;
      const parts = [el('strong', { text: TITLE }), el('p', { text: LINE })];
      const form = el('form', { novalidate: true, 'data-trial-step': flow.step });
      const row = el('div', { className: classes.row });
      let input = null;
      if (flow.step === 'claim') {
        row.append(el('button', { className: classes.button, type: 'submit', disabled: flow.busy,
          text: flow.busy ? '확인 중…' : '무료 체험 받기' }));
        form.append(row);
      } else {
        const phoneStep = flow.step === 'phone';
        const id = phoneStep ? 'trial-phone' : 'trial-code';
        input = el('input', phoneStep
          ? { id, name: 'phone', type: 'tel', inputmode: 'numeric', autocomplete: 'tel-national', placeholder: '010-1234-5678', maxlength: '13' }
          : { id, name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: '6자리', maxlength: '6' });
        input.disabled = flow.busy;
        if (phoneStep && flow.draft) input.value = flow.draft;
        const label = el('label', { for: id,
          text: phoneStep ? '휴대폰 번호' : `${flow.phone.replace(/^(\d{3})\d{4}(\d{4})$/, '$1-****-$2')}로 보낸 인증번호` });
        row.append(input, el('button', { className: classes.button, type: 'submit', disabled: flow.busy,
          text: flow.busy ? (phoneStep ? '보내는 중…' : '확인 중…') : phoneStep ? '인증번호 받기' : '확인' }));
        form.append(label, row);
        if (!phoneStep) {
          const edit = el('button', { type: 'button', disabled: flow.busy, text: '번호 다시 입력',
            className: classes.button ? classes.button + ' secondary' : 'cancel-button' });
          edit.addEventListener('click', () => {
            if (flow.busy || !isCurrent()) return;
            flow.step = 'phone';
            flow.phone = flow.challenge = flow.draft = '';
            say('');
            draw(true);
          });
          const actions = el('div', { className: classes.button ? classes.row : 'actions' });
          actions.append(edit);
          form.append(actions);
        }
      }
      form.addEventListener('submit', (event) => { if (event && event.preventDefault) event.preventDefault(); act(input); });
      parts.push(form);
      container.replaceChildren(...parts, note);
      say(keep);
      // Replacing the submitted form drops keyboard focus. Respect a move to another control during the request.
      if (afterSubmit && input && document.body && document.activeElement === document.body) input.focus();
    }

    draw();
    container.hidden = false;
    return true;
  }

  window.SidekickTrialClaim = { mount, refusalNote, codeNote };
})();
