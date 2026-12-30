/* Daywell Wins: celebrate what you've achieved.
 *   Wins     - an accomplishment with a date, optional photo, and a note. Shown here as a
 *              timeline and on the Goals vision board for that year.
 *   Trackers - measurable progress over time (weight, a lift, savings, followers...).
 *              You choose which numbers to show, and passing a milestone offers to save a win.
 * Everything stays on this iPad. */
DW.wins = (() => {
  const { $, $$, el, uid, errText, todayId, shortDate, isDayId, dateOf } = DW;

  const CATEGORIES = [
    ['weight', '⚖️', 'Weight'], ['fitness', '💪🏾', 'Fitness'], ['milestone', '🎯', 'Milestone'],
    ['personal', '🌟', 'Personal win'], ['creator', '🎮', 'Content & streaming'], ['money', '💰', 'Money'], ['other', '🎉', 'Other'],
  ];
  const cat = (k) => CATEGORIES.find(c => c[0] === k) || CATEGORIES[CATEGORIES.length - 1];

  // Numbers a tracker can show. You pick which ones appear on its card.
  const STATS = [
    ['current', 'Now'], ['change', 'Change since start'], ['toGo', 'Still to go'], ['percent', '% of the way'],
    ['start', 'Started at'], ['goal', 'Goal'], ['best', 'Best so far'],
  ];
  const DEFAULT_SHOW = { current: true, change: true, toGo: true, percent: true };

  const w = {
    loaded: false,
    wins: [],
    trackers: [],
    filter: 'all',
    editingWin: null,
    editingTracker: null,
    logTracker: null,
    pendingImage: undefined,
    pool: DW.urlPool(),
    hooks: null,
  };

  const fmt = (n) => (n == null || isNaN(n) ? '–' : (Math.round(n * 10) / 10).toLocaleString());

  function normWin(x) {
    return {
      id: typeof x.id === 'string' ? x.id : uid(), schema: 1,
      title: typeof x.title === 'string' ? x.title : '', date: isDayId(x.date) ? x.date : todayId(),
      category: CATEGORIES.some(c => c[0] === x.category) ? x.category : 'personal',
      note: typeof x.note === 'string' ? x.note : '', image: x.image instanceof Blob ? x.image : null,
      trackerId: typeof x.trackerId === 'string' ? x.trackerId : null,
      createdAt: x.createdAt || new Date().toISOString(),
    };
  }
  function normTracker(x) {
    const entries = Array.isArray(x.entries) ? x.entries.filter(e => e && isDayId(e.date) && isFinite(Number(e.value)))
      .map(e => ({ id: typeof e.id === 'string' ? e.id : uid(), date: e.date, value: Number(e.value), note: typeof e.note === 'string' ? e.note : '' })) : [];
    return {
      id: typeof x.id === 'string' ? x.id : uid(), schema: 1,
      name: typeof x.name === 'string' ? x.name : 'Tracker', emoji: typeof x.emoji === 'string' ? x.emoji : '📈',
      unit: typeof x.unit === 'string' ? x.unit : '', direction: x.direction === 'down' ? 'down' : 'up',
      start: x.start === '' || x.start == null || !isFinite(Number(x.start)) ? null : Number(x.start),
      goal: x.goal === '' || x.goal == null || !isFinite(Number(x.goal)) ? null : Number(x.goal),
      milestone: Number(x.milestone) > 0 ? Number(x.milestone) : null,
      show: x.show && typeof x.show === 'object' ? x.show : { ...DEFAULT_SHOW },
      entries: entries.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
      order: Number(x.order) || 0, archived: !!x.archived,
    };
  }

  async function load() {
    const [wins, trackers] = await Promise.all([DB.all('wins'), DB.all('trackers')]);
    w.wins = wins.map(normWin);
    w.trackers = trackers.map(normTracker);
    w.loaded = true;
  }

  // ---------- tracker math ----------
  function stats(t) {
    const e = t.entries;
    const startV = t.start != null ? t.start : (e.length ? e[0].value : null);
    const cur = e.length ? e[e.length - 1].value : null;
    const sign = t.direction === 'down' ? -1 : 1;
    const change = cur != null && startV != null ? cur - startV : null;
    const toGo = cur != null && t.goal != null ? Math.max(0, (t.goal - cur) * sign) : null;
    const span = t.goal != null && startV != null ? (t.goal - startV) : null;
    const percent = span && change != null ? Math.max(0, Math.min(100, (change / span) * 100)) : null;
    const best = e.length ? (sign > 0 ? Math.max(...e.map(x => x.value)) : Math.min(...e.map(x => x.value))) : null;
    return { current: cur, start: startV, goal: t.goal, change, toGo, percent, best };
  }

  function statText(t, key, s) {
    const u = t.unit ? ' ' + t.unit : '';
    switch (key) {
      case 'current': return fmt(s.current) + (s.current != null ? u : '');
      case 'change': {
        if (s.change == null) return '–';
        const good = t.direction === 'down' ? s.change <= 0 : s.change >= 0;
        const word = t.direction === 'down' ? (s.change <= 0 ? 'down' : 'up') : (s.change >= 0 ? 'up' : 'down');
        return `${good && s.change !== 0 ? '' : ''}${fmt(Math.abs(s.change))}${u} ${word}`;
      }
      case 'toGo': return s.toGo == null ? 'Set a goal' : (s.toGo === 0 ? 'Reached ✨' : fmt(s.toGo) + u);
      case 'percent': return s.percent == null ? '–' : Math.round(s.percent) + '%';
      case 'start': return fmt(s.start) + (s.start != null ? u : '');
      case 'goal': return s.goal == null ? 'Not set' : fmt(s.goal) + u;
      case 'best': return fmt(s.best) + (s.best != null ? u : '');
      default: return '';
    }
  }

  // ---------- rendering ----------
  async function show() {
    try { if (!w.loaded) await load(); }
    catch (err) { $('#winList').replaceChildren(el('p', { class: 'error-text', text: '⚠︎ Couldn’t load: ' + errText(err) })); return; }
    render();
  }

  function render() {
    w.pool.clear();
    renderTrackers();
    renderFilter();
    renderWins();
  }

  function renderTrackers() {
    const list = w.trackers.filter(t => !t.archived).sort((a, b) => a.order - b.order);
    if (!list.length) {
      $('#trackerList').replaceChildren(el('div', { class: 'tracker-empty' }, [
        el('p', { class: 'muted', text: 'Track something measurable over time, like weight, a lift, savings, or followers, and choose which numbers you want to see.' }),
        el('button', { type: 'button', class: 'pill-btn ghost', text: '+ Start a tracker', onclick: () => openTrackerEditor(null) }),
      ]));
      return;
    }
    $('#trackerList').replaceChildren(...list.map(trackerCard));
  }

  function trackerCard(t) {
    const s = stats(t);
    const shown = STATS.filter(([k]) => t.show[k]);
    return el('article', { class: 'tracker-card' }, [
      el('div', { class: 'rt-head' }, [
        el('span', { class: 'rt-emoji', text: t.emoji }),
        el('div', { class: 'rt-name' }, [
          el('strong', { text: t.name }),
          el('span', { class: 'muted small', text: t.entries.length
            ? `${t.entries.length} entr${t.entries.length === 1 ? 'y' : 'ies'} · last ${shortDate(t.entries[t.entries.length - 1].date)}`
            : 'No entries yet' }),
        ]),
        el('button', { type: 'button', class: 'text-btn', text: 'Edit', onclick: () => openTrackerEditor(t) }),
      ]),
      shown.length ? el('div', { class: 'stat-row' }, shown.map(([k, label]) => el('div', { class: 'stat-tile' }, [
        el('div', { class: 'stat-big', text: statText(t, k, s) }), el('div', { class: 'stat-label', text: label }),
      ]))) : null,
      t.entries.length ? chart(t, s) : null,
      el('div', { class: 'tracker-actions' }, [
        el('button', { type: 'button', class: 'pill-btn', text: '+ Log ' + (t.unit || 'progress'), onclick: () => openLog(t) }),
        t.entries.length ? el('button', { type: 'button', class: 'pill-btn ghost', text: 'History', onclick: () => openHistory(t) }) : null,
      ]),
    ]);
  }

  // Single-series line chart (SVG): 2px line, 8px dots, dashed goal line, latest value labeled.
  // Tap or hover a dot for its date and value.
  function chart(t, s) {
    const NS = 'http://www.w3.org/2000/svg';
    const mk = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
    const W = 600, H = 190, L = 44, R = 56, T = 14, B = 26;
    const e = t.entries;
    const vals = e.map(x => x.value).concat(s.goal != null ? [s.goal] : []);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (lo === hi) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
    const t0 = dateOf(e[0].date).getTime(), t1 = dateOf(e[e.length - 1].date).getTime();
    const x = (d) => (t1 === t0 ? L + (W - L - R) / 2 : L + ((dateOf(d).getTime() - t0) / (t1 - t0)) * (W - L - R));
    const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);

    const svg = mk('svg', { viewBox: `0 0 ${W} ${H}`, class: 'track-chart', role: 'img',
      'aria-label': `${t.name}: ${e.length} entries, from ${fmt(e[0].value)} on ${shortDate(e[0].date)} to ${fmt(e[e.length - 1].value)} on ${shortDate(e[e.length - 1].date)}` });
    // Recessive grid: 3 lines with values.
    for (let i = 0; i <= 2; i++) {
      const v = lo + pad + ((hi - pad) - (lo + pad)) * (i / 2);
      svg.append(mk('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }));
      const lab = mk('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'axis' }); lab.textContent = fmt(v); svg.append(lab);
    }
    const dl = mk('text', { x: L, y: H - 6, class: 'axis' }); dl.textContent = shortDate(e[0].date); svg.append(dl);
    if (e.length > 1) { const dr = mk('text', { x: W - R, y: H - 6, 'text-anchor': 'end', class: 'axis' }); dr.textContent = shortDate(e[e.length - 1].date); svg.append(dr); }
    if (s.goal != null) {
      svg.append(mk('line', { x1: L, x2: W - R, y1: y(s.goal), y2: y(s.goal), class: 'goal-line' }));
      const gl = mk('text', { x: W - R + 6, y: y(s.goal) + 4, class: 'axis goal-label' }); gl.textContent = 'Goal'; svg.append(gl);
    }
    if (e.length > 1) svg.append(mk('polyline', { points: e.map(p => `${x(p.date)},${y(p.value)}`).join(' '), class: 'track-line' }));
    const last = e[e.length - 1];
    const ll = mk('text', { x: x(last.date) + 8, y: y(last.value) - 8, class: 'last-label' }); ll.textContent = fmt(last.value); svg.append(ll);

    const tip = el('div', { class: 'chart-tip', hidden: true });
    e.forEach((p) => {
      svg.append(mk('circle', { cx: x(p.date), cy: y(p.value), r: 4, class: 'track-dot' }));
      const hit = mk('circle', { cx: x(p.date), cy: y(p.value), r: 16, class: 'hit' });
      const showTip = () => {
        tip.textContent = `${shortDate(p.date)}: ${fmt(p.value)}${t.unit ? ' ' + t.unit : ''}${p.note ? ' · ' + p.note : ''}`;
        tip.style.left = (x(p.date) / W * 100) + '%';
        tip.style.top = (y(p.value) / H * 100) + '%';
        tip.hidden = false;
      };
      hit.addEventListener('pointerenter', showTip);
      hit.addEventListener('click', showTip);
      hit.addEventListener('pointerleave', () => { tip.hidden = true; });
      svg.append(hit);
    });
    return el('div', { class: 'chart-wrap' }, [svg, tip]);
  }

  function renderFilter() {
    const used = new Set(w.wins.map(x => x.category));
    const opts = [['all', '', 'All']].concat(CATEGORIES.filter(c => used.has(c[0])));
    if (w.filter !== 'all' && !used.has(w.filter)) w.filter = 'all';
    $('#winFilter').replaceChildren(...(w.wins.length ? opts.map(([k, icon, label]) => el('button', {
      type: 'button', class: 'filter-pill', 'aria-pressed': String(w.filter === k), text: (icon ? icon + ' ' : '') + label,
      onclick: () => { w.filter = k; render(); },
    })) : []));
  }

  function renderWins() {
    const list = w.wins.filter(x => w.filter === 'all' || x.category === w.filter)
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (a.createdAt < b.createdAt ? 1 : -1)));
    $('#winCount').textContent = w.wins.length ? `${w.wins.length} win${w.wins.length === 1 ? '' : 's'} so far` : '';
    if (!list.length) {
      $('#winList').replaceChildren(el('div', { class: 'empty-state' }, [
        el('p', { class: 'big', text: '🏆' }),
        el('p', { text: 'Big or small, it counts. Add your first win: a milestone, a new personal best, a hard thing you did anyway.' }),
        el('button', { type: 'button', class: 'pill-btn', text: '+ Add a win', onclick: () => openWinEditor(null) }),
      ]));
      return;
    }
    const out = [];
    let lastYear = '';
    for (const x of list) {
      const yr = x.date.slice(0, 4);
      if (yr !== lastYear) { out.push(el('h2', { class: 'section-head', text: yr })); lastYear = yr; }
      const [, icon, label] = cat(x.category);
      out.push(el('article', { class: 'win-card', onclick: () => openWinEditor(x) }, [
        x.image ? el('img', { class: 'win-img', src: w.pool.url(x.image), alt: '', loading: 'lazy' }) : el('div', { class: 'win-icon', text: icon }),
        el('div', { class: 'win-body' }, [
          el('span', { class: 'muted small', text: `${DW.longDate(x.date)} · ${label}` }),
          el('h3', { text: x.title || 'A win' }),
          x.note ? el('p', { class: 'pin-note', text: x.note }) : null,
        ]),
      ]));
    }
    $('#winList').replaceChildren(...out);
  }

  // ---------- win editor ----------
  let previewUrl = null;
  function setPreview(blob) {
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    const img = $('#wdPreview');
    if (blob) { previewUrl = URL.createObjectURL(blob); img.src = previewUrl; img.hidden = false; }
    else { img.removeAttribute('src'); img.hidden = true; }
    $('#wdRemovePhoto').hidden = !blob;
    $('#wdPhotoLabel').textContent = blob ? 'Change photo' : '📷 Add a photo';
  }

  function openWinEditor(x, prefill) {
    w.editingWin = x;
    w.pendingImage = undefined;
    const v = x || prefill || {};
    $('#winDialogTitle').textContent = x ? 'Your win' : 'Add a win 🎉';
    $('#wdCategory').replaceChildren(...CATEGORIES.map(([k, icon, label]) => el('option', { value: k, text: `${icon} ${label}` })));
    $('#wdCategory').value = v.category || 'personal';
    $('#wdTitle').value = v.title || '';
    $('#wdDate').value = v.date || todayId();
    $('#wdNote').value = v.note || '';
    setPreview(x && x.image ? x.image : null);
    $('#wdDelete').hidden = !x;
    $('#wdMsg').textContent = '';
    $('#winDialog').dataset.trackerId = v.trackerId || '';
    $('#winDialog').showModal();
  }

  async function onPhotoPicked(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    $('#wdMsg').textContent = 'Adding photo…';
    try { const blob = await DW.shrinkImage(file); w.pendingImage = blob; setPreview(blob); $('#wdMsg').textContent = ''; }
    catch (err) { $('#wdMsg').textContent = '⚠︎ ' + errText(err); }
  }

  async function saveWin() {
    const title = $('#wdTitle').value.trim();
    if (!title) { $('#wdMsg').textContent = '⚠︎ What did you achieve? Give it a title.'; return; }
    const date = $('#wdDate').value;
    if (!isDayId(date)) { $('#wdMsg').textContent = '⚠︎ Pick a date.'; return; }
    const image = w.pendingImage !== undefined ? w.pendingImage : (w.editingWin ? w.editingWin.image : null);
    const rec = normWin({ ...(w.editingWin || { id: uid() }), title, date, category: $('#wdCategory').value, note: $('#wdNote').value.trim(), image,
      trackerId: $('#winDialog').dataset.trackerId || (w.editingWin && w.editingWin.trackerId) || null });
    try {
      $('#wdSave').disabled = true;
      await DB.put('wins', rec);
      const i = w.wins.findIndex(x => x.id === rec.id);
      if (i >= 0) w.wins[i] = rec; else w.wins.push(rec);
      $('#winDialog').close();
      render();
      w.hooks.changed();
    } catch (err) { $('#wdMsg').textContent = '⚠︎ Not saved: ' + errText(err); }
    finally { $('#wdSave').disabled = false; }
  }

  async function deleteWin() {
    const x = w.editingWin;
    if (!x || !confirm(`Delete “${x.title}”? This can’t be undone.`)) return;
    try { await DB.remove('wins', x.id); w.wins = w.wins.filter(y => y.id !== x.id); $('#winDialog').close(); render(); w.hooks.changed(); }
    catch (err) { $('#wdMsg').textContent = '⚠︎ ' + errText(err); }
  }

  // ---------- tracker editor ----------
  function openTrackerEditor(t) {
    w.editingTracker = t;
    $('#trDialogTitle').textContent = t ? 'Edit tracker' : 'New tracker';
    $('#trEmoji').value = t ? t.emoji : '📈';
    $('#trName').value = t ? t.name : '';
    $('#trUnit').value = t ? t.unit : '';
    $('#trDirection').value = t ? t.direction : 'up';
    $('#trStart').value = t && t.start != null ? t.start : '';
    $('#trGoal').value = t && t.goal != null ? t.goal : '';
    $('#trMilestone').value = t && t.milestone ? t.milestone : '';
    const show = t ? t.show : DEFAULT_SHOW;
    $('#trShow').replaceChildren(...STATS.map(([k, label]) => {
      const c = el('input', { type: 'checkbox', value: k }); c.checked = !!show[k];
      return el('label', { class: 'toggle' }, [c, ' ' + label]);
    }));
    $('#trDelete').hidden = !t;
    $('#trMsg').textContent = '';
    $('#trackerDialog').showModal();
  }

  async function saveTracker() {
    const name = $('#trName').value.trim();
    if (!name) { $('#trMsg').textContent = '⚠︎ Give it a name, like “Weight” or “Squat”.'; return; }
    const show = {};
    $$('#trShow input').forEach(c => { show[c.value] = c.checked; });
    const base = w.editingTracker || { id: uid(), entries: [], order: w.trackers.length };
    const rec = normTracker({ ...base, name, emoji: $('#trEmoji').value.trim() || '📈', unit: $('#trUnit').value.trim(),
      direction: $('#trDirection').value, start: $('#trStart').value, goal: $('#trGoal').value, milestone: $('#trMilestone').value, show });
    try {
      await putTracker(rec);
      $('#trackerDialog').close();
      render();
    } catch (err) { $('#trMsg').textContent = '⚠︎ ' + errText(err); }
  }

  async function putTracker(rec) {
    await DB.put('trackers', rec);
    const i = w.trackers.findIndex(x => x.id === rec.id);
    if (i >= 0) w.trackers[i] = rec; else w.trackers.push(rec);
  }

  async function deleteTracker() {
    const t = w.editingTracker;
    if (!t || !confirm(`Delete the “${t.name}” tracker and its ${t.entries.length} entries? Wins you saved from it are kept. This can’t be undone.`)) return;
    try { await DB.remove('trackers', t.id); w.trackers = w.trackers.filter(x => x.id !== t.id); $('#trackerDialog').close(); render(); }
    catch (err) { $('#trMsg').textContent = '⚠︎ ' + errText(err); }
  }

  // ---------- logging progress ----------
  function openLog(t) {
    w.logTracker = t;
    $('#logDialogTitle').textContent = `${t.emoji} Log ${t.name}`;
    $('#lgUnit').textContent = t.unit;
    $('#lgValue').value = '';
    $('#lgDate').value = todayId();
    $('#lgNote').value = '';
    $('#lgMsg').textContent = '';
    $('#logDialog').showModal();
    setTimeout(() => $('#lgValue').focus(), 50);
  }

  // Which milestone (0, 1, 2...) a value has reached, counted from the start in the good direction.
  function milestoneIndex(t, startV, v) {
    if (!t.milestone || startV == null || v == null) return 0;
    const gained = (v - startV) * (t.direction === 'down' ? -1 : 1);
    return gained > 0 ? Math.floor(gained / t.milestone + 1e-9) : 0;
  }

  async function saveLog() {
    const t = w.logTracker;
    const v = parseFloat($('#lgValue').value);
    const date = $('#lgDate').value;
    if (!isFinite(v)) { $('#lgMsg').textContent = '⚠︎ Enter a number.'; return; }
    if (!isDayId(date)) { $('#lgMsg').textContent = '⚠︎ Pick a date.'; return; }
    const before = stats(t);
    const prevBestIdx = milestoneIndex(t, before.start, before.best);
    const prevGoalReached = before.toGo === 0;
    const rec = normTracker({ ...t, entries: t.entries.concat([{ id: uid(), date, value: v, note: $('#lgNote').value.trim() }]) });
    try {
      await putTracker(rec);
      $('#logDialog').close();
      render();
    } catch (err) { $('#lgMsg').textContent = '⚠︎ Not saved: ' + errText(err); return; }

    // Celebrate: reaching the goal, or passing a new milestone. Your choice whether to save it.
    const after = stats(rec);
    const u = rec.unit ? ' ' + rec.unit : '';
    const weightish = /weight|lb|kg|pound/i.test(rec.name + ' ' + rec.unit);
    const category = weightish ? 'weight' : 'fitness';
    let prefill = null;
    if (!prevGoalReached && after.toGo === 0) {
      prefill = { title: `Reached my ${rec.name} goal: ${fmt(rec.goal)}${u}!`, category: weightish ? 'weight' : 'milestone' };
    } else {
      const idx = milestoneIndex(rec, after.start, after.best);
      if (idx > prevBestIdx) {
        const amt = idx * rec.milestone;
        prefill = { title: `${rec.name}: ${fmt(amt)}${u} ${rec.direction === 'down' ? 'down' : 'up'} since I started`, category };
      }
    }
    if (prefill && confirm(`🎉 ${prefill.title}\n\nSave this as a win?`)) {
      openWinEditor(null, { ...prefill, date, trackerId: rec.id, note: '' });
    }
  }

  function openHistory(t) {
    $('#histDialogTitle').textContent = `${t.emoji} ${t.name}: history`;
    const rows = t.entries.slice().reverse().map(e => el('div', { class: 'kind-row' }, [
      el('span', { class: 'hist-date', text: shortDate(e.date) + (e.date.slice(0, 4) !== todayId().slice(0, 4) ? ' ' + e.date.slice(0, 4) : '') }),
      el('strong', { text: fmt(e.value) + (t.unit ? ' ' + t.unit : '') }),
      el('span', { class: 'muted small hist-note', text: e.note }),
      el('span', { class: 'spacer' }),
      el('button', { type: 'button', class: 'text-btn danger', text: 'Remove', onclick: async () => {
        if (!confirm(`Remove the ${shortDate(e.date)} entry (${fmt(e.value)})?`)) return;
        const cur = w.trackers.find(x => x.id === t.id);
        const rec = normTracker({ ...cur, entries: cur.entries.filter(x => x.id !== e.id) });
        try { await putTracker(rec); render(); openHistory(rec); } catch (err) { alert('Couldn’t save: ' + errText(err)); }
      } }),
    ]));
    $('#histList').replaceChildren(...rows);
    if (!$('#historyDialog').open) $('#historyDialog').showModal();
  }

  function init(hooks) {
    w.hooks = hooks;
    $('#addWinBtn').addEventListener('click', () => openWinEditor(null));
    $('#addTrackerBtn').addEventListener('click', () => openTrackerEditor(null));
    $('#wdSave').addEventListener('click', saveWin);
    $('#wdDelete').addEventListener('click', deleteWin);
    $('#wdPhoto').addEventListener('change', onPhotoPicked);
    $('#wdRemovePhoto').addEventListener('click', () => { w.pendingImage = null; setPreview(null); });
    $('#winDialog').addEventListener('close', () => { setPreview(null); w.editingWin = null; w.pendingImage = undefined; });
    $('#trSave').addEventListener('click', saveTracker);
    $('#trDelete').addEventListener('click', deleteTracker);
    // Pressing Return in the number box saves, instead of just closing the dialog.
    $('#logForm').addEventListener('submit', (e) => { e.preventDefault(); saveLog(); });
    $('#lgCancel').addEventListener('click', () => $('#logDialog').close());
  }

  // For Home: how each tracker is doing (percent is null when there is no goal).
  async function summaries() {
    if (!w.loaded) await load();
    return w.trackers.filter(t => !t.archived).sort((a, b) => a.order - b.order).map(t => {
      const s = stats(t);
      return { name: t.name, emoji: t.emoji, percent: s.percent, now: s.current == null ? 'No entries yet' : statText(t, 'current', s) + (s.goal != null ? ' · goal ' + statText(t, 'goal', s) : '') };
    });
  }

  return { init, show, summaries, add: () => openWinEditor(null), reload: async () => { w.loaded = false; await load(); } };
})();
