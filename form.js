/* Daywell shared pop-up form, so every new section adds and edits things the same way.
 *   DW.form({ title, value, fields, save, remove, removeText, saveText })
 * field: { key, label, type, options, placeholder, required, half }
 *   type: text | textarea | number | date | time | select | check | chips (many) | pick (one) | photo | exercises
 * save(values) may throw an Error; its message is shown and the form stays open with everything typed. */
(() => {
  const { el, errText } = DW;

  // Run something that saves. Problems are shown, never hidden.
  DW.attempt = async (fn) => { try { await fn(); return true; } catch (err) { alert('Not saved: ' + errText(err)); return false; } };

  DW.popup = (children, cls = '') => {
    const d = el('dialog', { class: cls }, el('div', { class: 'dialog-body' }, children));
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    d.showModal();
    return d;
  };

  // "Are you sure?" with a clear Yes and No. Only tapping Yes gives true; closing it any other way means No.
  DW.ask = (title, detail = '', yes = 'Yes, delete it', no = 'No, keep it') => new Promise((resolve) => {
    let sure = false;
    const keep = el('button', { type: 'button', class: 'pill-btn ghost', text: no, onclick: () => d.close() });
    const d = DW.popup([el('h2', { text: title }), detail ? el('p', { style: 'margin:0;line-height:1.5', text: detail }) : null,
      el('div', { class: 'dialog-actions wrap ask-actions' }, [el('button', { type: 'button', class: 'pill-btn ask-yes', text: yes, onclick: () => { sure = true; d.close(); } }), keep])].filter(Boolean), 'ask');
    d.addEventListener('close', () => resolve(sure));
    keep.focus();
  });

  const numberOf = (text, label) => {
    if (text.trim() === '') return null;
    const n = Number(text);
    if (!isFinite(n) || n < 0) throw new Error(`${label} needs to be a number, 0 or more.`);
    return n;
  };

  // Each maker returns [element, read()].
  const MAKE = {
    chips: (f, v) => choice(f, Array.isArray(v) ? v : [], true),
    pick: (f, v) => choice(f, v == null ? [] : [v], false),
    check(f, v) {
      const i = el('input', { type: 'checkbox' }); i.checked = !!v;
      return [el('label', { class: 'toggle', style: 'min-height:44px;padding:0' }, [i, ' ' + f.label]), () => i.checked];
    },
    photo(f, v) {
      let image = v instanceof Blob ? v : null, url = null;
      const box = el('div', { class: 'form-photo' });
      const draw = () => {
        if (url) URL.revokeObjectURL(url);
        url = image ? URL.createObjectURL(image) : null;
        const input = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async (e) => {
          const file = e.target.files[0];
          if (!file) return;
          try { image = await DW.shrinkImage(file); draw(); } catch (err) { alert(errText(err)); }
        } });
        box.replaceChildren(...[
          url ? el('img', { src: url, alt: '' }) : null,
          el('label', { class: 'pill-btn ghost' }, [image ? 'Change photo' : 'Add photo', input]),
          image ? el('button', { type: 'button', class: 'text-btn', text: 'Remove', onclick: () => { image = null; draw(); } }) : null,
        ].filter(Boolean));
      };
      draw();
      return [box, () => image];
    },
    // One video. Reads as the new file, 'keep' (the saved one stays) or null.
    video(f) {
      let file = f.has ? 'keep' : null, url = null;
      const box = el('div', { class: 'form-photo form-video' });
      const draw = () => {
        if (url) URL.revokeObjectURL(url);
        url = file instanceof Blob ? URL.createObjectURL(file) : null;
        box.replaceChildren(...[
          url ? el('video', { src: url, controls: true, playsinline: true, preload: 'metadata' }) : null,
          file ? el('span', { class: 'muted', text: file === 'keep' ? '✓ Video saved' : `${(file.size / 1048576).toFixed(1)} MB` }) : null,
          el('label', { class: 'pill-btn ghost' }, [file ? 'Change video' : 'Add video', el('input', { type: 'file', accept: 'video/*', hidden: true, onchange: (e) => { const n = e.target.files[0]; if (!n) return; if (n.type && !n.type.startsWith('video/')) { alert('That isn’t a video.'); return; } file = n; draw(); } })]),
          file ? el('button', { type: 'button', class: 'text-btn', text: 'Remove video', onclick: () => { file = null; draw(); } }) : null,
        ].filter(Boolean));
      };
      draw();
      return [el('div', { class: 'field', role: 'group', 'aria-label': f.label }, [f.label, box]), () => file];
    },
    // Several photos. Reads as [{ id, blob }]; new ones have no id yet.
    photos(f, v) {
      let list = (v || []).slice(), pool = DW.urlPool();
      const box = el('div', { class: 'form-photos' });
      const draw = () => {
        pool.clear();
        box.replaceChildren(...list.map(p => el('span', {}, [el('img', { src: pool.url(p.blob), alt: '' }), el('button', { type: 'button', text: '×', 'aria-label': 'Remove photo', onclick: () => { list = list.filter(x => x !== p); draw(); } })])),
          el('label', { class: 'pill-btn ghost' }, ['Add photos', el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async (e) => {
            for (const file of [...e.target.files]) { try { list.push({ blob: await DW.shrinkImage(file, 1400) }); } catch (err) { alert(errText(err)); } }
            draw();
          } })]));
      };
      draw();
      return [el('div', { class: 'field', role: 'group', 'aria-label': f.label }, [f.label, box]), () => list];
    },
    // A date that can be left empty.
    anydate(f, v) { const i = el('input', { type: 'date', value: v || '' }); return [el('label', { class: 'field' }, [f.label, i]), () => i.value]; },
    exercises(f, v) {
      const rows = el('div', { class: 'ex-rows' });
      const add = (x = {}) => {
        const cell = (key, ph, num) => el('input', { type: 'text', inputmode: num ? 'decimal' : false, 'data-k': key, placeholder: ph, 'aria-label': ph, value: x[key] == null ? '' : String(x[key]) });
        const row = el('div', { class: 'ex-row' }, [cell('name', 'Exercise'), cell('sets', 'Sets', true), cell('reps', 'Reps', true), cell('weight', f.unit || 'Weight', true),
          el('button', { type: 'button', class: 'icon-btn', text: '×', 'aria-label': 'Remove exercise', onclick: () => row.remove() })]);
        rows.append(row);
      };
      (Array.isArray(v) ? v : []).forEach(add);
      return [el('div', { class: 'field' }, [f.label, rows, el('button', { type: 'button', class: 'text-btn', style: 'align-self:flex-start', text: '+ Add an exercise', onclick: () => add() })]),
        () => [...rows.children].map(r => {
          const g = (k) => r.querySelector(`[data-k=${k}]`).value;
          const x = { name: g('name').trim(), sets: numberOf(g('sets'), 'Sets'), reps: numberOf(g('reps'), 'Reps'), weight: numberOf(g('weight'), 'Weight') };
          if (!x.name && (x.sets || x.reps || x.weight)) throw new Error('Give each exercise a name.');
          return x;
        }).filter(x => x.name)];
    },
  };
  function choice(f, picked, many) {
    let on = picked.slice();
    const opts = (f.options || []).map(o => (Array.isArray(o) ? o : [o, o]));
    for (const p of picked) if (!opts.some(o => o[0] === p)) opts.push([p, String(p)]); // never lose an older choice
    const btns = opts.map(([v, label, ic]) => el('button', { type: 'button', class: 'opt', 'aria-pressed': String(on.includes(v)), onclick: () => {
      on = on.includes(v) ? on.filter(x => x !== v) : many ? on.concat(v) : [v];
      btns.forEach((b, i) => b.setAttribute('aria-pressed', String(on.includes(opts[i][0]))));
    } }, [ic ? DW.icon(ic) : null, label]));
    return [el('div', { class: 'field', role: 'group', 'aria-label': f.label }, [f.label, el('div', { class: 'opts' }, btns)]), () => (many ? on : on.length ? on[0] : null)];
  }
  function basic(f, v) {
    let i;
    if (f.type === 'select') i = el('select', {}, f.options.map(([val, label]) => el('option', { value: val, text: label })));
    else if (f.type === 'textarea') i = el('textarea', { rows: String(f.rows || 3), placeholder: f.placeholder });
    else i = el('input', { type: f.type === 'number' ? 'text' : f.type || 'text', inputmode: f.type === 'number' ? 'decimal' : false, placeholder: f.placeholder, maxlength: f.type ? false : '200' });
    i.value = v == null ? '' : v;
    if (f.type === 'select' && i.selectedIndex < 0) i.selectedIndex = 0;
    return [el('label', { class: 'field' }, [f.label, i]), () => {
      if (f.type === 'number') return numberOf(i.value, f.label);
      const t = f.type === 'textarea' ? i.value.trimEnd() : i.value.trim();
      if (f.type === 'date' && !DW.isDayId(t)) throw new Error('Pick a date.');
      return t;
    }];
  }

  DW.form = ({ title, value = {}, fields, save, remove, removeText = 'Delete', removeAsk = ['Are you sure?', 'This will be deleted for good.'], saveText = 'Save' }) => {
    const msg = el('p', { class: 'small error-text', 'aria-live': 'polite' });
    const parts = fields.filter(Boolean).map(f => [f, ...(MAKE[f.type] || basic)(f, value[f.key])]);
    const saveBtn = el('button', { type: 'submit', class: 'pill-btn', text: saveText });
    const form = el('form', { class: 'form-grid', autocomplete: 'off', onsubmit: async (e) => {
      e.preventDefault();
      if (saveBtn.disabled) return;
      saveBtn.disabled = true;
      try {
        const out = {};
        for (const [f, , read] of parts) {
          out[f.key] = read();
          if (f.required && (out[f.key] == null || out[f.key] === '')) throw new Error(`Fill in “${f.label}” first.`);
        }
        await save(out);
        d.close();
      } catch (err) { msg.textContent = '⚠︎ ' + errText(err); } finally { saveBtn.disabled = false; }
    } }, [
      ...parts.map(([f, node]) => { if (!f.half) node.classList.add('wide'); return node; }),
      msg,
      el('div', { class: 'dialog-actions wrap wide' }, [
        saveBtn, el('button', { type: 'button', class: 'pill-btn ghost', text: 'Cancel', onclick: () => d.close() }), el('span', { class: 'spacer' }),
        remove ? el('button', { type: 'button', class: 'pill-btn ghost danger', text: removeText, onclick: async () => {
          if (!(await DW.ask(...removeAsk))) return;
          try { await remove(); d.close(); } catch (err) { msg.textContent = '⚠︎ ' + errText(err); }
        } }) : null,
      ]),
    ]);
    const d = DW.popup([el('h2', { text: title }), form]);
    return d;
  };

  // "‹ label ›" used at the top of dated screens.
  DW.stepper = (label, step, isNow, now) => el('div', { class: 'year-picker' }, [
    el('button', { type: 'button', class: 'icon-btn', text: '‹', 'aria-label': 'Earlier', onclick: () => step(-1) }),
    el('strong', { class: 'rt-date', text: label }),
    el('button', { type: 'button', class: 'icon-btn', text: '›', 'aria-label': 'Later', onclick: () => step(1) }),
    isNow ? null : el('button', { type: 'button', class: 'pill-btn ghost', text: 'Today', onclick: now }),
  ]);
  // Weeks run Monday to Sunday, the same as Habits & routines.
  DW.weekOf = (id) => { const back = (DW.dateOf(id).getDay() + 6) % 7; return Array.from({ length: 7 }, (_, i) => DW.addDays(id, i - back)); };
  // Fill a screen, or say why it couldn't load.
  DW.screen = async (sel, build) => {
    const box = DW.$(sel);
    try { box.replaceChildren(...(await build()).filter(Boolean)); } catch (err) { box.replaceChildren(el('p', { class: 'error-text', text: '⚠︎ Couldn’t load: ' + errText(err) })); }
  };
})();
