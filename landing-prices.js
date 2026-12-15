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
  const t = (key, args) => globalThis.crwsHome
    ? globalThis.crwsHome.t(key, args) : key.replace(/{{(\w+)}}/g, (_, name) => args[name]);

  function positiveWon(value) {
    return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
  }

  function planOf(row) {
    try { return new URL(row.getAttribute('href'), 'https://sidekickagent.app').searchParams.get('plan') || ''; } catch (_) { return ''; }
  }

  // Older markup and v5 catalogs still call the birdie product Buddy.
  const displayName = (id, name) => id === 'birdie' && name === 'Buddy' ? 'Birdie' : name;
  const fallback = document.querySelector('[href="/membership/?plan=birdie"]')?.querySelector('.plan-row-name')?.querySelector('b');
  if (fallback) fallback.textContent = displayName('birdie', fallback.textContent);

  function fillDetails(catalog) {
    const rows = new Map(catalog.plans.filter(Boolean).map(plan => [plan.id, plan]));
    const label = id => {
      const name = displayName(id, rows.get(id)?.label);
      return typeof name === 'string' && /^[A-Za-z][A-Za-z ]{0,23}$/.test(name) ? name : null;
    };
    const v5 = catalog.schema_version === 'membership_catalog.v5' || catalog.catalog_version === 'v5';
    const trial = catalog.trial;
    const share = trial?.base_plan_percent;
    const birdie = label('birdie');
    document.querySelectorAll('a.plan-row').forEach(row => {
      const id = planOf(row);
      const plan = rows.get(id);
      if (!plan) return;
      const name = row.querySelector('.plan-row-name b');
      if (label(id)) name.firstChild.textContent = label(id) + (name.querySelector('em') ? ' ' : '');
      const parts = [];
      if (id === 'free') {
        if (v5 && birdie && Number.isSafeInteger(trial?.credits) && trial.credits > 0 &&
            trial.expires_days === null && trial.periodic_grant === 0 &&
            Number.isFinite(share) && share > 0 && Number.isInteger(share * 10)) {
          parts.push(t('{{plan}} 한 달 사용량의 {{share}}% 1회 제공', { plan: birdie, share }));
        } else if (!v5 && catalog.catalog_version === 'v4') {
          const days = plan.trial?.days;
          if (Number.isInteger(days) && days > 0 && days < 100) parts.push(t('{{days}}일 무료', { days }));
        } else if (!v5 && (!catalog.catalog_version || catalog.catalog_version === 'v3')) {
          parts.push(t('매일 기본 제공'));
        }
      } else if (id === 'sparrow') {
        parts.push(t('가볍게 시작하기'));
      } else {
        const base = id === 'birdie' ? label('sparrow') : birdie;
        const multiple = plan.usage_multiple;
        if (base && Number.isSafeInteger(multiple) && multiple > 0) parts.push(t('{{plan}} 대비 {{multiple}}배 사용량', { plan: base, multiple }));
      }
      const limit = plan.concurrent_run_limit;
      if (Number.isSafeInteger(limit) && limit > 0) parts.push(t('동시에 {{limit}}개', { limit }));
      if (parts.length) row.querySelector('.plan-row-name small').textContent = parts.join(' · ');
    });
  }

  function fill(plans) {
    document.querySelectorAll('a.plan-row').forEach((row) => {
      const slot = row.querySelector('.plan-row-price');
      const figure = slot && slot.querySelector('b');
      // Only an empty slot is a price slot: Free's "무료" stays as written.
      if (!figure || figure.textContent.trim()) return;
      const price = positiveWon(plans[planOf(row)]);
      if (price === null) return;
      figure.textContent = t('{{amount}}원', { amount: price.toLocaleString('ko-KR') });
      const note = document.createElement('small');
      note.textContent = t('월 · 부가세 포함');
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
  Promise.all([read(CATALOG_URL), read(CONFIG_URL), globalThis.crwsHome?.ready])
    .then(([catalog, config]) => {
      const listed = catalogPlans(catalog);
      const charged = config && config.plans && typeof config.plans === 'object' ? config.plans : null;
      if (!listed && !charged) return;
      const plans = { ...(listed || {}) };
      Object.keys(charged || {}).forEach((id) => { if (positiveWon(charged[id]) !== null) plans[id] = charged[id]; });
      fill(plans);
      if (listed) fillDetails(catalog);
    })
    .catch(() => { /* the rows keep "멤버십에서 확인" */ });
})();
