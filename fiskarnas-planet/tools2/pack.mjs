// Packs the chosen free models into one small binary for the game.
//   node pack.mjs            -> ../brawl/models.bin + ../build2/models.json (+ ../build2/glb/*.glb for inspection)
// Per model: drop flat normals, weld, rebuild smooth normals (the game shades flat in the shader and uses the
// smooth normals for outlines), thin the animation keys, quantize colours/normals/weights.
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'nm', 'package.json'));
const { NodeIO, Document } = require('@gltf-transform/core');
const { ALL_EXTENSIONS } = require('@gltf-transform/extensions');
const { weld, prune, dedup, quantize, simplify } = require('@gltf-transform/functions');
const { MeshoptDecoder, MeshoptSimplifier } = require('meshoptimizer');

const DL = path.join(HERE, '..', 'dl');
const OUT = path.join(HERE, '..', 'brawl');
const B2 = path.join(HERE, '..', 'build2');
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(path.join(B2, 'glb'), { recursive: true });

// ---- colour helpers (vertex colours are linear RGB) -------------------------------------------------------------
const toS = v => v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
const toL = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
function rgb2hsv(r, g, b) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d > 1e-6) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx ? d / mx : 0, mx]; }
function hsv2rgb(h, s, v) { const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c; let r = 0, g = 0, b = 0; if (h < 60) [r, g, b] = [c, x, 0]; else if (h < 120) [r, g, b] = [x, c, 0]; else if (h < 180) [r, g, b] = [0, c, x]; else if (h < 240) [r, g, b] = [0, x, c]; else if (h < 300) [r, g, b] = [x, 0, c]; else[r, g, b] = [c, 0, x]; return [r + m, g + m, b + m]; }

// koi -> goldfish: reds turn orange-gold, the black blotches become deep orange, white turns pale gold
function goldfish(r, g, b, p) {
  let [h, s, v] = rgb2hsv(r, g, b);
  if (v < 0.2 && s < 0.6) { // black blotches (the eye stays: tiny and near the head)
    if (p.eye) return [r, g, b];
    return hsv2rgb(18, 0.86, 0.80);
  }
  if (s < 0.22) return hsv2rgb(40, 0.34 + 0.2 * (1 - v), Math.min(1, v * 1.02)); // white -> pale gold
  if (h < 25 || h > 330) return hsv2rgb(27, Math.min(1, s * 1.02), Math.min(1, v * 1.08)); // red -> orange
  return [r, g, b];
}
// blacktip reef shark -> great white: the black fin tips turn slate grey
function greatWhite(r, g, b, p) {
  let [h, s, v] = rgb2hsv(r, g, b);
  if (v < 0.28 && !p.eye) return hsv2rgb(210, 0.16, 0.42);
  return [r, g, b];
}

