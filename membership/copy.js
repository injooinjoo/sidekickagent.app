// Shared by standalone membership and the profile dialog. The web contract test checks each pair
// against the English and Japanese app dictionaries.
import { plans, standaloneWords, translatePlanCards, translateStandalone as translatePage } from '../shell-copy.js';
import { membershipLabels } from '../work/shell-views.js';

export const labels = {
  "스페로우": ["Sparrow","スパロー"],
  "버디": ["Birdie","バーディー"],
  "이글": ["Eagle","イーグル"],
  "알바트로스": ["Albatross","アルバトロス"],
  "추천": ["Recommended","おすすめ"],
  "기본 사용량 제공": ["Base usage included","基本使用量を提供"],
  "추가 사용량 충전": ["Add extra usage","追加使用量をチャージ"],
  "가볍게 시작하기": ["Start light","気軽に始める"],
  "업무 하나부터 맡겨 보세요.": ["Start by handing off one task.","まずは業務を1つ任せてみましょう。"],
  "더 자주 맡기기": ["Hand off more often","もっと頻繁に任せる"],
  "같은 업무도 더 넉넉하게.": ["More room for the same work.","同じ業務もよりゆとりを持って。"],
  "두 업무를 동시에": ["Two tasks at once","2つの業務を同時に"],
  "여러 일을 나란히 진행하세요.": ["Run several jobs side by side.","複数の仕事を並行して進めましょう。"],
  "더 많은 일을 함께": ["Do more together","もっと多くの仕事を一緒に"],
  "네 업무를 동시에 진행하세요.": ["Run four tasks at once.","4つの業務を同時に進めましょう。"],
  "{{base}} 대비 {{multiple}}배 사용량": ["{{multiple}}× the usage of {{base}}","{{base}}の{{multiple}}倍の使用量"],
  "동시 진행 업무 {{count}}개": ["{{count}} tasks at the same time","同時進行の業務 {{count}}件"],
  "자료함 {{storage}}": ["{{storage}} file storage","資料箱 {{storage}}"],
  "저장 공간 {{storage}}": ["{{storage}} storage","保存容量 {{storage}}"],
  "작업 컴퓨터 메모리 {{memory}}GB": ["{{memory}} GB work computer memory","作業コンピューターのメモリ {{memory}}GB"],
  "마지막 사용 후 {{hours}}시간 유지": ["Kept on {{hours}} h after last use","最終使用後 {{hours}}時間維持"],
  "동시 진행 업무 {{count}}개_one": ["{{count}} task at a time",null],
  "사용량과 동시 업무 수를 비교해 보세요.": ["Compare usage limits and how many tasks can run at once.","使用量と同時に進められる業務数を比較できます。"],
  "웹 월간 요금 · 부가세 포함": ["Monthly web prices · VAT included","ウェブの月額料金 · 税込"],
  "Free · 가입하면 매일 기본 제공": ["Free · included every day when you sign up","Free · 登録すると毎日基本分を提供"],
  "(앱에서 시작, 초대·승인 후)": [" (start in the app after an invitation or approval)","（招待・承認後にアプリで開始）"],
  "(초대·승인 뒤 한 번, 기간 만료 없음)": [" (once after invitation or approval, no expiration)","（招待・承認後に1回限り、有効期限なし）"],
  "안전한 결제 연결을 확인하고 있어요.": ["Checking the secure payment connection.","安全な決済接続を確認しています。"],
  "지금은 구독을 시작할 수 없어요.": ["Subscriptions are unavailable right now.","現在は登録できません。"],
  "구독 상태를 확인하지 못해 결제를 열지 않았어요. 잠시 뒤 이 페이지를 다시 열어 주세요.": ["We couldn’t verify your subscription, so checkout didn’t open. Reopen this page in a moment.","登録状況を確認できなかったため、決済画面を開きませんでした。しばらくしてからこのページを開き直してください。"],
  "이미 App Store에서 구독 중이에요. 한 계정의 구독은 한 곳에서만 유지돼서 웹에서는 결제할 수 없어요. 구독 관리는 App Store에서 해요.": ["You already subscribe through the App Store. Each account can subscribe in only one place. Manage your subscription in the App Store.","すでにApp Storeで登録済みです。1つのアカウントで契約できるのは1か所のみです。App Storeで登録を管理してください。"],
  "이용권으로 쓰고 있어요. 운영팀이 제공한 이용권이라 청구되는 금액이 없어요. 이용권 플랜은 운영팀이 바꿔요.": ["You’re using a pass provided by our team. You won’t be charged. Our team manages changes to your plan.","運営チームが提供した利用券をご利用中です。料金はかかりません。プランの変更は運営チームが行います。"],
  "{{plan}} · 현재 플랜": ["{{plan}} · Current plan","{{plan}} · 現在のプラン"],
  "이미 다른 곳에서 구독 중이라 웹에서는 결제할 수 없어요. 구독한 곳에서 관리해 주세요.": ["You already subscribe elsewhere. Manage your subscription where you signed up.","他のサービスで登録済みのため、ウェブでは決済できません。登録先で管理してください。"],
  "현재 구독": ["Current subscription","現在のサブスクリプション"],
  "해지하기": ["Cancel subscription","解約する"],
  "/ 월 · 부가세 포함": ["/ month · VAT included","/ 月 · 税込"],
  "여러 업무를 동시에": ["Run multiple tasks at once","複数の業務を同時に"],
  "부가세 포함 · 매월 자동 갱신 · 해지 후에도 결제한 기간까지 이용": ["VAT included · Renews monthly · Access continues through the paid period after cancellation","税込 · 毎月自動更新 · 解約後もお支払い済みの期間は利用できます"],
  "추가 사용량": ["Extra usage","追加使用量"],
  "지금은 추가 사용량을 살 수 없어요.": ["Extra usage is unavailable right now.","現在、追加使用量は購入できません。"],
  "유효기간 없음 · 플랜 사용량을 다 쓴 뒤에 써요 · 구독을 해지해도 남아요": ["No expiration · Used after your plan allowance runs out · Kept after cancellation","有効期限なし · プランの使用量を使い切った後に使用 · 解約後も残ります"],
  "추가 사용량은 유료 플랜을 구독 중일 때 살 수 있어요": ["Extra usage requires a paid plan.","追加使用量の購入には有料プランへの登録が必要です"],
  "추가 사용량은 구독하지 않아도 살 수 있어요": ["You can buy extra usage without a subscription.","登録していなくても追加使用量を購入できます"],
  "부가세 포함": ["VAT included","税込"],
  "구매하기": ["Buy","購入する"],
  "지금은 사용량 다시 채우기를 살 수 없어요.": ["Usage refills are unavailable right now.","現在、使用量の補充は購入できません。"],
  "이번 기간에 쓴 플랜 사용량을 되돌려요 · 유효기간 없음 · 해지해도 남아요": ["Restore this period’s plan usage · No expiration · Kept after cancellation","今期の使用量をリセット · 有効期限なし · 解約後も残ります"],
  "사용량 다시 채우기 (전체)": ["Full refill","使用量の補充（全量）"],
  "사용량 다시 채우기 (절반)": ["Half refill","使用量の補充（半分）"],
  "이번 기간 사용량을 0%로": ["Reset usage to 0% this period","今期の使用量を0%に"],
  "이번 기간 사용량을 50%로": ["Reset usage to 50% this period","今期の使用量を50%に"],
  "사용량이 이미 50% 이하이면 절반은 쓰이지 않아요. 자동 사용을 켜 두면 한도에 닿았을 때 절반부터 써요.": ["Half refills aren’t used at or below 50% usage. Automatic refills use a half refill first when you reach your limit.","使用量が50%以下の場合は半分の補充は使いません。自動使用をオンにすると、上限に達したときに半分の補充から使います。"],
  "결제·해지·환불 안내": ["Payments, cancellations and refunds","決済・解約・返金について"],
  "구독 상태를 확인하고 있어요.": ["Checking subscription status.","登録状況を確認しています。"],
  "무료 체험 {{days}}일": ["{{days}}-day free trial","無料体験 {{days}}日間"],
  "무료 체험 Buddy 한 달의 {{share}}%": ["Free trial · {{share}}% of a Buddy month","無料体験 · Buddyの月間使用量の{{share}}%"],
  "{{plan}} 한 달의 {{share}}%": ["{{share}}% of a {{plan}} month","{{plan}}の月間使用量の{{share}}%"],
  "지금은 테스트 모드라 이 주소에서는 결제할 수 없어요. 준비가 끝나면 바로 열려요.": ["Checkout is unavailable at this address in test mode. It will open when ready.","現在テストモードのため、このアドレスでは決済できません。準備ができ次第利用できます。"],
  "안내된 가격과 실제 결제 금액이 맞지 않아 지금은 결제를 열지 않았어요. 잠시 뒤 다시 시도해 주세요.": ["Checkout didn’t open because the listed price differs from the charge. Please try again shortly.","表示価格と決済金額が異なるため、決済画面を開きませんでした。しばらくしてから再度お試しください。"],
  "원(KRW) 기준 월 정기결제이며, 서비스 제공기간은 결제 시점부터 1개월이에요. 해지 전까지 매월 자동 갱신돼요. 한 계정의 유료 멤버십은 한 곳에서만 유효해요.": ["You are billed monthly in Korean won (KRW). Each payment covers one month from the payment date. Your membership renews automatically each month until canceled. Only one platform can hold a paid membership for your account at a time.","韓国ウォン（KRW）での月額払いです。サービスの提供期間はお支払い時点から1か月で、解約するまで毎月自動更新されます。1つのアカウントで有効な有料メンバーシップは1か所のみです。"],
  "가입하면 결제수단 없이 Free 플랜으로 시작해요. Free는 매일 오전 9시에 기본 사용량이 다시 채워지고, 남은 사용량은 쌓이지 않아요.": ["You start on Free without a payment method. Your base allowance resets daily at 9 AM. Unused amounts do not roll over.","登録すると、お支払い方法を設定せずにFreeプランから始められます。基本利用枠は毎朝9時に補充され、残りは繰り越されません。"],
  "무료 체험은 앱에서 시작해요. 초대 코드나 운영자 승인을 받은 계정만 쓸 수 있고, 처음 사용한 날부터 {{days}}일 동안 매일 0시(한국 시간)에 체험 사용량이 다시 채워지며 남은 양은 쌓이지 않아요. 체험이 끝나면 구독해야 계속 일을 맡길 수 있고, 지난 대화와 결과물은 그대로 볼 수 있어요. 웹에서는 체험을 시작할 수 없어요.": ["Start the free trial in the app. Only accounts with an invitation code or administrator approval are eligible. For {{days}} days from first use, your allowance resets daily at midnight Korean time. Unused amounts do not roll over. After the trial, subscribe to assign more work. You can still view past chats and results. You cannot start a trial on the web.","無料体験はアプリで開始します。招待コードまたは管理者の承認があるアカウントのみ利用できます。初回利用日から{{days}}日間、毎日午前0時（韓国時間）に体験の利用枠が補充され、残りは繰り越されません。体験終了後に新たな作業を依頼するには登録が必要です。過去の会話と成果物は引き続き閲覧できます。ウェブでは体験を開始できません。"],
  "무료 체험은 초대 코드나 운영자 승인을 받은 계정에 Buddy 한 달 사용량의 {{share}}%를 한 번 드려요. 기간 만료나 매일·매달 다시 채우기는 없어요. 휴대폰 번호(010) 하나에 한 번이고, 앱이나 웹에서 번호를 인증하고 받을 수 있어요.": ["Accounts with an invitation code or administrator approval get a one-time free trial worth {{share}}% of a month of Buddy. It does not expire or refill daily or monthly. It is limited to one per mobile number (010), and you can get it by verifying your number in the app or on the web.","招待コードまたは管理者の承認があるアカウントには、無料体験としてBuddyの月間利用枠の{{share}}%を1回限り付与します。有効期限はなく、毎日・毎月の補充もありません。携帯電話番号（010）1つにつき1回で、アプリまたはウェブで番号を認証して受け取れます。"],
  "저장 공간은 작업 파일과 결과물에 각각 같은 크기로 있어요. 체험이 끝나고 7일 뒤 작업 공간을 보관하고, 30일 뒤 체험 때 만든 파일을 지워요. 그 전에 구독하면 그대로 이어서 써요.": ["Work files and results each have the same amount of storage. We archive your workspace 7 days after the trial ends and delete files created during the trial after 30 days. Subscribe before then to keep working with your files.","作業ファイルと成果物にはそれぞれ同じ容量のストレージがあります。体験終了から7日後にワークスペースをアーカイブし、30日後に体験中のファイルを削除します。それまでに登録すると、そのまま作業を続けられます。"],
  "매일 오전 9시에 전날 내 업무 공간이 켜져 있던 시간과 저장한 자료만큼 사용량에서 빠져요. 내 AI 계정으로 처리한 일은 사용량에서 빠지지 않아요.": ["At 9 AM daily, we deduct usage for the time your workspace was running and the data you stored the previous day. Work handled by your own AI account does not count against your allowance.","毎朝9時に、前日のワークスペースの稼働時間と保存したデータ量に応じて利用枠が減ります。ご自身のAIアカウントで処理した作業は対象外です。"],
  "크루즈가 제공하는 AI와 업무 공간을 쓴 만큼 작업 크레딧에서 빠져요. 내 AI 계정을 연결하면 그 계정이 부담하는 AI 사용(API)은 작업 크레딧에서 빠지지 않아요. 크루즈 업무 공간(컴퓨팅)은 그때도 실제로 쓴 만큼 작업 크레딧에서 빠져요. 플랜 기본 저장 공간 안의 자료는 작업 크레딧에서 따로 빠지지 않아요.": ["Work credits cover the AI and workspace resources you use on crws. When you connect your own AI account, API usage billed to that account does not use work credits. Actual workspace computing usage still counts. Storage within your plan allowance does not cost extra work credits.","crwsが提供するAIとワークスペースの使用分だけ作業クレジットを消費します。ご自身のAIアカウントを接続すると、そのアカウントが負担するAI利用分（API）は対象外です。ワークスペースの計算資源は引き続き実際の使用分が差し引かれます。プランの基本容量内の保存データには追加の作業クレジットはかかりません。"],
  "카드 정보는 토스페이먼츠 결제창에 입력해요.": ["Enter your card details in the Toss Payments checkout window.","カード情報はToss Paymentsの決済画面で入力します。"],
  "추가 사용량은 한 번만 결제하는 상품이에요. 사는 즉시 계정에 들어와 환불되지 않고, 할 수 있는 것은 구독 해지뿐이에요.": ["Extra usage is a one-time purchase. It is added to your account immediately and is nonrefundable. Only the subscription can be canceled.","追加利用枠は買い切りです。購入後すぐにアカウントに反映され、返金はできません。解約できるのは定期購入のみです。"],
  "추가 사용량과 사용량 다시 채우기는 한 번만 결제하는 상품이에요. 추가 사용량은 사는 즉시 계정에 들어와 환불되지 않고, 할 수 있는 것은 구독 해지뿐이에요(2026년 11월 24일 이후 구매분부터). 사용량 다시 채우기는 쓰지 않았다면 결제일로부터 7일 안에 청약철회할 수 있고, 쓰기 시작하면 청약철회가 제한될 수 있어요.": ["Extra usage and usage resets are one-time purchases. For purchases from November 24, 2026, extra usage is added immediately and is nonrefundable. Only the subscription can be canceled. You can withdraw an unused reset purchase within 7 days of payment. Once you start using it, the right of withdrawal may be limited.","追加利用枠と利用枠のリセットは買い切りです。2026年11月24日以降に購入した追加利用枠はすぐに反映され、返金はできません。解約できるのは定期購入のみです。未使用のリセットは決済日から7日以内なら購入を撤回できます。使用開始後は撤回が制限される場合があります。"],
  "언제든 해지할 수 있고 다음 결제부터 청구되지 않아요. 결제한 기간이 끝날 때까지 이용할 수 있으며, 그 안에는 추가 결제 없이 다시 시작할 수 있어요.": ["Cancel anytime to stop charges from the next billing date. You keep access until the paid period ends and can resume during that period at no additional charge.","いつでも解約でき、次回から請求されません。お支払い済みの期間が終わるまで利用でき、その間は追加料金なしで再開できます。"],
  "결제일로부터 7일 안에 멤버십을 전혀 이용하지 않았다면 청약철회로 전액 환불받을 수 있어요. 이용을 시작하면 청약철회가 제한될 수 있어요. {{refund}} · {{terms}}": ["If you have not used the membership at all, you can withdraw within 7 days of payment for a full refund. Once you start using it, the right of withdrawal may be limited. {{refund}} · {{terms}}","メンバーシップを一度も利用していない場合、決済日から7日以内に購入を撤回すると全額返金されます。利用開始後は撤回が制限される場合があります。{{refund}} · {{terms}}"],
  "웹에서 구독한 멤버십은 앱에서도 그대로 쓸 수 있어요. iOS 앱은 App Store 결제로, Android 앱은 Google Play 결제로 구독하고 관리해요. 스토어에서 구독한 경우 해당 스토어에서 관리해 주세요.": ["You can use your web membership in the app. In the iOS app, subscribe and manage payments through the App Store. On Android, use Google Play. Manage store subscriptions through the store where you subscribed.","ウェブで登録したメンバーシップはアプリでも利用できます。iOSアプリではApp Store、AndroidアプリではGoogle Playで登録と管理を行います。ストアで登録した場合は、そのストアで管理してください。"],
  "요금제": ["Plans","料金プラン"],
  "내 업무에 맞는 플랜을 선택하세요": ["Choose a plan that fits your work","仕事に合ったプランを選んでください"],
  "이미 가입하셨나요?": ["Already have an account?","すでに登録済みですか？"],
  "같은 계정으로 로그인하세요.": ["Sign in with the same account.","同じアカウントでログインしてください。"],
  "해지·환불 정책": ["Cancellation and refund policy","解約・返金ポリシー"],
  "{{plan}} 선택": ["Choose {{plan}}","{{plan}}を選択"]
};

