/* Daywell sidebar + Settings.
 *   settings "nav": { order: { category: [section keys] }, hidden: [keys], collapsed: [categories] }
 * A new section only needs one line in SECTIONS below. */
DW.settings = (() => {
  const { $, $$, el, icon, errText } = DW;
  const SECTIONS = [
    ['everyday', 'Everyday life', [['home', 'Today', 'home'], ['calendar', 'Calendar', 'calendar'], ['tasks', 'Tasks', 'tasks'], ['journal', 'Journal', 'journal'], ['dump', 'Brain dump', 'dump']]],
    ['wellness', 'Health & wellness', [['routines', 'Habits & routines', 'routines'], ['meals', 'Meals', 'meals'], ['recipes', 'Recipes', 'recipes'], ['groceries', 'Groceries', 'groceries'], ['fitness', 'Fitness', 'fitness'], ['mood', 'Mood', 'smile']]],
    ['growth', 'Personal growth', [['vision', 'Vision Book', 'vision'], ['goals', 'Goals & vision board', 'goals'], ['books', 'Book library', 'books'], ['wins', 'My wins & progress', 'wins']]],
  ];
  const FIXED = ['home']; // always reachable
  let nav = { order: {}, hidden: [], collapsed: [] };

  const itemsOf = ([key, , items]) => {
    const order = nav.order[key] || [];
    const rank = (k) => { const i = order.indexOf(k); return i < 0 ? 99 : i; };
    return items.slice().sort((a, b) => rank(a[0]) - rank(b[0]));
  };

  async function load() {
    const [n, look] = await Promise.all([DB.get('settings', 'nav'), DB.get('settings', 'look')]);
    nav = { order: (n && n.order) || {}, hidden: (n && n.hidden) || [], collapsed: (n && n.collapsed) || [] };
    // After importing a backup (or if Safari cleared localStorage) bring the look back too.
    if (look && look.value && !localStorage.getItem('daywell.look')) DWTheme.set(look.value);
    renderNav();
  }
  async function saveNav() {
    renderNav();
    try { await DB.put('settings', { key: 'nav', schema: 1, ...nav }); } catch (err) { alert('Not saved: ' + errText(err)); }
  }

  const JOURNAL = ['write', 'ink', 'journals'];
  function mark() {
    const tab = DW.app.tab();
    const cur = JOURNAL.includes(tab) ? 'journal' : tab;
    $$('.nav-item').forEach(b => { if (b.dataset.key === cur) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  }

  function navButton([key, label, ic]) {
    return el('button', { type: 'button', class: 'nav-item', 'data-key': key, onclick: () => DW.app.openSection(key) }, [icon(ic), label]);
  }
  function renderNav() {
    $('#navList').replaceChildren(...SECTIONS.flatMap((cat) => {
      const items = itemsOf(cat).filter(i => !nav.hidden.includes(i[0]));
      if (!items.length) return [];
      const shut = nav.collapsed.includes(cat[0]);
      return [
        el('button', { type: 'button', class: 'nav-cat', 'aria-expanded': String(!shut), onclick: () => {
          nav.collapsed = shut ? nav.collapsed.filter(k => k !== cat[0]) : nav.collapsed.concat(cat[0]); saveNav();
        } }, [cat[1], icon('chevron')]),
        ...(shut ? [] : items.map(navButton)),
      ];
    }), navButton(['settings', 'Settings', 'settings']));
    mark();
  }

  // ---------- settings page ----------
  async function setLook(patch) {
    DWTheme.set(patch);
    show();
    try { await DB.put('settings', { key: 'look', schema: 1, value: DWTheme.get() }); } catch (_) { /* already saved in localStorage */ }
  }

  function show() {
    const look = DWTheme.get();
    const seg = (list, key) => el('div', { class: 'seg' }, list.map(([v, label]) => el('button', { type: 'button', 'aria-pressed': String(look[key] === v), text: label, onclick: () => setLook({ [key]: v }) })));
    const p = DW.home.profile();
    const msg = el('p', { class: 'small', 'aria-live': 'polite' });
    const saveP = async (patch) => { try { await DW.home.saveProfile(patch); msg.textContent = '✓ Saved'; } catch (err) { msg.textContent = '⚠︎ Not saved: ' + errText(err); } };
    const name = el('input', { type: 'text', maxlength: '40', value: p.name, placeholder: 'Your name, or leave blank' });
    name.addEventListener('change', () => saveP({ name: name.value.trim() }));
    const aff = el('textarea', { rows: '5', placeholder: 'I am…' });
    aff.value = p.affirmations.join('\n');
    aff.addEventListener('change', () => saveP({ affirmations: aff.value.split('\n').map(x => x.trim()).filter(Boolean) }));
    const script = el('input', { type: 'checkbox' }); script.checked = look.script;
    script.addEventListener('change', () => setLook({ script: script.checked }));
    const press = (id) => () => $(id).click();

    $('#view-settings').replaceChildren(el('div', { class: 'set-wrap' }, [
      el('section', { class: 'card' }, [
        el('h2', { text: 'Appearance' }),
        el('div', { class: 'theme-row' }, DWTheme.THEMES.map(([v, label, sub]) => el('button', { type: 'button', class: 'theme-card', 'aria-pressed': String(look.theme === v), onclick: () => setLook({ theme: v }) },
          [el('i', { class: 't-' + v }), el('b', { text: label }), el('small', { text: sub })]))),
        el('h3', { text: 'Light or dark' }), seg(DWTheme.MODES, 'mode'),
        el('h3', { text: 'Heading style' }), seg(DWTheme.FONTS, 'font'),
        el('label', { class: 'toggle', style: 'min-height:48px' }, [script, ' Handwritten accents']),
      ]),
      el('section', { class: 'card' }, [
        el('h2', { text: 'Home page' }),
        el('label', { class: 'field' }, ['What should Daywell call you?', name]),
        el('label', { class: 'field', style: 'margin-top:12px' }, ['Your own affirmations, one per line (leave blank to use Daywell’s)', aff]),
        msg,
        el('button', { type: 'button', class: 'pill-btn ghost', text: 'Arrange home widgets', onclick: () => DW.home.customize() }),
      ]),
      el('section', { class: 'card' }, [
        el('h2', { text: 'Sidebar sections' }),
        el('p', { class: 'muted small', text: 'Hiding a section keeps everything saved in it.' }),
        ...SECTIONS.flatMap(cat => {
          const items = itemsOf(cat);
          return [el('h3', { text: cat[1] }), ...items.map(([key, label], i) => el('div', { class: 'set-row' }, [
            el('span', { class: 'grow', text: label }),
            el('button', { type: 'button', class: 'icon-btn', text: '↑', disabled: i === 0, 'aria-label': `Move ${label} up`, onclick: () => shift(cat, i, -1) }),
            el('button', { type: 'button', class: 'icon-btn', text: '↓', disabled: i === items.length - 1, 'aria-label': `Move ${label} down`, onclick: () => shift(cat, i, 1) }),
            el('button', { type: 'button', class: 'text-btn', disabled: FIXED.includes(key), text: FIXED.includes(key) ? 'Always on' : nav.hidden.includes(key) ? 'Show' : 'Hide', onclick: () => {
              nav.hidden = nav.hidden.includes(key) ? nav.hidden.filter(k => k !== key) : nav.hidden.concat(key); saveNav(); show();
            } }),
          ]))];
        }),
      ]),
      el('section', { class: 'card' }, [
        el('h2', { text: 'Your data' }),
        el('p', { class: 'muted small', text: 'Everything stays on this iPad. Export a backup now and then and keep it in Files.' }),
        el('div', { class: 'dialog-actions wrap' }, [
          el('button', { type: 'button', class: 'pill-btn', text: 'Backup & storage', onclick: press('#openBackup') }),
          el('button', { type: 'button', class: 'pill-btn ghost', text: 'Passcode lock', onclick: press('#openLock') }),
          el('button', { type: 'button', class: 'pill-btn ghost', text: 'Journal topics', onclick: press('#openTopics') }),
          el('button', { type: 'button', class: 'pill-btn ghost', text: 'Calendar types', onclick: press('#calTypesBtn') }),
        ]),
      ]),
    ]));
  }
  function shift(cat, i, dir) {
    const keys = itemsOf(cat).map(x => x[0]);
    [keys[i], keys[i + dir]] = [keys[i + dir], keys[i]];
    nav.order = { ...nav.order, [cat[0]]: keys };
    saveNav(); show();
  }
  return { load, show, mark };
})();
