/*
 * منطق الخادم المشترك — يعمل داخل Google Apps Script (قاعدة Google Sheets)
 * ويعمل أيضًا داخل المتصفح في الوضع التجريبي المحلي (localStorage).
 * يعتمد على EW (engine.js).
 */
var EWServer = (function () {
  'use strict';

  /* ------------------------------------------------------------ SHA-256 */
  function sha256(ascii) {
    ascii = unescape(encodeURIComponent(String(ascii)));
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    var maxWord = Math.pow(2, 32), result = '', words = [], asciiBitLength = ascii.length * 8, i, j;
    var hash = [], k = [], primeCounter = 0, isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    hash = hash.slice(0, 8);
    ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (i = 0; i < ascii.length; i++) {
      j = ascii.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;
    for (j = 0; j < words.length;) {
      var w = words.slice(j, (j += 16)), oldHash = hash;
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2], a = hash[0], e = hash[4];
        var temp1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ (~e & hash[6])) + k[i] +
          (w[i] = i < 16 ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        var temp2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) for (j = 3; j + 1; j--) { var b = (hash[i] >> (j * 8)) & 255; result += (b < 16 ? 0 : '') + b.toString(16); }
    return result;
  }

  function uid(n) {
    var s = '', c = 'abcdefghijkmnpqrstuvwxyz23456789';
    for (var i = 0; i < (n || 12); i++) s += c.charAt(Math.floor(Math.random() * c.length));
    return s;
  }
  function pinGen() { var s = ''; for (var i = 0; i < 6; i++) s += Math.floor(Math.random() * 10); return s; }
  function fail(msg) { var e = new Error(msg); e.userError = true; throw e; }
  function clean(str, max) { return String(str == null ? '' : str).replace(/[<>]/g, '').trim().slice(0, max || 80); }

  /* ------------------------------------------------------------ الخادم */
  function create(db, opts) {
    opts = opts || {};
    var now = opts.now || function () { return Date.now(); };

    function secret() {
      var s = db.prop('secret');
      if (!s) { s = uid(32); db.setProp('secret', s); }
      return s;
    }
    function hashPw(pw, salt) { return sha256(secret() + ':' + salt + ':' + pw); }
    function sign(role, id) {
      var exp = now() + (role === 't' ? 12 : 72) * 3600 * 1000;
      var body = role + '|' + id + '|' + exp;
      return body + '|' + sha256(secret() + '|' + body).slice(0, 32);
    }
    function verify(token, role) {
      if (!token) fail('يلزم تسجيل الدخول');
      var p = String(token).split('|');
      if (p.length !== 4) fail('جلسة غير صالحة');
      var body = p[0] + '|' + p[1] + '|' + p[2];
      if (sha256(secret() + '|' + body).slice(0, 32) !== p[3]) fail('جلسة غير صالحة');
      if (Number(p[2]) < now()) fail('انتهت الجلسة، سجّل الدخول من جديد');
      if (p[0] !== role) fail('غير مصرح');
      return p[1];
    }
    function getSettings() {
      var raw = db.prop('settings');
      var s = raw ? JSON.parse(raw) : {};
      return {
        title: s.title || opts.title || 'أكاديمية إليوت',
        allowRegister: s.allowRegister !== false,
        practice: EW.normalizeSettings(s.practice || { chartsCount: 1 }),
        announcement: s.announcement || ''
      };
    }
    function teacherOk(pw) {
      var h = db.prop('teacherHash');
      if (h) return hashPw(pw, 'teacher') === h;
      return !!opts.teacherPassword && pw === opts.teacherPassword;
    }
    function students() { return db.all('students'); }
    function findStudentByUsername(u) {
      u = String(u || '').toLowerCase().trim();
      return students().filter(function (s) { return s.username === u; })[0];
    }
    function publicStudent(s) { return { id: s.id, username: s.username, name: s.name, active: s.active !== false, createdAt: s.createdAt, group: s.group || '' }; }
    function examSettings(ex) { return EW.normalizeSettings(ex.settings); }
    function publicExam(ex) {
      var s = examSettings(ex);
      return { id: ex.id, title: ex.title, description: ex.description || '', chartsCount: s.chartsCount, timeLimitMin: s.timeLimitMin, timeframes: s.timeframes, degrees: s.degrees, askPatternName: s.askPatternName, maxAttempts: Number(ex.maxAttempts) || 1 };
    }
    function attemptsOf(studentId, examId) {
      return db.all('attempts').filter(function (a) { return a.studentId === studentId && (!examId || a.examId === examId); });
    }
    function chartFor(att, i, ex) { return EW.generateChart(att.seeds[i], examSettings(ex)); }
    function deadlineOf(att, ex) {
      var m = Number(examSettings(ex).timeLimitMin) || 0;
      return m > 0 ? att.startedAt + m * 60000 : 0;
    }
    function stateOf(att, ex) {
      var s = examSettings(ex);
      var chart = chartFor(att, att.current, ex);
      return {
        attemptId: att.id, examId: ex.id, examTitle: ex.title,
        index: att.current, total: att.seeds.length,
        deadline: deadlineOf(att, ex), serverNow: now(),
        settings: { timeframes: s.timeframes, defaultTf: s.defaultTf, degrees: s.degrees, askPatternName: s.askPatternName },
        chart: EW.publicChart(chart)
      };
    }
    function sanitizeLabels(labels, n) {
      if (!Array.isArray(labels)) return [];
      return labels.slice(0, 800).map(function (x) {
        return { d: Math.round(Number(x.d)), l: String(x.l), b: Math.round(Number(x.b)), s: x.s === 'H' ? 'H' : 'L' };
      }).filter(function (x) { return x.d >= 1 && x.d <= 3 && EW.ALL_LABELS.indexOf(x.l) >= 0 && x.b >= 0 && x.b < n; });
    }
    function visibleResult(att, ex) {
      var s = examSettings(ex);
      var visible = att.published || (s.gradingMode === 'auto' && att.status !== 'in_progress');
      return {
        attemptId: att.id, examId: att.examId, examTitle: ex ? ex.title : '',
        status: att.status, startedAt: att.startedAt, finishedAt: att.finishedAt || 0,
        score: visible ? (att.finalScore != null ? att.finalScore : att.autoScore) : null,
        note: visible ? (att.teacherNote || '') : '',
        canReview: !!(visible && s.showKeyAfter),
        total: att.seeds.length
      };
    }
    function finalize(att, ex) {
      var s = examSettings(ex), sum = 0;
      for (var i = 0; i < att.seeds.length; i++) {
        var aid = att.id + ':' + i;
        var ans = db.get('answers', aid) || { id: aid, attemptId: att.id, index: i, labels: [], pattern: '', empty: true };
        var g = EW.grade(chartFor(att, i, ex), ans, s);
        ans.auto = { score: g.score, perDegree: g.perDegree, pattern: g.pattern };
        db.put('answers', ans);
        sum += g.score;
      }
      att.autoScore = Math.round(sum / att.seeds.length * 10) / 10;
      att.finishedAt = now();
      att.status = 'submitted';
      if (s.gradingMode === 'auto') { att.finalScore = att.autoScore; att.published = true; att.status = 'graded'; }
      db.put('attempts', att);
      return visibleResult(att, ex);
    }

    var H = {};
    /* ---------- عام */
    H.info = function () {
      var st = getSettings();
      return { title: st.title, allowRegister: st.allowRegister, practice: st.practice, announcement: st.announcement, local: !!opts.local };
    };
    H.register = function (p) {
      if (!getSettings().allowRegister) fail('التسجيل الذاتي مغلق، تواصل مع المعلم');
      var u = String(p.username || '').toLowerCase().trim();
      if (!/^[a-z0-9_.]{3,24}$/.test(u)) fail('اسم المستخدم: 3–24 حرفًا إنجليزيًا أو أرقام');
      if (!clean(p.name)) fail('اكتب اسمك الكامل');
      if (String(p.pin || '').length < 4) fail('الرمز السري 4 خانات على الأقل');
      if (findStudentByUsername(u)) fail('اسم المستخدم مستخدم مسبقًا');
      var st = { id: uid(), username: u, name: clean(p.name), salt: uid(8), createdAt: now(), active: true, group: clean(p.group, 40) };
      st.pinHash = hashPw(String(p.pin), st.salt);
      db.put('students', st);
      return { token: sign('s', st.id), student: publicStudent(st) };
    };
    H.login = function (p) {
      var st = findStudentByUsername(p.username);
      if (!st || hashPw(String(p.pin || ''), st.salt) !== st.pinHash) fail('اسم المستخدم أو الرمز غير صحيح');
      if (st.active === false) fail('الحساب موقوف، تواصل مع المعلم');
      return { token: sign('s', st.id), student: publicStudent(st) };
    };
    H.teacherLogin = function (p) {
      if (!teacherOk(String(p.password || ''))) fail('كلمة مرور المعلم غير صحيحة');
      return { token: sign('t', 'teacher') };
    };

    /* ---------- الطالب */
    H.me = function (p, sid) { var st = db.get('students', sid); if (!st) fail('الحساب غير موجود'); return publicStudent(st); };
    H.exams = function (p, sid) {
      return db.all('exams').filter(function (e) { return e.active; }).map(function (ex) {
        var atts = attemptsOf(sid, ex.id).sort(function (a, b) { return b.startedAt - a.startedAt; });
        var pe = publicExam(ex);
        pe.attempts = atts.length;
        pe.last = atts[0] ? visibleResult(atts[0], ex) : null;
        pe.canStart = atts.some(function (a) { return a.status === 'in_progress'; }) || atts.length < pe.maxAttempts;
        return pe;
      });
    };
    H.start = function (p, sid) {
      var ex = db.get('exams', p.examId);
      if (!ex || !ex.active) fail('الاختبار غير متاح');
      var atts = attemptsOf(sid, ex.id);
      var cur = atts.filter(function (a) { return a.status === 'in_progress'; })[0];
      if (cur) {
        var dl = deadlineOf(cur, ex);
        if (dl && now() > dl + 60000) { finalize(cur, ex); fail('انتهى وقت هذه المحاولة وتم تسليمها'); }
        return stateOf(cur, ex);
      }
      if (atts.length >= (Number(ex.maxAttempts) || 1)) fail('استنفدت عدد المحاولات المسموح');
      var s = examSettings(ex), seeds = [];
      for (var i = 0; i < s.chartsCount; i++) seeds.push(uid(16));
      var att = { id: uid(), examId: ex.id, studentId: sid, startedAt: now(), status: 'in_progress', seeds: seeds, current: 0 };
      db.put('attempts', att);
      return stateOf(att, ex);
    };
    H.answer = function (p, sid) {
      var att = db.get('attempts', p.attemptId);
      if (!att || att.studentId !== sid) fail('المحاولة غير موجودة');
      if (att.status !== 'in_progress') fail('تم تسليم هذه المحاولة');
      var ex = db.get('exams', att.examId);
      if (Number(p.index) !== att.current) fail('لا يمكن الرجوع أو تخطي الشارتات');
      var dl = deadlineOf(att, ex), late = dl && now() > dl + 60000;
      var n = chartFor(att, att.current, ex).candles.length;
      var aid = att.id + ':' + att.current;
      if (!late) {
        db.put('answers', { id: aid, attemptId: att.id, index: att.current, labels: sanitizeLabels(p.labels, n), pattern: EW.PATTERNS[p.pattern] ? p.pattern : '', at: now() });
      }
      att.current++;
      if (late || att.current >= att.seeds.length) {
        att.current = att.seeds.length;
        return { done: true, late: !!late, result: finalize(att, ex) };
      }
      db.put('attempts', att);
      return { done: false, state: stateOf(att, ex) };
    };
    H.results = function (p, sid) {
      return attemptsOf(sid).filter(function (a) { return a.status !== 'in_progress'; })
        .sort(function (a, b) { return b.startedAt - a.startedAt; })
        .map(function (a) { return visibleResult(a, db.get('exams', a.examId) || { settings: {} }); });
    };
    H.review = function (p, sid) {
      var att = db.get('attempts', p.attemptId);
      if (!att || att.studentId !== sid) fail('غير موجود');
      var ex = db.get('exams', att.examId);
      if (!visibleResult(att, ex).canReview) fail('المراجعة غير متاحة بعد');
      return reviewPayload(att, ex, Number(p.index) || 0);
    };
    function reviewPayload(att, ex, i) {
      if (i < 0 || i >= att.seeds.length) fail('رقم الشارت غير صحيح');
      var s = examSettings(ex);
      var chart = chartFor(att, i, ex);
      var ans = db.get('answers', att.id + ':' + i) || { labels: [], pattern: '' };
      var g = EW.grade(chart, ans, s);
      return {
        index: i, total: att.seeds.length, settings: s,
        chart: chart, answer: { labels: ans.labels, pattern: ans.pattern, empty: !!ans.empty },
        grade: g, chartScore: ans.manualScore != null ? ans.manualScore : g.score, chartNote: ans.note || '',
        attempt: { id: att.id, autoScore: att.autoScore, finalScore: att.finalScore, note: att.teacherNote || '', status: att.status, published: !!att.published }
      };
    }

    /* ---------- المعلم */
    H['t.overview'] = function () {
      var atts = db.all('attempts');
      return {
        students: students().length,
        exams: db.all('exams').length,
        pending: atts.filter(function (a) { return a.status === 'submitted'; }).length,
        inProgress: atts.filter(function (a) { return a.status === 'in_progress'; }).length,
        graded: atts.filter(function (a) { return a.status === 'graded'; }).length
      };
    };
    H['t.students'] = function () {
      var atts = db.all('attempts');
      return students().map(function (s) {
        var ps = publicStudent(s);
        var mine = atts.filter(function (a) { return a.studentId === s.id && a.status === 'graded'; });
        ps.graded = mine.length;
        ps.avg = mine.length ? Math.round(mine.reduce(function (x, a) { return x + (a.finalScore || 0); }, 0) / mine.length * 10) / 10 : null;
        return ps;
      }).sort(function (a, b) { return b.createdAt - a.createdAt; });
    };
    H['t.addStudent'] = function (p) {
      var u = String(p.username || '').toLowerCase().trim();
      if (!/^[a-z0-9_.]{3,24}$/.test(u)) fail('اسم المستخدم: 3–24 حرفًا إنجليزيًا أو أرقام');
      if (findStudentByUsername(u)) fail('اسم المستخدم موجود');
      if (!clean(p.name)) fail('اكتب اسم الطالب');
      var pin = String(p.pin || '') || pinGen();
      var st = { id: uid(), username: u, name: clean(p.name), salt: uid(8), createdAt: now(), active: true, group: clean(p.group, 40) };
      st.pinHash = hashPw(pin, st.salt);
      db.put('students', st);
      return { student: publicStudent(st), pin: pin };
    };
    H['t.updateStudent'] = function (p) {
      var st = db.get('students', p.id); if (!st) fail('غير موجود');
      if (p.name != null) st.name = clean(p.name);
      if (p.group != null) st.group = clean(p.group, 40);
      if (p.active != null) st.active = !!p.active;
      var pin = null;
      if (p.resetPin) { pin = String(p.pin || '') || pinGen(); st.pinHash = hashPw(pin, st.salt); }
      db.put('students', st);
      return { student: publicStudent(st), pin: pin };
    };
    H['t.deleteStudent'] = function (p) {
      attemptsOf(p.id).forEach(function (a) { removeAttempt(a); });
      db.del('students', p.id);
      return { ok: true };
    };
    function removeAttempt(a) {
      for (var i = 0; i < a.seeds.length; i++) db.del('answers', a.id + ':' + i);
      db.del('attempts', a.id);
    }
    H['t.exams'] = function () {
      var atts = db.all('attempts');
      return db.all('exams').map(function (e) {
        var x = JSON.parse(JSON.stringify(e));
        x.settings = examSettings(e);
        x.attemptsCount = atts.filter(function (a) { return a.examId === e.id; }).length;
        return x;
      }).sort(function (a, b) { return b.createdAt - a.createdAt; });
    };
    H['t.saveExam'] = function (p) {
      var ex = p.id ? db.get('exams', p.id) : null;
      if (p.id && !ex) fail('غير موجود');
      if (!ex) ex = { id: uid(), createdAt: now() };
      ex.title = clean(p.title, 120) || 'اختبار بدون عنوان';
      ex.description = clean(p.description, 400);
      ex.active = !!p.active;
      ex.maxAttempts = Math.max(1, Math.min(20, Number(p.maxAttempts) || 1));
      ex.settings = EW.normalizeSettings(p.settings);
      db.put('exams', ex);
      return ex;
    };
    H['t.deleteExam'] = function (p) {
      db.all('attempts').filter(function (a) { return a.examId === p.id; }).forEach(removeAttempt);
      db.del('exams', p.id);
      return { ok: true };
    };
    H['t.attempts'] = function (p) {
      var exams = {}, studs = {};
      db.all('exams').forEach(function (e) { exams[e.id] = e; });
      students().forEach(function (s) { studs[s.id] = s; });
      return db.all('attempts').filter(function (a) { return !p.examId || a.examId === p.examId; }).map(function (a) {
        var st = studs[a.studentId] || {}, ex = exams[a.examId] || {};
        return {
          id: a.id, examId: a.examId, examTitle: ex.title || '—', studentId: a.studentId, studentName: st.name || '—', username: st.username || '',
          status: a.status, startedAt: a.startedAt, finishedAt: a.finishedAt || 0, current: a.current, total: a.seeds.length,
          autoScore: a.autoScore, finalScore: a.finalScore, published: !!a.published, note: a.teacherNote || ''
        };
      }).sort(function (a, b) { return b.startedAt - a.startedAt; });
    };
    H['t.attemptChart'] = function (p) {
      var att = db.get('attempts', p.attemptId); if (!att) fail('غير موجود');
      var r = reviewPayload(att, db.get('exams', att.examId), Number(p.index) || 0);
      var st = db.get('students', att.studentId) || {};
      r.student = { name: st.name, username: st.username };
      return r;
    };
    H['t.gradeChart'] = function (p) {
      var att = db.get('attempts', p.attemptId); if (!att) fail('غير موجود');
      var aid = att.id + ':' + Number(p.index);
      var ans = db.get('answers', aid) || { id: aid, attemptId: att.id, index: Number(p.index), labels: [], pattern: '', empty: true };
      ans.manualScore = p.score === '' || p.score == null ? null : Math.max(0, Math.min(100, Number(p.score)));
      ans.note = clean(p.note, 500);
      db.put('answers', ans);
      // متوسط الدرجات (اليدوية إن وجدت، وإلا التلقائية)
      var sum = 0, n = att.seeds.length;
      for (var i = 0; i < n; i++) {
        var a = db.get('answers', att.id + ':' + i);
        sum += a ? (a.manualScore != null ? a.manualScore : (a.auto ? a.auto.score : 0)) : 0;
      }
      return { suggested: Math.round(sum / n * 10) / 10 };
    };
    H['t.gradeAttempt'] = function (p) {
      var att = db.get('attempts', p.attemptId); if (!att) fail('غير موجود');
      if (att.status === 'in_progress') fail('الطالب لم يُنهِ الاختبار بعد');
      if (p.finalScore !== undefined && p.finalScore !== '') att.finalScore = Math.max(0, Math.min(100, Number(p.finalScore)));
      if (p.note !== undefined) att.teacherNote = clean(p.note, 800);
      if (p.publish !== undefined) att.published = !!p.publish;
      att.status = att.published ? 'graded' : 'submitted';
      if (att.finalScore == null) att.finalScore = att.autoScore;
      db.put('attempts', att);
      return { ok: true };
    };
    H['t.forceFinish'] = function (p) {
      var att = db.get('attempts', p.attemptId); if (!att) fail('غير موجود');
      if (att.status !== 'in_progress') fail('المحاولة منتهية');
      return finalize(att, db.get('exams', att.examId));
    };
    H['t.deleteAttempt'] = function (p) {
      var att = db.get('attempts', p.attemptId); if (!att) fail('غير موجود');
      removeAttempt(att); return { ok: true };
    };
    H['t.getSettings'] = function () { return getSettings(); };
    H['t.saveSettings'] = function (p) {
      var cur = getSettings();
      var s = {
        title: clean(p.title != null ? p.title : cur.title, 80),
        allowRegister: p.allowRegister != null ? !!p.allowRegister : cur.allowRegister,
        practice: EW.normalizeSettings(p.practice || cur.practice),
        announcement: clean(p.announcement != null ? p.announcement : cur.announcement, 400)
      };
      db.setProp('settings', JSON.stringify(s));
      if (p.newPassword) {
        if (String(p.newPassword).length < 6) fail('كلمة المرور 6 خانات على الأقل');
        db.setProp('teacherHash', hashPw(String(p.newPassword), 'teacher'));
      }
      return s;
    };
    H['t.preview'] = function (p) {
      // معاينة شارت بإعدادات معينة (للمعلم)
      return EW.generateChart(String(p.seed || uid(10)), EW.normalizeSettings(p.settings));
    };

    function handle(action, payload, token) {
      var fn = H[action];
      if (!fn) fail('إجراء غير معروف');
      payload = payload || {};
      var who = null;
      if (action.indexOf('t.') === 0) who = verify(token, 't');
      else if (['me', 'exams', 'start', 'answer', 'results', 'review'].indexOf(action) >= 0) {
        who = verify(token, 's');
        var st = db.get('students', who);
        if (!st || st.active === false) fail('الحساب غير متاح');
      }
      return fn(payload, who);
    }
    function safeHandle(action, payload, token) {
      try { return { ok: true, data: handle(action, payload, token) }; }
      catch (e) { return { ok: false, error: e && e.userError ? e.message : ('خطأ في الخادم: ' + (e && e.message)) }; }
    }
    return { handle: handle, safeHandle: safeHandle };
  }

  return { create: create, sha256: sha256, uid: uid };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = EWServer;
