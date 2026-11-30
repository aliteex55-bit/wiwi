// Contact sheet of GLB files: node sheet.js out.png [--cols N] [--anim name] [--view side|front|top|34] file1.glb file2.glb ...
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const NM = path.join(__dirname, '..', 'nm', 'node_modules');

(async () => {
  const args = process.argv.slice(2);
  const out = args.shift();
  let cols = 4, anim = null, view = '34', tile = 360, t = 0.4;
  const files = [];
  while (args.length) {
    const a = args.shift();
    if (a === '--cols') cols = +args.shift();
    else if (a === '--anim') anim = args.shift();
    else if (a === '--view') view = args.shift();
    else if (a === '--tile') tile = +args.shift();
    else if (a === '--t') t = +args.shift();
    else files.push(a);
  }
  const rows = Math.ceil(files.length / cols);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: cols * tile, height: rows * tile }, deviceScaleFactor: 1 });
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.text().slice(0, 300)); });
  page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 400)));
  await page.route('http://assets.local/**', async route => {
    const u = new URL(route.request().url());
    const i = +u.pathname.slice(1);
    try { await route.fulfill({ body: fs.readFileSync(files[i]), contentType: 'model/gltf-binary', headers: { 'access-control-allow-origin': '*' } }); }
    catch (e) { await route.fulfill({ status: 404, body: 'nf' }); }
  });
  const three = fs.readFileSync(path.join(NM, 'three/build/three.min.js'), 'utf8');
  const loader = fs.readFileSync(path.join(NM, 'three/examples/js/loaders/GLTFLoader.js'), 'utf8');
  const meshopt = fs.readFileSync(path.join(NM, 'meshoptimizer/meshopt_decoder.cjs'), 'utf8');
  await page.setContent(`<body style="margin:0;background:#12303c"><canvas id="c"></canvas><div id="l"></div>
<script>${three}</script><script>${loader}</script>
<script>var module={exports:{}};var exports=module.exports;${meshopt};window.MeshoptDecoder=module.exports.MeshoptDecoder||module.exports;</script>`);
  const res = await page.evaluate(async ({ n, cols, tile, anim, view, names, t }) => {
    const W = cols * tile, rows = Math.ceil(n / cols), H = rows * tile;
    const cv = document.getElementById('c');
    const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
    r.setSize(W, H); r.outputEncoding = THREE.sRGBEncoding; r.setScissorTest(true);
    const L = new THREE.GLTFLoader(); if (window.MeshoptDecoder) L.setMeshoptDecoder(window.MeshoptDecoder);
    const info = [];
    for (let i = 0; i < n; i++) {
      const x = (i % cols) * tile, y = H - (Math.floor(i / cols) + 1) * tile;
      const sc = new THREE.Scene(); sc.background = new THREE.Color(i % 2 ? 0x1b4656 : 0x163c4a);
      sc.add(new THREE.HemisphereLight(0xdff6ff, 0x35505a, 1.0));
      const d = new THREE.DirectionalLight(0xffffff, 1.1); d.position.set(2, 4, 3); sc.add(d);
      let g;
      try { g = await new Promise((ok, no) => L.load('http://assets.local/' + i, ok, undefined, no)); }
      catch (e) { info.push({ name: names[i], err: String(e) }); continue; }
      const root = g.scene; sc.add(root);
      let clip = null;
      if (g.animations && g.animations.length) {
        clip = (anim && g.animations.find(a => a.name.toLowerCase().includes(anim.toLowerCase()))) || null;
        if (clip) { const mx = new THREE.AnimationMixer(root); mx.clipAction(clip).play(); mx.setTime(clip.duration * t); }
      }
      root.updateMatrixWorld(true);
      const box = new THREE.Box3();
      root.traverse(o => { if (o.isMesh) { o.frustumCulled = false; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); box.union(b); } });
      const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
      const rad = Math.max(s.x, s.y, s.z) * 0.62 + 1e-6;
      const cam = new THREE.PerspectiveCamera(30, 1, rad * 0.05, rad * 40);
      const dir = view === 'side' ? new THREE.Vector3(1, 0.12, 0) : view === 'front' ? new THREE.Vector3(0, 0.1, 1) : view === 'top' ? new THREE.Vector3(0.01, 1, 0.01) : new THREE.Vector3(0.75, 0.42, 0.9);
      cam.position.copy(c).add(dir.normalize().multiplyScalar(rad * 3.6)); cam.lookAt(c);
      r.setViewport(x, y, tile, tile); r.setScissor(x, y, tile, tile); r.render(sc, cam);
      info.push({ name: names[i], size: [s.x, s.y, s.z].map(v => +v.toFixed(2)), min: [box.min.x, box.min.y, box.min.z].map(v => +v.toFixed(2)), anims: (g.animations || []).map(a => a.name + ':' + a.duration.toFixed(2)).slice(0, 6) });
      const lab = document.createElement('div'); lab.textContent = names[i];
      lab.style.cssText = 'position:absolute;left:' + (x + 6) + 'px;top:' + (Math.floor(i / cols) * tile + 4) + 'px;color:#fff;font:600 13px sans-serif;text-shadow:0 1px 2px #000';
      document.body.appendChild(lab);
    }
    return info;
  }, { n: files.length, cols, tile, anim, view, names: files.map(f => path.basename(f).replace(/\.glb$/, '').replace(/-[0-9a-f]{6}$/, '')), t });
  await page.screenshot({ path: out });
  for (const i of res) console.log(JSON.stringify(i));
  await browser.close();
})();
