/* Hero stage: three metal letters that each detonate independently.
   Loaded lazily by fx.js; if anything here fails the SVG letters underneath stay in place. */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, InstancedMesh, Points, LineSegments, Shape,
  ExtrudeGeometry, PlaneGeometry, OctahedronGeometry, BufferGeometry, BufferAttribute, DynamicDrawUsage,
  MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial, LineBasicMaterial, PMREMGenerator, PointLight,
  DirectionalLight, Color, Vector3, Matrix4, Quaternion, Euler, CustomBlending, SrcAlphaFactor, OneFactor, ZeroFactor, DoubleSide,
  ACESFilmicToneMapping, SRGBColorSpace,
} from './vendor/three.min.js';

/* Additive light that leaves canvas alpha alone, so faded sparks never darken the page behind. */
const GLOW = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor };
const rnd = (a, b) => a + Math.random() * (b - a);

/* Smooth normals across shallow angles so curves read as polished metal, hard edges stay crisp. */
function creaseNormals(geo, cosLimit) {
  const p = geo.attributes.position, n = p.count, face = [], map = new Map(), keys = new Array(n);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const f = new Vector3().subVectors(c, b).cross(a.clone().sub(b));
    const unit = f.clone().normalize();
    face.push({ f, unit });
    for (let j = 0; j < 3; j++) {
      const k = Math.round(p.getX(i + j) * 1e4) + '_' + Math.round(p.getY(i + j) * 1e4) + '_' + Math.round(p.getZ(i + j) * 1e4);
      keys[i + j] = k;
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(i / 3);
    }
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const me = face[(i / 3) | 0].unit;
    const flat = (u) => Math.abs(u.z) > 0.999; // front/back stay perfectly planar
    a.set(0, 0, 0);
    if (flat(me)) a.copy(me);
    else for (const f of map.get(keys[i])) if (!flat(face[f].unit) && face[f].unit.dot(me) > cosLimit) a.add(face[f].f);
    a.normalize();
    out[i * 3] = a.x; out[i * 3 + 1] = a.y; out[i * 3 + 2] = a.z;
  }
  geo.setAttribute('normal', new BufferAttribute(out, 3));
}

/* Douglas-Peucker on a closed outline: drops the sub-pixel edges tracing leaves, which would fold the bevel over itself. */
function simplify(p, eps = 0.0016) {
  if (p[0].distanceTo(p[p.length - 1]) < 1e-6) p = p.slice(0, -1);
  let far = 0; p.forEach((q, i) => { if (q.distanceTo(p[0]) > p[far].distanceTo(p[0])) far = i; });
  const run = (a) => {
    const s = a[0], e = a[a.length - 1], dx = e.x - s.x, dy = e.y - s.y, len = Math.hypot(dx, dy) || 1e-9;
    let m = 0, k = 0; for (let i = 1; i < a.length - 1; i++) { const d = Math.abs((a[i].x - s.x) * dy - (a[i].y - s.y) * dx) / len; if (d > m) { m = d; k = i; } }
    return m > eps ? run(a.slice(0, k + 1)).slice(0, -1).concat(run(a.slice(k))) : [s, e];
  };
  return run(p.slice(0, far + 1)).slice(0, -1).concat(run(p.slice(far).concat([p[0]])).slice(0, -1));
}

/* Geometry comes straight from the logo's vector outlines (the <symbol>s in index.html),
   so DEAL / MOCK UP / SALE are cut clean through the metal. Height is normalised to 1. */
