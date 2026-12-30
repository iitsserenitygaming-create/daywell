/* Daywell water and vitamins, shown on Meals.
 *   settings "vitamins" { list: [names] }
 *   vitaminLogs { id: "YYYY-MM-DD", taken: [names], of }   of = how many were on the list that day, so old days keep their shade
 * Water is the same daily Water habit used on Today and in Habits, so it is only ever counted once.
 * This only records what was ticked. It gives no advice about what or how much to take. */
DW.intake = (() => {
  const { el, addDays, todayId, dateOf, attempt } = DW;
  const START = ['Vitamin B12', 'Vitamin C', 'Vitamin D', 'Cranberry', 'Iron', 'Fish oil (omega-3)'];
  const MORE = ['Multivitamin', 'Magnesium', 'Zinc', 'Calcium', 'Biotin', 'Folate', 'Vitamin E', 'Vitamin K', 'Probiotic', 'Collagen', 'Elderberry', 'Turmeric'];
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const isWater = (h) => h.rt.kind === 'amount' && h.rt.freq === 'daily' && /water|hydrat/i.test(h.rt.name);
  const list = async () => { const r = await DB.get('settings', 'vitamins'); return r && Array.isArray(r.list) ? r.list : START; };

  const countFor = (names, taken) => names.length + taken.filter(t => !names.some(n => same(n, t))).length;

  // One at a time, so quick taps all count.
  let queue = Promise.resolve();
  function toggle(date, name) {
    const job = queue.then(async () => {
      const [names, cur] = await Promise.all([list(), DB.get('vitaminLogs', date)]);
      const had = (cur && cur.taken) || [];
      const taken = had.some(x => same(x, name)) ? had.filter(x => !same(x, name)) : had.concat(name);
      const of = countFor(names, taken);
      if (taken.length) await DB.put('vitaminLogs', { id: date, schema: 1, taken, of, updatedAt: new Date().toISOString() });
      else await DB.remove('vitaminLogs', date);
    });
    queue = job.catch(() => {});
    return job;
  }

  const edit = (names, after) => DW.form({
    title: 'My vitamins', value: { on: names },
    fields: [
      { key: 'on', label: 'Tap the ones you take', type: 'chips', options: [...new Set([...names, ...START, ...MORE])] },
      { key: 'more', label: 'Add your own, with commas between', placeholder: 'e.g. Ashwagandha' },
    ],
    save: async (v) => {
      const out = [];
      for (const n of [...v.on, ...v.more.split(',').map(x => x.trim())]) if (n && !out.some(o => same(o, n))) out.push(n);
      await DB.put('settings', { key: 'vitamins', schema: 1, list: out });
      const now = await DB.get('vitaminLogs', todayId()); // today follows the new list; earlier days keep theirs
      if (now) await DB.put('vitaminLogs', { ...now, of: countFor(out, now.taken) });
      await after();
    },
  });

  // Data for one screen: the chosen day plus its whole month.
  async function gather(date) {
    const month = date.slice(0, 7);
    const [names, logs, habits, amounts] = await Promise.all([list(), DB.range('vitaminLogs', month + '-01', month + '-31'), DW.routines.forDay(date), DB.range('routineLogs', month + '-01|', month + '-31|\uffff')]);
    return { date, names, logs: new Map(logs.map(l => [l.id, l])), water: habits.find(isWater), amounts };
  }

  function waterCard({ date, water }, after) {
    const head = (link) => el('div', { class: 'w-head' }, [el('h2', { text: 'Water' }), link]);
    if (!water) return el('section', { class: 'card' }, [head(null), el('p', { class: 'muted', text: 'Set a daily goal and watch the glass fill. You can change the amount in Habits.' }),
      el('button', { type: 'button', class: 'pill-btn', text: 'Start with 64 oz', onclick: async () => { await attempt(() => DW.routines.create({ emoji: '💧', name: 'Water', kind: 'amount', freq: 'daily', target: 64, unit: 'oz', step: 8 })); after(); } })]);
    const { rt, day } = water, future = date > todayId();
    const add = async (n) => { await DW.routines.log(rt.id, date, n); after(); };
    return el('section', { class: 'card' }, [
      head(el('button', { type: 'button', class: 'w-open', text: 'Change goal', onclick: () => DW.app.setTab('routines') })),
      el('div', { class: 'water' }, [
        el('div', { class: 'glass', 'aria-hidden': 'true' }, el('span', { style: `height:${Math.min(100, (day / rt.target) * 100)}%` })),
        el('div', {}, [el('div', { class: 'big-num', text: String(day) }), el('p', { class: 'muted', style: 'margin:0 0 10px', text: `of ${rt.target} ${rt.unit}` }),
          el('div', { class: 'opts' }, [
            el('button', { type: 'button', class: 'opt', disabled: future, text: `+${rt.step} ${rt.unit}`, 'aria-label': `Add ${rt.step} ${rt.unit} of water`, onclick: () => add(rt.step) }),
            day ? el('button', { type: 'button', class: 'opt', text: '−', 'aria-label': `Take away ${rt.step} ${rt.unit}`, onclick: () => add(-rt.step) }) : null])]),
      ]),
    ]);
  }

  function vitaminCard({ date, names, logs }, after) {
    const taken = (logs.get(date) || { taken: [] }).taken;
    const all = names.concat(taken.filter(t => !names.some(n => same(n, t)))); // something ticked that day stays visible
    const got = (n) => taken.some(t => same(t, n));
    const count = all.filter(got).length;
    return el('section', { class: 'card' }, [
      el('div', { class: 'w-head' }, [el('h2', { text: 'Vitamins' }), el('button', { type: 'button', class: 'w-open', text: 'Edit list', onclick: () => edit(names, after) })]),
      el('p', { class: 'muted', style: 'margin:0 0 8px', text: !all.length ? 'Tap “Edit list” to choose what you take.' : count === all.length ? 'All taken.' : `${count} of ${all.length} taken` }),
      el('div', { class: 'vit-list' }, all.map(n => el('button', { type: 'button', class: 'vit', disabled: date > todayId(), 'aria-pressed': String(got(n)), onclick: async () => { await attempt(() => toggle(date, n)); after(); } },
        [el('span', { class: 'task-check', 'aria-pressed': String(got(n)) }), n]))),
    ]);
  }

  // Five steps from light (none) to dark (all).
  const step = (f) => (f <= 0 ? 0 : f >= 1 ? 4 : Math.max(1, Math.ceil(f * 3)));
  function monthCard(title, cls, date, say, frac, pick) {
    const [y, m] = date.split('-').map(Number);
    const first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate(), start = date.slice(0, 7) + '-01';
    return el('section', { class: 'card ' + cls }, [
      el('h2', { text: title }), el('p', { class: 'muted small', style: 'margin:0 0 10px', text: DW.monthTitle(first) }),
      el('div', { class: 'shade-grid' }, [
        ...Array.from({ length: 7 }, (_, i) => el('b', { text: new Date(2023, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'narrow' }) })),
        ...Array.from({ length: first.getDay() }, () => el('span')),
        ...Array.from({ length: days }, (_, i) => { const id = addDays(start, i);
          return el('button', { type: 'button', class: `shade s${step(frac(id))}` + (id === date ? ' sel' : ''), text: String(dateOf(id).getDate()), 'aria-label': `${DW.longDate(id)}: ${say(id)}`, onclick: () => pick(id) }); }),
      ]),
      el('div', { class: 'shade-key', 'aria-hidden': 'true' }, ['None', ...[0, 1, 2, 3, 4].map(n => el('i', { class: 'shade s' + n })), 'All']),
    ]);
  }
  function months(d, pick) {
    const log = (id) => d.logs.get(id);
    const out = [];
    if (d.water) {
      const { rt } = d.water;
      const by = new Map(d.amounts.filter(l => l.routineId === rt.id).map(l => [l.date, l]));
      out.push(monthCard('Water this month', 'shade-water', d.date, id => `${by.has(id) ? by.get(id).value : 0} ${rt.unit}`, id => { const l = by.get(id); return l ? l.value / (l.target || rt.target) : 0; }, pick));
    }
    out.push(monthCard('Vitamins this month', 'shade-vit', d.date, id => (log(id) ? `${log(id).taken.length} of ${log(id).of} taken` : 'none ticked'), id => (log(id) ? log(id).taken.length / log(id).of : 0), pick));
    return out;
  }
  return { gather, waterCard, vitaminCard, months };
})();
