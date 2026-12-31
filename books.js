/* Daywell Book Library: your shelves, a reading journal for each book, and your reading year.
 *   books { id, title, author, genre, format: "physical"|"ebook"|"audio", owned, favorite, image: Blob|null, color,
 *           status: "want"|"reading"|"finished"|"dnf", pages, page, percent, rating: 0-5, thoughts, startedAt, finishedAt,
 *           notes: [{ id, text, page, date }], quotes: [same], log: [{ date, n }], winId, createdAt }
 *     page is used when the number of pages is known, percent when it isn't.   log = pages read on a day.
 *   settings "reading" { goals: { "2027": 24 } }
 * Nothing is looked up online: titles and covers are only what you add. */
DW.books = (() => {
  const { $, el, uid, icon, attempt, todayId, errText } = DW;
  const STATUS = [['reading', 'Reading now'], ['want', 'Want to read'], ['finished', 'Finished'], ['dnf', 'Did not finish']];
  const FORMATS = [['physical', 'Physical'], ['ebook', 'Digital'], ['audio', 'Audiobook']];
  const COLORS = ['#a3385f', '#4d6b56', '#7b2745', '#8a5a34', '#5d4a72', '#3f6473', '#b0607e', '#6d7f4f'];
  const s = { mode: 'shelves', q: '', filter: '', year: new Date().getFullYear(), pool: DW.urlPool() };
  const nice = (id) => (DW.isDayId(id) ? DW.dateOf(id).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }) : '');
  const label = (list, k) => (list.find(x => x[0] === k) || ['', ''])[1];
  const frac = (b) => (b.status === 'finished' ? 1 : b.pages ? Math.min(1, (b.page || 0) / b.pages) : Math.min(1, (b.percent || 0) / 100));
  const where = (b) => (b.pages ? `Page ${b.page || 0} of ${b.pages}` : `${Math.round(b.percent || 0)}%`);
  const colorOf = (b) => b.color || COLORS[[...(b.title || '')].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];

  // Every change re-reads the saved book first and runs one at a time, so nothing is overwritten.
  let queue = Promise.resolve();
  function change(id, fn) {
    const job = queue.then(async () => {
      const b = await DB.get('books', id);
      if (!b) throw new Error('that book isn’t here anymore');
      const next = { ...b }; await fn(next);
      next.updatedAt = new Date().toISOString();
      await DB.put('books', next);
      return next;
    });
    queue = job.catch(() => {});
    return job;
  }

  // ---------- covers ----------
  function cover(b, pool = s.pool) {
    if (b.image instanceof Blob) return el('span', { class: 'bk-cover' }, el('img', { src: pool.url(b.image), alt: '', loading: 'lazy' }));
    return el('span', { class: 'bk-cover made', style: `--c:${colorOf(b)}` }, [el('strong', { text: b.title }), b.author ? el('small', { text: b.author }) : null]);
  }
  const stars = (n) => (n ? '★'.repeat(n) + '☆'.repeat(5 - n) : '');

  // ---------- add and edit ----------
  function edit(b = null, status = 'reading') {
    DW.form({
      title: b ? 'Edit book' : 'Add a book', value: b || { status, format: 'physical' },
      fields: [
        { key: 'title', label: 'Title', required: true }, { key: 'author', label: 'Author' }, { key: 'image', label: 'Cover', type: 'photo' },
        { key: 'status', label: 'Shelf', type: 'pick', options: STATUS, required: true }, { key: 'format', label: 'Format', type: 'pick', options: FORMATS, required: true },
        { key: 'owned', label: 'I own this book', type: 'check' }, { key: 'genre', label: 'Genre', half: true, placeholder: 'e.g. Romance' }, { key: 'pages', label: 'Total pages', type: 'number', half: true },
        { key: 'startedAt', label: 'Started', type: 'anydate', half: true }, { key: 'finishedAt', label: 'Finished', type: 'anydate', half: true },
      ],
      save: async (v) => {
        if (v.pages != null) v.pages = Math.round(v.pages) || null;
        if (v.startedAt && v.finishedAt && v.finishedAt < v.startedAt) throw new Error('The finish date is before the start date.');
        if (v.status !== 'finished' && v.status !== 'dnf') v.finishedAt = '';
        if (b) await change(b.id, x => { Object.assign(x, v); if (x.pages && x.page > x.pages) x.page = x.pages; });
        else await DB.put('books', { id: uid(), schema: 1, page: 0, percent: 0, rating: 0, thoughts: '', favorite: false, notes: [], quotes: [], log: [], winId: null, color: '', createdAt: new Date().toISOString(), ...v });
        await show();
      },
    });
  }
  async function remove(b, after) {
    if (!(await DW.ask('Delete this book?', `“${b.title}”, with its notes and quotes, will be gone for good.` + (b.winId ? ' The win you saved from it stays in My wins.' : '')))) return;
    if (await attempt(async () => { await queue; await DB.remove('books', b.id); })) { after(); show(); }
  }

  // Where I am now. Pages moved forward count toward today; going back to fix a typo takes them off again.
  function progress(b, after) {
    DW.form({
      title: b.title, value: { page: b.page || null, percent: b.pages ? null : b.percent || null },
      fields: [b.pages ? { key: 'page', label: `Page I’m on (of ${b.pages})`, type: 'number' } : null, { key: 'percent', label: b.pages ? 'Or the percent' : 'How far in, in percent', type: 'number' }],
      save: async (v) => {
        if (v.percent != null && v.percent > 100) throw new Error('Percent goes up to 100.');
        if (b.pages && v.page > b.pages) throw new Error(`This book has ${b.pages} pages.`);
        const next = await change(b.id, x => {
          if (x.pages) {
            const to = v.percent != null ? Math.round(x.pages * v.percent / 100) : Math.round(v.page || 0), moved = to - (x.page || 0);
            const log = (x.log || []).slice(), i = log.findIndex(l => l.date === todayId());
            if (i >= 0) log[i] = { ...log[i], n: Math.max(0, log[i].n + moved) }; else if (moved > 0) log.push({ date: todayId(), n: moved });
            x.log = log.filter(l => l.n > 0); x.page = to;
          } else x.percent = v.percent || 0;
          if (x.status === 'want' || x.status === 'dnf') { x.status = 'reading'; x.finishedAt = ''; }
          x.startedAt = x.startedAt || todayId();
        });
        await after();
        if (next.status === 'reading' && frac(next) >= 1) finish(next, after);
      },
    });
  }
  function finish(b, after) {
    DW.form({
      title: 'You finished it!', saveText: 'Put it on my shelf', value: { finishedAt: todayId(), rating: b.rating || null, thoughts: b.thoughts },
      fields: [{ key: 'finishedAt', label: 'Finished on', type: 'date' }, { key: 'rating', label: 'My rating', type: 'pick', options: [1, 2, 3, 4, 5].map(n => [n, '★'.repeat(n)]) },
        { key: 'thoughts', label: 'What stayed with me', type: 'textarea' }, b.winId ? null : { key: 'win', label: 'Add it to My wins', type: 'check' }],
      save: async ({ win, ...v }) => {
        await change(b.id, async x => {
          Object.assign(x, v, { rating: v.rating || 0, status: 'finished' });
          if (x.pages) { const left = x.pages - (x.page || 0); if (left > 0 && v.finishedAt === todayId()) { const log = (x.log || []).slice(), i = log.findIndex(l => l.date === todayId()); if (i >= 0) log[i] = { ...log[i], n: log[i].n + left }; else log.push({ date: todayId(), n: left }); x.log = log; } x.page = x.pages; } else x.percent = 100;
          if (win) { x.winId = uid(); await DB.put('wins', { id: x.winId, schema: 1, title: `Finished ${x.title}`, date: v.finishedAt, category: 'personal', note: v.thoughts || '', image: x.image instanceof Blob ? x.image : null, trackerId: null, createdAt: new Date().toISOString() }); }
        });
        if (win) { await DW.wins.reload(); await DW.calendar.load(); }
        await after();
      },
    });
  }

  // ---------- one book, opened ----------
  async function open(id) {
    const pool = DW.urlPool(), box = el('div', { class: 'bk-open' });
    const d = el('dialog', { class: 'bk-dialog', 'aria-label': 'Reading journal' }, box);
    const redraw = async () => { const b = await DB.get('books', id); if (!b) { d.close(); return; } pool.clear(); box.replaceChildren(...pages(b)); };
    const set = async (fn) => { await attempt(() => change(id, fn)); await redraw(); };
    const jot = (kind, word, item) => DW.form({
      title: item ? `Edit ${word}` : `Add a ${word}`, value: item || {}, fields: [{ key: 'text', label: word === 'quote' ? 'The quote' : 'My note', type: 'textarea', rows: 4, required: true }, { key: 'page', label: 'Page (optional)', type: 'number', half: true }],
      save: async (v) => { await change(id, x => { x[kind] = item ? x[kind].map(n => (n.id === item.id ? { ...n, ...v } : n)) : [...(x[kind] || []), { id: uid(), date: todayId(), ...v }]; }); await redraw(); },
      removeAsk: [`Delete this ${word}?`, 'It will be gone for good.'],
      remove: item ? async () => { await change(id, x => { x[kind] = x[kind].filter(n => n.id !== item.id); }); await redraw(); } : null,
    });
    const jots = (b, kind, word, empty) => [
      el('div', { class: 'bk-head' }, [el('h3', { text: kind === 'quotes' ? 'Quotes I love' : 'My notes' }), el('button', { type: 'button', class: 'text-btn', text: '+ Add', 'aria-label': `Add a ${word}`, onclick: () => jot(kind, word) })]),
      ...((b[kind] || []).length ? b[kind].map(n => el('button', { type: 'button', class: 'bk-jot ' + kind, 'aria-label': `Edit ${word}: ${n.text}`, onclick: () => jot(kind, word, n) }, [el('span', { text: kind === 'quotes' ? `“${n.text}”` : n.text }), el('small', { text: n.page ? `Page ${n.page}` : DW.shortDate(n.date) })])) : [el('p', { class: 'bk-soft', text: empty })])];
    const pages = (b) => {
      const facts = [b.genre, label(FORMATS, b.format), b.owned ? 'On my own shelf' : ''].filter(Boolean).join(' · ');
      return [
        el('section', { class: 'bk-page' }, [
          el('div', { class: 'bk-top' }, [cover(b, pool), el('div', {}, [el('h2', { text: b.title }), b.author ? el('p', { class: 'bk-by', text: 'by ' + b.author }) : null, facts ? el('p', { class: 'bk-soft', text: facts }) : null,
            el('div', { class: 'bk-stars', role: 'group', 'aria-label': 'My rating' }, [1, 2, 3, 4, 5].map(n => el('button', { type: 'button', 'aria-label': `${n} star${n > 1 ? 's' : ''}`, 'aria-pressed': String(b.rating === n), text: n <= (b.rating || 0) ? '★' : '☆', onclick: () => set(x => { x.rating = x.rating === n ? 0 : n; }) }))),
            el('button', { type: 'button', class: 'opt bk-fav', 'aria-pressed': String(!!b.favorite), text: b.favorite ? '♥ Favorite' : '♡ Favorite', onclick: () => set(x => { x.favorite = !x.favorite; }) })])]),
          el('div', { class: 'bk-bar', role: 'progressbar', 'aria-label': 'Reading progress', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(frac(b) * 100)) }, el('span', { style: `width:${frac(b) * 100}%` })),
          el('p', { class: 'bk-soft', text: [b.status === 'finished' ? 'Finished' + (b.finishedAt ? ' ' + nice(b.finishedAt) : '') : b.status === 'dnf' ? `Set aside at ${where(b).toLowerCase()}` : `${where(b)}` + (b.pages ? `, ${Math.round(frac(b) * 100)}%` : ''), b.startedAt && b.status !== 'finished' ? 'started ' + nice(b.startedAt) : ''].filter(Boolean).join(' · ') }),
          el('div', { class: 'opts' }, b.status === 'finished' ? [el('button', { type: 'button', class: 'pill-btn ghost', text: 'Edit my thoughts', onclick: () => finishEdit(b) })]
            : [el('button', { type: 'button', class: 'pill-btn', text: b.status === 'want' ? 'Start reading' : 'Update my page', onclick: () => (b.status === 'want' ? set(x => { x.status = 'reading'; x.startedAt = x.startedAt || todayId(); }) : progress(b, redraw)) }),
              b.status === 'want' ? null : el('button', { type: 'button', class: 'pill-btn ghost', text: 'I finished it', onclick: () => finish(b, redraw) }),
              b.status === 'reading' ? el('button', { type: 'button', class: 'pill-btn ghost', text: 'Not for me', onclick: () => set(x => { x.status = 'dnf'; }) }) : null]),
          b.thoughts ? el('h3', { text: 'What stayed with me' }) : null, b.thoughts ? el('p', { class: 'bk-thoughts', text: b.thoughts }) : null,
        ]),
        el('section', { class: 'bk-page right' }, [...jots(b, 'quotes', 'quote', 'Lines worth keeping go here.'), ...jots(b, 'notes', 'note', 'Thoughts, theories, characters to remember.'),
          el('div', { class: 'opts bk-end' }, [el('button', { type: 'button', class: 'pill-btn', text: 'Close', onclick: () => d.close() }), el('button', { type: 'button', class: 'pill-btn ghost', text: 'Edit book', onclick: () => { d.close(); edit(b); } }), el('button', { type: 'button', class: 'pill-btn ghost danger', text: 'Delete', onclick: () => remove(b, () => d.close()) })])]),
      ];
    };
    const finishEdit = (b) => DW.form({ title: 'What stayed with me', value: b, fields: [{ key: 'thoughts', label: 'My thoughts', type: 'textarea', rows: 5 }], save: async (v) => { await change(id, x => { x.thoughts = v.thoughts; }); await redraw(); } });
    document.body.append(d);
    d.addEventListener('close', () => { pool.clear(); d.remove(); DW.app.refresh(); });
    try { await redraw(); d.showModal(); } catch (err) { d.remove(); alert('Couldn’t open that book: ' + errText(err)); }
  }

  // ---------- shelves ----------
  const onShelf = (b) => el('button', { type: 'button', class: 'bk', 'aria-label': [b.title, b.author && 'by ' + b.author, label(STATUS, b.status)].filter(Boolean).join(', '), onclick: () => open(b.id) }, [cover(b), b.favorite ? el('span', { class: 'bk-heart', 'aria-hidden': 'true', text: '♥' }) : null]);
  const spine = (b) => el('button', { type: 'button', class: 'bk-spine', style: `--c:${colorOf(b)};--w:${Math.round(Math.max(38, Math.min(66, 30 + (b.pages || 250) / 14)))}px;--h:${168 + ([...b.title].length * 7) % 36}px`, 'aria-label': b.title, onclick: () => open(b.id) }, el('span', { text: b.title }));
  const shelf = (title, books, draw) => el('section', { class: 'bk-case' }, [el('div', { class: 'w-head' }, [el('h2', { text: title }), el('span', { class: 'muted', text: String(books.length) })]), el('div', { class: 'bk-shelf' }, books.map(draw))]);

  let all = [];
  const area = el('div');
  function draw() {
    s.pool.clear();
    const q = s.q.trim().toLowerCase(), f = s.filter;
    const list = all.filter(b => (!q || `${b.title}\n${b.author || ''}\n${b.genre || ''}`.toLowerCase().includes(q)) && (!f || (f === 'fav' ? b.favorite : f === 'owned' ? b.owned : f.startsWith('g:') ? b.genre === f.slice(2) : b.format === f)));
    const of = (k) => list.filter(b => b.status === k);
    if (!all.length) { area.replaceChildren(el('div', { class: 'bk-case' }, [el('div', { class: 'bk-shelf bare' }), el('div', { class: 'empty-state' }, [el('p', { text: 'Your shelves are ready. Add the book on your nightstand, or one you’ve been meaning to read.' }), el('button', { type: 'button', class: 'pill-btn', text: 'Add my first book', onclick: () => edit() })])])); return; }
    if (!list.length) { area.replaceChildren(el('p', { class: 'empty-state', text: 'Nothing matches.' })); return; }
    area.replaceChildren(...[
      of('reading').length ? el('div', { class: 'bk-now' }, of('reading').map(b => el('article', { class: 'card' }, [el('button', { type: 'button', class: 'bk', 'aria-label': 'Open ' + b.title, onclick: () => open(b.id) }, cover(b)),
        el('div', {}, [el('span', { class: 'script', text: 'reading now' }), el('h2', { text: b.title }), b.author ? el('p', { class: 'muted', text: b.author }) : null, el('div', { class: 'bk-bar' }, el('span', { style: `width:${frac(b) * 100}%` })), el('p', { class: 'muted small', text: where(b) }), el('button', { type: 'button', class: 'pill-btn', text: 'Update my page', 'aria-label': `Update my page in ${b.title}`, onclick: () => progress(b, show) })])]))) : null,
      ...['want', 'finished', 'dnf'].map(k => (of(k).length ? shelf(label(STATUS, k), of(k), onShelf) : null)),
    ].filter(Boolean));
  }

  // ---------- my reading year ----------
  async function yearView() {
    const y = String(s.year), done = all.filter(b => b.status === 'finished' && (b.finishedAt || '').startsWith(y)).sort((a, b) => (a.finishedAt < b.finishedAt ? -1 : 1));
    const read = all.flatMap(b => b.log || []).filter(l => l.date.startsWith(y)).reduce((n, l) => n + l.n, 0);
    const set = await DB.get('settings', 'reading'), goals = (set && set.goals) || {}, goal = goals[y];
    const rated = done.filter(b => b.rating), avg = rated.length ? (rated.reduce((n, b) => n + b.rating, 0) / rated.length).toFixed(1) : '–';
    const tile = (big, text) => el('div', { class: 'stat-tile' }, [el('div', { class: 'stat-big', text: String(big) }), el('div', { class: 'stat-label', text })]);
    const setGoal = () => DW.form({ title: `My ${y} reading goal`, value: { n: goal }, fields: [{ key: 'n', label: 'Books to finish (leave blank for no goal)', type: 'number' }], save: async (v) => {
      const cur = await DB.get('settings', 'reading'), next = { ...((cur && cur.goals) || {}) }; const n = Math.round(v.n || 0);
      if (n) next[y] = n; else delete next[y];
      await DB.put('settings', { key: 'reading', schema: 1, goals: next }); await show(); } });
    return [
      el('section', { class: 'card bk-goal' }, [goal ? DW.ring(done.length / goal, `${done.length}/${goal}`, `${done.length} of ${goal} books`) : icon('books'),
        el('div', { class: 'grow' }, [el('h2', { text: goal ? (done.length >= goal ? 'You reached your goal' : `${done.length} of ${goal} books`) : `${done.length} ${done.length === 1 ? 'book' : 'books'} finished` }), el('p', { class: 'muted', style: 'margin:0', text: goal ? 'Go at whatever pace feels good.' : 'Set a goal if you’d like one.' })]),
        el('button', { type: 'button', class: 'pill-btn ghost', text: goal ? 'Change goal' : 'Set a goal', onclick: setGoal })]),
      el('div', { class: 'stat-row' }, [tile(done.length, 'books finished'), tile(read.toLocaleString(), 'pages logged'), tile(avg, 'average rating')]),
      done.length ? shelf(`My ${y} shelf`, done, spine) : el('p', { class: 'empty-state', text: `Books you finish in ${y} will line up here.` }),
      done.length ? el('section', { class: 'card' }, [el('h2', { text: 'Month by month' }), el('div', { class: 'bk-months' }, Array.from({ length: 12 }, (_, m) => { const mine = done.filter(b => Number(b.finishedAt.slice(5, 7)) === m + 1);
        return el('div', { class: mine.length ? '' : 'none' }, [el('b', { text: new Date(s.year, m, 1).toLocaleDateString(undefined, { month: 'short' }) }), el('div', {}, mine.map(b => cover(b))), el('small', { text: mine.length ? `${mine.length} ${mine.length === 1 ? 'book' : 'books'}` : '–' })]); }))]) : null,
      done.length ? el('div', { class: 'dialog-actions wrap' }, [el('button', { type: 'button', class: 'pill-btn', text: 'Make a reading recap to share', onclick: () => DW.visionReal.preview('My reading year', `my-${y}-reading`, st => recap(y, done, st), [['stars', 'Show my ratings', false]]) })]) : null,
    ];
  }
  async function recap(y, done, st) {
    const { SIZES, sheet, wrap } = DW.visionReal, [, , W, H] = SIZES.find(x => x[0] === st.size), { cv, c, accent, serif, script } = sheet(W, H);
    const list = done.slice(-24), n = list.length;
    c.textAlign = 'center'; c.fillStyle = accent; c.font = `56px ${script}`; c.fillText('my reading year', W / 2, 120);
    c.fillStyle = '#3b1c28'; c.font = `500 84px ${serif}`; c.fillText(y, W / 2, 214);
    c.font = `500 36px ${serif}`; c.fillText(`${done.length} ${done.length === 1 ? 'book' : 'books'}` + (n < done.length ? `, the latest ${n}` : ''), W / 2, 270);
    const top = 310, gap = 26, extra = st.stars ? 40 : 0, room = H - 74 - top;
    let cols = 1, cw = 0; // the number of columns that keeps covers biggest
    for (let k = 1; k <= n; k++) { const rows = Math.ceil(n / k), w = Math.min((W - 150 - gap * (k - 1)) / k, ((room - gap * (rows - 1)) / rows - extra) / 1.5, 420); if (w > cw) { cw = w; cols = k; } }
    const ch = cw * 1.5, rows = Math.ceil(n / cols), y0 = top + (room - rows * (ch + extra) - (rows - 1) * gap) / 2;
    for (let i = 0; i < n; i++) {
      const b = list[i], r = Math.floor(i / cols), inRow = Math.min(cols, n - r * cols), x = (W - inRow * cw - (inRow - 1) * gap) / 2 + (i % cols) * (cw + gap), yy = y0 + r * (ch + extra + gap);
      c.save(); c.shadowColor = 'rgba(70,20,40,.3)'; c.shadowBlur = 20; c.shadowOffsetY = 8; c.fillStyle = colorOf(b); c.fillRect(x, yy, cw, ch); c.restore();
      if (b.image instanceof Blob) { const im = await createImageBitmap(b.image), k = Math.max(cw / im.width, ch / im.height), sw = cw / k, sh = ch / k; c.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, x, yy, cw, ch); im.close(); }
      else { const f = Math.max(13, cw * .115); c.fillStyle = '#fff'; c.font = `500 ${f}px ${serif}`; wrap(c, b.title, x + cw / 2, yy + ch * .32, cw * .84, f * 1.2, 5); }
      if (st.stars && b.rating) { c.fillStyle = accent; c.font = `${Math.min(30, cw * .15)}px ${serif}`; c.fillText('★'.repeat(b.rating), x + cw / 2, yy + ch + 32); }
    }
    return cv;
  }

  // ---------- screen ----------
  const show = () => (DW.app.tab() !== 'books' ? null : DW.screen('#view-books', async () => {
    all = (await DB.all('books')).sort((a, b) => ((b.finishedAt || '') < (a.finishedAt || '') ? -1 : (b.finishedAt || '') > (a.finishedAt || '') ? 1 : (a.createdAt || '') < (b.createdAt || '') ? 1 : -1));
    const seg = el('div', { class: 'seg' }, [['shelves', 'My shelves'], ['year', 'My reading year']].map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(s.mode === k), text: t, onclick: () => { s.mode = k; show(); } })));
    const add = el('button', { type: 'button', class: 'pill-btn', text: '+ Book', onclick: () => edit() });
    if (s.mode === 'year') {
      s.pool.clear();
      const step = (n) => { s.year += n; show(); };
      return [el('div', { class: 'goals-top' }, [seg, el('div', { class: 'year-picker' }, [el('button', { type: 'button', class: 'icon-btn', text: '‹', 'aria-label': 'Previous year', onclick: () => step(-1) }), el('strong', { class: 'rt-date', text: String(s.year) }), el('button', { type: 'button', class: 'icon-btn', text: '›', 'aria-label': 'Next year', onclick: () => step(1) })]), el('span', { class: 'spacer' }), add]), ...(await yearView())];
    }
    const genres = [...new Set(all.map(b => b.genre).filter(Boolean))].sort();
    const opts = [['fav', 'Favorites', all.some(b => b.favorite)], ['owned', 'Books I own', all.some(b => b.owned)], ...FORMATS.map(([k, t]) => [k, t, all.some(b => b.format === k) && new Set(all.map(b => b.format)).size > 1]), ...genres.map(x => ['g:' + x, x, true])].filter(o => o[2]);
    if (!opts.some(o => o[0] === s.filter)) s.filter = '';
    const search = el('input', { type: 'search', value: s.q, placeholder: 'Search title, author or genre', 'aria-label': 'Search my books', autocomplete: 'off', oninput: () => { s.q = search.value; draw(); } });
    draw();
    return [el('div', { class: 'goals-top' }, [seg, el('span', { class: 'spacer' }), add]),
      all.length ? el('div', { class: 'dump-tools', style: 'max-width:none' }, search) : null,
      opts.length ? el('div', { class: 'status-filter', style: 'margin-bottom:12px' }, opts.map(([k, t]) => el('button', { type: 'button', class: 'filter-pill', 'aria-pressed': String(s.filter === k), text: t, onclick: () => { s.filter = s.filter === k ? '' : k; show(); } }))) : null,
      area];
  }));

  // For Home: what I'm reading, with the same Update button.
  const homeRow = (b, pool, after) => el('div', { class: 'w-row bk-home' }, [el('button', { type: 'button', class: 'bk', 'aria-label': 'Open ' + b.title, onclick: () => open(b.id) }, cover(b, pool)),
    el('span', { class: 'grow' }, [b.title, el('small', { text: where(b) }), el('div', { class: 'bk-bar' }, el('span', { style: `width:${frac(b) * 100}%` }))]), el('button', { type: 'button', class: 'opt', text: 'Update', 'aria-label': `Update my page in ${b.title}`, onclick: () => progress(b, after) })]);
  return { show, add: () => edit(), open, homeRow };
})();
