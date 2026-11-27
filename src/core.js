// offpdf core: every PDF operation, with no DOM. Works in the browser (window.OffPdf) and in Node (require).
// PDFLib is pdf-lib; it is passed in so the same code runs in both places.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.OffPdf = factory(root.PDFLib);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (PDFLib) {
  const { PDFDocument, degrees } = PDFLib;

  // "1-3, 5, 8-" -> [1,2,3,5,8,...,n] (1-based, in the order written, duplicates kept so a page can repeat).
  function parseRanges(text, n) {
    const out = [];
    const s = String(text || '').trim();
    if (!s) throw new Error('Enter the pages, for example 1-3, 5');
    for (const raw of s.split(',')) {
      const part = raw.trim();
      if (!part) continue;
      const m = /^(\d*)\s*-\s*(\d*)$/.exec(part);
      let a, b;
      if (m && (m[1] || m[2])) { a = m[1] ? +m[1] : 1; b = m[2] ? +m[2] : n; }
      else if (/^\d+$/.test(part)) { a = b = +part; }
      else throw new Error(`"${part}" is not a page or a range`);
      if (a < 1 || b < 1 || a > n || b > n) throw new Error(`Pages go from 1 to ${n}; "${part}" is outside that`);
      const step = a <= b ? 1 : -1;
      for (let p = a; step > 0 ? p <= b : p >= b; p += step) out.push(p);
    }
    if (!out.length) throw new Error('No pages selected');
    return out;
  }

  const load = (bytes) => PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });

  async function pageCount(bytes) { return (await load(bytes)).getPageCount(); }

  async function copyPages(srcBytes, pages1, rotateBy) {
    const src = await load(srcBytes);
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, pages1.map((p) => p - 1));
    copied.forEach((pg) => {
      if (rotateBy) pg.setRotation(degrees((pg.getRotation().angle + rotateBy) % 360));
      out.addPage(pg);
    });
    return out.save();
  }

  async function merge(list) {
    if (list.length < 2) throw new Error('Choose at least two PDFs to merge');
    const out = await PDFDocument.create();
    for (const bytes of list) {
      const src = await load(bytes);
      (await out.copyPages(src, src.getPageIndices())).forEach((p) => out.addPage(p));
    }
    return out.save();
  }

  // One PDF per range group: "1-3; 4-6" -> two files. Within a group commas still pick pages.
  async function split(bytes, spec) {
    const n = await pageCount(bytes);
    const groups = String(spec).split(';').map((g) => g.trim()).filter(Boolean);
    if (!groups.length) throw new Error('Enter the pages for each file, for example 1-3; 4-6');
    const files = [];
    for (const g of groups) files.push({ label: g, bytes: await copyPages(bytes, parseRanges(g, n)) });
    return files;
  }

  async function extract(bytes, spec) {
    return copyPages(bytes, parseRanges(spec, await pageCount(bytes)));
  }

  async function removePages(bytes, spec) {
    const n = await pageCount(bytes);
    const drop = new Set(parseRanges(spec, n));
    const keep = [];
    for (let p = 1; p <= n; p++) if (!drop.has(p)) keep.push(p);
    if (!keep.length) throw new Error('That would remove every page');
    return copyPages(bytes, keep);
  }

  // Rotate chosen pages (all when spec is empty) by 90, 180 or 270 degrees clockwise.
  async function rotate(bytes, spec, angle) {
    if (![90, 180, 270].includes(angle)) throw new Error('Rotate by 90, 180 or 270');
    const doc = await load(bytes);
    const n = doc.getPageCount();
    const pages = String(spec || '').trim() ? parseRanges(spec, n) : doc.getPageIndices().map((i) => i + 1);
    for (const p of new Set(pages)) {
      const page = doc.getPage(p - 1);
      page.setRotation(degrees((page.getRotation().angle + angle) % 360));
    }
    return doc.save();
  }

  // New order given as a page list: "3,1,2" or "2-4,1". Pages not listed are left out.
  async function reorder(bytes, spec) {
    return copyPages(bytes, parseRanges(spec, await pageCount(bytes)));
  }

  function sniff(bytes) {
    const b = new Uint8Array(bytes);
    if (b[0] === 0xff && b[1] === 0xd8) return 'jpg';
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
    return null;
  }

  // One page per image, sized to the image.
  async function imagesToPdf(list) {
    if (!list.length) throw new Error('Choose at least one JPG or PNG');
    const out = await PDFDocument.create();
    for (const bytes of list) {
      const kind = sniff(bytes);
      if (!kind) throw new Error('Only JPG and PNG images are supported');
      const img = kind === 'jpg' ? await out.embedJpg(bytes) : await out.embedPng(bytes);
      const page = out.addPage([img.width, img.height]);
      page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    }
    return out.save();
  }

  return { parseRanges, pageCount, merge, split, extract, removePages, rotate, reorder, imagesToPdf };
});
