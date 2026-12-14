// The shell's views (#8786 stage 2): the signed-in pages the app opens over its own screen — 서비스 연결, AI 연결,
// 내 계정, 멤버십 —
// open in the shell's middle, where the conversation stands, instead of as separate pages. Each view IS the site's
// own page (its module, its reads and writes, its flows untouched), held in a frame of this site: the page's guard
// admits only this site's /work/ as its holder and /shell-embed.js gives it the shell's ground (no header, no footer,
// the sky through it). This module:
//   - reads ?view= from the address (an old address, /connections/?x → /work/?view=connections&x, comes here too) and
//     hands the rest of the query to the page it opens, then takes it out of the address bar (a returned ?code= never
//     stays in this page's history);
//   - opens a view from the list or from any link of this page to a view's address, follows the frame when the page
//     inside moves to another view (AI 연결 → 연동 관리), and closes it when a conversation is chosen;
//   - says which view is open (current()) so the list marks it and the head's title pill names it.

export const VIEWS = Object.freeze({
  connections: Object.freeze({ title: '서비스 연결', path: '/connections/' }),
  ai: Object.freeze({ title: 'AI 연결', path: '/ai/' }),
  // Stage 2B: the app's 내 정보 rows for the account and its membership.
  account: Object.freeze({ title: '내 계정', path: '/account/' }),
  membership: Object.freeze({ title: '멤버십', path: '/membership/' }),
});

// The view an address of this site opens, if any: /connections/ → 'connections'.
export function viewOfPath(pathname) {
  return Object.keys(VIEWS).find((name) => VIEWS[name].path === pathname) || '';
}

// /work/?view=<name>&<the page's own query> → { name, query } (query without view and the shell's own project).
export function viewFromSearch(search) {
  const params = new URLSearchParams(search);
  const name = params.get('view') || '';
  if (!Object.hasOwn(VIEWS, name)) return { name: '', query: '' };
  params.delete('view');
  params.delete('project');
  return { name, query: params.toString() };
}

// The page the frame loads for a view, with the query it was asked with.
export function frameAddress(name, query = '') {
  return VIEWS[name].path + (query ? `?${query}` : '');
}

// This page's own address with the view named (or none), keeping only the shell's project.
export function shellAddress(search, name) {
  const params = new URLSearchParams(search);
  const kept = new URLSearchParams();
  if (name) kept.set('view', name);
  if (params.get('project')) kept.set('project', params.get('project'));
  return `/work/${kept.toString() ? `?${kept}` : ''}`;
}

// Only the membership page's own labels. The live trial and pack numbers are
// DOM nodes that the catalog still updates after a language has been applied.
export function membershipLabels(doc, t) {
  if (!doc || t('현재 구독') === '현재 구독') return;
  const fixed = '.intro > p:not(.promo-line), .price-basis, .plan-price > span, .renew-note, ' +
    '#subscription-heading, #cancel-button, #topup-heading, .extras-note, .extra-name, ' +
    '.extra-price > span, .extra-desc, .billing-details summary, .plan-title strong, #checkout-status, [data-buy-item]';
  function label(node) {
    if (node.childElementCount) return;
    const text = node.textContent;
    const size = node.matches('.extra-name') && /^추가 사용량 (S|M|L|XL)$/.exec(text);
    const next = size ? t('추가 사용량') + ' ' + size[1] : t(text);
    if (next !== text) node.textContent = next;
  }
  doc.querySelectorAll(fixed).forEach(label);
  const free = doc.querySelector('.promo-line[data-catalog="v3"]');
  if (free) {
    const line = t('Free · 가입하면 매일 기본 제공');
    const name = free.querySelector('strong');
    if (name && line.startsWith('Free')) free.replaceChildren(name, line.slice(4));
  }
  for (const number of doc.querySelectorAll('.promo-line strong span, .extra-desc [data-usage-share]')) {
    const line = number.parentElement;
    const promo = line.closest('.promo-line');
    let template;
    if (promo) {
      template = number.hasAttribute('data-trial-days') ? t('무료 체험 {{days}}일') : t('무료 체험 Buddy 한 달의 {{share}}%');
      const note = line.nextSibling;
      if (note?.nodeType === 3) note.data = t(note.data);
    } else {
      const plan = /^(Birdie|Buddy) 한 달의 /.exec(line.textContent);
      if (!plan) continue;
      template = t('{{plan}} 한 달의 {{share}}%').replace('{{plan}}', plan[1]);
    }
    const [before, after] = template.split(/{{(?:days|share)}}/);
    if (after !== undefined) line.replaceChildren(before, number, after);
  }
  // These labels are redrawn when the catalog or the purchase guard responds.
  const updates = new MutationObserver(records => records.forEach(({ target }) => label(target)));
  for (const node of doc.querySelectorAll('#checkout-status, .plan-title strong, [data-buy-item]'))
    updates.observe(node, { childList: true });
}

