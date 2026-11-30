(() => {
'use strict';

/* The share link. Filled in after the first publish. */
const PAGE_URL = 'https://claude.ai/artifact/2yhhs3VuiLpDoYnp67q5mz';

// ============================================================ utils
const hasDOM = typeof document !== 'undefined';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const store = {
  get(k, d) { try { const v = localStorage.getItem('fb_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('fb_' + k, JSON.stringify(v)); } catch { /* private mode: play on without it */ } },
};
const reduceMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();
const coarse = (() => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } })();

// ============================================================ the fish you can be
// spheres: [x, z, radius] in metres at size 1, body space, +z is forward; the first one is the head.
// speed m/s cruising, turn rad/s, dash = speed added by a ram, throwV = how hard things leave the mouth.
const CH = [
  { id: 'shark', model: 'shark', scale: 1.5, mass: 3.2, speed: 8.4, accel: 15, turn: 2.35, power: 1.2, tough: 1.12, grip: 1.2, throwV: 17, dash: 11,
    spheres: [[0, 0.66, 0.37], [0, -0.02, 0.43], [0, -0.72, 0.28]], mouth: 1.1, need: 0 },
  { id: 'turtle', model: 'turtle', scale: 1.12, mass: 3.0, speed: 7.6, accel: 14, turn: 2.3, power: 1.05, tough: 1.5, grip: 1.1, throwV: 16, dash: 10,
    spheres: [[0, 0.62, 0.3], [0, -0.1, 0.5], [0.42, -0.05, 0.36], [-0.42, -0.05, 0.36]], mouth: 0.98, need: 0 },
  { id: 'cod', model: 'cod', scale: 1.55, mass: 2.4, speed: 8.8, accel: 17, turn: 2.7, power: 1.0, tough: 1.0, grip: 1.0, throwV: 16, dash: 11.2,
    spheres: [[0, 0.42, 0.4], [0, -0.25, 0.36]], mouth: 0.9, need: 0 },
  { id: 'gold', model: 'gold', scale: 1.8, mass: 1.8, speed: 9.8, accel: 21, turn: 3.2, power: 0.92, tough: 0.9, grip: 0.9, throwV: 15.5, dash: 12.2,
    spheres: [[0, 0.3, 0.31], [0, -0.22, 0.27]], mouth: 0.68, need: 0 },
  // the ones you earn by winning rounds
  { id: 'octopus', model: 'octopus', scale: 0.48, mass: 2.6, speed: 8.2, accel: 16, turn: 3.0, power: 0.95, tough: 1.05, grip: 1.7, throwV: 18, dash: 10.5,
    spheres: [[0, 0.3, 0.42], [0, -0.3, 0.42]], mouth: 0.8, need: 2 },
  { id: 'penguin', model: 'penguin', scale: 2.3, mass: 2.0, speed: 10.2, accel: 20, turn: 3.0, power: 1.1, tough: 0.9, grip: 0.9, throwV: 15.5, dash: 13.5,
    spheres: [[0, 0.3, 0.36], [0, -0.3, 0.38]], mouth: 0.75, need: 5 },
  { id: 'dolphin', model: 'dolphin', scale: 0.9, mass: 2.7, speed: 9.6, accel: 18, turn: 2.7, power: 1.12, tough: 1.0, grip: 1.0, throwV: 16.5, dash: 12.4,
    spheres: [[0, 0.62, 0.32], [0, 0, 0.36], [0, -0.66, 0.26]], mouth: 1.08, need: 9 },
  { id: 'clown', model: 'clown', scale: 4.4, mass: 1.5, speed: 10.4, accel: 22, turn: 3.4, power: 0.84, tough: 0.8, grip: 0.82, throwV: 15, dash: 12.8,
    spheres: [[0, 0.26, 0.33], [0, -0.26, 0.3]], mouth: 0.66, need: 14 },
];
