/* Daywell Brain Dump: catch a thought now, sort it out later (or never).
 *   notes { id, text, image: Blob|null, starred, archived, createdAt, updatedAt }
 * Tags are just #words inside the text, so there is nothing extra to fill in. */
DW.dump = (() => {
  const { $, el, icon, uid, errText } = DW;
  const DRAFT = 'daywell.dumpDraft'; // an unfinished thought survives closing the app
  const s = { list: [], query: '', tag: '', archived: false, editing: null, image: undefined, newImage: null, pool: DW.urlPool() };
  const tagsOf = (t) => [...new Set((t.match(/#[\p{L}\p{N}_-]+/gu) || []).map(x => x.toLowerCase()))];

  async function show() {
    try { s.list = await DB.all('notes'); } catch (err) { $('#dumpList').replaceChildren(el('p', { class: 'error-text', text: '⚠︎ Couldn’t load: ' + errText(err) })); return; }
    render();
  }

  async function add(text, image = null) {
    const now = new Date().toISOString();
    await DB.put('notes', { id: uid(), schema: 1, text: text.trim(), image, starred: false, archived: false, createdAt: now, updatedAt: now });
  }

  function render() {
    s.pool.clear();
    const q = s.query.trim().toLowerCase();
    const live = s.list.filter(n => !!n.archived === s.archived);
    const tags = [...new Set(live.flatMap(n => tagsOf(n.text || '')))].sort();
    if (s.tag && !tags.includes(s.tag)) s.tag = '';
    $('#dumpTags').replaceChildren(
      ...tags.map(t => el('button', { type: 'button', class: 'filter-pill', 'aria-pressed': String(s.tag === t), text: t, onclick: () => { s.tag = s.tag === t ? '' : t; render(); } })),
      el('button', { type: 'button', class: 'filter-pill', 'aria-pressed': String(s.archived), text: 'Archive', onclick: () => { s.archived = !s.archived; render(); } }));
    const found = live.filter(n => (!q || (n.text || '').toLowerCase().includes(q)) && (!s.tag || tagsOf(n.text || '').includes(s.tag)))
      .sort((a, b) => (!!b.starred - !!a.starred) || (a.createdAt < b.createdAt ? 1 : -1));
    $('#dumpList').className = found.length ? 'dump-grid' : '';
    $('#dumpList').replaceChildren(...(found.length ? found.map(card) : [el('p', { class: 'empty-state', text:
      q || s.tag ? 'Nothing matches.' : s.archived ? 'Nothing archived.' : 'Ideas, half-thoughts, screenshots, video titles. Put them here and move on with your day.' })]));
  }

  function card(n) {
    return el('article', { class: 'note' }, [
      n.image instanceof Blob ? el('img', { src: s.pool.url(n.image), alt: '', loading: 'lazy' }) : null,
      el('div', { class: 'note-body' }, [
        n.text ? el('p', { text: n.text }) : null,
        el('div', { class: 'note-foot' }, [
          el('span', { text: DW.relDay(DW.idOf(new Date(n.createdAt))) }), el('span', { class: 'spacer' }),
          el('button', { type: 'button', class: 'star-btn', 'aria-pressed': String(!!n.starred), 'aria-label': 'Favorite', onclick: () => save({ ...n, starred: !n.starred }) }, icon('star')),
          el('button', { type: 'button', class: 'text-btn', text: 'Open', onclick: () => edit(n) }),
        ]),
      ]),
    ]);
  }

  async function save(rec) {
    try { await DB.put('notes', { ...rec, updatedAt: new Date().toISOString() }); await show(); return true; }
    catch (err) { alert('Not saved: ' + errText(err)); return false; }
  }

  function edit(n) {
    s.editing = n; s.image = undefined;
    $('#ndText').value = n.text || '';
    $('#ndArchive').textContent = n.archived ? 'Bring back' : 'Archive';
    $('#ndPhotoLabel').textContent = n.image ? 'Change photo' : 'Add photo';
    $('#ndMsg').textContent = '';
    $('#noteDialog').showModal();
  }
  const current = () => ({ ...s.editing, text: $('#ndText').value.trim(), image: s.image === undefined ? s.editing.image : s.image });

  function init() {
    const box = $('#dumpText');
    box.value = localStorage.getItem(DRAFT) || '';
    box.addEventListener('input', () => { try { localStorage.setItem(DRAFT, box.value); } catch (_) { /* draft only */ } });
    $('#dumpPhoto').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0]; e.target.value = '';
      if (!f) return;
      try { s.newImage = await DW.shrinkImage(f); $('#dumpPhotoLabel').textContent = '✓ Photo added'; } catch (err) { alert(errText(err)); }
    });
    $('#dumpSave').addEventListener('click', async () => {
      if (!box.value.trim() && !s.newImage) { box.focus(); return; }
      $('#dumpSave').disabled = true;
      try {
        await add(box.value, s.newImage);
        box.value = ''; s.newImage = null; localStorage.removeItem(DRAFT);
        $('#dumpPhotoLabel').textContent = 'Add photo';
        await show();
      } catch (err) { alert('Not saved: ' + errText(err)); } finally { $('#dumpSave').disabled = false; }
    });
    $('#dumpSearch').addEventListener('input', (e) => { s.query = e.target.value; render(); });
    $('#ndPhoto').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0]; e.target.value = '';
      if (!f) return;
      try { s.image = await DW.shrinkImage(f); $('#ndPhotoLabel').textContent = '✓ Photo ready'; } catch (err) { $('#ndMsg').textContent = '⚠︎ ' + errText(err); }
    });
    $('#ndSave').addEventListener('click', async () => { if (await save(current())) $('#noteDialog').close(); });
    $('#ndArchive').addEventListener('click', async () => { if (await save({ ...current(), archived: !s.editing.archived })) $('#noteDialog').close(); });
    $('#ndTask').addEventListener('click', async () => {
      const title = $('#ndText').value.trim().split('\n')[0];
      if (!title) { $('#ndMsg').textContent = '⚠︎ Add a few words first.'; return; }
      try {
        await DB.put('notes', { ...current(), updatedAt: new Date().toISOString() });
        await DW.app.updateDay(DW.todayId(), d => { d.tasks.push({ id: uid(), title, done: false, top: false }); });
        $('#ndMsg').textContent = '✓ Added to today’s tasks.';
        show();
      } catch (err) { $('#ndMsg').textContent = '⚠︎ ' + errText(err); }
    });
    $('#ndDelete').addEventListener('click', async () => {
      if (!confirm('Delete this for good? (Archive keeps it out of the way instead.)')) return;
      try { await DB.remove('notes', s.editing.id); $('#noteDialog').close(); show(); } catch (err) { $('#ndMsg').textContent = '⚠︎ ' + errText(err); }
    });
  }
  return { init, show, add };
})();
