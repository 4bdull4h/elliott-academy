/* ملف مولَّد تلقائيًا — Code.gs لأكاديمية إليوت. عدّل CONFIG في الأعلى فقط. */

/* ===================== إعدادات المعلم — عدّلها قبل النشر ===================== */
var CONFIG = {
  TEACHER_PASSWORD: 'غيّر-هذه-الكلمة-123',  // كلمة مرور لوحة المعلم (يمكن تغييرها لاحقًا من اللوحة)
  SITE_TITLE: 'أكاديمية إليوت'
};
/* ============================================================================ */

function sheetDB_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  var cache = {};
  function sheet(name) {
    var sh = ss.getSheetByName(name);
    if (!sh) { sh = ss.insertSheet(name); sh.getRange(1, 1, 1, 3).setValues([['id', 'updated', 'json']]); sh.setFrozenRows(1); }
    return sh;
  }
  function load(name) {
    if (cache[name]) return cache[name];
    var sh = sheet(name), last = sh.getLastRow(), map = {};
    if (last > 1) {
      var vals = sh.getRange(2, 1, last - 1, 3).getValues();
      for (var i = 0; i < vals.length; i++) if (vals[i][0]) map[vals[i][0]] = { row: i + 2, json: vals[i][2] };
    }
    cache[name] = { sh: sh, map: map };
    return cache[name];
  }
  function findRow(name, id) {
    var t = cache[name];
    if (t) return t.map[id] ? t.map[id].row : 0;
    var sh = sheet(name);
    if (sh.getLastRow() < 2) return 0;
    var cell = sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(String(id)).matchEntireCell(true).findNext();
    return cell ? cell.getRow() : 0;
  }
  return {
    all: function (n) { var t = load(n), out = []; for (var k in t.map) out.push(JSON.parse(t.map[k].json)); return out; },
    get: function (n, id) {
      if (cache[n]) { var r = cache[n].map[id]; return r ? JSON.parse(r.json) : null; }
      var row = findRow(n, id);
      return row ? JSON.parse(sheet(n).getRange(row, 3).getValue()) : null;
    },
    put: function (n, obj) {
      var json = JSON.stringify(obj), row = findRow(n, obj.id), sh = sheet(n);
      if (row) sh.getRange(row, 2, 1, 2).setValues([[new Date(), json]]);
      else { sh.appendRow([obj.id, new Date(), json]); row = sh.getLastRow(); }
      if (cache[n]) cache[n].map[obj.id] = { row: row, json: json };
    },
    del: function (n, id) {
      var row = findRow(n, id);
      if (row) { sheet(n).deleteRow(row); delete cache[n]; }
    },
    prop: function (k) { return props.getProperty(k); },
    setProp: function (k, v) { props.setProperty(k, v); }
  };
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function server_() {
  return EWServer.create(sheetDB_(), { teacherPassword: CONFIG.TEACHER_PASSWORD, title: CONFIG.SITE_TITLE });
}

function doGet() {
  return json_(server_().safeHandle('info', {}, null));
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'طلب غير صالح' }); }
  var lock = LockService.getScriptLock();
  try { lock.waitLock(25000); } catch (err) { return json_({ ok: false, error: 'الخادم مشغول، حاول بعد لحظات' }); }
  try { return json_(server_().safeHandle(String(req.action || ''), req.payload || {}, req.token || null)); }
  finally { lock.releaseLock(); }
}

