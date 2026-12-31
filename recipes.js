/* Daywell Recipes.
 *   recipes { id, title, kind, image: Blob|null, videoId, servings, minutes, ingredients (one per line), steps, link, tags: [], calories, protein, favorite, createdAt }
 *     kind: a key from KINDS below, or empty. Older recipes with a tag like "dinner" are shown under Dinner without being changed.
 *   recipeVideos { id, video: Blob, size, createdAt }   kept apart, so lists stay fast. Too big for the backup file, so they are not in it.
 * A link from Instagram, TikTok or YouTube can play here, but nothing is loaded from those sites until Play is tapped. */
DW.recipes = (() => {
  const { el, uid, icon, attempt } = DW;
  const KINDS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['side', 'Sides'], ['dessert', 'Dessert'], ['snack', 'Snacks'], ['drink', 'Drinks'], ['sauce', 'Sauces & dips']];
  const WORDS = { breakfast: 'breakfast', brunch: 'breakfast', lunch: 'lunch', dinner: 'dinner', side: 'side', sides: 'side', dessert: 'dessert', desserts: 'dessert', snack: 'snack', snacks: 'snack', drink: 'drink', drinks: 'drink', sauce: 'sauce', sauces: 'sauce' };
  const MAX_MB = 200;
  const s = { q: '', tag: '', kind: '', fav: false, pool: DW.urlPool() };
  const kindOf = (r) => r.kind || WORDS[(r.tags || []).find(t => WORDS[t])] || '';
  const lines = (r) => (r.ingredients || '').split('\n').map(x => x.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean);
  const facts = (r) => [r.minutes != null ? `${r.minutes} min` : '', r.servings != null ? `serves ${r.servings}` : ''].filter(Boolean).join(' · ');

  // ---------- videos ----------
  async function saveVideo(file) {
    const mb = file.size / 1048576;
    if (mb > MAX_MB) throw new Error(`That video is ${Math.round(mb)} MB. Please use one under ${MAX_MB} MB, or paste its link instead.`);
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate().catch(() => ({}));
      if (e.quota && e.quota - e.usage < file.size * 1.2) throw new Error('There isn’t enough room on this iPad for that video. Try pasting its link instead.');
    }
    // A full copy, so it still plays if the original leaves Photos.
    const video = new Blob([await file.arrayBuffer()], { type: file.type || 'video/mp4' }), id = uid();
    await DB.put('recipeVideos', { id, schema: 1, video, size: video.size, createdAt: new Date().toISOString() });
    const back = await DB.get('recipeVideos', id);
    if (!back || !(back.video instanceof Blob) || back.video.size !== file.size) { await DB.remove('recipeVideos', id); throw new Error('That video couldn’t be saved. Please try again.'); }
    return id;
  }
  // A still from the video, for the recipe card. No still is fine too.
  async function still(file) {
    const url = URL.createObjectURL(file), v = el('video', { muted: true, playsinline: true, preload: 'auto' }); v.muted = true;
    const on = (name) => new Promise((yes, no) => { v.addEventListener(name, yes, { once: true }); v.addEventListener('error', no, { once: true }); setTimeout(no, 6000); });
    try {
      const ready = on('loadeddata'); v.src = url; v.load(); await ready;
      const there = on('seeked'); v.currentTime = Math.min(1, (v.duration || 2) / 3); await there;
      const k = Math.min(1, 900 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
      if (!c.width || !c.height) return null;
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      return await new Promise(yes => c.toBlob(yes, 'image/jpeg', .85));
    } catch (_) { return null; } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
  }
  // Links that can play inside Daywell. Anything else just opens as a normal link.
  function player(href) {
    const link = DW.safeLink(href); if (!link) return null;
    const u = new URL(link), host = u.hostname.replace(/^(www|m)\./, ''), p = u.pathname; let m;
    if (host === 'instagram.com' && (m = p.match(/^\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]{5,})/))) return { site: 'Instagram', src: `https://www.instagram.com/${m[1] === 'reels' ? 'reel' : m[1]}/${m[2]}/embed/`, refer: 'no-referrer' };
    if (host === 'tiktok.com' && (m = p.match(/\/video\/(\d+)/))) return { site: 'TikTok', src: `https://www.tiktok.com/player/v1/${m[1]}`, refer: 'no-referrer' };
    m = host === 'youtu.be' ? p.match(/^\/([\w-]{11})/) : host === 'youtube.com' ? (p.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/) || (u.searchParams.get('v') || '').match(/^([\w-]{11})$/)) : null;
    return m ? { site: 'YouTube', src: `https://www.youtube-nocookie.com/embed/${m[1]}?playsinline=1`, wide: !p.startsWith('/shorts'), refer: 'strict-origin' } : null; // YouTube won't play without knowing which site is asking
  }
  const siteOf = (link) => { const n = DW.linkLabel(link); return /instagram/.test(n) ? 'Instagram' : /tiktok/.test(n) ? 'TikTok' : /youtu/.test(n) ? 'YouTube' : n; };

  function edit(r = {}) {
    DW.form({
      title: r.id ? 'Edit recipe' : 'New recipe', value: { ...r, kind: kindOf(r) || (r.id ? '' : s.kind) || null, tags: (r.tags || []).join(', ') },
      fields: [
        { key: 'title', label: 'Name', required: true, placeholder: 'e.g. Honey garlic salmon' },
        { key: 'kind', label: 'What kind?', type: 'pick', options: KINDS },
        { key: 'image', label: 'Photo', type: 'photo' },
        { key: 'video', label: 'Video from my Photos', type: 'video', has: !!r.videoId },
        { key: 'link', label: 'Link (Instagram, TikTok, YouTube or a website)', placeholder: 'Paste the link here' },
        { key: 'minutes', label: 'Minutes', type: 'number', half: true }, { key: 'servings', label: 'Servings', type: 'number', half: true },
        { key: 'ingredients', label: 'Ingredients, one per line', type: 'textarea', rows: 6, placeholder: '2 salmon fillets\n1 lemon' },
        { key: 'steps', label: 'Steps', type: 'textarea', rows: 6 },
        { key: 'tags', label: 'Tags, with commas between', placeholder: 'dinner, quick' },
        { key: 'calories', label: 'Calories per serving', type: 'number', half: true }, { key: 'protein', label: 'Protein per serving (g)', type: 'number', half: true },
      ],
      save: async (v) => {
        if (v.link && !DW.safeLink(v.link)) throw new Error('That link doesn’t look right.');
        const tags = [...new Set(v.tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean))];
        const { video, ...rest } = v, old = r.videoId || null;
        let videoId = video === 'keep' ? old : null;
        if (video instanceof Blob) { videoId = await saveVideo(video); if (!rest.image) rest.image = await still(video); }
        try { await DB.put('recipes', { favorite: false, createdAt: new Date().toISOString(), ...r, ...rest, kind: rest.kind || '', videoId, tags, id: r.id || uid(), schema: 1 }); }
        catch (err) { if (videoId && videoId !== old) await DB.remove('recipeVideos', videoId).catch(() => {}); throw err; }
        if (old && old !== videoId) await DB.remove('recipeVideos', old);
        await show();
      },
      removeAsk: ['Delete this recipe?', gone(r)],
      remove: r.id ? async () => { await erase(r); await show(); } : null,
    });
  }

  const gone = (r) => `“${r.title}”${r.videoId ? ', with its video,' : ''} will be gone for good.`;
  async function erase(r) { await DB.remove('recipes', r.id); if (r.videoId) await DB.remove('recipeVideos', r.videoId); }

  // The video (or photo) for the left side of an opened recipe.
  async function screenFor(r, urls, change) {
    const url = (blob) => { const u = URL.createObjectURL(blob); urls.push(u); return u; }, link = DW.safeLink(r.link), play = player(r.link), poster = r.image instanceof Blob ? url(r.image) : null;
    const pic = () => (poster ? el('img', { src: poster, alt: '' }) : el('span', { class: 'rv-blank' }, icon('recipes')));
    const out = link ? el('a', { class: 'pill-btn ghost', href: link, target: '_blank', rel: 'noopener noreferrer', text: `Open in ${siteOf(link)} ↗` }) : null;
    const rec = r.videoId ? await DB.get('recipeVideos', r.videoId) : null;
    if (rec && rec.video instanceof Blob) {
      const note = el('p', { class: 'small error-text', 'aria-live': 'polite' });
      const v = el('video', { controls: true, playsinline: true, preload: 'metadata', src: url(rec.video), 'aria-label': 'Video for ' + r.title, onerror: () => { note.textContent = '⚠︎ This video won’t play here. Try adding it again.'; } });
      if (poster) v.poster = poster;
      return [el('div', { class: 'rv-screen' }, v), note, out];
    }
    const lost = r.videoId ? el('p', { class: 'muted small', text: 'This recipe’s video isn’t on this iPad. Videos aren’t part of backups, so add it again from Photos.' }) : null;
    if (play) {
      const box = el('div', { class: 'rv-screen' + (play.wide ? ' wide' : '') });
      const btn = el('button', { type: 'button', class: 'rv-play', 'aria-label': `Play from ${play.site}`, onclick: () => box.replaceChildren(el('iframe', { src: play.src, title: `${play.site} video for ${r.title}`, referrerpolicy: play.refer, allow: 'fullscreen; encrypted-media; picture-in-picture', allowfullscreen: true, sandbox: 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation' })) }, [pic(), el('span', { class: 'rv-go' }, [el('i', { 'aria-hidden': 'true', text: '▶' }), `Play from ${play.site}`])]);
      box.append(btn);
      return [lost, box, out, el('p', { class: 'muted small', text: `Needs internet. Tapping Play connects to ${play.site}.` })];
    }
    return [lost, el('div', { class: 'rv-screen still' }, pic()), out, r.videoId ? null : el('button', { type: 'button', class: 'pill-btn ghost', text: '+ Add a video', onclick: change })];
  }

  async function open(id) {
    const r = await DB.get('recipes', id);
    if (!r) return;
    const urls = [], msg = el('p', { class: 'small', 'aria-live': 'polite' }), items = lines(r), kind = (KINDS.find(k => k[0] === kindOf(r)) || [])[1];
    const change = () => { d.close(); edit(r); };
    const left = (await screenFor(r, urls, change)).filter(Boolean);
    const slot = { breakfast: 'breakfast', lunch: 'lunch', dessert: 'snack', snack: 'snack', drink: 'snack' }[kindOf(r)] || 'dinner';
    // Tap an ingredient while cooking to cross it off. It starts fresh next time.
    const ing = items.map(x => el('li', {}, el('button', { type: 'button', role: 'checkbox', 'aria-checked': 'false', onclick: (e) => { const b = e.currentTarget; b.setAttribute('aria-checked', String(b.getAttribute('aria-checked') !== 'true')); } }, [el('i', { 'aria-hidden': 'true' }), el('span', { text: x })])));
    const d = DW.popup([el('div', { class: 'rv' }, [
      el('div', { class: 'rv-left' }, left),
      el('div', { class: 'rv-right' }, [
        kind ? el('span', { class: 'script', text: kind.toLowerCase() }) : null, el('h2', { text: r.title }), facts(r) ? el('p', { class: 'muted', style: 'margin:0', text: facts(r) }) : null,
        el('h3', { text: 'Ingredients' }), items.length ? el('ul', { class: 'rv-ing' }, ing) : el('p', { class: 'muted', style: 'margin:0', text: 'None yet. Tap Edit to add them while you watch.' }),
        r.steps ? el('h3', { text: 'Steps' }) : null, r.steps ? el('p', { class: 'recipe-steps', text: r.steps }) : null, msg])]),
      el('div', { class: 'dialog-actions wrap' }, [
        el('button', { type: 'button', class: 'pill-btn', text: 'Plan this meal', onclick: () => { d.close(); DW.meals.edit({ date: DW.todayId(), slot, recipeId: r.id, text: r.title, eaten: false }, async () => DW.app.refresh()); } }),
        items.length ? el('button', { type: 'button', class: 'pill-btn ghost', text: 'Add to groceries', onclick: async () => {
          try { const { added, had } = await DW.groceries.add(items); msg.textContent = `✓ Added ${added}.` + (had ? ` ${had} already on your list.` : ''); } catch (err) { msg.textContent = '⚠︎ ' + DW.errText(err); }
        } }) : null,
        el('button', { type: 'button', class: 'pill-btn ghost', text: 'Edit', onclick: change }),
        el('button', { type: 'button', class: 'pill-btn ghost', text: 'Close', onclick: () => d.close() }), el('span', { class: 'spacer' }),
        el('button', { type: 'button', class: 'pill-btn ghost danger', text: 'Delete', onclick: async () => { if (!(await DW.ask('Delete this recipe?', gone(r)))) return; if (await attempt(() => erase(r))) { d.close(); DW.app.refresh(); } } }),
      ]),
    ], 'rv-dialog');
    d.addEventListener('close', () => { const v = d.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); } urls.forEach(u => URL.revokeObjectURL(u)); });
  }

  let all = [];
  const grid = el('div');
  function draw() {
    s.pool.clear();
    const q = s.q.trim().toLowerCase();
    const list = all.filter(r => (!s.fav || r.favorite) && (!s.kind || kindOf(r) === s.kind) && (!s.tag || (r.tags || []).includes(s.tag)) && (!q || `${r.title}\n${r.ingredients || ''}`.toLowerCase().includes(q)));
    const card = (r) => el('article', { class: 'recipe-card' }, [
      el('button', { type: 'button', class: 'plain', onclick: () => open(r.id) }, [
        r.image instanceof Blob ? el('img', { src: s.pool.url(r.image), alt: '', loading: 'lazy' }) : el('span', { class: 'recipe-blank' }, icon('recipes')),
        r.videoId || player(r.link) ? el('span', { class: 'rv-badge', text: '▶ Video' }) : null,
        el('strong', { text: r.title }), el('small', { text: facts(r) || (lines(r).length ? `${lines(r).length} ingredients` : 'Tap to open') })]),
      el('button', { type: 'button', class: 'star-btn', 'aria-pressed': String(!!r.favorite), 'aria-label': `Favorite ${r.title}`, onclick: async () => { await attempt(() => DB.put('recipes', { ...r, favorite: !r.favorite })); show(); } }, icon('star')),
    ]);
    if (!list.length) {
      grid.replaceChildren(el('div', { class: 'empty-state' }, [el('p', { text: all.length ? 'Nothing here yet.' : 'Keep the meals you love here, with their videos. Then plan them for the week and send the ingredients to your grocery list.' }),
        el('button', { type: 'button', class: 'pill-btn', text: all.length ? 'Add a recipe' : 'Add my first recipe', onclick: () => edit() })]));
      return;
    }
    grid.replaceChildren(...[...KINDS, ['', 'Not sorted yet']].flatMap(([k, name]) => {
      const mine = list.filter(r => kindOf(r) === k);
      return mine.length ? [el('section', { class: 'rv-group' }, [el('div', { class: 'w-head' }, [el('h2', { text: name }), el('span', { class: 'muted', text: String(mine.length) })]), el('div', { class: 'recipe-grid' }, mine.map(card))])] : [];
    }));
  }

  const show = () => (DW.app.tab() !== 'recipes' ? null : DW.screen('#view-recipes', async () => {
    all = (await DB.all('recipes')).sort((a, b) => (!!b.favorite - !!a.favorite) || a.title.localeCompare(b.title));
    const tags = [...new Set(all.flatMap(r => r.tags || []))].filter(t => !WORDS[t]).sort();
    if (!tags.includes(s.tag)) s.tag = '';
    const search = el('input', { type: 'search', value: s.q, placeholder: 'Search recipes or ingredients', 'aria-label': 'Search recipes or ingredients', autocomplete: 'off', oninput: () => { s.q = search.value; draw(); } });
    draw();
    return [
      el('div', { class: 'goals-top dump-tools', style: 'max-width:none' }, [el('div', { class: 'grow' }, search), el('button', { type: 'button', class: 'pill-btn', text: '+ Recipe', onclick: () => edit() })]),
      all.length ? el('div', { class: 'status-filter rv-kinds' }, [['', 'All'], ...KINDS].map(([k, name]) => el('button', { type: 'button', class: 'filter-pill', 'aria-pressed': String(s.kind === k), text: name, onclick: () => { s.kind = k; show(); } }))) : null,
      all.length ? el('div', { class: 'status-filter', style: 'margin-bottom:12px' }, [
        el('button', { type: 'button', class: 'filter-pill', 'aria-pressed': String(s.fav), text: 'Favorites', onclick: () => { s.fav = !s.fav; show(); } }),
        ...tags.map(t => el('button', { type: 'button', class: 'filter-pill', 'aria-pressed': String(s.tag === t), text: t, onclick: () => { s.tag = s.tag === t ? '' : t; show(); } }))]) : null,
      grid];
  }));
  return { show, open, edit, lines };
})();
