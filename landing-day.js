/* The approved day story reuses the existing sample renderer and goal data. */
(function () {
  'use strict';
  var day = document.getElementById('day'), D = window.SidekickDemo;
  if (!day || !D) return;
  var reduced = matchMedia('(prefers-reduced-motion: reduce)'), wide = matchMedia('(min-width: 701px)');
  Promise.all([
    crwsHome.stories,
    fetch('/roles.json').then(function (r) { if (!r.ok) throw Error('roles'); return r.json(); }),
    globalThis.crwsHome?.ready,
  ]).then(function (values) {
    const t = globalThis.crwsHome?.t || (key => key);
    var stories = values[0], roles = values[1].roles, links = Array.from(day.querySelectorAll('#goals [data-goal]'));
    // A missing or unreviewed story leaves the original, usable goal links and demo in place.
    if (!stories || !roles.every(function (role) { var item = stories[role.slug]; return item && item.scenes.length === 3 && item.scenes.every(function (s) { return !s.draft; }); })) return;
    // Keep the generated /use/ links as the offline fallback. Only YouTube has a project preset.
    const picker = day.querySelector('.day-goals');
    const closing = document.querySelector('#start .goal-chips');
    for (const [id, item] of Object.entries(stories)) {
      let link = links.find(a => a.dataset.goal === id);
      if (!link) {
        link = D.el('a', 'goal-chip');
        link.dataset.goal = id;
        const li = D.el('li');
        li.append(link);
        picker.append(li);
        links.push(link);
      }
      if (item.hero) {
        link.href = item.href;
        link.dataset.source = 'day_picker';
        const mark = D.el('img', 'service-mark');
        mark.src = '/assets/landing-app/' + item.hero[2] + '.webp';
        mark.alt = '';
        mark.loading = 'lazy';
        link.replaceChildren(brandPair(mark, item), t(item.label));
      }
      picker.append(link.parentElement);
      const start = closing.querySelector('[data-goal="' + id + '"]');
      if (start) {
        if (item.hero) start.replaceChildren(...link.cloneNode(true).childNodes);
        closing.append(start.parentElement);
      } else if (item.hero) {
        // No separate preset for ads or shorts. Open the matching brief, never submit it.
        const row = link.parentElement.cloneNode(true);
        const anchor = row.querySelector('a');
        anchor.href = '?goal=' + id + '#day';
        anchor.dataset.source = 'landing_closing';
        closing.append(row);
      }
    }
    var parameter = new URLSearchParams(location.search).get('goal');
    var goal = Object.hasOwn(stories, parameter) ? parameter : roles[0].slug;
    var scene = 0, queued = false, articles = [], story = day.querySelector('.day-story');
    function sticky() { return wide.matches && !reduced.matches; }
    function sample(screen, role, index) {
      var types = index === 0 ? ['team','ai','me'] : index === 1 ? ['progress','approval','routine'] : ['result','note'];
      role.messages.filter(function (m) { return types.includes(m.type); }).forEach(function (msg) {
        var node;
        if (msg.type === 'approval') node = D.approvalCard(msg);
        else if (msg.type === 'routine') { node = D.routineCard(msg); node.querySelector('.badge').textContent = '확인할 내용'; }
        else { var box = D.el('div'); D.renderFinished(box, [msg], role); node = box.firstChild; }
        screen.appendChild(node);
      });
    }
    function brandPair(primary, content) {
      const marks = D.el('span', 'brand-pair');
      const partner = crwsHome.partner(content.companion);
      marks.append(primary);
      if (partner) marks.append(partner);
      return marks;
    }
    function example(screen, content, index) {
      const scene = content.scenes[index];
      const head = D.el('div', 'thread-head');
      const face = D.el('img', 'avatar');
      face.alt = '';
      face.src = '/assets/landing-app/' + content.hero[2] + '.webp';
      head.append(brandPair(face, content), D.el('b', '', content.agent), D.el('span', 'badge work',
        ['업무 예시', '확인 요청', '결과 예시'][index]));
      screen.append(head);
      const cover = goal === 'youtube' || goal === 'shorts' || goal === 'instagram' || goal === 'store-cs';
      if (cover && index !== 1) {
        const art = document.getElementById('camp-art').content.cloneNode(true);
        const frame = art.querySelector('figure');
        frame.classList.toggle('portrait', goal === 'shorts');
        if (goal === 'store-cs') {
          const product = D.el('img', 'lantern-product');
          product.src = '/assets/landing-app/lantern.webp';
          product.alt = '';
          frame.replaceChildren(product, D.el('b', '', '노을 랜턴'));
          frame.classList.add('product');
        }
        if (index === 2 && goal === 'youtube') frame.append(D.el('strong', '', scene.rows[0]));
        if (goal === 'shorts') {
          frame.querySelector('svg').setAttribute('viewBox', '145 0 102 180');
          if (index === 2) frame.append(D.el('strong', '', scene.rows[2]));
        }
        screen.append(art);
      }
      if (scene.sales) {
        const ns = 'http://www.w3.org/2000/svg';
        const graph = document.createElementNS(ns, 'svg');
        graph.setAttribute('viewBox', '0 0 300 70');
        graph.setAttribute('class', 'sample-trend');
        graph.setAttribute('aria-hidden', 'true');
        const line = document.createElementNS(ns, 'path');
        line.setAttribute('d', 'M' + scene.sales.map((v, i) => [4 + i * 292 / (scene.sales.length - 1), 65 - v / 2]).join(' L'));
        line.setAttribute('pathLength', '1');
        line.setAttribute('fill', 'none');
        line.setAttribute('stroke', 'currentColor');
        line.setAttribute('stroke-width', '4');
        graph.append(line);
        screen.append(graph);
      }
      const list = D.el('ol', 'sample-lines');
      scene.rows.forEach((text, n) => {
        if (index === 2 && ((goal === 'youtube' && n === 0) || (goal === 'shorts' && n === 2))) return;
        const row = D.el('li', '', text);
        if (scene.bars) {
          const bar = D.el('span', 'sample-bar');
          bar.style.width = scene.bars[n] + '%';
          row.append(bar);
        }
        list.append(row);
      });
      screen.append(list);
    }
    function replay(article) {
      if (!reduced.matches && article && article.animate) article.querySelector('.day-demo').animate([{opacity:.45,transform:'translateY(12px)'},{opacity:1,transform:'none'}],{duration:400,easing:'cubic-bezier(.22,1,.36,1)'});
    }
    function selectScene(index) {
      scene = index; day.dataset.scene = String(index);
      articles.forEach(function (article, i) { article.classList.toggle('is-active', i === index); });
      day.querySelectorAll('[data-day-scene]').forEach(function (button, i) { if (i === index) button.setAttribute('aria-current','step'); else button.removeAttribute('aria-current'); });
      var item = stories[goal].scenes[index];
      document.getElementById('day-live').textContent = t(stories[goal].label) + ', ' + item.time + '. ' + t(item.title);
    }
    function render() {
      var role = roles.find(function (r) { return r.slug === goal; }), content = stories[goal], scenes = day.querySelector('.day-scenes');
      scenes.replaceChildren(); articles = [];
      content.scenes.forEach(function (item, index) {
        var article = D.el('article','day-scene'), copy = D.el('div','day-copy');
        day.querySelector('[data-day-scene="' + index + '"]').textContent = item.time;
        article.id = 'day-scene-' + index;
        copy.appendChild(D.el('p','day-kicker',item.time + ' · ' + t(content.label)));
        copy.appendChild(D.el('h3','',item.title)); copy.appendChild(D.el('p','day-body',item.body));
        var panel = D.el('div','day-demo'), screen = D.el('div','role-phone day-sample'); screen.setAttribute('aria-hidden','true');
        if (content.hero) {
          screen.removeAttribute('aria-hidden');
          screen.classList.add('sample-work');
          example(screen, content, index);
        } else {
          var head = D.el('div','thread-head'); D.threadHead(head,role); screen.appendChild(head);
          sample(screen,role,index);
        }
        panel.appendChild(screen);
        var actions = D.el('div','day-actions'), go = D.el('a','goal-chip','이 일로 시작하기 ↗');
        go.href = content.href; go.dataset.goal = goal; go.dataset.source = 'landing_day';
        var again = D.el('button','goal-chip','다시 보기'); again.type = 'button'; again.addEventListener('click',function () { scrollToScene(0); replay(articles[0]); });
        if (content.href === '/work/') {
          go.textContent = '대화로 시작하기';
          const copy = D.el('button', 'goal-chip', '요청 복사');
          copy.type = 'button';
          copy.addEventListener('click', async () => {
            const request = t(content.scenes[0].body);
            try {
              await navigator.clipboard.writeText(request);
              copy.textContent = t('복사했어요');
            } catch {
              const field = D.el('textarea');
              field.readOnly = true;
              field.value = request;
              field.setAttribute('aria-label', t('요청 복사'));
              copy.replaceWith(field);
              field.select();
            }
          });
          actions.append(copy);
        }
        actions.append(go,again); panel.appendChild(actions); article.append(copy,panel); scenes.appendChild(article); articles.push(article);
      });
      globalThis.crwsHome?.translate(scenes);
      links.forEach(function (link) { link.setAttribute('aria-pressed',String(link.dataset.goal === goal)); });
      selectScene(scene);
    }
    function update() {
      queued = false;
      if (!sticky()) { day.style.setProperty('--p','0'); return; }
      var rect = day.getBoundingClientRect(), range = Math.max(1,rect.height - innerHeight);
      var progress = Math.max(0,Math.min(1,-rect.top / range));
      day.style.setProperty('--p',progress.toFixed(4));
      var index = Math.min(2,Math.floor(progress * 3)); if (index !== scene) selectScene(index);
    }
    function schedule() { if (!queued) { queued = true; requestAnimationFrame(update); } }
    function scrollToScene(index) {
      if (!sticky()) { articles[index].scrollIntoView({behavior:'auto',block:'start'}); return; }
      var rect = day.getBoundingClientRect();
      window.scrollTo({top: scrollY + rect.top + (index ? (index + .02) / 3 * (rect.height - innerHeight) : 0),behavior:reduced.matches ? 'auto' : 'smooth'});
    }
    document.getElementById('hero').addEventListener('briefselected', event => {
      if (!Object.hasOwn(stories, event.detail)) return;
      goal = event.detail;
      scene = 0;
      render();
    });
    links.forEach(function (link) {
      link.setAttribute('role','button');
      link.addEventListener('keydown',function (event) { if (event.key === ' ') { event.preventDefault(); link.click(); } });
      link.addEventListener('click',function (event) {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault(); goal = link.dataset.goal; scene = 0; render(); replay(articles[0]);
        var url = new URL(location.href); url.searchParams.set('goal',goal);
        try { history.replaceState(null,'',url); } catch (_) {}
        scrollToScene(0);
      });
    });
    day.querySelectorAll('[data-day-scene]').forEach(function (button) { button.addEventListener('click',function () { scrollToScene(Number(button.dataset.dayScene)); }); });
    render(); story.hidden = false; day.querySelector('.day-overview').hidden = true; day.classList.add('day-enhanced');
    addEventListener('scroll',schedule,{passive:true}); addEventListener('resize',schedule);
    reduced.addEventListener('change',schedule); wide.addEventListener('change',schedule); schedule();
  }).catch(function () { /* Existing links and the interactive sample remain usable. */ });
})();
