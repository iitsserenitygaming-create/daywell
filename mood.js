/* Daywell Mood: looks back at the moods and check-ins logged on Today, and adds detail to them.
 * Uses the same records as Home (moods, checkins). It only counts what was tapped; it never guesses or diagnoses. */
DW.mood = (() => {
  const { el, uid, icon, pad2, todayId, dateOf } = DW;
  const LEVELS = [[1, 'Rough'], [2, 'Low'], [3, 'Okay'], [4, 'Good'], [5, 'Wonderful']];
  const EMOTIONS = ['Calm', 'Happy', 'Grateful', 'Excited', 'Proud', 'Loved', 'Hopeful', 'Tired', 'Anxious', 'Stressed', 'Sad', 'Lonely', 'Angry', 'Overwhelmed', 'Numb'];
  const REASONS = ['Work', 'Family', 'Friends', 'Relationship', 'Money', 'Health', 'Sleep', 'Food', 'Movement', 'Creating', 'Home', 'Travel', 'Alone time', 'Weather'];
  const WORDS = { energy: { low: 'Low energy', okay: 'Okay energy', great: 'Great energy' }, sleep: { poor: 'Restless sleep', okay: 'Okay sleep', well: 'Slept well' }, dayType: { work: 'Workday', travel: 'Travel day', rest: 'Rest day', productive: 'Productive day' } };
  const s = { month: todayId().slice(0, 7), date: todayId() };

  function edit(m) {
    const now = new Date();
    DW.form({
      title: m.id ? 'Edit mood' : 'How are you feeling?', value: { time: `${pad2(now.getHours())}:${pad2(now.getMinutes())}`, ...m },
      fields: [
        { key: 'level', label: 'Mood', type: 'pick', options: LEVELS.map(([v, l]) => [v, l, 'mood' + v]), required: true },
        { key: 'emotions', label: 'Feelings', type: 'chips', options: EMOTIONS }, { key: 'reasons', label: 'What’s part of it?', type: 'chips', options: REASONS },
        { key: 'note', label: 'Anything to add?', type: 'textarea' },
        { key: 'date', label: 'Day', type: 'date', half: true }, { key: 'time', label: 'Time', type: 'time', half: true, required: true },
      ],
      save: async (v) => { await DB.put('moods', { mood: '', createdAt: now.toISOString(), ...m, ...v, id: m.id || uid(), schema: 1 }); s.date = v.date; s.month = v.date.slice(0, 7); await show(); },
      remove: m.id ? async () => { await DB.remove('moods', m.id); await show(); } : null,
    });
  }

  const show = () => DW.screen('#view-mood', async () => {
    const [moods, checks] = await Promise.all([DB.all('moods'), DB.all('checkins')]);
    const [y, mo] = s.month.split('-').map(Number);
    const first = new Date(y, mo - 1, 1), days = new Date(y, mo, 0).getDate();
    const mine = moods.filter(m => (m.date || '').startsWith(s.month));
    const by = new Map();
    mine.forEach(m => by.set(m.date, (by.get(m.date) || []).concat(m)));
    const step = (n) => { const d = new Date(y, mo - 1 + n, 1); s.month = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; s.date = s.month === todayId().slice(0, 7) ? todayId() : s.month + '-01'; show(); };
    const cells = Array.from({ length: first.getDay() }, () => el('span'));
    for (let i = 1; i <= days; i++) {
      const id = `${s.month}-${pad2(i)}`, list = by.get(id);
      const lv = list ? Math.round(list.reduce((a, m) => a + m.level, 0) / list.length) : 0;
      cells.push(el('button', { type: 'button', class: `mood-cell lv${lv}` + (id === s.date ? ' sel' : ''), 'aria-label': `${DW.longDate(id)}${lv ? ', ' + LEVELS[lv - 1][1] : ''}`, onclick: () => { s.date = id; show(); } }, [String(i), lv ? icon('mood' + lv) : null]));
    }
    const today = (by.get(s.date) || []).sort((a, b) => (a.time < b.time ? -1 : 1));
    const c = checks.find(x => x.id === s.date);
    const said = c ? ['energy', 'sleep', 'dayType'].map(k => WORDS[k][c[k]]).filter(Boolean) : [];
    const count = (key) => { const m = new Map(); mine.forEach(x => (x[key] || []).forEach(v => m.set(v, (m.get(v) || 0) + 1))); return [...m].sort((a, b) => b[1] - a[1]).slice(0, 6); };
    const tally = (title, list) => (list.length ? [el('h3', { class: 'panel-label', text: title }), el('div', { class: 'chips small-chips' }, list.map(([v, n]) => el('span', { class: 'chip static', text: `${v} ${n}` })))] : []);
    const levels = LEVELS.map(([v, l]) => [l, mine.filter(m => m.level === v).length]).filter(x => x[1]);
    return [
      el('div', { class: 'goals-top' }, [DW.stepper(DW.monthTitle(first), step, s.month === todayId().slice(0, 7), () => { s.date = todayId(); s.month = s.date.slice(0, 7); show(); }), el('span', { class: 'spacer' }),
        el('button', { type: 'button', class: 'pill-btn', text: '+ Mood', onclick: () => edit({ date: s.date }) })]),
      el('div', { class: 'cards-2' }, [
        el('section', { class: 'card' }, el('div', { class: 'mood-grid' }, [...Array.from({ length: 7 }, (_, i) => el('b', { text: new Date(2023, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'narrow' }) })), ...cells])),
        el('section', { class: 'card' }, [
          el('h2', { text: DW.relDay(s.date) }),
          ...(today.length ? today.map(m => el('button', { type: 'button', class: 'w-row', onclick: () => edit(m) }, [icon('mood' + m.level),
            el('span', { class: 'grow' }, [`${(LEVELS[m.level - 1] || ['', 'Mood'])[1]}, ${DW.fmtTime(m.time)}`, el('small', { text: [...(m.emotions || []), ...(m.reasons || []), m.note].filter(Boolean).join(' · ') || 'Tap to add detail' })])]))
            : [el('p', { class: 'muted', text: 'No mood logged.' })]),
          said.length ? el('div', { class: 'chips small-chips' }, said.map(t => el('span', { class: 'chip static', text: t }))) : null,
          c && c.need ? el('p', { class: 'muted', text: 'What I needed: ' + c.need }) : null,
          el('button', { type: 'button', class: 'text-btn', text: 'Open this day’s journal', onclick: () => DW.app.openDay(s.date, DW.app.lastJournalTab()) }),
        ]),
      ]),
      mine.length ? el('section', { class: 'card' }, [el('h2', { text: 'This month' }), el('p', { class: 'muted small', text: 'Just a count of what you tapped.' }),
        ...tally('Moods', levels), ...tally('Feelings', count('emotions')), ...tally('Part of it', count('reasons'))]) : null,
    ];
  });
  return { show, add: () => edit({ date: todayId() }) };
})();