// Keep the actual catalog counters and policy links, including their destinations.
// Unknown or updated Korean notices stay intact until their translations are added.
function translateNotice(line, t) {
  const slots = {};
  const key = Array.from(line.childNodes, node => {
    if (node.nodeType === 3) return node.data;
    const slot = node.matches('[data-trial-days]') ? 'days' : node.matches('[data-trial-share]') ? 'share'
      : node.matches('a[href="/support/#web-membership-refund"]') ? 'refund' : node.matches('a[href="/terms/"]') ? 'terms' : null;
    if (!slot) return node.textContent;
    slots[slot] = node;
    return '{{' + slot + '}}';
  }).join('');
  // The shared trial translation still uses the previous plan name.
  const translated = line.hasAttribute('data-needs-trial')
    ? t(key.replace('Birdie', 'Buddy')).replace('Buddy', 'Birdie') : t(key);
  if (translated === key) return;
  for (const link of line.querySelectorAll('a')) link.textContent = t(link.textContent);
  const parts = translated.split(/{{(\w+)}}/);
  line.replaceChildren(...parts.map((part, i) => i % 2 ? slots[part] : part));
}

export function translateStandalone(doc, path, lang) {
  translatePage(doc, path, lang);
  const words = { ...standaloneWords[lang] };
  for (const [key, pair] of Object.entries(labels)) words[key] = pair[lang === 'ja' ? 1 : 0];
  const t = text => Object.hasOwn(words, text) ? words[text] : text;
  doc.title = t('요금제') + ' · crws';
  membershipLabels(doc, t);
  translatePlanCards(doc, words);
  for (const notice of doc.querySelectorAll('.billing-details p')) translateNotice(notice, t);
  for (const link of doc.querySelectorAll('a[href="/membership/"], #open-signin')) link.textContent = t(link.textContent);
  const account = doc.getElementById('account-line');
  account.firstChild.data = t('이미 가입하셨나요?') + ' ';
  account.querySelector('span').textContent = t('같은 계정으로 로그인하세요.');

  // The payment controller redraws these after the public catalog and checkout
  // configuration arrive. Only replace the known signed-out labels.
  function update(node) {
    if (node.id === 'page-title' && Object.hasOwn(plans, node.dataset.grantPlan)) {
      const title = t('{{plan}} · 현재 플랜').replace('{{plan}}', t(plans[node.dataset.grantPlan]));
      if (node.textContent !== title) node.textContent = title;
      return;
    }
    const name = plans[node.dataset.buy];
    if (name && node.textContent === name + ' 선택') node.textContent = t('{{plan}} 선택').replace('{{plan}}', t(name));
    if (node.id === 'page-title' && node.textContent === '내 업무에 맞는 플랜을 선택하세요') node.textContent = t(node.textContent);
  }
  const observer = new MutationObserver(records => records.forEach(({ target }) => update(target)));
  for (const node of doc.querySelectorAll('#page-title, [data-buy]')) {
    update(node);
    observer.observe(node, { childList: true });
  }
}
