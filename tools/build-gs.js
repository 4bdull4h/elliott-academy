// يبني apps-script/Code.gs من ملفات المحرك والخادم (شغّل: node tools/build-gs.js)
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const strip = s => s.replace(/\nif \(typeof module[^\n]*\n?/g, '\n');
const out = [
  '/* ملف مولَّد تلقائيًا — Code.gs لأكاديمية إليوت. عدّل CONFIG في الأعلى فقط. */',
  read('apps-script/server-sheets.src.js'),
  '/* ---------------- engine.js ---------------- */',
  strip(read('assets/js/engine.js')),
  '/* ---------------- server-core.js ---------------- */',
  strip(read('assets/js/server-core.js'))
].join('\n\n');
fs.writeFileSync(path.join(root, 'apps-script/Code.gs'), out);
console.log('Code.gs', out.length, 'bytes');
