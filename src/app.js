(function () {
  const core = window.OffPdf;
  const $ = (s) => document.querySelector(s);
  const TOOLS = {
    merge:   { title: 'Merge', hint: 'Combine PDFs in the order shown. Drag to reorder.', multi: true, accept: '.pdf', field: null },
    split:   { title: 'Split', hint: 'One file per group. Pages 1-3; 4-6 gives two files.', multi: false, accept: '.pdf', field: 'Pages for each file', ph: '1-3; 4-6' },
    extract: { title: 'Extract', hint: 'Keep only these pages.', multi: false, accept: '.pdf', field: 'Pages to keep', ph: '1-3, 5' },
    remove:  { title: 'Delete pages', hint: 'Remove these pages.', multi: false, accept: '.pdf', field: 'Pages to delete', ph: '2, 4-6' },
    reorder: { title: 'Reorder', hint: 'Write the new order. Pages you leave out are dropped.', multi: false, accept: '.pdf', field: 'New page order', ph: '3, 1-2, 4' },
    rotate:  { title: 'Rotate', hint: 'Leave the pages empty to rotate everything.', multi: false, accept: '.pdf', field: 'Pages (optional)', ph: 'all pages', angle: true },
    images:  { title: 'Images to PDF', hint: 'One page per JPG or PNG, in the order shown.', multi: true, accept: '.jpg,.jpeg,.png', field: null },
  };
  let tool = 'merge';
  let files = []; // {name, bytes}

  const tabs = $('#tabs');
  for (const [id, t] of Object.entries(TOOLS)) {
    const b = document.createElement('button');
    b.textContent = t.title; b.dataset.id = id; b.type = 'button';
    b.onclick = () => select(id);
    tabs.appendChild(b);
  }

  function select(id) {
    tool = id; files = [];
    const t = TOOLS[id];
    [...tabs.children].forEach((b) => b.classList.toggle('on', b.dataset.id === id));
    $('#hint').textContent = t.hint;
    $('#picker').accept = t.accept; $('#picker').multiple = t.multi;
    $('#fieldwrap').hidden = !t.field;
    $('#fieldlabel').textContent = t.field || '';
    $('#field').placeholder = t.ph || ''; $('#field').value = '';
    $('#anglewrap').hidden = !t.angle;
    status('');
    render();
  }

  function status(msg, bad) { const s = $('#status'); s.textContent = msg; s.className = bad ? 'bad' : ''; }

  function render() {
    const ul = $('#list'); ul.textContent = '';
    files.forEach((f, i) => {
      const li = document.createElement('li'); li.draggable = TOOLS[tool].multi;
      const name = document.createElement('span'); name.textContent = f.name;
      const size = document.createElement('small'); size.textContent = (f.bytes.byteLength / 1024).toFixed(0) + ' KB' + (f.pages ? ' · ' + f.pages + ' pages' : '');
      const rm = document.createElement('button'); rm.textContent = '×'; rm.title = 'Remove'; rm.type = 'button';
      rm.onclick = () => { files.splice(i, 1); render(); };
      li.append(name, size, rm);
      li.ondragstart = (e) => e.dataTransfer.setData('text/plain', String(i));
      li.ondragover = (e) => e.preventDefault();
      li.ondrop = (e) => { e.preventDefault(); const from = +e.dataTransfer.getData('text/plain'); if (Number.isNaN(from) || from === i) return; const [m] = files.splice(from, 1); files.splice(i, 0, m); render(); };
      ul.appendChild(li);
    });
    $('#go').disabled = !files.length;
  }

  async function add(list) {
    const t = TOOLS[tool];
    const incoming = [...list];
    if (!t.multi) files = [];
    for (const f of incoming.slice(0, t.multi ? 500 : 1)) {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const entry = { name: f.name, bytes };
      if (tool !== 'images') { try { entry.pages = await core.pageCount(bytes); } catch (e) { status(f.name + ': ' + friendly(e), true); continue; } }
      files.push(entry);
    }
    render();
  }

  function friendly(e) {
    const m = String(e && e.message || e);
    if (/encrypt/i.test(m)) return 'this PDF is password-protected; remove the password first';
    if (/No PDF header|Failed to parse/i.test(m)) return 'this does not look like a PDF';
    return m;
  }

  function download(bytes, name) {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  const base = (n) => n.replace(/\.[^.]+$/, '');

  $('#go').onclick = async () => {
    $('#go').disabled = true; status('Working…');
    try {
      const spec = $('#field').value;
      const b = files.map((f) => f.bytes);
      if (tool === 'merge') download(await core.merge(b), 'merged.pdf');
      else if (tool === 'images') download(await core.imagesToPdf(b), 'images.pdf');
      else if (tool === 'split') { const out = await core.split(b[0], spec); out.forEach((o, i) => download(o.bytes, `${base(files[0].name)}-part${i + 1}.pdf`)); }
      else if (tool === 'extract') download(await core.extract(b[0], spec), `${base(files[0].name)}-extract.pdf`);
      else if (tool === 'remove') download(await core.removePages(b[0], spec), `${base(files[0].name)}-edited.pdf`);
      else if (tool === 'reorder') download(await core.reorder(b[0], spec), `${base(files[0].name)}-reordered.pdf`);
      else if (tool === 'rotate') download(await core.rotate(b[0], spec, +$('#angle').value), `${base(files[0].name)}-rotated.pdf`);
      status('Done. Your files never left this page.');
    } catch (e) { status(friendly(e), true); }
    $('#go').disabled = !files.length;
  };

  const drop = $('#drop');
  $('#picker').onchange = (e) => { add(e.target.files); e.target.value = ''; };
  drop.onclick = () => $('#picker').click();
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files.length) add(e.dataTransfer.files); };
  select('merge');
})();
