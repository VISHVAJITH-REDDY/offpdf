// offpdf core: every PDF operation, with no DOM. Works in the browser (window.OffPdf) and in Node (require).
// PDFLib is pdf-lib; it is passed in so the same code runs in both places.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.OffPdf = factory(root.PDFLib);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (PDFLib) {
  const { PDFDocument, degrees, StandardFonts, rgb } = PDFLib;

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


  const STAMP_POSITIONS = ['bottom-right', 'bottom-left', 'bottom-center', 'center', 'top-right', 'top-left', 'top-center'];

  // Place a PNG or JPG (a signature, a stamp, a logo) on one page. widthPt is the image's width on the page in points.
  async function stampImage(bytes, imageBytes, o = {}) {
    const kind = sniff(imageBytes);
    if (!kind) throw new Error('The signature must be a PNG or JPG image');
    const pos = o.position || 'bottom-right';
    if (!STAMP_POSITIONS.includes(pos)) throw new Error('Unknown position');
    const doc = await load(bytes);
    const n = doc.getPageCount();
    const pageNo = Math.trunc(o.page || n);
    if (!(pageNo >= 1 && pageNo <= n)) throw new Error(`Choose a page from 1 to ${n}`);
    const img = kind === 'png' ? await doc.embedPng(imageBytes) : await doc.embedJpg(imageBytes);
    const page = doc.getPage(pageNo - 1);
    const { width: pw, height: ph } = page.getSize();
    const w = Math.max(20, Math.min(o.widthPt || 150, pw - 20));
    const h = (w * img.height) / img.width;
    const margin = 36;
    const x = pos.endsWith('left') ? margin : pos.endsWith('right') ? pw - margin - w : (pw - w) / 2;
    const y = pos.startsWith('top') ? ph - margin - h : pos === 'center' ? (ph - h) / 2 : margin;
    page.drawImage(img, { x, y, width: w, height: h });
    return doc.save();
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


  const POSITIONS = ['bottom-center', 'bottom-left', 'bottom-right', 'top-center', 'top-left', 'top-right'];

  // Standard PDF fonts only cover Latin text; say so instead of throwing a cryptic error.
  async function latinFont(doc, text) {
    const font = await doc.embedFont(StandardFonts.Helvetica);
    try { font.widthOfTextAtSize(text, 10); } catch (e) { throw new Error('This text has characters the built-in font cannot draw (Latin letters, digits and common punctuation only)'); }
    return font;
  }

  // Number the pages. format: "{n}" or "{n} / {total}". start: first number. from: first page to number (1-based).
  async function addPageNumbers(bytes, o = {}) {
    const pos = o.position || 'bottom-center';
    if (!POSITIONS.includes(pos)) throw new Error('Unknown position');
    const format = o.format || '{n}';
    const start = Number.isFinite(o.start) ? Math.trunc(o.start) : 1;
    const from = Math.max(1, Math.trunc(o.from || 1));
    const size = o.size || 12;
    const doc = await load(bytes);
    const font = await latinFont(doc, format.replace(/\{n\}|\{total\}/g, '0'));
    const pages = doc.getPages();
    const margin = 28;
    pages.forEach((page, i) => {
      if (i + 1 < from) return;
      const text = format.replace(/\{n\}/g, String(start + i + 1 - from)).replace(/\{total\}/g, String(start + pages.length - from));
      const w = font.widthOfTextAtSize(text, size);
      const { width, height } = page.getSize();
      const x = pos.endsWith('left') ? margin : pos.endsWith('right') ? width - margin - w : (width - w) / 2;
      const y = pos.startsWith('top') ? height - margin - size : margin;
      page.drawText(text, { x, y, size, font, color: rgb(0.2, 0.2, 0.2) });
    });
    return doc.save();
  }

  // Diagonal text across every page (or the chosen pages).
  async function watermark(bytes, text, o = {}) {
    text = String(text || '').trim();
    if (!text) throw new Error('Enter the watermark text');
    const doc = await load(bytes);
    const font = await latinFont(doc, text);
    const n = doc.getPageCount();
    const only = o.pages && String(o.pages).trim() ? new Set(parseRanges(o.pages, n)) : null;
    const angle = o.angle ?? 45;
    const opacity = o.opacity ?? 0.2;
    doc.getPages().forEach((page, i) => {
      if (only && !only.has(i + 1)) return;
      const { width, height } = page.getSize();
      const size = o.size || Math.max(18, Math.min(120, (Math.min(width, height) * 0.9) / Math.max(1, font.widthOfTextAtSize(text, 1))));
      const tw = font.widthOfTextAtSize(text, size);
      const rad = (angle * Math.PI) / 180;
      // centre the text on the page: move the origin back by half the text's width and height, rotated
      const x = width / 2 - (tw / 2) * Math.cos(rad) + (size * 0.35) * Math.sin(rad);
      const y = height / 2 - (tw / 2) * Math.sin(rad) - (size * 0.35) * Math.cos(rad);
      page.drawText(text, { x, y, size, font, rotate: degrees(angle), color: rgb(0.5, 0.5, 0.5), opacity });
    });
    return doc.save();
  }

  // Trim margins (points) from every page by shrinking its crop box. The content stays in the file.
  async function crop(bytes, m) {
    const t = +m.top || 0, r = +m.right || 0, b = +m.bottom || 0, l = +m.left || 0;
    if ([t, r, b, l].some((v) => v < 0)) throw new Error('Margins cannot be negative');
    if (!t && !r && !b && !l) throw new Error('Enter at least one margin to trim');
    const doc = await load(bytes);
    doc.getPages().forEach((page, i) => {
      const box = page.getCropBox();
      const w = box.width - l - r, h = box.height - t - b;
      if (w < 10 || h < 10) throw new Error(`Page ${i + 1} would be left with nothing; use smaller margins`);
      page.setCropBox(box.x + l, box.y + b, w, h);
      page.setMediaBox(box.x + l, box.y + b, w, h);
    });
    return doc.save();
  }

  async function getMetadata(bytes) {
    const d = await load(bytes);
    return { title: d.getTitle() || '', author: d.getAuthor() || '', subject: d.getSubject() || '', keywords: d.getKeywords() || '', creator: d.getCreator() || '', producer: d.getProducer() || '' };
  }

  // Set the given fields; an empty string clears a field. Use clearAll to wipe everything (for privacy).
  async function setMetadata(bytes, m, clearAll) {
    const d = await load(bytes);
    const fields = { title: 'setTitle', author: 'setAuthor', subject: 'setSubject', keywords: null, creator: 'setCreator', producer: 'setProducer' };
    for (const [k, fn] of Object.entries(fields)) {
      const v = clearAll ? '' : m[k];
      if (v === undefined) continue;
      if (k === 'keywords') d.setKeywords(v ? v.split(',').map((x) => x.trim()).filter(Boolean) : []);
      else d[fn](v);
    }
    if (clearAll) { d.setCreationDate(new Date(0)); d.setModificationDate(new Date(0)); }
    const info = d.context.lookup(d.context.trailerInfo.Info);
    if (info && info.delete) {
      for (const [k, v] of Object.entries(fields)) { const val = clearAll ? '' : m[k]; if (val === '') info.delete(PDFLib.PDFName.of(k[0].toUpperCase() + k.slice(1))); }
      if (clearAll) { info.delete(PDFLib.PDFName.of('CreationDate')); info.delete(PDFLib.PDFName.of('ModDate')); }
    }
    return d.save({ updateFieldAppearances: false });
  }

  // Turn form fields into plain page content.
  async function flatten(bytes) {
    const d = await load(bytes);
    const form = d.getForm();
    const count = form.getFields().length;
    if (!count) throw new Error('This PDF has no form fields to flatten');
    form.flatten();
    return d.save();
  }

  // Insert `count` blank pages after page `after` (0 = at the start), sized like the page before.
  async function insertBlank(bytes, after, count = 1) {
    const d = await load(bytes);
    const n = d.getPageCount();
    after = Math.trunc(after);
    count = Math.trunc(count);
    if (!(after >= 0 && after <= n)) throw new Error(`Choose a position from 0 to ${n}`);
    if (!(count >= 1 && count <= 100)) throw new Error('Add between 1 and 100 pages');
    const ref = d.getPage(Math.max(0, Math.min(n - 1, after === 0 ? 0 : after - 1)));
    const { width, height } = ref.getSize();
    for (let i = 0; i < count; i++) d.insertPage(after + i, [width, height]);
    return d.save();
  }

  return { STAMP_POSITIONS, stampImage, POSITIONS, addPageNumbers, watermark, crop, getMetadata, setMetadata, flatten, insertBlank, parseRanges, pageCount, merge, split, extract, removePages, rotate, reorder, imagesToPdf };
});
