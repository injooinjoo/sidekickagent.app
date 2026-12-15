// Fixed controls only. Service names, form values, usage amounts and payment quotes
// must never be looked up as dictionary keys.
export const controls = {
  '/account/': {
    '.account-intro > p': '멤버십, 크레딧, AI 연결을 한곳에서 확인해요.',
    '#account-gate > p:first-of-type': '앱과 같은 계정으로 로그인해 주세요.',
    '#account-gate a[href="/support/"]': '도움말',
    '#page-title': '내 계정', '#gate-heading': '로그인이 필요해요', '#gate-signin': '로그인',
    '#existing-work-heading': '대화', '#membership-heading': '멤버십', '#credits-heading': '이번 기간 사용량',
    '#usage-heading': '사용량', '#invites-heading': '친구 초대', '#ai-heading': 'AI 연결',
    '#account-loading': '계정을 확인하고 있어요.', '#free-llm-confirm': '동의하고 켜기', '#free-llm-cancel': '취소',
    '#profile-heading': '계정', '#signout-button': '로그아웃',
  },
  '/membership/': {
    '#tickets-heading': '사용량 다시 채우기',
    '#resume-button': '다시 시작하기',
  },
  '/connections/': {
    '.services-intro > p:first-of-type': '내 계정에 연결한 AI와 서비스를 한곳에서 보고 바꿔요. 앱과 같은 목록이라 어디서 바꿔도 함께 바뀌어요.',
    '.services-intro a[href="/ai-apps/"]': '다른 AI 앱에서 쓰기',
    'p.services-browser-signin': '앱과 같은 계정으로 로그인해 주세요.',
    '#page-title': '서비스 연결', '#catalog-heading': '서비스 연결', '#project-panel h2': '프로젝트',
    'label[for=workspace-select]': '프로젝트 선택', 'label[for=service-search]': '연결 검색',
    '#open-signin': '로그인', '#retry-handoff': '다시 시도', '#refresh-services': '다시 확인',
    '#recheck-projects': '다시 확인', '.services-browser-signin:is(h2)': '로그인이 필요해요',
  },
  '/ai/': {
    '.ai-intro a[href="/connections/"]': '서비스 연결',
    '#providers-heading': '내 AI', '#account-catalog-heading': '내 AI',
    '#signin-line': '앱과 같은 계정으로 로그인해 주세요.',
    '#page-title': 'AI 연결', '#signin-heading': '로그인', '#account-connected-title': '연결됨',
    '#connect-aside-heading': '연결하기', '#connect-open': '연결하기',
    '#provider-search': '검색', '#open-signin': '로그인', '#handoff-dismiss': '괜찮아요', '#sidekick-ai-state': '기본',
    '#connect-cancel': '취소', '#login-methods-close': '닫기',
  },
};

export function translateControls(doc, path, lang, words) {
  if (!words || lang === 'ko') return;
  doc.documentElement.lang = lang;
  if (path === '/account/' || path === '/membership/') {
    translateTrial(doc.getElementById(path === '/account/' ? 'credits-trial' : 'trial-claim'), standaloneWords[lang]);
  }
  const titleKey = path === '/membership/' ? '멤버십' : controls[path]?.['#page-title'];
  if (titleKey && words[titleKey]) doc.title = words[titleKey] + ' · crws';
  for (const [selector, key] of Object.entries(controls[path] || {})) {
    const node = doc.querySelector(selector);
    if (!node || node.childElementCount) continue;
    if (node.tagName === 'INPUT') {
      node.placeholder = words[key];
      node.setAttribute('aria-label', words[key]);
    } else node.textContent = words[key];
  }
  if (path === '/ai/') {
    const name = doc.getElementById('sidekick-ai-name');
    if (name) name.textContent = 'crws AI';
    doc.getElementById('sidekick-ai-select')?.setAttribute('aria-label', 'crws AI');
    const who = doc.querySelector('#ai-who strong');
    if (who) who.textContent = doc.defaultView?.SidekickAuth?.account()?.methodLabel || '';
  }
  if (path === '/ai/') translateRows(doc.querySelector('main'), path, standaloneWords[lang]);
  const search = doc.getElementById('service-search');
  if (search) search.placeholder = words['연결 검색'];
}

