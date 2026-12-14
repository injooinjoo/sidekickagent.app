/* The input is classified locally. Never send its text to a URL, storage or analytics. */
(function () {
  'use strict';
  var form = document.querySelector('.start-form'); if (!form) return;
  var field = document.getElementById('start-goal'), hint = document.getElementById('start-recommendation');
  var goals = [
    ['youtube','유튜브 시작하기',['유튜브','영상','채널','대본']],
    ['blog','블로그 시작하기',['블로그','네이버','워드프레스','글쓰기','글']],
    ['instagram','인스타 콘텐츠 만들기',['인스타','릴스','콘텐츠']],
    ['store-cs','스토어 문의 정리하기',['스토어','문의','고객','상담']],
    ['briefing','아침 브리핑 받기',['아침','브리핑','뉴스']],
    ['price-watch','가격 변동 지켜보기',['가격','시세']],
    ['real-estate','임장 자료 정리하기',['임장','부동산','아파트']],
    ['tax','경비 정리하기',['경비','세금','영수증']]
  ];
  function match() {
    var text = field.value.toLocaleLowerCase(), best = null, score = 0;
    goals.forEach(function (goal) { goal[2].forEach(function (word) { if (text.includes(word) && word.length > score) { score = word.length; best = goal; } }); });
    return best;
  }
  field.addEventListener('input',function () { var goal = match(); hint.textContent = goal ? '추천: ' + goal[1] : '아래에서 고르거나, 예시를 먼저 눌러보세요.'; });
  form.addEventListener('submit',function (event) {
    event.preventDefault(); var goal = match(), slug = goal ? goal[0] : 'unmatched';
    try { if (window.SidekickWebAnalytics) window.SidekickWebAnalytics.track('use_case_selected',{task_type:slug,source:'landing_closing'}); } catch (_) {}
    location.assign(goal ? '/use/' + goal[0] + '/' : '/demo/');
  });
})();

/* Keep the contact only in the two inputs. The existing sheet owns validation,
   human verification, code delivery, social login and the session. */