function letterGeometry(ch, eps = ch === "M" ? 0.005 : 0.0016) {
  const sym = document.getElementById('glyph-' + ch), width = sym.viewBox.baseVal.width / 100;
  const X = (v) => v / 100 - width / 2, Y = (v) => 0.5 - v / 100;
  const contours = sym.firstElementChild.getAttribute('d').split('M').filter(Boolean).map((sub) => {
    const s = new Shape(); let first = true;
    for (const [, cmd, args] of ('L' + sub).matchAll(/([LC])([^LCZ]*)/g)) {
      const a = args.match(/-?[\d.]+/g).map(Number);
      if (cmd === 'C') for (let i = 0; i < a.length; i += 6) s.bezierCurveTo(X(a[i]), Y(a[i + 1]), X(a[i + 2]), Y(a[i + 3]), X(a[i + 4]), Y(a[i + 5]));
      else for (let i = 0; i < a.length; i += 2) { if (first) { s.moveTo(X(a[i]), Y(a[i + 1])); first = false; } else s.lineTo(X(a[i]), Y(a[i + 1])); }
    }
    const pts = simplify(s.getPoints(8), eps);
    return { s: new Shape(pts), pts };
  });
  const inside = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
  const parents = contours.map((c) => contours.filter((o) => o !== c && inside(c.pts[0], o.pts)));
  const solids = [];
  contours.forEach((c, i) => { // even nesting = metal, odd = cut-out of its closest parent
    if (parents[i].length % 2 === 0) solids.push(c.s);
    else parents[i].reduce((a, b) => (parents[contours.indexOf(b)].length > parents[contours.indexOf(a)].length ? b : a)).s.holes.push(c.s);
  });
  let g = new ExtrudeGeometry(solids, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.008, bevelOffset: -0.008, bevelSegments: 2 });
  g.translate(0, 0, -0.12);
  if (g.index) g = g.toNonIndexed();
  creaseNormals(g, Math.cos(0.6));
  g.userData.width = width;
  return g;
}

/* A dark studio with a few hot softboxes; this is what the gold reflects. */
function studio(renderer) {
  const sc = new Scene(), geo = new PlaneGeometry(1, 1);
  const panel = (x, y, z, w, h, col, k) => {
    const m = new Mesh(geo, new MeshBasicMaterial({ color: new Color(col).multiplyScalar(k), side: DoubleSide }));
    m.position.set(x, y, z); m.scale.set(w, h, 1); m.lookAt(0, 0, 0); sc.add(m);
  };
  sc.background = new Color(0x0a0503);
  panel(0, 9, 3, 14, 5, 0xfff0d2, 7);
  panel(-9, 2, 4, 2.2, 11, 0xffc766, 8);
  panel(9, 0, 3, 2.6, 11, 0xff5a14, 10);
  panel(0, 5, 11, 16, 7, 0xf6f1ea, 1.35); // broad front fill keeps the faces lit
  panel(3, 1, 10, 1.2, 9, 0xfff4e2, 4.5);
  panel(-4, -2, 10, 0.7, 9, 0xffa040, 5);
  panel(0, -9, 3, 14, 4, 0xff3c08, 2.2);
  const pm = new PMREMGenerator(renderer), tex = pm.fromScene(sc, 0.025).texture;
  pm.dispose(); geo.dispose();
  return tex;
}

