/* Daywell Calendar: an editable month calendar for upkeep days, appointments,
 * life events and things to remember. Modeled on Creator HQ's content calendar:
 * a "+" on every day opens a menu of types; tap any item to edit it. */
DW.calendar = (() => {
  const { $, el, uid, errText } = DW;

  const DEFAULT_KINDS = [
    { key: 'maintenance', label: 'Maintenance day', icon: '🧴', color: '#c0643f' },
    { key: 'lashes', label: 'Lash day', icon: '👁️', color: '#8b5cf6' },
    { key: 'brows', label: 'Brow day', icon: '✨', color: '#d97706' },
    { key: 'hair', label: 'Hair day', icon: '💇🏾‍♀️', color: '#db2777' },
    { key: 'nails', label: 'Nail day', icon: '💅🏾', color: '#e11d48' },
    { key: 'appointment', label: 'Appointment', icon: '🩺', color: '#0284c7' },
    { key: 'life', label: 'Life event', icon: '🎉', color: '#16a34a' },
    { key: 'reminder', label: 'Remember', icon: '📌', color: '#64748b' },
  ];
  // Added in v11. People who already have saved types get these once, after their own.
  const NEW_KINDS = [
    { key: 'work', label: 'Work', icon: '💼', color: '#64748b' },
    { key: 'layover', label: 'Layover', icon: '🛏️', color: '#8b5cf6' },
    { key: 'travel', label: 'Travel day', icon: '✈️', color: '#0284c7' },
    { key: 'dayoff', label: 'Day off', icon: '🌷', color: '#16a34a' },
    { key: 'fitness', label: 'Fitness', icon: '🏋🏾‍♀️', color: '#0d9488' },
    { key: 'social', label: 'Social', icon: '🥂', color: '#db2777' },
    { key: 'content', label: 'Content creation', icon: '🎬', color: '#8b5cf6' },
    { key: 'money', label: 'Money deadline', icon: '💵', color: '#16a34a' },
    { key: 'birthday', label: 'Birthday', icon: '🎂', color: '#e11d48' },
  ];
  const VIEWS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year'], ['agenda', 'Agenda']];
  const COLORS = [
    ['#c0643f', 'Clay'], ['#e11d48', 'Rose'], ['#db2777', 'Pink'], ['#8b5cf6', 'Purple'],
    ['#0284c7', 'Blue'], ['#0d9488', 'Teal'], ['#16a34a', 'Green'], ['#d97706', 'Amber'], ['#64748b', 'Slate'],
  ];
  const REPEATS = [
    ['none', 'Does not repeat'], ['weekly', 'Every week'], ['2weeks', 'Every 2 weeks'],
    ['3weeks', 'Every 3 weeks'], ['4weeks', 'Every 4 weeks'], ['monthly', 'Every month'], ['yearly', 'Every year'],
  ];
  const STEP_DAYS = { weekly: 7, '2weeks': 14, '3weeks': 21, '4weeks': 28 };
  const FALLBACK_KIND = { key: '', label: 'Event', icon: '📌', color: '#64748b' };

  const cal = {
    hooks: null,
    view: localStorage.getItem('daywell.calView') || 'month',
    hidden: [],      // types (and '@tasks', '@wins') switched off in the calendar
    wins: [],
    kinds: [...DEFAULT_KINDS, ...NEW_KINDS].map(k => ({ ...k, archived: false })),
    events: [],
    month: null,     // Date: first of shown month
    selected: null,  // "YYYY-MM-DD"
    editing: null,   // { ev, date } while the editor is open
    loaded: false,
  };

  // ---------- data ----------
  function normalizeEvent(e) {
    return {
      id: typeof e.id === 'string' ? e.id : uid(),
      schema: 1,
      title: typeof e.title === 'string' ? e.title : '',
      kind: typeof e.kind === 'string' ? e.kind : 'reminder',
      date: DW.isDayId(e.date) ? e.date : DW.todayId(),
      time: typeof e.time === 'string' ? e.time : '',
      repeat: REPEATS.some(r => r[0] === e.repeat) ? e.repeat : 'none',
      endDate: DW.isDayId(e.endDate) && e.endDate > e.date ? e.endDate : '',
      endTime: typeof e.endTime === 'string' ? e.endTime : '',
      until: DW.isDayId(e.until) ? e.until : '',
      skips: Array.isArray(e.skips) ? e.skips.filter(DW.isDayId) : [],
      notes: typeof e.notes === 'string' ? e.notes : '',
      updatedAt: e.updatedAt || null,
    };
  }

  async function load() {
    const [kindsRec, events, filters, wins] = await Promise.all([DB.get('settings', 'eventKinds'), DB.all('events'), DB.get('settings', 'calFilters'), DB.all('wins')]);
    cal.hidden = filters && Array.isArray(filters.hidden) ? filters.hidden : [];
    cal.wins = wins;
    if (kindsRec && Array.isArray(kindsRec.list) && kindsRec.list.length) {
      cal.kinds = kindsRec.list.filter(k => k && typeof k.key === 'string').map(k => ({
        key: k.key, label: k.label || 'Untitled', icon: k.icon || '📌', color: k.color || '#64748b', archived: !!k.archived,
      }));
      if (!(kindsRec.schema >= 2)) {
        for (const k of NEW_KINDS) if (!cal.kinds.some(x => x.key === k.key)) cal.kinds.push({ ...k, archived: false });
      }
    }
    cal.events = (events || []).map(normalizeEvent);
    cal.loaded = true;
  }

  const saveKinds = () => DB.put('settings', { key: 'eventKinds', schema: 2, list: cal.kinds });
  const kindOf = (key) => cal.kinds.find(k => k.key === key) || FALLBACK_KIND;
  const activeKinds = () => cal.kinds.filter(k => !k.archived);
  const titleOf = (ev) => ev.title.trim() || kindOf(ev.kind).label;

  // Every date an event lands on between from..to (inclusive).
  function occurrences(ev, from, to) {
    const out = [];
    const skips = new Set(ev.skips);
    const end = ev.until && ev.until < to ? ev.until : to;
    const push = (d) => { if (d >= from && d <= end && d >= ev.date && !skips.has(d)) out.push(d); };
    if (ev.repeat === 'none') { push(ev.date); return out; }

    const step = STEP_DAYS[ev.repeat];
    if (step) {
      let d = ev.date;
      if (d < from) {
        const gap = Math.round((DW.dateOf(from) - DW.dateOf(d)) / 86400000);
        d = DW.addDays(d, Math.floor(gap / step) * step);
      }
      for (let i = 0; d <= end && i < 1000; i++, d = DW.addDays(d, step)) push(d);
      return out;
    }

    const start = DW.dateOf(ev.date);
    const dom = start.getDate();
    const monthly = ev.repeat === 'monthly';
    const fromD = DW.dateOf(from);
    let k = monthly
      ? Math.max(0, (fromD.getFullYear() - start.getFullYear()) * 12 + fromD.getMonth() - start.getMonth() - 1)
      : Math.max(0, fromD.getFullYear() - start.getFullYear() - 1);
    for (let i = 0; i < 400; i++, k++) {
      const y = monthly ? start.getFullYear() : start.getFullYear() + k;
      const m = monthly ? start.getMonth() + k : start.getMonth();
      const last = new Date(y, m + 1, 0).getDate(); // e.g. the 31st falls back to the 30th
      const d = DW.idOf(new Date(y, m, Math.min(dom, last)));
      if (d > end) break;
      push(d);
    }
    return out;
  }

  function entries(from, to) {
    const out = [];
    for (const ev of cal.events) {
      // An event can last several days: find starts early enough, then list each day it covers.
      const span = ev.endDate ? Math.round((DW.dateOf(ev.endDate) - DW.dateOf(ev.date)) / 86400000) : 0;
      for (const start of occurrences(ev, DW.addDays(from, -span), to)) {
        for (let i = 0; i <= span; i++) {
          const date = DW.addDays(start, i);
          if (date >= from && date <= to) out.push({ ev, date, start, part: span ? `${i + 1}/${span + 1}` : '' });
        }
      }
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1
      : (a.ev.time || '99') < (b.ev.time || '99') ? -1 : (a.ev.time || '99') > (b.ev.time || '99') ? 1
      : titleOf(a.ev).localeCompare(titleOf(b.ev))));
  }

  // ---------- rendering ----------
  function chip(entry, full) {
    const k = kindOf(entry.ev.kind);
    return el('button', {
      class: 'echip' + (full ? ' full' : ''), style: `--c:${k.color}`, type: 'button',
      title: titleOf(entry.ev),
      onclick: (e) => { e.stopPropagation(); openEditor(entry.ev, entry.start); },
    }, [
      el('span', { class: 'echip-icon', text: k.icon }),
      el('span', { class: 'echip-text' }, [
        entry.ev.time ? el('span', { class: 'echip-time', text: DW.fmtTime(entry.ev.time) + (full && entry.ev.endTime ? ' – ' + DW.fmtTime(entry.ev.endTime) : '') + ' ' }) : null,
        titleOf(entry.ev),
        entry.part ? el('span', { class: 'echip-rep', text: ` (${entry.part})` }) : null,
        full && entry.ev.repeat !== 'none' ? el('span', { class: 'echip-rep', text: ' ↻' }) : null,
      ]),
    ]);
  }

  // ---------- what shows on the calendar ----------
  const shown = (key) => !cal.hidden.includes(key);
  const visible = (from, to) => entries(from, to).filter(e => shown(e.ev.kind));
  // Tasks and wins are read from their own sections, never copied, so nothing is duplicated.
  function linked(id, full) {
    const row = (icon, title, color, fn) => el('button', { type: 'button', class: 'echip' + (full ? ' full' : ''), style: `--c:${color}`, title,
      onclick: (e) => { e.stopPropagation(); fn(); } }, [el('span', { class: 'echip-icon', text: icon }), el('span', { class: 'echip-text', text: title })]);
    return [
      ...(shown('@tasks') ? cal.hooks.tasksFor(id).map(t => row(t.done ? '✓' : '○', t.title || 'Untitled', 'var(--accent)', () => cal.hooks.openDay(id, 'tasks'))) : []),
      ...(shown('@wins') ? cal.wins.filter(w => w.date === id).map(w => row('🏆', w.title || 'A win', '#d97706', () => cal.hooks.openWins())) : []),
    ];
  }

  async function toggleShown(key) {
    cal.hidden = shown(key) ? cal.hidden.concat(key) : cal.hidden.filter(k => k !== key);
    render();
    try { await DB.put('settings', { key: 'calFilters', schema: 1, hidden: cal.hidden }); } catch (err) { alert('Not saved: ' + errText(err)); }
  }

  function renderControls() {
    $('#calViews').replaceChildren(...VIEWS.map(([v, label]) => el('button', { type: 'button', 'aria-pressed': String(cal.view === v), text: label, onclick: () => setView(v) })));
    const pill = (key, text) => el('button', { type: 'button', class: 'filter-pill', 'aria-pressed': String(shown(key)), text, onclick: () => toggleShown(key) });
    $('#calShowList').replaceChildren(pill('@tasks', '☑︎ Tasks'), pill('@wins', '🏆 Wins'), ...activeKinds().map(k => pill(k.key, `${k.icon} ${k.label}`)));
    const off = cal.hidden.filter(k => k[0] === '@' || activeKinds().some(x => x.key === k)).length;
    $('#calShowLabel').textContent = off ? `Showing some categories (${off} hidden)` : 'Choose what shows';
  }

  function setView(v) {
    cal.view = v;
    localStorage.setItem('daywell.calView', v);
    // Coming from another month: start the closer views there, not on an off-screen day.
    if (cal.month && cal.selected && !cal.selected.startsWith(DW.idOf(cal.month).slice(0, 7))) cal.selected = DW.idOf(cal.month);
    render();
  }

  const weekFrom = (id) => DW.addDays(id, -DW.dateOf(id).getDay());
  function dayRow(id) {
    const d = DW.dateOf(id);
    const items = visible(id, id).map(e => chip(e, true)).concat(linked(id, true));
    return el('div', { class: 'week-day' + (id === DW.todayId() ? ' now' : '') }, [
      el('button', { type: 'button', 'aria-label': 'Open ' + DW.longDate(id), onclick: () => { cal.selected = id; setMonthTo(id); setView('day'); } }, [
        d.toLocaleDateString(undefined, { weekday: 'short' }), el('b', { text: String(d.getDate()) }), d.toLocaleDateString(undefined, { month: 'short' })]),
      el('div', { class: 'echip-list' }, items.length ? items : el('p', { class: 'muted small', text: 'Open' })),
      el('button', { class: 'madd', type: 'button', text: '+', 'aria-label': 'Add on ' + DW.longDate(id), onclick: () => openKindPicker(id) }),
    ]);
  }
  const setMonthTo = (id) => { const d = DW.dateOf(id); cal.month = new Date(d.getFullYear(), d.getMonth(), 1); };

  function renderAlt() {
    const box = $('#calAlt');
    if (cal.view === 'week') {
      const s = weekFrom(cal.selected);
      box.replaceChildren(el('div', { class: 'week-list' }, Array.from({ length: 7 }, (_, i) => dayRow(DW.addDays(s, i)))));
    } else if (cal.view === 'agenda') {
      const days = Array.from({ length: 30 }, (_, i) => DW.addDays(cal.selected, i))
        .filter(id => visible(id, id).length || linked(id, true).length);
      box.replaceChildren(el('div', { class: 'week-list' }, days.length ? days.map(dayRow) : el('p', { class: 'empty-state', text: 'Nothing planned in these 30 days.' })));
    } else if (cal.view === 'year') {
      const y = cal.month.getFullYear(), today = DW.todayId();
      const busy = new Set(visible(`${y}-01-01`, `${y}-12-31`).map(e => e.date));
      box.replaceChildren(el('div', { class: 'year-grid' }, Array.from({ length: 12 }, (_, m) => {
        const first = new Date(y, m, 1), n = new Date(y, m + 1, 0).getDate();
        return el('button', { type: 'button', class: 'year-month', onclick: () => { cal.month = first; cal.selected = DW.idOf(first); setView('month'); } }, [
          el('h3', { text: first.toLocaleDateString(undefined, { month: 'long' }) }),
          el('div', { class: 'year-days' }, [...Array.from({ length: first.getDay() }, () => el('span')), ...Array.from({ length: n }, (_, i) => {
            const id = DW.idOf(new Date(y, m, i + 1));
            return el('span', { class: id === today ? 'now' : busy.has(id) ? 'has' : '', text: String(i + 1) });
          })]),
        ]);
      })));
    } else box.replaceChildren();
  }

  function titleText() {
    if (cal.view === 'day') return DW.longDate(cal.selected);
    if (cal.view === 'year') return String(cal.month.getFullYear());
    if (cal.view === 'week') { const s = weekFrom(cal.selected); return `${DW.shortDate(s)} – ${DW.shortDate(DW.addDays(s, 6))}`; }
    if (cal.view === 'agenda') return `${DW.shortDate(cal.selected)} – ${DW.shortDate(DW.addDays(cal.selected, 29))}`;
    return DW.monthTitle(cal.month);
  }

  function render() {
    if (!cal.loaded) return;
    if (!cal.month) { const t = DW.dateOf(DW.todayId()); cal.month = new Date(t.getFullYear(), t.getMonth(), 1); }
    if (!cal.selected) cal.selected = DW.todayId();
    if (!VIEWS.some(v => v[0] === cal.view)) cal.view = 'month';
    $('#calLayout').dataset.view = cal.view;
    $('#calMainTitle').textContent = titleText();
    renderControls();
    renderAlt();
    renderMonth();
    renderDayPanel();
    renderUpcoming();
  }

  function renderMonth() {
    const m = cal.month;
    const grid = $('#monthGrid');
    grid.replaceChildren();
    const base = new Date(2023, 0, 1); // a Sunday
    for (let i = 0; i < 7; i++) {
      const d = new Date(base); d.setDate(base.getDate() + i);
      grid.append(el('div', { class: 'mhead', text: d.toLocaleDateString(undefined, { weekday: 'short' }) }));
    }
    const start = new Date(m); start.setDate(1 - m.getDay());
    const lastOfMonth = new Date(m.getFullYear(), m.getMonth() + 1, 0);
    const weeks = Math.ceil((lastOfMonth.getDate() + m.getDay()) / 7);
    const from = DW.idOf(start);
    const to = DW.addDays(from, weeks * 7 - 1);
    const all = visible(from, to);
    const today = DW.todayId();
    for (let i = 0; i < weeks * 7; i++) {
      const id = DW.addDays(from, i);
      const d = DW.dateOf(id);
      const items = all.filter(e => e.date === id).map(e => chip(e, false)).concat(linked(id, false));
      const cls = ['mcell',
        d.getMonth() !== m.getMonth() ? 'other' : '',
        id === today ? 'today' : '',
        id === cal.selected ? 'selected' : '',
        id < today ? 'past' : ''].join(' ');
      const cell = el('div', { class: cls, onclick: () => select(id) }, [
        el('div', { class: 'mcell-head' }, [
          el('button', { class: 'mdate', type: 'button', text: String(d.getDate()), 'aria-label': DW.longDate(id), onclick: (e) => { e.stopPropagation(); select(id); } }),
          cal.hooks.hasPage(id) ? el('span', { class: 'mjournal', title: 'Journal written', text: '✎' }) : null,
          el('button', { class: 'madd', type: 'button', text: '+', 'aria-label': 'Add on ' + DW.longDate(id), onclick: (e) => { e.stopPropagation(); openKindPicker(id); } }),
        ]),
        ...items.slice(0, 3),
        items.length > 3 ? el('button', { class: 'more-link', type: 'button', text: `+${items.length - 3} more`, onclick: (e) => { e.stopPropagation(); select(id); } }) : null,
      ]);
      grid.append(cell);
    }
  }

  function select(id) {
    cal.selected = id;
    renderMonth();
    renderDayPanel();
    if (window.matchMedia('(max-width: 1099px)').matches) $('#calDayPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  let panelToken = 0;
  async function renderDayPanel() {
    const id = cal.selected;
    const token = ++panelToken;
    const panel = $('#calDayPanel');
    const items = visible(id, id);
    let day = null;
    try { day = await cal.hooks.getDay(id); } catch (_) { /* show the rest anyway */ }
    let routineDone = [];
    try { if (DW.routines) routineDone = await DW.routines.summaryFor(id); } catch (_) { /* optional */ }
    let meals = [], moves = [];
    try { [meals, moves] = await Promise.all([DW.meals.summaryFor(id), DW.fitness.summaryFor(id)]); } catch (_) { /* optional */ }
    if (token !== panelToken) return;

    const topicNames = day ? day.checkedTopics.map(cal.hooks.topicName).filter(Boolean) : [];
    const text = day && day.text.trim() ? day.text.trim().replace(/\f/g, '\n\n') : '';
    const hasInk = cal.hooks.hasInk(id);
    const tasks = day ? day.tasks : [];

    panel.replaceChildren(...[
      el('div', { class: 'cal-day-head' }, [
        el('div', {}, [el('h2', { text: DW.longDate(id) }), el('span', { class: 'muted small', text: DW.relDay(id) })]),
        el('button', { class: 'pill-btn', type: 'button', text: '+ Add', onclick: () => openKindPicker(id) }),
      ]),
      el('h3', { class: 'panel-label', text: 'On the calendar' }),
      items.length
        ? el('div', { class: 'echip-list' }, items.map(e => {
            const wrap = el('div', { class: 'event-row' }, [chip(e, true)]);
            if (e.ev.notes.trim()) wrap.append(el('p', { class: 'event-notes', text: e.ev.notes.trim() }));
            return wrap;
          }))
        : el('p', { class: 'muted small', text: 'Nothing scheduled. Tap + Add for a maintenance day, appointment, or something to remember.' }),

      el('h3', { class: 'panel-label', text: 'Journal' }),
      text || hasInk
        ? el('div', { class: 'journal-peek' }, [
            text ? el('p', { class: 'peek-text', text: text.length > 280 ? text.slice(0, 280) + '…' : text }) : null,
            hasInk ? el('p', { class: 'muted small', text: '✎ Has handwriting' }) : null,
          ])
        : el('p', { class: 'muted small', text: 'No journal for this day yet.' }),
      topicNames.length ? el('div', { class: 'chips small-chips' }, topicNames.map(n => el('span', { class: 'chip static', text: n }))) : null,
      el('button', { class: 'text-btn', type: 'button', text: text || hasInk ? 'Read / open this journal page →' : 'Write in this day’s journal →',
        onclick: () => cal.hooks.openDay(id, 'write') }),

      el('h3', { class: 'panel-label', text: 'Tasks' }),
      tasks.length
        ? el('ul', { class: 'peek-tasks' }, tasks.map(t => el('li', { class: t.done ? 'done' : '', text: (t.done ? '✓ ' : '○ ') + (t.title || 'Untitled') })))
        : el('p', { class: 'muted small', text: 'No tasks for this day.' }),
      el('button', { class: 'text-btn', type: 'button', text: 'Open tasks →', onclick: () => cal.hooks.openDay(id, 'tasks') }),

      routineDone.length ? el('h3', { class: 'panel-label', text: 'Routines' }) : null,
      routineDone.length ? el('div', { class: 'chips small-chips' }, routineDone.map(n => el('span', { class: 'chip static', text: n }))) : null,
      ...[['Meals', meals], ['Movement', moves]].flatMap(([label, list]) => (list.length ? [el('h3', { class: 'panel-label', text: label }), el('div', { class: 'chips small-chips' }, list.map(n => el('span', { class: 'chip static', text: n })))] : [])),
    ].filter(Boolean)); // replaceChildren would print an empty item as "null"
  }

  function renderUpcoming() {
    const today = DW.todayId();
    const list = visible(today, DW.addDays(today, 60)).slice(0, 12);
    const box = $('#calUpcoming');
    box.replaceChildren(
      el('h3', { class: 'panel-label', text: 'Coming up (next 60 days)' }),
      list.length
        ? el('div', { class: 'upcoming-list' }, list.map(e => el('div', { class: 'upcoming-row' }, [
            el('button', { class: 'up-date', type: 'button', text: DW.relDay(e.date), onclick: () => jumpTo(e.date) }),
            chip(e, true),
          ])))
        : el('p', { class: 'muted small', text: 'Nothing coming up.' }),
    );
  }

  function jumpTo(id) {
    const d = DW.dateOf(id);
    cal.month = new Date(d.getFullYear(), d.getMonth(), 1);
    cal.selected = id;
    render();
  }

  function stepMonth(n) {
    const jump = { day: 1, week: 7, agenda: 30 }[cal.view];
    if (jump) { cal.selected = DW.addDays(cal.selected, n * jump); setMonthTo(cal.selected); render(); return; }
    cal.month = new Date(cal.month.getFullYear() + (cal.view === 'year' ? n : 0), cal.month.getMonth() + (cal.view === 'year' ? 0 : n), 1);
    render();
  }

  // ---------- add: type picker ----------
  function openKindPicker(date) {
    cal.pickDate = date;
    $('#kindPickerTitle').textContent = 'Add on ' + DW.shortDate(date);
    const list = $('#kindPickerList');
    list.replaceChildren(...activeKinds().map(k => el('button', {
      class: 'kind-option', type: 'button', style: `--c:${k.color}`,
      onclick: () => { $('#kindPicker').close(); openEditor(null, date, k.key); },
    }, [el('span', { class: 'kind-icon', text: k.icon }), el('span', { text: k.label })])));
    $('#kindPicker').showModal();
  }

  // ---------- editor ----------
  function fillKindSelect(selected) {
    const sel = $('#evKind');
    const kinds = cal.kinds.filter(k => !k.archived || k.key === selected);
    sel.replaceChildren(...kinds.map(k => el('option', { value: k.key, text: `${k.icon} ${k.label}` })));
    if (!kinds.some(k => k.key === selected)) sel.append(el('option', { value: selected, text: '📌 Event' }));
    sel.value = selected;
  }

  function openEditor(ev, date, kindKey) {
    const isNew = !ev;
    const rec = ev || normalizeEvent({ id: uid(), kind: kindKey || 'reminder', date, repeat: 'none' });
    cal.editing = { ev: rec, date: date || rec.date, isNew };
    $('#eventDialogTitle').textContent = isNew ? 'New: ' + kindOf(rec.kind).label : 'Edit';
    fillKindSelect(rec.kind);
    $('#evTitle').value = rec.title;
    $('#evTitle').placeholder = kindOf(rec.kind).label;
    $('#evDate').value = rec.date;
    $('#evTime').value = rec.time;
    $('#evEndDate').value = rec.endDate;
    $('#evEndTime').value = rec.endTime;
    $('#evRepeat').value = rec.repeat;
    $('#evUntil').value = rec.until;
    $('#evNotes').value = rec.notes;
    $('#evMsg').textContent = '';
    updateEditorRepeatUi();
    $('#evDelete').hidden = isNew;
    $('#eventDialog').showModal();
  }

  function updateEditorRepeatUi() {
    const repeating = $('#evRepeat').value !== 'none';
    $('#evUntilWrap').hidden = !repeating;
    const ed = cal.editing;
    const existingRepeat = ed && !ed.isNew && ed.ev.repeat !== 'none';
    $('#evDeleteOne').hidden = !existingRepeat;
    $('#evDelete').textContent = existingRepeat ? 'Delete all repeats' : 'Delete';
    $('#evRepeatNote').hidden = !existingRepeat;
  }

  async function saveEditor() {
    const ed = cal.editing;
    if (!ed) return;
    const date = $('#evDate').value;
    if (!DW.isDayId(date)) { $('#evMsg').textContent = '⚠︎ Pick a date.'; return; }
    const endDate = $('#evEndDate').value;
    if (endDate && endDate < date) { $('#evMsg').textContent = '⚠︎ The last day is before the first day.'; return; }
    const time = $('#evTime').value || '', endTime = time ? $('#evEndTime').value || '' : '';
    if (endTime && endTime < time && !(endDate > date)) { $('#evMsg').textContent = '⚠︎ The end time is before the start time.'; return; }
    const repeat = $('#evRepeat').value;
    const until = repeat !== 'none' && DW.isDayId($('#evUntil').value) ? $('#evUntil').value : '';
    if (until && until < date) { $('#evMsg').textContent = '⚠︎ “Repeat until” is before the start date.'; return; }
    const rec = normalizeEvent({
      ...ed.ev,
      kind: $('#evKind').value,
      title: $('#evTitle').value.trim(),
      date,
      time,
      endTime,
      endDate,
      repeat,
      until,
      notes: $('#evNotes').value,
      skips: repeat === 'none' ? [] : ed.ev.skips,
      updatedAt: new Date().toISOString(),
    });
    try {
      await DB.put('events', rec);
      const i = cal.events.findIndex(e => e.id === rec.id);
      if (i >= 0) cal.events[i] = rec; else cal.events.push(rec);
      cal.editing = null;
      $('#eventDialog').close();
      if (ed.isNew) jumpTo(date); else render();
    } catch (err) {
      $('#evMsg').textContent = '⚠︎ Not saved: ' + errText(err);
    }
  }

  async function deleteEvent(onlyThisDay) {
    const ed = cal.editing;
    if (!ed || ed.isNew) return;
    const name = titleOf(ed.ev);
    try {
      if (onlyThisDay) {
        if (!confirm(`Remove “${name}” on ${DW.shortDate(ed.date)} only? Other repeats stay.`)) return;
        const rec = { ...ed.ev, skips: [...new Set([...ed.ev.skips, ed.date])], updatedAt: new Date().toISOString() };
        await DB.put('events', rec);
        cal.events = cal.events.map(e => (e.id === rec.id ? rec : e));
      } else {
        const what = ed.ev.repeat !== 'none' ? `“${name}” and all its repeats` : `“${name}”`;
        if (!confirm(`Delete ${what}?`)) return;
        await DB.remove('events', ed.ev.id);
        cal.events = cal.events.filter(e => e.id !== ed.ev.id);
      }
      cal.editing = null;
      $('#eventDialog').close();
      render();
    } catch (err) {
      $('#evMsg').textContent = '⚠︎ ' + errText(err);
    }
  }

  // ---------- types editor ----------
  function renderKindsEditor() {
    const list = $('#kindEditList');
    list.replaceChildren();
    for (const k of cal.kinds.filter(x => !x.archived)) {
      const icon = el('input', { class: 'kind-icon-input', type: 'text', maxlength: '8', 'aria-label': 'Emoji' });
      icon.value = k.icon;
      icon.addEventListener('change', () => { k.icon = icon.value.trim() || '📌'; persistKinds(); });
      const label = el('input', { type: 'text', 'aria-label': 'Type name' });
      label.value = k.label;
      label.addEventListener('change', () => { k.label = label.value.trim() || 'Untitled'; persistKinds(); });
      const color = el('select', { 'aria-label': 'Color' }, COLORS.map(([hex, name]) => el('option', { value: hex, text: name })));
      if (!COLORS.some(c => c[0] === k.color)) color.prepend(el('option', { value: k.color, text: 'Current' }));
      color.value = k.color;
      const dot = el('span', { class: 'color-dot', style: `background:${k.color}` });
      color.addEventListener('change', () => { k.color = color.value; dot.style.background = k.color; persistKinds(); });
      list.append(el('li', {}, [icon, label, dot, color,
        el('button', { type: 'button', class: 'text-btn danger', text: 'Remove',
          onclick: () => { k.archived = true; persistKinds(); renderKindsEditor(); } })]));
    }
    const removed = cal.kinds.filter(x => x.archived);
    const arch = $('#kindArchived');
    arch.replaceChildren(...removed.map(k => el('li', {}, [
      el('span', { class: 'label', text: `${k.icon} ${k.label}` }),
      el('button', { type: 'button', class: 'text-btn', text: 'Restore', onclick: () => { k.archived = false; persistKinds(); renderKindsEditor(); } }),
    ])));
    $('#kindArchivedWrap').hidden = !removed.length;
  }

  async function persistKinds() {
    try { await saveKinds(); render(); } catch (err) { alert('Couldn’t save types: ' + errText(err)); }
  }

  function addKind() {
    const name = $('#newKindName').value.trim();
    if (!name) return;
    const icon = $('#newKindIcon').value.trim() || '⭐';
    const used = new Set(cal.kinds.map(k => k.color));
    const color = (COLORS.find(c => !used.has(c[0])) || COLORS[0])[0];
    cal.kinds.push({ key: uid(), label: name, icon, color, archived: false });
    $('#newKindName').value = '';
    $('#newKindIcon').value = '';
    persistKinds();
    renderKindsEditor();
  }

  function openKindsEditor() {
    if ($('#kindPicker').open) $('#kindPicker').close();
    renderKindsEditor();
    $('#kindsDialog').showModal();
  }

  // ---------- setup ----------
  function init(hooks) {
    cal.hooks = hooks;
    $('#evRepeat').replaceChildren(...REPEATS.map(([v, t]) => el('option', { value: v, text: t })));
    $('#calPrevMonth').addEventListener('click', () => stepMonth(-1));
    $('#calNextMonth').addEventListener('click', () => stepMonth(1));
    $('#calTodayBtn').addEventListener('click', () => jumpTo(DW.todayId()));
    $('#calAddBtn').addEventListener('click', () => openKindPicker(cal.selected || DW.todayId()));
    $('#calTypesBtn').addEventListener('click', openKindsEditor);
    $('#manageKindsBtn').addEventListener('click', openKindsEditor);
    $('#evRepeat').addEventListener('change', updateEditorRepeatUi);
    $('#evKind').addEventListener('change', () => { $('#evTitle').placeholder = kindOf($('#evKind').value).label; });
    $('#evSave').addEventListener('click', saveEditor);
    $('#evDelete').addEventListener('click', () => deleteEvent(false));
    $('#evDeleteOne').addEventListener('click', () => deleteEvent(true));
    $('#eventDialog').addEventListener('close', () => { cal.editing = null; });
    $('#addKindBtn').addEventListener('click', addKind);
    $('#newKindName').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addKind(); } });
  }

  // Wins can change in their own section, so re-read them when the calendar opens.
  async function show() {
    render();
    try { cal.wins = await DB.all('wins'); render(); } catch (_) { /* keep what we have */ }
  }
  const focus = (id) => { cal.selected = id; setMonthTo(id); if (cal.view === 'year' || cal.view === 'agenda') cal.view = 'day'; };

  // From other sections: save one simple event.
  async function create(x) {
    const ev = normalizeEvent({ ...x, id: uid(), updatedAt: new Date().toISOString() });
    await DB.put('events', ev);
    cal.events.push(ev);
    return ev;
  }

  return { init, create, load, show, focus, addOn: openKindPicker, render, entries, occurrences, kindOf, titleOf };
})();
