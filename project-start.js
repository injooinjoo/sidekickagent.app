// Web first-project start (#8534): the one place the site says which work starts a project on the web and how.
// Used by the /use/ start buttons (landing.js) and the web home's '처음 시작하기' block (work/home-panels.js).
// The server's list (apps/backend/app/project_start_presets.json) is the authority; test_use_page_start.mjs keeps
// WEB_STARTS the same, and tools/site/build_use_pages.py reads that list for the pages it draws.
(function () {
  'use strict';

  // Page slug (/use/<slug>/, roles.json) → the use case POST /projects/start knows.
  var WEB_STARTS = Object.freeze({ youtube: 'youtube' });
  // The start button's words where no /use/ page is around (the web home): the page's own goal in roles.json.
  var WEB_START_LABELS = Object.freeze({ youtube: '유튜브 시작하기' });
  var START_PENDING = '만드는 중';
  var START_FAILED = Object.freeze({
    428: '입장이 끝나면 시작할 수 있어요. 입장 안내를 확인한 뒤 다시 눌러 주세요.',
    422: '이 일은 아직 준비 중이에요. 준비되면 여기서 바로 시작할 수 있어요.',
    network: '연결이 끊겨 시작하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.',
    other: '지금은 시작하지 못했어요. 잠시 후 다시 눌러 주세요.'
  });

  // A project is a selection, never a credential. Consume the handoff once in this tab.
  var HANDOFF = 'crws.pendingProject';
  function takeProject() {
    try {
      var id = window.sessionStorage.getItem(HANDOFF);
      window.sessionStorage.removeItem(HANDOFF);
      return id;
    } catch (_) { return null; }
  }

  function startFailureCopy(error) {
    var status = error && error.status;
    if (error && error.network) return START_FAILED.network;
    return START_FAILED[status] || START_FAILED.other;
  }

  // One start at a time: a second press, another start button on the page or
  // the sign-in sheet finishing while a request is out all get the same
  // request. Success leaves the page for the web home with that project
  // chosen; failure frees the button for another press.
  // options: api(path, init) → Promise of the answer, go(url), onState('pending' | 'failed', error)
  function projectStarter(options) {
    var pending = null;
    return function start(useCase) {
      if (pending) return pending;
      options.onState('pending');
      pending = Promise.resolve()
        .then(function () {
          return options.api('/projects/start', { method: 'POST', body: JSON.stringify({ use_case: useCase }) });
        })
        .then(function (answer) {
          var id = answer && typeof answer.workspace_id === 'string' ? answer.workspace_id : '';
          if (!id) throw { status: 500 };
          try { window.sessionStorage.setItem(HANDOFF, id); } catch (_) { /* use the account's recent project */ }
          options.go('/work/');
        })
        .catch(function (error) {
          pending = null;
          options.onState('failed', error);
        });
      return pending;
    };
  }

  window.SidekickProjectStart = Object.freeze({
    takeProject: takeProject, WEB_STARTS: WEB_STARTS, WEB_START_LABELS: WEB_START_LABELS, START_PENDING: START_PENDING, projectStarter: projectStarter, startFailureCopy: startFailureCopy
  });
})();
