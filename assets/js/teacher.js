/* لوحة المعلم */
(function () {
  'use strict';
  var $ = UI.$, app = $('#app'), board = null, info = null;
  function clear() { if (board) { board.destroy(); board = null; } app.innerHTML = ''; }
  function err(e) { UI.toast(e.message || String(e), 'err'); }
  function T(action, payload) { return API.call(action, payload || {}, 't'); }
  function setNav(v) { document.querySelectorAll('.navbtn').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-go') === v); }); }
  function page(title, actions) {
    clear();
    var p = h('div', { class: 'page wide' }, [h('div', { class: 'page-head' }, [h('h2', { text: title }), h('div', { class: 'row-actions' }, actions || [])])]);
    app.appendChild(p);
    return p;
  }
  function studentLink() { return location.href.replace(/teacher\.html.*$/, '').replace(/[#?].*$/, ''); }

  /* ---------------------------------------------------------------- الدخول */
  function viewLogin() {
    clear(); $('#nav').classList.add('hidden'); $('#logout').classList.add('hidden');
    var p = h('input', { class: 'inp', type: 'password', placeholder: 'كلمة مرور المعلم', dir: 'ltr', autocomplete: 'current-password' });
    var b = h('button', { class: 'btn primary block' }, ['دخول']);
    var go = function () {
      UI.busy(b, true);
      API.call('teacherLogin', { password: p.value }).then(function (r) { API.setToken('t', r.token); afterLogin(); }, err).then(function () { UI.busy(b, false); });
    };
    b.onclick = go; p.onkeydown = function (e) { if (e.key === 'Enter') go(); };
    app.appendChild(h('div', { class: 'auth card' }, [h('div', { class: 'auth-hero' }, [h('div', { class: 'logo big' }, ['〽']), h('h1', { text: 'لوحة المعلم' })]), p, b]));
    p.focus();
  }
  function afterLogin() { $('#nav').classList.remove('hidden'); $('#logout').classList.remove('hidden'); route('overview'); }
  function route(v) {
    setNav(v);
    ({ overview: viewOverview, students: viewStudents, exams: viewExams, subs: viewSubs, settings: viewSettings })[v]();
  }

  /* ------------------------------------------------------------ نظرة عامة */
  function viewOverview() {
    var p = page('نظرة عامة');
    var stats = h('div', { class: 'stats' }, ['…']);
    p.appendChild(stats);
    p.appendChild(h('div', { class: 'card' }, [
      h('h4', { text: 'رابط الطلاب' }),
      h('div', { class: 'copyrow' }, [h('input', { class: 'inp', value: studentLink(), readonly: 'readonly', dir: 'ltr' }),
        h('button', { class: 'btn', onclick: function () { navigator.clipboard.writeText(studentLink()).then(function () { UI.toast('تم النسخ'); }); } }, ['نسخ'])]),
      h('p', { class: 'muted small', text: 'شارك هذا الرابط مع الطلاب. لوحة المعلم على teacher.html ولا تظهر لهم.' })
    ]));
    p.appendChild(h('div', { class: 'card' }, [h('h4', { text: 'خطوات سريعة' }), h('ol', { html: '<li>أضف الطلاب من «الطلاب» أو اسمح بالتسجيل الذاتي من «الإعدادات».</li><li>أنشئ اختبارًا من «الاختبارات»: اختر الفريمات والدرجات والنماذج وطريقة التصحيح، ثم فعّله.</li><li>تابع التسليمات من «التسليمات والتصحيح»: راجع ترقيم الطالب فوق الحل الصحيح، عدّل الدرجة وأضف ملاحظتك، ثم انشر النتيجة.</li>' })]));
    T('t.overview').then(function (o) {
      stats.innerHTML = '';
      [['الطلاب', o.students], ['الاختبارات', o.exams], ['بانتظار التصحيح', o.pending], ['جارية الآن', o.inProgress], ['مصحّحة', o.graded]].forEach(function (x) {
        stats.appendChild(h('div', { class: 'stat' }, [h('b', { text: String(x[1]) }), h('span', { text: x[0] })]));
      });
    }, err);
  }

  /* ---------------------------------------------------------------- الطلاب */
  function viewStudents() {
    var p = page('الطلاب', [
      h('button', { class: 'btn primary', onclick: addStudent }, ['+ إضافة طالب']),
      h('button', { class: 'btn', onclick: bulkAdd }, ['إضافة مجموعة'])
    ]);
    var box = h('div', { class: 'muted', text: 'جارٍ التحميل…' });
    p.appendChild(box);
    T('t.students').then(function (list) {
      box.innerHTML = '';
      if (!list.length) { box.textContent = 'لا يوجد طلاب بعد.'; return; }
      var tb = h('tbody');
      list.forEach(function (s) {
        tb.appendChild(h('tr', { class: s.active ? '' : 'dim' }, [
          h('td', { text: s.name }), h('td', { text: s.username, dir: 'ltr' }), h('td', { text: s.group || '—' }),
          h('td', { text: String(s.graded) }), h('td', { html: s.avg == null ? '—' : UI.score(s.avg) }), h('td', { text: UI.fmtDate(s.createdAt) }),
          h('td', { class: 'acts' }, [
            h('button', { class: 'btn xs', onclick: function () { resetPin(s); } }, ['رمز جديد']),
            h('button', { class: 'btn xs', onclick: function () { T('t.updateStudent', { id: s.id, active: !s.active }).then(viewStudents, err); } }, [s.active ? 'إيقاف' : 'تفعيل']),
            h('button', { class: 'btn xs danger', onclick: function () { UI.confirm('حذف ' + s.name, 'سيُحذف الطالب وكل محاولاته نهائيًا.', 'حذف', true).then(function (ok) { if (ok) T('t.deleteStudent', { id: s.id }).then(viewStudents, err); }); } }, ['حذف'])
          ])
        ]));
      });
      box.appendChild(h('table', { class: 'tbl' }, [h('thead', { html: '<tr><th>الاسم</th><th>اسم المستخدم</th><th>المجموعة</th><th>اختبارات مصححة</th><th>المتوسط</th><th>التسجيل</th><th></th></tr>' }), tb]));
    }, err);
  }
  function showCreds(rows) {
    var txt = rows.map(function (r) { return r.name + ' — المستخدم: ' + r.username + ' — الرمز: ' + r.pin; }).join('\n') + '\nرابط المنصة: ' + studentLink();
    var ta = h('textarea', { class: 'inp', rows: Math.min(12, rows.length + 2), dir: 'auto' }); ta.value = txt;
    var body = h('div', {}, [h('p', { text: 'احفظ هذه البيانات وأرسلها للطلاب — الرمز لا يُعرض مرة أخرى:' }), ta,
      h('button', { class: 'btn xs', onclick: function () { navigator.clipboard.writeText(txt).then(function () { UI.toast('تم النسخ'); }); } }, ['نسخ الكل'])]);
    return UI.modal('بيانات الدخول', body);
  }
  function addStudent() {
    var n = h('input', { class: 'inp', placeholder: 'اسم الطالب' });
    var u = h('input', { class: 'inp', placeholder: 'اسم المستخدم (إنجليزي)', dir: 'ltr' });
    var g = h('input', { class: 'inp', placeholder: 'المجموعة (اختياري)' });
    var pin = h('input', { class: 'inp', placeholder: 'الرمز السري (اتركه فارغًا للتوليد)', dir: 'ltr' });
    UI.modal('إضافة طالب', h('div', { class: 'stack' }, [n, u, g, pin]), [{ text: 'إلغاء', value: false }, { text: 'إضافة', value: true, cls: 'primary' }]).then(function (ok) {
      if (!ok) return;
      T('t.addStudent', { name: n.value, username: u.value, group: g.value, pin: pin.value }).then(function (r) {
        showCreds([{ name: r.student.name, username: r.student.username, pin: r.pin }]).then(viewStudents);
      }, err);
    });
  }
  function bulkAdd() {
    var ta = h('textarea', { class: 'inp', rows: 8, placeholder: 'سطر لكل طالب:\nusername,الاسم الكامل,المجموعة\nali01,علي أحمد,الدفعة 1', dir: 'auto' });
    UI.modal('إضافة مجموعة طلاب', h('div', {}, [ta]), [{ text: 'إلغاء', value: false }, { text: 'إضافة', value: true, cls: 'primary' }]).then(function (ok) {
      if (!ok) return;
      var lines = ta.value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean), out = [], errs = [];
      var next = function (i) {
        if (i >= lines.length) {
          if (errs.length) UI.toast(errs.join(' | '), 'err');
          if (out.length) showCreds(out).then(viewStudents); else viewStudents();
          return;
        }
        var parts = lines[i].split(/[,،\t]/).map(function (x) { return x.trim(); });
        T('t.addStudent', { username: parts[0], name: parts[1] || parts[0], group: parts[2] || '' }).then(function (r) {
          out.push({ name: r.student.name, username: r.student.username, pin: r.pin }); next(i + 1);
        }, function (e) { errs.push(parts[0] + ': ' + e.message); next(i + 1); });
      };
      next(0);
    });
  }
  function resetPin(s) {
    UI.confirm('رمز جديد لـ ' + s.name, 'سيُولَّد رمز سري جديد ويتوقف الرمز القديم.', 'توليد').then(function (ok) {
      if (ok) T('t.updateStudent', { id: s.id, resetPin: true }).then(function (r) { showCreds([{ name: s.name, username: s.username, pin: r.pin }]); }, err);
    });
  }

  /* ------------------------------------------------------------- الاختبارات */
  function viewExams() {
    var p = page('الاختبارات', [h('button', { class: 'btn primary', onclick: function () { editExam(null); } }, ['+ اختبار جديد'])]);
    var box = h('div', { class: 'cards' }, ['…']);
    p.appendChild(box);
    T('t.exams').then(function (list) {
      box.innerHTML = '';
      if (!list.length) box.appendChild(h('div', { class: 'card muted' }, ['لا توجد اختبارات. أنشئ أول اختبار.']));
      list.forEach(function (ex) {
        var s = ex.settings;
        box.appendChild(h('div', { class: 'card exam-card' + (ex.active ? '' : ' dim') }, [
          h('div', { class: 'card-top' }, [h('h4', { text: ex.title }), h('span', { class: 'pill ' + (ex.active ? 'on' : ''), text: ex.active ? 'مفعّل' : 'متوقف' })]),
          h('div', { class: 'meta', html: '<span>📈 ' + s.chartsCount + ' شارت</span><span>⏱ ' + (s.timeLimitMin || '∞') + ' د</span><span>الفريمات: ' + s.timeframes.join('، ') + '</span><span>الدرجات: ' + s.degrees.join('، ') + '</span><span>التصحيح: ' + ({ auto: 'تلقائي', auto_hidden: 'تلقائي مخفي', manual: 'يدوي' })[s.gradingMode] + '</span><span>النماذج: ' + s.patterns.length + '/14</span><span>المحاولات: ' + ex.attemptsCount + '</span>' }),
          h('div', { class: 'row-actions' }, [
            h('button', { class: 'btn xs', onclick: function () { editExam(ex); } }, ['تعديل']),
            h('button', { class: 'btn xs', onclick: function () { T('t.saveExam', Object.assign({}, ex, { active: !ex.active })).then(viewExams, err); } }, [ex.active ? 'إيقاف' : 'تفعيل']),
            h('button', { class: 'btn xs', onclick: function () { previewChart(s); } }, ['معاينة شارت']),
            h('button', { class: 'btn xs', onclick: function () { route('subs'); setTimeout(function () { var f = $('#examFilter'); if (f) { f.value = ex.id; f.onchange(); } }, 50); } }, ['التسليمات']),
            h('button', { class: 'btn xs danger', onclick: function () { UI.confirm('حذف الاختبار', 'سيُحذف الاختبار وكل محاولات الطلاب عليه.', 'حذف', true).then(function (ok) { if (ok) T('t.deleteExam', { id: ex.id }).then(viewExams, err); }); } }, ['حذف'])
          ])
        ]));
      });
    }, err);
  }
  function editExam(ex) {
    var p = page(ex ? 'تعديل الاختبار' : 'اختبار جديد');
    var title = h('input', { class: 'inp', placeholder: 'عنوان الاختبار', value: ex ? ex.title : '' });
    var desc = h('textarea', { class: 'inp', rows: 2, placeholder: 'وصف أو تعليمات (اختياري)' }); desc.value = ex ? ex.description || '' : '';
    var maxA = h('input', { class: 'inp sm', type: 'number', min: 1, max: 20, value: ex ? ex.maxAttempts || 1 : 1 });
    var act = h('input', { type: 'checkbox' }); act.checked = ex ? ex.active : true;
    var card = h('div', { class: 'card' }, [
      h('div', { class: 'frow' }, [h('label', { text: 'العنوان' }), h('div', { class: 'fctl' }, [title])]),
      h('div', { class: 'frow' }, [h('label', { text: 'الوصف' }), h('div', { class: 'fctl' }, [desc])]),
      h('div', { class: 'frow' }, [h('label', { text: 'عدد المحاولات لكل طالب' }), h('div', { class: 'fctl' }, [maxA])]),
      h('div', { class: 'frow' }, [h('label', { text: 'الحالة' }), h('div', { class: 'fctl' }, [h('label', { class: 'chk' }, [act, ' مفعّل ويظهر للطلاب'])])])
    ]);
    p.appendChild(card);
    var sc = h('div', { class: 'card' });
    p.appendChild(sc);
    var form = UI.settingsForm(sc, ex ? ex.settings : {}, 'exam');
    p.appendChild(h('div', { class: 'row-actions sticky-actions' }, [
      h('button', { class: 'btn', onclick: viewExams }, ['إلغاء']),
      h('button', { class: 'btn', onclick: function () { try { previewChart(form.get()); } catch (e) { err(e); } } }, ['معاينة شارت بهذه الإعدادات']),
      h('button', { class: 'btn primary', onclick: function () {
        var s; try { s = form.get(); } catch (e) { return err(e); }
        T('t.saveExam', { id: ex ? ex.id : null, title: title.value, description: desc.value, maxAttempts: +maxA.value, active: act.checked, settings: s }).then(function () { UI.toast('تم الحفظ'); viewExams(); }, err);
      } }, ['حفظ الاختبار'])
    ]));
  }
  function previewChart(settings) {
    var seed = 'pv' + Date.now();
    var chart = EW.generateChart(seed, settings);
    var host = h('div', { class: 'board-host modal-board' });
    var body = h('div', {}, [h('p', { html: 'النموذج الرئيسي: <b>' + EW.PATTERNS[chart.rootType].ar + '</b> — الإطارات المنقّطة هي مفتاح الإجابة (الذي يصحح عليه النظام).' }), host]);
    var bg = h('div', { class: 'modal-bg' });
    var close = function () { if (pv) pv.destroy(); bg.remove(); };
    bg.appendChild(h('div', { class: 'modal xl' }, [h('h3', { text: 'معاينة شارت' }), body, h('div', { class: 'modal-foot' }, [
      h('button', { class: 'btn', onclick: function () { close(); previewChart(settings); } }, ['شارت آخر']),
      h('button', { class: 'btn primary', onclick: close }, ['إغلاق'])])]));
    document.body.appendChild(bg);
    var pv = new ChartBoard(host, { readOnly: true, showKeyToggle: true });
    pv.load(chart, { timeframes: chart.timeframes, defaultTf: chart.defaultTf, labels: [] });
    pv.setReview(chart.key.filter(function (k) { return EW.normalizeSettings(settings).degrees.indexOf(k.d) >= 0; }), null);
  }

  /* -------------------------------------------------------- التسليمات */
  var subsFilter = { exam: '', status: '' };
  function viewSubs() {
    var p = page('التسليمات والتصحيح', [h('button', { class: 'btn', onclick: exportCsv }, ['تصدير CSV'])]);
    var exSel = h('select', { class: 'inp', id: 'examFilter' }, [h('option', { value: '', text: 'كل الاختبارات' })]);
    var stSel = h('select', { class: 'inp' }, [h('option', { value: '', text: 'كل الحالات' }), h('option', { value: 'submitted', text: 'بانتظار التصحيح' }), h('option', { value: 'graded', text: 'مصحّح ومنشور' }), h('option', { value: 'in_progress', text: 'جارٍ' })]);
    p.appendChild(h('div', { class: 'filters' }, [exSel, stSel]));
    var box = h('div', {}, ['…']);
    p.appendChild(box);
    var rows = [];
    var render = function () {
      subsFilter.exam = exSel.value; subsFilter.status = stSel.value;
      var list = rows.filter(function (r) { return (!exSel.value || r.examId === exSel.value) && (!stSel.value || r.status === stSel.value); });
      box.innerHTML = '';
      if (!list.length) { box.appendChild(h('div', { class: 'muted', text: 'لا توجد تسليمات.' })); return; }
      var tb = h('tbody');
      list.forEach(function (r) {
        tb.appendChild(h('tr', {}, [
          h('td', { text: r.studentName }), h('td', { text: r.examTitle }), h('td', { text: UI.fmtDate(r.startedAt) }),
          h('td', { html: '<span class="pill ' + r.status + '">' + UI.statusAr[r.status] + (r.status === 'in_progress' ? ' ' + r.current + '/' + r.total : '') + '</span>' }),
          h('td', { html: r.autoScore == null ? '—' : r.autoScore + '%' }),
          h('td', { html: r.finalScore == null ? '—' : UI.score(r.finalScore) + (r.published ? '' : ' <small class="muted">(غير منشورة)</small>') }),
          h('td', { class: 'acts' }, [
            r.status !== 'in_progress' ? h('button', { class: 'btn xs primary', onclick: function () { viewGrade(r.id, 0); } }, ['تصحيح / مراجعة']) :
              h('button', { class: 'btn xs', onclick: function () { UI.confirm('إنهاء المحاولة', 'سيُسلَّم الاختبار الآن بما أجابه الطالب.', 'إنهاء').then(function (ok) { if (ok) T('t.forceFinish', { attemptId: r.id }).then(viewSubs, err); }); } }, ['إنهاء الآن']),
            h('button', { class: 'btn xs danger', title: 'حذف المحاولة يسمح للطالب بإعادة الاختبار', onclick: function () { UI.confirm('حذف المحاولة', 'ستُحذف المحاولة ويستطيع الطالب إعادة الاختبار.', 'حذف', true).then(function (ok) { if (ok) T('t.deleteAttempt', { attemptId: r.id }).then(viewSubs, err); }); } }, ['حذف/إعادة'])
          ])
        ]));
      });
      box.appendChild(h('table', { class: 'tbl' }, [h('thead', { html: '<tr><th>الطالب</th><th>الاختبار</th><th>البدء</th><th>الحالة</th><th>التلقائي</th><th>النهائي</th><th></th></tr>' }), tb]));
    };
    exSel.onchange = render; stSel.onchange = render;
    Promise.all([T('t.exams'), T('t.attempts')]).then(function (res) {
      res[0].forEach(function (e) { exSel.appendChild(h('option', { value: e.id, text: e.title })); });
      exSel.value = subsFilter.exam; stSel.value = subsFilter.status;
      rows = res[1]; render();
    }, err);
  }
  function exportCsv() {
    T('t.attempts').then(function (rows) {
      var head = ['الطالب', 'اسم المستخدم', 'الاختبار', 'الحالة', 'البدء', 'الانتهاء', 'الدرجة التلقائية', 'الدرجة النهائية', 'منشورة', 'ملاحظة'];
      var q = function (v) { v = v == null ? '' : String(v); return '"' + v.replace(/"/g, '""') + '"'; };
      var csv = '\ufeff' + [head.map(q).join(',')].concat(rows.map(function (r) {
        return [r.studentName, r.username, r.examTitle, UI.statusAr[r.status], UI.fmtDate(r.startedAt), UI.fmtDate(r.finishedAt), r.autoScore, r.finalScore, r.published ? 'نعم' : 'لا', r.note].map(q).join(',');
      })).join('\n');
      var a = h('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })), download: 'elliott-results.csv' });
      document.body.appendChild(a); a.click(); a.remove();
    }, err);
  }

  function viewGrade(attemptId, index) {
    clear(); setNav('subs');
    app.appendChild(h('div', { class: 'loading-page' }, ['جارٍ تحميل الشارت…']));
    T('t.attemptChart', { attemptId: attemptId, index: index }).then(function (r) {
      clear();
      var nav = h('div', { class: 'rev-nav' });
      for (var i = 0; i < r.total; i++) (function (i) {
        nav.appendChild(h('button', { class: 'btn xs' + (i === r.index ? ' primary' : ''), onclick: function () { viewGrade(attemptId, i); } }, ['شارت ' + (i + 1)]));
      })(i);
      var boardEl = h('div', { class: 'board-host' });
      var chartScore = h('input', { class: 'inp sm', type: 'number', min: 0, max: 100, step: 0.5, value: r.chartScore });
      var chartNote = h('textarea', { class: 'inp', rows: 2, placeholder: 'ملاحظة على هذا الشارت (تظهر للطالب في المراجعة)' }); chartNote.value = r.chartNote;
      var finalScore = h('input', { class: 'inp sm', type: 'number', min: 0, max: 100, step: 0.5, value: r.attempt.finalScore != null ? r.attempt.finalScore : r.attempt.autoScore });
      var note = h('textarea', { class: 'inp', rows: 2, placeholder: 'ملاحظة عامة للطالب' }); note.value = r.attempt.note;
      var pub = h('input', { type: 'checkbox' }); pub.checked = r.attempt.published;
      var side = h('div', { class: 'rev-side' }, [
        h('div', { class: 'who-card', html: '<b>' + UI.esc(r.student.name) + '</b> <span class="muted" dir="ltr">@' + UI.esc(r.student.username) + '</span><br>الدرجة التلقائية للمحاولة: <b>' + r.attempt.autoScore + '%</b>' }),
        h('h4', { html: 'الشارت ' + (r.index + 1) + ' — التلقائي: ' + UI.score(r.grade.score) }),
        r.answer.empty ? h('div', { class: 'note warn', text: 'لم يُرسل الطالب إجابة لهذا الشارت (انتهاء الوقت أو تخطٍّ).' }) : null,
        h('div', { html: UI.gradeSummary(r.grade, r.settings) }),
        h('div', { class: 'frow' }, [h('label', { text: 'درجة هذا الشارت' }), h('div', { class: 'fctl' }, [chartScore])]),
        chartNote,
        h('button', { class: 'btn', onclick: function () {
          T('t.gradeChart', { attemptId: attemptId, index: r.index, score: chartScore.value, note: chartNote.value }).then(function (x) { finalScore.value = x.suggested; UI.toast('حُفظت درجة الشارت — المتوسط المقترح ' + x.suggested + '%'); }, err);
        } }, ['حفظ درجة الشارت']),
        h('hr'),
        h('h4', { text: 'النتيجة النهائية للمحاولة' }),
        h('div', { class: 'frow' }, [h('label', { text: 'الدرجة النهائية' }), h('div', { class: 'fctl' }, [finalScore])]),
        note,
        h('label', { class: 'chk' }, [pub, ' نشر النتيجة للطالب']),
        h('button', { class: 'btn primary', onclick: function () {
          T('t.gradeAttempt', { attemptId: attemptId, finalScore: finalScore.value, note: note.value, publish: pub.checked }).then(function () { UI.toast('تم الحفظ'); }, err);
        } }, ['حفظ النتيجة']),
        h('details', {}, [h('summary', { text: 'مرجع النموذج: ' + EW.PATTERNS[r.chart.rootType].ar }), h('div', { html: UI.refCard(r.chart.rootType) })])
      ]);
      app.appendChild(h('div', { class: 'exam-page' }, [
        h('div', { class: 'exam-head' }, [h('div', { class: 'eh-title' }, [h('button', { class: 'btn xs', onclick: viewSubs }, ['→ رجوع']), h('b', { text: ' تصحيح: ' + r.student.name })]), nav]),
        h('div', { class: 'req', html: 'النموذج الصحيح: <b>' + EW.PATTERNS[r.chart.rootType].ar + '</b>' + (r.answer.pattern ? ' · اختيار الطالب: <b>' + (EW.PATTERNS[r.answer.pattern] || {}).ar + '</b>' : '') + ' · الإطارات المنقّطة = الحل، الأخضر/الأحمر = ترقيم الطالب.' }),
        h('div', { class: 'split' }, [boardEl, side])
      ]));
      board = new ChartBoard(boardEl, { readOnly: true });
      board.load(r.chart, { timeframes: r.chart.timeframes, defaultTf: r.chart.defaultTf, labels: r.answer.labels });
      board.setReview(r.chart.key.filter(function (k) { return r.settings.degrees.indexOf(k.d) >= 0; }), r.grade.marks);
    }, function (e) { err(e); viewSubs(); });
  }

  /* ---------------------------------------------------------------- الإعدادات */
  function viewSettings() {
    var p = page('الإعدادات');
    T('t.getSettings').then(function (s) {
      var title = h('input', { class: 'inp', value: s.title });
      var reg = h('input', { type: 'checkbox' }); reg.checked = s.allowRegister;
      var ann = h('textarea', { class: 'inp', rows: 2, placeholder: 'إعلان يظهر للطلاب في الصفحة الرئيسية' }); ann.value = s.announcement;
      var pw = h('input', { class: 'inp', type: 'password', placeholder: 'اتركه فارغًا لعدم التغيير', dir: 'ltr' });
      p.appendChild(h('div', { class: 'card' }, [
        h('h4', { text: 'عام' }),
        h('div', { class: 'frow' }, [h('label', { text: 'اسم المنصة' }), h('div', { class: 'fctl' }, [title])]),
        h('div', { class: 'frow' }, [h('label', { text: 'التسجيل الذاتي' }), h('div', { class: 'fctl' }, [h('label', { class: 'chk' }, [reg, ' اسمح للطلاب بإنشاء حساب بأنفسهم'])])]),
        h('div', { class: 'frow' }, [h('label', { text: 'إعلان' }), h('div', { class: 'fctl' }, [ann])]),
        h('div', { class: 'frow' }, [h('label', { text: 'كلمة مرور جديدة للمعلم' }), h('div', { class: 'fctl' }, [pw])])
      ]));
      var pc = h('div', { class: 'card' }, [h('h4', { text: 'إعدادات التدريب الحر' }), h('p', { class: 'muted small', text: 'هذه الإعدادات تتحكم بالشارتات التي يتدرب عليها الطلاب خارج الاختبارات (التصحيح فوري ولا يُحتسب).' })]);
      p.appendChild(pc);
      var form = UI.settingsForm(pc, s.practice, 'practice');
      p.appendChild(h('div', { class: 'row-actions sticky-actions' }, [h('button', { class: 'btn primary', onclick: function () {
        var pr; try { pr = form.get(); } catch (e) { return err(e); }
        T('t.saveSettings', { title: title.value, allowRegister: reg.checked, announcement: ann.value, practice: pr, newPassword: pw.value }).then(function (x) {
          UI.toast('تم الحفظ'); $('#siteTitle').textContent = x.title; pw.value = '';
        }, err);
      } }, ['حفظ الإعدادات'])]));
    }, err);
  }

  /* ------------------------------------------------------------------ بدء */
  document.querySelectorAll('.navbtn').forEach(function (b) { b.onclick = function () { route(b.getAttribute('data-go')); }; });
  $('#logout').onclick = function () { API.setToken('t', null); viewLogin(); };
  if (!API.remote) $('#localBanner').classList.remove('hidden');
  API.call('info').then(function (i) {
    info = i; $('#siteTitle').textContent = i.title;
    if (API.hasToken('t')) T('t.overview').then(afterLogin, viewLogin); else viewLogin();
  }, function (e) { app.textContent = 'تعذّر الاتصال بالخادم: ' + e.message; });
})();
