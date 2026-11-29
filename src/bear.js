// Bluebeary: the model, how he behaves, and how he travels through the page.
// He is sculpted from deformed spheres (see fur.js), lives in whichever .bear-slot is on
// screen, can be picked up and thrown, knows a few tricks, and climbs into the washer.
import * as THREE from 'three';
import { VERT, FRAG, N_OCC, makeFurTexture, sculpt } from './fur.js';
import { createWasher, WASH_W, WASH_H, DRUM_R, DRUM_Y } from './washer.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapPi = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const C = (hex) => new THREE.Color(hex);
const AZ = new THREE.Vector3(0, 0, 1);
const emit = (name, detail = {}) => window.dispatchEvent(new CustomEvent(name, { detail }));

export const FUR_FRESH = '#abc6f0';
export const FUR_LOVED = '#b3c1bb';

// ---------- the pattern pieces ----------
const CH = new THREE.Vector3(0.72, -0.4, 0.5).normalize(); // cheeks
const headFn = (x, y, z, o) => {
  const wc = Math.exp(-((Math.abs(x) - CH.x) ** 2 + (y - CH.y) ** 2 + (z - CH.z) ** 2) / 0.32);
  const k = 1 + 0.06 * wc;
  o.set(x * 0.98 * k, y * 0.82 * k, z * 0.84 * k);
};
const muzzleFn = (x, y, z, o) => {
  // a puffy pad: full at the front, tucked in behind
  o.set(x * 0.47, y * 0.33 * (1 - 0.06 * x * x), z * 0.3 * (z < 0 ? 0.55 : 1));
};
const noseFn = (x, y, z, o) => {
  o.set(x * 0.25 * (1 + 0.2 * y), y * 0.155, z * 0.115); // a soft oval, a touch wider at the top
};
const bodyFn = (x, y, z, o) => {
  const pear = 1 - 0.17 * y; // heavier at the bottom, like a beanbag
  const belly = Math.exp(-((y + 0.2) ** 2) / 0.32) * Math.max(z, 0);
  let Y = y;
  if (y < -0.72) Y = -0.72 - ((1 - Math.exp(-(-0.72 - y) * 5)) / 5) * 0.9; // he sits on a soft flat base
  o.set(x * 0.8 * pear, Y * 0.9, z * 0.63 * pear * (1 + 0.14 * belly));
};
const earFn = (x, y, z, o) => {
  const r2 = x * x + y * y;
  const dish = z > 0 ? 1 - 0.78 * (1 - r2) * (1 - r2) : 1; // cupped on the front
  o.set(x * 0.38, y * 0.38, z * 0.19 * dish);
};
const limbFn = (L, r0, r1, flat, sole) => (x, y, z, o) => {
  const a = Math.hypot(x, z) || 1e-6;
  const lat = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(y), 2.6)), 1 / 2.6);
  const t = 0.5 - 0.5 * y; // 0 at the shoulder / hip, 1 at the paw
  const r = lerp(r0, r1, smooth(0.1, 0.9, t)) * lat;
  let Y = y;
  if (sole && y < -0.55) Y = -0.55 - ((1 - Math.exp(-(-0.55 - y) * 4)) / 4) * 0.85; // flat sole
  o.set((x / a) * r, Y * L, (z / a) * r * flat);
};

// ---------- tricks ----------
// ax: arms swing forward, az: arms lift out to the side (null = his relaxed "open" rest),
// hp / hr: head pitch / roll, legs: hip angle (-1.3 = sitting, legs out in front).
const POSE_DEFAULT = { ax: -0.28, az: null, hp: 0, hr: 0, eyes: 1, ears: 0, dance: 0, bounce: 0, beckon: 0, think: 0, lean: 0, legs: -1.3 };
const POSES = {
  rest: {},
  still: {},
  hug: { ax: -0.45, az: 1.32, beckon: 1, lean: 0.08 },
  up: { ax: 0.1, az: 2.5, bounce: 1 },
  nap: { ax: -0.22, az: 0.42, hp: 0.3, eyes: 0 },
  listen: { hr: 0.27, ears: 1 },
  dance: { dance: 1 },
  factor: { think: 1, hp: -0.06, hr: -0.14 }, // paw on his chin, pondering
  eureka: { ax: 0.05, az: 2.15, bounce: 1, hp: -0.08 }, // got it!
  tuck: { ax: -0.5, az: 0.32, legs: -0.95 }, // inside the washer
  dangle: { ax: -0.1, az: 0.55, legs: -0.42 }, // held up by the scruff
};

// the "thinker": [screen-left arm folded across his tummy, screen-right paw up at his chin]
const THINK = [{ x: -1.0, z: 0.56 }, { x: -1.8, z: -0.68 }];