// Standalone pages have no Next runtime. The web tests verify this subset against both app dictionaries.
export const standaloneWords = {
  "en": {
    "앱과 같은 계정으로 로그인해 주세요.": "Sign in with the same account you use in the app.",
    "멤버십, 크레딧, AI 연결을 한곳에서 확인해요.": "Check your membership, credits, and AI connections in one place.",
    "내 계정에 연결한 AI와 서비스를 한곳에서 보고 바꿔요. 앱과 같은 목록이라 어디서 바꿔도 함께 바뀌어요.": "Manage the AI providers and services connected to your account. Changes sync between the app and the web.",
    "다른 AI 앱에서 쓰기": "Use crws in other AI apps",
    "다른 AI 채팅에서 이어서 일하려면 {{link}}의 연결 방법을 확인해 주세요.": "To continue in another AI chat, follow the steps in {{link}}.",
    "홈": "Home",
    "주요 메뉴": "Main menu",
    "크루즈 홈으로": "Go to crws home",
    "개인정보처리방침": "Privacy Policy",
    "이용약관": "Terms of use",
    "계정 및 데이터 삭제": "Delete account and data",
    "내 계정": "My account",
    "로그인이 필요해요": "Sign in to continue",
    "로그인": "Sign in",
    "대화": "Conversation",
    "멤버십": "Membership",
    "이번 기간 사용량": "Usage this period",
    "사용량": "Usage",
    "친구 초대": "Invite friends",
    "AI 연결": "AI connection",
    "계정": "Account",
    "로그아웃": "Sign out",
    "사용량 다시 채우기": "Refill usage",
    "다시 시작하기": "Resume",
    "서비스 연결": "Service connections",
    "프로젝트": "Project",
    "프로젝트 선택": "Choose project",
    "연결 검색": "Search connections",
    "다시 시도": "Try again",
    "다시 확인": "Check again",
    "연결됨": "Connected",
    "연결하기": "Connect",
    "연결 안 됨": "Not connected",
    "만료됨": "Expired",
    "연결": "Connect",
    "다시 연결": "Reconnect",
    "키 바꾸기": "Change key",
    "연결 확인": "Check connection",
    "연결 해제": "Disconnect",
    "휴대폰 번호": "Mobile number",
    "이메일": "Email",
    "플랜": "Plan",
    "현재 플랜": "Current plan",
    "이름": "Name",
    "도움말": "Help",
    "취소": "Cancel",
    "닫기": "Close",
    "계정을 확인하고 있어요.": "Checking your account…",
    "동의하고 켜기": "Agree and enable",
    "괜찮아요": "No thanks",
    "기본": "Default",
    "내 AI": "Your AI",
    "검색": "Search",
    "연결이 끊겼어요": "Disconnected",
    "구독": "Subscription",
    "휴대폰 인증하고 무료 체험 받기": "Verify your number for a free trial",
    "휴대폰 번호(010) 하나에 한 번 받을 수 있어요. 앱과 웹 어디서든 같아요.": "One trial per Korean mobile number (010), shared across the app and web.",
    "오늘 체험이 마감됐어요. 내일 다시 받을 수 있어요": "Today's free trials are gone. You can get it tomorrow",
    "이 번호로는 이미 체험을 받았어요": "This number has already received the free trial",
    "이미 체험을 받은 계정이에요": "This account has already received the free trial",
    "010 휴대폰 번호로 인증해야 받을 수 있어요": "Verify a Korean 010 mobile number to get it",
    "지금은 무료 체험을 받을 수 없어요": "The free trial isn't available right now",
    "휴대폰 번호를 다시 확인해 주세요. 010으로 시작하는 번호만 받을 수 있어요": "Please check the phone number. Only numbers starting with 010 work",
    "인증번호를 너무 자주 요청했어요. 잠시 뒤에 다시 받아 주세요": "Too many code requests. Please try again shortly",
    "인증번호가 맞지 않아요. 다시 입력해 주세요": "The code doesn't match. Please enter it again",
    "인증번호의 시간이 지났어요. 새로 받아 주세요": "The code expired. Get a new one",
    "여러 번 틀려서 이 인증번호는 더 쓸 수 없어요. 새로 받아 주세요": "Too many wrong tries. This code can't be used. Get a new one",
    "연결이 잠시 불안정해요. 잠시 뒤 다시 시도해 주세요": "The connection is unstable. Please try again shortly",
    "지금은 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요": "Couldn't do that right now. Please try again shortly",
    "무료 체험을 받았어요.": "Your free trial has started.",
    "앱에서 같은 계정으로 프로젝트를 하나 만든 뒤 받을 수 있어요": "Create a project in the app with this account first.",
    "확인 중…": "Checking…",
    "무료 체험 받기": "Start free trial",
    "6자리": "6 digits",
    "보내는 중…": "Sending…",
    "인증번호 받기": "Get code",
    "확인": "OK",
    "번호 다시 입력": "Re-enter number",
    "{{phone}}로 보낸 인증번호": "Code sent to {{phone}}"
  },
  "ja": {
    "앱과 같은 계정으로 로그인해 주세요.": "アプリと同じアカウントでログインしてください。",
    "멤버십, 크레딧, AI 연결을 한곳에서 확인해요.": "メンバーシップ、クレジット、AIの接続状況をまとめて確認できます。",
    "내 계정에 연결한 AI와 서비스를 한곳에서 보고 바꿔요. 앱과 같은 목록이라 어디서 바꿔도 함께 바뀌어요.": "アカウントに接続したAIとサービスをまとめて管理できます。変更はアプリとウェブの両方に反映されます。",
    "다른 AI 앱에서 쓰기": "他のAIアプリで使う",
    "다른 AI 채팅에서 이어서 일하려면 {{link}}의 연결 방법을 확인해 주세요.": "他のAIチャットで作業を続けるには、「{{link}}」で接続方法をご確認ください。",
    "홈": "ホーム",
    "주요 메뉴": "メインメニュー",
    "크루즈 홈으로": "crwsのホームへ",
    "개인정보처리방침": "プライバシーポリシー",
    "이용약관": "利用規約",
    "계정 및 데이터 삭제": "アカウントとデータを削除",
    "내 계정": "自分のアカウント",
    "로그인이 필요해요": "ログインしてください",
    "로그인": "ログイン",
    "대화": "会話",
    "멤버십": "メンバーシップ",
    "이번 기간 사용량": "今期の使用量",
    "사용량": "使用量",
    "친구 초대": "友だち招待",
    "AI 연결": "AI連携",
    "계정": "アカウント",
    "로그아웃": "ログアウト",
    "사용량 다시 채우기": "使用量を再チャージ",
    "다시 시작하기": "再開する",
    "서비스 연결": "サービス連携",
    "프로젝트": "プロジェクト",
    "프로젝트 선택": "プロジェクトを選択",
    "연결 검색": "連携を検索",
    "다시 시도": "再試行",
    "다시 확인": "もう一度確認",
    "연결됨": "連携済み",
    "연결하기": "連携する",
    "연결 안 됨": "未接続",
    "만료됨": "期限切れ",
    "연결": "接続",
    "다시 연결": "再接続",
    "키 바꾸기": "キーを変更",
    "연결 확인": "接続を確認",
    "연결 해제": "接続解除",
    "휴대폰 번호": "携帯電話番号",
    "이메일": "メール",
    "플랜": "プラン",
    "현재 플랜": "現在のプラン",
    "이름": "名前",
    "도움말": "ヘルプ",
    "취소": "キャンセル",
    "닫기": "閉じる",
    "계정을 확인하고 있어요.": "アカウントを確認しています。",
    "동의하고 켜기": "同意して有効にする",
    "괜찮아요": "大丈夫です",
    "기본": "デフォルト",
    "내 AI": "自分のAI",
    "검색": "検索",
    "연결이 끊겼어요": "接続が切れました",
    "구독": "サブスクリプション",
    "휴대폰 인증하고 무료 체험 받기": "携帯電話番号を認証して無料体験を始める",
    "휴대폰 번호(010) 하나에 한 번 받을 수 있어요. 앱과 웹 어디서든 같아요.": "アプリとウェブを合わせて、韓国の携帯電話番号（010）1つにつき1回ご利用いただけます。",
    "오늘 체험이 마감됐어요. 내일 다시 받을 수 있어요": "本日の無料体験は終了しました。明日また受け取れます",
    "이 번호로는 이미 체험을 받았어요": "この番号ではすでに無料体験を受け取っています",
    "이미 체험을 받은 계정이에요": "このアカウントはすでに無料体験を受け取っています",
    "010 휴대폰 번호로 인증해야 받을 수 있어요": "韓国の010携帯番号で認証すると受け取れます",
    "지금은 무료 체험을 받을 수 없어요": "現在、無料体験は受け取れません",
    "휴대폰 번호를 다시 확인해 주세요. 010으로 시작하는 번호만 받을 수 있어요": "電話番号をもう一度確認してください。010で始まる番号だけ受け取れます",
    "인증번호를 너무 자주 요청했어요. 잠시 뒤에 다시 받아 주세요": "認証番号のリクエストが多すぎます。しばらくしてからもう一度受け取ってください",
    "인증번호가 맞지 않아요. 다시 입력해 주세요": "認証番号が違います。もう一度入力してください",
    "인증번호의 시간이 지났어요. 새로 받아 주세요": "認証番号の有効時間が過ぎました。新しく受け取ってください",
    "여러 번 틀려서 이 인증번호는 더 쓸 수 없어요. 새로 받아 주세요": "何度も間違えたため、この認証番号は使えません。新しく受け取ってください",
    "연결이 잠시 불안정해요. 잠시 뒤 다시 시도해 주세요": "接続が一時的に不安定です。しばらくしてからもう一度お試しください",
    "지금은 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요": "今は処理できませんでした。しばらくしてからもう一度お試しください",
    "무료 체험을 받았어요.": "無料体験が始まりました。",
    "앱에서 같은 계정으로 프로젝트를 하나 만든 뒤 받을 수 있어요": "同じアカウントでアプリにログインし、先にプロジェクトを作成してください。",
    "확인 중…": "確認中…",
    "무료 체험 받기": "無料体験を始める",
    "6자리": "6桁",
    "보내는 중…": "送信中…",
    "인증번호 받기": "認証番号を受け取る",
    "확인": "確認",
    "번호 다시 입력": "番号を入力し直す",
    "{{phone}}로 보낸 인증번호": "{{phone}} に送信した認証コード"
  }
};

