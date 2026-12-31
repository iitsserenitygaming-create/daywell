/* Daywell Vision Book: one book per year, with a cover, chapters and pages that turn.
 *   visionBooks  { id: "2027", title, name, color, image }                      (the cover)
 *   visionPages  { id, year, chapter, order, paper, pattern, items: [...], ink: [...] }
 *     items: { id, type: "photo"|"text"|"sticker", x, y, w, r, ... }   x, y = center and w = width, in % of the page,
 *            so a page looks the same at any size. Later items sit on top. Fields per type are in visionedit.js.
 *     ink:   { color, size, pts: [x, y, x, y...] }   on a page 1000 wide and 1333 tall
 *   visionPhotos { id, image: Blob }     pictures are saved once here; pages and spreads point to them by id
 * Vision vs. Reality is in visionreal.js. */
DW.vision = (() => {
  const { $, el, uid, icon, attempt } = DW;
  const CHAPTERS = ['The woman I am becoming', 'Health & fitness', 'Lifestyle', 'Personal growth', 'Financial growth', 'Career', 'Travel & experiences', 'Home', 'Love & relationships', 'Beauty & self-care', 'Content creation', 'Peace & spirit'];
  const COVERS = [['rose', 'Rosy pink', '#b64f75', '#7d2849'], ['burgundy', 'Burgundy', '#7b2745', '#4a1428'], ['sage', 'Dusty green', '#7f9d86', '#4d6b56'], ['cream', 'Cream', '#ecdccb', '#cdb39a'], ['night', 'Midnight', '#3d3547', '#211b29']];
  const PAPERS = [['cream', 'Cream'], ['blush', 'Blush'], ['sage', 'Sage'], ['white', 'White'], ['kraft', 'Kraft']];
  const TABS = ['#d67a99', '#7f9d86', '#c79a6b', '#9c5673', '#a9b99a', '#b98a9b'];
  const v = { year: Number(localStorage.getItem('daywell.visionYear')) || (() => { const t = new Date(); return t.getFullYear() + (t.getMonth() === 11 ? 1 : 0); })(),
    mode: 'book', book: null, pages: [], at: 1, urls: new Map(), busy: false, faces: [], pinned: new Map() };

  // ---------- pictures ----------
  const loading = new Map();
  function photoUrl(id) {
    if (v.urls.has(id)) return Promise.resolve(v.urls.get(id));
    if (!loading.has(id)) loading.set(id, DB.get('visionPhotos', id).then(r => {
      loading.delete(id);
      if (!r || !(r.image instanceof Blob)) return null;
      if (!v.urls.has(id)) v.urls.set(id, URL.createObjectURL(r.image));
      return v.urls.get(id);
    }, () => { loading.delete(id); return null; }));
    return loading.get(id);
  }
  function setPhoto(img, id) {
    if (v.urls.has(id)) { img.src = v.urls.get(id); return; }
    photoUrl(id).then(u => { if (u) img.src = u; });
  }
  async function savePhoto(blob) { const id = uid(); await DB.put('visionPhotos', { id, schema: 1, image: blob }); return id; }
  // Only removes a picture when no page, spread, trip or bucket list item still uses it.
  async function dropUnused(ids) {
    if (!ids.length) return;
    const [pages, reals, trips, bucket] = await Promise.all([DB.all('visionPages'), DB.all('realities'), DB.all('trips'), DB.all('bucket')]);
    const used = new Set([...trips.flatMap(DW.trips.photosOf), ...bucket.map(b => b.photoId), ...pages.flatMap(p => (p.items || []).map(i => i.photoId)), ...reals.flatMap(r => [...((r.vision || {}).photos || []), ...((r.reality || {}).photos || [])])]);
    for (const id of new Set(ids)) if (id && !used.has(id)) {
      await DB.remove('visionPhotos', id);
      if (v.urls.has(id)) { URL.revokeObjectURL(v.urls.get(id)); v.urls.delete(id); }
    }
  }

  // ---------- drawing a page ----------
  const FONTS = [['serif', 'Elegant'], ['script', 'Handwritten'], ['clean', 'Simple'], ['caps', 'Editorial']];
  const COLORS = [['#3b1c28', 'Ink'], ['#a3385f', 'Rose'], ['#7b2745', 'Burgundy'], ['#4d6b56', 'Sage'], ['#a9772f', 'Gold'], ['#ffffff', 'White']];
  function inkPath(pts) {
    if (pts.length < 4) return `M${pts[0]} ${pts[1]}l.1 .1`;
    let d = `M${pts[0]} ${pts[1]}`;
    for (let i = 2; i < pts.length - 2; i += 2) d += `Q${pts[i]} ${pts[i + 1]} ${(pts[i] + pts[i + 2]) / 2} ${(pts[i + 1] + pts[i + 3]) / 2}`;
    return d + `L${pts[pts.length - 2]} ${pts[pts.length - 1]}`;
  }
  const NS = 'http://www.w3.org/2000/svg';
  function inkLayer(list) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 1000 1333'); svg.setAttribute('class', 'v-ink'); svg.setAttribute('aria-hidden', 'true');
    for (const s of list || []) svg.append(inkStroke(s));
    return svg;
  }
  function inkStroke(s) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', inkPath(s.pts)); p.setAttribute('stroke', s.color); p.setAttribute('stroke-width', s.size);
    return p;
  }
  function itemNode(it) {
    const n = el('div', { class: `v-item v-${it.type}`, 'data-id': it.id });
    place(n, it);
    if (it.type === 'photo') {
      n.classList.add('f-' + (it.frame || 'plain'));
      const box = el('div', { class: 'v-pic', style: `aspect-ratio:${1 / (it.a || 1)}` });
      if (it.photoId) {
        const img = el('img', { alt: it.caption || '', draggable: 'false', style: `object-position:${it.px ?? 50}% ${it.py ?? 50}%;transform-origin:${it.px ?? 50}% ${it.py ?? 50}%;transform:scale(${it.zoom || 1})` });
        setPhoto(img, it.photoId); box.append(img);
      } else box.append(el('span', { class: 'v-empty' }, [icon('plus'), 'Photo']));
      n.append(box);
      if (it.frame === 'polaroid') n.append(el('div', { class: 'v-cap', text: it.caption || '' }));
    } else if (it.type === 'text') {
      n.append(el('div', { class: 'v-words w-' + (it.font || 'serif'), style: `color:${it.color || '#3b1c28'};font-size:${it.size || 5}cqw;text-align:${it.align || 'center'}`, text: it.text || '' }));
    } else {
      n.style.color = it.color || '#a3385f';
      if (it.stickerId) n.append(DW.stickers.img(it.stickerId)); else n.innerHTML = DW.sticker(it.name);
    }
    return n;
  }
  const place = (n, it) => { n.style.left = it.x + '%'; n.style.top = it.y + '%'; n.style.width = it.w + '%'; n.style.transform = `translate(-50%,-50%) rotate(${it.r || 0}deg)`; };
  const pageNode = (p, live) => el('div', { class: `v-page p-${p.paper || 'cream'} g-${p.pattern || 'plain'}` }, [
    ...(p.items || []).filter(it => live || it.type !== 'text' || it.text).map(itemNode), inkLayer(p.ink)]);

  function coverNode() {
    const b = v.book, c = COVERS.find(x => x[0] === b.color) || COVERS[0];
    const n = el('div', { class: 'v-cover c-' + c[0], style: `--c1:${c[2]};--c2:${c[3]}` }, [
      b.image instanceof Blob ? el('div', { class: 'v-cover-pic' }, el('img', { src: v.coverUrl, alt: '', draggable: 'false' })) : el('div', { class: 'v-cover-art' }),
      el('p', { class: 'v-cover-year', text: String(v.year) }), el('h2', { text: b.title || 'The life I am building' }), b.name ? el('p', { class: 'v-cover-name', text: b.name }) : null]);
    const art = n.querySelector('.v-cover-art');
    if (art) art.innerHTML = `<svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${DW.bannerArt[0][1]}</svg>`;
    return n;
  }

  // ---------- the book ----------
  // Faces, in order: nothing, cover | contents, page 1 | page 2, page 3 | ... and always one "add a page" at the end.
  const wide = () => $('#view-vision').clientWidth >= 860;
  const chapters = () => [...new Set(v.pages.map(p => p.chapter))];
  const pageNo = (p) => v.pages.indexOf(p) + 1;
  function buildFaces() {
    v.faces = [{ k: 'none' }, { k: 'cover' }, { k: 'contents' }, ...v.pages.map(page => ({ k: 'page', page })), { k: 'add' }];
    if (v.faces.length % 2) v.faces.push({ k: 'end' });
    v.at = Math.max(1, Math.min(v.at, lastFace()));
  }
  const lastFace = () => v.faces.length - 1 - (v.faces[v.faces.length - 1].k === 'end' ? 1 : 0);
  function face(i) {
    const f = v.faces[i] || { k: 'end' };
    if (f.k === 'none') return el('div', { class: 'v-none' });
    if (f.k === 'cover') { const n = coverNode(); n.setAttribute('role', 'button'); n.tabIndex = 0; n.addEventListener('click', () => go(2)); n.addEventListener('keydown', e => { if (e.key === 'Enter') go(2); }); n.setAttribute('aria-label', `Open my ${v.year} vision book`); return n; }
    if (f.k === 'page') return el('div', { class: 'v-face', role: 'button', tabindex: '0', 'aria-label': `Page ${pageNo(f.page)}, ${f.page.chapter}. Tap to decorate.`, onclick: () => edit(f.page), onkeydown: (e) => { if (e.key === 'Enter') edit(f.page); } },
      [pageNode(f.page), el('span', { class: 'v-no', text: String(pageNo(f.page)) })]);
    if (f.k === 'contents') return el('div', { class: 'v-page p-cream v-contents' }, [
      el('span', { class: 'script', text: 'inside this book' }), el('h2', { text: String(v.year) }),
      ...(v.pages.length ? chapters().map(c => { const p = v.pages.find(x => x.chapter === c); return el('button', { type: 'button', onclick: () => goPage(p) }, [el('span', { text: c }), el('i'), String(pageNo(p))]); })
        : [el('p', { text: 'Your chapters will be listed here.' })])]);
    if (f.k === 'add') return el('div', { class: 'v-page p-blush v-add' }, [
      el('p', { text: v.pages.length ? 'What else do you see for yourself?' : 'Start with the parts of life you want to dream about. Each one gets its own decorated page to fill in.' }),
      v.pages.length ? null : el('button', { type: 'button', class: 'pill-btn', text: 'Choose my chapters', onclick: startChapters }),
      el('button', { type: 'button', class: 'pill-btn' + (v.pages.length ? '' : ' ghost'), text: v.pages.length ? 'Add a page' : 'Add just one page', onclick: () => addPage() })]);
    return el('div', { class: 'v-page p-cream' });
  }
  const half = (cls, i) => el('div', { class: 'v-half ' + cls }, face(i));
  const base = (i) => (wide() ? i - (i % 2) : i); // left face of the open spread, or the single page showing

  let stage = null;
  function draw() {
    buildFaces();
    const two = wide(), i = base(v.at);
    stage = el('div', { class: 'v-book' + (two ? ' two' : ' one') + (two && i === 0 ? ' closed' : '') }, two ? [half('left', i), half('right', i + 1)] : [half('right', v.at)]);
    $('#vStage').replaceChildren(stage);
    gestures(stage);
    chrome();
    // Get the neighbors' pictures ready, so a turning page is never blank.
    for (let n = i - 2; n <= i + 3; n++) { const f = v.faces[n]; if (f && f.k === 'page') f.page.items.forEach(it => { if (it.photoId) photoUrl(it.photoId).then(u => { if (u) { const im = new Image(); im.src = u; } }); }); }
  }
  function chrome() {
    const i = base(v.at), shown = (wide() ? [v.faces[i], v.faces[i + 1]] : [v.faces[v.at]]).filter(f => f && f.k === 'page');
    $('#vPrev').disabled = target(-1) == null; $('#vNext').disabled = target(1) == null;
    $('#vWhere').textContent = shown.length ? shown.map(f => pageNo(f.page)).join('–') + ' · ' + [...new Set(shown.map(f => f.page.chapter))].join(', ') : v.faces[v.at].k === 'cover' ? 'Tap the cover to open' : '';
    const cur = shown.map(f => f.page.chapter);
    $('#vTabs').replaceChildren(...chapters().map((c, n) => el('button', { type: 'button', class: 'v-tab', 'aria-pressed': String(cur.includes(c)), style: `--t:${TABS[n % TABS.length]}`, text: c, onclick: () => goPage(v.pages.find(p => p.chapter === c)) })));
  }
  function target(dir) {
    if (!wide()) { const t = v.at + dir; return t >= 1 && t <= lastFace() ? t : null; }
    const t = base(v.at) + dir * 2;
    return t >= 0 && t < v.faces.length ? t : null;
  }
  const goPage = (p) => go(v.faces.findIndex(f => f.page === p));

  // Lay a leaf over the book, showing one page on its front and the next on its back.
  function lift(to) {
    const two = wide(), from = base(v.at); to = base(to);
    if (to === from) return null;
    const lo = Math.min(from, to), hi = Math.max(from, to), next = to > from;
    const front = el('div', { class: 'v-side front' }, face(two ? lo + 1 : lo)), back = el('div', { class: 'v-side back' }, two ? face(hi) : el('div', { class: 'v-page p-cream' }));
    const shade = el('div', { class: 'v-shade' });
    const leaf = el('div', { class: 'v-leaf' }, [front, back]);
    stage.classList.remove('closed');
    stage.classList.toggle('from-cover', two && lo === 0);
    // The page being touched stays (hidden) until the turn ends: Safari can drop a touch whose element is removed.
    [...stage.children].forEach(n => { n.style.visibility = 'hidden'; n.inert = true; });
    stage.append(...(two ? [half('left', lo), half('right', hi + 1)] : [half('right', hi)]), shade, leaf);
    const set = (t) => { // t: 0 = lying on the right, 1 = turned over to the left
      const lifted = Math.sin(Math.PI * t);
      leaf.style.transform = `rotateY(${-180 * t}deg) skewY(${-2.2 * lifted}deg)`;
      leaf.style.setProperty('--lift', lifted.toFixed(3));
      shade.style.opacity = (lifted * .5).toFixed(3);
      shade.classList.toggle('over-left', t > .5);
      if (two && lo === 0) stage.style.transform = `translateX(${-25 * (1 - t)}%)`;
      if (!two) leaf.style.opacity = t > .5 ? Math.max(0, 1 - (t - .5) * 3) : 1;
    };
    set(next ? 0 : 1);
    return { set, next, to, from };
  }
  function run(turn, t0, done) {
    v.busy = true;
    const goal = done ? (turn.next ? 1 : 0) : (turn.next ? 0 : 1), ms = Math.max(160, 720 * Math.abs(goal - t0));
    const finish = () => { v.busy = false; if (done) v.at = turn.to === 0 ? 1 : turn.to; draw(); };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
    let start = null;
    const tick = (now) => {
      if (start == null) start = now;
      const k = Math.min(1, (now - start) / ms), e = k < .5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2;
      turn.set(t0 + (goal - t0) * e);
      if (k < 1 && document.visibilityState === 'visible') requestAnimationFrame(tick); else finish();
    };
    requestAnimationFrame(tick);
  }
  function go(to) {
    if (v.busy || to == null || to < 0) return;
    const turn = lift(to);
    if (turn) run(turn, turn.next ? 0 : 1, true);
  }

  // Drag a page across, or flick it.
  function gestures(node) {
    let g = null, dragged = false;
    node.addEventListener('pointerdown', (e) => { if (!v.busy && e.isPrimary) { g = { x: e.clientX, y: e.clientY, at: e.timeStamp, turn: null, t: 0 }; dragged = false; } });
    node.addEventListener('pointermove', (e) => {
      if (!g || !e.isPrimary) return;
      const dx = e.clientX - g.x;
      if (!g.turn) {
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(e.clientY - g.y)) return;
        const to = target(dx < 0 ? 1 : -1);
        if (to == null) { g = null; return; }
        dragged = true; v.busy = true;
        try { node.setPointerCapture(e.pointerId); } catch (_) { /* keep going without it */ }
        g.turn = lift(to);
      }
      const span = node.clientWidth * (wide() ? .9 : 1);
      g.t = Math.max(0, Math.min(1, (g.turn.next ? 0 : 1) - dx / span));
      g.turn.set(g.t);
    });
    const end = (e) => {
      if (!g || !e.isPrimary) return;
      const { turn, t, x, at } = g; g = null;
      if (!turn) return;
      const moved = turn.next ? t : 1 - t, quick = Math.abs(e.clientX - x) > 30 && e.timeStamp - at < 350;
      run(turn, t, e.type === 'pointerup' && (moved > .3 || quick));
    };
    node.addEventListener('pointerup', end); node.addEventListener('pointercancel', end);
    node.addEventListener('click', (e) => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
  }

  // ---------- pages ----------
  const savePage = (p) => DB.put('visionPages', { ...p, updatedAt: new Date().toISOString() });
  async function insert(list, after) { // keep each chapter's pages together
    let i = after ? v.pages.indexOf(after) + 1 : 0;
    if (!after) { const c = v.pages.map(p => p.chapter).lastIndexOf(list[0].chapter); i = c < 0 ? v.pages.length : c + 1; }
    const next = v.pages.slice(); next.splice(i, 0, ...list);
    await reorder(next);
  }
  async function reorder(next) {
    const changed = next.map((p, order) => ({ ...p, order }));
    await DB.putMany(changed.map(value => ({ store: 'visionPages', value })));
    v.pages = changed;
  }
  const newPage = (chapter, tpl, n = 0) => ({ id: uid(), schema: 1, year: v.year, chapter, order: 0, paper: ['cream', 'blush', 'sage'][n % 3], pattern: 'plain', items: DW.visionEdit.template(tpl, chapter, v.year), ink: [] });
  function addPage() {
    const cur = v.faces[v.at], here = cur && cur.k === 'page' ? cur.page.chapter : (v.pages[v.pages.length - 1] || {}).chapter;
    DW.form({
      title: 'Add a page', saveText: 'Add page', value: { chapter: here || CHAPTERS[0], tpl: 'polaroid' },
      fields: [{ key: 'tpl', label: 'Layout', type: 'pick', options: DW.visionEdit.TEMPLATES, required: true },
        { key: 'chapter', label: 'Chapter', type: 'pick', options: [...new Set([...chapters(), ...CHAPTERS])] }, { key: 'own', label: 'Or name your own chapter', placeholder: 'e.g. My soft life era' }],
      save: async (x) => {
        const chapter = x.own || x.chapter;
        if (!chapter) throw new Error('Pick or name a chapter.');
        const p = newPage(chapter, x.tpl, v.pages.length);
        await insert([p]); buildFaces();
        v.at = v.faces.findIndex(f => f.k === 'page' && f.page.id === p.id); draw();
      },
    });
  }
  function startChapters() {
    DW.form({
      title: 'What’s in your book?', saveText: 'Make my book', value: { on: CHAPTERS.slice(0, 4) },
      fields: [{ key: 'on', label: 'Chapters', type: 'chips', options: CHAPTERS }, { key: 'own', label: 'Your own, with commas between' }],
      save: async (x) => {
        const names = [...new Set([...x.on, ...x.own.split(',').map(s => s.trim()).filter(Boolean)])];
        if (!names.length) throw new Error('Pick at least one.');
        const looks = ['polaroid', 'magazine', 'collage', 'grid', 'dream'];
        await insert(names.map((c, n) => newPage(c, looks[n % looks.length], n)));
        v.at = 2; draw();
      },
    });
  }
  const edit = (p) => { if (!v.busy) DW.visionEdit.open(p); };
  async function removePage(p) {
    await DB.remove('visionPages', p.id);
    v.pages = v.pages.filter(x => x.id !== p.id);
    await dropUnused((p.items || []).map(i => i.photoId));
  }

  // Only this year's book. Spreads, goals and other years are left alone.
  async function removeBook() {
    const photos = v.pages.flatMap(p => p.items.map(i => i.photoId));
    for (const p of v.pages) await DB.remove('visionPages', p.id);
    await DB.remove('visionBooks', String(v.year));
    await dropUnused(photos);
    v.at = 1; await load(); draw();
  }
  function editCover() {
    const n = v.pages.length;
    DW.form({
      removeText: 'Delete whole book', removeAsk: [`Delete your whole ${v.year} book?`, `The cover and ${n === 1 ? 'its 1 page' : `all ${n} pages`} will be gone for good. Your Vision vs. Reality spreads and other years stay.`, 'Yes, delete the book'],
      remove: n || v.book.schema ? removeBook : null,
      title: 'My cover', value: { color: 'rose', ...v.book },
      fields: [{ key: 'title', label: 'Title', placeholder: 'The life I am building' }, { key: 'name', label: 'Name or a few words', placeholder: 'By me' },
        { key: 'color', label: 'Color', type: 'pick', options: COVERS.map(c => [c[0], c[1]]), required: true }, { key: 'image', label: 'Photo', type: 'photo' }],
      save: async (x) => { await DB.put('visionBooks', { ...v.book, ...x, id: String(v.year), schema: 1 }); await load(); v.at = 1; draw(); },
    });
  }

  // ---------- screen ----------
  async function load() {
    const [book, pages] = await Promise.all([DB.get('visionBooks', String(v.year)), DB.all('visionPages')]);
    v.book = book || { id: String(v.year), title: '', name: '', color: 'rose', image: null };
    if (v.coverUrl) URL.revokeObjectURL(v.coverUrl);
    v.coverUrl = v.book.image instanceof Blob ? URL.createObjectURL(v.book.image) : null;
    v.pages = pages.filter(p => p.year === v.year).map(p => ({ ...p, items: Array.isArray(p.items) ? p.items : [], ink: Array.isArray(p.ink) ? p.ink : [], chapter: p.chapter || 'My vision' })).sort((a, b) => a.order - b.order);
  }
  function setYear(y) { v.year = y; v.at = 1; localStorage.setItem('daywell.visionYear', String(y)); show(); }
  async function show() {
    const seg = el('div', { class: 'seg' }, [['book', 'My book'], ['real', 'Vision vs. Reality'], ['trips', 'Trips & bucket list']].map(([k, label]) => el('button', { type: 'button', 'aria-pressed': String(v.mode === k), text: label, onclick: () => { v.mode = k; show(); } })));
    const head = el('div', { class: 'goals-top' }, [
      el('div', { class: 'year-picker' }, [el('button', { type: 'button', class: 'icon-btn', text: '‹', 'aria-label': 'Previous year', onclick: () => setYear(v.year - 1) }), el('strong', { class: 'rt-date', text: String(v.year) }), el('button', { type: 'button', class: 'icon-btn', text: '›', 'aria-label': 'Next year', onclick: () => setYear(v.year + 1) })]),
      seg, el('span', { class: 'spacer' }),
      ...(v.mode === 'book' ? [el('button', { type: 'button', class: 'pill-btn ghost', text: 'Cover', onclick: editCover }), el('button', { type: 'button', class: 'pill-btn', text: '+ Page', onclick: addPage })]
        : [el('button', { type: 'button', class: 'pill-btn ghost', text: 'Year recap', onclick: () => DW.visionReal.recap(v.year) }), el('button', { type: 'button', class: 'pill-btn', text: '+ Spread', onclick: () => DW.visionReal.create(v.year) })]),
    ]);
    await DW.screen('#view-vision', async () => {
      if (v.mode === 'trips') return DW.trips.build(seg);
      if (v.mode === 'real') return [head, await DW.visionReal.list(v.year)];
      await load();
      return [head, el('div', { class: 'v-tabs', id: 'vTabs' }), el('div', { class: 'v-stage', id: 'vStage' }),
        el('div', { class: 'v-nav' }, [el('button', { type: 'button', class: 'icon-btn', id: 'vPrev', text: '‹', 'aria-label': 'Turn back a page', onclick: () => go(target(-1)) }), el('span', { class: 'muted', id: 'vWhere', 'aria-live': 'polite' }), el('button', { type: 'button', class: 'icon-btn', id: 'vNext', text: '›', 'aria-label': 'Turn the page', onclick: () => go(target(1)) })])];
    });
    if (v.mode === 'book' && $('#vStage')) { v.busy = false; draw(); }
  }
  let timer;
  window.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => { if (DW.app && DW.app.tab() === 'vision' && v.mode === 'book' && $('#vStage') && !v.busy) draw(); }, 180); });

  const where = () => 'vision|' + (v.mode === 'trips' ? DW.trips.where() : v.mode + '|' + v.year);
  return { show, load, draw, where, state: v, CHAPTERS, PAPERS, FONTS, COLORS, itemNode, place, pageNode, inkStroke, inkPath, savePage, savePhoto, setPhoto, photoUrl, dropUnused, removePage, reorder, chapters, pageNo };
})();
