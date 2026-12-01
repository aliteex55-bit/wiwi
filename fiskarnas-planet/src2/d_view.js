// ============================================================ the 3D view: models, water, fighters, effects, camera
const V = (() => {
  const T = hasDOM ? window.THREE : null;
  if (!T) return { ok: false, ready: false };
  const HQ = !coarse;
  let renderer = null, scene = null, camera = null, ok = false, ready = false, cssW = 1, cssH = 1, pr = 1, slow = 0, frames = 0;
  const timeU = { value: 0 }, causT = { value: null };
  const col = h => new T.Color(h).convertSRGBToLinear();
  const U = { uTime: timeU, uCaus: causT, uFogC: { value: col('#0d5f7a') }, uDeepC: { value: col('#031a29') }, uFogK: { value: 0.017 }, uRim: { value: col('#5fd0d8').multiplyScalar(0.2) } };
  const v3 = new T.Vector3(), v3b = new T.Vector3(), v3c = new T.Vector3(), q4 = new T.Quaternion(), q4b = new T.Quaternion(), m4 = new T.Matrix4(), e3 = new T.Euler();
  const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), Z = new T.Vector3(0, 0, 1);

  // ---------------------------------------------------------- shading shared by everything solid
  const SEA_FRAG =
    '{ vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); float upF = saturate(dot(normal, upV));\n' +
    'float ca = texture2D(uCaus, vWp.xz * 0.085 + vec2(uTime * 0.03, uTime * 0.021)).r * texture2D(uCaus, vWp.xz * 0.061 - vec2(uTime * 0.025, -uTime * 0.017)).r;\n' +
    'ca = pow(saturate((ca - 0.36) * 1.9), 1.5);\n' +
    'float lit = 0.55 + 0.45 * smoothstep(0.0, 30.0, vWp.y);\n' +
    'outgoingLight += diffuseColor.rgb * ca * upF * 0.6 * lit;\n' +
    'float rimF = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);\n' +
    'outgoingLight += uRim * rimF * lit;\n' +
    'outgoingLight = mix(outgoingLight, vec3(1.0, 0.96, 0.9), uFlash);\n' +

    'float fd = length(vViewPosition); outgoingLight = mix(outgoingLight, uFogC, 1.0 - exp(-fd * fd * uFogK * uFogK));\n' +
    'if (uNear > 0.0 && (fd - uNear) / (uNear * 0.8) < fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453)) discard; }\n' +
    'gl_FragColor = vec4( outgoingLight, diffuseColor.a );';
  function seaify(mat, key, vpars, vbegin, near) {
    const flash = { value: 0 }, nearU = { value: near || 0 };
    mat.userData.flash = flash;
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U); sh.uniforms.uFlash = flash; sh.uniforms.uNear = nearU;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWp;' + (vpars || ''))
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (vbegin || ''))
        .replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_INSTANCING\n vWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\n vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif\n');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uCaus; uniform float uTime; uniform vec3 uFogC; uniform vec3 uDeepC; uniform float uFogK; uniform vec3 uRim; uniform float uFlash; uniform float uNear; varying vec3 vWp;')
        .replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', SEA_FRAG);
    };
    mat.customProgramCacheKey = () => 'sea' + (key || '');
    return mat;
  }
  const solid = skinned => seaify(new T.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 0, specular: 0x000000, skinning: !!skinned }), skinned ? 's' : '');
  let matSolid = null, matDecor = null;
  function outlineMat(skinned, w) {
    return new T.ShaderMaterial({
      uniforms: { uOut: { value: w }, uCol: { value: col('#082231') }, uFogC: U.uFogC, uDeepC: U.uDeepC, uFogK: U.uFogK },
      vertexShader: '#include <common>\n#include <skinning_pars_vertex>\nuniform float uOut; varying float vFd; varying float vY;\nvoid main(){\n#include <skinbase_vertex>\nvec3 objectNormal = normal;\n#include <skinnormal_vertex>\nvec3 transformed = position;\n#include <skinning_vertex>\n' +
        'transformed += normalize(objectNormal) * uOut;\nvec4 mv = modelViewMatrix * vec4(transformed, 1.0); vFd = length(mv.xyz); vY = (modelMatrix * vec4(transformed, 1.0)).y; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 uCol; uniform vec3 uFogC; uniform vec3 uDeepC; uniform float uFogK; varying float vFd; varying float vY;\nvoid main(){ vec3 c = uCol; c = mix(c, uFogC, 1.0 - exp(-vFd * vFd * uFogK * uFogK)); gl_FragColor = vec4(c, 1.0);\n#include <encodings_fragment>\n}',
      side: T.BackSide, skinning: !!skinned,
    });
  }

  // ---------------------------------------------------------- models: one packed file of small GLBs
  let pack = null; const baked = {}, loader = T.GLTFLoader ? new T.GLTFLoader() : null;
  const parse = key => new Promise((res, rej) => {
    const e = MODELS.index[key]; if (!e) return rej(new Error('no model ' + key));
    loader.parse(pack.slice(e.o, e.o + e.n), '', res, rej);
  });
  const norm = a => a.normalized ? (a.array instanceof Uint8Array ? 1 / 255 : a.array instanceof Int8Array ? 1 / 127 : a.array instanceof Uint16Array ? 1 / 65535 : a.array instanceof Int16Array ? 1 / 32767 : 1) : 1;
  /** flatten a loaded static model into plain arrays, in its own space */
  function bake(root, fix) {
    root.updateMatrixWorld(true);
    const parts = []; let nv = 0, ni = 0;
    root.traverse(o => { if (o.isMesh) { parts.push(o); nv += o.geometry.attributes.position.count; ni += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count; } });
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), I = new Uint32Array(ni);
    let vo = 0, io = 0; const nm = new T.Matrix3(), box = new T.Box3();
    for (const o of parts) {
      const g = o.geometry, p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, mc = o.material && o.material.color;
      nm.getNormalMatrix(o.matrixWorld);
      const ns = n ? norm(n) : 1, cs = c ? norm(c) : 1;
      for (let i = 0; i < p.count; i++) {
        v3.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (fix) fix(v3);
        P[(vo + i) * 3] = v3.x; P[(vo + i) * 3 + 1] = v3.y; P[(vo + i) * 3 + 2] = v3.z; box.expandByPoint(v3);
        if (n) { v3.set(n.getX(i) * ns, n.getY(i) * ns, n.getZ(i) * ns).applyMatrix3(nm).normalize(); N[(vo + i) * 3] = v3.x; N[(vo + i) * 3 + 1] = v3.y; N[(vo + i) * 3 + 2] = v3.z; }
        const r = c ? c.getX(i) * cs : 1, gg = c ? c.getY(i) * cs : 1, b = c ? c.getZ(i) * cs : 1;
        C[(vo + i) * 3] = r * (mc ? mc.r : 1); C[(vo + i) * 3 + 1] = gg * (mc ? mc.g : 1); C[(vo + i) * 3 + 2] = b * (mc ? mc.b : 1);
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) I[io + i] = g.index.getX(i) + vo; else for (let i = 0; i < p.count; i++) I[io + i] = vo + i;
      vo += p.count; io += g.index ? g.index.count : p.count;
    }
    return { P, N, C, I, box, size: box.getSize(new T.Vector3()), cen: box.getCenter(new T.Vector3()) };
  }
  function geomOf(b) {
    if (b.geom) return b.geom;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(b.P, 3)); g.setAttribute('normal', new T.BufferAttribute(b.N, 3)); g.setAttribute('color', new T.BufferAttribute(b.C, 3));
    g.setIndex(new T.BufferAttribute(b.I, 1)); g.computeBoundingSphere();
    return (b.geom = g);
  }
  /** many placed models as one mesh: list of [key, x, y, z, yaw, scale, (pitch), (roll), (tint)] */
  function merged(list) {
    let nv = 0, ni = 0;
    for (const it of list) { const b = baked[it[0]]; nv += b.P.length / 3; ni += b.I.length; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), I = new Uint32Array(ni);
    let vo = 0, io = 0; const nm = new T.Matrix3(), s3 = new T.Vector3();
    for (const it of list) {
      const b = baked[it[0]], sc = it[5] == null ? 1 : it[5], tint = it[8];
      e3.set(it[6] || 0, it[4] || 0, it[7] || 0, 'YXZ'); q4.setFromEuler(e3); s3.set(sc, sc, sc); v3.set(it[1], it[2], it[3]); m4.compose(v3, q4, s3); nm.getNormalMatrix(m4);
      const n = b.P.length / 3;
      for (let i = 0; i < n; i++) {
        v3.set(b.P[i * 3], b.P[i * 3 + 1], b.P[i * 3 + 2]).applyMatrix4(m4); P[(vo + i) * 3] = v3.x; P[(vo + i) * 3 + 1] = v3.y; P[(vo + i) * 3 + 2] = v3.z;
        v3.set(b.N[i * 3], b.N[i * 3 + 1], b.N[i * 3 + 2]).applyMatrix3(nm).normalize(); N[(vo + i) * 3] = v3.x; N[(vo + i) * 3 + 1] = v3.y; N[(vo + i) * 3 + 2] = v3.z;
        C[(vo + i) * 3] = b.C[i * 3] * (tint ? tint[0] : 1); C[(vo + i) * 3 + 1] = b.C[i * 3 + 1] * (tint ? tint[1] : 1); C[(vo + i) * 3 + 2] = b.C[i * 3 + 2] * (tint ? tint[2] : 1);
      }
      for (let i = 0; i < b.I.length; i++) I[io + i] = b.I[i] + vo;
      vo += n; io += b.I.length;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); g.setAttribute('color', new T.BufferAttribute(C, 3));
    g.setIndex(new T.BufferAttribute(I, 1)); g.computeBoundingSphere();
    return g;
  }
  const STATIC = ['chest', 'barrel', 'crate', 'ball', 'beach', 'amphora', 'drum', 'urchin', 'crown', 'gem', 'prey0', 'prey1', 'prey2',
    'stack', 'boulder', 'rock', 'eboulder', 'bommie', 'pinnacle', 'srock', 'arch', 'blob', 'anchor', 'chain', 'vent', 'block', 'buoy',
    'staghorn', 'table', 'brain', 'pillar', 'lettuce', 'softtree', 'tube', 'sponge', 'fan', 'whip', 'grass', 'frond', 'mushroom', 'star',
    'galleon', 'boat', 'stern', 'hull', 'sub', 'habitat', 'cannon', 'wheel', 'hoard', 'dragon', 'column', 'statue', 'trap'];
  async function load(url, onProgress) {
    if (typeof window.MODELS_B64 === 'string') { const bin = atob(window.MODELS_B64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); pack = u8.buffer; window.MODELS_B64 = null; }
    else {
      // the pack travels as base64 inside a .json file, the one binary-friendly type the page's host serves
      const res = await fetch(url); if (!res.ok) throw new Error('models ' + res.status);
      const bin = atob((await res.json()).b64), u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      pack = u8.buffer;
    }
    let done = 0;
    await Promise.all(STATIC.map(async k => {
      const g = await parse(k);
      baked[k] = bake(g.scene);
      done++; if (onProgress) onProgress(done / STATIC.length);
    }));
  }

  // ---------------------------------------------------------- water: backdrop, light, drifting specks
  let backdrop = null, snow = null;
  function buildWater() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const g = cv.getContext('2d'), N = 6, pts = [], rr = mulberry32(77);
    for (let i = 0; i < N * N; i++) pts.push([((i % N) + rr()) / N, (Math.floor(i / N) + rr()) / N]);
    const img = g.createImageData(256, 256), d = img.data;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const px = x / 256, py = y / 256, cx = Math.floor(px * N), cy = Math.floor(py * N);
      let f1 = 9, f2 = 9;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const p = pts[((cy + oy + N) % N) * N + (cx + ox + N) % N];
        let dx = Math.abs(p[0] - px), dy = Math.abs(p[1] - py);
        if (dx > 0.5) dx = 1 - dx; if (dy > 0.5) dy = 1 - dy;
        const dd = Math.hypot(dx, dy) * N;
        if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd;
      }
      const e = 1 - clamp((f2 - f1) / 0.34, 0, 1), v = 150 + 105 * e * e, i = (y * 256 + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    causT.value = new T.CanvasTexture(cv); causT.value.wrapS = causT.value.wrapT = T.RepeatWrapping;

    backdrop = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      uniforms: { uTop: { value: col('#39b6c4') }, uFog: U.uFogC, uTime: timeU, uCamW: { value: new T.Matrix4() }, uCamP: { value: new T.Vector3() }, uTan: { value: new T.Vector2(1, 1) }, uCaus: causT, uSea: { value: WORLD.SEA } },
      vertexShader: 'varying vec2 vN; void main(){ vN = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: [
        'uniform vec3 uTop; uniform vec3 uFog; uniform float uTime; uniform mat4 uCamW; uniform vec3 uCamP; uniform vec2 uTan; uniform sampler2D uCaus; uniform float uSea; varying vec2 vN;',
        'void main(){',
        '  vec3 d = normalize((uCamW * vec4(normalize(vec3(vN.x * uTan.x, vN.y * uTan.y, -1.0)), 0.0)).xyz);',
        '  vec3 c = mix(uFog, uTop, smoothstep(0.02, 0.6, d.y));',
        '  float az = atan(d.z, d.x);',
        '  float r = (0.5 + 0.5 * sin(az * 7.0 + d.y * 1.9 + uTime * 0.21)) * (0.5 + 0.5 * sin(az * 17.0 - uTime * 0.16 + d.y * 4.0 + 1.7));',
        '  r = pow(r, 2.6) + 0.35 * pow(0.5 + 0.5 * sin(az * 36.0 + uTime * 0.3), 6.0);',
        '  c += vec3(0.24, 0.52, 0.5) * r * smoothstep(-0.04, 0.6, d.y) * (1.0 - smoothstep(0.75, 1.0, d.y));',
        '  if (d.y > 0.004) {',
        '    float t = (uSea - uCamP.y) / d.y;',
        '    vec2 p = uCamP.xz + d.xz * t;',
        '    float k = texture2D(uCaus, p / 46.0 + vec2(uTime * 0.012, uTime * 0.008)).r * texture2D(uCaus, p / 27.0 - vec2(uTime * 0.01, 0.0)).r;',
        '    float sh = pow(clamp((k - 0.36) * 1.9, 0.0, 1.0), 1.5);',
        '    c = mix(c, vec3(0.6, 0.97, 0.92), exp(-t * 0.016) * (0.24 + 0.76 * sh));',
        '  }',
        '  gl_FragColor = vec4(c, 1.0);',
        '  #include <encodings_fragment>',
        '}'].join('\n'),
      depthTest: false, depthWrite: false,
    }));
    backdrop.frustumCulled = false; backdrop.renderOrder = -1000; scene.add(backdrop);

    const NS = HQ ? 260 : 150, sp = new Float32Array(NS * 3);
    for (let i = 0; i < NS * 3; i++) sp[i] = Math.random();
    const sng = new T.BufferGeometry(); sng.setAttribute('position', new T.BufferAttribute(sp, 3));
    snow = new T.Points(sng, new T.ShaderMaterial({
      uniforms: { uC: { value: new T.Vector3() }, uBox: { value: new T.Vector3(60, 36, 60) }, uTime: timeU, uPx: { value: 1 } },
      vertexShader: 'uniform vec3 uC; uniform vec3 uBox; uniform float uTime; uniform float uPx;\nvoid main(){ vec3 q = position; q.y += uTime * (0.004 + q.z * 0.006); q.x += sin(uTime * 0.2 + position.y * 20.0) * 0.004;\n' +
        'vec3 w = uC + (fract(q - uC / uBox) - 0.5) * uBox;\nvec4 mv = viewMatrix * vec4(w, 1.0); gl_PointSize = (0.05 + position.x * 0.07) * uPx / max(2.0, -mv.z); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float d = dot(p, p); if (d > 1.0) discard; gl_FragColor = vec4(0.8, 1.0, 0.98, 0.3 * (1.0 - d)); }',
      transparent: true, depthWrite: false,
    }));
    snow.frustumCulled = false; scene.add(snow);
  }

  // ---------------------------------------------------------- particles: bubbles, sparks, splinters
  const NP = 520; let pGeo = null, pPts = null, pHead = 0;
  const pPos = new Float32Array(NP * 3), pCol = new Float32Array(NP * 4), pSize = new Float32Array(NP), pVel = new Float32Array(NP * 3), pLife = new Float32Array(NP), pMax = new Float32Array(NP), pKind = new Uint8Array(NP), pBase = new Float32Array(NP);
  function buildParticles() {
    pGeo = new T.BufferGeometry();
    pGeo.setAttribute('position', new T.BufferAttribute(pPos, 3)); pGeo.setAttribute('aCol', new T.BufferAttribute(pCol, 4)); pGeo.setAttribute('aSize', new T.BufferAttribute(pSize, 1));
    pPts = new T.Points(pGeo, new T.ShaderMaterial({
      uniforms: { uPx: { value: 1 } },
      vertexShader: 'attribute vec4 aCol; attribute float aSize; uniform float uPx; varying vec4 vCol;\nvoid main(){ vCol = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uPx / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec4 vCol;\nvoid main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float d = dot(p, p); if (d > 1.0) discard; float ring = smoothstep(0.45, 0.95, d); float a = vCol.a * (vCol.a > 1.5 ? 1.0 : 1.0) * mix(0.55, 1.0, ring) * (1.0 - smoothstep(0.9, 1.0, d)); gl_FragColor = vec4(vCol.rgb + vec3(0.25) * (1.0 - smoothstep(0.0, 0.3, length(p - vec2(-0.35, 0.35)))), a); }',
      transparent: true, depthWrite: false,
    }));
    pPts.frustumCulled = false; pPts.renderOrder = 20; scene.add(pPts);
  }
  const PCOL = { bubble: [0.75, 0.97, 1.0, 0.55], spark: [1.0, 0.9, 0.45, 0.95], dust: [0.85, 0.8, 0.65, 0.6], wood: [0.85, 0.6, 0.32, 0.95], star: [1.0, 0.95, 0.5, 1.0], red: [1.0, 0.35, 0.3, 0.95], ink: [0.1, 0.12, 0.2, 0.8] };
  /** kind: bubble (rises), spark/star/wood/red (bursts and falls), dust (puffs) */
  function burst(x, y, z, kind, n, spd = 3, size = 0.22, up = 0) {
    const c = PCOL[kind] || PCOL.bubble;
    for (let k = 0; k < n; k++) {
      const i = pHead; pHead = (pHead + 1) % NP;
      const a = Math.random() * TAU, e = (Math.random() - 0.3) * 1.6, s = spd * (0.35 + Math.random() * 0.75);
      pPos[i * 3] = x + (Math.random() - 0.5) * 0.3; pPos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.3; pPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.3;
      pVel[i * 3] = Math.cos(a) * Math.cos(e) * s; pVel[i * 3 + 1] = Math.sin(e) * s + up; pVel[i * 3 + 2] = Math.sin(a) * Math.cos(e) * s;
      pCol[i * 4] = c[0]; pCol[i * 4 + 1] = c[1]; pCol[i * 4 + 2] = c[2]; pCol[i * 4 + 3] = c[3];
      pBase[i] = size * (0.55 + Math.random() * 0.8); pSize[i] = pBase[i];
      pMax[i] = pLife[i] = kind === 'bubble' ? 1.1 + Math.random() * 1.3 : 0.45 + Math.random() * 0.5; pKind[i] = kind === 'bubble' ? 0 : kind === 'dust' ? 2 : 1;
    }
  }
  function stepParticles(dt) {
    for (let i = 0; i < NP; i++) {
      if (pLife[i] <= 0) { if (pSize[i] !== 0) { pSize[i] = 0; pCol[i * 4 + 3] = 0; } continue; }
      pLife[i] -= dt;
      const k = pKind[i], dr = Math.exp(-(k === 0 ? 2.2 : 3.2) * dt);
      pVel[i * 3] *= dr; pVel[i * 3 + 2] *= dr; pVel[i * 3 + 1] = pVel[i * 3 + 1] * dr + (k === 0 ? 5.5 : k === 2 ? 0.6 : -4.5) * dt;
      pPos[i * 3] += pVel[i * 3] * dt + (k === 0 ? Math.sin(timeU.value * 7 + i) * 0.4 * dt : 0); pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
      const f = Math.max(0, pLife[i] / pMax[i]);
      pSize[i] = pBase[i] * (k === 0 ? 0.7 + 0.5 * (1 - f) : f) * (pLife[i] <= 0 ? 0 : 1);
      if (pLife[i] <= 0) pCol[i * 4 + 3] = 0;
    }
    pGeo.attributes.position.needsUpdate = true; pGeo.attributes.aSize.needsUpdate = true; pGeo.attributes.aCol.needsUpdate = true;
  }

  // ---------------------------------------------------------- shadows and player rings on the deck
  const NSH = 40; let shMesh = null;
  function buildDecals() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(0,0,0,0.5)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const pg = new T.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
    shMesh = new T.InstancedMesh(pg, new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false, color: 0x021018 }), NSH);
    shMesh.frustumCulled = false; shMesh.renderOrder = 5; shMesh.count = 0; scene.add(shMesh);
  }

  // ---------------------------------------------------------- the fish you play
  const PCOLS = ['#ff5148', '#3fa9ff', '#ffd23f', '#6fe07b', '#c9d6dd', '#c9d6dd', '#c9d6dd', '#c9d6dd'];
  const EYE = {   // where the cartoon eyes go, in model space: [x, y, z, radius, look-forward]
    shark: [0.089, 0.194, 0.658, 0.058, 0.35], turtle: [0.118, 0.463, 0.703, 0.085, 0.3], cod: [0.118, 0.33, 0.4, 0.078, 0.3], gold: [0.06, 0.158, 0.305, 0.06, 0.3],
    octopus: [0.32, 1.1, 0.5, 0.2, 0.2], penguin: [0.07, 0.655, 0.15, 0.048, 0.5], dolphin: [0.157, 0.477, 0.912, 0.075, 0.3], clown: [0.062, 0.105, 0.105, 0.03, 0.3],
  };
  let eyeWhite = null, eyeBlack = null, eyeGeo = null, pupilGeo = null;
  async function makeActor(ch) {
    const c = CH[ch], g = await parse(c.model), root = g.scene, e = MODELS.index[c.model];
    const holder = new T.Group(), tilt = new T.Group();
    holder.add(tilt); tilt.add(root);
    root.scale.setScalar(c.scale);
    root.position.set(0, -(e.min[1] + e.max[1]) / 2 * c.scale, -(e.min[2] + e.max[2]) / 2 * c.scale);
    const mat = solid(true), meshes = [], outs = [];
    root.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
    for (const m of meshes) {
      m.material = mat; m.frustumCulled = false;
      const o = new T.SkinnedMesh(m.geometry, outlineMat(true, 0.034 / c.scale));
      o.bind(m.skeleton, m.bindMatrix); o.frustumCulled = false; m.parent.add(o); outs.push(o);
    }
    const mixer = new T.AnimationMixer(root), act = {};
    for (const clip of g.animations) { const a = mixer.clipAction(clip); a.play(); a.setEffectiveWeight(0); act[clip.name] = a; }
    let head = null, jaw = null; root.traverse(o => { if (o.isBone) { if (o.name === 'Head') head = o; if (o.name === 'Jaw') jaw = o; } });
    // googly eyes, riding on the head bone
    const eyes = []; root.updateMatrixWorld(true);
    const E = EYE[c.model];
    if (head && E) for (const sgn of [1, -1]) {
      const r = E[3], n = v3c.set(sgn, 0.22, E[4]).normalize().clone();
      const grp = new T.Group(), w = new T.Mesh(eyeGeo, eyeWhite), p = new T.Mesh(pupilGeo, eyeBlack);
      // model space -> world (bind pose) -> head bone space
      const wp = new T.Vector3(sgn * E[0], E[1], E[2]).addScaledVector(n, -r * 0.3);
      wp.applyMatrix4(meshes[0].matrixWorld); head.worldToLocal(wp);
      grp.position.copy(wp);
      const wn = n.clone().transformDirection(meshes[0].matrixWorld), hq = head.getWorldQuaternion(new T.Quaternion()).invert();
      wn.applyQuaternion(hq); grp.quaternion.setFromUnitVectors(Z, wn);
      const s = r / head.getWorldScale(new T.Vector3()).x * c.scale; // bone space is model space scaled by the root
      grp.scale.setScalar(s);
      w.scale.set(1, 1, 0.72); p.position.set(0, 0, 0.62); p.scale.set(0.5, 0.5, 0.22);
      grp.add(w); grp.add(p); head.add(grp);
      eyes.push({ grp, p, px: 0, py: 0, vx: 0, vy: 0, sgn });
    }
    return { holder, tilt, root, mat, outs, mixer, act, head, jaw, eyes, c, wSwim: 0, wFast: 0, open: 0, sq: 0, pvx: 0, pvy: 0, pvz: 0, flash: 0, szV: 1, sc: c.scale, oy: -(e.min[1] + e.max[1]) / 2, oz: -(e.min[2] + e.max[2]) / 2 };
  }
  const _jq = new T.Quaternion();
  function syncActor(a, f, dt, t) {
    const b = f.body, p = b.position, q = b.quaternion;
    a.holder.position.set(p.x, p.y, p.z); a.holder.quaternion.set(q.x, q.y, q.z, q.w);
    // growing
    a.szV += (f.sz - a.szV) * Math.min(1, dt * 3);
    const sc = a.c.scale * a.szV;
    if (Math.abs(sc - a.sc) > 1e-4) { a.sc = sc; a.root.scale.setScalar(sc); a.root.position.set(0, a.oy * sc, a.oz * sc); for (const o of a.outs) o.material.uniforms.uOut.value = 0.034 / sc; }
    const sp = speedOf(b), ko = f.ko > 0, held = !!f.heldBy;
    // which swim loop: idle, cruise or sprint
    let wS = clamp(sp / (a.c.speed * 0.5), 0, 1), wF = clamp((sp - a.c.speed * 0.95) / (a.c.speed * 0.4), 0, 1);
    if (f.atkT > 0) wF = 1; if (held && !ko) wF = 1;
    if (ko) { wS = 0.15; wF = 0; }
    const k = Math.min(1, dt * 9); a.wSwim += (wS - a.wSwim) * k; a.wFast += (wF - a.wFast) * k;
    const idle = a.act.Idle, swim = a.act.Swim, fast = a.act['Swim fast'] || swim;
    if (idle) idle.setEffectiveWeight(Math.max(0.001, (1 - a.wSwim) * (1 - a.wFast)));
    if (swim && swim !== fast) swim.setEffectiveWeight(a.wSwim * (1 - a.wFast)); if (fast) fast.setEffectiveWeight(fast === swim ? Math.max(a.wSwim, a.wFast) : a.wFast);
    a.mixer.update(dt * (ko ? 0.25 : held ? 2.2 : 1 + a.wFast * 0.4));
    // jaws: open to ram, to hold, to eat
    const wantOpen = f.atkT > 0 ? 1 : f.grab ? 0.55 : f.inp.grab ? 0.85 : f.eatT > 0 ? 0.9 : ko ? 0.5 : 0;
    a.open += (wantOpen - a.open) * Math.min(1, dt * 16);
    if (a.jaw && a.open > 0.01) { _jq.setFromAxisAngle(X, a.open * 0.75); a.jaw.quaternion.multiply(_jq); }
    // squash and stretch
    const wantSq = f.atkT > 0 ? 0.16 : f.hurtT > 0 ? -0.2 : 0;
    a.sq += (wantSq - a.sq) * Math.min(1, dt * 18);
    a.tilt.scale.set(1 - a.sq * 0.5, 1 - a.sq * 0.5, 1 + a.sq);
    a.flash = Math.max(0, (f.hurtT > 0 ? Math.max(a.flash, f.hurtT / 0.3) : a.flash) - dt * 5);
    a.mat.userData.flash.value = Math.min(0.75, a.flash);
    // eyes: the pupils lag behind every shove
    const ax = (b.velocity.x - a.pvx) / Math.max(dt, 1e-3), ay = (b.velocity.y - a.pvy) / Math.max(dt, 1e-3), az = (b.velocity.z - a.pvz) / Math.max(dt, 1e-3);
    a.pvx = b.velocity.x; a.pvy = b.velocity.y; a.pvz = b.velocity.z;
    for (const e of a.eyes) {
      if (ko) { const tx = Math.cos(t * 7 * e.sgn + e.sgn) * 0.42, ty = Math.sin(t * 7 * e.sgn + e.sgn) * 0.42; e.px += (tx - e.px) * Math.min(1, dt * 14); e.py += (ty - e.py) * Math.min(1, dt * 14); }
      else {
        e.grp.getWorldQuaternion(q4b).invert(); v3.set(-ax, -ay - 6, -az).applyQuaternion(q4b);
        const tx = f.atkT > 0 ? -e.sgn * 0.3 : held ? 0 : 0.12 * -e.sgn, ty = held ? 0.1 : 0;
        e.vx += ((tx - e.px) * 120 - e.vx * 9 + clamp(v3.x, -80, 80) * 0.06) * dt; e.vy += ((ty - e.py) * 120 - e.vy * 9 + clamp(v3.y, -80, 80) * 0.06) * dt;
        e.px += e.vx * dt; e.py += e.vy * dt;
        const l = Math.hypot(e.px, e.py); if (l > 0.5) { e.px *= 0.5 / l; e.py *= 0.5 / l; e.vx *= 0.3; e.vy *= 0.3; }
      }
      e.p.position.x = e.px; e.p.position.y = e.py; e.p.position.z = 0.72 * Math.sqrt(Math.max(0.2, 1 - (e.px * e.px + e.py * e.py) * 1.6));
      const ps = held && !ko ? 0.34 : f.atkT > 0 ? 0.42 : 0.5; e.p.scale.set(ps, ps, 0.22);
    }
  }

  // ---------------------------------------------------------- the reef
  let worldGrp = null, WR = null, actors = [], propMeshes = [];
  function buildTerrain() {
    const N = HQ ? 124 : 92, half = WORLD.R + 18, g = new T.PlaneGeometry(half * 2, half * 2, N, N); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, C = new Float32Array(p.count * 3);
    const sand0 = col('#d8c594'), sand1 = col('#b9a676'), rock0 = col('#5f8288'), rock1 = col('#36545e'), c = new T.Color(), r = new T.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = bedY(x, z); p.setY(i, y);
      const slope = Math.hypot(bedY(x + 1, z) - y, bedY(x, z + 1) - y);
      c.copy(sand0).lerp(sand1, vnoise(x / 9, z / 9, 5)); r.copy(rock0).lerp(rock1, vnoise(x / 7, z / 7, 6));
      c.lerp(r, clamp((slope - 0.35) * 2.2 + clamp((y - 6) / 10, 0, 1), 0, 1));
      C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new T.BufferAttribute(C, 3)); g.computeVertexNormals();
    const m = new T.Mesh(g, matSolid); m.userData.own = true; m.frustumCulled = false;
    return m;
  }
  function beam(colr, rad, h) {      // a soft shaft of light that marks treasure
    const cv = document.createElement('canvas'); cv.width = 4; cv.height = 64; const g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.75, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0.6)'); g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
    const geo = new T.CylinderGeometry(rad * 0.55, rad, h, 14, 1, true); geo.translate(0, h / 2, 0);
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv), color: colr, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, opacity: 0.55 }));
    m.renderOrder = 15; m.userData.own = true; return m;
  }
  const sharedGeo = g => g === eyeGeo || g === pupilGeo;
  function freeTree(root) { root.traverse(o => { if (o.isMesh && o.geometry && !sharedGeo(o.geometry)) o.geometry.dispose(); if (o.isSkinnedMesh && o.skeleton && o.skeleton.boneTexture) o.skeleton.boneTexture.dispose(); }); }
  function clearWorld() {
    if (worldGrp) { scene.remove(worldGrp); worldGrp.traverse(o => { if ((o.isMesh || o.isInstancedMesh) && o.geometry && o.userData.own) { o.geometry.dispose(); if (o.material.map) o.material.map.dispose(); } }); }
    if (WR && WR.clam) freeTree(WR.clam.root);
    for (const a of actors) { scene.remove(a.holder); freeTree(a.root); }
    actors = []; propMeshes = []; worldGrp = null; WR = null;
  }
  let preyMat = null;
  async function buildWorld(G) {
    clearWorld();
    const R = G.reef, grp = new T.Group(); worldGrp = grp; scene.add(grp);
    const rt = { G, haz: null, schools: [], gems: null, clam: null, beams: [], bankBeam: null, ventAcc: R.vents.map(() => 0) }; WR = rt;
    grp.add(buildTerrain());
    const SOFT = ['staghorn', 'table', 'brain', 'pillar', 'lettuce', 'softtree', 'tube', 'sponge', 'fan', 'whip', 'mushroom', 'star'];
    // phones get a thinner garden: every other tuft of grass, two corals in three
    const list = HQ ? R.decor : R.decor.filter((d, i) => !((d[0] === 'grass' || d[0] === 'frond') && i % 2) && !(SOFT.includes(d[0]) && i % 3 === 0));
    const dm = new T.Mesh(merged(list), matDecor); dm.userData.own = true; dm.frustumCulled = false; grp.add(dm);
    // ---- the clam bank
    { const g = await parse('clam'); if (worldGrp !== grp) return;
      const root = g.scene, B = R.bank; root.scale.setScalar(4.6); root.position.set(B.x, B.by + 2.3, B.z); root.rotation.y = 0.4;
      const mat = solid(true); root.traverse(o => { if (o.isSkinnedMesh) { o.material = mat; o.frustumCulled = false; } });
      const mixer = new T.AnimationMixer(root), act = {}; for (const clip of g.animations) { act[clip.name] = mixer.clipAction(clip); }
      if (act.Idle) act.Idle.play(); if (act.React) { act.React.setLoop(T.LoopOnce, 1); act.React.clampWhenFinished = false; }
      grp.add(root); rt.clam = { root, mixer, act, snap: 0 };
      rt.bankBeam = beam(col('#7fe3df'), 3.4, 20); rt.bankBeam.position.set(B.x, B.by + 3, B.z); grp.add(rt.bankBeam);
    }
    // ---- the anchor on its chain
    { const pd = R.pend, piv = new T.Group(); piv.position.set(pd.px, pd.py, pd.pz);
      const arm = new T.Group(); piv.add(arm);
      const AS = 1.5, top = pd.len + 1.1 - 2.3 * AS, cl = [], n = Math.ceil(top / 4);
      for (let i = 0; i < n; i++) cl.push(['chain', -(i * 4 + 2), -0.19, -0.1, 0, 1]);
      const ch = new T.Mesh(merged(cl), matSolid); ch.userData.own = true; ch.rotation.set(0, 0, Math.PI / 2); ch.scale.set(top / (n * 4), 1.6, 1.6); arm.add(ch);
      const an = new T.Mesh(geomOf(baked.anchor), matSolid), ao = new T.Mesh(geomOf(baked.anchor), outlineMat(false, 0.03));
      an.add(ao); an.scale.setScalar(AS); an.position.set(0, -pd.len - 1.1, 0); arm.add(an);
      grp.add(piv); rt.haz = { arm };
    }
    // ---- schools of little fish: one instanced mesh per kind, wiggled in the shader
    if (!preyMat) preyMat = seaify(new T.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 0, specular: 0x000000 }), 'p', 'attribute float aPh; uniform float uTime;',
      'transformed.x += sin(uTime * 11.0 + aPh + position.z * 12.0) * 0.035 * (0.6 - position.z * 2.2);\n');
    for (let tier = 0; tier < 3; tier++) {
      const items = G.prey.filter(q => q.tier === tier), b = baked['prey' + tier], geo = geomOf(b).clone();
      geo.translate(-b.cen.x, -b.cen.y, -b.cen.z);
      const ph = new Float32Array(items.length); for (let i = 0; i < ph.length; i++) ph[i] = items[i].ph;
      geo.setAttribute('aPh', new T.InstancedBufferAttribute(ph, 1));
      const im = new T.InstancedMesh(geo, preyMat, items.length); im.userData.own = true; im.frustumCulled = false; grp.add(im);
      rt.schools.push({ im, items, s: PREY[tier].s });
    }
    // ---- loose gems
    { const b = baked.gem, geo = geomOf(b).clone(); geo.translate(-b.cen.x, -b.cen.y, -b.cen.z);
      rt.gems = new T.InstancedMesh(geo, seaify(new T.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 90, specular: 0xffffff, emissive: 0x332200 }), 'g'), 80);
      rt.gems.userData.own = true; rt.gems.frustumCulled = false; rt.gems.count = 0; grp.add(rt.gems); }
    // ---- things to bite, drag and throw (props added later, like the crown, get their mesh in sync)
    for (const p of G.props) addPropMesh(p);
    // ---- the players
    actors = await Promise.all(G.fish.map(f => makeActor(f.ch)));
    if (worldGrp !== grp) return;
    for (const a of actors) scene.add(a.holder);
    cam.snap = true;
  }
  function addPropMesh(p) {
    const b = baked[p.d.model], m = new T.Mesh(geomOf(b), matSolid), o = new T.Mesh(geomOf(b), outlineMat(false, 0.035 / p.d.s));
    const holder = new T.Group(); m.add(o); m.scale.setScalar(p.d.s); m.position.set(-b.cen.x * p.d.s, -b.cen.y * p.d.s, -b.cen.z * p.d.s); holder.add(m);
    worldGrp.add(holder);
    const pm = { p, holder, vis: true, beam: null };
    if (p.d.worth) { pm.beam = beam(col(p.type === 'crown' ? '#ffe27a' : '#ffb347'), p.type === 'crown' ? 1.6 : 1.1, p.type === 'crown' ? 30 : 16); worldGrp.add(pm.beam); }
    propMeshes.push(pm);
  }

  // ---------------------------------------------------------- camera: over the shoulder of your fish, or circling the reef in the menus
  const cam = { x: 0, y: 14, z: 30, lx: 0, ly: 8, lz: 0, yaw: 0, pit: 0, oy: 0, op: 0, shake: 0, snap: true, who: -1, orbit: 0 };
  const FOV = 58;
  function placeCamera(G, dt, look) {
    const f = G && cam.who >= 0 ? G.fish[cam.who] : null;
    if (f) {
      const p = f.body.position, sz = f.sz, free = f.ko <= 0 && !f.heldBy && f.thrownT <= 0;
      // behind the way the fish means to go; when it is tumbling, behind the way it is drifting
      let wy = f.yaw, wp = f.pitch;
      if (!free) { const v = f.body.velocity, sp = Math.hypot(v.x, v.z); if (sp > 2.5) { wy = Math.atan2(v.x, v.z); wp = 0; } else { wy = cam.yaw; wp = 0; } }
      const k1 = cam.snap ? 1 : 1 - Math.exp(-dt * (free ? 4.2 : 1.6));
      cam.yaw += angDiff(wy, cam.yaw) * k1; cam.pit += (wp * 0.6 - cam.pit) * (cam.snap ? 1 : 1 - Math.exp(-dt * 3.2));
      const lx = look ? look.lx : 0, ly = look ? look.ly : 0;
      cam.oy += ((look && look.selfie ? Math.PI : -lx * 2.0) - cam.oy) * (1 - Math.exp(-dt * 6)); cam.op += (ly * 0.7 - cam.op) * (1 - Math.exp(-dt * 6));
      const yaw = cam.yaw + cam.oy, pit = clamp(cam.pit + cam.op, -1.2, 1.2), cp = Math.cos(pit);
      const len = (f.c.spheres[0][1] - f.c.spheres[f.c.spheres.length > 2 ? 2 : 1][1] + 0.8) * sz;
      const back = 2.3 + 1.75 * len + (f.grab ? 1.3 : 0), lift = 0.5 + 0.45 * len;
      let tx = p.x - Math.sin(yaw) * cp * back, ty = p.y - Math.sin(pit) * back + lift, tz = p.z - Math.cos(yaw) * cp * back;
      for (const so of G.reef.solids) { const dx = tx - so.x, dy = ty - so.y, dz = tz - so.z, rr = so.r + 0.7, d2 = dx * dx + dy * dy + dz * dz; if (d2 < rr * rr) { const d = Math.sqrt(d2) || 1, k = rr / d; tx = so.x + dx * k; ty = so.y + dy * k; tz = so.z + dz * k; } }
      ty = clamp(ty, bedY(tx, tz) + 0.9, WORLD.SEA - 0.6);
      const k = cam.snap ? 1 : 1 - Math.exp(-dt * 9);
      cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.z += (tz - cam.z) * k;
      const ahead = (1 - Math.min(1, Math.abs(cam.oy) / 1.1)) * (1.6 * sz + 1.4), fx = Math.sin(wy) * Math.cos(wp), fy = Math.sin(wp), fz = Math.cos(wy) * Math.cos(wp);
      cam.lx += (p.x + fx * ahead - cam.lx) * k; cam.ly += (p.y + fy * ahead + 0.4 * sz - cam.ly) * k; cam.lz += (p.z + fz * ahead - cam.lz) * k;
    } else {
      // menus: a slow circle round the clam bank
      cam.orbit += dt * 0.07;
      const a = cam.orbit, d = 27, tx = Math.cos(a) * d, tz = Math.sin(a) * d, ty = 11 + Math.sin(a * 1.7) * 2.5, k = cam.snap ? 1 : 1 - Math.exp(-dt * 2);
      cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.z += (tz - cam.z) * k;
      cam.lx += (0 - cam.lx) * k; cam.ly += (7 - cam.ly) * k; cam.lz += (0 - cam.lz) * k;
      cam.yaw = Math.atan2(-cam.x, -cam.z); cam.pit = 0; cam.oy = cam.op = 0;
    }
    cam.snap = false;
    cam.shake = Math.max(0, cam.shake - dt * 2.4);
    const sh = reduceMotion ? 0 : cam.shake * cam.shake * 0.45;
    camera.position.set(cam.x + (Math.random() - 0.5) * sh, cam.y + (Math.random() - 0.5) * sh, cam.z + (Math.random() - 0.5) * sh);
    camera.lookAt(cam.lx, cam.ly, cam.lz);
  }

  // ---------------------------------------------------------- per frame: copy the game into the scene
  const WATER = [[0.0, '#52c9d2', '#1c8ba0'], [0.5, '#2a9db0', '#0f5f78'], [1.0, '#17788f', '#0a4257']].map(w => [w[0], col(w[1]), col(w[2])]);
  function sync(G, dt) {
    const t = G.t, R = G.reef, rt = WR;
    if (!rt || rt.G !== G || actors.length !== G.fish.length) return;
    for (let i = 0; i < G.fish.length; i++) syncActor(actors[i], G.fish[i], dt, t);
    if (propMeshes.length < G.props.length) for (let i = propMeshes.length; i < G.props.length; i++) addPropMesh(G.props[i]);
    for (const pm of propMeshes) {
      const p = pm.p;
      if (!p.live) { if (pm.vis) { pm.holder.visible = false; pm.vis = false; if (pm.beam) pm.beam.visible = false; } continue; }
      if (!pm.vis) { pm.holder.visible = true; pm.vis = true; }
      pm.holder.position.copy(p.body.position); pm.holder.quaternion.copy(p.body.quaternion);
      pm.holder.scale.setScalar(p.fuse > 0 && Math.sin(t * 40) > 0 ? 1.14 : 1);
      if (pm.beam) { pm.beam.visible = !p.heldBy; pm.beam.position.copy(p.body.position); const cd = camera.position.distanceTo(p.body.position); pm.beam.material.opacity = (0.4 + 0.2 * Math.sin(t * 3 + p.body.position.x)) * clamp((cd - 5) / 14, 0.12, 1); }
    }
    // schools
    for (const sc of rt.schools) {
      for (let i = 0; i < sc.items.length; i++) {
        const q = sc.items[i]; e3.set(0, q.yaw, 0); q4.setFromEuler(e3);
        const s = q.live ? sc.s : 0; v3.set(q.x, q.y, q.z); v3b.set(s, s, s); m4.compose(v3, q4, v3b); sc.im.setMatrixAt(i, m4);
      }
      sc.im.instanceMatrix.needsUpdate = true;
    }
    // gems
    let ng = 0;
    for (const g of G.pearls) { if (g.life <= 0 || ng >= 80) continue; e3.set(t * 2 + ng, t * 3 + ng, 0); q4.setFromEuler(e3); const s = 4.2 * Math.min(1, g.life); v3.set(g.x, g.y, g.z); v3b.set(s, s, s); m4.compose(v3, q4, v3b); rt.gems.setMatrixAt(ng++, m4); }
    rt.gems.count = ng; rt.gems.instanceMatrix.needsUpdate = true;
    // clam
    if (rt.clam) {
      const c = rt.clam, B = R.bank;
      if (B.snapT > 1.2 && c.snap <= 0 && c.act.React) { c.act.React.reset().setEffectiveWeight(1).play(); c.snap = 1.3; }
      c.snap = Math.max(0, c.snap - dt); c.mixer.update(dt * (c.snap > 0 ? 2.4 : 1));
      const k = 1 + (c.snap > 0 ? Math.sin((1.3 - c.snap) * 14) * 0.08 * c.snap : 0); c.root.scale.set(4.6 * k, 4.6 / k, 4.6 * k);
      if (rt.bankBeam) rt.bankBeam.material.opacity = 0.35 + 0.15 * Math.sin(t * 2.2);
    }
    // anchor: point the arm's -y at the bob
    { const pd = G.pend; v3.set(pd.x - pd.d.px, pd.y - pd.d.py, pd.z - pd.d.pz).normalize(); v3b.set(0, -1, 0); rt.haz.arm.quaternion.setFromUnitVectors(v3b, v3); }
    R.vents.forEach((vt, i) => {
      rt.ventAcc[i] += dt * (vt.st === 2 ? 80 : vt.st === 1 ? 16 : 1.5);
      while (rt.ventAcc[i] >= 1) { rt.ventAcc[i] -= 1; burst(vt.x, vt.y + 2, vt.z, 'bubble', 1, vt.st === 2 ? 2.4 : 0.5, vt.st === 2 ? 0.4 : 0.18, vt.st === 2 ? 11 : 1.5); }
    });
    // shadows on the sand under anything close to it
    let ns = 0;
    const put = (x, z, y, s) => { if (ns >= NSH) return; const gy = bedY(x, z), h = y - gy; if (h > 7 || h < -0.5) return; v3.set(x, gy + 0.06, z); q4.set(0, 0, 0, 1); const k = s * clamp(1.2 - h * 0.1, 0.4, 1.2); v3b.set(k, 1, k); m4.compose(v3, q4, v3b); shMesh.setMatrixAt(ns++, m4); };
    for (const f of G.fish) put(f.body.position.x, f.body.position.z, f.body.position.y, 2.4 * f.sz);
    for (const p of G.props) if (p.live) put(p.body.position.x, p.body.position.z, p.body.position.y, p.d.r * 2.6);
    shMesh.count = ns; shMesh.instanceMatrix.needsUpdate = true;
  }

  function project(x, y, z) {
    v3.set(x, y, z).project(camera);
    return { x: (v3.x * 0.5 + 0.5) * cssW, y: (-v3.y * 0.5 + 0.5) * cssH, on: v3.z < 1 && v3.z > -1, back: v3.z > 1 };
  }
  /** where something is relative to the camera: screen position, or the direction to point when it is off screen */
  function locate(x, y, z, out) {
    v3.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    const behind = v3.z > 0, d = v3.length();
    v3c.set(x, y, z).project(camera);
    out.sx = (v3c.x * 0.5 + 0.5) * cssW; out.sy = (-v3c.y * 0.5 + 0.5) * cssH; out.d = d;
    out.on = !behind && Math.abs(v3c.x) < 0.94 && Math.abs(v3c.y) < 0.9;
    out.ang = Math.atan2(-v3.y, v3.x);          // direction on screen, y down
    return out;
  }
  async function portraits(list, size) {
    const rtg = new T.WebGLRenderTarget(size, size); rtg.texture.encoding = T.sRGBEncoding;
    const sc = new T.Scene(), c2 = new T.PerspectiveCamera(26, 1, 0.1, 60), buf = new Uint8Array(size * size * 4), out = [];
    sc.add(new T.HemisphereLight(col('#ffffff'), col('#4a7a86'), 1.05)); const sun = new T.DirectionalLight(0xffffff, 0.8); sun.position.set(-3, 6, 5); sc.add(sun);
    const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d');
    const fogK = U.uFogK.value; U.uFogK.value = 0;
    for (const ch of list) {
      const a = await makeActor(ch), e = MODELS.index[a.c.model], len = Math.max(e.max[2] - e.min[2], (e.max[0] - e.min[0]) * 0.9, (e.max[1] - e.min[1]) * 1.3) * a.c.scale;
      if (a.act.Swim) { a.act.Swim.setEffectiveWeight(1); a.mixer.setTime(0.3); }
      a.holder.rotation.y = -0.75; sc.add(a.holder); a.holder.position.y = 30;
      c2.position.set(0, 30 + len * 0.22, len * 2.35); c2.lookAt(0, 30, 0);
      renderer.setRenderTarget(rtg); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, c2);
      renderer.readRenderTargetPixels(rtg, 0, 0, size, size, buf);
      const img = g.createImageData(size, size);
      for (let y = 0; y < size; y++) img.data.set(buf.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
      g.putImageData(img, 0, 0); out.push(cv.toDataURL('image/png'));
      sc.remove(a.holder);
    }
    U.uFogK.value = fogK;
    renderer.setRenderTarget(null); rtg.dispose();
    return out;
  }
  function init(canvas) {
    if (!T || !loader) return false;
    try { renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' }); } catch { return false; }
    renderer.outputEncoding = T.sRGBEncoding;
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(FOV, 1, 0.3, 320);
    scene.add(new T.HemisphereLight(col('#d9fbff'), col('#2a6a70'), 0.82));
    const sun = new T.DirectionalLight(col('#fff6dc'), 0.7); sun.position.set(-6, 18, 9); scene.add(sun);
    const fill = new T.DirectionalLight(col('#59c7e0'), 0.22); fill.position.set(8, 3, -10); scene.add(fill);
    matSolid = solid(false);
    matDecor = seaify(new T.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 0, specular: 0x000000 }), 'd', null, null, 2.4);
    eyeGeo = new T.SphereGeometry(1, 14, 10); pupilGeo = new T.SphereGeometry(1, 10, 8);
    eyeWhite = seaify(new T.MeshPhongMaterial({ color: 0xffffff, shininess: 60, specular: 0x666666 }), 'e'); eyeBlack = new T.MeshBasicMaterial({ color: 0x06080c });
    buildWater(); buildParticles(); buildDecals();
    ok = true; resize();
    return true;
  }
  function resize() {
    if (!ok) return;
    cssW = Math.max(1, window.innerWidth); cssH = Math.max(1, window.innerHeight);
    pr = Math.min(window.devicePixelRatio || 1, HQ ? 2 : 1.6) * (slow >= 2 ? 0.66 : slow === 1 ? 0.82 : 1);
    renderer.setPixelRatio(pr); renderer.setSize(cssW, cssH, false);
    // keep the sideways view wide on tall phones
    const asp = cssW / cssH; camera.aspect = asp; camera.fov = asp < 1 ? Math.min(84, 2 * Math.atan(Math.tan(FOV * Math.PI / 360) / Math.max(asp, 0.5) * 0.74) * 180 / Math.PI) : FOV; camera.updateProjectionMatrix();
    const px = cssH * pr / (2 * Math.tan(camera.fov * Math.PI / 360));
    snow.material.uniforms.uPx.value = px; pPts.material.uniforms.uPx.value = px;
  }
  let lagT = 0;
  function frame(G, dt, real, look) {
    if (!ok) return;
    timeU.value += dt;
    if (G) sync(G, dt);
    stepParticles(dt);
    placeCamera(G, real, look);
    camera.updateMatrixWorld();
    // the water's colours follow how deep the camera is
    const dep = clamp((WORLD.SEA - camera.position.y) / WORLD.SEA, 0, 1), i = dep < 0.5 ? 0 : 1, k = (dep - WATER[i][0]) / 0.5;
    backdrop.material.uniforms.uTop.value.copy(WATER[i][1]).lerp(WATER[i + 1][1], k); U.uFogC.value.copy(WATER[i][2]).lerp(WATER[i + 1][2], k);
    backdrop.material.uniforms.uCamW.value.copy(camera.matrixWorld); backdrop.material.uniforms.uCamP.value.copy(camera.position);
    const tv = Math.tan(camera.fov * Math.PI / 360); backdrop.material.uniforms.uTan.value.set(tv * camera.aspect, tv);
    snow.material.uniforms.uC.value.copy(camera.position).addScaledVector(camera.getWorldDirection(v3), 18);
    if (!window.__fbNoDraw) renderer.render(scene, camera);          // tests can skip the drawing itself
    // slow machine? step the resolution down once or twice
    frames++; if (frames > 120 && real > 0.034) { lagT += real; if (lagT > 2.5 && slow < 2) { slow++; lagT = 0; resize(); } } else if (real < 0.02) lagT = Math.max(0, lagT - real * 0.5);
  }
  return {
    init, load, resize, frame, burst, project, locate, buildWorld, clearWorld, portraits, cam, PCOLS,
    info() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, pr }; },
    shake(v) { cam.shake = Math.min(1.4, Math.max(cam.shake, v)); },
    get ok() { return ok; }, get ready() { return ready; }, set ready(v) { ready = v; },
    get w() { return cssW; }, get h() { return cssH; },
  };
})();
