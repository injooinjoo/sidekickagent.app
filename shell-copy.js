// Fixed controls only. Service names, form values, usage amounts and payment quotes
// must never be looked up as dictionary keys.
export const controls = {
  '/account/': {
    '#page-title': '내 계정', '#gate-heading': '로그인이 필요해요', '#gate-signin': '로그인',
    '#existing-work-heading': '대화', '#membership-heading': '멤버십', '#credits-heading': '이번 기간 사용량',
    '#usage-heading': '사용량', '#invites-heading': '친구 초대', '#ai-heading': 'AI 연결',
    '#profile-heading': '계정', '#signout-button': '로그아웃',
  },
  '/membership/': {
    '#tickets-heading': '사용량 다시 채우기',
    '#resume-button': '다시 시작하기',
  },
  '/connections/': {
    '#page-title': '서비스 연결', '#catalog-heading': '서비스 연결', '#project-panel h2': '프로젝트',
    'label[for=workspace-select]': '프로젝트 선택', 'label[for=service-search]': '연결 검색',
    '#open-signin': '로그인', '#retry-handoff': '다시 시도', '#refresh-services': '다시 확인',
    '#recheck-projects': '다시 확인', '.services-browser-signin:is(h2)': '로그인이 필요해요',
  },
  '/ai/': {
    '#page-title': 'AI 연결', '#signin-heading': '로그인', '#account-connected-title': '연결됨',
    '#connect-aside-heading': '연결하기',
  },
};

export function translateControls(doc, path, lang, words) {
  if (!words || lang === 'ko') return;
  doc.documentElement.lang = lang;
  for (const [selector, key] of Object.entries(controls[path] || {})) {
    const node = doc.querySelector(selector);
    if (node && !node.childElementCount) node.textContent = words[key];
  }
  const search = doc.getElementById('service-search');
  if (search) search.placeholder = words['연결 검색'];
}

// Standalone pages have no Next runtime. The web tests verify this subset against both app dictionaries.
export const standaloneWords = {
  "en": {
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
    "연결하기": "Connect"
  },
  "ja": {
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
    "연결하기": "連携する"
  }
};
