// Public examples only. No account data, model calls, posting or simulated tool execution.
(async function () {
  'use strict';
  const D = window.SidekickDemo;
  const [data] = await Promise.all([crwsHome.stories, crwsHome.ready]);
  if (!D || !data?.diner?.ko) return; // Keep generated /use/ links and the offline demo.
  const lang = document.documentElement.lang;
  const column = ['ko','en','ja'].indexOf(lang);
  const tr = text => {
    if (typeof text === 'number') return text.toLocaleString(lang);
    const parts = text.split('/');
    return parts.length === 3 ? parts[column] : text;
  };
  const $ = selector => document.querySelector(selector);
  const { el } = D;
  function button(text, fn) {
    const node = el('button','goal-chip',text);
    node.type = 'button';
    node.addEventListener('click', fn);
    return node;
  }
  function title(node, text) {
    node.textContent = tr(text);
    node.removeAttribute('aria-label');
  }
  const base = '/assets/landing-app/';
  const day = $('#day'), picker = $('#goals'), stage = $('.day-story');
  const live = $('#day-live'), form = $('#goal-form'), input = $('#goal-text');
  const examples = Object.keys(data).filter(id => data[id][lang]);
  const featured = ['diner','shop','real-estate','tax','youtube'];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const names = ['자료 확인/Inputs/資料確認','분석/Findings/分析','제작/Draft/制作','검토/Review/確認','후속/Follow-up/次回'].map(tr);
  const owners = ['팀장/Team lead/チーム長','분석 담당/Analyst/分析担当','기획 담당/Planner/企画担当','내 확인 필요/Your review/要確認','팀장/Team lead/チーム長'].map(tr);
  const fields = ['inputs','finding','plan','review','next'];
  const disclosure = tr('업무 시연 · 가상 자료/Korean examples · fictional data/韓国の業務例・架空データ');
  const order = $('.order-example');
  const film = $('#film');
  // Reuse the order film and its accessible transcript only on demand.
  order.append(film);
  $('#band-morning').after(order);
  order.addEventListener('toggle', () => {
    if (!order.open) order.querySelectorAll('video').forEach(v => v.pause());
  });
  function revealFilm() {
    order.open = true;
    film.scrollIntoView({block:'start'});
  }
  addEventListener('hashchange', () => { if (location.hash === '#film') revealFilm(); });
  title($('#moments-h'), '어떤 일을 하고 계세요?/What are you working on?/どんなお仕事ですか？');
  $('#moments .section-p').textContent = tr('업종을 골라 보세요. 어떤 자료가 필요한지, 크루즈가 무엇을 만들고 어디서 내 확인이 필요한지 보여 드려요./Pick a business to see what to share, what you’ll get back and what you need to check./業種を選んで、必要な資料、受け取る成果物、ご自身で確認する点をご覧ください。');
  const original = $('.day-goals');
  const tray = el('div','case-picker');
  const more = el('select');
  more.setAttribute('aria-label',tr('더 많은 사례/More examples/他の事例'));
  more.add(new Option(tr('더보기/More/もっと見る'),''));
  for (const id of featured) {
    const pick = button(data[id][lang].label, () => select(id,0,true));
    pick.dataset.goal = id;
    pick.dataset.source = 'day_picker';
    tray.append(pick);
  }
  for (const id of examples.filter(key => !featured.includes(key))) {
    more.add(new Option(data[id][lang].label,id));
  }
  more.addEventListener('change', () => {
    if (!more.value) { more.value = featured.includes(id) ? '' : id; return; }
    select(more.value,0,true);
    D.trackGoal(more.value,'day_picker');
  });
  tray.append(more);
  original.replaceWith(tray);
  picker.setAttribute('aria-label',more.getAttribute('aria-label'));
  $('#moments .wrap-wide').append(picker);
  day.classList.add('case-ready');
  const head = $('#day .sec-head');
  const prompt = $('#day-h');
  const caption = head.querySelector('p');
  stage.className = 'case-stage';
  const controls = el('nav','case-controls');
  controls.setAttribute('aria-label',tr('업무 단계/Workflow steps/業務の段階'));
  const panel = el('article','case-panel');
  const details = el('dialog','case-detail');
  const close = button(tr('닫기/Close/閉じる'), () => { clearMedia(gallery); details.close(); });
  const gallery = el('div','case-gallery');
  details.append(close,gallery);
  details.addEventListener('close', () => { if (!details.open) clearMedia(gallery); });
  const visibleClip = new IntersectionObserver(entries => {
    for (const entry of entries) if (!entry.isIntersecting) entry.target.pause();
  },{root:gallery});
  const actions = el('div','case-actions');
  stage.replaceChildren(controls,panel,actions,live,details);
  stage.hidden = false;
  const path = () => new URLSearchParams(location.search);
  let id, index, timer, playing = false;
  const story = () => data[id];
  const copy = () => story()[lang];
  const steps = () => copy().review ? fields : fields.filter(k => k !== 'review');
  function clearMedia(root) {
    for (const v of root.querySelectorAll('video')) {
      visibleClip.unobserve(v);
      v.pause(); v.removeAttribute('src'); v.load();
    }
    root.replaceChildren();
  }
  function pause() {
    clearTimeout(timer);
    playing = false;
    play.textContent = tr('재생/Play/再生');
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (index === steps().length-1) { pause(); return; }
      index++;
      render();
      address(false);
      schedule();
    }, 7000);
  }
  const play = button('', () => {
    if (playing) return pause();
    if (index === steps().length-1) { index = 0; render(); address(false); }
    playing = true;
    play.textContent = tr('일시 정지/Pause/一時停止');
    schedule();
  });
  function move(n) {
    pause();
    index = n;
    render();
    address(false);
  }
  const prev = button('←', () => move(index-1));
  const next = button('→', () => move((index+1)%steps().length));
  prev.setAttribute('aria-label',tr('이전 단계/Previous step/前へ'));
  next.setAttribute('aria-label',tr('다음 단계/Next step/次へ'));
  const tabs = fields.map((field,i) => button(names[i], () => move(steps().indexOf(field))));
  controls.append(prev,...tabs,next,play);
  function address(push) {
    const url = new URL(location.href);
    url.searchParams.set('goal',id);
    url.searchParams.set('step',index+1);
    history[push?'pushState':'replaceState'](null,'',url);
  }
  function select(goal, step, manual) {
    pause();
    if (details.open) { clearMedia(gallery); details.close(); }
    order.open = false;
    if (manual && location.hash==='#film') history.replaceState(null,'',location.pathname+location.search+'#moments');
    id = examples.includes(goal) ? goal : goal === 'store-cs' ? 'shop' : 'diner';
    index = Number.isInteger(step) && step >= 0 && step < steps().length ? step : 0;
    for (const b of tray.querySelectorAll('button')) b.setAttribute('aria-pressed',String(b.dataset.goal===id));
    more.value = featured.includes(id) ? '' : id;
    prompt.textContent = '“'+copy().request+'”';
    prompt.removeAttribute('aria-label');
    caption.textContent = copy().label + ' · ' + disclosure;
    use.dataset.goal = id;
    render();
    if (manual) address(true);
    if (goal === 'store-cs' || location.hash === '#film') order.open = true;
  }
  function addressSelection() { select(path().get('goal'),Number(path().get('step'))-1,false); }
  function table([heading,left,right,...rows]) {
    const grid = el('table','case-table');
    grid.append(el('caption','',tr(heading)));
    const headers = grid.createTHead().insertRow();
    for (const word of [heading,left,right]) headers.append(el('th','',tr(word)));
    const body = grid.createTBody();
    const maxima = [1,2].map(c=>Math.max(...rows.map(row=>row[c]).filter(Number.isFinite)));
    if (right !== '%' && left !== 'KRW' && left !== 'm²' && left !== 'g × 72') maxima.fill(Math.max(...maxima));
    for (const [label,...values] of rows) {
      const row = body.insertRow();
      row.append(el('th','',tr(label)));
      for (const [c,value] of values.entries()) {
        const max = maxima[c];
        const cell = row.insertCell();
        cell.textContent = tr(value);
        if (max>0 && Number.isFinite(value) && value>0) {
          const bar = el('span','sample-bar');
          bar.style.width = (value/max*100)+'%';
          cell.append(bar);
        }
      }
    }
    return grid;
  }
  function image(text,variant='') {
    const frame = el('figure','case-photo '+variant);
    const img = el('img');
    img.loading = 'lazy';
    img.src = base+story().photo+'.webp';
    img.alt = tr(story().creative[0]);
    img.addEventListener('error', () => frame.classList.add('unavailable'));
    frame.append(img);
    if (text) {
      const caption = el('figcaption','',tr(text));
      if (text === story().creative[0]) caption.append(el('small','',tr(story().creative[1])));
      frame.append(caption);
    }
    return frame;
  }
  function showcase(section) {
    pause();
    clearMedia(gallery);
    const name = el('h2','',copy().label);
    details.setAttribute('aria-label',name.textContent);
    gallery.append(name,el('small','',disclosure),el('p','',copy().request));
    const { creative, tables, clips, thumbs, formats } = story();
    let target;
    for (const field of steps()) {
      const label = el('h3','',names[fields.indexOf(field)]);
      if (section === field) target = label;
      gallery.append(label,el('p','',copy()[field]));
      for (const [n,rows] of (tables || []).entries()) {
        const phase = Object.keys(story().chart || {}).find(k => story().chart[k] === n) || story().tablePhases?.[n] || 'finding';
        if (phase === field) gallery.append(table(rows));
      }
      if (field==='plan' && creative) {
        const group=el('div','case-comparison');
        group.append(image(null),image(creative[0],'edited'));
        gallery.append(el('h3','',tr('원본과 시안/Original and draft/元画像と案')),group);
        for (const line of creative.slice(2)) gallery.append(el('p','',tr(line)));
        for(const format of formats||[]) {
          gallery.append(el('h3','',tr(format.label)));
          if (format.shape === 'banner') gallery.append(el('p','case-banner',tr(creative[format.line])));
          else gallery.append(image(creative[0],format.shape));
        }
        for(const line of thumbs||[]) gallery.append(image(line,'wide'));
        for(const clip of clips||[]) {
          const v = el('video',data[id].wideClips?.includes(clip) ? 'wide' : '');
          v.controls = v.playsInline = v.muted = true;
          v.preload = 'none';
          v.poster = base+story().photo+'.webp';
          v.src = base+'case-'+clip+'.mp4';
          const desc = tr('영상 예시 · 한국어 · 무음/Video sample · Korean · silent/映像例・韓国語・無音')+' · '+tr(creative[0]);
          v.setAttribute('aria-label',desc);
          v.addEventListener('play',()=>gallery.querySelectorAll('video').forEach(other=>{ if(other!==v)other.pause(); }));
          v.addEventListener('error',()=>{ visibleClip.unobserve(v); if(v.isConnected)v.replaceWith(el('p','',tr('영상 로드 실패/Video unavailable/動画を読み込めません'))); });
          const caption = el('small','',desc);
          if (section === 'video' && !target) target = caption;
          gallery.append(caption,v);
          visibleClip.observe(v);
        }
      }
    }
    if (story().followUp) {
      const nextPlan=el('h3','',plan.textContent);
      gallery.append(nextPlan,el('p','',tr(story().followUp)));
      if(section==='follow') target=nextPlan;
    }
    details.showModal();
    gallery.scrollTop = target ? Math.max(0,target.offsetTop - 12) : 0;
  }
  const inspect = button(tr('결과물 펼쳐 보기/Explore results/成果物を見る'),()=>showcase());
  const watch = button(tr('영상 보기/Watch sample/映像を見る'),()=>showcase('video'));
  const report = button(tr('성과표 보기/See results/実績を見る'),()=>showcase('next'));
  const plan = button(tr('다음 주 계획 보기/Next week’s plan/来週の計画'),()=>showcase('follow'));
  for (const action of [inspect,watch,report,plan]) action.setAttribute('aria-haspopup','dialog');
  const use = button(tr('이 요청으로 시작/Use this request/この依頼で開始'), () => {
    pause();
    if (!input.value || input.value === input.dataset.example) {
      input.value = input.dataset.example = copy().draft || copy().request;
    }
    input.focus({preventScroll:true});
    form.scrollIntoView({block:'center',behavior:'instant'});
  });
  use.dataset.source = 'landing_day';
  const filmButton = button(crwsHome.t('주문 정리 영상 보기'), () => { pause(); revealFilm(); });
  actions.append(inspect,watch,report,plan,use,filmButton);
  function render() {
    const field = steps()[index], i=fields.indexOf(field);
    const summary = field==='inputs' && copy().answer;
    const message = summary || copy()[field];
    tabs.forEach((tab,n)=>{
      const tabLabel = story().tabs?.[n] || (n===0 && copy().answer && '제안/Proposal/提案');
      tab.textContent = tabLabel ? tr(tabLabel) : names[n];
      tab.hidden = !steps().includes(fields[n]);
      tab.setAttribute('aria-current',n===i?'step':'false');
    });
    prev.disabled = !index;
    next.textContent = index===steps().length-1?'↻':'→';
    next.setAttribute('aria-label',index===steps().length-1?tr('다시 보기/Replay/もう一度'):tr('다음 단계/Next step/次へ'));
    filmButton.hidden = !story().orders;
    watch.hidden = !story().clips || (field!=='plan' && !summary);
    report.hidden = !story().followUp || field!=='next';
    plan.hidden = report.hidden;
    const note = el('div','case-note');
    const who = el('p','day-kicker', [tr(story().when?.[i] || ''),owners[i]].filter(Boolean).join(' · '));
    const headingText = story().headings?.[field];
    note.append(who,el('h3','',headingText ? tr(headingText) : names[i]),el('p','',message));
    const visual = el('div','sample-work is-active');
    const { tables, creative, photo, hero, companion }=story();
    const heading = el('div','thread-head');
    if (hero && hero[2] !== photo) {
      const logo=el('img','avatar');
      logo.src=base+hero[2]+'.webp'; logo.alt='';
      heading.append(logo);
      const partner=crwsHome.partner(companion);
      if(partner) heading.append(partner);
    }
    const postTitle = field==='plan' && story().post !== undefined && tr('당근 게시글 초안/Karrot draft/Karrot投稿案');
    heading.append(el('b','',postTitle || copy().label),el('span','badge',tr('업무 예시/Example/業務例')));
    visual.append(heading);
    const rows = tables?.[story().chart?.[field] ?? (field==='finding'?0:-1)];
    if(rows) visual.append(table(rows));
    else if (field==='plan' && story().excerpt !== undefined) {
      visual.append(el('strong','',tr(creative[0])),el('p','',tr(creative[story().excerpt])));
    } else if(photo && field!=='review') {
      visual.append(image(creative[0],'edited'));
      if (field==='plan' && story().post !== undefined) visual.append(el('p','',tr(creative[story().post])));
    } else {
      const preview = field === 'next' ? 'plan' : steps()[index+1];
      const label = field === 'review' ? tr('검토 대기 · 미실행/Pending · not executed/確認待ち・未実行') : names[fields.indexOf(preview)];
      visual.append(el('strong','',label),el('p','',field === 'review' ? tr(creative[0]) : copy()[preview]));
    }
    if (field === 'review' && rows) note.append(el('small','',tr('검토 대기 · 미실행/Pending · not executed/確認待ち・未実行')));
    if (field==='review' && story().footnote) visual.append(el('p','',tr(story().footnote)));
    panel.replaceChildren(note,visual);
    live.textContent = tabs[i].textContent+' · '+message;
    if(!reduced.matches) visual.animate?.([{opacity:.45,transform:'translateY(12px)'},{opacity:1,transform:'none'}],{duration:400,easing:'cubic-bezier(.22,1,.36,1)'});
  }
  const firstSteps = $('#faq a[href="/use/"]')?.parentElement;
  if (firstSteps?.firstChild?.nodeType === Node.TEXT_NODE) firstSteps.firstChild.textContent = tr('여기서 쓴 초안은 로그인 후 업무 공간을 열면 팀장 입력란에 표시돼요. 내용을 확인하고 직접 전송하세요. /Open your workspace after signing in. Check the draft in the team lead composer, then send it yourself. /ログイン後、ワークスペースでチーム長宛の下書きを確認し、ご自身で送信してください。');
  title($('#start-h'),'목록에 없는 일도 말씀해 주세요./What would you like to get done?/ほかの仕事もお聞かせください。');
  form.hidden = false;
  form.querySelector('label').textContent = tr('맡기고 싶은 일/Your request/依頼内容');
  input.placeholder = tr('이번 달에 빠진 거래처 자료를 찾아줘./Check which client documents are missing this month./今月足りない取引先の資料を調べて。');
  $('#goal-help').textContent = tr('개인정보는 빼고 적어 주세요. 로그인 후 팀장에게 보낼 초안을 확인하고 직접 전송하세요./Leave out private details. Review and send the draft yourself after signing in./個人情報を除いて入力。ログイン後に下書きを確認し、ご自身で送信してください。');
  form.dataset.unavailable = tr('저장할 수 없어요. 복사한 뒤 대화에 붙여 넣어 주세요./Storage unavailable. Copy your request into chat./保存できません。コピーして貼り付けてください。');
  form.querySelector('button').textContent = tr('초안으로 이어가기/Continue with draft/下書きを引き継ぐ');
  $('#hero').addEventListener('briefselected', ({detail}) => select(detail.id, detail.preview ? fields.indexOf('plan') : 0, true));
  addEventListener('popstate',addressSelection);
  function stop() {
    pause();
    gallery.querySelectorAll('video').forEach(v=>v.pause());
  }
  document.addEventListener('visibilitychange',()=>{ if(document.hidden) stop(); });
  addEventListener('pagehide',stop);
  reduced.addEventListener('change',stop);
  new IntersectionObserver(([entry])=>{if(!entry.isIntersecting) stop();}).observe(stage);
  addressSelection();
  if (location.hash === '#film') revealFilm();
})();
