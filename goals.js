/* Daywell Goals: a personal vision board for any year.
 * Boards for each part of life; pins with a photo/screenshot, link, and short note.
 * Each goal can be Planned, In progress, or Achieved, shown as a small badge so the
 * board stays inspiring rather than becoming a task list. Wins from the Wins tab show
 * up here too, so you can see how far you've come. */
DW.goals = (() => {
  const { $, $$, el, uid, errText } = DW;

  const STATUSES = [
    ['planned', 'Planned', '☆'],
    ['progress', 'In progress', '◐'],
    ['achieved', 'Achieved', '✨'],
  ];
  const statusInfo = (k) => STATUSES.find(s => s[0] === k) || STATUSES[0];
  const BOARD_COLORS = [
    ['#c0643f', 'Clay'], ['#e11d48', 'Rose'], ['#db2777', 'Pink'], ['#8b5cf6', 'Purple'], ['#0284c7', 'Blue'],
    ['#0d9488', 'Teal'], ['#16a34a', 'Green'], ['#d97706', 'Amber'], ['#64748b', 'Slate'],
  ];
  const SUGGESTED = [['💪🏾', 'Health & body'], ['💼', 'Career & money'], ['🏡', 'Home'], ['✈️', 'Travel'],
    ['💞', 'Relationships'], ['🎮', 'Content & streaming'], ['🧘🏾‍♀️', 'Peace & self-care'], ['📚', 'Learning']];

  const defaultYear = () => { const t = new Date(); return t.getMonth() === 11 ? t.getFullYear() + 1 : t.getFullYear(); };

  const g = {
    loaded: false,
    year: Number(localStorage.getItem('daywell.goalYear')) || defaultYear(),
    boards: [],
    pins: [],
    wins: [],
    board: 'all',        // selected board id or 'all'
    status: 'all',       // status filter
    showWins: localStorage.getItem('daywell.goalShowWins') !== '0',
    arrange: false,
    editing: null,       // pin being edited
    editingBoard: null,
    pendingImage: undefined, // Blob (new), null (removed), undefined (unchanged)
    pool: DW.urlPool(),
    hooks: null,
  };

  // ---------- data ----------
  function normBoard(b) {
    return {
      id: typeof b.id === 'string' ? b.id : uid(), schema: 1,
      year: Number(b.year) || g.year, name: typeof b.name === 'string' ? b.name : 'Board',
      emoji: typeof b.emoji === 'string' ? b.emoji : '⭐', color: typeof b.color === 'string' ? b.color : '#c0643f',
      order: Number(b.order) || 0,
    };
  }
  function normPin(p) {
    return {
      id: typeof p.id === 'string' ? p.id : uid(), schema: 1,
      boardId: typeof p.boardId === 'string' ? p.boardId : '',
      title: typeof p.title === 'string' ? p.title : '', note: typeof p.note === 'string' ? p.note : '',
      link: typeof p.link === 'string' ? p.link : '',
      status: STATUSES.some(s => s[0] === p.status) ? p.status : 'planned',
      size: p.size === 'wide' ? 'wide' : 'normal',
      order: Number(p.order) || 0,
      image: p.image instanceof Blob ? p.image : null,
      achievedAt: p.achievedAt || null, createdAt: p.createdAt || new Date().toISOString(), updatedAt: p.updatedAt || null,
    };
  }

  async function load() {
    const [boards, pins, wins] = await Promise.all([DB.all('boards'), DB.all('pins'), DB.all('wins')]);
    g.boards = boards.map(normBoard);
    g.pins = pins.map(normPin);
    g.wins = wins || [];
    g.loaded = true;
  }

  const yearBoards = () => g.boards.filter(b => b.year === g.year).sort((a, b) => a.order - b.order);
  const boardOf = (id) => g.boards.find(b => b.id === id);

  // ---------- rendering ----------
  async function show() {
    try {
      // Wins can change in the Wins tab, so refresh them each time the board opens.
      if (!g.loaded) await load(); else g.wins = await DB.all('wins');
    } catch (err) {
      $('#pinGrid').replaceChildren(el('p', { class: 'error-text', text: '⚠︎ Couldn’t load your goals: ' + errText(err) }));
      return;
    }
    render();
  }

  function render() {
    if (!g.loaded) return;
    $('#yearLabel').textContent = String(g.year);
    if (g.board !== 'all' && !yearBoards().some(b => b.id === g.board)) g.board = 'all';
    $('#arrangeBtn').textContent = g.arrange ? 'Done arranging' : 'Arrange';
    $('#arrangeBtn').classList.toggle('on', g.arrange);
    renderBoardChips();
    renderStatusFilter();
    renderPins();
  }

  function renderBoardChips() {
    const wrap = $('#boardChips');
    const boards = yearBoards();
    wrap.replaceChildren(
      el('button', { type: 'button', class: 'board-chip', 'aria-pressed': String(g.board === 'all'), text: 'All boards',
        onclick: () => { g.board = 'all'; render(); } }),
      ...boards.map(b => el('button', {
        type: 'button', class: 'board-chip', style: `--c:${b.color}`, 'aria-pressed': String(g.board === b.id),
        onclick: () => { if (g.board === b.id) openBoardEditor(b); else { g.board = b.id; render(); } },
        title: g.board === b.id ? 'Tap again to edit this board' : b.name,
      }, [el('span', { text: b.emoji + ' ' }), b.name, g.board === b.id ? el('span', { class: 'chip-edit', text: ' ✎' }) : null])),
      el('button', { type: 'button', class: 'board-chip add', text: '+ Board', onclick: () => openBoardEditor(null) }),
    );
  }

  function renderStatusFilter() {
    const wrap = $('#statusFilter');
    const opts = [['all', 'All']].concat(STATUSES.map(s => [s[0], s[1]]));
    wrap.replaceChildren(
      ...opts.map(([k, label]) => el('button', { type: 'button', class: 'filter-pill', 'aria-pressed': String(g.status === k), text: label,
        onclick: () => { g.status = k; render(); } })),
      el('label', { class: 'toggle small-toggle' }, [
        (() => { const c = el('input', { type: 'checkbox' }); c.checked = g.showWins;
          c.addEventListener('change', () => { g.showWins = c.checked; localStorage.setItem('daywell.goalShowWins', c.checked ? '1' : '0'); render(); });
          return c; })(),
        ' 🏆 Show my wins',
      ]),
    );
  }

  function visiblePins() {
    const boardIds = new Set(yearBoards().map(b => b.id));
    return g.pins
      .filter(p => boardIds.has(p.boardId))
      .filter(p => g.board === 'all' || p.boardId === g.board)
      .filter(p => g.status === 'all' || p.status === g.status)
      .sort((a, b) => a.order - b.order || (a.createdAt < b.createdAt ? -1 : 1));
  }

  function visibleWins() {
    if (!g.showWins || g.board !== 'all' || (g.status !== 'all' && g.status !== 'achieved')) return [];
    return g.wins.filter(w => w && typeof w.date === 'string' && w.date.startsWith(String(g.year)))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }

  function renderPins() {
    g.pool.clear();
    const grid = $('#pinGrid');
    const boards = yearBoards();
    const pins = visiblePins();
    const wins = visibleWins();

    // Gentle summary, not a scoreboard.
    const all = g.pins.filter(p => boards.some(b => b.id === p.boardId) && (g.board === 'all' || p.boardId === g.board));
    const n = (k) => all.filter(p => p.status === k).length;
    $('#goalsSummary').textContent = all.length
      ? `${all.length} goal${all.length === 1 ? '' : 's'} · ✨ ${n('achieved')} achieved · ◐ ${n('progress')} in progress · ☆ ${n('planned')} planned`
      : '';

    if (!boards.length) {
      grid.replaceChildren(el('div', { class: 'empty-state goals-empty' }, [
        el('p', { class: 'big', text: '🌟' }),
        el('p', { text: `Start your ${g.year} vision board. Pick a few boards for the parts of life you want to grow:` }),
        el('div', { class: 'suggest-row' }, SUGGESTED.map(([emoji, name], i) => el('button', {
          type: 'button', class: 'board-chip', style: `--c:${BOARD_COLORS[i % BOARD_COLORS.length][0]}`, text: `${emoji} ${name}`,
          onclick: async (e) => { e.currentTarget.disabled = true; await createBoard({ emoji, name, color: BOARD_COLORS[i % BOARD_COLORS.length][0] }); },
        }))),
        g.year !== new Date().getFullYear() && g.boards.some(b => b.year === g.year - 1)
          ? el('button', { type: 'button', class: 'pill-btn ghost', text: `Bring over my ${g.year - 1} boards (not their pins)`, onclick: copyLastYearBoards })
          : null,
      ]));
      return;
    }

    const cards = [];
    for (const p of pins) cards.push(pinCard(p));
    for (const w of wins) cards.push(winCard(w));
    if (!cards.length) {
      grid.replaceChildren(el('div', { class: 'empty-state' }, [
        el('p', { text: g.status === 'all' ? 'Nothing pinned here yet. Add a photo, a screenshot, a link, or a few words about what you want.' : 'Nothing with this status right now.' }),
        el('button', { type: 'button', class: 'pill-btn', text: '+ Add to the board', onclick: () => openPinEditor(null) }),
      ]));
      return;
    }
    grid.replaceChildren(...cards);
    layoutSoon();
  }

  function pinCard(p) {
    const b = boardOf(p.boardId);
    const [, label, icon] = statusInfo(p.status);
    const inner = el('div', { class: 'pin-inner' }, [
      p.image ? el('img', { class: 'pin-img', src: g.pool.url(p.image), alt: '', loading: 'lazy', onload: layoutSoon }) : null,
      el('div', { class: 'pin-body' }, [
        p.title.trim() ? el('h3', { class: 'pin-title', text: p.title.trim() }) : null,
        p.note.trim() ? el('p', { class: 'pin-note', text: p.note.trim() }) : null,
        p.link ? el('a', { class: 'pin-link', href: p.link, target: '_blank', rel: 'noopener noreferrer', text: '🔗 ' + DW.linkLabel(p.link),
          onclick: (e) => e.stopPropagation() }) : null,
        el('div', { class: 'pin-foot' }, [
          g.board === 'all' && b ? el('span', { class: 'pin-board', style: `--c:${b.color}`, text: `${b.emoji} ${b.name}` }) : el('span'),
          el('button', { type: 'button', class: 'status-badge s-' + p.status, title: 'Tap to change status',
            'aria-label': `Status: ${label}. Tap to change.`, text: `${icon} ${label}`,
            onclick: (e) => { e.stopPropagation(); cycleStatus(p); } }),
        ]),
      ]),
      g.arrange ? el('div', { class: 'arrange-bar' }, [
        el('button', { type: 'button', text: '◀', 'aria-label': 'Move earlier', onclick: (e) => { e.stopPropagation(); movePin(p, -1); } }),
        el('button', { type: 'button', text: p.size === 'wide' ? 'Make small' : 'Make big', onclick: (e) => { e.stopPropagation(); toggleSize(p); } }),
        el('button', { type: 'button', text: '▶', 'aria-label': 'Move later', onclick: (e) => { e.stopPropagation(); movePin(p, 1); } }),
      ]) : null,
    ]);
    return el('article', {
      class: `pin s-${p.status}` + (p.size === 'wide' ? ' wide' : '') + (p.image ? '' : ' no-img'),
      style: b ? `--c:${b.color}` : '',
      onclick: () => { if (!g.arrange) openPinEditor(p); },
    }, inner);
  }

  function winCard(w) {
    const inner = el('div', { class: 'pin-inner' }, [
      w.image instanceof Blob ? el('img', { class: 'pin-img', src: g.pool.url(w.image), alt: '', loading: 'lazy', onload: layoutSoon }) : null,
      el('div', { class: 'pin-body' }, [
        el('span', { class: 'win-ribbon', text: '🏆 Win · ' + DW.shortDate(w.date) }),
        el('h3', { class: 'pin-title', text: (w.title || 'A win').trim() }),
        w.note && w.note.trim() ? el('p', { class: 'pin-note', text: w.note.trim() }) : null,
      ]),
    ]);
    return el('article', { class: 'pin win-pin', onclick: () => g.hooks.openWins() }, inner);
  }

  // Pinterest-style masonry: each card spans as many 8px rows as its content needs.
  let layoutFrame = 0;
  function layoutSoon() {
    cancelAnimationFrame(layoutFrame);
    layoutFrame = requestAnimationFrame(layout);
  }
  function layout() {
    for (const card of $$('#pinGrid .pin')) {
      const inner = card.firstElementChild;
      if (!inner) continue;
      const h = inner.getBoundingClientRect().height;
      card.style.gridRowEnd = 'span ' + Math.max(1, Math.ceil((h + 14) / 8));
    }
  }

  // ---------- quick actions ----------
  async function savePin(p) {
    p.updatedAt = new Date().toISOString();
    await DB.put('pins', p);
    const i = g.pins.findIndex(x => x.id === p.id);
    if (i >= 0) g.pins[i] = p; else g.pins.push(p);
  }

  async function cycleStatus(p) {
    const order = STATUSES.map(s => s[0]);
    const next = order[(order.indexOf(p.status) + 1) % order.length];
    const rec = { ...p, status: next, achievedAt: next === 'achieved' ? (p.achievedAt || DW.todayId()) : null };
    try { await savePin(rec); render(); } catch (err) { alert('Couldn’t save: ' + errText(err)); }
  }

  async function movePin(p, dir) {
    const list = visiblePins();
    const i = list.findIndex(x => x.id === p.id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    // Renumber the visible pins so the swap is stable.
    [list[i], list[j]] = [list[j], list[i]];
    try {
      for (let k = 0; k < list.length; k++) {
        if (list[k].order !== k) await savePin({ ...list[k], order: k });
      }
      render();
    } catch (err) { alert('Couldn’t save: ' + errText(err)); }
  }

  async function toggleSize(p) {
    try { await savePin({ ...p, size: p.size === 'wide' ? 'normal' : 'wide' }); render(); } catch (err) { alert('Couldn’t save: ' + errText(err)); }
  }

  // ---------- boards ----------
  async function createBoard({ name, emoji, color }) {
    const b = normBoard({ id: uid(), year: g.year, name, emoji, color, order: yearBoards().length });
    try {
      await DB.put('boards', b);
      g.boards.push(b);
      render();
    } catch (err) { alert('Couldn’t save: ' + errText(err)); }
    return b;
  }

  async function copyLastYearBoards() {
    const prev = g.boards.filter(b => b.year === g.year - 1).sort((a, b) => a.order - b.order);
    for (const b of prev) await createBoard({ name: b.name, emoji: b.emoji, color: b.color });
  }

  function openBoardEditor(b) {
    g.editingBoard = b;
    $('#boardDialogTitle').textContent = b ? 'Edit board' : 'New board';
    $('#bdName').value = b ? b.name : '';
    $('#bdEmoji').value = b ? b.emoji : '⭐';
    const sel = $('#bdColor');
    sel.replaceChildren(...BOARD_COLORS.map(([hex, name]) => el('option', { value: hex, text: name })));
    sel.value = b ? b.color : BOARD_COLORS[yearBoards().length % BOARD_COLORS.length][0];
    $('#bdDelete').hidden = !b;
    $('#bdMsg').textContent = '';
    // Quick ideas for a new board (ones you already have this year are left out).
    const used = new Set(yearBoards().map(x => x.name.toLowerCase()));
    const ideas = b ? [] : SUGGESTED.filter(([, name]) => !used.has(name.toLowerCase()));
    $('#bdSuggest').replaceChildren(...ideas.map(([emoji, name]) => el('button', {
      type: 'button', class: 'filter-pill', text: `${emoji} ${name}`,
      onclick: () => { $('#bdEmoji').value = emoji; $('#bdName').value = name; },
    })));
    $('#bdSuggest').hidden = !ideas.length;
    $('#boardDialog').showModal();
  }

  async function saveBoardEditor() {
    const name = $('#bdName').value.trim();
    if (!name) { $('#bdMsg').textContent = '⚠︎ Give the board a name.'; return; }
    const emoji = $('#bdEmoji').value.trim() || '⭐';
    const color = $('#bdColor').value;
    try {
      if (g.editingBoard) {
        const rec = { ...g.editingBoard, name, emoji, color };
        await DB.put('boards', rec);
        g.boards = g.boards.map(b => (b.id === rec.id ? rec : b));
      } else {
        const b = await createBoard({ name, emoji, color });
        g.board = b.id;
      }
      $('#boardDialog').close();
      render();
    } catch (err) { $('#bdMsg').textContent = '⚠︎ ' + errText(err); }
  }

  async function deleteBoard() {
    const b = g.editingBoard;
    if (!b) return;
    const pins = g.pins.filter(p => p.boardId === b.id);
    if (!confirm(`Delete the “${b.name}” board${pins.length ? ` and its ${pins.length} pin${pins.length === 1 ? '' : 's'}` : ''}? This can’t be undone.`)) return;
    try {
      for (const p of pins) await DB.remove('pins', p.id);
      await DB.remove('boards', b.id);
      g.pins = g.pins.filter(p => p.boardId !== b.id);
      g.boards = g.boards.filter(x => x.id !== b.id);
      g.board = 'all';
      $('#boardDialog').close();
      render();
    } catch (err) { $('#bdMsg').textContent = '⚠︎ ' + errText(err); }
  }

  // ---------- pin editor ----------
  function setStatusSeg(k) {
    $$('#pdStatus button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.status === k)));
  }

  let previewUrl = null;
  function setPreview(blob) {
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    const img = $('#pdPreview');
    if (blob) { previewUrl = URL.createObjectURL(blob); img.src = previewUrl; img.hidden = false; }
    else { img.removeAttribute('src'); img.hidden = true; }
    $('#pdRemovePhoto').hidden = !blob;
    $('#pdPhotoLabel').textContent = blob ? 'Change photo' : '📷 Add a photo or screenshot';
  }

  function openPinEditor(p) {
    const boards = yearBoards();
    if (!boards.length) { openBoardEditor(null); return; }
    g.editing = p;
    g.pendingImage = undefined;
    $('#pinDialogTitle').textContent = p ? 'Edit' : 'Add to your board';
    $('#pdBoard').replaceChildren(...boards.map(b => el('option', { value: b.id, text: `${b.emoji} ${b.name}` })));
    $('#pdBoard').value = p ? p.boardId : (g.board !== 'all' ? g.board : boards[0].id);
    $('#pdTitle').value = p ? p.title : '';
    $('#pdNote').value = p ? p.note : '';
    $('#pdLink').value = p ? p.link : '';
    setStatusSeg(p ? p.status : 'planned');
    $('#pdWide').checked = !!(p && p.size === 'wide');
    setPreview(p && p.image ? p.image : null);
    $('#pdDelete').hidden = !p;
    $('#pdMsg').textContent = '';
    $('#pinDialog').showModal();
  }

  async function onPhotoPicked(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    $('#pdMsg').textContent = 'Adding photo…';
    try {
      const blob = await DW.shrinkImage(file);
      g.pendingImage = blob;
      setPreview(blob);
      $('#pdMsg').textContent = '';
    } catch (err) { $('#pdMsg').textContent = '⚠︎ ' + errText(err); }
  }

  async function savePinEditor() {
    const title = $('#pdTitle').value.trim();
    const note = $('#pdNote').value.trim();
    const linkRaw = $('#pdLink').value.trim();
    const link = DW.safeLink(linkRaw);
    if (linkRaw && !link) { $('#pdMsg').textContent = '⚠︎ That link doesn’t look like a web address.'; return; }
    const image = g.pendingImage !== undefined ? g.pendingImage : (g.editing ? g.editing.image : null);
    if (!title && !note && !link && !image) { $('#pdMsg').textContent = '⚠︎ Add a photo, a title, a note, or a link.'; return; }
    const status = ($$('#pdStatus button').find(b => b.getAttribute('aria-pressed') === 'true') || {}).dataset?.status || 'planned';
    const base = g.editing || { id: uid(), order: Math.max(-1, ...g.pins.map(p => p.order)) + 1, createdAt: new Date().toISOString() };
    const rec = normPin({
      ...base, boardId: $('#pdBoard').value, title, note, link, status, image,
      size: $('#pdWide').checked ? 'wide' : 'normal',
      achievedAt: status === 'achieved' ? (base.achievedAt || DW.todayId()) : null,
    });
    try {
      $('#pdSave').disabled = true;
      await savePin(rec);
      $('#pinDialog').close();
      render();
    } catch (err) {
      $('#pdMsg').textContent = '⚠︎ Not saved: ' + errText(err);
    } finally { $('#pdSave').disabled = false; }
  }

  async function deletePin() {
    const p = g.editing;
    if (!p || !confirm('Remove this from your board?')) return;
    try {
      await DB.remove('pins', p.id);
      g.pins = g.pins.filter(x => x.id !== p.id);
      $('#pinDialog').close();
      render();
    } catch (err) { $('#pdMsg').textContent = '⚠︎ ' + errText(err); }
  }

  function setYear(y) {
    if (!Number.isInteger(y) || y < 1900 || y > 2200) return;
    g.year = y;
    g.board = 'all';
    localStorage.setItem('daywell.goalYear', String(y));
    render();
  }

  // From the Vision Book: adds a goal to that year's boards, making a board for the chapter if needed.
  async function fromVision({ title, note, year, chapter, image }) {
    if (!g.loaded) await load();
    const mine = g.boards.filter(b => b.year === year);
    let b = mine.find(x => x.name.toLowerCase() === chapter.toLowerCase());
    if (!b) {
      b = normBoard({ id: uid(), year, name: chapter, emoji: '🌷', color: BOARD_COLORS[mine.length % BOARD_COLORS.length][0], order: mine.length });
      await DB.put('boards', b);
      g.boards.push(b);
    }
    const p = normPin({ id: uid(), boardId: b.id, title, note, image, order: Math.max(-1, ...g.pins.map(x => x.order)) + 1 });
    await savePin(p);
    return p;
  }

  // ---------- setup ----------
  function init(hooks) {
    g.hooks = hooks;
    $('#yearPrev').addEventListener('click', () => setYear(g.year - 1));
    $('#yearNext').addEventListener('click', () => setYear(g.year + 1));
    $('#yearLabel').addEventListener('click', () => {
      const v = prompt('Which year’s goals?', String(g.year));
      if (v != null) setYear(parseInt(v, 10));
    });
    $('#addPinBtn').addEventListener('click', () => openPinEditor(null));
    $('#arrangeBtn').addEventListener('click', () => { g.arrange = !g.arrange; render(); });
    $('#bdSave').addEventListener('click', saveBoardEditor);
    $('#bdDelete').addEventListener('click', deleteBoard);
    $('#pdSave').addEventListener('click', savePinEditor);
    $('#pdDelete').addEventListener('click', deletePin);
    $('#pdPhoto').addEventListener('change', onPhotoPicked);
    $('#pdRemovePhoto').addEventListener('click', () => { g.pendingImage = null; setPreview(null); });
    $('#pdStatus').addEventListener('click', (e) => { const b = e.target.closest('button[data-status]'); if (b) setStatusSeg(b.dataset.status); });
    $('#pinDialog').addEventListener('close', () => { setPreview(null); g.editing = null; g.pendingImage = undefined; });
    window.addEventListener('resize', layoutSoon);
  }

  return { init, show, render, fromVision, add: () => openPinEditor(null), reload: async () => { g.loaded = false; await load(); } };
})();
