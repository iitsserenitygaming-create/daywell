/* Daywell Journals: read back through every past entry, newest first, with search. */
DW.journals = (() => {
  const { $, el, errText } = DW;
  const PAGE = 15;

  const j = { hooks: null, days: [], ink: new Map(), shown: PAGE, query: '' };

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
      render();
    } catch (err) {
      list.replaceChildren(el('p', { class: 'error-text', text: '⚠︎ Couldn’t load journals: ' + errText(err) }));
    }
  }

  function matches(d, q) {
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
      ? (q ? `${found.length} of ${j.days.length} entries match` : `${j.days.length} journal entr${j.days.length === 1 ? 'y' : 'ies'}`)
      : '';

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
      d.text.trim() ? el('div', { class: 'entry-text' }, highlight(d.text.trim(), q)) : null,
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
    let t;
    $('#journalSearch').addEventListener('input', (e) => {
      clearTimeout(t);
      t = setTimeout(() => { j.query = e.target.value; j.shown = PAGE; render(); }, 150);
    });
  }

  return { init, show };
})();