// ---- model list ---------------------------------------------------------------------------------------------
// [key, part, file id, options]
const A = { anims: ['Idle', 'Swim', 'Swim fast'], fps: 15 };
const MODELS = [
  ['shark', 4, 'reef-shark-base', { ...A, recolor: greatWhite, eyeBox: z => z > 0.45 }],
  ['turtle', 4, 'sea-turtle-base', { ...A }],
  ['cod', 2, 'grouper-base', { ...A }],
  ['gold', 3, 'koi-base', { ...A, recolor: goldfish, eyeBox: z => z > 0.2 }],
  ['octopus', 3, 'octopus-base', { anims: ['Idle', 'Swim', 'Swim fast'], fps: 12 }],
  ['penguin', 3, 'penguin-base', { anims: ['Idle', 'Swim'], fps: 15 }],
  ['dolphin', 2, 'dolphin-base', { ...A }],
  ['clown', 1, 'clownfish-base', { ...A }],
  ['clam', 2, 'giant-clam-base', { anims: ['Idle', 'React'], fps: 12 }],
  // the little fish everyone eats: still, low-poly copies that the shader wiggles
  ['prey0', 1, 'chromis-base', { still: 0.16 }], ['prey1', 1, 'blue-tang-base', { still: 0.16 }], ['prey2', 1, 'angelfish-base', { still: 0.16 }],
  // things to bite, drag and throw
  ['chest', 10, 'treasure-chest'], ['barrel', 10, 'barrel'], ['crate', 10, 'cargo-crate'], ['ball', 10, 'cannonball'], ['beach', 6, 'beach-ball'],
  ['amphora', 6, 'clay-amphora'], ['drum', 6, 'corroded-drum'], ['urchin', 4, 'sea-urchin-base', { still: 0.34 }], ['crown', 7, 'crown'], ['gem', 7, 'loose-faceted-gem'],
  // the reef
  ['stack', 10, 'sea-stack', { still: 0.75 }], ['boulder', 10, 'large-coastal-boulder'], ['rock', 10, 'small-rock'], ['eboulder', 6, 'encrusted-reef-boulder', { still: 0.75 }],
  ['bommie', 6, 'coral-bommie', { still: 0.75 }], ['pinnacle', 6, 'coral-pinnacle', { still: 0.75 }], ['srock', 6, 'small-reef-rock'], ['arch', 6, 'reef-swim-through-arch'], ['blob', 6, 'reef-rubble-terrain-blob', { still: 0.75 }],
  ['anchor', 6, 'admiralty-anchor'], ['chain', 6, 'anchor-chain-run'], ['vent', 6, 'seabed-bubble-vent'], ['block', 6, 'mooring-block'], ['buoy', 6, 'dive-marker-buoy'],
  ['staghorn', 6, 'staghorn-coral', { still: 0.66 }], ['table', 7, 'table-coral', { still: 0.66 }], ['brain', 6, 'brain-coral-head', { still: 0.66 }], ['pillar', 6, 'pillar-coral', { still: 0.66 }], ['lettuce', 6, 'lettuce-coral', { still: 0.66 }],
  ['softtree', 6, 'soft-coral-tree', { still: 0.66 }], ['tube', 7, 'tube-sponge', { still: 0.66 }], ['sponge', 6, 'barrel-sponge', { still: 0.66 }], ['fan', 6, 'sea-fan', { still: 0.66 }], ['whip', 6, 'sea-whip', { still: 0.66 }],
  ['grass', 6, 'seagrass-tuft', { still: 0.42 }], ['frond', 6, 'broad-algae-frond', { still: 0.42 }], ['mushroom', 6, 'mushroom-coral', { still: 0.66 }], ['star', 6, 'starfish', { still: 0.35 }],
  // wrecks and ruins
  ['galleon', 10, 'pirate-galleon'], ['boat', 7, 'sunken-fishing-boat'], ['stern', 7, 'wooden-wreck-stern-section'], ['hull', 6, 'steel-wreck-hull-section'],
  ['sub', 6, 'one-person-submarine'], ['habitat', 7, 'underwater-research-habitat'], ['cannon', 10, 'deck-cannon'], ['wheel', 10, 'ship-s-wheel'],
  ['hoard', 7, 'gold-hoard-mound'], ['dragon', 7, 'dragon-skeleton'], ['column', 7, 'broken-stone-column'], ['statue', 7, 'standing-knight-statue'], ['trap', 6, 'lobster-trap'],
];

function findFile(part, id) {
  const dir = path.join(DL, 'p' + part, 'package', 'glb');
  const all = fs.readdirSync(dir);
  let f = all.find(n => n === id + '.glb') || all.find(n => new RegExp('^' + id.replace(/[-]/g, '\\-') + '-[0-9a-f]{6}\\.glb$').test(n));
  if (!f) throw new Error('missing ' + id + ' in part ' + part);
  return path.join(dir, f);
}
function creditFor(part, file) {
  const txt = fs.readFileSync(path.join(DL, 'p' + part, 'package', 'CREDITS.md'), 'utf8');
  const base = path.basename(file);
  const line = txt.split('\n').find(l => l.includes('`glb/' + base + '`'));
  if (!line) throw new Error('no credit for ' + base);
  const m = line.match(/: (.+?) by Polyfork \((https:\/\/polyfork\.dev\/asset\/[^)]+)\), CC BY 4\.0/);
  if (!m) throw new Error('credit format ' + line);
  return { title: m[1], url: m[2] };
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptDecoder.ready; io.registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

