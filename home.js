/* Daywell Home ("Today"): the dashboard. Every widget shows your real saved data and opens the
 * section it came from. Nothing here keeps its own copy, except mood entries and check-ins,
 * which start here:
 *   moods    { id, date, time, level: 1-5, mood, emotions, reasons, note }   (many per day)
 *   checkins { id: "YYYY-MM-DD", energy, sleep, dayType, need }              (one per day)
 *   photos   { id: "banner-0".."banner-5", image: Blob }                    (your banner photos) */
DW.home = (() => {
  const { $, el, icon, ring, uid, errText, addDays, todayId, dateOf, shortDate, relDay } = DW;

  const MOODS = [[1, 'Rough'], [2, 'Low'], [3, 'Okay'], [4, 'Good'], [5, 'Wonderful']];
  const AFFIRMATIONS = [
    'I am becoming the woman I envision.', 'I can go slowly and still arrive.', 'My peace is worth protecting.',
    'I am allowed to want a beautiful life.', 'What I tend to, grows.', 'I keep the promises I make to myself.',
    'Rest is part of the plan.', 'I have done hard things before.', 'My voice belongs in the room.',
    'I choose what gets my energy today.', 'Small and steady is still moving.', 'I am proud of who I am right now.',
    'Good things can be simple.', 'I trust myself to figure it out.',
  ];
  // id: [title, size when first shown, shown by default]     s = small, m = half, l = full width
  const DEFS = {
    week: ['This week', 'l', true], checkin: ['How are you feeling?', 'l', true],
    priorities: ['My top three', 'm', true], habits: ['Daily habits', 'm', true],
    water: ['Hydration', 's', true], affirmation: ['Daily affirmation', 's', true], upcoming: ['Coming up', 's', true],
    journal: ['From my journal', 'm', true], goals: ['Goals in progress', 'm', true],
    progress: ['Progress', 'm', true], wins: ['Recent wins', 'm', true],
    meals: ['Meals today', 'm', true], fitness: ['Moving this week', 'm', true], groceries: ['Grocery list', 's', false], reading: ['Reading now', 'm', true],
    dump: ['Brain dump', 's', false], tasks: ["Today's tasks", 's', false],
  };
  const SIZES = { s: 'Small', m: 'Half', l: 'Full' };

  const h = { layout: [], profile: { name: 'beautiful', affirmations: [] }, banner: true, editing: false, tile: 0, pool: DW.urlPool(), token: 0 };

  async function load() {
    const [home, profile] = await Promise.all([DB.get('settings', 'home'), DB.get('settings', 'profile')]);
    const saved = home && Array.isArray(home.widgets) ? home.widgets.filter(w => w && DEFS[w.id]) : [];
    h.layout = saved.map(w => ({ id: w.id, size: SIZES[w.size] ? w.size : DEFS[w.id][1], hidden: !!w.hidden }));
    for (const id in DEFS) if (!h.layout.some(w => w.id === id)) h.layout.push({ id, size: DEFS[id][1], hidden: !DEFS[id][2] });
    h.banner = !(home && home.banner === false);
    h.profile = {
      name: profile && typeof profile.name === 'string' ? profile.name : 'beautiful',
      affirmations: profile && Array.isArray(profile.affirmations) ? profile.affirmations.filter(a => typeof a === 'string' && a.trim()) : [],
    };
  }
  const saveLayout = () => DB.put('settings', { key: 'home', schema: 1, widgets: h.layout, banner: h.banner });
  async function saveProfile(patch) {
    h.profile = { ...h.profile, ...patch };
    await DB.put('settings', { key: 'profile', schema: 1, ...h.profile });
  }

  // Run a save, then redraw. Problems are shown, never hidden.
  async function act(fn) {
    try { await fn(); } catch (err) { alert('Not saved: ' + errText(err)); }
    if (DW.app.tab() === 'home') await render();
  }

  // ---------- drawing ----------
  async function gather() {
    const today = todayId();
    const [day, checkin, moods, routines, pins, boards, wins, trackers, photos, notes, meals, recipes, workouts, groceries, books] = await Promise.all([
      DW.app.getDay(today), DB.get('checkins', today), DB.all('moods'), DW.routines.forDay(today), DB.all('pins'), DB.all('boards'),
      DB.all('wins'), DW.wins.summaries(), DB.all('photos'), DB.all('notes'),
      DW.meals.forDates(today, today), DB.all('recipes'), DB.all('workouts'), DB.all('groceries'), DB.all('books')]);
    return { today, day, checkin: checkin || { id: today }, moods: moods.filter(m => m.date === today).sort((a, b) => (a.time < b.time ? -1 : 1)),
      routines, pins, boards, wins, trackers, photos: new Map(photos.map(p => [p.id, p.image])), notes, meals, recipes, workouts, groceries, books };
  }

  async function render() {
    const token = ++h.token;
    let d;
    try { d = await gather(); } catch (err) {
      $('#view-home').replaceChildren(el('p', { class: 'error-text', text: '⚠︎ Couldn’t load your day: ' + errText(err) }));
      return;
    }
    if (token !== h.token) return;
    h.pool.clear();
    const shown = h.layout.filter(w => !w.hidden);
    $('#view-home').replaceChildren(...[
      h.banner ? banner(d) : null,
      hello(d),
      el('div', { class: 'widgets' }, shown.map(w => widget(w, d))),
      h.editing ? addPanel() : null,
    ].filter(Boolean));
  }

  function banner(d) {
    return el('div', { class: 'banner' }, DW.bannerArt.map(([name, art], i) => {
      const photo = d.photos.get('banner-' + i);
      const b = el('button', { type: 'button', class: 'tile', 'aria-label': (photo instanceof Blob ? 'Your photo' : name) + '. Tap to change.', onclick: () => {
        h.tile = i;
        $('#tileMsg').textContent = '';
        $('#tileReset').hidden = !(photo instanceof Blob);
        $('#tileDialog').showModal();
      } });
      if (photo instanceof Blob) b.append(el('img', { src: h.pool.url(photo), alt: '' }));
      else b.innerHTML = `<svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${art}</svg>`;
      return b;
    }));
  }

  function hello(d) {
    const now = new Date(), hr = now.getHours();
    const part = hr < 5 ? 'evening' : hr < 12 ? 'morning' : hr < 17 ? 'afternoon' : 'evening';
    const y = now.getFullYear();
    const dayNo = Math.round((Date.UTC(y, now.getMonth(), now.getDate()) - Date.UTC(y, 0, 1)) / 86400000) + 1;
    const total = new Date(y, 1, 29).getMonth() === 1 ? 366 : 365;
    const dial = el('div', { class: 'year-dial', role: 'img', 'aria-label': `Day ${dayNo} of ${total}` });
    const ticks = Array.from({ length: 60 }, (_, i) =>
      `<line x1="60" y1="4" x2="60" y2="13" transform="rotate(${i * 6} 60 60)" class="${i < Math.ceil((dayNo / total) * 60) ? 'on' : ''}"/>`).join('');
    dial.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true">${ticks}</svg><span>Day</span><b>${dayNo}</b><span>of ${total}</span>`;
    const name = h.profile.name.trim();
    return el('header', { class: 'hello' }, [
      el('div', {}, [
        el('h1', {}, ['Good ', el('em', { text: part + (name ? ',' : '.') }), name ? ` ${name}` : null]),
        el('p', { text: now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) }),
        el('div', { class: 'hello-actions' }, [
          el('button', { type: 'button', class: 'pill-btn', onclick: () => DW.app.openDay(d.today, DW.app.lastJournalTab()) }, [icon('pen'), 'Write today’s page']),
          el('button', { type: 'button', class: 'pill-btn ghost', text: h.editing ? 'Done' : 'Customize', onclick: () => { h.editing = !h.editing; render(); } }),
        ]),
      ]),
      dial,
    ]);
  }

  const open = (label, fn) => el('button', { type: 'button', class: 'w-open', text: label, onclick: fn });
  const go = (tab, label = 'Open') => open(label, () => DW.app.setTab(tab));
  const note = (text) => el('p', { class: 'muted small', text });

  function widget(w, d) {
    const [body, link] = DRAW[w.id](d);
    return el('section', { class: `widget ${w.size} w-${w.id === 'affirmation' ? 'affirm' : w.id}` }, [
      w.id === 'affirmation' ? null : el('div', { class: 'w-head' }, [el('h2', { text: DEFS[w.id][0] }), link]),
      ...[].concat(body),
      h.editing ? editBar(w) : null,
    ]);
  }

  function editBar(w) {
    const name = DEFS[w.id][0];
    const move = (dir) => act(async () => {
      const shown = h.layout.filter(x => !x.hidden);
      const other = shown[shown.indexOf(w) + dir];
      if (!other) return;
      const a = h.layout.indexOf(w), b = h.layout.indexOf(other);
      [h.layout[a], h.layout[b]] = [h.layout[b], h.layout[a]];
      await saveLayout();
    });
    return el('div', { class: 'edit-bar' }, [
      el('button', { type: 'button', text: '←', 'aria-label': `Move ${name} earlier`, onclick: () => move(-1) }),
      el('button', { type: 'button', text: '→', 'aria-label': `Move ${name} later`, onclick: () => move(1) }),
      el('button', { type: 'button', text: `Size: ${SIZES[w.size]}`, onclick: () => act(() => { w.size = { s: 'm', m: 'l', l: 's' }[w.size]; return saveLayout(); }) }),
      el('button', { type: 'button', text: 'Hide', 'aria-label': 'Hide ' + name, onclick: () => act(() => { w.hidden = true; return saveLayout(); }) }),
    ]);
  }

  function addPanel() {
    const hidden = h.layout.filter(w => w.hidden);
    return el('section', { class: 'card add-widgets' }, [
      el('h2', { text: 'Add to your home page' }),
      el('div', { class: 'opts' }, [
        ...hidden.map(w => el('button', { type: 'button', class: 'opt', text: '+ ' + DEFS[w.id][0], onclick: () => act(() => { w.hidden = false; return saveLayout(); }) })),
        el('button', { type: 'button', class: 'opt', text: h.banner ? 'Hide photo banner' : '+ Photo banner', onclick: () => act(() => { h.banner = !h.banner; return saveLayout(); }) }),
      ]),
    ]);
  }

  // Each returns [content, link button].
  const DRAW = {
    week(d) {
      const start = addDays(d.today, -dateOf(d.today).getDay());
      return [el('div', { class: 'weekstrip' }, Array.from({ length: 7 }, (_, i) => {
        const id = addDays(start, i);
        const items = DW.calendar.entries(id, id);
        const tasks = DW.app.tasksFor(id).filter(t => !t.done);
        const count = items.length + tasks.length;
        return el('button', { type: 'button', class: id === d.today ? 'now' : '', 'aria-label': `${DW.longDate(id)}, ${count} planned`, onclick: () => { DW.calendar.focus(id); DW.app.setTab('calendar'); } }, [
          dateOf(id).toLocaleDateString(undefined, { weekday: 'short' }),
          el('b', { text: String(dateOf(id).getDate()) }),
          el('i', {}, items.map(e => DW.calendar.kindOf(e.ev.kind).color).concat(tasks.map(() => 'var(--accent)')).slice(0, 4).map(c => el('span', { style: `--c:${c}` }))),
        ]);
      })), go('calendar', 'Calendar')];
    },

    checkin(d) {
      const set = (patch) => act(async () => {
        const cur = (await DB.get('checkins', d.today)) || { id: d.today, schema: 1 };
        for (const k in patch) if (cur[k] === patch[k]) patch[k] = ''; // tap again to clear
        await DB.put('checkins', { ...cur, ...patch, updatedAt: new Date().toISOString() });
      });
      const group = (title, key, options) => el('div', {}, [el('h3', { text: title }), el('div', { class: 'opts' }, options.map(([v, label]) =>
        el('button', { type: 'button', class: 'opt', 'aria-pressed': String(d.checkin[key] === v), text: label, onclick: () => set({ [key]: v }) })))]);
      const now = new Date();
      const need = el('input', { type: 'text', maxlength: '140', placeholder: 'What do I need today?', 'aria-label': 'What do I need today?', value: d.checkin.need || '' });
      need.addEventListener('change', () => act(async () => {
        const cur = (await DB.get('checkins', d.today)) || { id: d.today, schema: 1 };
        await DB.put('checkins', { ...cur, need: need.value.trim(), updatedAt: new Date().toISOString() });
      }));
      return [[
        el('div', { class: 'check-groups' }, [
          el('div', {}, [el('h3', { text: 'Mood right now' }), el('div', { class: 'opts' }, MOODS.map(([lv, label]) =>
            el('button', { type: 'button', class: 'opt face', title: label, 'aria-label': 'Log mood: ' + label, onclick: () => act(() => DB.put('moods', {
              id: uid(), schema: 1, date: d.today, time: `${DW.pad2(now.getHours())}:${DW.pad2(now.getMinutes())}`, level: lv, mood: '', emotions: [], reasons: [], note: '', createdAt: new Date().toISOString() })) },
            icon('mood' + lv))))]),
          group('Energy', 'energy', [['low', 'Low'], ['okay', 'Okay'], ['great', 'Great']]),
          group('Sleep', 'sleep', [['poor', 'Restless'], ['okay', 'Okay'], ['well', 'Slept well']]),
          group('Today is a', 'dayType', [['work', 'Workday'], ['travel', 'Travel day'], ['rest', 'Rest day'], ['productive', 'Productive day']]),
        ]),
        d.moods.length ? el('div', { class: 'opts' }, d.moods.map(m => el('button', { type: 'button', class: 'opt', title: 'Tap to remove',
          'aria-label': `${(MOODS[m.level - 1] || ['', 'Mood'])[1]} at ${DW.fmtTime(m.time)}. Tap to remove.`, text: `${DW.fmtTime(m.time)}  ${(MOODS[m.level - 1] || ['', 'Mood'])[1]}  ✕`,
          onclick: () => { if (confirm('Remove this mood entry?')) act(() => DB.remove('moods', m.id)); } }))) : null,
        el('div', { class: 'w-form' }, need),
      ], null];
    },

    priorities(d) {
      const top = d.day.tasks.filter(t => t.top);
      const input = el('input', { type: 'text', placeholder: top.length ? 'Add another' : 'What matters most today?', 'aria-label': 'New priority', enterkeyhint: 'done' });
      const form = top.length < 3 ? el('form', { class: 'w-form', onsubmit: (e) => {
        e.preventDefault();
        const title = input.value.trim();
        if (title) act(() => DW.app.updateDay(d.today, day => { day.tasks.push({ id: uid(), title, done: false, top: true }); }));
      } }, [input, el('button', { class: 'pill-btn', text: 'Add' })]) : null;
      return [[...top.map(t => taskRow(d.today, t)), form], go('tasks', 'All tasks')];
    },
    tasks(d) {
      const list = d.day.tasks;
      return [list.length ? list.slice(0, 6).map(t => taskRow(d.today, t)) : note('No tasks for today yet.'), go('tasks')];
    },

    habits(d) {
      const list = d.routines.filter(r => r.rt.freq === 'daily' || r.rt.kind === 'check');
      if (!list.length) return [[note('Pick the small things you want to come back to each day.')], go('routines', 'Add habits')];
      const daily = list.filter(r => r.rt.freq === 'daily');
      const done = daily.filter(r => r.done).length;
      return [[
        daily.length ? el('div', { class: 'w-row' }, [ring(done / daily.length, `${done}/${daily.length}`, `${done} of ${daily.length} daily habits done`), el('span', { class: 'grow muted', text: done === daily.length ? 'All done for today. Lovely.' : 'done today' })]) : null,
        ...list.slice(0, 8).map(({ rt, day, done: ok }) => {
          const on = rt.kind === 'check' ? day > 0 : ok;
          return el('div', { class: 'w-row' }, [
            el('span', { text: rt.emoji }), el('span', { class: 'grow', text: rt.name }),
            rt.kind === 'check'
              ? el('button', { type: 'button', class: 'task-check', 'aria-pressed': String(on), 'aria-label': `${rt.name}: ${on ? 'done' : 'not done'}`, onclick: () => act(() => DW.routines.log(rt.id, d.today, on ? -day : 1)) })
              : el('button', { type: 'button', class: 'opt', 'aria-pressed': String(on), 'aria-label': `Add ${rt.step} ${rt.unit} to ${rt.name}`, text: `${day} / ${rt.target} ${rt.unit}  +`, onclick: () => act(() => DW.routines.log(rt.id, d.today, rt.step)) }),
          ]);
        }),
      ], go('routines')];
    },

    water(d) {
      const w = d.routines.find(r => r.rt.kind === 'amount' && r.rt.freq === 'daily' && /water|hydrat/i.test(r.rt.name));
      if (!w) return [[note('Set a daily water goal and watch the glass fill.'),
        el('button', { type: 'button', class: 'pill-btn ghost', text: 'Start with 64 oz', onclick: () => act(() => DW.routines.create({ emoji: '💧', name: 'Water', kind: 'amount', freq: 'daily', target: 64, unit: 'oz', step: 8 })) })], go('routines')];
      const { rt, day } = w;
      const glass = el('div', { class: 'glass', 'aria-hidden': 'true' }, el('span', { style: `height:${Math.min(100, (day / rt.target) * 100)}%` }));
      return [el('div', { class: 'water' }, [glass, el('div', {}, [
        el('div', { class: 'big-num', text: String(day) }), el('p', { class: 'muted', text: `of ${rt.target} ${rt.unit}` }),
        el('div', { class: 'opts', style: 'margin-top:10px' }, [
          el('button', { type: 'button', class: 'opt', text: `+${rt.step}`, 'aria-label': `Add ${rt.step} ${rt.unit} of water`, onclick: () => act(() => DW.routines.log(rt.id, d.today, rt.step)) }),
          day ? el('button', { type: 'button', class: 'opt', text: '−', 'aria-label': `Take away ${rt.step} ${rt.unit}`, onclick: () => act(() => DW.routines.log(rt.id, d.today, -rt.step)) }) : null,
        ]),
      ])]), go('routines', 'Edit')];
    },

    affirmation(d) {
      const list = h.profile.affirmations.length ? h.profile.affirmations : AFFIRMATIONS;
      const n = Math.round(Date.UTC(...d.today.split('-').map((x, i) => x - (i === 1 ? 1 : 0))) / 86400000);
      return [[el('span', { class: 'script', text: 'for today' }), el('blockquote', { text: list[n % list.length] })], null];
    },

    upcoming(d) {
      const items = DW.calendar.entries(d.today, addDays(d.today, 30)).slice(0, 5);
      return [items.length ? items.map(e => el('button', { type: 'button', class: 'w-row', onclick: () => { DW.calendar.focus(e.date); DW.app.setTab('calendar'); } }, [
        el('span', { class: 'dotc', style: `--c:${DW.calendar.kindOf(e.ev.kind).color}` }),
        el('span', { class: 'grow' }, [DW.calendar.titleOf(e.ev), el('br'), el('small', { text: relDay(e.date) + (e.ev.time ? ', ' + DW.fmtTime(e.ev.time) : '') })]),
      ])) : note('Nothing in the next 30 days.'), go('calendar')];
    },

    journal() {
      const pages = DW.app.recentPages(4);
      return [pages.length ? pages.map(p => el('button', { type: 'button', class: 'w-row', onclick: () => DW.app.openDay(p.id, p.content ? 'write' : 'ink') },
        el('span', { class: 'grow' }, [el('strong', { text: relDay(p.id) }), el('br'), el('small', { text: p.preview || 'Handwritten page' })])))
        : note('Your pages will show up here once you start writing.'), go('journals', 'Read back')];
    },

    goals(d) {
      const y = new Date().getFullYear();
      const years = new Map(d.boards.map(b => [b.id, Number(b.year)]));
      const list = d.pins.filter(p => p.status === 'progress' && years.get(p.boardId) >= y).slice(0, 4);
      return [list.length ? list.map(p => el('button', { type: 'button', class: 'w-row', onclick: () => DW.app.setTab('goals') }, [
        p.image instanceof Blob ? el('img', { src: h.pool.url(p.image), alt: '' }) : icon('goals'),
        el('span', { class: 'grow', text: p.title || p.note || 'A goal' }),
      ])) : note('Goals you mark “In progress” appear here.'), go('goals')];
    },

    progress(d) {
      const list = d.trackers.slice(0, 4);
      return [list.length ? list.map(t => el('button', { type: 'button', class: 'w-row', onclick: () => DW.app.setTab('wins') }, [
        t.percent == null ? icon('wins') : ring(t.percent / 100, Math.round(t.percent) + '%', `${t.name}: ${Math.round(t.percent)}% of the way`),
        el('span', { class: 'grow' }, [`${t.emoji} ${t.name}`, el('br'), el('small', { text: t.now })]),
      ])) : note('Track a number over time, like savings, a lift or followers.'), go('wins')];
    },

    wins(d) {
      const list = d.wins.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 4);
      return [list.length ? list.map(w => el('button', { type: 'button', class: 'w-row', onclick: () => DW.app.setTab('wins') }, [
        w.image instanceof Blob ? el('img', { src: h.pool.url(w.image), alt: '' }) : icon('star'),
        el('span', { class: 'grow' }, [w.title || 'A win', el('br'), el('small', { text: shortDate(w.date) })]),
      ])) : note('Big or small, every win counts.'),
      open('Add a win', () => DW.quick.run('win'))];
    },

    meals(d) {
      const order = DW.meals.SLOTS.map(x => x[0]);
      const list = d.meals.slice().sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
      return [list.length ? list.slice(0, 6).map(m => DW.meals.row(m, d.recipes, render)) : note('Nothing planned or logged today.'), list.length ? go('meals') : go('meals', 'Add a meal')];
    },
    fitness(d) {
      const week = DW.weekOf(d.today);
      const mine = d.workouts.filter(w => w.date >= week[0] && w.date <= week[6]).sort((a, b) => (a.date < b.date ? -1 : 1));
      const did = mine.filter(w => w.done), min = did.reduce((n, w) => n + (w.minutes || 0), 0);
      return [mine.length ? [
        el('p', { class: 'muted', text: `${did.length} done` + (min ? `, ${min} minutes` : '') }),
        ...mine.slice(-4).map(w => el('div', { class: 'w-row' }, [
          el('button', { type: 'button', class: 'task-check', 'aria-pressed': String(!!w.done), 'aria-label': `${DW.fitness.name(w)}: ${w.done ? 'done' : 'planned'}`, onclick: () => act(() => DW.fitness.setDone(w.id, !w.done)) }),
          el('span', { class: 'grow' }, [DW.fitness.name(w), el('small', { text: [relDay(w.date), DW.fitness.facts(w)].filter(Boolean).join(' · ') })])])),
      ] : note('Nothing yet this week. Planned workouts show up here too.'), go('fitness')];
    },
    reading(d) {
      const list = d.books.filter(b => b.status === 'reading').slice(0, 3);
      return [list.length ? list.map(b => DW.books.homeRow(b, h.pool, render)) : note('The book you’re reading will show up here.'), go('books', list.length ? 'Open' : 'My shelves')];
    },
    groceries(d) {
      const need = d.groceries.filter(g => !g.done);
      return [need.length ? need.slice(0, 6).map(g => DW.groceries.row(g, render)).concat(need.length > 6 ? note(`and ${need.length - 6} more`) : []) : note('Your list is empty.'), go('groceries')];
    },

    dump(d) {
      const list = d.notes.filter(n => !n.archived).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 3);
      return [list.length ? list.map(n => el('p', { text: (n.text || 'A photo').slice(0, 90) })) : note('Nothing saved yet.'), go('dump')];
    },
  };

  function taskRow(date, t) {
    return el('div', { class: 'w-row' + (t.done ? ' done' : '') }, [
      el('button', { type: 'button', class: 'task-check', 'aria-pressed': String(t.done), 'aria-label': `${t.title}: ${t.done ? 'done' : 'not done'}`,
        onclick: () => act(() => DW.app.updateDay(date, day => { const x = day.tasks.find(y => y.id === t.id); if (x) x.done = !t.done; })) }),
      el('span', { class: 'grow', text: t.title || 'Untitled' }),
    ]);
  }

  function init() {
    $('#tilePhoto').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      $('#tileMsg').textContent = 'Adding photo…';
      try {
        await DB.put('photos', { id: 'banner-' + h.tile, schema: 1, image: await DW.shrinkImage(file, 900) });
        $('#tileDialog').close();
        render();
      } catch (err) { $('#tileMsg').textContent = '⚠︎ ' + errText(err); }
    });
    $('#tileReset').addEventListener('click', () => { $('#tileDialog').close(); act(() => DB.remove('photos', 'banner-' + h.tile)); });
  }

  return { init, load, render, saveProfile, profile: () => h.profile, ensure: async (id) => { // make sure a widget is showing (Quick Add > Mood)
    const w = h.layout.find(x => x.id === id);
    if (w && w.hidden) { w.hidden = false; await saveLayout(); }
  }, customize: () => { h.editing = true; DW.app.setTab('home'); } };
})();
