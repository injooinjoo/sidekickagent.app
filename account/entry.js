(() => {
  'use strict';

  // 웹 입장(#8532): 로그인했지만 아직 들어오지 못한 계정이 웹에서 입장을 마친다.
  //
  // 막는 것은 서버다. 초대제가 켜져 있고 승인 전인 계정의 요청은 428 {code: 'beta_access_required' | 'beta_access_suspended'},
  // AI 처리 동의 기록이 없는 계정의 AI 요청은 428 {code: 'ai_consent_required'}로 돌아온다. 이 모듈은 그 428 을 받았을 때만
  // 움직인다. 그래서 이미 입장한 계정과 초대제가 꺼진 환경에서는 요청도 화면도 그대로다.
  //
  // 쓰는 길은 서버에 이미 있는 것뿐이다: GET /beta-access, POST /beta-access/request, POST /beta-access/redeem,
  // GET·POST /account/ai-consent (client 'web'). 문장은 앱(apps/mobile/app/data/betaAccessRules.js)과 같다 —
  // apps/mobile/tests/consentWebDisclosure.test.mjs 가 어긋나면 빨개진다. 크레딧이나 첫 체험은 주지 않는다.
  //
  //   const entry = SidekickEntry.create({ api, container, inApp, phoneSignIn, onEntered, onBlocked });
  //   entry.refused(error)  카드 하나가 실패했을 때: 입장·동의 428 이면 맡고 true.
  //   entry.recheck()       탭으로 돌아왔을 때: 안내가 떠 있으면 입장 상태를 한 번 읽는다(정해진 간격으로 묻지 않는다).
  //   entry.active()        안내가 떠 있는가(그동안 부르는 쪽은 주기적 새로고침을 멈춘다).
  //   entry.reset()         로그아웃·다른 계정: 처음으로.

  const CODE_LENGTH = 8;
  const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  // 승인 직후 다른 서버 프로세스가 예전 답을 몇 초 기억한다(app/beta_access.py OTHER_TTL_SECONDS 5초). 그 사이 428 은
  // 입장 안내로 되돌리지 않고, 잠시 뒤 한 번만 다시 불러온다.
  const SETTLE_MS = 15000;
  const RETRY_MS = 3000;

  const COPY = Object.freeze({
    title: '시작하려면 초대가 필요해요',
    body: '사이드킥을 쓰는 친구에게 초대를 받으세요',
    waiting: '대기 명단에 등록됐어요',
    waitingWeb: '승인되면 이 페이지를 다시 열었을 때 바로 시작할 수 있어요',
    viaSms: '로그인한 휴대폰 번호로 문자도 보내드려요',
    closedNote: '초대 코드가 있으면 바로 시작할 수 있어요',
    joinWaitlist: '대기 목록에 등록하기',
    joining: '등록하는 중…',
    waitlistFailed: '지금은 등록하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    enterCode: '초대 코드 입력',
    codeLabel: '초대 코드',
    codePlaceholder: '코드 8자리',
    codeSubmit: '시작하기',
    codeChecking: '확인하는 중…',
    granted: '이제 사이드킥을 쓸 수 있어요',
    goHome: '웹 홈으로 가기',
    suspendedTitle: '지금은 이용할 수 없어요',
    suspendedBody: '지금은 이 계정으로 사이드킥을 이용할 수 없어요. 문의해 주세요.',
    checking: '입장 상태를 확인하고 있어요.',
    checkFailed: '지금은 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    retry: '다시 확인하기',
    agree: '동의하기',
    agreeing: '저장하는 중…',
    agreeFailed: '지금은 동의를 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    consentLater: '동의하지 않아도 계정·설정·삭제는 그대로 쓸 수 있어요.',
    inApp: '앱에서 초대 코드를 넣으면 시작할 수 있어요.',
    inAppConsent: '앱에서 AI 처리에 동의하면 시작할 수 있어요.'
  });

  // 서버 거절 사유마다 한 줄. 앞의 다섯은 앱의 INVITE_CODE_ERRORS 와 같은 문장이다.
  const CODE_ERRORS = Object.freeze({
    invite_code_invalid: '코드를 다시 확인해 주세요.',
    invite_code_own: '내 초대 코드는 다른 분께 드려 주세요.',
    invite_code_used: '이미 쓴 코드예요.',
    invite_code_expired: '사용 기간이 지난 코드예요.',
    invite_code_not_new: '이미 시작한 계정에는 초대 코드를 넣을 수 없어요.',
    beta_access_suspended: COPY.suspendedBody,
    // 같은 409 invite_code_used 에 서버가 붙이는 reason(app/beta_invite_entitlement.py).
    invite_limit: '이 초대 코드는 더 쓸 수 없어요.',
    activation_full: '지금은 새로 들어올 수 없어요. 잠시 뒤 다시 시도해 주세요.',
    activation_paused: '지금은 새로 들어올 수 없어요. 잠시 뒤 다시 시도해 주세요.',
    rate_limited: '코드를 너무 여러 번 입력했어요. 잠시 뒤 다시 시도해 주세요.',
    unavailable: '지금은 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
  });

  const STATUSES = ['none', 'pending', 'approved', 'rejected', 'suspended'];

  function normalizeCode(raw) {
    const value = String(raw ?? '').toUpperCase().replace(/[\s-]/g, '');
    if (value.length !== CODE_LENGTH) return null;
    return [...value].every((ch) => CODE_ALPHABET.includes(ch)) ? value : null;
  }

  // 입력칸에 보이는 모양(앱의 formatInviteCodeDraft): 대문자·영숫자 8자, 넷째 뒤 하이픈.
  function formatDraft(raw) {
    const value = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
    return value.length > 4 ? `${value.slice(0, 4)}-${value.slice(4)}` : value;
  }

  function codeErrorLine(error) {
    const code = String((error && error.code) || '');
    const reason = String((error && error.reason) || '');
    if (code === 'invite_code_used' && Object.hasOwn(CODE_ERRORS, reason)) return CODE_ERRORS[reason];
    if (Object.hasOwn(CODE_ERRORS, code) && code !== 'rate_limited' && code !== 'unavailable') return CODE_ERRORS[code];
    const status = Number(error && error.status);
    if (status === 429) return CODE_ERRORS.rate_limited;
    if (status === 409) return CODE_ERRORS.invite_code_used;
    if (status === 400 || status === 422) return CODE_ERRORS.invite_code_invalid;
    return CODE_ERRORS.unavailable;
  }

  // 'consent' | 'entry' | null — 이 모듈이 맡는 428 인가.
  function refusalKind(error) {
    if (!error || Number(error.status) !== 428) return null;
    return error.code === 'ai_consent_required' ? 'consent' : 'entry';
  }

  function sanitizeState(answer) {
    if (!answer || typeof answer !== 'object') return null;
    const status = STATUSES.includes(answer.status) ? answer.status : 'none';
    return { canUse: answer.can_use === true, status };
  }

  // 동의 기록이 서 있으면 true. 없거나 철회됐으면 false.
  function consentStands(answer) {
    return Boolean(answer && typeof answer === 'object' && answer.consent && typeof answer.consent === 'object' && answer.withdrawn !== true);
  }

  function create(options) {
    const { api, container, inApp = false, phoneSignIn = () => false, onEntered = () => {}, onBlocked = () => {},
      disclosure = window.SidekickAiDisclosure, now = () => Date.now(), later = (fn, ms) => window.setTimeout(fn, ms) } = options;
    // view: null(안 보임) | 'checking' | 'failed' | 'blocked' | 'consent' | 'granted'
    const s = { view: null, access: null, reading: null, codeOpen: false, busy: false, line: '', lineError: false,
      enteredAt: 0, retryQueued: false, seq: 0 };

    function el(tag, props, children) {
      const node = document.createElement(tag);
      Object.entries(props || {}).forEach(([key, value]) => {
        if (value === null || value === undefined || value === false) return;
        if (key === 'text') node.textContent = String(value);
        else if (key === 'className') node.className = value;
        else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
        else node.setAttribute(key, value === true ? '' : String(value));
      });
      (children || []).forEach((child) => { if (child) node.append(child); });
      return node;
    }

    const button = (text, onClick, secondary) => el('button', {
      className: secondary ? 'account-button secondary' : 'account-button', type: 'button', text, onClick, disabled: s.busy
    });
    const status = () => el('p', { className: s.lineError ? 'account-status is-error' : 'account-status', 'aria-live': 'polite', text: s.line });

    function say(line, isError) { s.line = line || ''; s.lineError = Boolean(isError && line); }

    function show(view) {
      const wasHidden = s.view === null || s.view === 'granted';
      s.view = view;
      render();
      if (wasHidden && view !== 'granted') onBlocked();
    }

    function codeForm() {
      const input = el('input', { id: 'entry-code', type: 'text', inputmode: 'text', autocomplete: 'off', autocapitalize: 'characters',
        spellcheck: 'false', maxlength: '9', placeholder: COPY.codePlaceholder, 'aria-label': COPY.codeLabel, disabled: s.busy });
      input.value = s.draft || '';
      input.addEventListener('input', () => { s.draft = formatDraft(input.value); input.value = s.draft; });
      input.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); redeem(); } });
      return el('div', { className: 'entry-code' }, [
        el('label', { for: 'entry-code', text: COPY.codeLabel }), input,
        el('div', { className: 'account-actions' }, [button(s.busy ? COPY.codeChecking : COPY.codeSubmit, () => redeem())])
      ]);
    }

    function blockedChildren() {
      const access = s.access || { status: 'none' };
      // 앱 안에서 연 페이지: 링크·단추 없이 한 줄.
      if (inApp) return [el('p', { text: access.status === 'suspended' ? COPY.suspendedBody : COPY.inApp })];
      if (access.status === 'suspended') {
        return [el('h2', { id: 'entry-heading', text: COPY.suspendedTitle }), el('p', { text: COPY.suspendedBody })];
      }
      const parts = [];
      if (access.status === 'pending') {
        parts.push(el('h2', { id: 'entry-heading', text: COPY.waiting }), el('p', { className: 'account-note', text: COPY.waitingWeb }));
        if (phoneSignIn()) parts.push(el('p', { className: 'account-note', text: COPY.viaSms }));
      } else {
        parts.push(el('h2', { id: 'entry-heading', text: COPY.title }), el('p', { text: access.status === 'rejected' ? COPY.closedNote : COPY.body }));
      }
      const actions = [];
      if (access.status === 'none') actions.push(button(s.busy && !s.codeOpen ? COPY.joining : COPY.joinWaitlist, () => joinWaitlist(), true));
      if (!s.codeOpen) actions.push(button(COPY.enterCode, () => { s.codeOpen = true; say(''); render(); }));
      if (actions.length) parts.push(el('div', { className: 'account-actions' }, actions));
      if (s.codeOpen) parts.push(codeForm());
      return parts;
    }

    function consentChildren() {
      if (inApp) return [el('p', { text: COPY.inAppConsent })];
      const rows = disclosure && Array.isArray(disclosure.rows) ? disclosure.rows : [];
      return [
        el('h2', { id: 'entry-heading', text: disclosure ? disclosure.title : '' }),
        el('p', { text: disclosure ? disclosure.lead : '' }),
        el('ul', { className: 'entry-disclosure' }, rows.map((row) => el('li', { text: row }))),
        el('p', { className: 'account-note', text: COPY.consentLater }),
        el('div', { className: 'account-actions' }, [button(s.busy ? COPY.agreeing : COPY.agree, () => agree())])
      ];
    }

    function render() {
      if (s.view === null) { container.replaceChildren(); container.hidden = true; return; }
      let children;
      if (s.view === 'checking') children = [];
      else if (s.view === 'failed') children = inApp ? [] : [el('div', { className: 'account-actions' }, [button(COPY.retry, () => read(), true)])];
      else if (s.view === 'consent') children = consentChildren();
      else if (s.view === 'granted') {
        children = [el('h2', { id: 'entry-heading', text: COPY.granted })];
        if (!inApp) children.push(el('div', { className: 'account-actions' }, [el('a', { className: 'account-button', href: '/work/', text: COPY.goHome })]));
      } else children = blockedChildren();
      container.replaceChildren(...children, status());
      container.hidden = false;
    }

    // 동의 기록을 한 번 읽어, 없으면 동의 단계, 있으면 입장 끝.
    async function afterAccess(seq) {
      let answer = null;
      try { answer = await api('/account/ai-consent', { method: 'GET' }); } catch (error) {
        if (seq !== s.seq) return;
        // 동의 기록을 읽지 못하면 막지 않는다 — 막는 일은 서버의 428 이 한다.
        answer = { consent: {} };
      }
      if (seq !== s.seq) return;
      if (!consentStands(answer)) { say(''); show('consent'); return; }
      entered();
    }

    function entered() {
      s.enteredAt = now();
      s.retryQueued = false;
      s.codeOpen = false;
      s.draft = '';
      say('');
      show('granted');
      onEntered();
    }

    // GET /beta-access, 한 번에 하나: 카드 여러 개가 같이 428 을 받아도, 포커스와 탭 전환이 같이 와도 한 번 읽는다.
    function read() {
      if (s.reading) return s.reading;
      const seq = s.seq;
      // 안내가 이미 떠 있으면(다시 확인) 그대로 두고 읽는다. 아니면 확인 중이라고 말한다.
      if (s.view !== 'blocked') { say(COPY.checking); show('checking'); }
      s.reading = (async () => {
        let access = null;
        try { access = sanitizeState(await api('/beta-access', { method: 'GET' })); } catch (_error) { access = null; }
        if (seq !== s.seq) return;
        if (!access) {
          if (s.view !== 'blocked') { say(COPY.checkFailed, true); show('failed'); }
          return;
        }
        s.access = access;
        if (access.canUse) { await afterAccess(seq); return; }
        if (s.view !== 'blocked') say('');
        show('blocked');
      })().finally(() => { if (seq === s.seq) s.reading = null; });
      return s.reading;
    }

    function refused(error) {
      const kind = refusalKind(error);
      if (!kind) return false;
      if (kind === 'entry' && s.view === 'granted' && now() - s.enteredAt < SETTLE_MS) {
        if (!s.retryQueued) { s.retryQueued = true; later(() => { if (s.view === 'granted') onEntered(); }, RETRY_MS); }
        return true;
      }
      if (kind === 'consent') {
        if (s.view !== 'consent') { say(''); show('consent'); }
        return true;
      }
      if (s.view !== 'blocked' && s.view !== 'consent') read();
      return true;
    }

    function recheck() {
      if (s.view === 'blocked' || s.view === 'failed') read();
    }

    async function joinWaitlist() {
      if (s.busy) return;
      const seq = s.seq;
      s.busy = true; say(''); render();
      let access = null;
      try { access = sanitizeState(await api('/beta-access/request', { method: 'POST', body: '{}' })); } catch (_error) { access = null; }
      if (seq !== s.seq) return;
      s.busy = false;
      if (!access) { say(COPY.waitlistFailed, true); render(); return; }
      s.access = access;
      if (access.canUse) { await afterAccess(seq); return; }
      render();
    }

    async function redeem() {
      if (s.busy) return;
      const code = normalizeCode(s.draft);
      if (!code) { say(CODE_ERRORS.invite_code_invalid, true); render(); return; }
      const seq = s.seq;
      s.busy = true; say(''); render();
      let access = null;
      let failure = null;
      try { access = sanitizeState(await api('/beta-access/redeem', { method: 'POST', body: JSON.stringify({ code }) })); } catch (error) { failure = error; }
      if (seq !== s.seq) return;
      s.busy = false;
      if (failure || !access) {
        if (failure && failure.code === 'beta_access_suspended') { s.access = { canUse: false, status: 'suspended' }; s.codeOpen = false; }
        say(codeErrorLine(failure), true);
        render();
        return;
      }
      s.access = access;
      if (!access.canUse) { say(CODE_ERRORS.unavailable, true); render(); return; }
      await afterAccess(seq);
    }

    async function agree() {
      if (s.busy || !disclosure) return;
      const seq = s.seq;
      s.busy = true; say(''); render();
      let failure = null;
      try {
        await api('/account/ai-consent', { method: 'POST',
          body: JSON.stringify({ disclosure_version: disclosure.version, client: 'web', source: 'consent_screen' }) });
      } catch (error) { failure = error; }
      if (seq !== s.seq) return;
      s.busy = false;
      if (failure) { say(COPY.agreeFailed, true); render(); return; }
      entered();
    }

    function reset() {
      s.seq += 1;
      Object.assign(s, { view: null, access: null, reading: null, codeOpen: false, busy: false, draft: '', enteredAt: 0, retryQueued: false });
      say('');
      render();
    }

    return Object.freeze({
      refused, recheck, reset, render,
      active: () => s.view !== null && s.view !== 'granted'
    });
  }

  window.SidekickEntry = Object.freeze({ create, normalizeCode, formatDraft, codeErrorLine, refusalKind, COPY, CODE_ERRORS });
})();
