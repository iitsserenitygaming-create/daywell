/* Daywell passcode lock.
 * The passcode itself is never stored: only a salted PBKDF2-SHA256 hash,
 * kept in IndexedDB settings under key "lock". Works fully offline.
 * This is a privacy lock for the app screen; it does not encrypt the stored pages.
 */
const Lock = (() => {
  const enc = new TextEncoder();
  const ITERATIONS = 210000;
  const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  let config = null;

  function supported() {
    return !!(window.crypto && crypto.subtle && crypto.getRandomValues);
  }

  async function derive(pass, salt, iterations) {
    const key = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
    return toB64(bits);
  }

  function sameString(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  async function load() {
    config = (await DB.get('settings', 'lock')) || null;
    return config;
  }

  const enabled = () => !!(config && config.enabled && config.hash && config.salt);
  const autoLockMinutes = () => (config && typeof config.autoLockMinutes === 'number' ? config.autoLockMinutes : 5);
  const hint = () => (config && config.hint) || '';

  async function set(pass, hintText, minutes) {
    if (!supported()) throw new Error('this browser can’t create a secure passcode here (open Daywell from its https address)');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await derive(pass, salt, ITERATIONS);
    const next = {
      key: 'lock', schema: 1, enabled: true,
      salt: toB64(salt), iterations: ITERATIONS, hash,
      hint: hintText || '', autoLockMinutes: minutes,
    };
    await DB.put('settings', next);
    config = next;
  }

  async function verify(pass) {
    if (!enabled()) return true;
    if (!supported()) return false;
    const hash = await derive(pass, fromB64(config.salt), config.iterations || ITERATIONS);
    return sameString(hash, config.hash);
  }

  async function disable() {
    const next = { key: 'lock', schema: 1, enabled: false, autoLockMinutes: autoLockMinutes() };
    await DB.put('settings', next);
    config = next;
  }

  async function setAutoLock(minutes) {
    const next = { ...(config || { key: 'lock', schema: 1, enabled: false }), autoLockMinutes: minutes };
    await DB.put('settings', next);
    config = next;
  }

  return { supported, load, enabled, autoLockMinutes, hint, set, verify, disable, setAutoLock };
})();
