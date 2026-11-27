(function () {
  const core = window.OffPdf;
  const render = window.OffPdfRender;
  const $ = (s) => document.querySelector(s);
  const mm = (v) => (+v || 0) * 2.83465; // millimetres to PDF points
  const base = (n) => n.replace(/\.[^.]+$/, '');
  const pdf = (name, bytes) => ({ name, bytes, mime: 'application/pdf' });
  const POS = [['bottom-center', 'Bottom centre'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right'], ['top-center', 'Top centre'], ['top-left', 'Top left'], ['top-right', 'Top right']];
  const SPEC = (label, ph) => ({ id: 'spec', label, ph });

  // Each tool: what it accepts, the fields it shows, and run(), which returns output files (and optionally a message).
  const TOOLS = {
    merge: { group: 'Organize', title: 'Merge', hint: 'Combine PDFs in the order shown. Drag to reorder.', multi: true, accept: '.pdf',
      run: async ({ files }) => [pdf('merged.pdf', await core.merge(files.map((f) => f.bytes)))] },
    split: { group: 'Organize', title: 'Split', hint: 'One file per group, delivered as a ZIP. Pages 1-3; 4-6 gives two files.', accept: '.pdf', fields: [SPEC('Pages for each file', '1-3; 4-6')],
      run: async ({ files, v }) => (await core.split(files[0].bytes, v.spec)).map((o, i) => pdf(`${base(files[0].name)}-part${i + 1}.pdf`, o.bytes)) },
    extract: { group: 'Organize', title: 'Extract pages', hint: 'Keep only these pages.', accept: '.pdf', fields: [SPEC('Pages to keep', '1-3, 5')],
      run: async ({ files, v }) => [pdf(`${base(files[0].name)}-extract.pdf`, await core.extract(files[0].bytes, v.spec))] },
    remove: { group: 'Organize', title: 'Delete pages', hint: 'Remove these pages.', accept: '.pdf', fields: [SPEC('Pages to delete', '2, 4-6')],
      run: async ({ files, v }) => [pdf(`${base(files[0].name)}-edited.pdf`, await core.removePages(files[0].bytes, v.spec))] },
    reorder: { group: 'Organize', title: 'Reorder', hint: 'Write the new order. Pages you leave out are dropped.', accept: '.pdf', fields: [SPEC('New page order', '3, 1-2, 4')],
      run: async ({ files, v }) => [pdf(`${base(files[0].name)}-reordered.pdf`, await core.reorder(files[0].bytes, v.spec))] },
    rotate: { group: 'Organize', title: 'Rotate', hint: 'Leave the pages empty to rotate everything.', accept: '.pdf',
      fields: [{ id: 'spec', label: 'Pages (optional)', ph: 'all pages' }, { id: 'angle', label: 'Rotate clockwise', options: [['90', '90°'], ['180', '180°'], ['270', '270°']] }],
      run: async ({ files, v }) => [pdf(`${base(files[0].name)}-rotated.pdf`, await core.rotate(files[0].bytes, v.spec, +v.angle))] },
    blank: { group: 'Organize', title: 'Add blank pages', hint: 'Insert empty pages, sized like the page before.', accept: '.pdf',
      fields: [{ id: 'after', label: 'After page (0 = at the start)', type: 'number', value: '1' }, { id: 'count', label: 'How many', type: 'number', value: '1' }],
      run: async ({ files, v }) => [pdf(`${base(files[0].name)}-blank.pdf`, await core.insertBlank(files[0].bytes, +v.after, +v.count))] },

    numbers: { group: 'Edit', title: 'Page numbers', hint: 'Use {n} for the page number and {total} for the page count.', accept: '.pdf',
      fields: [{ id: 'position', label: 'Position', options: POS }, { id: 'format', label: 'Format', value: '{n}', ph: 'Page {n} of {total}' }, { id: 'from', label: 'Start numbering on page', type: 'number', value: '1' }, { id: 'start', label: 'First number', type: 'number', value: '1' }],
      run: async ({ files, v }) => [pdf(`${base(files[0].name)}-numbered.pdf`, await core.addPageNumbers(files[0].bytes, { position: v.position, format: v.format || '{n}', from: +v.from, start: +v.start }))] },
    watermark: { group: 'Edit', title: 'Watermark', hint: 'Diagonal text on every page, or only the pages you choose. Latin letters only.', accept: '.pdf',
      fields: [{ id: 'text', label: 'Text', ph: 'CONFIDENTIAL' }, { id: 'spec', label: 'Pages (optional)', ph: 'all pages' }, { id: 'opacity', label: 'Strength', options: [['0.1', 'Faint'], ['0.2', 'Normal'], ['0.4', 'Strong']], value: '0.2' }],
      run: async ({ files, v }) => [pdf(`${base(files[0].name)}-watermarked.pdf`, await core.watermark(files[0].bytes, v.text, { pages: v.spec, opacity: +v.opacity }))] },
    crop: { group: 'Edit', title: 'Crop margins', hint: 'Trim the same margins from every page, in millimetres.', accept: '.pdf',
      fields: ['top', 'right', 'bottom', 'left'].map((s) => ({ id: s, label: s[0].toUpperCase() + s.slice(1) + ' (mm)', type: 'number', value: '0' })),
      run: async ({ files, v }) => [pdf(`${base(files[0].name)}-cropped.pdf`, await core.crop(files[0].bytes, { top: mm(v.top), right: mm(v.right), bottom: mm(v.bottom), left: mm(v.left) }))] },
    sign: { group: 'Edit', title: 'Sign', hint: 'Draw or type your signature below, then choose where it goes. It is added as a picture, not a certified digital signature.', accept: '.pdf', sign: true,
      fields: [{ id: 'page', label: 'Page (blank = last)', type: 'number', ph: 'last' }, { id: 'position', label: 'Position', options: [['bottom-right', 'Bottom right'], ['bottom-left', 'Bottom left'], ['bottom-center', 'Bottom centre'], ['center', 'Centre'], ['top-right', 'Top right'], ['top-left', 'Top left']] }, { id: 'width', label: 'Width (mm)', type: 'number', value: '50' }],
      run: async ({ files, v, sig }) => {
        const png = await sig();
        return [pdf(`${base(files[0].name)}-signed.pdf`, await core.stampImage(files[0].bytes, png, { page: v.page ? +v.page : 0, position: v.position, widthPt: mm(v.width) }))];
      } },
    meta: { group: 'Edit', title: 'Properties', hint: 'Edit the title, author and other properties, or remove them all before you share a file.', accept: '.pdf',
      fields: [{ id: 'title', label: 'Title' }, { id: 'author', label: 'Author' }, { id: 'subject', label: 'Subject' }, { id: 'keywords', label: 'Keywords (comma separated)' }, { id: 'wipe', label: 'Remove all properties', type: 'checkbox' }],
      onFile: async (f) => { const m = await core.getMetadata(f.bytes); for (const k of ['title', 'author', 'subject', 'keywords']) $('#f-' + k).value = m[k]; },
      run: async ({ files, v }) => [pdf(`${base(files[0].name)}-properties.pdf`, await core.setMetadata(files[0].bytes, { title: v.title, author: v.author, subject: v.subject, keywords: v.keywords }, v.wipe === 'true'))] },
    flatten: { group: 'Edit', title: 'Flatten forms', hint: 'Turn form fields into plain page content, so they can no longer be edited.', accept: '.pdf',
      run: async ({ files }) => [pdf(`${base(files[0].name)}-flat.pdf`, await core.flatten(files[0].bytes))] },

    images: { group: 'Convert', title: 'Images to PDF', hint: 'One page per JPG or PNG, in the order shown.', multi: true, accept: '.jpg,.jpeg,.png',
      run: async ({ files }) => [pdf('images.pdf', await core.imagesToPdf(files.map((f) => f.bytes)))] },
    toimg: { group: 'Convert', title: 'PDF to images', hint: 'Every page as a picture. Several pages come as one ZIP.', accept: '.pdf',
      fields: [{ id: 'format', label: 'Format', options: [['jpg', 'JPG'], ['png', 'PNG']] }, { id: 'dpi', label: 'Detail', options: [['100', 'Screen (100 dpi)'], ['150', 'Good (150 dpi)'], ['300', 'Print (300 dpi)']], value: '150' }, { id: 'spec', label: 'Pages (optional)', ph: 'all pages' }],
      run: async ({ files, v }) => (await render.toImages(files[0].bytes, { format: v.format, dpi: +v.dpi, pages: v.spec })).map((f) => ({ ...f, name: `${base(files[0].name)}-${f.name}`, mime: v.format === 'png' ? 'image/png' : 'image/jpeg' })) },
    text: { group: 'Convert', title: 'Extract text', hint: 'The text a PDF contains, as a .txt file. Scanned pages (pictures of text) come out empty; there is no OCR yet.', accept: '.pdf',
      run: async ({ files }) => {
        const pages = await render.extractText(files[0].bytes);
        const empty = pages.filter((p) => !p).length;
        const body = pages.map((t, i) => (pages.length > 1 ? `--- Page ${i + 1} ---\n` : '') + t).join('\n\n');
        return { outputs: [{ name: `${base(files[0].name)}.txt`, bytes: new TextEncoder().encode(body), mime: 'text/plain' }], message: empty ? `${empty} of ${pages.length} pages had no text (scanned pictures?).` : '' };
      } },
    compress: { group: 'Convert', title: 'Compress', hint: 'Makes large, picture-heavy PDFs much smaller by turning each page into an image. Text is no longer selectable or searchable.', accept: '.pdf',
      fields: [{ id: 'level', label: 'Level', options: [['40', 'Smallest file'], ['60', 'Balanced'], ['80', 'Best quality']], value: '60' }],
      run: async ({ files, v }) => {
        const r = await render.compress(files[0].bytes, { quality: +v.level, dpi: v.level === '80' ? 150 : 110 });
        const kb = (n) => Math.round(n / 1024) + ' KB';
        const smaller = r.after < r.before;
        return { outputs: smaller ? [pdf(`${base(files[0].name)}-compressed.pdf`, r.bytes)] : [], message: smaller ? `${kb(r.before)} → ${kb(r.after)} (${Math.round((1 - r.after / r.before) * 100)}% smaller).` : `This file is already small (${kb(r.before)}); compressing would make it ${kb(r.after)}, so nothing was saved.` };
      } },
  };

  let tool = 'merge';
  let files = [];

  // ---- tabs, grouped
  const tabs = $('#tabs');
  for (const g of ['Organize', 'Edit', 'Convert']) {
    const row = document.createElement('div'); row.className = 'grp';
    const lab = document.createElement('span'); lab.textContent = g; row.appendChild(lab);
    for (const [id, t] of Object.entries(TOOLS)) {
      if (t.group !== g) continue;
      const b = document.createElement('button'); b.textContent = t.title; b.dataset.id = id; b.type = 'button';
      b.onclick = () => select(id); row.appendChild(b);
    }
    tabs.appendChild(row);
  }

  function status(msg, bad) { const s = $('#status'); s.textContent = msg; s.className = bad ? 'bad' : ''; }

  function buildFields(t) {
    const box = $('#fields'); box.textContent = '';
    for (const f of t.fields || []) {
      const wrap = document.createElement('div'); wrap.className = f.type === 'checkbox' ? 'check' : '';
      const label = document.createElement('label'); label.htmlFor = 'f-' + f.id; label.textContent = f.label;
      let el;
      if (f.options) { el = document.createElement('select'); for (const [val, text] of f.options) { const o = document.createElement('option'); o.value = val; o.textContent = text; el.appendChild(o); } }
      else { el = document.createElement('input'); el.type = f.type || 'text'; if (f.type === 'number') el.step = 'any'; el.autocomplete = 'off'; }
      el.id = 'f-' + f.id; if (f.ph) el.placeholder = f.ph; if (f.value !== undefined) el.value = f.value;
      if (f.type === 'checkbox') wrap.append(el, label); else wrap.append(label, el);
      box.appendChild(wrap);
    }
  }
  const values = (t) => { const v = {}; for (const f of t.fields || []) { const el = $('#f-' + f.id); v[f.id] = f.type === 'checkbox' ? String(el.checked) : el.value; } return v; };

  function select(id) {
    tool = id; files = [];
    const t = TOOLS[id];
    [...tabs.querySelectorAll('button')].forEach((b) => b.classList.toggle('on', b.dataset.id === id));
    $('#hint').textContent = t.hint;
    $('#picker').accept = t.accept; $('#picker').multiple = !!t.multi;
    $('#signwrap').hidden = !t.sign;
    buildFields(t); status(''); render_();
  }

  function render_() {
    const ul = $('#list'); ul.textContent = '';
    files.forEach((f, i) => {
      const li = document.createElement('li'); li.draggable = !!TOOLS[tool].multi;
      const name = document.createElement('span'); name.textContent = f.name;
      const size = document.createElement('small'); size.textContent = Math.max(1, Math.round(f.bytes.byteLength / 1024)) + ' KB' + (f.pages ? ' · ' + f.pages + ' pages' : '');
      const rm = document.createElement('button'); rm.textContent = '×'; rm.title = 'Remove'; rm.type = 'button'; rm.onclick = () => { files.splice(i, 1); render_(); };
      li.append(name, size, rm);
      li.ondragstart = (e) => e.dataTransfer.setData('text/plain', String(i));
      li.ondragover = (e) => e.preventDefault();
      li.ondrop = (e) => { e.preventDefault(); const from = +e.dataTransfer.getData('text/plain'); if (Number.isNaN(from) || from === i) return; const [m] = files.splice(from, 1); files.splice(i, 0, m); render_(); };
      ul.appendChild(li);
    });
    $('#go').disabled = !files.length;
  }

  function friendly(e) {
    const m = String(e && e.message || e);
    if (/encrypt|password/i.test(m)) return 'This PDF is password-protected. Remove the password first; offpdf cannot open protected files yet.';
    if (/No PDF header|Failed to parse|Invalid PDF|InvalidPDF/i.test(m)) return 'This does not look like a valid PDF.';
    return m;
  }

  async function add(list) {
    const t = TOOLS[tool];
    if (!t.multi) files = [];
    for (const f of [...list].slice(0, t.multi ? 500 : 1)) {
      const entry = { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) };
      if (tool !== 'images') {
        try { entry.pages = await core.pageCount(entry.bytes); if (t.onFile) await t.onFile(entry); }
        catch (e) { status(`${f.name}: ${friendly(e)}`, true); continue; }
      }
      files.push(entry);
    }
    render_();
  }

  function save(bytes, name, mime) {
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  $('#go').onclick = async () => {
    const t = TOOLS[tool];
    $('#go').disabled = true; status('Working…');
    try {
      let r = await t.run({ files, v: values(t), sig: signature });
      if (Array.isArray(r)) r = { outputs: r, message: '' };
      const out = r.outputs;
      if (out.length === 1) save(out[0].bytes, out[0].name, out[0].mime);
      else if (out.length > 1) save(render.zip(out), `${base(files[0].name)}-${tool}.zip`, 'application/zip');
      status((out.length ? 'Done. Your files never left this page. ' : '') + (r.message || ''));
    } catch (e) { status(friendly(e), true); }
    $('#go').disabled = !files.length;
  };

  // ---- signature pad: draw, or type
  const pad = $('#pad'), ctx = pad.getContext('2d');
  let drawing = false, mode = 'draw';
  const clearPad = () => { ctx.clearRect(0, 0, pad.width, pad.height); };
  const ink = () => (matchMedia('(prefers-color-scheme: dark)').matches ? '#1c1917' : '#1c1917'); // ink stays dark; it is placed on white paper
  function pos(e) { const r = pad.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * pad.width, ((e.clientY - r.top) / r.height) * pad.height]; }
  pad.onpointerdown = (e) => { if (mode !== 'draw') return; drawing = true; pad.setPointerCapture(e.pointerId); const [x, y] = pos(e); ctx.strokeStyle = ink(); ctx.lineWidth = 3; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 0.01, y); ctx.stroke(); };
  pad.onpointermove = (e) => { if (!drawing) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); };
  pad.onpointerup = pad.onpointercancel = () => { drawing = false; };
  $('#sigclear').onclick = () => { clearPad(); $('#sigtext').value = ''; };
  document.querySelectorAll('[name=sigmode]').forEach((r) => (r.onchange = () => { mode = r.value; $('#sigtext').hidden = mode !== 'type'; clearPad(); }));
  $('#sigtext').oninput = () => { clearPad(); ctx.fillStyle = ink(); ctx.font = 'italic 80px "Brush Script MT","Segoe Script","Snell Roundhand",cursive'; ctx.textBaseline = 'middle'; ctx.fillText($('#sigtext').value, 20, pad.height / 2, pad.width - 40); };
  async function signature() {
    const d = ctx.getImageData(0, 0, pad.width, pad.height).data;
    let x0 = pad.width, y0 = pad.height, x1 = -1, y1 = -1;
    for (let y = 0; y < pad.height; y++) for (let x = 0; x < pad.width; x++) if (d[(y * pad.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) throw new Error('Draw or type your signature first');
    const c = document.createElement('canvas'); const m = 6;
    c.width = x1 - x0 + 1 + m * 2; c.height = y1 - y0 + 1 + m * 2;
    c.getContext('2d').drawImage(pad, x0 - m, y0 - m, c.width, c.height, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  }
  window.__offpdfSignature = signature; // used by the browser tests

  const drop = $('#drop');
  $('#picker').onchange = (e) => { add(e.target.files); e.target.value = ''; };
  drop.onclick = () => $('#picker').click();
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files.length) add(e.dataTransfer.files); };
  select('merge');
})();
