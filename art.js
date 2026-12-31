/* Daywell's own line icons and banner artwork. Everything is drawn here (no outside images),
 * and the artwork uses the theme's colors so it changes with Rosy pink / Dusty green / both. */
(() => {
  const P = {
    home: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
    calendar: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>',
    tasks: '<path d="m4 7 1.6 1.6L8.5 5.5M4 16l1.6 1.6 2.9-3.1M12 7.5h8M12 16.5h8"/>',
    journal: '<path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6zM6 4v16M9.5 9h6M9.5 12.5h4"/>',
    dump: '<path d="M7 18a4.5 4.5 0 0 1-.4-9A5.5 5.5 0 0 1 17 8.3 4.9 4.9 0 0 1 16.8 18z"/><path d="M12 11v4M10 13h4"/>',
    routines: '<path d="M19 9a7.5 7.5 0 0 0-13.3-1.6M5 15a7.5 7.5 0 0 0 13.3 1.6M5.5 3.5v4h4M18.5 20.5v-4h-4"/>',
    goals: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.7"/><circle cx="12" cy="12" r="1"/>',
    wins: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 5.5H4.5A3.5 3.5 0 0 0 8 10M16 5.5h3.5A3.5 3.5 0 0 1 16 10M12 13v4M8.5 20h7M10 20c0-2 .5-3 2-3s2 1 2 3"/>',
    vision: '<path d="M12 6.500C10 5 7 4.500 3.500 5v13c3.500-.5 6.500 0 8.500 1.500 2-1.500 5-2 8.500-1.500V5C17 4.500 14 5 12 6.500zM12 6.500v13"/><path d="M16.300 9.300c-.8-.9-2 .1-1.200 1.100l1.200 1.200 1.200-1.200c.8-1-.4-2-1.200-1.100z"/>',
    sticker: '<path d="M20 12.500V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h5.500zM12.500 20c0-5 2.500-7.500 7.500-7.500M8.500 9.500v.4M14.500 9.500v.4M8.500 13c1 1.200 2.200 1.500 3.500 1.200"/>',
    trip: '<path d="M4 8h16v11.500H4zM9 8V4.500h6V8M8 8v11.500M16 8v11.500"/>',
    bucket: '<path d="M12 3.500l2.500 5.400 5.900.7-4.400 4 1.200 5.900-5.200-3-5.200 3 1.200-5.900-4.400-4 5.900-.7z"/>',
    books: '<path d="M5 4.500h3.500V20H5zM8.500 7H12v13H8.500zM13.300 7.300l3.300-.9L20 19l-3.300.9zM3 20h18"/>',
    meals: '<path d="M7 3v7M4.5 3v4.5a2.5 2.5 0 0 0 5 0V3M7 10v11M17 21v-7M17 14c-2 0-3-1.5-3-5s1.300-6 3-6z"/>',
    recipes: '<path d="M4 11h16a8 8 0 0 1-5 7.400V20H9v-1.600A8 8 0 0 1 4 11zM9 7.500c-1-1.200 1-2 0-3.500M13 7.500c-1-1.200 1-2 0-3.500"/>',
    groceries: '<path d="M4 10h16l-1.500 9.500h-13zM8 10l3-6M16 10l-3-6M9.500 13.500v3M14.500 13.500v3"/>',
    fitness: '<path d="M8 12h8M5.500 8v8M8 6.500v11M16 6.500v11M18.500 8v8M3 10.500v3M21 10.500v3"/>',
    settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    menu: '<path d="M4 7h16M4 12h11M4 17h16"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    drop: '<path d="M12 3.5c3.5 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2-6 5.5-10z"/>',
    smile: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.5c1.8 2 5.2 2 7 0M9 9.5v.5M15 9.5v.5"/>',
    pen: '<path d="m5 19 1-4L16 5l3 3L9 18zM14 7l3 3"/>',
    focus: '<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/>',
    star: '<path d="m12 4 2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8L7 19l1.1-5.5L4 9.7 9.6 9z"/>',
    mood1: '<circle cx="12" cy="12" r="8.5"/><path d="M8.3 16.3c1.8-2.6 5.6-2.6 7.4 0M8 9l2 1M16 9l-2 1"/>',
    mood2: '<circle cx="12" cy="12" r="8.5"/><path d="M8.8 15.8c1.7-1.5 4.7-1.5 6.4 0M9 9.5v.5M15 9.5v.5"/>',
    mood3: '<circle cx="12" cy="12" r="8.5"/><path d="M8.8 15h6.4M9 9.5v.5M15 9.5v.5"/>',
    mood4: '<circle cx="12" cy="12" r="8.5"/><path d="M8.8 14.3c1.7 1.6 4.7 1.6 6.4 0M9 9.5v.5M15 9.5v.5"/>',
    mood5: '<circle cx="12" cy="12" r="8.5"/><path d="M8 13.5c.7 4.3 7.3 4.3 8 0zM8 10c.4-1 1.6-1 2 0M14 10c.4-1 1.6-1 2 0"/>',
  };
  DW.icon = (name) => {
    const s = document.createElement('span');
    s.className = 'ico';
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`;
    return s;
  };

  // A progress ring. frac is 0..1; text goes in the middle.
  DW.ring = (frac, text, label) => {
    const f = Math.max(0, Math.min(1, frac || 0));
    const c = 2 * Math.PI * 26;
    const s = document.createElement('span');
    s.className = 'ring';
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', label || text);
    s.innerHTML = `<svg viewBox="0 0 64 64"><circle class="ring-track" cx="32" cy="32" r="26"/><circle class="ring-fill" cx="32" cy="32" r="26" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" ${f ? '' : 'style="opacity:0"'}/></svg>`;
    const t = document.createElement('b');
    t.textContent = text;
    s.append(t);
    return s;
  };

  // ---------- banner artwork ----------
  const petals = (cx, cy, n, rx, ry, dist, fill, turn = 0) => Array.from({ length: n }, (_, i) =>
    `<ellipse cx="${cx}" cy="${cy - dist}" rx="${rx}" ry="${ry}" fill="${fill}" transform="rotate(${turn + (360 / n) * i} ${cx} ${cy})"/>`).join('');
  const peony = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">`
    + petals(0, 0, 9, 19, 25, 25, 'var(--art-2)') + petals(0, 0, 8, 16, 20, 17, 'var(--art-3)', 20)
    + petals(0, 0, 7, 11, 15, 10, 'var(--art-2)', 8) + petals(0, 0, 5, 7, 10, 5, 'var(--art-4)', 30) + '</g>';
  const leaf = (x, y, r, s = 1, fill = 'var(--art-leaf)') => `<path transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0 0C10-14 32-15 44 0 32 15 10 14 0 0z" fill="${fill}"/>`;
  const sprig = Array.from({ length: 7 }, (_, i) => {
    const y = 176 - i * 21, s = 1.05 - i * 0.09;
    return leaf(100 + i * 1.5, y, -32, s) + leaf(100 + i * 1.5, y - 8, 212, s, 'var(--art-leaf2)');
  }).join('');

  DW.bannerArt = [
    ['Peonies', `<rect width="200" height="200" fill="var(--art-1)"/>${leaf(30, 150, 40, 1.5)}${leaf(150, 96, -50, 1.4, 'var(--art-leaf2)')}${leaf(120, 176, 10, 1.4)}${peony(76, 88, 1.35)}${peony(152, 152, 0.95)}`],
    ['Sunset over water', '<rect width="200" height="200" fill="var(--art-1)"/><rect y="50" width="200" height="75" fill="var(--art-2)" opacity=".55"/><circle cx="112" cy="104" r="34" fill="var(--art-sun)"/><rect y="118" width="200" height="82" fill="var(--art-3)"/><path d="M84 130h58M94 142h40M78 156h66M100 170h30" stroke="var(--art-sun)" stroke-width="4" stroke-linecap="round" opacity=".8"/><path d="M0 150q25-8 50 0M150 140q25-7 50 0M10 180q25-8 50 0M140 186q25-7 50 0" fill="none" stroke="var(--art-1)" stroke-width="2.5" opacity=".6"/>'],
    ['Notebook and coffee', `<rect width="200" height="200" fill="var(--art-2)" opacity=".6"/><g transform="rotate(-9 90 120)"><path d="M26 74h64v98H26z" fill="var(--art-cream)"/><path d="M90 74h64v98H90z" fill="var(--art-1)"/><path d="M90 74v98" stroke="var(--art-3)" stroke-width="2"/><path d="M36 92h42M36 106h42M36 120h30M102 92h42M102 106h42M102 120h42M102 134h24" stroke="var(--art-3)" stroke-width="1.8" opacity=".7"/></g><circle cx="152" cy="50" r="33" fill="var(--art-cream)"/><circle cx="152" cy="50" r="22" fill="var(--art-4)"/><path d="M152 60c-12-8-9-17-3-16 2 0 3 2 3 3 0-1 1-3 3-3 6-1 9 8-3 16z" fill="var(--art-cream)"/>`],
    ['Arch window', `<rect width="200" height="200" fill="var(--art-3)" opacity=".7"/><path d="M48 176V92a52 52 0 0 1 104 0v84z" fill="var(--art-cream)"/><path d="M56 176V92a44 44 0 0 1 88 0v84z" fill="var(--art-1)"/><circle cx="118" cy="84" r="15" fill="var(--art-sun)"/><path d="M56 140q24-24 46-6t42-10v52H56z" fill="var(--art-leaf)"/><path d="M100 48v128M56 108h88" stroke="var(--art-cream)" stroke-width="5"/><path d="M36 176h128v9H36z" fill="var(--art-cream)"/>`],
    ['Eucalyptus', `<rect width="200" height="200" fill="var(--art-cream)"/><circle cx="104" cy="96" r="68" fill="var(--art-1)"/><path d="M100 194q2-90 12-160" stroke="var(--art-leaf)" stroke-width="3" fill="none"/>${sprig}`],
    ['Moon and hills', '<rect width="200" height="200" fill="var(--art-4)"/><circle cx="138" cy="56" r="24" fill="var(--art-cream)"/><g fill="var(--art-cream)"><circle cx="40" cy="38" r="2"/><circle cx="74" cy="62" r="1.5"/><circle cx="92" cy="28" r="2"/><circle cx="26" cy="80" r="1.5"/><circle cx="178" cy="92" r="2"/></g><path d="M0 132 48 92l38 34 34-28 80 52v50H0z" fill="var(--art-3)"/><path d="M0 162q50-32 100-6t100-10v54H0z" fill="var(--art-2)"/><path d="M0 184q60-22 110-4t90-6v26H0z" fill="var(--art-leaf)"/>'],
  ];
})();
