// Writes the sample PDFs the browser test uses (a.pdf: 3 pages, b.pdf: 2 pages).
const { PDFDocument } = require('pdf-lib');
const fs = require('fs');
const path = require('path');
(async () => {
  for (const [name, count] of [['a', 3], ['b', 2]]) {
    const d = await PDFDocument.create();
    for (let i = 1; i <= count; i++) d.addPage([200 + i, 300]).drawText(name + i);
    fs.writeFileSync(path.join(__dirname, 'fixtures', name + '.pdf'), await d.save());
  }
})();
