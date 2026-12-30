/* Daywell Meals: one record per meal, whether it is planned or eaten, so a plan simply gets ticked.
 *   meals { id, date, slot, text, recipeId, eaten, calories, protein, note, createdAt }
 *   settings "meals" { numbers: false }   calories and protein stay hidden unless turned on */
DW.meals = (() => {
  const { el, uid, addDays, todayId, dateOf, shortDate, attempt } = DW;
  const SLOTS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snacks']];
  const s = { date: todayId(), view: 'day', numbers: false };
  const forDates = async (from, to) => (await DB.all('meals')).filter(m => m.date >= from && m.date <= to).sort((a, b) => ((a.createdAt || '') < (b.createdAt || '') ? -1 : 1));

  async function edit(m, after = show) {
    const [recipes, set] = await Promise.all([DB.all('recipes'), DB.get('settings', 'meals')]);
    const numbers = !!(set && set.numbers);
    const gone = m.recipeId && !recipes.some(r => r.id === m.recipeId);
    DW.form({
      title: m.id ? 'Edit meal' : 'Add a meal', value: { slot: 'breakfast', recipeId: '', ...m },
      fields: [
        { key: 'slot', label: 'Meal', type: 'pick', options: SLOTS, required: true },
        { key: 'text', label: 'What is it?', placeholder: 'e.g. Salmon and rice' },
        recipes.length || gone ? { key: 'recipeId', label: 'From my recipes', type: 'select', options: [['', 'No recipe'], ...(gone ? [[m.recipeId, 'A recipe you deleted']] : []),
          ...recipes.sort((a, b) => a.title.localeCompare(b.title)).map(r => [r.id, r.title])] } : null,
        { key: 'date', label: 'Day', type: 'date', half: true },
        numbers ? { key: 'calories', label: 'Calories', type: 'number', half: true } : null,
        numbers ? { key: 'protein', label: 'Protein (g)', type: 'number', half: true } : null,
        { key: 'eaten', label: 'I ate this', type: 'check' },
        { key: 'note', label: 'Notes', type: 'textarea', rows: 2, placeholder: 'How it tasted, how you felt' },
      ],
      save: async (v) => {
        const r = recipes.find(x => x.id === v.recipeId);
        if (!v.text && r) v.text = r.title;
        if (!v.text) throw new Error(recipes.length ? 'Write what it is, or pick a recipe.' : 'Write what it is first.');
        if (r) for (const k of ['calories', 'protein']) // kept even while hidden, so turning numbers on later works
          if (v[k] == null) v[k] = r[k] ?? null;
        await DB.put('meals', { createdAt: new Date().toISOString(), ...m, ...v, id: m.id || uid(), schema: 1 });
        await after();
      },
      remove: m.id ? async () => { await DB.remove('meals', m.id); await after(); } : null,
    });
  }
  const setEaten = async (id, eaten) => { const m = await DB.get('meals', id); if (m) await DB.put('meals', { ...m, eaten }); };

  function row(m, recipes, after = show) {
    const r = recipes.find(x => x.id === m.recipeId);
    const nums = s.numbers ? [m.calories != null ? `${m.calories} cal` : '', m.protein != null ? `${m.protein} g protein` : ''].filter(Boolean).join(', ') : '';
    return el('div', { class: 'w-row' }, [
      el('button', { type: 'button', class: 'task-check', 'aria-pressed': String(!!m.eaten), 'aria-label': `${m.text}: ${m.eaten ? 'eaten' : 'planned'}`, onclick: async () => { await attempt(() => setEaten(m.id, !m.eaten)); after(); } }),
      el('button', { type: 'button', class: 'plain grow', onclick: () => edit(m, after) }, [m.text, nums || m.note ? el('small', { text: [nums, m.note].filter(Boolean).join(' · ') }) : null]),
      r ? el('button', { type: 'button', class: 'text-btn', text: 'Recipe', onclick: () => DW.recipes.open(r.id) }) : null,
    ]);
  }

  // Everything a planned week needs, straight from the recipes you picked.
  async function shop(list, recipes) {
    const names = list.filter(m => !m.eaten).flatMap(m => { const r = recipes.find(x => x.id === m.recipeId); return r ? DW.recipes.lines(r) : []; });
    if (!names.length) { alert('Planned meals that use one of your recipes will add their ingredients here. There aren’t any this week yet.'); return; }
    await attempt(async () => { const { added, had } = await DW.groceries.add(names); alert(`Added ${added} to your grocery list.` + (had ? ` ${had} ${had === 1 ? 'was' : 'were'} already on it.` : '')); });
  }

  const show = () => DW.screen('#view-meals', async () => {
    const week = DW.weekOf(s.date), byWeek = s.view === 'week';
    const [list, recipes, set, habits] = await Promise.all([forDates(byWeek ? week[0] : s.date, byWeek ? week[6] : s.date), DB.all('recipes'), DB.get('settings', 'meals'), DW.routines.forDay(s.date)]);
    s.numbers = !!(set && set.numbers);
    const isNow = byWeek ? week.includes(todayId()) : s.date === todayId();
    const seg = el('div', { class: 'seg' }, [['day', 'Day'], ['week', 'Week plan']].map(([v, label]) => el('button', { type: 'button', 'aria-pressed': String(s.view === v), text: label, onclick: () => { s.view = v; show(); } })));
    const head = el('div', { class: 'goals-top' }, [
      DW.stepper(byWeek ? `${shortDate(week[0])} – ${shortDate(week[6])}` : DW.relDay(s.date), n => { s.date = addDays(s.date, n * (byWeek ? 7 : 1)); show(); }, isNow, () => { s.date = todayId(); show(); }),
      el('span', { class: 'spacer' }), seg,
    ]);
    if (byWeek) return [head,
      el('div', { class: 'dialog-actions wrap', style: 'margin-bottom:12px' }, [el('button', { type: 'button', class: 'pill-btn ghost', text: 'Add this week’s ingredients to groceries', onclick: () => shop(list, recipes) })]),
      el('div', { class: 'week-list' }, week.map(id => el('div', { class: 'week-day' + (id === todayId() ? ' now' : '') }, [
        el('button', { type: 'button', 'aria-label': 'Open ' + DW.longDate(id), onclick: () => { s.date = id; s.view = 'day'; show(); } }, [dateOf(id).toLocaleDateString(undefined, { weekday: 'short' }), el('b', { text: String(dateOf(id).getDate()) })]),
        el('div', {}, SLOTS.flatMap(([k, label]) => { const ms = list.filter(m => m.date === id && m.slot === k); return ms.length ? [el('p', { class: 'slot-label', text: label }), ...ms.map(m => row(m, recipes))] : []; })),
        el('button', { type: 'button', class: 'madd', text: '+', 'aria-label': `Plan a meal for ${DW.longDate(id)}`, onclick: () => edit({ date: id, slot: 'dinner', eaten: false }) }),
      ])))];

    const water = habits.find(h => h.rt.kind === 'amount' && h.rt.freq === 'daily' && /water|hydrat/i.test(h.rt.name));
    const eaten = list.filter(m => m.eaten);
    const sum = (k) => { const has = eaten.filter(m => m[k] != null); return has.length ? Math.round(has.reduce((a, m) => a + m[k], 0)) : '–'; };
    const tile = (big, label) => el('div', { class: 'stat-tile' }, [el('div', { class: 'stat-big', text: String(big) }), el('div', { class: 'stat-label', text: label })]);
    const nums = el('input', { type: 'checkbox' }); nums.checked = s.numbers;
    nums.addEventListener('change', async () => { await attempt(() => DB.put('settings', { key: 'meals', schema: 1, numbers: nums.checked })); show(); });
    return [head,
      s.numbers ? el('div', { class: 'stat-row' }, [tile(sum('calories'), 'calories eaten'), tile(sum('protein'), 'grams of protein eaten')]) : null,
      el('div', { class: 'cards-2' }, SLOTS.map(([k, label]) => {
        const ms = list.filter(m => m.slot === k);
        return el('section', { class: 'card' }, [
          el('div', { class: 'w-head' }, [el('h2', { text: label }), el('button', { type: 'button', class: 'w-open', text: '+ Add', 'aria-label': 'Add ' + label, onclick: () => edit({ date: s.date, slot: k, eaten: s.date <= todayId() }) })]),
          ...(ms.length ? ms.map(m => row(m, recipes)) : [el('p', { class: 'muted small', text: 'Nothing here yet.' })]),
        ]);
      })),
      water ? el('section', { class: 'card' }, el('div', { class: 'w-row' }, [DW.icon('drop'), el('span', { class: 'grow', text: `Water: ${water.day} of ${water.rt.target} ${water.rt.unit}` }),
        el('button', { type: 'button', class: 'opt', text: `+${water.rt.step}`, 'aria-label': `Add ${water.rt.step} ${water.rt.unit} of water`, onclick: async () => { await DW.routines.log(water.rt.id, s.date, water.rt.step); show(); } })])) : null,
      el('label', { class: 'toggle' }, [nums, ' Show calories and protein']),
    ];
  });

  return { SLOTS, show, edit, row, forDates,
    add: () => edit({ date: todayId(), slot: 'breakfast', eaten: true }),
    summaryFor: async (id) => (await forDates(id, id)).filter(m => m.eaten || id >= todayId()).map(m => (m.eaten ? '' : 'Planned: ') + m.text) };
})();
