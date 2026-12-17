/* Daywell: Today, dated journal pages (Scribble writing + Pencil ink), "What was on my mind?"
 * topics, tasks, an editable calendar, and a journal reader. Works offline. */
(() => {
  'use strict';

  const { $, $$, el, uid, idOf, dateOf, addDays, todayId, isDayId, longDate, shortDate } = DW;
  const DEFAULT_TOPICS = ['Work', 'Relationships', 'Health', 'Money', 'Family', 'Content creation', 'Self-care'];
  const SCHEMA = 1;
  const APP_VERSION = 'v10 · Dec 17'; // keep in step with VERSION in sw.js


  // ---------- state ----------
  const state = {
    id: todayId(),
    day: null,            // current day record
    loadFailed: false,    // if a load fails we refuse to save (never overwrite with blanks)
    topics: [],           // [{id, name, archived}]
    pages: new Map(),     // id -> { ink: bool, content: bool, preview: string }
    calMonth: null,       // Date (first of month) shown in sidebar calendar
    tab: localStorage.getItem('daywell.tab') || 'write',
  };

  function emptyDay(id) {
    return { id, schema: SCHEMA, text: '', checkedTopics: [], tasks: [], updatedAt: null };
  }

  // Tolerant of older / partial records (migration-friendly).
  function normalizeDay(rec, id) {
    const d = emptyDay(id);
    if (!rec || typeof rec !== 'object') return d;
    d.text = typeof rec.text === 'string' ? rec.text : '';
    d.checkedTopics = Array.isArray(rec.checkedTopics) ? rec.checkedTopics.filter(x => typeof x === 'string') : [];
    d.tasks = Array.isArray(rec.tasks)
      ? rec.tasks.filter(t => t && typeof t === 'object').map(t => ({
          id: typeof t.id === 'string' ? t.id : uid(),
          title: typeof t.title === 'string' ? t.title : '',
          done: !!t.done,
        }))
      : [];
    d.updatedAt = rec.updatedAt || null;
    return d;
  }

  const dayHasContent = (d) => !!(d && (d.text.trim() || d.checkedTopics.length || d.tasks.length));

  // ---------- status ----------
  function setStatus(kind, detail) {
    const el = $('#saveStatus');
    el.classList.toggle('error', kind === 'error');
    if (kind === 'saving') el.textContent = 'Saving…';
    else if (kind === 'saved') el.textContent = 'Saved on this iPad';
    else if (kind === 'error') el.textContent = '⚠︎ Not saved: ' + (detail && detail.message ? detail.message : detail || 'storage error') + ' — keep this page open and export a backup.';
    else el.textContent = detail || '';
  }
  function updateNet() {
    $('#netStatus').textContent = navigator.onLine ? '' : 'Offline — everything still saves on this iPad';
  }

  // ---------- saving (debounced, flushed on day change / app hide) ----------
  let dayTimer = null, dayDirty = false;
  let inkTimer = null, inkDirty = false, inkId = null;

  function markDayDirty() {
    if (state.loadFailed) return;
    dayDirty = true;
    setStatus('saving');
    clearTimeout(dayTimer);
    dayTimer = setTimeout(saveDay, 400);
  }

  async function saveDay() {
    clearTimeout(dayTimer);
    if (!dayDirty || state.loadFailed || !state.day) return;
    dayDirty = false;
    const rec = {
      ...state.day,
      checkedTopics: state.day.checkedTopics.slice(),
      tasks: state.day.tasks.map(t => ({ ...t })),
      schema: SCHEMA,
      updatedAt: new Date().toISOString(),
    };
    try {
      await DB.put('days', rec);
      noteContent(rec.id, { content: dayHasContent(rec), preview: previewOf(rec) });
      setStatus('saved');
    } catch (err) {
      dayDirty = true;
      setStatus('error', err);
    }
  }

  function markInkDirty() {
    if (state.loadFailed) return;
    inkDirty = true;
    setStatus('saving');
    clearTimeout(inkTimer);
    inkTimer = setTimeout(saveInk, 500);
  }

  async function saveInk() {
    clearTimeout(inkTimer);
    if (!inkDirty || state.loadFailed || !inkId) return;
    inkDirty = false;
    const id = inkId;
    const strokes = pad.strokes; // arrays are replaced, never mutated, so this snapshot is safe
    try {
      if (strokes.length) {
        // "pages" is optional: older records without it are sized from their strokes.
        await DB.put('ink', { id, schema: SCHEMA, strokes, pages: pad.pages, updatedAt: new Date().toISOString() });
      } else {
        await DB.remove('ink', id); // you erased everything on this page
      }
      noteContent(id, { ink: strokes.length > 0 });
      setStatus('saved');
    } catch (err) {
      inkDirty = true;
      setStatus('error', err);
    }
  }

  async function flushAll() {
    await Promise.all([saveDay(), saveInk()]);
  }

  // ---------- page index (for calendar dots + recent list) ----------
  function previewOf(rec) {
    const firstLine = (rec.text || '').split(/[\n\f]/).find(l => l.trim());
    if (firstLine) return firstLine.trim().slice(0, 80);
    if (rec.tasks && rec.tasks.length) return `${rec.tasks.length} task${rec.tasks.length === 1 ? '' : 's'}`;
    if (rec.checkedTopics && rec.checkedTopics.length) return 'Topics checked';
    return '';
  }

  function noteContent(id, patch) {
    const cur = state.pages.get(id) || { ink: false, content: false, preview: '' };
    const next = { ...cur, ...patch };
    if (next.ink || next.content) state.pages.set(id, next);
    else state.pages.delete(id);
    renderCalendar();
    renderRecent();
    if (state.tab === 'calendar') DW.calendar.render();
  }

  async function buildIndex() {
    const [days, inkKeys] = await Promise.all([DB.all('days'), DB.keys('ink')]);
    for (const raw of days) {
      if (!isDayId(raw.id)) continue;
      const d = normalizeDay(raw, raw.id);
      if (dayHasContent(d)) state.pages.set(d.id, { ink: false, content: true, preview: previewOf(d) });
    }
    for (const id of inkKeys) {
      if (!isDayId(id)) continue;
      const cur = state.pages.get(id) || { ink: false, content: false, preview: '' };
      state.pages.set(id, { ...cur, ink: true });
    }
  }

  // ---------- topics ----------
  async function loadTopics() {
    const rec = await DB.get('settings', 'topics');
    if (rec && Array.isArray(rec.list)) {
      state.topics = rec.list
        .filter(t => t && typeof t.id === 'string')
        .map(t => ({ id: t.id, name: typeof t.name === 'string' ? t.name : '', archived: !!t.archived }));
    } else {
      state.topics = DEFAULT_TOPICS.map(name => ({ id: uid(), name, archived: false }));
      await saveTopics();
    }
  }
  async function saveTopics() {
    try {
      await DB.put('settings', { key: 'topics', schema: SCHEMA, list: state.topics });
    } catch (err) { setStatus('error', err); }
  }
  const topicName = (t) => (t.name.trim() || 'Untitled');

  // ---------- navigation ----------
  let navToken = 0;
  async function goTo(id) {
    const token = ++navToken;
    await flushAll();
    if (token !== navToken) return; // a newer navigation started
    state.id = id;
    try {
      const [rec, ink] = await Promise.all([DB.get('days', id), DB.get('ink', id)]);
      if (token !== navToken) return;
      state.day = normalizeDay(rec, id);
      state.loadFailed = false;
      inkId = id;
      pad.load(ink && Array.isArray(ink.strokes) ? ink.strokes : [], ink && ink.pages);
    } catch (err) {
      state.loadFailed = true;
      state.day = emptyDay(id);
      inkId = null;
      pad.load([]);
      setStatus('error', 'couldn’t open this page (' + (err && err.message ? err.message : err) + '). Editing is paused so nothing gets overwritten. Try reopening the app.');
    }
    const cal = dateOf(id);
    state.calMonth = new Date(cal.getFullYear(), cal.getMonth(), 1);
    renderAll();
  }

  const TABS = ['write', 'ink', 'tasks', 'calendar', 'journals', 'goals', 'routines', 'wins'];
  const DAY_TABS = ['write', 'ink', 'tasks']; // tabs that belong to one dated page
  const TAB_TITLES = { calendar: 'Calendar', journals: 'Your journals', goals: 'Vision board', routines: 'Hobbies & routines', wins: 'Wins & progress' };

  function setTab(tab) {
    if (!TABS.includes(tab)) tab = 'write';
    const prev = state.tab;
    state.tab = tab;
    localStorage.setItem('daywell.tab', tab);
    $$('.tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + tab));
    renderHeader();
    if (prev !== tab && DAY_TABS.includes(prev)) flushAll();
    if (tab === 'ink') pad.resize(true);
    if (tab === 'write') writer.layout();
    if (tab === 'calendar') DW.calendar.render();
    if (tab === 'journals') DW.journals.show();
    if (tab === 'goals') DW.goals.show();
    if (tab === 'routines' && DW.routines) DW.routines.show();
    if (tab === 'wins' && DW.wins) DW.wins.show();
  }

  // Sidebar: open a day, staying on Write/Ink/Tasks, or jumping to Write from Calendar/Journals.
  function showDay(id) {
    if (DAY_TABS.includes(state.tab)) goTo(id);
    else openDay(id, 'write');
  }

  // Open a specific day on a specific tab (used by Calendar and Journals).
  async function openDay(id, tab) {
    openSidebar(false);
    await goTo(id);
    setTab(tab || 'write');
  }

  function openSidebar(open) { document.body.classList.toggle('sidebar-open', open); }

  // ---------- rendering ----------
  function renderAll() {
    renderHeader();
    renderWrite();
    renderTopics();
    renderTasks();
    renderCalendar();
    renderRecent();
  }

  function renderHeader() {
    const dayTab = DAY_TABS.includes(state.tab);
    document.body.classList.toggle('no-day-nav', !dayTab);
    if (!dayTab) {
      $('#dayTitle').textContent = TAB_TITLES[state.tab] || '';
      $('#todayBadge').hidden = true;
      $('#todayBtn').hidden = true;
      return;
    }
    $('#dayTitle').textContent = longDate(state.id);
    $('#todayBadge').hidden = state.id !== todayId();
    $('#todayBtn').hidden = state.id === todayId();
  }

  function renderWrite() {
    writer.load(state.day.text, state.loadFailed);
  }


  // The "What was on my mind?" checklist sits under both journal pages (Write and Ink).
  function renderTopics() {
    const active = state.topics.filter(t => !t.archived);
    for (const wrap of $$('[data-topics]')) {
      wrap.replaceChildren();
      if (!active.length) {
        wrap.append(el('p', { class: 'muted small', text: 'No topics yet. Tap “Edit topics” to add some.' }));
      }
      for (const t of active) {
        const on = state.day.checkedTopics.includes(t.id);
        wrap.append(el('button', {
          class: 'chip', type: 'button', 'aria-pressed': String(on), text: topicName(t),
          onclick: () => {
            if (state.loadFailed) return;
            const list = state.day.checkedTopics;
            const i = list.indexOf(t.id);
            if (i >= 0) list.splice(i, 1); else list.push(t.id);
            markDayDirty();
            renderTopics();
          },
        }));
      }
    }
  }

  function renderTaskProgress() {
    const tasks = state.day.tasks;
    const done = tasks.filter(t => t.done).length;
    $('#taskProgress').textContent = tasks.length ? `${done} of ${tasks.length} crossed off` : '';
  }

  function renderTasks() {
    const list = $('#taskList');
    list.replaceChildren();
    const tasks = state.day.tasks;
    if (!tasks.length) list.append(el('li', { class: 'empty', text: 'No tasks for this day yet. Add one below.' }));
    tasks.forEach((t, i) => {
      const li = el('li', { class: t.done ? 'done' : '' });
      // Tap the circle to cross a task off (tap again to bring it back).
      const cb = el('button', { type: 'button', class: 'task-check', 'aria-pressed': String(t.done), 'aria-label': t.done ? 'Mark not done' : 'Cross off' });
      cb.addEventListener('click', () => {
        if (state.loadFailed) return;
        t.done = !t.done;
        li.classList.toggle('done', t.done);
        cb.setAttribute('aria-pressed', String(t.done));
        cb.setAttribute('aria-label', t.done ? 'Mark not done' : 'Cross off');
        markDayDirty();
        updateMoveButton();
        renderTaskProgress();
      });
      const input = el('input', { type: 'text', 'aria-label': 'Task', enterkeyhint: 'done' });
      input.value = t.title;
      input.addEventListener('input', () => { t.title = input.value; markDayDirty(); });
      const up = el('button', { class: 'mini', 'aria-label': 'Move up', text: '↑', disabled: i === 0,
        onclick: () => { swap(i, i - 1); } });
      const down = el('button', { class: 'mini', 'aria-label': 'Move down', text: '↓', disabled: i === tasks.length - 1,
        onclick: () => { swap(i, i + 1); } });
      const del = el('button', { class: 'mini danger', 'aria-label': 'Delete task', text: '✕',
        onclick: () => {
          if (t.title.trim() && !confirm(`Delete “${t.title.trim()}”?`)) return;
          tasks.splice(i, 1); markDayDirty(); renderTasks();
        } });
      li.append(cb, el('div', { class: 'task-text' }, [input]), up, down, del);
      list.append(li);
    });
    updateMoveButton();
    renderTaskProgress();

    function swap(a, b) {
      if (b < 0 || b >= tasks.length) return;
      [tasks[a], tasks[b]] = [tasks[b], tasks[a]];
      markDayDirty();
      renderTasks();
    }
  }

  function updateMoveButton() {
    const n = state.day.tasks.filter(t => !t.done).length;
    const btn = $('#moveUnfinished');
    btn.hidden = n === 0 || state.loadFailed;
    btn.textContent = `Move ${n} unfinished task${n === 1 ? '' : 's'} to the next day…`;
  }

  async function moveUnfinished() {
    const fromId = state.id;
    const toId = addDays(fromId, 1);
    const moving = state.day.tasks.filter(t => !t.done);
    if (!moving.length) return;
    if (!confirm(`Move ${moving.length} unfinished task${moving.length === 1 ? '' : 's'} to ${shortDate(toId)}? They'll be removed from this day.`)) return;
    try {
      // Add to the next day FIRST, then remove here — so a crash can't lose tasks.
      const target = normalizeDay(await DB.get('days', toId), toId);
      target.tasks.push(...moving.map(t => ({ id: uid(), title: t.title, done: false })));
      target.updatedAt = new Date().toISOString();
      await DB.put('days', target);
      noteContent(toId, { content: true, preview: previewOf(target) });
      state.day.tasks = state.day.tasks.filter(t => t.done);
      dayDirty = true;
      await saveDay();
      renderTasks();
    } catch (err) {
      setStatus('error', err);
    }
  }

  function renderCalendar() {
    if (!state.calMonth) return;
    const m = state.calMonth;
    $('#calTitle').textContent = m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const grid = $('#calGrid');
    grid.replaceChildren();
    const base = new Date(2023, 0, 1); // a Sunday
    for (let i = 0; i < 7; i++) {
      const d = new Date(base); d.setDate(base.getDate() + i);
      grid.append(el('div', { class: 'dow', text: d.toLocaleDateString(undefined, { weekday: 'narrow' }) }));
    }
    const start = new Date(m); start.setDate(1 - m.getDay());
    const today = todayId();
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const id = idOf(d);
      const cls = [
        d.getMonth() !== m.getMonth() ? 'other' : '',
        id === today ? 'today' : '',
        id === state.id ? 'selected' : '',
        state.pages.has(id) ? 'has' : '',
      ].join(' ');
      grid.append(el('button', {
        class: cls, text: String(d.getDate()), 'aria-label': longDate(id),
        onclick: () => { openSidebar(false); showDay(id); },
      }));
    }
  }

  function renderRecent() {
    const ul = $('#recentList');
    ul.replaceChildren();
    const ids = [...state.pages.keys()].sort().reverse().slice(0, 30);
    if (!ids.length) {
      ul.append(el('li', { class: 'empty', text: 'No pages yet. Today’s page is open — just start writing.' }));
      return;
    }
    for (const id of ids) {
      const info = state.pages.get(id);
      const prev = info.preview || (info.ink ? '✎ Handwriting' : '');
      ul.append(el('li', {}, el('button', {
        class: id === state.id ? 'selected' : '',
        onclick: () => { openSidebar(false); showDay(id); },
      }, [
        el('span', { class: 'r-date', text: shortDate(id) + (info.ink && info.preview ? '  ✎' : '') }),
        prev ? el('span', { class: 'r-prev', text: prev }) : null,
      ])));
    }
  }

  // ---------- topics dialog ----------
  function renderTopicEditor() {
    const list = $('#topicEditList');
    const arch = $('#archivedList');
    list.replaceChildren();
    arch.replaceChildren();
    for (const t of state.topics) {
      if (t.archived) {
        arch.append(el('li', {}, [
          el('span', { class: 'label', text: topicName(t) }),
          el('button', { type: 'button', class: 'text-btn', text: 'Restore',
            onclick: () => { t.archived = false; saveTopics(); renderTopicEditor(); renderTopics(); } }),
        ]));
      } else {
        const input = el('input', { type: 'text', 'aria-label': 'Topic name' });
        input.value = t.name;
        input.addEventListener('input', () => { t.name = input.value; });
        input.addEventListener('change', () => { saveTopics(); renderTopics(); });
        list.append(el('li', {}, [
          input,
          el('button', { type: 'button', class: 'text-btn danger', text: 'Remove',
            onclick: () => { t.archived = true; saveTopics(); renderTopicEditor(); renderTopics(); } }),
        ]));
      }
    }
    $('#archivedWrap').hidden = !state.topics.some(t => t.archived);
  }

  function addTopic() {
    const input = $('#newTopic');
    const name = input.value.trim();
    if (!name) return;
    state.topics.push({ id: uid(), name, archived: false });
    input.value = '';
    saveTopics();
    renderTopicEditor();
    renderTopics();
  }

  function openTopics() {
    openSidebar(false);
    renderTopicEditor();
    $('#topicsDialog').showModal();
  }

  // ---------- backup ----------
  async function openBackup() {
    openSidebar(false);
    $('#backupMsg').textContent = '';
    const info = $('#storageInfo');
    info.replaceChildren();
    const standalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
    info.append(el('li', { text: standalone ? '✓ Running from your Home Screen' : '• Tip: Share › Add to Home Screen, then open Daywell from there for offline use and safer storage.' }));
    if (navigator.storage && navigator.storage.persisted) {
      const persisted = await navigator.storage.persisted();
      info.append(el('li', { text: persisted ? '✓ Storage marked as persistent' : '• Storage not marked persistent yet (normal in Safari; Home Screen apps are protected better).' }));
    }
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      if (est.usage != null) info.append(el('li', { text: `• Using about ${(est.usage / 1048576).toFixed(1)} MB` }));
    }
    info.append(el('li', { text: `• ${state.pages.size} page${state.pages.size === 1 ? '' : 's'} with content` }));
    $('#backupDialog').showModal();
  }

  // Goals, routines and wins (DB v3). Photos are Blobs, so the backup stores them as data: URLs.
  const EXTRA_STORES = ['boards', 'pins', 'routines', 'routineLogs', 'wins', 'trackers'];
  const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(blob);
  });
  const dataUrlToBlob = async (s) => (await fetch(s)).blob();
  async function packImages(list) {
    return Promise.all(list.map(async (rec) => (rec.image instanceof Blob ? { ...rec, image: await blobToDataUrl(rec.image) } : rec)));
  }
  async function unpackImages(list) {
    return Promise.all(list.map(async (rec) => {
      if (typeof rec.image === 'string' && rec.image.startsWith('data:image/')) {
        try { return { ...rec, image: await dataUrlToBlob(rec.image) }; } catch (_) { return { ...rec, image: null }; }
      }
      return rec.image instanceof Blob ? rec : { ...rec, image: null };
    }));
  }

  async function exportBackup() {
    const msg = $('#backupMsg');
    try {
      await flushAll();
      msg.textContent = 'Preparing backup…';
      const [days, ink, settings, events] = await Promise.all([DB.all('days'), DB.all('ink'), DB.all('settings'), DB.all('events')]);
      const extra = {};
      for (const s of EXTRA_STORES) extra[s] = await packImages(await DB.all(s));
      const backup = { app: 'Daywell', format: 3, exportedAt: new Date().toISOString(), days, ink, settings, events, ...extra };
      const json = JSON.stringify(backup);
      // Read it back before calling it done.
      const check = JSON.parse(json);
      if (check.days.length !== days.length || check.ink.length !== ink.length || check.events.length !== events.length
        || EXTRA_STORES.some(s => check[s].length !== extra[s].length)) {
        throw new Error('backup check failed');
      }
      const photos = ['pins', 'wins'].reduce((n, s) => n + check[s].filter(r => typeof r.image === 'string').length, 0);
      const summary = `${days.length} day records, ${ink.length} ink pages, ${events.length} calendar items, `
        + `${extra.pins.length} goal pins, ${extra.routines.length} routines, ${extra.wins.length} wins, ${photos} photos`;
      const name = `daywell-backup-${todayId()}.json`;
      const file = new File([json], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        msg.textContent = `✓ Backup ready (${summary}). Choose “Save to Files”.`;
      } else {
        const url = URL.createObjectURL(file);
        const a = el('a', { href: url, download: name });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        msg.textContent = `✓ Downloaded ${name} (${summary}).`;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') { msg.textContent = 'Export cancelled.'; return; }
      msg.textContent = '⚠︎ Export failed: ' + (err && err.message ? err.message : err);
    }
  }

  async function importBackup(file) {
    const msg = $('#backupMsg');
    try {
      const data = JSON.parse(await file.text());
      if (!data || data.app !== 'Daywell' || !Array.isArray(data.days) || !Array.isArray(data.ink)) {
        throw new Error('this doesn’t look like a Daywell backup');
      }
      const days = data.days.filter(d => d && isDayId(d.id));
      const ink = data.ink.filter(d => d && isDayId(d.id) && Array.isArray(d.strokes));
      const settings = Array.isArray(data.settings) ? data.settings.filter(s => s && typeof s.key === 'string') : [];
      const events = Array.isArray(data.events) ? data.events.filter(e => e && typeof e.id === 'string' && isDayId(e.date)) : [];
      const extra = {};
      for (const s of EXTRA_STORES) {
        extra[s] = Array.isArray(data[s]) ? await unpackImages(data[s].filter(r => r && typeof r.id === 'string')) : [];
      }
      const extraCount = EXTRA_STORES.reduce((n, s) => n + extra[s].length, 0);
      if (!confirm(`Import ${days.length} day records, ${ink.length} ink pages, ${events.length} calendar items and ${extraCount} goals/routines/wins items from ${data.exportedAt ? new Date(data.exportedAt).toLocaleString() : 'this backup'}?\n\nPages with the same date on this iPad will be replaced by the backup's version.`)) {
        msg.textContent = 'Import cancelled.';
        return;
      }
      await flushAll();
      await DB.putMany([
        ...days.map(v => ({ store: 'days', value: v })),
        ...ink.map(v => ({ store: 'ink', value: v })),
        ...settings.map(v => ({ store: 'settings', value: v })),
        ...events.map(v => ({ store: 'events', value: v })),
        ...EXTRA_STORES.flatMap(s => extra[s].map(v => ({ store: s, value: v }))),
      ]);
      await DW.goals.reload();
      if (DW.routines) await DW.routines.reload();
      if (DW.wins) await DW.wins.reload();
      state.pages.clear();
      await Lock.load();
      refreshLockUi();
      await loadTopics();
      await buildIndex();
      await DW.calendar.load();
      await goTo(state.id);
      msg.textContent = `✓ Imported ${days.length} day records, ${ink.length} ink pages, ${events.length} calendar items and ${extraCount} goals/routines/wins items.`;
    } catch (err) {
      msg.textContent = '⚠︎ Import failed: ' + (err && err.message ? err.message : err);
    }
  }

  // ---------- passcode lock ----------
  let hiddenAt = null;
  let failedTries = 0;
  let lockedUntil = 0;

  function showLockScreen() {
    flushAll();
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    openSidebar(false);
    document.body.classList.add('locked');
    $('#lockScreen').hidden = false;
    $('#lockInput').value = '';
    $('#lockMsg').textContent = '';
    const hint = Lock.hint();
    $('#lockHint').textContent = hint ? 'Hint: ' + hint : '';
    $('#forgotText').hidden = true;
  }

  function hideLockScreen() {
    $('#lockScreen').hidden = true;
    document.body.classList.remove('locked');
    if (state.tab === 'ink') pad.resize(true);
  }

  async function tryUnlock(e) {
    e.preventDefault();
    const msg = $('#lockMsg');
    const wait = Math.ceil((lockedUntil - Date.now()) / 1000);
    if (wait > 0) { msg.textContent = `Too many tries. Wait ${wait} seconds.`; return; }
    const input = $('#lockInput');
    const btn = $('#unlockBtn');
    btn.disabled = true;
    try {
      if (await Lock.verify(input.value)) {
        failedTries = 0;
        hideLockScreen();
      } else {
        failedTries++;
        input.value = '';
        if (failedTries >= 5) {
          lockedUntil = Date.now() + 30000;
          failedTries = 0;
          msg.textContent = 'Too many tries. Wait 30 seconds.';
        } else {
          msg.textContent = 'That’s not it. Try again.';
        }
      }
    } catch (err) {
      msg.textContent = 'Couldn’t check the passcode: ' + (err && err.message ? err.message : err);
    } finally {
      btn.disabled = false;
    }
  }

  function refreshLockUi() {
    const on = Lock.enabled();
    $('#lockNow').hidden = !on;
    $('#curWrap').hidden = !on;
    $('#disableLockBtn').hidden = !on;
    $('#saveLockBtn').textContent = on ? 'Change passcode' : 'Turn on lock';
    $('#newLabel').textContent = on ? 'New passcode (leave blank to keep it)' : 'New passcode (at least 4 characters)';
  }

  function openLockSettings() {
    openSidebar(false);
    for (const id of ['#curPass', '#newPass', '#newPass2']) $(id).value = '';
    $('#passHint').value = Lock.hint();
    $('#autoLock').value = String(Lock.autoLockMinutes());
    $('#lockSettingsMsg').textContent = Lock.supported() ? '' : '⚠︎ Open Daywell from its https address to use the lock.';
    refreshLockUi();
    $('#lockDialog').showModal();
  }

  async function saveLockSettings() {
    const msg = $('#lockSettingsMsg');
    const cur = $('#curPass').value;
    const next = $('#newPass').value;
    const next2 = $('#newPass2').value;
    const hint = $('#passHint').value.trim();
    const minutes = Number($('#autoLock').value);
    try {
      if (Lock.enabled()) {
        if (!(await Lock.verify(cur))) { msg.textContent = '⚠︎ Current passcode is wrong.'; return; }
        if (!next && !next2) {
          // Keep the passcode; only update the hint / auto-lock.
          await Lock.set(cur, hint, minutes);
          msg.textContent = '✓ Saved.';
          return;
        }
      }
      if (next.length < 4) { msg.textContent = '⚠︎ Use at least 4 characters.'; return; }
      if (next !== next2) { msg.textContent = '⚠︎ The two passcodes don’t match.'; return; }
      if (hint && next && hint.toLowerCase().includes(next.toLowerCase())) { msg.textContent = '⚠︎ The hint shouldn’t contain the passcode.'; return; }
      await Lock.set(next, hint, minutes);
      for (const id of ['#curPass', '#newPass', '#newPass2']) $(id).value = '';
      refreshLockUi();
      msg.textContent = '✓ Lock is on. Daywell will ask for this passcode.';
    } catch (err) {
      msg.textContent = '⚠︎ ' + (err && err.message ? err.message : err);
    }
  }

  async function disableLock() {
    const msg = $('#lockSettingsMsg');
    try {
      if (!(await Lock.verify($('#curPass').value))) { msg.textContent = '⚠︎ Enter your current passcode to turn the lock off.'; return; }
      if (!confirm('Turn off the passcode lock?')) return;
      await Lock.disable();
      $('#curPass').value = '';
      refreshLockUi();
      msg.textContent = 'Lock is off.';
    } catch (err) {
      msg.textContent = '⚠︎ ' + (err && err.message ? err.message : err);
    }
  }

  function onVisibilityForLock() {
    if (!Lock.enabled()) return;
    const minutes = Lock.autoLockMinutes();
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      // "Immediately" also hides your page from the app-switcher preview.
      if (minutes === 0) showLockScreen();
    } else if (hiddenAt && minutes > 0 && Date.now() - hiddenAt >= minutes * 60000) {
      showLockScreen();
    }
    if (document.visibilityState === 'visible') hiddenAt = null;
  }

  // ---------- ink setup ----------
  // Write tab: typed / Scribble text on notebook pages that flow onto the next page.
  const writer = new WritePages({
    scroller: $('#writeScroller'),
    stack: $('#writeStack'),
    addBtn: $('#addWritePageBtn'),
    onInput: () => {
      if (state.loadFailed) return;
      state.day.text = writer.text;
      markDayDirty();
    },
  });

  const pad = new InkPad({
    scroller: $('#inkScroller'),
    stage: $('#inkStage'),
    layer: $('#inkLayer'),
    sheets: $('#inkSheets'),
    addPageBtn: $('#addPageBtn'),
    canvas: $('#inkCanvas'),
    live: $('#liveCanvas'),
    onChange: markInkDirty,
    onPage: (page, total) => { $('#pageIndicator').textContent = `Page ${page} of ${total}`; },
    onHistory: () => {
      $('#undoBtn').disabled = !pad.canUndo;
      $('#redoBtn').disabled = !pad.canRedo;
    },
  });

  function setupInkbar() {
    const prefs = JSON.parse(localStorage.getItem('daywell.ink') || '{}');
    pad.tool = ['pen', 'highlighter', 'eraser'].includes(prefs.tool) ? prefs.tool : 'pen';
    pad.color = prefs.color || 'ink';
    pad.size = Number(prefs.size) || 3.5;
    pad.setAllowFinger(!!prefs.finger);
    const paper = ['lined', 'dotted', 'blank'].includes(prefs.paper) ? prefs.paper : 'lined';
    const savePrefs = () => localStorage.setItem('daywell.ink', JSON.stringify({
      tool: pad.tool, color: pad.color, size: pad.size, finger: pad.allowFinger, paper: $('#paperSelect').value,
    }));

    const colorGroup = $('#colorGroup');
    for (const name of Object.keys(InkPad.palette())) {
      colorGroup.append(el('button', { class: 'swatch', 'data-color': name, 'aria-label': name }));
    }
    const paintSwatches = () => {
      colorGroup.querySelectorAll('.swatch').forEach(b => { b.style.background = InkPad.color(b.dataset.color); });
    };
    paintSwatches();
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintSwatches);

    const refresh = () => {
      document.querySelectorAll('#toolGroup button').forEach(b => b.classList.toggle('on', b.dataset.tool === pad.tool));
      colorGroup.querySelectorAll('.swatch').forEach(b => b.classList.toggle('on', b.dataset.color === pad.color));
      document.querySelectorAll('#sizeGroup button').forEach(b => b.classList.toggle('on', Number(b.dataset.size) === pad.size));
    };

    $('#toolGroup').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      pad.releaseInput(); // tapping a tool also un-sticks the Pencil if Safari lost track of it
      pad.tool = b.dataset.tool; refresh(); savePrefs();
    });
    colorGroup.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      pad.color = b.dataset.color;
      if (pad.tool === 'eraser') pad.tool = 'pen';
      refresh(); savePrefs();
    });
    $('#sizeGroup').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      pad.size = Number(b.dataset.size);
      if (pad.tool === 'eraser') pad.tool = 'pen';
      refresh(); savePrefs();
    });
    $('#undoBtn').addEventListener('click', () => pad.undo());
    $('#redoBtn').addEventListener('click', () => pad.redo());

    const paperSel = $('#paperSelect');
    paperSel.value = paper;
    // The paper choice (lined / dotted / blank) applies to both Ink and Write pages.
    const applyPaper = () => { $('#inkStage').className = $('#writeStack').className = 'paper-' + paperSel.value; };
    applyPaper();
    paperSel.addEventListener('change', () => { applyPaper(); savePrefs(); });

    const finger = $('#fingerToggle');
    finger.checked = pad.allowFinger;
    finger.addEventListener('change', () => { pad.setAllowFinger(finger.checked); savePrefs(); });

    refresh();
  }

  // ---------- events ----------
  function wire() {
    $('#prevDay').addEventListener('click', () => goTo(addDays(state.id, -1)));
    $('#nextDay').addEventListener('click', () => goTo(addDays(state.id, 1)));
    $('#todayBtn').addEventListener('click', () => goTo(todayId()));
    $('#sideToday').addEventListener('click', () => { openSidebar(false); showDay(todayId()); });
    $('#menuBtn').addEventListener('click', () => openSidebar(true));
    $('#closeSidebar').addEventListener('click', () => openSidebar(false));
    $('#backdrop').addEventListener('click', () => openSidebar(false));
    $('#calPrev').addEventListener('click', () => { state.calMonth = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() - 1, 1); renderCalendar(); });
    $('#calNext').addEventListener('click', () => { state.calMonth = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() + 1, 1); renderCalendar(); });

    document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));


    if (localStorage.getItem('daywell.hintDismissed')) $('#scribbleHint').hidden = true;
    $('#dismissHint').addEventListener('click', () => {
      $('#scribbleHint').hidden = true;
      localStorage.setItem('daywell.hintDismissed', '1');
    });

    $('#addTaskForm').addEventListener('submit', (e) => {
      e.preventDefault();
      if (state.loadFailed) return;
      const input = $('#newTask');
      const title = input.value.trim();
      if (!title) return;
      state.day.tasks.push({ id: uid(), title, done: false });
      input.value = '';
      markDayDirty();
      renderTasks();
      input.focus();
    });
    $('#moveUnfinished').addEventListener('click', moveUnfinished);

    $('#openTopics').addEventListener('click', openTopics);
    $$('[data-edit-topics]').forEach(b => b.addEventListener('click', openTopics));
    $('#addTopicBtn').addEventListener('click', addTopic);
    $('#newTopic').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addTopic(); } });
    $('#topicsDialog').addEventListener('close', () => { saveTopics(); renderTopics(); });

    $('#openBackup').addEventListener('click', openBackup);
    $('#exportBtn').addEventListener('click', exportBackup);
    $('#importInput').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) importBackup(f);
      e.target.value = '';
    });

    $('#lockForm').addEventListener('submit', tryUnlock);
    $('#forgotBtn').addEventListener('click', () => { $('#forgotText').hidden = false; });
    $('#openLock').addEventListener('click', openLockSettings);
    $('#lockNow').addEventListener('click', showLockScreen);
    $('#saveLockBtn').addEventListener('click', saveLockSettings);
    $('#disableLockBtn').addEventListener('click', disableLock);
    $('#autoLock').addEventListener('change', async () => {
      try {
        await Lock.setAutoLock(Number($('#autoLock').value));
        $('#lockSettingsMsg').textContent = '✓ Auto-lock updated.';
      } catch (err) { $('#lockSettingsMsg').textContent = '⚠︎ ' + (err && err.message ? err.message : err); }
    });
    document.addEventListener('visibilitychange', onVisibilityForLock);

    // Save immediately whenever the app is hidden, switched away from, or closed.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAll(); });
    window.addEventListener('pagehide', () => { flushAll(); });
    window.addEventListener('beforeunload', () => { if (dayDirty || inkDirty) flushAll(); });

    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { if (state.tab === 'ink') pad.resize(true); }, 150);
    });

    window.addEventListener('online', updateNet);
    window.addEventListener('offline', updateNet);
  }

  // ---------- start ----------
  async function init() {
    $('#appVersion').textContent = 'Daywell ' + APP_VERSION;
    if ('serviceWorker' in navigator) {
      // If a newer version takes over while the app is open, save and reload once to show it.
      const hadController = !!navigator.serviceWorker.controller;
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', async () => {
        if (!hadController || reloading) return;
        reloading = true;
        await flushAll();
        location.reload();
      });
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          // iPad Home Screen apps often resume instead of restarting, so check for updates on return too.
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && navigator.onLine) reg.update().catch(() => {});
          });
          if (navigator.onLine) reg.update().catch(() => {});
        })
        .catch(err => console.warn('Offline cache not available:', err));
    }
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});
    }
    setupInkbar();
    wire();
    updateNet();
    // Decide on the lock BEFORE anything becomes visible (body starts with class "locked").
    try {
      await Lock.load();
    } catch (err) {
      console.warn('Could not read lock settings', err);
    }
    if (Lock.enabled()) showLockScreen();
    else document.body.classList.remove('locked');
    refreshLockUi();
    try {
      await loadTopics();
      await buildIndex();
    } catch (err) {
      setStatus('error', err);
    }
    const topicNameById = (topicId) => { const t = state.topics.find(x => x.id === topicId); return t ? topicName(t) : ''; };
    DW.calendar.init({
      openDay,
      topicName: topicNameById,
      hasPage: (id) => state.pages.has(id),
      hasInk: (id) => !!(state.pages.get(id) || {}).ink,
      // The open day may have unsaved edits, so use the in-memory copy for it.
      getDay: async (id) => (id === state.id && state.day ? state.day : normalizeDay(await DB.get('days', id), id)),
    });
    DW.journals.init({ openDay, flush: flushAll, normalizeDay, topicName: topicNameById, topics: () => state.topics });
    DW.goals.init({ openWins: () => setTab('wins') });
    if (DW.routines) DW.routines.init({ changed: () => DW.calendar.render() });
    if (DW.wins) DW.wins.init({ changed: () => {} });
    try {
      await DW.calendar.load();
    } catch (err) {
      setStatus('error', err);
    }
    await goTo(todayId());
    setTab(state.tab);
    if (!state.loadFailed) setStatus('', 'Ready');
  }

  init();
})();
