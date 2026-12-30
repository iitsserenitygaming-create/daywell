/* Daywell look: color theme, light/dark, heading font. Loaded first (in <head>) so the
 * right colors are there before anything is drawn. Saved in localStorage for speed, and
 * mirrored into the database (settings key "look") so backups include it. */
const DWTheme = (() => {
  const KEY = 'daywell.look';
  const THEMES = [
    ['rose', 'Rosy pink', 'Blush, rose and berry'],
    ['sage', 'Dusty green', 'Soft, dreamy light green'],
    ['both', 'Rose & sage', 'Pink and green together'],
  ];
  const MODES = [['auto', 'Match iPad'], ['light', 'Light'], ['dark', 'Dark']];
  const FONTS = [['editorial', 'Editorial'], ['didot', 'Fashion'], ['classic', 'Classic']];
  const has = (list, v) => list.some(x => x[0] === v);
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const listeners = [];
  let look = { theme: 'rose', mode: 'auto', font: 'editorial', script: true };

  function clean(x) {
    x = x && typeof x === 'object' ? x : {};
    return {
      theme: has(THEMES, x.theme) ? x.theme : 'rose',
      mode: has(MODES, x.mode) ? x.mode : 'auto',
      font: has(FONTS, x.font) ? x.font : 'editorial',
      script: x.script !== false,
    };
  }
  const isDark = () => (look.mode === 'auto' ? media.matches : look.mode === 'dark');

  function apply() {
    const root = document.documentElement;
    root.dataset.theme = look.theme;
    root.dataset.scheme = isDark() ? 'dark' : 'light';
    root.dataset.font = look.font;
    root.dataset.script = look.script ? 'on' : 'off';
    const meta = document.querySelector('meta[name="theme-color"]');
    const bar = { rose: ['#fbe3ea', '#24151b'], sage: ['#e4eee1', '#151d18'], both: ['#fae4ea', '#201819'] }[look.theme];
    if (meta) meta.content = bar[isDark() ? 1 : 0];
    listeners.forEach(fn => fn());
  }
  function set(patch) {
    look = clean({ ...look, ...patch });
    try { localStorage.setItem(KEY, JSON.stringify(look)); } catch (_) { /* still applies for now */ }
    apply();
  }

  try { look = clean(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) { /* defaults */ }
  media.addEventListener('change', () => { if (look.mode === 'auto') apply(); });
  apply();
  return { THEMES, MODES, FONTS, get: () => ({ ...look }), set, isDark, onChange: (fn) => listeners.push(fn) };
})();
