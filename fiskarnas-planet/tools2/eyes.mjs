// Find where each fighter's own eye sits (dark blob on the side of the head), to place the cartoon eyes there.
import { createRequire } from 'module'; import path from 'path'; import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'nm', 'package.json'));
const { NodeIO } = require('@gltf-transform/core'); const { ALL_EXTENSIONS } = require('@gltf-transform/extensions');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const toS = v => v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
for (const key of ['shark', 'turtle', 'cod', 'gold', 'octopus', 'penguin', 'dolphin', 'clown']) {
  const doc = await io.read(path.join(HERE, '..', 'build2', 'glb', key + '.glb'));
  const root = doc.getRoot(), skin = root.listSkins()[0], joints = skin.listJoints().map(j => j.getName());
  const headIdx = joints.findIndex(n => n === 'Head');
  const prim = root.listMeshes()[0].listPrimitives()[0];
  const P = prim.getAttribute('POSITION'), C = prim.getAttribute('COLOR_0'), J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0');
  const n = P.getCount(), p = [0, 0, 0], c = [0, 0, 0], j = [0, 0, 0, 0], w = [0, 0, 0, 0];
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; const dark = [];
  for (let i = 0; i < n; i++) {
    P.getElement(i, p); C.getElement(i, c); J.getElement(i, j); W.getElement(i, w);
    for (let q = 0; q < 3; q++) { mn[q] = Math.min(mn[q], p[q]); mx[q] = Math.max(mx[q], p[q]); }
    let hw = 0; for (let q = 0; q < 4; q++) if (j[q] === headIdx) hw += w[q];
    const s = [toS(c[0]), toS(c[1]), toS(c[2])], v = Math.max(...s);
    if (hw > 0.5 && v < 0.22 && p[0] > 0.01) dark.push([...p]);
  }
  // keep the blob furthest out to the side: take the dark verts within 25% of the widest one
  const wide = Math.max(...dark.map(d => d[0]), 0);
  const blob = dark.filter(d => d[0] > wide - 0.02 - 0.12 * (mx[0] - mn[0]));
  const cen = [0, 1, 2].map(q => blob.reduce((a, d) => a + d[q], 0) / (blob.length || 1));
  const ext = [0, 1, 2].map(q => Math.max(...blob.map(d => d[q])) - Math.min(...blob.map(d => d[q])));
  console.log(key.padEnd(8), 'bbox', mn.map(v => v.toFixed(2)).join(','), '..', mx.map(v => v.toFixed(2)).join(','), '| head joint', headIdx, '| dark', dark.length, 'blob', blob.length, 'centre', cen.map(v => v.toFixed(3)).join(','), 'extent', ext.map(v => v.toFixed(3)).join(','));
}
