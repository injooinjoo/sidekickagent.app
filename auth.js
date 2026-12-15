(() => {
  'use strict';

  // One sign-in for every page of the site. Every page carries the same header
  // account slot (#account-pill) and loads this file: signed out, the slot opens
  // the sign-in sheet in place; signed in, it opens a small menu with the
  // account page, AI 연결 and 로그아웃. /membership/, /ai/ and /account/ also
  // use the sheet and the one `api()` for their own calls.
  //
  // The doors are the ones the app offers, and the backend is the same.
  //
  // /login/ is the one page that is only a way in: six doors (카카오, 네이버,
  // Google, Apple, 전화번호, 이메일) and nothing else, the same in the website
  // and in either app's sign-in sheet (owner request 2026-10-17: every door says
  // "…로 이어서 하기" but Apple's, which keeps Apple's own Korean title "Apple로
  // 계속하기" (HIG, App Review 4.8); Kakao and Naver work, and there is no ChatGPT
  // sign-in on the web). Which end it has is decided by the
  // address it was opened with. A login the app began (#app_handoff=…) is the
  // hand-off (initAppHandoff): it ends by returning to the app, and keeps what it
  // learns in the page's memory only. A login that begins on the website ends on
  // the website, as a 30-day session like the sheet's. Both run the same door
  // functions below; see "The code doors".
  //
  // A sign-in lasts 30 days in this browser (owner decision 2026-09-30, "30일
  // 유지"): across pages, tabs and restarts, until it expires or the person
  // signs out. The one credential kept is the Crews session token the
  // backend minted, with its expiry, under one localStorage key (beside it
  // only a display hint: which door, which address). Never a Supabase token or
  // refresh token, never in a URL; it goes out only as an Authorization header. Every page load asks the server whether it still
  // holds, and 로그아웃 in one tab signs every open tab out (the storage event).
  //
  // Google and Apple are Supabase logins in the app. No SDK is loaded: a
  // redirect to Supabase's authorize endpoint with a PKCE challenge, and a code
  // that comes back only to /login/ (receiveWebLogin), which trades it with the
  // verifier this tab kept for a 30-day Crews session on the same account --
  // what an email or phone sign-in already hands over. Kakao and Naver are
  // Crews's own OAuth loop (the backend's, the same one the app uses): the
  // backend starts the provider with this tab's S256 challenge and sends the
  // browser back only to /login/ with a one-time code, which this tab trades
  // with its verifier (see "Kakao and Naver"). A session
  // handed over in the URL fragment (#access_token=, Supabase's implicit flow)
  // is never taken: anyone can put their own session in a link (login CSRF), so
  // a page only takes it out of the address bar (discardSessionFragment).
  // The site's one API setting (#8699): every page calls the API here, and /landing-prices.js reads it from
  // SidekickAuth. Both api.sidekickagent.app and api.crws.ai serve the same API; switching to api.crws.ai is this
  // line plus each page's CSP connect-src, after api.crws.ai's DNS and certificate are active.
  const API_ORIGIN = 'https://api.sidekickagent.app';
  // Every fetch below goes out through /maintenance.js when the page loads it:
  // a read that meets a release's maintenance window waits and is sent again, a
  // write is answered as it came (window.SidekickMaintenance). Without it, the
  // page's own fetch, looked up at call time.
  const fetch = (url, init) => {
    const send = window.SidekickMaintenance ? window.SidekickMaintenance.fetch : globalThis.fetch;
    return send(url, init);
  };
  // A failed call made while the notice is up (a write, or a held read aborted):
  // error.maintenance lets a page word its own line for it.
  const inMaintenance = () => Boolean(window.SidekickMaintenance && window.SidekickMaintenance.active());
  // The site's one Supabase setting: every authorize and token call of this file starts here. auth.crws.ai is the
  // project's custom domain (owner 2026-12-12; Google's redirect is https://auth.crws.ai/auth/v1/callback); /login/'s
  // CSP still allows the project's own host (wdjlokfsehsnvcipkods.supabase.co) for pages opened before the switch.
  // The app reads its own copy from EXPO_PUBLIC_SUPABASE_URL (apps/mobile/eas.json, apps/mobile/app/data/supabaseAuth.js).
  const SUPABASE_ORIGIN = 'https://auth.crws.ai';
  // The origins the site is served on (#8699: crws.ai, its www, and sidekickagent.app while it moves). A login runs on
  // the one it began on, start to return: its attempt, state and PKCE verifier live in that origin's storage, so every
  // provider return and every address check below uses LOGIN_ORIGIN. Each of these must be in Supabase's Redirect URLs
  // (https://<origin>/**) and in the Turnstile widget's hostnames. A page anywhere else (a preview host) uses crws.ai.
  const SITE_ORIGINS = ['https://crws.ai', 'https://www.crws.ai', 'https://sidekickagent.app'];
  const LOGIN_ORIGIN = SITE_ORIGINS.includes(window.location.origin) ? window.location.origin : SITE_ORIGINS[0];
  const SUPABASE_PROVIDERS = { google: 'Google', apple: 'Apple' };
  // Kakao and Naver: Crews's own loop (POST /auth/oauth/{provider}/web/start, the provider, the backend's callback,
  // then /login/ with a one-time code, traded at POST /auth/oauth/exchange). Never Supabase's Kakao provider: that
  // would make a second account with another id than the app's Kakao login.
  const KOREAN_PROVIDERS = { kakao: '카카오', naver: '네이버' };
  // The only places a start may send the browser: the provider's own authorize page, or -- with the backend's test
  // providers on -- straight back to /login/ with the code.
  const KOREAN_AUTHORIZE = { kakao: 'https://kauth.kakao.com/oauth/authorize', naver: 'https://nid.naver.com/oauth2.0/authorize' };
  const KOREAN_TEST_RETURN = LOGIN_ORIGIN + '/login/';
  // The public half of the backend's challenge id, as it comes back in the address (korean_oauth.WEB_LOGIN_RETURNS).
  const KOREAN_WEB_STATE = /^oauthweb_[0-9a-f]{32}$/;
  const KOREAN_HANDOFF_STATE = /^oauthhandoff_[0-9a-f]{32}$/;
  // A provider with no credentials in this environment (the start answers 503) says so on its own button.
  const KOREAN_UNAVAILABLE_LABEL = '지금은 준비 중이에요';
  const KOREAN_UNAVAILABLE_COPY = '지금은 준비 중이에요. 다른 방법으로 이어서 해 주세요.';
  // Where a Google/Apple sign-in ends after /login/. A page on this list goes
  // back to its own path; any other page (the landing, a policy page, the 404)
  // returns to the web home (/work/) rather than to /membership/: a sign-in started
  // on a page the app opens must not end on the web checkout.
  const RETURN_PATHS = ['/ai/', '/account/', '/work/'];
  // An external-app login returns to one public request/job identifier, never a token or arbitrary URL.
  function validWebReturnPath(value) {
    if (RETURN_PATHS.includes(value)) return true;
    if (typeof value !== 'string' || !['/ai-apps/', '/mcp/'].some((path) => value.startsWith(path)) || value.startsWith('//')) return false;
    try {
      const target = new URL(value, LOGIN_ORIGIN);
      if (target.origin !== LOGIN_ORIGIN || !['/ai-apps/', '/mcp/'].includes(target.pathname) || target.hash) return false;
      const fields = [...target.searchParams];
      return fields.length === 0 || (fields.length === 1 && ['connect', 'prepare', 'job'].includes(fields[0][0])
        && /^[A-Za-z0-9_-]{1,160}$/.test(fields[0][1]));
    } catch (_) { return false; }
  }

  // The web home is where a website login lands (docs/08 2026-12-10 PENDING 3, owner 2026-12-11).
  const DEFAULT_RETURN_PATH = '/work/';
  // Where a person lands after pressing 로그아웃 (signOut({ home: true })).
  const HOME_PATH = '/';
  // Per tab (sessionStorage), left by the retired fragment sign-in: where it
  // started, and a message to say on the page it came back to. Nothing writes
  // them any more; a tab that still holds them clears them (로그아웃, init()).
  const RETURN_KEY = 'sidekick_web_return_path';
  const NOTICE_KEY = 'sidekick_web_auth_notice';
  // The session (localStorage): {token, expires_at}, one JSON value, so another
  // tab never reads a token without its expiry.
  const SESSION_KEY = 'sidekick_web_session';
  // Where the bearer lived before the 30-day session (sessionStorage, per tab).
  // Read once at start, moved into SESSION_KEY or traded, and removed.
  const LEGACY_TOKEN_KEY = 'sidekick_web_access_token';
  // What the person signed in with and the address the sign-in answer named,
  // for display only: "Google로 로그인했어요 · a@b.com". Never a token or a
  // code, kept beside the session (localStorage) and cleared with it.
  const PROFILE_KEY = 'sidekick_web_account_hint';
  // A ChatGPT sign-in's one-time claim on its own account as a project's AI
  // (sessionStorage, per tab): see chatGptHandoff(). The web no longer signs in
  // with ChatGPT (owner 2026-10-17), so nothing writes it any more; a tab that
  // still holds one from before may use it, and 로그아웃 clears it.
  const HANDOFF_KEY = 'sidekick_web_chatgpt_handoff';
  const APP_LOGIN_START_KEY = 'sidekick_web_app_login_start'; // per tab: the sheet's 앱으로 로그인 was pressed (#7150)
  // The server keeps the account for a day (CHATGPT_LOGIN_HANDOFF_SECONDS);
  // the page stops offering it a little before that.
  const HANDOFF_MAX_AGE_MS = 23 * 60 * 60 * 1000;
  // Every token the backend mints names this issuer (login.py
  // _issue_sidekick_session_token). Only such a token is ever kept: a Supabase
  // token names Supabase and so can never reach storage.
  const SIDEKICK_ISSUER = 'sidekick-auth';
  // The backend's session lifetime. Nothing is kept longer, whatever an answer says.
  const MAX_SESSION_SECONDS = 30 * 24 * 60 * 60;
  // setTimeout holds a delay of at most 2^31-1 ms (about 24.8 days).
  const MAX_TIMER_MS = 2147483000;
  // No request got an answer: the person's connection, or Crews briefly away
  // (a release answers 503 without the headers a browser needs to read it). Both
  // read the same to the page, so the sentence names neither a server nor blame.
  const NETWORK_COPY = '크루즈에 연결하지 못했어요. 인터넷 연결을 확인하거나 잠시 뒤 다시 시도해 주세요.';
  const SOCIAL_FAILED_COPY = '로그인이 완료되지 않았어요. 다시 시도해 주세요.';
  const EXCHANGE_FAILED_COPY = '로그인은 됐지만 계정을 확인하지 못했어요. 다시 시도해 주세요.';
  const EXPIRED_COPY = '로그인이 만료돼 로그아웃했어요. 다시 로그인해 주세요.';
  const DELETION_PENDING_COPY = '계정 삭제가 진행 중이라 로그인할 수 없어요. 30일 안에는 앱에서 되돌릴 수 있어요.';
  const CHECK_FAILED_COPY = '계정을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
  // What /ai/ says while it takes over the login the app opened it with, and when that fails (receiveAppLogin).
  const APP_LOGIN_WORKING_COPY = '앱 계정으로 이어 가는 중이에요…';
  const APP_LOGIN_CONFLICT_COPY = '이 브라우저에는 다른 계정이 로그인돼 있어요. 그 계정을 쓰거나 로그아웃한 뒤 앱에서 다시 열어 주세요.';
  const APP_LOGIN_FAILED_COPY = '앱에서 로그인을 이어 오지 못했어요. 아래에서 로그인해 주세요.';
  // The most the page waits for that exchange (the first script in /ai/'s <head> gives up on its side at the same time).
  const APP_LOGIN_WAIT_MS = 5000;
  // After the takeover the page says which account this browser now is (GET /account) and lets the person say it is not
  // theirs. It names the account so the person can tell which one it is (owner, 2026-10-06: the address or the name, not
  // "the account you used in the app"); see appLoginSentence. A slow answer is never an error (owner, 2026-10-28: the server
  // is one instance, and its answer with the preflight took 1.1-3 s while a 3-second limit called it a failure): an answer
  // that has not come after APP_LOGIN_QUIET_MS is waited for under a quiet "계정 확인 중…", up to APP_LOGIN_IDENTITY_MS.
  // Only a real failure -- no answer at all, a refusal, an answer that is not an account, or still nothing after the whole
  // wait -- says so, calmly, with 다시 확인.
  const APP_LOGIN_IDENTITY_MS = 10000;
  const APP_LOGIN_QUIET_MS = 700;
  const APP_LOGIN_CHECKING_COPY = '계정 확인 중…';
  const APP_LOGIN_UNREAD_COPY = '크루즈에 로그인했어요. 계정 정보는 아직 불러오지 못했어요.';
  // An account the server answered for but could not name by an address, a number, a name or a sign-in door it knows.
  const APP_LOGIN_SIGNED_IN_COPY = '크루즈에 로그인했어요.';
  // A browser signed in to nobody is not signed in by the fragment alone (security review 2026-11-07 #5, #3688): anyone
  // with an app session can mint one and send the link on. The page holds the answer, names its account and adopts it
  // only when the person presses APP_LOGIN_CONTINUE_LABEL. An account it cannot name cannot be continued into.
  const APP_LOGIN_CONTINUE_LABEL = '이 계정으로 계속';
  const APP_LOGIN_HELD_UNREAD_COPY = '앱에서 연 계정 정보를 불러오지 못했어요. 다시 확인하거나 아래에서 로그인해 주세요.';
  // The grammar of what the app puts in /ai/'s fragment: an attempt id and three 43-character proofs.
  const APP_LOGIN_ATTEMPT = /^ah_[A-Za-z0-9_-]{32}$/;
  const APP_LOGIN_PROOF = /^[A-Za-z0-9_-]{43}$/;
  // Every way in the app offers, so a purchase or a connection is attached to
  // the account the person already has instead of minting a second one.
  // `guide` is said when the way is chosen, `sent` once a code is on its way (after the masked address or number).
  const AUTH_METHODS = {
    email: { label: '이메일 주소', inputType: 'email', autocomplete: 'email', placeholder: '', noun: '주소',
      guide: '이메일 주소를 입력해 주세요. 메일로 6자리 인증번호를 보내 드려요.',
      sent: '메일로 받은 6자리 인증번호를 입력해 주세요.',
      invalid: '이메일 주소를 다시 확인해 주세요.' },
    phone: { label: '휴대폰 번호', inputType: 'tel', autocomplete: 'tel-national', placeholder: '010-1234-5678', noun: '번호',
      guide: '휴대폰 번호를 입력해 주세요. 국내 번호(+82)로 6자리 인증번호를 문자로 보내 드려요.',
      sent: '문자로 받은 6자리 인증번호를 입력해 주세요.',
      invalid: '휴대폰 번호를 다시 확인해 주세요. 국내 휴대폰 번호(010-1234-5678)만 받을 수 있어요.' }
  };
  const CODE_REQUEST_LABEL = '인증번호 받기';
  const CODE_RESEND_LABEL = '다시 받기';
  // How each way in is named to the person. `supabase` (an old hint) and `unknown` (the server's word when it cannot
  // tell Google from Apple: GET /account, POST /auth/session/exchange) name no door, so nothing names one for them:
  // the page says only 로그인했어요 and shows no method (owner 2026-11-10, #3907).
  const METHOD_PHRASES = {
    google: 'Google로 로그인했어요',
    apple: 'Apple로 로그인했어요',
    chatgpt: 'ChatGPT로 로그인했어요',
    email: '이메일로 로그인했어요',
    phone: '휴대폰 번호로 로그인했어요',
    kakao: '카카오로 로그인했어요',
    naver: '네이버로 로그인했어요',
    supabase: '로그인했어요',
    unknown: '로그인했어요'
  };
  const METHOD_LABELS = {
    google: 'Google', apple: 'Apple', chatgpt: 'ChatGPT', email: '이메일', phone: '휴대폰 번호',
    kakao: '카카오', naver: '네이버'
  };
  const SAFE_ID = /^[A-Za-z0-9._:-]{1,160}$/;

  // The sheet every page without its own copy gets. /membership/ and /ai/ carry
  // the same phone-first markup in their HTML (same ids and shared handlers).
  const SHEET_HTML = [
    '<div class="signin-sheet phone-first" id="signin-sheet" hidden aria-modal="true" role="dialog" aria-labelledby="handoff-title"><div class="signin-inner"><button class="sheet-close" type="button" id="close-signin" aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true" data-icon="close"><path d="M18 6 6 18M6 6l12 12"/></svg></button>',
    '    <div class="card">',
    '      <span class="login-brand"><img class="brand-mark" src="/assets/sidekick-mark.svg" width="32" height="32" alt=""></span>',
    '      <button type="button" id="login-back" class="quiet" hidden>뒤로</button>',
    '      <h1 id="handoff-title">휴대폰 번호로',
    '간편하게 시작해요</h1>',
    '      <p id="handoff-status" role="status" aria-live="polite">가입과 로그인을 한 번에</p>',
    '',
    '      <div id="handoff-choices" class="choices">',
    '          <button type="button" id="handoff-phone" class="option primary" data-login-option="phone" data-method="phone" aria-pressed="false" aria-controls="otp-block">휴대폰 번호로 시작하기</button>',
    '        <button type="button" id="otp-toggle" class="quiet" aria-haspopup="dialog">다른 방법으로 로그인</button>',
    '        <a class="quiet app-login-link" href="/login/">앱으로 로그인</a>',
    '        <dialog id="login-methods" class="login-methods" aria-labelledby="login-methods-title">',
    '          <div class="sheet-heading"><h2 id="login-methods-title">다른 방법으로 로그인</h2><button type="button" id="login-methods-close" class="quiet">닫기</button></div>',
    '        <div class="options" role="group" aria-label="로그인 방법">',
    '          <button type="button" id="kakao-button" class="option provider-brand kakao" data-brand="kakao" data-login-option="kakao"><svg class="brand-icon" viewBox="0 0 18 18" aria-hidden="true" focusable="false"><path fill="#000000" d="M9 1.5C4.58 1.5 1 4.29 1 7.73c0 2.22 1.48 4.17 3.71 5.27l-.95 3.47c-.08.3.26.54.52.37l4.14-2.74c.19.02.38.03.58.03 4.42 0 8-2.79 8-6.23S13.42 1.5 9 1.5z"/></svg><span class="door-label">카카오로 이어서 하기</span></button>',
    '          <button type="button" id="naver-button" class="option provider-brand naver" data-brand="naver" data-login-option="naver"><svg class="brand-icon" viewBox="0 0 18 18" aria-hidden="true" focusable="false"><path fill="#ffffff" d="M11.35 9.63 6.48 2.5H2.5v13h4.15V8.37l4.87 7.13h3.98v-13h-4.15z"/></svg><span class="door-label">네이버로 이어서 하기</span></button>',
    '          <button type="button" id="google-button" class="option provider-brand google" data-brand="google" data-login-option="google"><svg class="brand-icon" viewBox="0 0 18 18" aria-hidden="true" focusable="false"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.97 10.72A5.41 5.41 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/></svg><span class="door-label">Google로 이어서 하기</span></button>',
    '          <button type="button" id="apple-button" class="option provider-brand apple" data-brand="apple" data-login-option="apple"><svg class="brand-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="#ffffff" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg><span class="door-label">Apple로 계속하기</span></button>',
    '          <button type="button" id="handoff-email" class="option" data-login-option="email" data-method="email" aria-pressed="false" aria-controls="otp-block">이메일로 이어서 하기</button>',
    '        </div>',
    '          <p class="sheet-consent">계속하면 만 14세 이상이며 이용약관 및 개인정보처리방침에 동의하는 것으로 간주됩니다</p>',
    '        </dialog>',
    '',
    '        <div id="otp-block" class="panel" hidden>',
    '          <form id="email-form">',
    '            <label for="email" id="value-label">이메일 주소</label>',
    '            <div class="form-row">',
    '              <div class="number-line"><span id="phone-prefix" hidden><small>+82</small>010</span><input id="email" name="email" type="email" autocomplete="email" autocapitalize="off" autocorrect="off" spellcheck="false" required></div>',
    '              <button type="submit">인증번호 받기</button>',
    '            </div>',
    '          </form>',
    '          <form id="code-form" hidden>',
    '            <label for="code" id="code-label" class="field-label">인증번호 6자리</label>',
    '            <div class="form-row">',
    '              <div class="code-entry"><div class="code-cells" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span></div><input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" autocapitalize="off" autocorrect="off" spellcheck="false" required></div>',
    '              <button type="submit">확인</button>',
    '            </div>',
    '          </form>',
    '          <div id="login-code-actions" class="code-actions" hidden><button type="button" id="login-edit" class="quiet">번호 수정</button><button type="button" id="login-resend" class="quiet">다시 받기</button></div>',
    '          <p id="auth-status" class="form-status" aria-live="polite"></p>',
    '        </div>',
    '',
    '        <p id="social-status" class="note" aria-live="polite" hidden></p>',
    '      </div>',
    '',
    '    </div>',
    '    <p class="legal">계속하면 만 14세 이상이며 <a id="login-terms" href="/terms/" target="_blank" rel="noopener noreferrer">이용약관</a> 및 <a id="login-privacy" href="/privacy/" target="_blank" rel="noopener noreferrer">개인정보처리방침</a>에 동의하는 것으로 간주됩니다</p>',
    '</div></div>'
  ].join('');

  const $ = (id) => document.getElementById(id);

  // ---- Storage -----------------------------------------------------------------
  //
  // `local` is the 30-day session and its display hint; `tab` is what belongs to
  // one tab's journey. Either may be refused (a private window, a blocked
  // site): the page still works for this visit, it just does not remember.

  function storageArea(kind) {
    try { return kind === 'local' ? window.localStorage : window.sessionStorage; } catch (_) { return null; }
  }

  function readArea(kind, key) {
    const area = storageArea(kind);
    try { return (area && area.getItem(key)) || ''; } catch (_) { return ''; }
  }

  function writeArea(kind, key, value) {
    const area = storageArea(kind);
    try {
      if (!area) return;
      if (value) area.setItem(key, value);
      else area.removeItem(key);
    } catch (_) { /* storage refused: this visit still works */ }
  }

  function readLocal(key) { return readArea('local', key); }
  function writeLocal(key, value) { writeArea('local', key, value); }
  function readTab(key) { return readArea('tab', key); }
  function writeTab(key, value) { writeArea('tab', key, value); }

  function nowSeconds() {
    return Math.floor(Date.now() / 1000);
  }

  // What a JWT says about itself, unverified. Only `iss` and `exp` are read,
  // and only to decide whether a token may be kept and until when; who the
  // person is stays the server's answer.
  function tokenClaims(token) {
    const part = String(token || '').split('.')[1] || '';
    if (!/^[A-Za-z0-9_-]+$/.test(part)) return null;
    try {
      const claims = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((part.length + 3) % 4)));
      return claims && typeof claims === 'object' ? claims : null;
    } catch (_) {
      return null;
    }
  }

  function isSidekickToken(token) {
    const claims = tokenClaims(token);
    return Boolean(claims && claims.iss === SIDEKICK_ISSUER);
  }

  // When a sign-in stops being kept: the server's `expires_at`, else the
  // token's own `exp`, else now plus the lifetime the server named -- and never
  // later than 30 days from now. 0 when nothing says.
  function expiryOf(token, answer) {
    const now = nowSeconds();
    const said = answer && typeof answer === 'object' ? answer : {};
    const claims = tokenClaims(token) || {};
    const at = [Number(said.expires_at), Number(claims.exp), now + Number(said.expires_in_seconds)]
      .find((value) => Number.isFinite(value) && value > now);
    return at ? Math.min(Math.floor(at), now + MAX_SESSION_SECONDS) : 0;
  }

  function readStoredSession() {
    let raw = null;
    try { raw = JSON.parse(readLocal(SESSION_KEY) || 'null'); } catch (_) { raw = null; }
    if (!raw || typeof raw !== 'object') return null;
    const token = typeof raw.token === 'string' ? raw.token.trim() : '';
    const expiresAt = Number(raw.expires_at);
    if (!isSidekickToken(token) || !Number.isFinite(expiresAt) || expiresAt <= 0) return null;
    return { token, expiresAt };
  }

  // The only write of a token to storage. A token the backend did not mint (a
  // Supabase token above all) or one without a future expiry is refused: the
  // sign-in then lasts for this page only.
  function storeSession(token, expiresAt, strict = false) {
    if (!isSidekickToken(token) || !(expiresAt > nowSeconds())) return false;
    const serialized = JSON.stringify({ token, expires_at: expiresAt });
    if (strict) {
      const area = storageArea('local');
      if (!area) return false;
      try { area.setItem(SESSION_KEY, serialized); if (area.getItem(SESSION_KEY) !== serialized) return false; }
      catch (_) { return false; }
    } else writeLocal(SESSION_KEY, serialized);
    return true;
  }

  // Run once, before anything reads the session. A stored session past its
  // expiry is forgotten here and said on init(). A per-tab bearer from before
  // the 30-day session is taken out of sessionStorage first, whatever it is: a
  // Crews token moves into the session, anything else (a Google or Apple
  // sign-in's Supabase token) is traded on init() and never stored.
  function loadSession() {
    const legacy = readTab(LEGACY_TOKEN_KEY).trim();
    const legacyProfile = readTab(PROFILE_KEY);
    writeTab(LEGACY_TOKEN_KEY, '');
    writeTab(PROFILE_KEY, '');
    const loaded = { token: '', expiresAt: 0, expired: false, exchange: '' };
    const stored = readStoredSession();
    if (!stored && readLocal(SESSION_KEY)) writeLocal(SESSION_KEY, '');
    if (stored && stored.expiresAt <= nowSeconds()) {
      writeLocal(SESSION_KEY, '');
      writeLocal(PROFILE_KEY, '');
      loaded.expired = true;
    } else if (stored) {
      return { ...loaded, token: stored.token, expiresAt: stored.expiresAt };
    }
    if (!legacy) return loaded;
    if (!isSidekickToken(legacy)) return { ...loaded, exchange: legacy };
    const expiresAt = expiryOf(legacy, null);
    if (!storeSession(legacy, expiresAt)) return { ...loaded, expired: true };
    if (legacyProfile) writeLocal(PROFILE_KEY, legacyProfile);
    return { ...loaded, token: legacy, expiresAt, expired: false };
  }

  // ---- The code doors, wherever they run ------------------------------------------
  //
  // The phone/email code is used in three places: the
  // sign-in sheet (every page), the /login/ page on the web, and the app hand-off
  // on /login/. It is one implementation (sendCode, verifyCode,
  // ...) that the page running it hands two things:
  //   call(path, body)          one POST to the API and its answer. The sheet and
  //                             the web page send the shared api(); the app
  //                             hand-off sends its own bounded fetch, which
  //                             carries no credential and no stored session.
  //   signedIn(method, answer)  what becomes of a sign-in answer. The sheet and
  //                             the web page keep it as this browser's session
  //                             (adoptSignIn); the app hand-off keeps it in the
  //                             page's memory only, as a candidate: verified, then
  //                             handed straight to the app (takeDoorAnswer).
  // Declared before the hand-off is routed: that path never builds the page's
  // session, so nothing the doors use may reach for it.
  // Projected from app/i18n/locales. test_login_copy checks every entry against the app.
  const loginWords = {
    "en": {
      "시작하기": "Get started",
      "뒤로": "Back",
      "다른 방법으로 로그인": "Sign in another way",
      "닫기": "Close",
      "휴대폰 번호로 시작하기": "Start with your phone number",
      "휴대폰 번호를\n알려 주세요": "What's your\nmobile number?",
      "문자로 인증번호를 보내요": "We'll text you a verification code",
      "휴대폰 번호 010 뒤 8자리": "Mobile number, last 8 digits after 010",
      "인증번호 입력": "Enter code",
      "인증번호 6자리": "6-digit code",
      "인증번호 받기": "Get code",
      "인증번호 다시 받기": "Resend code",
      "{{seconds}}초 뒤 다시 받기": "Resend in {{seconds}}s",
      "다음": "Next",
      "번호 수정": "Edit number",
      "이메일": "Email",
      "확인": "OK",
      "취소": "Cancel",
      "{{provider}}로 로그인": "Sign in with {{provider}}",
      "계속하면 만 14세 이상이며 {{terms}} 및 {{privacy}}에 동의하는 것으로 간주됩니다": "By continuing, you confirm that you are at least 14 years old and agree to the {{terms}} and {{privacy}}.",
      "가입과 로그인을 한 번에": "Sign up or sign in with your number",
      "이메일로 인증번호를 보내요": "We'll email you a verification code.",
      "앱으로 로그인": "Sign in with the crws app",
      "크루즈 앱에서 아래 숫자와 같은 숫자를 골라 승인해 주세요.": "In the crws app, select the number shown below to approve sign-in.",
      "앱에서 고를 숫자": "Number to select in the app",
      "알림이 안 오면 크루즈 앱으로 이 큐알코드를 찍어 주세요.": "If you don't get a notification, scan this QR code with the crws app.",
      "인증번호로 로그인": "Sign in with a code",
      "로그인 요청 큐알코드": "Sign-in QR code",
      "새로 만들기": "New request",
      "앱으로 돌아가기": "Return to the app",
      "이 계정으로 이어서 하기": "Continue with this account",
      "이 브라우저에 로그인된 계정": "Account signed in to this browser",
      "로그인 정보를 확인하고 있어요.": "Checking your sign-in details.",
      "메일로 받은 6자리 인증번호를 입력해 주세요.": "Enter the 6-digit code we emailed you.",
      "문자로 받은 6자리 인증번호를 입력해 주세요.": "Enter the 6-digit code we sent by text.",
      "{{address}}로 인증번호를 보냈어요.": "We sent a code to {{address}}.",
      "휴대폰 번호로\n간편하게 시작해요": "Get started with your\nmobile number",
      "이메일 주소를\n알려 주세요": "What’s your email address?",
      "이메일 수정": "Edit email",
      "받은 인증번호 6자리를 입력해 주세요": "Enter the 6-digit code you received.",
      "이용약관": "Terms of use",
      "개인정보처리방침": "Privacy Policy"
    },
    "ja": {
      "시작하기": "はじめる",
      "뒤로": "戻る",
      "다른 방법으로 로그인": "別の方法でログイン",
      "닫기": "閉じる",
      "휴대폰 번호로 시작하기": "携帯電話番号ではじめる",
      "휴대폰 번호를\n알려 주세요": "携帯電話番号を\n教えてください",
      "문자로 인증번호를 보내요": "SMSで認証コードを送ります",
      "휴대폰 번호 010 뒤 8자리": "携帯電話番号、010の後の8桁",
      "인증번호 입력": "認証番号を入力",
      "인증번호 6자리": "6桁の認証コード",
      "인증번호 받기": "認証番号を受け取る",
      "인증번호 다시 받기": "認証番号を再送",
      "{{seconds}}초 뒤 다시 받기": "{{seconds}}秒後に再送信",
      "다음": "次",
      "번호 수정": "番号を修正",
      "이메일": "メール",
      "확인": "確認",
      "취소": "キャンセル",
      "{{provider}}로 로그인": "{{provider}}でログイン",
      "계속하면 만 14세 이상이며 {{terms}} 및 {{privacy}}에 동의하는 것으로 간주됩니다": "続行すると、満14歳以上であり、{{terms}}と{{privacy}}に同意したものとみなされます。",
      "가입과 로그인을 한 번에": "新規登録もログインもここから",
      "이메일로 인증번호를 보내요": "メールで認証コードを送信します。",
      "앱으로 로그인": "crwsアプリでログイン",
      "크루즈 앱에서 아래 숫자와 같은 숫자를 골라 승인해 주세요.": "crwsアプリで下の数字と同じ数字を選び、ログインを承認してください。",
      "앱에서 고를 숫자": "アプリで選ぶ数字",
      "알림이 안 오면 크루즈 앱으로 이 큐알코드를 찍어 주세요.": "通知が届かない場合は、crwsアプリでこのQRコードを読み取ってください。",
      "인증번호로 로그인": "認証コードでログイン",
      "로그인 요청 큐알코드": "ログイン用QRコード",
      "새로 만들기": "再リクエスト",
      "앱으로 돌아가기": "アプリに戻る",
      "이 계정으로 이어서 하기": "このアカウントで続ける",
      "이 브라우저에 로그인된 계정": "このブラウザでログイン中のアカウント",
      "로그인 정보를 확인하고 있어요.": "ログイン情報を確認しています。",
      "메일로 받은 6자리 인증번호를 입력해 주세요.": "メールで届いた6桁の認証コードを入力してください。",
      "문자로 받은 6자리 인증번호를 입력해 주세요.": "SMSで届いた6桁の認証コードを入力してください。",
      "{{address}}로 인증번호를 보냈어요.": "{{address}}に認証コードを送信しました。",
      "휴대폰 번호로\n간편하게 시작해요": "携帯電話番号で\nかんたんにスタート",
      "이메일 주소를\n알려 주세요": "メールアドレスを入力してください",
      "이메일 수정": "メールアドレスを変更",
      "받은 인증번호 6자리를 입력해 주세요": "届いた6桁の認証コードを入力してください",
      "이용약관": "利用規約",
      "개인정보처리방침": "プライバシーポリシー"
    }
  };

  // Only built-in prompts. Never read inputs, account names, provider errors or callback data.
  function localizeLogin(doc, lang) {
    const words = loginWords[lang];
    function provider(name) { return words['{{provider}}로 로그인'].replace('{{provider}}', name); }
    function label(selector, value) {
      const node = doc.querySelector(selector);
      if (node && !node.childElementCount && node.textContent !== value) {
        node.textContent = value;
        node.lang = lang;
      }
    }
    label('#login-back', words['뒤로']);
    label('#handoff-phone', words['휴대폰 번호로 시작하기']);
    for (const id of ['login-alternatives', 'otp-toggle', 'login-methods-title', 'handoff-other']) {
      label('#' + id, words['다른 방법으로 로그인']);
    }
    label('#login-methods-close', words['닫기']);
    doc.querySelector('#login-methods .options')?.setAttribute('aria-label', words['다른 방법으로 로그인']);
    for (const name of Object.values(LOGIN_PROVIDER_NAMES)) {
      label('[data-login-option="' + name.toLowerCase() + '"]:not([aria-disabled="true"]) .door-label', provider(name));
    }
    label('#handoff-email', provider(words['이메일']));
    label('#login-with-app, .app-login-link', words['앱으로 로그인']);
    label('#code-label', words['인증번호 6자리']);
    label('#code-form button[type=submit]', words['확인']);
    label('#handoff-cancel', words['취소']);
    label('#handoff-return', words['앱으로 돌아가기']);
    label('#handoff-existing', words['이 계정으로 이어서 하기']);
    const account = doc.getElementById('handoff-account')?.firstChild;
    if (account?.nodeType === 3) account.data = words['이 브라우저에 로그인된 계정'];
    label('#app-login-waiting > p:first-child', words['크루즈 앱에서 아래 숫자와 같은 숫자를 골라 승인해 주세요.']);
    label('#app-login-match .note', words['앱에서 고를 숫자']);
    label('#app-login-qr + .note', words['알림이 안 오면 크루즈 앱으로 이 큐알코드를 찍어 주세요.']);
    doc.getElementById('app-login-qr')?.setAttribute('aria-label', words['로그인 요청 큐알코드']);
    label('#app-login-renew', words['새로 만들기']);
    label('#app-login-code', words['인증번호로 로그인']);
    label('#app-login-cancel', words['취소']);

    // Preserve the original links, including the app handoff's in_app flags.
    const consent = words['계속하면 만 14세 이상이며 {{terms}} 및 {{privacy}}에 동의하는 것으로 간주됩니다'];
    const terms = doc.getElementById('login-terms');
    const privacy = doc.getElementById('login-privacy');
    label('.sheet-consent', consent.replace('{{terms}}', words['이용약관']).replace('{{privacy}}', words['개인정보처리방침']));
    if (terms && privacy && terms.parentElement === privacy.parentElement) {
      label('#login-terms', words['이용약관']);
      label('#login-privacy', words['개인정보처리방침']);
      const legal = terms.parentElement;
      legal.lang = lang;
      legal.replaceChildren(...consent.split(/({{terms}}|{{privacy}})/).map(part =>
        part === '{{terms}}' ? terms : part === '{{privacy}}' ? privacy : part));
    }
    const prompts = new Map([
      ['로그인 정보를 확인하고 있어요.', '로그인 정보를 확인하고 있어요.'],
      ['휴대폰 번호로\n간편하게 시작해요', '휴대폰 번호로\n간편하게 시작해요'],
      ['가입과 로그인을 한 번에', '가입과 로그인을 한 번에'],
      ['휴대폰 번호를\n알려 주세요', '휴대폰 번호를\n알려 주세요'],
      ['문자로 인증번호를 보내요', '문자로 인증번호를 보내요'],
      ['휴대폰 번호 뒤 8자리', '휴대폰 번호 010 뒤 8자리'],
      ['이메일 주소를\n알려 주세요', '이메일 주소를\n알려 주세요'],
      ['이메일로 인증번호를 보내요', '이메일로 인증번호를 보내요'],
      ['이메일 주소', '이메일'],
      ['인증번호를\n입력해 주세요', '인증번호 입력'],
      ['받은 인증번호 6자리를 입력해 주세요', '받은 인증번호 6자리를 입력해 주세요'],
      ['다음', '다음'], ['인증번호 받기', '인증번호 받기'],
      ['번호 수정', '번호 수정'], ['이메일 수정', '이메일 수정'],
    ]);
    function step() {
      for (const selector of ['#handoff-title', '#handoff-status', '#value-label', '#login-edit', '#email-form button[type=submit]']) {
        const key = prompts.get(doc.querySelector(selector)?.textContent);
        if (key) label(selector, words[key]);
      }
    }
    function sent(address, instruction) {
      const prefix = address ? words['{{address}}로 인증번호를 보냈어요.'].replace('{{address}}', () => address) + ' ' : '';
      return prefix + words[instruction];
    }
    return { step, sent, resend: seconds => seconds
      ? words['{{seconds}}초 뒤 다시 받기'].replace('{{seconds}}', seconds)
      : words['인증번호 다시 받기'] };
  }

  let loginCopy;
  // The one language the login page speaks: decided once (loadLoginCopy), and every line the page localizes --
  // heading, status, buttons, consent, document title -- follows it. 'ko' is the page as written.
  let loginLang = 'ko';
  // How each provider is named outside Korean (the door labels and the heading of a sign-in under way).
  const LOGIN_PROVIDER_NAMES = { kakao: 'Kakao', naver: 'Naver', google: 'Google', apple: 'Apple' };
  // Set by the app's hand-off before its doors are bound: that sheet speaks the phone's language.
  let loginForApp = false;

  const loginFlow = { generation: 0, resendAt: 0, timer: null };
  const door = { method: 'email', challengeId: null, sending: false, verifying: false, call: null, signedIn: null };
  // Every code the server sends is six digits (login.py: :06d). The field takes no
  // more and sends itself when the sixth arrives.
  const CODE_DIGITS = 6;
  const byId = (id) => document.getElementById(id);

  // ---- Kakao and Naver, wherever they start -----------------------------------------
  //
  // Declared before the hand-off is routed, like the doors above: the hand-off and the
  // website both use these two.
  //
  // What a Kakao or Naver start answered, checked before the browser goes anywhere: the
  // provider's own authorize page (or, with the backend's test providers on, /login/ itself),
  // carrying the challenge the backend minted for this very attempt. Null for anything else.
  function koreanStart(provider, answer, attempt, statePattern) {
    const id = String((answer && answer.state) || '');
    const dot = id.lastIndexOf('.');
    const state = dot > 0 ? id.slice(0, dot) : '';
    if (!statePattern.test(state) || id.slice(dot + 1) !== attempt) return null;
    let url = null;
    try { url = new URL(String((answer && answer.authorize_url) || '')); } catch (_) { return null; }
    const place = url.origin + url.pathname;
    if (url.username || url.password || url.hash || (place !== KOREAN_AUTHORIZE[provider] && place !== KOREAN_TEST_RETURN)) return null;
    if (place === KOREAN_AUTHORIZE[provider] && url.searchParams.get('state') !== id) return null;
    return { destination: url.toString(), state };
  }

  // A door whose provider is not set up in this environment says so on itself and can no
  // longer be pressed; the other doors are as they were.
  function markUnavailable(button) {
    if (!button) return;
    button.disabled = true;
    button.setAttribute('aria-disabled', 'true');
    // /login/ dims a disabled door in its own style; a sheet door is painted on itself (paintBrandDoors).
    if (button.style && button.dataset && button.dataset.brand) button.style.opacity = '0.6';
    const label = typeof button.querySelector === 'function' ? button.querySelector('.door-label') : null;
    if (label) label.textContent = KOREAN_UNAVAILABLE_LABEL;
  }

  // Turnstile in front of the email/phone code.
  //
  // Cloudflare Turnstile (owner 2026-10-04): a bot check before 인증번호 sends a
  // mail or a text. On: the value below is the public Site Key of the widget
  // `sidekick-web-signin` (its hostnames must hold every SITE_ORIGINS host:
  // crws.ai, www.crws.ai, sidekickagent.app). A Site Key is public -- it is meant to ship in the
  // page -- and it is the only Turnstile key that may ever be written here: the
  // Secret Key (the longer one, about 35 characters) stays in Secret Manager,
  // where only the backend reads it to verify `turnstile_token` (siteverify) on
  // POST /auth/start. An empty value turns the check off: no script is loaded,
  // no field is sent and the sheet is exactly what it was. Every page that can
  // show a code form allows https://challenges.cloudflare.com in script-src and
  // frame-src -- the pages with the sheet, and /login/ -- so this value is the
  // only thing to change.
  const TURNSTILE_SITE_KEY = '0x4AAAAAAFNOuJ0YGYEeKx0Q';
  const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  const TURNSTILE_RETRY_MS = 5000;
  const TURNSTILE_FAILED_COPY = '보안 확인을 하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
  const TURNSTILE_EXPIRED_COPY = '보안 확인 시간이 지나 다시 확인하고 있어요.';
  const TURNSTILE_WAIT_COPY = '보안 확인이 끝나면 인증번호를 받을 수 있어요.';
  // One widget per page. A token is single-use and lasts five minutes; `stale`
  // marks a widget that must run again the next time the code form shows.
  const turnstile = { loading: null, widget: null, token: '', stale: false, said: '', retry: null };

  // ---- App handoff receiver --------------------------------------------------

  // Reuse the site's authorize/fetch owner, with an isolated PKCE client per
  // attempt. This is the same /token?grant_type=pkce body auth-js 2.108.2 uses;
  // no shared SDK storage or SIGNED_IN subscription can adopt a candidate.
  async function initAppHandoff(input) {
    loginForApp = true;
    const ACTIVE = 'sidekick_web_app_handoff_active';
    const PREFIX = 'sidekick_web_app_handoff:';
    const FINISHED = 'sidekick_web_app_handoff_finished:';
    const LOGIN_URL = LOGIN_ORIGIN + '/login/';
    // Existing project's public client key; never an account credential.
    const PUBLIC_KEY = 'sb_publishable_nzZjUATdZBWRKZfNLUuCUg_q7TmhhPh';
    const PROOF = /^[A-Za-z0-9_-]{32,128}$/;
    const el = (id) => document.getElementById(id);
    const status = el('handoff-status');
    const choices = el('handoff-choices');
    const existing = el('handoff-existing');
    const back = el('handoff-return');
    const cancel = el('handoff-cancel');
    // Which account this browser's own sign-in is, said beside the button that would
    // hand it to the app. Display only.
    const accountNote = el('handoff-account');
    const who = el('handoff-who');
    const other = el('handoff-other');
    // No door here signs in with ChatGPT, in either app's sheet or on the web (owner 2026-10-17); the iOS app's sheet
    // had none since 2026-10-09 (App Review 5.2.2). Connecting a ChatGPT account as a project's AI is the app's own
    // "AI 연결", not a way in.
    // The two policy links under the card open the pages' in-app form (?in_app=1, /app-mode.js) from either app's
    // sheet, as the apps' own policy links do: the policy alone, with no site menu, no way on to /membership/ or /ai/
    // and nothing about buying on the website. The web page's links are left as they are.
    for (const link of [el('login-terms'), el('login-privacy')]) {
      const href = link && link.getAttribute('href');
      if (!href) continue;
      const policy = new URL(href, LOGIN_URL);
      policy.searchParams.set('in_app', '1');
      link.setAttribute('href', policy.pathname + policy.search);
    }
    // A custom-scheme navigation made without a tap can be ignored outside the system sign-in
    // sheet. If this page is still in front this long after the app was asked for, the link
    // below it is the way back -- the only retry; the page never navigates to the app twice.
    const RETURN_LINK_DELAY_MS = 1500;
    // The app's scheme for this attempt (crws 개명): an app that waits for the new name starts an attempt whose id the
    // server marks `ah_crws…`; every other attempt -- an older app's -- returns to the old name as before. Only these two.
    const appScheme = (id) => (/^ah_crws/.test(String(id || '')) ? 'crws' : 'sidekick');
    // Where an attempt that ended on this page sends the person back: the app takes it as a quiet cancel with a short
    // notice and nothing to exchange (webLoginHandoff.parseHandoffReturnError). It is the one link an ended page offers.
    const endedAppAddress = (id) => appScheme(id) + '://auth/complete?error=expired';
    let pending = null;
    let candidate = null; // bearer lives only in this page's memory
    let browser = null;
    let stopped = false;
    let busy = false;
    let completing = false; // the one completion this attempt may make
    let handedOff = false; // the app has been asked for; its link may still be offered
    let returnWindowOver = false; // the app had RETURN_LINK_DELAY_MS to take over
    let expiryTimer = null;
    let returnTimer = null;
    let callbackExpiresAt = 0;

    function say(message, failed = false) {
      status.textContent = message;
      status.setAttribute('role', failed ? 'alert' : 'status');
    }

    function clearAttempt() {
      if (!pending) return;
      writeTab(PREFIX + pending.id, '');
      if (readTab(ACTIVE) === pending.id) writeTab(ACTIVE, '');
      // A bounded tombstone contains no proofs and prevents reload/remint.
      writeTab(FINISHED + pending.id, String(pending.expires_at));
      pending.oauth = null;
      pending.state = '';
      candidate = null;
      browser = null;
    }

    function stop(message) {
      stopped = true;
      handedOff = false;
      returnWindowOver = false;
      clearTimeout(expiryTimer);
      clearTimeout(returnTimer);
      clearAttempt();
      releaseDoors();
      choices.hidden = true;
      cancel.hidden = true;
      // Never an ended page with nothing to press: the one way on is back to the app, by the person's own tap.
      back.href = endedAppAddress((pending && pending.id) || (input && input.handoff && input.handoff.id));
      back.hidden = false;
      say(message, true);
    }

    function fail(error) {
      const copy = {
        400: '로그인 정보를 확인하지 못했어요. 앱에서 다시 시작해 주세요.',
        401: '로그인이 만료됐어요. 앱에서 다시 시작해 주세요.',
        403: '이 계정으로 계속할 수 없어요. 앱에서 계정을 확인해 주세요.',
        409: '계정이 다르거나 이미 사용한 로그인이에요. 앱에서 다시 시작해 주세요.',
        410: '로그인 시간이 지났거나 취소됐어요. 앱에서 다시 시작해 주세요.',
        429: '잠시 기다린 뒤 앱에서 다시 시작해 주세요.'
      };
      // The one conflict the person can do something about gets its own sentence: the browser
      // holds another account than the one chosen, and only that account may go to the app.
      stop(error && error.mismatch
        ? '이 브라우저의 계정과 선택한 계정이 다르면 앱에 로그인할 수 없어요. 이 브라우저에서 로그아웃한 뒤 앱에서 다시 시작해 주세요.'
        : copy[error && error.status] || '로그인을 확인하지 못했어요. 앱에서 다시 시작해 주세요.');
    }

    function assertCurrent() {
      if (stopped || !pending || pending.expires_at <= nowSeconds()) throw { status: 410 };
      if (readTab(ACTIVE) !== pending.id) throw { status: 409 };
    }

    function persist() {
      assertCurrent();
      const serialized = JSON.stringify(pending);
      writeTab(PREFIX + pending.id, serialized);
      if (readTab(PREFIX + pending.id) !== serialized) throw { status: 400 };
    }

    async function request(url, bearer, body, extraHeaders = {}, method = body === undefined ? 'GET' : 'POST') {
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', ...extraHeaders,
          ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error'
      });
      if (!response.ok) throw { status: response.status };
      return response.json();
    }

    function base64url(bytes) {
      return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function randomProof() {
      return base64url(window.crypto.getRandomValues(new Uint8Array(32)));
    }

    async function digest(value) {
      const bytes = new window.TextEncoder().encode(value);
      return base64url(new Uint8Array(await window.crypto.subtle.digest('SHA-256', bytes)));
    }

    async function browserFingerprint() {
      const stored = readStoredSession();
      // Presence, expiry and bearer changes (including logout in another tab)
      // fence this attempt, even if the new bearer names the same account.
      return stored ? digest(stored.token + ':' + stored.expiresAt) : '';
    }

    async function checkBrowser() {
      assertCurrent();
      if (await browserFingerprint() !== pending.browser_fingerprint) throw { status: 409 };
      assertCurrent();
      if (browser && browser.expiresAt <= nowSeconds()) throw { status: 401 };
    }

    function checkedCandidate(answer) {
      const token = String((answer && answer.access_token) || '');
      const id = String((answer && answer.user && answer.user.id) || '');
      const expiresAt = expiryOf(token, answer);
      if (!isSidekickToken(token) || !SAFE_ID.test(id) || expiresAt <= nowSeconds()) throw { status: 401 };
      if (pending.browser_user_id && pending.browser_user_id !== id) throw { status: 409, mismatch: true };
      return { token, id, expiresAt };
    }

    async function verifyCandidate(person) {
      const answer = await request(API_ORIGIN + '/auth/session', person.token);
      await checkBrowser();
      if (!answer || !answer.user || answer.user.id !== person.id) throw { status: 409 };
      if (person.expiresAt <= nowSeconds()) throw { status: 401 };
    }

    async function startProvider(provider) {
      if (busy || stopped || !SUPABASE_PROVIDERS[provider]) return;
      busy = true;
      choices.hidden = true;
      try {
        await checkBrowser();
        // The hint never sends credentials or starts a provider by itself.
        const verifier = randomProof();
        const oauthState = randomProof();
        const challenge = await digest(verifier);
        await checkBrowser();
        pending.provider = provider;
        pending.oauth = { state: oauthState, verifier,
          expires_at: Math.min(nowSeconds() + 300, pending.expires_at) };
        pending.phase = 'provider';
        persist();
        const redirect = new URL(LOGIN_URL);
        redirect.searchParams.set('oauth_attempt', pending.id);
        redirect.searchParams.set('oauth_state', oauthState);
        const authorize = new URL(SUPABASE_ORIGIN + '/auth/v1/authorize');
        authorize.searchParams.set('provider', provider);
        authorize.searchParams.set('redirect_to', redirect.toString());
        authorize.searchParams.set('code_challenge', challenge);
        authorize.searchParams.set('code_challenge_method', 's256');
        if (provider === 'google') {
          authorize.searchParams.set('prompt', 'select_account');
          authorize.searchParams.set('hl', 'ko');
        }
        loginMethodTitle(provider);
        say(SUPABASE_PROVIDERS[provider] + '로 이동하고 있어요.');
        window.location.assign(authorize.toString());
      } catch (error) { fail(error); }
      finally { busy = false; }
    }

    // Kakao and Naver from either app's sheet: the backend starts the provider with this attempt's S256 challenge and
    // sends the browser back here as `?oauth_attempt=<this attempt>&oauth_state=…&code=…` -- the same return Google and
    // Apple make -- and receiveProvider trades the code with the verifier kept in this tab. A provider with no
    // credentials here (503) says so on its button, and the other doors stay.
    async function startKorean(provider, button) {
      if (busy || stopped || !Object.hasOwn(KOREAN_PROVIDERS, provider)) return;
      busy = true;
      choices.hidden = true;
      try {
        await checkBrowser();
        const verifier = randomProof();
        const challenge = await digest(verifier);
        await checkBrowser();
        pending.provider = provider;
        pending.oauth = { state: '', verifier, expires_at: Math.min(nowSeconds() + 300, pending.expires_at) };
        pending.phase = 'provider';
        persist();
        loginMethodTitle(provider);
        say(KOREAN_PROVIDERS[provider] + ' 로그인으로 이동하고 있어요.');
        const started = await request(API_ORIGIN + '/auth/oauth/' + provider + '/web/start', '',
          { return_to: 'app_handoff', attempt: pending.id, code_challenge: challenge });
        await checkBrowser();
        const going = koreanStart(provider, started, pending.id, KOREAN_HANDOFF_STATE);
        if (!going) throw { status: 400 };
        pending.oauth.state = going.state;
        persist();
        window.location.assign(going.destination);
      } catch (error) {
        if (error && error.status === 503 && !stopped && pending) {
          // Not this attempt's end: the door says it is not ready, and the person picks another.
          pending.oauth = null;
          pending.phase = 'choosing';
          try { persist(); markUnavailable(button); choices.hidden = false; loginMethodTitle(null); say(KOREAN_UNAVAILABLE_COPY); }
          catch (failure) { fail(failure); }
        } else fail(error);
      } finally { busy = false; }
    }

    // Sign in with Apple must be revocable when the account is deleted (App Review 5.1.1(v)), and Apple revokes
    // against a refresh token. The app's Apple sign-in runs here, and Supabase hands Apple's own refresh token to
    // this page exactly once, in its PKCE answer. It goes straight to the backend's existing revocation-material
    // route through the one request helper, which proves it with Apple and seals it for account deletion; this page
    // never stores it. Best effort and bounded: a failure or a slow answer never stops the sign-in.
    const APPLE_MATERIAL_WAIT_MS = 8000;
    async function sendAppleRevocationMaterial(appleRefreshToken, bearer) {
      if (!appleRefreshToken || !bearer) return;
      let timer = null;
      const waited = new Promise((resolve) => { timer = setTimeout(resolve, APPLE_MATERIAL_WAIT_MS); });
      try {
        await Promise.race([
          request(API_ORIGIN + '/auth/apple/revocation-material', bearer, { refresh_token: appleRefreshToken })
            .catch(() => null),
          waited
        ]);
      } finally {
        clearTimeout(timer);
      }
    }

    async function receiveProvider(returned) {
      const oauth = pending.oauth;
      if (!oauth || pending.phase !== 'provider' || returned.attempt !== pending.id
          || returned.state !== oauth.state || oauth.expires_at <= nowSeconds()
          || !PROOF.test(oauth.verifier)) throw { status: 400 };
      if (returned.error) throw { status: 400 };
      await checkBrowser();
      pending.phase = 'exchanging';
      persist(); // A lost response or reload must start a fresh attempt.
      loginMethodTitle(pending.provider);
      say('선택한 계정을 확인하고 있어요.');
      if (Object.hasOwn(KOREAN_PROVIDERS, pending.provider)) {
        // The backend's own code, bound to this attempt and to the verifier only this tab holds.
        if (!KOREAN_HANDOFF_STATE.test(oauth.state)) throw { status: 400 };
        const korean = await request(API_ORIGIN + '/auth/oauth/exchange', '', { provider: pending.provider,
          state: oauth.state + '.' + pending.id, code: returned.code, app_state: pending.id, code_verifier: oauth.verifier });
        returned.code = '';
        await checkBrowser();
        candidate = checkedCandidate(korean);
        await verifyCandidate(candidate);
        await returnToApp();
        return;
      }
      const providerAnswer = await request(SUPABASE_ORIGIN + '/auth/v1/token?grant_type=pkce', '',
        { auth_code: returned.code, code_verifier: oauth.verifier }, { apikey: PUBLIC_KEY });
      returned.code = '';
      await checkBrowser();
      const providerToken = String((providerAnswer && providerAnswer.access_token) || '');
      if (!providerToken) throw { status: 401 };
      // Apple's own refresh token, read once for revocation and never kept (see sendAppleRevocationMaterial).
      const appleRefreshToken = pending.provider === 'apple' && providerAnswer
        ? String(providerAnswer.provider_refresh_token || '') : '';
      const answer = await request(API_ORIGIN + '/auth/session/exchange', providerToken, undefined, {}, 'POST');
      await checkBrowser();
      candidate = checkedCandidate(answer);
      await verifyCandidate(candidate);
      await sendAppleRevocationMaterial(appleRefreshToken, candidate.token);
      // The person has just chosen this account at the provider: no second question.
      await returnToApp();
    }

    // "이 계정으로 계속하기" is the one explicit tap this page still asks for: the person's own
    // choice of the account this browser already holds. It is the action itself -- the account
    // is checked and the app is asked for at once, with no second confirm.
    async function selectExisting() {
      if (busy || stopped || !browser) return;
      busy = true;
      choices.hidden = true;
      say('계정을 확인하고 있어요.');
      try {
        await checkBrowser();
        candidate = { token: browser.token, id: pending.browser_user_id, expiresAt: browser.expiresAt };
        await verifyCandidate(candidate);
        await returnToApp();
      } catch (error) { fail(error); }
      finally { busy = false; }
    }

    // The phone or email code answers in this page rather than by a redirect.
    // They run the shared door functions; what comes back is held here as a candidate, the
    // same way as the account a provider returns -- in memory, never as this browser's
    // session. Once it checks out, the person -- who has just signed in on purpose -- goes
    // straight back to the app.
    async function doorRequest(path, body) {
      try { return await request(API_ORIGIN + path, '', body); }
      catch (error) { throw error && typeof error.status === 'number' ? error : { status: 0, network: true }; }
    }

    // `method` is the door's name (the seam's contract); the answer is handled the same for all.
    // A second answer that arrives while one is being taken is dropped, never completed.
    async function takeDoorAnswer(method, answer) {
      if (busy || stopped) return;
      busy = true;
      choices.hidden = true;
      say('계정을 확인하고 있어요.');
      try {
        await checkBrowser();
        const person = checkedCandidate(answer);
        await verifyCandidate(person);
        candidate = person;
        await returnToApp();
      } catch (error) { fail(error); }
      finally { busy = false; }
    }

    // The browser's own sign-in, named in masked form (GET /account). A failed read only
    // leaves the words general; the fence on the attempt does not depend on it.
    async function showBrowserAccount() {
      let info = null;
      try { info = await request(API_ORIGIN + '/account', browser.token); } catch (_) { info = null; }
      await checkBrowser();
      const label = accountLabel(info);
      if (who) { who.textContent = label; who.hidden = !label; }
      if (accountNote) accountNote.hidden = false;
      if (other) other.hidden = false;
    }

    function callbackUrl(answer) {
      if (!answer || answer.attempt_id !== pending.id) throw { status: 400 };
      const expiry = Number(answer.expires_at);
      const now = nowSeconds();
      // The server mints a 60-second code; a slightly slower device clock must not reject it.
      const clockSkewSeconds = 5;
      if (!Number.isInteger(expiry) || expiry <= now
          || expiry > Math.min(now + 60 + clockSkewSeconds, pending.expires_at, candidate.expiresAt)) throw { status: 410 };
      const url = new URL(answer.callback_url);
      const keys = Array.from(url.searchParams.keys()).sort();
      if (url.protocol !== appScheme(pending.id) + ':' || url.hostname !== 'auth' || url.pathname !== '/complete'
          || url.username || url.password || url.port || url.hash || keys.join(',') !== 'code,state'
          || !PROOF.test(url.searchParams.get('code') || '') || url.searchParams.get('state') !== pending.state)
        throw { status: 400 };
      return { url: url.toString(), expiry };
    }

    // The candidate is held and verified (a valid session, the account fence, /auth/session), so
    // the app is asked for now: one POST /auth/app-handoff/complete, its callback_url checked
    // exactly as ever, then one replace navigation to it (the page does not stay in history).
    // Every way here holds `busy`, and `completing` lets this run once per attempt however it
    // is reached. A failure ends the attempt with its sentence (fail); nothing retries by itself.
    async function returnToApp() {
      if (completing || stopped || !candidate) return;
      completing = true;
      await checkBrowser();
      pending.oauth = null;
      pending.selected_user_id = candidate.id;
      pending.phase = 'completing';
      persist(); // A lost response or reload must start a fresh attempt.
      releaseDoors();
      choices.hidden = true;
      cancel.hidden = true;
      say('로그인했어요. 앱으로 돌아가는 중이에요…');
      const answer = await request(API_ORIGIN + '/auth/app-handoff/complete', candidate.token,
        { attempt_id: pending.id, state: pending.state, workspace_id: null });
      await checkBrowser();
      const returned = callbackUrl(answer);
      stopped = true;
      handedOff = true;
      clearTimeout(expiryTimer);
      clearAttempt();
      back.href = returned.url;
      callbackExpiresAt = returned.expiry;
      expiryTimer = setTimeout(() => stop('앱으로 돌아갈 시간이 지났어요. 앱에서 다시 시작해 주세요.'),
        Math.max(0, returned.expiry * 1000 - Date.now()));
      window.location.replace(returned.url);
      returnTimer = setTimeout(() => { returnWindowOver = true; showReturnLink(); }, RETURN_LINK_DELAY_MS);
    }

    // The link is offered only once the app has had its chance and this page is still in front;
    // it is a real link, so its tap is the person's own navigation -- the only retry there is.
    function showReturnLink() {
      if (!handedOff || !returnWindowOver || document.visibilityState !== 'visible'
          || callbackExpiresAt <= nowSeconds()) return;
      back.hidden = false;
      say('계정을 확인했어요. 앱으로 돌아가 로그인을 마쳐 주세요.');
    }

    cancel.addEventListener('click', () => stop('로그인을 취소했어요. 이 창을 닫고 앱에서 다시 시작해 주세요.'));
    back.addEventListener('click', (event) => {
      if (handedOff && callbackExpiresAt <= nowSeconds()) {
        event.preventDefault();
        stop('앱으로 돌아갈 시간이 지났어요. 앱에서 다시 시작해 주세요.');
      }
    });
    existing.addEventListener('click', selectExisting);
    el('handoff-google').addEventListener('click', () => startProvider('google'));
    el('handoff-apple').addEventListener('click', () => startProvider('apple'));
    // A copy of the page cached from before the other doors existed has only these two; it
    // keeps working with them (the page and this script are published together, not cached together).
    for (const provider of Object.keys(KOREAN_PROVIDERS)) {
      const button = el('handoff-' + provider);
      if (button) button.addEventListener('click', () => startKorean(provider, button));
    }
    door.call = doorRequest;
    door.signedIn = takeDoorAnswer;
    bindLoginDoors();
    window.addEventListener('storage', (event) => {
      if (!stopped && (event.key === null || event.key === SESSION_KEY)) fail({ status: 409 });
    });
    window.addEventListener('hashchange', () => {
      // Same-document navigation does not rerun the inline bootstrap. Scrub
      // it immediately and require a fresh app attempt instead of rebinding.
      try { history.replaceState(null, '', '/login/'); } catch (_) {}
      fail({ status: 409 });
    });
    window.addEventListener('pageshow', (event) => {
      if (event.persisted && !stopped) fail({ status: 409 });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      // Back at a page the app did not take over: the link is there to tap.
      if (handedOff) { showReturnLink(); return; }
      if (stopped) return;
      checkBrowser().catch(fail);
    });

    try {
      if (!input || input.invalid || !window.crypto || !window.crypto.subtle) throw { status: 400 };
      // Sweep only this receiver's expired attempt/proof/tombstone records.
      const area = storageArea('tab');
      if (!area) throw { status: 400 };
      for (const key of Object.keys(area)) {
        if (!key.startsWith(PREFIX) && !key.startsWith(FINISHED)) continue;
        let expiry = 0;
        try { expiry = key.startsWith(FINISHED) ? Number(readTab(key)) : JSON.parse(readTab(key)).expires_at; } catch (_) {}
        if (!(expiry > nowSeconds())) writeTab(key, '');
      }
      if (input.handoff) {
        const entry = input.handoff;
        if (readTab(FINISHED + entry.id)) throw { status: 409 };
        if (readTab(PREFIX + entry.id)) {
          pending = JSON.parse(readTab(PREFIX + entry.id));
          throw { status: 409 };
        }
        const old = readTab(ACTIVE);
        if (old) {
          let oldExpiry = nowSeconds() + 600;
          try { oldExpiry = JSON.parse(readTab(PREFIX + old)).expires_at; } catch (_) {}
          writeTab(FINISHED + old, String(Math.min(oldExpiry, nowSeconds() + 600)));
          writeTab(PREFIX + old, '');
        }
        writeTab(ACTIVE, entry.id);
        pending = { id: entry.id, state: entry.state, provider: entry.provider, phase: 'choosing',
          expires_at: nowSeconds() + 600, browser_fingerprint: await browserFingerprint(),
          browser_user_id: '', selected_user_id: '', oauth: null };
        persist();
      } else {
        const id = input.provider ? input.provider.attempt : readTab(ACTIVE);
        if (!SAFE_ID.test(id || '') || readTab(ACTIVE) !== id || readTab(FINISHED + id)) throw { status: 400 };
        pending = JSON.parse(readTab(PREFIX + id) || 'null');
        if (!pending || pending.id !== id || !PROOF.test(pending.state)
            || !Number.isInteger(pending.expires_at) || pending.expires_at > nowSeconds() + 600
            || !['choosing', 'provider'].includes(pending.phase)) throw { status: 409 };
      }
      await checkBrowser();
      const stored = readStoredSession();
      if (stored) {
        browser = stored;
        const answer = await request(API_ORIGIN + '/auth/session', browser.token);
        await checkBrowser();
        const id = String((answer && answer.user && answer.user.id) || '');
        if (!SAFE_ID.test(id) || (pending.browser_user_id && pending.browser_user_id !== id)) throw { status: 409 };
        pending.browser_user_id = id;
        persist();
        existing.hidden = false;
        await showBrowserAccount();
      }
      expiryTimer = setTimeout(() => fail({ status: 410 }), Math.max(0, pending.expires_at * 1000 - Date.now()));
      cancel.hidden = false;
      if (input.provider) {
        busy = true;
        try { await receiveProvider(input.provider); } finally { busy = false; }
      } else {
        choices.hidden = false;
        say(browser ? '이 브라우저의 계정으로 계속하거나, 같은 계정으로 로그인해 주세요.'
          : '로그인 방법을 골라 주세요. 마치면 앱으로 돌아가요.');
        // The app's own first screen already offers the phone number, so a login it opened here starts on the other
        // doors (#7357); 닫기 brings back the phone door. Display only: the attempt is the same either way. A browser
        // already signed in keeps its 이 계정으로 이어서 하기 in front instead.
        const methods = el('login-methods');
        if (!browser && methods && typeof methods.showModal === 'function' && !methods.open) methods.showModal();
        // The app's hint stresses one door; it never starts it and never hides the others.
        const hinted = pending.provider ? el('handoff-' + pending.provider) : null;
        if (hinted) {
          hinted.setAttribute('data-hint', 'true');
          if (typeof hinted.focus === 'function') hinted.focus();
        }
      }
    } catch (error) { fail(error); }
    finally { delete window.__sidekickLoginInput; }
  }

  // The app hand-off this tab began and has not finished, while it is inside its ten
  // minutes: what a reload of the bare address returns to (the fragment is scrubbed on
  // arrival). One that ran out is not resumed -- the bare address is then the web login.
  function resumableHandoff() {
    const id = readTab('sidekick_web_app_handoff_active');
    if (!SAFE_ID.test(id)) return false;
    let record = null;
    try { record = JSON.parse(readTab('sidekick_web_app_handoff:' + id) || 'null'); } catch (_) { record = null; }
    return Boolean(record && record.id === id && Number.isInteger(record.expires_at) && record.expires_at > nowSeconds());
  }

  const LOGIN_RECEIVER = window.location.pathname === '/login/';
  const loginInput = window.__sidekickLoginInput;
  // The login the app opened /ai/ with, left by the first script in that page's <head>: taken out of its window property
  // here, once, so nothing else can reach it (see "App→Web in the device browser").
  let appLoginInput = LOGIN_RECEIVER ? null : takeAppLoginInput();
  // The notice under /ai/'s header that says which account the app's login became, once it has (see showAppLoginNotice).
  let appLoginNotice = null;
  // Bumped by every read of the account for that notice and by its removal: only the newest read may say anything.
  let appLoginRead = 0;
  // The app's login redeemed into a browser that was signed in to nobody, waiting for the person to continue into it:
  // {token, adopt}. Kept in this page's memory only; dropped (and revoked) with its notice.
  let appLoginHeld = null;
  // App handoff never subscribes or adopts this browser's shared account.
  if (LOGIN_RECEIVER && loginInput && (loginInput.mode === 'app'
      || (!loginInput.invalid && loginInput.mode === 'none'
        && resumableHandoff() && !readTab('sidekick_web_pkce_active')))) {
    initAppHandoff(loginInput);
    return;
  }
  // Generic callbacks must not migrate, expire or delete the source session.
  const sourceAtLoad = LOGIN_RECEIVER ? readStoredSession() : null;
  const loaded = LOGIN_RECEIVER ? { token: sourceAtLoad ? sourceAtLoad.token : '',
    expiresAt: sourceAtLoad ? sourceAtLoad.expiresAt : 0, expired: false, exchange: '' } : loadSession();

  const session = {
    webHandoff: null,
    handoffGeneration: 0,
    token: loaded.token,
    // Epoch seconds; 0 for a sign-in this page could not keep.
    expiresAt: loaded.expiresAt,
    user: null,
    // The server's name for how this bearer was issued (GET /auth/session):
    // `sidekick-email|phone|chatgpt|kakao|google|apple`, or `supabase`.
    source: '',
    // True once the server answered for this token.
    checked: false,
    profile: readProfile()
  };
  // The sheet and the web login page keep what a door answers as this browser's
  // session; the app hand-off supplies its own pair (see "The code doors").
  door.call = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });
  door.signedIn = adoptSignIn;
  const hooks = { onSignedIn: null, onSignedOut: null, onDismiss: null, onNotice: null };
  let sheetOpener = null;
  let toastTimer = null;
  let expiryTimer = null;

  function cleanText(value, max) {
    const text = typeof value === 'string' ? value.trim() : '';
    return text && text.length <= max && !/[\u0000-\u001f\u007f]/.test(text) ? text : '';
  }

  // A phone number is shown only as the server masked it: digits, dashes and
  // at least one `*`.
  function maskedPhone(value) {
    const text = cleanText(value, 32);
    return /^[0-9*+ -]{4,32}$/.test(text) && text.includes('*') ? text : '';
  }

  // An address shown without its middle, as the backend masks it (_mask_email): the first
  // and last letter before the @. Enough to tell which of their addresses it is.
  function maskedEmail(value) {
    const text = cleanText(value, 254);
    const at = text.indexOf('@');
    if (at < 1 || at !== text.lastIndexOf('@') || at === text.length - 1) return '';
    const local = text.slice(0, at);
    return (local.length <= 2 ? local.slice(0, 1) + '*' : local.slice(0, 1) + '***' + local.slice(-1)) + text.slice(at);
  }

  // Which account a sign-in is, in one line, from GET /account: the masked address or the
  // number the server masked, then the door it came through. Never an id, a name or a full number.
  function accountLabel(info) {
    if (!info || typeof info !== 'object') return '';
    const detail = maskedEmail(info.email) || maskedPhone(info.phone_masked);
    return [detail, Object.hasOwn(METHOD_LABELS, info.method) ? METHOD_LABELS[info.method] : ''].filter(Boolean).join(' · ');
  }

  // Marks that are not seen but change what is seen around them: soft hyphen, zero-width characters, bidirectional
  // marks, overrides and isolates, the byte-order mark. A value holding one is not shown: it could make a line read as
  // something other than what it holds.
  const UNSEEN_MARKS = /[\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]/;

  function plainText(value, max) {
    const text = cleanText(value, max);
    return text && !UNSEEN_MARKS.test(text) ? text : '';
  }

  // The sentence the app-login notice says (showAppLoginNotice), from GET /account's answer for the session just taken
  // over; '' when there is no answer to read (the notice then says APP_LOGIN_UNREAD_COPY). First what the person signed in
  // with, which the server checked: the whole address, else the number as the server masked it (never a whole number).
  // Then the account's name, which comes from the sign-in provider and so can be anything its holder chose -- it is shown
  // only when there is neither, and never when it could pass for an address or a number. Then the door the account came
  // through, by the name the site uses for it: an account the app made with Kakao, or with Apple's hidden address, has no
  // address or name the server can give, and that is an answer, not a failure. Nothing else of the answer (no id) is used.
  function appLoginAccount(info) {
    if (!info || typeof info !== 'object' || Array.isArray(info)) return null;
    const email = plainText(info.email, 254);
    const address = (/^[^\s@]+@[^\s@]+$/.test(email) ? email : '') || maskedPhone(info.phone_masked);
    if (address) return { address };
    const name = plainText(info.display_name, 80);
    if (name && !name.includes('@') && /\p{L}/u.test(name)) return { name };
    const door = typeof info.method === 'string' && Object.hasOwn(METHOD_LABELS, info.method) ? METHOD_LABELS[info.method] : '';
    return door ? { door } : {};
  }

  function appLoginSentence(info) {
    const account = appLoginAccount(info);
    if (!account) return '';
    if (account.address) return `크루즈 로그인 계정: ${account.address}`;
    if (account.name) return `${account.name} 님의 계정으로 이어졌어요.`;
    return account.door ? `크루즈 로그인 계정: ${account.door} 로그인` : APP_LOGIN_SIGNED_IN_COPY;
  }

  // The question the held login asks (see appLoginHeld), naming the account the same way; '' when there is no answer to
  // read, so the person is never asked to continue into an account the page could not name.
  function appLoginQuestion(info) {
    const account = appLoginAccount(info);
    if (!account) return '';
    const label = account.address || (account.name && `${account.name} 님의 계정`)
      || (account.door && `${account.door}로 로그인한 계정`) || '앱에서 연 크루즈 계정';
    return `이 계정으로 로그인할까요? ${label}`;
  }

  // A display hint only. Anything that does not look like one is dropped.
  function readProfile() {
    let raw = null;
    try { raw = JSON.parse(readLocal(PROFILE_KEY) || 'null'); } catch (_) { raw = null; }
    if (!raw || typeof raw !== 'object' || !METHOD_PHRASES[raw.method]) return null;
    const userId = cleanText(raw.user_id, 160);
    return {
      method: raw.method,
      email: cleanText(raw.email, 254),
      phone: maskedPhone(raw.phone),
      name: cleanText(raw.name, 80),
      user_id: SAFE_ID.test(userId) ? userId : ''
    };
  }

  function saveProfile(profile) {
    session.profile = profile;
    writeLocal(PROFILE_KEY, profile ? JSON.stringify(profile) : '');
  }

  // What a sign-in answer said about the person. Only fields meant for display:
  // a masked phone number, never the full one.
  function rememberAccount(method, user) {
    const person = user && typeof user === 'object' ? user : {};
    const userId = String(person.id || '');
    saveProfile({
      method,
      email: cleanText(person.email, 254),
      phone: maskedPhone(person.phoneMasked),
      name: cleanText(person.name, 80),
      user_id: SAFE_ID.test(userId) ? userId : ''
    });
  }

  // GET /account's answer, so the header menu says what the account page says:
  // which door the person used (the server knows it even when the token was
  // traded) and the address to show.
  function learnAccount(answer) {
    if (!session.token || !answer || typeof answer !== 'object') return;
    const id = String(answer.id || '');
    const hinted = session.profile ? session.profile.method : '';
    const method = METHOD_PHRASES[answer.method] ? answer.method : hinted;
    if (!METHOD_PHRASES[method]) return;
    saveProfile({
      method,
      email: cleanText(answer.email, 254),
      phone: maskedPhone(answer.phone_masked),
      name: cleanText(answer.display_name, 80),
      user_id: SAFE_ID.test(id) ? id : ''
    });
  }

  // A sign-in's answer becomes this browser's session.
  function setToken(token, user, expiresAt, strict = false) {
    const value = String(token || '').trim();
    if (!value || (strict && !storeSession(value, expiresAt, true))) return false;
    invalidateWebLogin();
    retireWebHandoff();
    session.token = value;
    session.expiresAt = expiresAt > 0 ? expiresAt : 0;
    session.user = user && typeof user === 'object' ? user : null;
    session.source = '';
    session.checked = false;
    if (!strict) storeSession(value, session.expiresAt);
    scheduleExpiry();
    return true;
  }

  // Forgets the session in this tab, and in storage when storage still holds
  // this tab's own session. Another tab may have signed in again in the
  // meantime; its newer session is not this tab's to delete.
  function clearLocalSession() {
    const toast = $('auth-toast');
    if (toast) toast.hidden = true;
    removeAppLoginNotice();
    invalidateWebLogin();
    retireWebHandoff();
    const mine = session.token;
    session.token = '';
    session.expiresAt = 0;
    session.user = null;
    session.source = '';
    session.checked = false;
    session.profile = null;
    scheduleExpiry();
    const stored = readStoredSession();
    if (!stored || stored.token === mine) {
      writeLocal(SESSION_KEY, '');
      writeLocal(PROFILE_KEY, '');
    }
    writeTab(LEGACY_TOKEN_KEY, '');
    writeTab(PROFILE_KEY, '');
    writeTab(HANDOFF_KEY, '');
    writeTab(RETURN_KEY, '');
  }

  // Signing out ends the session on the server too (POST /auth/logout revokes
  // this token's own session, and a traded Google/Apple session's source), then
  // forgets it here. The local part happens first and does not wait: a dropped
  // connection must not leave the person signed in on a shared computer.
  // `server: false` is for a token the server already refused, or one another
  // tab already ended -- there is nothing left to revoke. `silent: true` is for
  // a page that resets itself and needs no hook back. `home: true` is for the
  // 로그아웃 a person pressed (the header menu, the account page): once this
  // browser has forgotten the session they land on the site's home, not on the
  // signed-out view of the page they were on (owner 2026-11-10). An expiry or a
  // refused token never passes it, so those still say why on the same page.
  function signOut(options = {}) {
    const bearer = session.token;
    clearLocalSession();
    try { window.SidekickWebAnalytics?.logout(options.server !== false && !options.silent)?.catch(() => {}); } catch (_) {}
    closeMenu(false);
    renderHeader();
    if (bearer && options.server !== false) {
      api('/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${bearer}` },
        keepalive: true
      }).catch(() => { /* best effort: the token is already gone from this browser */ });
    }
    if (options.home && window.location.pathname !== HOME_PATH) {
      window.location.assign(HOME_PATH);
      return;
    }
    if (!options.silent) {
      if (typeof hooks.onSignedOut === 'function') hooks.onSignedOut();
      else showToast('로그아웃했어요.', false);
    }
  }

  // ---- Expiry and other tabs ---------------------------------------------------

  function sessionExpired() {
    return Boolean(session.token && session.expiresAt && session.expiresAt <= nowSeconds());
  }

  // The session ran out while a page was open: the page drops to its signed-out
  // view at once, and says why. Nothing to revoke on the server.
  function expireSession() {
    if (!session.token) return;
    signOut({ server: false });
    notify(EXPIRED_COPY, true);
  }

  function scheduleExpiry() {
    if (expiryTimer) clearTimeout(expiryTimer);
    expiryTimer = null;
    if (!session.token || !session.expiresAt) return;
    const wait = Math.max(0, session.expiresAt * 1000 - Date.now());
    expiryTimer = setTimeout(() => {
      if (sessionExpired()) expireSession();
      else scheduleExpiry();
    }, Math.min(wait, MAX_TIMER_MS));
  }

  // Another tab signed in, signed out or switched accounts. Storage is read
  // again rather than the event trusted: what counts is what is stored now.
  async function followOtherTab() {
    const stored = readStoredSession();
    const token = stored && stored.expiresAt > nowSeconds() ? stored.token : '';
    if (token === session.token) return;
    if (!token) {
      if (session.token) signOut({ server: false });
      return;
    }
    if (session.token) signOut({ server: false, silent: true });
    session.token = token;
    session.expiresAt = stored.expiresAt;
    session.profile = readProfile();
    scheduleExpiry();
    renderHeader();
    await validateSession();
    renderHeader();
    if (session.token === token && typeof hooks.onSignedIn === 'function') {
      await hooks.onSignedIn(session.user, { otherTab: true });
    }
  }

  window.addEventListener('storage', (event) => {
    if (event.storageArea !== storageArea('local')) return;
    if (event.key !== null && event.key !== SESSION_KEY) return;
    if (LOGIN_RECEIVER) invalidateWebLogin('계정이 바뀌었어요. 로그인을 다시 시작해 주세요.');
    else { invalidateWebLogin(); followOtherTab(); }
  });

  // BEGIN generated apiClient.mjs
  // Auth lifetimes, deadlines, shared reads and HTTP status handling belong to the platform.
  // Keep the serialized bytes available for integrity checks before sending.
  /** @typedef {{method?:string, headers?:Record<string,string>, body?:unknown, signal?:AbortSignal}} ApiOptions */
  /** @typedef {{code?:string, message_user?:string, reason?:string}} ApiDetail */
  /**
   * @param {string} API_ORIGIN
   * @param {string} path
   * @param {ApiOptions} requestOptions
   * @param {{token?:string, encoded?:boolean}} session
   */
  function apiRequest(API_ORIGIN, path, requestOptions = {}, session = {}) {
    const { encoded = false } = session;
    if (typeof path !== 'string' || !/^\/(?![\\/])/.test(path)) throw new Error('Invalid API path');
    const { body, ...rest } = requestOptions;
    if (encoded && body != null && typeof body !== 'string') throw new Error('Expected serialized JSON');
    /** @type {Record<string,string>} */
    const headers = { ...(encoded || body ? { 'Content-Type': 'application/json' } : {}), ...requestOptions.headers };
    if (!Object.keys(headers).some(key => key !== 'Authorization' && key.toLowerCase() === 'authorization')) {
      if (session.token && !headers.Authorization) headers.Authorization = `Bearer ${session.token}`;
    }
    const init = encoded ? { ...rest, headers, body: /** @type {string|undefined} */ (body) }
      : { ...rest, headers, body: requestOptions.body ? JSON.stringify(requestOptions.body) : undefined };
    return { url: API_ORIGIN + path, init, send: (request = init) => fetch(`${API_ORIGIN}${path}`, request) };
  }

  /** @param {{detail?:string|ApiDetail}|null} payload */
  function apiDetail(payload) {
    return payload?.detail ?? null;
  }
  // END generated apiClient.mjs

  async function api(path, options = {}) {
    const { onResponseHeaders, ...requestOptions } = options;
    let response;
    try {
      response = await apiRequest(API_ORIGIN, path, requestOptions, { token: session.token, encoded: true }).send();
    } catch (cause) {
      const error = new Error('network_failed');
      error.status = 0;
      error.network = true;
      error.aborted = Boolean(cause && cause.name === 'AbortError');
      error.detail = '';
      error.code = '';
      error.maintenance = inMaintenance();
      throw error;
    }
    onResponseHeaders?.(response.headers);
    let data = {};
    try { data = await response.json(); } catch (_) { /* fail with bounded message below */ }
    if (!response.ok) {
      const error = new Error('request_failed');
      error.status = response.status;
      error.network = false;
      // 서버가 준 짧은 사유 코드만 들고 간다. 화면 문구는 부르는 페이지가 정한다.
      const detail = apiDetail(data);
      error.detail = typeof detail === 'string' ? detail : '';
      error.code = detail && typeof detail === 'object' && typeof detail.code === 'string' ? detail.code : error.detail;
      // The server's own reason (e.g. why entry is held, #8532), passed through as it came.
      error.reason = detail && typeof detail === 'object' ? detail.reason : undefined;
      error.maintenance = inMaintenance();
      throw error;
    }
    return data;
  }

  // The backend is the authority on who this is; a provider only proved the
  // person holds an account.
  async function whoami() {
    const result = await api('/auth/session', { method: 'GET' });
    session.user = result && result.user && typeof result.user === 'object' ? result.user : null;
    session.source = cleanText(result && result.source, 40);
    session.checked = Boolean(session.user);
    // Bind the optional preference exchange to the bearer that verified this
    // account, including a later PUT after its GET. It cannot follow a tab's
    // newly signed-in account while an earlier GET is still pending.
    const verifiedToken = session.token;
    try {
      session.analyticsReady = window.SidekickWebAnalytics?.accountKnown(session.user,
        (path, options = {}) => api(path, { ...options,
          headers: { ...(options.headers || {}), Authorization: `Bearer ${verifiedToken}` } }))
        ?.catch(() => {});
    } catch (_) {}
    const id = session.user ? String(session.user.id || '') : '';
    const profile = session.profile;
    // A hint written for another account is not this person's.
    if (profile && profile.user_id && profile.user_id !== id) saveProfile(null);
    else if (profile && !profile.user_id && SAFE_ID.test(id)) saveProfile({ ...profile, user_id: id });
    return session.user;
  }

  // Run once per page: a stored bearer is only believed while it is inside its
  // expiry and after the server says it still is one. 401/403 is a token that
  // ended (expired, revoked, signed out elsewhere): sign out here, quietly, so
  // no page shows "내 계정" over a dead session. 423 is an account being
  // deleted. A dropped connection or a server error proves nothing about the
  // token, so it is kept and the page says so.
  async function validateSession() {
    if (!session.token || session.checked) return;
    if (sessionExpired()) { expireSession(); return; }
    try {
      await whoami();
    } catch (error) {
      const status = error ? error.status : 0;
      if (status === 401 || status === 403 || status === 423) {
        signOut({ server: false, silent: true });
        notify(status === 423 ? DELETION_PENDING_COPY : EXPIRED_COPY, status === 423);
        return;
      }
      notify(error && error.network ? NETWORK_COPY : CHECK_FAILED_COPY, true);
    }
  }

  function httpsUrl(value) {
    try {
      const url = new URL(String(value || ''));
      return url.protocol === 'https:' ? url.toString() : '';
    } catch (_) {
      return '';
    }
  }

  // A page that shows its own messages takes them; any other page gets a short
  // toast at the bottom of the screen.
  function notify(message, isError) {
    showSocialStatus(message, isError);
    if (typeof hooks.onNotice === 'function') hooks.onNotice(message, isError);
    else showToast(message, isError);
  }

  function showToast(message, isError, milliseconds = 6000) {
    if (!message || !document.body) return;
    let toast = $('auth-toast');
    if (!toast) {
      toast = document.createElement('p');
      toast.id = 'auth-toast';
      toast.className = 'auth-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      document.body.append(toast);
    }
    toast.textContent = message;
    toast.classList.toggle('is-error', Boolean(isError));
    toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, milliseconds);
  }

  function showSocialStatus(message, isError) {
    const node = $('social-status');
    if (!node) return;
    node.hidden = !message;
    node.textContent = message || '';
    node.classList.toggle('is-error', Boolean(isError));
  }

  function setAuthStatus(message, isError) {
    const node = $('auth-status');
    if (!node) return;
    node.classList.toggle('is-error', Boolean(isError));
    node.textContent = message || '';
  }

  // ---- Who is signed in, for display ---------------------------------------

  // Which door the person used. The hint comes from the sign-in answer or from
  // GET /account, which know it even when a Google or Apple sign-in was traded
  // for a session whose token says `email`; the server's source name is the
  // fallback.
  function signInMethod() {
    // A checked bearer can explicitly say its current sign-in method is unknown.
    // Its account identity source and old display hints cannot make it known.
    const verifiedClaims = session.checked && isSidekickToken(session.token) ? tokenClaims(session.token) : null;
    if (verifiedClaims?.sign_in === 'unknown') return 'unknown';
    if (session.source === 'sidekick-unknown') return 'unknown';
    const hinted = session.profile ? session.profile.method : '';
    if (METHOD_PHRASES[hinted] && hinted !== 'supabase' && hinted !== 'unknown') return hinted;
    const source = session.source;
    if (source.indexOf('sidekick-') === 0 && METHOD_PHRASES[source.slice(9)]) return source.slice(9);
    return METHOD_PHRASES[hinted] ? hinted : source === 'supabase' ? 'supabase' : '';
  }

  function methodLabel(method) {
    return METHOD_LABELS[method] || '';
  }

  // Everything a page may show about the person, built only from the server's
  // answer and the display hint. Null when signed out. No account id: a phone
  // account's id carries the whole number.
  function account() {
    if (!session.token) return null;
    const method = signInMethod();
    const profile = session.profile || {};
    return {
      checked: session.checked,
      method,
      methodLabel: methodLabel(method),
      phrase: METHOD_PHRASES[method] || '로그인했어요',
      email: profile.email || '',
      phone: profile.phone || '',
      name: profile.name || '',
      // Epoch seconds this browser keeps the sign-in until; 0 when it is not kept.
      expiresAt: session.expiresAt
    };
  }

  // ---- Header account slot ---------------------------------------------------

  function renderHeader() {
    const pill = $('account-pill');
    if (!pill) return;
    const signedIn = Boolean(session.token);
    pill.textContent = signedIn ? '내 계정' : '로그인';
    pill.classList.toggle('is-signed-in', signedIn);
    // A disclosure, not an ARIA menu: the panel holds ordinary links and one
    // button, reached with Tab like the rest of the page.
    if (signedIn) {
      pill.setAttribute('aria-controls', 'account-menu');
      pill.setAttribute('aria-expanded', String(Boolean($('account-menu') && !$('account-menu').hidden)));
    } else {
      pill.removeAttribute('aria-controls');
      pill.removeAttribute('aria-expanded');
    }
  }

  function menuLink(href, text) {
    const link = document.createElement('a');
    link.className = 'account-menu-item';
    link.href = href;
    link.textContent = text;
    if (window.location.pathname === href) link.setAttribute('aria-current', 'page');
    return link;
  }

  // Built on first use: 누가 로그인했는지, 내 일(web home), 내 계정, AI 연결, 서비스 연결, 로그아웃. It never
  // links to /membership/ -- the policy pages carry this header too.
  function ensureMenu() {
    let menu = $('account-menu');
    if (menu) return menu;
    const pill = $('account-pill');
    if (!pill || !pill.parentElement) return null;
    menu = document.createElement('div');
    menu.id = 'account-menu';
    menu.className = 'account-menu';
    menu.hidden = true;
    const who = document.createElement('div');
    who.className = 'account-menu-who';
    const phrase = document.createElement('strong');
    phrase.id = 'account-menu-phrase';
    const detail = document.createElement('span');
    detail.id = 'account-menu-detail';
    who.append(phrase, detail);
    const signOutButton = document.createElement('button');
    signOutButton.type = 'button';
    signOutButton.className = 'account-menu-item';
    signOutButton.id = 'account-menu-signout';
    signOutButton.textContent = '로그아웃';
    signOutButton.addEventListener('click', () => signOut({ home: true }));
    menu.append(who, menuLink('/work/', '내 일'), menuLink('/account/', '내 계정'), menuLink('/ai/', 'AI 연결'), menuLink('/connections/', '서비스 연결'), signOutButton);
    pill.parentElement.append(menu);
    return menu;
  }

  function openMenu() {
    const menu = ensureMenu();
    if (!menu) return;
    const person = account();
    $('account-menu-phrase').textContent = person ? person.phrase : '';
    $('account-menu-detail').textContent = person ? (person.email || person.phone || person.name || '') : '';
    $('account-menu-detail').hidden = !$('account-menu-detail').textContent;
    menu.hidden = false;
    renderHeader();
    const first = menu.querySelector('.account-menu-item');
    if (first) first.focus({ preventScroll: true });
  }

  function closeMenu(returnFocus) {
    const menu = $('account-menu');
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    renderHeader();
    if (returnFocus && $('account-pill')) $('account-pill').focus({ preventScroll: true });
  }

  function bindHeader() {
    const pill = $('account-pill');
    if (!pill || pill.dataset.bound) return;
    pill.dataset.bound = '1';
    pill.addEventListener('click', () => {
      const signedIn = Boolean(session.token);
      if (!signedIn) { open(); return; }
      const menu = $('account-menu');
      if (menu && !menu.hidden) closeMenu(true);
      else openMenu();
    });
    document.addEventListener('click', (event) => {
      const menu = $('account-menu');
      if (!menu || menu.hidden) return;
      if (event.target === pill || pill.contains(event.target) || menu.contains(event.target)) return;
      closeMenu(false);
    });
  }

  // ---- Sign-in sheet ------------------------------------------------------

  function ensureSheet() {
    let sheet = $('signin-sheet');
    if (!sheet) {
      if (!document.body) return null;
      const holder = document.createElement('div');
      holder.innerHTML = SHEET_HTML;
      sheet = holder.firstElementChild;
      document.body.append(sheet);
    }
    if (!sheet.dataset.bound) {
      sheet.dataset.bound = '1';
      bindSheet(sheet);
    }
    return sheet;
  }

  function open() {
    const sheet = ensureSheet();
    if (!sheet || !sheet.hidden) return;
    if (sheet.hidden) window.SidekickWebAnalytics?.track('login_started', { surface: 'web_auth' });
    closeMenu(false);
    sheetOpener = document.activeElement;
    loginFlow.generation += 1;
    sheet.hidden = false;
    // 두 프레임을 기다렸다가 클래스를 붙인다: hidden을 벗기자마자
    // 붙이면 브라우저가 시작 상태를 그리기 전이라 전환이 통째로 생략된다.
    requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add('is-open')));
    document.body.style.overflow = 'hidden';
    loginStep('start');
    const first = byId('handoff-phone') || sheet.querySelector('.door');
    if (first) first.focus({ preventScroll: true });
    prepareTurnstile();
  }

  // A page that is only for a signed-in person (/account/, /ai/, /connections/)
  // opens the sheet at once when nobody is signed in, instead of first showing a
  // page that asks for it (owner request 2026-10-06). The page's own sign-in
  // panel stays behind the sheet for whoever closes it. Never in the app's viewer
  // (in-app mode, /app-mode.js): there the app hands its account over instead.
  function requireSignIn() {
    if (session.token || LOGIN_RECEIVER || appLoginHeld) return false;
    if (document.documentElement.classList.contains('in-app')) return false;
    open();
    return true;
  }

  function close({ signedIn = false } = {}) {
    invalidateWebLogin();
    const sheet = $('signin-sheet');
    if (!sheet || sheet.hidden) return;
    if (!signedIn) hooks.onDismiss?.();
    sheet.classList.remove('is-open');
    document.body.style.overflow = '';
    if (phoneFirstPage()) releaseDoors();
    clearTimeout(turnstile.retry);
    turnstile.retry = null;
    const generation = loginFlow.generation;
    const done = () => { if (generation === loginFlow.generation) sheet.hidden = true; sheet.removeEventListener('transitionend', done); };
    // 전환이 꺼져 있거나 잘려도 화면이 반쯤 덮인 채 남지는 않게 한다.
    sheet.addEventListener('transitionend', done);
    setTimeout(done, 400);
    const opener = sheetOpener;
    sheetOpener = null;
    if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus({ preventScroll: true });
  }

  // Marks which way in (phone or email) is chosen: the sheet's tabs say so with
  // aria-selected, the /login/ page's buttons with aria-pressed. '' marks none.
  function markMethod(chosen) {
    document.querySelectorAll('[data-method]').forEach((tab) => {
      const selected = tab.dataset.method === chosen;
      tab.classList.toggle('is-selected', selected);
      tab.setAttribute(tab.hasAttribute('aria-pressed') ? 'aria-pressed' : 'aria-selected', String(selected));
    });
  }

  function applyAuthMethod(method) {
    const chosen = AUTH_METHODS[method] ? method : 'email';
    door.method = chosen;
    door.challengeId = null;
    const config = AUTH_METHODS[chosen];
    const input = $('email');
    markMethod(chosen);
    input.type = config.inputType;
    input.autocomplete = config.autocomplete;
    input.placeholder = config.placeholder;
    input.value = '';
    // The screen reader label follows the field, not the page's first draft.
    if ($('value-label')) $('value-label').textContent = config.label;
    // Switching method abandons any code already sent, so the second form must
    // not stay open offering to verify a code for the other identity.
    $('code-form').hidden = true;
    $('code').value = '';
    const request = codeButton();
    if (request) request.textContent = CODE_REQUEST_LABEL;
    setAuthStatus(config.guide, false);
    input.focus();
  }

  async function finishSignIn() {
    close({ signedIn: true });
    session.checked = Boolean(session.user && session.user.id);
    if (session.checked) {
      const verifiedToken = session.token;
      Promise.resolve(session.analyticsReady).then(() => {
        if (session.checked && session.token === verifiedToken)
          window.SidekickWebAnalytics?.track('login_completed', { surface: 'web_auth' });
      }).catch(() => {});
    }
    renderHeader();
    if (typeof hooks.onSignedIn === 'function') await hooks.onSignedIn(session.user);
    else showToast('로그인했어요.', false);
  }

  // What the sheet and the web login page do with a door's answer: it becomes this
  // browser's 30-day session. (The app hand-off never gets here; it holds the answer in
  // memory and asks first.)
  async function adoptSignIn(method, answer) {
    setToken(answer.access_token, answer.user || null, expiryOf(answer.access_token, answer));
    rememberAccount(method, answer.user);
    await finishSignIn();
  }

  // ---- The /login/ page's own doors -----------------------------------------------
  //
  // The phone and email buttons open the code form in the page itself (no sheet); the
  // form's two steps are the same markup the sheet has, so the same functions drive
  // them. Both modes of the page bind these; Kakao, Naver, Google and Apple are bound by
  // the mode, because what they begin differs.

  // Presentation is shared by the page and the current product sheets.
  // LOGIN_RECEIVER continues to own only callback/session/handoff routing.
  function phoneFirstPage() { return Boolean(byId('login-back')) && byId('login-methods')?.tagName === 'DIALOG'; }

  function loginNumber() {
    const value = byId('email').value.trim();
    return phoneFirstPage() && door.method === 'phone'
      ? formatPhone('010' + value.replace(/\D/g, '')) : value;
  }

  // The website's own language choice (crws.language) belongs to the website. The sheet the app opens follows the
  // device, as the app does, so a Korean phone gets a Korean sheet even if this browser once chose English on the site.
  function loginLanguage() {
    let lang = loginForApp ? '' : readLocal('crws.language');
    if (!['ko', 'en', 'ja'].includes(lang)) {
      const preferences = window.navigator?.languages || [window.navigator?.language || 'ko'];
      lang = preferences.some(tag => /^ko\b|[-_]KR\b/i.test(tag)) ? 'ko' : preferences[0]?.split('-')[0];
    }
    return lang === 'en' || lang === 'ja' ? lang : 'ko';
  }

  function loadLoginCopy() {
    const lang = loginLang = loginLanguage();
    if (lang === 'ko') return;
    if (LOGIN_RECEIVER) {
      document.documentElement.lang = lang;
      document.title = loginWords[lang]['시작하기'] + ' · crws';
    }
    loginCopy = localizeLogin(document, lang);
  }

  function updateLoginControls() {
    if (!phoneFirstPage()) return;
    const button = codeButton();
    const valid = door.method !== 'phone' || /^\d{8}$/.test(byId('email').value.replace(/\D/g, ''));
    button.disabled = !valid || door.sending || (Boolean(TURNSTILE_SITE_KEY) && !turnstile.token);
    const seconds = Math.max(0, Math.ceil((loginFlow.resendAt - Date.now()) / 1000));
    const confirm = byId('code-form').querySelector('button[type="submit"]');
    confirm.disabled = door.verifying || byId('code').value.length !== CODE_DIGITS;
    const resend = byId('login-resend');
    resend.disabled = door.sending || door.verifying || seconds > 0;
    resend.textContent = loginCopy ? loginCopy.resend(seconds) : CODE_RESEND_LABEL + (seconds ? ` (${seconds}초)` : '');
    if (seconds && !loginFlow.timer) loginFlow.timer = setTimeout(() => {
      loginFlow.timer = null; updateLoginControls();
    }, 1000);
  }

  function paintCodeCells() {
    if (!phoneFirstPage()) return;
    const digits = byId('code').value;
    document.querySelectorAll('.code-cells span').forEach((cell, index) => {
      cell.textContent = digits[index] || '';
      cell.dataset.active = String(index === Math.min(digits.length, 5));
    });
  }

  function loginStep(step) {
    if (!phoneFirstPage()) return;
    const starting = step === 'start', code = step === 'code';
    byId('login-back').hidden = starting;
    byId('handoff-phone').hidden = !starting;
    alternativesButton().hidden = !starting;
    byId('otp-block').hidden = starting;
    byId('email-form').hidden = starting || code;
    byId('code-form').hidden = !code;
    byId('login-code-actions').hidden = !code;
    const phone = door.method === 'phone';
    byId('handoff-title').textContent = starting ? '휴대폰 번호로\n간편하게 시작해요'
      : code ? '인증번호를\n입력해 주세요' : phone ? '휴대폰 번호를\n알려 주세요' : '이메일 주소를\n알려 주세요';
    byId('handoff-status').textContent = starting ? '가입과 로그인을 한 번에'
      : code ? '받은 인증번호 6자리를 입력해 주세요' : phone ? '문자로 인증번호를 보내요' : '이메일로 인증번호를 보내요';
    byId('phone-prefix').hidden = !phone;
    byId('email').inputMode = phone ? 'numeric' : 'email';
    if (phone) { byId('email').placeholder = '0000 0000'; byId('value-label').textContent = '휴대폰 번호 뒤 8자리'; }
    codeButton().textContent = phone ? '다음' : CODE_REQUEST_LABEL;
    byId('login-edit').textContent = phone ? '번호 수정' : '이메일 수정';
    loginCopy?.step();
    paintCodeCells(); updateLoginControls();
  }

  // While a provider sign-in is under way the heading names the way in the person chose (Apple로 로그인), in the
  // page's one language; null puts the start heading back when the doors are offered again.
  function loginMethodTitle(provider) {
    const title = byId('handoff-title');
    if (!title || !phoneFirstPage()) return;
    if (!provider) {
      if (!title.dataset.loginMethod) return;
      delete title.dataset.loginMethod;
      title.textContent = '휴대폰 번호로\n간편하게 시작해요';
      loginCopy?.step();
      return;
    }
    const name = loginLang === 'ko' ? SUPABASE_PROVIDERS[provider] || KOREAN_PROVIDERS[provider] : LOGIN_PROVIDER_NAMES[provider];
    if (!name) return;
    const phrase = loginLang === 'ko' ? '{{provider}}로 로그인' : loginWords[loginLang]['{{provider}}로 로그인'];
    title.textContent = phrase.replace('{{provider}}', () => name);
    title.lang = loginLang;
    title.dataset.loginMethod = provider;
  }

  function abandonLoginCode(step) {
    loginFlow.generation += 1;
    clearTimeout(loginFlow.timer);
    loginFlow.timer = null;
    loginFlow.resendAt = 0;
    door.challengeId = null;
    door.sending = false;
    door.verifying = false;
    byId('code').value = '';
    setAuthStatus('', false);
    if (step === 'start') byId('email').value = '';
    loginStep(step);
    if (step === 'value') { prepareTurnstile(); byId('email').focus(); }
    else byId('handoff-phone').focus();
  }

  function alternativesButton() { return byId('login-alternatives') || $('otp-toggle'); }

  function bindLoginViewport() {
    const viewport = window.visualViewport;
    const update = () => {
      const height = Math.round(viewport?.height || window.innerHeight);
      const root = document.documentElement;
      root.style.setProperty('--login-visible-height', height + 'px');
      root.style.setProperty('--login-visible-top', (viewport?.offsetTop || 0) + 'px');
      root.toggleAttribute('data-login-compact', height < 620);
    };
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    update();
  }

  function bindLoginPresentation() {
    if (!phoneFirstPage()) return;
    bindLoginViewport();
    const sheet = byId('login-methods');
    alternativesButton().addEventListener('click', () => sheet.showModal());
    byId('login-methods-close').addEventListener('click', () => sheet.close());
    sheet.addEventListener('click', (event) => { if (event.target === sheet) {
      const rect = sheet.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) sheet.close();
    } });
    sheet.addEventListener('close', () => {
      // A nested close event can arrive after the parent has started closing.
      // Keep the parent's restored focus on the button that opened it.
      const parent = sheet.closest('.signin-sheet');
      // The user may already have tabbed into the parent before the close event arrives.
      if (sheet.open || (parent?.contains(document.activeElement) && !sheet.contains(document.activeElement))) return;
      if (!alternativesButton().hidden && (!parent || (!parent.hidden && parent.classList.contains('is-open'))))
        alternativesButton().focus();
    });
    sheet.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.stopPropagation(); return; }
      if (event.key !== 'Tab') return;
      const buttons = [...sheet.querySelectorAll('button:not(:disabled)')];
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    sheet.querySelectorAll('[data-login-option]').forEach((button) => button.addEventListener('click', () => {
      if (button.id !== 'handoff-email') sheet.close();
    }));
    byId('login-back').addEventListener('click', () => abandonLoginCode('start'));
    byId('login-edit').addEventListener('click', () => abandonLoginCode('value'));
    byId('login-resend').addEventListener('click', (event) => {
      if (!door.verifying && Date.now() >= loginFlow.resendAt) sendCode(event);
    });
    loadLoginCopy();
    loginStep('start');
  }

  function showCodePanel(method) {
    const block = $('otp-block');
    if (!block) return;
    showSocialStatus('', false);
    if (!block.hidden && door.method === method) { $('email').focus(); return; }
    block.hidden = false;
    applyAuthMethod(method);
    if (phoneFirstPage()) {
      abandonLoginCode('value');
      byId('login-methods').close();
      loginStep('value');
      setAuthStatus('', false);
      $('email').focus();
    }
    prepareTurnstile();
  }

  function hideCodePanel() {
    const block = $('otp-block');
    if (block) block.hidden = true;
    door.challengeId = null;
    markMethod('');
    setAuthStatus('', false);
  }

  // Puts the code doors back as they were before anything was asked or typed.
  function releaseDoors() {
    if (phoneFirstPage()) {
      abandonLoginCode('start');
      byId('login-methods').close();
    }
    hideCodePanel();
    const form = $('code-form');
    if (form) form.hidden = true;
    for (const field of [$('email'), $('code')]) if (field) field.value = '';
    showSocialStatus('', false);
  }

  function bindLoginDoors() {
    // An older copy of the page has no code form at all; its redirect doors are all it offers.
    if (!$('email-form') || !$('code-form') || !$('code')) return;
    for (const method of ['phone', 'email']) {
      const button = byId('handoff-' + method);
      if (button) button.addEventListener('click', () => showCodePanel(method));
    }
    $('email-form').addEventListener('submit', sendCode);
    $('code-form').addEventListener('submit', verifyCode);
    bindCodeField();
    bindValueField();
    bindLoginPresentation();
  }

  // ---- Google / Apple through Supabase -------------------------------------

  // ---- General web PKCE: one tab's candidate, never an SDK session -----------
  const WEB_ACTIVE = 'sidekick_web_pkce_active';
  const WEB_PREFIX = 'sidekick_web_pkce:';
  const WEB_PROOF = /^[A-Za-z0-9_-]{43}$/;
  let webAttempt = null;
  let webGeneration = 0;
  let webStarting = false;
  let webTimer = null;
  // A start that has sent the browser to the provider keeps the doors shut until the page is really gone: on iPhone the
  // tab can stay on screen for a moment (or while KakaoTalk opens), and a second tap then began a second attempt that
  // replaced this tab's state, so the provider's return for the first one could not finish (#3907). Released when the
  // page is shown again from the back/forward cache, or after WEB_LEAVING_MS if the browser never left.
  const WEB_LEAVING_MS = 15000;
  let webLeavingTimer = null;
  function holdWebStart() {
    clearTimeout(webLeavingTimer);
    webLeavingTimer = setTimeout(() => { webStarting = false; }, WEB_LEAVING_MS);
  }
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) { clearTimeout(webLeavingTimer); webStarting = false; }
  });

  function webProof() {
    const bytes = window.crypto.getRandomValues(new Uint8Array(32));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function webDigest(value) {
    const bytes = new window.TextEncoder().encode(value);
    const hash = new Uint8Array(await window.crypto.subtle.digest('SHA-256', bytes));
    return btoa(String.fromCharCode(...hash)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function webRequest(path, bearer, body) {
    const response = await fetch(API_ORIGIN + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error'
    });
    if (!response.ok) throw { status: response.status };
    return response.json();
  }

  function currentWebSource() {
    const area = storageArea('local');
    if (!area) throw { status: 400 };
    let raw;
    try { raw = area.getItem(SESSION_KEY); } catch (_) { throw { status: 400 }; }
    const stored = readStoredSession();
    if (raw && !stored) throw { status: 400 };
    const source = stored || { token: '', expiresAt: 0 };
    if (source.token !== session.token || source.expiresAt !== session.expiresAt
        || (source.token && source.expiresAt <= nowSeconds())) throw { status: 409 };
    return source;
  }

  function sameWebSource(left, right) {
    return left.token === right.token && left.expiresAt === right.expiresAt;
  }

  // What the /login/ page says on the web. Progress and the end hide the doors; a failure
  // leaves them in view, so trying again is one tap away.
  function webSay(message, failed = false) {
    if (!LOGIN_RECEIVER) return;
    const node = document.getElementById('handoff-status');
    if (node) { node.textContent = message; node.setAttribute('role', failed ? 'alert' : 'status'); }
    if (failed) loginMethodTitle(null);
    const back = document.getElementById('handoff-return');
    if (back) { back.hidden = true; back.removeAttribute('href'); }
    const choices = document.getElementById('handoff-choices');
    if (choices) choices.hidden = !failed;
  }

  function invalidateWebLogin(message = '') {
    webGeneration += 1;
    clearTimeout(webTimer);
    webTimer = null;
    const id = webAttempt ? webAttempt.id : readTab(WEB_ACTIVE);
    if (WEB_PROOF.test(id || '')) {
      writeTab(WEB_PREFIX + id, '');
      if (readTab(WEB_ACTIVE) === id) writeTab(WEB_ACTIVE, '');
    }
    if (webAttempt) { webAttempt.verifier = ''; webAttempt.state = ''; }
    webAttempt = null;
    if (message) {
      webSay(message, true);
      const cancel = document.getElementById('handoff-cancel');
      if (LOGIN_RECEIVER && cancel) cancel.hidden = true;
    }
  }

  function assertWebAttempt() {
    const pending = webAttempt;
    if (!pending || pending.generation !== webGeneration || pending.expires_at <= nowSeconds()
        || pending.oauth_expires_at <= nowSeconds() || readTab(WEB_ACTIVE) !== pending.id) throw { status: 410 };
    let saved;
    try { saved = JSON.parse(readTab(WEB_PREFIX + pending.id)); } catch (_) { throw { status: 400 }; }
    if (!saved || saved.generation !== pending.generation || saved.phase !== pending.phase
        || saved.id !== pending.id || saved.state !== pending.state || saved.verifier !== pending.verifier)
      throw { status: 409 };
  }

  function persistWebAttempt(start = false) {
    const serialized = JSON.stringify(webAttempt);
    writeTab(WEB_PREFIX + webAttempt.id, serialized);
    if (start) writeTab(WEB_ACTIVE, webAttempt.id);
    if (readTab(WEB_PREFIX + webAttempt.id) !== serialized || readTab(WEB_ACTIVE) !== webAttempt.id)
      throw { status: 400 };
    assertWebAttempt();
  }

  async function checkWebSource() {
    assertWebAttempt();
    const source = currentWebSource();
    const fingerprint = source.token ? await webDigest(source.token + ':' + source.expiresAt) : '';
    assertWebAttempt();
    if (!sameWebSource(source, currentWebSource()) || fingerprint !== webAttempt.source_fingerprint
        || Boolean(source.token) !== Boolean(webAttempt.source_user_id)) throw { status: 409 };
    return source;
  }

  function restoredWebAttempt(id) {
    if (!WEB_PROOF.test(id || '')) throw { status: 400, reason: 'attempt_malformed' };
    // Not the attempt this tab holds: another start replaced it, or this tab never began it.
    if (readTab(WEB_ACTIVE) !== id) throw { status: 400, reason: readTab(WEB_ACTIVE) ? 'attempt_replaced' : 'attempt_missing' };
    let p;
    try { p = JSON.parse(readTab(WEB_PREFIX + id)); } catch (_) { throw { status: 400 }; }
    const now = nowSeconds();
    // Kakao and Naver come back with the public half of the backend's challenge as their state, and the provider's
    // own login may take longer than Google's account chooser: ten minutes, as long as the backend keeps it.
    const korean = Boolean(p) && Object.hasOwn(KOREAN_PROVIDERS, p.provider_intent);
    if (!p || p.id !== id || typeof p.state !== 'string' || typeof p.verifier !== 'string'
        || !(korean ? KOREAN_WEB_STATE.test(p.state) : WEB_PROOF.test(p.state)) || !WEB_PROOF.test(p.verifier)
        || !(korean || Object.hasOwn(SUPABASE_PROVIDERS, p.provider_intent)) || p.phase !== 'provider'
        || !Number.isSafeInteger(p.generation) || p.generation < 0
        || !Number.isInteger(p.created_at) || p.created_at > now
        || !Number.isInteger(p.expires_at) || p.expires_at <= now || p.expires_at > p.created_at + 600
        || !Number.isInteger(p.oauth_expires_at) || p.oauth_expires_at <= now
        || p.oauth_expires_at > p.created_at + (korean ? 600 : 300) || p.oauth_expires_at > p.expires_at
        || !validWebReturnPath(p.return_path)
        || typeof p.source_user_id !== 'string' || !(p.source_user_id === '' || SAFE_ID.test(p.source_user_id))
        || typeof p.source_fingerprint !== 'string' || !(p.source_fingerprint === '' || WEB_PROOF.test(p.source_fingerprint))) throw { status: 400 };
    return p;
  }

  // The provider came back for an attempt this tab no longer holds (#3907): nothing is wrong with the account, so the
  // person is asked to press their door once more -- the doors are on screen again under this sentence.
  const WEB_RETURN_STALE_COPY = '로그인 시도가 엇갈려 이어 가지 못했어요. 아래에서 다시 눌러 주세요.';
  const WEB_RETURN_REASONS = ['attempt_malformed', 'attempt_replaced', 'attempt_missing', 'provider_error', 'state_mismatch'];
  function webReturnReason(error) {
    if (error && WEB_RETURN_REASONS.includes(error.reason)) return error.reason;
    return error && Number.isInteger(error.status) ? 'status_' + error.status : 'unexpected';
  }

  async function receiveWebLogin(input) {
    const cancel = document.getElementById('handoff-cancel');
    if (cancel) cancel.addEventListener('click', () => invalidateWebLogin('로그인을 취소했어요. 다시 시도해 주세요.'));
    window.addEventListener('hashchange', () => {
      try { history.replaceState(null, '', '/login/'); } catch (_) {}
      invalidateWebLogin('로그인 정보가 바뀌었어요. 다시 시도해 주세요.');
    });
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) invalidateWebLogin('로그인을 다시 시도해 주세요.');
    });
    let receiverGeneration = null;
    try {
      if (!input || input.invalid || input.mode !== 'web' || !input.web
          || readTab('sidekick_web_app_handoff_active') || !window.crypto || !window.crypto.subtle)
        throw { status: 400 };
      const returned = input.web;
      webAttempt = restoredWebAttempt(returned.attempt);
      webGeneration = webAttempt.generation;
      receiverGeneration = webGeneration;
      if (returned.error) throw { status: 400, reason: 'provider_error' };
      if (returned.state !== webAttempt.state) throw { status: 400, reason: 'state_mismatch' };
      if (cancel) cancel.hidden = false;
      webTimer = setTimeout(() => invalidateWebLogin('로그인 시간이 지났어요. 다시 시작해 주세요.'),
        Math.max(0, Math.min(webAttempt.oauth_expires_at, session.expiresAt || Infinity) * 1000 - Date.now()));
      const source = await checkWebSource();
      if (source.token) {
        const answer = await webRequest('/auth/session', source.token);
        await checkWebSource();
        if (!answer || !answer.user || answer.user.id !== webAttempt.source_user_id) throw { status: 409 };
      }
      webAttempt.phase = 'exchanging';
      persistWebAttempt();
      loginMethodTitle(webAttempt.provider_intent);
      webSay('선택한 계정을 확인하고 있어요.');
      // Kakao and Naver: the backend's one-time code, opened only with this tab's attempt and verifier
      // (korean_oauth.assert_web_login_binding). Google and Apple: Supabase's code, traded for a Crews session.
      const korean = Object.hasOwn(KOREAN_PROVIDERS, webAttempt.provider_intent);
      const exchange = korean
        ? webRequest('/auth/oauth/exchange', '', {
          provider: webAttempt.provider_intent, state: webAttempt.state + '.' + webAttempt.id,
          code: returned.code, app_state: webAttempt.id, code_verifier: webAttempt.verifier
        })
        : webRequest('/auth/session/exchange', source.token, {
          flow: 'web_pkce', provider: webAttempt.provider_intent,
          auth_code: returned.code, code_verifier: webAttempt.verifier
        });
      returned.code = '';
      const answer = await exchange;
      await checkWebSource();
      const token = String((answer && answer.access_token) || '');
      const id = String((answer && answer.user && answer.user.id) || '');
      const expiresAt = expiryOf(token, answer);
      if (!isSidekickToken(token) || !SAFE_ID.test(id) || expiresAt <= nowSeconds()
          || (!korean && answer.method !== 'unknown') || (webAttempt.source_user_id && webAttempt.source_user_id !== id))
        throw { status: 409 };
      const checked = await webRequest('/auth/session', token);
      await checkWebSource();
      if (!checked || !checked.user || checked.user.id !== id) throw { status: 409 };
      const destination = webAttempt.return_path;
      // Kakao and Naver say which door it was; a Google/Apple exchange cannot (see SIGN_IN_CLAIM).
      const method = korean ? webAttempt.provider_intent : 'unknown';
      // No await in this final source fence + storage adoption block.
      assertWebAttempt();
      if (!sameWebSource(source, currentWebSource()) || expiresAt <= nowSeconds()) throw { status: 409 };
      if (!setToken(token, checked.user, expiresAt, true)) throw { status: 400 };
      rememberAccount(method, korean ? answer.user : checked.user);
      session.source = 'sidekick-' + method;
      session.checked = true;
      webSay('로그인했어요.');
      if (cancel) cancel.hidden = true;
      window.location.replace(destination);
      return true;
    } catch (error) {
      // The server's one account-mismatch refusal gets its own sentence: the
      // person picked a different Google/Apple account than the one this browser
      // is already signed in with, and only signing out first fixes that.
      const copy = error && error.status === 423 ? DELETION_PENDING_COPY
        : error && error.status === 409 && error.detail === 'Sign-in account does not match'
          ? '지금 로그인한 계정과 다른 계정이에요. 로그아웃한 뒤 다시 로그인해 주세요.'
        : error && (error.reason === 'attempt_replaced' || error.reason === 'attempt_missing') ? WEB_RETURN_STALE_COPY
        : '로그인을 완료하지 못했어요. 다시 시도해 주세요.';
      // Why, for whoever reads the console: a fixed word or a status, never a code, state or token.
      try { console.warn('sidekick login: return not completed', webReturnReason(error)); } catch (_) {}
      if (receiverGeneration === null || receiverGeneration === webGeneration) invalidateWebLogin(copy);
      return false;
    } finally {
      if (input && input.web) input.web.code = '';
      delete window.__sidekickLoginInput;
    }
  }


  async function startSupabaseLogin(provider) {
    if (!Object.hasOwn(SUPABASE_PROVIDERS, provider) || webStarting) return;
    webStarting = true;
    let leaving = false;
    invalidateWebLogin();
    const generation = webGeneration;
    try {
      if (!window.crypto || !window.crypto.subtle) throw { status: 400 };
      const source = currentWebSource();
      const assertStart = () => {
        if (generation !== webGeneration || !sameWebSource(source, currentWebSource())) throw { status: 409 };
      };
      let sourceId = '';
      if (source.token) {
        const answer = await webRequest('/auth/session', source.token);
        assertStart();
        sourceId = String((answer && answer.user && answer.user.id) || '');
        if (!SAFE_ID.test(sourceId)) throw { status: 401 };
      }
      const verifier = webProof();
      const challenge = await webDigest(verifier);
      assertStart();
      const fingerprint = source.token ? await webDigest(source.token + ':' + source.expiresAt) : '';
      assertStart();
      const here = window.location.pathname + window.location.search;
      const now = nowSeconds();
      webAttempt = { id: webProof(), state: webProof(), verifier, provider_intent: provider,
        phase: 'provider', generation, created_at: now, expires_at: now + 600,
        oauth_expires_at: now + 300, source_user_id: sourceId, source_fingerprint: fingerprint,
        return_path: validWebReturnPath(here) ? here : DEFAULT_RETURN_PATH };
      persistWebAttempt(true);
      await checkWebSource();
      const redirect = new URL(LOGIN_ORIGIN + '/login/');
      redirect.searchParams.set('web_login_attempt', webAttempt.id);
      redirect.searchParams.set('web_login_state', webAttempt.state);
      const url = new URL(SUPABASE_ORIGIN + '/auth/v1/authorize');
      url.searchParams.set('provider', provider);
      url.searchParams.set('redirect_to', redirect.toString());
      url.searchParams.set('code_challenge', challenge);
      url.searchParams.set('code_challenge_method', 's256');
      if (provider === 'google') {
        url.searchParams.set('prompt', 'select_account');
        // Google's own screens in Korean: Google documents `hl`, and Supabase passes it on.
        url.searchParams.set('hl', 'ko');
      }
      loginMethodTitle(provider);
      showSocialStatus(SUPABASE_PROVIDERS[provider] + '로 이동하고 있어요.', false);
      window.location.assign(url.toString());
      leaving = true;
    } catch (_) {
      if (generation === webGeneration) { invalidateWebLogin(); loginMethodTitle(null); showSocialStatus(SOCIAL_FAILED_COPY, true); }
    } finally { if (leaving) holdWebStart(); else webStarting = false; }
  }

  // ---- Kakao and Naver on the website ------------------------------------------------
  //
  // Same fences as Google and Apple above (one attempt per tab, the session this browser
  // had when it began, the way back to /ai/ or /account/), but Crews's own loop: the
  // backend starts the provider with this tab's S256 challenge (POST
  // /auth/oauth/{provider}/web/start) and its callback sends the browser back only to
  // /login/ as `?web_login_attempt=<this attempt>&web_login_state=…&code=…`, where
  // receiveWebLogin trades the code with the verifier (POST /auth/oauth/exchange). A
  // provider without credentials here (503) says 준비 중 on its own button.
  async function startKoreanLogin(provider, button) {
    if (!Object.hasOwn(KOREAN_PROVIDERS, provider) || webStarting) return;
    webStarting = true;
    let leaving = false;
    invalidateWebLogin();
    const generation = webGeneration;
    try {
      if (!window.crypto || !window.crypto.subtle) throw { status: 400 };
      const source = currentWebSource();
      const assertStart = () => {
        if (generation !== webGeneration || !sameWebSource(source, currentWebSource())) throw { status: 409 };
      };
      let sourceId = '';
      if (source.token) {
        const answer = await webRequest('/auth/session', source.token);
        assertStart();
        sourceId = String((answer && answer.user && answer.user.id) || '');
        if (!SAFE_ID.test(sourceId)) throw { status: 401 };
      }
      const verifier = webProof();
      const challenge = await webDigest(verifier);
      assertStart();
      const fingerprint = source.token ? await webDigest(source.token + ':' + source.expiresAt) : '';
      assertStart();
      const here = window.location.pathname + window.location.search;
      const now = nowSeconds();
      webAttempt = { id: webProof(), state: '', verifier, provider_intent: provider,
        phase: 'provider', generation, created_at: now, expires_at: now + 600,
        oauth_expires_at: now + 600, source_user_id: sourceId, source_fingerprint: fingerprint,
        return_path: validWebReturnPath(here) ? here : DEFAULT_RETURN_PATH };
      persistWebAttempt(true);
      await checkWebSource();
      loginMethodTitle(provider);
      showSocialStatus(KOREAN_PROVIDERS[provider] + ' 로그인으로 이동하고 있어요.', false);
      const started = await webRequest('/auth/oauth/' + provider + '/web/start', '',
        { return_to: 'web', attempt: webAttempt.id, code_challenge: challenge });
      await checkWebSource();
      const going = koreanStart(provider, started, webAttempt.id, KOREAN_WEB_STATE);
      if (!going) throw { status: 400 };
      webAttempt.state = going.state;
      persistWebAttempt();
      window.location.assign(going.destination);
      leaving = true;
    } catch (error) {
      if (generation === webGeneration) {
        invalidateWebLogin();
        loginMethodTitle(null);
        if (error && error.status === 503) { markUnavailable(button); showSocialStatus(KOREAN_UNAVAILABLE_COPY, true); }
        else showSocialStatus(SOCIAL_FAILED_COPY, true);
      }
    } finally { if (leaving) holdWebStart(); else webStarting = false; }
  }

  // ---- /login/ on the web: a login that begins here ends here -----------------------
  //
  // Opened with no hand-off in the address, /login/ is the website's own login page. The
  // six doors are the sheet's doors: Kakao and Naver through startKoreanLogin, Google and
  // Apple through startSupabaseLogin (all four come back to this page and finish in
  // receiveWebLogin), the phone code and the email code through the shared door functions.
  // The end is the website: the web home, /work/. (A login the app began never reaches here; it is
  // initAppHandoff.)

  function setUpLoginPage() {
    const google = byId('handoff-google');
    const apple = byId('handoff-apple');
    const kakao = byId('handoff-kakao');
    const naver = byId('handoff-naver');
    if (kakao) kakao.addEventListener('click', () => startKoreanLogin('kakao', kakao));
    if (naver) naver.addEventListener('click', () => startKoreanLogin('naver', naver));
    if (google) google.addEventListener('click', () => startSupabaseLogin('google'));
    if (apple) apple.addEventListener('click', () => startSupabaseLogin('apple'));
    bindLoginDoors();
    // Signed in here (the sheet's ending), the person leaves for their account.
    hooks.onSignedIn = () => { webSay('로그인했어요.'); window.location.replace(DEFAULT_RETURN_PATH); };
    hooks.onSignedOut = () => {};
    hooks.onNotice = () => {};
    window.addEventListener('hashchange', () => {
      try { history.replaceState(null, '', '/login/'); } catch (_) {}
    });
  }

  async function startLoginPage(input) {
    try {
      if (!input || input.invalid) {
        webSay('이 주소로는 로그인할 수 없어요. 주소를 확인하고 다시 열어 주세요.', true);
        const choices = document.getElementById('handoff-choices');
        if (choices) choices.hidden = true;
        return false;
      }
      // A browser that is already signed in has nothing to choose: it goes to its account. The
      // server is asked first, so a session that has ended is dropped here and said so.
      if (session.token) {
        webSay('로그인 정보를 확인하고 있어요.');
        await validateSession();
        if (session.token) {
          webSay('이미 로그인돼 있어요. 내 일로 이동해요.');
          window.location.replace(DEFAULT_RETURN_PATH);
          return true;
        }
      }
      webSay(phoneFirstPage() ? '가입과 로그인을 한 번에' : '로그인 방법을 골라 주세요.');
      loginCopy?.step();
      const choices = document.getElementById('handoff-choices');
      if (choices) choices.hidden = false;
      return false;
    } finally {
      delete window.__sidekickLoginInput;
    }
  }

  // Google and Apple come back only to /login/ (receiveWebLogin), bound to this
  // tab's PKCE verifier. A Supabase session in the fragment (#access_token=…,
  // the implicit flow this site no longer starts) proves nothing about who
  // opened the link: anyone can paste their own session into one, and taking it
  // would sign the visitor into that account for 30 days (login CSRF). So it is
  // never read, traded or stored -- only taken out of the address bar, so it
  // sits in no history entry and in nothing that later logs a URL.
  function discardSessionFragment() {
    const hash = window.location.hash || '';
    if (!hash.includes('access_token=')) return;
    try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch (_) { /* never used either way */ }
  }

  // POST /auth/session/exchange for a per-tab Google/Apple bearer kept before
  // the 30-day session (loadSession: this browser's own sessionStorage, never a
  // URL). The token, from memory, is the bearer of this one call, and a 30-day
  // Crews session on the same account comes back -- the only thing kept.
  // Answers true, or the sentence to say.
  async function exchangeSupabaseToken(supabaseToken) {
    let answer = null;
    try {
      answer = await api('/auth/session/exchange', {
        method: 'POST',
        headers: { Authorization: `Bearer ${supabaseToken}` }
      });
    } catch (error) {
      if (error && error.status === 423) return DELETION_PENDING_COPY;
      return error && error.network ? NETWORK_COPY : EXCHANGE_FAILED_COPY;
    }
    const token = String((answer && answer.access_token) || '').trim();
    const user = answer && answer.user && typeof answer.user === 'object' ? answer.user : null;
    if (!isSidekickToken(token) || !user || !SAFE_ID.test(String(user.id || ''))) return EXCHANGE_FAILED_COPY;
    const hinted = session.profile ? session.profile.method : '';
    const method = SUPABASE_PROVIDERS[answer.method] ? answer.method : SUPABASE_PROVIDERS[hinted] ? hinted : 'supabase';
    setToken(token, user, expiryOf(token, answer));
    rememberAccount(method, user);
    // The server resolved the account and its deletion lock to mint this.
    session.checked = true;
    return true;
  }

  // ---- App→Web: the app the person is signed in to vouches for this page ----
  // Only the in-app /connections/ page inside the Crews app's own viewer asks
  // (docs/08 2026-10-01 앱→웹 인계). The page keeps its S256 verifier; the app
  // sees only the challenge and returns a 60s single-use code bound to this
  // page's state. A different account already signed in here is refused by the
  // server and stays as it is.
  const APP_WEB_REQUEST = 'sidekick.web_handoff.request';
  const APP_WEB_CODE = 'sidekick.web_handoff.code';
  let appWebPending = null;

  function retireWebHandoff() {
    session.handoffGeneration += 1;
    if (session.webHandoff) session.webHandoff = { required: true };
  }
  function webHandoffWorkspace() {
    const receipt = session.webHandoff;
    if (!receipt) return null;
    const current = receipt.generation === session.handoffGeneration && receipt.token === session.token
      && receipt.userId === String(session.user?.id || '') && !sessionExpired();
    return { required: true, workspaceId: current ? receipt.workspaceId : '' };
  }
  window.addEventListener('pagehide', retireWebHandoff);

  function appWebHandoffAvailable() {
    const bridge = window.ReactNativeWebView;
    let inApp = false;
    try { inApp = new URLSearchParams(window.location.search).get('in_app') === '1'; } catch (_) { inApp = false; }
    return Boolean(bridge && typeof bridge.postMessage === 'function' && inApp
      && SITE_ORIGINS.includes(window.location.origin) && window.location.pathname === '/connections/'
      && window.crypto && window.crypto.subtle);
  }

  function appWebCode(state) {
    return new Promise((resolve) => {
      let timer = null;
      const receive = (event) => {
        let data = null;
        try { data = typeof event.data === 'string' ? JSON.parse(event.data) : null; } catch (_) { data = null; }
        if (!data || data.type !== APP_WEB_CODE || data.state !== state) return;
        const attempt = String(data.attempt_id || '');
        const code = String(data.code || '');
        finish(/^ah_[A-Za-z0-9_-]{32}$/.test(attempt) && /^[A-Za-z0-9_-]{43}$/.test(code) ? { attempt, code } : null);
      };
      const finish = (value) => {
        clearTimeout(timer);
        window.removeEventListener('message', receive);
        document.removeEventListener('message', receive);
        window.removeEventListener('pagehide', cancelled);
        resolve(value);
      };
      const cancelled = () => finish(null);
      window.addEventListener('pagehide', cancelled);
      timer = setTimeout(() => finish(null), 60000);
      // No event.origin check, on purpose: the app's viewer (react-native-webview)
      // delivers its reply with an empty origin, so there is nothing to compare.
      // The reply is bound instead by `state` -- 32 fresh random bytes this page
      // sent only to the app, through ReactNativeWebView.postMessage -- and by
      // the S256 verifier that never leaves this page: a forged message cannot
      // name the state, and a code without the verifier is refused by the server.
      // iOS delivers the viewer's message on window, Android on document.
      window.addEventListener('message', receive);
      document.addEventListener('message', receive);
      return state;
    });
  }

  // The redemption both receivers make: POST /auth/web-handoff/exchange with the 60-second single-use code the app
  // minted and the verifier that goes with it, then every check an answer must pass before it becomes this browser's
  // session. `proof` is {attempt, state, code, verifier}, spent the moment the request body is built. `fence` is the
  // session this page had when it asked ({before: its token, generation}): an answer that finds it moved is dropped.
  // `scoped` is whether the answer must name the project the app chose (the in-app /connections/ page needs one; /ai/
  // picks its own, and the server may leave it empty). Resolves {ok: true, user, receipt} once the answer is this
  // browser's session, else {ok: false, error}: the api() error when the request itself failed, null when the answer
  // was refused here. The bearer api() sends is the session already kept here, so the server can refuse another account.
  async function redeemWebHandoff(proof, fence, scoped, signal) {
    const body = JSON.stringify({ attempt_id: proof.attempt, state: proof.state, code: proof.code, code_verifier: proof.verifier });
    proof.state = proof.code = proof.verifier = '';
    let answer = null;
    try {
      answer = await api('/auth/web-handoff/exchange', {
        method: 'POST',
        body,
        cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
        ...(signal ? { signal } : {})
      });
    } catch (error) {
      return { ok: false, error };
    }
    const token = String((answer && answer.access_token) || '').trim();
    const user = answer && answer.user && typeof answer.user === 'object' ? answer.user : null;
    const receipt = answer && answer.handoff;
    const project = receipt ? receipt.workspace_id : null;
    const named = typeof project === 'string' && SAFE_ID.test(project);
    if (!isSidekickToken(token) || !user || !SAFE_ID.test(String(user.id || '')) || session.token !== fence.before
      || session.handoffGeneration !== fence.generation || !receipt || receipt.attempt_id !== proof.attempt
      || receipt.user_id !== user.id || !(named || (!scoped && (project === null || project === undefined)))) {
      return { ok: false, error: null };
    }
    if (fence.before && session.user && String(session.user.id || '') !== String(user.id)) return { ok: false, error: null };
    // Becomes this browser's session when the caller says so, and only while the session here is still the one it asked from.
    const adopt = () => {
      if (session.token !== fence.before || session.handoffGeneration !== fence.generation) return false;
      setToken(token, user, expiryOf(token, answer));
      // The server resolved the account and its deletion lock to mint this.
      session.checked = true;
      return true;
    };
    return { ok: true, user, receipt, token, adopt };
  }

  async function appWebHandoff() {
    if (!appWebHandoffAvailable()) return false;
    if (appWebPending) return appWebPending;
    appWebPending = (async () => {
      const verifier = webProof();
      const state = webProof();
      const before = session.token;
      const generation = session.handoffGeneration;
      session.webHandoff = { required: true };
      const replied = appWebCode(state);
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: APP_WEB_REQUEST, version: 1, state, code_challenge: await webDigest(verifier)
      }));
      const reply = await replied;
      if (!reply || session.token !== before || session.handoffGeneration !== generation) return false;
      const redeemed = await redeemWebHandoff({ attempt: reply.attempt, state, code: reply.code, verifier },
        { before, generation }, true);
      // This page made the verifier itself and showed the app only its challenge, so the code is this page's: no question.
      if (!redeemed.ok || !redeemed.adopt()) return false;
      session.webHandoff = { required: true, attemptId: reply.attempt, userId: redeemed.user.id,
        workspaceId: redeemed.receipt.workspace_id, token: session.token, generation: session.handoffGeneration };
      return true;
    })().finally(() => { appWebPending = null; });
    return appWebPending;
  }

  // ---- App→Web in the device browser: the AI page the app opened already holding a login ----
  // On iOS the app's AI information page opens /ai/?provider=<id>&in_app=1 in the device browser. The signed-in app has
  // asked the server for a 60-second single-use code and carries it, with the verifier that redeems it, in the
  // address's fragment (#web_handoff=<attempt>&state=<state>&code=<code>&verifier=<verifier>): it keeps nothing, and no
  // app token reaches the page. The first script in /ai/'s <head> reads that fragment before any other script can see
  // the address, takes it out of the address bar, and leaves the four values on a window property for
  // takeAppLoginInput; whatever else the fragment held is dropped there, unread. For those sixty seconds the fragment
  // is a bearer, so the values go nowhere but into the body of the one POST below -- never logged, stored or shown.
  //
  // receiveAppLogin runs once per page load, after the session kept here was checked. The server compares that
  // account with the code's and refuses another one (409 account_conflict): the account here stays, and the page says
  // so. Otherwise the answer becomes the ordinary 30-day web session, exactly as after any other sign-in, and the
  // page that called init() goes on as signed in.
  function takeAppLoginInput() {
    let held = null;
    try { held = window.__sidekickAiHandoff || null; } catch (_) { held = null; }
    try { delete window.__sidekickAiHandoff; } catch (_) { /* nothing more to do about it */ }
    if (!held) return null;
    const input = { attempt: String(held.attempt || ''), state: String(held.state || ''),
      code: String(held.code || ''), verifier: String(held.verifier || '') };
    const valid = window.location.pathname === '/ai/' && APP_LOGIN_ATTEMPT.test(input.attempt)
      && [input.state, input.code, input.verifier].every((value) => APP_LOGIN_PROOF.test(value));
    if (valid) return input;
    endAppLoginWait();
    return null;
  }

  // The class the first script in /ai/'s <head> put on <html> while it waits: /ai/ai.css hides the sign-in button then.
  function endAppLoginWait() {
    try { document.documentElement.classList.remove('ai-receiving'); } catch (_) { /* nothing was waiting */ }
  }

  // After a takeover the page says which account this browser now is, and lets the person undo it. The code in the fragment
  // is a bearer that anyone with an app session can mint and send on, so a link can sign a visitor in as the person who made
  // it (login CSRF); this notice is what makes that visible. It names the account the way appLoginSentence says (the whole
  // address the server gave for this session, else the number as the server masked it, else the account's name, else the
  // door it came through) only on the page, never in an address, a log or storage; it stays until it is dismissed or the
  // session ends, and lives for this page load only. "내 계정이 아니에요" is the ordinary 로그아웃: the session here is
  // revoked and cleared and the page goes back to its signed-out state.
  // The notice stays in view under the sticky header while the page scrolls (the page scrolls to the provider the app asked
  // for, and a notice left behind at the top would be out of sight at once). Whatever the page scrolls into view then lands
  // below the notice as well: html.has-app-login-notice adds the notice's height to the scroll offset (see /ai/ai.css).
  function measureAppLoginNotice() {
    try {
      if (appLoginNotice) document.documentElement.style.setProperty('--app-login-notice-h', `${appLoginNotice.offsetHeight + 8}px`);
    } catch (_) { /* the page still works, only the offset is missing */ }
  }

  function removeAppLoginNotice() {
    const notice = appLoginNotice;
    appLoginNotice = null;
    dropHeldAppLogin();
    // A read still on its way paints nothing once the notice is gone (dismissed, undone or signed out).
    appLoginRead += 1;
    if (!notice) return;
    try { notice.remove(); } catch (_) { /* already gone */ }
    try {
      window.removeEventListener('resize', measureAppLoginNotice);
      document.documentElement.classList.remove('has-app-login-notice');
      document.documentElement.style.removeProperty('--app-login-notice-h');
    } catch (_) { /* nothing was set */ }
  }

  // GET /account for the session just taken over: the answer when it is an account's, else null -- no answer at all, a
  // refusal, something that is not an object, or nothing after APP_LOGIN_IDENTITY_MS (the preflight is in that time too).
  async function readAppLoginIdentity(token) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), APP_LOGIN_IDENTITY_MS) : null;
    try {
      const info = await api('/account', { method: 'GET', cache: 'no-store', credentials: 'omit',
        headers: { Authorization: `Bearer ${token}` }, ...(controller ? { signal: controller.signal } : {}) });
      return info && typeof info === 'object' && !Array.isArray(info) ? info : null;
    } catch (_) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function appLoginButton(text, className, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = text;
    button.addEventListener('click', onClick);
    return button;
  }

  // The notice in one of its three states, made once and then said again in place (it is a polite live region, so what it
  // says next is read out): `checking` while the answer is still on its way, `named` with the sentence appLoginSentence
  // made, `unread` when there was no answer to read. "내 계정이 아니에요" is there in every state.
  function drawAppLoginNotice(token, kind, sentence) {
    try {
      // Only while this is still the session that was taken over, or the login held for the person's answer.
      if (!appLoginCurrent(token)) return;
      const held = Boolean(appLoginHeld && appLoginHeld.token === token);
      let notice = appLoginNotice;
      const fresh = !notice;
      if (fresh) {
        notice = document.createElement('div');
        notice.id = 'app-login-notice';
        notice.className = 'app-login-notice';
        notice.setAttribute('role', 'status');
        notice.setAttribute('aria-live', 'polite');
      }
      notice.setAttribute('data-state', kind);
      notice.setAttribute('aria-busy', kind === 'checking' ? 'true' : 'false');
      const words = document.createElement('p');
      words.textContent = sentence;
      const actions = document.createElement('div');
      actions.className = 'app-login-actions';
      if (kind === 'named' && held) actions.append(appLoginButton(APP_LOGIN_CONTINUE_LABEL, 'app-login-keep', () => continueAppLogin(token)));
      else if (kind === 'named') actions.append(appLoginButton('확인', 'app-login-keep', () => removeAppLoginNotice()));
      if (kind === 'unread') actions.append(appLoginButton('다시 확인', 'app-login-retry', () => checkAppLoginIdentity(token, true)));
      // Refusing a held login revokes it with the notice (removeAppLoginNotice); this browser was signed in to nobody.
      actions.append(appLoginButton('내 계정이 아니에요', 'app-login-undo', () => { removeAppLoginNotice(); if (!held) signOut(); }));
      notice.replaceChildren(words, actions);
      if (fresh) {
        const header = document.querySelector('.site-header');
        if (header && typeof header.after === 'function') header.after(notice);
        else document.body.prepend(notice);
        appLoginNotice = notice;
        document.documentElement.classList.add('has-app-login-notice');
        window.addEventListener('resize', measureAppLoginNotice);
      }
      measureAppLoginNotice();
    } catch (_) { /* no notice is better than a broken page */ }
  }

  // One read of the account, and what the notice says about it. A quick answer is said at once; a slow one is waited for
  // under "계정 확인 중…" (shown after APP_LOGIN_QUIET_MS, or at once when the person pressed 다시 확인).
  async function checkAppLoginIdentity(token, asked) {
    const read = ++appLoginRead;
    let answered = false;
    const current = () => read === appLoginRead && appLoginCurrent(token);
    if (asked) drawAppLoginNotice(token, 'checking', APP_LOGIN_CHECKING_COPY);
    const quiet = asked ? null : setTimeout(() => {
      if (!answered && current()) drawAppLoginNotice(token, 'checking', APP_LOGIN_CHECKING_COPY);
    }, APP_LOGIN_QUIET_MS);
    const info = await readAppLoginIdentity(token);
    answered = true;
    clearTimeout(quiet);
    if (!current()) return;
    const held = Boolean(appLoginHeld && appLoginHeld.token === token);
    const sentence = held ? appLoginQuestion(info) : appLoginSentence(info);
    drawAppLoginNotice(token, sentence ? 'named' : 'unread', sentence || (held ? APP_LOGIN_HELD_UNREAD_COPY : APP_LOGIN_UNREAD_COPY));
  }

  function appLoginCurrent(token) {
    return Boolean(token) && (session.token === token || Boolean(appLoginHeld && appLoginHeld.token === token));
  }

  // The held login is let go: revoked on the server (it was never this browser's session) and forgotten here.
  function dropHeldAppLogin() {
    const held = appLoginHeld;
    appLoginHeld = null;
    if (!held) return;
    api('/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${held.token}` }, keepalive: true })
      .catch(() => { /* best effort: it is kept nowhere here */ });
  }

  // 이 계정으로 계속: the held login becomes this browser's session, unless another session took this page meanwhile.
  async function continueAppLogin(token) {
    const held = appLoginHeld;
    if (!held || held.token !== token) return;
    appLoginHeld = null;
    if (!held.adopt()) {
      appLoginHeld = held;
      removeAppLoginNotice();
      notify(APP_LOGIN_FAILED_COPY, true);
      return;
    }
    removeAppLoginNotice();
    renderHeader();
    if (typeof hooks.onSignedIn === 'function') await hooks.onSignedIn(session.user);
  }

  async function showAppLoginNotice(token) {
    if (appLoginNotice) return;
    try { await checkAppLoginIdentity(token, false); } catch (_) { /* no notice is better than a broken page */ }
  }

  async function receiveAppLogin() {
    const input = appLoginInput;
    appLoginInput = null;
    if (!input) return false;
    notify(APP_LOGIN_WORKING_COPY, false);
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), APP_LOGIN_WAIT_MS) : null;
    let redeemed = null;
    const before = session.token;
    try {
      redeemed = await redeemWebHandoff(input, { before, generation: session.handoffGeneration }, false,
        controller ? controller.signal : undefined);
    } finally {
      clearTimeout(timer);
    }
    if (redeemed.ok && !before) {
      // Signed in to nobody here: the answer is held, its account named, and adopted only when the person continues.
      notify('', false);
      appLoginHeld = { token: redeemed.token, adopt: redeemed.adopt };
      showAppLoginNotice(redeemed.token);
      endAppLoginWait();
      return false;
    }
    if (redeemed.ok && !redeemed.adopt()) redeemed = { ok: false, error: null };
    if (redeemed.ok) {
      notify('', false);
      // The same account was already signed in here (the server refuses another): nothing changes hands, so no question.
      // Not waited for: the page goes on at once, and the notice follows as soon as the name is known.
      showAppLoginNotice(session.token);
    } else if (redeemed.error && redeemed.error.status === 409 && redeemed.error.code === 'account_conflict') {
      // The person is signed in here as somebody else, so the page below is that account's: say it where it is seen.
      notify(APP_LOGIN_CONFLICT_COPY, true);
      showToast(APP_LOGIN_CONFLICT_COPY, true, 12000);
    } else {
      notify(APP_LOGIN_FAILED_COPY, true);
    }
    endAppLoginWait();
    return redeemed.ok;
  }

  // ---- Small helpers the pages share ---------------------------------------------

  async function copyText(value, button) {
    const text = String(value || '');
    if (!text) return;
    const label = button ? (button.dataset.label || button.textContent) : '';
    if (button) button.dataset.label = label;
    try {
      await navigator.clipboard.writeText(text);
      if (button) button.textContent = '복사했어요';
    } catch (_) {
      if (button) button.textContent = '직접 복사해 주세요';
    }
    if (button) setTimeout(() => { button.textContent = label; }, 2000);
  }

  // Coming back to a tab is when a session that ran out while the machine slept is noticed.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (LOGIN_RECEIVER) {
      if (webAttempt && (webAttempt.oauth_expires_at <= nowSeconds() || sessionExpired()))
        invalidateWebLogin('로그인 시간이 지났어요. 다시 시작해 주세요.');
      return;
    }
    if (sessionExpired()) { expireSession(); return; }
  });

  // A ChatGPT sign-in used to prove a ChatGPT account the person might want their
  // projects to run on, and left a one-time claim on it in this tab for /ai/ (POST
  // /ai-engine/login-handoff/claim). The web no longer signs in with ChatGPT (owner
  // 2026-10-17), so nothing writes a claim; one a tab still holds is offered while it
  // is fresh and bound to the account signed in, and dropped once used or declined,
  // after a day, or on 로그아웃.
  function chatGptHandoff() {
    let raw = null;
    try { raw = JSON.parse(readTab(HANDOFF_KEY) || 'null'); } catch (_) { raw = null; }
    if (!raw || typeof raw !== 'object') return null;
    const id = session.user ? String(session.user.id || '') : '';
    const fresh = Number(raw.saved_at) > Date.now() - HANDOFF_MAX_AGE_MS;
    const state = cleanText(raw.state, 200);
    const code = cleanText(raw.code, 200);
    if (!session.token || !fresh || !id || raw.user_id !== id || !state || !code) return null;
    return { state, code };
  }

  function forgetChatGptHandoff() {
    writeTab(HANDOFF_KEY, '');
  }

  // ---- Turnstile in front of the email/phone code --------------------------
  //
  // Its constants and state are declared with the doors, above (the app hand-off
  // runs this code without ever building the page's session). Everything below
  // only reads and drives them.

  function codeButton() {
    const form = $('email-form');
    return form ? form.querySelector('button[type="submit"]') : null;
  }

  function codeFormShowing() {
    const sheet = $('signin-sheet');
    const block = $('otp-block');
    return Boolean(block && !block.hidden && (!sheet || !sheet.hidden));
  }

  // 인증번호 can be pressed only while an unused token is held. A token that
  // arrives takes back the sentence the check itself put up, nothing else.
  function holdTurnstileToken(token) {
    turnstile.token = typeof token === 'string' ? token : '';
    const button = codeButton();
    if (button) button.disabled = !turnstile.token;
    updateLoginControls();
    if (turnstile.token && turnstile.said) {
      const status = $('auth-status');
      if (status && status.textContent === turnstile.said) setAuthStatus('', false);
      turnstile.said = '';
    }
  }

  function sayTurnstile(message) {
    turnstile.said = message;
    setAuthStatus(message, true);
  }

  function loadTurnstile() {
    if (!turnstile.loading) {
      turnstile.loading = new Promise((resolve, reject) => {
        const ready = () => Boolean(window.turnstile && typeof window.turnstile.render === 'function');
        if (ready()) { resolve(window.turnstile); return; }
        const script = document.createElement('script');
        script.src = TURNSTILE_SCRIPT;
        script.async = true;
        script.onload = () => (ready() ? resolve(window.turnstile) : reject(new Error('turnstile_unavailable')));
        script.onerror = () => reject(new Error('turnstile_unavailable'));
        document.head.append(script);
      });
      // A load that failed (offline, blocked) is tried again the next time.
      turnstile.loading.catch(() => { turnstile.loading = null; });
    }
    return turnstile.loading;
  }

  function resetTurnstile() {
    clearTimeout(turnstile.retry);
    turnstile.retry = null;
    turnstile.stale = false;
    holdTurnstileToken('');
    try { window.turnstile.reset(turnstile.widget); } catch (_) { turnstile.stale = true; }
  }

  // Expired or timed out: run again now while the form shows, else when it next shows.
  function lapseTurnstile() {
    holdTurnstileToken('');
    if (!codeFormShowing()) { turnstile.stale = true; return; }
    sayTurnstile(TURNSTILE_EXPIRED_COPY);
    resetTurnstile();
  }

  // Failed: said, and run again after a pause -- never in a tight loop.
  function failTurnstile() {
    holdTurnstileToken('');
    clearTimeout(turnstile.retry);
    turnstile.stale = true;
    if (codeFormShowing()) sayTurnstile(TURNSTILE_FAILED_COPY);
    turnstile.retry = setTimeout(() => {
      turnstile.retry = null;
      if (codeFormShowing()) resetTurnstile();
    }, TURNSTILE_RETRY_MS);
  }

  // Runs whenever the code form shows (the sheet opens on it, or 전화번호 ·
  // 이메일로 이어서 하기 opens it): the script loads once, the widget renders once
  // into a slot under the form, and a spent, expired or failed check runs again.
  function prepareTurnstile() {
    if (!TURNSTILE_SITE_KEY) return;
    // Fetched as the sheet opens, so it is there by the time the form shows.
    loadTurnstile().catch(() => {});
    const form = $('email-form');
    if (!form || !codeFormShowing()) return;
    let slot = $('turnstile-slot');
    if (!slot) {
      slot = document.createElement('div');
      slot.id = 'turnstile-slot';
      slot.className = 'turnstile-slot';
      form.after(slot);
    }
    if (turnstile.widget !== null) {
      if (turnstile.stale) resetTurnstile();
      else holdTurnstileToken(turnstile.token);
      return;
    }
    holdTurnstileToken('');
    loadTurnstile().then((api) => {
      if (turnstile.widget !== null) return;
      turnstile.widget = api.render(slot, {
        sitekey: TURNSTILE_SITE_KEY,
        action: 'sign_in',
        appearance: 'interaction-only',
        language: 'ko',
        'response-field': false,
        'refresh-expired': 'never',
        'refresh-timeout': 'never',
        callback: (token) => holdTurnstileToken(token),
        'expired-callback': lapseTurnstile,
        'timeout-callback': lapseTurnstile,
        'error-callback': () => { failTurnstile(); return true; }
      });
    }).catch(() => { if (codeFormShowing()) sayTurnstile(TURNSTILE_FAILED_COPY); });
  }

  // ---- Email / phone code ---------------------------------------------------

  async function sendCode(event) {
    event.preventDefault();
    if (door.sending) return;
    const method = door.method;
    const generation = loginFlow.generation;
    const body = { method, value: loginNumber() };
    if (phoneFirstPage() && method === 'phone' && !/^\d{8}$/.test($('email').value.replace(/\D/g, ''))) return;
    if (TURNSTILE_SITE_KEY) {
      if (!turnstile.token) { sayTurnstile(TURNSTILE_WAIT_COPY); return; }
      // Spent by this request: the next 인증번호 waits for a fresh token.
      body.turnstile_token = turnstile.token;
      holdTurnstileToken('');
      turnstile.stale = true;
    }
    door.sending = true;
    updateLoginControls();
    setAuthStatus('인증번호를 보내고 있어요.', false);
    try {
      const result = await door.call('/auth/start', body);
      if (phoneFirstPage() && generation !== loginFlow.generation) return;
      if (phoneFirstPage()) {
        $('code').value = '';
        loginFlow.resendAt = Date.now() + Math.max(0, Number(result.resend_after_seconds) || 0) * 1000;
        loginStep('code');
      }
      door.challengeId = result.challenge_id;
      $('code-form').hidden = false;
      $('code').focus();
      // The same sentence whoever asks and whatever the answer: nothing here says whether
      // an account exists for this address or number. Then what to do next, and the
      // request button becomes the way to ask again.
      const config = AUTH_METHODS[method];
      const request = codeButton();
      if (request) request.textContent = CODE_RESEND_LABEL;
      setAuthStatus(loginCopy ? loginCopy.sent(result.value_masked, config.sent) : `${result.value_masked ? `${result.value_masked} ${config.noun}` : `입력한 ${config.label}`}로 인증번호를 보냈어요. ${config.sent}`, false);
    } catch (error) {
      if (phoneFirstPage() && generation !== loginFlow.generation) return;
      setAuthStatus(error && error.network ? NETWORK_COPY
        : error && error.status === 422 ? AUTH_METHODS[method].invalid
        : error && error.status === 429 ? '인증번호를 너무 자주 요청했어요. 잠시 뒤 다시 시도해 주세요.'
        : '인증번호를 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.', true);
    } finally {
      if (!phoneFirstPage() || generation === loginFlow.generation) {
        door.sending = false;
        if (TURNSTILE_SITE_KEY && codeFormShowing()) resetTurnstile();
        updateLoginControls();
      }
    }
  }

  // The code is checked once at a time. A wrong one is said plainly and the field is
  // left selected, so the next digits replace it; a right one goes to whoever runs the
  // door (door.signedIn).
  async function submitCode() {
    if (!door.challengeId || door.verifying) return;
    const method = door.method;
    const generation = loginFlow.generation;
    const field = $('code');
    if (phoneFirstPage() && !/^\d{6}$/.test(field.value)) return;
    door.verifying = true;
    updateLoginControls();
    setAuthStatus('인증번호를 확인하고 있어요.', false);
    try {
      let result;
      try {
        result = await door.call('/auth/verify', { challenge_id: door.challengeId, code: field.value.trim() });
      } catch (error) {
        if (phoneFirstPage() && generation !== loginFlow.generation) return;
        setAuthStatus(error && error.network ? NETWORK_COPY
          : error && error.status === 423 ? DELETION_PENDING_COPY
          : error && error.status === 429 ? '인증번호를 너무 여러 번 잘못 입력했어요. 잠시 뒤 다시 시도해 주세요.'
          : '인증번호가 맞지 않거나 만료됐어요. 다시 입력하거나 인증번호를 다시 받아 주세요.', true);
        if (typeof field.select === 'function') field.select();
        field.focus();
        return;
      }
      if (phoneFirstPage() && generation !== loginFlow.generation) return;
      // A code opens one session: the challenge is spent, so nothing sends it again.
      door.challengeId = null;
      setAuthStatus('', false);
      await door.signedIn(method, result);
    } finally {
      if (!phoneFirstPage() || generation === loginFlow.generation) { door.verifying = false; updateLoginControls(); }
    }
  }

  function verifyCode(event) {
    event.preventDefault();
    return submitCode();
  }

  // The code field takes digits and sends itself when the sixth arrives, so a code
  // filled in by the phone's keyboard (one-time-code) or pasted needs no further tap.
  // submitCode refuses a second send while one is out.
  function onCodeInput() {
    const field = $('code');
    const digits = String(field.value).replace(/\D/g, '').slice(0, CODE_DIGITS);
    if (field.value !== digits) field.value = digits;
    paintCodeCells();
    updateLoginControls();
    if (digits.length === CODE_DIGITS) submitCode();
  }

  function onCodePaste(event) {
    const clip = event.clipboardData;
    const digits = String(clip && typeof clip.getData === 'function' ? clip.getData('text') : '').replace(/\D/g, '');
    if (!digits) return;
    event.preventDefault();
    $('code').value = digits.slice(0, CODE_DIGITS);
    onCodeInput();
  }

  function bindCodeField() {
    const field = $('code');
    field.addEventListener('input', onCodeInput);
    field.addEventListener('paste', onCodePaste);
  }

  // A Korean mobile number takes the shape it is read in as it is typed: 010-1234-5678
  // (a ten-digit one 011-123-4567). One typed with + (an international form) is left as
  // typed, and so is an address; the backend reads the digits either way.
  function formatPhone(value) {
    const text = String(value || '');
    if (/^\s*\+/.test(text)) return text;
    const digits = text.replace(/\D/g, '').slice(0, 11);
    if (digits.length <= 3) return digits;
    if (digits.length <= 7) return digits.slice(0, 3) + '-' + digits.slice(3);
    if (digits.length === 10) return digits.slice(0, 3) + '-' + digits.slice(3, 6) + '-' + digits.slice(6);
    return digits.slice(0, 3) + '-' + digits.slice(3, 7) + '-' + digits.slice(7);
  }

  function bindValueField() {
    const field = $('email');
    if (!field || !field.dataset || field.dataset.shaped) return;
    field.dataset.shaped = '1';
    field.addEventListener('input', () => {
      if (phoneFirstPage()) {
        if (door.method === 'phone') {
          let digits = field.value.replace(/\D/g, '');
          if (digits.length > 8) digits = digits.replace(/^(?:820?10|010)/, '');
          field.value = digits.slice(0, 8);
        }
        updateLoginControls();
        return;
      }
      if (door.method !== 'phone') return;
      const shaped = formatPhone(field.value);
      if (shaped !== field.value) field.value = shaped;
    });
  }

  // ---- Wiring ----------------------------------------------------------------

  function bindSheet(sheet) {
    for (const [provider, button] of [['kakao', $('kakao-button')], ['naver', $('naver-button')]]) {
      if (button) button.addEventListener('click', () => startKoreanLogin(provider, button));
    }
    $('google-button').addEventListener('click', () => startSupabaseLogin('google'));
    $('apple-button').addEventListener('click', () => startSupabaseLogin('apple'));
    sheet.querySelector('.app-login-link')?.addEventListener('click', () => writeTab(APP_LOGIN_START_KEY, '1'));
    if (phoneFirstPage()) bindLoginDoors();
    else {
      // Older cached page HTML still uses the code toggle and method tabs.
      // It shares the same request/verification handlers, not another auth flow.
      sheet.querySelectorAll('[data-method]').forEach((tab) => {
        tab.addEventListener('click', () => applyAuthMethod(tab.dataset.method));
      });
      $('otp-toggle').addEventListener('click', () => {
        const block = $('otp-block');
        block.hidden = !block.hidden;
        if (!block.hidden) $('email').focus();
        prepareTurnstile();
      });
      $('email-form').addEventListener('submit', sendCode);
      $('code-form').addEventListener('submit', verifyCode);
      bindCodeField();
      bindValueField();
    }
    sheet.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab' || byId('login-methods')?.open) return;
      const controls = [...sheet.querySelectorAll('button:not(:disabled), input:not(:disabled), a[href]')]
        .filter((node) => node.getClientRects().length);
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    $('close-signin').addEventListener('click', close);
    sheet.addEventListener('click', (event) => { if (event.target === sheet) close(); });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const sheet = $('signin-sheet');
    if (sheet && !sheet.hidden) { close(); return; }
    closeMenu(true);
  });

  let initialized = null;

  // Each page calls this once; a page with no script of its own gets it on
  // DOMContentLoaded below. It resolves to whether a bearer is held, after a
  // pre-30-day Google/Apple bearer has been traded and the server has confirmed
  // the bearer. A session in the URL fragment is removed, never used
  // (discardSessionFragment). Page hooks: onSignedIn(user, {otherTab}) after a
  // sign-in here or in another tab, onSignedOut() after 로그아웃 here or in
  // another tab or an expiry, onNotice(message, isError) for what the page
  // should say.
  function init(options = {}) {
    if (initialized) return initialized;
    if (LOGIN_RECEIVER) {
      setUpLoginPage();
      initialized = loginInput && loginInput.mode === 'web' ? receiveWebLogin(loginInput) : startLoginPage(loginInput);
      return initialized;
    }
    hooks.onSignedIn = options.onSignedIn || null;
    hooks.onSignedOut = options.onSignedOut || null;
    hooks.onDismiss = options.onDismiss || null;
    hooks.onNotice = options.onNotice || null;
    bindHeader();
    renderHeader();
    // A page that ships the sheet in its HTML has it bound now; any other page
    // builds it the first time someone asks to sign in.
    if ($('signin-sheet')) ensureSheet();
    discardSessionFragment();
    // The app's login is being received (receiveAppLogin): say so at once, before the stored session is even checked.
    if (appLoginInput) notify(APP_LOGIN_WORKING_COPY, false);
    initialized = Promise.resolve().then(async () => {
      const legacy = loaded.exchange;
      loaded.exchange = '';
      if (legacy && !session.token) {
        const traded = await exchangeSupabaseToken(legacy);
        if (traded !== true) notify(traded === EXCHANGE_FAILED_COPY ? EXPIRED_COPY : traded, true);
      }
      if (loaded.expired && !session.token) notify(EXPIRED_COPY, true);
      loaded.expired = false;
      const notice = readTab(NOTICE_KEY);
      if (notice) {
        writeTab(NOTICE_KEY, '');
        notify(notice, true);
      }
      await validateSession();
      await receiveAppLogin();
      scheduleExpiry();
      renderHeader();
      return Boolean(session.token);
    });
    return initialized;
  }

  document.addEventListener('DOMContentLoaded', () => { init(); });

  window.SidekickAuth = Object.freeze({
    API_ORIGIN,
    NETWORK_COPY,
    EXPIRED_COPY,
    DELETION_PENDING_COPY,
    init, api, whoami, open, requireSignIn, close,
    signOut,
    copyText,
    httpsUrl,
    account,
    learnAccount,
    methodLabel,
    chatGptHandoff,
    forgetChatGptHandoff,
    appWebHandoff,
    webHandoffWorkspace,
    takeAppLoginStart: () => { const on = readTab(APP_LOGIN_START_KEY) === '1'; writeTab(APP_LOGIN_START_KEY, ''); return on; },
    adoptSignIn, loginMode: () => (loginInput && ['app', 'web'].includes(loginInput.mode) ? loginInput.mode : 'none'),
    // login-with-app.js: the Turnstile token spent as sendCode spends it (null when off; '' after the wait sentence).
    humanCheckToken: () => { if (!TURNSTILE_SITE_KEY) return null; const t = turnstile.token; if (!t) { sayTurnstile(TURNSTILE_WAIT_COPY); return ''; } holdTurnstileToken(''); turnstile.stale = true; prepareTurnstile(); return t; },
    token: () => session.token,
    user: () => session.user
  });
})();
