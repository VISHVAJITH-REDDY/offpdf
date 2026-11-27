const test = require('node:test');
const assert = require('node:assert/strict');
const PDFLib = require('pdf-lib');
const core = require('../src/core.js')(PDFLib);

async function makePdf(n, size = [200, 300]) {
  const d = await PDFLib.PDFDocument.create();
  for (let i = 1; i <= n; i++) d.addPage(size).drawText('Body' + i, { x: 20, y: 150 });
  return d.save();
}
let pdfjs;
async function texts(bytes) {
  pdfjs = pdfjs || (await import('pdfjs-dist/legacy/build/pdf.mjs'));
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: false }).promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) out.push((await (await doc.getPage(i)).getTextContent()).items.map((t) => t.str).join(' '));
  return out;
}
const load = (b) => PDFLib.PDFDocument.load(b);

test('page numbers: format, start, from', async () => {
  const t = await texts(await core.addPageNumbers(await makePdf(3), { format: 'Page {n} of {total}' }));
  assert.match(t[0], /Page 1 of 3/); assert.match(t[2], /Page 3 of 3/);
  const t2 = await texts(await core.addPageNumbers(await makePdf(3), { from: 2, start: 10 }));
  assert.doesNotMatch(t2[0], /\b10\b/);
  assert.match(t2[1], /\b10\b/); assert.match(t2[2], /\b11\b/);
  await assert.rejects(core.addPageNumbers(await makePdf(1), { position: 'middle' }), /position/);
  await assert.rejects(core.addPageNumbers(await makePdf(1), { format: '页 {n}' }), /characters/);
});

test('watermark: all pages, chosen pages, validation', async () => {
  const pdf = await makePdf(3);
  const all = await texts(await core.watermark(pdf, 'DRAFT'));
  assert.ok(all.every((x) => x.includes('DRAFT')));
  const some = await texts(await core.watermark(pdf, 'DRAFT', { pages: '2' }));
  assert.deepEqual(some.map((x) => x.includes('DRAFT')), [false, true, false]);
  await assert.rejects(core.watermark(pdf, '  '), /watermark text/);
  await assert.rejects(core.watermark(pdf, 'секрет'), /characters/);
});

test('crop shrinks every page and rejects empty or oversized trims', async () => {
  const out = await load(await core.crop(await makePdf(2), { top: 10, bottom: 20, left: 5, right: 5 }));
  for (const p of out.getPages()) { assert.equal(p.getWidth(), 190); assert.equal(p.getHeight(), 270); }
  await assert.rejects(core.crop(await makePdf(1), {}), /at least one/);
  await assert.rejects(core.crop(await makePdf(1), { top: 295, bottom: 5 }), /nothing/);
  await assert.rejects(core.crop(await makePdf(1), { top: -1 }), /negative/);
});

test('metadata: set, read back, clear', async () => {
  const pdf = await makePdf(1);
  const set = await core.setMetadata(pdf, { title: 'T1', author: 'Me', keywords: 'a, b' });
  const m = await core.getMetadata(set);
  assert.deepEqual([m.title, m.author, m.subject, m.keywords], ['T1', 'Me', '', 'a b']);
  const cleared = await core.getMetadata(await core.setMetadata(set, {}, true));
  assert.equal(cleared.title, ''); assert.equal(cleared.author, ''); assert.equal(cleared.keywords, '');
});

test('flatten needs a form', async () => {
  await assert.rejects(core.flatten(await makePdf(1)), /no form fields/);
  const d = await PDFLib.PDFDocument.create();
  const page = d.addPage([200, 200]);
  const f = d.getForm().createTextField('name'); f.setText('Ada'); f.addToPage(page, { x: 10, y: 10, width: 100, height: 20 });
  const flat = await load(await core.flatten(await d.save()));
  assert.equal(flat.getForm().getFields().length, 0);
});

test('insert blank pages', async () => {
  const out = await load(await core.insertBlank(await makePdf(2, [250, 350]), 1, 2));
  assert.equal(out.getPageCount(), 4);
  assert.deepEqual(out.getPages().map((p) => p.getWidth()), [250, 250, 250, 250]);
  const t = await texts(await core.insertBlank(await makePdf(2), 1, 2));
  assert.deepEqual(t.map((x) => x.trim()), ['Body1', '', '', 'Body2']);
  await assert.rejects(core.insertBlank(await makePdf(2), 5, 1), /0 to 2/);
});

test('stamp a signature image on a chosen page and corner', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEElEQVR4nGP4z8DwHwyBNAAZxQz9PzcSXwAAAABJRU5ErkJggg==', 'base64');
  const pdf = await makePdf(2);
  const out = await load(await core.stampImage(pdf, png, { page: 1, position: 'bottom-left', widthPt: 100 }));
  assert.equal(out.getPageCount(), 2);
  // the stamped page now lists an image resource; the other page does not
  const hasImage = (p) => { const x = p.node.Resources(); const xo = x && x.lookup(PDFLib.PDFName.of('XObject')); return !!xo && xo.keys().length > 0; };
  assert.equal(hasImage(out.getPage(0)), true);
  assert.equal(hasImage(out.getPage(1)), false);
  await assert.rejects(core.stampImage(pdf, png, { page: 3 }), /1 to 2/);
  await assert.rejects(core.stampImage(pdf, png, { position: 'nowhere' }), /position/);
  await assert.rejects(core.stampImage(pdf, Buffer.from('nope')), /PNG or JPG/);
});