export function mountViews({ document, window, layout, t = key => key, onChange = () => {} }) {
  const section = Object.assign(document.createElement('section'), { id: 'work-view', className: 'work-view', hidden: true });
  const frame = document.createElement('iframe');
  frame.className = 'work-view-frame';
  frame.setAttribute('referrerpolicy', 'no-referrer');
  const standalone = Object.assign(document.createElement('a'), {
    className: 'work-button', target: '_blank', rel: 'noopener noreferrer',
  });
  // The edge refuses even same-origin frames on the account and connection pages.
  // A refused document fires load without running shell-embed.js. Never replay a
  // return query after the embedded page has already started handling it.
  let started = false;
  frame.addEventListener('crws-view-ready', () => { started = true; });
  function resetFrame() {
    started = false;
    standalone.remove();
    frame.style.removeProperty('display');
  }
  section.append(frame);
  layout.append(section);

  // What the page was opened with: work.js may already have rewritten the address (?project=) before this module ran.
  const opened = window.performance?.getEntriesByType?.('navigation')?.[0]?.name || window.location.href;
  let asked = viewFromSearch(window.location.search);
  if (!asked.name) {
    try { asked = viewFromSearch(new URL(opened).search); } catch { /* the address as it is */ }
  }
  let pending = asked.name ? asked : null;
  let open = '';
  if (pending) window.history.replaceState(window.history.state, '', shellAddress(window.location.search, pending.name));

  function show(name, query = '') {
    if (!Object.hasOwn(VIEWS, name)) return;
    resetFrame();
    open = name;
    frame.title = t(VIEWS[name].title);
    frame.src = frameAddress(name, query);
    section.hidden = false;
    layout.dataset.view = 'page';
    window.history.replaceState(window.history.state, '', shellAddress(window.location.search, name));
    onChange(name);
  }

  // Opens what the address asked for once the shell is shown (signed in); before that it waits.
  function settle() {
    if (!pending || layout.hidden) return;
    const { name, query } = pending;
    pending = null;
    show(name, query);
  }

  // work.js writes the chosen project into the address (?project=); the open view stays named beside it.
  function keepAddress() {
    if (!open || new URLSearchParams(window.location.search).get('view') === open) return;
    window.history.replaceState(window.history.state, '', shellAddress(window.location.search, open));
  }

  function close() {
    if (!open) return false;
    resetFrame();
    open = '';
    section.hidden = true;
    // An empty frame: the page inside stops its reads (서비스 연결 checks every 15 seconds while shown).
    frame.removeAttribute('src');
    window.history.replaceState(window.history.state, '', shellAddress(window.location.search, ''));
    onChange('');
    return true;
  }

  // The page inside went to another view of the shell (its own links stay in the frame): follow it.
  frame.addEventListener('load', () => {
    if (!open) return;
    if (!started && !frame.contentDocument && open !== 'membership' && !layout.hidden) {
      const url = new URL(frame.src);
      if (url.origin !== window.location.origin || viewOfPath(url.pathname) !== open) return;
      // During a rolling release an older standalone script can redirect back here.
      // Do not submit a return twice or put a callback query in a fallback link.
      if (url.searchParams.has('crws_page')) url.search = '';
      const returning = Boolean(url.search);
      url.searchParams.set('crws_page', '1');
      if (returning) {
        // Keep provider state in its own tab. No query is put in a visible link.
        started = true;
        window.location.replace(url.href);
        return;
      }
      frame.style.display = 'none';
      standalone.href = url.href;
      standalone.textContent = t(VIEWS[open].title);
      section.append(standalone);
      return;
    }
    let path = '';
    try { path = frame.contentWindow.location.pathname; } catch { path = ''; }
    const name = viewOfPath(path);
    if (name === 'membership') membershipLabels(frame.contentDocument, t);
    if (name && name !== open) {
      open = name;
      frame.title = t(VIEWS[name].title);
      window.history.replaceState(window.history.state, '', shellAddress(window.location.search, name));
      onChange(name);
    }
  });

  // This page's own links to a view (a card's 서비스 연결, a note's AI 연결) open it here, not as a new page.
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target?.closest?.('a[href]');
    if (!link || (link.target && link.target !== '_self') || layout.hidden) return;
    let url;
    try { url = new URL(link.getAttribute('href'), window.location.href); } catch { return; }
    const name = url.origin === window.location.origin ? viewOfPath(url.pathname) : '';
    if (!name) return;
    event.preventDefault();
    show(name, url.searchParams.toString());
  });

  return { section, frame, show, close, settle, keepAddress, current: () => open };
}
