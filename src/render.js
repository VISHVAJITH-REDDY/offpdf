// Features that need to draw pages (PDF to images, text, compress). pdf.js is inlined in the page as text and only
// turned into code the first time one of these runs, so the other tools start instantly.
(function () {
  let pdfjsPromise = null;
  const blobUrl = (id) => URL.createObjectURL(new Blob([document.getElementById(id).textContent], { type: 'text/javascript' }));

  function loadPdfjs() {
    if (!pdfjsPromise) {
      pdfjsPromise = import(blobUrl('pdfjs-main')).then((m) => {
        m.GlobalWorkerOptions.workerSrc = blobUrl('pdfjs-worker');
        return m;
      });
    }
    return pdfjsPromise;
  }

  async function open(bytes) {
    const pdfjs = await loadPdfjs();
    // isEvalSupported:false keeps a hostile PDF from running code through pdf.js's font handling.
    return pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise;
  }

  const toBlob = (canvas, type, q) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode the image'))), type, q));

  async function renderPage(doc, n, scale, type, quality) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext('2d');
    if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); } // JPEG has no transparency
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const blob = await toBlob(canvas, type, quality);
    const size = page.getViewport({ scale: 1 });
    canvas.width = canvas.height = 0; // release the memory now
    return { bytes: new Uint8Array(await blob.arrayBuffer()), points: [size.width, size.height] };
  }

  const pad = (n, total) => String(n).padStart(String(total).length, '0');

  // Each chosen page as a JPG or PNG; many pages come back as one ZIP. dpi 72 = the page's own size.
  async function toImages(bytes, o = {}) {
    const doc = await open(bytes);
    const fmt = o.format === 'png' ? 'png' : 'jpg';
    const pages = o.pages && String(o.pages).trim() ? window.OffPdf.parseRanges(o.pages, doc.numPages) : Array.from({ length: doc.numPages }, (_, i) => i + 1);
    const dpi = Math.max(36, Math.min(300, o.dpi || 150));
    const files = [];
    for (const n of pages) {
      const r = await renderPage(doc, n, dpi / 72, fmt === 'png' ? 'image/png' : 'image/jpeg', (o.quality || 85) / 100);
      files.push({ name: `page-${pad(n, doc.numPages)}.${fmt}`, bytes: r.bytes });
    }
    await doc.loadingTask.destroy();
    return files;
  }

  function zip(files) {
    const entries = {};
    for (const f of files) entries[f.name] = [f.bytes, { level: 0 }]; // images are already compressed
    return window.fflate.zipSync(entries);
  }

  // The text a PDF holds, page by page. Scanned pages (pictures of text) come back empty.
  async function extractText(bytes) {
    const doc = await open(bytes);
    const out = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const tc = await (await doc.getPage(i)).getTextContent();
      let line = '', text = '';
      for (const t of tc.items) {
        line += t.str;
        if (t.hasEOL) { text += line + '\n'; line = ''; } else if (t.str && !/\s$/.test(t.str)) line += ' ';
      }
      out.push((text + line).replace(/[ \t]+\n/g, '\n').trim());
    }
    await doc.loadingTask.destroy();
    return out;
  }

  // Shrink by turning each page into a JPEG and rebuilding the PDF at the same page size.
  // Text stops being selectable. Returns the new file and the sizes so the page can say whether it helped.
  async function compress(bytes, o = {}) {
    const doc = await open(bytes);
    const q = Math.max(20, Math.min(95, o.quality || 60)) / 100;
    const dpi = Math.max(50, Math.min(200, o.dpi || 110));
    const { PDFDocument } = window.PDFLib;
    const out = await PDFDocument.create();
    for (let n = 1; n <= doc.numPages; n++) {
      const r = await renderPage(doc, n, dpi / 72, 'image/jpeg', q);
      const img = await out.embedJpg(r.bytes);
      const page = out.addPage(r.points);
      page.drawImage(img, { x: 0, y: 0, width: r.points[0], height: r.points[1] });
    }
    await doc.loadingTask.destroy();
    const result = await out.save();
    return { bytes: result, before: bytes.byteLength, after: result.byteLength };
  }

  window.OffPdfRender = { loadPdfjs, toImages, zip, extractText, compress };
})();
