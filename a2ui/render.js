// The web's A2UI renderer (#8577): result cards, choice cards and approvals drawn from the shared contract.
//
//   const renderer = SidekickA2ui.createRenderer({ cards, approval })   cards.json / approval.json as the build inlines them
//   renderer.render(input, { document, onAction })                       → one Element
//
// `input` is a result card ({ title, summary, blocks }), a bare block list, one block, an approval ({ type: 'approval' }),
// or an A2UI surface ({ createSurface } / { a2ui: { createSurface } }) of the results or server catalog.
//
// Safety: every string from the payload becomes a text node — no innerHTML, no attribute copied from the payload, no
// script. A link or image is made only from an https URL. Drawing sends nothing: a choice or decision button calls
// `onAction` with a plain intent when pressed, and without `onAction` it is disabled. A block the contract does not
// list, or this renderer cannot draw, becomes a readable summary with an "open in the app" hint, never raw JSON.
(() => {
  'use strict';

  const RESULTS_CATALOG_ID = 'https://sidekickagent.app/a2ui/catalogs/results/v1';
  const SERVER_CATALOG_ID = 'https://sidekickagent.app/a2ui/catalogs/server/v1';
  const FALLBACK_TITLE = '이 화면은 아직 웹에서 볼 수 없어요';
  const FALLBACK_HINT = '앱에서 열어 보세요.';
  const NO_HANDLER_HINT = '앱에서 답할 수 있어요.';
  // Approval decisions are the contract's values; only their words live here (a contract value without words is not drawn).
  const DECISION_LABELS = Object.freeze({ approved: '승인하고 진행', revision_requested: '수정 요청', rejected: '거절' });

  // The app's server catalog part → block names (apps/mobile/app/data/genui/fromBlocks.js BLOCK_PARTS), reversed.
  const PART_BLOCKS = Object.freeze({
    Lead: 'lead', Quote: 'quote', Divider: 'divider', BulletList: 'bullet_list', OrderedList: 'ordered_list',
    Checklist: 'checklist', IconItems: 'icon_items', Table: 'table', Chart: 'chart', TextChart: 'text_chart',
    Timeline: 'timeline', Gantt: 'gantt', Diagram: 'diagram', CodeBlock: 'code', Math: 'math', Sources: 'sources',
    Check: 'check', MediaImage: 'image', ImageCompare: 'image_compare', MediaVideo: 'video', MediaAudio: 'audio',
    Map: 'map', FileList: 'file', DocumentPreview: 'document_preview', IntegrationCard: 'integration_card',
  });

  const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const list = (value) => (Array.isArray(value) ? value : []);
  const str = (value) => (typeof value === 'string' ? value.trim() : typeof value === 'number' && Number.isFinite(value) ? String(value) : '');
  const httpsUrl = (value) => (typeof value === 'string' && /^https:\/\/[^\s]+$/i.test(value.trim()) ? value.trim() : '');

  function blockFromPart(part) {
    if (!isObject(part)) return null;
    const { id: _id, component, ...fields } = part;
    if (component === 'Heading') return [1, 2, 3].includes(fields.level) ? { ...fields, type: `h${fields.level}` } : null;
    if (component === 'Text') return { ...fields, type: fields.variant === 'caption' ? 'small' : 'paragraph' };
    if (component === 'ChoiceCard') return { ...fields, type: 'choice' };
    const type = Object.prototype.hasOwnProperty.call(PART_BLOCKS, component) ? PART_BLOCKS[component] : null;
    return type ? { ...fields, type } : { ...fields, type: `part:${str(component) || 'unknown'}` };
  }

  /** A surface's parts in their root's order, as blocks; null when the surface is not one this renderer reads. */
  function surfaceBlocks(create) {
    if (!isObject(create) || ![RESULTS_CATALOG_ID, SERVER_CATALOG_ID].includes(create.catalogId)) return null;
    const parts = list(create.components).filter(isObject);
    const byId = new Map(parts.map((part) => [part.id, part]));
    const root = byId.get('root');
    if (!root) return null;
    if (root.component !== 'Column') return [blockFromPart(root)];
    return list(root.children).map((id) => byId.get(id)).filter(Boolean).map(blockFromPart);
  }

  function readableLines(value, depth = 0, out = []) {
    if (out.length >= 6 || depth > 3) return out;
    if (typeof value === 'string') {
      const line = value.trim();
      if (line && !/^[a-z]+:\/\//i.test(line) && !out.includes(line)) out.push(line.slice(0, 200));
    } else if (Array.isArray(value)) {
      value.forEach((item) => readableLines(item, depth + 1, out));
    } else if (isObject(value)) {
      Object.keys(value).filter((key) => !['type', 'id', 'component', 'action', 'url', 'href', 'src'].includes(key))
        .forEach((key) => readableLines(value[key], depth + 1, out));
    }
    return out;
  }

  function createRenderer({ cards, approval } = {}) {
    const aliases = isObject(cards?.aliases) ? cards.aliases : {};
    const allowed = new Set([...list(cards?.mobile_presentation), ...list(cards?.structural_only)]);
    const decisions = list(approval?.decision).filter((value) => Object.prototype.hasOwnProperty.call(DECISION_LABELS, value));
    const risks = new Set(list(approval?.risk_level));

    function render(input, { document: doc = globalThis.document, inlineSegments, onAction = null } = {}) {
      const act = typeof onAction === 'function' ? onAction : null;
      const el = (tag, className, text) => {
        const node = doc.createElement(tag);
        if (className) node.className = className;
        if (text) node.appendChild(doc.createTextNode(text));
        return node;
      };
      const add = (parent, ...children) => { children.filter(Boolean).forEach((child) => parent.appendChild(child)); return parent; };
      const link = (url, text) => {
        const safe = httpsUrl(url);
        if (!safe) return text ? el('span', '', text) : null;
        const anchor = el('a', 'a2ui-link', text || safe);
        anchor.setAttribute('href', safe);
        anchor.setAttribute('target', '_blank');
        anchor.setAttribute('rel', 'noopener noreferrer');
        return anchor;
      };
      const items = (tag, values, line) => add(el(tag, 'a2ui-list'), ...list(values).map((value) => {
        const text = line(value);
        return text ? (typeof text === 'string' ? el('li', '', text) : add(el('li'), text)) : null;
      }));
      const button = (text, intent) => {
        const node = el('button', 'work-button work-secondary a2ui-button', text);
        node.setAttribute('type', 'button');
        if (act) node.addEventListener('click', () => act(intent));
        else node.setAttribute('disabled', '');
        return node;
      };

      function fallback(block) {
        const box = el('div', 'a2ui-fallback');
        add(box, el('p', 'a2ui-fallback-title', FALLBACK_TITLE));
        readableLines(block).forEach((line) => add(box, el('p', '', line)));
        return add(box, el('p', 'a2ui-hint', FALLBACK_HINT));
      }

      function media(block, label) {
        const box = el('figure', 'a2ui-media');
        const url = httpsUrl(block.url);
        if (label === 'image' && url) {
          const img = el('img');
          img.setAttribute('src', url);
          img.setAttribute('alt', str(block.alt));
          add(box, img);
        } else if (url) {
          add(box, link(url, str(block.title) || '열어 보기'));
        } else {
          add(box, el('p', 'a2ui-hint', str(block.title) || str(block.alt) || '준비 중이에요.'));
        }
        return add(box, str(block.caption) && el('figcaption', 'a2ui-hint', str(block.caption)));
      }

      // Use the app parser for result prose only. Keep links under the web HTTPS policy.
      const tags = { bold: 'strong', italic: 'em', strike: 's', underline: 'u', code: 'code' };
      function prose(tag, className, value) {
        if (!inlineSegments || !value) return el(tag, className, value);
        const node = el(tag, className);
        for (const segment of inlineSegments(value)) {
          const { kind, text, url } = segment;
          if (kind === 'link') add(node, link(url, text));
          else if (Object.hasOwn(tags, kind)) add(node, el(tags[kind], '', text));
          else node.appendChild(doc.createTextNode(text));
        }
        return node;
      }

      const inline = value => value && inlineSegments ? prose('span', '', value) : value;
      const DRAW = {
        paragraph: (b) => prose('p', 'a2ui-text', str(b.text)),
        small: (b) => prose('p', 'a2ui-hint', str(b.text)),
        lead: (b) => prose('p', 'a2ui-lead', str(b.text)),
        h1: (b) => prose('h3', 'a2ui-heading', str(b.text)),
        h2: (b) => prose('h4', 'a2ui-heading', str(b.text)),
        h3: (b) => prose('h5', 'a2ui-heading', str(b.text)),
        divider: () => el('hr', 'a2ui-divider'),
        quote: (b) => add(add(el('blockquote', 'a2ui-quote'), prose('span', '', str(b.text))), str(b.cite) && el('cite', 'a2ui-hint', str(b.cite))),
        code: (b) => add(el('pre', 'a2ui-code'), el('code', '', typeof b.source === 'string' ? b.source : '')),
        math: (b) => el('p', 'a2ui-text', [str(b.fallback) || str(b.tex), str(b.result)].filter(Boolean).join(' · ')),
        bullet_list: (b) => items('ul', b.items, (item) => {
          const children = list(item?.children).map(str).filter(Boolean);
          const value = [str(item?.text), ...children].filter(Boolean).join(' — ');
          return inline(value);
        }),
        ordered_list: (b) => {
          const node = items('ol', b.items, (item) => inline(str(item?.text)));
          if (Number.isInteger(b.start) && b.start > 0) node.setAttribute('start', String(b.start));
          return node;
        },
        checklist: (b) => items('ul', b.items, (item) => inline(`${item?.done === true ? '완료' : '할 일'} · ${str(item?.text)}`)),
        icon_items: (b) => items('ul', b.items, (item) => [str(item?.title), str(item?.body)].filter(Boolean).join(' — ')),
        text_chart: (b) => items('ul', b.rows, (row) => [str(row?.label), str(row?.display) || str(row?.value)].filter(Boolean).join(' ')),
        timeline: (b) => items('ol', b.items, (item) => [str(item?.at), str(item?.title), str(item?.body)].filter(Boolean).join(' · ')),
        gantt: (b) => add(el('div'), str(b.a11y) && el('p', 'a2ui-hint', str(b.a11y)),
          items('ul', b.tasks, (task) => [str(task?.name), str(task?.owner), Number.isFinite(task?.progress) ? `${task.progress}%` : ''].filter(Boolean).join(' · '))),
        diagram: (b) => {
          const names = new Map(list(b.nodes).map((node) => [node?.id, str(node?.label)]));
          return add(el('div'), str(b.a11y) && el('p', 'a2ui-hint', str(b.a11y)), items('ul', b.edges, (edge) =>
            `${names.get(edge?.from) || str(edge?.from)} → ${names.get(edge?.to) || str(edge?.to)}${str(edge?.label) ? ` (${str(edge.label)})` : ''}`));
        },
        table: (b) => {
          const table = el('table', 'a2ui-table');
          if (list(b.head).length) add(table, add(el('thead'), add(el('tr'), ...list(b.head).map((cell) => prose('th', '', str(cell))))));
          add(table, add(el('tbody'), ...list(b.rows).map((row) => add(el('tr'), ...list(row).map((cell) => prose('td', '', str(cell) || '—'))))));
          return add(el('div', 'a2ui-table-wrap'), table, str(b.note) && el('p', 'a2ui-hint', str(b.note)));
        },
        chart: (b) => {
          const labels = list(b.labels).map(str);
          return add(el('div'), str(b.conclusion) && el('p', 'a2ui-text', str(b.conclusion)),
            items('ul', b.series, (series) => `${str(series?.name)}: ${list(series?.values).map((value, i) => `${labels[i] || ''} ${str(value)}`.trim()).join(', ')}`),
            str(b.a11y) && el('p', 'a2ui-hint', str(b.a11y)));
        },
        sources: (b) => items('ul', b.items, (item) => link(item?.href, str(item?.title) || str(item?.source))),
        check: (b) => add(el('p', 'a2ui-text', str(b.text)), b.against && link(b.against.id, ` ${str(b.against.label)}`)),
        image: (b) => media(b, 'image'),
        image_compare: (b) => add(el('div'), media({ url: b.before, alt: '이전' }, 'image'), media({ url: b.after, alt: '이후' }, 'image'),
          str(b.caption) && el('p', 'a2ui-hint', str(b.caption))),
        video: (b) => media(b, 'video'),
        audio: (b) => media(b, 'audio'),
        map: (b) => items('ul', b.places, (place) => {
          const text = [str(place?.name), str(place?.reason)].filter(Boolean).join(' — ');
          return httpsUrl(place?.mapUrl) ? link(place.mapUrl, text) : text;
        }),
        file: (b) => items('ul', b.files, (file) => link(file?.url, str(file?.name))),
        document_preview: (b) => add(el('div'), link(b.url, str(b.title)), str(b.excerpt) && el('p', 'a2ui-hint', str(b.excerpt))),
        approval: (b) => {
          const box = el('div', 'a2ui-approval');
          add(box, el('p', 'a2ui-heading', str(b.title)), str(b.description) && el('p', 'a2ui-text', str(b.description)));
          if (risks.has(b.risk_level)) add(box, el('p', 'a2ui-hint', `위험도 ${b.risk_level.toUpperCase()}`));
          const id = str(b.id) || str(b.payload?.approval_id);
          add(box, add(el('div', 'a2ui-actions'), ...decisions.map((decision) =>
            button(DECISION_LABELS[decision], { kind: 'decision', approvalId: id, decision }))));
          return add(box, !act && el('p', 'a2ui-hint', NO_HANDLER_HINT));
        },
        choice: (b) => {
          const box = el('div', 'a2ui-choice');
          add(box, el('p', 'a2ui-heading', str(b.question)), str(b.context) && el('p', 'a2ui-hint', str(b.context)));
          add(box, add(el('div', 'a2ui-actions'), ...list(b.choices).map((choice) => {
            const label = str(choice?.label);
            if (!label) return null;
            const text = [label, choice.recommended === true ? '추천' : '', str(choice.detail)].filter(Boolean).join(' · ');
            return button(text, { kind: 'reply', label });
          })));
          return add(box, !act && el('p', 'a2ui-hint', NO_HANDLER_HINT));
        },
      };

      function drawBlock(block) {
        if (!isObject(block)) return fallback(block);
        const type = Object.prototype.hasOwnProperty.call(aliases, block.type) ? aliases[block.type] : block.type;
        const known = type === 'choice' || allowed.has(type);
        const draw = known && Object.prototype.hasOwnProperty.call(DRAW, type) ? DRAW[type] : null;
        try {
          return draw ? draw(block) : fallback(block);
        } catch {
          return fallback(block);
        }
      }

      const root = el('div', 'a2ui-card');
      const create = isObject(input?.a2ui) ? input.a2ui.createSurface : input?.createSurface;
      if (create !== undefined) {
        const blocks = surfaceBlocks(create);
        add(root, ...(blocks ? blocks.map(drawBlock) : [fallback(create)]));
        return root;
      }
      if (Array.isArray(input)) return add(root, ...input.map(drawBlock));
      if (isObject(input) && Array.isArray(input.blocks)) {
        add(root, str(input.title) && el('p', 'a2ui-heading', str(input.title)), str(input.summary) && el('p', 'a2ui-text', str(input.summary)));
        return add(root, ...input.blocks.map(drawBlock));
      }
      return add(root, drawBlock(input));
    }

    return Object.freeze({ render });
  }

  globalThis.SidekickA2ui = Object.freeze({ createRenderer, RESULTS_CATALOG_ID, SERVER_CATALOG_ID });
})();
