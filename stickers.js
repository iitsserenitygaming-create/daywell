/* Daywell stickers: cut a sheet into separate stickers, keep them, and put them on any screen.
 *   stickers { id, image: Blob (PNG with a clear background), a: height/width, createdAt }
 *   stuck    { id: place, items: [{ id, stickerId | name + color, x, y, w, r, flip }] }
 *     place: a screen ("home"), one journal day ("ink|2027-01-05"), or one part of the Vision Book.
 *     x = center in % of the page's width; y = center and w = width in pixels, from the top of the page, so they scroll with it.
 * Cutting happens on this iPad. Pictures are never uploaded. Handwriting is never touched: stickers sit in their own layer. */
DW.stickers = (() => {
  const { $, el, uid, icon, attempt, errText } = DW;
  const DRAWN = [['bow', '#dd7c9b'], ['heart', '#dd7c9b'], ['flower', '#dd7c9b'], ['sparkle', '#c79a6b'], ['star', '#c79a6b'], ['butterfly', '#9c5673'], ['moon', '#9c5673'], ['leaf', '#4d6b56']];
  const s = { on: false, place: null, items: [], sel: null, undo: [], urls: new Map(), layer: null, host: null, tray: null };

  // ---------- pictures ----------
  const loading = new Map();
  function urlOf(id) {
    if (s.urls.has(id)) return Promise.resolve(s.urls.get(id));
    if (!loading.has(id)) loading.set(id, DB.get('stickers', id).then(r => {
      loading.delete(id);
      if (!r || !(r.image instanceof Blob)) return null;
      s.urls.set(id, URL.createObjectURL(r.image));
      return s.urls.get(id);
    }, () => { loading.delete(id); return null; }));
    return loading.get(id);
  }
  function img(id) { const i = el('img', { alt: '', draggable: 'false' }); if (s.urls.has(id)) i.src = s.urls.get(id); else urlOf(id).then(u => { if (u) i.src = u; else i.hidden = true; }); return i; }
  function face(it) {
    if (it.stickerId) return img(it.stickerId);
    const n = el('span', { class: 'st-drawn', style: `color:${it.color || '#a3385f'}` }); n.innerHTML = DW.sticker(it.name); return n;
  }

  // ---------- cutting a sheet ----------
  // Clears the background starting from the edges, then splits what's left into separate pieces.
  // Light parts inside a drawing stay, because the background can't reach them through the outline.
  async function readSheet(file) {
    const url = URL.createObjectURL(file);
    try {
      const im = await new Promise((yes, no) => { const i = new Image(); i.onload = () => yes(i); i.onerror = () => no(new Error('That file couldn’t be opened as a picture.')); i.src = url; });
      const k = Math.min(1, 2400 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, c.width, c.height);
      return x.getImageData(0, 0, c.width, c.height);
    } finally { URL.revokeObjectURL(url); }
  }
  function cut(sheet, strength, whole) {
    const W = sheet.width, H = sheet.height, d = sheet.data, N = W * H, out = new Uint8Array(N); // out: 1 = background
    const edge = []; for (let x = 0; x < W; x++) edge.push(x, N - W + x); for (let y = 0; y < H; y++) edge.push(y * W, y * W + W - 1);
    const clear = edge.filter(i => d[i * 4 + 3] < 20).length > edge.length / 3;
    // The background color is the most common color around the edge.
    const count = new Map(); let best = 0, bg = [255, 255, 255];
    for (const i of edge) { if (d[i * 4 + 3] < 20) continue; const k = (d[i * 4] >> 3) << 10 | (d[i * 4 + 1] >> 3) << 5 | d[i * 4 + 2] >> 3, n = (count.get(k) || 0) + 1; count.set(k, n); if (n > best) { best = n; bg = [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]; } }
    const isBg = (i) => { const p = i * 4; return d[p + 3] < 20 || (!clear && Math.max(Math.abs(d[p] - bg[0]), Math.abs(d[p + 1] - bg[1]), Math.abs(d[p + 2] - bg[2])) <= strength); };
    const stack = new Int32Array(N); let top = 0;
    const visit = (i) => { if (!out[i] && isBg(i)) { out[i] = 1; stack[top++] = i; } };
    edge.forEach(visit);
    while (top) { const i = stack[--top], x = i % W; if (x) visit(i - 1); if (x < W - 1) visit(i + 1); if (i >= W) visit(i - W); if (i < N - W) visit(i + W); }
    // Trim the one-pixel fringe where the drawing had blended into the background.
    const alpha = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (!out[i]) { const x = i % W; alpha[i] = !clear && ((x && out[i - 1]) || (x < W - 1 && out[i + 1]) || (i >= W && out[i - W]) || (i < N - W && out[i + W])) ? 0 : d[i * 4 + 3]; }
    // Group pixels into pieces on a coarse grid, so tiny gaps inside one drawing don't split it.
    const G = Math.max(2, Math.round(Math.max(W, H) / 700)), gw = Math.ceil(W / G), gh = Math.ceil(H / G), cell = new Int32Array(gw * gh);
    for (let i = 0; i < N; i++) if (alpha[i] > 40) cell[Math.floor(Math.floor(i / W) / G) * gw + Math.floor((i % W) / G)]++;
    const tag = new Int32Array(gw * gh), parts = [null];
    for (let c = 0; c < cell.length; c++) {
      if (!cell[c] || tag[c]) continue;
      const p = { id: parts.length, n: 0, x0: gw, y0: gh, x1: 0, y1: 0 }, q = [c]; parts.push(p); tag[c] = p.id;
      while (q.length) { const k = q.pop(), x = k % gw, y = (k - x) / gw; p.n += cell[k]; p.x0 = Math.min(p.x0, x); p.x1 = Math.max(p.x1, x); p.y0 = Math.min(p.y0, y); p.y1 = Math.max(p.y1, y);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const u = x + a, v = y + b, m = v * gw + u; if (u >= 0 && v >= 0 && u < gw && v < gh && cell[m] && !tag[m]) { tag[m] = p.id; q.push(m); } } }
    }
    const list = parts.slice(1), big = list.filter(p => p.n > N * .0012), joins = new Map(big.map(p => [p.id, [p]]));
    if (whole || !big.length) { if (!list.length) return []; joins.clear(); joins.set(0, list); }
    // Little bits (motion lines, sparkles) stay with the drawing they're next to; stray dust is dropped.
    else for (const p of list) if (!joins.has(p.id) && p.n > 6) {
      const gap = (b) => Math.max(b.x0 - p.x1, p.x0 - b.x1, 0) + Math.max(b.y0 - p.y1, p.y0 - b.y1, 0), near = big.reduce((m, b) => (gap(b) < gap(m) ? b : m));
      if (gap(near) <= 6) joins.get(near.id).push(p);
    }
    return [...joins.values()].map(ps => {
      const ids = new Set(ps.map(p => p.id)), x0 = Math.max(0, Math.min(...ps.map(p => p.x0)) * G - 2), y0 = Math.max(0, Math.min(...ps.map(p => p.y0)) * G - 2), x1 = Math.min(W, (Math.max(...ps.map(p => p.x1)) + 1) * G + 2), y1 = Math.min(H, (Math.max(...ps.map(p => p.y1)) + 1) * G + 2);
      const w = x1 - x0, h = y1 - y0, px = new ImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x + x0, Y = y + y0, i = Y * W + X; if (!alpha[i] || !ids.has(tag[Math.floor(Y / G) * gw + Math.floor(X / G)])) continue; const t = (y * w + x) * 4; px.data[t] = d[i * 4]; px.data[t + 1] = d[i * 4 + 1]; px.data[t + 2] = d[i * 4 + 2];
        // soften the cut edge
        let n = 0; for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < N && alpha[j]) n++; px.data[t + 3] = n >= 4 ? alpha[i] : Math.round(alpha[i] * (n + 1) / 5); }
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(px, 0, 0);
      return { canvas: c, w, h, x: x0, y: y0 };
    }).sort((a, b) => a.y - b.y || a.x - b.x);
  }
  // Repeats of the same drawing (like four croissants) start switched off, so only one is saved.
  function sketch(p) { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(p.canvas, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data; return d.map((v, i) => (i % 4 === 3 ? v : v * d[i - i % 4 + 3] / 255)); }
  function markRepeats(list) {
    const seen = [];
    for (const p of list) { const k = sketch(p), same = seen.some(q => Math.abs(q.a - p.h / p.w) < .08 * q.a && k.reduce((n, v, i) => n + Math.abs(v - q.k[i]), 0) / k.length < 15); p.on = !same; p.repeat = same; if (!same) seen.push({ k, a: p.h / p.w }); }
    return list;
  }
  async function toPng(p) {
    const k = Math.min(1, 640 / Math.max(p.w, p.h)); let c = p.canvas;
    if (k < 1) { c = document.createElement('canvas'); c.width = Math.round(p.w * k); c.height = Math.round(p.h * k); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(p.canvas, 0, 0, c.width, c.height); }
    const blob = await new Promise(yes => c.toBlob(yes, 'image/png'));
    if (!blob) throw new Error('Couldn’t save that sticker.');
    return blob;
  }

  function add(after) {
    let sheets = [], list = [], strength = 16, whole = false;
    const grid = el('div', { class: 'st-grid' }), msg = el('p', { class: 'muted', style: 'margin:0', 'aria-live': 'polite', text: 'Pick a sticker sheet or a single picture. Plain backgrounds cut out best.' }), tools = el('div', { class: 'opts', hidden: true });
    const save = el('button', { type: 'button', class: 'pill-btn', text: 'Save stickers', disabled: true, onclick: async () => {
      save.disabled = true;
      const ok = await attempt(async () => { const now = Date.now(); let i = 0; for (const p of list.filter(x => x.on)) await DB.put('stickers', { id: uid(), schema: 1, image: await toPng(p), a: p.h / p.w, createdAt: new Date(now + i++).toISOString() }); });
      if (ok) { d.close(); if (after) after(); } else save.disabled = false;
    } });
    const draw = () => {
      const n = list.filter(p => p.on).length;
      grid.replaceChildren(...list.map(p => { p.canvas.setAttribute('aria-hidden', 'true'); return el('button', { type: 'button', class: 'st-cut', 'aria-pressed': String(p.on), 'aria-label': `Sticker ${list.indexOf(p) + 1}`, onclick: () => { p.on = !p.on; draw(); } }, [p.canvas, p.on ? el('i', { text: '✓' }) : null]); }));
      save.disabled = !n; save.textContent = n ? `Save ${n} ${n === 1 ? 'sticker' : 'stickers'}` : 'Save stickers';
      const rep = list.filter(p => p.repeat).length;
      if (sheets.length) msg.textContent = list.length ? `Found ${list.length}. Tap any you don’t want.` + (rep ? ` ${rep} ${rep === 1 ? 'is a repeat' : 'are repeats'}, so I left ${rep === 1 ? 'it' : 'them'} off.` : '') : 'Nothing to cut out here. Try “Cut less”.';
      const o = (text, on, fn) => el('button', { type: 'button', class: 'opt', 'aria-pressed': String(on), text, onclick: fn });
      tools.hidden = !sheets.length;
      tools.replaceChildren(o('Cut less', strength === 7, () => { strength = 7; run(); }), o('Normal', strength === 16, () => { strength = 16; run(); }), o('Cut more', strength === 42, () => { strength = 42; run(); }), o('Keep as one sticker', whole, () => { whole = !whole; run(); }));
    };
    const run = async () => {
      msg.textContent = 'Cutting…'; save.disabled = true;
      await new Promise(r => setTimeout(r, 30)); // let the message show
      try { list = markRepeats(sheets.flatMap(x => cut(x, strength, whole))); draw(); } catch (err) { msg.textContent = '⚠︎ ' + errText(err); }
    };
    const input = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async (e) => {
      const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
      try { sheets = []; for (const f of files) sheets.push(await readSheet(f)); await run(); } catch (err) { msg.textContent = '⚠︎ ' + errText(err); }
    } });
    const d = DW.popup([el('h2', { text: 'Add stickers' }), msg, el('label', { class: 'pill-btn ghost', style: 'align-self:flex-start' }, ['Choose pictures', input]), tools, grid,
      el('div', { class: 'dialog-actions wrap' }, [save, el('button', { type: 'button', class: 'pill-btn ghost', text: 'Cancel', onclick: () => d.close() })])], 'st-add');
  }

  const all = async () => (await DB.all('stickers')).filter(r => r.image instanceof Blob).sort((a, b) => ((a.createdAt || '') < (b.createdAt || '') ? 1 : -1));
  // Choose or remove stickers from the collection.
  async function remove(r) {
    if (!(await DW.ask('Delete this sticker?', 'It comes off everywhere you stuck it, and out of your collection, for good.'))) return false;
    return attempt(async () => {
      await queue;
      for (const p of await DB.all('stuck')) if (p.items.some(i => i.stickerId === r.id)) await DB.put('stuck', { ...p, items: p.items.filter(i => i.stickerId !== r.id) });
      for (const p of await DB.all('visionPages')) if ((p.items || []).some(i => i.stickerId === r.id)) await DB.put('visionPages', { ...p, items: p.items.filter(i => i.stickerId !== r.id) });
      await DB.remove('stickers', r.id);
      if (s.urls.has(r.id)) { URL.revokeObjectURL(s.urls.get(r.id)); s.urls.delete(r.id); }
      s.undo = []; s.place = null; await sync(); DW.app.refresh();
    });
  }
  async function manage() {
    const grid = el('div', { class: 'st-grid' });
    const draw = async () => { const list = await all(); grid.replaceChildren(...(list.length ? list.map((r, i) => el('button', { type: 'button', class: 'st-cut', 'aria-label': `Delete sticker ${i + 1}`, onclick: async () => { if (await remove(r)) { await draw(); trayList(); } } }, [img(r.id), el('i', { class: 'x', text: '×' })])) : [el('p', { class: 'muted', text: 'No stickers yet.' })])); };
    await draw();
    const d = DW.popup([el('h2', { text: 'Delete stickers' }), el('p', { class: 'muted', style: 'margin:0', text: 'Tap one to delete it. I’ll ask first.' }), grid, el('div', { class: 'dialog-actions' }, el('button', { type: 'button', class: 'pill-btn', text: 'Done', onclick: () => d.close() }))], 'st-add');
  }

  // ---------- where am I? ----------
  function here() {
    const tab = DW.app.tab(), day = DW.app.dayId();
    if (tab === 'write') return ['write|' + day, $('#writeStack')];
    if (tab === 'ink') return ['ink|' + day, $('#inkStage')];
    if (tab === 'vision') return [DW.vision.where(), $('#view-vision')];
    return [tab, $('#view-' + tab)];
  }
  let token = 0;
  // Put the right stickers on the screen that's showing. Screens redraw themselves, so this runs after every redraw.
  async function sync() {
    if (!DW.app || !s.layer) return;
    const [place, host] = here();
    if (!host) return;
    if (s.layer.parentNode !== host) host.append(s.layer);
    s.host = host;
    if (place === s.place) return;
    s.place = place; s.sel = null; s.undo = []; s.items = []; s.layer.replaceChildren();
    const mine = ++token;
    try { await queue; const rec = await DB.get('stuck', place); if (mine !== token) return; s.items = rec && Array.isArray(rec.items) ? rec.items.map(i => ({ ...i })) : []; } catch (_) { if (mine === token) s.place = null; return; }
    draw();
  }

  let queue = Promise.resolve();
  function save() {
    const id = s.place, items = s.items.map(i => ({ ...i }));
    const job = queue.then(() => (items.length ? DB.put('stuck', { id, schema: 1, items }) : DB.remove('stuck', id)));
    queue = job.catch(() => {});
    return attempt(() => job);
  }
  const remember = () => { s.undo.push(s.items.map(i => ({ ...i }))); if (s.undo.length > 40) s.undo.shift(); };
  function change(fn) { remember(); fn(); draw(); save(); }

  const put = (n, it) => { n.style.left = it.x + '%'; n.style.top = it.y + 'px'; n.style.width = it.w + 'px'; n.style.transform = `translate(-50%,-50%) rotate(${it.r || 0}deg)`; };
  function draw() {
    s.layer.classList.toggle('on', s.on);
    s.layer.setAttribute('aria-hidden', String(!s.on));
    s.layer.replaceChildren(...s.items.map(it => {
      const f = face(it); if (it.flip) f.style.transform = 'scaleX(-1)';
      const n = el('div', { class: 'st-item' + (s.on && s.sel === it.id ? ' sel' : ''), 'data-id': it.id }, f);
      if (s.on && s.sel === it.id) n.append(el('b', { class: 'st-handle' }));
      put(n, it); return n;
    }));
    if (s.on) controls();
  }

  // ---------- moving ----------
  const fingers = new Map(); let grab = null;
  function down(e) {
    const n = e.target.closest('.st-item'); if (!s.on || !n) return;
    e.preventDefault(); e.stopPropagation();
    const it = s.items.find(i => i.id === n.dataset.id); if (!it) return;
    if (!fingers.size) { s.sel = it.id; draw(); }
    const cur = s.items.find(i => i.id === s.sel), node = s.layer.querySelector('.sel'); if (!cur || !node) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    try { s.layer.setPointerCapture(e.pointerId); } catch (_) { /* the finger already lifted */ }
    const box = node.getBoundingClientRect();
    if (!grab) grab = { it: cur, node, moved: false, before: s.items.map(i => ({ ...i })) };
    Object.assign(grab, { mode: fingers.size > 1 ? 'pinch' : e.target.classList.contains('st-handle') ? 'handle' : 'move', x: cur.x, y: cur.y, w: cur.w, r: cur.r || 0, cx: box.left + box.width / 2, cy: box.top + box.height / 2, start: [...fingers.values()].map(p => [...p]) });
  }
  function move(e) {
    if (!grab || !fingers.has(e.pointerId)) return;
    e.preventDefault(); fingers.set(e.pointerId, [e.clientX, e.clientY]);
    const p = [...fingers.values()], a = grab.start, it = grab.it, W = s.layer.clientWidth || 1;
    if (!grab.moved && Math.hypot(p[0][0] - a[0][0], p[0][1] - a[0][1]) < 4 && p.length < 2) return;
    grab.moved = true;
    const turn = (v1, v2) => { const k = Math.hypot(...v2) / Math.max(8, Math.hypot(...v1)); it.w = Math.max(28, Math.min(700, W * .95, grab.w * k)); let r = grab.r + (Math.atan2(v2[1], v2[0]) - Math.atan2(v1[1], v1[0])) * 180 / Math.PI; r = ((r + 540) % 360) - 180; it.r = Math.abs(r) < 4 ? 0 : r; };
    if (grab.mode === 'handle') turn([a[0][0] - grab.cx, a[0][1] - grab.cy], [p[0][0] - grab.cx, p[0][1] - grab.cy]);
    else if (grab.mode === 'pinch' && p.length > 1 && a.length > 1) turn([a[1][0] - a[0][0], a[1][1] - a[0][1]], [p[1][0] - p[0][0], p[1][1] - p[0][1]]);
    else if (grab.mode === 'move') { it.x = Math.max(1, Math.min(99, grab.x + (p[0][0] - a[0][0]) / W * 100)); it.y = Math.max(12, Math.min(Math.max(s.host.scrollHeight, 200) - 12, grab.y + p[0][1] - a[0][1])); }
    put(grab.node, it);
  }
  function up(e) {
    if (!fingers.delete(e.pointerId) || !grab) return;
    if (fingers.size) { Object.assign(grab, { mode: 'rest' }); return; }
    const g = grab; grab = null;
    if (g.moved) { s.undo.push(g.before); save(); }
    controls();
  }

  // ---------- the tray ----------
  function stick(what) {
    const top = (s.host.closest('#writeScroller, #inkScroller') || s.host), r = s.layer.getBoundingClientRect(), v = top.getBoundingClientRect(), W = s.layer.clientWidth || 700;
    const spot = s.items.length % 5, it = { id: uid(), x: 50 + (spot - 2) * 5, y: Math.round(v.top - r.top + v.height * .36 + spot * 14), w: Math.min(150, W * .3), r: 0, ...what };
    change(() => { s.items.push(it); s.sel = it.id; });
  }
  function controls() {
    if (!s.tray) return;
    const it = s.items.find(i => i.id === s.sel), b = (text, fn, off, name) => el('button', { type: 'button', class: 'opt', text, disabled: !!off, 'aria-label': name || text, onclick: fn }), edit = (fn) => () => change(() => fn(it));
    s.tray.querySelector('.st-tools').replaceChildren(...[
      ...(it ? [b('−', edit(i => { i.w = Math.max(28, i.w * .85); }), false, 'Smaller'), b('+', edit(i => { i.w = Math.min(700, i.w * 1.18); }), false, 'Bigger'), b('↺', edit(i => { i.r = (i.r || 0) - 15; }), false, 'Turn left'), b('↻', edit(i => { i.r = (i.r || 0) + 15; }), false, 'Turn right'), b('Flip', edit(i => { i.flip = !i.flip; })),
        b('To front', edit(i => { s.items = s.items.filter(x => x !== i).concat(i); })), b('Peel off', edit(i => { s.items = s.items.filter(x => x !== i); s.sel = null; }))]
        : [el('span', { class: 'muted', text: s.items.length ? 'Tap a sticker below to add it, or one on the page to change it.' : 'Tap a sticker to put it on this page.' })]),
      el('span', { class: 'spacer' }), b('Undo', () => { const last = s.undo.pop(); if (last) { s.items = last; s.sel = null; draw(); save(); } }, !s.undo.length), el('button', { type: 'button', class: 'pill-btn', text: 'Done', onclick: () => decorate(false) })]);
  }
  async function trayList() {
    if (!s.tray) return;
    const list = await all(); if (!s.tray) return;
    s.tray.querySelector('.st-row').replaceChildren(...[el('button', { type: 'button', class: 'st-new', onclick: () => add(trayList) }, [icon('plus'), 'Add stickers']),
      ...list.map((r, i) => el('button', { type: 'button', 'aria-label': `My sticker ${i + 1}`, onclick: () => stick({ stickerId: r.id }) }, img(r.id))),
      ...DRAWN.map(([name, color]) => el('button', { type: 'button', 'aria-label': `${name} sticker`, onclick: () => stick({ name, color }) }, face({ name, color }))),
      list.length ? el('button', { type: 'button', class: 'st-new', onclick: manage }, ['Delete stickers']) : null].filter(Boolean));
  }
  function decorate(on) {
    s.on = on; s.sel = null; document.body.classList.toggle('decorating', on);
    $('#stickerBtn').setAttribute('aria-pressed', String(on));
    if (s.tray) { s.tray.remove(); s.tray = null; }
    if (on) { s.tray = el('div', { class: 'st-tray', role: 'region', 'aria-label': 'Stickers' }, [el('div', { class: 'st-tools' }), el('div', { class: 'st-row' })]); $('main').append(s.tray); trayList(); }
    draw();
  }
  // Things that go away take their stickers with them.
  const forget = async (start) => { await queue; for (const p of await DB.all('stuck')) if (p.id.startsWith(start)) await DB.remove('stuck', p.id); };

  function init() {
    s.layer = el('div', { class: 'stick-layer', 'aria-hidden': 'true' });
    s.layer.addEventListener('pointerdown', down); s.layer.addEventListener('pointermove', move);
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) s.layer.addEventListener(k, up);
    const look = new MutationObserver(() => { if (s.layer.parentNode !== here()[1] || here()[0] !== s.place) sync(); });
    DW.$$('.scroll-view').forEach(v => look.observe(v, { childList: true }));
    const btn = $('#stickerBtn'); btn.prepend(icon('sticker')); btn.addEventListener('click', () => decorate(!s.on));
    sync();
  }
  return { init, sync, img, all, add, forget, reload: () => { s.place = null; return sync(); } };
})();
