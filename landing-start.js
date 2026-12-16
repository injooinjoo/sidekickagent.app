// Only the fixed public page and sample cards use this projection. Credentials,
// account details, form values and the authentication sheet belong to auth.js.
globalThis.crwsHome = (() => {
  const home = {
    stories: fetch('/day.json').then(r => r.ok ? r.json() : null).catch(() => null),
    t: (key, args) => key.replace(/{{(\w+)}}/g, (_, name) => args[name]),
    translate: () => {},
    partner(key) {
      const mark = key && document.getElementById('brand-' + key)?.content.firstElementChild.cloneNode(true);
      if (mark?.alt) mark.alt = home.t(mark.alt);
      return mark;
    },
  };
  let lang;
  try { lang = localStorage.getItem('crws.language'); } catch {}
  if (!['ko', 'en', 'ja'].includes(lang)) {
    const preferences = navigator.languages?.length ? navigator.languages : [navigator.language || 'ko'];
    lang = preferences.some(tag => /^ko\b|[-_]KR\b/i.test(tag)) ? 'ko' : preferences[0].split('-')[0];
  }
  if (lang !== 'en' && lang !== 'ja') return home;
  home.ready = import('./landing-copy.js').then(({ labels }) => {
    const index = lang === 'en' ? 0 : 1;
    const format = home.t;
    const t = home.t = (key, args) => format(Object.hasOwn(labels, key) ? labels[key][index] : key, args);
    const translate = home.translate = root => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const key = node.data.trim();
        if (!Object.hasOwn(labels, key) || node.parentElement.closest('address, .sidekick-consent, .account-menu-who')) continue;
        node.data = node.data.replace(key, () => t(key));
      }
      for (const el of root.querySelectorAll('[aria-label], [alt], [placeholder], [title]')) {
        for (const attr of ['aria-label', 'alt', 'placeholder', 'title']) {
          const value = el.getAttribute(attr);
          if (value && Object.hasOwn(labels, value)) el.setAttribute(attr, t(value));
        }
      }
    };
    document.documentElement.lang = lang;
    document.title = t(document.title);
    translate(document.querySelector('main.home'));
    translate(document.querySelector('.site-header'));
    // The original interactive sample can still be used if day.json is unavailable.
    const demo = document.querySelector('.day-overview');
    new MutationObserver(() => {
      if (!demo.hidden) translate(demo);
    }).observe(demo, { childList: true, subtree: true });
    // Keep the fallback independent of the sales name until the catalog answers.
    const fallback = document.querySelector('[href="/membership/?plan=birdie"] .plan-row-name small');
    if (fallback) fallback.textContent = t('멤버십에서 확인');
    // The signed-in header is rebuilt during session changes and when opened.
    const slot = document.querySelector('.account-slot');
    new MutationObserver(() => {
      for (const el of slot.querySelectorAll('#account-pill, .account-menu-item')) translate(el);
    }).observe(slot, { childList: true, subtree: true });
    for (const price of document.querySelectorAll('.plan-row-price b:empty')) price.dataset.fallback = t('멤버십에서 확인');
  }).catch(() => { /* Static Korean remains usable when the language file is unavailable. */ });
  return home;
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
  const film = document.querySelector('[data-film]');
  film.addEventListener('error', () => {
    const frame = film.closest('.film-frame');
    frame.classList.remove('is-playing');
    frame.querySelector('.film-play').hidden = false;
  }, true);
  const preview = track.querySelector('video');
  const toggle = track.querySelector('button');
  let visible = false;
  let paused = false;
  function updatePreview() {
    if (!visible || document.hidden || reduced.matches || paused) {
      preview.pause();
      return;
    }
    const src = narrow.matches ? '/assets/landing-app/orders-m.mp4' : '/assets/landing-app/orders.mp4';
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
    toggle.setAttribute('aria-label', crwsHome.t(paused ? '미리보기 재생' : '미리보기 일시 정지'));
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
  const controls = hero.querySelector('.roll-controls');
  const pause = document.getElementById('roll-pause');
  const next = document.getElementById('roll-next');
  let examples = [], current = 0, stopped = false, moving = false;
  const roll = line.parentElement;
  const more = hero.querySelector('.entry-more');
  function showPreview(item) {
    const locale = document.documentElement.lang;
    const text = item[locale]?.preview;
    const lead = hero.querySelector('.lead');
    if (lead && item.heroLead) {
      lead.textContent = item.heroLead.split('/')[['ko','en','ja'].indexOf(locale)];
      lead.removeAttribute('aria-label');
    }
    if (text && more.firstChild.nodeType === Node.TEXT_NODE) more.firstChild.textContent = text + ' ';
  }
  const idle = () => document.hidden || reduced.matches || stopped ||
    document.activeElement === field || document.activeElement === more || more.matches(':hover') || document.body.classList.contains('past-entry');

  function setStopped(value) {
    stopped = value;
    pause.textContent = stopped ? '▶' : 'Ⅱ';
    pause.setAttribute('aria-label', crwsHome.t(stopped ? '업무 전환 재생' : '업무 전환 일시 정지'));
  }
  async function rotate(manual = false) {
    if (!examples.length || moving || (!manual && idle())) return;
    moving = true;
    try {
      if (!reduced.matches && roll.animate) {
        const exit = roll.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-.32em)' }],
          { duration: 160, easing: 'ease-in', fill: 'forwards' });
        await exit.finished;
        exit.cancel();
        if (!manual && idle()) return;
      }
      current = (current + 1) % examples.length;
      const [id, item] = examples[current];
      showPreview(item);
      const { hero: [, , image], companion } = item;
      const [subject, title] = item[document.documentElement.lang]?.hero || item.hero;
      const first = line.firstElementChild;
      const partner = crwsHome.partner(companion);
      icon.nextElementSibling?.remove();
      if (partner) icon.after(partner);
      const name = partner?.alt || partner?.getAttribute('aria-label');
      // Keep the long Smart Store name on one line at 320px.
      first.textContent = crwsHome.t(subject) + (name && companion !== 'coupang' ? ' · ' + name : '');
      line.replaceChildren(first, ' ' + crwsHome.t(title));
      icon.src = '/assets/landing-app/' + image + '.webp';
      document.getElementById('hero-h').setAttribute('aria-label', crwsHome.t('크루즈') + ', ' + line.textContent + (companion === 'coupang' ? ', ' + name : ''));
      if (manual) {
        hero.dispatchEvent(new CustomEvent('briefselected', { detail: { id } }));
      }
      if (!reduced.matches) roll.animate?.([{ opacity: 0, transform: 'translateY(.32em)' }, { opacity: 1, transform: 'none' }],
        { duration: 240, easing: 'ease-out' });
    } finally { moving = false; }
  }
  Promise.all([crwsHome.stories, crwsHome.ready]).then(([stories]) => {
    examples = Object.entries(stories || {}).filter(([, item]) => item.hero);
    if (examples.length < 2) return;
    const local = examples[0][1][document.documentElement.lang]?.hero;
    if (local) {
      line.replaceChildren(Object.assign(document.createElement('span'), { textContent: local[0] }), ' ' + local[1]);
      document.getElementById('hero-h').setAttribute('aria-label', crwsHome.t('크루즈') + ', ' + line.textContent);
    }
    showPreview(examples[0][1]);
    more.addEventListener('click', () => {
      hero.dispatchEvent(new CustomEvent('briefselected', { detail: { id: examples[current][0], preview: true } }));
    });
    controls.hidden = false;
    pause.hidden = reduced.matches;
    reduced.addEventListener('change', () => { pause.hidden = reduced.matches; });
    pause.addEventListener('click', () => setStopped(!stopped));
    next.addEventListener('click', () => { setStopped(true); rotate(true); });
  });
  let timer;
  window.addEventListener('pageshow', () => { timer = setInterval(rotate, 7500); });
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
    try { window.SidekickWebAnalytics?.track('cta_clicked', { page: 'home', cta_target: 'login' }); }
    catch { /* Login is independent of analytics. */ }
    auth.open();
  }
  // A demo selection never populates this. Only submitting the editable brief does.
  const brief = document.getElementById('goal-form');
  const text = document.getElementById('goal-text');
  let pending = '';
  function continueWithBrief(user) {
    if (!pending || !user?.id) return;
    try {
      sessionStorage.setItem('crws:home-draft', JSON.stringify({
        owner: user.id, message: pending, expires: Date.now() + 15 * 60000,
      }));
    } catch {
      document.getElementById('goal-help').textContent = brief.dataset.unavailable;
      return;
    }
    pending = text.value = '';
    location.assign('/work/');
  }
  brief.addEventListener('submit', event => {
    event.preventDefault();
    if (!text.value.trim() || text.value.length > text.maxLength) { text.focus(); return; }
    pending = text.value;
    if (auth.token() && auth.user()?.id) continueWithBrief(auth.user());
    else openEntry();
  });
  auth.init({ onDismiss: () => { pending = ''; enterWork = false; }, onSignedIn: (user, info) => {
    sync();
    if (enterWork && !info?.otherTab) {
      if (pending) continueWithBrief(user);
      else location.assign('/work/');
    }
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
      field.setCustomValidity(crwsHome.t('010으로 시작하는 휴대폰 번호 또는 이메일 주소를 입력해 주세요.'));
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
