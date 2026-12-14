/* /use/<slug>/ — the scroll story. On wide screens the phone stays put and
 * the step nearest the middle of the viewport decides which state of the same
 * run it shows: the team forming, the one question, the first task, then the
 * confirmation and the report. Screens are built from the same scenario
 * renderer as the landing (window.SidekickDemo, from /landing.js). */
(function () {
  'use strict';
  var demo = window.SidekickDemo;
  var data = document.getElementById('use-scenario');
  var screen = document.getElementById('story-screen');
  var steps = document.getElementById('story-steps');
  if (!demo || !data || !screen || !steps) return;
  var role = JSON.parse(data.textContent);
  var el = demo.el, REDUCED = demo.REDUCED;
  var timeline = new demo.Timeline();
  var current = 0;

  function only(types) {
    return role.messages.filter(function (msg) { return types.indexOf(msg.type) !== -1; });
  }
  // Step 1 is the project screen the team appears on; 2-4 are the lead's thread.
  var SCENES = {
    1: { head: false, messages: only(['team']) },
    2: { head: true, messages: only(['ai', 'me']) },
    3: { head: true, messages: only(['routine', 'progress']) },
    4: { head: true, messages: only(['approval', 'result', 'note']) }
  };

  function projectHeader() {
    var head = el('div', 'scr-head');
    head.appendChild(el('span', 'scr-title', role.goal));
    head.appendChild(el('span', 'badge work', '새 프로젝트'));
    return head;
  }
  function draw(target, step, animate) {
    var scene = SCENES[step];
    var thread = el('div', 'thread-screen');
    var head = scene.head ? el('div', 'thread-head') : projectHeader();
    if (scene.head) demo.threadHead(head, role);
    target.replaceChildren(head, thread);
    if (animate) demo.playMessages(timeline, thread, scene.messages, 250, role);
    else demo.renderFinished(thread, scene.messages, role);
  }

  function show(step) {
    if (step === current) return;
    current = step;
    if (REDUCED) { draw(screen, step, false); return; }
    var phone = screen.parentNode;
    phone.classList.add('fade');
    // A newer scroll selection must cancel the fade callback as well as the messages.
    timeline.run([[280, function () {
      draw(screen, step, true);
      phone.classList.remove('fade');
    }]]);
  }

  var items = Array.prototype.slice.call(steps.querySelectorAll('.story-step'));
  var narrow = window.matchMedia('(max-width: 860px)');
  var inline = false;
  function pick() {
    // In a single column the sticky phone would cover the text sliding underneath.
    if (narrow.matches && !inline) {
      timeline.cancel();
      screen.parentNode.classList.remove('fade');
      current = 0;
      items.forEach(function (item, i) {
        var example = el('div', 'role-phone');
        example.setAttribute('aria-hidden', 'true');
        draw(example, i + 1, false);
        item.appendChild(example);
      });
      inline = true;
    } else if (!narrow.matches && inline) {
      items.forEach(function (item) { item.querySelector('.role-phone').remove(); });
      inline = false;
    }
    var mid = window.innerHeight / 2, best = 1, bestDist = Infinity;
    items.forEach(function (item, i) {
      var rect = item.getBoundingClientRect();
      // A tall inline example can put the previous step's center closer than its own.
      var dist = inline ? Math.max(rect.top - mid, mid - rect.bottom, 0) : Math.abs(rect.top + rect.height / 2 - mid);
      if (dist < bestDist) { bestDist = dist; best = i + 1; }
    });
    items.forEach(function (item, i) {
      var active = i + 1 === best;
      item.classList.toggle('active', active);
      if (active) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current');
    });
    if (!inline) show(best);
  }
  var ticking = false;
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; (window.requestAnimationFrame || setTimeout)(function () { ticking = false; pick(); }); } }, { passive: true });
  window.addEventListener('resize', pick);
  pick();

  // Weekly grid: dots land one after another when the grid scrolls into view.
  // Each dot's place (data-i) becomes its --i delay here, through the CSSOM:
  // the page's CSP allows no style attribute (motion.css .week-dot).
  var week = document.getElementById('week-grid');
  if (week) {
    if (REDUCED) week.classList.add('in');
    else {
      Array.prototype.forEach.call(week.querySelectorAll('.week-dot[data-i]'), function (dot) {
        dot.style.setProperty('--i', dot.getAttribute('data-i'));
      });
      week.classList.add('js');
      demo.observe(week, function () { week.classList.add('in'); }, null, 0.4);
    }
  }
})();
