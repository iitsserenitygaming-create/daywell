/* Daywell Fitness: workouts you did and workouts you plan.
 *   workouts { id, date, title, kind, done, minutes, distance, distanceUnit, feel, exercises: [{name, sets, reps, weight}], weightUnit, note, createdAt }
 *   settings "fitness" { weightUnit, distanceUnit }   Units are copied onto each workout so old ones never change meaning.
 * Weight and other measurements stay in My wins & progress; this screen only shows them. */
DW.fitness = (() => {
  const { el, uid, icon, todayId, shortDate, addDays, attempt } = DW;
  const KINDS = [['strength', 'Strength'], ['cardio', 'Cardio'], ['walk', 'Walk'], ['yoga', 'Yoga & stretch'], ['dance', 'Dance'], ['class', 'Class'], ['sport', 'Sport'], ['other', 'Something else']];
  const FEEL = [['hard', 'Tough'], ['okay', 'Okay'], ['great', 'Great']];
  const kindName = (k) => (KINDS.find(x => x[0] === k) || ['', 'Workout'])[1];
  const s = { date: todayId() };
  const units = async () => ({ weightUnit: 'lb', distanceUnit: 'mi', ...(await DB.get('settings', 'fitness')) });
  const name = (w) => w.title || kindName(w.kind);
  const facts = (w) => [w.minutes != null ? `${w.minutes} min` : '', w.distance != null ? `${w.distance} ${w.distanceUnit || ''}`.trim() : '',
    w.exercises && w.exercises.length ? `${w.exercises.length} exercise${w.exercises.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');
  const exText = (x, unit) => [x.sets != null || x.reps != null ? `${x.sets ?? 1} × ${x.reps ?? '–'}` : '', x.weight != null ? `${x.weight} ${unit || ''}`.trim() : ''].filter(Boolean).join(' at ');

  async function edit(w = {}, after = show) {
    const u = await units();
    const wu = w.weightUnit || u.weightUnit, du = w.distanceUnit || u.distanceUnit;
    DW.form({
      title: w.id ? 'Edit workout' : 'Add a workout', value: { kind: 'strength', date: todayId(), done: true, ...w },
      fields: [
        { key: 'kind', label: 'Type', type: 'pick', options: KINDS, required: true },
        { key: 'title', label: 'Name (optional)', placeholder: 'e.g. Leg day' },
        { key: 'date', label: 'Day', type: 'date', half: true }, { key: 'minutes', label: 'Minutes', type: 'number', half: true },
        { key: 'distance', label: `Distance (${du})`, type: 'number', half: true },
        { key: 'exercises', label: 'Exercises', type: 'exercises', unit: wu },
        { key: 'feel', label: 'How did it feel?', type: 'pick', options: FEEL },
        { key: 'note', label: 'Notes', type: 'textarea', rows: 2 },
        { key: 'done', label: 'I did this (leave off to plan it)', type: 'check' },
      ],
      save: async (v) => {
        await DB.put('workouts', { createdAt: new Date().toISOString(), ...w, ...v, weightUnit: wu, distanceUnit: du, id: w.id || uid(), schema: 1 });
        await after();
      },
      remove: w.id ? async () => { await DB.remove('workouts', w.id); await after(); } : null,
    });
  }
  const repeat = (w) => edit({ ...w, id: undefined, createdAt: undefined, date: todayId(), done: true, feel: null, note: '' });
  const setDone = async (id, done) => { const w = await DB.get('workouts', id); if (w) await DB.put('workouts', { ...w, done }); };

  function card(w) {
    return el('article', { class: 'card workout' }, [
      el('div', { class: 'w-head' }, [
        el('div', {}, [el('h2', { text: name(w) }), el('small', { class: 'muted', text: [DW.relDay(w.date), facts(w)].filter(Boolean).join(' · ') })]),
        el('div', { class: 'opts' }, [
          w.done ? el('button', { type: 'button', class: 'text-btn', text: 'Do again', onclick: () => repeat(w) })
            : el('button', { type: 'button', class: 'pill-btn', text: 'Mark done', onclick: async () => { await attempt(() => setDone(w.id, true)); show(); } }),
          el('button', { type: 'button', class: 'text-btn', text: 'Edit', onclick: () => edit(w) })]),
      ]),
      w.exercises && w.exercises.length ? el('ul', { class: 'recipe-ing' }, w.exercises.map(x => el('li', {}, [x.name, el('span', { class: 'muted', text: exText(x, w.weightUnit) ? '  ' + exText(x, w.weightUnit) : '' })]))) : null,
      w.note ? el('p', { class: 'muted', style: 'margin:0', text: w.note }) : null,
    ]);
  }

  // Heaviest and most recent weight for each exercise, from finished workouts only. Units are never mixed.
  function lifts(list) {
    const m = new Map();
    for (const w of list.filter(x => x.done).sort((a, b) => (a.date < b.date ? -1 : 1))) for (const x of w.exercises || []) {
      if (x.weight == null) continue;
      const k = x.name.toLowerCase() + '|' + w.weightUnit, cur = m.get(k);
      m.set(k, { name: x.name, unit: w.weightUnit, last: x.weight, date: w.date, best: cur ? Math.max(cur.best, x.weight) : x.weight });
    }
    return [...m.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  }

  const show = () => DW.screen('#view-fitness', async () => {
    const [all, u, trackers] = await Promise.all([DB.all('workouts'), units(), DW.wins.summaries()]);
    all.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (a.createdAt || '') < (b.createdAt || '') ? 1 : -1));
    const week = DW.weekOf(s.date);
    const mine = all.filter(w => w.date >= week[0] && w.date <= week[6]);
    const did = mine.filter(w => w.done), plan = mine.filter(w => !w.done).reverse();
    const tile = (big, label) => el('div', { class: 'stat-tile' }, [el('div', { class: 'stat-big', text: String(big) }), el('div', { class: 'stat-label', text: label })]);
    const dist = {};
    did.forEach(w => { if (w.distance != null) dist[w.distanceUnit] = (dist[w.distanceUnit] || 0) + w.distance; });
    const setUnits = (patch) => attempt(() => DB.put('settings', { ...u, ...patch, key: 'fitness', schema: 1 })).then(show);
    const seg = (key, opts) => el('div', { class: 'seg' }, opts.map(o => el('button', { type: 'button', 'aria-pressed': String(u[key] === o), text: o, onclick: () => setUnits({ [key]: o }) })));
    const best = lifts(all).slice(0, 10);
    const body = trackers.filter(t => /weight|scale|waist|body/i.test(t.name));
    return [
      el('div', { class: 'goals-top' }, [
        DW.stepper(`${shortDate(week[0])} – ${shortDate(week[6])}`, n => { s.date = addDays(s.date, n * 7); show(); }, week.includes(todayId()), () => { s.date = todayId(); show(); }),
        el('span', { class: 'spacer' }), el('button', { type: 'button', class: 'pill-btn', text: '+ Workout', onclick: () => edit() })]),
      all.length ? el('div', { class: 'stat-row' }, [tile(did.length, did.length === 1 ? 'workout this week' : 'workouts this week'), tile(did.reduce((n, w) => n + (w.minutes || 0), 0), 'minutes moving'),
        ...Object.entries(dist).map(([unit, d]) => tile(Math.round(d * 100) / 100, unit))]) : null,
      all.length ? el('div', { class: 'dots-week' }, week.map(id => el('span', { class: did.some(w => w.date === id) ? 'on' : mine.some(w => w.date === id) ? 'plan' : '', title: DW.longDate(id), text: DW.dateOf(id).toLocaleDateString(undefined, { weekday: 'short' }) }))) : null,
      plan.length ? el('h2', { class: 'section-head', text: 'Planned' }) : null, ...plan.map(card),
      did.length ? el('h2', { class: 'section-head', text: 'Done' }) : null, ...did.map(card),
      mine.length ? null : el('div', { class: 'empty-state' }, [el('p', { text: all.length ? 'Nothing logged for this week.' : 'Log a walk, a class or a lift, or plan one for later in the week.' })]),
      el('div', { class: 'cards-2' }, [
        best.length ? el('section', { class: 'card' }, [el('h2', { text: 'My lifts' }), ...best.map(x => el('div', { class: 'w-row' }, [el('span', { class: 'grow' }, [x.name, el('small', { text: `Last ${x.last} ${x.unit}, ${shortDate(x.date)}` })]), el('strong', { text: `Best ${x.best} ${x.unit}` })]))]) : null,
        el('section', { class: 'card' }, [
          el('div', { class: 'w-head' }, [el('h2', { text: 'Weight & measurements' }), el('button', { type: 'button', class: 'w-open', text: 'Open', onclick: () => DW.app.setTab('wins') })]),
          ...(body.length ? body.map(t => el('div', { class: 'w-row' }, [icon('wins'), el('span', { class: 'grow' }, [t.name, el('small', { text: t.now })])]))
            : [el('p', { class: 'muted', style: 'margin:0', text: 'If you’d like to track weight, start a tracker called “Weight” in My wins & progress and it will show here.' })])]),
      ]),
      el('div', { class: 'opts', style: 'align-items:center' }, [el('span', { class: 'muted small', text: 'Units for new workouts' }), seg('weightUnit', ['lb', 'kg']), seg('distanceUnit', ['mi', 'km'])]),
    ];
  });

  return { show, edit, add: () => edit(), name, facts, setDone,
    summaryFor: async (id) => (await DB.all('workouts')).filter(w => w.date === id).map(w => (w.done ? '' : 'Planned: ') + [name(w), facts(w)].filter(Boolean).join(', ')) };
})();