// Only the site's own label slots. A user name, service title or account value
// can itself be "연결" or "해제" and must never be translated.
export const rowLabels = {
  '/ai/': {
    '.provider-card .provider-menu-item': ['다시 연결', '연결 해제'],
    '.provider-card .provider-reconnect': ['다시 연결'],
    '.provider-method.is-warn > span:first-child': ['연결이 끊겼어요'],
    '.provider-method.catalog-note': ['연결됨'],
    '.picker-group > .picker-title': ['구독'],
  },
  '/connections/': {
    '.service-card[data-integration] > .service-card-head > .service-state': ['연결됨', '연결 안 됨', '만료됨'],
    '.service-card[data-integration] > .service-actions > button': ['연결', '다시 연결', '키 바꾸기', '테스트', '해제'],
  },
  '/account/': { 'dl.account-rows dt': ['이름', '이메일', '휴대폰 번호', '플랜', '현재 플랜', '멤버십', '사용량', '계정', 'AI 연결'] },
};
export const actionKeys = { '테스트': '연결 확인', '해제': '연결 해제' };

export function translateStandalone(doc, path, lang) {
  const words = standaloneWords[lang];
  translateControls(doc, path, lang, words);
  const pill = doc.getElementById('account-pill');
  if (pill && ['로그인', '내 계정'].includes(pill.textContent)) pill.textContent = words[pill.textContent];
  doc.querySelector('header .nav')?.setAttribute('aria-label', words['주요 메뉴']);
  doc.querySelector('header .brand img')?.setAttribute('alt', words['크루즈 홈으로']);
  doc.getElementById('close-signin')?.setAttribute('aria-label', words['닫기']);
  for (const link of doc.querySelectorAll('header nav a, footer a')) {
    const label = link.textContent.trim();
    if (!link.childElementCount && ['홈', '도움말', '이용약관', '개인정보처리방침', '계정 및 데이터 삭제'].includes(label)) {
      link.textContent = words[label];
    }
  }
  const guide = doc.querySelector('.services-intro a[href="/ai-apps/"]');
  if (guide) {
    const [before, after] = words['다른 AI 채팅에서 이어서 일하려면 {{link}}의 연결 방법을 확인해 주세요.'].split('{{link}}');
    guide.parentElement.replaceChildren(before, guide, after);
  }
  if (path !== '/ai/') translateRows(doc.getElementById(path === '/connections/' ? 'service-groups' : 'account-view'), path, words);
}

