(() => {
  'use strict';

  // The home page's "첫 업무부터, Free로." rows show each paid plan's web price
  // (owner 2026-11-10). The figure is never written in the page: it is the same
  // public answer /membership/ shows a signed-out visitor — the public price list
  // (GET /membership/catalog/public → plans[].price.web_krw, #4110) under the
  // amount GET /membership/toss/config → plans charges (monthly won incl. VAT) —
  // so the two pages cannot disagree. Without an answer a row keeps its "멤버십에서
  // 확인" slot. A row's plan is the one its link hands /membership/ (?plan=…).
  // The API host is /auth.js's API_ORIGIN, the site's one setting (#8699); the home page loads it first.
  const API_ORIGIN = (globalThis.SidekickAuth && globalThis.SidekickAuth.API_ORIGIN) || 'https://api.sidekickagent.app';
  const CATALOG_URL = API_ORIGIN + '/membership/catalog/public';
  const CONFIG_URL = API_ORIGIN + '/membership/toss/config';
  const PRICE_NOTE = '월 · 부가세 포함';

  function positiveWon(value) {
    return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
  }

  function planOf(row) {
    try { return new URL(row.getAttribute('href'), 'https://sidekickagent.app').searchParams.get('plan') || ''; } catch (_) { return ''; }
  }

  function fill(plans) {
    document.querySelectorAll('a.plan-row').forEach((row) => {
      const slot = row.querySelector('.plan-row-price');
      const figure = slot && slot.querySelector('b');
      // Only an empty slot is a price slot: Free's "무료" stays as written.
      if (!figure || figure.textContent.trim()) return;
      const price = positiveWon(plans[planOf(row)]);
      if (price === null) return;
      figure.textContent = `${price.toLocaleString('ko-KR')}원`;
      const note = document.createElement('small');
      note.textContent = PRICE_NOTE;
      slot.append(note);
    });
  }

  const read = (url) => fetch(url, { method: 'GET', credentials: 'omit' })
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null);

  // Plan id -> web won from the public catalog; null when it did not answer as one.
  function catalogPlans(catalog) {
    const known = catalog && (catalog.schema_version === 'membership_catalog.v3' || catalog.schema_version === 'membership_catalog.v5');
    if (!known || !Array.isArray(catalog.plans)) return null;
    const plans = {};
    catalog.plans.forEach((row) => { if (row && typeof row.id === 'string' && row.price) plans[row.id] = row.price.web_krw; });
    return plans;
  }

  // A row never shows a price Toss would not charge (#8379, as /membership/ does): the Toss config's amount
  // first, the catalogue's web price only for a plan the config does not name.
  Promise.all([read(CATALOG_URL), read(CONFIG_URL)])
    .then(([catalog, config]) => {
      const listed = catalogPlans(catalog);
      const charged = config && config.plans && typeof config.plans === 'object' ? config.plans : null;
      if (!listed && !charged) return;
      const plans = { ...(listed || {}) };
      Object.keys(charged || {}).forEach((id) => { if (positiveWon(charged[id]) !== null) plans[id] = charged[id]; });
      fill(plans);
    })
    .catch(() => { /* the rows keep "멤버십에서 확인" */ });
})();
