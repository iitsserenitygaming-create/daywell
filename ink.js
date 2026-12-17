/* Daywell ink: Apple Pencil handwriting on a stack of notebook pages.
 * - Pages sit one under another and scroll vertically. Write near the bottom of the
 *   last page and a new page appears below it (or tap "+ New page").
 * - Pencil pressure changes line width. By default only the Pencil draws; a finger scrolls.
 * - Strokes are stored as plain data: { tool, color, size, pts: [[x, y, pressure], ...] }
 *   with x/y in page-stack pixels, so the pages can always be redrawn exactly.
 * - Only the part of the stack you're looking at is drawn, so a day can have any number of pages.
 */
class InkPad {
  static PAGE_H = 1000; // height of one page, in CSS pixels
  static GAP = 24;      // space between pages
  static NEW_PAGE_ZONE = 140; // writing this close to the bottom of the last page adds a page

  constructor({ scroller, stage, layer, sheets, addPageBtn, canvas, live, onChange, onHistory, onPage }) {
    Object.assign(this, { scroller, stage, layer, sheets, addPageBtn, canvas, live });
    this.onChange = onChange || (() => {});
    this.onHistory = onHistory || (() => {});
    this.onPage = onPage || (() => {});
    this.ctx = canvas.getContext('2d');
    this.lctx = live.getContext('2d');

    this.strokes = [];
    this.pages = 1;
    this.undoStack = [];
    this.redoStack = [];
    this.tool = 'pen';
    this.color = 'ink';
    this.size = 3.5;
    this.allowFinger = false;

    this.pointerId = null;
    this.pointerType = null;
    this.current = null;
    this.eraseBefore = null;
    this.erased = false;
    this.frame = 0;
    this.bounds = new WeakMap(); // stroke -> {minY, maxY}
    this.w = 0;
    this.viewH = 0;
    this.dpr = 1;
    this.sheetCount = -1;

    this._bind();
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.redrawAll());
  }

  // Colors are stored by name so ink adapts to light/dark mode.
  static palette() {
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    return {
      ink:    dark ? '#f1e9df' : '#2b2622',
      clay:   dark ? '#e8916c' : '#bf643f',
      blue:   dark ? '#82b4ec' : '#2f6fb0',
      green:  dark ? '#7fcf9b' : '#3b8758',
      plum:   dark ? '#bb9ae6' : '#7a4fb0',
      yellow: dark ? '#e6c04a' : '#f2c230',
    };
  }
  static color(name) { return InkPad.palette()[name] || InkPad.palette().ink; }

  static pageTop(i) { return i * (InkPad.PAGE_H + InkPad.GAP); }
  static pagesFor(strokes) {
    let maxY = 0;
    for (const s of strokes) for (const p of s.pts) if (p[1] > maxY) maxY = p[1];
    return Math.max(1, Math.floor(maxY / (InkPad.PAGE_H + InkPad.GAP)) + 1);
  }

  setAllowFinger(on) {
    this.allowFinger = !!on;
    this.live.style.touchAction = on ? 'none' : 'pan-y';
  }

  load(strokes, pages) {
    this.strokes = Array.isArray(strokes) ? strokes.filter(s => s && Array.isArray(s.pts) && s.pts.length) : [];
    this.pages = Math.max(Number(pages) || 1, InkPad.pagesFor(this.strokes));
    this.undoStack = [];
    this.redoStack = [];
    this.current = null;
    this.pointerId = null;
    this.scroller.scrollTop = 0;
    this.resize(true);
    this.onHistory();
  }

  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }

  undo() {
    if (!this.undoStack.length) return;
    this.redoStack.push(this.strokes);
    this.strokes = this.undoStack.pop();
    this.redrawAll();
    this.onChange();
    this.onHistory();
  }

  redo() {
    if (!this.redoStack.length) return;
    this.undoStack.push(this.strokes);
    this.strokes = this.redoStack.pop();
    this.redrawAll();
    this.onChange();
    this.onHistory();
  }

  _pushUndo(previous) {
    this.undoStack.push(previous);
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
    this.onHistory();
  }

  // ---------- pages ----------
  addPage(scrollToIt) {
    this.pages += 1;
    this.resize(false);
    this.onChange();
    if (scrollToIt) this.scroller.scrollTo({ top: InkPad.pageTop(this.pages - 1) - 8, behavior: 'smooth' });
  }

  currentPage() {
    const mid = this.scroller.scrollTop + this.viewH / 3;
    return Math.min(this.pages, Math.max(1, Math.floor(mid / (InkPad.PAGE_H + InkPad.GAP)) + 1));
  }

  _renderSheets() {
    if (this.sheetCount === this.pages) return;
    this.sheetCount = this.pages;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < this.pages; i++) {
      const sheet = document.createElement('div');
      sheet.className = 'sheet';
      sheet.style.top = InkPad.pageTop(i) + 'px';
      sheet.style.height = InkPad.PAGE_H + 'px';
      const num = document.createElement('span');
      num.className = 'page-num';
      num.textContent = 'Page ' + (i + 1);
      sheet.append(num);
      frag.append(sheet);
    }
    this.sheets.replaceChildren(frag);
  }

  // ---------- sizing ----------
  resize(force) {
    const w = this.scroller.clientWidth;
    const viewH = this.scroller.clientHeight;
    if (!w || !viewH) return; // hidden; will resize when shown
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const total = InkPad.pageTop(this.pages) + 70; // room for the "+ New page" button
    this.stage.style.height = Math.max(total, viewH) + 'px';
    this.addPageBtn.style.top = (InkPad.pageTop(this.pages) + 4) + 'px';
    this._renderSheets();
    if (force || w !== this.w || viewH !== this.viewH || dpr !== this.dpr) {
      this.w = w; this.viewH = viewH; this.dpr = dpr;
      this.layer.style.height = viewH + 'px';
      this.layer.style.marginBottom = -viewH + 'px';
      for (const c of [this.canvas, this.live]) {
        c.style.width = w + 'px';
        c.style.height = viewH + 'px';
        c.width = Math.round(w * dpr);
        c.height = Math.round(viewH * dpr);
      }
    }
    this.redrawAll();
    this.onPage(this.currentPage(), this.pages);
  }

  // Where the visible drawing layer sits inside the page stack.
  _offset() {
    return this.layer.getBoundingClientRect().top - this.stage.getBoundingClientRect().top;
  }

  _bbox(s) {
    let b = this.bounds.get(s);
    if (!b) {
      let minY = Infinity, maxY = -Infinity;
      for (const p of s.pts) { if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; }
      const pad = s.size * 3 + 4;
      b = { minY: minY - pad, maxY: maxY + pad };
      this.bounds.set(s, b);
    }
    return b;
  }

  // ---------- drawing ----------
  redrawAll() {
    if (!this.w) return;
    const off = this._offset();
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, -off * this.dpr);
    const top = off, bottom = off + this.viewH;
    for (const s of this.strokes) {
      const b = this._bbox(s);
      if (b.maxY >= top && b.minY <= bottom) InkPad.drawStroke(ctx, s);
    }
    this._drawLiveNow(off);
  }

  _drawLiveNow(off) {
    const l = this.lctx;
    l.setTransform(1, 0, 0, 1, 0, 0);
    l.clearRect(0, 0, this.live.width, this.live.height);
    if (!this.current) return;
    l.setTransform(this.dpr, 0, 0, this.dpr, 0, -(off == null ? this._offset() : off) * this.dpr);
    InkPad.drawStroke(l, this.current);
  }

  static width(s, p) {
    return s.size * (0.45 + p * 1.1);
  }

  static drawStroke(ctx, s) {
    const pts = s.pts;
    if (!pts || !pts.length) return;
    const color = InkPad.color(s.color);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.fillStyle = color;

    if (s.tool === 'highlighter') {
      ctx.globalAlpha = 0.33;
      ctx.lineWidth = s.size * 5;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.1, pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2;
        const my = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      if (pts.length > 1) ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0][0], pts[0][1], InkPad.width(s, pts[0][2]) / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // Variable-width pen: smooth quadratic segments between midpoints.
    let sx = pts[0][0], sy = pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      ctx.lineWidth = InkPad.width(s, (a[2] + b[2]) / 2);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      if (i === 1) ctx.lineTo(mx, my);
      else ctx.quadraticCurveTo(a[0], a[1], mx, my);
      ctx.stroke();
      sx = mx; sy = my;
    }
    const last = pts[pts.length - 1];
    ctx.lineWidth = InkPad.width(s, last[2]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(last[0], last[1]);
    ctx.stroke();
    ctx.restore();
  }

  _scheduleRedraw(full) {
    this.needFull = this.needFull || full;
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.needFull) { this.needFull = false; this.redrawAll(); }
      else this._drawLiveNow();
    });
  }

  // ---------- erasing (whole-stroke eraser) ----------
  static _distToSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const len = dx * dx + dy * dy;
    let t = len ? ((px - ax) * dx + (py - ay) * dy) / len : 0;
    t = Math.max(0, Math.min(1, t));
    const x = ax + t * dx - px, y = ay + t * dy - py;
    return Math.sqrt(x * x + y * y);
  }

  _hits(s, x, y, r) {
    const b = this._bbox(s);
    if (y < b.minY - r || y > b.maxY + r) return false;
    const reach = r + (s.tool === 'highlighter' ? s.size * 2.5 : s.size);
    const pts = s.pts;
    if (pts.length === 1) return Math.hypot(pts[0][0] - x, pts[0][1] - y) <= reach;
    for (let i = 1; i < pts.length; i++) {
      if (InkPad._distToSeg(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= reach) return true;
    }
    return false;
  }

  _eraseAt(p) {
    const keep = this.strokes.filter(s => !this._hits(s, p[0], p[1], 10));
    if (keep.length !== this.strokes.length) {
      this.strokes = keep;
      this.erased = true;
      this._scheduleRedraw(true);
    }
  }

  // ---------- input ----------
  _point(e) {
    const r = this.stage.getBoundingClientRect();
    const pressure = e.pointerType === 'pen' ? (e.pressure > 0 ? e.pressure : 0.5) : 0.5;
    return [
      Math.round((e.clientX - r.left) * 10) / 10,
      Math.round((e.clientY - r.top) * 10) / 10,
      Math.round(pressure * 100) / 100,
    ];
  }

  _accepts(e) {
    if (e.pointerType === 'touch') return this.allowFinger;
    if (e.pointerType === 'mouse') return e.button === 0;
    return true; // pen
  }

  _bind() {
    const el = this.live;

    // Stop Safari from scrolling / selecting / magnifying while the Pencil writes.
    // Finger touches are left alone (so a finger scrolls) unless finger drawing is on.
    const guard = (e) => {
      const stylus = Array.from(e.changedTouches || []).some(t => t.touchType === 'stylus');
      if (stylus || this.allowFinger) e.preventDefault();
    };
    el.addEventListener('touchstart', guard, { passive: false });
    el.addEventListener('touchmove', guard, { passive: false });

    this.scroller.addEventListener('scroll', () => {
      this._scheduleRedraw(true);
      this.onPage(this.currentPage(), this.pages);
    }, { passive: true });

    this.addPageBtn.addEventListener('click', () => this.addPage(true));

    const start = (e) => {
      if (this.pointerId !== null) {
        // A second finger (or a palm) while something is already drawing: ignore it.
        if (e.pointerType !== 'pen') return false;
        // There is only one Pencil. If it touches down again, the last stroke ended
        // without iPadOS telling us (lost "pointerup"). Finish that stroke and carry on,
        // instead of ignoring the Pencil forever.
        end({ pointerId: this.pointerId });
      }
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      this.pointerId = e.pointerId;
      this.pointerType = e.pointerType;
      const p = this._point(e);
      if (this.tool === 'eraser') {
        this.eraseBefore = this.strokes;
        this.erased = false;
        this._eraseAt(p);
      } else {
        this.current = { tool: this.tool, color: this.color, size: this.size, pts: [p] };
        this._scheduleRedraw(false);
      }
      return true;
    };

    el.addEventListener('pointerdown', (e) => {
      if (this._accepts(e)) start(e);
    });

    el.addEventListener('pointermove', (e) => {
      // Safari sometimes swallows the Pencil's "pointerdown" (for example after a system
      // gesture). If the Pencil is pressed on the page but we never saw it land, start the
      // stroke here so writing keeps working instead of going dead until a restart.
      if (e.pointerId !== this.pointerId && e.pointerType === 'pen' && (e.buttons & 1) && e.pressure > 0) {
        if (!start(e)) return;
      }
      if (e.pointerId !== this.pointerId) return;
      e.preventDefault();
      let events = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
      if (!events || !events.length) events = [e];
      for (const ev of events) {
        const p = this._point(ev);
        if (this.tool === 'eraser') {
          this._eraseAt(p);
        } else if (this.current) {
          const last = this.current.pts[this.current.pts.length - 1];
          if (Math.abs(p[0] - last[0]) + Math.abs(p[1] - last[1]) >= 0.4) this.current.pts.push(p);
        }
      }
      if (this.current) this._scheduleRedraw(false);
    });

    const end = (e) => {
      if (e.pointerId !== this.pointerId) return;
      this.pointerId = null;
      let changed = false;
      if (this.tool === 'eraser' || this.eraseBefore) {
        if (this.erased) { this._pushUndo(this.eraseBefore); changed = true; }
        this.eraseBefore = null;
        this.erased = false;
      }
      if (this.current) {
        // Keep the stroke even on pointercancel, so ink is never silently lost.
        const stroke = this.current;
        const previous = this.strokes;
        this.strokes = previous.concat([stroke]);
        this.current = null;
        this._pushUndo(previous);
        changed = true;
        // Reached the bottom of the last page? Put a fresh page under it.
        const lastBottom = InkPad.pageTop(this.pages - 1) + InkPad.PAGE_H;
        if (this._bbox(stroke).maxY > lastBottom - InkPad.NEW_PAGE_ZONE) {
          this.pages = Math.max(this.pages + 1, InkPad.pagesFor(this.strokes) + 1);
          this.resize(false);
        } else {
          this.redrawAll();
        }
      }
      if (changed) this.onChange();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
    // Leaving the app mid-stroke (notification, app switcher, Control Center): keep the
    // stroke and release the Pencil so it works again when you come back.
    document.addEventListener('visibilitychange', () => {
      if (this.pointerId !== null) end({ pointerId: this.pointerId });
    });
    window.addEventListener('blur', () => {
      if (this.pointerId !== null) end({ pointerId: this.pointerId });
    });
    // Manual escape hatch (used when you tap a tool button): release any stuck stroke.
    this.releaseInput = () => {
      if (this.pointerId !== null) end({ pointerId: this.pointerId });
    };
  }
}
