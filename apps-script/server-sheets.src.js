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