(function () {
  'use strict';
  const form = document.getElementById('entry-login');
  if (!form) return;
  const auth = window.SidekickAuth;
  const field = document.getElementById('entry-value');
  const work = document.getElementById('entry-work');
  const notice = document.getElementById('availability-toast');
  const apps = document.getElementById('show-apps');
  const hero = form.closest('section');
  document.addEventListener('DOMContentLoaded', () => {
    const panel = document.querySelector('.sidekick-consent');
    if (panel) {
      hero.after(panel);
    }
  }, { once: true });
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = window.matchMedia('(max-width: 700px)');
  const track = document.querySelector('.preview-track');
  const preview = track.querySelector('video');
  const toggle = track.querySelector('button');
  let visible = false;
  let paused = false;
  function updatePreview() {
    if (!visible || document.hidden || reduced.matches || paused) {
      preview.pause();
      return;
    }
    const src = narrow.matches ? '/assets/landing-app/office-m.mp4' : '/assets/landing-app/office.mp4';
    if (preview.getAttribute('src') !== src) {
      track.classList.remove('playing');
      preview.src = src;
    }
    preview.muted = true;
    preview.play().catch(() => {
      if (preview.paused && !paused) track.classList.remove('playing');
    });
  }
  preview.addEventListener('playing', () => {
    track.classList.add('playing');
    toggle.hidden = false;
  });
  preview.addEventListener('error', () => {
    track.classList.remove('playing');
    toggle.hidden = true;
  });
  toggle.addEventListener('click', () => {
    paused = !paused;
    toggle.textContent = paused ? '▶' : 'Ⅱ';
    toggle.setAttribute('aria-label', paused ? '미리보기 재생' : '미리보기 일시 정지');
    updatePreview();
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= .25;
      updatePreview();
    }, { threshold: .25 }).observe(track);
  }
  document.addEventListener('visibilitychange', updatePreview);
  // Measure the unscaled box so reversing direction follows the same curve.
  function updateScroll() {
    const top = track.getBoundingClientRect().bottom - track.offsetHeight;
    const past = window.scrollY >= hero.offsetHeight - 60;
    const progress = Math.min(1, Math.max(0, (innerHeight - top) / (innerHeight * .65)));
    const pinned = window.scrollY >= notice.offsetHeight;
    document.body.classList.toggle('past-entry', past);
    // Pin the navigation as the mobile app notice leaves the viewport.
    document.body.classList.toggle('entry-pinned', pinned);
    document.body.classList.toggle('entry-scrolled', window.scrollY > 120);
    track.style.transform = reduced.matches || narrow.matches ? '' : 'scale(' + (.9 + .1 * progress) + ')';
  }
  for (const query of [reduced, narrow]) query.addEventListener('change', () => {
    updateScroll();
    updatePreview();
  });
  window.addEventListener('scroll', updateScroll, { passive: true });
  window.addEventListener('resize', updateScroll);
  window.addEventListener('pageshow', updateScroll);
  updateScroll();
  const reflect = () => {
    apps.setAttribute('aria-expanded', String(!notice.hidden));
    updateScroll();
  };
  new MutationObserver(reflect).observe(notice, { attributes: true, attributeFilter: ['hidden'] });
  apps.addEventListener('click', () => { notice.hidden = !notice.hidden; });
  const line = document.getElementById('entry-line');
  const icon = document.getElementById('entry-icon');
  const examples = [['내 일을', '도와주는 AI 팀', '02-plan'], ['일정을', '정리하는 AI 팀', '09-remind'],
    ['영상을', '기획하는 AI 팀', '03-record'], ['자료를', '찾는 AI 팀', '08-explore']];
  let current = 0;
  const roll = line.parentElement;
  async function rotate() {
    if (document.hidden || reduced.matches || document.activeElement === field || document.body.classList.contains('past-entry')) return;
    if (roll.animate) {
      const exit = roll.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-.32em)' }],
        { duration: 160, easing: 'ease-in', fill: 'forwards' });
      await exit.finished;
      exit.cancel();
      if (document.hidden || reduced.matches || document.activeElement === field) return;
    }
    current = (current + 1) % examples.length;
    const [subject, title, image] = examples[current];
    const first = document.createElement('span');
    first.textContent = subject;
    line.replaceChildren(first, ' ' + title);
    icon.src = '/assets/product-story/' + image + '.jpg';
    roll.animate?.([{ opacity: 0, transform: 'translateY(.32em)' }, { opacity: 1, transform: 'none' }],
      { duration: 240, easing: 'ease-out' });
  }
  let timer;
  window.addEventListener('pageshow', () => { timer = setInterval(rotate, 3000); });
  window.addEventListener('pagehide', () => { field.value = ''; clearInterval(timer); });
  if (!auth) return;
  function sync() {
    form.hidden = Boolean(auth.token());
    work.hidden = !form.hidden;
    if (form.hidden) field.value = '';
  }
  // The header opens account management in place. Only the central entry continues to work.
  let enterWork = false;
  document.getElementById('account-pill').addEventListener('click', () => { enterWork = false; });
  function openEntry() {
    enterWork = true;
    auth.open();
  }
  auth.init({ onSignedIn: (_, info) => {
    sync();
    if (enterWork && !info?.otherTab) location.assign('/work/');
  }, onSignedOut: sync }).then(sync);
  document.getElementById('entry-options').addEventListener('click', () => {
    openEntry();
    document.getElementById('otp-toggle').click();
  });
  field.addEventListener('input', () => field.setCustomValidity(''));
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (auth.token()) { location.assign('/work/'); return; }
    const value = field.value.trim();
    if (!value) { openEntry(); return; }
    const phone = /^(?:010|\+8210)\d{8}$/.test(value.replace(/[ -]/g, ''));
    if (!phone && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      field.setCustomValidity('010으로 시작하는 휴대폰 번호 또는 이메일 주소를 입력해 주세요.');
      field.reportValidity();
      return;
    }
    openEntry();
    document.getElementById(phone ? 'handoff-phone' : 'handoff-email').click();
    const contact = document.getElementById('email');
    contact.value = phone ? value.replace(/\D/g, '').slice(-8) : value;
    contact.dispatchEvent(new Event('input', { bubbles: true }));
    field.value = '';
    contact.focus();
  });
})();
