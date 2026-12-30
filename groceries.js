/* Daywell Groceries.
 *   groceries { id, name, aisle, done, createdAt }   The aisle is a first guess from the name; Edit changes it. */
DW.groceries = (() => {
  const { el, uid, attempt } = DW;
  const AISLES = [
    ['produce', 'Produce', /apple|banana|berr|grape|lemon|lime|orange|mango|avocado|melon|peach|pineapple|lettuce|spinach|kale|greens|cabbage|broccoli|carrot|celery|onion|garlic|potato|tomato|pepper(?!mint|corn|oni)|cucumber|zucchini|squash|mushroom|corn\b|herb|cilantro|parsley|basil|ginger|salad|fruit|vegetable|scallion|okra|asparagus/],
    ['meat', 'Meat & seafood', /chicken|turkey|beef|steak|pork|bacon|sausage|ham\b|lamb|salmon|tuna|shrimp|crab|fish|tilapia|cod\b|pepperoni|wings/],
    ['dairy', 'Dairy & eggs', /milk|cheese|yogurt|butter\b|cream|eggs?\b|creamer/],
    ['frozen', 'Frozen', /frozen|ice cream|popsicle/],
    ['bakery', 'Bread & bakery', /bread|bagel|tortilla|bun\b|buns\b|roll\b|rolls\b|croissant|pita|muffin/],
    ['drinks', 'Drinks', /water|juice|soda|tea\b|coffee|drink|wine|lemonade/],
    ['home', 'Home & personal', /soap|detergent|paper towel|toilet|trash|shampoo|conditioner|lotion|toothpaste|deodorant|sponge|bleach|foil|pads|tampon|cleaner|wipes/],
    ['pantry', 'Pantry & everything else', null],
  ];
  // Stock, sauce and spice words win, so "chicken broth" or "garlic powder" goes to the pantry.
  const PANTRY = /broth|stock|powder|sauce|canned|can of|peanut butter|coconut milk|coconut water|dried|vinegar|oil\b|seasoning|noodle|pasta|rice\b|flour|sugar|salt\b|black pepper|cereal|chips/;
  const guess = (name) => { const n = name.toLowerCase(); return /frozen/.test(n) ? 'frozen' : PANTRY.test(n) ? 'pantry' : (AISLES.find(a => a[2] && a[2].test(n)) || ['pantry'])[0]; };

  // Skips anything already waiting on the list, so adding a recipe twice doesn't double it.
  let queue = Promise.resolve();
  function add(names) {
    const job = queue.then(async () => {
      const have = new Set((await DB.all('groceries')).filter(g => !g.done).map(g => g.name.toLowerCase()));
      const fresh = []; let had = 0;
      for (const raw of names) {
        const name = raw.trim();
        if (!name) continue;
        if (have.has(name.toLowerCase())) { had++; continue; }
        have.add(name.toLowerCase());
        fresh.push({ store: 'groceries', value: { id: uid(), schema: 1, name, aisle: guess(name), done: false, createdAt: new Date().toISOString() } });
      }
      await DB.putMany(fresh);
      return { added: fresh.length, had };
    });
    queue = job.catch(() => {});
    return job;
  }

  const edit = (g) => DW.form({
    title: 'Edit item', value: g, fields: [{ key: 'name', label: 'Item', required: true }, { key: 'aisle', label: 'Section', type: 'select', options: AISLES }],
    save: async (v) => { await DB.put('groceries', { ...g, ...v }); await show(); },
    remove: async () => { await DB.remove('groceries', g.id); await show(); },
  });
  const toggle = async (g, after = show) => { await attempt(() => DB.put('groceries', { ...g, done: !g.done })); after(); };
  const row = (g, after) => el('div', { class: 'w-row' + (g.done ? ' done' : '') }, [
    el('button', { type: 'button', class: 'task-check', 'aria-pressed': String(!!g.done), 'aria-label': `${g.name}: ${g.done ? 'in the cart' : 'needed'}`, onclick: () => toggle(g, after) }),
    after ? el('span', { class: 'grow', text: g.name }) : el('button', { type: 'button', class: 'plain grow', text: g.name, onclick: () => edit(g) }),
  ]);

  const input = el('input', { type: 'text', placeholder: 'Eggs, spinach, rice…', 'aria-label': 'Add groceries', autocomplete: 'off', enterkeyhint: 'done' });
  const form = el('form', { class: 'card w-form', onsubmit: async (e) => {
    e.preventDefault();
    const names = input.value.split(/[,\n]/);
    if (!input.value.trim()) return;
    if (await attempt(() => add(names))) input.value = '';
    await show();
    input.focus();
  } }, [input, el('button', { class: 'pill-btn', text: 'Add' })]);

  const show = () => DW.screen('#view-groceries', async () => {
    const all = (await DB.all('groceries')).sort((a, b) => a.name.localeCompare(b.name));
    const need = all.filter(g => !g.done), done = all.filter(g => g.done);
    return [form,
      all.length ? el('p', { class: 'muted', text: need.length ? `${need.length} to get` : 'You have everything.' }) : el('p', { class: 'empty-state', text: 'Type a few things with commas between them. Recipes and your week plan can fill this list too.' }),
      need.length ? el('div', { class: 'cards-2' }, AISLES.map(([k, label]) => {
        const items = need.filter(g => (AISLES.some(a => a[0] === g.aisle) ? g.aisle : 'pantry') === k);
        return items.length ? el('section', { class: 'card' }, [el('h2', { text: label }), ...items.map(g => row(g))]) : null;
      })) : null,
      done.length ? el('section', { class: 'card' }, [
        el('div', { class: 'w-head' }, [el('h2', { text: 'In the cart' }), el('button', { type: 'button', class: 'w-open', text: 'Clear these', onclick: async () => {
          if (!confirm(`Take ${done.length} checked item${done.length === 1 ? '' : 's'} off the list?`)) return;
          await attempt(async () => { for (const g of done) await DB.remove('groceries', g.id); }); show();
        } })]), ...done.map(g => row(g))]) : null];
  });
  return { show, add, row, guess };
})();
