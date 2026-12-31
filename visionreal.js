/* Daywell Vision vs. Reality: what I pictured, next to what happened.
 *   realities { id, year, title, createdAt,
 *               vision:  { heading, photos: [ids], why, target, madeOn },            a copy made at the start, so editing a goal never changes it
 *               reality: { heading, photos: [ids], achieved, what, learned, feel, reflection }, winId }
 * Pictures are in visionPhotos. Exported images are made on this iPad and only leave it if you share them. */
DW.visionReal = (() => {
  const { el, uid, attempt, errText } = DW;
  const SIZES = [['portrait', 'Portrait 4:5', 1080, 1350], ['story', 'Story 9:16', 1080, 1920], ['square', 'Square', 1080, 1080], ['wide', 'Landscape', 1920, 1080]];
  const nice = (id) => (DW.isDayId(id) ? DW.dateOf(id).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : '');
  const refresh = () => (DW.app.tab() === 'vision' ? DW.vision.show() : null);

  async function start({ year, title, why = '', target = '', image = null, photos = null }) {
    const ids = photos || (image ? [await DW.vision.savePhoto(image)] : []);
    const rec = { id: uid(), schema: 1, year, title, createdAt: new Date().toISOString(), winId: null, vision: { photos: ids, why, target, madeOn: DW.todayId() }, reality: { photos: [], achieved: '', what: '', learned: '', feel: '', reflection: '' } };
    await DB.put('realities', rec);
    return rec;
  }

  // Photo lists in the form hold { id } for saved ones and { blob } for new ones.
  const load = async (ids) => (await Promise.all((ids || []).map(id => DB.get('visionPhotos', id)))).filter(r => r && r.image instanceof Blob).map(r => ({ id: r.id, blob: r.image }));
  const store = (list) => Promise.all(list.map(async p => p.id || DW.vision.savePhoto(p.blob)));

  async function create(year) {
    const pins = (await DB.all('pins')), boards = new Map((await DB.all('boards')).map(b => [b.id, b.year]));
    const mine = pins.filter(p => boards.get(p.boardId) === year && (p.title || p.image instanceof Blob));
    const byId = (id) => mine.find(p => p.id === id);
    DW.form({
      title: 'The vision', saveText: 'Save the vision',
      fields: [mine.length ? { key: 'pin', label: 'Start from one of my goals', type: 'select', options: [['', 'No, something new'], ...mine.map(p => [p.id, p.title || 'Untitled goal'])] } : null,
        { key: 'title', label: 'What I pictured', placeholder: 'e.g. My first solo trip' }, { key: 'photos', label: 'Inspiration photos', type: 'photos' },
        { key: 'why', label: 'Why I wanted it', type: 'textarea' }, { key: 'target', label: 'Hoping for it by (optional)', type: 'anydate' }],
      save: async (x) => {
        const p = byId(x.pin), title = x.title || (p && p.title);
        if (!title) throw new Error('Write what you pictured.');
        const photos = await store(x.photos);
        if (p && p.image instanceof Blob && !photos.length) photos.push(await DW.vision.savePhoto(p.image));
        await start({ year, title, why: x.why || (p && p.note) || '', target: x.target, photos });
        await refresh();
      },
    });
  }
  async function removeSpread(r) {
    if (!(await DW.ask('Delete this spread?', `“${r.title}”, with its photos and words on both sides, will be gone for good.` + (r.winId ? ' The win you saved from it stays in My wins.' : '')))) return;
    if (await attempt(async () => { await queue; await DB.remove('realities', r.id); await DW.vision.dropUnused([...r.vision.photos, ...r.reality.photos]); })) refresh();
  }
  async function editVision(r) {
    DW.form({ title: 'The vision', value: { title: r.title, ...r.vision, photos: await load(r.vision.photos) },
      fields: [{ key: 'title', label: 'What I pictured', required: true }, { key: 'photos', label: 'Inspiration photos', type: 'photos' }, { key: 'why', label: 'Why I wanted it', type: 'textarea' },
        { key: 'madeOn', label: 'Date I pictured it', type: 'date', half: true }, { key: 'target', label: 'Hoping for it by', type: 'anydate', half: true }],
      save: async ({ title, ...x }) => { const old = r.vision.photos; x.photos = await store(x.photos); await DB.put('realities', { ...r, title, vision: { ...r.vision, ...x } }); await DW.vision.dropUnused(old); await refresh(); } });
  }
  async function editReality(r) {
    const wins = (await DB.all('wins')).sort((a, b) => (a.date < b.date ? 1 : -1));
    DW.form({ title: 'The reality', value: { win: '', ...r.reality, photos: await load(r.reality.photos) },
      fields: [wins.length && !r.winId ? { key: 'win', label: 'Fill in from one of my wins', type: 'select', options: [['', 'No'], ...wins.map(w => [w.id, w.title || 'A win'])] } : null,
        { key: 'photos', label: 'Photos or screenshots', type: 'photos' }, { key: 'achieved', label: 'Date it happened', type: 'anydate' }, { key: 'what', label: 'What happened', type: 'textarea' },
        { key: 'feel', label: 'How it felt', type: 'textarea', rows: 2 }, { key: 'learned', label: 'What I learned', type: 'textarea', rows: 2 }, { key: 'reflection', label: 'Looking back', type: 'textarea', rows: 2 }],
      save: async ({ win, ...x }) => {
        const old = r.reality.photos, w = wins.find(k => k.id === win);
        x.photos = await store(x.photos);
        if (w) { x.achieved = x.achieved || w.date; x.what = x.what || [w.title, w.note].filter(Boolean).join('\n'); if (!x.photos.length && w.image instanceof Blob) x.photos.push(await DW.vision.savePhoto(w.image)); }
        await DB.put('realities', { ...r, reality: { ...r.reality, ...x }, winId: w ? w.id : r.winId || null });
        await DW.vision.dropUnused(old); await refresh();
      } });
  }
  async function toWin(r) {
    await attempt(async () => {
      const first = (await load(r.reality.photos))[0], id = uid();
      await DB.put('wins', { id, schema: 1, title: r.title, date: r.reality.achieved || DW.todayId(), category: 'personal', note: r.reality.what || '', image: first ? first.blob : null, trackerId: null, createdAt: new Date().toISOString() });
      await DB.put('realities', { ...r, winId: id });
      await DW.wins.reload(); await DW.calendar.load();
    });
    refresh();
  }

  const began = (r) => !!(r.reality.photos.length || r.reality.achieved || r.reality.what || r.reality.learned || r.reality.feel || r.reality.reflection);
  function photos(ids, empty) {
    if (!ids.length) return el('div', { class: 'vr-blank', text: empty });
    return el('div', { class: 'vr-pics n' + Math.min(4, ids.length) }, ids.map((id, i) => { const img = el('img', { alt: '', loading: 'lazy' }); DW.vision.setPhoto(img, id); return el('div', { class: 'vr-pic', style: `--r:${[-2.5, 2, 1.5, -1.5][i % 4]}deg` }, img); }));
  }
  // ---------- writing straight on the page ----------
  // Tap any words and type. They keep the page's own lettering, and only plain text is ever saved.
  const pending = new Set();
  let queue = Promise.resolve();
  const read = (r, side, key) => (side ? r[side][key] : r[key]) || '';
  function write(r, side, key, text) {
    if (side) r[side] = { ...r[side], [key]: text }; else r[key] = text; // the open page
    const job = queue.then(async () => { // and the saved spread, touching only this one field
      const cur = await DB.get('realities', r.id);
      if (cur) await DB.put('realities', side ? { ...cur, [side]: { ...cur[side], [key]: text } } : { ...cur, [key]: text });
    });
    queue = job.catch(() => {});
    return job;
  }
  function live(tag, cls, r, side, key, { label, fallback = '', hint = '', one = false, after }) {
    const n = el(tag, { class: 'vr-live ' + cls, contenteditable: 'true', role: 'textbox', 'aria-label': label, 'aria-multiline': String(!one), 'data-hint': hint, enterkeyhint: one ? 'done' : false, spellcheck: 'true', text: read(r, side, key) || fallback });
    try { n.contentEditable = 'plaintext-only'; } catch (_) { /* older Safari: paste is cleaned below */ }
    let timer = null;
    const save = () => {
      clearTimeout(timer); timer = null; pending.delete(save);
      const text = one ? n.innerText.replace(/\s+/g, ' ').trim() : n.innerText.replace(/\u00a0/g, ' ').trimEnd();
      if (text === (read(r, side, key) || fallback) || (!text && fallback) || (!text && key === 'title')) return;
      attempt(() => write(r, side, key, text)); if (after) after();
    };
    n.addEventListener('input', () => { if (!n.innerText.trim()) n.replaceChildren(); clearTimeout(timer); timer = setTimeout(save, 400); pending.add(save); });
    n.addEventListener('blur', () => { save(); if (!n.innerText.trim() && (fallback || key === 'title')) n.textContent = read(r, side, key) || fallback; });
    n.addEventListener('keydown', (e) => { if (one && e.key === 'Enter') { e.preventDefault(); n.blur(); } });
    n.addEventListener('paste', (e) => { e.preventDefault(); const p = (e.clipboardData || { getData: () => '' }).getData('text/plain'); document.execCommand('insertText', false, one ? p.replace(/\s+/g, ' ') : p); });
    return n;
  }
  const flush = () => [...pending].forEach(f => f());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', flush);

  function spread(r) {
    const a = r.vision, b = r.reality;
    const win = r.winId ? el('span', { class: 'muted', style: 'align-self:center', text: '✓ In My wins' }) : el('button', { type: 'button', class: 'pill-btn ghost', text: 'Add to My wins', onclick: () => { flush(); toWin(r); } });
    const after = () => { win.hidden = !began(r); };
    after();
    const part = (side, key, label, hint) => [el('h4', { text: label }), live('p', 'vr-words', r, side, key, { label, hint, after })];
    return el('article', { class: 'vr' }, [
      el('div', { class: 'vr-book' }, [
        el('section', { class: 'vr-side p-cream' }, [live('span', 'script', r, 'vision', 'heading', { label: 'Left page heading', fallback: 'the vision', one: true }),
          live('h2', '', r, null, 'title', { label: 'Title', one: true }), photos(a.photos, 'No photo yet'),
          el('p', { class: 'vr-date', text: ['Pictured ' + nice(a.madeOn), a.target ? 'hoping for ' + nice(a.target) : ''].filter(Boolean).join(', ') }), ...part('vision', 'why', 'Why I wanted it', 'Tap to write'),
          el('button', { type: 'button', class: 'text-btn', text: 'Photos & dates', 'aria-label': 'Edit the vision for ' + r.title, onclick: () => { flush(); editVision(r); } })]),
        el('section', { class: 'vr-side p-blush' }, [live('span', 'script', r, 'reality', 'heading', { label: 'Right page heading', fallback: 'the reality', one: true }),
          b.photos.length ? photos(b.photos, '') : el('div', { class: 'vr-blank' }, [began(r) ? null : el('p', { text: 'This side is waiting for you. It can look different from the picture.' }), el('button', { type: 'button', class: 'pill-btn', text: began(r) ? 'Add photos' : 'Add what happened', onclick: () => { flush(); editReality(r); } })]),
          b.achieved ? el('p', { class: 'vr-date', text: nice(b.achieved) }) : null,
          ...part('reality', 'what', 'What happened', 'Tap to write'), ...part('reality', 'feel', 'How it felt', 'Tap to write'), ...part('reality', 'learned', 'What I learned', 'Tap to write'), ...part('reality', 'reflection', 'Looking back', 'Tap to write'),
          el('button', { type: 'button', class: 'text-btn', text: 'Photos & dates', 'aria-label': 'Edit the reality for ' + r.title, onclick: () => { flush(); editReality(r); } })]),
      ]),
      el('div', { class: 'dialog-actions wrap' }, [el('button', { type: 'button', class: 'pill-btn ghost', text: 'Make a picture to share', onclick: () => { flush(); shareSpread(r); } }), win, el('span', { class: 'spacer' }),
        el('button', { type: 'button', class: 'pill-btn ghost danger', text: 'Delete', 'aria-label': 'Delete the spread ' + r.title, onclick: () => { flush(); removeSpread(r); } })]),
    ]);
  }
  async function list(year) {
    flush(); await queue;
    const all = (await DB.all('realities')).filter(r => r.year === year).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    return el('div', { class: 'vr-list' }, all.length ? all.map(spread) : [el('div', { class: 'empty-state' }, [el('p', { text: `Save what you’re picturing for ${year}. When life happens, come back and put the real photos beside it.` }), el('button', { type: 'button', class: 'pill-btn', text: 'Start my first spread', onclick: () => create(year) })])]);
  }

  // ---------- pictures to share ----------
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  function wrap(c, text, x, y, max, lh, lines) {
    const out = [];
    for (const para of String(text).split('\n')) { let line = ''; for (const w of para.split(/\s+/)) { const t = line ? line + ' ' + w : w; if (c.measureText(t).width > max && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); }
    const cut = out.slice(0, lines);
    if (out.length > lines) { let last = cut[lines - 1]; while (last && c.measureText(last + '…').width > max) last = last.slice(0, -1); cut[lines - 1] = last.trimEnd() + '…'; }
    cut.forEach((l, i) => c.fillText(l, x, y + i * lh));
    return y + cut.length * lh;
  }
  function photo(c, img, x, y, w, h, r = 0) { // a white-bordered print, filled edge to edge
    c.save(); c.translate(x + w / 2, y + h / 2); c.rotate(r * Math.PI / 180);
    const b = Math.min(w, h) * .035;
    c.shadowColor = 'rgba(70,20,40,.25)'; c.shadowBlur = 26; c.shadowOffsetY = 10; c.fillStyle = '#fff'; c.fillRect(-w / 2, -h / 2, w, h); c.shadowColor = 'transparent';
    const iw = w - 2 * b, ih = h - 2 * b;
    if (img) { const k = Math.max(iw / img.width, ih / img.height), sw = iw / k, sh = ih / k; c.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, -iw / 2, -ih / 2, iw, ih); } else { c.fillStyle = '#f6dde5'; c.fillRect(-iw / 2, -ih / 2, iw, ih); }
    c.restore();
  }
  function sheet(W, H) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d'), g = c.createLinearGradient(0, 0, W, H);
    const sage = document.documentElement.dataset.theme === 'sage', both = document.documentElement.dataset.theme === 'both';
    g.addColorStop(0, sage ? '#f1f6ee' : '#fff4f2'); g.addColorStop(1, sage || both ? '#d5e4d2' : '#f6cfdb'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.strokeStyle = sage ? '#4d6b56' : '#a3385f'; c.globalAlpha = .35; c.lineWidth = 2; c.strokeRect(28, 28, W - 56, H - 56); c.globalAlpha = 1;
    return { cv, c, accent: sage ? '#3f6951' : '#a3385f', serif: css('--serif'), script: css('--script'), sans: css('--font') };
  }
  const bitmaps = (ids) => load(ids).then(l => Promise.all(l.map(p => createImageBitmap(p.blob))));

  async function drawSpread(r, size, show) {
    const [, , W, H] = SIZES.find(x => x[0] === size), { cv, c, accent, serif, script, sans } = sheet(W, H);
    const pics = [await bitmaps(r.vision.photos.slice(0, 1)), await bitmaps(r.reality.photos.slice(0, 1))];
    const m = 72, stacked = H / W > 1.5;
    c.textAlign = 'center'; c.fillStyle = '#3b1c28'; c.font = `500 ${W > 1500 ? 74 : 70}px ${serif}`;
    let y = wrap(c, r.title, W / 2, m + 84, W - m * 2, 78, 2) - 20;
    const texts = [[show.dates ? nice(r.vision.madeOn) : '', show.why ? r.vision.why : ''], [show.dates ? nice(r.reality.achieved) : '', show.what ? r.reality.what : '']];
    const any = texts.some(t => t[1]), foot = (show.dates ? 44 : 0) + (any ? (stacked ? 120 : 150) : 0) + 20;
    const boxes = stacked ? [0, 1].map(i => { const h = (H - m - y) / 2; return { x: m + 70, y: y + i * h, w: W - 2 * m - 140, h }; }) : [0, 1].map(i => ({ x: m + i * ((W - 2 * m + 44) / 2), y, w: (W - 2 * m - 44) / 2, h: H - m - y }));
    const k = W > 1500 ? 1.2 : 1;
    boxes.forEach((b, i) => {
      const room = b.h - 76 - foot, ph = Math.min(room, b.w * 1.4);
      b.y += (room - ph) / 2; // keep very tall photos from being cropped to a sliver
      c.fillStyle = accent; c.font = `46px ${script}`; wrap(c, i ? r.reality.heading || 'the reality' : r.vision.heading || 'the vision', b.x + b.w / 2, b.y + 50, b.w, 50, 1);
      photo(c, pics[i][0], b.x, b.y + 76, b.w, ph, i ? 1.4 : -1.4);
      let ty = b.y + 76 + ph + 50;
      if (texts[i][0]) { c.fillStyle = '#6d4353'; c.font = `600 ${27 * k}px ${sans}`; c.fillText(texts[i][0], b.x + b.w / 2, ty); }
      if (show.dates) ty += 42;
      if (texts[i][1]) { c.fillStyle = '#3b1c28'; c.font = `${28 * k}px ${sans}`; wrap(c, texts[i][1], b.x + b.w / 2, ty, b.w, 37 * k, stacked ? 2 : 3); }
    });
    pics.flat().forEach(p => p.close());
    return cv;
  }
  async function drawRecap(year, title, items, size) {
    const [, , W, H] = SIZES.find(x => x[0] === size), { cv, c, accent, serif, script } = sheet(W, H);
    c.textAlign = 'center'; c.fillStyle = accent; c.font = `56px ${script}`; c.fillText(String(year), W / 2, 122);
    c.fillStyle = '#3b1c28'; c.font = `500 72px ${serif}`;
    const top = wrap(c, title, W / 2, 206, W - 140, 78, 2) - 30, n = items.length, gap = 34;
    // The number of columns that keeps the photos biggest.
    const cell = (k) => Math.min((W - 140 - gap * (k - 1)) / k, (H - 70 - top - gap * (Math.ceil(n / k) - 1)) / Math.ceil(n / k) - 76);
    const cols = Array.from({ length: n }, (_, i) => i + 1).reduce((best, k) => (cell(k) > cell(best) ? k : best), 1), rows = Math.ceil(n / cols);
    const bw = (W - 140 - gap * (cols - 1)) / cols, bh = (H - 70 - top - gap * (rows - 1)) / rows;
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / cols), inRow = Math.min(cols, n - row * cols), x = (W - (inRow * bw + (inRow - 1) * gap)) / 2 + (i % cols) * (bw + gap), y = top + row * (bh + gap), b = items[i].blob ? await createImageBitmap(items[i].blob) : null;
      if (b) { photo(c, b, x, y, bw, bh - 76, i % 2 ? 1 : -1); b.close(); }
      c.fillStyle = '#3b1c28'; c.font = `500 ${b ? 27 : 36}px ${serif}`;
      wrap(c, items[i].title, x + bw / 2, b ? y + bh - 38 : y + bh / 2 - 20, bw, b ? 32 : 44, b ? 2 : 4);
    }
    return cv;
  }

  // Shows the picture first. Nothing is shared until you tap Save or share.
  function preview(title, name, draw, options = []) {
    const st = { size: 'portrait' }; options.forEach(o => { st[o[0]] = o[2]; });
    let file = null, url = null, token = 0;
    const img = el('img', { class: 'vr-preview', alt: 'Preview of your picture' }), msg = el('p', { class: 'small', style: 'margin:0', 'aria-live': 'polite' });
    const go = el('button', { type: 'button', class: 'pill-btn', text: 'Save or share', disabled: true, onclick: async () => {
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
        else { const a = el('a', { href: url, download: file.name }); document.body.append(a); a.click(); a.remove(); msg.textContent = '✓ Saved to your downloads.'; }
      } catch (err) { if (err.name !== 'AbortError') msg.textContent = '⚠︎ ' + errText(err); }
    } });
    const render = async () => {
      const mine = ++token; go.disabled = true;
      try {
        const cv = await draw(st), blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .92));
        if (mine !== token) return;
        if (!blob) throw new Error('the picture couldn’t be made');
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(blob); img.src = url; file = new File([blob], `${name}-${st.size}.jpg`, { type: 'image/jpeg' }); go.disabled = false;
      } catch (err) { msg.textContent = '⚠︎ ' + errText(err); }
    };
    const sizes = el('div', { class: 'opts' });
    const drawSizes = () => sizes.replaceChildren(...SIZES.map(([k, l]) => el('button', { type: 'button', class: 'opt', 'aria-pressed': String(st.size === k), text: l, onclick: () => { st.size = k; drawSizes(); render(); } })));
    drawSizes();
    const d = DW.popup([el('h2', { text: title }), sizes, img, ...options.map(([k, label, on]) => { const i = el('input', { type: 'checkbox', onchange: () => { st[k] = i.checked; render(); } }); i.checked = on; return el('label', { class: 'toggle', style: 'min-height:44px;padding:0' }, [i, ' ' + label]); }), msg,
      el('div', { class: 'dialog-actions wrap' }, [go, el('button', { type: 'button', class: 'pill-btn ghost', text: 'Close', onclick: () => d.close() })])]);
    d.addEventListener('close', () => { token++; if (url) URL.revokeObjectURL(url); });
    render();
  }
  // Private words stay out of the picture unless you switch them on.
  const shareSpread = (r) => preview('Share this spread', 'vision-vs-reality', (st) => drawSpread(r, st.size, st), [['dates', 'Show the dates', true], ['why', 'Show why I wanted it', false], ['what', 'Show what happened', false]]);

  async function recap(year) {
    const [reals, wins] = await Promise.all([DB.all('realities'), DB.all('wins')]);
    const done = reals.filter(r => r.year === year && began(r)), linked = new Set(done.map(r => r.winId).filter(Boolean));
    const all = [...done.map(r => ({ id: r.id, title: r.title, photos: r.reality.photos, date: r.reality.achieved || r.createdAt })),
      ...wins.filter(w => (w.date || '').startsWith(String(year)) && !linked.has(w.id)).map(w => ({ id: w.id, title: w.title || 'A win', blob: w.image instanceof Blob ? w.image : null, date: w.date }))].sort((a, b) => (a.date < b.date ? -1 : 1));
    if (!all.length) { alert(`Your ${year} recap is made from finished Vision vs. Reality spreads and your wins from ${year}. There aren’t any yet.`); return; }
    DW.form({ title: `My ${year} recap`, saveText: 'See my recap', value: { title: 'Look how far I’ve come', on: all.slice(-9).map(x => x.id) },
      fields: [{ key: 'title', label: 'Title', required: true }, { key: 'on', label: 'What to include (up to 9)', type: 'chips', options: all.map(x => [x.id, x.title]) }],
      save: async (x) => {
        const picked = all.filter(i => x.on.includes(i.id));
        if (!picked.length || picked.length > 9) throw new Error('Pick between 1 and 9.');
        for (const i of picked) if (i.photos) i.blob = ((await load(i.photos.slice(0, 1)))[0] || {}).blob || null;
        preview('My recap', `my-${year}-recap`, (st) => drawRecap(year, x.title, picked, st.size));
      } });
  }
  return { list, create, start, recap, preview, sheet, wrap, SIZES, loadPhotos: load, storePhotos: store };
})();
