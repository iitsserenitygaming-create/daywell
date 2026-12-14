/* Daywell Journals: read back through every past entry, newest first, with search. */
DW.journals = (() => {
  const { $, el, errText } = DW;
  const PAGE = 15;

  const j = {
    hooks: null, days: [], ink: new Map(), shown: PAGE, query: '',
    range: localStorage.getItem('daywell.tallyRange') || 'month',
    topicFilter: null,
  };

  // ---------- "What was on my mind?" tally ----------
  const RANGES = {
    week: 'this week', month: 'this month', '3months': 'in the last 3 months', year: 'this year', all: 'in all your journals',
  };

  function rangeStart(range) {
    const today = DW.dateOf(DW.todayId());
    if (range === 'week') { const d = new Date(today); d.setDate(d.getDate() - d.getDay()); return DW.idOf(d); } // since Sunday
    if (range === 'month') return DW.idOf(new Date(today.getFullYear(), today.getMonth(), 1));
    if (range === '3months') return DW.idOf(new Date(today.getFullYear(), today.getMonth() - 2, 1));
    if (range === 'year') return DW.idOf(new Date(today.getFullYear(), 0, 1));
    return '0000-00-00';
  }

  function renderTally() {
    const range = RANGES[j.range] ? j.range : 'month';
    DW.$$('#tallyRanges button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.range === range)));
    const from = rangeStart(range);
    const today = DW.todayId();
    const days = j.days.filter(d => d.id >= from && d.id <= today);
    const counts = new Map();
    for (const d of days) for (const t of new Set(d.checkedTopics)) counts.set(t, (counts.get(t) || 0) + 1);

    // Every current topic is listed (zeros too); removed topics show only if they have history in this period.
    const rows = j.hooks.topics()
      .filter(t => !t.archived || counts.get(t.id))
      .map(t => ({ id: t.id, name: (t.name || '').trim() || 'Untitled', archived: t.archived, n: counts.get(t.id) || 0 }))
      .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
    const max = Math.max(1, ...rows.map(r => r.n));

    $('#tallySummary').textContent = days.length
      ? `${days.length} journal entr${days.length === 1 ? 'y' : 'ies'} ${RANGES[range]}.`
      : `No journal entries ${RANGES[range]} yet.`;

    $('#tallyList').replaceChildren(...rows.map(r => {
      const pct = days.length ? Math.round((r.n / days.length) * 100) : 0;
      const label = `${r.name}: ${r.n} of ${days.length} entries (${pct}%)`;
      return el('li', {}, el('button', {
        type: 'button',
        class: 'tally-row' + (r.n ? '' : ' zero') + (j.topicFilter === r.id ? ' active' : ''),
        title: label,
        'aria-label': label + '. Tap to read these entries.',
        onclick: () => setTopicFilter(j.topicFilter === r.id ? null : r.id),
      }, [
        el('span', { class: 'tally-name', text: r.name + (r.archived ? ' (removed)' : '') }),
        el('span', { class: 'tally-track' }, r.n ? el('span', { class: 'tally-bar', style: `width:${Math.max(3, (r.n / max) * 100)}%` }) : null),
        el('span', { class: 'tally-count' }, [
          el('strong', { text: String(r.n) }),
          days.length ? el('span', { class: 'muted', text: ` · ${pct}%` }) : null,
        ]),
      ]));
    }));
  }

  function setTopicFilter(id) {
    j.topicFilter = id;
    j.shown = PAGE;
    renderTally();
    render();
    if (id) $('#journalSearch').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function show() {
    const list = $('#journalList');
    list.replaceChildren(el('p', { class: 'muted small center', text: 'Loading your journals…' }));
    try {
      await j.hooks.flush();
      const [days, ink] = await Promise.all([DB.all('days'), DB.all('ink')]);
      j.ink = new Map(ink.filter(r => r && DW.isDayId(r.id) && Array.isArray(r.strokes) && r.strokes.length).map(r => [r.id, r.strokes]));
      const byId = new Map();
      for (const raw of days) {
        if (!raw || !DW.isDayId(raw.id)) continue;
        byId.set(raw.id, j.hooks.normalizeDay(raw, raw.id));
      }
      for (const id of j.ink.keys()) if (!byId.has(id)) byId.set(id, j.hooks.normalizeDay(null, id));
      j.days = [...byId.values()]
        .filter(d => d.text.trim() || d.checkedTopics.length || j.ink.has(d.id))
        .sort((a, b) => (a.id < b.id ? 1 : -1));
      j.shown = PAGE;
      renderTally();
      render();
    } catch (err) {
      list.replaceChildren(el('p', { class: 'error-text', text: '⚠︎ Couldn’t load journals: ' + errText(err) }));
    }
  }

  function matches(d, q) {
    if (j.topicFilter && !d.checkedTopics.includes(j.topicFilter)) return false;
    if (!q) return true;
    if (d.text.toLowerCase().includes(q)) return true;
    if (DW.longDate(d.id).toLowerCase().includes(q)) return true;
    return d.checkedTopics.some(t => (j.hooks.topicName(t) || '').toLowerCase().includes(q));
  }

  function render() {
    const list = $('#journalList');
    const q = j.query.trim().toLowerCase();
    const found = j.days.filter(d => matches(d, q));
    list.replaceChildren();
    $('#journalCount').textContent = j.days.length
      ? (q || j.topicFilter ? `${found.length} of ${j.days.length} entries match` : `${j.days.length} journal entr${j.days.length === 1 ? 'y' : 'ies'}`)
      : '';
    const filterBox = $('#topicFilter');
    const topic = j.topicFilter ? j.hooks.topics().find(t => t.id === j.topicFilter) : null;
    filterBox.hidden = !topic;
    filterBox.replaceChildren(...(topic ? [
      el('span', { text: `Showing entries where you checked “${(topic.name || '').trim() || 'Untitled'}”` }),
      el('button', { type: 'button', class: 'text-btn', text: 'Show all', onclick: () => setTopicFilter(null) }),
    ] : []));

    if (!j.days.length) {
      list.append(el('div', { class: 'empty-state' }, [
        el('p', { class: 'big', text: '📖' }),
        el('p', { text: 'Your journal entries will show up here so you can read them back.' }),
        el('button', { class: 'pill-btn', type: 'button', text: 'Write today’s entry', onclick: () => j.hooks.openDay(DW.todayId(), 'write') }),
      ]));
      return;
    }
    if (!found.length) {
      list.append(el('p', { class: 'muted center', text: 'No entries match your search.' }));
      return;
    }

    let month = '';
    for (const d of found.slice(0, j.shown)) {
      const m = DW.monthTitle(DW.dateOf(d.id));
      if (m !== month) { month = m; list.append(el('h3', { class: 'month-label', text: m })); }
      list.append(entryCard(d, q));
    }
    if (found.length > j.shown) {
      list.append(el('button', { class: 'pill-btn ghost more-btn', type: 'button', text: `Show older entries (${found.length - j.shown} more)`,
        onclick: () => { j.shown += PAGE; render(); } }));
    }
  }

  function highlight(text, q) {
    if (!q) return [text];
    const out = [];
    const lower = text.toLowerCase();
    let i = 0;
    for (;;) {
      const k = lower.indexOf(q, i);
      if (k < 0) { out.push(text.slice(i)); break; }
      out.push(text.slice(i, k), el('mark', { text: text.slice(k, k + q.length) }));
      i = k + q.length;
    }
    return out;
  }

  function entryCard(d, q) {
    const topics = d.checkedTopics.map(j.hooks.topicName).filter(Boolean);
    const strokes = j.ink.get(d.id);
    const doneTasks = d.tasks.filter(t => t.done).length;
    const card = el('article', { class: 'entry-card' }, [
      el('header', { class: 'entry-head' }, [
        el('div', {}, [
          el('h2', { text: DW.longDate(d.id) }),
          d.tasks.length ? el('span', { class: 'muted small', text: `${doneTasks} of ${d.tasks.length} tasks crossed off` }) : null,
        ]),
        el('button', { class: 'text-btn', type: 'button', text: 'Open page →',
          onclick: () => j.hooks.openDay(d.id, d.text.trim() || !strokes ? 'write' : 'ink') }),
      ]),
      topics.length ? el('div', { class: 'chips small-chips' }, topics.map(n => el('span', { class: 'chip static', text: n }))) : null,
      // "\f" marks a page you started yourself on the Write tab; show it as a blank line.
      d.text.trim() ? el('div', { class: 'entry-text' }, highlight(d.text.trim().replace(/\f/g, '\n\n'), q)) : null,
    ]);
    if (strokes) card.append(inkPreview(strokes, d.id));
    return card;
  }

  // Draw the day's handwriting scaled down to fit the card.
  function inkPreview(strokes, id) {
    let minY = Infinity, maxY = 0, maxX = 0;
    for (const s of strokes) for (const p of s.pts) {
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
      if (p[0] > maxX) maxX = p[0];
    }
    const wrap = el('button', { class: 'ink-preview', type: 'button', 'aria-label': 'Open handwriting', onclick: () => j.hooks.openDay(id, 'ink') });
    const canvas = el('canvas');
    wrap.append(canvas);
    requestAnimationFrame(() => {
      const cssW = wrap.clientWidth || 600;
      const pageW = Math.max(maxX + 20, 600);
      const scale = Math.min(1, cssW / pageW);
      const top = Math.max(0, minY - 20);
      const fullH = (maxY - top + 20) * scale;
      const cssH = Math.min(fullH, 420);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.style.width = cssW + 'px';
      canvas.style.height = cssH + 'px';
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, -top * dpr * scale);
      for (const s of strokes) InkPad.drawStroke(ctx, s);
      if (fullH > cssH) wrap.append(el('span', { class: 'ink-more', text: 'Tap to see the whole page' }));
    });
    return wrap;
  }

  function init(hooks) {
    j.hooks = hooks;
    $('#tallyRanges').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-range]');
      if (!b) return;
      j.range = b.dataset.range;
      localStorage.setItem('daywell.tallyRange', j.range);
      renderTally();
    });
    let t;
    $('#journalSearch').addEventListener('input', (e) => {
      clearTimeout(t);
      t = setTimeout(() => { j.query = e.target.value; j.shown = PAGE; render(); }, 150);
    });
  }

  return { init, show };
})();
