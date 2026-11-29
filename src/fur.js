// Plush rendering: shell-rendered velvet with a tileable 3D tuft texture, sewn-on colour
// patches, and soft shadows / ambient occlusion from neighbouring body parts.
import * as THREE from 'three';

export const N_OCC = 8;

export const VERT = /* glsl */ `
uniform float uLen;
uniform float uFluff;
uniform float uBearScale;
uniform float uShells;
uniform float uComb;
uniform vec3 uLightDir;
uniform vec4 uOcc[N_OCC];
uniform int uSelf;
uniform int uSelf2;
varying vec3 vObj;
varying vec3 vN;
varying vec3 vV;
varying float vH;
varying float vAO;
varying float vSh;
void main() {
  float h = float(gl_InstanceID) / (uShells - 1.0);
  vH = h;
  vObj = position;
  vec3 n = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);

  // occlusion + soft shadows from the neighbouring body parts (approximated as spheres)
  float ao = 1.0;
  float sh = 1.0;
  for (int i = 0; i < N_OCC; i++) {
    if (i == uSelf || i == uSelf2) continue;
    vec4 s = uOcc[i];
    vec3 dv = s.xyz - mv.xyz;
    float l = max(length(dv), 1e-4);
    float nl = dot(n, dv / l);
    float hh = max(l / s.w, 1.0);
    ao *= 1.0 - 0.5 * clamp(nl, 0.0, 1.0) / (hh * hh);
    float b = -dot(dv, uLightDir);
    float disc = b * b - (l * l - s.w * s.w);
    float t = -b - sqrt(max(disc, 0.0));
    if (t > 0.0) {
      float dd = sqrt(max(s.w * s.w - disc, 0.0)) - s.w;
      sh *= mix(0.45, 1.0, smoothstep(0.0, 1.0, 3.0 * dd / t));
    }
  }
  vAO = ao;
  vSh = max(sh, 0.32);

  // fibres lean with a slow "combed" swirl and droop a little under gravity
  vec3 comb = vec3(
    sin(position.y * 6.1 + position.z * 3.3),
    sin(position.z * 5.7 + position.x * 4.1),
    sin(position.x * 6.7 + position.y * 3.9));
  vec3 dir = normalize(n + (normalMatrix * comb) * uBearScale * uComb * h + vec3(0.0, -0.22, 0.0) * h);
  mv.xyz += dir * uLen * uFluff * uBearScale * h;
  vN = n;
  vV = mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;

export const FRAG = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uFur;
uniform vec3 uColor;
uniform vec3 uColor2;
uniform vec4 uPatch;
uniform vec2 uPatchMode;
uniform vec4 uTrim;
uniform float uDensity;
uniform float uWorn;
uniform vec3 uLightDir;
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec3 uKey;
uniform vec3 uRim;
varying vec3 vObj;
varying vec3 vN;
varying vec3 vV;
varying float vH;
varying float vAO;
varying float vSh;
void main() {
  // r: distance to the nearest tuft centre, g: that tuft's length, b: its tint
  vec4 f = texture(uFur, vObj * (uDensity / 8.0));
  float mott = textureLod(uFur, vObj * 0.55 + 0.37, 3.0).b;

  // applique patches (tummy, inner ears, foot pads): a second colour with a sewn-in edge
  float inPatch = 0.0;
  float stitch = 1.0;
  if (uPatchMode.x > 0.5) {
    bool sole = uPatchMode.x > 1.5;
    vec2 q = sole ? vObj.xz : vObj.xy;
    float side = sole ? -vObj.y - uPatchMode.y : vObj.z - uPatchMode.y;
    float e = length((q - uPatch.xy) / uPatch.zw);
    float on = step(0.0, side);
    inPatch = (1.0 - smoothstep(0.95, 1.0, e)) * on;
    stitch = mix(1.0, smoothstep(0.0, 0.085, abs(e - 0.975)), on);
  }

  float len = (0.45 + 0.55 * f.g) * mix(0.5, 1.0, stitch) * mix(1.0, 0.85, inPatch);
  len *= 1.0 - uWorn * 0.5 * (1.0 - smoothstep(0.38, 0.62, mott)); // loved bears go a little matted
  // the pile is trimmed short where the nose is sewn on, so it sits in a neat bed
  if (uTrim.w > 0.0) len *= mix(0.16, 1.0, smoothstep(uTrim.w * 0.72, uTrim.w * 1.15, length((vObj - uTrim.xyz) * vec3(1.0, 1.5, 1.0))));
  if (vH > 0.001) {
    if (vH >= len) discard;
    if (f.r * 0.9 > 0.76 * sqrt(1.0 - vH / len)) discard;
  }

  vec3 n = normalize(vN);
  vec3 v = normalize(-vV);
  float wrap = clamp((dot(n, uLightDir) + 0.55) / 1.55, 0.0, 1.0);
  float key = wrap * wrap * vSh;
  vec3 amb = mix(uGround, uSky, n.y * 0.5 + 0.5) * vAO;
  float root = mix(0.52, 1.0, pow(vH, 0.6)); // fibres shade each other near the roots

  vec3 base = mix(uColor, uColor2, inPatch);
  base *= 0.93 + 0.14 * f.b;
  base *= 1.0 + (mott - 0.5) * (0.2 + 0.55 * uWorn);
  base *= mix(0.88, 1.0, stitch);
  vec3 col = base * (amb * 0.64 + uKey * key * 0.62) * root;

  float fres = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.8);
  col += uRim * fres * (0.05 + 0.15 * vH) * (0.35 + 0.65 * key) * vAO; // velvet sheen on the tips
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

// Tileable 3D "tuft" field: jittered points on an 8x8x8 lattice, baked as a distance field.
export function makeFurTexture() {
  const N = 64;
  const CELLS = 8;
  const n3 = CELLS * CELLS * CELLS;
  const pts = new Float32Array(n3 * 5);
  let seed = 20020101;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < n3; i++) {
    const cx = i % CELLS;
    const cy = Math.floor(i / CELLS) % CELLS;
    const cz = Math.floor(i / (CELLS * CELLS));
    pts[i * 5] = cx + 0.5 + (rnd() - 0.5) * 0.82;
    pts[i * 5 + 1] = cy + 0.5 + (rnd() - 0.5) * 0.82;
    pts[i * 5 + 2] = cz + 0.5 + (rnd() - 0.5) * 0.82;
    pts[i * 5 + 3] = rnd();
    pts[i * 5 + 4] = rnd();
  }
  const data = new Uint8Array(N * N * N * 4);
  const vox = CELLS / N;
  let o = 0;
  for (let z = 0; z < N; z++) {
    const pz = (z + 0.5) * vox;
    const cz = Math.floor(pz);
    for (let y = 0; y < N; y++) {
      const py = (y + 0.5) * vox;
      const cy = Math.floor(py);
      for (let x = 0; x < N; x++) {
        const px = (x + 0.5) * vox;
        const cx = Math.floor(px);
        let best = 1e9;
        let bl = 0;
        let bt = 0;
        for (let dz = -1; dz <= 1; dz++) {
          const jz = cz + dz;
          const iz = (jz + CELLS) % CELLS;
          for (let dy = -1; dy <= 1; dy++) {
            const jy = cy + dy;
            const iy = (jy + CELLS) % CELLS;
            for (let dx = -1; dx <= 1; dx++) {
              const jx = cx + dx;
              const ix = (jx + CELLS) % CELLS;
              const i = ((iz * CELLS + iy) * CELLS + ix) * 5;
              const ex = pts[i] - ix + jx - px;
              const ey = pts[i + 1] - iy + jy - py;
              const ez = pts[i + 2] - iz + jz - pz;
              const d2 = ex * ex + ey * ey + ez * ez;
              if (d2 < best) { best = d2; bl = pts[i + 3]; bt = pts[i + 4]; }
            }
          }
        }
        data[o++] = Math.min(255, (Math.sqrt(best) / 0.9) * 255);
        data[o++] = bl * 255;
        data[o++] = bt * 255;
        data[o++] = 255;
      }
    }
  }
  const tex = new THREE.Data3DTexture(data, N, N, N);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

const AX = new THREE.Vector3(1, 0, 0);
const AY = new THREE.Vector3(0, 1, 0);

// Push every vertex of a unit sphere through fn(x, y, z, out) and rebuild smooth normals
// from the deformation itself (no seams, no faceting).
export function sculpt(fn, ws = 64, hs = 44) {
  const g = new THREE.SphereGeometry(1, ws, hs);
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const d = new THREE.Vector3();
  const t1 = new THREE.Vector3();
  const t2 = new THREE.Vector3();
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const q = new THREE.Vector3();
  const E = 0.006;
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    t1.crossVectors(Math.abs(d.y) > 0.995 ? AX : AY, d).normalize();
    t2.crossVectors(d, t1);
    fn(d.x, d.y, d.z, p0);
    q.copy(d).addScaledVector(t1, E).normalize();
    fn(q.x, q.y, q.z, p1);
    q.copy(d).addScaledVector(t2, E).normalize();
    fn(q.x, q.y, q.z, p2);
    p1.sub(p0);
    p2.sub(p0);
    p1.cross(p2);
    if (p1.lengthSq() < 1e-14) p1.copy(d);
    p1.normalize();
    pos.setXYZ(i, p0.x, p0.y, p0.z);
    nor.setXYZ(i, p1.x, p1.y, p1.z);
  }
  pos.needsUpdate = true;
  nor.needsUpdate = true;
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
