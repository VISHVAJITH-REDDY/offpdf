// Builds dist/offpdf.html: one file with pdf-lib, the core and the UI inlined. Open it from disk or host it anywhere.
const fs = require('fs');
const safe = (s) => s.replace(/<\/script/gi, '<\\/script');
const tpl = fs.readFileSync('src/index.template.html', 'utf8');
const html = tpl
  .replace('/*PDFLIB*/', () => safe(fs.readFileSync('node_modules/pdf-lib/dist/pdf-lib.min.js', 'utf8')))
  .replace('/*CORE*/', () => safe(fs.readFileSync('src/core.js', 'utf8')))
  .replace('/*APP*/', () => safe(fs.readFileSync('src/app.js', 'utf8')));
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/offpdf.html', html);
console.log('dist/offpdf.html', (html.length / 1024).toFixed(0) + ' KB');
