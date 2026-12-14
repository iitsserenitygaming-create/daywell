/* Daywell ink: Apple Pencil handwriting on a canvas.
 * - Pencil pressure changes line width.
 * - By default only the Pencil draws; a finger scrolls the page (palm-friendly).
 * - Strokes are stored as plain data: { tool, color, size, pts: [[x, y, pressure], ...] }
 *   with x/y in page pixels, so a page can always be redrawn exactly.
 */
class InkPad {
  constructor({ scroller, stage, canvas, live, onChange, onHistory }) {
    this.scroller = scroller;
    this.stage = stage;
    this.canvas = canvas;
    this.live = live;
    this.onChange = onChange || (() => {});
    this.onHistory = onHistory || (() => {});
    this.ctx = canvas.getContext('2d');
    this.lctx = live.getContext('2d');

    this.strokes = [];
    this.undoStack = [];
    this.redoStack = [];
    this.tool = 'pen';
    this.color = 'ink';
    this.size = 3.5;
    this.allowFinger = false;

    this.pointerId = null;
    this.current = null;
    this.eraseBefore = null;
    this.erased = false;
    this.frame = 0;
    this.w = 0;
    this.h = 0;
    this.dpr = 1;

    this._bind();
    window.matchMedia('(prefers-color-scheme: dark)')
      .addEventListener('change', () => { this.redrawAll(); });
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

  setAllowFinger(on) {
    this.allowFinger = !!on;
    this.live.style.touchAction = on ? 'none' : 'pan-y';
  }

  load(strokes) {
    this.strokes = Array.isArray(strokes) ? strokes.filter(s => s && Array.isArray(s.pts) && s.pts.length) : [];
    this.undoStack = [];
    this.redoStack = [];
    this.current = null;
    this.pointerId = null;
    this.h = 0;
    this.resize(true);
    this.scroller.scrollTop = 0;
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

  // ---------- sizing ----------
  _maxY() {
    let m = 0;
    for (const s of this.strokes) for (const p of s.pts) if (p[1] > m) m = p[1];
    return m;
  }

  resize(force) {
    const w = this.scroller.clientWidth;
    const viewH = this.scroller.clientHeight;
    if (!w || !viewH) return; // hidden; will resize when shown
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Safari limits canvas area (~16.7M pixels).
    const cap = Math.floor(16000000 / (w * dpr * dpr));
    let h = Math.max(viewH * 2, this._maxY() + viewH);
    if (!force) h = Math.max(h, this.h);
    h = Math.min(Math.ceil(h / 40) * 40, cap);
    if (!force && w === this.w && h === this.h && dpr === this.dpr) return;

    this.w = w; this.h = h; this.dpr = dpr;
    this.stage.style.width = w + 'px';
    this.stage.style.height = h + 'px';
    for (const c of [this.canvas, this.live]) {
      c.style.width = w + 'px';
      c.style.height = h + 'px';
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.redrawAll();
  }

  _growIfNeeded() {
    const viewH = this.scroller.clientHeight;
    if (this._maxY() > this.h - viewH * 0.6) this.resize(false);
  }

  // ---------- drawing ----------
  redrawAll() {
    if (!this.w) return;
    this.ctx.clearRect(0, 0, this.w, this.h);
    for (const s of this.strokes) InkPad.drawStroke(this.ctx, s);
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

  _scheduleLive() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.lctx.clearRect(0, 0, this.w, this.h);
      if (this.current) InkPad.drawStroke(this.lctx, this.current);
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
    const reach = r + (s.tool === 'highlighter' ? s.size * 2.5 : s.size);
    const pts = s.pts;
    if (pts.length === 1) return Math.hypot(pts[0][0] - x, pts[0][1] - y) <= reach;
    for (let i = 1; i < pts.length; i++) {
      if (InkPad._distToSeg(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= reach) return true;
    }
    return false;
  }

  _eraseAt(p) {
    const r = 10;
    const keep = this.strokes.filter(s => !this._hits(s, p[0], p[1], r));
    if (keep.length !== this.strokes.length) {
      this.strokes = keep;
      this.erased = true;
      this.redrawAll();
    }
  }

  // ---------- input ----------
  _point(e) {
    const r = this.canvas.getBoundingClientRect();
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

    el.addEventListener('pointerdown', (e) => {
      if (this.pointerId !== null || !this._accepts(e)) return;
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
      this.pointerId = e.pointerId;
      const p = this._point(e);
      if (this.tool === 'eraser') {
        this.eraseBefore = this.strokes;
        this.erased = false;
        this._eraseAt(p);
      } else {
        this.current = { tool: this.tool, color: this.color, size: this.size, pts: [p] };
        this._scheduleLive();
      }
    });

    el.addEventListener('pointermove', (e) => {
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
      if (this.current) this._scheduleLive();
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
        const previous = this.strokes;
        this.strokes = previous.concat([this.current]);
        InkPad.drawStroke(this.ctx, this.current);
        this.current = null;
        this.lctx.clearRect(0, 0, this.w, this.h);
        this._pushUndo(previous);
        changed = true;
      }
      if (changed) {
        this._growIfNeeded();
        this.onChange();
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }
}
