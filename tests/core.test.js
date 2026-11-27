const test = require('node:test');
const assert = require('node:assert/strict');
const PDFLib = require('pdf-lib');
const core = require('../src/core.js')(PDFLib);

async function makePdf(n, label = 'P') {
  const d = await PDFLib.PDFDocument.create();
  for (let i = 1; i <= n; i++) {
    const p = d.addPage([200 + i, 300]); // each page's width tells it apart
    p.drawText(`${label}${i}`);
  }
  return d.save();
}
const widths = async (bytes) => (await PDFLib.PDFDocument.load(bytes)).getPages().map((p) => Math.round(p.getWidth()));

test('parseRanges', () => {
  assert.deepEqual(core.parseRanges('1-3, 5', 9), [1, 2, 3, 5]);
  assert.deepEqual(core.parseRanges('8-', 10), [8, 9, 10]);
  assert.deepEqual(core.parseRanges('-2', 10), [1, 2]);
  assert.deepEqual(core.parseRanges('3,1,3', 5), [3, 1, 3]);
  assert.deepEqual(core.parseRanges('4-2', 5), [4, 3, 2]);
  for (const bad of ['', 'x', '0', '6', '1-9', '2--3']) assert.throws(() => core.parseRanges(bad, 5), bad);
});

test('merge keeps order and page count', async () => {
  const out = await core.merge([await makePdf(2, 'A'), await makePdf(3, 'B')]);
  assert.deepEqual(await widths(out), [201, 202, 201, 202, 203]);
  await assert.rejects(core.merge([await makePdf(1)]));
});

test('split into several files', async () => {
  const files = await core.split(await makePdf(6), '1-2; 3,5; 6');
  assert.equal(files.length, 3);
  assert.deepEqual(await widths(files[0].bytes), [201, 202]);
  assert.deepEqual(await widths(files[1].bytes), [203, 205]);
  assert.deepEqual(await widths(files[2].bytes), [206]);
});

test('extract, remove and reorder', async () => {
  const pdf = await makePdf(5);
  assert.deepEqual(await widths(await core.extract(pdf, '2-3')), [202, 203]);
  assert.deepEqual(await widths(await core.removePages(pdf, '1, 4-5')), [202, 203]);
  assert.deepEqual(await widths(await core.reorder(pdf, '5,1-2')), [205, 201, 202]);
  await assert.rejects(core.removePages(pdf, '1-5'), /every page/);
});

test('rotate chosen pages or all', async () => {
  const pdf = await makePdf(3);
  const some = await PDFLib.PDFDocument.load(await core.rotate(pdf, '2', 90));
  assert.deepEqual(some.getPages().map((p) => p.getRotation().angle), [0, 90, 0]);
  const all = await PDFLib.PDFDocument.load(await core.rotate(await core.rotate(pdf, '', 90), '', 270));
  assert.deepEqual(all.getPages().map((p) => p.getRotation().angle), [0, 0, 0]);
  await assert.rejects(core.rotate(pdf, '', 45));
});

test('images to pdf', async () => {
  // a 2x1 PNG and a tiny JPEG, generated here so the test needs no fixture files
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEElEQVR4nGP4z8DwHwyBNAAZxQz9PzcSXwAAAABJRU5ErkJggg==', 'base64');
  const out = await core.imagesToPdf([png]);
  const doc = await PDFLib.PDFDocument.load(out);
  assert.equal(doc.getPageCount(), 1);
  assert.deepEqual([doc.getPage(0).getWidth(), doc.getPage(0).getHeight()], [2, 1]);
  await assert.rejects(core.imagesToPdf([Buffer.from('GIF89a')]), /JPG and PNG/);
  await assert.rejects(core.imagesToPdf([]));
});
