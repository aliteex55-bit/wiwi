
// ============================================================ the 3D sea: renderer, shared shaders, water, sand, kelp
// x and z span the basin, y runs from the sand (0) up to the surface (SEA).
const cam = { x: 0, y: 330, z: 900, lx: 0, ly: 300, lz: 0, yaw: Math.PI, pit: 0, oy: 0, op: 0, oyT: 0, opT: 0, shake: 0, snap: true };
const R = (() => {
  const T = window.THREE;
  const HQ = !coarse, HERO_VIS = 1.15, FOVH = 58;
  const CAP = [420, 380, 170, 120, 70, 70];
  let renderer = null, scene = null, camera = null, ok = false, ready = false, cssW = 1, cssH = 1, pr = 1, slow = 0, frames = 0, lagged = 0;
  const timeU = { value: 0 }, causT = { value: null }, causP = { value: T ? new T.Vector3(0, 0, 0.55) : null };
  const v3 = T ? new T.Vector3() : null, v3b = T ? new T.Vector3() : null, v3c = T ? new T.Vector3() : null;
  const col = h => new T.Color(h).convertSRGBToLinear();
  const rimCol = T ? col('#3fa7b5').multiplyScalar(0.3) : null, rimSoft = T ? col('#3fa7b5').multiplyScalar(0.1) : null;
  const loadImg = url => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('could not load ' + url)); i.src = url; });
  function texFrom(img, rx, ry) {
    const x = new T.Texture(img);
    x.encoding = T.sRGBEncoding; x.anisotropy = 4; x.needsUpdate = true;
    if (rx) { x.wrapS = T.RepeatWrapping; x.wrapT = ry ? T.RepeatWrapping : T.ClampToEdgeWrapping; x.repeat.set(rx, ry || 1); }
    return x;
  }
  function canvasOf(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
  function canvasTex(w, h, draw, rep) {
    const x = new T.CanvasTexture(canvasOf(w, h, draw));
    x.encoding = T.sRGBEncoding;
    if (rep) x.wrapS = x.wrapT = T.RepeatWrapping;
    return x;
  }
  /** brightness of an image as numbers, for embossing */
  function lumOf(img, w, h) {
    const d = canvasOf(w, h, g => g.drawImage(img, 0, 0, w, h)).getContext('2d').getImageData(0, 0, w, h).data, out = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) out[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
    return out;
  }
  /** a tangent-space normal map from a height field; sx, sy turn a one-pixel height step into a slope */
  function normalTex(hf, w, h, sx, sy, wrap) {
    const c = canvasOf(w, h, g => {
      const img = g.createImageData(w, h), d = img.data;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const xa = x > 0 ? x - 1 : wrap ? w - 1 : x, xb = x < w - 1 ? x + 1 : wrap ? 0 : x, ya = y > 0 ? y - 1 : wrap ? h - 1 : y, yb = y < h - 1 ? y + 1 : wrap ? 0 : y;
        const nx = (hf[y * w + xa] - hf[y * w + xb]) * sx, ny = (hf[yb * w + x] - hf[ya * w + x]) * sy, l = 127.5 / Math.hypot(nx, ny, 1), i = (y * w + x) * 4;
        d[i] = 127.5 + nx * l; d[i + 1] = 127.5 + ny * l; d[i + 2] = 127.5 + l; d[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    });
    const x = new T.CanvasTexture(c);
    if (wrap) x.wrapS = x.wrapT = T.RepeatWrapping;
    return x;
  }
  function vnoise(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const h = (a, b) => hash2(a + s * 131, b) / 4294967296;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
  }
  /** the sand: gentle dunes inside the basin, rising to rocky slopes all round it */
  function bedY(x, z) {
    const d = Math.hypot(x, z);
    let y = (vnoise(x / 380, z / 380, 1) - 0.5) * 70 + (vnoise(x / 120, z / 120, 2) - 0.5) * 22;
    let rim = clamp((d - (RAD - 110)) / 640, 0, 1); rim = rim * rim * (3 - 2 * rim);
    return y + rim * 660 + rim * (vnoise(x / 260, z / 260, 3) - 0.5) * 300;
  }
  function M(tx, ty, tz, rx = 0, ry = 0, rz = 0) { return new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz)).setPosition(tx, ty, tz); }

  // ---------------------------------------------------------- one shader recipe for everything that swims
  // A wave runs down the body and grows toward the tail; soft fins flutter; light from the surface dances
  // on every back; and a cool rim picks each animal out of the haze.
  function fishify(mat, o = {}) {
    const u = { uPh: { value: 0 }, uBend: { value: new T.Vector4(...(o.bend || [0, 1, 0, 0])) }, uOut: { value: o.out || 0 }, uCaus: causT, uCausP: causP, uRim: { value: o.rim || rimCol } };
    mat.userData.u = u;
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uPh; uniform vec4 uBend; uniform float uOut; varying vec3 vWp;\n' + (o.inst ? 'attribute float aPh;\n' : '') + (o.flutter ? 'attribute float aFl;\n' : ''))
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' +
          'float bph = ' + (o.inst ? 'aPh' : 'uPh') + ';\n' +
          'float bf = clamp((uBend.x - position.x) / uBend.y, 0.0, 1.0);\n' +
          'transformed.z += sin(bph - bf * uBend.w) * uBend.z * bf * bf;\n' +
          (o.flutter ? 'transformed += normal * (sin(bph * 1.7 + position.x * 2.1 + position.y * 1.3) * aFl);\n' : '') +
          (o.out ? 'transformed += normal * uOut;\n' : '') +
          '#ifdef USE_INSTANCING\n vWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\n vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif\n');
      if (o.light !== false) sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uCaus; uniform vec3 uCausP; uniform vec3 uRim; varying vec3 vWp;')
        .replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );',
          '{ float rimF = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);\n' +
          'vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); float upF = saturate(dot(normal, upV) * 0.75 + 0.25);\n' +
          'float ca = texture2D(uCaus, vWp.xz * 0.0042 + uCausP.xy).r * texture2D(uCaus, vWp.xz * 0.0029 - uCausP.yx).r;\n' +
          'ca = pow(saturate((ca - 0.36) * 1.9), 1.5);\n' +
          'outgoingLight += uRim * rimF + diffuseColor.rgb * (ca * upF * uCausP.z * smoothstep(-200.0, 900.0, vWp.y)); }\n' +
          'gl_FragColor = vec4( outgoingLight, diffuseColor.a );');
    };
    mat.customProgramCacheKey = () => 'fish' + (o.inst ? 'i' : 'u') + (o.out ? 'o' : '') + (o.flutter ? 'f' : '') + (o.light !== false ? 'l' : '');
    return mat;
  }

  // ---------------------------------------------------------- the water itself
  let backdrop, snow, lights = {};
  const WATER = [   // how deep the camera is, 0 (surface) to 1 (sand) -> [looking up, looking far ahead]
    [0.0, '#5ccfd6', '#1c8ba0'], [0.5, '#2495a8', '#0c546d'], [1.0, '#116a82', '#063445'],
  ];
  function buildWater() {
    // light dancing on the sand, on the surface and on every back: worley cells whose edges glow
    causT.value = canvasTex(256, 256, (g, w, h) => {
      const N = 6, pts = [], rr = mulberry32(77);
      for (let i = 0; i < N * N; i++) pts.push([((i % N) + rr()) / N, (Math.floor(i / N) + rr()) / N]);
      const img = g.createImageData(w, h), d = img.data;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const px = x / w, py = y / h, cx = Math.floor(px * N), cy = Math.floor(py * N);
        let f1 = 9, f2 = 9;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const ix = (cx + ox + N) % N, iy = (cy + oy + N) % N, p = pts[iy * N + ix];
          let dx = Math.abs(p[0] - px), dy = Math.abs(p[1] - py);
          if (dx > 0.5) dx = 1 - dx; if (dy > 0.5) dy = 1 - dy;
          const dd = Math.hypot(dx, dy) * N;
          if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd;
        }
        const e = 1 - clamp((f2 - f1) / 0.34, 0, 1), v = 150 + 105 * e * e, i = (y * w + x) * 4;
        d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    }, true);

    // everything far away, drawn per pixel from the view ray: deep-water colour, shafts of light that stay put
    // as you turn, and the surface seen from below. No edges, and the haze on distant things always matches it.
    backdrop = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      uniforms: { uTop: { value: new T.Color() }, uFog: { value: new T.Color() }, uTime: timeU, uRay: { value: 1 }, uCamW: { value: new T.Matrix4() },
        uCamP: { value: new T.Vector3() }, uTan: { value: new T.Vector2(1, 1) }, uCaus: causT, uSea: { value: SEA } },
      vertexShader: 'varying vec2 vN; void main(){ vN = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: [
        'uniform vec3 uTop; uniform vec3 uFog; uniform float uTime; uniform float uRay; uniform mat4 uCamW; uniform vec3 uCamP; uniform vec2 uTan; uniform sampler2D uCaus; uniform float uSea; varying vec2 vN;',
        'void main(){',
        '  vec3 d = normalize((uCamW * vec4(normalize(vec3(vN.x * uTan.x, vN.y * uTan.y, -1.0)), 0.0)).xyz);',
        '  vec3 c = mix(uFog, uTop, smoothstep(0.02, 0.6, d.y));',
        '  float az = atan(d.z, d.x);',
        '  float r = (0.5 + 0.5 * sin(az * 7.0 + d.y * 1.9 + uTime * 0.21)) * (0.5 + 0.5 * sin(az * 17.0 - uTime * 0.16 + d.y * 4.0 + 1.7));',
        '  r = pow(r, 2.6) + 0.35 * pow(0.5 + 0.5 * sin(az * 36.0 + uTime * 0.3), 6.0);',
        '  c += vec3(0.26, 0.56, 0.52) * r * uRay * smoothstep(-0.04, 0.6, d.y) * (1.0 - smoothstep(0.75, 1.0, d.y));',
        '  if (d.y > 0.004) {',
        '    float t = (uSea - uCamP.y) / d.y;',
        '    vec2 p = uCamP.xz + d.xz * t;',
        '    float k = texture2D(uCaus, p / 900.0 + vec2(uTime * 0.012, uTime * 0.008)).r * texture2D(uCaus, p / 517.0 - vec2(uTime * 0.01, 0.0)).r;',
        '    float sh = pow(clamp((k - 0.36) * 1.9, 0.0, 1.0), 1.5);',
        '    c = mix(c, vec3(0.55, 0.95, 0.9), exp(-t * 0.0008) * (0.22 + 0.78 * sh));',
        '  }',
        '  gl_FragColor = vec4(c, 1.0);',
        '  #include <encodings_fragment>',
        '}'].join('\n'),
      depthTest: false, depthWrite: false,
    }));
    backdrop.frustumCulled = false; backdrop.renderOrder = -1000;
    scene.add(backdrop);

    // the basin
    const SG = HQ ? 150 : 110, size = 6800;
    const g = new T.PlaneGeometry(size, size, SG, SG); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, C = new Float32Array(p.count * 3), uv = g.attributes.uv;
    const sand0 = col('#62bdb2'), sand1 = col('#2f8088'), rock0 = col('#40707c'), rock1 = col('#223f4b'), tc = new T.Color(), tr = new T.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = bedY(x, z);
      p.setY(i, y);
      const k = clamp(y / 330, 0, 1);
      tc.copy(sand0).lerp(sand1, vnoise(x / 240, z / 240, 5));
      tr.copy(rock0).lerp(rock1, vnoise(x / 150, z / 150, 6));
      tc.lerp(tr, k * k * (3 - 2 * k));
      C[i * 3] = tc.r; C[i * 3 + 1] = tc.g; C[i * 3 + 2] = tc.b;
      uv.setXY(i, x / 330, z / 330);
    }
    g.setAttribute('color', new T.BufferAttribute(C, 3)); g.computeVertexNormals();
    scene.add(new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true, map: causT.value })));

    const rr = mulberry32(5), m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), s3 = new T.Vector3(), tcol = new T.Color();
    const spot = (r0, r1) => { const a = rr() * TAU, d = Math.sqrt(lerp(r0 * r0, r1 * r1, rr())); return [Math.cos(a) * d, Math.sin(a) * d]; };

    // rocks: pebbles on the sand, boulders up the slopes
    const rg = new T.IcosahedronGeometry(1, 1), rp = rg.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const k = 0.78 + 0.4 * (hash2(Math.round(rp.getX(i) * 50), Math.round(rp.getY(i) * 50) + Math.round(rp.getZ(i) * 31)) / 4294967296);
      rp.setXYZ(i, rp.getX(i) * k, rp.getY(i) * k * 0.8, rp.getZ(i) * k);
    }
    rg.computeVertexNormals();
    const NR = 110, rocks = new T.InstancedMesh(rg, new T.MeshLambertMaterial({ color: 0xffffff, map: causT.value }), NR);
    for (let i = 0; i < NR; i++) {
      const inside = i < 46, [x, z] = inside ? spot(0, RAD - 60) : spot(RAD + 40, RAD + 900), sc = inside ? 12 + rr() * 22 : 60 + rr() * 170;
      e.set(rr() * 3, rr() * 6, rr() * 3); q.setFromEuler(e); s3.set(sc * (0.8 + rr() * 0.7), sc * (0.6 + rr() * 0.6), sc);
      v3.set(x, bedY(x, z) + sc * 0.15, z); m4.compose(v3, q, s3); rocks.setMatrixAt(i, m4);
      rocks.setColorAt(i, tcol.set(['#5b7f8c', '#4a6a7a', '#6a8690', '#77687a'][i % 4]).convertSRGBToLinear());
    }
    rocks.frustumCulled = false; scene.add(rocks);

    // coral bushes in the poster's oranges and pinks
    const cb = [];
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * TAU, tilt = 0.25 + (i % 3) * 0.2, cg = new T.CylinderGeometry(0.045, 0.12, 1, 6, 1);
      cg.translate(0, 0.5, 0); cg.applyMatrix4(M(0, 0, 0, Math.cos(a) * tilt, 0, Math.sin(a) * tilt)); cb.push(cg.toNonIndexed());
      const tip = new T.SphereGeometry(0.1, 6, 5); tip.applyMatrix4(M(0, 1, 0)); tip.applyMatrix4(M(0, 0, 0, Math.cos(a) * tilt, 0, Math.sin(a) * tilt)); cb.push(tip.toNonIndexed());
    }
    const NC = 80, coral = new T.InstancedMesh(mergePlain(cb), new T.MeshLambertMaterial({ color: 0xffffff }), NC);
    for (let i = 0; i < NC; i++) {
      const [x, z] = spot(0, RAD + 120), sc = 34 + rr() * 70;
      e.set(0, rr() * 6, 0); q.setFromEuler(e); s3.set(sc, sc * (0.8 + rr() * 0.6), sc);
      v3.set(x, bedY(x, z) - 4, z); m4.compose(v3, q, s3); coral.setMatrixAt(i, m4);
      coral.setColorAt(i, tcol.set(['#ff8a4a', '#ff6f91', '#ffc15a', '#d06bd6', '#ff9d6b'][i % 5]).convertSRGBToLinear());
    }
    coral.frustumCulled = false; scene.add(coral);

    // kelp: a forest wall around the basin, and stands of it out on the sand. Two crossed blades each, so there is no thin side.
    const blade = () => { const b = new T.PlaneGeometry(1, 1, 1, 12); b.translate(0, 0.5, 0); const bp = b.attributes.position; for (let i = 0; i < bp.count; i++) bp.setX(i, bp.getX(i) * (1 - 0.72 * bp.getY(i))); return b.toNonIndexed(); };
    const b2 = blade(); b2.rotateY(Math.PI / 2);
    const km = new T.MeshLambertMaterial({ color: 0xffffff, side: T.DoubleSide });
    km.onBeforeCompile = sh => {
      sh.uniforms.uTime = timeU;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat kp = instanceMatrix[3][0] * 0.013 + instanceMatrix[3][2] * 0.021;\n' +
          'float kw = (sin(uTime * 0.8 + kp + position.y * 3.2) * 2.4 + sin(uTime * 1.7 + kp * 2.0 + position.y * 7.0) * 0.6) * position.y * position.y;\n' +
          'transformed.x += kw; transformed.z += kw * 0.6;');
    };
    const NK = HQ ? 420 : 300, kelp = new T.InstancedMesh(mergePlain([blade(), b2]), km, NK), stands = [];
    for (let i = 0; i < 9; i++) stands.push(spot(260, RAD - 120));
    for (let i = 0; i < NK; i++) {
      let x, z, hgt, wd;
      if (i < NK * 0.72) { [x, z] = spot(RAD - 30, RAD + 330); hgt = 300 + rr() * 620; wd = 34 + rr() * 30; }
      else { const c = stands[i % stands.length]; x = c[0] + (rr() - 0.5) * 170; z = c[1] + (rr() - 0.5) * 170; hgt = 90 + rr() * 190; wd = 18 + rr() * 16; }
      e.set(0, rr() * 3, 0); q.setFromEuler(e); s3.set(wd, hgt, wd);
      v3.set(x, bedY(x, z) - 6, z); m4.compose(v3, q, s3); kelp.setMatrixAt(i, m4);
      kelp.setColorAt(i, tcol.set(['#8fb23a', '#6f9a2c', '#a9c24a', '#557d2a'][i % 4]).convertSRGBToLinear());
    }
    kelp.frustumCulled = false; scene.add(kelp);

    // marine snow, wrapped around the camera
    const NS = 420, sp = new Float32Array(NS * 3);
    for (let i = 0; i < NS * 3; i++) sp[i] = Math.random();
    const sng = new T.BufferGeometry(); sng.setAttribute('position', new T.BufferAttribute(sp, 3));
    snow = new T.Points(sng, new T.ShaderMaterial({
      uniforms: { uC: { value: new T.Vector3() }, uBox: { value: new T.Vector3(1500, 1100, 1500) }, uTime: timeU, uPx: { value: 1 } },
      vertexShader: 'uniform vec3 uC; uniform vec3 uBox; uniform float uTime; uniform float uPx;\nvoid main(){ vec3 q = position; q.y += uTime * (0.004 + q.z * 0.006); q.x += sin(uTime * 0.2 + position.y * 20.0) * 0.004;\n' +
        'vec3 w = uC + (fract(q - uC / uBox) - 0.5) * uBox;\nvec4 mv = viewMatrix * vec4(w, 1.0); gl_PointSize = (2.0 + position.x * 3.0) * uPx / max(40.0, -mv.z); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float d = dot(p, p); if (d > 1.0) discard; gl_FragColor = vec4(0.8, 1.0, 0.98, 0.3 * (1.0 - d)); }',
      transparent: true, depthWrite: false,
    }));
    snow.frustumCulled = false; scene.add(snow);
  }
  /** join plain (uncoloured) geometries: position and normal only */
  function mergePlain(list) {
    let n = 0;
    for (const g of list) n += g.attributes.position.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
    let o = 0;
    for (const g of list) {
      if (!g.attributes.normal) g.computeVertexNormals();
      P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count;
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(P, 3)); out.setAttribute('normal', new T.BufferAttribute(N, 3));
    return out;
  }
