/* Daywell Vision Book: layouts, stickers and the page editor.
 *   photo   { photoId, a: height/width, frame, caption, zoom, px, py, pinId }     px/py = which part shows when cropped
 *   text    { text, font, color, size, align, pinId }
 *   sticker { name, color }
 * Every change is saved the moment you lift your finger or Pencil. */
DW.visionEdit = (() => {
  const { el, uid, attempt, errText } = DW;

  // ---------- stickers (drawn here, colored by you) ----------
  const flower = Array.from({ length: 6 }, (_, i) => `<ellipse cx="50" cy="27" rx="13" ry="20" transform="rotate(${i * 60} 50 50)"/>`).join('');
  const STICKERS = {
    heart: '<path d="M50 86C16 62 8 44 14 29c7-17 28-17 36 1 8-18 29-18 36-1 6 15-2 33-36 57z"/>',
    star: '<path d="m50 10 12 27 29 3-22 20 7 29-26-15-26 15 7-29L9 40l29-3z"/>',
    sparkle: '<path d="M50 6c4 30 14 40 44 44-30 4-40 14-44 44-4-30-14-40-44-44C36 46 46 36 50 6z"/>',
    flower: `${flower}<circle cx="50" cy="50" r="11" fill="#fff" opacity=".85"/>`,
    leaf: '<path d="M50 96V30" stroke="currentColor" stroke-width="3" fill="none"/><path d="M50 84C24 84 16 70 14 56c22 0 34 10 36 28zM50 64c26 0 34-14 36-28-22 0-34 10-36 28zM50 42C38 32 38 18 50 4c12 14 12 28 0 38z"/>',
    bow: '<path d="M50 44C38 20 12 18 10 32s0 32 6 38c10 6 28-6 34-18 6 12 24 24 34 18 6-6 8-24 6-38S62 20 50 44z"/><path d="M46 56 30 92l12-4 8-26 8 26 12 4-16-36z" opacity=".75"/><circle cx="50" cy="50" r="8" fill="#fff" opacity=".4"/>',
    butterfly: '<path d="M48 50C36 14 8 14 10 34c1 14 18 20 36 20-18 2-28 12-22 24 7 13 22 0 24-20zM52 50C64 14 92 14 90 34c-1 14-18 20-36 20 18 2 28 12 22 24-7 13-22 0-24-20z"/><path d="M50 40v36M50 40l-8-14M50 40l8-14" stroke="currentColor" stroke-width="3" fill="none"/>',
    moon: '<path d="M66 12a40 40 0 1 0 24 54A32 32 0 0 1 66 12z"/>',
    sun: `<circle cx="50" cy="50" r="20"/>${Array.from({ length: 12 }, (_, i) => `<path d="M50 8v14" stroke="currentColor" stroke-width="5" stroke-linecap="round" transform="rotate(${i * 30} 50 50)"/>`).join('')}`,
    tape: '<path d="M4 36l3 4-3 4 3 4-3 4 3 4-3 4 3 4h86l3-4-3-4 3-4-3-4 3-4-3-4 3-4-3-4z" opacity=".55"/>',
    ring: '<circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="50" cy="50" r="36" fill="none" stroke="currentColor" stroke-width="1.5"/>',
    arrow: '<path d="M8 66C28 30 56 26 86 44M86 44 70 26M86 44 64 52" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
    underline: '<path d="M6 50c20-10 32 8 48 0s26-6 40-2" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>',
    lips: '<path d="M6 48c14-16 26-24 34-24 5 0 7 4 10 4s5-4 10-4c8 0 20 8 34 24-14 20-28 28-44 28S20 68 6 48z"/><path d="M12 48c20 4 56 4 76 0-20 14-56 14-76 0z" fill="#fff" opacity=".45"/>',
    plane: '<path d="M92 12 8 46l24 12zM92 12 40 62v26l14-18 18 10z"/>',
    home: '<path d="M50 14 10 48h10v38h22V62h16v24h22V48h10z"/>',
  };
  DW.sticker = (name) => `<svg viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">${STICKERS[name] || ''}</svg>`;

  // ---------- layouts ----------
  const TEMPLATES = [['polaroid', 'Polaroid scrapbook'], ['collage', 'Collage'], ['magazine', 'Magazine'], ['grid', 'Photo grid'], ['dream', 'Dream lifestyle'], ['quote', 'Quote page'], ['months', 'Month by month'], ['quarters', 'By season'], ['blank', 'Blank page']];
  const P = (x, y, w, a, more = {}) => ({ id: uid(), type: 'photo', x, y, w, a, r: 0, frame: 'plain', photoId: null, ...more });
  const T = (x, y, w, text, size, more = {}) => ({ id: uid(), type: 'text', x, y, w, r: 0, text, size, font: 'serif', color: '#3b1c28', align: 'center', ...more });
  const H = (y, w, text, size) => T(50, y, w, text, Math.min(size, Math.round(w / Math.max(8, text.length) / .58 * 10) / 10)); // a heading that stays on one line
  const K = (x, y, w, name, color, r = 0) => ({ id: uid(), type: 'sticker', x, y, w, r, name, color });
  function template(name, title, year) {
    const month = (i) => new Date(year, i, 1).toLocaleDateString(undefined, { month: 'long' });
    switch (name) {
      case 'polaroid': return [H(7, 90, title, 7.5), P(29, 32, 44, 1, { frame: 'polaroid', r: -5 }), P(71, 36, 42, 1, { frame: 'polaroid', r: 4 }), P(34, 71, 46, 1, { frame: 'polaroid', r: 3 }), P(75, 75, 38, 1, { frame: 'polaroid', r: -4 }), K(50, 52, 13, 'flower', '#dd7c9b', 10), K(12, 90, 12, 'leaf', '#7f9d86', -20)];
      case 'collage': return [H(5.5, 88, title, 6.5), P(26, 25.9, 46, .86), P(26, 58.2, 46, .9), P(26, 86.4, 46, .62), P(74, 21.7, 46, .62), P(74, 50.8, 46, .95), P(74, 83.2, 46, .81)];
      case 'magazine': return [P(50, 36, 100, .96), T(50, 78, 88, title, 10), T(50, 90, 70, '', 3.6, { font: 'clean' }), K(50, 84.5, 26, 'underline', '#a3385f')];
      case 'grid': return [H(7, 90, title, 6.5), ...[0, 1, 2, 3, 4, 5].map(i => P(27.5 + (i % 2) * 45, 24.5 + Math.floor(i / 2) * 27.5, 41, .84))];
      case 'dream': return [P(32, 31, 50, 1.4, { frame: 'arch' }), P(77, 24, 32, 1, { frame: 'round' }), P(74, 62, 42, 1.15, { frame: 'tape', r: 3 }), T(28, 72, 44, title, 7.5, { align: 'left' }), T(28, 86, 44, '', 3.8, { align: 'left', font: 'clean' }), K(58, 47, 12, 'sparkle', '#a9772f'), K(90, 90, 12, 'butterfly', '#a3385f', 14)];
      case 'quote': return [K(50, 24, 20, 'flower', '#dd7c9b'), T(50, 48, 78, 'I am becoming the woman I envision.', 9), T(50, 72, 60, title, 4.4, { font: 'script', color: '#a3385f' }), K(50, 80, 28, 'underline', '#7f9d86')];
      case 'months': return [H(6, 90, title, 6), ...Array.from({ length: 12 }, (_, i) => [P(19 + (i % 3) * 31, 18.5 + Math.floor(i / 3) * 21.7, 28, .7), T(19 + (i % 3) * 31, 27.6 + Math.floor(i / 3) * 21.7, 28, month(i), 3.4)]).flat()];
      case 'quarters': return [H(7, 90, title, 6.5), ...Array.from({ length: 4 }, (_, i) => [P(27.5 + (i % 2) * 45, 30 + Math.floor(i / 2) * 43, 41, 1.02), T(27.5 + (i % 2) * 45, 49.5 + Math.floor(i / 2) * 43, 41, `${month(i * 3)} – ${month(i * 3 + 2)}`, 3.6)]).flat()];
      default: return [];
    }
  }

  // ---------- editor ----------
  const V = () => DW.vision;
  const FRAMES = [['plain', 'Plain'], ['polaroid', 'Polaroid'], ['tape', 'Taped'], ['arch', 'Arch'], ['round', 'Round']];
  const SHAPES = [['1', 'Square'], ['1.25', 'Tall'], ['1.5', 'Taller'], ['0.75', 'Wide'], ['0.56', 'Wider']];
  let s = null;

  function open(page) {
    s = { page: { ...page, items: page.items.map(i => ({ ...i })), ink: page.ink.slice() }, sel: null, undo: [], redo: [], draw: false, pen: { color: '#3b1c28', size: 5, erase: false }, dropped: [], queue: Promise.resolve(), penSeen: false };
    const d = el('dialog', { class: 'v-editor', 'aria-label': 'Decorate this page' }, [el('div', { class: 've-top' }), el('div', { class: 've-area' }), el('div', { class: 've-tools' })]);
    s.d = d;
    document.body.append(d);
    d.addEventListener('close', async () => {
      const mine = s; s = null; ro.disconnect(); d.remove();
      try { await mine.queue; await V().dropUnused(mine.dropped); } catch (_) { /* a leftover picture does no harm */ }
      if (DW.app.tab() === 'vision') { await V().load(); if (DW.$('#vStage')) V().draw(); }
    });
    const ro = new ResizeObserver(fit);
    d.showModal();
    ro.observe(d.querySelector('.ve-area'));
    redraw();
  }
  function fit() {
    if (!s) return;
    const a = s.d.querySelector('.ve-area'), p = a.firstElementChild;
    if (p) p.style.width = Math.floor(Math.min(a.clientWidth - 24, (a.clientHeight - 16) * .75)) + 'px';
  }
  const snap = () => JSON.stringify({ items: s.page.items, ink: s.page.ink, paper: s.page.paper, pattern: s.page.pattern });
  function save() {
    const mine = s, rec = JSON.parse(JSON.stringify(s.page));
    mine.queue = mine.queue.catch(() => {}).then(() => V().savePage(rec)).then(() => { if (s === mine) mine.failed = false; }, (err) => { mine.failed = true; if (s === mine) say('⚠︎ Not saved: ' + errText(err)); });
    return mine.queue;
  }
  const say = (t) => { const m = s && s.d.querySelector('.ve-msg'); if (m) m.textContent = t; };
  // Make one change that can be undone.
  function change(fn, keep) {
    const before = keep || snap();
    fn();
    if (snap() === before) { redraw(); return; }
    s.undo.push(before); if (s.undo.length > 60) s.undo.shift();
    s.redo = [];
    save(); redraw();
  }
  function step(from, to) {
    if (!from.length) return;
    to.push(snap()); Object.assign(s.page, JSON.parse(from.pop())); s.sel = null; save(); redraw();
  }
  const cur = () => s.page.items.find(i => i.id === s.sel);

  function redraw() {
    if (!s) return;
    const page = V().pageNode(s.page, true);
    page.classList.add('editing');
    page.classList.toggle('drawing', s.draw);
    s.node = page;
    s.d.querySelector('.ve-area').replaceChildren(page);
    fit();
    mark(); tools(); wire(page);
  }
  function mark() {
    s.node.querySelectorAll('.v-item').forEach(n => { n.classList.toggle('sel', n.dataset.id === s.sel); const h = n.querySelector('.v-handle'); if (h) h.remove(); });
    const n = s.sel && s.node.querySelector(`[data-id="${s.sel}"]`);
    if (n) n.append(el('span', { class: 'v-handle', 'aria-hidden': 'true' }));
  }

  // ---------- touch and Pencil ----------
  function wire(page) {
    const pts = new Map(); let g = null, tapped = null;
    const pct = () => page.getBoundingClientRect();
    const begin = (id, handle) => {
      const it = s.page.items.find(i => i.id === id), r = pct(), all = [...pts.values()];
      const cx = r.left + it.x / 100 * r.width, cy = r.top + it.y / 100 * r.height;
      const a = all[0], b = handle ? { x: cx, y: cy } : all[1];
      g = { id, it, handle, before: g ? g.before : snap(), o: { ...it }, r, a: { ...a }, moved: g ? g.moved : false,
        d: b ? Math.hypot(a.x - b.x, a.y - b.y) : 0, ang: b ? Math.atan2(a.y - b.y, a.x - b.x) : 0, mid: b && !handle ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : { ...a }, two: !!b, cx, cy };
    };
    page.addEventListener('touchstart', (e) => { if (s && (s.draw || e.target.closest('.v-item'))) e.preventDefault(); }, { passive: false });
    page.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    page.addEventListener('pointerdown', (e) => {
      if (!s) return;
      if (s.draw) { inkDown(e, page); return; }
      const h = e.target.closest('.v-handle'), n = e.target.closest('.v-item');
      if (!n && !pts.size) { if (s.sel) { s.sel = null; mark(); tools(); } return; }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { page.setPointerCapture(e.pointerId); } catch (_) { /* fine */ }
      if (pts.size === 1) {
        const id = n.dataset.id, was = s.sel === id;
        if (!was) { s.sel = id; mark(); tools(); }
        g = null; begin(id, !!h); g.was = was; g.t = e.timeStamp;
      } else if (pts.size === 2 && g && !g.handle) { const was = g.was, t = g.t; begin(g.id, false); g.was = was; g.t = t; g.moved = true; }
    });
    page.addEventListener('pointermove', (e) => {
      if (!s) return;
      if (s.draw) { inkMove(e, page); return; }
      if (!g || !pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const all = [...pts.values()], a = all[0], b = g.handle ? { x: g.cx, y: g.cy } : all[1], it = g.it;
      if (!g.moved && Math.hypot(a.x - g.a.x, a.y - g.a.y) < 5) return;
      g.moved = true;
      if (g.two && b) {
        const k = Math.max(.15, Math.hypot(a.x - b.x, a.y - b.y) / (g.d || 1));
        it.w = Math.max(5, Math.min(140, g.o.w * k));
        if (it.type === 'text') it.size = Math.max(1.6, Math.min(40, (g.o.size || 5) * it.w / g.o.w));
        let r = (g.o.r || 0) + (Math.atan2(a.y - b.y, a.x - b.x) - g.ang) * 180 / Math.PI;
        r = ((r + 540) % 360) - 180;
        it.r = Math.abs(r) < 4 ? 0 : Math.round(r * 10) / 10;
      }
      if (!g.handle) {
        const m = b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a;
        it.x = Math.max(0, Math.min(100, g.o.x + (m.x - g.mid.x) / g.r.width * 100));
        it.y = Math.max(0, Math.min(100, g.o.y + (m.y - g.mid.y) / g.r.height * 100));
      }
      const n = page.querySelector(`[data-id="${it.id}"]`);
      V().place(n, it);
      if (it.type === 'text') n.firstElementChild.style.fontSize = it.size + 'cqw';
    });
    const up = (e) => {
      if (!s) return;
      if (s.draw) { inkUp(e); return; }
      if (!pts.delete(e.pointerId) || !g) return;
      if (pts.size) { begin(g.id, false); g.moved = true; return; }
      const { before, moved, was, id } = g; g = null;
      tapped = !moved && e.type === 'pointerup' ? id : null;
      if (moved) change(() => {}, before);
      else if (e.type === 'pointerup') { const it = s.page.items.find(i => i.id === id); if (it.type === 'text' && was) editText(it); }
    };
    page.addEventListener('pointerup', up); page.addEventListener('pointercancel', up);
    // A click lands on the page itself (it holds the pointer), so use the item that was just tapped.
    page.addEventListener('click', () => { const it = tapped && s && !s.draw && s.page.items.find(i => i.id === tapped); tapped = null; if (it && it.type === 'photo' && !it.photoId) photoChoice(it); });
  }

  // Writing on the page. Works like the journal: once a Pencil is used, a resting palm is ignored.
  let ink = null;
  const inkPt = (e, r) => [Math.round((e.clientX - r.left) / r.width * 1000), Math.round((e.clientY - r.top) / r.height * 1333)];
  function inkDown(e, page) {
    if (e.pointerType === 'pen') s.penSeen = true; else if (s.penSeen && e.pointerType === 'touch') return;
    if (ink) { if (ink.type === 'pen' && e.pointerType !== 'pen') return; finishInk(); } // Safari can lose a pen-up
    e.preventDefault();
    try { page.setPointerCapture(e.pointerId); } catch (_) { /* fine */ }
    const r = page.getBoundingClientRect();
    ink = { id: e.pointerId, type: e.pointerType, r, before: snap(), pts: inkPt(e, r), svg: page.querySelector('.v-ink') };
    if (s.pen.erase) rub(ink.pts);
    else { ink.stroke = { color: s.pen.color, size: s.pen.size, pts: ink.pts }; ink.path = V().inkStroke(ink.stroke); ink.svg.append(ink.path); }
  }
  function inkMove(e, page) {
    if (!ink) { if (e.pointerType === 'pen' && e.pressure > 0 && e.buttons) inkDown(e, page); return; } // or a pen-down
    if (e.pointerId !== ink.id) return;
    for (const c of (e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e])) {
      const [x, y] = inkPt(c, ink.r);
      if (s.pen.erase) { rub([x, y]); continue; }
      const n = ink.pts.length;
      if (Math.hypot(x - ink.pts[n - 2], y - ink.pts[n - 1]) >= 2) ink.pts.push(x, y);
    }
    if (ink.path) ink.path.setAttribute('d', V().inkPath(ink.pts));
  }
  // Distance from the eraser to the line between two saved points (quick strokes have points far apart).
  function near(x, y, p, j) {
    const ax = p[j], ay = p[j + 1], dx = (p[j + 2] ?? ax) - ax, dy = (p[j + 3] ?? ay) - ay, len = dx * dx + dy * dy;
    const k = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0;
    return Math.hypot(ax + k * dx - x, ay + k * dy - y);
  }
  function rub([x, y]) {
    s.page.ink = s.page.ink.filter((k, i) => {
      let hit = false;
      for (let j = 0; j < k.pts.length && !hit; j += 2) hit = near(x, y, k.pts, j) < 24;
      if (hit) { const p = ink.svg.children[i]; if (p) p.style.opacity = '0'; }
      return !hit;
    });
    if (ink.svg.children.length !== s.page.ink.length) ink.svg.replaceChildren(...s.page.ink.map(V().inkStroke));
  }
  function finishInk() {
    const k = ink; ink = null;
    if (!k || !s) return;
    if (k.stroke) s.page.ink = s.page.ink.concat({ ...k.stroke, pts: k.pts });
    if (snap() === k.before) return;
    s.undo.push(k.before); if (s.undo.length > 60) s.undo.shift();
    s.redo = []; save(); tools(); // no redraw here: it would interrupt the next stroke
  }
  function inkUp(e) { if (ink && e.pointerId === ink.id) finishInk(); }

  // ---------- toolbars ----------
  const btn = (label, fn, more = {}) => el('button', { type: 'button', class: 've-btn', text: label, onclick: fn, ...more });
  function tools() {
    const d = s.d, it = cur();
    d.querySelector('.ve-top').replaceChildren(
      el('button', { type: 'button', class: 'pill-btn', text: 'Done', onclick: async () => { finishInk(); const mine = s; await mine.queue; if (mine.failed && !confirm('Your last change couldn’t be saved. Close anyway?')) return; mine.d.close(); } }),
      btn('Undo', () => step(s.undo, s.redo), { disabled: !s.undo.length }), btn('Redo', () => step(s.redo, s.undo), { disabled: !s.redo.length }),
      el('span', { class: 've-msg', 'aria-live': 'polite', text: s.page.chapter }), btn('Page…', pageMenu), btn('Delete page', removePage, { class: 've-btn danger' }));
    const bar = d.querySelector('.ve-tools');
    if (s.draw) {
      const sw = (c, label) => el('button', { type: 'button', class: 've-dot', style: `--c:${c}`, 'aria-label': label, 'aria-pressed': String(!s.pen.erase && s.pen.color === c), onclick: () => { s.pen.color = c; s.pen.erase = false; tools(); } });
      bar.replaceChildren(...V().COLORS.map(([c, l]) => sw(c, l)),
        ...[[3, 'Fine'], [5, 'Medium'], [11, 'Bold']].map(([n, l]) => btn(l, () => { s.pen.size = n; s.pen.erase = false; tools(); }, { 'aria-pressed': String(!s.pen.erase && s.pen.size === n) })),
        btn('Eraser', () => { s.pen.erase = !s.pen.erase; tools(); }, { 'aria-pressed': String(s.pen.erase) }), btn('Finish writing', () => { finishInk(); s.draw = false; redraw(); }));
      return;
    }
    if (!it) {
      bar.replaceChildren(btn('+ Photo', () => photoChoice(null)), btn('+ Words', () => editText(null)), btn('+ Sticker', stickerMenu), btn('Write by hand', () => { s.draw = true; s.sel = null; redraw(); }), btn('Paper', paperMenu));
      return;
    }
    const layer = (dir) => change(() => { const a = s.page.items, i = a.indexOf(it), j = Math.max(0, Math.min(a.length - 1, i + dir)); a.splice(i, 1); a.splice(j, 0, it); });
    bar.replaceChildren(...[
      ...(it.type === 'photo' ? [btn(it.photoId ? 'Change' : 'Add photo', () => photoChoice(it)), it.photoId ? btn('Crop', () => crop(it)) : null, btn('Style', () => photoStyle(it))]
        : it.type === 'text' ? [btn('Edit words', () => editText(it))] : it.stickerId ? [] : [btn('Color', () => pick('Sticker color', V().COLORS, it.color, c => { it.color = c; }))]),
      btn('Forward', () => layer(1)), btn('Back', () => layer(-1)),
      btn('Copy', () => change(() => { const c = { ...it, id: uid(), x: Math.min(95, it.x + 5), y: Math.min(95, it.y + 4) }; s.page.items.push(c); s.sel = c.id; })),
      it.type === 'sticker' ? null : btn('Make it real', () => makeReal(it)),
      btn('Remove', () => change(() => { if (it.photoId) s.dropped.push(it.photoId); s.page.items = s.page.items.filter(x => x !== it); s.sel = null; })),
    ].filter(Boolean));
  }
  const pick = (title, options, value, set) => DW.form({ title, value: { v: value }, fields: [{ key: 'v', label: title, type: 'pick', options, required: true }], save: async (x) => change(() => set(x.v)) });

  // ---------- adding and changing ----------
  const spot = (n) => ({ x: 50 + (n % 3) * 6 - 6, y: 45 + (n % 4) * 5 });
  async function ratio(blob) { const b = await createImageBitmap(blob); const a = b.height / b.width; b.close(); return Math.max(.4, Math.min(2.2, a)); }
  async function placePhoto(blob, target, more = {}) {
    const a = await ratio(blob).catch(() => 1), id = await V().savePhoto(blob);
    if (!s) return;
    change(() => {
      if (target) { const it = s.page.items.find(i => i.id === target.id); if (!it) return; if (it.photoId) s.dropped.push(it.photoId); Object.assign(it, { photoId: id, zoom: 1, px: 50, py: 50 }, more); s.sel = it.id; } else {
        const n = { id: uid(), type: 'photo', ...spot(s.page.items.length), w: 46, a, r: 0, frame: 'plain', photoId: id, ...more }; s.page.items.push(n); s.sel = n.id; }
    });
  }
  async function photoChoice(target) {
    const pins = (await DB.all('pins')).filter(p => p.image instanceof Blob);
    const pool = DW.urlPool();
    const input = el('input', { type: 'file', accept: 'image/*', multiple: !target, hidden: true, onchange: async (e) => {
      const files = [...e.target.files]; d.close();
      say('Adding…');
      for (const f of files) { try { await placePhoto(await DW.shrinkImage(f, 1400), target); } catch (err) { alert(errText(err)); } }
      if (s) say(s.page.chapter);
    } });
    const d = DW.popup([el('h2', { text: target && target.photoId ? 'Change photo' : 'Add a photo' }), el('label', { class: 'pill-btn' }, ['From my iPad', input]),
      pins.length ? el('h3', { text: 'From my goals' }) : null,
      pins.length ? el('div', { class: 've-pins' }, pins.map(p => el('button', { type: 'button', 'aria-label': p.title || 'Goal photo', onclick: async () => { d.close(); await attempt(() => placePhoto(p.image, target, { pinId: p.id, caption: p.title || '' })); } }, el('img', { src: pool.url(p.image), alt: '', loading: 'lazy' })))) : null,
      el('button', { type: 'button', class: 'pill-btn ghost', text: 'Cancel', onclick: () => d.close() })].filter(Boolean));
    d.addEventListener('close', () => pool.clear());
  }
  function photoStyle(it) {
    const shapes = SHAPES.some(x => Number(x[0]) === it.a) ? SHAPES : [[String(it.a), 'As it is'], ...SHAPES];
    DW.form({ title: 'Photo style', value: { frame: it.frame, a: String(it.a), caption: it.caption }, fields: [{ key: 'frame', label: 'Frame', type: 'pick', options: FRAMES, required: true }, { key: 'a', label: 'Shape', type: 'pick', options: shapes, required: true }, { key: 'caption', label: 'Caption (shows on Polaroids)' }],
      save: async (x) => change(() => Object.assign(it, { frame: x.frame, a: Number(x.a), caption: x.caption })) });
  }
  function crop(it) {
    const c = { zoom: it.zoom || 1, px: it.px ?? 50, py: it.py ?? 50 };
    const img = el('img', { alt: '', draggable: 'false' });
    V().setPhoto(img, it.photoId);
    const draw = () => { img.style.objectPosition = img.style.transformOrigin = `${c.px}% ${c.py}%`; img.style.transform = `scale(${c.zoom})`; };
    const box = el('div', { class: 'v-pic ve-crop', style: `aspect-ratio:${1 / it.a}` }, img);
    let last = null;
    box.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
    box.addEventListener('pointerdown', e => { last = [e.clientX, e.clientY]; box.setPointerCapture(e.pointerId); });
    box.addEventListener('pointermove', e => { if (!last) return; const k = 100 / box.clientWidth / Math.max(.6, c.zoom - .4); c.px = Math.max(0, Math.min(100, c.px - (e.clientX - last[0]) * k)); c.py = Math.max(0, Math.min(100, c.py - (e.clientY - last[1]) * k)); last = [e.clientX, e.clientY]; draw(); });
    ['pointerup', 'pointercancel'].forEach(t => box.addEventListener(t, () => { last = null; }));
    const zoom = el('input', { type: 'range', min: '1', max: '4', step: '0.05', value: String(c.zoom), 'aria-label': 'Zoom', oninput: () => { c.zoom = Number(zoom.value); draw(); } });
    draw();
    const d = DW.popup([el('h2', { text: 'Crop' }), el('p', { class: 'muted', style: 'margin:0', text: 'Slide to zoom, then drag the photo.' }), box, zoom,
      el('div', { class: 'dialog-actions wrap' }, [el('button', { type: 'button', class: 'pill-btn', text: 'Save', onclick: () => { d.close(); change(() => Object.assign(it, c)); } }), el('button', { type: 'button', class: 'pill-btn ghost', text: 'Cancel', onclick: () => d.close() })])]);
  }
  function editText(it) {
    DW.form({ title: it ? 'Edit words' : 'Add words', value: it || { font: 'serif', color: '#3b1c28', align: 'center' },
      fields: [{ key: 'text', label: 'Words, a quote or an affirmation', type: 'textarea', rows: 3, required: true }, { key: 'font', label: 'Style', type: 'pick', options: DW.vision.FONTS, required: true },
        { key: 'color', label: 'Color', type: 'pick', options: DW.vision.COLORS, required: true }, { key: 'align', label: 'Line up', type: 'pick', options: [['left', 'Left'], ['center', 'Center'], ['right', 'Right']], required: true }],
      save: async (x) => change(() => { if (it) Object.assign(it, x); else { const n = { id: uid(), type: 'text', ...spot(s.page.items.length), w: 70, r: 0, size: 6, ...x }; s.page.items.push(n); s.sel = n.id; } }) });
  }
  async function stickerMenu() {
    const mine = await DW.stickers.all().catch(() => []);
    const own = mine.length ? el('div', { class: 've-stickers' }, mine.map((r, i) => el('button', { type: 'button', 'aria-label': `My sticker ${i + 1}`, onclick: () => { d.close(); change(() => { const n = { id: uid(), type: 'sticker', ...spot(s.page.items.length), w: 28, r: 0, stickerId: r.id }; s.page.items.push(n); s.sel = n.id; }); } }, DW.stickers.img(r.id)))) : null;
    const d = DW.popup([el('h2', { text: 'Stickers' }), own, el('button', { type: 'button', class: 'pill-btn ghost', style: 'align-self:flex-start', text: '+ Add my own stickers', onclick: () => { d.close(); DW.stickers.add(stickerMenu); } }), el('div', { class: 've-stickers' }, Object.keys(STICKERS).map(name => { const b = el('button', { type: 'button', 'aria-label': name, onclick: () => { d.close(); change(() => { const n = { id: uid(), type: 'sticker', ...spot(s.page.items.length), w: name === 'tape' ? 34 : 18, r: 0, name, color: ['leaf', 'arrow'].includes(name) ? '#4d6b56' : '#a3385f' }; s.page.items.push(n); s.sel = n.id; }); } }); b.innerHTML = DW.sticker(name); return b; })),
      el('button', { type: 'button', class: 'pill-btn ghost', text: 'Cancel', onclick: () => d.close() })].filter(Boolean));
  }
  function paperMenu() {
    DW.form({ title: 'Paper', value: { paper: 'cream', pattern: 'plain', ...s.page }, fields: [{ key: 'paper', label: 'Color', type: 'pick', options: DW.vision.PAPERS, required: true }, { key: 'pattern', label: 'Lines', type: 'pick', options: [['plain', 'Plain'], ['lined', 'Lined'], ['dotted', 'Dotted'], ['squares', 'Grid']], required: true }],
      save: async (x) => change(() => Object.assign(s.page, x)) });
  }
  async function removePage() {
    const mine = s, n = V().state.pages.findIndex(p => p.id === s.page.id) + 1;
    finishInk();
    if (!(await DW.ask(`Delete page ${n}?`, 'The photos, words, stickers and handwriting on this page will be gone for good. Your other pages stay.'))) return;
    await mine.queue;
    if (await attempt(() => V().removePage(mine.page)) && s === mine) mine.d.close();
  }
  function pageMenu() {
    const pages = () => V().state.pages, idx = () => pages().findIndex(p => p.id === s.page.id);
    const msg = el('p', { class: 'small', 'aria-live': 'polite', text: `Page ${idx() + 1} of ${pages().length}` });
    const move = (n) => attempt(async () => { await s.queue; const i = idx(), j = i + n, list = pages().map(p => (p.id === s.page.id ? { ...p, ...s.page } : p)); if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; await V().reorder(list); s.page.order = j; msg.textContent = `Now page ${j + 1} of ${list.length}`; });
    const name = el('input', { type: 'text', maxlength: '60', value: s.page.chapter });
    name.addEventListener('change', () => { if (name.value.trim()) { s.page.chapter = name.value.trim(); save(); tools(); } });
    const d = DW.popup([el('h2', { text: 'This page' }), msg, el('label', { class: 'field' }, ['Chapter', name]),
      el('div', { class: 'dialog-actions wrap' }, [el('button', { type: 'button', class: 'pill-btn ghost', text: '‹ Move earlier', onclick: () => move(-1) }), el('button', { type: 'button', class: 'pill-btn ghost', text: 'Move later ›', onclick: () => move(1) }),
        el('button', { type: 'button', class: 'pill-btn', text: 'Close', onclick: () => d.close() })])]);
  }

  // ---------- from a vision to real life ----------
  // The words and picture come along, so nothing is typed twice.
  async function makeReal(it) {
    const pin = it.pinId ? await DB.get('pins', it.pinId) : null;
    const title = (it.type === 'text' ? it.text.split('\n')[0] : it.caption) || (pin && pin.title) || '';
    const image = async () => (it.photoId ? ((await DB.get('visionPhotos', it.photoId)) || {}).image || null : null);
    const year = s.page.year, chapter = s.page.chapter, first = `${year}-01-01`, day = first > DW.todayId() ? first : DW.todayId();
    const goal = () => { d.close(); DW.form({ title: 'Make it a goal', value: { title }, fields: [{ key: 'title', label: 'Goal', required: true }, { key: 'note', label: 'Why it matters', type: 'textarea' }],
      save: async (x) => { const p = await DW.goals.fromVision({ ...x, year, chapter, image: await image() }); change(() => { it.pinId = p.id; }); say('✓ Added to your ' + year + ' goals'); } }); };
    const task = () => { d.close(); DW.form({ title: 'Add a task', value: { title, date: DW.todayId() }, fields: [{ key: 'title', label: 'Task', required: true }, { key: 'date', label: 'Day', type: 'date' }],
      save: async (x) => { await DW.app.updateDay(x.date, k => { k.tasks.push({ id: uid(), title: x.title, done: false, top: false }); }); say('✓ Task added'); } }); };
    const event = () => { d.close(); DW.form({ title: 'Put it on the calendar', value: { title, date: day }, fields: [{ key: 'title', label: 'What', required: true }, { key: 'date', label: 'Date', type: 'date' }, { key: 'notes', label: 'Notes', type: 'textarea', rows: 2 }],
      save: async (x) => { await DW.calendar.create({ ...x, kind: 'life' }); say('✓ On your calendar'); } }); };
    const asPhoto = (fn) => attempt(() => fn(it.type === 'photo' && it.photoId ? it.photoId : null));
    const real = async () => { d.close(); if (await attempt(async () => DW.visionReal.start({ year, title: title || chapter, why: pin ? pin.note : '', image: await image() }))) say('✓ Saved in Vision vs. Reality'); };
    const b = (label, fn, ghost = true) => el('button', { type: 'button', class: 'pill-btn' + (ghost ? ' ghost' : ''), text: label, onclick: fn });
    const d = DW.popup([el('h2', { text: 'Make it real' }), pin ? el('p', { style: 'margin:0', text: `Connected to your goal “${pin.title || 'Untitled'}”. ${{ planned: 'Planned', progress: 'In progress', achieved: 'Achieved' }[pin.status] || ''}` }) : null,
      pin ? null : b('Make it a goal', goal, false), b('Add a task', task), b('Put it on the calendar', event), b('Plan it as a trip', () => { d.close(); asPhoto(id => DW.trips.create({ title, photoId: id }, () => say('✓ In Trips & bucket list'))); }), b('Add to my bucket list', () => { d.close(); asPhoto(id => DW.trips.addBucket(null, { title, photoId: id }, () => say('✓ On your bucket list'))); }), b('Start a Vision vs. Reality spread', real), b('Close', () => d.close())].filter(Boolean));
  }
  return { open, template, TEMPLATES };
})();
