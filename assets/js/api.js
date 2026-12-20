/* طبقة الاتصال: Google Apps Script أو خادم محلي داخل المتصفح */
(function () {
  'use strict';
  var cfg = window.EWA_CONFIG || {};
  var remote = !!(cfg.API_URL && /^https:\/\//.test(cfg.API_URL));

  function LocalDB() {
    var KEY = 'ewa_local_db_v1';
    var data;
    try { data = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { data = {}; }
    data.tables = data.tables || {}; data.props = data.props || {};
    function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { console.warn(e); } }
    function t(name) { return (data.tables[name] = data.tables[name] || {}); }
    return {
      all: function (n) { var o = t(n); return Object.keys(o).map(function (k) { return JSON.parse(JSON.stringify(o[k])); }); },
      get: function (n, id) { var v = t(n)[id]; return v ? JSON.parse(JSON.stringify(v)) : null; },
      put: function (n, obj) { t(n)[obj.id] = JSON.parse(JSON.stringify(obj)); save(); },
      del: function (n, id) { delete t(n)[id]; save(); },
      prop: function (k) { return data.props[k] || null; },
      setProp: function (k, v) { data.props[k] = v; save(); }
    };
  }

  // يُعاد تحميل البيانات مع كل طلب حتى تبقى صفحتا المعلم والطالب متزامنتين في نفس المتصفح
  function localServer() {
    return EWServer.create(LocalDB(), { teacherPassword: cfg.LOCAL_TEACHER_PASSWORD || 'teacher123', local: true });
  }

  function call(action, payload, role) {
    var token = role ? localStorage.getItem('ewa_token_' + role) : null;
    var p;
    if (remote) {
      p = fetch(cfg.API_URL, {
        method: 'POST',
        // text/plain لتفادي طلب CORS المسبق مع Apps Script
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: action, payload: payload || {}, token: token })
      }).then(function (r) {
        if (!r.ok) throw new Error('تعذّر الاتصال بالخادم (' + r.status + ')');
        return r.json();
      }, function () { throw new Error('تعذّر الاتصال بالخادم، تحقق من الإنترنت'); });
    } else {
      p = new Promise(function (res) {
        setTimeout(function () { res(localServer().safeHandle(action, payload || {}, token)); }, 60);
      });
    }
    return p.then(function (r) {
      if (!r || !r.ok) {
        var msg = (r && r.error) || 'خطأ غير معروف';
        if (/الجلسة|تسجيل الدخول|جلسة/.test(msg) && role) localStorage.removeItem('ewa_token_' + role);
        throw new Error(msg);
      }
      return r.data;
    });
  }

  window.API = {
    remote: remote,
    call: call,
    setToken: function (role, tok) { if (tok) localStorage.setItem('ewa_token_' + role, tok); else localStorage.removeItem('ewa_token_' + role); },
    hasToken: function (role) { return !!localStorage.getItem('ewa_token_' + role); }
  };
})();
