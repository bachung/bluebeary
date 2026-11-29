// A small pastel washing machine with a real porthole: the bear tumbles inside the drum,
// behind the glass, with suds.
import * as THREE from 'three';

export const WASH_W = 3.3;
export const WASH_H = 3.9;
export const DRUM_R = 1.06; // porthole radius
export const DRUM_Y = -0.3; // drum centre, relative to the machine centre
const D = 1.8; // depth

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

export function createWasher() {
  const group = new THREE.Group();
  const std = (color, roughness = 0.55, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });

  // --- cabinet: a rounded slab with a hole straight through it
  const w = WASH_W / 2;
  const h = WASH_H / 2;
  const r = 0.32;
  const shape = new THREE.Shape();
  shape.moveTo(-w + r, -h);
  shape.lineTo(w - r, -h);
  shape.quadraticCurveTo(w, -h, w, -h + r);
  shape.lineTo(w, h - r);
  shape.quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(-w + r, h);
  shape.quadraticCurveTo(-w, h, -w, h - r);
  shape.lineTo(-w, -h + r);
  shape.quadraticCurveTo(-w, -h, -w + r, -h);
  const hole = new THREE.Path();
  hole.absarc(0, DRUM_Y, DRUM_R, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const cabGeo = new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 5, curveSegments: 48 });
  cabGeo.translate(0, 0, -D / 2);
  const cabinet = new THREE.Mesh(cabGeo, [std('#fbf8f2', 0.5), std('#e9e5dd', 0.6)]);
  group.add(cabinet);
  const FRONT = D / 2 + 0.07;

  // --- drum: perforated steel wall that spins, plus a back plate
  const steel = canvasTex(256, 64, (g, W, H) => {
    g.fillStyle = '#c3cee2';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#7f8ea9';
    for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) {
      g.beginPath();
      g.arc(x * 16 + (y % 2 ? 8 : 0) + 4, y * 16 + 8, 2.6, 0, 7);
      g.fill();
    }
    // three lifter paddles
    g.fillStyle = '#e4eaf5';
    for (let i = 0; i < 3; i++) g.fillRect(i * (W / 3) + 10, 0, 14, H);
  }, [1, 1]);
  const drum = new THREE.Mesh(
    new THREE.CylinderGeometry(DRUM_R - 0.004, DRUM_R - 0.004, D - 0.3, 64, 1, true),
    std('#ffffff', 0.4, { map: steel, side: THREE.BackSide })
  );
  drum.rotation.x = Math.PI / 2;
  drum.position.set(0, DRUM_Y, 0);
  group.add(drum);
  const backTex = canvasTex(256, 256, (g, W) => {
    const c = W / 2;
    const gr = g.createRadialGradient(c, c, 10, c, c, c);
    gr.addColorStop(0, '#aebbd3');
    gr.addColorStop(1, '#7c8ba8');
    g.fillStyle = gr;
    g.fillRect(0, 0, W, W);
    g.strokeStyle = 'rgba(255,255,255,.35)';
    g.lineWidth = 6;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      g.beginPath();
      g.moveTo(c, c);
      g.lineTo(c + Math.cos(a) * c, c + Math.sin(a) * c);
      g.stroke();
    }
    g.fillStyle = '#dfe6f2';
    g.beginPath();
    g.arc(c, c, 16, 0, 7);
    g.fill();
  });
  const back = new THREE.Mesh(new THREE.CircleGeometry(DRUM_R, 56), std('#ffffff', 0.6, { map: backTex }));
  back.position.set(0, DRUM_Y, -D / 2 + 0.16);
  group.add(back);

  // --- door: chunky ring + glass
  const ring = new THREE.Mesh(new THREE.TorusGeometry(DRUM_R + 0.14, 0.16, 28, 80), std('#abc6f0', 0.35));
  ring.position.set(0, DRUM_Y, FRONT + 0.02);
  group.add(ring);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(DRUM_R + 0.005, 0.045, 14, 80), std('#eef2fa', 0.3));
  lip.position.set(0, DRUM_Y, FRONT + 0.09);
  group.add(lip);
  const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.16), std('#96b3e4', 0.4));
  hinge.position.set(-(DRUM_R + 0.3), DRUM_Y, FRONT + 0.02);
  group.add(hinge);
  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.34, 6, 14), std('#eef2fa', 0.3));
  handle.position.set(DRUM_R + 0.14, DRUM_Y, FRONT + 0.17);
  group.add(handle);
  const glassTex = canvasTex(256, 256, (g, W) => {
    const c = W / 2;
    const gr = g.createRadialGradient(c, c, c * 0.3, c, c, c);
    gr.addColorStop(0, 'rgba(190,215,255,0.03)');
    gr.addColorStop(0.8, 'rgba(165,195,240,0.16)');
    gr.addColorStop(1, 'rgba(120,160,225,0.42)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(c, c, c, 0, 7);
    g.fill();
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(255,255,255,0.62)';
    g.lineWidth = 11;
    g.beginPath();
    g.arc(c, c, c * 0.76, -2.75, -2.0);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.4)';
    g.lineWidth = 7;
    g.beginPath();
    g.arc(c, c, c * 0.76, -1.82, -1.62);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(c, c, c * 0.84, 0.5, 1.15);
    g.stroke();
  });
  const glass = new THREE.Mesh(new THREE.CircleGeometry(DRUM_R + 0.02, 64), new THREE.MeshBasicMaterial({ map: glassTex, transparent: true, depthWrite: false }));
  glass.position.set(0, DRUM_Y, FRONT + 0.03);
  glass.renderOrder = 6;
  group.add(glass);

  // --- control strip: dial, display, two buttons
  const Y = h - 0.52;
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(WASH_W - 0.62, 0.56), std('#eaf0fa', 0.5));
  strip.position.set(0, Y, FRONT + 0.004);
  group.add(strip);
  const dial = new THREE.Group();
  dial.position.set(-1.02, Y, FRONT);
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.14, 36), std('#abc6f0', 0.35));
  knob.rotation.x = Math.PI / 2;
  knob.position.z = 0.07;
  dial.add(knob);
  const notch = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.15, 0.03), std('#ffffff', 0.4));
  notch.position.set(0, 0.1, 0.15);
  dial.add(notch);
  group.add(dial);
  const dispCanvas = document.createElement('canvas');
  dispCanvas.width = 256;
  dispCanvas.height = 96;
  const dispTex = new THREE.CanvasTexture(dispCanvas);
  dispTex.colorSpace = THREE.SRGBColorSpace;
  const display = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.34), new THREE.MeshBasicMaterial({ map: dispTex }));
  display.position.set(0.02, Y, FRONT + 0.012);
  group.add(display);
  let shown = null;
  function setDisplay(text, live) {
    const key = text + (live ? '1' : '0');
    if (key === shown) return;
    shown = key;
    const g = dispCanvas.getContext('2d');
    g.fillStyle = live ? '#16324a' : '#22384d';
    g.fillRect(0, 0, 256, 96);
    g.fillStyle = live ? '#b9f3c6' : '#9fc0e6';
    g.font = '700 46px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 128, 51);
    dispTex.needsUpdate = true;
  }
  setDisplay('READY', false);
  const btnGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.08, 24);
  const buttons = ['#c1e2ae', '#f4b6b0'].map((c, i) => {
    const b = new THREE.Mesh(btnGeo, std(c, 0.4));
    b.rotation.x = Math.PI / 2;
    b.position.set(0.86 + i * 0.3, Y, FRONT + 0.04);
    group.add(b);
    return b;
  });

  // --- soft shadow on the "wall" behind the machine
  const shTex = canvasTex(128, 128, (g) => {
    // stacked translucent rounded rects = a soft blur that works in every browser
    g.fillStyle = 'rgba(30,50,80,.05)';
    for (let i = 0; i < 16; i++) {
      const inset = 6 + i * 1.6;
      const s = 128 - inset * 2;
      const rr = 22 - i * 0.6;
      g.beginPath();
      g.moveTo(inset + rr, inset);
      g.arcTo(inset + s, inset, inset + s, inset + s, rr);
      g.arcTo(inset + s, inset + s, inset, inset + s, rr);
      g.arcTo(inset, inset + s, inset, inset, rr);
      g.arcTo(inset, inset, inset + s, inset, rr);
      g.closePath();
      g.fill();
    }
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(WASH_W * 1.5, WASH_H * 1.42), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: 0.5 }));
  shadow.position.set(0.14, -0.2, -D / 2 - 0.25);
  shadow.renderOrder = -1;
  group.add(shadow);

  // --- suds
  const N = 46;
  const suds = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 12, 9),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6, depthWrite: false }),
    N
  );
  suds.frustumCulled = false;
  suds.renderOrder = 4;
  group.add(suds);
  let seed = 7;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const bub = Array.from({ length: N }, (_, i) => ({
    rest: -Math.PI / 2 + (i / (N - 1) - 0.5) * 2.3,
    a: -Math.PI / 2 + (i / (N - 1) - 0.5) * 2.3,
    r: 0.5 + rnd() * 0.44,
    z: -0.55 + rnd() * 1.2,
    size: 0.07 + rnd() * 0.12,
    drag: 0.55 + rnd() * 0.5,
    ph: rnd() * 6.28,
    th: rnd(), // how much soap it takes before this bubble shows up
  }));
  const m4 = new THREE.Matrix4();
  const q0 = new THREE.Quaternion();
  const v0 = new THREE.Vector3();
  const s0 = new THREE.Vector3();
  let time = 0;

  function update(dt, { angle, omega, suds: amount, running, label }) {
    time += dt;
    drum.rotation.y = angle;
    back.rotation.z = angle;
    dial.rotation.z = running ? -time * 1.4 : 0;
    buttons[0].position.z = FRONT + (running ? 0.015 : 0.04);
    setDisplay(label, running);
    const spin = Math.min(1, Math.abs(omega) / 5);
    for (let i = 0; i < N; i++) {
      const b = bub[i];
      // carried round by the drum while it spins, then slumps back to the bottom
      b.a += omega * b.drag * dt;
      const rest = b.rest + Math.sin(time * 1.3 + b.ph) * 0.12;
      let d = (rest - b.a) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      b.a += d * (1 - spin) * (1 - Math.exp(-dt * 3));
      const rr = (b.r + spin * (0.94 - b.r) * 0.6) * (DRUM_R - 0.16);
      const wob = 1 + Math.sin(time * 3 + b.ph) * 0.08;
      v0.set(Math.cos(b.a) * rr, DRUM_Y + Math.sin(b.a) * rr, b.z);
      const grow = Math.min(1, Math.max(0, (amount - b.th * 0.72) / 0.28));
      s0.setScalar(Math.max(0.0001, b.size * wob * grow));
      m4.compose(v0, q0, s0);
      suds.setMatrixAt(i, m4);
    }
    suds.instanceMatrix.needsUpdate = true;
  }

  return { group, update, ring };
}
