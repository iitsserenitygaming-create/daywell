/* Daywell Write: typed / Scribble journal text on a stack of notebook pages,
 * laid out like the Ink pages (Page 1, Page 2... one under another).
 *
 * - Each page is its own text box, so Apple Pencil Scribble works on every page.
 * - When a page fills up, the extra words flow onto the next page automatically
 *   (and flow back if you delete), like a real notebook.
 * - "+ New page" starts a fresh page yourself. That page break is saved in the text as a
 *   form-feed character (\f); everything else in the day's text is unchanged, so older
 *   entries open exactly as before (just spread across as many pages as they need).
 */
class WritePages {
  static LINE = 40;      // matches the Ink page lines
  static LINES = 24;     // lines per page
  static PAD_TOP = 22;   // space above the first line on each sheet
  static get CAP() { return WritePages.LINE * WritePages.LINES; }

  constructor({ scroller, stack, addBtn, onInput }) {
    Object.assign(this, { scroller, stack, addBtn });
    this.onInput = onInput || (() => {});
    this.chapters = [''];   // text split at manual page breaks
    this.pages = [];        // { ch, start, end, ta, sheet, virtual }
    this.disabled = false;
    this.width = 0;
    this.dirtyLayout = true;

    this.meas = document.createElement('textarea');
    this.meas.className = 'page-text measure';
    this.meas.setAttribute('aria-hidden', 'true');
    this.meas.tabIndex = -1;
    this.stack.append(this.meas);

    this.addBtn.addEventListener('click', () => this.addPage());
    window.addEventListener('resize', () => { if (this.visible()) this.layout(); });
  }

  visible() { return this.scroller.offsetParent !== null && this.scroller.clientWidth > 0; }

  // ---------- data ----------
  load(text, disabled) {
    const t = (typeof text === 'string' ? text : '').replace(/\f+$/, '');
    this.chapters = t.split('\f');
    this.disabled = !!disabled;
    this.wantBlank = false;
    this.dirtyLayout = true;
    this.scroller.scrollTop = 0;
    if (this.visible()) this.render();
  }

  get text() { return this.chapters.join('\f').replace(/\f+$/, ''); }

  // Call when the Write tab becomes visible (or the screen rotates).
  layout() {
    const w = this.innerWidth();
    if (!w) return;
    if (this.dirtyLayout || w !== this.width) this.render();
  }

  innerWidth() {
    // Text box width = sheet width minus its side margins (see .page-text in styles.css).
    return Math.max(0, this.stack.clientWidth - 44);
  }

  // ---------- measuring ----------
  fits(str) {
    this.meas.value = str;
    return this.meas.scrollHeight <= WritePages.CAP + 2;
  }