// The trial controller replaces the form at each step. Leave input values, focus and submit handlers intact.
function translateTrial(box, words) {
  if (!box || !words) return;
  function update() {
    for (const node of box.querySelectorAll('strong, p, label, button')) {
      const key = node.textContent;
      if (Object.hasOwn(words, key) && words[key] !== key) node.textContent = words[key];
      const code = /^(010-\*{4}-\d{4})로 보낸 인증번호$/.exec(key);
      if (code) node.textContent = words['{{phone}}로 보낸 인증번호'].replace('{{phone}}', code[1]);
    }
    const code = box.querySelector('#trial-code');
    if (code) code.placeholder = words['6자리'];
  }
  update();
  new MutationObserver(update).observe(box, { childList: true, subtree: true });
}

function translateRows(container, path, words) {
  if (!container || !words || !rowLabels[path]) return;
  function update() {
    for (const [selector, labels] of Object.entries(rowLabels[path])) {
      for (const node of container.querySelectorAll(selector)) {
        const label = node.textContent;
        if (!node.childElementCount && labels.includes(label)) node.textContent = words[actionKeys[label] || label];
      }
    }
  }
  update();
  // Filters and refreshes replace whole rows. Ignore text-only edits, including our own.
  new MutationObserver(records => {
    if (records.some(record => Array.from(record.addedNodes).some(node => node.nodeType === 1))) update();
  }).observe(container, { childList: true, subtree: true });
}