function metal(opts) {
  const u = { uHit: { value: new Vector3() }, uWave: { value: 9 }, uHeat: { value: 0 }, uTime: { value: 0 }, uMolten: { value: opts.molten }, uGrad: { value: opts.grad || 0 } };
  const m = new MeshStandardMaterial({ color: opts.color, metalness: 1, roughness: opts.rough, envMapIntensity: 1.25 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vO; varying vec3 vON;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vON = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vO; varying vec3 vON;
        uniform vec3 uHit; uniform float uWave, uHeat, uTime, uMolten, uGrad;
        float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
          return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float gy = clamp(vO.y + .5, 0., 1.); // the logo's yellow-to-red-orange fall
        vec3 fall = gy > .5 ? mix(vec3(1., .36, .0), vec3(1., .86, .0), (gy - .5) * 2.) : mix(vec3(1., .055, .0), vec3(1., .36, .0), gy * 2.);
        diffuseColor.rgb = mix(diffuseColor.rgb, fall, uGrad);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (n3(vec3(vO.x * 2.5, vO.y * 190., 0.)) - .5) * .07, .08, 1.); // brushed grain`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float dH = distance(vO, uHit);
        float band = exp(-pow((dH - uWave) * 5., 2.));
        float side = 1. - smoothstep(.25, .8, abs(vON.z));
        float lava = n3(vO * 5. + vec3(0., -uTime * .35, uTime * .12)) * .65 + n3(vO * 12. - uTime * .2) * .35;
        totalEmissiveRadiance += diffuseColor.rgb * .22 * uGrad;
        totalEmissiveRadiance += vec3(1., .2, .015) * side * smoothstep(.38, .75, lava) * uMolten;
        totalEmissiveRadiance += (vec3(1., .5, .12) * band * 1.8 + vec3(1., .26, .03) * exp(-dH * 2.4) * 1.5) * uHeat;`);
  };
  return { m, u };
}

export { letterGeometry };

export function createHero(o) {
  const { canvas, hero, stage, buttons, mobile, reduced, force, onFail } = o;
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !force });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = SRGBColorSpace;

  const scene = new Scene(), cam = new PerspectiveCamera(26, 1, 0.1, 80), D = 14;
  cam.position.z = D;
  scene.environment = studio(renderer);
  const key = new DirectionalLight(0xfff3e0, 1.4); key.position.set(-3, 5, 6); scene.add(key);
  const flash = new PointLight(0xff8a30, 0, 0, 1.4); scene.add(flash);
  const root = new Group(); scene.add(root);

  const look = [
    { ch: 'D', color: 0xf1f4fa, rough: 0.27, molten: 0.5 },
    { ch: 'M', color: 0xffa020, rough: 0.28, grad: 1, molten: 1.2 },
    { ch: 'S', color: 0xf1f4fa, rough: 0.27, molten: 0.5 },
  ];
  const letters = look.map((l) => {
    const mat = metal(l), mesh = new Mesh(letterGeometry(l.ch), mat.m);
    root.add(mesh);
    // spring state: position, rotation, squash — v* are velocities
    return { ...l, mat, mesh, wide: mesh.geometry.userData.width, hx: 0, hy: 0, p: [0, 0, 0], v: [0, 0, 0], r: [0, 0, 0], w: [0, 0, 0], s: 0, vs: 0, aim: [0, 0], heatT: 9 };
  });

  /* ---------- particle pools ---------- */
  let quality = 1;
  const NP = mobile ? 620 : 1500, NL = mobile ? 130 : 300, NS = mobile ? 54 : 130;
  const pool = (n) => ({ n, i: 0, live: 0, pos: new Float32Array(n * 3), vel: new Float32Array(n * 3), life: new Float32Array(n), max: new Float32Array(n), size: new Float32Array(n) });
  const P = pool(NP), L = pool(NL), S = pool(NS);
  const dyn = (arr, k) => { const a = new BufferAttribute(arr, k); a.setUsage(DynamicDrawUsage); return a; };

  const pGeo = new BufferGeometry(), pAge = new Float32Array(NP).fill(1);
  pGeo.setAttribute('position', dyn(P.pos, 3)); pGeo.setAttribute('aAge', dyn(pAge, 1)); pGeo.setAttribute('aSize', dyn(P.size, 1));
  const pMat = new ShaderMaterial({
    ...GLOW, uniforms: { uPx: { value: 1 } },
    vertexShader: `attribute float aAge, aSize; varying float vA; uniform float uPx;
      void main(){ vA = aAge; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv;
      gl_PointSize = aAge >= 1. ? 0. : aSize * uPx * (1. - aAge * .7) * ${D.toFixed(1)} / -mv.z; }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard;
      float g = pow(1. - d, 2.6); vec3 hot = vec3(1., .93, .7), gold = vec3(1., .62, .16), red = vec3(.95, .17, .02);
      vec3 c = vA < .3 ? mix(hot, gold, vA / .3) : mix(gold, red, (vA - .3) / .7);
      gl_FragColor = vec4(c, g * (1. - vA * vA)); }`,
  });
  const pts = new Points(pGeo, pMat); pts.frustumCulled = false; scene.add(pts);

  const lGeo = new BufferGeometry(), lPos = new Float32Array(NL * 6), lCol = new Float32Array(NL * 6);
  lGeo.setAttribute('position', dyn(lPos, 3)); lGeo.setAttribute('color', dyn(lCol, 3));
  const streaks = new LineSegments(lGeo, new LineBasicMaterial({ ...GLOW, vertexColors: true, toneMapped: false }));
  streaks.frustumCulled = false; scene.add(streaks);

  const shardMat = new MeshStandardMaterial({ color: 0xffb648, metalness: 1, roughness: 0.28, emissive: 0xff3c05, emissiveIntensity: 0.35, flatShading: true });
  const shards = new InstancedMesh(new OctahedronGeometry(1, 0), shardMat, NS);
  shards.instanceMatrix.setUsage(DynamicDrawUsage); shards.frustumCulled = false; scene.add(shards);
  const spin = Array.from({ length: NS }, () => new Vector3()), rot = Array.from({ length: NS }, () => new Euler());

  const ringGeo = new PlaneGeometry(2, 2);
  const rings = Array.from({ length: 8 }, () => {
    const mat = new ShaderMaterial({
      ...GLOW, side: DoubleSide,
      uniforms: { uT: { value: 1 }, uCore: { value: 0 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vU; uniform float uT, uCore; void main(){ float r = length(vU); if (r > 1.) discard;
        float w = mix(.05, .012, uT);
        float ring = exp(-pow((r - .86) / w, 2.)) + .22 * smoothstep(.35, .86, r) * step(r, .86);
        float core = pow(1. - r, 3.) * 1.6;
        float a = mix(ring, core, uCore) * pow(1. - uT, 1.6);
        gl_FragColor = vec4(mix(vec3(1., .78, .38), vec3(1., .27, .03), uT), a); }`,
    });
    const m = new Mesh(ringGeo, mat); m.visible = false; scene.add(m);
    return { m, t: 9, dur: 1, to: 1, delay: 0 };
  });
  const verts = letters.map((l) => l.mesh.geometry.attributes.position);
  let ringI = 0, queue = [], H = 1, shown = false;

  function emit(pl, x, y, z, vx, vy, vz, life, size) {
    const i = pl.i; pl.i = (i + 1) % pl.n;
    pl.pos.set([x, y, z], i * 3); pl.vel.set([vx, vy, vz], i * 3);
    pl.life[i] = 0; pl.max[i] = life; pl.size[i] = size; pl.live = Math.max(pl.live, life);
    return i;
  }
  function dir(v, up) { // random direction, slightly flattened toward the viewer plane
    const a = Math.random() * 6.2832, z = rnd(-0.75, 1), r = Math.sqrt(1 - Math.min(z * z, 1));
    return v.set(Math.cos(a) * r, Math.sin(a) * r + up, z);
  }
  function ring(pos, to, dur, tiltX, tiltY, core, delay) {
    const r = rings[ringI]; ringI = (ringI + 1) % rings.length;
    r.m.position.copy(pos); r.m.rotation.set(tiltX, tiltY, 0); r.t = 0; r.dur = dur; r.to = to; r.delay = delay || 0;
    r.m.material.uniforms.uCore.value = core;
  }

  const tv = new Vector3(), tw = new Vector3();
  function blob(x, y, z, n, speed, sz) {
    for (let k = 0; k < n; k++) { dir(tv, 0.1); const s = speed * rnd(0.25, 1); emit(P, x, y, z, tv.x * s, tv.y * s, tv.z * s, rnd(0.45, 1.1), sz * rnd(0.6, 1.5)); }
  }

  const ray = new Vector3();
  function explode(i, clientX, clientY) {
    const l = letters[i], rect = canvas.getBoundingClientRect();
    // touch point -> z=0 plane of the scene
    ray.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1, 0.5).unproject(cam).sub(cam.position);
    const hit = tw.copy(cam.position).addScaledVector(ray, -cam.position.z / ray.z).clone();
    hit.z = 0.22 * H;
    l.mesh.updateWorldMatrix(true, false);
    l.mat.u.uHit.value.copy(l.mesh.worldToLocal(hit.clone())); l.heatT = 0;
    if (reduced) { settle(); return; }

    const ox = (hit.x - l.mesh.position.x) / H, oy = (hit.y - l.mesh.position.y) / H;
    l.v[2] -= 15 * H; l.v[0] -= ox * 3 * H; l.v[1] -= oy * 3 * H;
    l.w[1] += ox * 13 + rnd(-1.5, 1.5); l.w[0] -= oy * 13; l.w[2] += rnd(-2.4, 2.4); l.vs -= 5.5;
    letters.forEach((n, j) => { if (j !== i) { const d = Math.sign(j - i) / Math.abs(j - i); n.v[0] += d * 1.8 * H; n.w[1] += d * 2.6; n.v[2] -= 1.5 * H; } });

    const q = quality, v = verts[i], np = NP * 0.42 * q, scale = l.mesh.scale.x;
    for (let k = 0; k < np; k++) {
      dir(tv, 0.12);
      let x = hit.x, y = hit.y, z = hit.z;
      if (k % 3) { // two thirds tear off the letter's own surface
        const a = ((Math.random() * v.count) | 0);
        x = l.mesh.position.x + v.getX(a) * scale; y = l.mesh.position.y + v.getY(a) * scale; z = v.getZ(a) * scale;
        tv.x = tv.x * 0.6 + ((x - hit.x) / H) * 0.7; tv.y = tv.y * 0.6 + ((y - hit.y) / H) * 0.7;
      }
      const s = H * rnd(0.5, 4.2) * (Math.random() < 0.12 ? 1.7 : 1);
      emit(P, x, y, z, tv.x * s, tv.y * s, tv.z * s, rnd(0.6, 1.9), rnd(4, 15) * (Math.random() < 0.06 ? 3 : 1));
    }
    for (let k = 0; k < NL * 0.6 * q; k++) { dir(tv, 0.1); const s = H * rnd(3, 8.5); emit(L, hit.x, hit.y, hit.z, tv.x * s, tv.y * s, tv.z * s, rnd(0.35, 0.95), 1); }
    for (let k = 0; k < NS * 0.5 * q; k++) {
      dir(tv, 0.25); const s = H * rnd(1, 3.8);
      const id = emit(S, hit.x + tv.x * 0.12 * H, hit.y + tv.y * 0.12 * H, hit.z, tv.x * s, tv.y * s, tv.z * s, rnd(0.9, 2), H * (Math.random() < 0.15 ? rnd(0.045, 0.065) : rnd(0.012, 0.042)));
      spin[id].set(rnd(-14, 14), rnd(-14, 14), rnd(-14, 14));
    }
    // cluster: bomblets that travel, then detonate in turn
    const nc = Math.round(7 * q) + 1;
    for (let k = 0; k < nc; k++) {
      const a = (k / nc) * 6.2832 + rnd(-0.3, 0.3), d = H * rnd(0.55, 1.05);
      queue.push({ t: rnd(0.1, 0.42), x: hit.x + Math.cos(a) * d, y: hit.y + Math.sin(a) * d * 0.85, z: hit.z + rnd(0, 0.5) * H });
    }
    ring(hit, 0.95 * H, 0.42, 0, 0, 1);
    ring(hit, 1.9 * H, 0.95, 0, 0, 0);
    ring(hit, 1.5 * H, 1.15, rnd(1.05, 1.3), rnd(-0.4, 0.4), 0, 0.06);
    ring(hit, 1.15 * H, 1.2, rnd(-0.5, 0.5), rnd(0.9, 1.2), 0, 0.12);
    flash.position.set(hit.x, hit.y, 1.6 * H); flash.intensity = 60 * H;
    wake();
  }

  /* ---------- layout ---------- */
  let W = 1, Hh = 1, dpr = 1, maxDpr = mobile ? 1.75 : 2;
  const cascade = matchMedia('(max-width: 619px)');
  function layout() {
    const c = hero.getBoundingClientRect(), s = stage.getBoundingClientRect();
    if (!c.width || !s.height) return;
    W = c.width; Hh = c.height;
    dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    renderer.setPixelRatio(dpr); renderer.setSize(W, Hh, false);
    cam.aspect = W / Hh;
    const cx = s.left - c.left + s.width / 2, cy = s.top - c.top + s.height / 2;
    cam.setViewOffset(W, Hh, W / 2 - cx, Hh / 2 - cy, W, Hh);
    cam.updateProjectionMatrix();
    pMat.uniforms.uPx.value = dpr * Math.min(1.35, Math.max(0.8, W / 900));

    const px = Hh / (2 * Math.tan((cam.fov * Math.PI) / 360) * D); // css px per world unit at z=0
    const total = letters.reduce((n, l) => n + l.wide, 0), gap = 0.13;
    let k; // letter height in css px
    if (cascade.matches) { // phones: D top-left, M centre, S bottom-right
      k = Math.min((s.width * 0.56) / 1.56, s.height * 0.305);
      letters.forEach((l, i) => { l.hx = (i - 1) * (s.width * 0.95 - l.wide * k) / 2 / px; l.hy = ((1 - i) * k * 1.06) / px; });
    } else {
      k = Math.min((s.width * 0.93) / (total + 2 * gap), s.height * 0.72);
      let x = -(total + 2 * gap) / 2;
      letters.forEach((l) => { l.hx = ((x + l.wide / 2) * k) / px; l.hy = 0; x += l.wide + gap; });
    }
    H = k / px;
    letters.forEach((l, i) => { // put the real buttons exactly over the rendered letters
      l.mesh.scale.setScalar(H);
      Object.assign(buttons[i].style, { left: s.width / 2 + l.hx * px - (l.wide * k) / 2 + 'px', top: s.height / 2 - l.hy * px - k / 2 + 'px', width: l.wide * k + 'px', height: k + 'px' });
    });
    if (reduced) draw(0); else wake();
  }

  /* ---------- simulation ---------- */
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  let scroll = 0, time = 0, energy = 0;
  const spring = (x, v, to, k, c, dt) => { v += ((to - x) * k - v * c) * dt; return [x + v * dt, v]; };
  const M4 = new Matrix4(), Q = new Quaternion(), SC = new Vector3();

  function step(dt) {
    time += dt; energy = Math.max(0, energy - dt);
    mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 5); mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 5);
    root.rotation.set(-mouse.y * 0.16 + scroll * 0.5, mouse.x * 0.24, 0);
    root.position.set(0, scroll * 0.6 * H, -scroll * 5);
    scene.environmentRotation.set(mouse.y * 0.25, Math.sin(time * 0.32) * 0.5 + mouse.x * 0.5, 0);

    const calm = time < 1.6 ? 15 : 7.5; // near-critical for the entrance, springy for hits
    letters.forEach((l, i) => {
      const bob = Math.sin(time * 0.9 + i * 1.3) * 0.022 * H, to = [l.hx * (1 + scroll * 0.35), l.hy + bob, 0];
      const ry = Math.sin(time * 0.55 + i * 1.1) * 0.09 + l.aim[0] * 0.4, rx = Math.cos(time * 0.7 + i) * 0.035 - l.aim[1] * 0.3;
      for (let a = 0; a < 3; a++) [l.p[a], l.v[a]] = spring(l.p[a], l.v[a], to[a], 62, calm, dt);
      if (l.p[2] > 0.9 * H) { l.p[2] = 0.9 * H; l.v[2] *= -0.2; } // never lunge into the lens
      [l.r[0], l.w[0]] = spring(l.r[0], l.w[0], rx, 58, calm - 1.3, dt);
      [l.r[1], l.w[1]] = spring(l.r[1], l.w[1], ry, 58, calm - 1.3, dt);
      [l.r[2], l.w[2]] = spring(l.r[2], l.w[2], (i - 1) * -scroll * 0.25, 58, calm - 1.3, dt);
      [l.s, l.vs] = spring(l.s, l.vs, 0, 120, 9, dt);
      l.mesh.position.fromArray(l.p); l.mesh.rotation.set(l.r[0], l.r[1], l.r[2]);
      const k = H; l.mesh.scale.set(k * (1 - l.s * 0.3), k * (1 + l.s * 0.3), k * (1 + l.s * 0.5));
      l.heatT += dt;
      const u = l.mat.u; u.uTime.value = time; u.uWave.value = l.heatT * 2.6; u.uHeat.value = Math.max(0, 1 - l.heatT / 1.3) ** 1.5 * 1.25;
    });

    if (queue.length) queue = queue.filter((b) => {
      b.t -= dt; if (b.t > 0) return true;
      blob(b.x, b.y, b.z, Math.round((mobile ? 14 : 30) * quality), H * 1.5, 9);
      for (let k = 0; k < 6; k++) { dir(tv, 0); emit(L, b.x, b.y, b.z, tv.x * 3.4 * H, tv.y * 3.4 * H, tv.z * 3.4 * H, rnd(0.2, 0.5), 1); }
      ring(tw.set(b.x, b.y, b.z), rnd(0.28, 0.45) * H, 0.5, rnd(-0.5, 0.5), rnd(-0.5, 0.5), Math.random() < 0.5 ? 1 : 0);
      return false;
    });

    if (P.live > 0) {
      P.live -= dt; const drag = Math.exp(-2.1 * dt), g = 1.1 * H * dt;
      for (let i = 0; i < NP; i++) {
        if (P.life[i] >= P.max[i]) { pAge[i] = 1; continue; }
        P.life[i] += dt; const j = i * 3;
        P.vel[j] *= drag; P.vel[j + 1] = P.vel[j + 1] * drag - g; P.vel[j + 2] *= drag;
        P.pos[j] += P.vel[j] * dt; P.pos[j + 1] += P.vel[j + 1] * dt; P.pos[j + 2] += P.vel[j + 2] * dt;
        pAge[i] = Math.min(1, P.life[i] / P.max[i]);
      }
      for (const a of ['position', 'aAge', 'aSize']) pGeo.attributes[a].needsUpdate = true;
    }
    pts.visible = P.live > 0;

    if (L.live > 0) {
      L.live -= dt; const drag = Math.exp(-3 * dt), g = 2.2 * H * dt;
      for (let i = 0; i < NL; i++) {
        const j = i * 3, k = i * 6;
        if (L.life[i] >= L.max[i]) { lCol.fill(0, k, k + 6); continue; }
        L.life[i] += dt; const f = Math.max(0, 1 - L.life[i] / L.max[i]);
        L.vel[j] *= drag; L.vel[j + 1] = L.vel[j + 1] * drag - g; L.vel[j + 2] *= drag;
        for (let a = 0; a < 3; a++) { L.pos[j + a] += L.vel[j + a] * dt; lPos[k + a] = L.pos[j + a]; lPos[k + 3 + a] = L.pos[j + a] - L.vel[j + a] * 0.055; }
        lCol[k] = 1.4 * f; lCol[k + 1] = 0.95 * f; lCol[k + 2] = 0.4 * f; lCol[k + 3] = 0.6 * f; lCol[k + 4] = 0.1 * f; lCol[k + 5] = 0;
      }
      lGeo.attributes.position.needsUpdate = lGeo.attributes.color.needsUpdate = true;
    }
    streaks.visible = L.live > 0;

    if (S.live > 0) {
      S.live -= dt; const drag = Math.exp(-0.9 * dt), g = 3 * H * dt;
      for (let i = 0; i < NS; i++) {
        const j = i * 3, dead = S.life[i] >= S.max[i];
        if (!dead) {
          S.life[i] += dt;
          S.vel[j] *= drag; S.vel[j + 1] = S.vel[j + 1] * drag - g; S.vel[j + 2] *= drag;
          for (let a = 0; a < 3; a++) S.pos[j + a] += S.vel[j + a] * dt;
          const e = rot[i], w = spin[i]; e.set(e.x + w.x * dt, e.y + w.y * dt, e.z + w.z * dt);
        }
        const f = dead ? 0 : S.size[i] * Math.min(1, (1 - S.life[i] / S.max[i]) * 2.5);
        M4.compose(tv.fromArray(S.pos, j), Q.setFromEuler(rot[i]), SC.set(f, f * 1.5, f * 0.7));
        shards.setMatrixAt(i, M4);
      }
      shards.instanceMatrix.needsUpdate = true;
    }
    shards.visible = S.live > 0;

    for (const r of rings) {
      if (r.delay > 0) { r.delay -= dt; r.m.visible = false; continue; }
      r.t += dt; const t = r.t / r.dur; r.m.visible = t < 1;
      if (t < 1) { r.m.material.uniforms.uT.value = t; r.m.scale.setScalar(Math.max(0.001, r.to * (1 - Math.pow(1 - t, 3)))); }
    }
    flash.intensity *= Math.exp(-7 * dt);
  }

  function draw() { renderer.render(scene, cam); if (!shown) { shown = true; o.onReady && o.onReady(); } }

  // reduced motion: no springs, no particles, only a short warm glow on the touched letter
  function pose() {
    letters.forEach((l, i) => { l.mesh.position.set(l.hx, l.hy, 0); l.mesh.rotation.set(0.03, (i - 1) * -0.09, 0); l.mesh.scale.setScalar(H); l.mat.u.uWave.value = 9; });
    pts.visible = streaks.visible = shards.visible = false;
  }
  let settleRaf = 0;
  function settle() {
    cancelAnimationFrame(settleRaf); const t0 = performance.now();
    (function f(n) {
      const t = Math.max(0, n - t0) / 900; letters.forEach((l) => { l.mat.u.uHeat.value = l.heatT === 0 ? Math.max(0, 1 - t) : 0; });
      draw(); if (t < 1) settleRaf = requestAnimationFrame(f); else letters.forEach((l) => { l.heatT = 9; });
    })(t0);
  }

  /* ---------- loop with adaptive quality ---------- */
  let raf = 0, last = 0, onScreen = true, acc = 0, cnt = 0, skipWin = 1, drops = 0, dead = false, flip = false;
  function frame(now) {
    raf = 0; if (dead || !onScreen || document.hidden) return;
    const raw = now - last; last = now;
    if (raw < 250) { acc += raw; cnt++; }
    if (cnt >= 40) { // sustained frame time over the last ~40 frames
      const avg = acc / cnt; acc = cnt = 0;
      if (skipWin) skipWin--;
      else if (avg > 23 && drops < 4) { drops++; quality *= 0.75; maxDpr = Math.max(1, Math.min(dpr, maxDpr) * 0.8); layout(); }
      else if (avg > 70 && !force) { dispose(); onFail && onFail(); return; }
    }
    // idle phones simulate every frame but draw every other one
    step(Math.min(raw / 1000, 1 / 24) || 1 / 60);
    flip = !flip;
    if (!(mobile && energy <= 0 && flip)) draw();
    raf = requestAnimationFrame(frame);
  }
  function wake() { if (reduced) return; energy = 2.5; if (!raf && !dead && onScreen && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function dispose() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); renderer.dispose(); }

  const io = new IntersectionObserver((e) => { onScreen = e[e.length - 1].isIntersecting; if (onScreen) wake(); }, { rootMargin: '40px' });
  const ro = new ResizeObserver(() => { layout(); if (reduced) { pose(); draw(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!dead) { dispose(); onFail && onFail(); } });

  layout();
  if (reduced) { pose(); draw(); }
  else letters.forEach((l, i) => { l.p = [l.hx * 2.2, l.hy * 2 + (i - 1) * H * 0.6, -9 - i * 5]; l.r = [0.7, -0.9 + i * 0.9, 0.3 * (i - 1)]; });
  io.observe(hero); ro.observe(hero); ro.observe(stage);

  return {
    explode,
    pointer(nx, ny) { mouse.tx = nx; mouse.ty = ny; },
    aim(i, x, y) { letters.forEach((l, j) => { l.aim = j === i ? [x, y] : [0, 0]; }); },
    scroll(p) { scroll = p; },
    snapshot() { try { draw(); const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; c.getContext('2d').drawImage(canvas, 0, 0); return c; } catch (e) { return null; } },
    stats: () => ({ dpr, quality, drops, live: P.live > 0 }),
  };
}