  // Where the page that starts at `start` should end, breaking between words when possible.
  fitEnd(s, start) {
    const rest = s.slice(start);
    if (this.fits(rest)) return s.length;
    let lo = 0, hi = Math.min(rest.length, 8000);
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.fits(rest.slice(0, mid))) lo = mid; else hi = mid - 1;
    }
    let n = lo;
    const ws = Math.max(rest.lastIndexOf(' ', n - 1), rest.lastIndexOf('\n', n - 1));
    if (ws >= n * 0.6) n = ws + 1;
    return start + Math.max(1, n);
  }

  paginate(s, from = 0) {
    const ranges = [];
    let start = from;
    do { const end = this.fitEnd(s, start); ranges.push([start, end]); start = end; } while (start < s.length);
    return ranges;
  }

  // ---------- DOM ----------
  makePage(ch, start, end, value) {
    const sheet = document.createElement('div');
    sheet.className = 'wsheet';
    const ta = document.createElement('textarea');
    ta.className = 'page-text';
    ta.spellcheck = true;
    ta.value = value;
    ta.disabled = this.disabled;
    const num = document.createElement('span');
    num.className = 'page-num';
    sheet.append(ta, num);
    const page = { ch, start, end, ta, sheet, virtual: false };
    ta.addEventListener('input', (e) => { if (!e.isComposing) this.handleInput(page); });
    ta.addEventListener('compositionend', () => this.handleInput(page));
    ta.addEventListener('keydown', (e) => this.handleKey(page, e));
    return page;
  }

  render() {
    const w = this.innerWidth();
    if (!w) { this.dirtyLayout = true; return; }
    this.width = w;
    this.meas.style.width = w + 'px';
    this.dirtyLayout = false;
    for (const p of this.pages) p.sheet.remove();
    this.pages = [];
    this.chapters.forEach((s, ch) => {
      for (const [a, b] of this.paginate(s)) this.pages.push(this.makePage(ch, a, b, s.slice(a, b)));
    });
    for (const p of this.pages) this.stack.insertBefore(p.sheet, this.addBtn);
    this.updateBlank();
    this.numberPages();
  }

  numberPages() {
    this.pages.forEach((p, i) => {
      p.sheet.lastChild.textContent = 'Page ' + (i + 1);
      p.ta.placeholder = i === 0 ? 'Write here with your Apple Pencil…' : '';
      p.ta.setAttribute('aria-label', 'Journal page ' + (i + 1));
    });
  }

  // Keep a fresh blank page under the last one once it's nearly full (or after "+ New page").
  updateBlank() {
    const real = this.pages.filter(p => !p.virtual);
    const last = real[real.length - 1];
    const nearlyFull = last && last.ta.value && !this.fits(last.ta.value + '\n\n\n');
    let blank = this.pages.find(p => p.virtual);
    if ((nearlyFull || this.wantBlank) && !this.disabled) {
      if (!blank) {
        blank = this.makePage(this.chapters.length, 0, 0, '');
        blank.virtual = true;
        this.pages.push(blank);
      }
      this.stack.insertBefore(blank.sheet, this.addBtn); // always last
    } else if (blank && document.activeElement !== blank.ta) {
      blank.sheet.remove();
      this.pages = this.pages.filter(p => p !== blank);
    }
  }

  addPage() {
    if (this.disabled) return;
    this.wantBlank = true;
    this.updateBlank();
    this.numberPages();
    const blank = this.pages.find(p => p.virtual);
    blank.sheet.scrollIntoView({ behavior: 'smooth', block: 'start' });
    blank.ta.focus({ preventScroll: true });
  }

  // ---------- editing ----------
  handleInput(page) {
    if (this.disabled) return;
    if (page.ta.value.includes('\f')) page.ta.value = page.ta.value.replace(/\f/g, '\n');
    if (page.virtual) {          // first words on a blank page start a new chapter
      page.virtual = false;
      page.ch = this.chapters.length;
      this.chapters.push('');
      this.wantBlank = false;
    }
    const ch = page.ch;
    const chPages = this.pages.filter(p => p.ch === ch && !p.virtual);
    const idx = chPages.indexOf(page);
    const s = chPages.map(p => p.ta.value).join('');
    this.chapters[ch] = s;
    const caret = page.start + page.ta.selectionStart;

    // Pages before this one are unchanged; re-flow from here to the end of the chapter.
    const ranges = chPages.slice(0, idx).map(p => [p.start, p.end]).concat(this.paginate(s, page.start));
    const anchor = chPages[chPages.length - 1].sheet.nextSibling;
    const next = [];
    ranges.forEach(([a, b], i) => {
      let p = chPages[i];
      const value = s.slice(a, b);
      if (!p) { p = this.makePage(ch, a, b, value); this.stack.insertBefore(p.sheet, anchor); }
      else if (p.ta.value !== value) p.ta.value = value;
      p.start = a; p.end = b;
      next.push(p);
    });
    for (const p of chPages.slice(ranges.length)) p.sheet.remove();
    this.pages = this.pages.filter(p => p.ch !== ch || p.virtual).concat(next)
      .sort((x, y) => (x.virtual - y.virtual) || (x.ch - y.ch) || (x.start - y.start));

    // Put the cursor back where you were writing; follow it onto the next page if it moved.
    let target = next.find(p => caret >= p.start && caret < p.end) || next[next.length - 1];
    if (caret === page.end && page.end === s.length) target = next[next.length - 1];
    const off = Math.min(caret - target.start, target.ta.value.length);
    if (target !== page || document.activeElement !== target.ta || target.ta.selectionStart !== off) {
      if (target !== page) {
        target.ta.focus({ preventScroll: true });
        target.sheet.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      try { target.ta.setSelectionRange(off, off); } catch (_) {}
    }

    this.updateBlank();
    this.numberPages();
    this.onInput();
  }

  // Backspace at the very start of a page you started yourself joins it to the page before.
  handleKey(page, e) {
    if (e.key !== 'Backspace' || page.ta.selectionStart !== 0 || page.ta.selectionEnd !== 0) return;
    const i = this.pages.indexOf(page);
    const prev = this.pages[i - 1];
    if (!prev) return;
    if (page.virtual) {
      e.preventDefault();
      this.wantBlank = false;
      page.sheet.remove();
      this.pages.splice(i, 1);
      this.numberPages();
      prev.ta.focus();
      prev.ta.setSelectionRange(prev.ta.value.length, prev.ta.value.length);
      return;
    }
    if (page.start !== 0 || page.ch === 0) return; // an automatic page: normal backspace
    e.preventDefault();
    const ch = page.ch;
    const caret = this.chapters[ch - 1].length;
    this.chapters.splice(ch - 1, 2, this.chapters[ch - 1] + this.chapters[ch]);
    this.render();
    const target = this.pages.find(p => p.ch === ch - 1 && caret >= p.start && caret <= p.end);
    if (target) { target.ta.focus(); target.ta.setSelectionRange(caret - target.start, caret - target.start); }
    this.onInput();
  }
}
