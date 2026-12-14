/* Shared helpers for every Daywell screen. */
const DW = (() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // Small DOM builder. el('button', { class: 'x', text: 'Hi', onclick: fn }, [children])
  function el(tag, props = {}, children = []) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (v === true) n.setAttribute(k, '');
      else n.setAttribute(k, v);
    }
    for (const c of [].concat(children)) if (c != null && c !== false) n.append(c);
    return n;
  }

  const uid = () => (window.crypto && crypto.randomUUID)
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

  const errText = (err) => (err && err.message ? err.message : String(err));

  // Dates are stable local IDs: "YYYY-MM-DD".
  const pad2 = (n) => String(n).padStart(2, '0');
  const idOf = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const dateOf = (id) => { const [y, m, d] = id.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (id, n) => { const d = dateOf(id); d.setDate(d.getDate() + n); return idOf(d); };
  const todayId = () => idOf(new Date());
  const isDayId = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const longDate = (id) => dateOf(id).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const shortDate = (id) => dateOf(id).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const monthTitle = (d) => d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const fmtTime = (t) => {
    if (!t) return '';
    const [h, m] = t.split(':').map(Number);
    const d = new Date(2000, 0, 1, h, m);
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  };
  const relDay = (id) => {
    const diff = Math.round((dateOf(id) - dateOf(todayId())) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff === -1) return 'Yesterday';
    if (diff > 1 && diff < 7) return `In ${diff} days`;
    return shortDate(id);
  };

  // Shrink a photo/screenshot from the iPad to at most `max` pixels on its long side, as a JPEG Blob.
  // Keeps storage small (an iPad photo can be 5+ MB; this is usually 200-500 KB).
  async function shrinkImage(file, max = 1600) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error('That file couldn’t be opened as a picture.'));
        i.src = url;
      });
      const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.85));
      if (!blob) throw new Error('Couldn’t save that picture.');
      return blob;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Picture URLs for Blobs, released when a screen re-renders (so memory doesn't pile up).
  function urlPool() {
    let urls = [];
    return {
      url(blob) { const u = URL.createObjectURL(blob); urls.push(u); return u; },
      clear() { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; },
    };
  }

  const safeLink = (s) => {
    const t = (s || '').trim();
    if (!t) return '';
    const withScheme = /^https?:\/\//i.test(t) ? t : 'https://' + t;
    try { const u = new URL(withScheme); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : ''; } catch (_) { return ''; }
  };
  const linkLabel = (href) => { try { return new URL(href).hostname.replace(/^www\./, ''); } catch (_) { return href; } };

  return { $, $$, el, uid, errText, pad2, idOf, dateOf, addDays, todayId, isDayId, longDate, shortDate, monthTitle, fmtTime, relDay, shrinkImage, urlPool, safeLink, linkLabel };
})();
