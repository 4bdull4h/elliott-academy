/* واجهة الطالب */
(function () {
  'use strict';
  var $ = UI.$, app = $('#app'), info = null, me = null, board = null, timerInt = null;

  function clear() {
    if (board) { board.destroy(); board = null; }
    if (timerInt) { clearInterval(timerInt); timerInt = null; }
    app.innerHTML = '';
    window.onbeforeunload = null;
  }
  function setNav(v) {
    document.querySelectorAll('.navbtn').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-go') === v); });
  }
  function err(e) { UI.toast(e.message || String(e), 'err'); }

  /* ---------------------------------------------------------------- الدخول */
  function viewAuth() {
    clear(); setNav('');
    $('#nav').classList.add('hidden'); $('#logout').classList.add('hidden'); $('#whoName').textContent = '';
    var tabLogin = h('button', { class: 'tab on' }, ['تسجيل الدخول']);
    var tabReg = h('button', { class: 'tab' }, ['حساب جديد']);
    var body = h('div');
    var card = h('div', { class: 'auth card' }, [
      h('div', { class: 'auth-hero' }, [h('div', { class: 'logo big' }, ['〽']), h('h1', { text: info.title }), h('p', { text: 'منصة تدريب واختبار على ترقيم موجات إليوت بثلاث درجات' })]),
      info.allowRegister ? h('div', { class: 'tabs' }, [tabLogin, tabReg]) : null,
      body
    ]);
    function login() {
      body.innerHTML = '';
      var u = h('input', { class: 'inp', placeholder: 'اسم المستخدم', autocomplete: 'username', dir: 'ltr' });
      var p = h('input', { class: 'inp', placeholder: 'الرمز السري', type: 'password', autocomplete: 'current-password', dir: 'ltr' });
      var b = h('button', { class: 'btn primary block' }, ['دخول']);
      var go = function () {
        UI.busy(b, true);
        API.call('login', { username: u.value, pin: p.value }).then(function (r) { API.setToken('s', r.token); me = r.student; afterLogin(); }, err).then(function () { UI.busy(b, false); });
      };
      b.onclick = go; p.onkeydown = function (e) { if (e.key === 'Enter') go(); };
      [u, p, b].forEach(function (x) { body.appendChild(x); });
      body.appendChild(h('p', { class: 'muted small', text: 'إذا أضافك المعلم فسيعطيك اسم المستخدم والرمز السري.' }));
    }
    function reg() {
      body.innerHTML = '';
      var n = h('input', { class: 'inp', placeholder: 'الاسم الكامل' });
      var u = h('input', { class: 'inp', placeholder: 'اسم المستخدم (إنجليزي بدون مسافات)', dir: 'ltr' });
      var g = h('input', { class: 'inp', placeholder: 'المجموعة / الدفعة (اختياري)' });
      var p = h('input', { class: 'inp', placeholder: 'رمز سري (4 خانات أو أكثر)', type: 'password', dir: 'ltr' });
      var b = h('button', { class: 'btn primary block' }, ['إنشاء الحساب']);
      b.onclick = function () {
        UI.busy(b, true);
        API.call('register', { name: n.value, username: u.value, group: g.value, pin: p.value }).then(function (r) { API.setToken('s', r.token); me = r.student; UI.toast('أهلًا ' + me.name); afterLogin(); }, err).then(function () { UI.busy(b, false); });
      };
      [n, u, g, p, b].forEach(function (x) { body.appendChild(x); });
    }
    tabLogin.onclick = function () { tabLogin.classList.add('on'); tabReg.classList.remove('on'); login(); };
    tabReg.onclick = function () { tabReg.classList.add('on'); tabLogin.classList.remove('on'); reg(); };
    login();
    app.appendChild(card);
  }

  function afterLogin() {
    $('#nav').classList.remove('hidden'); $('#logout').classList.remove('hidden');
    $('#whoName').textContent = me.name;
    route('home');
  }

  function route(v, arg) {
    if (v === 'home') viewHome();
    else if (v === 'practice') viewPractice();
    else if (v === 'results') viewResults();
    else if (v === 'ref') viewRef();
    else if (v === 'exam') startExam(arg);
  }

  /* --------------------------------------------------------------- الرئيسية */
  function viewHome() {
    clear(); setNav('home');
    var wrap = h('div', { class: 'page' });
    wrap.appendChild(h('h2', { text: 'أهلًا ' + me.name }));
    if (info.announcement) wrap.appendChild(h('div', { class: 'note' }, [info.announcement]));
    var list = h('div', { class: 'cards' }, [h('div', { class: 'muted', text: 'جارٍ التحميل…' })]);
    wrap.appendChild(h('h3', { text: 'الاختبارات المتاحة' }));
    wrap.appendChild(list);
    wrap.appendChild(h('div', { class: 'card hint-card' }, [
      h('h4', { text: 'كيف أُرقّم؟' }),
      h('div', { html: UI.degreeLegend() }),
      h('ol', { html: '<li>اختر <b>الدرجة</b> ثم <b>الأداة</b> (دافعة 12345، تصحيحية ABC، مثلث، مركّبة).</li><li>اضغط أعلى الشمعة لوضع العلامة على القمة، أو أسفلها للقاع. العلامات تتقدم تلقائيًا 1←2←3…</li><li>غيّر الفريم من الأعلى: الفريمات الكبيرة للدرجة الكبرى والصغيرة للدرجة الصغرى. العلامة تبقى مكانها الصحيح في كل الفريمات.</li><li>للحذف: الممحاة أو زر الفأرة الأيمن على العلامة. تراجع: Ctrl+Z.</li><li>في الاختبار: بعد الضغط على «التالي» لا يمكن الرجوع للشارت السابق.</li>' })
    ]));
    app.appendChild(wrap);
    API.call('exams', {}, 's').then(function (exams) {
      list.innerHTML = '';
      if (!exams.length) list.appendChild(h('div', { class: 'card muted' }, ['لا توجد اختبارات مفعّلة حاليًا. يمكنك التدرب من «التدريب الحر».']));
      exams.forEach(function (ex) {
        var last = ex.last, inProg = last && last.status === 'in_progress';
        var btn = h('button', { class: 'btn primary' }, [inProg ? 'متابعة الاختبار' : 'ابدأ الاختبار']);
        if (!ex.canStart) { btn.disabled = true; btn.textContent = 'تم التسليم'; }
        btn.onclick = function () { confirmStart(ex); };
        list.appendChild(h('div', { class: 'card exam-card' }, [
          h('h4', { text: ex.title }),
          ex.description ? h('p', { class: 'muted', text: ex.description }) : null,
          h('div', { class: 'meta', html: '<span>📈 ' + ex.chartsCount + ' شارت</span><span>⏱ ' + (ex.timeLimitMin ? ex.timeLimitMin + ' دقيقة' : 'بدون حد') + '</span><span>الدرجات: ' + ex.degrees.map(function (d) { return EW.displayLabel('1', d); }).join(' ') + '</span><span>الفريمات: ' + ex.timeframes.join('، ') + '</span>' }),
          last && !inProg ? h('div', { class: 'meta', html: 'آخر نتيجة: ' + UI.score(last.score) }) : null,
          btn
        ]));
      });
    }, err);
  }

  function confirmStart(ex) {
    UI.confirm('بدء: ' + ex.title,
      '<p>سيُعرض عليك <b>' + ex.chartsCount + '</b> شارت بالتتابع، مولّدة عشوائيًا لك.</p><ul><li>رقّم الموجات على الدرجات المطلوبة' + (ex.askPatternName ? ' واختر اسم النموذج الرئيسي' : '') + '.</li><li><b>لا يمكن الرجوع</b> لأي شارت بعد الضغط على «التالي».</li>' + (ex.timeLimitMin ? '<li>الوقت المسموح: ' + ex.timeLimitMin + ' دقيقة، ويُسلَّم تلقائيًا عند انتهائه.</li>' : '') + '</ul>',
      'ابدأ').then(function (ok) { if (ok) startExam(ex.id); });
  }

  /* --------------------------------------------------------------- الاختبار */
  function startExam(examId) {
    clear(); setNav('');
    app.appendChild(h('div', { class: 'loading-page' }, ['جارٍ تجهيز الشارت…']));
    API.call('start', { examId: examId }, 's').then(showExamState, function (e) { err(e); viewHome(); });
  }

  function draftKey(st) { return 'ewa_draft_' + st.attemptId + '_' + st.index; }

  function showExamState(st) {
    clear();
    window.onbeforeunload = function () { return 'الاختبار جارٍ'; };
    var isLast = st.index === st.total - 1;
    var draft = {};
    try { draft = JSON.parse(localStorage.getItem(draftKey(st)) || '{}'); } catch (e) {}
    var progress = h('div', { class: 'progress' });
    for (var i = 0; i < st.total; i++) progress.appendChild(h('span', { class: i < st.index ? 'done' : i === st.index ? 'cur' : '' }));
    var timer = h('div', { class: 'timer hidden' });
    var patSel = st.settings.askPatternName ? UI.patternSelect(draft.pattern) : null;
    var nextBtn = h('button', { class: 'btn primary' }, [isLast ? 'إرسال الاختبار ✓' : 'التالي ←']);
    var head = h('div', { class: 'exam-head' }, [
      h('div', { class: 'eh-title' }, [h('b', { text: st.examTitle }), h('span', { class: 'muted', text: '  ·  الشارت ' + (st.index + 1) + ' من ' + st.total }), progress]),
      h('div', { class: 'eh-actions' }, [timer, patSel ? h('label', { class: 'patlab' }, ['النموذج الرئيسي:', patSel]) : null, nextBtn])
    ]);
    var boardEl = h('div', { class: 'board-host' });
    var req = h('div', { class: 'req', html: 'المطلوب: ترقيم ' + st.settings.degrees.map(function (d) { return '<b style="color:' + EW.DEGREES[d].color + '">' + EW.DEGREES[d].ar + '</b>'; }).join(' و') + (st.settings.askPatternName ? ' + تسمية النموذج الرئيسي' : '') + '.' });
    app.appendChild(h('div', { class: 'exam-page' }, [head, req, boardEl]));

    var save = function (labels) {
      try { localStorage.setItem(draftKey(st), JSON.stringify({ labels: labels || board.getLabels(), pattern: patSel ? patSel.value : '' })); } catch (e) {}
    };
    board = new ChartBoard(boardEl, { onChange: function (l) { if (board) save(l); } });
    board.load(st.chart, { timeframes: st.settings.timeframes, defaultTf: st.settings.defaultTf, degrees: st.settings.degrees, labels: draft.labels || [] });
    if (patSel) patSel.onchange = function () { save(); };

    if (st.deadline) {
      var skew = Date.now() - st.serverNow;
      timer.classList.remove('hidden');
      var tick = function () {
        var left = Math.max(0, st.deadline + skew - Date.now());
        var m = Math.floor(left / 60000), s = Math.floor(left % 60000 / 1000);
        timer.textContent = '⏱ ' + m + ':' + (s < 10 ? '0' : '') + s;
        timer.classList.toggle('warn', left < 120000);
        if (left <= 0) { clearInterval(timerInt); timerInt = null; submit(true); }
      };
      tick(); timerInt = setInterval(tick, 1000);
    }

    function submit(auto) {
      var labels = board.getLabels();
      UI.busy(nextBtn, true);
      API.call('answer', { attemptId: st.attemptId, index: st.index, labels: labels, pattern: patSel ? patSel.value : '' }, 's').then(function (r) {
        try { localStorage.removeItem(draftKey(st)); } catch (e) {}
        if (r.done) showDone(r.result, r.late);
        else showExamState(r.state);
      }, function (e) { UI.busy(nextBtn, false); err(e); if (/تسليم|انتهى/.test(e.message)) viewResults(); });
    }
    nextBtn.onclick = function () {
      var labels = board.getLabels();
      var warn = '';
      st.settings.degrees.forEach(function (d) { if (!labels.some(function (x) { return x.d === d; })) warn += '<li>لم تضع أي علامة على <b>' + EW.DEGREES[d].ar + '</b>.</li>'; });
      if (patSel && !patSel.value) warn += '<li>لم تختر اسم النموذج الرئيسي.</li>';
      UI.confirm(isLast ? 'إرسال الاختبار' : 'الانتقال للشارت التالي',
        (warn ? '<ul class="warnlist">' + warn + '</ul>' : '') + '<p>' + (isLast ? 'سيتم إرسال إجاباتك للتصحيح.' : 'لن تتمكن من الرجوع لهذا الشارت بعد الانتقال.') + '</p>',
        isLast ? 'إرسال' : 'التالي').then(function (ok) { if (ok) submit(false); });
    };
  }

  function showDone(res, late) {
    clear();
    var card = h('div', { class: 'card done-card' }, [
      h('div', { class: 'big-icon', text: '✓' }),
      h('h2', { text: late ? 'انتهى الوقت وتم تسليم الاختبار' : 'تم إرسال الاختبار' }),
      h('div', { html: res.score != null ? '<p>نتيجتك:</p><div class="big-score">' + UI.score(res.score) + '</div>' : '<p>إجاباتك وصلت للمعلم، وستظهر النتيجة بعد التصحيح في «نتائجي».</p>' }),
      h('div', { class: 'row-actions' }, [
        res.canReview ? h('button', { class: 'btn primary', onclick: function () { viewReview(res.attemptId, 0); } }, ['مراجعة الإجابات']) : null,
        h('button', { class: 'btn', onclick: function () { viewHome(); } }, ['الرئيسية'])
      ])
    ]);
    app.appendChild(h('div', { class: 'page center' }, [card]));
  }

  /* ---------------------------------------------------------------- النتائج */
  function viewResults() {
    clear(); setNav('results');
    var wrap = h('div', { class: 'page' }, [h('h2', { text: 'نتائجي' })]);
    var box = h('div', { text: 'جارٍ التحميل…', class: 'muted' });
    wrap.appendChild(box); app.appendChild(wrap);
    API.call('results', {}, 's').then(function (rows) {
      box.innerHTML = '';
      if (!rows.length) { box.textContent = 'لا توجد نتائج بعد.'; return; }
      var tb = h('tbody');
      rows.forEach(function (r) {
        tb.appendChild(h('tr', {}, [
          h('td', { text: r.examTitle }), h('td', { text: UI.fmtDate(r.finishedAt) }),
          h('td', { html: UI.score(r.score) }), h('td', { text: r.note || '' }),
          h('td', {}, [r.canReview ? h('button', { class: 'btn xs', onclick: function () { viewReview(r.attemptId, 0); } }, ['مراجعة']) : h('span', { class: 'muted', text: '—' })])
        ]));
      });
      box.appendChild(h('table', { class: 'tbl' }, [h('thead', { html: '<tr><th>الاختبار</th><th>التاريخ</th><th>الدرجة</th><th>ملاحظة المعلم</th><th></th></tr>' }), tb]));
    }, err);
  }

  function viewReview(attemptId, index) {
    clear(); setNav('results');
    app.appendChild(h('div', { class: 'loading-page' }, ['جارٍ التحميل…']));
    API.call('review', { attemptId: attemptId, index: index }, 's').then(function (r) {
      clear();
      var nav = h('div', { class: 'rev-nav' });
      for (var i = 0; i < r.total; i++) (function (i) {
        nav.appendChild(h('button', { class: 'btn xs' + (i === r.index ? ' primary' : ''), onclick: function () { viewReview(attemptId, i); } }, ['شارت ' + (i + 1)]));
      })(i);
      var boardEl = h('div', { class: 'board-host' });
      var side = h('div', { class: 'rev-side' }, [
        h('h4', { html: 'درجة هذا الشارت: ' + UI.score(r.chartScore) }),
        r.chartNote ? h('div', { class: 'note', text: 'ملاحظة المعلم: ' + r.chartNote }) : null,
        h('div', { html: UI.gradeSummary(r.grade, r.settings) }),
        h('div', { html: UI.refCard(r.chart.rootType) })
      ]);
      app.appendChild(h('div', { class: 'exam-page' }, [
        h('div', { class: 'exam-head' }, [h('div', { class: 'eh-title' }, [h('b', { text: 'مراجعة الإجابات' }), h('span', { class: 'muted', html: ' · الدرجة النهائية: ' + UI.score(r.attempt.finalScore) })]), nav]),
        h('div', { class: 'split' }, [boardEl, side])
      ]));
      board = new ChartBoard(boardEl, { readOnly: true });
      board.load(r.chart, { timeframes: r.chart.timeframes, defaultTf: r.chart.defaultTf, labels: r.answer.labels });
      board.setReview(r.chart.key.filter(function (k) { return r.settings.degrees.indexOf(k.d) >= 0; }), r.grade.marks);
    }, function (e) { err(e); viewResults(); });
  }

  /* ------------------------------------------------------------ التدريب الحر */
  function viewPractice(seed) {
    clear(); setNav('practice');
    var ps = info.practice;
    seed = seed || ('p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    var chart = EW.generateChart(seed, ps);
    var patSel = ps.askPatternName ? UI.patternSelect('') : null;
    var check = h('button', { class: 'btn primary' }, ['تحقّق من إجابتي']);
    var next = h('button', { class: 'btn' }, ['شارت جديد ↻']);
    var reveal = h('button', { class: 'btn ghost' }, ['أظهر الحل']);
    var side = h('div', { class: 'rev-side hidden' });
    var boardEl = h('div', { class: 'board-host' });
    app.appendChild(h('div', { class: 'exam-page' }, [
      h('div', { class: 'exam-head' }, [
        h('div', { class: 'eh-title' }, [h('b', { text: 'التدريب الحر' }), h('span', { class: 'muted', text: ' · شارت عشوائي — لا يُحتسب في الدرجات' })]),
        h('div', { class: 'eh-actions' }, [patSel ? h('label', { class: 'patlab' }, ['النموذج الرئيسي:', patSel]) : null, check, reveal, next])
      ]),
      h('div', { class: 'req', html: 'رقّم ' + ps.degrees.map(function (d) { return '<b style="color:' + EW.DEGREES[d].color + '">' + EW.DEGREES[d].ar + '</b>'; }).join(' و') + ' ثم اضغط «تحقّق».' }),
      h('div', { class: 'split' }, [boardEl, side])
    ]));
    board = new ChartBoard(boardEl, {});
    board.load(EW.publicChart(chart), { timeframes: ps.timeframes, defaultTf: ps.defaultTf, degrees: ps.degrees });
    var showResult = function (revealOnly) {
      var g = EW.grade(chart, { labels: board.getLabels(), pattern: patSel ? patSel.value : '' }, ps);
      var labels = board.getLabels();
      var b2el = boardEl;
      board.destroy();
      board = new ChartBoard(b2el, { readOnly: true });
      board.load(EW.publicChart(chart), { timeframes: ps.timeframes, defaultTf: ps.defaultTf, labels: labels });
      board.setReview(chart.key.filter(function (k) { return ps.degrees.indexOf(k.d) >= 0; }), g.marks);
      side.classList.remove('hidden');
      side.innerHTML = '';
      if (!revealOnly) {
        side.appendChild(h('h4', { html: 'نتيجتك: ' + UI.score(g.score) }));
        side.appendChild(h('div', { html: UI.gradeSummary(g, ps) }));
      } else side.appendChild(h('h4', { text: 'الحل الصحيح' }));
      side.appendChild(h('div', { html: '<p class="muted small">الإطارات المنقّطة = الترقيم الصحيح. الأخضر = علامتك الصحيحة، الأحمر = خطأ.</p>' }));
      side.appendChild(h('div', { html: UI.refCard(chart.rootType) }));
      check.disabled = true; reveal.disabled = true; if (patSel) patSel.disabled = true;
    };
    check.onclick = function () { showResult(false); };
    reveal.onclick = function () { UI.confirm('إظهار الحل', 'سيُعرض الترقيم الصحيح لهذا الشارت.', 'أظهر').then(function (ok) { if (ok) showResult(true); }); };
    next.onclick = function () { viewPractice(); };
  }

  /* ------------------------------------------------------------ مرجع النماذج */
  function viewRef() {
    clear(); setNav('ref');
    var wrap = h('div', { class: 'page' }, [h('h2', { text: 'مرجع نماذج إليوت (14 نموذجًا)' }), h('div', { html: UI.degreeLegend() })]);
    var grid = h('div', { class: 'ref-grid' });
    EW.PATTERN_KEYS.forEach(function (k) { grid.appendChild(h('div', { class: 'card', html: UI.refCard(k) })); });
    wrap.appendChild(grid);
    app.appendChild(wrap);
  }

  /* ------------------------------------------------------------------ بدء */
  document.querySelectorAll('.navbtn').forEach(function (b) { b.onclick = function () { route(b.getAttribute('data-go')); }; });
  $('#logout').onclick = function () { API.setToken('s', null); me = null; viewAuth(); };
  if (!API.remote) $('#localBanner').classList.remove('hidden');
  API.call('info').then(function (i) {
    info = i;
    info.practice = EW.normalizeSettings(info.practice);
    $('#siteTitle').textContent = i.title; document.title = i.title + ' — منصة الطالب';
    if (API.hasToken('s')) {
      API.call('me', {}, 's').then(function (m) { me = m; afterLogin(); }, function () { viewAuth(); });
    } else viewAuth();
  }, function (e) { app.innerHTML = ''; app.appendChild(h('div', { class: 'card page' }, ['تعذّر الاتصال بالخادم: ' + e.message])); });
})();