export const plans = { sparrow: '스페로우', birdie: '버디', eagle: '이글', albatross: '알바트로스' };
const cardLabels = [
  ...Object.values(plans), '추천', '기본 사용량 제공', '추가 사용량 충전', '사용량 다시 채우기',
  '가볍게 시작하기', '업무 하나부터 맡겨 보세요.', '더 자주 맡기기', '같은 업무도 더 넉넉하게.',
  '두 업무를 동시에', '여러 일을 나란히 진행하세요.', '더 많은 일을 함께', '네 업무를 동시에 진행하세요.',
];
const runs = '동시 진행 업무 {{count}}개';
const usage = '{{base}} 대비 {{multiple}}배 사용량';
const features = [
  [/^동시 진행 업무 (\d+|—)개$/, runs],
  [/^자료함 (\d+[GM]B)$/, '자료함 {{storage}}'],
  [/^저장 공간 (\d+[GM]B)$/, '저장 공간 {{storage}}'],
  [/^작업 컴퓨터 메모리 (\d+)GB$/, '작업 컴퓨터 메모리 {{memory}}GB'],
  [/^마지막 사용 후 (\d+)시간 유지$/, '마지막 사용 후 {{hours}}시간 유지'],
];
export const planKeys = [...cardLabels, usage, ...features.map(([, key]) => key), runs + '_one'];

// The catalog replaces individual spans on refresh. Keep its live multiplier node,
// prices, product identifiers and purchase controls owned by membership.js.
export function translatePlanCards(doc, words) {
  const grid = doc.getElementById('plan-grid');
  if (!grid) return;
  function translate(node) {
    const text = node.textContent;
    if (cardLabels.includes(text) && words[text] !== text) {
      node.textContent = words[text];
      return;
    }
    for (const [pattern, key] of features) {
      const match = pattern.exec(text);
      if (!match) continue;
      const template = key === runs && match[1] === '1' ? words[runs + '_one'] || words[runs] : words[key];
      node.textContent = template.replace(/{{\w+}}/, match[1]);
      return;
    }
  }
  for (const link of doc.querySelectorAll('.plan-links a > span')) translate(link);
  for (const card of grid.querySelectorAll('[data-plan]')) {
    const name = card.querySelector('.plan-name');
    const english = card.querySelector('.plan-en');
    for (const node of card.querySelectorAll('.plan-name, .plan-head em, .plan-title > *, [data-feature] > span')) {
      const multiple = node.querySelector('[data-usage-multiple]');
      if (!multiple) translate(node);
      else {
        const base = node.firstChild.textContent.trim().split(' ')[0];
        if (!Object.values(plans).includes(base)) continue;
        const [before, after] = words[usage].replace('{{base}}', words[base]).split('{{multiple}}');
        node.replaceChildren(before, multiple, after);
      }
    }
    const syncName = () => { english.hidden = name.textContent === english.textContent; };
    syncName();
    new MutationObserver(records => {
      for (const { target } of records) {
        if (target === english) syncName();
        else if (target.matches('[data-storage], [data-v5-runs], .plan-title strong')) translate(target);
      }
    }).observe(card, { childList: true, subtree: true });
  }
}