/* شغّل هذه الدالة مرة واحدة من محرر Apps Script لتجهيز الأوراق ومنح الصلاحيات */
function setup() {
  var db = sheetDB_();
  ['students', 'exams', 'attempts', 'answers'].forEach(function (n) { db.all(n); });
  db.prop('secret') || db.setProp('secret', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
  Logger.log('تم التجهيز ✔');
}


/* ---------------- engine.js ---------------- */

/*
 * محرك أكاديمية إليوت — توليد شارتات وهمية بموجات إليوت على ثلاث درجات + التصحيح التلقائي
 * يعمل في المتصفح وفي Google Apps Script وفي Node بدون أي اعتماديات.
 */
var EW = (function () {
  'use strict';

  /* ------------------------------------------------------------------ RNG */
  function xmur3(str) {
    for (var i = 0, h = 1779033703 ^ str.length; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function () {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return (h ^= h >>> 16) >>> 0;
    };
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function makeRng(seed) {
    var f = mulberry32(xmur3(String(seed))());
    var r = {
      next: f,
      range: function (a, b) { return a + (b - a) * f(); },
      int: function (a, b) { return a + Math.floor(f() * (b - a + 1)); },
      pick: function (arr) { return arr[Math.floor(f() * arr.length)]; },
      chance: function (p) { return f() < p; },
      weighted: function (pairs) {
        var tot = 0, i; for (i = 0; i < pairs.length; i++) tot += pairs[i][1];
        var x = f() * tot;
        for (i = 0; i < pairs.length; i++) { x -= pairs[i][1]; if (x <= 0) return pairs[i][0]; }
        return pairs[pairs.length - 1][0];
      }
    };
    return r;
  }

  /* ------------------------------------------------------------ النماذج */
  var M5 = ['1', '2', '3', '4', '5'], ABC = ['A', 'B', 'C'], ABCDE = ['A', 'B', 'C', 'D', 'E'];
  var WXY = ['W', 'X', 'Y'], WXYXZ = ['W', 'X', 'Y', 'X', 'Z'];
  var PATTERNS = {
    impulse:              { ar: 'الموجة الدافعة',     en: 'Impulse',              labels: M5,    family: 'motive',   struct: '5-3-5-3-5', page: 1 },
    leading_diagonal:     { ar: 'القطري البادئ',      en: 'Leading Diagonal',     labels: M5,    family: 'diagonal', struct: '3-3-3-3-3', page: 2 },
    ending_diagonal:      { ar: 'القطري النهائي',     en: 'Ending Diagonal',      labels: M5,    family: 'diagonal', struct: '3-3-3-3-3', page: 3 },
    zigzag:               { ar: 'الزيغ زاغ المفرد',   en: 'Zigzag (Single)',      labels: ABC,   family: 'zigzag',   struct: '5-3-5',     page: 4 },
    double_zigzag:        { ar: 'الزيغ زاغ المزدوج',  en: 'Double Zigzag',        labels: WXY,   family: 'zigzag',   struct: 'W-X-Y',     page: 5 },
    triple_zigzag:        { ar: 'الزيغ زاغ الثلاثي',  en: 'Triple Zigzag',        labels: WXYXZ, family: 'zigzag',   struct: 'W-X-Y-X-Z', page: 6 },
    regular_flat:         { ar: 'المسطّح العادي',     en: 'Regular Flat',         labels: ABC,   family: 'flat',     struct: '3-3-5',     page: 7 },
    expanded_flat:        { ar: 'المسطّح الممتد',     en: 'Expanded Flat',        labels: ABC,   family: 'flat',     struct: '3-3-5',     page: 8 },
    running_flat:         { ar: 'المسطّح الجاري',     en: 'Running Flat',         labels: ABC,   family: 'flat',     struct: '3-3-5',     page: 9 },
    contracting_triangle: { ar: 'المثلث المتقارب',    en: 'Contracting Triangle', labels: ABCDE, family: 'triangle', struct: '3-3-3-3-3', page: 10 },
    barrier_triangle:     { ar: 'المثلث الحاجز',      en: 'Barrier Triangle',     labels: ABCDE, family: 'triangle', struct: '3-3-3-3-3', page: 11 },
    expanding_triangle:   { ar: 'المثلث المتباعد',    en: 'Expanding Triangle',   labels: ABCDE, family: 'triangle', struct: '3-3-3-3-3', page: 12 },
    double_three:         { ar: 'الثلاثة المزدوجة',   en: 'Double Three',         labels: WXY,   family: 'combo',    struct: 'W-X-Y',     page: 13 },
    triple_three:         { ar: 'الثلاثة الثلاثية',   en: 'Triple Three',         labels: WXYXZ, family: 'combo',    struct: 'W-X-Y-X-Z', page: 14 }
  };
  var PATTERN_KEYS = Object.keys(PATTERNS);

  var DEGREES = {
    1: { ar: 'الدرجة الكبرى',  en: 'Primary',      color: '#f59e0b', sample: '① Ⓐ' },
    2: { ar: 'الدرجة الوسطى',  en: 'Intermediate', color: '#38bdf8', sample: '(1) (A)' },
    3: { ar: 'الدرجة الصغرى',  en: 'Minor',        color: '#a78bfa', sample: 'i a' }
  };
  var CIRCLED = { '1': '①', '2': '②', '3': '③', '4': '④', '5': '⑤', A: 'Ⓐ', B: 'Ⓑ', C: 'Ⓒ', D: 'Ⓓ', E: 'Ⓔ', W: 'Ⓦ', X: 'Ⓧ', Y: 'Ⓨ', Z: 'Ⓩ' };
  var ROMAN = { '1': 'i', '2': 'ii', '3': 'iii', '4': 'iv', '5': 'v' };
  function displayLabel(label, deg) {
    if (deg === 1) return CIRCLED[label] || label;
    if (deg === 2) return '(' + label + ')';
    return ROMAN[label] || String(label).toLowerCase();
  }
  var SEQUENCES = {
    motive:   { ar: 'دافعة 1-2-3-4-5',     seq: M5 },
    abc:      { ar: 'تصحيحية A-B-C',        seq: ABC },
    triangle: { ar: 'مثلث A-B-C-D-E',       seq: ABCDE },
    wxy:      { ar: 'مركّبة W-X-Y',          seq: WXY },
    wxyxz:    { ar: 'ثلاثية W-X-Y-X-Z',     seq: WXYXZ }
  };
  var ALL_LABELS = ['1', '2', '3', '4', '5', 'A', 'B', 'C', 'D', 'E', 'W', 'X', 'Y', 'Z'];

  var TIMEFRAMES = { '5m': 5, '15m': 15, '30m': 30, '1H': 60, '2H': 120, '4H': 240, '1D': 1440 };
  var TF_AR = { '5m': '5 دقائق', '15m': '15 دقيقة', '30m': '30 دقيقة', '1H': 'ساعة', '2H': 'ساعتان', '4H': '4 ساعات', '1D': 'يومي' };

  var DEFAULT_SETTINGS = {
    chartsCount: 5,
    timeframes: ['15m', '1H', '4H'],
    defaultTf: '1H',
    bars: 1000,
    degrees: [1, 2, 3],
    patterns: PATTERN_KEYS.slice(),
    askPatternName: true,
    gradingMode: 'auto',          // auto | auto_hidden | manual
    tolerance: 0.08,
    weights: { 1: 40, 2: 30, 3: 20, name: 10 },
    timeLimitMin: 0,
    context: true,
    showKeyAfter: true
  };
  function normalizeSettings(s) {
    var out = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    s = s || {};
    for (var k in s) if (s.hasOwnProperty(k) && s[k] !== undefined && s[k] !== null) out[k] = s[k];
    out.timeframes = (out.timeframes || []).filter(function (t) { return TIMEFRAMES[t]; });
    if (!out.timeframes.length) out.timeframes = ['1H'];
    out.timeframes.sort(function (a, b) { return TIMEFRAMES[a] - TIMEFRAMES[b]; });
    if (out.timeframes.indexOf(out.defaultTf) < 0) out.defaultTf = out.timeframes[Math.min(1, out.timeframes.length - 1)];
    out.patterns = (out.patterns || []).filter(function (p) { return PATTERNS[p]; });
    if (!out.patterns.length) out.patterns = ['impulse'];
    out.degrees = (out.degrees || []).map(Number).filter(function (d) { return d >= 1 && d <= 3; });
    if (!out.degrees.length) out.degrees = [1];
    out.bars = Math.max(400, Math.min(2500, Number(out.bars) || 1000));
    out.chartsCount = Math.max(1, Math.min(50, Number(out.chartsCount) || 5));
    out.tolerance = Math.max(0.01, Math.min(0.5, Number(out.tolerance) || 0.08));
    return out;
  }

  /* ------------------------------------------------------- أشكال النماذج */
  // كل شكل يعيد سلسلة أرجل [طول بإشارة, زمن] باتجاه صاعد؛ تُطبَّع لتنتهي عند (1,1)
  function tt(r, len, k) { return Math.pow(Math.abs(len), 0.85) * (k || 1) * r.range(0.85, 1.15); }
  function legsToPts(legs) {
    var pts = [[0, 0]], p = 0, t = 0, i;
    for (i = 0; i < legs.length; i++) { p += legs[i][0]; t += legs[i][1]; pts.push([t, p]); }
    var P = p, T = t;
    return pts.map(function (q) { return [q[0] / T, q[1] / P]; });
  }

  var SHAPES = {
    impulse: function (r) {
      for (var k = 0; k < 80; k++) {
        var ext = r.weighted([[3, 0.7], [5, 0.18], [1, 0.12]]);
        var w1 = 1, w2, w3, w5;
        if (ext === 3) { w2 = r.pick([0.5, 0.618, r.range(0.45, 0.7)]); w3 = r.range(1.618, 2.618); w5 = r.weighted([[1, 0.6], [0.618, 0.4]]) * r.range(0.92, 1.08); }
        else if (ext === 5) { w2 = r.range(0.45, 0.65); w3 = r.range(1.15, 1.618); w5 = w3 * r.range(1.25, 1.7); }
        else { w2 = r.range(0.25, 0.4); w3 = r.range(0.62, 0.85); w5 = w3 * r.range(0.5, 0.8); }
        var w4 = w3 * r.range(0.236, 0.42);
        var p1 = w1, p2 = p1 - w2, p3 = p2 + w3, p4 = p3 - w4, p5 = p4 + w5;
        if (p2 <= 0.12) continue;
        if (p4 <= p1 + 0.08) continue;
        if (w3 <= w1 && w3 <= w5) continue;
        if (p5 <= p3 + 0.05) continue;
        var t1 = tt(r, w1), t3 = tt(r, w3), t5 = tt(r, w5);
        var t2 = t1 * r.range(0.45, 0.85), t4 = t2 * r.range(1.3, 2.2);
        return legsToPts([[w1, t1], [-w2, t2], [w3, t3], [-w4, t4], [w5, t5]]);
      }
      return legsToPts([[1, 1], [-0.55, 0.6], [1.8, 1.6], [-0.6, 1.1], [1, 1]]);
    },
    leading_diagonal: function (r) { return SHAPES._diag(r); },
    ending_diagonal: function (r) { return SHAPES._diag(r); },
    _diag: function (r) {
      for (var k = 0; k < 80; k++) {
        var w1 = 1, w2 = r.range(0.66, 0.81), w3 = r.range(0.72, 0.92), w4 = w3 * r.range(0.66, 0.81);
        if (w4 >= w2 * 0.95) continue;
        var p2 = 1 - w2, p3 = p2 + w3, p4 = p3 - w4;
        if (p4 >= 0.97 || p4 <= p2 + 0.03 || p3 <= 1.03) continue;
        var w5 = w4 + (w3 - w4) * r.range(0.3, 0.75);
        var t1 = r.range(0.9, 1.1);
        return legsToPts([[w1, t1], [-w2, t1 * r.range(0.6, 0.85)], [w3, t1 * r.range(0.75, 0.95)], [-w4, t1 * r.range(0.5, 0.7)], [w5, t1 * r.range(0.55, 0.8)]]);
      }
      return legsToPts([[1, 1], [-0.72, 0.75], [0.85, 0.85], [-0.6, 0.6], [0.72, 0.7]]);
    },
    zigzag: function (r) {
      var A = 1, B = r.range(0.382, 0.786);
      var C = r.weighted([[1, 0.6], [1.618, 0.2], [0.618, 0.2]]) * r.range(0.92, 1.08);
      if (C < B + 0.15) C = B + r.range(0.18, 0.35);
      var tA = tt(r, A);
      return legsToPts([[A, tA], [-B, tA * r.range(0.45, 0.9)], [C, tt(r, C)]]);
    },
    double_zigzag: function (r) {
      var W = 1, X = r.range(0.35, 0.65), Y = r.range(0.85, 1.2);
      return legsToPts([[W, tt(r, W)], [-X, tt(r, X, 1.1)], [Y, tt(r, Y)]]);
    },
    triple_zigzag: function (r) {
      var W = 1, X1 = r.range(0.35, 0.6), Y = r.range(0.8, 1.1), X2 = r.range(0.35, 0.6), Z = r.range(0.8, 1.1);
      return legsToPts([[W, tt(r, W)], [-X1, tt(r, X1, 1.1)], [Y, tt(r, Y)], [-X2, tt(r, X2, 1.1)], [Z, tt(r, Z)]]);
    },
    regular_flat: function (r) {
      var A = 1, B = r.range(0.92, 1.0), pB = 1 - B, pC = 1 + r.range(0.03, 0.14), C = pC - pB;
      return legsToPts([[A, 1], [-B, r.range(0.9, 1.3)], [C, r.range(0.85, 1.15)]]);
    },
    expanded_flat: function (r) {
      var A = 1, B = r.range(1.15, 1.382), C = Math.max(r.range(1.45, 1.8), B + 0.22);
      return legsToPts([[A, 1], [-B, r.range(1.0, 1.4)], [C, r.range(0.9, 1.2)]]);
    },
    running_flat: function (r) {
      var A = 1, B = r.range(1.1, 1.3), pC = r.range(0.55, 0.85), C = pC - (1 - B);
      return legsToPts([[A, 1], [-B, r.range(1.0, 1.3)], [C, r.range(0.8, 1.1)]]);
    },
    contracting_triangle: function (r) {
      var a = 1, b = a * r.range(0.6, 0.85), c = b * r.range(0.6, 0.85), d = c * r.range(0.6, 0.85), e = d * r.range(0.6, 0.85);
      return legsToPts([[a, 1], [-b, r.range(0.8, 1.0)], [c, r.range(0.95, 1.3)], [-d, r.range(0.7, 0.9)], [e, r.range(0.55, 0.8)]]);
    },
    barrier_triangle: function (r) {
      var a = 1, b = r.range(0.62, 0.82), c = b * r.range(0.6, 0.82), d = c * r.range(0.985, 1.0), e = d * r.range(0.5, 0.78);
      return legsToPts([[a, 1], [-b, r.range(0.8, 1.0)], [c, r.range(0.95, 1.25)], [-d, r.range(0.75, 0.95)], [e, r.range(0.55, 0.8)]]);
    },
    expanding_triangle: function (r) {
      var a = 0.6, b = a * r.range(1.08, 1.25), c = b * r.range(1.08, 1.25), d = c * r.range(1.08, 1.25), e = d * r.range(1.08, 1.25);
      return legsToPts([[a, 0.6], [-b, 0.7], [c, 0.85], [-d, 1.0], [e, 1.15]]);
    },
    double_three: function (r) {
      var W = 1, X = r.range(0.5, 0.82), Y = X * r.range(0.94, 1.12);
      return legsToPts([[W, 1], [-X, r.range(0.7, 1.0)], [Y, r.range(0.9, 1.3)]]);
    },
    triple_three: function (r) {
      var W = 1, X1 = r.range(0.5, 0.82), Y = X1 * r.range(0.94, 1.1), X2 = r.range(0.5, 0.82), Z = X2 * r.range(0.94, 1.1);
      return legsToPts([[W, 1], [-X1, r.range(0.7, 1.0)], [Y, r.range(0.9, 1.2)], [-X2, r.range(0.7, 1.0)], [Z, r.range(0.9, 1.3)]]);
    }
  };

  /* ------------------------------------------------- اختيار الموجات الفرعية */
  function flatType(r, simple) { return simple ? 'regular_flat' : r.weighted([['regular_flat', 0.5], ['expanded_flat', 0.5]]); }
  function isSharp(t) { return t === 'zigzag' || t === 'double_zigzag' || t === 'triple_zigzag'; }

  function prepareCtx(type, depth, r) {
    var ctx = { types: [] }, simple = depth + 1 >= 3;
    if (type === 'double_three') {
      ctx.combo = r.pick([
        [flatType(r, simple), 'zigzag'], ['zigzag', flatType(r, simple)], [flatType(r, simple), flatType(r, simple)],
        ['zigzag', 'contracting_triangle'], [flatType(r, simple), 'contracting_triangle']
      ]);
    }
    if (type === 'triple_three') {
      ctx.combo = r.pick([
        [flatType(r, simple), 'zigzag', flatType(r, simple)], [flatType(r, simple), flatType(r, simple), flatType(r, simple)],
        ['zigzag', flatType(r, simple), 'contracting_triangle'], [flatType(r, simple), flatType(r, simple), 'contracting_triangle'],
        [flatType(r, simple), 'zigzag', 'contracting_triangle']
      ]);
    }
    if (PATTERNS[type].family === 'triangle') ctx.flatLeg = (!simple && r.chance(0.3)) ? r.int(0, 3) : -1;
    return ctx;
  }

  function childType(pt, idx, cdepth, r, ctx) {
    var simple = cdepth >= 3;
    switch (pt) {
      case 'impulse':
        if (idx === 0) return simple ? 'impulse' : r.weighted([['impulse', 0.82], ['leading_diagonal', 0.18]]);
        if (idx === 2) return 'impulse';
        if (idx === 4) return simple ? 'impulse' : r.weighted([['impulse', 0.8], ['ending_diagonal', 0.2]]);
        if (idx === 1) return simple ? r.weighted([['zigzag', 0.75], ['regular_flat', 0.25]])
          : r.weighted([['zigzag', 0.55], ['double_zigzag', 0.15], ['regular_flat', 0.12], ['expanded_flat', 0.18]]);
        // الموجة 4 مع قاعدة التناوب
        var sharp2 = isSharp(ctx.types[1]);
        if (simple) return sharp2 ? r.weighted([['regular_flat', 0.5], ['contracting_triangle', 0.5]]) : 'zigzag';
        return sharp2 ? r.weighted([['regular_flat', 0.22], ['expanded_flat', 0.22], ['contracting_triangle', 0.28], ['barrier_triangle', 0.1], ['expanding_triangle', 0.05], ['double_three', 0.13]])
          : r.weighted([['zigzag', 0.8], ['double_zigzag', 0.2]]);
      case 'leading_diagonal':
      case 'ending_diagonal':
        return 'zigzag';
      case 'zigzag':
        if (idx === 0) return simple ? 'impulse' : r.weighted([['impulse', 0.85], ['leading_diagonal', 0.15]]);
        if (idx === 1) return simple ? r.weighted([['zigzag', 0.6], ['regular_flat', 0.4]])
          : r.weighted([['zigzag', 0.45], ['regular_flat', 0.2], ['expanded_flat', 0.15], ['contracting_triangle', 0.2]]);
        return simple ? 'impulse' : r.weighted([['impulse', 0.85], ['ending_diagonal', 0.15]]);
      case 'double_zigzag':
      case 'triple_zigzag':
        if (idx % 2 === 0) return 'zigzag';
        return simple ? 'zigzag' : r.weighted([['zigzag', 0.6], ['regular_flat', 0.2], ['contracting_triangle', 0.2]]);
      case 'regular_flat':
      case 'expanded_flat':
      case 'running_flat':
        if (idx === 0) return simple ? 'zigzag' : r.weighted([['zigzag', 0.8], ['double_zigzag', 0.2]]);
        if (idx === 1) return simple ? 'zigzag' : r.weighted([['zigzag', 0.6], ['regular_flat', 0.2], ['expanded_flat', 0.2]]);
        return simple ? 'impulse' : r.weighted([['impulse', 0.85], ['ending_diagonal', 0.15]]);
      case 'contracting_triangle':
      case 'barrier_triangle':
      case 'expanding_triangle':
        return idx === ctx.flatLeg ? 'regular_flat' : 'zigzag';
      case 'double_three':
        return idx === 1 ? 'zigzag' : ctx.combo[idx === 0 ? 0 : 1];
      case 'triple_three':
        return idx % 2 === 1 ? 'zigzag' : ctx.combo[idx / 2];
    }
    return 'zigzag';
  }

  /* ------------------------------------------------------- التحقق من القوانين */
  function oLo(c, p0, d) { return d > 0 ? c.lo - p0 : p0 - c.hi; }
  function oHi(c, p0, d) { return d > 0 ? c.hi - p0 : p0 - c.lo; }

  function validateNode(n) {
    var d = n.p1 >= n.p0 ? 1 : -1, ch = n.children, q = [0], i;
    for (i = 0; i < ch.length; i++) q.push((ch[i].p1 - n.p0) * d);
    var lo = function (k) { return oLo(ch[k], n.p0, d); };
    var hi = function (k) { return oHi(ch[k], n.p0, d); };
    var eps = Math.abs(n.p1 - n.p0) * 1e-6;
    // النهاية يجب أن تكون أقصى نقطة للنموذج (ما عدا المثلثات والجاري والتركيبات)
    var fam = PATTERNS[n.type].family;
    if (n.type !== 'running_flat' && fam !== 'triangle' && fam !== 'combo') {
      for (i = 0; i < ch.length; i++) if (hi(i) > q[q.length - 1] + eps) return false;
    }
    switch (n.type) {
      case 'impulse': {
        var w1 = q[1], w3 = q[3] - q[2], w5 = q[5] - q[4];
        if (!(q[1] > 0 && q[2] > eps && lo(1) > eps)) return false;           // 2 لا تتجاوز بداية 1
        if (!(q[3] > q[1])) return false;                                       // 3 تتجاوز نهاية 1
        if (w3 <= w1 && w3 <= w5) return false;                                 // 3 ليست الأقصر
        if (!(q[4] > q[1] && lo(3) > q[1] + eps)) return false;                // 4 لا تدخل منطقة 1
        if (!(q[5] > q[3])) return false;
        if (hi(2) > q[3] + eps) return false;
        return true;
      }
      case 'leading_diagonal':
      case 'ending_diagonal': {
        if (!(q[2] > eps && lo(1) > eps && q[3] > q[1] && q[4] < q[1] && q[4] > q[2] && q[5] > q[3])) return false;
        var a1 = q[1], a2 = q[1] - q[2], a3 = q[3] - q[2], a4 = q[3] - q[4], a5 = q[5] - q[4];
        return a3 < a1 && a4 < a2 && a5 < a3;
      }
      case 'zigzag':
        return q[1] > 0 && q[2] > eps && lo(1) > eps && q[3] > q[1];
      case 'double_zigzag':
        return q[1] > 0 && q[2] > eps && lo(1) > eps && q[3] > q[1];
      case 'triple_zigzag':
        return q[1] > 0 && q[2] > eps && lo(1) > eps && q[3] > q[1] && q[4] > q[2] && q[5] > q[3];
      case 'regular_flat': {
        var rb = (q[1] - q[2]) / q[1];
        return q[1] > 0 && rb >= 0.88 && rb <= 1.06 && q[3] >= q[1] * 0.995 && q[3] <= q[1] * 1.3;
      }
      case 'expanded_flat':
        return q[1] > 0 && q[2] < -0.04 * q[1] && q[3] > q[1] * 1.05;
      case 'running_flat':
        return q[1] > 0 && q[2] < -0.04 * q[1] && q[3] < q[1] * 0.95 && q[3] > 0;
      case 'contracting_triangle':
      case 'barrier_triangle':
        return q[3] < q[1] && q[4] > q[2] && q[5] < q[3] && q[1] > 0;
      case 'expanding_triangle':
        return q[3] > q[1] && q[4] < q[2] && q[5] > q[3];
      case 'double_three':
      case 'triple_three':
        return q[1] > 0 && q[2] > -0.05 * q[1];
    }
    return true;
  }

  /* ------------------------------------------------------------ بناء الشجرة */
  function computeExtremes(n) {
    if (n.leaf) { n.hi = Math.max(n.p0, n.p1); n.lo = Math.min(n.p0, n.p1); return; }
    n.hi = -Infinity; n.lo = Infinity;
    n.children.forEach(function (c) { if (c.hi > n.hi) n.hi = c.hi; if (c.lo < n.lo) n.lo = c.lo; });
  }

  function buildNode(type, depth, p0, p1, t0, t1, r, budget, ghost) {
    var tries = 0;
    while (true) {
      tries++;
      if (--budget.n < 0) throw new Error('budget');
      var node = { type: type, depth: depth, p0: p0, p1: p1, t0: t0, t1: t1, children: [], ghost: !!ghost };
      if (!type || depth >= 4) { node.leaf = true; computeExtremes(node); return node; }
      var pts = SHAPES[type](r), ctx = prepareCtx(type, depth, r), i;
      for (i = 0; i < pts.length - 1; i++) {
        var ct = depth + 1 >= 4 ? null : childType(type, i, depth + 1, r, ctx);
        ctx.types.push(ct);
        var c = buildNode(ct, depth + 1,
          p0 + pts[i][1] * (p1 - p0), p0 + pts[i + 1][1] * (p1 - p0),
          t0 + pts[i][0] * (t1 - t0), t0 + pts[i + 1][0] * (t1 - t0), r, budget, ghost);
        c.label = PATTERNS[type].labels[i];
        c.idx = i;
        node.children.push(c);
      }
      computeExtremes(node);
      if (validateNode(node) || tries >= 25) { node.valid = validateNode(node); return node; }
    }
  }

  function allValid(n) {
    if (n.leaf) return true;
    if (!n.valid && !validateNode(n)) return false;
    for (var i = 0; i < n.children.length; i++) if (!allValid(n.children[i])) return false;
    return true;
  }
  function leaves(n, out) {
    if (n.leaf) { out.push(n); return out; }
    n.children.forEach(function (c) { leaves(c, out); });
    return out;
  }
  function walk(n, fn) { fn(n); if (n.children) n.children.forEach(function (c) { walk(c, fn); }); }

  /* ------------------------------------------------------------- الشموع */
  function buildCandles(segs, r, span) {
    // segs: [{b0,b1,p0,p1}] متتالية
    var eps = span * 0.002, n = segs.length;
    var last = segs[n - 1].b1;
    var O = new Array(last + 1), H = new Array(last + 1), L = new Array(last + 1), C = new Array(last + 1);
    function legLen(k) { return Math.abs(segs[k].p1 - segs[k].p0); }
    // الشمعة الأولى
    var s0 = segs[0], d0 = s0.p1 > s0.p0 ? 1 : -1;
    var c0 = s0.p0 + d0 * legLen(0) * r.range(0.04, 0.12);
    if (d0 > 0) { L[0] = s0.p0; H[0] = c0 + legLen(0) * 0.03; } else { H[0] = s0.p0; L[0] = c0 - legLen(0) * 0.03; }
    O[0] = c0 - d0 * legLen(0) * 0.02; C[0] = c0;
    if (d0 > 0) { O[0] = Math.max(O[0], L[0] + eps); } else { O[0] = Math.min(O[0], H[0] - eps); }
    H[0] = Math.max(H[0], O[0], C[0]); L[0] = Math.min(L[0], O[0], C[0]);

    for (var k = 0; k < n; k++) {
      var s = segs[k], len = legLen(k), dir = s.p1 > s.p0 ? 1 : -1;
      var lo = Math.min(s.p0, s.p1), hi = Math.max(s.p0, s.p1);
      var nb = s.b1 - s.b0;
      var nxt = segs[k + 1];
      var p2 = nxt ? nxt.p1 : s.p1 - dir * len * 0.3;
      var nextLen = nxt ? legLen(k + 1) : len * 0.3;
      // حد داخلي للشمعة قبل المحورية (حتى لا تكسر الشمعة المحورية قاع/قمة الموجة التالية)
      var inner = dir > 0 ? Math.max(s.p0, p2) : Math.min(s.p0, p2);
      // جسر براوني
      var walkv = [0], j, acc = 0;
      for (j = 1; j <= nb; j++) { acc += (r.next() - 0.5); walkv.push(acc); }
      var curve = r.range(-0.25, 0.25);
      for (j = 1; j <= nb; j++) {
        var b = s.b0 + j, f = j / nb;
        var open = C[b - 1], close, high, low;
        if (j < nb) {
          var bridge = walkv[j] - f * walkv[nb];
          var base = s.p0 + (s.p1 - s.p0) * (f + curve * f * (1 - f));
          close = base + bridge * len * 0.22 / Math.sqrt(Math.max(1, nb / 4));
          var cl = lo + eps * 2, ch = hi - eps * 2;
          if (j === nb - 1) { if (dir > 0) cl = Math.max(cl, inner + eps * 2); else ch = Math.min(ch, inner - eps * 2); }
          if (cl > ch) { var mid = (cl + ch) / 2; cl = ch = mid; }
          close = Math.min(ch, Math.max(cl, close));
          var wk = len / nb * r.range(0, 0.45);
          high = Math.min(hi - eps, Math.max(open, close) + wk * r.next());
          low = Math.max(lo + eps, Math.min(open, close) - wk * r.next());
        } else {
          var back = Math.min(len, nextLen) * r.range(0.05, 0.3);
          close = s.p1 - dir * back;
          var wk2 = len / nb * r.range(0, 0.35);
          if (dir > 0) {
            high = s.p1;
            var floor = Math.max(s.p0, p2) + eps;
            low = Math.max(floor, Math.min(open, close) - wk2);
          } else {
            low = s.p1;
            var ceil = Math.min(s.p0, p2) - eps;
            high = Math.min(ceil, Math.max(open, close) + wk2);
          }
        }
        high = Math.max(high, open, close); low = Math.min(low, open, close);
        O[b] = open; H[b] = high; L[b] = low; C[b] = close;
      }
    }
    var out = new Array(last + 1);
    for (var i = 0; i <= last; i++) out[i] = [rnd(O[i]), rnd(H[i]), rnd(L[i]), rnd(C[i])];
    return out;
  }
  function rnd(x) { return Math.round(x * 100) / 100; }

  /* ------------------------------------------------------------ توليد شارت */
  function generateChart(seed, settings) {
    var s = normalizeSettings(settings);
    for (var attempt = 0; attempt < 60; attempt++) {
      var r = makeRng(seed + '#' + attempt);
      try {
        var res = tryGenerate(r, s, seed);
        if (res) return res;
      } catch (e) { if (String(e && e.message) !== 'budget') throw e; }
    }
    throw new Error('تعذّر توليد شارت صالح');
  }

  function tryGenerate(r, s, seed) {
    var rootType = r.pick(s.patterns);
    var dir = r.chance(0.5) ? 1 : -1;
    var budget = { n: 40000 };
    var root = buildNode(rootType, 0, 0, dir, 0, 1, r, budget, false);
    if (!allValid(root)) return null;

    var parts = [root];
    var firstDir = root.children[0].p1 > root.children[0].p0 ? 1 : -1;
    var lastC = root.children[root.children.length - 1];
    var lastDir = lastC.p1 > lastC.p0 ? 1 : -1;
    var range = root.hi - root.lo;
    if (s.context) {
      // حركة سابقة عكس اتجاه أول موجة، وحركة لاحقة عكس آخر موجة
      var inAmp = range * r.range(0.35, 0.6), inT = r.range(0.14, 0.22);
      var inType = r.weighted([['impulse', 0.6], ['zigzag', 0.4]]);
      var pre = buildNode(inType, 1, root.p0 + firstDir * inAmp, root.p0, -inT, 0, r, budget, true);
      var outAmp = range * r.range(0.2, 0.38), outT = r.range(0.08, 0.13);
      var post = buildNode('zigzag', 1, root.p1, root.p1 - lastDir * outAmp, 1, 1 + outT, r, budget, true);
      if (!allValid(pre) || !allValid(post)) return null;
      // الحركة السابقة يجب ألا تتجاوز بداية النموذج، واللاحقة يجب ألا تتجاوز نهايته
      if (firstDir > 0 ? pre.lo < root.p0 - 1e-9 : pre.hi > root.p0 + 1e-9) return null;
      if (lastDir > 0 ? post.hi > root.p1 + 1e-9 : post.lo < root.p1 - 1e-9) return null;
      parts = [pre, root, post];
    }
    var segs = [];
    parts.forEach(function (p) { leaves(p, segs); });
    if (segs.length > 2200) return null;

    // الزمن → أرقام الشموع
    var tMin = segs[0].t0, tMax = segs[segs.length - 1].t1;
    var N = Math.max(s.bars, Math.ceil(segs.length * 2.2));
    var bIdx = [0], k;
    for (k = 0; k < segs.length; k++) {
      var b = Math.round((segs[k].t1 - tMin) / (tMax - tMin) * N);
      b = Math.max(b, bIdx[k] + 2);
      bIdx.push(b);
    }
    for (k = 0; k < segs.length; k++) { segs[k].b0 = bIdx[k]; segs[k].b1 = bIdx[k + 1]; }

    // تحويل الأسعار إلى نطاق واقعي
    var allLo = Infinity, allHi = -Infinity;
    segs.forEach(function (g) { allLo = Math.min(allLo, g.p0, g.p1); allHi = Math.max(allHi, g.p0, g.p1); });
    var base = r.range(12, 180), span = base * r.range(0.55, 1.4);
    var tx = function (p) { return base + (p - allLo) / (allHi - allLo) * span; };
    parts.forEach(function (p) { walk(p, function (n) { n.p0 = tx(n.p0); n.p1 = tx(n.p1); }); });

    // أرقام الشموع للعقد
    function assignBars(n) {
      if (n.leaf) return;
      n.children.forEach(assignBars);
      n.b0 = n.children[0].leaf ? n.children[0].b0 : n.children[0].b0;
      n.b1 = n.children[n.children.length - 1].b1;
    }
    parts.forEach(assignBars);

    var candles = buildCandles(segs, r, span);

    // مفتاح الإجابة
    var key = [];
    walk(root, function (n) {
      if (n.depth >= 1 && n.depth <= 3 && n.label) {
        key.push({ d: n.depth, l: n.label, b: n.b1, s: n.p1 > n.p0 ? 'H' : 'L', t: n.type });
      }
    });
    key.sort(function (a, b) { return a.b - b.b || a.d - b.d; });

    var baseTf = s.timeframes[0], step = TIMEFRAMES[baseTf] * 60;
    var dayStart = Date.UTC(2021, 0, 4) / 1000 + r.int(0, 900) * 86400;
    return {
      seed: seed,
      rootType: rootType,
      dir: dir,
      baseTf: baseTf,
      timeframes: s.timeframes.slice(),
      defaultTf: s.defaultTf,
      t0: dayStart,
      step: step,
      start: root.b0,
      end: root.b1,
      candles: candles,
      key: key
    };
  }

  function publicChart(chart) {
    var c = {};
    for (var k in chart) if (chart.hasOwnProperty(k) && k !== 'key' && k !== 'rootType' && k !== 'seed' && k !== 'start' && k !== 'end' && k !== 'dir') c[k] = chart[k];
    return c;
  }

  /* --------------------------------------------------------- تجميع الفريمات */
  function aggregate(chart, tf) {
    var factor = Math.round(TIMEFRAMES[tf] / TIMEFRAMES[chart.baseTf]) || 1;
    var out = [], cs = chart.candles;
    for (var i = 0; i < cs.length; i += factor) {
      var o = cs[i][0], h = -Infinity, l = Infinity, c = cs[i][3], hiIdx = i, loIdx = i;
      for (var j = i; j < Math.min(cs.length, i + factor); j++) {
        if (cs[j][1] > h) { h = cs[j][1]; hiIdx = j; }
        if (cs[j][2] < l) { l = cs[j][2]; loIdx = j; }
        c = cs[j][3];
      }
      out.push({ time: chart.t0 + i * chart.step, open: o, high: h, low: l, close: c, b0: i, b1: Math.min(cs.length, i + factor) - 1, hiIdx: hiIdx, loIdx: loIdx });
    }
    return out;
  }
  function tfFactor(chart, tf) { return Math.round(TIMEFRAMES[tf] / TIMEFRAMES[chart.baseTf]) || 1; }

  /* ---------------------------------------------------------------- التصحيح */
  function grade(chart, answer, settings) {
    var s = normalizeSettings(settings);
    answer = answer || {};
    var labels = (answer.labels || []).map(function (x, i) { return { d: +x.d, l: String(x.l), b: +x.b, s: x.s, i: i }; });
    var N = chart.candles.length;
    var res = { perDegree: {}, marks: labels.map(function () { return null; }), missing: [], pattern: null };
    var wSum = 0, wScore = 0;
    s.degrees.forEach(function (d) {
      var E = chart.key.filter(function (k) { return k.d === d; }).map(function (k) { return { k: k, used: false }; });
      var S = labels.filter(function (x) { return x.d === d; }).sort(function (a, b) { return a.b - b.b; });
      var avg = (chart.end - chart.start) / Math.max(1, E.length);
      var tol = Math.max(2, Math.round(s.tolerance * avg));
      var matched = 0;
      S.forEach(function (x) {
        var best = null, bd = Infinity;
        E.forEach(function (e) {
          if (e.used || e.k.l !== x.l) return;
          var dist = Math.abs(e.k.b - x.b);
          if (dist <= tol && dist < bd) { bd = dist; best = e; }
        });
        if (best && best.k.s === x.s) { best.used = true; matched++; res.marks[x.i] = { ok: true, b: best.k.b }; }
        else res.marks[x.i] = { ok: false, reason: best ? 'side' : 'pos' };
      });
      E.forEach(function (e) { if (!e.used) res.missing.push(e.k); });
      var extras = S.length - matched;
      var sc = E.length ? Math.max(0, (matched - 0.5 * extras) / E.length) : 0;
      res.perDegree[d] = { matched: matched, total: E.length, extras: extras, tol: tol, score: sc };
      var w = Number(s.weights[d]) || 0; wSum += w; wScore += w * sc;
    });
    if (s.askPatternName) {
      var given = answer.pattern || '', exp = chart.rootType, ps = 0;
      if (given === exp) ps = 1;
      else if (PATTERNS[given] && PATTERNS[given].family === PATTERNS[exp].family) ps = 0.5;
      res.pattern = { expected: exp, given: given, score: ps };
      var wn = Number(s.weights.name) || 0; wSum += wn; wScore += wn * ps;
    }
    res.score = wSum ? Math.round(wScore / wSum * 1000) / 10 : 0;
    return res;
  }

  return {
    makeRng: makeRng,
    PATTERNS: PATTERNS,
    PATTERN_KEYS: PATTERN_KEYS,
    DEGREES: DEGREES,
    SEQUENCES: SEQUENCES,
    ALL_LABELS: ALL_LABELS,
    TIMEFRAMES: TIMEFRAMES,
    TF_AR: TF_AR,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    normalizeSettings: normalizeSettings,
    displayLabel: displayLabel,
    generateChart: generateChart,
    publicChart: publicChart,
    aggregate: aggregate,
    tfFactor: tfFactor,
    grade: grade,
    _validateNode: validateNode
  };
})();


/* ---------------- server-core.js ---------------- */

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