export function createBear(canvas, { slots: slotEls, fx, hot }) {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lockHQ = /[?&]hq\b/.test(location.search);
  // [max pixel ratio, fur shells]; the governor steps down if a device can't keep up
  const LEVELS = coarse
    ? [[2, 18], [1.5, 16], [1.25, 12], [1, 10]]
    : [[2, 26], [1.5, 24], [1.5, 20], [1.25, 16], [1, 14], [1, 10]];
  const MAX_SHELLS = LEVELS[0][1];
  let level = 0;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LEVELS[0][0]));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const FOV = 28;
  const DIST = 14;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 60);
  camera.position.z = DIST;
  const visH = 2 * DIST * Math.tan(THREE.MathUtils.degToRad(FOV / 2));

  const PAL = {
    // shader base colours sit a little lighter than the swatches: fibre shadowing darkens them on screen
    fur: [C('#bfd4f7'), C('#c4d0ca')],
    mint: [C('#d3efc0'), C('#c8d3b8')],
    cream: [C('#fbf7ee'), C('#e0ddd2')],
    nose: [C('#cf8f5d'), C('#a68669')],
    day: { sky: C('#f1f7ff'), ground: C('#a7b9d2'), key: C('#fff3e0'), rim: C('#ffffff') },
    night: { sky: C('#5b76a8'), ground: C('#141d33'), key: C('#93acec'), rim: C('#cfdcff') },
  };
  const LIGHT = new THREE.Vector3(-0.5, 0.75, 0.62).normalize();
  const U = {
    uFur: { value: makeFurTexture() },
    uLightDir: { value: LIGHT.clone() },
    uSky: { value: PAL.day.sky.clone() },
    uGround: { value: PAL.day.ground.clone() },
    uKey: { value: PAL.day.key.clone() },
    uRim: { value: PAL.day.rim.clone() },
    uBearScale: { value: 1 },
    uFluff: { value: 1 },
    uShells: { value: MAX_SHELLS },
    uWorn: { value: 0 },
    uOcc: { value: Array.from({ length: N_OCC }, () => new THREE.Vector4(0, 0, -1000, 0.001)) },
  };
  const furCol = { value: PAL.fur[0].clone() };
  const mintCol = { value: PAL.mint[0].clone() };
  const creamCol = { value: PAL.cream[0].clone() };
  const noseCol = { value: PAL.nose[0].clone() };

  // lights for the (non-plush) washing machine
  const hemi = new THREE.HemisphereLight('#ffffff', '#c3cfe2', 2.5);
  const sun = new THREE.DirectionalLight('#fff3e0', 2.3);
  sun.position.copy(LIGHT).multiplyScalar(10);
  scene.add(hemi, sun);

  const FUR = 0.046; // short, dense velvet pile
  const furParts = [];
  function furPart(geo, parent, opts = {}) {
    const { color = furCol, len = FUR, density = 84, self = -1, self2 = -1, patch = null, patchMode = null, comb = 0.32 } = opts;
    const mat = new THREE.ShaderMaterial({
      defines: { N_OCC },
      uniforms: {
        ...U,
        uColor: color,
        uColor2: mintCol,
        uLen: { value: len },
        uDensity: { value: density },
        uComb: { value: comb },
        uSelf: { value: self },
        uSelf2: { value: self2 },
        uTrim: { value: new THREE.Vector4(0, 0, 0, 0) },
        uPatch: { value: patch ? new THREE.Vector4(patch[0], patch[1], patch[2], patch[3]) : new THREE.Vector4(0, 0, 1, 1) },
        uPatchMode: { value: patchMode ? new THREE.Vector2(patchMode[0], patchMode[1]) : new THREE.Vector2(0, 0) },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
    const m = new THREE.InstancedMesh(geo, mat, MAX_SHELLS);
    m.frustumCulled = false;
    m.userData.len = len;
    parent.add(m);
    furParts.push(m);
    return m;
  }
  const occ = [];
  function occluder(parent, x, y, z, r) {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    parent.add(o);
    occ.push({ o, r });
  }

  // ---------- geometry ----------
  const ball = new THREE.SphereGeometry(1, 28, 20);
  const headGeo = sculpt(headFn, 76, 54);
  const muzzleGeo = sculpt(muzzleFn, 56, 40);
  const noseGeo = sculpt(noseFn, 44, 30);
  const bodyGeo = sculpt(bodyFn, 68, 46);
  const earGeo = sculpt(earFn, 44, 30);
  const armGeo = sculpt(limbFn(0.62, 0.23, 0.29, 0.92, false), 40, 40);
  const legGeo = sculpt(limbFn(0.5, 0.3, 0.38, 0.96, true), 44, 44);
  const threadMat = new THREE.MeshBasicMaterial({ color: '#1b1f29' });

  const GROUND = -1.44;
  const CY = 0.16; // his visual centre: the point he tumbles around
  const root = new THREE.Group();
  scene.add(root);
  const tum = new THREE.Group();
  tum.position.y = CY;
  root.add(tum);
  const squish = new THREE.Group();
  squish.position.y = GROUND - CY;
  tum.add(squish);
  const inner = new THREE.Group();
  inner.position.y = -GROUND;
  squish.add(inner);

  // occluder order matters: 0 head, 1 chest, 2 belly, 3-4 arms, 5-6 legs, 7 muzzle
  const HP = new THREE.Vector3(0, 0.72, 0.06);
  const headG = new THREE.Group();
  headG.position.set(0, 0.1, 0.02);
  inner.add(headG);
  occluder(headG, HP.x, HP.y, HP.z, 0.84);
  occluder(inner, 0, -0.32, 0, 0.56);
  occluder(inner, 0, -0.95, 0.03, 0.78);

  // body, with the big mint tummy
  const body = furPart(bodyGeo, inner, { self: 1, self2: 2, patch: [0, -0.04, 0.5, 0.57], patchMode: [1, 0.05] });
  body.position.set(0, -0.66, 0);
  const tail = furPart(new THREE.SphereGeometry(0.2, 24, 16), inner);
  tail.position.set(0, -1.1, -0.68);

  const head = furPart(headGeo, headG, { self: 0 });
  head.position.copy(HP);
  const face = new THREE.Group(); // shares the head's local space
  face.position.copy(HP);
  headG.add(face);
  const ears = [];
  for (const sx of [-1, 1]) {
    const ear = furPart(earGeo, face, { len: FUR * 0.8, patch: [0, 0, 0.235, 0.235], patchMode: [1, 0], comb: 0.25 });
    ear.position.set(sx * 0.75, 0.6, -0.05);
    ear.rotation.set(0, sx * 0.28, -sx * 0.2);
    ear.userData.rz = -sx * 0.2;
    ears.push(ear);
  }

  const arms = [];
  const legs = [];
  for (const sx of [-1, 1]) {
    const a = new THREE.Group();
    a.position.set(sx * 0.6, 0.02, 0.05);
    a.rotation.set(-0.28, 0, sx * 0.82);
    inner.add(a);
    occluder(a, 0, -0.72, 0, 0.28);
    furPart(armGeo, a, { self: sx < 0 ? 3 : 4 }).position.set(0, -0.52, 0);
    arms.push(a);
  }
  const BACK = new THREE.Vector3(0, 0, -1);
  const ray = new THREE.Raycaster();
  const probe = new THREE.Mesh(headGeo, new THREE.MeshBasicMaterial());
  function cast(geo, origin, dir, offset) {
    probe.geometry = geo;
    probe.matrixWorld.identity();
    if (offset) probe.matrixWorld.setPosition(offset);
    ray.set(origin, dir);
    return ray.intersectObject(probe, false)[0] || null;
  }
  for (const sx of [-1, 1]) {
    const l = new THREE.Group();
    l.position.set(sx * 0.38, -0.93, 0.3);
    l.rotation.set(-1.3, 0, sx * 0.3);
    inner.add(l);
    occluder(l, 0, -0.4, 0, 0.36);
    // plain mint foot pads on the soles
    furPart(legGeo, l, { self: sx < 0 ? 5 : 6, patch: [0, 0, 0.27, 0.26], patchMode: [2, 0.29] }).position.set(0, -0.36, 0);
    legs.push(l);
  }

  // ---------- face: everything is ray-cast onto the plush so it sits exactly on the surface ----------
  // cream muzzle pad
  const mh = cast(headGeo, new THREE.Vector3(0, -0.24, 5), BACK);
  const MZ = new THREE.Vector3(0, -0.24, (mh ? mh.point.z : 0.8) - 0.045);
  const MUZ_FUR = 0.032;
  const muzzle = furPart(muzzleGeo, face, { color: creamCol, len: MUZ_FUR, density: 96, self: 7, self2: 0, comb: 0.18 });
  muzzle.position.copy(MZ);
  occluder(face, MZ.x, MZ.y, MZ.z, 0.36);

  // tan nose on top of the muzzle
  const nh = cast(muzzleGeo, new THREE.Vector3(0, -0.075, 5), BACK, MZ);
  const nosePos = nh ? nh.point.clone() : new THREE.Vector3(0, -0.075, MZ.z + 0.28);
  nosePos.z -= 0.035;
  const nose = furPart(noseGeo, face, { color: noseCol, len: 0.022, density: 112, self: 7, self2: 0, comb: 0.12 });
  nose.position.copy(nosePos);
  muzzle.material.uniforms.uTrim.value.set(nosePos.x - MZ.x, nosePos.y - MZ.y, nosePos.z - MZ.z, 0.27);

  function faceHit(x, y) {
    const o = new THREE.Vector3(x, y, 5);
    let best = cast(headGeo, o, BACK);
    for (const [geo, off] of [[muzzleGeo, MZ], [noseGeo, nosePos]]) {
      const h = cast(geo, o, BACK, off);
      if (h && (!best || h.point.z > best.point.z)) best = h;
    }
    return best;
  }
  function thread(pts2d, lift, radius) {
    const pts = pts2d.map(([x, y]) => {
      const h = faceHit(x, y);
      const p = h ? h.point.clone() : new THREE.Vector3(x, y, 0.9);
      p.z += lift;
      return p;
    });
    face.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 72, radius, 6), threadMat));
  }
  // a small smile stitched onto the muzzle, hanging from a short centre stitch
  const SMILE_Y = -0.37;
  const smilePts = [];
  for (let i = 0; i <= 20; i++) {
    const u = -1 + (2 * i) / 20;
    smilePts.push([u * 0.26, SMILE_Y + 0.065 * u * u + 0.03 * u * u * u * u]);
  }
  thread(smilePts, MUZ_FUR * 0.95, 0.0105);
  const stitchTop = nosePos.y - 0.135;
  thread([0, 0.25, 0.5, 0.75, 1].map((k) => [0, lerp(stitchTop, SMILE_Y, k)]), MUZ_FUR * 0.95, 0.0105);

  // eyes: glossy black satin stitch with a bright little glint
  const ec = document.createElement('canvas');
  ec.width = ec.height = 128;
  const eg = ec.getContext('2d');
  eg.fillStyle = '#0d0f15';
  eg.fillRect(0, 0, 128, 128);
  eg.strokeStyle = 'rgba(150,162,195,0.16)';
  eg.lineWidth = 1;
  for (let y = -2; y < 128; y += 4) { eg.beginPath(); eg.moveTo(0, y); eg.lineTo(128, y + 3); eg.stroke(); }
  const glint = (x, y, r, a) => {
    const g = eg.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.55, `rgba(255,255,255,${a * 0.85})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    eg.fillStyle = g;
    eg.fillRect(0, 0, 128, 128);
  };
  glint(25, 47, 8, 1);
  glint(40, 76, 6, 0.28);
  const eyeTex = new THREE.CanvasTexture(ec);
  eyeTex.colorSpace = THREE.SRGBColorSpace;
  const eyeMat = new THREE.MeshBasicMaterial({ map: eyeTex });
  const EYE = [0.056, 0.066, 0.032];
  const eyes = [];
  for (const sx of [-1, 1]) {
    const h = faceHit(sx * 0.235, 0.185);
    const e = new THREE.Mesh(ball, eyeMat);
    const nrm = h ? h.face.normal : AZ;
    e.position.copy(h ? h.point : new THREE.Vector3(sx * 0.235, 0.185, 0.8)).addScaledVector(nrm, FUR * 0.8);
    e.quaternion.setFromUnitVectors(AZ, nrm);
    e.scale.set(EYE[0], EYE[1], EYE[2]);
    face.add(e);
    eyes.push(e);
  }

  // soft contact shadow
  const sc = document.createElement('canvas');
  sc.width = sc.height = 128;
  const sg = sc.getContext('2d');
  const gr = sg.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(18,38,58,.5)');
  gr.addColorStop(1, 'rgba(18,38,58,0)');
  sg.fillStyle = gr;
  sg.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 3.8),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, GROUND - 0.02, 0.4);
  root.add(shadow);

  // hotspot anchors
  const anchors = {};
  function anchor(key, parent, x, y, z) {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    parent.add(o);
    anchors[key] = o;
  }
  anchor('ear', face, 0.8, 0.74, 0.14);
  anchor('eye', face, -0.36, 0.3, 0.76);
  anchor('nose', face, nosePos.x + 0.19, nosePos.y + 0.1, nosePos.z + 0.06);
  anchor('smile', face, 0.27, -0.42, MZ.z + 0.24);
  anchor('belly', inner, 0, -0.66, 0.76);
  anchor('paw', legs[1], 0, -0.78, 0);
  anchor('boop', face, nosePos.x, nosePos.y, nosePos.z + 0.12);
  anchor('crown', face, 0, 0.84, 0.12);

  // ---------- the washing machine ----------
  const washer = createWasher();
  scene.add(washer.group);

  // ---------- layout: the bear lives in whichever .bear-slot is on screen ----------
  const slots = slotEls.map((el) => ({
    el,
    name: el.dataset.name,
    scene: el.dataset.scene || '',
    ry: parseFloat(el.dataset.ry || '0'),
    fit: parseFloat(el.dataset.fit || '0.9'),
    w: 0,
  }));
  const hotSlot = hot ? slots.find((s) => s.name === hot.slot) : null;
  let vw = 1;
  let vh = 1;
  function resize() {
    vw = canvas.clientWidth || window.innerWidth;
    vh = canvas.clientHeight || window.innerHeight;
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    camera.updateProjectionMatrix();
  }
  function applyLevel() {
    const [pr, shells] = LEVELS[level];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pr));
    renderer.setSize(vw, vh, false);
    for (const m of furParts) m.count = shells;
    U.uShells.value = shells;
  }
  resize();
  applyLevel();
  new ResizeObserver(resize).observe(canvas);
  try { renderer.compile(scene, camera); } catch (e) { /* compiled lazily instead */ }
  washer.group.visible = false;

  // ---------- state ----------
  const S = { x: 0, y: 0, vx: 0, vy: 0, s: 0, ry: 0, init: false };
  const P = { ax: -0.28, az: 0.82, hp: 0, hr: 0, eyes: 1, ears: 0, dance: 0, bounce: 0, beckon: 0, think: 0, lean: 0, legs: -1.3 };
  const mouse = { x: 0, y: 0, active: false };
  const wLook = { x: 0, y: 0 };
  const wash = { running: false, t: 0, angle: 0, omega: 0, suds: 0.3, fluffy: 0, dizzy: 0, left: -1, done: 0 };
  const WASH_TIME = 6.2;
  let mouseSeen = null;
  let t = 0;
  let last = performance.now();
  let seen = -1; // seconds since he first appeared
  let squash = 0, squashV = 0, headSq = 0, headSqV = 0;
  let flop = 0, flopV = 0, lift = 0;
  let yaw = 0, pitch = 0;
  let turn = 0, turnSm = 0;
  let love = 0, night = false, nightT = 0;
  let pose = 'rest';
  let washT = 0;
  let lastWash = null;
  let blinkT = 2, blinkP = 0, zT = 0, sparkT = 0, sparkAcc = 0;
  let cleared = false;
  let gFrames = 0, gAcc = 0, gN = 0;
  let press = null, carrying = false, released = false, airborne = false, lpTimer = 0, touchBlock = null;
  const carry = { dx: 0, dy: 0, s: 0 };
  const solve = { on: false, t: 0, phase: '', el: null, dots: [], w: 0, h: 0, scrT: 0, mode: '', pos: null };
  let ponderT = 0;
  let hoverKind = null;
  const api = { onHover: null, onFrame: null };
  const v3 = new THREE.Vector3();

  function project(obj) {
    obj.getWorldPosition(v3);
    const z = v3.z;
    v3.project(camera);
    return { x: (v3.x * 0.5 + 0.5) * vw, y: (-v3.y * 0.5 + 0.5) * vh, z };
  }
  const hit = (x, y) => S.s > 40 && Math.abs(x - S.x) < S.s * 0.46 && Math.abs(y - S.y) < S.s * 0.5;
  const drumHit = (x, y) => !!lastWash && Math.hypot(x - lastWash.cx, y - (lastWash.cy - DRUM_Y * lastWash.mpx)) < DRUM_R * lastWash.mpx * 1.18;

  function spawn(cls, x, y, text) {
    if (!fx) return null;
    const el = document.createElement('span');
    el.className = cls;
    if (text) el.textContent = text;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    fx.appendChild(el);
    el.addEventListener('animationend', () => el.remove());
    return el;
  }
  function burst(x, y, n) {
    for (let i = 0; i < n; i++) {
      const h = spawn('heart', x, y);
      if (!h) return;
      h.style.setProperty('--dx', ((Math.random() * 2 - 1) * 150).toFixed(0) + 'px');
      h.style.setProperty('--dy', (-(70 + Math.random() * 190)).toFixed(0) + 'px');
      h.style.setProperty('--r', (Math.random() * 70 - 35).toFixed(0) + 'deg');
      h.style.setProperty('--s', (0.7 + Math.random() * 1.2).toFixed(2));
      h.style.animationDelay = i * 30 + 'ms';
    }
  }

  function hug(isNose = false, x, y) {
    if (washT > 0.5) return;
    squashV += isNose ? 5 : 10;
    if (isNose) headSqV += 11;
    const bx = x ?? S.x;
    const by = y ?? S.y - S.s * 0.12;
    burst(bx, by, isNose ? 4 : 10);
    if (isNose) spawn('boop', bx, by - 26, 'boop!');
    emit('bluebeary:hug', { nose: isNose });
  }

  // ---------- factoring in polynomial time: a thought bubble works out a (small) sum, then he celebrates ----------
  const SOLVE = { think: 1.9, eureka: 3.3, out: 4.3, end: 4.8 };
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function mathBurst(x, y, n) {
    const SYMS = ['×', '÷', '+', '−', '=', 'π', '√', '∑', '∞', '²', 'x', '%'];
    const COLS = ['var(--blue-deep)', 'var(--blush-deep)', '#5f9a4d', 'var(--tan)'];
    for (let i = 0; i < n; i++) {
      const m = spawn('mathbit', x, y, SYMS[(Math.random() * SYMS.length) | 0]);
      if (!m) return;
      const a = -Math.PI / 2 + (Math.random() * 2 - 1) * 1.35;
      const d = 90 + Math.random() * 150;
      m.style.setProperty('--dx', (Math.cos(a) * d).toFixed(0) + 'px');
      m.style.setProperty('--dy', (Math.sin(a) * d).toFixed(0) + 'px');
      m.style.setProperty('--r', (Math.random() * 120 - 60).toFixed(0) + 'deg');
      m.style.setProperty('--s', (0.8 + Math.random() * 0.9).toFixed(2));
      m.style.setProperty('--c', COLS[i % COLS.length]);
      m.style.animationDelay = i * 25 + 'ms';
    }
  }
  function endSolve(cancelled) {
    if (!solve.on) return;
    solve.on = false;
    solve.phase = '';
    for (const el of [solve.el, ...solve.dots]) el?.remove();
    solve.el = null;
    solve.dots = [];
    emit('bluebeary:solve', { phase: cancelled ? 'cancel' : 'end' });
  }
  function startSolve(prob) {
    if (!fx || !prob || washT > 0.5 || carrying || S.s < 40) return 0;
    endSolve(true);
    const el = document.createElement('div');
    el.className = 'mb';
    el.innerHTML = `<div class="mb-box"><div class="mb-line"><span class="mb-q">${esc(prob.q)}</span><span class="mb-op">${esc(prob.op || '=')}</span>`
      + `<span class="mb-slot"><span class="mb-a">${esc(prob.a)}</span><span class="mb-dots"><i></i><i></i><i></i></span></span></div>`
      + `<div class="mb-note"><span class="mb-wait">thinking very hard…</span><span class="mb-done">${prob.note ? esc(prob.note) + ' · ' : ''}<b>polynomial time ✓</b></span></div>`
      + '<span class="mb-stamp">Q.E.D.</span></div>';
    fx.appendChild(el);
    solve.dots = [0, 1].map((i) => {
      const d = document.createElement('span');
      d.className = `mb-dot mb-dot${i}`;
      fx.appendChild(d);
      return d;
    });
    const box = el.firstElementChild;
    solve.w = box.offsetWidth;
    solve.h = box.offsetHeight;
    solve.el = el;
    solve.on = true;
    solve.t = 0;
    solve.scrT = 0.45;
    solve.mode = '';
    solve.pos = null;
    solve.phase = 'think';
    emit('bluebeary:solve', { phase: 'start' });
    return SOLVE.end * 1000;
  }

  function startWash() {
    if (wash.running || washT < 0.75) return false;
    wash.running = true;
    wash.t = 0;
    wash.left = -1;
    emit('bluebeary:wash', { phase: 'start', duration: WASH_TIME });
    return true;
  }
  function stopWash(cancelled) {
    if (!wash.running) return;
    wash.running = false;
    wash.angle = wrapPi(wash.angle);
    if (cancelled) { emit('bluebeary:wash', { phase: 'cancel' }); return; }
    wash.fluffy = 1;
    wash.dizzy = 1;
    wash.done = 3.5;
    sparkT = 2.8;
    emit('bluebeary:wash', { phase: 'end' });
  }

  // ---------- picking him up ----------
  function setHover(kind) {
    if (kind === hoverKind) return;
    hoverKind = kind;
    document.documentElement.classList.toggle('over-bear', kind === 'bear' || kind === 'nose' || kind === 'wash');
    api.onHover?.(kind);
  }
  function beginCarry(x, y) {
    if (carrying || washT > 0.5 || S.s < 40) return;
    carrying = true;
    carry.dx = S.x - x;
    carry.dy = S.y - y;
    carry.s = S.s;
    document.documentElement.classList.add('carrying');
    setHover('carry');
    emit('bluebeary:grab');
  }
  function endCarry() {
    if (!carrying) return;
    carrying = false;
    released = true;
    document.documentElement.classList.remove('carrying');
    if (touchBlock) { window.removeEventListener('touchmove', touchBlock); touchBlock = null; }
    setHover(null);
    emit('bluebeary:release');
  }

  const isUI = (el) => el && el.closest && el.closest('a,button,input,label,textarea,select,.hotspot');
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      // follow the cursor only once it has genuinely moved (a lone synthetic move at 0,0 doesn't count)
      if (!mouseSeen) mouseSeen = { x: e.clientX, y: e.clientY };
      else if (Math.abs(e.clientX - mouseSeen.x) + Math.abs(e.clientY - mouseSeen.y) > 3) mouse.active = true;
    } else mouse.active = false;
    if (press && !carrying && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 7) {
      press.moved = true;
      if (e.pointerType === 'mouse' && !press.drum) beginCarry(press.x, press.y);
    }
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    if (e.pointerType !== 'mouse') return;
    let kind = null;
    if (carrying) kind = 'carry';
    else if (!isUI(e.target)) {
      if (washT > 0.5) kind = !wash.running && drumHit(e.clientX, e.clientY) ? 'wash' : null;
      else if (hit(e.clientX, e.clientY)) {
        const n = project(anchors.boop);
        kind = Math.hypot(e.clientX - n.x, e.clientY - n.y) < S.s * 0.075 ? 'nose' : 'bear';
      }
    }
    setHover(kind);
  }, { passive: true });
  window.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || isUI(e.target)) return;
    const inDrum = washT > 0.5;
    if (inDrum ? !drumHit(e.clientX, e.clientY) : !hit(e.clientX, e.clientY)) return;
    press = { x: e.clientX, y: e.clientY, t: e.timeStamp, moved: false, drum: inDrum };
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    if (e.pointerType === 'mouse') e.preventDefault(); // no text selection while playing with him
    else if (!inDrum) {
      // touch: press and hold to pick him up, so an ordinary swipe still scrolls the page
      clearTimeout(lpTimer);
      lpTimer = setTimeout(() => {
        if (!press || press.moved) return;
        touchBlock = (ev) => ev.preventDefault();
        window.addEventListener('touchmove', touchBlock, { passive: false });
        beginCarry(press.x, press.y);
        try { navigator.vibrate?.(12); } catch (err) { /* not supported */ }
      }, 340);
    }
  });
  const end = (e) => {
    clearTimeout(lpTimer);
    if (carrying) endCarry();
    else if (press && !press.moved && e.type === 'pointerup' && e.timeStamp - press.t < 600) {
      if (press.drum) startWash();
      else {
        const n = project(anchors.boop);
        hug(Math.hypot(e.clientX - n.x, e.clientY - n.y) < S.s * 0.075, e.clientX, e.clientY);
      }
    }
    press = null;
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  window.addEventListener('blur', () => { if (carrying) endCarry(); press = null; });

  function feedOccluders(scl) {
    for (let i = 0; i < occ.length; i++) {
      occ[i].o.getWorldPosition(v3);
      U.uOcc.value[i].set(v3.x, v3.y, v3.z - DIST, occ[i].r * scl);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const raw = now - last;
    const dt = Math.min(0.05, Math.max(0.001, raw / 1000));
    last = now;
    if (document.hidden) return;
    t += dt;
    const upp = visH / vh;

    // ---- where should he be?
    let W = 0, cx = 0, cy = 0, size = 0, ry = 0, washW = 0;
    const ryK = vw > 860 ? 1 : 0.25;
    let washRect = null;
    for (const sl of slots) {
      const r = sl.el.getBoundingClientRect();
      sl.w = 0;
      if (r.width < 2 || r.height < 2) continue;
      let ccx = r.left + r.width / 2;
      let ccy = r.top + r.height / 2;
      let sz = Math.min(r.height, r.width * 1.04) * sl.fit;
      if (sl.scene === 'wash') {
        const mpx = Math.min(r.height / WASH_H, r.width / WASH_W) * sl.fit;
        washRect = { cx: ccx, cy: ccy, mpx, on: r.bottom > -80 && r.top < vh + 80 };
        ccy -= DRUM_Y * mpx; // the drum sits a little below the middle of the machine
        sz = 0.52 * DRUM_R * mpx * 3.7;
      }
      const vis = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)) / Math.min(r.height, vh);
      const w = vis * vis;
      if (w <= 0) continue;
      sl.w = vis;
      W += w;
      cx += w * ccx;
      cy += w * ccy;
      size += w * sz;
      ry += w * sl.ry * ryK;
      if (sl.scene === 'wash') washW = w;
    }
    lastWash = washRect;
    const visible = W > 0.0005;
    const washGoal = visible && !carrying ? smooth(0.7, 0.97, washW / W) : 0;
    washT += (washGoal - washT) * (1 - Math.exp(-dt * 6));
    if (wash.running && washT < 0.5) stopWash(true);

    // ---- position: a soft spring, so he lands with a bounce and can be carried and thrown
    const ks = 1 - Math.exp(-dt * 6);
    let tx = S.x, ty = S.y, ts = 0, tr = S.ry;
    if (visible) { tx = cx / W; ty = cy / W; ts = size / W; tr = ry / W; }
    if (released) { released = false; airborne = visible && S.y < ty - 24; }
    if (carrying) { tx = mouse.x + carry.dx; ty = mouse.y + carry.dy; ts = carry.s * 1.05; tr = 0; }
    const hasTarget = visible || carrying;
    const px = S.x;
    const py = S.y;
    if (hasTarget) {
      if (!S.init) {
        // first entrance: he drops in from above
        S.init = true;
        S.x = tx;
        S.y = reduce ? ty : ty - vh * 0.8;
        S.s = ts;
        S.ry = tr;
        airborne = !reduce;
        seen = 0;
      }
      const k = carrying ? 300 : 130;
      const c = carrying ? 26 : 15;
      S.vx += ((tx - S.x) * k - S.vx * c) * dt;
      S.vy += ((ty - S.y) * k - S.vy * c) * dt;
      S.x += S.vx * dt;
      S.y += S.vy * dt;
      S.ry += (tr - S.ry) * ks;
      if (airborne && !carrying && S.y >= ty && S.vy > 0) {
        airborne = false;
        const v = clamp(S.vy / vh, 0, 3);
        squashV += 2.5 + v * 3.2;
        S.vy *= -0.22;
        emit('bluebeary:land', { v });
      }
    } else {
      S.vx = 0;
      S.vy = 0;
    }
    S.s += ((hasTarget ? ts : 0) - S.s) * ks;
    if (seen >= 0) seen += dt;

    const washerOn = !!washRect && washRect.on;
    if (!hasTarget && S.s < 3 && !washerOn) {
      if (solve.on) endSolve(true);
      if (!cleared) { renderer.clear(); cleared = true; }
      if (hot) hot.layer.classList.remove('on');
      api.onFrame?.({ x: S.x, y: S.y, s: 0, show: false });
      return;
    }
    cleared = false;

    // quality governor: if frames are slow, trade a little resolution / fur density for smoothness
    if (!lockHQ && raw < 250 && ++gFrames > 14) {
      gAcc += raw;
      if (++gN >= 20) {
        if (gAcc / gN > 30 && level < LEVELS.length - 1) { level++; applyLevel(); gFrames = 4; }
        gAcc = 0;
        gN = 0;
      }
    }

    // ---- secondary motion from how fast he is moving
    const vx = (S.x - px) / dt / vh;
    const vy = (S.y - py) / dt / vh;
    const flopTarget = reduce ? 0 : clamp(-vx * (carrying ? 1.5 : 0.9), -1.1, 1.1);
    flopV += ((flopTarget - flop) * 90 - flopV * 9) * dt;
    flop += flopV * dt;
    lift += ((reduce ? 0 : clamp(vy * 0.45, -0.12, 0.9)) - lift) * (1 - Math.exp(-dt * 8));

    squashV += (-squash * 170 - squashV * 10) * dt;
    squash += squashV * dt;
    headSqV += (-headSq * 220 - headSqV * 12) * dt;
    headSq += headSqV * dt;
    const stretch = carrying ? clamp(Math.abs(vy) * 0.05, 0, 0.14) : 0;
    squish.scale.set(1 + squash * 0.14 - stretch * 0.5, 1 - squash * 0.2 + stretch, 1 + squash * 0.14 - stretch * 0.5);
    headG.scale.set(1 + headSq * 0.1, 1 - headSq * 0.14, 1 + headSq * 0.1);

    // ---- night
    nightT += ((night ? 1 : 0) - nightT) * (1 - Math.exp(-dt * 3));
    U.uSky.value.lerpColors(PAL.day.sky, PAL.night.sky, nightT);
    U.uGround.value.lerpColors(PAL.day.ground, PAL.night.ground, nightT);
    U.uKey.value.lerpColors(PAL.day.key, PAL.night.key, nightT);
    U.uRim.value.lerpColors(PAL.day.rim, PAL.night.rim, nightT);
    hemi.intensity = lerp(2.5, 0.7, nightT);
    sun.intensity = lerp(2.3, 1.1, nightT);
    sun.color.lerpColors(PAL.day.key, PAL.night.key, nightT);

    // ---- factoring: think, solve, celebrate
    if (solve.on) {
      solve.t += Math.min(raw / 1000, 0.25);
      if (carrying || washT > 0.5) endSolve(true);
      else if (solve.phase === 'think') {
        solve.scrT -= Math.min(raw / 1000, 0.25);
        if (solve.scrT < 0) { solve.scrT = 0.3 + Math.random() * 0.25; emit('bluebeary:solve', { phase: 'scribble' }); }
        if (solve.t > SOLVE.think) {
          solve.phase = 'eureka';
          solve.el.classList.add('solved');
          squashV += 4;
          const c = project(anchors.crown);
          if (!reduce) mathBurst(c.x, c.y, 14);
          emit('bluebeary:solve', { phase: 'solved' });
        }
      } else if (solve.phase === 'eureka' && solve.t > SOLVE.eureka) solve.phase = 'hold';
      else if (solve.phase === 'hold' && solve.t > SOLVE.out) {
        solve.phase = 'out';
        for (const el of [solve.el, ...solve.dots]) el.classList.add('out');
      } else if (solve.phase === 'out' && solve.t > SOLVE.end) endSolve(false);
    }

    // ---- which trick is he doing?
    const active = washT > 0.5 ? 'tuck' : carrying ? 'dangle'
      : solve.phase === 'think' ? 'factor' : solve.phase === 'eureka' ? 'eureka' : night ? 'nap' : pose;
    const tp = POSES[active] || POSES.rest;
    const open = 0.82 - love * 0.34;
    const kq = 1 - Math.exp(-dt * 7);
    for (const key in P) {
      const goal = tp[key] ?? (key === 'az' ? open : POSE_DEFAULT[key]);
      P[key] += (goal - P[key]) * kq;
    }

    // ---- wash cycle
    if (wash.running) {
      wash.t += dt;
      const u = wash.t;
      let w = 0;
      if (u > 0.5 && u < 2.75) w = 7.5 * smooth(0.5, 1.3, u) * (1 - smooth(2.3, 2.75, u));
      else if (u > 3.1 && u < 5.35) w = -7.5 * smooth(3.1, 3.9, u) * (1 - smooth(4.9, 5.35, u));
      wash.omega += (w - wash.omega) * (1 - Math.exp(-dt * 6));
      wash.angle += wash.omega * dt;
      if (u > 5.35) wash.angle += (Math.round(wash.angle / (Math.PI * 2)) * Math.PI * 2 - wash.angle) * (1 - Math.exp(-dt * 7));
      wash.suds += (1 - wash.suds) * (1 - Math.exp(-dt * 2.5));
      const left = Math.max(0, Math.ceil(WASH_TIME - u));
      if (left !== wash.left) { wash.left = left; emit('bluebeary:wash', { phase: 'tick', left }); }
      if (u >= WASH_TIME) stopWash(false);
    } else {
      wash.omega *= Math.exp(-dt * 5);
      wash.angle += wash.omega * dt;
      wash.angle += (0 - wash.angle) * (1 - Math.exp(-dt * 4));
      wash.suds += (0.3 - wash.suds) * (1 - Math.exp(-dt * 0.9));
    }
    wash.fluffy = Math.max(0, wash.fluffy - dt / 32);
    wash.dizzy = Math.max(0, wash.dizzy - dt / 2.4);
    wash.done = Math.max(0, wash.done - dt);
    const fling = Math.min(1, Math.abs(wash.omega) / 7) * washT;

    // ---- look at the pointer
    let ty_ = Math.sin(t * 0.6) * 0.16;
    let tp_ = Math.sin(t * 0.43) * 0.05;
    if (active === 'nap') { ty_ = 0.12; tp_ = 0.02; }
    else if (active === 'factor') { ty_ = -0.12 + Math.sin(t * 0.7) * 0.08; tp_ = -0.2; }
    else if (washT > 0.5) { ty_ = 0; tp_ = 0; }
    else if (mouse.active && !reduce && !carrying) {
      ty_ = clamp(((mouse.x - S.x) / vw) * 2.2, -0.62, 0.62);
      tp_ = clamp(((mouse.y - (S.y - S.s * 0.22)) / vh) * 1.5, -0.35, 0.42);
    }
    const kl = 1 - Math.exp(-dt * 5);
    yaw += (ty_ - yaw) * kl;
    pitch += (tp_ - pitch) * kl;
    turnSm += (turn - turnSm) * (1 - Math.exp(-dt * 4));

    // ---- pose the whole bear
    const scl = Math.max((S.s * upp) / 3.7, 0.0001);
    U.uBearScale.value = scl;
    U.uFluff.value = 1 + wash.fluffy * 0.5;
    root.visible = S.s >= 3;
    root.scale.setScalar(scl);
    const hop = (Math.abs(Math.sin(t * 6)) * 0.09 * P.dance + Math.abs(Math.sin(t * 5.2)) * 0.07 * P.bounce) * scl;
    root.position.set((S.x - vw / 2) * upp, -(S.y - vh / 2) * upp - 0.16 * scl + hop, 0);
    root.rotation.set(
      (0.14 + pitch * 0.15 + P.lean) * (1 - washT * 0.6),
      (S.ry + yaw * 0.32 + turnSm) * (1 - washT),
      -flop * (carrying ? 0.5 : 0.22) + Math.sin(t * 6) * 0.1 * P.dance
    );
    tum.rotation.z = (wrapPi(wash.angle) + (wash.running ? 0 : Math.sin(t * 0.9) * 0.2)) * washT;

    const br = Math.sin(t * (active === 'nap' ? 1.15 : 2.0)) * 0.013;
    body.scale.set(1 + br, 1 + br * 0.5, 1 + br * 1.6);
    headG.position.y = 0.1 + br * 0.9;
    headG.rotation.set(
      pitch * 0.7 + love * 0.07 + P.hp,
      yaw * 0.72,
      -flop * 0.35 + love * 0.1 + Math.sin(t * 0.9) * 0.014 + P.hr + Math.sin(t * 6 + 1) * 0.1 * P.dance + Math.sin(t * 8) * 0.24 * wash.dizzy
        + Math.sin(t * 1.7) * 0.05 * P.think
    );
    ears.forEach((e, i) => {
      e.rotation.z = e.userData.rz + Math.sin(t * 22 + i * 2.1) * 0.2 * P.ears * (0.5 + 0.5 * Math.sin(t * 2.4));
    });

    // arms rest open, like he is waiting for a hug, and wrap forward when he gets one
    const wave = reduce || active !== 'rest' ? 0 : smooth(0.95, 1.4, seen) * (1 - smooth(3.2, 3.8, seen));
    const squeeze = clamp(squash, -0.25, 1) * (1 - washT) + P.beckon * (0.5 - 0.5 * Math.cos(t * 2.6)) * 0.62;
    arms.forEach((a, i) => {
      const sx = i ? 1 : -1;
      let z = sx * (P.az - squeeze * 0.7 + fling * 0.9) + flop * 0.9 + sx * lift * 0.6 + Math.sin(t * 1.4 + i * 2) * 0.035
        + sx * Math.sin(t * 6 + i * Math.PI) * 0.5 * P.dance + sx * Math.sin(t * 5.2) * 0.12 * P.bounce;
      let x = P.ax - squeeze * 0.75;
      if (i === 1 && wave > 0) { z = lerp(z, 2.35 + Math.sin(t * 10) * 0.26, wave); x = lerp(x, 0.12, wave); }
      if (P.think > 0.001) {
        const tap = i ? Math.sin(t * 6.5) * 0.05 * (0.5 + 0.5 * Math.sin(t * 1.2)) : 0; // drumming on his chin
        x = lerp(x, THINK[i].x + tap, P.think);
        z = lerp(z, THINK[i].z, P.think);
      }
      a.rotation.set(x, 0, z);
    });
    legs.forEach((l, i) => {
      const sx = i ? 1 : -1;
      const swing = carrying ? Math.sin(t * 3 + i * 1.7) * 0.08 - clamp(vy, -1, 1) * 0.2 : 0;
      l.rotation.set(P.legs + lift * 0.3 + Math.sin(t * 1.1 + i) * 0.02 + swing - fling * 0.3, 0, sx * (0.3 + love * 0.08 + fling * 0.25) + flop * 0.5);
    });

    // blink / sleep / squint in the spin cycle
    let lid = 1;
    if (P.eyes < 0.5) lid = 0.1;
    else {
      blinkT -= dt;
      if (blinkT < 0) { blinkP = 0.16; blinkT = 2.4 + Math.random() * 3.6; }
      if (blinkP > 0) { blinkP -= dt; lid = 1 - Math.sin((1 - Math.max(blinkP, 0) / 0.16) * Math.PI) * 0.92; }
      lid = Math.min(lid, 1 - fling * 0.8);
    }
    if (P.think > 0.5) lid = Math.min(lid, 0.62);
    lid *= 1 + 0.16 * P.bounce;
    eyes.forEach((e) => { e.scale.y = EYE[1] * lid; });

    shadow.material.opacity += ((1 - washT) * (carrying ? 0.3 : 1) - shadow.material.opacity) * kl;
    feedOccluders(scl);

    // ---- the washer follows its own slot on the page
    washer.group.visible = washerOn;
    if (washerOn) {
      const ms = washRect.mpx * upp;
      const shake = Math.min(1, Math.abs(wash.omega) / 6);
      washer.group.position.set(
        (washRect.cx - vw / 2) * upp + Math.sin(t * 41) * 0.014 * ms * shake,
        -(washRect.cy - vh / 2) * upp + Math.sin(t * 53) * 0.01 * ms * shake,
        0
      );
      washer.group.scale.setScalar(ms);
      const lx = mouse.active ? clamp((mouse.x - washRect.cx) / vw, -0.5, 0.5) : 0;
      const ly = mouse.active ? clamp((mouse.y - washRect.cy) / vh, -0.5, 0.5) : 0;
      wLook.x += (lx - wLook.x) * kl;
      wLook.y += (ly - wLook.y) * kl;
      washer.group.rotation.set(0.03 + wLook.y * 0.16, -0.1 + wLook.x * 0.3, Math.sin(t * 37) * 0.006 * shake);
      const label = wash.running ? `0:0${Math.max(0, wash.left)}` : wash.done > 0 ? 'FLUFFY' : 'READY';
      washer.update(dt, { angle: wash.angle, omega: wash.omega, suds: wash.suds, running: wash.running, label });
    }

    // ---- little overlays
    if (active === 'nap' && S.s > 60) {
      zT -= dt;
      if (zT < 0) { zT = 1.5; spawn('zzz', S.x + S.s * 0.16, S.y - S.s * 0.42, 'z'); }
    }
    if (active === 'factor' && S.s > 60 && !reduce) {
      ponderT -= dt;
      if (ponderT < 0) {
        ponderT = 0.8 + Math.random() * 0.5;
        const side = Math.random() < 0.5 ? -1 : 1;
        const c = project(anchors.crown);
        const m = spawn('ponder', c.x + side * S.s * (0.26 + Math.random() * 0.1), c.y + S.s * 0.1, solve.on ? ['?', '÷', '×', '√', '?'][(Math.random() * 5) | 0] : '?');
        if (m) {
          m.style.setProperty('--dx', (side * (12 + Math.random() * 22)).toFixed(0) + 'px');
          m.style.setProperty('--r', (side * (6 + Math.random() * 14)).toFixed(0) + 'deg');
        }
      }
    }
    if (solve.on && solve.el) {
      const c = project(anchors.crown);
      const w = solve.w;
      const h = solve.h;
      const TOP = 72;
      const EDGE = 10;
      const STAMP = 14; // the Q.E.D. stamp hangs over the top-right corner
      const headR = S.s * 0.3;
      const place = (m) => {
        let x = c.x - w * 0.5 + S.s * 0.05;
        let y = c.y - S.s * 0.1 - h;
        if (m === 'right') { x = c.x + headR + S.s * 0.06; y = c.y + S.s * 0.14 - h; }
        if (m === 'left') { x = c.x - headR - S.s * 0.06 - w; y = c.y + S.s * 0.14 - h; }
        return [clamp(x, EDGE, Math.max(EDGE, vw - w - EDGE - STAMP)), clamp(y, TOP, Math.max(TOP, vh - h - EDGE))];
      };
      const cover = ([x, y]) => Math.max(0, Math.min(x + w, c.x + headR) - Math.max(x, c.x - headR)) * Math.max(0, Math.min(y + h, c.y + headR * 2) - Math.max(y, c.y - 6));
      const MODES = ['above', 'right', 'left'];
      if (!solve.mode) {
        // start wherever the bubble covers the least of him (ties go to the first choice)
        let best = Infinity;
        for (const m of MODES) {
          const a = cover(place(m)) * (m === 'above' ? 1 : 1.15);
          if (a < best - 1) { best = a; solve.mode = m; }
        }
      } else {
        // if he moves underneath it (sitting up from a nap, say), drift somewhere clearer
        const cur = cover(place(solve.mode));
        if (cur > 600) {
          for (const m of MODES) if (m !== solve.mode && cover(place(m)) < cur * 0.5) { solve.mode = m; break; }
        }
      }
      const mode = solve.mode;
      const [gx, gy] = place(mode);
      if (!solve.pos) solve.pos = [gx, gy];
      else {
        const k = 1 - Math.exp(-dt * 9);
        solve.pos[0] += (gx - solve.pos[0]) * k;
        solve.pos[1] += (gy - solve.pos[1]) * k;
      }
      const [bx, by] = solve.pos;
      solve.el.style.translate = `${bx.toFixed(1)}px ${by.toFixed(1)}px`;
      // the little thought-trail circles, from the bubble back to his head
      const from = mode === 'above' ? [bx + w * 0.5, by + h] : mode === 'right' ? [bx + 20, by + h - 4] : [bx + w - 20, by + h - 4];
      const to = mode === 'above' ? [c.x + S.s * 0.03, c.y] : [c.x + (mode === 'right' ? 1 : -1) * headR * 0.72, c.y + S.s * 0.15];
      const room = Math.hypot(to[0] - from[0], to[1] - from[1]) > 30 && (mode !== 'above' || from[1] < to[1] - 10);
      solve.dots.forEach((d, i) => {
        const k = i ? 0.72 : 0.38;
        d.style.translate = `${lerp(from[0], to[0], k).toFixed(1)}px ${lerp(from[1], to[1], k).toFixed(1)}px`;
        d.style.opacity = room ? '' : '0';
      });
    }
    if (sparkT > 0) {
      sparkT -= dt;
      sparkAcc += dt;
      if (sparkAcc > 0.08) {
        sparkAcc = 0;
        const sp = spawn('spark', S.x + (Math.random() - 0.5) * S.s * 1.1, S.y + (Math.random() - 0.5) * S.s * 1.1);
        if (sp) sp.style.setProperty('--s', (0.6 + Math.random() * 1.1).toFixed(2));
      }
    }
    if (hot) {
      const on = !!hotSlot && hotSlot.w > 0.72 && S.s > 60 && !carrying;
      hot.layer.classList.toggle('on', on);
      if (on) {
        const zc = root.position.z;
        for (const it of hot.items) {
          const p = project(anchors[it.key]);
          it.el.style.translate = `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`;
          it.el.classList.toggle('back', p.z < zc + 0.1 * scl);
        }
      }
    }
    api.onFrame?.({ x: S.x, y: S.y, s: S.s, show: root.visible && washT < 0.5 });

    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  // A studio portrait of him, rendered off-screen (used on the certificate).
  function portrait(size = 512) {
    try {
      const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
      rt.texture.colorSpace = THREE.SRGBColorSpace;
      const keep = {
        pos: root.position.clone(), rot: root.rotation.clone(), sc: root.scale.x, tum: tum.rotation.z,
        aspect: camera.aspect, wv: washer.group.visible, sv: shadow.visible, rv: root.visible, bs: U.uBearScale.value,
      };
      const sc2 = 1.62;
      root.visible = true;
      root.position.set(0, -0.42, 0);
      root.rotation.set(0.1, -0.16, 0);
      root.scale.setScalar(sc2);
      tum.rotation.z = 0;
      U.uBearScale.value = sc2;
      washer.group.visible = false;
      shadow.visible = false;
      eyes.forEach((e) => { e.scale.y = EYE[1]; });
      camera.aspect = 1;
      camera.updateProjectionMatrix();
      feedOccluders(sc2);
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, camera);
      const buf = new Uint8Array(size * size * 4);
      renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
      renderer.setRenderTarget(null);
      root.position.copy(keep.pos);
      root.rotation.copy(keep.rot);
      root.scale.setScalar(keep.sc);
      root.visible = keep.rv;
      tum.rotation.z = keep.tum;
      U.uBearScale.value = keep.bs;
      washer.group.visible = keep.wv;
      shadow.visible = keep.sv;
      camera.aspect = keep.aspect;
      camera.updateProjectionMatrix();
      rt.dispose();
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      const img = g.createImageData(size, size);
      const row = size * 4;
      for (let y = 0; y < size; y++) img.data.set(buf.subarray((size - 1 - y) * row, (size - y) * row), y * row);
      g.putImageData(img, 0, 0);
      return c;
    } catch (e) {
      return null;
    }
  }

  // ?debug exposes a read-only peek at his state (handy for tests)
  if (/[?&]debug\b/.test(location.search)) {
    window.__bear = { S, P, wash, get press() { return press; }, get washT() { return washT; }, get carrying() { return carrying; }, get seen() { return seen; }, get level() { return level; }, get pose() { return pose; }, THINK, solve };
  }
  Object.assign(api, {
    hug: () => hug(false),
    wave: () => { seen = 0.6; },
    setTurn: (v) => { turn = v || 0; },
    setNight: (v) => { night = !!v; },
    setPose: (name) => { pose = POSES[name] ? name : 'rest'; },
    solve: (prob) => startSolve(prob),
    startWash,
    portrait,
    // is he sitting calmly in the open (a good moment for a portrait)?
    isCalm: () => S.init && !carrying && !airborne && washT < 0.05 && seen > 4.2 && pose === 'rest' && !solve.on && !night && Math.abs(squash) < 0.02,
    setLove: (v) => {
      love = clamp(v, 0, 1);
      furCol.value.lerpColors(PAL.fur[0], PAL.fur[1], love);
      mintCol.value.lerpColors(PAL.mint[0], PAL.mint[1], love);
      creamCol.value.lerpColors(PAL.cream[0], PAL.cream[1], love);
      noseCol.value.lerpColors(PAL.nose[0], PAL.nose[1], love);
      U.uWorn.value = love;
      for (const m of furParts) m.material.uniforms.uLen.value = m.userData.len * (1 - 0.25 * love);
    },
  });
  return api;
}
