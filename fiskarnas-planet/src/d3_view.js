
  // ---------------------------------------------------------- bubbles and sparks
  const NP = 560;
  let pGeo, pPos, pCol, pSize, pts, pNext = 0;
  const pv = new Float32Array(NP * 3), plife = new Float32Array(NP), pmax = new Float32Array(NP), psz = new Float32Array(NP), pup = new Float32Array(NP), pal = new Float32Array(NP);
  function buildParticles() {
    pPos = new Float32Array(NP * 3); pCol = new Float32Array(NP * 4); pSize = new Float32Array(NP);
    pGeo = new T.BufferGeometry();
    pGeo.setAttribute('position', new T.BufferAttribute(pPos, 3));
    pGeo.setAttribute('aCol', new T.BufferAttribute(pCol, 4));
    pGeo.setAttribute('aSize', new T.BufferAttribute(pSize, 1));
    pts = new T.Points(pGeo, new T.ShaderMaterial({
      uniforms: { uPx: { value: 1 } },
      vertexShader: 'attribute vec4 aCol; attribute float aSize; uniform float uPx; varying vec4 vCol;\nvoid main(){ vCol = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uPx / max(20.0, -mv.z); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec4 vCol;\nvoid main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float d = dot(p, p); if (d > 1.0) discard; float rim = smoothstep(0.5, 1.0, d);\ngl_FragColor = vec4(vCol.rgb + rim * 0.3, vCol.a * mix(0.45, 1.0, rim) * (1.0 - smoothstep(0.86, 1.0, d))); }',
      transparent: true, depthWrite: false,
    }));
    pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
  }
  const tcol = T ? new T.Color() : null, WHITE = { r: 0.75, g: 0.95, b: 1 };
  function spawn(x, y, z, vx, vy, vz, life, size, c, a, up) {
    const i = pNext; pNext = (pNext + 1) % NP;
    pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
    pv[i * 3] = vx; pv[i * 3 + 1] = vy; pv[i * 3 + 2] = vz;
    plife[i] = pmax[i] = life; psz[i] = size; pup[i] = up; pal[i] = a;
    pCol[i * 4] = c.r; pCol[i * 4 + 1] = c.g; pCol[i * 4 + 2] = c.b; pCol[i * 4 + 3] = a;
  }
  function burst(x, y, z, kind, n, color) {
    if (!ok) return;
    if (reduceMotion) n = Math.ceil(n / 3);
    const c = color ? tcol.set(color).convertSRGBToLinear() : WHITE;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, e = Math.acos(Math.random() * 2 - 1), s = Math.random();
      const dx = Math.sin(e) * Math.cos(a), dy = Math.cos(e), dz = Math.sin(e) * Math.sin(a);
      if (kind === 'pop') { const v = 60 + s * 190; spawn(x, y, z, dx * v, dy * v, dz * v, 0.35 + s * 0.4, 5 + s * 9, c, 0.95, 20); }
      else if (kind === 'bubble') spawn(x + rnd(-20, 20), y + rnd(-20, 20), z + rnd(-20, 20), rnd(-20, 20), 40 + s * 70, rnd(-20, 20), 0.9 + s * 0.9, 5 + s * 10, WHITE, 0.55, 90);
      else if (kind === 'ring') spawn(x, y, z, dx * 240, dy * 240, dz * 240, 0.5, 8, c, 0.9, 0);
      else if (kind === 'spark') { const v = 40 + s * 120; spawn(x + dx * 14, y + dy * 14, z + dz * 14, dx * v, dy * v, dz * v, 0.5 + s * 0.5, 4 + s * 6, c, 1, 30); }
      else spawn(x, y, z, rnd(-12, 12), rnd(-10, 10), rnd(-12, 12), 0.7 + s * 0.6, 3 + s * 6, WHITE, 0.4, 60);
    }
  }
  function syncParticles(dt) {
    for (let i = 0; i < NP; i++) {
      if (plife[i] <= 0) { pSize[i] = 0; continue; }
      plife[i] -= dt;
      const k = Math.max(0, plife[i] / pmax[i]), dr = 1 - dt * 2.4;
      pv[i * 3] *= dr; pv[i * 3 + 1] = pv[i * 3 + 1] * dr + pup[i] * dt; pv[i * 3 + 2] *= dr;
      pPos[i * 3] += pv[i * 3] * dt; pPos[i * 3 + 1] += pv[i * 3 + 1] * dt; pPos[i * 3 + 2] += pv[i * 3 + 2] * dt;
      pSize[i] = psz[i] * (0.5 + 0.5 * k); pCol[i * 4 + 3] = pal[i] * k;
    }
    if (Math.random() < dt * 4) { const a = Math.random() * TAU, d = 120 + Math.random() * 600; burst(camera.position.x + Math.cos(a) * d, 20, camera.position.z + Math.sin(a) * d, 'bubble', 2); }
    pGeo.attributes.position.needsUpdate = pGeo.attributes.aCol.needsUpdate = pGeo.attributes.aSize.needsUpdate = true;
  }

  // ---------------------------------------------------------- putting everything where the sea says it is
  const im4 = T ? new T.Matrix4() : null, iq = T ? new T.Quaternion() : null, ie = T ? new T.Euler(0, 0, 0, 'YZX') : null, one = T ? new T.Vector3(1, 1, 1) : null;
  function syncNpc() {
    const cnt = [0, 0, 0, 0, 0, 0], oc = [0, 0, 0, 0, 0, 0];
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    camera.getWorldDirection(v3c);
    for (let i = 0; i < world.n; i++) {
      const f = world.fish[i];
      if (f.gone) continue;
      const dx = f.x - cx, dy = f.y - cy, dz = f.z - cz;
      if (dx * dx + dy * dy + dz * dz > 3200000 || dx * v3c.x + dy * v3c.y + dz * v3c.z < -140) continue;
      const s = f.sp;
      if (cnt[s] >= CAP[s]) continue;
      ie.set(0, f.yaw - Math.PI / 2, Math.atan2(f.vy, f.v) * 0.8);
      iq.setFromEuler(ie); v3.set(f.x, f.y, f.z);
      im4.compose(v3, iq, one);
      npc[s].setMatrixAt(cnt[s], im4); phA[s][cnt[s]++] = f.ph;
      if (f.danger) { rim[s].setMatrixAt(oc[s], im4); phB[s][oc[s]++] = f.ph; }
    }
    for (let s = 0; s < SP.length; s++) {
      npc[s].count = cnt[s]; rim[s].count = oc[s];
      if (cnt[s]) { npc[s].instanceMatrix.needsUpdate = true; npc[s].geometry.attributes.aPh.needsUpdate = true; }
      if (oc[s]) { rim[s].instanceMatrix.needsUpdate = true; rim[s].geometry.attributes.aPh.needsUpdate = true; }
    }
    for (let i = 0; i < orcaPool.length; i++) {
      const o = orcaPool[i], f = i < world.no ? world.orcas[i] : null;
      o.grp.visible = !!f;
      if (!f) continue;
      o.grp.position.set(f.x, f.y, f.z);
      o.grp.rotation.set(0, f.yaw - Math.PI / 2, Math.atan2(f.vy, ORCA.v) * 0.8);
      o.u[0].uPh.value = o.u[1].uPh.value = f.ph;
    }
  }
  function syncDrifters() {
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    let n = 0;
    for (let i = 0; i < world.nj && n < jellyPool.length; i++) {
      const j = world.jelly[i];
      if ((j.x - cx) ** 2 + (j.y - cy) ** 2 + (j.z - cz) ** 2 > 2600000) continue;
      const o = jellyPool[n++], p = Math.sin(j.ph);
      o.grp.visible = true; o.grp.position.set(j.x, j.y, j.z); o.grp.scale.setScalar(JELLY_R * 1.15);
      o.d.scale.set(1 + p * 0.12, 0.85 - p * 0.14, 1 + p * 0.12);
      for (let k = 0; k < o.arms.length; k++) { o.arms[k].rotation.z = Math.sin(j.ph * 0.7 + k) * 0.28; o.arms[k].rotation.x = Math.cos(j.ph * 0.6 + k * 2) * 0.28; }
    }
    for (; n < jellyPool.length; n++) jellyPool[n].grp.visible = false;
    for (let i = 0; i < pupPool.length; i++) {
      const o = pupPool[i], p = i < world.np ? world.pups[i] : null;
      o.grp.visible = !!p && !p.gone;
      if (!o.grp.visible) continue;
      o.grp.position.set(p.x, p.y, p.z); o.grp.scale.setScalar(PUP_R * (1.1 + 0.06 * Math.sin(timeU.value * 4 + i)));
      for (let k = 0; k < 4; k++) o.sprites[k].visible = k === p.type;
      o.b.material.color.copy(o.tints[p.type]); o.beam.material.color.copy(o.tints[p.type]);
    }
  }
  const heroes = new Map();
  let stage = null, stageCh = -1, stageBox = null, stageWant = -1, stagePop = 0, portSlot = null;
  const stageA = { invT: 0, abT: 0, fx: [0, 0, 0, 0], chomp: 0, stunT: 0, yaw: 0, pitch: 0, roll: 0, wag: 0, ch: 0 };
  function syncHeroes(dt) {
    const playing = G.state === 'play' || G.state === 'count', list = playing && ready ? allActors() : [];
    for (const [a, m] of heroes) if (!list.includes(a)) { scene.remove(m.group); heroes.delete(a); }
    for (const a of list) {
      if (!a) continue;
      let m = heroes.get(a);
      if (m && m.ch !== a.ch) { scene.remove(m.group); m = null; }
      if (!m) { m = makeHero(a.ch); heroes.set(a, m); if (a === G.me) m.group.traverse(o => o.layers.enable(1)); }
      poseHero(m, a, a.x, a.y, a.z, a.r * HERO_VIS, a.alive);
      if (a.alive && a.spd > 150 && Math.random() < dt * (a.fx[0] > 0 || lunging(a) ? 40 : 6)) {
        const k = a.r * 4, cp = Math.cos(a.pitch);
        burst(a.x - Math.sin(a.yaw) * cp * k + rnd(-8, 8), a.y - Math.sin(a.pitch) * k + rnd(-8, 8), a.z - Math.cos(a.yaw) * cp * k + rnd(-8, 8), 'trail', 1);
      }
    }
    // the menu and the results: one of the four turns slowly in the window where the poster was
    const want = playing || !ready || !stageBox ? -1 : stageWant;
    if (stage && stageCh !== want) { scene.remove(stage.group); stage = null; }
    if (want < 0) return;
    if (!stage) { stage = makeHero(want); stageCh = want; stageA.ch = want; stagePop = 0; }
    stagePop = Math.min(1, stagePop + dt * 3);
    const D = 560, tanH = Math.tan(camera.fov * Math.PI / 360);
    v3.set((stageBox.x + stageBox.w / 2) / cssW * 2 - 1, -((stageBox.y + stageBox.h * 0.5) / cssH) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
    const hW = 2 * D * tanH * (stageBox.h / cssH), wW = hW * stageBox.w / stageBox.h;
    const sc = Math.min(hW / 3.0, wW / 3.9) * (0.55 + 0.45 * (1 - Math.pow(1 - stagePop, 3)));
    let px = camera.position.x + v3.x * D, py = camera.position.y + v3.y * D, pz = camera.position.z + v3.z * D;
    const swing = Math.sin(timeU.value * 0.42) * 0.82;
    stageA.yaw = Math.atan2(camera.position.x - px, camera.position.z - pz) + swing;
    stageA.pitch = Math.sin(timeU.value * 0.7) * 0.08; stageA.roll = Math.sin(timeU.value * 0.42 + 1.57) * 0.1; stageA.wag += dt * 6;
    // the head is the model's origin and the body trails behind it, so nudge the whole fish forward to centre it
    const lean = sc * 1.25 * Math.abs(Math.sin(swing));
    px += Math.sin(stageA.yaw) * lean; pz += Math.cos(stageA.yaw) * lean; py += Math.sin(timeU.value * 1.1) * sc * 0.06;
    poseHero(stage, stageA, px, py, pz, sc, true);
  }

  // ---------------------------------------------------------- your own face, live, in the corner of the screen
  let portRT, portCam, hudScene, hudCam, portMesh, portRing;
  function buildPortrait() {
    portRT = new T.WebGLRenderTarget(256, 256); portRT.texture.encoding = T.sRGBEncoding;
    portCam = new T.PerspectiveCamera(24, 1, 4, 9000); portCam.layers.set(1);
    hudScene = new T.Scene(); hudCam = new T.OrthographicCamera(0, 1, 1, 0, -1, 1);
    const cg = new T.CircleGeometry(1, 48);
    portRing = new T.Mesh(cg, new T.MeshBasicMaterial({ color: col('#f6ecd0'), depthTest: false, fog: false }));
    portMesh = new T.Mesh(cg, new T.MeshBasicMaterial({ map: portRT.texture, depthTest: false, fog: false }));
    portRing.renderOrder = 1; portMesh.renderOrder = 2;
    hudScene.add(portRing); hudScene.add(portMesh);
  }
  const portBg = T ? col('#0d5f73') : null, black = T ? new T.Color(0, 0, 0) : null;
  function drawPortrait() {
    const P = G.me, show = !!(portSlot && P && P.alive && (G.state === 'play' || G.state === 'count') && heroes.has(P));
    portMesh.visible = portRing.visible = show;
    if (!show) return;
    const rv = P.r * HERO_VIS, cp = Math.cos(P.pitch), fx = Math.sin(P.yaw) * cp, fy = Math.sin(P.pitch), fz = Math.cos(P.yaw) * cp;
    portCam.position.set(P.x + fx * rv * 7.4, P.y + fy * rv * 7.4 + rv * 0.2, P.z + fz * rv * 7.4);
    portCam.lookAt(v3.set(P.x + fx * rv * 0.5, P.y + fy * rv * 0.5 - rv * 0.05, P.z + fz * rv * 0.5));
    const fog = scene.fog; scene.fog = null;
    renderer.setRenderTarget(portRT); renderer.setClearColor(portBg, 1); renderer.clear();
    renderer.render(scene, portCam);
    renderer.setRenderTarget(null); renderer.setClearColor(black, 1); scene.fog = fog;
    hudCam.right = cssW; hudCam.top = cssH; hudCam.updateProjectionMatrix();
    portRing.position.set(portSlot.x, cssH - portSlot.y, 0); portRing.scale.setScalar(portSlot.r + 3);
    portMesh.position.set(portSlot.x, cssH - portSlot.y, 0); portMesh.scale.setScalar(portSlot.r);
  }

  // ---------------------------------------------------------- camera
  function project(x, y, z) {
    if (!ok) return { x: 0, y: 0, behind: true };
    v3b.set(x, y, z).project(camera);
    return { x: (v3b.x + 1) * 0.5 * cssW, y: (1 - v3b.y) * 0.5 * cssH, behind: v3b.z > 1 };
  }
  /** a point as the camera sees it: x right, y up, z negative in front */
  function toView(x, y, z) { v3b.set(x, y, z).applyMatrix4(camera.matrixWorldInverse); return v3b; }
  const tA = T ? new T.Color() : null, tB = T ? new T.Color() : null, tF = T ? new T.Color() : null;
  function placeCamera(dt) {
    const aspect = cssW / cssH;
    // a phone held upright gets a taller view, so it still sees far enough to the sides
    const fov = clamp(2 * Math.atan(0.62 / aspect) * 180 / Math.PI, FOVH, 84), tanH = Math.tan(fov * Math.PI / 360);
    let sx = 0, sy = 0;
    if (cam.shake > 0) { cam.shake -= dt; if (!reduceMotion) { sx = rnd(-1, 1) * cam.shake * 22; sy = rnd(-1, 1) * cam.shake * 22; } }
    camera.fov = fov; camera.aspect = aspect; camera.near = 6; camera.far = 7000; camera.updateProjectionMatrix();
    const floor = bedY(cam.x, cam.z) + 22;
    camera.position.set(cam.x + sx, clamp(cam.y, floor, SEA - 8) + sy, cam.z);
    camera.lookAt(v3.set(cam.lx, cam.ly, cam.lz));
    camera.updateMatrixWorld();
    const d = clamp(1 - camera.position.y / SEA, 0, 1), i = d < 0.5 ? 0 : 1, k = (d - WATER[i][0]) / 0.5;
    tA.set(WATER[i][1]).lerp(tB.set(WATER[i + 1][1]), k).convertSRGBToLinear();
    tF.set(WATER[i][2]).lerp(tB.set(WATER[i + 1][2]), k).convertSRGBToLinear();
    const bu = backdrop.material.uniforms;
    bu.uTop.value.copy(tA); bu.uFog.value.copy(tF); bu.uRay.value = 1.1 - d * 0.7;
    bu.uCamW.value.copy(camera.matrixWorld); bu.uCamP.value.copy(camera.position); bu.uTan.value.set(tanH * aspect, tanH);
    scene.fog.color.copy(tF); scene.fog.near = 220; scene.fog.far = 1850;
    const px = cssH * pr / (2 * tanH);
    pts.material.uniforms.uPx.value = px; snow.material.uniforms.uPx.value = px;
    snow.material.uniforms.uC.value.copy(camera.position);
    lights.fill.position.copy(camera.position);
  }

  let readyCb = null;
  function init(canvas) {
    if (!T) return false;
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch { return false; }
    renderer.outputEncoding = T.sRGBEncoding;
    scene = new T.Scene();
    scene.fog = new T.Fog(0x0a4a61, 240, 2300);
    camera = new T.PerspectiveCamera(FOVH, 1, 6, 7000);
    // what the animals reflect: bright water above, dark below
    const es = new T.Scene(), eg = new T.SphereGeometry(50, 24, 14), ep = eg.attributes.position, ec = new Float32Array(ep.count * 3);
    const c0 = col('#dffcff').multiplyScalar(2.4), c1 = col('#2c9bb0'), c2 = col('#03202c'), tc = new T.Color();
    for (let i = 0; i < ep.count; i++) { const t = ep.getY(i) / 50; if (t > 0) tc.copy(c1).lerp(c0, Math.pow(t, 0.8)); else tc.copy(c1).lerp(c2, Math.pow(-t, 0.6)); ec[i * 3] = tc.r; ec[i * 3 + 1] = tc.g; ec[i * 3 + 2] = tc.b; }
    eg.setAttribute('color', new T.BufferAttribute(ec, 3));
    es.add(new T.Mesh(eg, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
    try { const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, 0.03).texture; pm.dispose(); } catch { /* flat light is fine */ }
    lights.hemi = new T.HemisphereLight(col('#c9f2ff'), col('#0b3b4c'), 0.7);
    lights.sun = new T.DirectionalLight(col('#fff3d2'), 1.15); lights.sun.position.set(-0.3, 1, 0.45);
    lights.fill = new T.PointLight(col('#d8fbff'), 0.5, 0, 0);
    for (const l of [lights.hemi, lights.sun, lights.fill]) { l.layers.enable(1); scene.add(l); }
    buildWater(); buildNpc(); buildDrifters(); buildParticles(); buildPortrait();
    ok = true;
    resize();
    loadHeroes().then(() => { ready = true; if (readyCb) readyCb(true); }, e => { console.error(e); if (readyCb) readyCb(false); });
    return true;
  }
  function resize() {
    if (!ok) return;
    const c = renderer.domElement;
    cssW = Math.max(1, c.clientWidth); cssH = Math.max(1, c.clientHeight);
    pr = Math.min(coarse ? 1.75 : 2, window.devicePixelRatio || 1) * (slow > 1 ? 0.6 : slow ? 0.78 : 1);
    renderer.setPixelRatio(pr); renderer.setSize(cssW, cssH, false);
  }
  function frame(dt) {
    if (!ok) return;
    timeU.value += dt; causP.value.x += dt * 0.012; causP.value.y += dt * 0.008;
    causT.value.offset.x += dt * 0.012; causT.value.offset.y += dt * 0.008;
    placeCamera(dt);
    syncNpc(); syncDrifters(); syncHeroes(dt); syncParticles(dt);
    if (window.__fpNoDraw) return;          // tests can skip the drawing itself
    drawPortrait();
    renderer.render(scene, camera);
    if (portMesh.visible) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(hudScene, hudCam); renderer.autoClear = true; }
    // drop resolution once if the device cannot keep up
    frames++; if (dt > 0.03) lagged++;
    if (frames >= 150) { if (lagged > 90 && slow < 2) { slow++; resize(); } frames = 0; lagged = 0; }
  }
  return {
    init, resize, frame, burst, project, toView, bedY, HERO_VIS,
    get ok() { return ok; }, get ready() { return ready; }, get w() { return cssW; }, get h() { return cssH; },
    onReady(cb) { readyCb = cb; if (ready) cb(true); },
    setStage(box, ch) { stageBox = box; stageWant = ch === undefined ? -1 : ch; },
    setPortrait(slot) { portSlot = slot; },
  };
})();
