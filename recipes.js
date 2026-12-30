/* Daywell Recipes.
 *   recipes { id, title, image: Blob|null, servings, minutes, ingredients (one per line), steps, link, tags: [], calories, protein, favorite, createdAt } */
DW.recipes = (() => {
  const { el, uid, icon, attempt } = DW;
  const s = { q: '', tag: '', fav: false, pool: DW.urlPool() };
  const lines = (r) => (r.ingredients || '').split('\n').map(x => x.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean);
  const facts = (r) => [r.minutes != null ? `${r.minutes} min` : '', r.servings != null ? `serves ${r.servings}` : ''].filter(Boolean).join(' · ');

  function edit(r = {}) {
    DW.form({
      title: r.id ? 'Edit recipe' : 'New recipe', value: { ...r, tags: (r.tags || []).join(', ') },
      fields: [
        { key: 'title', label: 'Name', required: true, placeholder: 'e.g. Honey garlic salmon' },
        { key: 'image', label: 'Photo', type: 'photo' },
        { key: 'minutes', label: 'Minutes', type: 'number', half: true }, { key: 'servings', label: 'Servings', type: 'number', half: true },
        { key: 'ingredients', label: 'Ingredients, one per line', type: 'textarea', rows: 6, placeholder: '2 salmon fillets\n1 lemon' },
        { key: 'steps', label: 'Steps', type: 'textarea', rows: 6 },
        { key: 'link', label: 'Link', placeholder: 'Where you found it' },
        { key: 'tags', label: 'Tags, with commas between', placeholder: 'dinner, quick' },
        { key: 'calories', label: 'Calories per serving', type: 'number', half: true }, { key: 'protein', label: 'Protein per serving (g)', type: 'number', half: true },
      ],
      save: async (v) => {
        if (v.link && !DW.safeLink(v.link)) throw new Error('That link doesn’t look right.');
        const tags = [...new Set(v.tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean))];
        await DB.put('recipes', { favorite: false, createdAt: new Date().toISOString(), ...r, ...v, tags, id: r.id || uid(), schema: 1 });
        await show();
      },
      remove: r.id ? async () => { await DB.remove('recipes', r.id); await show(); } : null,
    });
  }

  async function open(id) {
    const r = await DB.get('recipes', id);
    if (!r) return;
    const url = r.image instanceof Blob ? URL.createObjectURL(r.image) : null;
    const link = DW.safeLink(r.link);
    const msg = el('p', { class: 'small', 'aria-live': 'polite' });
    const items = lines(r);
    const d = DW.popup([
      url ? el('img', { class: 'recipe-hero', src: url, alt: '' }) : null,
      el('h2', { text: r.title }), facts(r) ? el('p', { class: 'muted', style: 'margin:0', text: facts(r) }) : null,
      items.length ? el('h3', { text: 'Ingredients' }) : null, items.length ? el('ul', { class: 'recipe-ing' }, items.map(x => el('li', { text: x }))) : null,
      r.steps ? el('h3', { text: 'Steps' }) : null, r.steps ? el('p', { class: 'recipe-steps', text: r.steps }) : null,
      link ? el('a', { href: link, target: '_blank', rel: 'noopener noreferrer', text: DW.linkLabel(link) }) : null,
      msg,
      el('div', { class: 'dialog-actions wrap' }, [
        el('button', { type: 'button', class: 'pill-btn', text: 'Plan this meal', onclick: () => { d.close(); DW.meals.edit({ date: DW.todayId(), slot: 'dinner', recipeId: r.id, text: r.title, eaten: false }, async () => DW.app.refresh()); } }),
        items.length ? el('button', { type: 'button', class: 'pill-btn ghost', text: 'Add to groceries', onclick: async () => {
          try { const { added, had } = await DW.groceries.add(items); msg.textContent = `✓ Added ${added}.` + (had ? ` ${had} already on your list.` : ''); } catch (err) { msg.textContent = '⚠︎ ' + DW.errText(err); }
        } }) : null,
        el('button', { type: 'button', class: 'pill-btn ghost', text: 'Edit', onclick: () => { d.close(); edit(r); } }),
        el('button', { type: 'button', class: 'pill-btn ghost', text: 'Close', onclick: () => d.close() }),
      ]),
    ].filter(Boolean));
    d.addEventListener('close', () => { if (url) URL.revokeObjectURL(url); });
  }

  let all = [];
  const grid = el('div');
  function draw() {
    s.pool.clear();
    const q = s.q.trim().toLowerCase();
    const list = all.filter(r => (!s.fav || r.favorite) && (!s.tag || (r.tags || []).includes(s.tag)) && (!q || `${r.title}\n${r.ingredients || ''}`.toLowerCase().includes(q)));
    grid.className = list.length ? 'recipe-grid' : '';
    grid.replaceChildren(...(list.length ? list.map(r => el('article', { class: 'recipe-card' }, [
      el('button', { type: 'button', class: 'plain', onclick: () => open(r.id) }, [
        r.image instanceof Blob ? el('img', { src: s.pool.url(r.image), alt: '', loading: 'lazy' }) : el('span', { class: 'recipe-blank' }, icon('recipes')),
        el('strong', { text: r.title }), el('small', { text: facts(r) || `${lines(r).length} ingredients` })]),
      el('button', { type: 'button', class: 'star-btn', 'aria-pressed': String(!!r.favorite), 'aria-label': `Favorite ${r.title}`, onclick: async () => { await attempt(() => DB.put('recipes', { ...r, favorite: !r.favorite })); show(); } }, icon('star')),
    ])) : [el('div', { class: 'empty-state' }, [el('p', { text: all.length ? 'Nothing matches.' : 'Keep the meals you love here. Then plan them for the week and send the ingredients to your grocery list.' }),
      all.length ? null : el('button', { type: 'button', class: 'pill-btn', text: 'Add my first recipe', onclick: () => edit() })])]));
  }

  const show = () => (DW.app.tab() !== 'recipes' ? null : DW.screen('#view-recipes', async () => {
    all = (await DB.all('recipes')).sort((a, b) => (!!b.favorite - !!a.favorite) || a.title.localeCompare(b.title));
    const tags = [...new Set(all.flatMap(r => r.tags || []))].sort();
    if (!tags.includes(s.tag)) s.tag = '';
    const search = el('input', { type: 'search', value: s.q, placeholder: 'Search recipes or ingredients', 'aria-label': 'Search recipes or ingredients', autocomplete: 'off', oninput: () => { s.q = search.value; draw(); } });
    draw();
    return [
      el('div', { class: 'goals-top dump-tools', style: 'max-width:none' }, [el('div', { class: 'grow' }, search), el('button', { type: 'button', class: 'pill-btn', text: '+ Recipe', onclick: () => edit() })]),
      all.length ? el('div', { class: 'status-filter', style: 'margin-bottom:12px' }, [
        el('button', { type: 'button', class: 'filter-pill', 'aria-pressed': String(s.fav), text: 'Favorites', onclick: () => { s.fav = !s.fav; show(); } }),
        ...tags.map(t => el('button', { type: 'button', class: 'filter-pill', 'aria-pressed': String(s.tag === t), text: t, onclick: () => { s.tag = s.tag === t ? '' : t; show(); } }))]) : null,
      grid];
  }));
  return { show, open, edit, lines };
})();
