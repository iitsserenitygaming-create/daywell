/* Daywell Trips & bucket list. Lives inside the Vision Book, next to Vision vs. Reality.
 *   trips  { id, title, place, photoId, start, end, when, budget, notes, eventId, realityId, createdAt,
 *            people:  [{ id, name, status: "going"|"maybe"|"invited"|"no", note }],
 *            stays:   [{ id, name, kind, link, price, per: "night"|"total", checkIn, checkOut, sleeps, photos: [ids], pros, cons, rating, picked, paid, conf }],
 *            ideas:   [{ id, title, kind: "do"|"see"|"eat"|"shop", photos: [ids], link, cost, note, day, time, must, done, paid }],
 *            travel:  [{ id, kind, from, to, date, time, arrive, number, conf, who, cost, paid }],
 *            packing: [{ id, text, done }], todos: [{ id, text, due, done }], costs: [{ id, label, amount, paid }] }
 *   bucket { id, title, kind, photoId, note, done, doneAt, tripId, winId, createdAt }
 * Pictures are in visionPhotos. Nothing is looked up online: a link is only opened when it's tapped. */
DW.trips = (() => {
  const { $, el, uid, icon, attempt, errText, todayId, isDayId } = DW;
  const TABS = [['plan', 'The plan'], ['stays', 'Places to stay'], ['ideas', 'Do & see'], ['days', 'Day by day'], ['packing', 'Packing'], ['money', 'Money']];
  const WHO = [['going', 'Going'], ['maybe', 'Maybe'], ['invited', 'Invited'], ['no', 'Can’t make it']];
  const STAY = ['Airbnb', 'Hotel', 'Resort', 'Family or friends', 'Other'];
  const IDEA = [['do', 'Do'], ['see', 'See'], ['eat', 'Eat'], ['shop', 'Shop']];
  const RIDE = ['Flight', 'Train', 'Car', 'Bus', 'Boat', 'Other'];
  const BUCKET = ['Travel', 'Experience', 'Adventure', 'Food', 'Learn', 'With my people', 'Just for me'];
  const PACK = { Basics: ['ID or passport', 'Wallet', 'Phone charger', 'Medicine & vitamins', 'Toothbrush & toothpaste', 'Skincare', 'Hair products', 'Underwear', 'Socks', 'Pajamas', 'Comfy shoes'],
    Beach: ['Swimsuits', 'Cover-up', 'Sunscreen', 'Sunglasses', 'Sandals', 'Beach bag', 'Hat'], 'Cold weather': ['Coat', 'Sweaters', 'Gloves', 'Beanie', 'Warm socks', 'Boots', 'Lip balm'],
    'Flight day': ['Boarding pass', 'Headphones', 'Neck pillow', 'Snacks', 'Empty water bottle', 'Portable charger'], Content: ['Camera', 'Tripod', 'Memory cards', 'Extra batteries', 'Microphone', 'Outfits for photos'] };
  const s = { open: null, tab: 'plan', kind: '', bucket: 'todo' };

  const money = (n) => '$' + Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const label = (list, k) => (list.find(x => x[0] === k) || ['', ''])[1];
  const between = (a, b) => Math.round((DW.dateOf(b) - DW.dateOf(a)) / 86400000);
  const short = (id, y) => DW.dateOf(id).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(y ? { year: 'numeric' } : {}) });
  const last = (t) => t.end || t.start;
  const dates = (t) => (t.start ? (last(t) > t.start ? `${short(t.start, t.start.slice(0, 4) !== last(t).slice(0, 4))} – ${short(last(t), true)}` : short(t.start, true)) : t.when || 'No dates yet');
  const daysOf = (t) => (t.start ? Array.from({ length: Math.min(90, between(t.start, last(t)) + 1) }, (_, i) => DW.addDays(t.start, i)) : []);
  const going = (t) => Math.max(1, t.people.filter(p => p.status === 'going').length);
  function countdown(t) {
    if (!t.start) return 'dreaming about it';
    const n = between(todayId(), t.start);
    return n > 1 ? `${n} days to go` : n === 1 ? 'tomorrow!' : last(t) >= todayId() ? 'happening now' : 'the memories';
  }
  const nights = (t, x) => { const a = x.checkIn || t.start, b = x.checkOut || last(t); return a && b && b > a ? between(a, b) : 0; };
  // null = no price yet, or a nightly price without dates to multiply it by.
  const stayTotal = (t, x) => (x.price == null ? null : x.per === 'total' ? x.price : nights(t, x) ? x.price * nights(t, x) : null);

  const full = (t) => { const o = { ...t }; for (const k of ['people', 'stays', 'ideas', 'travel', 'packing', 'todos', 'costs']) if (!Array.isArray(o[k])) o[k] = []; return o; };
  const photosOf = (t) => [t.photoId, ...(t.stays || []).flatMap(x => x.photos || []), ...(t.ideas || []).flatMap(x => x.photos || [])].filter(Boolean);
  const refresh = () => (DW.app.tab() === 'vision' ? DW.vision.show() : null);

  // Every change re-reads the saved trip first and runs one at a time, so nothing is overwritten.
  let queue = Promise.resolve();
  function change(id, fn, store = 'trips') {
    const job = queue.then(async () => {
      const cur = await DB.get(store, id);
      if (!cur) throw new Error('that isn’t here anymore');
      const next = store === 'trips' ? full(cur) : { ...cur };
      await fn(next); next.updatedAt = new Date().toISOString();
      await DB.put(store, next);
      return next;
    });
    queue = job.catch(() => {});
    return job;
  }
  const quick = async (id, fn) => { await attempt(() => change(id, fn)); await refresh(); };

  // Notes save while typing.
  let flush = () => {};
  function notesBox(t) {
    const box = el('textarea', { class: 'tr-notes', rows: '4', 'aria-label': 'Trip notes', placeholder: 'Anything to remember: outfits, codes for the door, places a friend told me about…' });
    box.value = t.notes || '';
    let timer = null;
    const save = () => { if (!timer) return; clearTimeout(timer); timer = null; const text = box.value; attempt(() => change(t.id, x => { x.notes = text; })); };
    box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(save, 400); });
    box.addEventListener('blur', save); flush = save;
    return box;
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', () => flush());

  // ---------- pictures ----------
  const pic = (id, cls = '') => { const img = el('img', { alt: '', loading: 'lazy', class: cls }); DW.vision.setPhoto(img, id); return img; };
  const blobOf = async (id) => { const r = id && await DB.get('visionPhotos', id); return r && r.image instanceof Blob ? r.image : null; };
  // One picture in a form: only saved again when it was changed.
  const keepPhoto = async (blob, before, id) => (blob === before ? id || null : blob ? DW.vision.savePhoto(blob) : null);

  // ---------- trips ----------
  const tripFields = [{ key: 'title', label: 'Trip name', required: true, placeholder: 'e.g. Girls’ trip to Miami' }, { key: 'place', label: 'Where', placeholder: 'City, country, anywhere' }, { key: 'photo', label: 'Cover photo', type: 'photo' },
    { key: 'start', label: 'First day', type: 'anydate', half: true }, { key: 'end', label: 'Last day', type: 'anydate', half: true },
    { key: 'when', label: 'No dates yet? A rough idea', placeholder: 'e.g. Sometime in spring', half: true }, { key: 'budget', label: 'My budget (optional)', type: 'number', half: true }];
  const checkDates = (v) => {
    if (v.end && !v.start) throw new Error('Add the first day too.');
    if (v.end && v.end < v.start) throw new Error('The last day is before the first day.');
    if (v.end && between(v.start, v.end) > 89) throw new Error('A trip can be up to 90 days.');
  };
  async function create({ title = '', photoId = null, notes = '', bucketId = null } = {}, after) {
    const before = await blobOf(photoId);
    DW.form({ title: 'Plan a trip', saveText: 'Start planning', value: { title, photo: before }, fields: tripFields, save: async ({ photo, ...v }) => {
      checkDates(v);
      const id = uid();
      await DB.put('trips', full({ id, schema: 1, ...v, photoId: await keepPhoto(photo, before, photoId), notes, eventId: null, realityId: null, people: [{ id: uid(), name: 'Me', status: 'going', note: '' }], createdAt: new Date().toISOString() }));
      if (bucketId) await change(bucketId, b => { b.tripId = id; }, 'bucket');
      if (after) return after();
      s.open = id; s.tab = 'plan'; await refresh(); $('#view-vision').scrollTop = 0;
    } });
  }
  async function editTrip(t) {
    const before = await blobOf(t.photoId);
    DW.form({ title: 'Edit trip', value: { ...t, photo: before }, fields: tripFields, save: async ({ photo, ...v }) => {
      checkDates(v);
      const photoId = await keepPhoto(photo, before, t.photoId);
      await change(t.id, x => { Object.assign(x, v, { photoId }); });
      if (photoId !== t.photoId) await DW.vision.dropUnused([t.photoId]);
      await refresh();
    } });
  }
  async function removeTrip(t) {
    if (!(await DW.ask('Delete this trip?', `“${t.title}”, with its places to stay, ideas, plans and packing list, will be gone for good.` + (t.eventId ? ' The dates you put on your calendar stay there.' : '')))) return;
    if (await attempt(async () => { await queue; await DB.remove('trips', t.id); await DW.vision.dropUnused(photosOf(t)); await DW.stickers.forget('vision|trip|' + t.id); })) { s.open = null; refresh(); }
  }
  async function toCalendar(t, ev) {
    await attempt(async () => {
      const when = { title: t.title, date: t.start, endDate: last(t) > t.start ? last(t) : '' };
      if (ev) { await DB.put('events', { ...ev, ...when, updatedAt: new Date().toISOString() }); await DW.calendar.load(); }
      else { const made = await DW.calendar.create({ ...when, kind: 'travel', notes: t.place || '' }); await change(t.id, x => { x.eventId = made.id; }); }
    });
    refresh();
  }

  // Add or edit one thing in one of a trip's lists.
  async function item(t, list, word, fields, x = null, base = {}, extra = {}) {
    const hasPhotos = fields.some(f => f && f.type === 'photos');
    const value = { ...base, ...(x || {}) };
    if (hasPhotos) value.photos = await DW.visionReal.loadPhotos((x && x.photos) || []);
    DW.form({
      title: x ? `Edit ${word}` : `Add ${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`, value, fields,
      save: async (v) => {
        if (v.link && !DW.safeLink(v.link)) throw new Error('That link doesn’t look right. Copy and paste the whole thing.');
        if (extra.check) extra.check(v);
        const { photos, ...rest } = v;
        if (hasPhotos) rest.photos = await DW.visionReal.storePhotos(photos);
        if (extra.before) await extra.before(rest);
        await change(t.id, k => { k[list] = x ? k[list].map(i => (i.id === x.id ? { ...i, ...rest } : i)) : [...k[list], { id: uid(), ...base, ...rest }]; });
        if (x && hasPhotos) await DW.vision.dropUnused(x.photos || []);
        await refresh();
      },
      removeAsk: [`Delete this ${word}?`, `“${(x && (x.name || x.title || x.text || x.label || [x.from, x.to].filter(Boolean).join(' to '))) || word}” will be gone for good.`],
      remove: x ? async () => { await change(t.id, k => { k[list] = k[list].filter(i => i.id !== x.id); }); if (hasPhotos) await DW.vision.dropUnused(x.photos || []); await refresh(); } : null,
    });
  }
  const person = (t, x) => item(t, 'people', 'person', [{ key: 'name', label: 'Name', required: true }, { key: 'status', label: 'Are they going?', type: 'pick', options: WHO, required: true }, { key: 'note', label: 'Note', placeholder: 'e.g. Flying in from Dallas' }], x, { status: 'going' });
  const stay = (t, x) => item(t, 'stays', 'place to stay', [{ key: 'name', label: 'Name', required: true, placeholder: 'e.g. Beach house with the pool' }, { key: 'kind', label: 'What is it?', type: 'pick', options: STAY },
    { key: 'link', label: 'Link', placeholder: 'Paste the Airbnb or hotel link' }, { key: 'photos', label: 'Photos or screenshots', type: 'photos' },
    { key: 'price', label: 'Price', type: 'number', half: true }, { key: 'per', label: 'That price is', type: 'select', options: [['night', 'per night'], ['total', 'for the whole stay']], half: true },
    { key: 'checkIn', label: 'Check in', type: 'anydate', half: true }, { key: 'checkOut', label: 'Check out', type: 'anydate', half: true }, { key: 'sleeps', label: 'Sleeps how many', type: 'number', half: true }, { key: 'conf', label: 'Confirmation number', half: true },
    { key: 'pros', label: 'What I love', type: 'textarea', rows: 2 }, { key: 'cons', label: 'What I’m not sure about', type: 'textarea', rows: 2 }, { key: 'rating', label: 'How much I love it', type: 'pick', options: [1, 2, 3, 4, 5].map(n => [n, '♥'.repeat(n)]) }, { key: 'paid', label: 'Paid', type: 'check' }], x, { kind: 'Airbnb', per: 'night' },
    { check: (v) => { if (v.checkIn && v.checkOut && v.checkOut <= v.checkIn) throw new Error('Check out needs to be after check in.'); } });
  const idea = (t, x, base = {}) => { const days = daysOf(t), odd = x && x.day && !days.includes(x.day);
    return item(t, 'ideas', 'idea', [{ key: 'title', label: 'What', required: true, placeholder: 'e.g. Sunset boat ride' }, { key: 'kind', label: 'Something to', type: 'pick', options: IDEA, required: true }, { key: 'photos', label: 'Photos', type: 'photos' },
      { key: 'link', label: 'Link' }, days.length || odd ? { key: 'day', label: 'Which day?', type: 'select', options: [['', 'Not sure yet'], ...(odd ? [[x.day, DW.shortDate(x.day) + ' (outside the trip)']] : []), ...days.map((d, i) => [d, `Day ${i + 1}, ${DW.shortDate(d)}`])], half: true } : null, { key: 'time', label: 'Time', type: 'time', half: true },
      { key: 'cost', label: 'Cost', type: 'number', half: true }, { key: 'note', label: 'Note', type: 'textarea', rows: 2 }, { key: 'must', label: 'Must do!', type: 'check' }, { key: 'paid', label: 'Paid', type: 'check' }], x, { kind: 'do', day: '', ...base }); };
  const ride = (t, x) => item(t, 'travel', 'ride', [{ key: 'kind', label: 'How', type: 'pick', options: RIDE, required: true }, { key: 'from', label: 'From', half: true }, { key: 'to', label: 'To', half: true }, { key: 'date', label: 'Date', type: 'anydate' }, { key: 'time', label: 'Leaves', type: 'time', half: true }, { key: 'arrive', label: 'Arrives', type: 'time', half: true },
    { key: 'number', label: 'Flight or train number', half: true }, { key: 'conf', label: 'Confirmation number', half: true }, { key: 'who', label: 'Who’s on it' }, { key: 'cost', label: 'Cost', type: 'number', half: true }, { key: 'paid', label: 'Paid', type: 'check' }], x, { kind: 'Flight', date: t.start || '' });
  const todo = (t, x) => item(t, 'todos', 'to-do', [{ key: 'text', label: 'What needs doing', required: true, placeholder: 'e.g. Book the Airbnb' }, { key: 'due', label: 'Do it by', type: 'anydate' }, x ? null : { key: 'task', label: 'Also add it to my Tasks for that day', type: 'check' }], x, {},
    { check: (v) => { if (v.task && !v.due) throw new Error('Pick a day so it can go in your Tasks.'); }, before: async (v) => { if (v.task) await DW.app.updateDay(v.due, k => { k.tasks.push({ id: uid(), title: v.text, done: false, top: false }); }); delete v.task; } });
  const cost = (t, x) => item(t, 'costs', 'cost', [{ key: 'label', label: 'What for', required: true, placeholder: 'e.g. Food, souvenirs, gas' }, { key: 'amount', label: 'How much', type: 'number', required: true }, { key: 'paid', label: 'Paid', type: 'check' }], x);

  // ---------- pieces ----------
  const head = (title, add, name) => el('div', { class: 'w-head' }, [el('h2', { text: title }), add ? el('button', { type: 'button', class: 'text-btn', text: '+ Add', 'aria-label': name, onclick: add }) : null]);
  const soft = (text) => el('p', { class: 'muted', style: 'margin:6px 0 0', text });
  const link = (href, text) => { const u = DW.safeLink(href); return u ? el('a', { class: 'text-btn tr-link', href: u, target: '_blank', rel: 'noopener noreferrer', text: text || DW.linkLabel(u) + ' ↗' }) : null; };
  const tick = (on, name, fn) => el('button', { type: 'button', class: 'tr-tick', role: 'checkbox', 'aria-checked': String(!!on), 'aria-label': name, text: on ? '✓' : '', onclick: fn });
  const checks = (t, list, edit) => t[list].map(x => el('div', { class: 'tr-check' + (x.done ? ' done' : '') }, [tick(x.done, x.text, () => quick(t.id, k => { const i = k[list].find(j => j.id === x.id); if (i) i.done = !i.done; })),
    el('button', { type: 'button', class: 'tr-row', 'aria-label': 'Edit ' + x.text, onclick: () => edit(t, x) }, [el('span', { text: x.text }), x.due ? el('small', { text: 'by ' + DW.shortDate(x.due) }) : null])]));

  // ---------- one trip ----------
  function planTab(t) {
    return el('div', { class: 'tr-grid' }, [
      el('section', { class: 'card' }, [head('Who’s going', () => person(t), 'Add a person'), el('div', { class: 'tr-people' }, t.people.map(p => el('button', { type: 'button', class: 'tr-person s-' + p.status, 'aria-label': `${p.name}, ${label(WHO, p.status)}. Edit`, onclick: () => person(t, p) },
        [el('i', { 'aria-hidden': 'true', text: [...p.name][0].toUpperCase() }), el('span', {}, [el('b', { text: p.name }), el('small', { text: [label(WHO, p.status), p.note].filter(Boolean).join(' · ') })])]))), t.people.length ? null : soft('Add yourself and anyone coming along.')]),
      el('section', { class: 'card' }, [head('Getting there', () => ride(t), 'Add a ride'), ...(t.travel.length ? t.travel.slice().sort((a, b) => ((a.date + a.time) < (b.date + b.time) ? -1 : 1)).map(x => rideRow(t, x)) : [soft('Flights, trains, road trips. Both ways.')])]),
      el('section', { class: 'card' }, [head('Before I go', () => todo(t), 'Add a to-do'), ...(t.todos.length ? checks(t, 'todos', todo) : [soft('Book the stay, ask for time off, get the lashes done.')])]),
      el('section', { class: 'card' }, [head('Trip notes'), notesBox(t)]),
    ]);
  }
  const rideName = (x) => [x.from, x.to].filter(Boolean).join(' → ') || x.kind;
  const rideRow = (t, x) => el('button', { type: 'button', class: 'tr-row boxed', 'aria-label': `Edit ${x.kind} ${rideName(x)}`, onclick: () => ride(t, x) }, [el('span', { text: rideName(x) }),
    el('small', { text: [x.kind + (x.number ? ' ' + x.number : ''), x.date ? DW.shortDate(x.date) : '', x.time ? DW.fmtTime(x.time) + (x.arrive ? ' to ' + DW.fmtTime(x.arrive) : '') : '', x.who].filter(Boolean).join(' · ') }), x.conf ? el('small', { text: 'Confirmation ' + x.conf }) : null]);

  function staysTab(t) {
    const add = el('button', { type: 'button', class: 'pill-btn', text: '+ Place to stay', onclick: () => stay(t) });
    if (!t.stays.length) return el('div', { class: 'empty-state' }, [el('p', { text: 'Save every Airbnb and hotel you’re thinking about, then compare them side by side.' }), add]);
    const n = going(t), list = t.stays.slice().sort((a, b) => (b.picked ? 1 : 0) - (a.picked ? 1 : 0) || (b.rating || 0) - (a.rating || 0));
    return el('div', {}, [el('div', { class: 'goals-top' }, [el('p', { class: 'muted grow', style: 'margin:0', text: `${list.length} ${list.length === 1 ? 'choice' : 'choices'}. Tap “This is the one” when you’ve decided.` }), add]),
      el('div', { class: 'tr-stays' }, list.map(x => { const total = stayTotal(t, x), k = nights(t, x), ph = x.photos || [];
        return el('article', { class: 'card tr-stay' + (x.picked ? ' picked' : '') }, [
          el('div', { class: 'tr-strip' }, ph.length ? ph.map(p => el('button', { type: 'button', 'aria-label': 'See the photo of ' + x.name, onclick: () => look(ph, p) }, pic(p))) : el('div', { class: 'tr-nopic' }, icon('trip'))),
          x.picked ? el('span', { class: 'tr-flag', text: 'The one' }) : null,
          el('h2', { text: x.name }), el('p', { class: 'muted', text: [x.kind, x.sleeps ? `sleeps ${x.sleeps}` : '', x.rating ? '♥'.repeat(x.rating) : ''].filter(Boolean).join(' · ') }),
          el('p', { class: 'tr-price' }, x.price == null ? [el('small', { text: 'No price yet' })] : [el('b', { text: money(total == null ? x.price : total) }), el('small', { text: total == null ? ' a night' : [x.per === 'night' ? ` ${money(x.price)} × ${k} ${k === 1 ? 'night' : 'nights'}` : ' total', n > 1 ? `${money(total / n)} each for ${n}` : ''].filter(Boolean).join(' · ') })]),
          x.checkIn || x.checkOut ? el('p', { class: 'muted', text: [x.checkIn ? 'In ' + short(x.checkIn) : '', x.checkOut ? 'out ' + short(x.checkOut) : ''].filter(Boolean).join(', ') }) : null,
          x.pros ? el('p', { class: 'tr-pro', text: x.pros }) : null, x.cons ? el('p', { class: 'tr-con', text: x.cons }) : null, link(x.link),
          el('div', { class: 'opts tr-foot' }, [el('button', { type: 'button', class: 'pill-btn' + (x.picked ? ' ghost' : ''), text: x.picked ? 'Not this one' : 'This is the one', 'aria-label': `${x.picked ? 'Not this one' : 'This is the one'}: ${x.name}`, onclick: () => quick(t.id, z => { const i = z.stays.find(j => j.id === x.id); if (i) i.picked = !i.picked; }) }), el('button', { type: 'button', class: 'pill-btn ghost', text: 'Edit', 'aria-label': 'Edit ' + x.name, onclick: () => stay(t, x) })])]); }))]);
  }
  function look(ids, at) {
    const img = el('img', { alt: '', class: 'tr-big' }); let i = ids.indexOf(at);
    const step = (n) => { i = (i + n + ids.length) % ids.length; img.removeAttribute('src'); DW.vision.setPhoto(img, ids[i]); }; step(0);
    const d = DW.popup([img, el('div', { class: 'dialog-actions' }, [ids.length > 1 ? el('button', { type: 'button', class: 'pill-btn ghost', text: '‹ Back', onclick: () => step(-1) }) : null, ids.length > 1 ? el('button', { type: 'button', class: 'pill-btn ghost', text: 'Next ›', onclick: () => step(1) }) : null, el('span', { class: 'spacer' }), el('button', { type: 'button', class: 'pill-btn', text: 'Close', onclick: () => d.close() })])], 'tr-look');
  }

  function ideasTab(t) {
    const add = el('button', { type: 'button', class: 'pill-btn', text: '+ Idea', onclick: () => idea(t, null, { kind: s.kind || 'do' }) });
    if (!t.ideas.length) return el('div', { class: 'empty-state' }, [el('p', { text: 'Pin photos of everything you want to do, see, eat and shop for.' }), add]);
    const list = t.ideas.filter(x => !s.kind || x.kind === s.kind).sort((a, b) => (b.must ? 1 : 0) - (a.must ? 1 : 0));
    return el('div', {}, [el('div', { class: 'goals-top' }, [...IDEA.map(([k, n]) => el('button', { type: 'button', class: 'filter-pill', 'aria-pressed': String(s.kind === k), text: n, onclick: () => { s.kind = s.kind === k ? '' : k; refresh(); } })), el('span', { class: 'spacer' }), add]),
      list.length ? el('div', { class: 'tr-pins' }, list.map((x, i) => el('button', { type: 'button', class: 'tr-pin' + (x.done ? ' done' : ''), style: `--r:${[-1.6, 1.2, -.7, 1.8][i % 4]}deg`, 'aria-label': `Edit ${x.title}`, onclick: () => idea(t, x) }, [
        (x.photos || []).length ? pic(x.photos[0]) : el('span', { class: 'tr-nopic', text: label(IDEA, x.kind) }), x.photos && x.photos.length > 1 ? el('em', { text: `${x.photos.length} photos` }) : null,
        el('b', { text: (x.done ? '✓ ' : '') + x.title }), el('small', { text: [x.must ? '♥ Must do' : '', x.day ? DW.shortDate(x.day) : '', x.cost ? money(x.cost) : ''].filter(Boolean).join(' · ') || label(IDEA, x.kind) })]))) : el('p', { class: 'empty-state', text: 'Nothing here yet.' })]);
  }

  function dayPlan(t, d) {
    const out = [];
    t.travel.filter(x => x.date === d).forEach(x => out.push({ at: x.time || '', text: rideName(x), sub: x.kind + (x.number ? ' ' + x.number : ''), tap: () => ride(t, x) }));
    t.stays.filter(x => x.picked).forEach(x => { if ((x.checkIn || t.start) === d) out.push({ at: '~1', text: 'Check in: ' + x.name, tap: () => stay(t, x) }); if ((x.checkOut || last(t)) === d && nights(t, x)) out.push({ at: ' ', text: 'Check out: ' + x.name, tap: () => stay(t, x) }); });
    t.ideas.filter(x => x.day === d).forEach(x => out.push({ at: x.time || '~', text: x.title, sub: label(IDEA, x.kind), idea: x, tap: () => idea(t, x) }));
    return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  }
  function daysTab(t) {
    const days = daysOf(t);
    if (!days.length) return el('div', { class: 'empty-state' }, [el('p', { text: 'Add your dates and each day gets its own plan here.' }), el('button', { type: 'button', class: 'pill-btn', text: 'Add dates', onclick: () => editTrip(t) })]);
    const loose = t.ideas.filter(x => !days.includes(x.day));
    return el('div', { class: 'tr-days' }, [...days.map((d, i) => { const plan = dayPlan(t, d);
      return el('section', { class: 'card tr-day' + (d === todayId() ? ' now' : '') }, [el('div', { class: 'w-head' }, [el('h2', {}, [el('span', { class: 'script', text: `day ${i + 1}` }), ' ' + DW.shortDate(d)]), el('button', { type: 'button', class: 'text-btn', text: '+ Add', 'aria-label': `Add to day ${i + 1}`, onclick: () => idea(t, null, { day: d }) })]),
        ...(plan.length ? plan.map(p => el('div', { class: 'tr-check' + (p.idea && p.idea.done ? ' done' : '') }, [p.idea ? tick(p.idea.done, 'Did it: ' + p.text, () => quick(t.id, k => { const z = k.ideas.find(j => j.id === p.idea.id); if (z) z.done = !z.done; })) : el('span', { class: 'tr-dot' }),
          el('button', { type: 'button', class: 'tr-row', 'aria-label': 'Edit ' + p.text, onclick: p.tap }, [el('span', { text: p.text }), el('small', { text: [/^\d/.test(p.at) ? DW.fmtTime(p.at) : '', p.sub].filter(Boolean).join(' · ') })])])) : [soft('Wide open.')])]); }),
      loose.length ? el('section', { class: 'card' }, [el('h2', { text: 'Ideas without a day' }), soft('Tap one to give it a day.'), el('div', { class: 'opts', style: 'margin-top:10px' }, loose.map(x => el('button', { type: 'button', class: 'opt', text: x.title, onclick: () => idea(t, x) })))]) : null]);
  }

  function packTab(t) {
    const have = new Set(t.packing.map(x => x.text.toLowerCase())), done = t.packing.filter(x => x.done).length;
    const input = el('input', { type: 'text', placeholder: 'Add something to pack', 'aria-label': 'Add something to pack', maxlength: '120', enterkeyhint: 'done' });
    const edit = (tr, x) => item(tr, 'packing', 'item', [{ key: 'text', label: 'Item', required: true }], x);
    return el('section', { class: 'card tr-wide' }, [el('div', { class: 'w-head' }, [el('h2', { text: 'Packing list' }), t.packing.length ? el('span', { class: 'muted', text: `${done} of ${t.packing.length} packed` }) : null]),
      el('form', { class: 'tr-add', autocomplete: 'off', onsubmit: async (e) => { e.preventDefault(); const text = input.value.trim(); if (!text) return; await quick(t.id, k => { k.packing.push({ id: uid(), text, done: false }); }); const n = $('#view-vision .tr-add input'); if (n) n.focus(); } }, [input, el('button', { type: 'submit', class: 'pill-btn', text: 'Add' })]),
      el('div', { class: 'opts' }, Object.entries(PACK).map(([k, list]) => { const more = list.filter(x => !have.has(x.toLowerCase())); return more.length ? el('button', { type: 'button', class: 'opt', text: `+ ${k} list`, onclick: () => quick(t.id, z => { more.forEach(text => z.packing.push({ id: uid(), text, done: false })); }) }) : null; })),
      el('div', { class: 'tr-pack' }, checks(t, 'packing', edit))]);
  }

  function costRows(t) {
    return [...t.stays.filter(x => x.picked && x.price != null).map(x => ({ text: x.name, n: stayTotal(t, x), paid: x.paid, tap: () => stay(t, x) })),
      ...t.travel.filter(x => x.cost).map(x => ({ text: `${x.kind}: ${rideName(x)}`, n: x.cost, paid: x.paid, tap: () => ride(t, x) })),
      ...t.ideas.filter(x => x.cost && x.day).map(x => ({ text: x.title, n: x.cost, paid: x.paid, tap: () => idea(t, x) })),
      ...t.costs.map(x => ({ text: x.label, n: x.amount, paid: x.paid, tap: () => cost(t, x) }))];
  }
  function moneyTab(t) {
    const rows = costRows(t), sum = rows.reduce((a, r) => a + (r.n || 0), 0), paid = rows.filter(r => r.paid).reduce((a, r) => a + (r.n || 0), 0), n = going(t), left = (t.budget || 0) - sum;
    const tile = (big, text) => el('div', { class: 'stat-tile' }, [el('div', { class: 'stat-big', text: big }), el('div', { class: 'stat-label', text })]);
    return el('div', {}, [el('div', { class: 'stat-row' }, [tile(money(sum), 'planned'), tile(money(paid), 'paid'), n > 1 ? tile(money(sum / n), `each, split ${n} ways`) : null, t.budget ? tile(money(Math.abs(left)), left >= 0 ? 'left in my budget' : 'over my budget') : null]),
      t.budget ? el('div', { class: 'bk-bar', role: 'img', 'aria-label': `${money(sum)} of ${money(t.budget)} planned` }, el('span', { style: `width:${Math.min(100, sum / t.budget * 100)}%` })) : null,
      el('section', { class: 'card tr-wide' }, [head('Costs', () => cost(t), 'Add a cost'), ...(rows.length ? rows.map(r => el('button', { type: 'button', class: 'tr-row boxed cost', onclick: r.tap }, [el('span', { text: r.text }), el('b', { text: r.n == null ? 'Needs dates' : money(r.n) }), el('small', { text: r.paid ? '✓ Paid' : 'Not paid yet' })])) : [soft('Nothing yet.')]),
        soft('This adds up the stay you picked, your rides, ideas that have a day, and any extra costs.'), t.budget ? null : el('button', { type: 'button', class: 'text-btn', text: 'Set a budget', onclick: () => editTrip(t) })])]);
  }

  // Words only, and only what's safe to pass around: no prices, no confirmation numbers, no notes.
  function shareText(t) {
    const who = t.people.filter(p => p.status === 'going').map(p => p.name), out = [t.title, [t.place, dates(t)].filter(Boolean).join(' · ')];
    if (who.length) out.push('Going: ' + who.join(', '));
    t.stays.filter(x => x.picked).forEach(x => out.push('Staying at: ' + x.name + (DW.safeLink(x.link) ? '\n' + DW.safeLink(x.link) : '')));
    daysOf(t).forEach((d, i) => { const p = dayPlan(t, d); if (p.length) out.push(`\nDay ${i + 1}, ${DW.shortDate(d)}\n` + p.map(x => '• ' + (/^\d/.test(x.at) ? DW.fmtTime(x.at) + ' ' : '') + x.text).join('\n')); });
    return out.join('\n');
  }
  function share(t) {
    const box = el('textarea', { rows: '12', 'aria-label': 'Trip plan to share' }), msg = el('span', { class: 'muted', 'aria-live': 'polite' }); box.value = shareText(t);
    const d = DW.popup([el('h2', { text: 'Share the plan' }), soft('Change anything you like first. Prices, confirmation numbers and your notes are left out.'), el('label', { class: 'field' }, box),
      el('div', { class: 'dialog-actions wrap' }, [navigator.share ? el('button', { type: 'button', class: 'pill-btn', text: 'Share', onclick: async () => { try { await navigator.share({ text: box.value }); } catch (e) { if (e.name !== 'AbortError') msg.textContent = 'Couldn’t share: ' + errText(e); } } }) : null,
        el('button', { type: 'button', class: 'pill-btn ghost', text: 'Copy', onclick: async () => { try { await navigator.clipboard.writeText(box.value); msg.textContent = '✓ Copied'; } catch (_) { box.select(); msg.textContent = 'Press and hold the words to copy them.'; } } }), msg, el('span', { class: 'spacer' }), el('button', { type: 'button', class: 'pill-btn ghost', text: 'Close', onclick: () => d.close() })])]);
  }

  async function tripPage(t) {
    const ev = t.eventId ? await DB.get('events', t.eventId) : null, same = ev && ev.date === t.start && (ev.endDate || ev.date) === last(t) && ev.title === t.title;
    const real = t.realityId ? await DB.get('realities', t.realityId) : null, over = t.start && last(t) < todayId();
    const btn = (text, onclick, cls = ' ghost') => el('button', { type: 'button', class: 'pill-btn' + cls, text, onclick });
    return [
      el('header', { class: 'tr-hero' + (t.photoId ? '' : ' plain') }, [t.photoId ? pic(t.photoId) : null, el('div', { class: 'tr-hero-text' }, [el('span', { class: 'script', text: countdown(t) }), el('h2', { text: t.title }), el('p', { text: [t.place, dates(t)].filter(Boolean).join(' · ') })])]),
      el('div', { class: 'opts tr-tools' }, [btn('Edit trip', () => editTrip(t)), t.start ? (same ? el('span', { class: 'muted', style: 'align-self:center', text: '✓ On my calendar' }) : btn(ev ? 'Update my calendar' : 'Put it on my calendar', () => toCalendar(t, ev))) : null, btn('Share the plan', () => share(t)),
        over ? (real ? el('span', { class: 'muted', style: 'align-self:center', text: '✓ In Vision vs. Reality' }) : btn('Make a Vision vs. Reality spread', async () => {
          await attempt(async () => { const year = Number(t.start.slice(0, 4)), r = await DW.visionReal.start({ year, title: t.title, photos: [t.photoId, ...t.ideas.flatMap(x => (x.photos || []).slice(0, 1))].filter(Boolean).slice(0, 4) }); await change(t.id, x => { x.realityId = r.id; }); }); refresh(); })) : null,
        el('span', { class: 'spacer' }), btn('Delete', () => removeTrip(t), ' ghost danger')]),
      el('div', { class: 'tr-tabs', role: 'group', 'aria-label': 'Trip pages' }, TABS.map(([k, n]) => el('button', { type: 'button', class: 'filter-pill', 'aria-pressed': String(s.tab === k), text: n, onclick: () => { s.tab = k; refresh(); } }))),
      { plan: planTab, stays: staysTab, ideas: ideasTab, days: daysTab, packing: packTab, money: moneyTab }[s.tab](t),
    ];
  }

  // ---------- bucket list ----------
  async function editBucket(b = null, seed = {}, after) {
    const id = b ? b.photoId : seed.photoId, before = await blobOf(id);
    DW.form({ title: b ? 'Bucket list' : 'Add to my bucket list', value: { kind: 'Travel', ...seed, ...(b || {}), photo: before },
      fields: [{ key: 'title', label: 'Before I die, I want to…', required: true, placeholder: 'e.g. See the northern lights' }, { key: 'kind', label: 'Kind', type: 'pick', options: BUCKET }, { key: 'photo', label: 'Photo', type: 'photo' }, { key: 'note', label: 'Why, or how it went', type: 'textarea', rows: 3 }, b && b.done ? { key: 'doneAt', label: 'Did it on', type: 'date' } : null],
      save: async ({ photo, ...v }) => {
        const photoId = await keepPhoto(photo, before, id);
        if (b) { await change(b.id, x => { Object.assign(x, v, { photoId }); }, 'bucket'); if (photoId !== id) await DW.vision.dropUnused([id]); }
        else await DB.put('bucket', { id: uid(), schema: 1, ...v, photoId, done: false, doneAt: '', tripId: null, winId: null, createdAt: new Date().toISOString() });
        if (after) after(); else await refresh();
      },
      removeAsk: ['Take this off your bucket list?', b ? `“${b.title}” will be gone for good.` + (b.winId ? ' The win you saved from it stays in My wins.' : '') : ''],
      remove: b ? async () => { await queue; await DB.remove('bucket', b.id); await DW.vision.dropUnused([b.photoId]); await refresh(); } : null });
  }
  function didIt(b) {
    DW.form({ title: 'You did it!', saveText: 'Check it off', value: { doneAt: todayId(), note: b.note }, fields: [{ key: 'doneAt', label: 'When', type: 'date' }, { key: 'note', label: 'How it went', type: 'textarea' }, b.winId ? null : { key: 'win', label: 'Add it to My wins', type: 'check' }],
      save: async ({ win, ...v }) => {
        const image = await blobOf(b.photoId);
        await change(b.id, async x => { Object.assign(x, v, { done: true }); if (win) { x.winId = uid(); await DB.put('wins', { id: x.winId, schema: 1, title: x.title, date: v.doneAt, category: 'personal', note: v.note || '', image, trackerId: null, createdAt: new Date().toISOString() }); } }, 'bucket');
        if (win) { await DW.wins.reload(); await DW.calendar.load(); }
        await refresh();
      } });
  }

  // ---------- the page ----------
  const tripCard = (t) => el('button', { type: 'button', class: 'tr-card' + (t.photoId ? '' : ' plain'), 'aria-label': `Open ${t.title}`, onclick: () => { s.open = t.id; s.tab = 'plan'; s.kind = ''; Promise.resolve(refresh()).then(() => { $('#view-vision').scrollTop = 0; }); } },
    [t.photoId ? pic(t.photoId) : null, el('span', { class: 'tr-hero-text' }, [el('span', { class: 'script', text: countdown(t) }), el('b', { text: t.title }), el('small', { text: [t.place, dates(t)].filter(Boolean).join(' · ') })])]);

  async function build(seg) {
    flush(); await queue;
    if (s.open) {
      const t = await DB.get('trips', s.open);
      if (t) return [el('div', { class: 'goals-top' }, [el('button', { type: 'button', class: 'pill-btn ghost', text: '‹ All trips', onclick: () => { s.open = null; refresh(); } }), el('span', { class: 'spacer' }), seg]), ...(await tripPage(full(t)))];
      s.open = null;
    }
    const [trips, bucket] = [(await DB.all('trips')).map(full), await DB.all('bucket')], today = todayId();
    const past = trips.filter(t => t.start && last(t) < today).sort((a, b) => (a.start < b.start ? 1 : -1)), soon = trips.filter(t => t.start && last(t) >= today).sort((a, b) => (a.start < b.start ? -1 : 1)), dream = trips.filter(t => !t.start);
    const group = (title, list) => (list.length ? el('section', { class: 'tr-group' }, [title ? el('h3', { text: title }) : null, el('div', { class: 'tr-cards' }, list.map(tripCard))]) : null);
    const did = bucket.filter(b => b.done).length, tripIds = new Set(trips.map(t => t.id));
    const list = bucket.filter(b => (s.bucket === 'done' ? b.done : !b.done)).sort((a, b) => ((a.createdAt || '') < (b.createdAt || '') ? 1 : -1));
    return [el('div', { class: 'goals-top' }, seg),
      el('div', { class: 'w-head tr-title' }, [el('h2', { text: 'My trips' }), el('button', { type: 'button', class: 'pill-btn', text: '+ Trip', onclick: () => create() })]),
      trips.length ? null : el('div', { class: 'empty-state card tr-wide' }, [el('p', { text: 'Where to first? Start a trip with just a name. You can add dates, people and places to stay as you figure them out.' })]),
      group(past.length || dream.length ? 'Coming up' : '', soon), group('Dreaming about', dream), group('Been there', past),
      el('div', { class: 'w-head tr-title' }, [el('h2', { text: 'My bucket list' }), el('button', { type: 'button', class: 'pill-btn', text: '+ Bucket list', onclick: () => editBucket() })]),
      bucket.length ? el('div', { class: 'goals-top' }, [['todo', `Still to do (${bucket.length - did})`], ['done', `Did it (${did})`]].map(([k, n]) => el('button', { type: 'button', class: 'filter-pill', 'aria-pressed': String(s.bucket === k), text: n, onclick: () => { s.bucket = k; refresh(); } }))) : null,
      list.length ? el('div', { class: 'tr-bucket' }, list.map(b => el('article', { class: 'card tr-wish' }, [el('button', { type: 'button', class: 'tr-wish-main', 'aria-label': 'Edit ' + b.title, onclick: () => editBucket(b) }, [b.photoId ? pic(b.photoId) : el('span', { class: 'tr-nopic', text: b.kind || '' }), el('b', { text: b.title }), el('small', { text: b.done ? 'Did it ' + (isDayId(b.doneAt) ? short(b.doneAt, true) : '') : b.kind || '' })]),
        el('div', { class: 'opts' }, [b.done ? el('button', { type: 'button', class: 'opt', text: 'Not done yet', 'aria-label': `Not done yet: ${b.title}`, onclick: async () => { await attempt(() => change(b.id, x => { x.done = false; x.doneAt = ''; }, 'bucket')); refresh(); } }) : el('button', { type: 'button', class: 'opt', text: 'I did it!', 'aria-label': `I did it: ${b.title}`, onclick: () => didIt(b) }),
          tripIds.has(b.tripId) ? el('button', { type: 'button', class: 'opt', text: 'Open trip', 'aria-label': `Open the trip for ${b.title}`, onclick: () => { s.open = b.tripId; s.tab = 'plan'; refresh(); } }) : b.done ? null : el('button', { type: 'button', class: 'opt', text: 'Plan it', 'aria-label': `Plan a trip for ${b.title}`, onclick: () => create({ title: b.title, photoId: b.photoId, notes: b.note || '', bucketId: b.id }) })])])))
        : el('div', { class: 'empty-state card tr-wide' }, [el('p', { text: bucket.length ? (s.bucket === 'done' ? 'The things you’ve done will collect here.' : 'You’ve done everything on your list. Time to dream up more.') : 'The big, the small and the someday. What’s one thing you want to do in your life?' })])];
  }
  const goTo = () => { DW.vision.state.mode = 'trips'; s.open = null; DW.app.setTab('vision'); };
  const where = () => (s.open ? `trip|${s.open}|${s.tab}` : 'trips');
  return { where, build, create, addBucket: editBucket, goTo, photosOf };
})();