function smoothNormals(prim) {
  const pos = prim.getAttribute('POSITION').getArray(), idx = prim.getIndices().getArray();
  const n = pos.length / 3, key = new Map(), group = new Int32Array(n);
  let g = 0;
  for (let i = 0; i < n; i++) {
    const k = Math.round(pos[i * 3] * 20000) + ',' + Math.round(pos[i * 3 + 1] * 20000) + ',' + Math.round(pos[i * 3 + 2] * 20000);
    let id = key.get(k); if (id === undefined) { id = g++; key.set(k, id); } group[i] = id;
  }
  const acc = new Float64Array(g * 3);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; // area weighted
    for (const v of [a, b, c]) { const q = group[v] * 3; acc[q] += nx; acc[q + 1] += ny; acc[q + 2] += nz; }
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const q = group[i] * 3; let x = acc[q], y = acc[q + 1], z = acc[q + 2]; const l = Math.hypot(x, y, z) || 1;
    out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
  }
  return out;
}

function thinAnimations(doc, keep, fps) {
  const root = doc.getRoot();
  for (const an of root.listAnimations()) {
    if (!keep.includes(an.getName())) { for (const c of an.listChannels()) c.dispose(); for (const s of an.listSamplers()) s.dispose(); an.dispose(); continue; }
    let dur = 0;
    for (const s of an.listSamplers()) { const t = s.getInput().getArray(); dur = Math.max(dur, t[t.length - 1]); }
    const nKeys = Math.max(2, Math.round(dur * fps) + 1);
    for (const ch of an.listChannels()) {
      const s = ch.getSampler(), tIn = s.getInput().getArray(), vIn = s.getOutput().getArray();
      const w = s.getOutput().getElementSize(), isRot = ch.getTargetPath() === 'rotation';
      // constant channel? keep a single pair of keys
      let constant = true;
      for (let i = w; i < vIn.length && constant; i++) if (Math.abs(vIn[i] - vIn[i % w]) > 1e-5) constant = false;
      const m = constant ? 2 : nKeys;
      const tOut = new Float32Array(m), vOut = new Float32Array(m * w);
      for (let k = 0; k < m; k++) {
        const t = dur * k / (m - 1); tOut[k] = t;
        let j = 0; while (j < tIn.length - 2 && tIn[j + 1] < t) j++;
        const t0 = tIn[j], t1 = tIn[Math.min(j + 1, tIn.length - 1)], f = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 0;
        const a = j * w, b = Math.min(j + 1, tIn.length - 1) * w;
        if (isRot) { // nlerp, shortest path
          let dot = 0; for (let q = 0; q < 4; q++) dot += vIn[a + q] * vIn[b + q];
          const sg = dot < 0 ? -1 : 1; let l = 0;
          for (let q = 0; q < 4; q++) { const v = vIn[a + q] * (1 - f) + vIn[b + q] * f * sg; vOut[k * 4 + q] = v; l += v * v; }
          l = Math.sqrt(l) || 1; for (let q = 0; q < 4; q++) vOut[k * 4 + q] /= l;
        } else for (let q = 0; q < w; q++) vOut[k * w + q] = vIn[a + q] * (1 - f) + vIn[b + q] * f;
      }
      const inAcc = doc.createAccessor().setType('SCALAR').setArray(tOut).setBuffer(root.listBuffers()[0]);
      const outAcc = doc.createAccessor().setType(w === 4 ? 'VEC4' : 'VEC3').setArray(vOut).setBuffer(root.listBuffers()[0]);
      s.setInput(inAcc).setOutput(outAcc).setInterpolation('LINEAR');
    }
  }
}

