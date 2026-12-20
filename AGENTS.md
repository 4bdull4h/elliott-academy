# دليل المطوّر / AGENTS.md (اقرأه قبل أي تعديل)

منصة ثابتة على GitHub Pages + خادم Google Apps Script (قاعدة بيانات Google Sheets). لا يوجد build للواجهة.

## الملفات
- `assets/js/engine.js` — مولّد الشارتات (أشكال النماذج الـ14، شجرة 3 درجات + درجة رابعة غير مرقّمة كملمس)، التحقق من القوانين، الشموع، تجميع الفريمات، المصحّح `grade()`. **مشترك بين المتصفح والخادم.**
- `assets/js/server-core.js` — كل منطق الخادم (حسابات، اختبارات، محاولات، تصحيح) فوق واجهة db مجردة: `all/get/put/del/prop/setProp`. **مشترك بين المتصفح (وضع محلي) والخادم.**
- `apps-script/server-sheets.src.js` — تنفيذ db فوق Google Sheets + `doGet/doPost` + `CONFIG`.
- `apps-script/Code.gs` — **ملف مولَّد**: لا تعدّله يدويًا. بعد أي تعديل على الملفات الثلاثة أعلاه شغّل:
  `node tools/build-gs.js` ثم الصق Code.gs الجديد في Apps Script وانشر **New version** على نفس النشر.
- `assets/js/api.js` — يرسل `{action, payload, token}` بـ POST نصي إلى `API_URL` (في `config.js`)، أو للخادم المحلي إن كان فارغًا.
- `assets/js/chart-board.js` — الشارت (lightweight-charts v4.2.3 في `assets/vendor`) + طبقة canvas لرسم العلامات + أدوات الترقيم.
- `assets/js/student.js`, `teacher.js`, `ui.js`, `assets/css/style.css`, `index.html`, `teacher.html` — الواجهات (تعديلها لا يحتاج تحديث الخادم).

## مفاهيم مهمة
- العلامة: `{d: 1|2|3 (الدرجة), l: '1'..'5'|'A'..'E'|'W'|'X'|'Y'|'Z', b: رقم الشمعة في الفريم الأساسي (الأصغر), s: 'H'|'L'}`.
- الشارت يُولَّد حتميًا من `seed` + الإعدادات. الخادم يخزن seeds فقط ويعيد التوليد عند الإرسال والتصحيح والمراجعة.
  ⚠️ أي تغيير في `generateChart` أو `makeRng` يغيّر شارتات المحاولات القديمة عند مراجعتها.
- مفتاح الإجابة (`key`, `rootType`, `seed`) لا يُرسل للطالب أثناء الاختبار (`publicChart`).
- منع الرجوع مفروض في الخادم: `answer` يقبل فقط `index === attempt.current`.
- الإجراءات التي تبدأ بـ `t.` للمعلم (توكن دور t)، وإجراءات الطالب: me, exams, start, answer, results, review.

## الاختبار
- محليًا: اترك `API_URL` فارغًا وشغّل `python -m http.server` في جذر المستودع (كلمة مرور المعلم المحلية teacher123).
- تأكد أن `node -e "require('./assets/js/engine.js')"` يعمل، وأن ترقيم المفتاح نفسه يعطي 100% في `EW.grade`.
- واجهة المستخدم بالعربية (RTL)؛ الشارت داخل حاوية `dir=ltr`.
