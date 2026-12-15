// The web shell's small parts (shell.js, #8786), each the design system's piece drawn in DOM (shell.css gives the faces):
//
//   icon(document, name)                  a line icon drawn in place (the page's CSP admits no data: images)
//   face(document, src, size)             EmployeeAvatar: the character's still on a glass circle (empty when unknown)
//   listRow(document, row, onPick)        ListRow: face, name, StatusPill line (dot + words) and an UnreadDot
//   sectionGroup(document, label, rows)   SectionHeader + the glass ListRow panel
//   brand(document)                       the crws wordmark closing the list (light and dark files, as the site header)
//   moreMenu(document, profileViews)      right menu, with profile links on the static shell

const PATHS = {
  search: ['M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14', 'm20 20-3.5-3.5'],
  send: ['M12 19V5', 'M5 12l7-7 7 7'],
  refresh: ['M20 12a8 8 0 1 1-2.34-5.66', 'M20 4v5h-5'],
  account: ['M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 20a8 6 0 0 1 16 0Z'],
  more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  menu: ['M4 7h16', 'M4 12h16', 'M4 17h10'],
};

export function icon(document, name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `work-icon work-icon--${name}`);
  for (const d of PATHS[name]) {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    line.setAttribute('d', d);
    svg.append(line);
  }
  return svg;
}

export function face(document, src, size = 28) {
  const holder = Object.assign(document.createElement('span'), { className: 'work-face' });
  holder.style.setProperty('--face', `${size}px`);
  holder.setAttribute('aria-hidden', 'true');
  if (src) holder.append(Object.assign(document.createElement('img'), { src, alt: '', width: size, height: size, decoding: 'async' }));
  return holder;
}

// row: { id, title, detail?, tone?, dot?, face?, current? }
export function listRow(document, row, onPick) {
  const item = document.createElement('li');
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'work-sidebar-row' });
  button.dataset.id = row.id;
  if (row.face !== undefined) button.append(face(document, row.face, 28));
  const words = Object.assign(document.createElement('span'), { className: 'work-sidebar-text' });
  words.append(Object.assign(document.createElement('span'), { className: 'work-sidebar-name', textContent: row.title }));
  if (row.detail) {
    const detail = Object.assign(document.createElement('span'), { className: 'work-sidebar-detail', textContent: row.detail });
    if (row.tone) detail.dataset.tone = row.tone;
    words.append(detail);
  }
  button.append(words);
  if (row.dot) {
    const dot = Object.assign(document.createElement('span'), { className: 'work-unread' });
    dot.setAttribute('aria-label', '확인할 것이 있어요');
    button.append(dot);
  }
  if (row.current) button.setAttribute('aria-current', 'true');
  button.addEventListener('click', onPick);
  item.append(button);
  return item;
}

export function sectionGroup(document, label, rows) {
  const section = document.createElement('section');
  if (label) {
    // The heading stands on the sky with no card: its ink follows the sky behind it (sky-backdrop.js, data/onSkyText).
    const heading = Object.assign(document.createElement('h2'), { className: 'work-sidebar-label', textContent: label });
    heading.dataset.onSky = '';
    section.append(heading);
  }
  const items = Object.assign(document.createElement('ul'), { className: 'work-sidebar-list' });
  items.append(...rows);
  section.append(items);
  return section;
}

export function brand(document) {
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'work-sidebar-brand' });
  button.setAttribute('aria-label', '목록 닫기');
  button.setAttribute('aria-controls', 'work-sidebar');
  button.addEventListener('click', () => {
    const toggle = document.getElementById('work-menu');
    if (toggle?.getAttribute('aria-expanded') !== 'true') return;
    toggle.click();
    const target = toggle.getClientRects().length ? toggle : document.getElementById('crws-back');
    target?.focus({ preventScroll: true });
  });
  const picture = document.createElement('picture');
  const dark = Object.assign(document.createElement('source'), { srcset: '/assets/crws-wordmark-dark.svg' });
  dark.media = '(prefers-color-scheme: dark)';
  picture.append(dark, Object.assign(document.createElement('img'), { src: '/assets/crws-wordmark.svg', alt: '', width: 105, height: 22 }));
  button.append(picture);
  return button;
}

export function moreMenu(document, profileViews) {
  const wrap = Object.assign(document.createElement('div'), { className: 'work-more' });
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'work-circle' });
  button.setAttribute('aria-label', profileViews ? '내 정보' : '더 보기');
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  button.append(icon(document, profileViews ? 'account' : 'more'));
  const menu = Object.assign(document.createElement('div'), { className: 'work-more-menu', hidden: true });
  menu.setAttribute('role', 'menu');
  for (const { path: href, title: words } of [...(profileViews || []), { path: '/support/', title: '도움말' }]) {
    const link = Object.assign(document.createElement('a'), { href, textContent: words });
    link.setAttribute('role', 'menuitem');
    menu.append(link);
  }
  const show = (open) => {
    menu.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  };
  button.addEventListener('click', () => show(menu.hidden));
  document.addEventListener('click', (event) => { if (!wrap.contains(event.target)) show(false); });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !menu.hidden) { show(false); button.focus(); }
  });
  wrap.append(button, menu);
  return wrap;
}
