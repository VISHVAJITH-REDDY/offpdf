// node tests/inspect.js file.pdf -> {"pages":N,"rotations":[...]}
const { PDFDocument } = require('pdf-lib');
PDFDocument.load(require('fs').readFileSync(process.argv[2])).then((d) =>
  console.log(JSON.stringify({ pages: d.getPageCount(), rotations: d.getPages().map((p) => p.getRotation().angle) })));