const index = {}, credits = [], chunks = [];
let offset = 0, rawTotal = 0;
for (const [key, part, id, opt = {}] of MODELS) {
  const file = findFile(part, id);
  rawTotal += fs.statSync(file).size;
  const doc = await io.read(file);
  const root = doc.getRoot();
  if (opt.still) {            // drop the skeleton: a statue in the bind pose
    for (const n of root.listNodes()) if (n.getSkin()) n.setSkin(null);
    for (const sk of root.listSkins()) sk.dispose();
    for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) for (const sem of prim.listSemantics()) if (/^(JOINTS|WEIGHTS)/.test(sem)) prim.setAttribute(sem, null);
    opt.anims = [];
  }
  // geometry
  let tris = 0, verts = 0; const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const n = prim.getAttribute('NORMAL'); if (n) { prim.setAttribute('NORMAL', null); }
    for (const sem of prim.listSemantics()) if (/^(TEXCOORD|TANGENT)/.test(sem)) prim.setAttribute(sem, null);
    const col = prim.getAttribute('COLOR_0'), pos = prim.getAttribute('POSITION');
    if (col && opt.recolor) {
      const c = col.getArray(), p = pos.getArray(), w = col.getElementSize();
      for (let i = 0; i < c.length / w; i++) {
        const z = p[i * 3 + 2], eye = opt.eyeBox ? opt.eyeBox(z) && Math.abs(p[i * 3]) > 0.02 : false;
        const o = opt.recolor(toS(c[i * w]), toS(c[i * w + 1]), toS(c[i * w + 2]), { eye, x: p[i * 3], y: p[i * 3 + 1], z });
        c[i * w] = toL(Math.min(1, Math.max(0, o[0]))); c[i * w + 1] = toL(Math.min(1, Math.max(0, o[1]))); c[i * w + 2] = toL(Math.min(1, Math.max(0, o[2])));
      }
      col.setArray(c);
    }
  }
  await doc.transform(weld());
  if (opt.still) { await MeshoptSimplifier.ready; await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: opt.still, error: 0.03 })); }
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const nrm = smoothNormals(prim);
    prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(nrm).setBuffer(root.listBuffers()[0]));
    tris += prim.getIndices().getCount() / 3; verts += prim.getAttribute('POSITION').getCount();
    const p = prim.getAttribute('POSITION').getArray();
    for (let i = 0; i < p.length; i += 3) for (let q = 0; q < 3; q++) { min[q] = Math.min(min[q], p[i + q]); max[q] = Math.max(max[q], p[i + q]); }
  }
  thinAnimations(doc, opt.anims || [], opt.fps || 15);
  await doc.transform(prune(), dedup(), quantize({ pattern: /^(NORMAL|COLOR|WEIGHTS|JOINTS)(_\d+)?$/, quantizeNormal: 8, quantizeColor: 8, quantizeWeight: 8 }));
  const glb = await io.writeBinary(doc);
  fs.writeFileSync(path.join(B2, 'glb', key + '.glb'), glb);
  const pad = (4 - glb.length % 4) % 4;
  index[key] = { o: offset, n: glb.length, min: min.map(v => +v.toFixed(3)), max: max.map(v => +v.toFixed(3)), tris, verts };
  chunks.push(Buffer.from(glb)); if (pad) chunks.push(Buffer.alloc(pad)); offset += glb.length + pad;
  const cr = creditFor(part, file); credits.push({ key, ...cr, changed: !!opt.recolor });
  console.log(key.padEnd(9), String(fs.statSync(file).size).padStart(8), '->', String(glb.length).padStart(7), 'tris', String(tris).padStart(5), 'verts', String(verts).padStart(5), 'size', index[key].max.map((v, i) => (v - index[key].min[i]).toFixed(2)).join('×'));
}
fs.writeFileSync(path.join(OUT, 'models.bin'), Buffer.concat(chunks));
fs.writeFileSync(path.join(B2, 'models.json'), JSON.stringify({ index, credits }));
console.log('raw', (rawTotal / 1e6).toFixed(2), 'MB -> packed', (offset / 1e6).toFixed(2), 'MB,', MODELS.length, 'models');
