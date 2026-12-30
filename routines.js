/* Daywell Hobbies & Routines: daily and weekly checklists.
 * Two kinds of routine:
 *   check  - a simple checkbox (vitamins, a hobby). Weekly ones can ask for "3 times a week".
 *   amount - type an amount toward a target (64 oz water, 100 g protein, 150 min exercise a week).
 * Logs are saved per day as "YYYY-MM-DD|routineId" with a copy of the target at the time,
 * so changing a routine later never rewrites your history. No streaks, no guilt. */
DW.routines = (() => {
  const { $, el, uid, errText, addDays, todayId, dateOf, idOf, shortDate } = DW;

  const r = {
    loaded: false,
    list: [],
    logs: new Map(), // "date|routineId" -> log, for the week on screen
    date: todayId(),
    editing: null,
    hooks: null,
    pool: null,
  };

  // Weeks run Monday to Sunday.
  const weekStart = (id) => { const d = dateOf(id); const back = (d.getDay() + 6) % 7; return addDays(id, -back); };
  const weekDays = (id) => { const s = weekStart(id); return Array.from({ length: 7 }, (_, i) => addDays(s, i)); };
  const logId = (date, rid) => `${date}|${rid}`;
  const fmt = (n) => (Math.round(n * 10) / 10).toLocaleString();

  function norm(x) {
    const kind = x.kind === 'amount' ? 'amount' : 'check';
    return {
      id: typeof x.id === 'string' ? x.id : uid(), schema: 1,
      name: typeof x.name === 'string' ? x.name : 'Routine', emoji: typeof x.emoji === 'string' ? x.emoji : '✓',
      kind, freq: x.freq === 'weekly' ? 'weekly' : 'daily',
      target: Math.max(kind === 'amount' ? 0.1 : 1, Number(x.target) || 1),
      unit: typeof x.unit === 'string' ? x.unit : '',
      step: Math.max(0.1, Number(x.step) || 1),
      order: Number(x.order) || 0, archived: !!x.archived,
    };
  }

  const active = () => r.list.filter(x => !x.archived).sort((a, b) => a.order - b.order);

  async function load() {
    r.list = (await DB.all('routines')).map(norm);
    r.loaded = true;
  }

  async function loadWeek() {
    const days = weekDays(r.date);
    // ids sort by date first, so one range query gets the whole week.
    const logs = await DB.range('routineLogs', days[0] + '|', days[6] + '|￿');
    r.logs = new Map(logs.map(l => [l.id, l]));
  }

  const value = (date, rid) => { const l = r.logs.get(logId(date, rid)); return l ? Number(l.value) || 0 : 0; };
  const weekTotal = (rt) => weekDays(r.date).reduce((s, d) => s + value(d, rt.id), 0);

  // How far along a routine is, 0..1, for the selected day (daily) or week (weekly).
  function progress(rt) {
    const v = rt.freq === 'daily' ? value(r.date, rt.id) : weekTotal(rt);
    const target = rt.kind === 'check' && rt.freq === 'daily' ? 1 : rt.target;
    return { v, target, frac: Math.min(1, v / target), done: v >= target };
  }

  // ---------- saving ----------
  async function setValue(rt, date, v) {
    v = Math.max(0, Math.round(v * 100) / 100);
    const id = logId(date, rt.id);
    try {
      if (v === 0) {
        await DB.remove('routineLogs', id);
        r.logs.delete(id);
      } else {
        const rec = { id, schema: 1, date, routineId: rt.id, value: v, target: rt.target, unit: rt.unit, updatedAt: new Date().toISOString() };
        await DB.put('routineLogs', rec);
        r.logs.set(id, rec);
      }
      render();
      r.hooks.changed();
    } catch (err) { alert('Couldn’t save: ' + errText(err)); }
  }

  // ---------- rendering ----------
  async function show() {
    try {
      if (!r.loaded) await load();
      await loadWeek();
    } catch (err) {
      $('#routineList').replaceChildren(el('p', { class: 'error-text', text: '⚠︎ Couldn’t load routines: ' + errText(err) }));
      return;
    }
    render();
  }

  function render() {
    const isToday = r.date === todayId();
    $('#rtDate').textContent = isToday ? 'Today' : shortDate(r.date);
    $('#rtToday').hidden = isToday;
    const days = weekDays(r.date);
    $('#rtWeekLabel').textContent = `Week of ${shortDate(days[0])} – ${shortDate(days[6])}`;

    const list = active();
    const daily = list.filter(x => x.freq === 'daily');
    const weekly = list.filter(x => x.freq === 'weekly');
    renderSummary(daily, weekly);

    if (!list.length) {
      $('#routineList').replaceChildren(el('div', { class: 'empty-state' }, [
        el('p', { class: 'big', text: '🌱' }),
        el('p', { text: 'Add the things you want to do regularly. Some can be a simple check (vitamins, reading); others can track an amount (water, protein, minutes of exercise).' }),
        el('div', { class: 'suggest-row' }, STARTERS.map(starterBtn)),
        el('button', { type: 'button', class: 'pill-btn', text: '+ Make my own', onclick: () => openEditor(null) }),
      ]));
      return;
    }
    const have = new Set(r.list.map(x => x.name.toLowerCase()));
    const more = STARTERS.filter(s => !have.has(s.name.toLowerCase()));
    $('#routineList').replaceChildren(...[
      daily.length ? el('h2', { class: 'section-head', text: isToday ? 'Every day' : `Every day · ${shortDate(r.date)}` }) : null,
      ...daily.map(card),
      weekly.length ? el('h2', { class: 'section-head', text: 'This week' }) : null,
      ...weekly.map(card),
      more.length ? el('h2', { class: 'section-head', text: 'Quick add' }) : null,
      more.length ? el('div', { class: 'suggest-row left' }, more.map(starterBtn)) : null,
    ].filter(Boolean)); // replaceChildren would print an empty item as "null"
  }

  function renderSummary(daily, weekly) {
    const doneToday = daily.filter(x => progress(x).done).length;
    const doneWeek = weekly.filter(x => progress(x).done).length;
    // Share of all daily check-ins this week (counts partial amounts fairly).
    const days = weekDays(r.date).filter(d => d <= todayId());
    let got = 0, want = 0;
    for (const x of daily) for (const d of days) {
      const t = x.kind === 'check' ? 1 : x.target;
      got += Math.min(1, value(d, x.id) / t); want += 1;
    }
    for (const x of weekly) { got += progress(x).frac; want += 1; }
    const pct = want ? Math.round((got / want) * 100) : 0;
    $('#rtSummary').replaceChildren(
      tile(daily.length ? `${doneToday}/${daily.length}` : '–', r.date === todayId() ? 'daily routines done today' : 'daily routines done that day'),
      tile(weekly.length ? `${doneWeek}/${weekly.length}` : '–', 'weekly goals reached'),
      tile(want ? pct + '%' : '–', 'of this week so far'),
    );
  }
  const tile = (big, label) => el('div', { class: 'stat-tile' }, [el('div', { class: 'stat-big', text: big }), el('div', { class: 'stat-label', text: label })]);

  function card(rt) {
    const p = progress(rt);
    const head = el('div', { class: 'rt-head' }, [
      el('span', { class: 'rt-emoji', text: rt.emoji }),
      el('div', { class: 'rt-name' }, [
        el('strong', { text: rt.name }),
        el('span', { class: 'muted small', text: describe(rt) }),
      ]),
      el('button', { type: 'button', class: 'text-btn', text: 'Edit', onclick: () => openEditor(rt) }),
    ]);

    let control;
    if (rt.kind === 'check') {
      const todayV = value(r.date, rt.id);
      control = el('div', { class: 'rt-control' }, [
        el('button', {
          type: 'button', class: 'rt-check', 'aria-pressed': String(todayV > 0),
          'aria-label': todayV > 0 ? `${rt.name}: done. Tap to undo.` : `Mark ${rt.name} done`,
          text: todayV > 0 ? '✓' : '',
          onclick: () => setValue(rt, r.date, todayV > 0 ? 0 : 1),
        }),
        el('span', { class: 'rt-status', text: rt.freq === 'weekly'
          ? `${fmt(p.v)} of ${fmt(rt.target)} this week` + (p.done ? ' ✨' : '')
          : (todayV > 0 ? 'Done ✨' : (r.date === todayId() ? 'Not yet today' : 'Not checked')) }),
      ]);
    } else {
      const dayV = value(r.date, rt.id);
      const input = el('input', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', class: 'rt-amount', value: dayV ? String(dayV) : '',
        placeholder: '0', 'aria-label': `${rt.name} amount${r.date === todayId() ? ' today' : ''}` });
      input.addEventListener('change', () => setValue(rt, r.date, parseFloat(input.value) || 0));
      control = el('div', { class: 'rt-control' }, [
        el('button', { type: 'button', class: 'step-btn', text: '−', 'aria-label': `Subtract ${fmt(rt.step)}`, onclick: () => setValue(rt, r.date, dayV - rt.step) }),
        input,
        el('span', { class: 'rt-unit', text: rt.unit }),
        el('button', { type: 'button', class: 'step-btn plus', text: `+${fmt(rt.step)}`, 'aria-label': `Add ${fmt(rt.step)} ${rt.unit}`, onclick: () => setValue(rt, r.date, dayV + rt.step) }),
        el('span', { class: 'rt-status', text: rt.freq === 'weekly'
          ? `${fmt(p.v)} / ${fmt(rt.target)} ${rt.unit} this week` + (p.done ? ' ✨' : '')
          : `${fmt(p.v)} / ${fmt(rt.target)} ${rt.unit}` + (p.done ? ' ✨' : '') }),
      ]);
    }

    const bar = el('div', { class: 'rt-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(p.frac * 100)) },
      el('span', { style: `width:${Math.round(p.frac * 100)}%` }));

    return el('article', { class: 'rt-card' + (p.done ? ' done' : '') }, [head, control, bar, weekStrip(rt)]);
  }

  // Seven little cells, Mon-Sun, filled by how much was done each day. Tap one to open that day.
  function weekStrip(rt) {
    const t = rt.kind === 'check' ? 1 : (rt.freq === 'daily' ? rt.target : rt.target / 7);
    return el('div', { class: 'week-strip' }, weekDays(r.date).map(d => {
      const v = value(d, rt.id);
      const frac = Math.min(1, v / t);
      const label = dateOf(d).toLocaleDateString(undefined, { weekday: 'narrow' });
      return el('button', {
        type: 'button', class: 'wcell' + (d === r.date ? ' sel' : '') + (d > todayId() ? ' future' : ''),
        title: `${shortDate(d)}: ${v ? fmt(v) + (rt.unit ? ' ' + rt.unit : '') : 'nothing logged'}`,
        onclick: () => { r.date = d; render(); },
      }, [
        el('span', { class: 'wfill', style: `height:${Math.round(frac * 100)}%` }),
        el('span', { class: 'wday', text: label }),
      ]);
    }));
  }

  function describe(rt) {
    if (rt.kind === 'check') return rt.freq === 'daily' ? 'Every day' : `${fmt(rt.target)}× a week`;
    return `${fmt(rt.target)} ${rt.unit} ${rt.freq === 'daily' ? 'a day' : 'a week'}`;
  }

  const STARTERS = [
    { emoji: '💊', name: 'Vitamins', kind: 'check', freq: 'daily' },
    { emoji: '💧', name: 'Water', kind: 'amount', freq: 'daily', target: 64, unit: 'oz', step: 8 },
    { emoji: '🍗', name: 'Protein', kind: 'amount', freq: 'daily', target: 100, unit: 'g', step: 10 },
    { emoji: '🏃🏾‍♀️', name: 'Exercise', kind: 'amount', freq: 'weekly', target: 150, unit: 'min', step: 10 },
    { emoji: '🎨', name: 'Hobby time', kind: 'check', freq: 'weekly', target: 3 },
    { emoji: '📖', name: 'Read', kind: 'check', freq: 'daily' },
  ];

  const starterBtn = (s) => el('button', {
    type: 'button', class: 'board-chip', text: `${s.emoji} ${s.name}`,
    onclick: async (e) => {
      e.currentTarget.disabled = true;
      try { await saveRoutine(norm({ ...s, id: uid(), order: Math.max(-1, ...r.list.map(x => x.order)) + 1 })); }
      catch (err) { alert('Couldn’t save: ' + errText(err)); }
    },
  });

  // ---------- editor ----------
  function syncEditorFields() {
    const kind = $('#rtKind').value, freq = $('#rtFreq').value;
    $('#rtAmountFields').hidden = kind !== 'amount';
    $('#rtTimesWrap').hidden = !(kind === 'check' && freq === 'weekly');
    $('#rtTargetLabel').textContent = freq === 'daily' ? 'Target each day' : 'Target each week';
  }

  function openEditor(rt) {
    r.editing = rt;
    $('#rtDialogTitle').textContent = rt ? 'Edit routine' : 'New routine';
    $('#rtEmoji').value = rt ? rt.emoji : '✓';
    $('#rtName').value = rt ? rt.name : '';
    $('#rtKind').value = rt ? rt.kind : 'check';
    $('#rtFreq').value = rt ? rt.freq : 'daily';
    $('#rtTimes').value = rt && rt.kind === 'check' ? rt.target : 3;
    $('#rtTarget').value = rt && rt.kind === 'amount' ? rt.target : '';
    $('#rtUnit').value = rt ? rt.unit : '';
    $('#rtStep').value = rt && rt.kind === 'amount' ? rt.step : '';
    $('#rtArchive').hidden = !rt;
    $('#rtUp').hidden = $('#rtDown').hidden = !rt;
    $('#rtMsg').textContent = '';
    syncEditorFields();
    $('#routineDialog').showModal();
  }

  async function saveRoutine(rec) {
    await DB.put('routines', rec);
    const i = r.list.findIndex(x => x.id === rec.id);
    if (i >= 0) r.list[i] = rec; else r.list.push(rec);
    render();
  }

  async function saveEditor() {
    const name = $('#rtName').value.trim();
    if (!name) { $('#rtMsg').textContent = '⚠︎ Give it a name.'; return; }
    const kind = $('#rtKind').value, freq = $('#rtFreq').value;
    let target = 1, unit = '', step = 1;
    if (kind === 'amount') {
      target = parseFloat($('#rtTarget').value);
      if (!(target > 0)) { $('#rtMsg').textContent = '⚠︎ Set a target amount, like 64.'; return; }
      unit = $('#rtUnit').value.trim();
      step = parseFloat($('#rtStep').value) || Math.max(1, Math.round(target / 8));
    } else if (freq === 'weekly') {
      target = Math.max(1, Math.min(7, parseInt($('#rtTimes').value, 10) || 1));
    }
    const base = r.editing || { id: uid(), order: Math.max(-1, ...r.list.map(x => x.order)) + 1 };
    try {
      await saveRoutine(norm({ ...base, name, emoji: $('#rtEmoji').value.trim() || '✓', kind, freq, target, unit, step, archived: false }));
      $('#routineDialog').close();
    } catch (err) { $('#rtMsg').textContent = '⚠︎ ' + errText(err); }
  }

  // Hiding keeps all past check-ins; nothing is deleted.
  async function archive() {
    const rt = r.editing;
    if (!rt || !confirm(`Hide “${rt.name}” from your routines? Your past check-ins are kept, and you can bring it back from “Hidden routines”.`)) return;
    try { await saveRoutine({ ...rt, archived: true }); $('#routineDialog').close(); } catch (err) { $('#rtMsg').textContent = '⚠︎ ' + errText(err); }
  }

  async function move(dir) {
    const list = active();
    const i = list.findIndex(x => x.id === (r.editing && r.editing.id));
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    try {
      for (let k = 0; k < list.length; k++) if (list[k].order !== k) await saveRoutine({ ...list[k], order: k });
      r.editing = r.list.find(x => x.id === r.editing.id);
    } catch (err) { $('#rtMsg').textContent = '⚠︎ ' + errText(err); }
  }

  function openHidden() {
    const hidden = r.list.filter(x => x.archived);
    $('#rtHiddenList').replaceChildren(...(hidden.length ? hidden.map(x => el('div', { class: 'kind-row' }, [
      el('span', { text: `${x.emoji} ${x.name}` }), el('span', { class: 'spacer' }),
      el('button', { type: 'button', class: 'text-btn', text: 'Bring back', onclick: async () => {
        await saveRoutine({ ...x, archived: false, order: Math.max(-1, ...r.list.map(y => y.order)) + 1 }); openHidden();
      } }),
    ])) : [el('p', { class: 'muted', text: 'No hidden routines.' })]));
    $('#rtHiddenDialog').showModal();
  }

  // For the Calendar's day panel: what was checked off on a date.
  async function summaryFor(date) {
    if (!r.loaded) await load();
    const logs = await DB.range('routineLogs', date + '|', date + '|￿');
    return logs.map(l => {
      const rt = r.list.find(x => x.id === l.routineId);
      if (!rt) return null;
      return rt.kind === 'check' ? `${rt.emoji} ${rt.name}` : `${rt.emoji} ${rt.name}: ${fmt(l.value)} ${rt.unit}`.trim();
    }).filter(Boolean);
  }

  function init(hooks) {
    r.hooks = hooks;
    const shift = async (n) => {
      r.date = addDays(r.date, n);
      try { await loadWeek(); } catch (err) { alert('Couldn’t load that week: ' + errText(err)); }
      render();
    };
    $('#rtPrev').addEventListener('click', () => shift(-1));
    $('#rtNext').addEventListener('click', () => shift(1));
    $('#rtToday').addEventListener('click', async () => { r.date = todayId(); await loadWeek(); render(); });
    $('#rtAdd').addEventListener('click', () => openEditor(null));
    $('#rtHiddenBtn').addEventListener('click', openHidden);
    $('#rtKind').addEventListener('change', syncEditorFields);
    $('#rtFreq').addEventListener('change', syncEditorFields);
    $('#rtSave').addEventListener('click', saveEditor);
    $('#rtArchive').addEventListener('click', archive);
    $('#rtUp').addEventListener('click', () => move(-1));
    $('#rtDown').addEventListener('click', () => move(1));
  }

  // For Home: every routine with its value for one day.
  async function forDay(date) {
    if (!r.loaded) await load();
    const logs = new Map((await DB.range('routineLogs', date + '|', date + '|\uffff')).map(l => [l.routineId, Number(l.value) || 0]));
    return active().map(rt => {
      const day = logs.get(rt.id) || 0;
      return { rt, day, done: day >= (rt.kind === 'check' ? 1 : rt.target) };
    });
  }
  // Add (or subtract) from a day. Reads the saved value first and runs one at a time, so quick taps all count.
  let logQueue = Promise.resolve();
  function log(id, date, delta) {
    const job = logQueue.then(async () => {
      const rt = r.list.find(x => x.id === id);
      const cur = await DB.get('routineLogs', logId(date, id));
      await setValue(rt, date, (cur ? Number(cur.value) || 0 : 0) + delta);
    });
    logQueue = job.catch(() => {});
    return job;
  }
  const create = async (x) => {
    if (!r.loaded) await load();
    await saveRoutine(norm({ ...x, id: uid(), order: Math.max(-1, ...r.list.map(y => y.order)) + 1 }));
  };

  return { init, show, summaryFor, forDay, log, create, add: () => openEditor(null), reload: async () => { r.loaded = false; await load(); } };
})();
