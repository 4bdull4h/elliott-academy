/* أدوات واجهة مشتركة + مرجع النماذج (من المادة العلمية) + نموذج الإعدادات */
(function () {
  'use strict';
  var h = window.h;

  var UI = {};
  UI.$ = function (s, r) { return (r || document).querySelector(s); };
  UI.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  UI.toast = function (msg, type) {
    var box = UI.$('#toasts') || document.body.appendChild(h('div', { id: 'toasts' }));
    var t = h('div', { class: 'toast ' + (type || '') }, [msg]);
    box.appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 400); }, type === 'err' ? 5000 : 2800);
  };
  UI.modal = function (title, body, buttons) {
    return new Promise(function (resolve) {
      var bg = h('div', { class: 'modal-bg' });
      var foot = h('div', { class: 'modal-foot' });
      var box = h('div', { class: 'modal' }, [h('h3', { text: title }), h('div', { class: 'modal-body' }, [typeof body === 'string' ? h('div', { html: body }) : body]), foot]);
      (buttons || [{ text: 'حسنًا', value: true, cls: 'primary' }]).forEach(function (b) {
        foot.appendChild(h('button', { class: 'btn ' + (b.cls || ''), onclick: function () { bg.remove(); resolve(b.value); } }, [b.text]));
      });
      bg.appendChild(box);
      bg.addEventListener('click', function (e) { if (e.target === bg && !(buttons && buttons.noDismiss)) { bg.remove(); resolve(null); } });
      document.body.appendChild(bg);
    });
  };
  UI.confirm = function (title, html, okText, danger) {
    return UI.modal(title, html, [{ text: 'إلغاء', value: false }, { text: okText || 'تأكيد', value: true, cls: danger ? 'danger' : 'primary' }]);
  };
  UI.busy = function (btn, on) { if (!btn) return; btn.disabled = on; btn.classList.toggle('loading', on); };
  UI.fmtDate = function (ms) {
    if (!ms) return '—';
    var d = new Date(ms);
    return d.toLocaleDateString('ar-SA-u-nu-latn', { year: 'numeric', month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString('ar-SA-u-nu-latn', { hour: '2-digit', minute: '2-digit' });
  };
  UI.score = function (s) {
    if (s == null) return '<span class="pill">بانتظار التصحيح</span>';
    var c = s >= 85 ? 'good' : s >= 60 ? 'mid' : 'bad';
    return '<span class="score ' + c + '">' + s + '%</span>';
  };
  UI.statusAr = { in_progress: 'جارٍ', submitted: 'بانتظار التصحيح', graded: 'مصحّح' };

  /* مرجع النماذج — ملخّص من ملف «نماذج إليوت» */
  UI.REF = {
    impulse: { rules: ['الموجة 2 لا تتجاوز بداية الموجة 1.', 'الموجة 3 ليست الأقصر، وتتجاوز دائمًا نهاية الموجة 1.', 'الموجة 4 لا تدخل منطقة سعر الموجة 1.'], guide: ['الامتداد غالبًا في الموجة 3.', 'التناوب: الموجة 2 غالبًا حادة، والرابعة جانبية.', 'الموجة 4 تنتهي غالبًا في منطقة الرابعة الصغيرة داخل 3.'], fib: ['الموجة 2 تصحح 50–61.8% من 1، والموجة 4 تصحح 38.2% من 3.', 'إذا امتدت 3: الموجتان 1 و5 متساويتان أو بنسبة 0.618.'] },
    leading_diagonal: { rules: ['يظهر في الموجة 1 أو الموجة A.', 'الموجة 4 تنتهي داخل منطقة الموجة 1، والخامسة تتجاوز نهاية 3.', 'في المتقارب: 3 أقصر من 1، و4 أقصر من 2، و5 أقصر من 3.'], guide: ['الموجتان 2 و4 غالبًا زيغ زاغ ولا تناوب بينهما.', 'إذا كانت الموجة 1 قطرية فالموجة 3 غالبًا ممتدة.'], fib: ['الموجتان 2 و4 تصححان 66–81% من الموجة السابقة.'] },
    ending_diagonal: { rules: ['يظهر في الموجة 5 أو الموجة C.', 'موجاته الخمس كلها ثلاثية.', 'الموجة 4 تنتهي داخل منطقة سعر الموجة 1.', 'في المتقارب: 3 أقصر من 1، و4 أقصر من 2، و5 أقصر من 3.'], guide: ['يليه انعكاس حاد يعود على الأقل إلى بدايته.'], fib: ['الموجتان 2 و4 تصححان 66–81% من الموجة السابقة.'] },
    zigzag: { rules: ['A دافعة أو قطري بادئ، وC دافعة أو قطرية.', 'B أي تصحيح ولا تتجاوز بداية A.'], guide: ['تصحيح حاد عكس الاتجاه، وشائع في الموجة 2.', 'C تنتهي دائمًا تقريبًا بعد نهاية A.'], fib: ['A = C غالبًا، وأحيانًا 1.618 أو 0.618 × A.', 'B تصحح 38–79% من A.'] },
    double_zigzag: { rules: ['زيغ زاغان W وY تفصلهما موجة X.', 'X أي تصحيح وغالبًا زيغ زاغ.'], guide: ['يظهر حين يقصر الزيغ زاغ الأول عن هدفه.', 'يبقى حادًا عكس الاتجاه.'], fib: ['W = Y غالبًا.'] },
    triple_zigzag: { rules: ['ثلاثة زيغ زاغات W وY وZ تفصلها موجتا X.', 'لا يتجاوز ثلاثة زيغ زاغات.'], guide: ['نادر جدًا.'], fib: ['الزيغ زاغات الثلاثة متقاربة في الطول غالبًا.'] },
    regular_flat: { rules: ['A وB ثلاثيتان، وC خماسية.', 'B تصحح 90% على الأقل من A وتنتهي قرب بدايتها.', 'C تنتهي قليلًا بعد نهاية A.'], guide: ['تصحيح جانبي يدل على قوة الاتجاه الأكبر.', 'شائع في الموجة 4 والموجة B.'], fib: ['B ≈ 100% من A، وA ≈ C.'] },
    expanded_flat: { rules: ['A وB ثلاثيتان، وC خماسية.', 'B تتجاوز بداية A.', 'C تنتهي بعد نهاية A بمسافة واضحة.'], guide: ['أكثر شيوعًا من المسطّح العادي.', 'B توهم بعودة الاتجاه ثم تأتي C قوية.'], fib: ['B ≈ 1.236 أو 1.382 × A.', 'C ≈ 1.618 × A.'] },
    running_flat: { rules: ['A وB ثلاثيتان، وC خماسية.', 'B تتجاوز بداية A.', 'C لا تصل إلى نهاية A.'], guide: ['نادر جدًا ويدل على قوة كبيرة في الاتجاه الأكبر.'], fib: ['C أقصر من A بوضوح.'] },
    contracting_triangle: { rules: ['خمسة أضلاع A–E، أربعة منها على الأقل زيغ زاغ.', 'C لا تتجاوز نهاية A، وD لا تتجاوز B، وE لا تتجاوز C.'], guide: ['يأتي في الموجة 4 أو B أو آخر X، ولا يأتي في الموجة 2.', 'بعده دفعة سريعة بطول أوسع جزء في المثلث تقريبًا.'], fib: ['ضلعان متناوبان على الأقل بنسبة 0.618.'] },
    barrier_triangle: { rules: ['خمسة أضلاع A–E، أربعة منها على الأقل زيغ زاغ.', 'خط B–D أفقي تقريبًا، وخط A–C يميل نحوه.'], guide: ['نوع من المثلث المتقارب.'], fib: ['ضلعان متناوبان على الأقل بنسبة 0.618.'] },
    expanding_triangle: { rules: ['خمسة أضلاع A–E، أربعة منها على الأقل زيغ زاغ.', 'الخطان يتباعدان فيكبر كل ضلع عن الذي قبله.'], guide: ['نادر، ويظهر في مواضع المثلث المتقارب نفسها.'], fib: ['B وC وD تصحح 105–125% من الضلع السابق.'] },
    double_three: { rules: ['تصحيحان بسيطان W وY تفصلهما X.', 'لا يحتوي على أكثر من زيغ زاغ واحد ولا أكثر من مثلث واحد.', 'المثلث إن وُجد يكون الجزء الأخير.'], guide: ['تصحيح جانبي يطيل زمن التصحيح.'], fib: ['تنتهي Y غالبًا قرب مستوى نهاية W.'] },
    triple_three: { rules: ['ثلاثة تصحيحات بسيطة W وY وZ تفصلها موجتا X.', 'المثلث إن وُجد يكون الجزء الأخير Z.'], guide: ['نادر، وأطول التصحيحات الجانبية زمنًا.'], fib: ['W وY وZ في نطاق سعري متقارب.'] }
  };
  UI.refCard = function (key) {
    var p = EW.PATTERNS[key], r = UI.REF[key];
    var list = function (t, arr) { return '<h5>' + t + '</h5><ul>' + arr.map(function (x) { return '<li>' + UI.esc(x) + '</li>'; }).join('') + '</ul>'; };
    return '<div class="ref"><div class="ref-head"><b>' + p.ar + '</b> <span dir="ltr">' + p.en + ' · ' + p.struct + '</span><small>صفحة ' + p.page + ' من 14</small></div>' +
      list('القوانين', r.rules) + list('الإرشادات', r.guide) + list('نسب فيبوناتشي', r.fib) + '</div>';
  };
  UI.patternSelect = function (value) {
    var s = h('select', { class: 'inp' });
    s.appendChild(h('option', { value: '', text: '— اختر النموذج على الدرجة الكبرى —' }));
    var fam = { motive: 'الموجات الدافعة', diagonal: 'الموجات الدافعة', zigzag: 'عائلة الزيغ زاغ', flat: 'المسطّحات', triangle: 'المثلثات', combo: 'التركيبات' }, groups = {};
    EW.PATTERN_KEYS.forEach(function (k) {
      var f = fam[EW.PATTERNS[k].family];
      if (!groups[f]) { groups[f] = h('optgroup', { label: f }); s.appendChild(groups[f]); }
      groups[f].appendChild(h('option', { value: k, text: EW.PATTERNS[k].ar + ' — ' + EW.PATTERNS[k].en }));
    });
    s.value = value || '';
    return s;
  };
  UI.degreeLegend = function () {
    return '<div class="deg-legend">' + [1, 2, 3].map(function (d) {
      var D = EW.DEGREES[d];
      return '<span style="--dc:' + D.color + '"><b>' + EW.displayLabel('1', d) + ' ' + EW.displayLabel('A', d) + '</b> ' + D.ar + '</span>';
    }).join('') + '</div>';
  };

  /* نموذج إعدادات الاختبار / التدريب */
  UI.settingsForm = function (container, settings, mode) {
    var s = EW.normalizeSettings(settings);
    var exam = mode !== 'practice';
    var f = {};
    var row = function (label, ctrl, hint) {
      return h('div', { class: 'frow' }, [h('label', { text: label }), h('div', { class: 'fctl' }, [ctrl, hint ? h('small', { text: hint }) : null])]);
    };
    var num = function (v, min, max, step) { return h('input', { class: 'inp sm', type: 'number', value: v, min: min, max: max, step: step || 1 }); };
    var sel = function (opts, v) { var e = h('select', { class: 'inp' }); opts.forEach(function (o) { e.appendChild(h('option', { value: o[0], text: o[1] })); }); e.value = String(v); return e; };
    var chk = function (v, txt) { var i = h('input', { type: 'checkbox' }); i.checked = !!v; return { el: h('label', { class: 'chk' }, [i, ' ' + txt]), inp: i }; };
    var grid = function (items, chosen) {
      var g = h('div', { class: 'chkgrid' }), inps = {};
      items.forEach(function (it) { var c = chk(chosen.indexOf(it[0]) >= 0, it[1]); inps[it[0]] = c.inp; g.appendChild(c.el); });
      return { el: g, get: function () { return items.map(function (it) { return it[0]; }).filter(function (k) { return inps[k].checked; }); }, set: function (all) { items.forEach(function (it) { inps[it[0]].checked = all; }); } };
    };
    var box = h('div', { class: 'sform' });
    if (exam) { f.chartsCount = num(s.chartsCount, 1, 50); box.appendChild(row('عدد الشارتات لكل طالب', f.chartsCount, 'تُولَّد عشوائيًا لكل طالب، ولا يمكنه الرجوع لشارت سابق')); }
    f.tfs = grid(Object.keys(EW.TIMEFRAMES).map(function (t) { return [t, t + ' (' + EW.TF_AR[t] + ')']; }), s.timeframes);
    box.appendChild(row('الفريمات المسموحة للطالب', f.tfs.el, 'أصغر فريم مختار هو فريم البيانات الأساسي'));
    f.defaultTf = sel(Object.keys(EW.TIMEFRAMES).map(function (t) { return [t, t]; }), s.defaultTf);
    box.appendChild(row('الفريم الافتراضي عند الفتح', f.defaultTf));
    f.bars = sel([[600, 'صغير (~600 شمعة)'], [1000, 'متوسط (~1000 شمعة)'], [1500, 'كبير (~1500 شمعة)'], [2200, 'كبير جدًا (~2200 شمعة)']], s.bars);
    box.appendChild(row('حجم الشارت في الفريم الأصغر', f.bars));
    f.degrees = grid([[1, 'الكبرى ①'], [2, 'الوسطى (1)'], [3, 'الصغرى i']], s.degrees);
    box.appendChild(row('الدرجات المطلوب ترقيمها', f.degrees.el));
    f.patterns = grid(EW.PATTERN_KEYS.map(function (k) { return [k, EW.PATTERNS[k].ar]; }), s.patterns);
    var pa = h('div', {}, [f.patterns.el, h('div', { class: 'mini-actions' }, [
      h('button', { class: 'btn xs', type: 'button', onclick: function () { f.patterns.set(true); } }, ['تحديد الكل']),
      h('button', { class: 'btn xs', type: 'button', onclick: function () { f.patterns.set(false); } }, ['إلغاء الكل'])])]);
    box.appendChild(row('نماذج الدرجة الكبرى', pa, 'النموذج الرئيسي لكل شارت يُختار عشوائيًا من هذه القائمة، والدرجات الأصغر تتولد تلقائيًا وفق القوانين'));
    f.ask = chk(s.askPatternName, 'اطلب من الطالب تسمية النموذج الرئيسي');
    box.appendChild(row('تسمية النموذج', f.ask.el));
    f.context = chk(s.context, 'أضف حركة سعرية قبل النموذج وبعده (أصعب وأقرب للواقع)');
    box.appendChild(row('سياق الشارت', f.context.el));
    if (exam) {
      f.grading = sel([['auto', 'تلقائي — تظهر الدرجة للطالب فورًا'], ['auto_hidden', 'تلقائي مخفي — أراجع وأنشر بنفسي'], ['manual', 'يدوي — أصحح بنفسي ثم أنشر']], s.gradingMode);
      box.appendChild(row('طريقة التصحيح', f.grading));
    }
    f.tol = sel([[0.04, 'صارمة'], [0.08, 'متوسطة'], [0.15, 'متساهلة']], s.tolerance);
    box.appendChild(row('دقة مطابقة موضع العلامة', f.tol, 'مقدار السماح حول الشمعة الصحيحة نسبةً لطول الموجة'));
    f.w1 = num(s.weights[1], 0, 100); f.w2 = num(s.weights[2], 0, 100); f.w3 = num(s.weights[3], 0, 100); f.wn = num(s.weights.name, 0, 100);
    box.appendChild(row('أوزان الدرجة (%)', h('div', { class: 'inline' }, ['الكبرى', f.w1, 'الوسطى', f.w2, 'الصغرى', f.w3, 'اسم النموذج', f.wn])));
    if (exam) {
      f.time = num(s.timeLimitMin, 0, 600); box.appendChild(row('الوقت المسموح (دقيقة)', f.time, '0 = بدون حد'));
      f.showKey = chk(s.showKeyAfter, 'اسمح للطالب بمراجعة الإجابة الصحيحة بعد نشر النتيجة');
      box.appendChild(row('المراجعة', f.showKey.el));
    }
    container.appendChild(box);
    return {
      get: function () {
        var o = {
          timeframes: f.tfs.get(), defaultTf: f.defaultTf.value, bars: +f.bars.value,
          degrees: f.degrees.get().map(Number), patterns: f.patterns.get(),
          askPatternName: f.ask.inp.checked, context: f.context.inp.checked,
          tolerance: +f.tol.value, weights: { 1: +f.w1.value, 2: +f.w2.value, 3: +f.w3.value, name: +f.wn.value }
        };
        if (exam) { o.chartsCount = +f.chartsCount.value; o.gradingMode = f.grading.value; o.timeLimitMin = +f.time.value; o.showKeyAfter = f.showKey.inp.checked; }
        if (!o.timeframes.length) throw new Error('اختر فريمًا واحدًا على الأقل');
        if (!o.degrees.length) throw new Error('اختر درجة واحدة على الأقل');
        if (!o.patterns.length) throw new Error('اختر نموذجًا واحدًا على الأقل');
        return EW.normalizeSettings(o);
      }
    };
  };

  UI.gradeSummary = function (g, settings) {
    var s = EW.normalizeSettings(settings);
    var rows = s.degrees.map(function (d) {
      var p = g.perDegree[d];
      return '<tr><td style="color:' + EW.DEGREES[d].color + '">' + EW.DEGREES[d].ar + '</td><td>' + p.matched + ' / ' + p.total + '</td><td>' + p.extras + '</td><td>' + Math.round(p.score * 100) + '%</td></tr>';
    }).join('');
    var pat = '';
    if (g.pattern) {
      var e = EW.PATTERNS[g.pattern.expected], gv = EW.PATTERNS[g.pattern.given];
      pat = '<tr><td>اسم النموذج</td><td colspan="2">' + (gv ? gv.ar : 'لم يُحدَّد') + ' ← الصحيح: <b>' + e.ar + '</b></td><td>' + Math.round(g.pattern.score * 100) + '%</td></tr>';
    }
    return '<table class="tbl compact"><thead><tr><th>البند</th><th>صحيح</th><th>زائد/خطأ</th><th>النتيجة</th></tr></thead><tbody>' + rows + pat + '</tbody></table>';
  };

  window.UI = UI;
})();
