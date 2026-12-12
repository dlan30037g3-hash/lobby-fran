/* =============================================================
   cumple-lobby  —  motor del juego (Three.js r128)
   Isla flotante low-poly en primera persona.
   ============================================================= */
'use strict';

/* ---------------- Renderer / escena ---------------- */
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(SETTINGS.fov, innerWidth / innerHeight, 0.1, 900);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, SETTINGS.calidad));
renderer.shadowMap.enabled = SETTINGS.sombras;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

/* ---------------- Utilidades ---------------- */
let seed = 1337;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const rr = (a, b) => a + rnd() * (b - a);
const TAU = Math.PI * 2;
const timeU = { value: 0 };

const matCache = {};
function mat(color, opts) {
  const key = color + (opts ? JSON.stringify(opts) : '');
  if (!matCache[key]) {
    matCache[key] = new THREE.MeshPhongMaterial(Object.assign(
      { color, flatShading: true, shininess: 0, specular: 0x000000 }, opts || {}));
  }
  return matCache[key];
}
const vcMat = new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 0, specular: 0x000000 });
const swayMat = vcMat.clone();
swayMat.onBeforeCompile = sh => {
  sh.uniforms.uTime = timeU;
  sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
    `#include <begin_vertex>
     #ifdef USE_INSTANCING
       float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
     #else
       float ph = 0.0;
     #endif
     float sw = max(transformed.y - 0.9, 0.0);
     transformed.x += sin(uTime * 1.3 + ph) * 0.045 * sw;
     transformed.z += cos(uTime * 1.05 + ph) * 0.03 * sw;`);
};

const Mx = (x, y, z, rx, ry, rz, s) => {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0));
  const sc = Array.isArray(s) ? new THREE.Vector3(s[0], s[1], s[2]) : new THREE.Vector3(s || 1, s || 1, s || 1);
  return m.compose(new THREE.Vector3(x, y, z), q, sc);
};
/* Une varias geometrías con colores por vértice en una sola (más rápido) */
function merge(parts, jitter) {
  const P = [], C = [];
  const col = new THREE.Color();
  for (const p of parts) {
    let g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
    if (p.m) g.applyMatrix4(p.m);
    const pos = g.attributes.position.array;
    for (let i = 0; i < pos.length; i += 9) {
      col.set(p.c);
      const j = jitter === undefined ? 0.06 : jitter;
      const f = 1 + (rnd() - 0.5) * 2 * j;
      for (let k = 0; k < 9; k++) P.push(pos[i + k]);
      for (let k = 0; k < 3; k++) C.push(col.r * f, col.g * f, col.b * f);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  out.computeVertexNormals();
  return out;
}
function mesh(geo, color, parent, x, y, z, opts) {
  const m = new THREE.Mesh(geo, typeof color === 'number' ? mat(color) : color);
  m.position.set(x || 0, y || 0, z || 0);
  m.castShadow = !(opts && opts.noShadow); m.receiveShadow = true;
  (parent || scene).add(m);
  return m;
}
const box = (w, h, d, c, p, x, y, z, o) => mesh(new THREE.BoxGeometry(w, h, d), c, p, x, y, z, o);
const cyl = (rt, rb, h, s, c, p, x, y, z, o) => mesh(new THREE.CylinderGeometry(rt, rb, h, s), c, p, x, y, z, o);
const ico = (r, c, p, x, y, z, o) => mesh(new THREE.IcosahedronGeometry(r, 0), c, p, x, y, z, o);

function glowTex(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, inner); gr.addColorStop(0.4, outer); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const softTex = glowTex('rgba(255,255,255,1)', 'rgba(255,255,255,0.5)');

/* Cartel de madera con texto */
function woodTexture(lines, w, h, opts) {
  opts = opts || {};
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
  const g = c.getContext('2d');
  g.fillStyle = opts.bg || '#9a6a43'; g.fillRect(0, 0, c.width, c.height);
  const planks = Math.max(2, Math.round(c.height / 60));
  for (let i = 0; i < planks; i++) {
    g.fillStyle = i % 2 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.05)';
    g.fillRect(0, i * c.height / planks, c.width, c.height / planks);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, i * c.height / planks, c.width, 3);
  }
  g.strokeStyle = opts.border || '#5e3d24'; g.lineWidth = 16; g.strokeRect(8, 8, c.width - 16, c.height - 16);
  g.fillStyle = opts.fg || '#fff3dc'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const n = lines.length;
  const big = Math.min(c.height / (n + 0.7) * 0.9, 90);
  const small = big * 0.55;
  const total = big + (n - 1) * small * 1.3;
  let y = (c.height - total) / 2 + big / 2;
  lines.forEach((t, i) => {
    let fs = i === 0 ? big : small;
    g.font = 'bold ' + fs + 'px Trebuchet MS, sans-serif';
    while (g.measureText(t).width > c.width - 60 && fs > 8) { fs -= 2; g.font = 'bold ' + fs + 'px Trebuchet MS, sans-serif'; }
    g.fillText(t, c.width / 2, y);
    y += i === 0 ? big / 2 + small * 0.8 : small * 1.3;
  });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
function woodSign(lines, w, h, parent, x, z, ry, postH, opts) {
  const grp = new THREE.Group();
  postH = postH === undefined ? 1.2 : postH;
  const tex = woodTexture(lines, w, h, opts);
  const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1),
    [mat(0x7a5233), mat(0x7a5233), mat(0x7a5233), mat(0x7a5233),
     new THREE.MeshPhongMaterial({ map: tex, shininess: 0 }), new THREE.MeshPhongMaterial({ map: tex, shininess: 0 })]);
  board.position.y = postH + h / 2; board.castShadow = true; grp.add(board);
  if (postH > 0) {
    box(0.12, postH + h * 0.6, 0.12, 0x6b4a2e, grp, -w * 0.38, (postH + h * 0.6) / 2, -0.08);
    box(0.12, postH + h * 0.6, 0.12, 0x6b4a2e, grp, w * 0.38, (postH + h * 0.6) / 2, -0.08);
  }
  grp.position.set(x, 0, z); grp.rotation.y = ry || 0;
  (parent || scene).add(grp);
  return grp;
}

/* ---------------- Mundo: forma de la isla ---------------- */
const R = a => 34 + 3 * Math.sin(3 * a + 1) + 2 * Math.sin(5 * a + 2) + 1.2 * Math.sin(7 * a);
const radAt = (x, z) => R(Math.atan2(z, x));
const inside = (x, z, inset) => Math.hypot(x, z) < radAt(x, z) - (inset || 0);
const edge = (a, inset) => { const r = R(a) - inset; return { x: Math.cos(a) * r, z: Math.sin(a) * r }; };
const RIVER_W = 1.7;
const riverX = z => 21 + 1.6 * Math.sin(z * 0.15);
const BRIDGE_Z = -3;

const PLAZA = { x: 0, z: 2 };
const ALB = { x: -18, z: -4 };
const LOL = { x: -3, z: -20 };
const BLX_A = 2.4, BLX = edge(BLX_A, 8.5);
const GEN = { x: 29, z: -3 };
const BENCH_A = Math.PI / 2 + 0.1;
const BENCH = edge(BENCH_A, 2.6), GIFT = edge(BENCH_A, 6.2);
const SWING = { x: -9, z: 13 };
const GONG = { x: 8, z: -7 };
const DUMMY = { x: -9, z: -13 };
const FISH_Z = 11;
const SPAWN = { x: 0, z: 9, yaw: Math.PI };
const faceTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);

/* Colisiones */
const circles = [];
const keepOut = [];
let buildWorld = 'main', curWorld = 'main';
const arkCircles = [];
const solid = (x, z, r) => (buildWorld === 'ark' ? arkCircles : circles).push({ x, z, r });
/* Muelle de Blox (se puede caminar sobre él aunque esté fuera de la isla) */
const DOCK = (() => {
  const s = edge(BLX_A, 2.5);
  return { x: s.x, z: s.z, dx: Math.cos(BLX_A), dz: Math.sin(BLX_A), len: 8, half: 0.85 };
})();
function onDock(x, z) {
  const px = x - DOCK.x, pz = z - DOCK.z;
  const t = px * DOCK.dx + pz * DOCK.dz, s = -px * DOCK.dz + pz * DOCK.dx;
  return t > -1 && t < DOCK.len - 0.6 && Math.abs(s) < DOCK.half - 0.3;
}

/* ---------------- Cielo, luces, niebla ---------------- */
const SKY = {
  day: { top: new THREE.Color(0x9f93de), mid: new THREE.Color(0xf6c3d3), bot: new THREE.Color(0xfbe6e0), fog: new THREE.Color(0xf3d2dc) },
  sun: { top: new THREE.Color(0x4f3f86), mid: new THREE.Color(0xff9f63), bot: new THREE.Color(0xffd59a), fog: new THREE.Color(0xf7b98d) }
};
const skyGeo = new THREE.SphereGeometry(600, 32, 20);
skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(skyGeo.attributes.position.count * 3), 3));
const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
scene.add(sky);
scene.fog = new THREE.Fog(SKY.day.fog.getHex(), 80, 320);
const tmpA = new THREE.Color(), tmpB = new THREE.Color(), tmpC = new THREE.Color();
function paintSky(k) {
  const pos = skyGeo.attributes.position, col = skyGeo.attributes.color;
  const top = tmpA.copy(SKY.day.top).lerp(SKY.sun.top, k);
  const mid = tmpB.copy(SKY.day.mid).lerp(SKY.sun.mid, k);
  const bot = tmpC.copy(SKY.day.bot).lerp(SKY.sun.bot, k);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) / 600;
    if (h > 0) c.copy(mid).lerp(top, Math.pow(h, 0.55)); else c.copy(mid).lerp(bot, Math.pow(-h, 0.5));
    col.setXYZ(i, c.r, c.g, c.b);
  }
  col.needsUpdate = true;
  scene.fog.color.copy(SKY.day.fog).lerp(SKY.sun.fog, k);
}
paintSky(0);

const hemi = new THREE.HemisphereLight(0xfff0f6, 0x86b874, 0.78);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1e2, 0.82);
sun.position.set(38, 60, 26);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 44, bottom: -44, near: 1, far: 160 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
scene.add(sun); scene.add(sun.target);

/* ---------------- Islas ---------------- */
const GRASS = [0x7cc46b, 0x71bb62, 0x86cc72, 0x68b35b, 0x8fd27b];
const GRAY = [0x8d9a8a, 0x838f80, 0x99a596];
const SAND = [0xf0d9a0, 0xe8cf93];
const STRATA = [0x8a6648, 0x7d5a3f, 0x6f5040, 0x5f4537, 0x503a2f];

function buildIsland(Rf, depth, colorFn, ringsN, segN, parent) {
  const K = ringsN || 14, S = segN || 72;
  const grp = new THREE.Group();
  // anillos superiores
  const top = [];
  for (let k = 0; k <= K; k++) {
    const ring = [];
    for (let j = 0; j < S; j++) {
      let a = j / S * TAU;
      const f = k / K;
      if (k > 0 && k < K) a += (rnd() - 0.5) * 0.5 / S * TAU;
      const r = Rf(a) * f * (k > 0 && k < K ? 1 + (rnd() - 0.5) * 0.04 : 1);
      ring.push(new THREE.Vector3(Math.cos(a) * r, (k > 0 && k < K) ? rnd() * 0.07 : 0, Math.sin(a) * r));
      if (k === 0) break;
    }
    top.push(ring);
  }
  const P = [], C = [];
  const c = new THREE.Color();
  const tri = (a, b, d) => {
    P.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
    const cx = (a.x + b.x + d.x) / 3, cz = (a.z + b.z + d.z) / 3;
    c.set(colorFn(cx, cz)); const f = 0.95 + rnd() * 0.1;
    for (let i = 0; i < 3; i++) C.push(c.r * f, c.g * f, c.b * f);
  };
  for (let k = 0; k < K; k++) {
    for (let j = 0; j < S; j++) {
      const j2 = (j + 1) % S;
      if (k === 0) { tri(top[0][0], top[1][j2], top[1][j]); continue; }
      const a = top[k][j], b = top[k][j2], d = top[k + 1][j], e = top[k + 1][j2];
      tri(a, b, d); tri(b, e, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.computeVertexNormals();
  const topMesh = new THREE.Mesh(g, vcMat); topMesh.receiveShadow = true; grp.add(topMesh);

  // parte inferior: capas de tierra y roca
  const levels = [[0, 1], [-0.7, 1.0], [-2.2, 0.95], [-5, 0.8], [-9, 0.6], [-14, 0.38], [-depth, 0.06]];
  const rings = levels.map((lv, li) => {
    const ring = [];
    for (let j = 0; j < S; j++) {
      const a = j / S * TAU;
      const jit = li === 0 ? 1 : 1 + (rnd() - 0.5) * 0.12;
      const r = Rf(a) * lv[1] * jit;
      const y = lv[0] * depth / 22 * (li > 1 ? 1 : 0) + (li <= 1 ? lv[0] : 0) + (li > 1 ? (rnd() - 0.5) * 0.8 : 0);
      ring.push(new THREE.Vector3(Math.cos(a) * r, li === levels.length - 1 ? -depth + rnd() * 2 : y, Math.sin(a) * r));
    }
    return ring;
  });
  const P2 = [], C2 = [];
  for (let li = 0; li < rings.length - 1; li++) {
    for (let j = 0; j < S; j++) {
      const j2 = (j + 1) % S;
      const a = rings[li][j], b = rings[li][j2], d = rings[li + 1][j], e = rings[li + 1][j2];
      const col = li === 0 ? new THREE.Color(0x5fa652) : new THREE.Color(STRATA[Math.min(li - 1, STRATA.length - 1)]);
      for (const t of [[a, d, b], [b, d, e]]) {
        const f = 0.9 + rnd() * 0.18;
        for (const v of t) { P2.push(v.x, v.y, v.z); C2.push(col.r * f, col.g * f, col.b * f); }
      }
    }
  }
  const g2 = new THREE.BufferGeometry();
  g2.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3));
  g2.setAttribute('color', new THREE.Float32BufferAttribute(C2, 3));
  g2.computeVertexNormals();
  const under = new THREE.Mesh(g2, vcMat); under.castShadow = true; under.receiveShadow = true; grp.add(under);
  (parent || scene).add(grp);
  return grp;
}

/* Color del pasto según la zona */
function islandColor(x, z) {
  const dg = Math.hypot(x - GEN.x, z - GEN.z);
  if (dg < 7.5 && x > riverX(z) + RIVER_W) return GRAY[Math.floor(rnd() * GRAY.length)];
  const n = Math.sin(x * 0.21) * Math.cos(z * 0.17) + Math.sin(x * 0.07 + z * 0.11);
  const i = Math.floor((n + 2) / 4 * GRASS.length + rnd() * 1.5) % GRASS.length;
  return GRASS[Math.max(0, i)];
}
buildIsland(R, 26, islandColor, 16, 84);

/* ---------------- Río, orillas, cascadas ---------------- */
function riverEnd(dir) {
  let z = 0;
  while (inside(riverX(z), z, 0.2)) z += dir * 0.1;
  return z;
}
const RZ_N = riverEnd(-1), RZ_S = riverEnd(1);
function ribbon(fnX, z0, z1, half, y, colors, step, uvScale) {
  const P = [], C = [], U = [];
  const c = new THREE.Color();
  const n = Math.ceil(Math.abs(z1 - z0) / step);
  for (let i = 0; i < n; i++) {
    const za = z0 + (z1 - z0) * i / n, zb = z0 + (z1 - z0) * (i + 1) / n;
    const ha = half + (colors ? (rnd() - 0.5) * 0.4 : 0), hb = half + (colors ? (rnd() - 0.5) * 0.4 : 0);
    const xa = fnX(za), xb = fnX(zb);
    const v = [[xa - ha, za, 0], [xa + ha, za, 1], [xb - hb, zb, 0], [xb + hb, zb, 1]];
    for (const idx of [0, 2, 1, 1, 2, 3]) {
      P.push(v[idx][0], y, v[idx][1]); U.push(v[idx][2], v[idx][1] / (uvScale || 4));
    }
    if (colors) {
      c.set(colors[Math.floor(rnd() * colors.length)]);
      for (let k = 0; k < 6; k++) C.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.computeVertexNormals();
  return g;
}
// orillas de arena
const bank = new THREE.Mesh(ribbon(riverX, RZ_N + 0.4, RZ_S - 0.4, RIVER_W + 1.1, 0.085, SAND, 0.9), vcMat);
bank.receiveShadow = true; scene.add(bank);

function waterTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#62bfe0'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 60; i++) {
    g.fillStyle = i % 3 ? 'rgba(255,255,255,0.18)' : 'rgba(40,120,170,0.18)';
    const x = Math.random() * 256, y = Math.random() * 256, w = 20 + Math.random() * 60;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y + 4); g.lineTo(x + w * 0.6, y + 12); g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const waterTex = waterTexture();
const waterMat = new THREE.MeshPhongMaterial({ map: waterTex, transparent: true, opacity: 0.93, shininess: 70, specular: 0x557788 });
const river = new THREE.Mesh(ribbon(riverX, RZ_N, RZ_S, RIVER_W, 0.11, null, 1, 5), waterMat);
river.receiveShadow = true; scene.add(river);
const fallTex = waterTex.clone(); fallTex.needsUpdate = true; fallTex.repeat.set(1, 4);
const fallMat = new THREE.MeshPhongMaterial({ map: fallTex, transparent: true, opacity: 0.85, side: THREE.DoubleSide, shininess: 40 });
[RZ_N, RZ_S].forEach(z => {
  const f = new THREE.Mesh(new THREE.PlaneGeometry(RIVER_W * 2, 22, 1, 6), fallMat);
  f.position.set(riverX(z), -11 + 0.1, z + Math.sign(z) * 0.15); scene.add(f);
});

/* ---------------- Puente medio roto ---------------- */
(function bridge() {
  const g = new THREE.Group();
  const cx = riverX(BRIDGE_Z);
  g.position.set(cx, 0, BRIDGE_Z);
  const L = RIVER_W * 2 + 2.6;
  const N = 12;
  for (let i = 0; i < N; i++) {
    if (i === 4 || i === 7) continue;                 // tablones faltantes
    const x = -L / 2 + (i + 0.5) * L / N;
    const p = box(L / N * 0.85, 0.08, 2.1 * (i === 8 ? 0.6 : 1), i % 2 ? 0x9a6c45 : 0x8a5f3c, g, x, 0.42, i === 8 ? 0.4 : 0);
    p.rotation.z = (rnd() - 0.5) * 0.08; p.rotation.y = (rnd() - 0.5) * 0.06;
  }
  box(L, 0.12, 0.14, 0x6b4a2e, g, 0, 0.3, -0.95);
  box(L, 0.12, 0.14, 0x6b4a2e, g, 0, 0.3, 0.95);
  // barandas (una rota)
  [-L / 2, -L / 6, L / 6, L / 2].forEach((x, i) => {
    box(0.12, 1.1, 0.12, 0x6b4a2e, g, x, 0.8, -1);
    if (i !== 2) box(0.12, 1.1, 0.12, 0x6b4a2e, g, x, 0.8, 1);
  });
  box(L, 0.08, 0.08, 0x7a5233, g, 0, 1.25, -1);
  const broken = box(L * 0.45, 0.08, 0.08, 0x7a5233, g, -L * 0.27, 1.25, 1);
  const hang = box(L * 0.3, 0.08, 0.08, 0x7a5233, g, L * 0.2, 0.9, 1.05); hang.rotation.z = -0.5;
  scene.add(g);
})();

/* ---------------- Caminos, plaza, playa ---------------- */
const pathPts = [];
function path(a, b, bend) {
  const mx = (a.x + b.x) / 2 + (bend || 0) * (b.z - a.z) * 0.15;
  const mz = (a.z + b.z) / 2 - (bend || 0) * (b.x - a.x) * 0.15;
  const pts = [];
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 1.2);
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    pts.push({ x: u * u * a.x + 2 * u * t * mx + t * t * b.x, z: u * u * a.z + 2 * u * t * mz + t * t * b.z });
  }
  const P = [], C = [];
  const c = new THREE.Color();
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i], q = pts[i + 1];
    const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz);
    const nx = -dz / l, nz = dx / l;
    const wa = 1.0 + rnd() * 0.35, wb = 1.0 + rnd() * 0.35;
    const v = [[p.x + nx * wa, p.z + nz * wa], [p.x - nx * wa, p.z - nz * wa], [q.x + nx * wb, q.z + nz * wb], [q.x - nx * wb, q.z - nz * wb]];
    for (const t of [[0, 2, 1], [1, 2, 3]]) {
      c.set(rnd() < 0.5 ? 0xd6b27c : 0xcaa56f);
      for (const k of t) { P.push(v[k][0], 0.09, v[k][1]); C.push(c.r, c.g, c.b); }
    }
    for (let s = 0; s < 1; s += 0.25) pathPts.push({ x: p.x + dx * s, z: p.z + dz * s });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, vcMat); m.receiveShadow = true; scene.add(m);
}
function disc(cx, cz, r, colors, y, n, clip) {
  const P = [], C = [];
  const c = new THREE.Color();
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU; let rr2 = r * (0.88 + rnd() * 0.2);
    let x = cx + Math.cos(a) * rr2, z = cz + Math.sin(a) * rr2;
    if (clip && !inside(x, z, 0.4)) { const s = (radAt(x, z) - 0.4) / Math.hypot(x, z); x *= s; z *= s; }
    pts.push([x, z]);
  }
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    c.set(colors[Math.floor(rnd() * colors.length)]);
    for (const v of [[cx, cz], b, a]) { P.push(v[0], y, v[1]); C.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, vcMat); m.receiveShadow = true; scene.add(m);
  return m;
}
disc(PLAZA.x, PLAZA.z, 4.2, [0xc9b8a0, 0xbfae95, 0xd3c3ab], 0.095, 14);
path(PLAZA, ALB, 0.6);
path(PLAZA, LOL, -0.4);
path(PLAZA, { x: BLX.x * 0.8, z: BLX.z * 0.8 }, 0.5);
path(PLAZA, { x: riverX(BRIDGE_Z) - RIVER_W - 1.6, z: BRIDGE_Z }, -0.3);
path(PLAZA, GIFT, 0.3);
path({ x: riverX(BRIDGE_Z) + RIVER_W + 1.6, z: BRIDGE_Z }, { x: GEN.x - 5, z: GEN.z }, 0.2);
disc(BLX.x, BLX.z, 8, SAND, 0.092, 22, true);

/* ---------------- Personajes ---------------- */
/* Humano low-poly. o: {h, build, skin, shirt, pants, shoes, hair, style, glasses, jaw} */
function makeHuman(o) {
  const h = o.h || 1.75;
  const B = { chad: [0.6, 0.38, 0.16, 0.17], normal: [0.46, 0.36, 0.115, 0.14], slim: [0.4, 0.31, 0.1, 0.125] }[o.build || 'normal'];
  const [shW, waist, armW, legW] = B;
  const legL = h * 0.47, torsoL = h * 0.3, headH = h * 0.125, armL = h * 0.36;
  const root = new THREE.Group();
  const parts = {};
  const skin = o.skin || 0xc98f62;
  // piernas
  parts.legs = [-1, 1].map(s => {
    const hip = new THREE.Group(); hip.position.set(s * waist * 0.27, legL, 0); root.add(hip);
    box(legW, legL * 0.54, legW, o.pants, hip, 0, -legL * 0.27, 0);
    const knee = new THREE.Group(); knee.position.y = -legL * 0.52; hip.add(knee);
    box(legW * 0.92, legL * 0.46, legW * 0.92, o.pants, knee, 0, -legL * 0.23, 0);
    box(legW * 1.05, 0.08, legW * 1.7, o.shoes || 0xeeeeee, knee, 0, -legL * 0.46 - 0.02, 0.05);
    return { hip, knee };
  });
  box(waist * 1.02, 0.16, legW * 1.3, o.pants, root, 0, legL - 0.02, 0);
  // torso en V
  const torsoG = new THREE.CylinderGeometry(shW / Math.SQRT2, waist / Math.SQRT2, torsoL, 4);
  torsoG.rotateY(Math.PI / 4);
  const torso = mesh(torsoG, o.shirt, root, 0, legL + torsoL / 2, 0);
  torso.scale.z = o.build === 'chad' ? 0.62 : 0.55;
  parts.torso = torso;
  if (o.build === 'chad') {
    box(0.22, 0.13, 0.05, o.shirt, root, -0.12, legL + torsoL * 0.72, shW * 0.3);
    box(0.22, 0.13, 0.05, o.shirt, root, 0.12, legL + torsoL * 0.72, shW * 0.3);
  }
  if (o.hood) box(shW * 0.7, 0.12, 0.18, o.shirt, root, 0, legL + torsoL - 0.02, -shW * 0.22);
  // brazos
  parts.arms = [-1, 1].map(s => {
    const sh = new THREE.Group(); sh.position.set(s * (shW / 2 + armW * 0.35), legL + torsoL - 0.06, 0); root.add(sh);
    if (o.build === 'chad') box(armW * 1.35, 0.17, armW * 1.3, o.shirt, sh, 0, 0, 0);
    box(armW, armL * 0.5, armW, o.longSleeve ? o.shirt : o.shirt, sh, 0, -armL * 0.25, 0);
    const el = new THREE.Group(); el.position.y = -armL * 0.5; sh.add(el);
    box(armW * 0.9, armL * 0.42, armW * 0.9, o.longSleeve ? o.shirt : skin, el, 0, -armL * 0.21, 0);
    const hand = new THREE.Group(); hand.position.y = -armL * 0.45; el.add(hand);
    box(armW * 0.95, 0.1, armW * 0.95, skin, hand, 0, -0.02, 0);
    return { sh, el, hand };
  });
  // cabeza
  const head = new THREE.Group(); head.position.y = legL + torsoL + 0.07; root.add(head);
  cyl(0.06, 0.07, 0.1, 6, skin, head, 0, 0, 0);
  const hw = headH * 0.82;
  box(hw, headH, hw * 1.02, skin, head, 0, 0.05 + headH / 2, 0);
  if (o.jaw) box(hw * 1.04, headH * 0.32, hw * 0.95, skin, head, 0, 0.05 + headH * 0.18, 0.01);
  const fz = hw * 0.51 + 0.002, ey = 0.05 + headH * 0.58;
  box(0.035, 0.03, 0.01, 0x1a1414, head, -hw * 0.22, ey, fz);
  box(0.035, 0.03, 0.01, 0x1a1414, head, hw * 0.22, ey, fz);
  box(0.06, 0.012, 0.01, 0x1a1414, head, -hw * 0.22, ey + 0.045, fz);
  box(0.06, 0.012, 0.01, 0x1a1414, head, hw * 0.22, ey + 0.045, fz);
  box(0.03, 0.05, 0.03, skin, head, 0, ey - 0.04, fz + 0.01);
  box(0.07, 0.012, 0.01, 0x7a3e34, head, 0, 0.05 + headH * 0.28, fz);
  const hairC = o.hair === undefined ? 0x15110f : o.hair;
  const ht = 0.05 + headH;
  if (o.style === 'fade') {
    box(hw * 1.04, 0.06, hw * 1.0, hairC, head, 0, ht + 0.02, -0.005);
    box(hw * 0.95, 0.07, 0.09, hairC, head, 0, ht + 0.045, hw * 0.4);
    box(hw * 1.06, headH * 0.35, hw * 0.9, hairC, head, 0, ht - headH * 0.17, -0.04);
  } else if (o.style === 'normal') {
    box(hw * 1.08, 0.07, hw * 1.08, hairC, head, 0, ht + 0.02, 0);
    box(hw * 1.08, 0.06, 0.06, hairC, head, 0, ht - 0.03, hw * 0.5);
    box(hw * 1.1, headH * 0.6, hw * 0.98, hairC, head, 0, ht - headH * 0.28, -0.05);
  } else if (o.style === 'long') {
    box(hw * 1.1, 0.07, hw * 1.1, hairC, head, 0, ht + 0.02, 0);
    box(hw * 1.12, headH * 1.1, hw * 0.6, hairC, head, 0, ht - headH * 0.5, -hw * 0.3);
  } else if (o.style === 'helmet') {
    box(hw * 1.15, headH * 0.55, hw * 1.15, o.helmet || 0x9aa3ad, head, 0, ht - headH * 0.12, 0);
    box(0.04, 0.12, 0.02, o.helmet || 0x9aa3ad, head, 0, ey, fz + 0.03);
  } else if (o.style === 'hood') {
    box(hw * 1.2, headH * 1.05, hw * 1.15, o.hoodC || o.shirt, head, 0, ht - headH * 0.4, -0.04);
  }
  if (o.glasses) {
    const fg = new THREE.TorusGeometry(0.045, 0.009, 4, 4); fg.rotateZ(Math.PI / 4);
    [-1, 1].forEach(s => mesh(fg, 0x111111, head, s * hw * 0.22, ey, fz + 0.02, { noShadow: true }));
    box(0.05, 0.01, 0.01, 0x111111, head, 0, ey + 0.01, fz + 0.02, { noShadow: true });
    [-1, 1].forEach(s => box(0.01, 0.01, hw * 0.9, 0x111111, head, s * hw * 0.5, ey + 0.01, fz - hw * 0.45, { noShadow: true }));
  }
  parts.head = head;
  root.userData = { parts, legL, legW, armL, h };
  return root;
}
function sitPose(hm, seatY) {
  const p = hm.userData.parts;
  p.legs.forEach(l => { l.hip.rotation.x = -Math.PI / 2; l.knee.rotation.x = Math.PI / 2; });
  hm.position.y = seatY + hm.userData.legW / 2 - hm.userData.legL;
  p.arms.forEach(a => { a.sh.rotation.x = -0.55; a.el.rotation.x = -0.5; });
}

/* ---------- Personas reales (ustedes dos), estilo low-poly detallado ---------- */
function makePerson(o) {
  const h = o.h, chad = o.build === 'chad';
  const legL = h * 0.47, torsoL = h * 0.3, headH = h * 0.16, armL = h * 0.36;
  const shW = chad ? 0.56 : 0.38, waist = chad ? 0.36 : 0.29, armW = chad ? 0.14 : 0.092, legW = chad ? 0.16 : 0.12;
  const skin = o.skin, hair = o.hair || 0x111111, root = new THREE.Group(), parts = {};
  const S = sphM;
  // piernas
  parts.legs = [-1, 1].map(s => {
    const hip = new THREE.Group(); hip.position.set(s * waist * 0.28, legL, 0); root.add(hip);
    cyl(legW * 0.6, legW * 0.5, legL * 0.56, 8, o.pants, hip, 0, -legL * 0.27, 0);
    const knee = new THREE.Group(); knee.position.y = -legL * 0.52; hip.add(knee);
    S(legW * 0.5, o.pants, knee, 0, 0, 0.01);
    cyl(legW * 0.5, o.slimLeg ? legW * 0.38 : legW * 0.46, legL * 0.44, 8, o.pants, knee, 0, -legL * 0.22, 0);
    if (o.cuffs) cyl(legW * 0.54, legW * 0.54, 0.05, 8, o.cuffs, knee, 0, -legL * 0.42, 0);
    const shoe = new THREE.Group(); shoe.position.set(0, -legL * 0.47, 0.02); knee.add(shoe);
    box(legW * 1.08, 0.05, legW * 2.15, 0xf8f8f8, shoe, 0, -0.025, 0.05);
    box(legW * 0.98, 0.075, legW * 1.95, o.shoes, shoe, 0, 0.035, 0.04);
    box(legW * 0.62, 0.02, legW * 0.85, 0xe8e8e8, shoe, 0, 0.08, 0.14);
    box(legW * 1.0, 0.03, legW * 0.5, o.shoeAccent || 0xd8d8d8, shoe, 0, 0.0, -legW * 0.7);
    if (o.swoosh) [-1, 1].forEach(q => box(0.005, 0.025, legW * 1.1, o.swoosh, shoe, q * legW * 0.5, 0.03, 0.04));
    return { hip, knee };
  });
  box(waist * 1.05, 0.16, legW * 1.4, o.pants, root, 0, legL - 0.02, 0);
  box(waist * 1.07, 0.035, legW * 1.45, o.belt || 0x1a1a1a, root, 0, legL + 0.05, 0);
  // torso
  const torso = new THREE.Group(); torso.position.y = legL; root.add(torso);
  const tm = cyl(shW / 2, waist / 2, torsoL, 10, o.shirt, torso, 0, torsoL / 2, 0); tm.scale.z = chad ? 0.6 : 0.58;
  if (chad) {
    [-1, 1].forEach(s => { S(0.11, o.shirt, torso, s * 0.1, torsoL * 0.73, shW * 0.2, 1.15, 0.72, 0.55); S(0.1, o.shirt, torso, s * shW * 0.3, torsoL * 0.97, -0.01, 1.3, 0.55, 1.0); });
  }
  if (o.oversize) { const hem = cyl(waist / 2 * 1.18, waist / 2 * 1.18, 0.09, 10, o.shirt, torso, 0, 0.03, 0); hem.scale.z = 0.62; box(waist * 0.9, 0.04, 0.01, o.rib || o.shirt, torso, 0, 0.01, waist * 0.36); }
  const nk = cyl(chad ? 0.095 : 0.075, chad ? 0.105 : 0.085, 0.04, 12, o.crew || o.shirt, torso, 0, torsoL + 0.01, 0); nk.scale.z = 0.85;
  parts.torso = torso;
  // brazos
  parts.arms = [-1, 1].map(s => {
    const sh = new THREE.Group(); sh.position.set(s * (shW / 2 + armW * 0.2), legL + torsoL - 0.07, 0); root.add(sh);
    S(armW * 0.78, o.shirt, sh, 0, -0.01, 0, 1.15, 1, 1.1);
    cyl(armW * 0.64, armW * 0.6, armL * 0.24, 8, o.shirt, sh, 0, -armL * 0.12, 0);
    cyl(armW * 0.54, armW * 0.46, armL * 0.3, 8, o.longSleeve ? o.shirt : skin, sh, 0, -armL * 0.37, 0);
    if (chad && !o.longSleeve) S(armW * 0.42, skin, sh, 0, -armL * 0.3, armW * 0.16, 1, 1.5, 1);
    const el = new THREE.Group(); el.position.y = -armL * 0.5; sh.add(el);
    cyl(armW * 0.47, armW * 0.36, armL * 0.42, 8, o.longSleeve ? o.shirt : skin, el, 0, -armL * 0.21, 0);
    if (o.longSleeve) cyl(armW * 0.43, armW * 0.43, 0.045, 8, o.rib || o.shirt, el, 0, -armL * 0.41, 0);
    const hand = new THREE.Group(); hand.position.y = -armL * 0.44; el.add(hand);
    box(armW * 0.78, 0.08, armW * 0.4, skin, hand, 0, -0.03, 0);
    box(armW * 0.74, 0.065, armW * 0.36, skin, hand, 0, -0.095, 0.01);
    box(0.026, 0.055, 0.028, skin, hand, s * -armW * 0.42, -0.04, 0.03);
    return { sh, el, hand };
  });
  // cabeza
  const head = new THREE.Group(); head.position.y = legL + torsoL + 0.02; root.add(head);
  cyl(chad ? 0.075 : 0.055, chad ? 0.085 : 0.062, 0.09, 8, skin, head, 0, 0.02, 0);
  const hw = headH * 0.42;
  const hc = new THREE.Group(); hc.position.y = 0.04 + hw * 1.15; head.add(hc);
  S(hw, skin, hc, 0, 0.02 * hw, 0, 0.92, 1.08, 1.0);
  if (chad) {
    box(hw * 1.55, hw * 0.62, hw * 1.35, skin, hc, 0, -hw * 0.62, hw * 0.1);
    box(hw * 0.7, hw * 0.28, hw * 0.35, skin, hc, 0, -hw * 0.88, hw * 0.68);
    [-1, 1].forEach(s => S(hw * 0.18, skin, hc, s * hw * 0.55, -hw * 0.05, hw * 0.72, 1.1, 0.8, 0.6));
  } else {
    S(hw * 0.74, skin, hc, 0, -hw * 0.45, hw * 0.16, 1.02, 0.8, 1.0);
    box(hw * 0.42, hw * 0.2, hw * 0.3, skin, hc, 0, -hw * 0.9, hw * 0.6);
  }
  [-1, 1].forEach(s => S(hw * 0.2, skin, hc, s * hw * 0.9, -hw * 0.02, -hw * 0.02, 0.45, 1, 0.8));
  [-1, 1].forEach(s => {
    S(hw * 0.15, 0xfafafa, hc, s * hw * 0.35, hw * 0.12, hw * 0.88, 1.25, 0.72, 0.4, { noShadow: true });
    S(hw * 0.09, 0x15110f, hc, s * hw * 0.35, hw * 0.12, hw * 0.93, 1, 1, 0.4, { noShadow: true });
    S(hw * 0.03, 0xffffff, hc, s * hw * 0.32, hw * 0.16, hw * 0.97, 1, 1, 0.5, { noShadow: true });
    const br = box(hw * 0.44, hw * (chad ? 0.09 : 0.065), hw * 0.08, hair, hc, s * hw * 0.36, hw * 0.34, hw * 0.88, { noShadow: true });
    br.rotation.z = s * (chad ? -0.04 : -0.12);
  });
  const nose = box(hw * 0.18, hw * 0.36, hw * 0.2, skin, hc, 0, -hw * 0.06, hw * 0.98); nose.rotation.x = 0.25;
  box(hw * 0.4, hw * 0.05, hw * 0.05, 0x8a4a40, hc, 0, -hw * 0.46, hw * 0.9, { noShadow: true });
  [-1, 1].forEach(s => { const c = box(hw * 0.08, hw * 0.04, hw * 0.05, 0x8a4a40, hc, s * hw * 0.22, -hw * 0.43, hw * 0.88, { noShadow: true }); c.rotation.z = s * 0.5; });
  // pelo
  if (o.style === 'fade') {
    const fade = 0x2c2826;
    S(hw * 1.0, hair, hc, 0, hw * 0.4, -hw * 0.02, 0.95, 0.55, 1.0);
    S(hw * 0.92, fade, hc, 0, hw * 0.12, -hw * 0.28, 0.98, 0.95, 0.78);
    [-1, 1].forEach(s => box(hw * 0.06, hw * 0.55, hw * 1.25, fade, hc, s * hw * 0.88, hw * 0.3, -hw * 0.12));
    [[-0.42, 0.25, -0.35, -0.15], [-0.12, 0.38, -0.55, 0.05], [0.18, 0.35, -0.5, -0.05], [0.45, 0.22, -0.4, 0.15], [0, 0.0, -0.3, 0]].forEach(q => {
      const b = box(hw * 0.5, hw * 0.32, hw * 0.55, hair, hc, q[0] * hw, hw * (0.78 + q[1] * 0.4), hw * (0.38 + q[2] * 0.3)); b.rotation.set(q[2], 0, q[3]);
    });
    box(hw * 1.2, hw * 0.3, hw * 1.0, hair, hc, 0, hw * 0.82, -hw * 0.1);
  } else {
    S(hw * 1.06, hair, hc, 0, hw * 0.3, -hw * 0.05, 0.98, 0.72, 1.03);
    S(hw * 0.98, hair, hc, 0, hw * 0.02, -hw * 0.3, 1.0, 1.0, 0.78);
    [-1, 1].forEach(s => box(hw * 0.12, hw * 0.55, hw * 0.9, hair, hc, s * hw * 0.9, hw * 0.28, -hw * 0.05));
    for (let i = 0; i < 6; i++) { const b = box(hw * 0.34, hw * 0.4, hw * 0.16, hair, hc, (-0.6 + i * 0.24) * hw, hw * 0.6, hw * 0.83); b.rotation.set(0.35, 0, 0.12 + (i - 2.5) * 0.04); }
  }
  // lentes
  const fr = mat(o.frame || 0x111111, { shininess: 30, specular: 0x333333 });
  const lens = new THREE.MeshPhongMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.22, shininess: 80, specular: 0xffffff, depthWrite: false });
  const t = hw * (o.thinFrame ? 0.035 : 0.06), lw = hw * 0.52, lh = hw * (o.thinFrame ? 0.4 : 0.34), gz = hw * 1.04, gy = hw * 0.12;
  [-1, 1].forEach(s => {
    const cx = s * hw * 0.36;
    if (o.thinFrame) {
      const ring = mesh(new THREE.TorusGeometry(lw * 0.48, t * 0.5, 4, 14), fr, hc, cx, gy, gz, { noShadow: true }); ring.scale.y = lh / lw;
    } else {
      box(lw, t, t, fr, hc, cx, gy + lh / 2, gz, { noShadow: true }); box(lw, t, t, fr, hc, cx, gy - lh / 2, gz, { noShadow: true });
      box(t, lh, t, fr, hc, cx - lw / 2, gy, gz, { noShadow: true }); box(t, lh, t, fr, hc, cx + lw / 2, gy, gz, { noShadow: true });
    }
    const lp = mesh(new THREE.PlaneGeometry(lw * 0.95, lh * 0.95), lens, hc, cx, gy, gz, { noShadow: true }); lp.castShadow = false;
    const tp = box(t, t, hw * 1.0, fr, hc, s * hw * 0.88, gy + lh * 0.3, hw * 0.5, { noShadow: true }); tp.rotation.y = s * -0.12;
  });
  box(hw * 0.2, t, t, fr, hc, 0, gy + lh * 0.25, gz, { noShadow: true });
  parts.head = head;
  root.userData = { parts, legL, legW, armL, h };
  return root;
}

/* ---------- Avatar estilo Roblox hecho a mano ---------- */
function makeRoblox(o) {
  const S = o.s || 0.42, g = new THREE.Group(), parts = {};
  const shoe = o.shoes || 0x141417;
  parts.legs = [-1, 1].map(s => {
    const hip = new THREE.Group(); hip.position.set(s * 0.5 * S, 2 * S, 0); g.add(hip);
    box(S * 0.96, 1.7 * S, S * 0.96, o.pants, hip, 0, -0.85 * S, 0);
    box(S * 1.0, 0.32 * S, S * 1.18, shoe, hip, 0, -1.84 * S, 0.07 * S);
    return hip;
  });
  const torso = new THREE.Group(); torso.position.y = 3 * S; g.add(torso);
  box(2 * S, 2 * S, S, o.shirt, torso, 0, 0, 0);
  const F = S / 2 + 0.006;
  if (o.suit) {
    box(0.6 * S, 1.1 * S, 0.01, 0xf4f4f4, torso, 0, 0.45 * S, F);
    box(0.17 * S, 1.3 * S, 0.012, 0x0b0b0d, torso, 0, 0.32 * S, F + 0.005);
    box(0.28 * S, 0.12 * S, 0.012, 0xffffff, torso, 0.62 * S, 0.55 * S, F);
    [-1, 1].forEach(s => { const l = box(0.22 * S, 1.0 * S, 0.012, 0x22232a, torso, s * 0.42 * S, 0.45 * S, F + 0.003); l.rotation.z = s * 0.35; });
  }
  if (o.buttons) {
    for (let i = 0; i < 4; i++) box(0.09 * S, 0.09 * S, 0.012, 0xcfcfd4, torso, 0.12 * S, (0.7 - i * 0.45) * S, F);
    box(0.06 * S, 0.34 * S, 0.012, 0xe8e8ee, torso, -0.45 * S, 0.45 * S, F);
    box(0.22 * S, 0.06 * S, 0.012, 0xe8e8ee, torso, -0.45 * S, 0.52 * S, F);
    box(0.5 * S, 0.12 * S, 0.012, 0x2c2c33, torso, 0, 0.92 * S, F);
    [[0.5, -0.6], [-0.5, -0.75]].forEach(r => box(0.25 * S, 0.12 * S, 0.012, 0x3a3a44, torso, r[0] * S, r[1] * S, F));
  }
  if (o.belt) box(2.02 * S, 0.22 * S, S * 1.02, o.belt, torso, 0, -0.88 * S, 0);
  parts.arms = [-1, 1].map(s => {
    const sh = new THREE.Group(); sh.position.set(s * 1.5 * S, 3.85 * S, 0); g.add(sh);
    box(S * 0.96, 1.55 * S, S * 0.96, o.sleeve || o.shirt, sh, 0, -0.7 * S, 0);
    box(S * 0.88, 0.42 * S, S * 0.88, o.skin, sh, 0, -1.68 * S, 0);
    return sh;
  });
  const head = new THREE.Group(); head.position.y = 4 * S; g.add(head);
  cyl(0.62 * S, 0.62 * S, 1.15 * S, 12, o.skin, head, 0, 0.62 * S, 0);
  if (o.face) {
    [-1, 1].forEach(s => box(0.13 * S, 0.22 * S, 0.02, 0x111111, head, s * 0.22 * S, 0.72 * S, 0.62 * S));
    box(0.45 * S, 0.07 * S, 0.02, 0x111111, head, 0, 0.42 * S, 0.62 * S);
  }
  if (o.beard) { box(1.0 * S, 0.45 * S, 0.3 * S, o.beard, head, 0, 0.25 * S, 0.5 * S); }
  if (o.hair) {
    const h = o.hair;
    box(1.38 * S, 0.36 * S, 1.38 * S, h, head, 0, 1.24 * S, 0);
    [[-0.5, 1.44, 0.3, 0.35], [0.22, 1.5, 0.15, -0.25], [0.5, 1.4, -0.3, 0.45], [-0.2, 1.46, -0.42, -0.3], [0.05, 1.42, 0.45, 0.15], [-0.45, 1.38, -0.1, -0.5]]
      .forEach(t => { const m = box(0.55 * S, 0.34 * S, 0.55 * S, h, head, t[0] * S, t[1] * S, t[2] * S); m.rotation.set(t[3], t[3] * 2, 0.3 * t[3]); });
    box(1.38 * S, 0.9 * S, 0.36 * S, h, head, 0, 0.92 * S, -0.55 * S);
    [-1, 1].forEach(s => box(0.3 * S, 0.85 * S, 1.15 * S, h, head, s * 0.6 * S, 0.95 * S, -0.02 * S));
    for (let i = 0; i < 5; i++) { const m = box(0.32 * S, 0.62 * S, 0.18 * S, h, head, (-0.56 + i * 0.28) * S, 0.98 * S, 0.62 * S); m.rotation.z = (i - 2) * 0.2; m.rotation.x = -0.15; }
  }
  if (o.blindfold) {
    box(1.32 * S, 0.24 * S, 1.32 * S, 0xf2f2f2, head, 0, 0.66 * S, 0);
    const k1 = box(0.16 * S, 0.5 * S, 0.06 * S, 0xe8e8e8, head, 0.12 * S, 0.5 * S, -0.7 * S); k1.rotation.z = 0.4;
  }
  if (o.bandana) {
    box(1.3 * S, 0.52 * S, 1.3 * S, 0x111114, head, 0, 0.3 * S, 0);
    const tri = mesh(new THREE.ConeGeometry(0.42 * S, 0.5 * S, 3), 0x111114, head, 0, 0.0, 0.62 * S); tri.rotation.set(Math.PI, 0, 0); tri.scale.z = 0.3;
  }
  if (o.cowboy) {
    const hat = new THREE.Group(); hat.position.y = 1.4 * S; hat.rotation.set(-0.08, 0, 0.1); head.add(hat);
    const brim = cyl(1.2 * S, 1.2 * S, 0.07 * S, 16, 0x141418, hat, 0, 0, 0); brim.scale.z = 0.85;
    [-1, 1].forEach(s => { const lip = box(0.4 * S, 0.07 * S, 1.6 * S, 0x141418, hat, s * 1.05 * S, 0.12 * S, 0); lip.rotation.z = s * 0.5; });
    const crown = cyl(0.6 * S, 0.72 * S, 0.7 * S, 10, 0x18181d, hat, 0, 0.38 * S, 0); crown.scale.z = 0.85;
    const band = cyl(0.73 * S, 0.73 * S, 0.12 * S, 10, 0x4a3f36, hat, 0, 0.09 * S, 0); band.scale.z = 0.86;
    box(0.5 * S, 0.06 * S, 0.06 * S, 0x111114, hat, 0, 0.74 * S, 0);
  }
  if (o.pirate) {
    const hat = new THREE.Group(); hat.position.y = 1.3 * S; head.add(hat);
    cyl(0.95 * S, 1.0 * S, 0.1 * S, 3, 0x1d1b22, hat, 0, 0, 0).rotation.y = Math.PI / 6;
    cyl(0.6 * S, 0.68 * S, 0.55 * S, 8, 0x1d1b22, hat, 0, 0.3 * S, 0);
    box(0.38 * S, 0.3 * S, 0.02, 0xf4ecd8, hat, 0, 0.32 * S, 0.66 * S);
    box(1.4 * S, 0.06 * S, 0.06 * S, 0xd4a017, hat, 0, 0.06 * S, 0.5 * S);
  }
  if (o.halo) {
    const ha = mesh(new THREE.TorusGeometry(0.66 * S, 0.075 * S, 6, 26), mat(0x0c0c0e, { shininess: 40, specular: 0x444444 }), head, 0, 2.05 * S, -0.05 * S);
    ha.rotation.x = Math.PI / 2 - 0.15; parts.halo = ha;
  }
  parts.head = head; parts.torso = torso; parts.S = S;
  g.userData.parts = parts;
  return g;
}

/* Pistola con brillo verde para la mano de un avatar */
function robloxGun(arm, S) {
  const gg = new THREE.Group(); gg.position.set(0, -1.75 * S, 0); arm.add(gg);
  box(0.22 * S, 1.05 * S, 0.3 * S, 0x2b2d33, gg, 0, -0.45 * S, 0.12 * S);
  box(0.12 * S, 0.5 * S, 0.12 * S, 0x6d717a, gg, 0, -1.15 * S, 0.18 * S);
  box(0.2 * S, 0.3 * S, 0.55 * S, 0x1b1c20, gg, 0, -0.08 * S, -0.22 * S);
  const glow = mat(0x8dff3c, { emissive: 0x4fd010 });
  [-1, 1].forEach(s => { const f = mesh(new THREE.ConeGeometry(0.16 * S, 0.55 * S, 4), glow, gg, s * 0.18 * S, -0.6 * S, 0.12 * S, { noShadow: true }); f.rotation.z = s * 1.2; });
  box(0.26 * S, 0.14 * S, 0.34 * S, glow, gg, 0, -0.9 * S, 0.12 * S, { noShadow: true });
  return gg;
}

/* Etiqueta de nombre con barra de vida (como en Roblox) */
function nameTag(name, sub, hp, subColor) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 176;
  const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  x.font = 'bold 66px "Trebuchet MS", Arial, sans-serif'; x.lineWidth = 12; x.strokeStyle = 'rgba(0,0,0,0.8)';
  x.strokeText(name, 256, 46); x.fillStyle = '#ffffff'; x.fillText(name, 256, 46);
  if (sub) { x.font = 'bold 36px "Trebuchet MS", Arial, sans-serif'; x.lineWidth = 8; x.strokeText(sub, 256, 100); x.fillStyle = subColor || '#9fd8ff'; x.fillText(sub, 256, 100); }
  const bw = 300, bx = 106, by = 134, bh = 22;
  x.fillStyle = 'rgba(0,0,0,0.65)'; x.fillRect(bx - 4, by - 4, bw + 8, bh + 8);
  x.fillStyle = '#c0392b'; x.fillRect(bx, by, bw, bh);
  x.fillStyle = '#3ee05b'; x.fillRect(bx, by, bw * hp, bh);
  x.fillStyle = 'rgba(255,255,255,0.35)'; x.fillRect(bx, by, bw * hp, 6);
  const t = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  sp.scale.set(1.9, 0.65, 1); return sp;
}

/* Panel tipo interfaz de Roblox (para los carteles de la zona) */
function roundRect(x, X, Y, W, H, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); }
function guiPanel(lines, w, h, o) {
  o = o || {};
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
  const x = c.getContext('2d'), H = c.height;
  const gr = x.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, o.top || '#3a4f8f'); gr.addColorStop(1, o.bottom || '#161d3a');
  roundRect(x, 10, 10, 492, H - 20, 34); x.fillStyle = gr; x.globalAlpha = 0.94; x.fill(); x.globalAlpha = 1;
  x.lineWidth = 9; x.strokeStyle = o.border || '#ffffff'; x.stroke();
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  const btnH = o.button ? H * 0.24 : 0;
  const n = lines.length, area = H - 40 - btnH;
  const big = Math.min(area / (n + 0.3) * 1.05, 92), small = big * 0.55;
  let y = 20 + (area - (big + (n - 1) * small * 1.35)) / 2 + big / 2;
  lines.forEach((t, i) => {
    let fs = i ? small : big;
    const font = () => 'bold ' + fs + 'px "Trebuchet MS", Arial, sans-serif';
    x.font = font(); while (x.measureText(t).width > 450 && fs > 10) { fs -= 2; x.font = font(); }
    x.lineWidth = i ? 7 : 12; x.strokeStyle = 'rgba(0,0,0,0.75)'; x.strokeText(t, 256, y);
    x.fillStyle = i ? '#ffffff' : (o.title || '#ffd84a'); x.fillText(t, 256, y);
    y += i ? small * 1.35 : big / 2 + small * 0.85;
  });
  if (o.button) {
    const bw = 230, bh = btnH * 0.78, bx = 256 - bw / 2, by = H - 28 - bh;
    roundRect(x, bx, by, bw, bh, 18); x.fillStyle = o.buttonColor || '#2ecc55'; x.fill();
    x.lineWidth = 5; x.strokeStyle = 'rgba(0,0,0,0.35)'; x.stroke();
    x.font = 'bold ' + Math.round(bh * 0.5) + 'px "Trebuchet MS", Arial, sans-serif'; x.fillStyle = '#fff'; x.fillText(o.button, 256, by + bh / 2 + 2);
  }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
}
/* Globo de chat blanco (como el chat de Roblox) */
function chatBubble(text, w) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 190;
  const x = c.getContext('2d');
  roundRect(x, 8, 8, 496, 140, 40); x.fillStyle = '#ffffff'; x.fill();
  x.beginPath(); x.moveTo(236, 146); x.lineTo(256, 182); x.lineTo(276, 146); x.fill();
  x.fillStyle = '#1b1b1f'; x.textAlign = 'center'; x.textBaseline = 'middle';
  let fs = 44; x.font = 'bold ' + fs + 'px "Trebuchet MS", Arial, sans-serif';
  while (x.measureText(text).width > 460 && fs > 14) { fs -= 2; x.font = 'bold ' + fs + 'px "Trebuchet MS", Arial, sans-serif'; }
  x.fillText(text, 256, 80);
  const t = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  sp.scale.set(w || 2.6, (w || 2.6) * 190 / 512, 1); return sp;
}

/* Letras de bloques 3D (5x5) */
const BLOCK_FONT = {
  R: ['11110', '10001', '11110', '10010', '10001'], O: ['01110', '10001', '10001', '10001', '01110'],
  B: ['11110', '10001', '11110', '10001', '11110'], L: ['10000', '10000', '10000', '10000', '11111'],
  X: ['10001', '01010', '00100', '01010', '10001']
};
function blockLetter(ch, cube, color) {
  const rows = BLOCK_FONT[ch], parts = [];
  const bg = new THREE.BoxGeometry(cube * 0.94, cube * 0.94, cube * 1.3);
  rows.forEach((r, j) => [...r].forEach((v, i) => {
    if (v === '1') parts.push({ g: bg, m: Mx((i - 2) * cube, (4 - j) * cube + cube / 2, 0), c: color });
  }));
  const m = new THREE.Mesh(merge(parts, 0.1), vcMat); m.castShadow = true; m.receiveShadow = true; return m;
}

/* Dragón negro (diseño propio) */
function makeDragon() {
  const d = new THREE.Group(), body = new THREE.Group(); d.add(body);
  const B = 0x23242a, B2 = 0x17181c, BEL = 0x33353d;
  const sph = (r, c, p, x, y, z, sx, sy, sz) => { const m = mesh(new THREE.SphereGeometry(r, 9, 7), c, p, x, y, z); m.scale.set(sx || 1, sy || 1, sz || 1); return m; };
  sph(0.75, B, body, 0, 1.15, 0, 1, 1.25, 0.9);
  sph(0.55, BEL, body, 0, 1.05, 0.34, 0.82, 1.1, 0.55);
  [-1, 1].forEach(s => {
    sph(0.4, B, body, s * 0.52, 0.45, 0.05, 1, 1.05, 1.25);
    box(0.34, 0.14, 0.55, B2, body, s * 0.54, 0.07, 0.32);
    for (let k = -1; k <= 1; k++) { const cl = mesh(new THREE.ConeGeometry(0.04, 0.12, 4), 0xc9ccd4, body, s * 0.54 + k * 0.1, 0.06, 0.62); cl.rotation.x = Math.PI / 2; }
  });
  const arms = [-1, 1].map(s => { const a = new THREE.Group(); a.position.set(s * 0.55, 1.6, 0.32); body.add(a); sph(0.16, B, a, 0, -0.3, 0.06, 1, 2.1, 1); return a; });
  const neck = sph(0.4, B, body, 0, 1.95, 0.1, 1, 1, 0.95);
  const head = new THREE.Group(); head.position.set(0, 2.4, 0.15); body.add(head);
  sph(0.55, B, head, 0, 0, 0, 1.18, 0.88, 1.0);
  sph(0.38, B, head, 0, -0.14, 0.42, 1.12, 0.66, 0.9);
  [-1, 1].forEach(s => box(0.05, 0.04, 0.03, 0x050506, head, s * 0.1, -0.08, 0.76));
  const eyeM = mat(0x9fe84a, { emissive: 0x3d7a12 });
  [-1, 1].forEach(s => {
    sph(0.21, eyeM, head, s * 0.31, 0.1, 0.4, 1, 1.12, 0.6);
    box(0.06, 0.22, 0.03, 0x040404, head, s * 0.31, 0.1, 0.53);
    sph(0.03, 0xffffff, head, s * 0.27, 0.18, 0.54);
  });
  [-1, 1].forEach(s => { const h = mesh(new THREE.ConeGeometry(0.09, 0.6, 5), 0x9aa0ab, head, s * 0.26, 0.42, -0.28); h.rotation.set(-1.0, 0, s * -0.35); });
  [-1, 1].forEach(s => { const h = mesh(new THREE.ConeGeometry(0.06, 0.38, 5), 0x9aa0ab, head, s * 0.42, 0.28, -0.18); h.rotation.set(-1.1, 0, s * -0.7); });
  [-1, 1].forEach(s => { const f = mesh(new THREE.ConeGeometry(0.11, 0.42, 4), B2, head, s * 0.62, 0.05, -0.12); f.rotation.z = s * -1.3; });
  for (let i = 0; i < 7; i++) { const sp = mesh(new THREE.ConeGeometry(0.08, 0.28, 4), B2, body, 0, 2.0 - i * 0.26, -0.62 + Math.max(0, 0.12 - Math.abs(i - 3) * 0.03)); sp.rotation.x = -0.7; }
  const tail = []; let prev = body, px = 0, py = 0.35, pz = -0.55;
  for (let i = 0; i < 6; i++) {
    const tg = new THREE.Group(); tg.position.set(px, py, pz); prev.add(tg);
    sph(0.24 - i * 0.03, B, tg, 0, 0, -0.18, 1, 0.9, 1.6);
    const ts = mesh(new THREE.ConeGeometry(0.05, 0.18, 4), B2, tg, 0, 0.18 - i * 0.02, -0.18); ts.rotation.x = -0.6;
    tail.push(tg); prev = tg; px = 0; py = -0.02; pz = -0.4;
  }
  [-1, 1].forEach(s => { const fin = mesh(new THREE.ConeGeometry(0.16, 0.5, 3), 0x2e3038, prev, s * 0.18, 0, -0.5); fin.rotation.set(-Math.PI / 2, 0, 0); fin.scale.y = 1; fin.rotation.z = s * 0.6; });
  const wingM = new THREE.MeshPhongMaterial({ color: 0x2c2e36, side: THREE.DoubleSide, flatShading: true, shininess: 0 });
  const wings = [-1, 1].map(s => {
    const wg = new THREE.Group(); wg.position.set(s * 0.42, 1.8, -0.45); body.add(wg);
    const sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.lineTo(s * 1.0, 0.75); sh.lineTo(s * 2.1, 1.05); sh.lineTo(s * 2.5, 0.35);
    sh.lineTo(s * 1.95, -0.05); sh.lineTo(s * 1.55, -0.55); sh.lineTo(s * 1.05, -0.2); sh.lineTo(s * 0.6, -0.65); sh.lineTo(0, -0.45);
    const wm = new THREE.Mesh(new THREE.ShapeGeometry(sh), wingM); wm.castShadow = true; wg.add(wm);
    [[1.0, 0.75, 1.15], [2.1, 1.05, 2.3], [1.55, -0.55, 1.65], [0.6, -0.65, 0.9]].forEach(b => {
      const len = Math.hypot(b[0], b[1]); const r = box(0.06, len, 0.06, B2, wg, s * b[0] / 2, b[1] / 2, 0.01);
      r.rotation.z = -s * Math.atan2(b[0], b[1]);
    });
    wg.rotation.y = s * 0.55;
    return wg;
  });
  d.userData = { head, wings, arms, tail, body };
  return d;
}


/* ---------- Utilidades estilo League ---------- */
const sphM = (r, c, p, x, y, z, sx, sy, sz, o) => { const m = mesh(new THREE.SphereGeometry(r, 9, 7), c, p, x, y, z, o); m.scale.set(sx || 1, sy || 1, sz || 1); return m; };
function cutRect(x, X, Y, W, H, c) { x.beginPath(); x.moveTo(X + c, Y); x.lineTo(X + W - c, Y); x.lineTo(X + W, Y + c); x.lineTo(X + W, Y + H - c); x.lineTo(X + W - c, Y + H); x.lineTo(X + c, Y + H); x.lineTo(X, Y + H - c); x.lineTo(X, Y + c); x.closePath(); }
/* Cartel con marco dorado y fondo azul oscuro (estilo interfaz de MOBA) */
function hexPanel(lines, w, h) {
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
  const x = c.getContext('2d'), H = c.height;
  const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#13233f'); bg.addColorStop(1, '#060c18');
  cutRect(x, 10, 10, 492, H - 20, 34); x.fillStyle = bg; x.fill();
  const gd = x.createLinearGradient(0, 0, 0, H); gd.addColorStop(0, '#f0e6d2'); gd.addColorStop(0.45, '#c8aa6e'); gd.addColorStop(1, '#785a28');
  x.lineWidth = 10; x.strokeStyle = gd; x.stroke();
  cutRect(x, 26, 26, 460, H - 52, 24); x.lineWidth = 2.5; x.strokeStyle = 'rgba(200,170,110,0.7)'; x.stroke();
  [[40, H / 2], [472, H / 2]].forEach(p => { x.save(); x.translate(p[0], p[1]); x.rotate(Math.PI / 4); x.fillStyle = '#0ac8b9'; x.shadowColor = '#0ac8b9'; x.shadowBlur = 18; x.fillRect(-9, -9, 18, 18); x.restore(); });
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const n = lines.length, big = Math.min((H - 60) / (n + 0.3) * 1.05, 84), small = big * 0.5;
  let y = (H - (big + (n - 1) * small * 1.4)) / 2 + big / 2;
  lines.forEach((t, i) => {
    let fs = i ? small : big; const f = () => (i ? 'italic ' : 'bold ') + fs + 'px Georgia, "Times New Roman", serif';
    x.font = f(); while (x.measureText(t).width > 400 && fs > 10) { fs -= 2; x.font = f(); }
    if (!i) { const tg = x.createLinearGradient(0, y - fs / 2, 0, y + fs / 2); tg.addColorStop(0, '#fff3cf'); tg.addColorStop(1, '#c8aa6e'); x.fillStyle = tg; x.shadowColor = 'rgba(0,0,0,0.8)'; x.shadowBlur = 8; }
    else { x.fillStyle = '#a3c9d9'; x.shadowBlur = 0; }
    if (!i) x.letterSpacing = '6px';
    x.fillText(t, 256, y); y += i ? small * 1.4 : big / 2 + small * 0.9;
  });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
}
/* Barra de vida estilo MOBA (con cuadro de nivel). Devuelve {sprite, set(hp)} */
function mobaBar(name, lvl, color, wide) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d'), t = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  sp.scale.set(wide ? 2.8 : 1.9, wide ? 0.7 : 0.475, 1);
  let last = -1;
  function set(hp) {
    const q = Math.round(hp * 100) / 100; if (q === last) return; last = q;
    x.clearRect(0, 0, 512, 128);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = 'bold 40px Georgia, serif'; x.lineWidth = 7; x.strokeStyle = 'rgba(0,0,0,0.85)';
    x.strokeText(name, 280, 30); x.fillStyle = wide ? '#f0d38a' : '#ffffff'; x.fillText(name, 280, 30);
    const bx = 96, by = 66, bw = 390, bh = 40;
    x.fillStyle = '#010a13'; x.fillRect(bx - 5, by - 5, bw + 10, bh + 10);
    x.strokeStyle = '#785a28'; x.lineWidth = 3; x.strokeRect(bx - 5, by - 5, bw + 10, bh + 10);
    x.fillStyle = '#1e2328'; x.fillRect(bx, by, bw, bh);
    const gr = x.createLinearGradient(0, by, 0, by + bh); gr.addColorStop(0, color[0]); gr.addColorStop(1, color[1]);
    x.fillStyle = gr; x.fillRect(bx, by, bw * q, bh);
    x.fillStyle = 'rgba(0,0,0,0.55)'; for (let i = 1; i < 10; i++) x.fillRect(bx + i * bw / 10, by, 2, i % 5 ? bh * 0.45 : bh);
    if (lvl) {
      x.fillStyle = '#010a13'; x.fillRect(30, 56, 60, 60); x.strokeStyle = '#c8aa6e'; x.lineWidth = 4; x.strokeRect(30, 56, 60, 60);
      x.fillStyle = '#f0e6d2'; x.font = 'bold 34px Georgia, serif'; x.fillText(lvl, 60, 88);
    }
    t.needsUpdate = true;
  }
  set(1); return { sprite: sp, set };
}
/* Venado espíritu del bosque (diseño propio) */
function makeFawn() {
  const f = new THREE.Group(), FUR = 0xd4a06c, CREAM = 0xf6e6cc, MINT = 0x8fd9b6, MINT2 = 0x6fc49c, DARK = 0x3a2a20;
  const parts = {};
  parts.legs = [-1, 1].map(s => {
    const hip = new THREE.Group(); hip.position.set(s * 0.14, 0.74, 0); f.add(hip);
    sphM(0.11, FUR, hip, 0, -0.12, 0.02, 1, 1.6, 1.15);
    const shin = cyl(0.045, 0.034, 0.44, 6, FUR, hip, 0, -0.46, -0.06); shin.rotation.x = 0.25;
    box(0.09, 0.08, 0.13, DARK, hip, 0, -0.7, -0.02);
    return hip;
  });
  const torso = new THREE.Group(); torso.position.y = 0.97; f.add(torso);
  cyl(0.13, 0.17, 0.42, 8, MINT, torso, 0, 0, 0);
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * TAU, lf = mesh(new THREE.ConeGeometry(0.08, 0.32, 4), i % 2 ? MINT : MINT2, torso, Math.sin(a) * 0.18, -0.27, Math.cos(a) * 0.18);
    lf.rotation.set(Math.PI + Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3);
  }
  sphM(0.1, CREAM, torso, 0, 0.24, 0.03, 1, 0.8, 1);
  const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 10, 1, true, Math.PI / 2, Math.PI), new THREE.MeshPhongMaterial({ color: 0x3f8f5a, flatShading: true, side: THREE.DoubleSide, shininess: 0 }));
  cloak.position.set(0, 0.0, -0.03); cloak.castShadow = true; torso.add(cloak);
  for (let i = 0; i < 5; i++) { const lf = mesh(new THREE.ConeGeometry(0.06, 0.22, 4), 0x56a86c, torso, -0.2 + i * 0.1, 0.27, -0.09); lf.rotation.x = -0.4; }
  parts.arms = [-1, 1].map(s => {
    const sh = new THREE.Group(); sh.position.set(s * 0.19, 1.17, 0); f.add(sh);
    cyl(0.045, 0.04, 0.36, 6, MINT, sh, 0, -0.17, 0); sphM(0.046, FUR, sh, 0, -0.37, 0);
    return sh;
  });
  // linterna en la mano derecha
  const lan = new THREE.Group(); lan.position.set(0, -0.37, 0); parts.arms[1].add(lan);
  cyl(0.016, 0.016, 1.0, 5, 0x7a5a3a, lan, 0, 0.15, 0);
  const lantern = new THREE.Group(); lantern.position.set(0, 0.68, 0.08); lan.add(lantern);
  box(0.03, 0.12, 0.03, 0x2b2a2e, lantern, 0, 0.1, 0);
  const core = mesh(new THREE.OctahedronGeometry(0.075), new THREE.MeshBasicMaterial({ color: 0xc8ffb0 }), lantern, 0, -0.03, 0, { noShadow: true });
  [-1, 1].forEach(s => [-1, 1].forEach(q => box(0.012, 0.16, 0.012, 0x2b2a2e, lantern, s * 0.06, -0.03, q * 0.06)));
  box(0.15, 0.02, 0.15, 0x2b2a2e, lantern, 0, 0.05, 0); box(0.15, 0.02, 0.15, 0x2b2a2e, lantern, 0, -0.11, 0);
  const lglow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0x9dff9a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  lglow.scale.set(0.7, 0.7, 1); lantern.add(lglow);
  // cabeza
  const head = new THREE.Group(); head.position.y = 1.42; f.add(head);
  sphM(0.22, FUR, head, 0, 0, 0, 1, 0.95, 0.95);
  sphM(0.11, CREAM, head, 0, -0.08, 0.17, 1, 0.78, 1);
  sphM(0.035, DARK, head, 0, -0.05, 0.27);
  [-1, 1].forEach(s => {
    sphM(0.058, 0x241a14, head, s * 0.1, 0.03, 0.165, 0.9, 1.25, 0.5);
    sphM(0.02, 0xffffff, head, s * 0.088, 0.075, 0.19, 1, 1, 1, { noShadow: true });
    sphM(0.025, CREAM, head, s * 0.06, 0.15, 0.17, 1, 1, 0.5, { noShadow: true });
    const ear = mesh(new THREE.ConeGeometry(0.075, 0.28, 5), FUR, head, s * 0.23, 0.07, -0.03); ear.rotation.z = s * -1.25; ear.scale.z = 0.5;
    const inner = mesh(new THREE.ConeGeometry(0.045, 0.2, 5), 0xf2b8a8, head, s * 0.235, 0.07, -0.0); inner.rotation.z = s * -1.25; inner.scale.z = 0.3;
    // cuernitos con hojas brillantes
    const an = new THREE.Group(); an.position.set(s * 0.09, 0.17, -0.04); an.rotation.set(-0.35, 0, s * -0.35); head.add(an);
    cyl(0.016, 0.024, 0.3, 5, 0xe8d8b8, an, 0, 0.15, 0);
    const br = cyl(0.012, 0.016, 0.16, 5, 0xe8d8b8, an, s * 0.05, 0.2, 0); br.rotation.z = s * -0.9;
    const leafM = mat(0xa8f5a0, { emissive: 0x2f9a45 });
    [[0, 0.32], [s * 0.12, 0.26]].forEach(p => { const l = mesh(new THREE.OctahedronGeometry(0.045), leafM, an, p[0], p[1], 0, { noShadow: true }); l.scale.set(0.6, 1.4, 0.4); });
  });
  sphM(0.07, CREAM, f, 0, 0.84, -0.17);
  f.userData = { parts, head, torso, lantern, lglow, core };
  return f;
}
/* Dragón de fuego (diseño propio, cuadrúpedo) */
function makeFireDrake() {
  const d = new THREE.Group(), body = new THREE.Group(); d.add(body);
  const RED = 0xb8382a, RED2 = 0x8e2a20, BELLY = 0xf0a24a;
  const lava = mat(0xffa63a, { emissive: 0xff5a10 });
  sphM(0.85, RED, body, 0, 1.1, 0, 1.15, 0.92, 1.45);
  sphM(0.62, BELLY, body, 0, 0.85, 0.15, 1.05, 0.75, 1.25);
  [[0.75, 0.3, 0.2], [-0.75, 0.25, -0.3], [0.7, 0.05, -0.55]].forEach(p => box(0.06, 0.35, 0.03, lava, body, p[0], 1.15 + p[1] * 0.3, p[2], { noShadow: true }).rotation.z = p[1]);
  const legs = [];
  [[-1, 0.7], [1, 0.7], [-1, -0.7], [1, -0.7]].forEach(([s, z]) => {
    const lg = new THREE.Group(); lg.position.set(s * 0.62, 0.75, z); body.add(lg);
    sphM(0.32, RED, lg, 0, -0.05, 0, 1, 1.2, 1.1);
    cyl(0.17, 0.14, 0.45, 6, RED2, lg, 0, -0.45, 0.05);
    box(0.36, 0.14, 0.42, RED2, lg, 0, -0.68, 0.12);
    for (let k = -1; k <= 1; k++) { const cl = mesh(new THREE.ConeGeometry(0.04, 0.14, 4), 0xf3e2c0, lg, k * 0.11, -0.7, 0.36); cl.rotation.x = Math.PI / 2; }
    legs.push(lg);
  });
  const neck = new THREE.Group(); neck.position.set(0, 1.45, 1.05); body.add(neck);
  sphM(0.42, RED, neck, 0, 0.1, 0.1, 1, 1.1, 1.2);
  const head = new THREE.Group(); head.position.set(0, 0.55, 0.55); neck.add(head);
  sphM(0.42, RED, head, 0, 0, 0, 1.1, 0.85, 1.05);
  sphM(0.3, RED, head, 0, -0.08, 0.42, 1, 0.7, 1.15);
  const jaw = new THREE.Group(); jaw.position.set(0, -0.2, 0.2); head.add(jaw);
  sphM(0.24, BELLY, jaw, 0, -0.03, 0.25, 1, 0.45, 1.2);
  [-1, 1].forEach(s => {
    sphM(0.1, mat(0xffe14a, { emissive: 0xc88a00 }), head, s * 0.24, 0.12, 0.3, 1, 0.75, 0.6, { noShadow: true });
    box(0.03, 0.12, 0.02, 0x200a05, head, s * 0.24, 0.12, 0.36);
    const h1 = mesh(new THREE.ConeGeometry(0.09, 0.6, 5), 0x3a2622, head, s * 0.25, 0.32, -0.2); h1.rotation.set(-1.2, 0, s * -0.3);
    const h2 = mesh(new THREE.ConeGeometry(0.05, 0.3, 5), 0x3a2622, head, s * 0.4, 0.15, -0.15); h2.rotation.set(-1.0, 0, s * -0.9);
    for (let k = 0; k < 2; k++) { const tt = mesh(new THREE.ConeGeometry(0.025, 0.08, 4), 0xffffff, head, s * (0.08 + k * 0.07), -0.2, 0.68 - k * 0.06); tt.rotation.x = Math.PI; }
    box(0.04, 0.03, 0.02, 0x200a05, head, s * 0.07, -0.02, 0.76);
  });
  const flames = [];
  for (let i = 0; i < 8; i++) {
    const fl = mesh(new THREE.ConeGeometry(0.11 - i * 0.006, 0.42, 4), lava, body, 0, 2.0 - Math.abs(i - 2) * 0.08 - (i > 2 ? (i - 2) * 0.05 : 0), 1.1 - i * 0.33, { noShadow: true });
    fl.rotation.x = -0.35; flames.push(fl);
  }
  const wingM = new THREE.MeshPhongMaterial({ color: 0xd9542a, side: THREE.DoubleSide, flatShading: true, shininess: 0 });
  const wings = [-1, 1].map(s => {
    const wg = new THREE.Group(); wg.position.set(s * 0.55, 1.75, 0.25); body.add(wg);
    const sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.lineTo(s * 1.0, 0.6); sh.lineTo(s * 1.6, 0.25); sh.lineTo(s * 1.25, -0.1); sh.lineTo(s * 0.85, -0.35); sh.lineTo(s * 0.45, -0.2); sh.lineTo(0, -0.35);
    const wm = new THREE.Mesh(new THREE.ShapeGeometry(sh), wingM); wm.castShadow = true; wg.add(wm);
    [[1.0, 0.6], [1.6, 0.25], [0.85, -0.35]].forEach(b => { const len = Math.hypot(b[0], b[1]); const r = box(0.06, len, 0.06, RED2, wg, s * b[0] / 2, b[1] / 2, 0.01); r.rotation.z = -s * Math.atan2(b[0], b[1]); });
    wg.rotation.set(0.3, s * 0.4, 0);
    return wg;
  });
  const tail = []; let prev = body, pz = -1.05, py = 0.95;
  for (let i = 0; i < 6; i++) {
    const tg = new THREE.Group(); tg.position.set(0, py, pz); prev.add(tg);
    sphM(0.3 - i * 0.04, RED, tg, 0, 0, -0.2, 1, 0.85, 1.5);
    tail.push(tg); prev = tg; pz = -0.42; py = i < 2 ? -0.08 : 0.02;
  }
  const tflame = mesh(new THREE.ConeGeometry(0.16, 0.5, 5), lava, prev, 0, 0.1, -0.55, { noShadow: true }); tflame.rotation.x = -1.2;
  d.userData = { body, head, jaw, neck, wings, tail, legs, flames, tflame };
  return d;
}
/* Súbditos (diseño propio) */
function makeMinion(type, team) {
  const m = new THREE.Group(), T = team === 'red' ? 0xc0392b : 0x2f6fd8, T2 = team === 'red' ? 0x7a1f18 : 0x1b3f86, METAL = 0x9aa3ad;
  const eyeM = mat(team === 'red' ? 0xffb347 : 0x8fe3ff, { emissive: team === 'red' ? 0xa84a00 : 0x1a7ab0 });
  const legs = [-1, 1].map(s => box(0.1, 0.18, 0.12, 0x3a3a44, m, s * 0.1, 0.09, 0));
  if (type === 'cannon') {
    box(0.7, 0.3, 0.9, 0x7a5a3a, m, 0, 0.45, 0); box(0.74, 0.06, 0.94, T, m, 0, 0.62, 0);
    [-1, 1].forEach(s => [-1, 1].forEach(q => { const wh = cyl(0.17, 0.17, 0.08, 10, 0x4a3828, m, s * 0.38, 0.2, q * 0.3); wh.rotation.z = Math.PI / 2; }));
    const bar = cyl(0.11, 0.15, 0.7, 8, 0x5a5f6a, m, 0, 0.78, 0.25); bar.rotation.x = Math.PI / 2 - 0.25;
    sphM(0.17, METAL, m, 0, 0.85, -0.25); [-1, 1].forEach(s => sphM(0.03, eyeM, m, s * 0.06, 0.88, -0.1, 1, 1, 1, { noShadow: true }));
    legs.forEach(l => l.visible = false);
  } else if (type === 'caster') {
    mesh(new THREE.ConeGeometry(0.26, 0.6, 7), T, m, 0, 0.45, 0);
    sphM(0.16, T2, m, 0, 0.78, 0); [-1, 1].forEach(s => sphM(0.032, eyeM, m, s * 0.06, 0.78, 0.13, 1, 1, 1, { noShadow: true }));
    cyl(0.018, 0.018, 0.7, 5, 0x6b4a2e, m, 0.24, 0.5, 0.05);
    const orb = mesh(new THREE.IcosahedronGeometry(0.07, 0), eyeM, m, 0.24, 0.9, 0.05, { noShadow: true }); m.userData.orb = orb;
  } else {
    sphM(0.26, T, m, 0, 0.42, 0, 1, 0.95, 0.9);
    sphM(0.2, METAL, m, 0, 0.7, 0, 1, 0.8, 1); mesh(new THREE.ConeGeometry(0.05, 0.18, 4), METAL, m, 0, 0.9, 0);
    [-1, 1].forEach(s => sphM(0.032, eyeM, m, s * 0.07, 0.62, 0.18, 1, 1, 1, { noShadow: true }));
    box(0.05, 0.4, 0.03, 0xdfe6ee, m, 0.3, 0.5, 0.12).rotation.x = 0.5;
    const sh = cyl(0.15, 0.15, 0.04, 8, T2, m, -0.27, 0.42, 0.05); sh.rotation.z = Math.PI / 2;
  }
  m.userData.legs = legs; return m;
}


/* ---------- Utilidades estilo Albion ---------- */
/* Cartel de cuero oscuro con marco dorado y remaches */
function albPanel(lines, w, h, o) {
  o = o || {};
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
  const x = c.getContext('2d'), H = c.height;
  const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, o.top || '#5a3d26'); bg.addColorStop(1, o.bottom || '#2a1a10');
  roundRect(x, 8, 8, 496, H - 16, 18); x.fillStyle = bg; x.fill();
  for (let i = 0; i < 260; i++) { x.fillStyle = 'rgba(0,0,0,' + (Math.random() * 0.12) + ')'; x.fillRect(Math.random() * 512, Math.random() * H, 3, 2); }
  const gd = x.createLinearGradient(0, 0, 0, H); gd.addColorStop(0, '#f6dc8f'); gd.addColorStop(0.5, '#b8862e'); gd.addColorStop(1, '#6e4a14');
  roundRect(x, 8, 8, 496, H - 16, 18); x.lineWidth = 11; x.strokeStyle = gd; x.stroke();
  roundRect(x, 24, 24, 464, H - 48, 10); x.lineWidth = 2; x.strokeStyle = 'rgba(246,220,143,0.55)'; x.setLineDash([10, 6]); x.stroke(); x.setLineDash([]);
  [[30, 30], [482, 30], [30, H - 30], [482, H - 30]].forEach(p => { x.beginPath(); x.arc(p[0], p[1], 8, 0, TAU); x.fillStyle = '#e8c56a'; x.fill(); x.strokeStyle = '#5a3a10'; x.lineWidth = 2; x.stroke(); });
  let left = 256;
  if (o.icon === 'skull') {
    const cx = 80, cy = H / 2; x.fillStyle = '#e8e2d6';
    x.beginPath(); x.arc(cx, cy - 6, 30, 0, TAU); x.fill(); x.fillRect(cx - 16, cy + 14, 32, 18);
    x.fillStyle = '#1a0606'; x.beginPath(); x.arc(cx - 11, cy - 6, 8, 0, TAU); x.arc(cx + 11, cy - 6, 8, 0, TAU); x.fill();
    x.fillRect(cx - 9, cy + 18, 4, 12); x.fillRect(cx - 1, cy + 18, 4, 12); x.fillRect(cx + 7, cy + 18, 4, 12);
    left = 290;
  }
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const n = lines.length, big = Math.min((H - 60) / (n + 0.3) * 1.05, 82), small = big * 0.52;
  let y = (H - (big + (n - 1) * small * 1.4)) / 2 + big / 2;
  const maxW = o.icon ? 360 : 420;
  lines.forEach((t, i) => {
    let fs = i ? small : big; const f = () => 'bold ' + fs + 'px "Palatino Linotype", "Book Antiqua", Georgia, serif';
    x.font = f(); while (x.measureText(t).width > maxW && fs > 10) { fs -= 2; x.font = f(); }
    x.lineWidth = i ? 5 : 8; x.strokeStyle = 'rgba(0,0,0,0.8)'; x.strokeText(t, left, y);
    x.fillStyle = i ? '#f1e3c4' : (o.title || '#f6d27a'); x.fillText(t, left, y);
    y += i ? small * 1.4 : big / 2 + small * 0.9;
  });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
}
/* Escudo inventado del gremio: dagas cruzadas bajo una corona */
function crestTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const x = c.getContext('2d');
  x.fillStyle = '#6e1620'; x.fillRect(0, 0, 256, 512);
  x.fillStyle = '#4e0e16'; for (let i = 0; i < 512; i += 24) x.fillRect(0, i, 256, 3);
  x.fillStyle = '#d4a63a'; x.fillRect(0, 0, 256, 18); x.fillRect(0, 494, 256, 18);
  x.beginPath(); x.moveTo(0, 440); x.lineTo(128, 512); x.lineTo(256, 440); x.lineTo(256, 512); x.lineTo(0, 512); x.closePath(); x.fillStyle = '#2a0a0e'; x.fill();
  x.save(); x.translate(128, 230);
  x.beginPath(); x.moveTo(-80, -90); x.lineTo(80, -90); x.lineTo(80, 10); x.quadraticCurveTo(80, 90, 0, 120); x.quadraticCurveTo(-80, 90, -80, 10); x.closePath();
  x.fillStyle = '#1b1b22'; x.fill(); x.lineWidth = 8; x.strokeStyle = '#e2b84a'; x.stroke();
  [-1, 1].forEach(s => { x.save(); x.rotate(s * 0.7); x.fillStyle = '#d9dde4'; x.beginPath(); x.moveTo(-7, -70); x.quadraticCurveTo(14 * s, -20, 0, 50); x.lineTo(-10, 50); x.closePath(); x.fill(); x.fillStyle = '#e2b84a'; x.fillRect(-20, 48, 34, 8); x.fillStyle = '#5a3a1a'; x.fillRect(-8, 56, 10, 24); x.restore(); });
  x.fillStyle = '#e2b84a'; x.beginPath(); x.moveTo(-40, -110); x.lineTo(-40, -140); x.lineTo(-20, -122); x.lineTo(0, -150); x.lineTo(20, -122); x.lineTo(40, -140); x.lineTo(40, -110); x.closePath(); x.fill();
  x.restore();
  x.font = 'bold 44px Georgia, serif'; x.textAlign = 'center'; x.fillStyle = '#f6d27a'; x.strokeStyle = '#2a0a0e'; x.lineWidth = 6;
  x.strokeText('[FRAN]', 128, 420); x.fillText('[FRAN]', 128, 420);
  return new THREE.CanvasTexture(c);
}
/* Personaje estilo Albion: robusto, botas y guantes grandes, cabeza algo grande */
function makeAlb(o) {
  const g = new THREE.Group(), p = {};
  const skin = o.skin || 0xd8a47a;
  p.legs = [-1, 1].map(s => {
    const hip = new THREE.Group(); hip.position.set(s * 0.15, 0.82, 0); g.add(hip);
    box(0.24, 0.58, 0.26, o.pants, hip, 0, -0.28, 0);
    box(0.3, 0.3, 0.4, o.boots || 0x3a2a1d, hip, 0, -0.66, 0.05);
    box(0.32, 0.08, 0.42, o.bootTrim || 0x2a1d14, hip, 0, -0.52, 0.05);
    return hip;
  });
  const torso = new THREE.Group(); torso.position.y = 0.82; g.add(torso);
  box(0.64, 0.72, 0.4, o.shirt, torso, 0, 0.38, 0);
  box(0.68, 0.12, 0.44, o.belt || 0x3a2614, torso, 0, 0.06, 0);
  box(0.12, 0.1, 0.03, 0xd4a63a, torso, 0, 0.06, 0.23);
  if (o.apron) box(0.5, 0.8, 0.04, o.apron, torso, 0, 0.22, 0.22);
  if (o.vest) { [-1, 1].forEach(s => box(0.24, 0.66, 0.04, o.vest, torso, s * 0.2, 0.4, 0.21)); }
  if (o.pads) [-1, 1].forEach(s => sphM(0.17, o.pads, torso, s * 0.36, 0.72, 0, 1.15, 0.75, 1.1));
  if (o.cape) { const cp = box(0.66, 1.05, 0.05, o.cape, torso, 0, 0.18, -0.24); cp.rotation.x = 0.12; p.cape = cp; }
  if (o.scarf) box(0.5, 0.14, 0.44, o.scarf, torso, 0, 0.72, 0);
  p.arms = [-1, 1].map(s => {
    const sh = new THREE.Group(); sh.position.set(s * 0.4, 1.46, 0); g.add(sh);
    box(0.19, 0.5, 0.21, o.sleeve || o.shirt, sh, 0, -0.24, 0);
    box(0.23, 0.22, 0.25, o.gloves || skin, sh, 0, -0.58, 0);
    const hand = new THREE.Group(); hand.position.set(0, -0.6, 0.02); sh.add(hand); sh.userData.hand = hand;
    return sh;
  });
  const head = new THREE.Group(); head.position.y = 1.62; g.add(head);
  sphM(0.24, skin, head, 0, 0.18, 0, 0.95, 1.05, 0.95);
  if (!o.hood || o.hoodFace !== 'dark') {
    [-1, 1].forEach(s => { box(0.05, 0.06, 0.02, 0x1a120c, head, s * 0.085, 0.2, 0.215); box(0.09, 0.025, 0.02, o.brows || 0x2b1d14, head, s * 0.09, 0.27, 0.21); });
    box(0.06, 0.08, 0.06, skin, head, 0, 0.13, 0.23);
    box(0.1, 0.02, 0.02, 0x7a3e2a, head, 0, 0.05, 0.215);
  }
  if (o.beard) { box(0.38, 0.2, 0.18, o.beard, head, 0, 0.0, 0.12); box(0.26, 0.12, 0.14, o.beard, head, 0, -0.1, 0.14); }
  if (o.hair) { sphM(0.25, o.hair, head, 0, 0.28, -0.03, 0.98, 0.7, 0.98); box(0.44, 0.22, 0.15, o.hair, head, 0, 0.2, -0.18); }
  if (o.cap) { const cp = cyl(0.27, 0.28, 0.16, 10, o.cap, head, 0, 0.38, 0); cp.rotation.x = -0.1; const fe = mesh(new THREE.ConeGeometry(0.03, 0.3, 4), 0xc0392b, head, 0.2, 0.5, -0.08); fe.rotation.z = -0.6; }
  if (o.helmet) { sphM(0.27, o.helmet, head, 0, 0.24, 0, 1, 0.85, 1); box(0.05, 0.22, 0.05, o.helmet, head, 0, 0.12, 0.25); }
  if (o.hood) {
    const hd = sphM(0.29, o.hood, head, 0, 0.22, -0.03, 1.02, 1.15, 1.05);
    mesh(new THREE.ConeGeometry(0.16, 0.3, 6), o.hood, head, 0, 0.32, -0.25).rotation.x = -1.9;
    if (o.hoodFace === 'dark') {
      const face = mesh(new THREE.CircleGeometry(0.17, 12), new THREE.MeshBasicMaterial({ color: 0x07070a }), head, 0, 0.16, 0.27, { noShadow: true });
      [-1, 1].forEach(s => { const e = mesh(new THREE.SphereGeometry(0.026, 6, 4), new THREE.MeshBasicMaterial({ color: o.eyes || 0xff3040 }), head, s * 0.06, 0.2, 0.29, { noShadow: true }); e.scale.set(1.4, 0.7, 0.5); });
    } else hd.scale.z = 0.9;
  }
  p.head = head; p.torso = torso; g.userData.parts = p; return g;
}
/* Daga curva negra con filo rojo (diseño propio) */
function curvedDagger() {
  const d = new THREE.Group();
  const sh = new THREE.Shape(); sh.moveTo(-0.04, 0); sh.quadraticCurveTo(0.14, 0.28, 0.02, 0.62); sh.quadraticCurveTo(0.06, 0.3, -0.06, 0.04); sh.closePath();
  const ext = { depth: 0.02, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 6 };
  const bl = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, ext), mat(0x1c1c24, { shininess: 60, specular: 0x555566 })); bl.castShadow = true; bl.position.z = -0.01; d.add(bl);
  const eg = new THREE.Shape(); eg.moveTo(0.05, 0.08); eg.quadraticCurveTo(0.16, 0.3, 0.02, 0.6); eg.quadraticCurveTo(0.11, 0.3, 0.03, 0.1); eg.closePath();
  const edge = new THREE.Mesh(new THREE.ShapeGeometry(eg), new THREE.MeshBasicMaterial({ color: 0xff2a3a, side: THREE.DoubleSide }));
  edge.position.z = 0.022; d.add(edge); const e2 = edge.clone(); e2.position.z = -0.022; d.add(e2);
  box(0.2, 0.04, 0.06, 0x2a1416, d, 0, 0, 0);
  box(0.05, 0.18, 0.05, 0x3a2418, d, 0, -0.1, 0);
  mesh(new THREE.OctahedronGeometry(0.035), mat(0xff3040, { emissive: 0xa00010 }), d, 0, 0, 0.04, { noShadow: true });
  return d;
}
/* Buey de carga con alforjas (diseño propio) */
function makeOx() {
  const o = new THREE.Group(), B = 0x7a5534, B2 = 0x5e3f25, L = 0xd9c3a0;
  const body = new THREE.Group(); o.add(body);
  sphM(0.6, B, body, 0, 1.15, 0, 1.0, 0.85, 1.55);
  sphM(0.5, B, body, 0, 1.3, 0.55, 1.05, 0.9, 0.8);
  const legs = [[-1, 0.6], [1, 0.6], [-1, -0.6], [1, -0.6]].map(([s, z]) => {
    const lg = new THREE.Group(); lg.position.set(s * 0.36, 0.8, z); body.add(lg);
    box(0.2, 0.68, 0.22, B2, lg, 0, -0.34, 0); box(0.22, 0.12, 0.24, 0x2a1d14, lg, 0, -0.72, 0.01); return lg;
  });
  const head = new THREE.Group(); head.position.set(0, 1.25, 1.15); body.add(head);
  box(0.46, 0.44, 0.5, B, head, 0, 0, 0);
  box(0.4, 0.28, 0.25, L, head, 0, -0.1, 0.32);
  [-1, 1].forEach(s => {
    box(0.04, 0.05, 0.02, 0x2a1d14, head, s * 0.1, -0.08, 0.45);
    box(0.06, 0.06, 0.02, 0x111111, head, s * 0.2, 0.08, 0.25);
    const h1 = cyl(0.05, 0.08, 0.35, 6, 0xeee2c8, head, s * 0.35, 0.2, -0.05); h1.rotation.z = s * -1.1;
    const h2 = mesh(new THREE.ConeGeometry(0.05, 0.22, 6), 0xeee2c8, head, s * 0.52, 0.38, -0.05); h2.rotation.z = s * -0.3;
    const ear = box(0.18, 0.06, 0.12, B2, head, s * 0.3, 0.02, -0.12); ear.rotation.z = s * -0.3;
  });
  const blanket = box(0.95, 0.06, 1.0, 0x2f5f8a, body, 0, 1.68, -0.05);
  [-1, 1].forEach(s => { box(0.08, 0.5, 0.9, 0x2f5f8a, body, s * 0.52, 1.45, -0.05); box(0.08, 0.06, 0.92, 0xd4a63a, body, s * 0.53, 1.2, -0.05); });
  [-1, 1].forEach(s => { box(0.3, 0.42, 0.55, 0x8a5f3c, body, s * 0.7, 1.2, -0.2); box(0.32, 0.08, 0.57, 0x5a3a22, body, s * 0.7, 1.42, -0.2); });
  box(0.7, 0.35, 0.5, 0xa57a4f, body, 0, 1.88, -0.3); cyl(0.12, 0.12, 0.8, 8, 0x8a6a3c, body, 0, 2.15, -0.3).rotation.z = Math.PI / 2;
  const tail = new THREE.Group(); tail.position.set(0, 1.35, -0.9); body.add(tail);
  box(0.06, 0.6, 0.06, B2, tail, 0, -0.3, 0); box(0.12, 0.16, 0.12, 0x2a1d14, tail, 0, -0.62, 0);
  o.userData = { head, tail, legs, body }; return o;
}


/* ---------- Utilidades estilo anime/Genshin ---------- */
/* Cartel color crema con marco dorado fino (estilo interfaz de RPG anime) */
function genPanel(lines, w, h, o) {
  o = o || {};
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
  const x = c.getContext('2d'), H = c.height;
  const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, o.top || '#f4eee2'); bg.addColorStop(1, o.bottom || '#e2d8c4');
  roundRect(x, 10, 10, 492, H - 20, 26); x.fillStyle = bg; x.fill();
  x.lineWidth = 6; x.strokeStyle = '#d3bc8e'; x.stroke();
  roundRect(x, 24, 24, 464, H - 48, 16); x.lineWidth = 2; x.strokeStyle = 'rgba(180,150,90,0.8)'; x.stroke();
  [[24, H / 2], [488, H / 2], [256, 24], [256, H - 24]].forEach(p => { x.save(); x.translate(p[0], p[1]); x.rotate(Math.PI / 4); x.fillStyle = '#d3bc8e'; x.fillRect(-7, -7, 14, 14); x.restore(); });
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const n = lines.length, big = Math.min((H - 60) / (n + 0.3) * 1.05, 80), small = big * 0.52;
  let y = (H - (big + (n - 1) * small * 1.4)) / 2 + big / 2;
  lines.forEach((t, i) => {
    let fs = i ? small : big; const f = () => (i ? '' : 'bold ') + fs + 'px "Segoe UI", "Trebuchet MS", sans-serif';
    x.font = f(); while (x.measureText(t).width > 420 && fs > 10) { fs -= 2; x.font = f(); }
    x.fillStyle = i ? '#6b7385' : (o.title || '#495366'); x.fillText(t, 256, y);
    y += i ? small * 1.4 : big / 2 + small * 0.9;
  });
  if (o.stars) { x.font = 'bold 40px "Segoe UI", sans-serif'; x.fillStyle = '#e6b43c'; x.fillText('★'.repeat(o.stars), 256, H - 50); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
}
/* Personaje anime genérico (diseño propio): cabeza grande, ojos grandes, pelo en puntas */
function makeAnime(o) {
  const g = new THREE.Group(), p = {}, skin = o.skin || 0xffe2cf;
  p.legs = [-1, 1].map(s => {
    const hip = new THREE.Group(); hip.position.set(s * 0.1, 0.78, 0); g.add(hip);
    box(0.13, 0.5, 0.14, o.pants, hip, 0, -0.25, 0);
    box(0.15, 0.28, 0.2, o.boots || 0x3a3040, hip, 0, -0.62, 0.02);
    return hip;
  });
  const torso = new THREE.Group(); torso.position.y = 0.78; g.add(torso);
  box(0.36, 0.48, 0.22, o.shirt, torso, 0, 0.26, 0);
  box(0.4, 0.07, 0.25, o.belt || 0xd3bc8e, torso, 0, 0.04, 0);
  if (o.coat) { const ct = mesh(new THREE.ConeGeometry(0.32, 0.5, 8, 1, true), new THREE.MeshPhongMaterial({ color: o.coat, flatShading: true, side: THREE.DoubleSide, shininess: 0 }), torso, 0, -0.12, 0); ct.castShadow = true; }
  if (o.scarf) box(0.3, 0.1, 0.26, o.scarf, torso, 0, 0.52, 0);
  p.arms = [-1, 1].map(s => {
    const sh = new THREE.Group(); sh.position.set(s * 0.24, 1.26, 0); g.add(sh);
    box(0.1, 0.42, 0.11, o.sleeve || o.shirt, sh, 0, -0.2, 0); sphM(0.055, skin, sh, 0, -0.45, 0);
    return sh;
  });
  const head = new THREE.Group(); head.position.y = 1.4; g.add(head);
  sphM(0.24, skin, head, 0, 0.2, 0, 1, 1.05, 0.95);
  [-1, 1].forEach(s => {
    sphM(0.06, o.eyes || 0x3a4a8a, head, s * 0.09, 0.17, 0.2, 0.75, 1.15, 0.4, { noShadow: true });
    sphM(0.02, 0xffffff, head, s * 0.08, 0.21, 0.225, 1, 1, 1, { noShadow: true });
    sphM(0.03, 0xffb0b0, head, s * 0.14, 0.09, 0.19, 1, 0.5, 0.4, { noShadow: true });
  });
  if (o.hair) {
    sphM(0.26, o.hair, head, 0, 0.29, -0.03, 1.0, 0.85, 1.0);
    for (let i = 0; i < 5; i++) { const b = mesh(new THREE.ConeGeometry(0.06, 0.22, 4), o.hair, head, -0.16 + i * 0.08, 0.3, 0.2); b.rotation.x = Math.PI - 0.5; b.rotation.z = (i - 2) * 0.15; }
    for (let i = 0; i < 6; i++) { const a = Math.PI * 0.6 + i / 5 * Math.PI * 0.8; const sp = mesh(new THREE.ConeGeometry(0.07, 0.3, 4), o.hair, head, Math.sin(a) * 0.22, 0.28, Math.cos(a) * 0.22); sp.rotation.set(Math.cos(a) * 1.2, 0, -Math.sin(a) * 1.2); }
    if (o.longHair) box(0.4, 0.5, 0.1, o.hair, head, 0, 0.0, -0.2);
  }
  p.head = head; p.torso = torso; g.userData.parts = p; return g;
}
/* Pimpón: compañera flotante (diseño propio) */
function makePimpon() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const SK = 0xffe9de, HAIR = 0xf6f6fb, NAVY = 0x23305e;
  const head = new THREE.Group(); head.position.y = 0.55; body.add(head);
  sphM(0.26, SK, head, 0, 0, 0, 1.05, 1, 0.95);
  sphM(0.28, HAIR, head, 0, 0.1, -0.04, 1.05, 0.85, 1.0);
  for (let i = 0; i < 6; i++) { const b = mesh(new THREE.ConeGeometry(0.06, 0.2, 4), HAIR, head, -0.2 + i * 0.08, 0.1, 0.21); b.rotation.x = Math.PI - 0.6; b.rotation.z = (i - 2.5) * 0.12; }
  [-1, 1].forEach(s => {
    const lk = sphM(0.07, HAIR, head, s * 0.24, -0.15, 0.05, 0.8, 2.2, 0.8);
    sphM(0.075, 0x1d2a5a, head, s * 0.095, -0.01, 0.21, 0.75, 1.2, 0.4, { noShadow: true });
    sphM(0.025, 0xffffff, head, s * 0.08, 0.04, 0.24, 1, 1, 1, { noShadow: true });
    sphM(0.035, 0xffa8b0, head, s * 0.15, -0.08, 0.2, 1, 0.5, 0.4, { noShadow: true });
  });
  box(0.05, 0.015, 0.02, 0xd05a6a, head, 0, -0.1, 0.24, { noShadow: true });
  const halo = mesh(new THREE.TorusGeometry(0.2, 0.025, 6, 22), mat(0xffe39a, { emissive: 0xc8960a }), head, 0, 0.36, -0.05, { noShadow: true });
  halo.rotation.x = Math.PI / 2 - 0.3;
  [-1, 1].forEach(s => { const st = mesh(new THREE.OctahedronGeometry(0.045), mat(0xffe39a, { emissive: 0xc8960a }), head, s * 0.22, 0.36, -0.05, { noShadow: true }); st.scale.y = 1.6; });
  // vestido y capa
  mesh(new THREE.ConeGeometry(0.17, 0.36, 8), 0xf7f4f0, body, 0, 0.22, 0);
  box(0.2, 0.04, 0.12, 0xd3bc8e, body, 0, 0.36, 0.0);
  const cape = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.4, 10, 1, true, Math.PI / 2, Math.PI), new THREE.MeshPhongMaterial({ color: NAVY, side: THREE.DoubleSide, flatShading: true, shininess: 0 }));
  cape.position.set(0, 0.2, -0.02); body.add(cape);
  for (let i = 0; i < 6; i++) { const a = Math.PI / 2 + 0.2 + i / 5 * (Math.PI - 0.4); mesh(new THREE.OctahedronGeometry(0.02), mat(0xffffff, { emissive: 0x8899ff }), body, Math.sin(a) * 0.17, 0.15 + (i % 2) * 0.08, Math.cos(a) * 0.17 - 0.01, { noShadow: true }); }
  const arms = [-1, 1].map(s => { const a = new THREE.Group(); a.position.set(s * 0.12, 0.33, 0); body.add(a); box(0.05, 0.16, 0.05, 0xf7f4f0, a, 0, -0.08, 0); sphM(0.03, SK, a, 0, -0.17, 0); return a; });
  [-1, 1].forEach(s => box(0.05, 0.14, 0.05, 0xf7f4f0, body, s * 0.05, 0.0, 0));
  g.userData = { body, head, halo, arms }; return g;
}


/* ---------- Utilidades de la isla de ARK ---------- */
/* Cartel estilo interfaz de supervivencia: fondo oscuro translúcido con borde turquesa */
function arkPanel(lines, w, h, o) {
  o = o || {};
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
  const x = c.getContext('2d'), H = c.height;
  x.fillStyle = 'rgba(8,22,30,0.84)'; cutRect(x, 6, 6, 500, H - 12, 18); x.fill();
  x.strokeStyle = o.border || '#57e3ff'; x.lineWidth = 4; x.stroke();
  x.lineWidth = 8; const L = 34;
  [[14, 14, 1, 1], [498, 14, -1, 1], [14, H - 14, 1, -1], [498, H - 14, -1, -1]].forEach(([px, py, sx, sy]) => { x.beginPath(); x.moveTo(px, py + sy * L); x.lineTo(px, py); x.lineTo(px + sx * L, py); x.stroke(); });
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const n = lines.length, big = Math.min((H - 50) / (n + 0.3) * 1.05, 88), small = big * 0.5;
  let y = (H - (big + (n - 1) * small * 1.4)) / 2 + big / 2;
  lines.forEach((t, i) => {
    let fs = i ? small : big; const f = () => 'bold ' + fs + 'px "Trebuchet MS", Arial, sans-serif';
    x.font = f(); while (x.measureText(t).width > 440 && fs > 10) { fs -= 2; x.font = f(); }
    x.shadowColor = o.border || '#57e3ff'; x.shadowBlur = i ? 0 : 14;
    x.fillStyle = i ? '#bfefff' : (o.title || '#ffffff'); x.fillText(t, 256, y);
    y += i ? small * 1.4 : big / 2 + small * 0.9;
  });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
}
function ironSword() {
  const s = new THREE.Group();
  box(0.06, 0.75, 0.02, mat(0xd8dde4, { shininess: 90, specular: 0xffffff }), s, 0, 0.5, 0);
  box(0.22, 0.04, 0.06, 0x6a717b, s, 0, 0.12, 0); box(0.05, 0.18, 0.05, 0x5a3f2a, s, 0, 0.02, 0);
  return s;
}
/* ---------- Vóxeles: las criaturas se dibujan como esculturas de cubitos ---------- */
let VOXMODE = false;
function voxBuild(fn) { VOXMODE = true; try { return fn(); } finally { VOXMODE = false; } }
const voxMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
const voxGlow = new THREE.MeshBasicMaterial({ color: 0xffffff });
const voxGeo = {};
function voxPrim(e, vs) {
  const g = e.vp.geo, P = g.parameters || {}, m = e.vp.mat;
  let test, bb;
  const half = vs * 0.55;
  switch (g.type) {
    case 'SphereGeometry': { const r = Math.max(P.radius, half); test = (x, y, z) => x * x + y * y + z * z <= r * r; bb = [-r, -r, -r, r, r, r]; break; }
    case 'OctahedronGeometry': { const r = Math.max(P.radius, half); test = (x, y, z) => Math.abs(x) + Math.abs(y) + Math.abs(z) <= r; bb = [-r, -r, -r, r, r, r]; break; }
    case 'ConeGeometry': { const r = Math.max(P.radius, half), h = P.height; test = (x, y, z) => y >= -h / 2 && y <= h / 2 && Math.hypot(x, z) <= Math.max(r * (h / 2 - y) / h, y < h / 2 - vs ? half * 0.7 : 0); bb = [-r, -h / 2, -r, r, h / 2, r]; break; }
    case 'CylinderGeometry': { const rt = Math.max(P.radiusTop, half), rb = Math.max(P.radiusBottom, half), h = P.height, R = Math.max(rt, rb); test = (x, y, z) => Math.abs(y) <= h / 2 && Math.hypot(x, z) <= rb + (rt - rb) * (y / h + 0.5); bb = [-R, -h / 2, -R, R, h / 2, R]; break; }
    case 'BoxGeometry': { const w = P.width / 2, h = P.height / 2, d = Math.max(P.depth / 2, half); test = (x, y, z) => Math.abs(x) <= w && Math.abs(y) <= h && Math.abs(z) <= d; bb = [-w, -h, -d, w, h, d]; break; }
    case 'TorusGeometry': { const R = P.radius, t = Math.max(P.tube, half), arc = P.arc || TAU; test = (x, y, z) => { const q = Math.hypot(x, y) - R; if (q * q + z * z > t * t) return false; if (arc < TAU - 0.01) { let a = Math.atan2(y, x); if (a < 0) a += TAU; return a <= arc; } return true; }; bb = [-R - t, -R - t, -t, R + t, R + t, t]; break; }
    case 'Tube': {
      const pts = P.pts, n = pts.length, rad = P.radii, k = rad.length - 1;
      const rAt = t => { const f = t * k, i = Math.min(k - 1, Math.floor(f)), u = f - i, s = u * u * (3 - 2 * u); return rad[i] + (rad[i + 1] - rad[i]) * s; };
      const maxR = Math.max(...rad), thin = maxR < vs * 0.6;
      const rr0 = pts.map((p, i) => { const r = rAt(n > 1 ? i / (n - 1) : 0); return thin ? Math.max(r, half * 0.9) : Math.max(r, i === 0 || i === n - 1 ? r : half * 0.5); });
      const R = Math.max(...rr0);
      let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      pts.forEach(p => { for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], p[a] - R); mx[a] = Math.max(mx[a], p[a] + R); } });
      bb = [...mn, ...mx];
      test = (x, y, z) => {
        for (let i = 0; i < n - 1; i++) {
          const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = dx * dx + dy * dy + dz * dz;
          let u = L > 0 ? ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / L : 0; u = u < 0 ? 0 : u > 1 ? 1 : u;
          const r = rr0[i] + (rr0[i + 1] - rr0[i]) * u, px = a[0] + dx * u - x, py = a[1] + dy * u - y, pz = a[2] + dz * u - z;
          if (px * px + py * py + pz * pz <= r * r) return true;
        }
        return false;
      };
      break;
    }
    case 'Sheet': {
      const poly = P.poly, th = Math.max(P.depth, vs * 1.05) / 2;
      let mnx = 1e9, mny = 1e9, mxx = -1e9, mxy = -1e9; poly.forEach(p => { mnx = Math.min(mnx, p.x); mny = Math.min(mny, p.y); mxx = Math.max(mxx, p.x); mxy = Math.max(mxy, p.y); });
      test = (x, y, z) => { if (Math.abs(z) > th) return false; let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
      bb = [mnx, mny, -th, mxx, mxy, th]; break;
    }
    default: return null;
  }
  const col = m.color ? m.color.clone() : new THREE.Color(0xffffff);
  const glow = !!(m.isMeshBasicMaterial || (m.emissive && m.emissive.r + m.emissive.g + m.emissive.b > 0.25));
  // caja en el espacio del grupo
  const M = e.M, c = V(0, 0, 0); let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < 8; i++) { c.set(i & 1 ? bb[3] : bb[0], i & 2 ? bb[4] : bb[1], i & 4 ? bb[5] : bb[2]).applyMatrix4(M); mn = [Math.min(mn[0], c.x), Math.min(mn[1], c.y), Math.min(mn[2], c.z)]; mx = [Math.max(mx[0], c.x), Math.max(mx[1], c.y), Math.max(mx[2], c.z)]; }
  return { test, inv: e.inv.elements, mn, mx, col, glow };
}
function voxelize(root, worldVs) {
  root.updateMatrixWorld(true);
  const anim = new Set([root]);
  const collect = (ud, depth) => { if (depth > 3 || !ud) return; Object.values(ud).forEach(v => (Array.isArray(v) ? v : [v]).forEach(o => { if (o && o.isObject3D && !anim.has(o)) { anim.add(o); collect(o.userData, depth + 1); } })); };
  collect(root.userData, 0);
  const phs = []; root.traverse(o => { if (o.userData && o.userData.vp) phs.push(o); });
  const byG = new Map();
  phs.forEach(ph => {
    let A = ph.parent; while (!anim.has(A)) A = A.parent;
    const M = new THREE.Matrix4(); let o = ph;
    while (o !== A) { o.updateMatrix(); M.premultiply(o.matrix); o = o.parent; }
    if (!byG.has(A)) byG.set(A, []);
    byG.get(A).push({ M, inv: M.clone().invert(), vp: ph.userData.vp });
  });
  phs.forEach(ph => ph.parent.remove(ph));
  const ws = V(0, 0, 0), q = V(0, 0, 0);
  byG.forEach((list, A) => {
    A.getWorldScale(ws); const vs = worldVs / Math.abs(ws.x || 1);
    const prims = list.map(e => voxPrim(e, vs)).filter(Boolean);
    if (!prims.length) return;
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    prims.forEach(p => { for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], p.mn[a]); mx[a] = Math.max(mx[a], p.mx[a]); } });
    mn = mn.map(v => v - vs); mx = mx.map(v => v + vs);
    const nx = Math.ceil((mx[0] - mn[0]) / vs), ny = Math.ceil((mx[1] - mn[1]) / vs), nz = Math.ceil((mx[2] - mn[2]) / vs);
    if (nx * ny * nz > 3e6) return;
    const grid = new Int16Array(nx * ny * nz).fill(-1);
    prims.forEach((p, pi) => {
      const e = p.inv;
      const i0 = Math.max(0, Math.floor((p.mn[0] - mn[0]) / vs)), i1 = Math.min(nx - 1, Math.ceil((p.mx[0] - mn[0]) / vs));
      const j0 = Math.max(0, Math.floor((p.mn[1] - mn[1]) / vs)), j1 = Math.min(ny - 1, Math.ceil((p.mx[1] - mn[1]) / vs));
      const k0 = Math.max(0, Math.floor((p.mn[2] - mn[2]) / vs)), k1 = Math.min(nz - 1, Math.ceil((p.mx[2] - mn[2]) / vs));
      for (let i = i0; i <= i1; i++) { const x = mn[0] + (i + 0.5) * vs;
        for (let j = j0; j <= j1; j++) { const y = mn[1] + (j + 0.5) * vs;
          for (let k = k0; k <= k1; k++) { const z = mn[2] + (k + 0.5) * vs;
            const lx = e[0] * x + e[4] * y + e[8] * z + e[12], ly = e[1] * x + e[5] * y + e[9] * z + e[13], lz = e[2] * x + e[6] * y + e[10] * z + e[14];
            if (p.test(lx, ly, lz)) grid[(i * ny + j) * nz + k] = pi;
          } } }
    });
    const at = (i, j, k) => i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : grid[(i * ny + j) * nz + k];
    const cells = [[], []];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
      const v = grid[(i * ny + j) * nz + k]; if (v < 0) continue;
      if (at(i + 1, j, k) >= 0 && at(i - 1, j, k) >= 0 && at(i, j + 1, k) >= 0 && at(i, j - 1, k) >= 0 && at(i, j, k + 1) >= 0 && at(i, j, k - 1) >= 0) continue;
      cells[prims[v].glow ? 1 : 0].push([i, j, k, v]);
    }
    const key = vs.toFixed(4); const bg = voxGeo[key] || (voxGeo[key] = new THREE.BoxGeometry(vs * 0.97, vs * 0.97, vs * 0.97));
    const mtx = new THREE.Matrix4(), cc = new THREE.Color();
    cells.forEach((list2, gi) => {
      if (!list2.length) return;
      const im = new THREE.InstancedMesh(bg, gi ? voxGlow : voxMat, list2.length);
      list2.forEach(([i, j, k, v], n) => {
        mtx.makeTranslation(mn[0] + (i + 0.5) * vs, mn[1] + (j + 0.5) * vs, mn[2] + (k + 0.5) * vs); im.setMatrixAt(n, mtx);
        const h = ((i * 73856093) ^ (j * 19349663) ^ (k * 83492791)) >>> 0, f = 0.9 + (h % 1000) / 1000 * 0.16;
        cc.copy(prims[v].col).multiplyScalar(f); im.setColorAt(n, cc);
      });
      im.castShadow = !gi; im.receiveShadow = true; im.frustumCulled = false; A.add(im);
    });
  });
  return root;
}

/* ---------- Formas suaves: tubos sobre curvas de Bézier ---------- */
const smCache = {};
function smat(c, o) {
  o = o || {};
  const k = [c, o.shin, o.spec, o.em, o.op, o.add].join('|');
  if (smCache[k]) return smCache[k];
  const m = o.add
    ? new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o.op || 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    : new THREE.MeshPhongMaterial({ color: c, shininess: o.shin != null ? o.shin : 10, specular: o.spec != null ? o.spec : 0x1a1a1a, emissive: o.em || 0, flatShading: false,
      transparent: o.op != null, opacity: o.op != null ? o.op : 1, side: o.side || THREE.FrontSide });
  smCache[k] = m; return m;
}
function sm(geo, m, parent, x, y, z, shadow) {
  if (VOXMODE) { const ph = new THREE.Object3D(); ph.position.set(x || 0, y || 0, z || 0); ph.userData.vp = { geo, mat: m }; parent.add(ph); return ph; }
  const me = new THREE.Mesh(geo, m); me.position.set(x || 0, y || 0, z || 0);
  me.castShadow = !!shadow; me.receiveShadow = !!shadow; parent.add(me); return me;
}
const bz = (a, b, c, d, n) => new THREE.CubicBezierCurve3(V(...a), V(...b), V(...c), V(...d)).getPoints(Math.round((n || 10) * 1.8)).map(p => [p.x, p.y, p.z]);
const ellG = {};
function ell(r, segs) { const n = Math.round((segs || 16) * 1.75), k = r + '_' + n; return ellG[k] || (ellG[k] = new THREE.SphereGeometry(r, n, Math.round(n * 0.75))); }
function blob(r, m, parent, x, y, z, sx, sy, sz, shadow) { const b = sm(ell(r, r > 0.4 ? 18 : 12), m, parent, x, y, z, shadow); b.scale.set(sx || 1, sy || 1, sz || 1); return b; }
/* Tubo que sigue una curva y cambia de grosor de forma suave */
function taperTube(pts, radii, o) {
  o = o || {};
  const radial = Math.round((o.radial || 14) * 1.7), seg = o.seg || Math.max(18, pts.length * 3);
  const curve = new THREE.CatmullRomCurve3(pts.map(p => V(p[0], p[1], p[2])), false, 'centripetal');
  const sx = o.sx || 1, sy = o.sy || 1, n = radii.length - 1;
  const rAt = t => { const f = t * n, i = Math.min(n - 1, Math.floor(f)), k = f - i, s = k * k * (3 - 2 * k); return radii[i] + (radii[i + 1] - radii[i]) * s; };
  const pos = [], nor = [], idx = [];
  const T = V(0, 0, 0), B = V(0, 0, 0), N = V(0, 0, 0), up = V(0, 1, 0), alt = V(0, 0, 1);
  const frame = t => { curve.getTangentAt(t, T); const u = Math.abs(T.dot(up)) > 0.92 ? alt : up; B.crossVectors(T, u).normalize(); N.crossVectors(B, T).normalize(); };
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, P = curve.getPointAt(t), r = rAt(t); frame(t);
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * TAU, c = Math.cos(a), s = Math.sin(a);
      pos.push(P.x + B.x * c * r * sx + N.x * s * r * sy, P.y + B.y * c * r * sx + N.y * s * r * sy, P.z + B.z * c * r * sx + N.z * s * r * sy);
      const nx = B.x * c / sx + N.x * s / sy, ny = B.y * c / sx + N.y * s / sy, nz = B.z * c / sx + N.z * s / sy, l = Math.hypot(nx, ny, nz) || 1;
      nor.push(nx / l, ny / l, nz / l);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < radial; j++) { const a = i * (radial + 1) + j, b = a + radial + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  [[0, -1], [seg, 1]].forEach(([i, dir]) => {
    const t = i / seg, P = curve.getPointAt(t); frame(t); const c0 = pos.length / 3;
    pos.push(P.x, P.y, P.z); nor.push(T.x * dir, T.y * dir, T.z * dir);
    for (let j = 0; j < radial; j++) { const a = i * (radial + 1); if (dir < 0) idx.push(c0, a + j, a + j + 1); else idx.push(c0, a + j + 1, a + j); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}
const tube = (pts, radii, m, parent, o, shadow) => VOXMODE ? sm({ type: 'Tube', parameters: { pts, radii } }, m, parent, 0, 0, 0) : sm(taperTube(pts, radii, o), m, parent, 0, 0, 0, shadow);
/* Lámina con bordes de Bézier (alas, membranas) */
function shapeMesh(shape, m, depth) {
  const d = depth || 0.03;
  if (VOXMODE) { const ph = new THREE.Object3D(); ph.userData.vp = { geo: { type: 'Sheet', parameters: { poly: shape.getPoints(16), depth: d * 2 } }, mat: m }; return ph; }
  const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: true, bevelThickness: d * 0.5, bevelSize: d * 0.5, bevelSegments: 2, curveSegments: 32 });
  g.translate(0, 0, -d / 2); g.computeVertexNormals();
  const me = new THREE.Mesh(g, m); me.castShadow = true; return me;
}
function eyeBall(parent, x, y, z, r, iris, slit, glow) {
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
  if (!glow) blob(r, smat(0xfdf8ee, { shin: 60, spec: 0x666666 }), g, 0, 0, 0);
  blob(r * 0.72, smat(iris, { shin: 80, spec: 0x888888, em: glow ? iris : 0 }), g, 0, 0, r * 0.38, 1, 1, 0.6);
  blob(r * 0.38, smat(0x0a0a0a, { shin: 90 }), g, 0, 0, r * 0.62, slit ? 0.35 : 1, 1, 0.5);
  blob(r * 0.16, smat(0xffffff, { em: 0xffffff }), g, -r * 0.25, r * 0.28, r * 0.8);
  return g;
}
function cone(r, h, m, parent, x, y, z, rx, ry, rz) { const c = sm(new THREE.ConeGeometry(r, h, 18), m, parent, x, y, z); c.rotation.set(rx || 0, ry || 0, rz || 0); return c; }
function claw(parent, x, y, z, len, m, dir) { return tube(bz([x, y, z], [x, y + len * 0.1, z + len * 0.5], [x, y - len * 0.25, z + len * 0.9], [x, y - len * 0.55, z + len], 6), [len * 0.16, len * 0.1, 0.004], m, parent, { radial: 8 }); }

/* ---------- Terópodo (T-rex o raptor) ---------- */
function makeTheropod(o) {
  const d = new THREE.Group(), b = new THREE.Group(); d.add(b);
  const M = smat(o.c1, { shin: 14 }), M2 = smat(o.c2, { shin: 14 }), MB = smat(o.belly, { shin: 8 }), CL = smat(0xf1e8d4, { shin: 50, spec: 0x555555 });
  tube(bz([0, 2.72, 1.5], [0, 2.9, 0.6], [0, 2.75, -0.4], [0, 2.45, -1.25], 12), [0.5, 0.9, 1.0, 0.92, 0.72], M, b, { sx: 0.95, sy: 1.05 }, true);
  tube(bz([0, 2.3, 1.25], [0, 2.02, 0.45], [0, 2.05, -0.3], [0, 2.28, -0.95], 10), [0.38, 0.68, 0.7, 0.48], MB, b, { sx: 0.82, sy: 0.72 });
  for (let i = 0; i < 9; i++) { const z = 1.1 - i * 0.28, y = 3.62 - Math.abs(z - 0.3) * 0.28; blob(0.11, M2, b, 0, y, z, 0.7, 0.8, 1.4); }
  if (o.stripes) [-1, 1].forEach(s => { for (let i = 0; i < 4; i++) { const st = blob(0.35, smat(o.stripes), b, s * 0.82, 2.95 - i * 0.03, 0.7 - i * 0.48, 0.15, 0.9, 0.22); st.rotation.x = 0.4; } });
  const neck = new THREE.Group(); neck.position.set(0, 2.82, 1.35); b.add(neck);
  tube(bz([0, -0.1, -0.1], [0, 0.3, 0.3], [0, 0.55, 0.6], [0, 0.65, 0.9], 10), [0.6, 0.52, 0.46, 0.42], M, neck, { sx: 0.9 }, true);
  const head = new THREE.Group(); head.position.set(0, 0.72, 0.88); neck.add(head);
  tube(bz([0, 0.06, -0.3], [0, 0.2, 0.25], [0, 0.12, 0.8], [0, -0.02, 1.3], 12), [0.4, 0.46, 0.38, 0.3, 0.18], M, head, { sx: 1.05, sy: 0.92 }, true);
  [-1, 1].forEach(s => {
    const br = blob(0.16, M2, head, s * 0.27, 0.3, 0.42, 0.7, 0.45, 1.5); br.rotation.z = s * -0.3;
    eyeBall(head, s * 0.34, 0.2, 0.42, 0.085, 0xffc93a, true).rotation.y = s * 0.9;
    blob(0.035, smat(0x2a1a10), head, s * 0.1, 0.1, 1.22, 1, 0.6, 1);
    blob(0.13, M, head, s * 0.33, 0.02, 0.15, 0.7, 0.8, 1.2);
    for (let k = 0; k < 8; k++) cone(0.032, 0.13, CL, head, s * (0.29 - k * 0.022), -0.12, 0.3 + k * 0.12, Math.PI);
  });
  const jaw = new THREE.Group(); jaw.position.set(0, -0.12, 0); head.add(jaw);
  tube(bz([0, 0, -0.15], [0, -0.16, 0.35], [0, -0.16, 0.8], [0, -0.06, 1.18], 10), [0.3, 0.3, 0.23, 0.13], MB, jaw, { sx: 0.95, sy: 0.55 });
  [-1, 1].forEach(s => { for (let k = 0; k < 7; k++) cone(0.028, 0.11, CL, jaw, s * (0.25 - k * 0.022), 0.0, 0.3 + k * 0.12); });
  if (o.crest) for (let k = 0; k < 6; k++) { tube(bz([0, 0.4, 0.5 - k * 0.14], [0, 0.6, 0.4 - k * 0.16], [0, 0.72, 0.25 - k * 0.18], [0, 0.78, 0.1 - k * 0.2], 6), [0.05, 0.035, 0.005], smat(o.crest), head, { radial: 8 }); }
  [-1, 1].forEach(s => {
    const a = new THREE.Group(); a.position.set(s * 0.6, 2.55, 1.15); b.add(a);
    tube(bz([0, 0, 0], [0, -0.2, 0.15], [0, -0.35, 0.25], [0, -0.42, 0.42], 6), [0.13, 0.1, 0.07], M2, a);
    [-0.04, 0.04].forEach(f => claw(a, f, -0.42, 0.4, 0.14, CL));
    if (o.feathers) for (let k = 0; k < 4; k++) tube(bz([0, -0.1 - k * 0.08, 0.05], [s * 0.05, -0.2 - k * 0.08, -0.2], [s * 0.05, -0.3 - k * 0.08, -0.35], [s * 0.04, -0.35 - k * 0.08, -0.5], 5), [0.04, 0.03, 0.003], smat(o.feathers), a, { radial: 6 });
  });
  const legs = [-1, 1].map(s => {
    const lg = new THREE.Group(); lg.position.set(s * 0.62, 2.12, -0.35); b.add(lg);
    blob(0.56, M, lg, 0, -0.1, 0.05, 0.85, 1.25, 1.15, true);
    tube(bz([0, -0.55, 0.25], [0, -0.95, 0.1], [0, -1.3, -0.22], [0, -1.7, -0.12], 10), [0.32, 0.26, 0.2, 0.17], M2, lg, {}, true);
    tube(bz([0, -1.72, -0.16], [0, -1.86, 0.05], [0, -1.92, 0.3], [0, -1.94, 0.5], 8), [0.19, 0.2, 0.17, 0.12], M2, lg, { sy: 0.6 }, true);
    for (let k = -1; k <= 1; k++) { tube(bz([k * 0.1, -1.94, 0.45], [k * 0.14, -1.96, 0.6], [k * 0.16, -1.97, 0.72], [k * 0.18, -1.98, 0.82], 6), [0.075, 0.06, 0.045], M2, lg, { radial: 8 }); claw(lg, k * 0.18, -1.96, 0.8, 0.18, CL); }
    if (o.sickle) claw(lg, s * 0.16, -1.82, 0.4, 0.38, CL);
    return lg;
  });
  const tail = []; let prev = b;
  [[[0, 2.45, -1.15], [0, 2.47, -1.6], [0, 2.45, -2.0], [0, 2.4, -2.35], [0.95, 0.62]],
   [[0, -0.05, -1.15], [0, -0.05, -1.55], [0, 0, -1.95], [0, 0.03, -2.3], [0.62, 0.38]],
   [[0, 0.03, -1.15], [0, 0.06, -1.6], [0, 0.12, -2.0], [0, 0.2, -2.4], [0.38, 0.04]]].forEach((q, i) => {
    const tg = new THREE.Group(); tg.position.set(...(i ? [0, q[0][1], q[0][2]] : q[0])); prev.add(tg);
    const pts = i ? bz([0, 0, 0], [0, 0, -0.4], [0, q[2][1] - q[0][1], -0.8], [0, q[3][1] - q[0][1], -1.15], 10) : bz([0, 0, 0], [0, 0.02, -0.45], [0, 0, -0.85], [0, -0.05, -1.2], 10);
    tube(pts, [q[4][0], (q[4][0] + q[4][1]) / 2, q[4][1]], M, tg, { sx: 0.95 }, true);
    for (let k = 0; k < 4; k++) blob(0.08 - i * 0.015, M2, tg, 0, q[4][0] * (1 - k * 0.2) * 0.95, -0.2 - k * 0.3, 0.7, 0.8, 1.4);
    tail.push(tg); prev = tg;
  });
  tail[1].position.set(0, -0.05, -1.15); tail[2].position.set(0, 0.0, -1.15);
  if (o.saddle) {
    const L = smat(0x7a4a28, { shin: 25 }), L2 = smat(0x5a3418, { shin: 20 }), MT = smat(0xb8bec6, { shin: 80, spec: 0x888888 });
    blob(0.62, smat(0xa8323a), b, 0, 3.72, -0.15, 1.35, 0.14, 1.35);
    blob(0.5, L, b, 0, 3.86, -0.15, 1.1, 0.3, 1.25, true);
    const cant = sm(new THREE.TorusGeometry(0.35, 0.07, 10, 20, Math.PI), L2, b, 0, 3.9, -0.62); cant.rotation.y = 0;
    blob(0.12, L2, b, 0, 4.05, 0.38, 1, 1.3, 1);
    const strap = sm(new THREE.TorusGeometry(1.0, 0.05, 8, 40), L2, b, 0, 2.78, -0.2); strap.scale.set(0.97, 1.07, 1);
    [-1, 1].forEach(s => { tube([[s * 0.62, 3.75, -0.15], [s * 0.85, 3.3, -0.15], [s * 0.88, 3.0, -0.15]], [0.03, 0.03, 0.03], L2, b, { radial: 6 }); sm(new THREE.TorusGeometry(0.09, 0.025, 6, 12), MT, b, s * 0.9, 2.9, -0.15).rotation.y = Math.PI / 2; });
  }
  d.scale.setScalar(o.s || 1);
  d.userData = { b, head, jaw, neck, tail, legs }; return d;
}
function makeBrachio() {
  const d = new THREE.Group(), b = new THREE.Group(); d.add(b);
  const M = smat(0x8aa9b8, { shin: 12 }), M2 = smat(0x6e8d9c), MB = smat(0xd8e2dc), SP = smat(0x5d7a88);
  tube(bz([0, 5.4, 2.8], [0, 6.2, 1.2], [0, 6.1, -1.2], [0, 5.3, -2.8], 14), [1.2, 2.0, 2.1, 1.85, 1.3], M, b, { sx: 0.95, sy: 0.9 }, true);
  tube(bz([0, 4.5, 2.2], [0, 4.0, 0.8], [0, 4.0, -0.8], [0, 4.5, -2.2], 10), [0.9, 1.45, 1.45, 0.9], MB, b, { sx: 0.82, sy: 0.6 });
  for (let i = 0; i < 4; i++) { const st = blob(0.7, SP, b, 0, 7.45 - Math.abs(i - 1.5) * 0.15, 1.4 - i * 0.9, 1.6, 0.12, 0.35); }
  const legs = [[-1, 1.7], [1, 1.7], [-1, -1.7], [1, -1.7]].map(([s, z]) => {
    const lg = new THREE.Group(); lg.position.set(s * 1.25, 4.6, z); b.add(lg);
    blob(0.85, M, lg, 0, 0.1, 0, 0.9, 1.2, 1, true);
    tube(bz([0, -0.4, 0], [0, -1.6, 0.12], [0, -3.0, -0.05], [0, -4.35, 0.08], 10), [0.66, 0.55, 0.52, 0.6], M2, lg, {}, true);
    for (let k = -1; k <= 1; k++) blob(0.14, smat(0xe8e0cc, { shin: 40 }), lg, k * 0.25, -4.45, 0.5, 1, 0.7, 0.9);
    return lg;
  });
  const neck = []; let prev = b;
  [[0, 6.0, 2.6], [0, 1.8, 1.0], [0, 1.9, 0.6], [0, 1.6, 0.4]].forEach((p, i) => {
    const ng = new THREE.Group(); ng.position.set(...p); prev.add(ng);
    const r0 = [1.05, 0.78, 0.6, 0.48][i], r1 = [0.8, 0.62, 0.5, 0.42][i];
    tube(bz([0, 0, 0], [0, 0.6, 0.35], [0, 1.2, 0.6], [0, 1.9, 0.9 - i * 0.2], 10), [r0, (r0 + r1) / 2, r1], M, ng, {}, true);
    neck.push(ng); prev = ng;
  });
  const head = new THREE.Group(); head.position.set(0, 1.75, 0.5); prev.add(head);
  tube(bz([0, 0, -0.3], [0, 0.15, 0.1], [0, 0.1, 0.55], [0, -0.05, 0.95], 10), [0.42, 0.48, 0.38, 0.22], M, head, { sx: 0.85 }, true);
  blob(0.3, M2, head, 0, 0.42, 0.1, 0.8, 0.7, 1.2);
  [-1, 1].forEach(s => eyeBall(head, s * 0.3, 0.18, 0.15, 0.08, 0x3a2a1a).rotation.y = s * 1.0);
  const tail = []; prev = b;
  [[0, 5.5, -2.8, 1.4, 1.0], [0, -0.15, -2.0, 1.0, 0.6], [0, -0.2, -2.0, 0.6, 0.3], [0, -0.15, -2.0, 0.3, 0.04]].forEach((q, i) => {
    const tg = new THREE.Group(); tg.position.set(q[0], q[1], q[2]); prev.add(tg);
    tube(bz([0, 0, 0], [0, -0.1, -0.7], [0, -0.15, -1.4], [0, -0.2, -2.1], 10), [q[3], (q[3] + q[4]) / 2, q[4]], M, tg, {}, true);
    tail.push(tg); prev = tg;
  });
  d.userData = { b, legs, neck, tail }; return d;
}
function makePtero(c) {
  const d = new THREE.Group(), M = smat(c, { shin: 12 }), MW = smat(new THREE.Color(c).multiplyScalar(0.85).getHex(), { side: THREE.DoubleSide, shin: 6 }), BK = smat(0xe8c07a, { shin: 40 });
  tube(bz([0, 0, 0.6], [0, 0.05, 0.2], [0, 0, -0.3], [0, -0.05, -0.7], 10), [0.18, 0.3, 0.28, 0.08], M, d);
  const head = new THREE.Group(); head.position.set(0, 0.15, 0.62); d.add(head);
  blob(0.17, M, head, 0, 0, 0, 1, 1, 1.2);
  tube(bz([0, -0.02, 0.1], [0, -0.04, 0.45], [0, -0.07, 0.8], [0, -0.12, 1.15], 10), [0.09, 0.06, 0.035, 0.004], BK, head);
  tube(bz([0, 0.1, -0.05], [0, 0.25, -0.3], [0, 0.32, -0.55], [0, 0.35, -0.8], 8), [0.07, 0.05, 0.004], smat(0xd8503a), head, { sx: 0.3 });
  [-1, 1].forEach(s => eyeBall(head, s * 0.12, 0.05, 0.08, 0.05, 0x3a2010).rotation.y = s * 1.1);
  const wings = [-1, 1].map(s => {
    const wg = new THREE.Group(); d.add(wg);
    const sh = new THREE.Shape(); sh.moveTo(0, 0.4); sh.bezierCurveTo(s * 0.9, 0.55, s * 1.8, 0.45, s * 2.6, 0.15);
    sh.bezierCurveTo(s * 2.0, -0.05, s * 1.5, -0.2, s * 1.1, -0.45); sh.bezierCurveTo(s * 0.7, -0.35, s * 0.3, -0.55, 0, -0.5); sh.lineTo(0, 0.4);
    const w = shapeMesh(sh, MW, 0.03); w.rotation.x = -Math.PI / 2; wg.add(w);
    tube(bz([0, 0, -0.4], [s * 0.9, 0.02, -0.5], [s * 1.8, 0.02, -0.4], [s * 2.6, 0, -0.15], 10), [0.05, 0.04, 0.02], M, wg, { radial: 8 });
    return wg;
  });
  d.userData = { wings }; return d;
}
function makeDodo() {
  const d = new THREE.Group(), M = smat(0x7d8aa0, { shin: 10 }), MB = smat(0xc8cdd6), BK = smat(0xe2c48a, { shin: 30 }), LG = smat(0xe0b860, { shin: 20 });
  blob(0.34, M, d, 0, 0.48, 0, 1, 0.95, 1.15, true); blob(0.26, MB, d, 0, 0.4, 0.13, 0.95, 0.85, 0.9);
  const head = new THREE.Group(); head.position.set(0, 0.8, 0.24); d.add(head);
  blob(0.18, smat(0x8d99ad), head, 0, 0, 0, 1, 1, 1.05);
  tube(bz([0, -0.02, 0.12], [0, 0.0, 0.3], [0, -0.04, 0.42], [0, -0.13, 0.46], 10), [0.1, 0.09, 0.06, 0.02], BK, head);
  [-1, 1].forEach(s => eyeBall(head, s * 0.11, 0.05, 0.1, 0.045, 0x2a2a2a).rotation.y = s * 0.8);
  [-1, 1].forEach(s => { const w = blob(0.1, smat(0x6a7690), d, s * 0.31, 0.52, -0.02, 0.4, 1, 1.5); w.rotation.z = s * 0.4; });
  for (let k = -2; k <= 2; k++) tube(bz([k * 0.04, 0.55, -0.3], [k * 0.07, 0.7, -0.42], [k * 0.08, 0.82, -0.4], [k * 0.06, 0.88, -0.32], 6), [0.05, 0.035, 0.005], smat(0xf4f4f4), d, { radial: 8 });
  const legs = [-1, 1].map(s => { const l = new THREE.Group(); l.position.set(s * 0.12, 0.22, 0); d.add(l); tube([[0, 0.02, 0], [0, -0.1, 0.01], [0, -0.19, 0.02]], [0.035, 0.03, 0.03], LG, l, { radial: 8 }); for (let k = -1; k <= 1; k++) tube([[0, -0.2, 0.02], [k * 0.04, -0.21, 0.09], [k * 0.06, -0.21, 0.14]], [0.018, 0.015, 0.008], LG, l, { radial: 6 }); return l; });
  d.userData = { head, legs }; return d;
}
/* Cuadrúpedo genérico para las criaturas especiales */
function quadBody(b, o) {
  const M = o.M, MB = o.MB;
  tube(bz([0, o.h + 0.1, o.len * 0.55], [0, o.h + 0.25, o.len * 0.2], [0, o.h + 0.2, -o.len * 0.2], [0, o.h, -o.len * 0.55], 12), [o.r * 0.7, o.r, o.r * 0.95, o.r * 0.7], M, b, { sx: 0.9, sy: 1 }, true);
  tube(bz([0, o.h - o.r * 0.3, o.len * 0.45], [0, o.h - o.r * 0.55, o.len * 0.15], [0, o.h - o.r * 0.5, -o.len * 0.15], [0, o.h - o.r * 0.3, -o.len * 0.4], 8), [o.r * 0.5, o.r * 0.7, o.r * 0.65, o.r * 0.4], MB, b, { sx: 0.8, sy: 0.6 });
  return [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([s, f]) => {
    const lg = new THREE.Group(); lg.position.set(s * o.r * 0.62, o.h - 0.05, f * o.len * 0.38); b.add(lg);
    blob(o.r * 0.42, M, lg, 0, 0, 0, 0.9, 1.3, 1.1, true);
    const back = f < 0 ? 1 : -1;
    tube(bz([0, -o.r * 0.3, 0], [0, -o.h * 0.4, back * 0.12], [0, -o.h * 0.65, back * -0.05], [0, -o.h + 0.12, 0.02], 10), [o.r * 0.28, o.r * 0.22, o.r * 0.18, o.r * 0.16], o.M2 || M, lg, {}, true);
    blob(o.r * 0.22, o.M2 || M, lg, 0, -o.h + 0.08, 0.08, 1, 0.55, 1.4);
    if (o.claw) for (let k = -1; k <= 1; k++) claw(lg, k * o.r * 0.1, -o.h + 0.1, o.r * 0.28, 0.12, o.claw);
    return lg;
  });
}
function chainTail(b, start, segs, r0, M, lift) {
  const tail = []; let prev = b;
  for (let i = 0; i < segs; i++) {
    const tg = new THREE.Group(); tg.position.set(...(i ? [0, lift || 0, -0.85] : start)); prev.add(tg);
    const ra = r0 * (1 - i / segs), rb = r0 * (1 - (i + 1) / segs) + 0.01;
    tube(bz([0, 0, 0], [0, 0.02, -0.3], [0, (lift || 0) * 0.5, -0.6], [0, lift || 0, -0.88], 8), [ra, (ra + rb) / 2, rb], M, tg, {}, i === 0);
    tail.push(tg); prev = tg;
  }
  return tail;
}
function makeIceWolf() {
  const d = new THREE.Group(), b = new THREE.Group(); d.add(b);
  const M = smat(0xe2eff7, { shin: 20 }), M2 = smat(0xb8d4e6), BL = smat(0x5aa0d8, { shin: 20 }), ICE = smat(0xaef0ff, { shin: 120, spec: 0xffffff, em: 0x1a6a90, op: 0.88 });
  const legs = quadBody(b, { M, MB: smat(0xf6fbff), M2, h: 1.3, r: 0.62, len: 2.2, claw: smat(0x9fe8ff, { shin: 80, em: 0x1a6a90 }) });
  [-1, 1].forEach(s => { for (let i = 0; i < 3; i++) { const st = blob(0.4, BL, b, s * 0.5, 1.6, 0.5 - i * 0.5, 0.12, 0.65, 0.18); st.rotation.x = 0.4; } });
  for (let i = 0; i < 7; i++) blob(0.2, smat(0xffffff), b, 0, 1.55, 1.0 - i * 0.08, 1.8 - i * 0.15, 1.1, 1);
  const head = new THREE.Group(); head.position.set(0, 2.05, 1.35); b.add(head);
  tube(bz([0, -0.55, -0.45], [0, -0.3, -0.25], [0, -0.1, -0.1], [0, 0, 0], 8), [0.4, 0.34, 0.3], M, b === null ? head : head, {});
  tube(bz([0, 0.05, -0.15], [0, 0.12, 0.2], [0, 0.02, 0.5], [0, -0.08, 0.78], 10), [0.3, 0.32, 0.22, 0.12], M, head, { sx: 1, sy: 0.85 }, true);
  tube(bz([0, -0.12, 0.05], [0, -0.2, 0.35], [0, -0.2, 0.55], [0, -0.16, 0.72], 8), [0.2, 0.18, 0.12, 0.06], M2, head, { sy: 0.55 });
  [-1, 1].forEach(s => {
    eyeBall(head, s * 0.2, 0.12, 0.28, 0.06, 0x3fd8ff, false, true).rotation.y = s * 0.7;
    tube(bz([s * 0.16, 0.22, 0.05], [s * 0.3, 0.45, -0.15], [s * 0.38, 0.55, -0.45], [s * 0.32, 0.6, -0.75], 10), [0.07, 0.05, 0.03, 0.004], ICE, head, { radial: 10 });
    tube(bz([s * 0.24, 0.18, -0.05], [s * 0.45, 0.25, -0.15], [s * 0.55, 0.28, -0.3], [s * 0.6, 0.3, -0.45], 8), [0.05, 0.035, 0.004], ICE, head, { radial: 8 });
    const ear = blob(0.12, M, head, s * 0.24, 0.3, -0.05, 0.5, 1.2, 0.35); ear.rotation.z = s * -0.4;
  });
  for (let i = 0; i < 7; i++) { const c = sm(new THREE.OctahedronGeometry(0.14 + (i < 3 ? 0.05 : 0)), ICE, b, 0, 2.05 - i * 0.03, 0.9 - i * 0.42); c.scale.y = 2.4; c.rotation.x = -0.5; }
  const WM = smat(0x9fd8f0, { side: THREE.DoubleSide, shin: 60, op: 0.85, em: 0x103a50 });
  const wings = [-1, 1].map(s => {
    const wg = new THREE.Group(); wg.position.set(s * 0.45, 2.0, 0.3); b.add(wg);
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.bezierCurveTo(s * 0.5, 0.45, s * 1.0, 0.7, s * 1.4, 0.65);
    sh.bezierCurveTo(s * 1.2, 0.3, s * 1.0, 0.0, s * 0.8, -0.25); sh.bezierCurveTo(s * 0.5, -0.2, s * 0.25, -0.35, 0, -0.3); sh.lineTo(0, 0);
    wg.add(shapeMesh(sh, WM, 0.03)); wg.rotation.y = s * 0.6;
    tube(bz([0, 0, 0], [s * 0.5, 0.45, 0], [s * 1.0, 0.7, 0], [s * 1.4, 0.65, 0], 10), [0.05, 0.04, 0.01], ICE, wg, { radial: 8 });
    return wg;
  });
  const tail = chainTail(b, [0, 1.45, -1.15], 3, 0.32, M, 0.12);
  const tc = sm(new THREE.OctahedronGeometry(0.22), ICE, tail[2], 0, 0.12, -0.95); tc.scale.z = 2.2;
  d.userData = { b, head, wings, tail, legs }; return d;
}
function makeStormWyvern() {
  const d = new THREE.Group(), b = new THREE.Group(); d.add(b);
  const M = smat(0x2f7f8f, { shin: 25 }), M2 = smat(0x1f5f6c), MB = smat(0x8fd0c8), Y = smat(0xffe04a, { em: 0xb08a00, shin: 60 }), WM = smat(0x3a9aac, { side: THREE.DoubleSide, shin: 10 });
  tube(bz([0, 0.25, 1.05], [0, 0.3, 0.4], [0, 0.15, -0.4], [0, 0, -1.0], 12), [0.4, 0.72, 0.7, 0.45], M, b, { sx: 0.85 }, true);
  tube(bz([0, -0.15, 0.85], [0, -0.35, 0.3], [0, -0.3, -0.3], [0, -0.15, -0.8], 8), [0.3, 0.5, 0.45, 0.25], MB, b, { sx: 0.75, sy: 0.55 });
  for (let i = 0; i < 6; i++) { const st = blob(0.06, Y, b, 0, 0.92 - Math.abs(i - 2) * 0.04, 0.7 - i * 0.32, 1, 0.6, 2.2); }
  tube(bz([0, 0.3, 0.95], [0, 0.7, 1.15], [0, 1.05, 1.25], [0, 1.25, 1.45], 10), [0.35, 0.3, 0.26, 0.24], M, b, {}, true);
  const head = new THREE.Group(); head.position.set(0, 1.35, 1.55); b.add(head);
  tube(bz([0, 0.05, -0.2], [0, 0.12, 0.15], [0, 0.04, 0.5], [0, -0.06, 0.8], 10), [0.28, 0.3, 0.2, 0.08], M, head, { sy: 0.85 }, true);
  tube(bz([0, -0.12, 0.0], [0, -0.2, 0.3], [0, -0.18, 0.55], [0, -0.12, 0.72], 8), [0.18, 0.16, 0.1, 0.04], MB, head, { sy: 0.5 });
  [-1, 1].forEach(s => {
    eyeBall(head, s * 0.18, 0.12, 0.18, 0.055, 0xffe04a, true, true).rotation.y = s * 0.8;
    tube(bz([s * 0.12, 0.2, -0.05], [s * 0.2, 0.4, -0.3], [s * 0.22, 0.5, -0.6], [s * 0.18, 0.52, -0.9], 10), [0.06, 0.045, 0.025, 0.004], Y, head, { radial: 8 });
  });
  const wings = [-1, 1].map(s => {
    const wg = new THREE.Group(); wg.position.set(s * 0.45, 0.45, 0.3); b.add(wg);
    const sh = new THREE.Shape(); sh.moveTo(0, 0.2); sh.bezierCurveTo(s * 1.0, 1.0, s * 2.2, 1.1, s * 3.2, 0.8);
    sh.quadraticCurveTo(s * 2.9, 0.2, s * 2.6, -0.3); sh.quadraticCurveTo(s * 2.2, 0.0, s * 1.8, -0.6); sh.quadraticCurveTo(s * 1.4, -0.3, s * 1.0, -0.7); sh.quadraticCurveTo(s * 0.5, -0.4, 0, -0.5); sh.lineTo(0, 0.2);
    const w = shapeMesh(sh, WM, 0.035); w.rotation.x = -Math.PI / 2 + 0.55; wg.add(w);
    const bones = new THREE.Group(); bones.rotation.x = -Math.PI / 2 + 0.55; wg.add(bones);
    tube(bz([0, 0.2, 0], [s * 1.0, 1.0, 0], [s * 2.2, 1.1, 0], [s * 3.2, 0.8, 0], 12), [0.09, 0.07, 0.04, 0.01], M2, bones, { radial: 8 });
    [[2.6, -0.3], [1.8, -0.6], [1.0, -0.7]].forEach(e => tube(bz([s * 1.5, 0.95, 0], [s * (1.5 + e[0]) / 2, 0.6, 0], [s * e[0], 0.1, 0], [s * e[0], e[1], 0], 8), [0.04, 0.03, 0.01], Y, bones, { radial: 6 }));
    return wg;
  });
  [-1, 1].forEach(s => { const lg = new THREE.Group(); lg.position.set(s * 0.35, -0.3, -0.45); b.add(lg); blob(0.25, M, lg, 0, 0, 0, 0.9, 1.2, 1.1); tube(bz([0, -0.15, 0], [0, -0.45, 0.15], [0, -0.7, 0], [0, -0.85, 0.1], 8), [0.14, 0.1, 0.08], M2, lg); for (let k = -1; k <= 1; k++) claw(lg, k * 0.07, -0.86, 0.12, 0.16, Y); });
  const tail = chainTail(b, [0, 0, -0.95], 3, 0.36, M, 0.02);
  const bl = new THREE.Shape(); bl.moveTo(0, 0); bl.bezierCurveTo(0.35, -0.1, 0.3, -0.5, 0, -0.75); bl.bezierCurveTo(-0.3, -0.5, -0.35, -0.1, 0, 0);
  const blade = shapeMesh(bl, Y, 0.04); blade.position.set(0, 0, -0.85); blade.rotation.x = -Math.PI / 2; tail[2].add(blade);
  d.userData = { b, head, wings, tail }; return d;
}
function makeGlider(o) {
  const d = new THREE.Group(), b = new THREE.Group(); d.add(b); d.userData = {};
  const M = smat(0x8f7ad0, { shin: 8 }), M2 = smat(0x6f5ab0), CR = smat(0xf2e6d8), FL = smat(0x5fc8c0, { side: THREE.DoubleSide, op: 0.92, shin: 20 });
  const legs = quadBody(b, { M, MB: CR, M2, h: 0.95, r: 0.68, len: 1.9 });
  const flaps = [-1, 1].map(s => {
    const fg = new THREE.Group(); fg.position.set(s * 0.55, 1.0, 0); b.add(fg);
    const sh = new THREE.Shape(); sh.moveTo(0, 0.75); sh.bezierCurveTo(s * 0.5, 0.75, s * 0.9, 0.55, s * 1.0, 0.0); sh.bezierCurveTo(s * 0.9, -0.55, s * 0.5, -0.75, 0, -0.75); sh.lineTo(0, 0.75);
    const f = shapeMesh(sh, FL, 0.025); f.rotation.x = -Math.PI / 2; fg.add(f);
    tube(bz([0, 0, 0.75], [s * 0.55, 0, 0.7], [s * 0.95, 0, 0.45], [s * 1.0, 0, 0], 8), [0.035, 0.03, 0.02], M2, fg, { radial: 6 });
    return fg;
  });
  const head = new THREE.Group(); head.position.set(0, 1.45, 1.1); b.add(head);
  blob(0.42, M, head, 0, 0, 0, 1, 0.9, 1.05, true); blob(0.22, CR, head, 0, -0.1, 0.33, 1.15, 0.8, 0.8);
  blob(0.05, smat(0x3a2a3a), head, 0, -0.03, 0.52, 1.2, 0.8, 0.6);
  [-1, 1].forEach(s => {
    eyeBall(head, s * 0.19, 0.08, 0.3, 0.085, 0x2a1a3a).rotation.y = s * 0.5;
    const ear = blob(0.24, M2, head, s * 0.32, 0.4, -0.05, 0.6, 1.35, 0.25); ear.rotation.z = s * -0.5;
    const ei = blob(0.16, smat(0xf0b8d8), head, s * 0.33, 0.4, -0.01, 0.45, 1.1, 0.15); ei.rotation.z = s * -0.5;
  });
  const tail = new THREE.Group(); tail.position.set(0, 1.05, -0.95); b.add(tail);
  tube(bz([0, 0, 0], [0, 0.35, -0.4], [0, 0.75, -0.6], [0, 1.0, -0.4], 10), [0.25, 0.38, 0.36, 0.1], M, tail, {}, true);
  blob(0.3, CR, tail, 0, 0.95, -0.42, 0.9, 0.7, 0.9);
  const FUR = smat(0x7a66bc, { shin: 4 });
  for (let i = 0; i < 9; i++) { const z = 0.7 - i * 0.18; tube(bz([0, 1.55, z], [0.05, 1.75, z - 0.05], [0.02, 1.85, z - 0.15], [0, 1.9, z - 0.25], 5), [0.07, 0.05, 0.004], FUR, b, { radial: 6 }); }
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; tube(bz([0, 0.95, -0.42], [Math.cos(a) * 0.18, 1.0 + Math.sin(a) * 0.12, -0.5], [Math.cos(a) * 0.28, 1.0 + Math.sin(a) * 0.2, -0.45], [Math.cos(a) * 0.32, 1.0 + Math.sin(a) * 0.24, -0.35], 5), [0.06, 0.045, 0.004], CR, tail, { radial: 6 }); }
  flaps.forEach((fg, i) => { const s = i ? 1 : -1; tube(bz([0, 0, -0.75], [s * 0.5, 0, -0.75], [s * 0.9, 0, -0.55], [s * 1.0, 0, 0], 10), [0.05, 0.06, 0.04], FUR, fg, { radial: 8 }); });
  legs.forEach(lg => { for (let k = -1; k <= 1; k++) blob(0.05, M2, lg, k * 0.08, -0.9, 0.3, 1, 0.7, 1.3); });
  if (!o || !o.baby) {
    const baby = makeGlider({ baby: true }); baby.scale.setScalar(0.32); baby.position.set(1.35, 0, 0.6); baby.rotation.y = -0.6; d.add(baby);
    d.userData.baby = baby;
  }
  Object.assign(d.userData, { b, head, flaps, tail, legs }); return d;
}
function makeShadowCat() {
  const d = new THREE.Group(), b = new THREE.Group(); d.add(b);
  const M = smat(0x4a2f6e, { shin: 30 }), M2 = smat(0x2a1a44), MB = smat(0x7a5aa0), GL = smat(0xd08aff, { em: 0x8a3ad0 }), GL2 = smat(0xff9af0, { em: 0xa03a90 }), EYE = smat(0xf0c0ff, { em: 0xb060e0 });
  tube(bz([0, 1.45, 0.95], [0, 1.62, 0.35], [0, 1.58, -0.35], [0, 1.42, -0.95], 12), [0.4, 0.46, 0.4, 0.42], M, b, {}, true);
  tube(bz([0, 1.2, 0.8], [0, 1.08, 0.3], [0, 1.12, -0.3], [0, 1.22, -0.75], 10), [0.3, 0.3, 0.26, 0.28], MB, b);
  blob(0.42, M, b, 0, 1.4, 0.78, 0.85, 1.0, 0.95, true);
  tube(bz([0, 1.55, 0.9], [0, 1.78, 1.12], [0, 1.92, 1.28], [0, 2.0, 1.42], 8), [0.34, 0.3, 0.27, 0.25], M, b, {}, true);
  for (let i = 0; i < 6; i++) blob(0.05, GL, b, 0, 2.05 - i * 0.02, 0.55 - i * 0.28, 1, 0.6, 1.6);
  [-1, 1].forEach(s => { for (let i = 0; i < 4; i++) blob(0.045, GL2, b, s * 0.44, 1.5 - i * 0.03, 0.45 - i * 0.32, 0.5, 0.6, 1); });
  const head = new THREE.Group(); head.position.set(0, 2.05, 1.5); b.add(head);
  blob(0.3, M, head, 0, 0.02, 0, 1.0, 0.85, 1.05, true);
  tube(bz([0, -0.05, 0.12], [0, -0.06, 0.28], [0, -0.1, 0.4], [0, -0.12, 0.47], 8), [0.2, 0.17, 0.12, 0.07], M, head);
  blob(0.05, smat(0x1a0f26), head, 0, -0.06, 0.5, 1.2, 0.8, 0.6);
  tube(bz([0, -0.16, 0.1], [0, -0.22, 0.25], [0, -0.21, 0.35], [0, -0.18, 0.42], 6), [0.12, 0.1, 0.06], M2, head);
  [-1, 1].forEach(s => {
    eyeBall(head, s * 0.14, 0.06, 0.25, 0.06, 0xf0c0ff, true, true).rotation.y = s * 0.6;
    cone(0.1, 0.28, M, head, s * 0.18, 0.3, -0.06, -0.2, 0, s * -0.3).scale.z = 0.55;
    cone(0.06, 0.18, GL2, head, s * 0.18, 0.31, -0.03, -0.2, 0, s * -0.3).scale.z = 0.3;
  });
  // melena: tres capas de púas curvas hacia atrás
  [[0.34, 0.0, 9, GL], [0.4, -0.12, 9, M2], [0.46, -0.24, 8, GL]].forEach(([R, zo, n, mat], row) => {
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1) - 0.5) * Math.PI * 1.5 + (row % 2 ? 0.12 : 0), x = Math.sin(a) * R, y = Math.cos(a) * R * 0.85 + 0.08;
      const L = 0.55 + row * 0.12;
      tube(bz([x * 0.8, y * 0.8, zo - 0.05], [x * 1.1, y * 1.05 + 0.08, zo - 0.25], [x * 1.25, y * 1.0 + 0.06, zo - 0.25 - L * 0.6], [x * 1.3, y * 0.85, zo - 0.3 - L]), [0.075, 0.06, 0.035, 0.008], mat, head, { radial: 8 });
    }
  });
  const legs = [];
  [-1, 1].forEach(s => {
    const f = new THREE.Group(); f.position.set(s * 0.3, 1.38, 0.78); b.add(f);
    blob(0.2, M, f, 0, -0.1, 0, 0.9, 1.4, 1.0, true);
    tube(bz([0, -0.15, 0], [0, -0.4, -0.08], [0, -0.55, -0.1], [0, -0.68, -0.06], 8), [0.15, 0.12, 0.1], M, f, {}, true);
    tube(bz([0, -0.68, -0.06], [0, -0.85, 0.0], [0, -1.05, 0.04], [0, -1.24, 0.06], 8), [0.1, 0.09, 0.085], M2, f, {}, true);
    blob(0.12, M2, f, 0, -1.3, 0.12, 1.0, 0.5, 1.35);
    for (let k = -1; k <= 1; k++) claw(f, k * 0.06, -1.3, 0.26, 0.1, GL);
    legs.push(f);
    const h = new THREE.Group(); h.position.set(s * 0.3, 1.38, -0.8); b.add(h);
    blob(0.28, M, h, 0, -0.08, 0.02, 0.85, 1.3, 1.25, true);
    tube(bz([0, -0.15, 0.08], [0, -0.38, 0.0], [0, -0.55, -0.15], [0, -0.7, -0.26], 8), [0.17, 0.14, 0.11], M, h, {}, true);
    tube(bz([0, -0.7, -0.26], [0, -0.9, -0.18], [0, -1.08, -0.06], [0, -1.24, 0.0], 8), [0.1, 0.09, 0.085], M2, h, {}, true);
    blob(0.12, M2, h, 0, -1.3, 0.06, 1.0, 0.5, 1.35);
    for (let k = -1; k <= 1; k++) claw(h, k * 0.06, -1.3, 0.2, 0.1, GL);
    legs.push(h);
  });
  const tail = chainTail(b, [0, 1.45, -1.0], 4, 0.14, M, 0.16);
  blob(0.14, GL, tail[3], 0, 0.16, -0.9, 1, 1, 1.6);
  for (let i = 1; i < 4; i++) sm(new THREE.TorusGeometry(0.12 - i * 0.02, 0.025, 6, 16), GL2, tail[i], 0, 0.08, -0.4);
  d.userData = { b, head, tail, legs, pulse: new THREE.MeshBasicMaterial() }; return d;
}
/* Miembro de la tribu con armadura de hierro */
function makeTribe(o) {
  o = o || {};
  const g = new THREE.Group(), p = {}, IR = 0x8e959e, IR2 = 0x6a717b, DK = 0x3a3530, LE = 0x5a3f2a;
  p.legs = [-1, 1].map(s => {
    const hip = new THREE.Group(); hip.position.set(s * 0.15, 0.84, 0); g.add(hip);
    box(0.23, 0.58, 0.26, IR2, hip, 0, -0.28, 0);
    sphM(0.09, IR, hip, 0, -0.32, 0.12, 1, 1, 0.6);
    box(0.28, 0.24, 0.38, DK, hip, 0, -0.71, 0.04);
    return hip;
  });
  const torso = new THREE.Group(); torso.position.y = 0.84; g.add(torso);
  box(0.6, 0.72, 0.36, DK, torso, 0, 0.38, 0);
  box(0.64, 0.42, 0.42, IR, torso, 0, 0.53, 0);
  box(0.58, 0.1, 0.39, IR2, torso, 0, 0.26, 0); box(0.56, 0.1, 0.38, IR2, torso, 0, 0.15, 0);
  box(0.66, 0.1, 0.42, LE, torso, 0, 0.04, 0); box(0.1, 0.08, 0.03, 0xb9a46a, torso, 0, 0.04, 0.22);
  [-1, 1].forEach(s => box(0.24, 0.26, 0.06, IR2, torso, s * 0.17, -0.12, 0.2));
  [-1, 1].forEach(s => { sphM(0.19, IR, torso, s * 0.38, 0.72, 0, 1.2, 0.7, 1.1); box(0.3, 0.05, 0.34, IR2, torso, s * 0.4, 0.62, 0); });
  p.arms = [-1, 1].map(s => {
    const sh = new THREE.Group(); sh.position.set(s * 0.41, 1.46, 0); g.add(sh);
    box(0.17, 0.46, 0.19, DK, sh, 0, -0.22, 0);
    box(0.21, 0.3, 0.23, IR, sh, 0, -0.44, 0);
    box(0.23, 0.2, 0.25, IR2, sh, 0, -0.63, 0);
    const hand = new THREE.Group(); hand.position.set(0, -0.66, 0.02); sh.add(hand); sh.userData.hand = hand;
    return sh;
  });
  const head = new THREE.Group(); head.position.y = 1.6; g.add(head);
  sphM(0.25, IR, head, 0, 0.2, 0, 1, 1.08, 1.02);
  box(0.36, 0.07, 0.05, 0x101215, head, 0, 0.21, 0.24, { noShadow: true });
  box(0.3, 0.16, 0.07, IR2, head, 0, 0.07, 0.2);
  box(0.05, 0.12, 0.44, IR2, head, 0, 0.43, 0);
  box(0.4, 0.12, 0.34, IR2, head, 0, -0.02, -0.06);
  if (o.crown) {
    const cr = new THREE.Group(); cr.position.y = 0.48; head.add(cr);
    const gold = mat(0xffd34a, { emissive: 0x6a4a00, shininess: 80, specular: 0xffffff });
    mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 10, 1, true), gold, cr, 0, 0, 0).material.side = THREE.DoubleSide;
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; mesh(new THREE.ConeGeometry(0.045, 0.14, 4), gold, cr, Math.cos(a) * 0.19, 0.11, Math.sin(a) * 0.19); }
    [0, 2, 4].forEach(i => { const a = i / 6 * TAU; sphM(0.03, mat(0xe8304a, { emissive: 0x500010 }), cr, Math.cos(a) * 0.205, 0, Math.sin(a) * 0.205); });
  }
  if (o.partyHat) {
    const ph = new THREE.Group(); ph.position.set(0.04, 0.5, 0); ph.rotation.z = -0.18; head.add(ph);
    mesh(new THREE.ConeGeometry(0.15, 0.42, 12), 0xff6fa8, ph, 0, 0.18, 0);
    [0.05, 0.19].forEach((y, i) => cyl(0.13 - y * 0.42, 0.14 - y * 0.42, 0.04, 12, i ? 0x7ee0ff : 0xffd166, ph, 0, y, 0));
    sphM(0.06, 0xffffff, ph, 0, 0.41, 0);
  }
  p.head = head; p.torso = torso; g.userData.parts = p; return g;
}
/* Silueta de titán en holograma (formas suaves) */
function titanHolo(kind) {
  const g = new THREE.Group(), m = smat(0x7ff0ff, { add: true, op: 0.5 });
  const B = (r, x, y, z, sx, sy, sz) => blob(r, m, g, x, y, z, sx, sy, sz);
  const T = (pts, radii) => tube(pts, radii, m, g, { radial: 10 });
  if (kind === 0) {
    B(1.1, 0, 3.2, 0, 1, 1.4, 0.8); B(0.55, 0, 5.0, 0.1);
    [-1, 1].forEach(s => { T(bz([s * 0.9, 4.0, 0], [s * 1.8, 3.6, 0.2], [s * 2.0, 2.4, 0.3], [s * 1.9, 1.4, 0.4]), [0.4, 0.32, 0.28]); T(bz([s * 0.5, 2.0, 0], [s * 0.6, 1.2, 0], [s * 0.6, 0.6, 0.1], [s * 0.65, 0, 0.2]), [0.45, 0.38, 0.35]); });
    for (let i = 0; i < 6; i++) { const a = rr(-1, 1); T(bz([0, 5.3, 0], [a * 0.6, 6.0, 0], [a * 1.4, 6.6, 0.2], [a * 1.9, 7.0, rr(-0.4, 0.4)]), [0.18, 0.1, 0.02]); }
  } else if (kind === 1) {
    B(1.5, 0, 3.0, 0, 1.2, 1.05, 0.9); B(0.65, 0, 4.55, 0.45);
    [-1, 1].forEach(s => { B(0.75, s * 1.4, 3.9, 0, 1, 0.8, 1); T(bz([s * 1.6, 3.6, 0], [s * 2.2, 2.8, 0.4], [s * 2.3, 1.6, 0.5], [s * 2.1, 0.4, 0.6]), [0.55, 0.48, 0.42]); T(bz([s * 0.7, 1.8, 0], [s * 0.8, 1.1, 0], [s * 0.8, 0.5, 0.1], [s * 0.8, 0, 0.2]), [0.48, 0.4, 0.38]); });
  } else {
    B(0.9, 0, 3.3, 0, 0.9, 1.3, 0.8); B(0.45, 0, 4.85, 0.25);
    [-1, 1].forEach(s => {
      const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.bezierCurveTo(s * 1.4, 1.2, s * 2.8, 1.4, s * 3.6, 0.8); sh.bezierCurveTo(s * 2.8, 0.2, s * 2.0, -0.6, s * 0.8, -1.4); sh.lineTo(0, 0);
      const w = new THREE.Mesh(new THREE.ShapeGeometry(sh, 16), m); w.position.set(s * 0.5, 3.7, -0.2); g.add(w);
      T(bz([s * 0.4, 1.8, 0], [s * 0.45, 1.0, 0], [s * 0.45, 0.5, 0.1], [s * 0.5, 0, 0.2]), [0.32, 0.26, 0.24]);
    });
  }
  return g;
}

/* ---------------- Modelos 3D (KayKit) ----------------
   Los personajes hechos con cajas se reemplazan por modelos animados
   cuando terminan de cargar. Si algo falla, quedan los de cajas. */
const mixers = [];
const modelQueue = [];
const MODEL_LIB = {};
let animClips = [];
function swapModel(root, name, o) { modelQueue.push({ root, name, o: o || {} }); }
function b64ToBuf(b64) {
  const bin = atob(b64), n = bin.length, u = new Uint8Array(n);
  for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}
function loadModels() {
  if (!window.MODELOS || !THREE.GLTFLoader || !THREE.SkeletonUtils) { console.warn('Modelos no disponibles, uso los de cajas.'); return; }
  const loader = new THREE.GLTFLoader();
  const names = Object.keys(window.MODELOS);
  let left = names.length;
  names.forEach(n => {
    loader.parse(b64ToBuf(window.MODELOS[n]), '', gl => {
      MODEL_LIB[n] = gl; if (n === 'Anims') animClips = gl.animations;
      if (--left === 0) applyModels();
    }, err => { console.warn('Modelo', n, err); if (--left === 0) applyModels(); });
  });
}
function findClip(list, name) { return list.find(c => c.name === name) || list.find(c => c.name.toLowerCase().includes(name.toLowerCase())); }
function applyModels() {
  for (const q of modelQueue) {
    const gl = MODEL_LIB[q.name]; if (!gl) continue;
    try { placeModel(q, gl); } catch (e) { console.warn('No se pudo colocar', q.name, e); }
  }
}
function placeModel(q, gl) {
  const { root, o } = q;
  const m = THREE.SkeletonUtils.clone(gl.scene);
  m.traverse(c => {
    if (c.isMesh) {
      c.castShadow = true; c.receiveShadow = true; c.frustumCulled = false;
      if (o.tint || o.emissive) {
        c.material = c.material.clone();
        if (o.tint) c.material.color.setHex(o.tint);
        if (o.emissive && c.material.emissive) c.material.emissive.setHex(o.emissive);
      }
    }
  });
  // escalar a la altura deseada
  const bb = new THREE.Box3().setFromObject(m), h = bb.max.y - bb.min.y;
  const s = (o.height || 1.8) / (h || 1);
  const wrap = new THREE.Group(); wrap.add(m); m.scale.setScalar(s); m.position.y = -bb.min.y * s;
  wrap.position.copy(root.position); wrap.position.y = 0; wrap.rotation.copy(root.rotation);
  if (o.pos) wrap.position.set(o.pos[0], o.pos[1], o.pos[2]);
  if (o.rotY !== undefined) wrap.rotation.set(0, o.rotY, 0);
  (o.parent || root.parent).add(wrap);
  root.children.forEach(c => { if (!c.userData.keep) c.visible = false; });
  // armas en la mano
  (o.weapons || []).forEach(w => {
    const wg = MODEL_LIB[w[0]]; const bone = m.getObjectByName(w[1]) || m.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(w[1])) || m.getObjectByName(w[1].replace(/\./g, ''));
    if (wg && bone) { const wm = wg.scene.clone(); wm.traverse(c => { if (c.isMesh) c.castShadow = true; }); bone.add(wm); }
  });
  // animaciones
  const clips = gl.animations.length ? gl.animations : animClips;
  if (clips.length) {
    const mixer = new THREE.AnimationMixer(m); mixers.push(mixer);
    const base = findClip(clips, o.anim || 'Idle_A') || clips[0];
    const idle = mixer.clipAction(base); idle.timeScale = o.speed || 1; idle.time = Math.random() * base.duration; idle.play();
    if (o.extra) {
      const ex = findClip(clips, o.extra);
      if (ex) {
        const act = mixer.clipAction(ex); act.setLoop(THREE.LoopOnce); act.clampWhenFinished = false;
        let next = (o.every || 3) * (0.5 + Math.random());
        anims.push((t, dt) => {
          next -= dt;
          if (next <= 0) { next = o.every || 3; act.reset().fadeIn(0.15).play(); idle.fadeOut(0.15); }
        });
        mixer.addEventListener('finished', e => { if (e.action === act) { idle.reset().fadeIn(0.25).play(); act.fadeOut(0.25); } });
      }
    }
  }
  if (o.after) o.after(wrap, m);
}

/* ---------------- Sistema de partículas ---------------- */
const emitters = [];
function emitter(o) {
  const n = o.n || 60;
  const pos = new Float32Array(n * 3), life = new Float32Array(n), vel = [];
  for (let i = 0; i < n; i++) { vel.push(new THREE.Vector3()); life[i] = -rnd() * (o.life || 1); pos[i * 3 + 1] = -999; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ size: o.size || 0.3, map: o.tex || softTex, color: o.color, transparent: true,
    depthWrite: false, blending: o.normal ? THREE.NormalBlending : THREE.AdditiveBlending, opacity: o.opacity || 1 });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts);
  const e = { o, pos, life, vel, g, pts, active: o.active !== false };
  emitters.push(e); return e;
}
function updateEmitters(dt) {
  for (const e of emitters) {
    const o = e.o; let any = false;
    for (let i = 0; i < e.life.length; i++) {
      e.life[i] += dt;
      if (e.life[i] > (o.life || 1) || (e.life[i] >= 0 && e.life[i] - dt < 0)) {
        if (!e.active) { e.pos[i * 3 + 1] = -999; continue; }
        const p = o.origin(i); e.pos[i * 3] = p.x; e.pos[i * 3 + 1] = p.y; e.pos[i * 3 + 2] = p.z;
        e.vel[i].copy(o.vel(i)); e.life[i] = 0;
      }
      if (e.life[i] < 0) continue;
      any = true;
      if (o.gravity) e.vel[i].y -= o.gravity * dt;
      e.pos[i * 3] += e.vel[i].x * dt; e.pos[i * 3 + 1] += e.vel[i].y * dt; e.pos[i * 3 + 2] += e.vel[i].z * dt;
    }
    e.g.attributes.position.needsUpdate = true;
  }
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------------- Registro de animaciones e interacciones ---------------- */
const anims = [];
const interactables = [];
const zonesVisited = new Set();
const markers = {};
function addInteract(x, z, r, label, action, zone) {
  interactables.push({ x, z, r, label, action, zone, world: buildWorld });
}
function zoneMarker(zone, x, y, z) {
  const m = mesh(new THREE.OctahedronGeometry(0.28), mat(0xffd166, { emissive: 0x8a5a00 }), scene, x, y, z, { noShadow: true });
  m.scale.y = 1.5; markers[zone] = m;
  anims.push(t => { m.rotation.y = t * 2; m.position.y = y + Math.sin(t * 2.5) * 0.15; });
}
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
/* Crea un grupo de zona orientado hacia la plaza */
function zoneGroup(c) {
  const g = new THREE.Group(); g.position.set(c.x, 0, c.z); g.rotation.y = faceTo(c, PLAZA);
  scene.add(g); g.updateMatrixWorld();
  const w = (lx, lz) => { const v = new THREE.Vector3(lx, 0, lz).applyMatrix4(g.matrixWorld); return { x: v.x, z: v.z }; };
  const col = (lx, lz, r) => { const p = w(lx, lz); solid(p.x, p.z, r); };
  return { g, w, col };
}

/* ============== ZONA ALBION ============== */
(function albion() {
  const { g, w, col } = zoneGroup(ALB);
  disc(ALB.x, ALB.z, 7, [0xa89a86, 0x9c8e7b, 0xb3a690], 0.094, 16);
  const silverM = mat(0xdfe3ea, { emissive: 0x2a2d33, shininess: 50, specular: 0x888888 });
  const float = (m, y, sp, ph) => anims.push(t => { m.position.y = y + Math.sin(t * sp + ph) * 0.07; });
  // ---- Fragua ----
  box(2.4, 1.4, 1.8, 0x7d7368, g, -3, 0.7, -2.2);
  box(2.6, 0.2, 2, 0x6a6157, g, -3, 1.45, -2.2);
  box(0.8, 3, 0.8, 0x7d7368, g, -3.6, 2.6, -2.6);
  const fmouth = box(1.1, 0.6, 0.1, mat(0xff8a3d, { emissive: 0xff5a00 }), g, -3, 0.65, -1.28, { noShadow: true });
  col(-3, -2.2, 1.4);
  const forgeP = w(-3, -1.1);
  emitter({ n: 40, color: 0xffa040, size: 0.35, life: 0.9,
    origin: () => V(forgeP.x + rr(-0.4, 0.4), 0.6, forgeP.z + rr(-0.2, 0.2)), vel: () => V(rr(-0.2, 0.2), rr(0.8, 1.6), rr(-0.2, 0.2)) });
  const chimP = w(-3.6, -2.6);
  emitter({ n: 25, color: 0xbbbbbb, size: 0.9, life: 3, normal: true, opacity: 0.35,
    origin: () => V(chimP.x, 4.2, chimP.z), vel: () => V(rr(0.1, 0.4), rr(0.6, 1), rr(-0.2, 0.2)) });
  anims.push(t => { fmouth.material.emissiveIntensity = 0.8 + Math.sin(t * 9) * 0.2; });
  // yunque con una espada al rojo
  box(0.5, 0.5, 0.5, 0x6b4a2e, g, -0.8, 0.25, -1.4);
  box(0.9, 0.25, 0.4, 0x555963, g, -0.8, 0.62, -1.4);
  box(0.35, 0.12, 0.3, 0x555963, g, -1.3, 0.68, -1.4);
  box(0.75, 0.03, 0.08, mat(0xff7a2a, { emissive: 0xd04000 }), g, -0.75, 0.76, -1.4, { noShadow: true });
  col(-0.8, -1.4, 0.6);
  const anvP = w(-0.8, -1.4);
  const sparks = emitter({ n: 24, color: 0xffc060, size: 0.16, life: 0.45, gravity: 6,
    origin: () => V(anvP.x + rr(-0.1, 0.1), 0.8, anvP.z + rr(-0.1, 0.1)), vel: () => V(rr(-1.5, 1.5), rr(1, 2.5), rr(-1.5, 1.5)) });
  // ---- Herrero ----
  const smith = makeAlb({ skin: 0xc48a5e, shirt: 0x8a5a3a, sleeve: 0x8a5a3a, pants: 0x3b3027, apron: 0x4a2e1c, gloves: 0x3a2614, beard: 0x5a3a22, brows: 0x3a2614 });
  smith.scale.setScalar(1.08); smith.position.set(-0.8, 0, -0.55); smith.rotation.y = Math.PI; g.add(smith); col(-0.8, -0.55, 0.45);
  const sp = smith.userData.parts, hArm = sp.arms[1];
  const hammer = new THREE.Group(); hArm.userData.hand.add(hammer); hammer.rotation.x = Math.PI / 2;
  box(0.06, 0.5, 0.06, 0x6b4a2e, hammer, 0, 0.2, 0); box(0.24, 0.13, 0.13, 0x4a4e58, hammer, 0, 0.45, 0);
  let lastHit = 0;
  anims.push(t => {
    const k = Math.max(0, Math.sin(t * 4)); hArm.rotation.x = -2.0 + k * 1.3; sp.arms[0].rotation.x = -0.6;
    sp.torso.rotation.x = -0.1 + (1 - k) * 0.05;
    const hit = Math.sin(t * 4) > 0.97; sparks.active = hit; if (hit) lastHit = t;
  });
  // ---- Mercado ----
  box(3, 0.9, 1.1, 0x8a5f3c, g, 3, 0.45, -1.6); col(3, -1.6, 1.5); col(2, -1.6, 0.8); col(4, -1.6, 0.8);
  [[-1.4, -0.45], [1.4, -0.45], [-1.4, 0.45], [1.4, 0.45]].forEach(o => box(0.1, 2.5, 0.1, 0x6b4a2e, g, 3 + o[0], 1.25, -1.6 + o[1]));
  for (let i = 0; i < 6; i++) { const s = box(0.55, 0.1, 1.6, i % 2 ? 0xf3ead8 : 0x2f5f8a, g, 3 - 1.37 + i * 0.55, 2.55, -1.6); s.rotation.x = 0.25; }
  // objetos por "tier" (colores de nivel)
  [0x3f7bd8, 0xc0392b, 0xe67e22, 0xf1c40f, 0xf4f4f4].forEach((c, i) => {
    const it = mesh(new THREE.OctahedronGeometry(0.12), mat(c, { emissive: new THREE.Color(c).multiplyScalar(0.25).getHex() }), g, 1.95 + i * 0.52, 1.08, -1.4, { noShadow: true });
    anims.push(t => { it.rotation.y = t * 1.5 + i; it.position.y = 1.08 + Math.sin(t * 2 + i) * 0.04; });
  });
  for (let i = 0; i < 6; i++) cyl(0.08, 0.08, 0.025, 10, silverM, g, 2.0 + rr(0, 0.3), 0.92 + i * 0.026, -1.9, { noShadow: true });
  const merch = makeAlb({ skin: 0xd8a47a, shirt: 0x2f6a4a, vest: 0x5a3a22, pants: 0x4a3b2a, cap: 0x6a2a2a, hair: 0x3b2a1a, gloves: 0x6a4a2a });
  merch.position.set(3, 0, -2.6); g.add(merch); col(3, -2.6, 0.4);
  const bag = new THREE.Group(); merch.userData.parts.arms[0].userData.hand.add(bag);
  sphM(0.13, 0x8a6a3c, bag, 0, -0.1, 0.05, 1, 1.1, 1); box(0.05, 0.06, 0.05, 0x5a3a22, bag, 0, 0.02, 0.05);
  anims.push(t => { const mp = merch.userData.parts; mp.head.rotation.y = Math.sin(t * 0.7) * 0.5; mp.arms[0].rotation.x = -0.5 + Math.sin(t * 3) * 0.25; mp.arms[1].rotation.z = 0.3 + Math.sin(t * 1.1) * 0.15; });
  const market = albPanel(['MERCADO', 'Compra barato · vende caro'], 2.4, 0.85, { top: '#2e4a6a', bottom: '#14223a' });
  market.position.set(3, 3.35, -1.6); g.add(market); float(market, 3.35, 1.3, 0);
  // ---- Buey de carga ----
  const ox = makeOx(); ox.position.set(5.2, 0, 1.4); ox.rotation.y = -0.5; g.add(ox); col(5.2, 1.4, 1.1); col(5.6, 0.6, 0.7);
  cyl(0.08, 0.1, 1.2, 6, 0x6b4a2e, g, 4.4, 0.6, 2.6); col(4.4, 2.6, 0.2);
  const od = ox.userData;
  anims.push(t => {
    od.head.rotation.x = Math.sin(t * 0.5) * 0.12 + 0.08; od.head.rotation.y = Math.sin(t * 0.3) * 0.2;
    od.head.position.y = 1.25 + Math.abs(Math.sin(t * 3)) * 0.02;
    od.tail.rotation.z = Math.sin(t * 2.2) * 0.4; od.body.scale.y = 1 + Math.sin(t * 1.4) * 0.012;
  });
  // ---- Recolector picando mineral ----
  const RX = -4.4, RZ = 2.0;
  const rock = new THREE.Group(); rock.position.set(RX - 0.2, 0, RZ - 1.0); g.add(rock);
  [[0, 0.5, 0, 0.85], [0.6, 0.35, 0.3, 0.55], [-0.5, 0.3, 0.2, 0.5], [0.1, 1.0, -0.1, 0.5]].forEach(r => { const m = ico(r[3], 0x6f7380, rock, r[0], r[1], r[2]); m.scale.y = 0.85; });
  const oreM = mat(0x7fd0ff, { emissive: 0x1f6aa0 });
  [[0.3, 0.8, 0.55], [-0.35, 0.6, 0.55], [0.55, 0.5, 0.65], [0.0, 1.25, 0.25]].forEach(p => { const c = mesh(new THREE.OctahedronGeometry(0.12), oreM, rock, p[0], p[1], p[2], { noShadow: true }); c.scale.y = 1.8; c.rotation.z = rr(-0.5, 0.5); });
  col(RX - 0.2, RZ - 1.0, 1.0);
  const miner = makeAlb({ skin: 0xe2b48f, shirt: 0x7a6a4a, pants: 0x4a4038, helmet: 0x8d7a4a, gloves: 0x5a4030, scarf: 0x2f5f8a });
  miner.position.set(RX, 0, RZ); miner.rotation.y = Math.PI; g.add(miner); col(RX, RZ, 0.4);
  const mp2 = miner.userData.parts;
  const pickaxe = new THREE.Group(); mp2.arms[1].userData.hand.add(pickaxe); pickaxe.rotation.x = Math.PI / 2;
  box(0.05, 0.75, 0.05, 0x7a5a3a, pickaxe, 0, 0.25, 0);
  const ph = mesh(new THREE.TorusGeometry(0.22, 0.035, 4, 10, Math.PI), 0x5a5f6a, pickaxe, 0, 0.6, 0); ph.rotation.y = Math.PI / 2;
  const chipP = w(RX - 0.1, RZ - 0.45);
  const chips = emitter({ n: 18, color: 0xbfe6ff, size: 0.14, life: 0.5, gravity: 5,
    origin: () => V(chipP.x, 0.8, chipP.z), vel: () => V(rr(-1.2, 1.2), rr(1, 2.2), rr(-1.2, 1.2)) });
  anims.push(t => {
    const k = Math.max(0, Math.sin(t * 2.6)); mp2.arms[1].rotation.x = -2.6 + k * 1.9; mp2.arms[0].rotation.x = -2.2 + k * 1.5;
    mp2.torso.rotation.x = k * 0.15; chips.active = Math.sin(t * 2.6) > 0.95;
  });
  // pila de recursos: troncos, bloques de piedra, lingotes
  const PX = -2.5, PZ = 3.4;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - i; j++) { const lg = cyl(0.16, 0.16, 1.1, 7, j % 2 ? 0x8a6a44 : 0x7a5a3a, g, PX - 0.4 + j * 0.34 + i * 0.17, 0.17 + i * 0.29, PZ); lg.rotation.z = Math.PI / 2; lg.rotation.y = Math.PI / 2; }
  [[0.6, 0], [0.95, 0.15], [0.75, 0.42]].forEach((p, i) => box(0.36, 0.3, 0.36, 0x9a9da8, g, PX + p[0], 0.15 + (i === 2 ? 0.3 : 0), PZ - 0.2 + p[1]));
  [0, 1, 2].forEach(i => box(0.32, 0.1, 0.14, silverM, g, PX - 0.1 + i * 0.06, 0.06 + i * 0.1, PZ + 0.65, { noShadow: true }));
  col(PX + 0.2, PZ, 0.9);
  // ---- Banderas del gremio ----
  const crest = crestTexture();
  [-5.5, 5.8].forEach(x => {
    box(0.12, 4.6, 0.12, 0x5a3a22, g, x, 2.3, -3.4); box(1.2, 0.1, 0.1, 0x5a3a22, g, x, 4.4, -3.35);
    mesh(new THREE.OctahedronGeometry(0.12), mat(0xe2b84a, { emissive: 0x5a3a00 }), g, x, 4.7, -3.4, { noShadow: true });
    const cl = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.2, 1, 6), new THREE.MeshPhongMaterial({ map: crest, side: THREE.DoubleSide, shininess: 0 }));
    cl.position.set(x, 3.25, -3.3); cl.castShadow = true; g.add(cl);
    const base = cl.geometry.attributes.position.array.slice();
    anims.push(t => { const a = cl.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 3) { const d = (1.1 - base[i + 1]) / 2.2; a[i + 2] = base[i + 2] + Math.sin(t * 2.2 + base[i + 1] * 2 + x) * 0.12 * d; } cl.geometry.attributes.position.needsUpdate = true; });
    col(x, -3.4, 0.2);
  });
  // ---- Zona negra: ganker y caído ----
  const ZX = 2.4, ZZ = 2.6;
  const dark = mesh(new THREE.CircleGeometry(2.0, 20), new THREE.MeshPhongMaterial({ color: 0x2a2228, flatShading: true, transparent: true, opacity: 0.85 }), g, ZX, 0.1, ZZ, { noShadow: true }); dark.rotation.x = -Math.PI / 2;
  const rim = mesh(new THREE.RingGeometry(1.95, 2.1, 28), new THREE.MeshBasicMaterial({ color: 0xa01020, transparent: true, opacity: 0.7, side: THREE.DoubleSide }), g, ZX, 0.11, ZZ, { noShadow: true }); rim.rotation.x = -Math.PI / 2;
  const dead = makeAlb({ skin: 0xc98f62, shirt: 0x8d969e, pads: 0xaab2ba, pants: 0x4a4a4a, helmet: 0x8d969e, gloves: 0x6a7078 });
  dead.rotation.set(-Math.PI / 2, 0, 0.5); dead.position.set(ZX - 0.5, 0.22, ZZ - 0.2); g.add(dead);
  const lootBag = new THREE.Group(); lootBag.position.set(ZX + 0.5, 0, ZZ + 0.7); g.add(lootBag);
  sphM(0.25, 0x8a6a3c, lootBag, 0, 0.22, 0, 1, 0.9, 1); box(0.1, 0.1, 0.1, 0x5a3a22, lootBag, 0, 0.45, 0);
  for (let i = 0; i < 6; i++) cyl(0.08, 0.08, 0.025, 10, silverM, g, ZX + rr(-0.6, 1.0), 0.12, ZZ + rr(0.3, 1.2), { noShadow: true });
  const ganker = makeAlb({ skin: 0xb88a6a, shirt: 0x1e1a22, sleeve: 0x18151c, pants: 0x18151c, boots: 0x101014, gloves: 0x2a1a20, hood: 0x1a161e, hoodFace: 'dark', cape: 0x2a0e14, belt: 0x3a1018, pads: 0x2a2430 });
  ganker.position.set(ZX + 0.6, 0, ZZ - 0.4); ganker.rotation.y = -1.9; g.add(ganker); col(ZX + 0.6, ZZ - 0.4, 0.45); col(ZX - 0.5, ZZ - 0.2, 0.7);
  const gp = ganker.userData.parts;
  const daggers = gp.arms.map((a, i) => { const dg = curvedDagger(); dg.rotation.x = Math.PI / 2 + 0.3; dg.rotation.y = i ? 0 : Math.PI; dg.scale.setScalar(1.25); a.userData.hand.add(dg); return dg; });
  const gW = w(ZX + 0.6, ZZ - 0.4);
  emitter({ n: 22, color: 0xff2a3a, size: 0.2, life: 1.4,
    origin: () => { const a = rnd() * TAU; return V(gW.x + Math.cos(a) * 0.5, rr(0.1, 1.2), gW.z + Math.sin(a) * 0.5); }, vel: () => V(rr(-0.1, 0.1), rr(0.2, 0.5), rr(-0.1, 0.1)) });
  anims.push(t => {
    const c = t % 5;
    const twirl = c > 3.6 && c < 4.6;
    gp.arms[0].rotation.x = -0.9 + Math.sin(t * 1.3) * 0.08; gp.arms[0].rotation.z = 0.35;
    gp.arms[1].rotation.x = twirl ? -1.2 : -0.9 + Math.sin(t * 1.3 + 1) * 0.08; gp.arms[1].rotation.z = -0.35;
    if (twirl) daggers[1].rotation.z = (c - 3.6) * TAU * 2; else daggers[1].rotation.z = 0;
    gp.head.rotation.y = Math.sin(t * 0.8) * 0.6;
    gp.torso.rotation.x = 0.18; ganker.position.y = Math.sin(t * 2) * 0.02;
    if (gp.cape) gp.cape.rotation.x = 0.15 + Math.sin(t * 1.8) * 0.06;
    rim.material.opacity = 0.5 + Math.sin(t * 2) * 0.2;
  });
  // lápida del set T8
  const tomb = new THREE.Group(); tomb.position.set(ZX - 1.4, 0, ZZ + 1.1); tomb.rotation.y = 0.3; g.add(tomb);
  box(0.75, 0.9, 0.18, 0x8a8c96, tomb, 0, 0.45, 0); cyl(0.375, 0.375, 0.18, 10, 0x8a8c96, tomb, 0, 0.9, 0).rotation.x = Math.PI / 2;
  const tc = document.createElement('canvas'); tc.width = 256; tc.height = 256; const tx = tc.getContext('2d');
  tx.fillStyle = '#8a8c96'; tx.fillRect(0, 0, 256, 256); tx.fillStyle = '#2a2a30'; tx.textAlign = 'center';
  tx.font = 'bold 34px Georgia, serif'; tx.fillText('Aquí yacía', 128, 80); tx.font = 'bold 54px Georgia, serif'; tx.fillText('tu set', 128, 145); tx.fillText('T8', 128, 205);
  const tp = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.66), new THREE.MeshPhongMaterial({ map: new THREE.CanvasTexture(tc), shininess: 0 }));
  tp.position.set(0, 0.62, 0.095); tomb.add(tp); col(ZX - 1.4, ZZ + 1.1, 0.4);
  // cartel de zona negra
  const zn = albPanel(['ZONA NEGRA', 'Pierdes todo al morir'], 2.3, 0.85, { icon: 'skull', top: '#3a0e12', bottom: '#120406', title: '#ff5a5a' });
  zn.position.set(ZX + 1.8, 2.3, ZZ + 1.8); zn.rotation.y = -0.4; g.add(zn); float(zn, 2.3, 1.6, 1);
  // aviso de muerte flotante
  const kf = albPanel(['¡HAS SIDO ASESINADO!', 'Ganker te mató · Botín perdido'], 2.6, 0.8, { top: '#2a1a1a', bottom: '#0e0606', title: '#ff6a5a' });
  kf.position.set(ZX - 0.2, 3.2, ZZ - 0.6); kf.rotation.y = 0.15; g.add(kf); float(kf, 3.2, 1.2, 2);
  // ---- Cartel de entrada ----
  const sign = albPanel(['ALBION', 'Zona de gankeos y silver'], 3.2, 1.1);
  sign.position.set(0, 2.9, 5.5); g.add(sign); float(sign, 2.9, 1.4, 0.5);

  const ps = w(-0.8, -0.55), pm = w(3, -2.4), pd = w(ZX, ZZ), pr = w(RX, RZ), po = w(5.2, 1.4);
  addInteract(ps.x, ps.z, 3.0, 'Hablar con el herrero', () => say('Herrero', pick(CONFIG.albion.herrero)), 'albion');
  addInteract(pm.x, pm.z, 3.0, 'Hablar con el mercader', () => say('Mercader', pick(CONFIG.albion.mercader)), 'albion');
  addInteract(pd.x, pd.z, 2.8, 'Acercarse al ganker', () => say('Zona negra', pick(CONFIG.albion.gankeado)), 'albion');
  addInteract(pr.x, pr.z, 2.6, 'Hablar con el recolector', () => say('Recolector', pick(CONFIG.albion.recolector)), 'albion');
  addInteract(po.x, po.z, 2.6, 'Acariciar al buey', () => say('Buey de carga', pick(CONFIG.albion.buey)), 'albion');
  zoneMarker('albion', ps.x, 3, ps.z);
})();

/* ============== ZONA LEAGUE (la jungla) ============== */
(function league() {
  const { g, w, col } = zoneGroup(LOL);
  const addM = (c, op) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const glowSp = (c, s, op) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: c, transparent: true, opacity: op || 0.7, blending: THREE.AdditiveBlending, depthWrite: false })); sp.scale.set(s, s, 1); return sp; };
  const LX = -4.3;
  // carril de piedra
  for (let i = -3; i <= 4; i++) for (let j = 0; j < 2; j++)
    box(1.05, 0.08, 1.05, (i + j) % 2 ? 0xa7a9b4 : 0x989aa6, g, LX - 0.55 + j * 1.12 + rr(-0.05, 0.05), 0.1, i * 1.12, { noShadow: true });

  // ---- Torreta azul con ojo luminoso ----
  const TZ = -5.0, tw = new THREE.Group(); tw.position.set(LX, 0, TZ); g.add(tw);
  cyl(1.3, 1.55, 0.7, 8, 0x6f7384, tw, 0, 0.35, 0);
  cyl(0.62, 0.88, 3.6, 8, 0x8c90a0, tw, 0, 2.5, 0);
  [1.2, 2.6, 3.9].forEach(y => cyl(0.86 - y * 0.06, 0.88 - y * 0.06, 0.16, 8, 0x2f6fd8, tw, 0, y, 0));
  [0, 1, 2, 3].forEach(i => { const a = i / 4 * TAU + Math.PI / 4; const r = box(0.16, 3.4, 0.16, 0xc8aa6e, tw, Math.cos(a) * 0.82, 2.4, Math.sin(a) * 0.82); r.rotation.set(Math.sin(a) * 0.07, 0, -Math.cos(a) * 0.07); });
  cyl(1.0, 0.7, 0.4, 8, 0x5f6475, tw, 0, 4.5, 0);
  [0, 1, 2, 3].forEach(i => { const a = i / 4 * TAU; const p = box(0.14, 1.1, 0.14, 0xc8aa6e, tw, Math.cos(a) * 0.75, 5.15, Math.sin(a) * 0.75); p.rotation.set(-Math.sin(a) * 0.35, 0, Math.cos(a) * 0.35); });
  const eyeY = 5.55;
  const tEye = mesh(new THREE.IcosahedronGeometry(0.42, 1), mat(0x7fe0ff, { emissive: 0x1a8ecf }), tw, 0, eyeY, 0, { noShadow: true });
  const tRing = mesh(new THREE.TorusGeometry(0.62, 0.05, 6, 24), mat(0xe6c98a, { emissive: 0x6a4a10 }), tw, 0, eyeY, 0, { noShadow: true });
  const tGlow = glowSp(0x3fb8ff, 2.4, 0.6); tGlow.position.y = eyeY; tw.add(tGlow);
  col(LX, TZ, 1.6);
  // ---- Súbditos: rojos avanzan por el carril, azules defienden ----
  const reds = ['melee', 'caster', 'cannon'].map((tp, i) => { const m = makeMinion(tp, 'red'); m.rotation.y = Math.PI; g.add(m); m.userData.p = i / 3; return m; });
  const blues = [['melee', -0.35], ['caster', 0.55]].map(([tp, dx]) => { const m = makeMinion(tp, 'blue'); m.position.set(LX + dx, 0, TZ + 1.9); g.add(m); return m; });
  const beam = mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 6, 1, true), addM(0x8fe3ff, 0.9), g, 0, 0, 0, { noShadow: true });
  const beamIn = mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 5, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff }), beam, 0, 0, 0, { noShadow: true });
  const eyeL = V(LX, eyeY, TZ), tmpA = V(0, 0, 0), upY = V(0, 1, 0);
  anims.push((t, dt) => {
    tEye.rotation.y = t * 0.8; tRing.rotation.x = Math.PI / 2 + Math.sin(t) * 0.2; tRing.rotation.z = t * 1.5;
    let target = null;
    reds.forEach((m, i) => {
      m.userData.p = (m.userData.p + dt / 9) % 1; const p = m.userData.p;
      m.position.set(LX + (i - 1) * 0.35, Math.abs(Math.sin(t * 7 + i)) * 0.05, 4.2 - p * 6.6);
      const dying = p > 0.9 ? (p - 0.9) / 0.1 : 0; m.scale.setScalar(1 - dying * 0.95);
      m.userData.legs.forEach((l, k) => l.position.z = Math.sin(t * 9 + k * Math.PI) * 0.05);
      if (p > 0.8 && (!target || p > target.userData.p)) target = m;
    });
    blues.forEach((m, i) => { m.rotation.y = Math.sin(t * 3 + i) * 0.2; m.position.y = Math.abs(Math.sin(t * 5 + i)) * 0.04; });
    const fire = target && (t % 1.2) < 0.45;
    beam.visible = !!fire;
    if (fire) {
      tmpA.copy(target.position); tmpA.y += 0.5; const len = tmpA.distanceTo(eyeL);
      beam.position.copy(eyeL).add(tmpA).multiplyScalar(0.5); beam.scale.set(1, len, 1);
      beam.quaternion.setFromUnitVectors(upY, tmpA.clone().sub(eyeL).normalize());
    }
    tGlow.material.opacity = fire ? 0.95 : 0.55;
  });

  // ---- Nexo ----
  const NX = 4.3, NZ = -5.2, nx = new THREE.Group(); nx.position.set(NX, 0, NZ); g.add(nx);
  cyl(1.9, 2.1, 0.35, 6, 0x6d7286, nx, 0, 0.17, 0);
  cyl(1.4, 1.55, 0.3, 6, 0x7f8598, nx, 0, 0.5, 0);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; cyl(0.12, 0.16, 1.5, 6, 0x9aa0b4, nx, Math.cos(a) * 1.65, 1.0, Math.sin(a) * 1.65); cyl(0.2, 0.16, 0.14, 6, 0xc8aa6e, nx, Math.cos(a) * 1.65, 1.8, Math.sin(a) * 1.65); }
  cyl(0.5, 0.75, 0.6, 6, 0x5f6475, nx, 0, 0.95, 0);
  const nCr = mesh(new THREE.OctahedronGeometry(0.85, 0), mat(0x6fe6ff, { emissive: 0x1a8ecf, transparent: true, opacity: 0.92 }), nx, 0, 2.7, 0, { noShadow: true });
  nCr.scale.y = 1.7;
  const nR1 = mesh(new THREE.TorusGeometry(1.25, 0.05, 6, 32), mat(0xe6c98a, { emissive: 0x6a4a10 }), nx, 0, 2.7, 0, { noShadow: true });
  const nR2 = mesh(new THREE.TorusGeometry(1.05, 0.04, 6, 32), addM(0x6fe6ff, 0.8), nx, 0, 2.7, 0, { noShadow: true });
  const nGl = glowSp(0x3fb8ff, 4.2, 0.55); nGl.position.y = 2.7; nx.add(nGl);
  const shards = [0, 1, 2, 3].map(() => { const s = mesh(new THREE.OctahedronGeometry(0.16), mat(0x9ff0ff, { emissive: 0x2aa4e0 }), nx, 0, 0, 0, { noShadow: true }); s.scale.y = 1.8; return s; });
  anims.push(t => {
    nCr.rotation.y = t * 0.5; nCr.position.y = 2.7 + Math.sin(t * 1.3) * 0.12;
    nR1.rotation.set(Math.PI / 2 + Math.sin(t * 0.7) * 0.3, t * 0.4, 0); nR2.rotation.set(Math.PI / 2 - Math.sin(t * 0.9) * 0.4, 0, t);
    shards.forEach((s, i) => { const a = t * 0.8 + i / 4 * TAU; s.position.set(Math.cos(a) * 1.5, 2.6 + Math.sin(t * 2 + i) * 0.3, Math.sin(a) * 1.5); s.rotation.y = a; });
  });
  col(NX, NZ, 1.9);

  // ---- Foso del dragón ----
  const PX = 0.6, PZ = -1.3;
  const pit = mesh(new THREE.CircleGeometry(3.1, 24), 0x55794a, g, PX, 0.105, PZ, { noShadow: true }); pit.rotation.x = -Math.PI / 2;
  for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; if (Math.abs(a - Math.PI / 2) < 0.6) continue; const r = ico(rr(0.35, 0.6), i % 2 ? 0x8a8c96 : 0x777a85, g, PX + Math.cos(a) * 3.2, 0.2, PZ + Math.sin(a) * 3.2); r.scale.y = rr(0.6, 1.3); }
  const drake = makeFireDrake(); drake.position.set(PX, 0, PZ - 0.3); g.add(drake); col(PX, PZ - 0.3, 1.7);
  const dd = drake.userData;
  const dBar = mobaBar('Dragón Infernal', null, ['#ff8a3a', '#b8301a'], true); dBar.sprite.position.set(PX, 3.6, PZ - 0.3); g.add(dBar.sprite);

  // ---- La jungla: venado espíritu ----
  const FX = PX + 2.1, FZ = 2.0;
  const fawn = makeFawn(); fawn.scale.setScalar(1.15); fawn.position.set(FX, 0, FZ); fawn.rotation.y = Math.atan2(PX - FX, (PZ - 0.3) - FZ); g.add(fawn); col(FX, FZ, 0.5);
  const fd = fawn.userData;
  const fBar = mobaBar(CONFIG.league.jungla, '18', ['#4fd36a', '#1d8a35']); fBar.sprite.position.set(FX, 2.45, FZ); g.add(fBar.sprite); fBar.set(0.82);
  g.updateMatrixWorld();
  const fW = w(FX, FZ - 0.3), dW = w(PX, PZ + 0.9);
  const dirFD = V(dW.x - fW.x, 0, dW.z - fW.z), dFD = dirFD.length(); dirFD.normalize();
  // pétalos/energía verde hacia el dragón
  const petals = emitter({ n: 26, color: 0xb8ff9a, size: 0.22, life: 0.7,
    origin: () => V(fW.x + rr(-0.15, 0.15), 1.3 + rr(-0.1, 0.2), fW.z + rr(-0.15, 0.15)),
    vel: () => dirFD.clone().multiplyScalar(dFD / 0.7).add(V(rr(-0.4, 0.4), rr(0.2, 0.9), rr(-0.4, 0.4))) });
  // hojitas que flotan alrededor del venado
  emitter({ n: 16, color: 0x8fe3a0, size: 0.16, life: 2.2,
    origin: () => { const a = rnd() * TAU; return V(fW.x + Math.cos(a) * 0.7, rr(0.2, 1.6), fW.z + Math.sin(a) * 0.7); }, vel: () => V(rr(-0.1, 0.1), rr(0.1, 0.35), rr(-0.1, 0.1)) });
  // fuego del dragón
  const mouth = w(PX, PZ + 1.5);
  const breath = emitter({ n: 45, color: 0xff8a2a, size: 0.42, life: 0.55,
    origin: () => V(mouth.x + rr(-0.1, 0.1), 1.95, mouth.z + rr(-0.1, 0.1)),
    vel: () => V(fW.x - mouth.x, 0, fW.z - mouth.z).normalize().multiplyScalar(rr(3.5, 5)).add(V(rr(-0.6, 0.6), rr(-1.2, -0.3), rr(-0.6, 0.6))) });
  const dragW = w(PX, PZ - 0.3);
  emitter({ n: 30, color: 0xff7a1a, size: 0.3, life: 0.8,
    origin: () => V(dragW.x + rr(-0.25, 0.25), rr(1.6, 2.1), dragW.z + rr(-1.4, 1.0)), vel: () => V(rr(-0.2, 0.2), rr(0.8, 1.6), rr(-0.2, 0.2)) });
  // Aplastar: rayo dorado del cielo + número de daño
  const bolt = new THREE.Group(); bolt.position.set(PX, 0, PZ - 0.1); g.add(bolt);
  mesh(new THREE.CylinderGeometry(0.32, 0.5, 14, 8, 1, true), addM(0xffb030, 0.85), bolt, 0, 7, 0, { noShadow: true });
  mesh(new THREE.CylinderGeometry(0.1, 0.16, 14, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff6d0 }), bolt, 0, 7, 0, { noShadow: true });
  const flash = glowSp(0xffb347, 6, 0.9); flash.position.y = 1.4; bolt.add(flash);
  const shock = mesh(new THREE.TorusGeometry(1, 0.08, 4, 32), addM(0xffc04a, 0.9), bolt, 0, 0.2, 0, { noShadow: true }); shock.rotation.x = Math.PI / 2;
  bolt.visible = false;
  const dc = document.createElement('canvas'); dc.width = 512; dc.height = 220; const dx = dc.getContext('2d');
  dx.textAlign = 'center'; dx.textBaseline = 'middle'; dx.lineJoin = 'round';
  dx.font = 'bold 56px Georgia, serif'; dx.lineWidth = 10; dx.strokeStyle = '#2a1200'; dx.strokeText('¡APLASTAR!', 256, 55); dx.fillStyle = '#ffe48a'; dx.fillText('¡APLASTAR!', 256, 55);
  dx.font = 'bold 120px Georgia, serif'; dx.lineWidth = 14; dx.strokeText('1200', 256, 150); const dg = dx.createLinearGradient(0, 100, 0, 200); dg.addColorStop(0, '#fff1a0'); dg.addColorStop(1, '#ff7a1a'); dx.fillStyle = dg; dx.fillText('1200', 256, 150);
  const dmg = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(dc), transparent: true, depthWrite: false, fog: false }));
  dmg.scale.set(2.6, 1.1, 1); dmg.visible = false; g.add(dmg);

  const T = 6.5;
  anims.push((t, dt) => {
    const c = t % T;
    // dragón: vida, respiración, alas, cola
    let hp, dead = 0;
    if (c < 4) hp = 1 - c / 4 * 0.8;
    else if (c < 5.3) { hp = 0; dead = Math.min(1, (c - 4) / 0.5); }
    else { hp = (c - 5.3) / 1.2; dead = Math.max(0, 1 - (c - 5.3) / 0.6); }
    dBar.set(Math.max(0, Math.min(1, hp)));
    const br = (c > 0.9 && c < 1.9) || (c > 2.7 && c < 3.4);
    breath.active = br && !dead;
    dd.body.position.y = -dead * 0.35 + Math.sin(t * 1.5) * 0.04 * (1 - dead);
    dd.body.rotation.z = dead * 0.5; dd.body.rotation.x = dead * 0.15;
    dd.neck.rotation.x = br ? 0.35 : -0.05 + Math.sin(t * 1.2) * 0.06 + dead * 0.6;
    dd.jaw.rotation.x = br ? 0.5 : Math.max(0, Math.sin(t * 0.8)) * 0.1;
    dd.wings.forEach((wg, i) => { const s = i ? 1 : -1; wg.rotation.z = s * (0.25 + Math.sin(t * (br ? 6 : 2.4)) * 0.3) * (1 - dead); });
    dd.tail.forEach((s, i) => { s.rotation.y = Math.sin(t * 2 - i * 0.6) * 0.2; });
    dd.flames.forEach((f, i) => { f.scale.set(1, 1 + Math.sin(t * 9 + i) * 0.25, 1); });
    dd.tflame.scale.setScalar(1 + Math.sin(t * 11) * 0.2);
    // venado: ataca, esquiva el fuego y aplasta
    const fp = fd.parts;
    petals.active = c < 4;
    const smite = c > 3.75 && c < 4.6;
    fp.arms[0].rotation.x = smite ? -2.6 : (c < 4 ? -1.3 + Math.sin(t * 8) * 0.25 : -0.2);
    fp.arms[1].rotation.x = -0.35 + Math.sin(t * 2) * 0.08;
    fawn.position.x = FX + (br ? Math.sin(t * 6) * 0.25 : 0);
    fawn.position.y = smite ? Math.sin((c - 3.75) / 0.85 * Math.PI) * 0.35 : Math.abs(Math.sin(t * 3)) * 0.03;
    fp.legs.forEach((l, i) => l.rotation.x = br ? Math.sin(t * 12 + i * Math.PI) * 0.4 : 0);
    fd.head.rotation.z = Math.sin(t * 1.4) * 0.08;
    fd.lantern.rotation.z = Math.sin(t * 2.3) * 0.25; fd.lglow.material.opacity = 0.65 + Math.sin(t * 4) * 0.15;
    // rayo
    const bk = c - 4.0;
    bolt.visible = bk > 0 && bk < 0.45;
    if (bolt.visible) { const k = bk / 0.45; bolt.scale.set(1 - k * 0.6, 1, 1 - k * 0.6); flash.material.opacity = 1 - k; shock.scale.setScalar(1 + k * 3); shock.material.opacity = 0.9 * (1 - k); }
    dmg.visible = bk > 0 && bk < 1.5;
    if (dmg.visible) { const k = bk / 1.5; dmg.position.set(PX, 3.2 + k * 1.4, PZ); dmg.material.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3; const s = bk < 0.15 ? 0.6 + bk / 0.15 * 0.6 : 1.2 - Math.min(0.2, bk); dmg.scale.set(2.6 * s, 1.1 * s, 1); }
  });

  // ---- Arbusto con alguien escondido ----
  const BX = 5.0, BZ = 1.8;
  for (let i = 0; i < 11; i++) {
    const b = mesh(new THREE.ConeGeometry(0.38, 1.3 + rnd() * 0.5, 4), i % 2 ? 0x3f8f5a : 0x357d4d, g, BX + rr(-1.0, 1.0), 0.6, BZ + rr(-0.9, 0.9));
    b.rotation.z = rr(-0.3, 0.3);
  }
  const peek = new THREE.Group(); peek.position.set(BX - 0.3, 1.0, BZ + 0.75); g.add(peek);
  const pEyes = [-1, 1].map(s => { const e = mesh(new THREE.SphereGeometry(0.06, 6, 5), new THREE.MeshBasicMaterial({ color: 0xfff2a0 }), peek, s * 0.11, 0, 0, { noShadow: true }); e.scale.set(1.3, 0.8, 0.5); return e; });
  box(0.06, 0.6, 0.06, 0x444444, g, BX - 1.0, 0.3, BZ + 0.9);
  const ward = mesh(new THREE.IcosahedronGeometry(0.12, 0), mat(0xffd84a, { emissive: 0xaa8800 }), g, BX - 1.0, 0.72, BZ + 0.9, { noShadow: true });
  anims.push(t => {
    ward.scale.setScalar(1 + Math.sin(t * 3) * 0.2);
    const bl = (t % 3.7) < 0.15; pEyes.forEach(e => e.scale.y = bl ? 0.1 : 0.8);
    peek.position.x = BX - 0.3 + Math.sin(t * 0.5) * 0.25;
  });
  col(BX, BZ, 1.2);

  // ---- Cartel de entrada ----
  const sign = hexPanel(['LA JUNGLA', '"La última y a dormir"'], 3.3, 1.2); sign.position.set(-1.6, 2.9, 6.0); g.add(sign);
  const sGlow = glowSp(0x0ac8b9, 4.5, 0.25); sGlow.position.set(-1.6, 2.9, 5.9); g.add(sGlow);
  anims.push(t => { sign.position.y = 2.9 + Math.sin(t * 1.4) * 0.07; sGlow.material.opacity = 0.2 + Math.sin(t * 2) * 0.08; });

  const pj = w(PX, 1.0), pb = w(BX, BZ), pn = w(NX, NZ + 1.5), pt = w(LX, TZ + 1.5);
  addInteract(pj.x, pj.z, 3.6, 'Mirar a la jungla', () => say(CONFIG.league.jungla, pick(CONFIG.league.guerreros)), 'league');
  addInteract(pb.x, pb.z, 2.8, 'Revisar el arbusto', () => say('Arbusto sospechoso', pick(CONFIG.league.arbusto)), 'league');
  addInteract(pn.x, pn.z, 2.6, 'Tocar el Nexo', () => say('El Nexo', pick(CONFIG.league.nexo)), 'league');
  addInteract(pt.x, pt.z, 2.4, 'Mirar la torreta', () => say('Torreta', pick(CONFIG.league.minion)), 'league');
  zoneMarker('league', pj.x, 3.4, pj.z);
})();

/* ============== ZONA BLOX FRUITS (playa pirata) ============== */
(function blox() {
  const { g, w, col } = zoneGroup(BLX);
  const addM = (c, op) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  // palmeras
  function palm(lx, lz, lean) {
    const p = new THREE.Group(); p.position.set(lx, 0, lz); p.rotation.y = rnd() * TAU; g.add(p);
    let y = 0, x = 0;
    for (let i = 0; i < 6; i++) { const s = cyl(0.16 - i * 0.012, 0.19 - i * 0.012, 0.8, 6, i % 2 ? 0x9a7650 : 0x8a6844, p, x, y + 0.4, 0); s.rotation.z = -lean * i * 0.05; y += 0.78; x += lean * i * 0.04; }
    for (let i = 0; i < 7; i++) {
      const lf = mesh(new THREE.ConeGeometry(0.35, 2.4, 4), 0x4fa64a, p, x, y, 0);
      lf.rotation.set(0, i / 7 * TAU, 0); lf.rotateX(1.9); lf.position.add(new THREE.Vector3(Math.sin(i / 7 * TAU) * 0.9, -0.25, Math.cos(i / 7 * TAU) * 0.9));
    }
    ico(0.16, 0x6b4a2e, p, x + 0.15, y - 0.2, 0.1); ico(0.16, 0x6b4a2e, p, x - 0.1, y - 0.25, -0.12);
    const wp = w(lx, lz); solid(wp.x, wp.z, 0.4);
  }
  palm(-5.6, -2.2, 1); palm(5.6, -2.6, -1); palm(-4.6, 3.8, 0.6);

  // muelle con capitán pirata
  const dock = new THREE.Group(); dock.position.set(DOCK.x, 0, DOCK.z); dock.rotation.y = Math.atan2(DOCK.dx, DOCK.dz); scene.add(dock);
  for (let i = 0; i < 13; i++) box(1.7, 0.1, 0.55, i % 2 ? 0x9a6c45 : 0x8a5f3c, dock, 0, 0.18, i * 0.62);
  for (let i = 0; i < 4; i++) [-0.8, 0.8].forEach(x => cyl(0.1, 0.1, 3 + i, 6, 0x6b4a2e, dock, x, -1.3 - i * 0.4, i * 2.5));
  const capi = makeRoblox({ skin: 0xf0c9a0, shirt: 0xb8322a, sleeve: 0xf2ead8, pants: 0x2a2630, belt: 0x5a3a22, pirate: true, face: true, beard: 0x6b4426, shoes: 0x3a2618 });
  capi.position.set(0, 0.23, 6.4); capi.rotation.y = Math.PI; dock.add(capi);
  const ct = nameTag('Capitán', 'NPC · Muelle', 1, '#ffd84a'); ct.position.set(0, 2.75, 0); capi.add(ct);
  anims.push(t => { capi.userData.parts.arms[1].rotation.x = -0.3 + Math.sin(t * 1.4) * 0.25; capi.userData.parts.head.rotation.y = Math.sin(t * 0.6) * 0.4; });
  // barco flotando
  const ship = new THREE.Group(); ship.position.set(2.9, -0.4, 6.2); dock.add(ship);
  const hullG = new THREE.CylinderGeometry(1.4, 0.9, 5.5, 6, 1); hullG.rotateX(Math.PI / 2); hullG.scale(1, 0.7, 1);
  mesh(hullG, 0x7a4f2e, ship, 0, 0.6, 0);
  box(2.2, 0.15, 5, 0xa57a4f, ship, 0, 1.25, 0);
  box(0.2, 5.5, 0.2, 0x6b4a2e, ship, 0, 3.9, -0.3);
  const sail = box(2.6, 2.4, 0.05, 0xf4ecd8, ship, 0, 4.2, -0.15);
  box(0.9, 0.55, 0.02, 0x1d1b22, ship, 0, 6.8, -0.3);
  ico(0.12, 0xf4ecd8, ship, 0, 6.85, -0.28);
  anims.push(t => { ship.position.y = -0.4 + Math.sin(t * 0.9) * 0.25; ship.rotation.z = Math.sin(t * 0.7) * 0.04; sail.scale.z = 1 + Math.sin(t * 2) * 0.3; });

  // letras gigantes de bloques: ROBLOX (sobre una base con "studs")
  const base = [], cube = 0.24, cols = [0xff4d4d, 0xffa62b, 0xffd93b, 0x3ee05b, 0x3fa9ff, 0xb57bff];
  const sg = new THREE.CylinderGeometry(0.07, 0.07, 0.06, 8), bgeo = new THREE.BoxGeometry(9.4, 0.3, 1.4);
  base.push({ g: bgeo, m: Mx(0, 0.15, 0), c: 0x4caf50 });
  for (let i = 0; i < 24; i++) for (let j = 0; j < 3; j++) base.push({ g: sg, m: Mx(-4.5 + i * 0.39, 0.33, -0.45 + j * 0.45), c: 0x5cc160 });
  const word = new THREE.Group(); word.position.set(0, 0, -5.2); g.add(word);
  const bm = new THREE.Mesh(merge(base, 0.05), vcMat); bm.receiveShadow = true; bm.castShadow = true; word.add(bm);
  const letters = [...'ROBLOX'].map((ch, i) => {
    const L = blockLetter(ch, cube, cols[i]); L.position.set(-3.6 + i * 1.44, 0.3, 0); L.rotation.z = (i % 2 ? -1 : 1) * 0.06; word.add(L); return L;
  });
  anims.push(t => letters.forEach((L, i) => { L.position.y = 0.3 + Math.max(0, Math.sin(t * 2.2 - i * 0.55)) * 0.28; }));
  for (let i = -4; i <= 4; i += 2) col(i, -5.2, 0.9);

  // panel de nivel máximo (entrada)
  const lvl = guiPanel(['¡NIVEL MÁXIMO!', CONFIG.blox.cartel], 3.2, 1.25, { top: '#5b3fd6', bottom: '#241562', title: '#ffd84a' });
  lvl.position.set(-0.5, 2.9, 5.6); g.add(lvl);
  const starM = mat(0xffd84a, { emissive: 0x8a6a00 });
  const stars = [-1, 1].map(s => { const st = mesh(new THREE.OctahedronGeometry(0.22), starM, g, -0.5 + s * 1.85, 2.9, 5.6, { noShadow: true }); return st; });
  anims.push(t => { lvl.position.y = 2.9 + Math.sin(t * 1.8) * 0.08; stars.forEach((s, i) => { s.rotation.y = t * 2 + i; s.position.y = 2.9 + Math.sin(t * 2 + i * 2) * 0.15; }); });

  // pedestal con la fruta Dragón + panel de tienda
  cyl(0.5, 0.65, 1.0, 8, 0xb8a98f, g, 0, 0.5, -1.4); col(0, -1.4, 0.7);
  const fruit = new THREE.Group(); fruit.position.set(0, 1.55, -1.4); g.add(fruit);
  ico(0.32, mat(0xe8452f, { emissive: 0x5a0e05 }), fruit, 0, 0, 0);
  for (let i = 0; i < 7; i++) { const sp = mesh(new THREE.ConeGeometry(0.07, 0.3, 4), 0x7ccf4b, fruit, 0, 0, 0); sp.rotation.set(rr(0, TAU), rr(0, TAU), 0); sp.translateY(0.32); }
  anims.push(t => { fruit.rotation.y = t * 1.2; fruit.position.y = 1.55 + Math.sin(t * 2) * 0.12; });
  const shop = guiPanel(['FRUTA DRAGÓN', '25 dólares (en serio)'], 1.9, 1.15, { top: '#d9532c', bottom: '#5a1408', title: '#fff1a8', button: 'COMPRADA' });
  shop.position.set(0, 2.65, -1.4); g.add(shop);
  anims.push(t => { shop.position.y = 2.65 + Math.sin(t * 1.5 + 1) * 0.06; });

  // ===== PvP: Yo (Portal) vs Fran (Yeti) =====
  const ME = { x: 1.4, z: 1.3 }, FR = { x: -2.4, z: 1.3 };
  const me = makeRoblox({ skin: 0xf3cfa8, shirt: 0x15151a, pants: 0x15151a, suit: true, hair: 0x101012, blindfold: true, halo: true, shoes: 0x2a2a30 });
  me.position.set(ME.x, 0, ME.z); me.rotation.y = -Math.PI / 2; g.add(me); col(ME.x, ME.z, 0.6);
  const mt = nameTag(CONFIG.tuNombre, '[Portal]', 0.86, '#7fc4ff'); mt.position.set(0, 3.05, 0); me.add(mt);
  const fran = makeRoblox({ skin: 0xf3cfa8, shirt: 0x141418, pants: 0x18181d, buttons: true, hair: 0x101012, bandana: true, cowboy: true, shoes: 0x0e0e10 });
  fran.position.set(FR.x, 0, FR.z); fran.rotation.y = Math.PI / 2; g.add(fran); col(FR.x, FR.z, 0.6);
  const ft = nameTag(CONFIG.nombre, '[Yeti]', 0.71, '#bff4ff'); ft.position.set(0, 3.15, 0); fran.add(ft);
  const FS = fran.userData.parts.S;
  fran.userData.parts.arms.forEach(a => robloxGun(a, FS));
  // globo sobre Fran (sonrisa pícara)
  const grin = chatBubble('jeje 😏', 1.3); grin.position.set(0, 3.75, 0); fran.add(grin);

  // vórtice de Portal (azul, con núcleo oscuro)
  const vort = new THREE.Group(); vort.position.set(0.35, 1.55, ME.z); vort.rotation.y = Math.PI / 2; g.add(vort);
  mesh(new THREE.CircleGeometry(0.42, 22), new THREE.MeshBasicMaterial({ color: 0x02040f, side: THREE.DoubleSide }), vort, 0, 0, 0, { noShadow: true });
  const swirls = [];
  for (let i = 0; i < 6; i++) {
    const tg = new THREE.TorusGeometry(0.46 + i * 0.12, 0.03 + i * 0.008, 4, 30, Math.PI * (1.1 + (i % 3) * 0.25));
    const m = mesh(tg, addM(i % 2 ? 0x2f7dff : 0x9be9ff, 0.95 - i * 0.11), vort, 0, 0, 0.01 * i, { noShadow: true });
    m.rotation.z = i * 1.7; swirls.push(m);
  }
  const vglow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0x2a6bff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  vglow.scale.set(3.2, 3.2, 1); vort.add(vglow);
  g.updateMatrixWorld();
  const vC = new THREE.Vector3(); vort.getWorldPosition(vC);
  const mW = w(ME.x, ME.z), fW = w(FR.x, FR.z);
  const dir = V(mW.x - fW.x, 0, mW.z - fW.z).normalize(), side = V(-dir.z, 0, dir.x), up = V(0, 1, 0);
  const ang = new Float32Array(70), rad = new Float32Array(70);
  emitter({ n: 70, color: 0x8fdcff, size: 0.2, life: 0.9,
    origin: i => { ang[i] = rnd() * TAU; rad[i] = rr(0.5, 1.25); return vC.clone().addScaledVector(up, Math.sin(ang[i]) * rad[i]).addScaledVector(side, Math.cos(ang[i]) * rad[i]); },
    vel: i => { const a = ang[i], sp = 2.2; return V(0, 0, 0).addScaledVector(up, Math.cos(a) * sp - Math.sin(a) * 0.6).addScaledVector(side, -Math.sin(a) * sp - Math.cos(a) * 0.6); } });

  // aura de hielo de Fran (cristales + niebla + copos)
  const ice = new THREE.Group(); ice.position.set(FR.x, 0, FR.z); g.add(ice);
  const iceM = mat(0xbff0ff, { emissive: 0x3aa6d0, transparent: true, opacity: 0.85 });
  const crystals = [];
  for (let i = 0; i < 8; i++) { const c = mesh(new THREE.OctahedronGeometry(0.13), iceM, ice, 0, 0, 0, { noShadow: true }); c.scale.y = 2.2; crystals.push(c); }
  const mist = mesh(new THREE.TorusGeometry(0.85, 0.22, 6, 24), new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0.28, depthWrite: false }), ice, 0, 0.12, 0, { noShadow: true });
  mist.rotation.x = Math.PI / 2;
  emitter({ n: 40, color: 0xe6faff, size: 0.17, life: 1.6,
    origin: () => { const a = rnd() * TAU, r = rr(0.3, 1.0); return V(fW.x + Math.cos(a) * r, rr(0.1, 2.2), fW.z + Math.sin(a) * r); },
    vel: () => V(rr(-0.15, 0.15), rr(0.15, 0.5), rr(-0.15, 0.15)) });
  // balas verdes que el portal se traga
  const muzzle = V(fW.x, 1.55, fW.z).addScaledVector(dir, 0.95);
  const dist = Math.max(0.5, Math.hypot(vC.x - muzzle.x, vC.z - muzzle.z)), BL = 0.4;
  const bullets = emitter({ n: 10, color: 0x9dff4a, size: 0.32, life: BL,
    origin: i => muzzle.clone().addScaledVector(side, i % 2 ? 0.28 : -0.28).add(V(0, rr(-0.04, 0.04), 0)),
    vel: () => dir.clone().multiplyScalar(dist / BL) });

  anims.push((t, dt) => {
    swirls.forEach((s, i) => { s.rotation.z += dt * (3.2 - i * 0.35); });
    const pulse = 1 + Math.sin(t * 4) * 0.06; vort.scale.setScalar(pulse); vglow.material.opacity = 0.45 + Math.sin(t * 3) * 0.12;
    // yo: brazo derecho apuntando al portal, el otro relajado
    const mp = me.userData.parts;
    mp.arms[1].rotation.x = -1.45 + Math.sin(t * 3) * 0.05; mp.arms[0].rotation.x = Math.sin(t * 1.2) * 0.1;
    mp.halo.position.y = 2.05 * mp.S + Math.sin(t * 2) * 0.03; mp.halo.rotation.z = t * 0.8;
    me.position.y = Math.abs(Math.sin(t * 1.5)) * 0.02;
    // Fran: dispara en ráfagas
    const k = (t % 2.6) / 2.6, shooting = k < 0.45;
    bullets.active = shooting;
    const fp = fran.userData.parts, kick = shooting ? Math.abs(Math.sin(t * 22)) * 0.18 : 0;
    fp.arms.forEach((a, i) => { a.rotation.x = -1.5 + kick * (i ? 1 : -1) * 0.5 - kick; a.rotation.z = (i ? -1 : 1) * 0.08; });
    fp.head.rotation.y = Math.sin(t * 0.9) * 0.08;
    crystals.forEach((c, i) => { const a = t * 0.9 + i / 8 * TAU; c.position.set(Math.cos(a) * 0.95, 0.35 + Math.sin(t * 2 + i) * 0.18, Math.sin(a) * 0.95); c.rotation.y = a; });
    mist.scale.setScalar(1 + Math.sin(t * 1.3) * 0.08);
    grin.position.y = 3.75 + Math.sin(t * 2) * 0.05;
  });

  // ===== Meli: dragón negro con aura dorada (modo Buda) =====
  const MP = { x: 4.4, z: 1.6 };
  const meli = makeDragon(); meli.position.set(MP.x, 0, MP.z); meli.rotation.y = -1.0; g.add(meli); col(MP.x, MP.z, 1.3);
  const gold = mat(0xffe08a, { emissive: 0xc8900a });
  const halo = mesh(new THREE.TorusGeometry(0.75, 0.07, 6, 26), gold, meli, 0, 3.0, -0.45, { noShadow: true });
  const gring = mesh(new THREE.TorusGeometry(1.5, 0.06, 4, 32), addM(0xffd25a, 0.75), meli, 0, 0.06, 0, { noShadow: true }); gring.rotation.x = Math.PI / 2;
  const mlt = nameTag('Meli', '[Buda · Dragón]', 1, '#ffd84a'); mlt.position.set(0, 3.75, 0); meli.add(mlt);
  const bub = chatBubble('"Soy muy bueno con Buda... y Ghoul V4"', 3.0); bub.position.set(0, 4.45, 0); meli.add(bub);
  const mW2 = w(MP.x, MP.z);
  emitter({ n: 34, color: 0xffd76a, size: 0.32, life: 1.8,
    origin: () => { const a = rnd() * TAU, r = rr(0.8, 1.6); return V(mW2.x + Math.cos(a) * r, rr(0, 0.6), mW2.z + Math.sin(a) * r); }, vel: () => V(0, rr(0.6, 1.3), 0) });
  const md = meli.userData;
  anims.push(t => {
    md.wings.forEach((wg, i) => { const s = i ? 1 : -1; wg.rotation.z = s * (0.15 + Math.sin(t * 2.2) * 0.22); });
    md.head.rotation.y = Math.sin(t * 0.7) * 0.35; md.head.rotation.x = Math.sin(t * 1.3) * 0.06;
    md.tail.forEach((s, i) => { s.rotation.y = Math.sin(t * 1.8 - i * 0.5) * 0.18; });
    md.arms.forEach((a, i) => { a.rotation.x = -0.3 + Math.sin(t * 1.5 + i) * 0.12; });
    md.body.position.y = Math.sin(t * 1.6) * 0.04;
    halo.rotation.z = t * 0.6; gring.scale.setScalar(1 + Math.sin(t * 2) * 0.05);
    bub.position.y = 4.45 + Math.sin(t * 1.7) * 0.05;
  });

  // la suerte de Fran: montón de frutas + panel
  const fruitCols = [0xe8452f, 0x7b3fe4, 0x3fa9e4, 0xf1c40f, 0x2ecc71, 0xff7ab8, 0xffffff];
  for (let i = 0; i < 16; i++) {
    const a = rnd() * TAU, r = rnd() * 0.9;
    ico(0.16, mat(fruitCols[i % fruitCols.length], { emissive: 0x111111 }), g, -3.6 + Math.cos(a) * r, 0.16 + (r < 0.4 ? 0.2 : 0), -1.4 + Math.sin(a) * r);
  }
  col(-3.6, -1.4, 0.9);
  const luck = guiPanel(['¡FRUTA MÍTICA!', 'La suerte de ' + CONFIG.nombre + ' (otra vez)'], 1.9, 0.9, { top: '#1f9e6a', bottom: '#0b3d29', title: '#ffe36b' });
  luck.position.set(-3.6, 2.0, -1.4); g.add(luck);
  anims.push(t => { luck.position.y = 2.0 + Math.sin(t * 1.6 + 2) * 0.07; });

  // cofre del tesoro
  box(1.0, 0.55, 0.65, 0x8a5f3c, g, 2.6, 0.28, -2.8); box(1.05, 0.1, 0.7, 0xd4a017, g, 2.6, 0.56, -2.8);
  for (let i = 0; i < 8; i++) cyl(0.07, 0.07, 0.03, 8, mat(0xf2c94c, { emissive: 0x443300 }), g, 2.6 + rr(-0.6, 0.6), 0.12, -2.2 + rr(-0.3, 0.3), { noShadow: true });
  col(2.6, -2.8, 0.7);

  const pfr = w(0, -1.4), pfi = w(-0.5, 1.3), pml = w(MP.x, MP.z), pfn = w(-3.6, -1.4);
  addInteract(pfr.x, pfr.z, 2.6, 'Ver la fruta Dragón', () => say('Fruta Dragón', pick(CONFIG.blox.dragon)), 'blox');
  addInteract(pfi.x, pfi.z, 3.2, 'Mirar el PvP', () => say(CONFIG.blox.peleaYo + ' vs ' + CONFIG.blox.peleaFran, pick(CONFIG.blox.pelea)), 'blox');
  addInteract(pml.x, pml.z, 3.2, 'Hablar con Meli', () => say('Meli (modo Buda)', pick(CONFIG.blox.meli)), 'blox');
  addInteract(pfn.x, pfn.z, 2.8, 'Ver la suerte de Fran', () => say('La suerte de ' + CONFIG.nombre, pick(CONFIG.blox.suerte)), 'blox');
  zoneMarker('blox', pfi.x, 3.8, pfi.z);
})();

/* ============== ZONA GENSHIN (cuarentena) ============== */
(function genshin() {
  const { g, w, col } = zoneGroup(GEN);
  const addM = (c, op) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const glowSp = (c, s, op) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: c, transparent: true, opacity: op || 0.7, blending: THREE.AdditiveBlending, depthWrite: false })); sp.scale.set(s, s, 1); return sp; };
  // cerca de cuarentena en semicírculo
  const N = 14;
  for (let i = 0; i <= N; i++) {
    const a = -Math.PI * 0.95 + i / N * Math.PI * 1.9;
    const x = Math.sin(a) * 5.2, z = Math.cos(a) * 5.2;
    box(0.14, 1.1, 0.14, 0x7a6a5a, g, x, 0.55, z);
    const p = w(x, z); solid(p.x, p.z, 0.45);
    if (i < N) {
      const a2 = -Math.PI * 0.95 + (i + 1) / N * Math.PI * 1.9;
      const x2 = Math.sin(a2) * 5.2, z2 = Math.cos(a2) * 5.2;
      const mx = (x + x2) / 2, mz = (z + z2) / 2, l = Math.hypot(x2 - x, z2 - z);
      const rail = box(l, 0.1, 0.06, i % 2 ? 0xffd400 : 0x222222, g, mx, 0.8, mz); rail.rotation.y = -Math.atan2(z2 - z, x2 - x);
      const rail2 = box(l, 0.1, 0.06, i % 2 ? 0x222222 : 0xffd400, g, mx, 0.45, mz); rail2.rotation.y = rail.rotation.y;
      const mp = w(mx, mz); solid(mp.x, mp.z, 0.45);
    }
  }
  [[-2.5, 5.6], [2.5, 5.6], [5.6, 2.6]].forEach(p => mesh(new THREE.ConeGeometry(0.28, 0.8, 8), 0xff7a1a, g, p[0], 0.4, p[1]));
  for (let i = 0; i < 5; i++) disc(...(() => { const p = w(rr(-3.5, 3.5), rr(-3.5, 3.5)); return [p.x, p.z]; })(), rr(0.4, 0.9), [0x6c8fa8, 0x7698b0], 0.1, 8);

  // ---- Ruinas con runas brillantes y cristales ----
  const runeM = mat(0x7ff0e0, { emissive: 0x1aa898 });
  [[-2.6, -3.4, 2.6, 0.1], [2.4, -3.6, 1.7, -0.15], [-0.2, -4.1, 3.2, 0]].forEach(([x, z, hgt, tilt], k) => {
    const pl = new THREE.Group(); pl.position.set(x, 0, z); pl.rotation.z = tilt; g.add(pl);
    box(0.7, hgt, 0.7, 0xc8c2b4, pl, 0, hgt / 2, 0); box(0.85, 0.2, 0.85, 0xb0a998, pl, 0, 0.1, 0);
    if (k !== 1) box(0.85, 0.2, 0.85, 0xb0a998, pl, 0, hgt, 0);
    for (let r = 0; r < 3; r++) box(0.3, 0.06, 0.02, runeM, pl, 0, 0.6 + r * 0.55, 0.36, { noShadow: true });
    sphM(0.25, 0x6fa860, pl, 0.25, hgt * 0.6, 0.3, 1, 0.5, 0.6);
    col(x, z, 0.55);
  });
  const lintel = box(3.0, 0.35, 0.7, 0xb8b1a2, g, -1.4, 3.4, -3.8); lintel.rotation.z = -0.08;
  const fblocks = [[1.2, 3.6, -3.4], [2.9, 2.6, -3.2], [-3.4, 3.2, -2.8]].map(p => { const b = box(0.5, 0.4, 0.5, 0xc8c2b4, g, p[0], p[1], p[2]); b.rotation.set(rr(-0.4, 0.4), rr(0, 3), rr(-0.4, 0.4)); box(0.2, 0.04, 0.02, runeM, b, 0, 0, 0.26, { noShadow: true }); return { b, y: p[1] }; });
  const crystals = [];
  [[-3.6, -1.6, 0x9c7bff, 0x5a2fc0], [3.7, -1.2, 0x6fe0ff, 0x1a8ecf], [1.3, -4.2, 0x9c7bff, 0x5a2fc0], [-1.6, -2.4, 0x6fe0ff, 0x1a8ecf]].forEach(([x, z, c, e]) => {
    const cm = mat(c, { emissive: e, transparent: true, opacity: 0.9 });
    for (let i = 0; i < 4; i++) { const cr = mesh(new THREE.OctahedronGeometry(0.16 + rnd() * 0.12), cm, g, x + rr(-0.3, 0.3), 0.3, z + rr(-0.3, 0.3), { noShadow: true }); cr.scale.y = 2.4; cr.rotation.set(rr(-0.4, 0.4), rr(0, 3), rr(-0.4, 0.4)); crystals.push(cr); }
    const gl = glowSp(c, 1.6, 0.4); gl.position.set(x, 0.6, z); g.add(gl);
    col(x, z, 0.45);
  });
  // islita flotante sobre las ruinas
  const isl = new THREE.Group(); isl.position.set(0.8, 6.0, -3.0); g.add(isl);
  const ib = mesh(new THREE.ConeGeometry(0.9, 1.3, 7), 0x8a7a66, isl, 0, -0.55, 0); ib.rotation.x = Math.PI;
  cyl(0.95, 0.9, 0.2, 7, 0x7fc06a, isl, 0, 0.1, 0);
  cyl(0.06, 0.08, 0.6, 5, 0x7a5a3a, isl, 0.2, 0.5, 0); ico(0.35, 0xf2a6c8, isl, 0.2, 0.95, 0);
  const yellowM = mat(0xfff0a0, { emissive: 0xa08a20 });

  // ---- Orbes elementales girando ----
  const ELEM = [0x6fe8c8, 0xf2c14e, 0xb57bff, 0x8fd84a, 0x4fb4ff, 0xff6a4a, 0xbff4ff];
  const orbs = ELEM.map(c => { const o = mesh(new THREE.IcosahedronGeometry(0.16, 1), mat(c, { emissive: new THREE.Color(c).multiplyScalar(0.55).getHex() }), g, 0, 0, 0, { noShadow: true }); const gl = glowSp(c, 0.9, 0.6); o.add(gl); return o; });

  // ---- Máquina de deseos (siempre da un palo) ----
  const WX = 0, WZ = -1.0;
  cyl(0.65, 0.8, 0.5, 8, 0xd8d2c4, g, WX, 0.25, WZ); cyl(0.5, 0.6, 0.6, 8, 0xc8c2b4, g, WX, 0.8, WZ);
  cyl(0.62, 0.62, 0.06, 8, 0xd3bc8e, g, WX, 1.12, WZ);
  const wish = mesh(new THREE.OctahedronGeometry(0.42), mat(0xd9c6ff, { emissive: 0x6a4ac0, transparent: true, opacity: 0.92 }), g, WX, 1.75, WZ, { noShadow: true });
  const wRing = mesh(new THREE.TorusGeometry(0.62, 0.03, 5, 28), mat(0xffe39a, { emissive: 0xa07810 }), g, WX, 1.75, WZ, { noShadow: true });
  const wGl = glowSp(0xb090ff, 2.2, 0.55); wGl.position.set(WX, 1.75, WZ); g.add(wGl);
  col(WX, WZ, 0.85);
  const star = new THREE.Group(); g.add(star);
  const starHead = mesh(new THREE.OctahedronGeometry(0.16), new THREE.MeshBasicMaterial({ color: 0x9fd0ff }), star, 0, 0, 0, { noShadow: true });
  const starGl = glowSp(0x6fb4ff, 1.4, 0.9); star.add(starGl);
  const trail = mesh(new THREE.CylinderGeometry(0.02, 0.12, 2.2, 6, 1, true), addM(0x6fb4ff, 0.7), star, 0, 0, 0, { noShadow: true });
  const sFrom = V(WX - 6, 9, WZ - 3), sTo = V(WX, 1.75, WZ), sDir = sTo.clone().sub(sFrom).normalize();
  trail.quaternion.setFromUnitVectors(V(0, 1, 0), sDir.clone().multiplyScalar(-1)); trail.position.copy(sDir).multiplyScalar(-1.1);
  const res = genPanel(['Palo de madera', '¡Nuevo! (otra vez)'], 1.6, 0.8, { stars: 3 }); res.position.set(WX, 2.75, WZ); g.add(res);
  // montón de palos
  for (let i = 0; i < 8; i++) { const s = box(0.06, 0.06, 0.9, 0x8a6844, g, -2.3 + rr(-0.4, 0.4), 0.06 + i * 0.04, -0.4 + rr(-0.3, 0.3)); s.rotation.y = rr(0, 3); }
  const pile = genPanel(['x8 Palo de madera', 'Colección completa de basura'], 1.5, 0.6, { stars: 3 }); pile.position.set(-2.3, 1.25, -0.4); g.add(pile);

  // ---- Planeador en un poste ----
  const GX = 3.6, GZ = 1.2;
  cyl(0.06, 0.08, 2.6, 6, 0x7a5a3a, g, GX, 1.3, GZ); col(GX, GZ, 0.25);
  const glider = new THREE.Group(); glider.position.set(GX, 2.7, GZ); g.add(glider);
  const clothM = new THREE.MeshPhongMaterial({ color: 0xf2e6cc, side: THREE.DoubleSide, flatShading: true, shininess: 0 });
  const trimM = mat(0x3a9a8a);
  [-1, 1].forEach(s => {
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(s * 0.7, 0.35, s * 1.3, 0.1); sh.lineTo(s * 1.15, -0.15); sh.quadraticCurveTo(s * 0.6, -0.05, 0, -0.25); sh.closePath();
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), clothM); m.rotation.x = -Math.PI / 2 + 0.25; m.castShadow = true; glider.add(m);
    const ed = box(1.3, 0.03, 0.04, trimM, glider, s * 0.65, 0.04, -0.05); ed.rotation.z = -s * 0.12;
  });
  box(0.06, 0.06, 0.4, 0x7a5a3a, glider, 0, 0, 0);
  const gp2 = genPanel(['Planeador', 'Úsalo para escapar de aquí'], 1.4, 0.55); gp2.position.set(GX, 3.4, GZ); g.add(gp2);

  // ---- Jugador aburrido sentado ----
  const BX = 2.5, BZ = -2.4;
  ico(0.45, 0x8a8c96, g, BX, 0.3, BZ).scale.set(1.2, 0.7, 1);
  const bored = makeAnime({ shirt: 0x8d8f99, sleeve: 0x7d7f89, pants: 0x55575f, hair: 0x6a6a74, coat: 0x6d6f79, eyes: 0x4a4a5a });
  bored.position.set(BX, 0.0, BZ + 0.05); bored.rotation.y = -0.6 + Math.PI; g.add(bored);
  const bp = bored.userData.parts; bored.position.y = 0.55 - 0.78 + 0.1;
  bp.legs.forEach(l => l.rotation.x = -Math.PI / 2.2);
  bp.arms.forEach(a => a.rotation.x = -0.9);
  const phone = box(0.1, 0.16, 0.02, 0x15151a, bored, 0, 1.0, 0.32); const scr = box(0.08, 0.13, 0.005, new THREE.MeshBasicMaterial({ color: 0x9fd0ff }), bored, 0, 1.0, 0.332, { noShadow: true });
  phone.rotation.x = scr.rotation.x = -0.6;
  col(BX, BZ, 0.6);
  const zz = chatBubble('zzz... dailies...', 1.6); zz.position.set(BX, 2.25, BZ); g.add(zz);

  // ---- NPC con misión absurda ----
  const QX = -3.0, QZ = 1.6;
  const qn = makeAnime({ shirt: 0x3a6ab0, sleeve: 0xf2ead8, pants: 0x2a3a5a, hair: 0x2a2440, coat: 0x2a4a80, scarf: 0xd3bc8e, longHair: true, eyes: 0x6a3a8a });
  qn.position.set(QX, 0, QZ); qn.rotation.y = 0.9; g.add(qn); col(QX, QZ, 0.4);
  const bang = new THREE.Group(); bang.position.set(QX, 2.25, QZ); g.add(bang);
  box(0.12, 0.42, 0.06, yellowM, bang, 0, 0.12, 0, { noShadow: true }); box(0.12, 0.12, 0.06, yellowM, bang, 0, -0.22, 0, { noShadow: true });
  const bGl = glowSp(0xffd84a, 1.2, 0.6); bang.add(bGl);

  // ---- Pimpón ----
  const pim = makePimpon(); pim.scale.setScalar(1.15); g.add(pim);
  const PIM = { x: 0.6, z: 3.3 };
  const pd = pim.userData;
  const lines = CONFIG.genshin.pimpon.map(t => { const b = chatBubble(t, 2.7); b.visible = false; g.add(b); return b; });
  const pimW = () => { const v = new THREE.Vector3(); pim.getWorldPosition(v); return v; };
  const sparkle = emitter({ n: 24, color: 0xfff2b0, size: 0.14, life: 1.0,
    origin: () => { const v = pimW(); return V(v.x + rr(-0.15, 0.15), v.y + rr(0.1, 0.5), v.z + rr(-0.15, 0.15)); }, vel: () => V(rr(-0.15, 0.15), rr(-0.4, -0.1), rr(-0.15, 0.15)) });
  // motas de luz
  const gc = w(0, -1);
  emitter({ n: 30, color: 0xcff6ff, size: 0.16, life: 3,
    origin: () => V(gc.x + rr(-4, 4), rr(0.3, 3), gc.z + rr(-4, 4)), vel: () => V(rr(-0.1, 0.1), rr(0.05, 0.25), rr(-0.1, 0.1)) });

  anims.push((t, dt) => {
    crystals.forEach((c, i) => { c.material.emissiveIntensity = 0.8 + Math.sin(t * 2 + i) * 0.3; });
    fblocks.forEach((f, i) => { f.b.position.y = f.y + Math.sin(t * 0.9 + i * 2) * 0.15; f.b.rotation.y += dt * 0.2; });
    isl.position.y = 6.0 + Math.sin(t * 0.6) * 0.25; isl.rotation.y = t * 0.1;
    orbs.forEach((o, i) => { const a = t * 0.5 + i / orbs.length * TAU; o.position.set(WX + Math.cos(a) * 1.7, 2.3 + Math.sin(t * 1.5 + i) * 0.25, WZ + Math.sin(a) * 1.7); });
    wish.rotation.y = t * 0.8; wRing.rotation.set(Math.PI / 2 + Math.sin(t) * 0.3, 0, t);
    // estrella fugaz cada 6 s hacia la máquina
    const c = t % 6, k = (c - 1) / 0.8;
    star.visible = k > 0 && k < 1;
    if (star.visible) star.position.copy(sFrom).lerp(sTo, k);
    const flash = c > 1.8 && c < 2.4;
    wGl.material.opacity = flash ? 0.95 : 0.5; wGl.scale.setScalar(flash ? 3.4 : 2.2);
    res.visible = c > 1.9 && c < 5.2; res.position.y = 2.75 + Math.sin(t * 2) * 0.05;
    pile.position.y = 1.25 + Math.sin(t * 1.5) * 0.04; gp2.position.y = 3.4 + Math.sin(t * 1.3 + 1) * 0.05;
    glider.rotation.y = Math.sin(t * 0.7) * 0.15; glider.rotation.z = Math.sin(t * 1.1) * 0.05;
    // jugador aburrido
    bp.head.rotation.x = 0.4 + Math.sin(t * 0.5) * 0.08; zz.position.y = 2.25 + Math.sin(t * 1.2) * 0.05;
    // NPC con "!"
    bang.rotation.y = t * 1.5; bang.position.y = 2.25 + Math.sin(t * 2.5) * 0.12;
    qn.userData.parts.arms[1].rotation.x = -0.4 + Math.sin(t * 3) * 0.6; qn.userData.parts.arms[1].rotation.z = -0.3;
    // Pimpón flota haciendo ochos y habla
    const px = PIM.x + Math.sin(t * 0.5) * 1.4, pz = PIM.z + Math.sin(t * 1.0) * 0.5, py = 1.5 + Math.sin(t * 2.2) * 0.15;
    pim.position.set(px, py, pz); pim.rotation.y = Math.PI * 0.95 + Math.cos(t * 0.5) * 0.5;
    pd.body.rotation.z = Math.sin(t * 2.2) * 0.08;
    pd.arms.forEach((a, i) => a.rotation.z = (i ? -1 : 1) * (0.6 + Math.sin(t * 6 + i) * 0.3));
    pd.halo.rotation.z = t; pd.head.rotation.x = Math.sin(t * 1.7) * 0.1;
    const li = Math.floor(t / 4.5) % lines.length;
    lines.forEach((b, i) => { b.visible = i === li; if (i === li) b.position.set(px, py + 1.15, pz); });
  });

  // ---- Cartel NO PASAR ----
  const sign = genPanel(['NO PASAR', 'Zona de cuarentena · Genshin'], 2.8, 1.0, { title: '#c0392b', top: '#fbe9d9', bottom: '#efcdb4' });
  sign.position.set(0, 2.2, 6.2); g.add(sign);
  box(0.1, 1.8, 0.1, 0x7a6a5a, g, -1.1, 0.9, 6.15); box(0.1, 1.8, 0.1, 0x7a6a5a, g, 1.1, 0.9, 6.15); col(0, 6.2, 0.4);

  // nube gris con lluvia propia
  const cloud = new THREE.Group(); cloud.position.set(GEN.x, 7.5, GEN.z); scene.add(cloud);
  for (let i = 0; i < 9; i++) ico(rr(1, 1.8), 0x7d8290, cloud, rr(-2.5, 2.5), rr(-0.4, 0.5), rr(-2.5, 2.5));
  anims.push(t => { cloud.position.y = 7.5 + Math.sin(t * 0.6) * 0.2; });
  const RN = 220, rp = new Float32Array(RN * 6);
  for (let i = 0; i < RN; i++) { const x = GEN.x + rr(-4, 4), z = GEN.z + rr(-4, 4), y = rr(0, 7); rp.set([x, y, z, x, y - 0.4, z], i * 6); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaab6c8, transparent: true, opacity: 0.55 }));
  rain.frustumCulled = false; scene.add(rain);
  anims.push((t, dt) => {
    for (let i = 0; i < RN; i++) { let y = rp[i * 6 + 1] - dt * 9; if (y < 0.1) y = 7; rp[i * 6 + 1] = y; rp[i * 6 + 4] = y - 0.4; }
    rg.attributes.position.needsUpdate = true;
  });

  const pw = w(WX, WZ), pc = w(0, 6.2), pbx = w(BX, BZ), pq = w(QX, QZ), pp = w(PIM.x, PIM.z), pg = w(GX, GZ);
  addInteract(pc.x, pc.z, 3, 'Leer el cartel', () => say('Aviso oficial', pick(CONFIG.genshin.cartel)), 'genshin');
  addInteract(pw.x, pw.z, 7, 'Pedir un deseo (desde lejos)', () => say('Deseo', pick(CONFIG.genshin.orbe)), 'genshin');
  addInteract(pbx.x, pbx.z, 7.5, 'Mirar al jugador aburrido', () => say('Jugador de Genshin', pick(CONFIG.genshin.aburrido)), 'genshin');
  addInteract(pq.x, pq.z, 7, 'Aceptar la misión', () => say('Misión', pick(CONFIG.genshin.mision)), 'genshin');
  addInteract(pp.x, pp.z, 7, 'Hablar con Pimpón', () => say('Pimpón', pick(CONFIG.genshin.pimponHabla)), 'genshin');
  addInteract(pg.x, pg.z, 7, 'Mirar el planeador', () => say('Planeador', pick(CONFIG.genshin.planeador)), 'genshin');
  zoneMarker('genshin', pw.x, 3.6, pw.z);
})();

/* ============== EL BANCO, ELLOS DOS Y EL REGALO ============== */
const tmpV = new THREE.Vector3();
const duo = [];
let giftLid;
function buildGift() {
  // regalo
  const gift = new THREE.Group(); gift.position.set(GIFT.x, 0, GIFT.z); gift.rotation.y = 0.3; scene.add(gift);
  // tarima redonda con lucecitas
  cyl(1.35, 1.45, 0.16, 16, 0xe9dcc6, gift, 0, 0.08, 0);
  cyl(1.2, 1.2, 0.04, 16, 0xf3ead8, gift, 0, 0.18, 0);
  const bulbs = [];
  for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; bulbs.push(mesh(new THREE.SphereGeometry(0.045, 6, 4), new THREE.MeshBasicMaterial({ color: [0xffd166, 0xff8fab, 0x9be7ff][i % 3] }), gift, Math.cos(a) * 1.38, 0.17, Math.sin(a) * 1.38, { noShadow: true })); }
  // papel de regalo con lunares y estrellas
  function wrapTex(bg, dot, starC) {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    x.fillStyle = bg; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const px = 32 + i * 64 + (j % 2) * 32, py = 32 + j * 64;
      if ((i + j) % 2) { x.fillStyle = dot; x.beginPath(); x.arc(px, py, 9, 0, TAU); x.fill(); }
      else { x.fillStyle = starC; x.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 6 : 14, a = k / 10 * TAU - Math.PI / 2; x.lineTo(px + Math.cos(a) * r, py + Math.sin(a) * r); } x.closePath(); x.fill(); }
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  const boxM = new THREE.MeshPhongMaterial({ map: wrapTex('#ff7d97', 'rgba(255,255,255,0.85)', '#ffd166'), shininess: 25, specular: 0x332222 });
  const lidTex = wrapTex('#f2607e', 'rgba(255,255,255,0.85)', '#ffd166'); lidTex.repeat.set(1.1, 0.25);
  const lidM = new THREE.MeshPhongMaterial({ map: lidTex, shininess: 25, specular: 0x332222 });
  const ribM = new THREE.MeshPhongMaterial({ color: 0xffd166, shininess: 90, specular: 0xfff2c0, flatShading: true });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 1.3), boxM); body.position.y = 0.75; body.castShadow = body.receiveShadow = true; gift.add(body);
  box(1.32, 1.12, 0.2, ribM, gift, 0, 0.75, 0); box(0.2, 1.12, 1.32, ribM, gift, 0, 0.75, 0);
  box(1.33, 0.05, 0.22, 0xf0b840, gift, 0, 0.75, 0, { noShadow: true });
  // brillo interior (se ve al abrir)
  const inner = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xffe9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  inner.scale.set(3, 3, 1); inner.position.y = 1.5; gift.add(inner);
  const beam = mesh(new THREE.CylinderGeometry(0.45, 0.6, 9, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe28a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), gift, 0, 5.8, 0, { noShadow: true });
  // tapa con moño grande
  giftLid = new THREE.Group(); giftLid.position.y = 1.35; gift.add(giftLid);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.24, 1.45), lidM); lid.castShadow = true; giftLid.add(lid);
  box(0.22, 0.26, 1.47, ribM, giftLid, 0, 0, 0); box(1.47, 0.26, 0.22, ribM, giftLid, 0, 0, 0);
  const bow = new THREE.Group(); bow.position.y = 0.2; giftLid.add(bow);
  [-1, 1].forEach(s => {
    const loop = mesh(new THREE.TorusGeometry(0.24, 0.075, 6, 14), ribM, bow, s * 0.25, 0.17, 0); loop.scale.set(1.15, 0.85, 0.7); loop.rotation.z = s * 0.35;
    const tail = box(0.16, 0.5, 0.03, ribM, bow, s * 0.2, -0.05, 0.25); tail.rotation.set(-1.2, 0, s * 0.5);
    mesh(new THREE.ConeGeometry(0.08, 0.1, 3), 0xf0b840, bow, s * 0.31, -0.08, 0.47).rotation.x = Math.PI / 2;
  });
  sphM(0.11, ribM, bow, 0, 0.1, 0, 1.1, 0.9, 0.9);
  // etiqueta colgando
  const tag = new THREE.Group(); tag.position.set(0.66, 1.0, 0.45); tag.rotation.y = Math.PI / 2; gift.add(tag);
  const tc = document.createElement('canvas'); tc.width = 256; tc.height = 160; const tx = tc.getContext('2d');
  tx.fillStyle = '#fff8ea'; roundRect(tx, 4, 4, 248, 152, 18); tx.fill(); tx.strokeStyle = '#d9b46a'; tx.lineWidth = 6; tx.stroke();
  tx.fillStyle = '#e85d75'; tx.textAlign = 'center'; tx.font = 'bold 40px "Trebuchet MS", sans-serif'; tx.fillText('Para', 128, 62); tx.font = 'bold 54px "Trebuchet MS", sans-serif'; tx.fillText(CONFIG.nombre, 128, 122);
  const tagM = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26), new THREE.MeshPhongMaterial({ map: new THREE.CanvasTexture(tc), side: THREE.DoubleSide, shininess: 0 }));
  tagM.position.set(0, -0.18, 0); tag.add(tagM);
  box(0.006, 0.12, 0.006, 0xb08a4a, tag, 0, -0.03, 0, { noShadow: true });
  // globos atados
  const balloons = [[0xff8fab, -0.9, 0.5, 3.0], [0x9be7ff, -0.6, -0.8, 3.4], [0xffd166, 0.9, -0.6, 2.8]].map(([c, bx, bz, by], i) => {
    const b = new THREE.Group(); gift.add(b);
    const ball = sphM(0.32, new THREE.MeshPhongMaterial({ color: c, shininess: 80, specular: 0xffffff, flatShading: true }), b, 0, 0, 0, 1, 1.18, 1);
    mesh(new THREE.ConeGeometry(0.06, 0.08, 5), c, b, 0, -0.4, 0).rotation.x = Math.PI;
    const sg = new THREE.BufferGeometry().setFromPoints([V(0, -0.42, 0), V(0, -0.42, 0)]);
    const str = new THREE.Line(sg, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })); gift.add(str);
    return { b, bx, bz, by, sg, i };
  });
  // número 21 que sale al abrir
  const nc = document.createElement('canvas'); nc.width = 256; nc.height = 200; const nx = nc.getContext('2d');
  nx.textAlign = 'center'; nx.textBaseline = 'middle'; nx.font = 'bold 170px "Trebuchet MS", sans-serif';
  nx.lineWidth = 14; nx.strokeStyle = '#b8742a'; nx.strokeText(String(CONFIG.edad), 128, 104);
  const ng = nx.createLinearGradient(0, 30, 0, 180); ng.addColorStop(0, '#fff6c8'); ng.addColorStop(1, '#ffb703'); nx.fillStyle = ng; nx.fillText(String(CONFIG.edad), 128, 104);
  const num = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(nc), transparent: true, opacity: 0, depthWrite: false, fog: false }));
  num.scale.set(2.2, 1.7, 1); num.position.y = 1.4; gift.add(num);
  const tmpB = new THREE.Vector3();
  anims.push(t => {
    bulbs.forEach((b, i) => { const on = Math.sin(t * 3 + i * 0.9) > -0.2; b.scale.setScalar(on ? 1 : 0.5); });
    balloons.forEach(o => {
      const sway = Math.sin(t * 1.1 + o.i * 2) * 0.15;
      o.b.position.set(o.bx + sway, o.by + Math.sin(t * 1.4 + o.i) * 0.12, o.bz + Math.cos(t * 0.9 + o.i) * 0.1);
      o.b.rotation.z = -sway * 0.6;
      const p = o.sg.attributes.position.array; p[0] = o.b.position.x; p[1] = o.b.position.y - 0.42; p[2] = o.b.position.z; p[3] = o.bx * 0.45; p[4] = 1.3; p[5] = o.bz * 0.45; o.sg.attributes.position.needsUpdate = true;
    });
    tag.rotation.z = Math.sin(t * 1.6) * 0.12;
    const open = finale.on ? Math.min(1, finale.t / 1.5) : 0;
    inner.material.opacity = open * (0.8 + Math.sin(t * 5) * 0.15); beam.material.opacity = open * 0.35;
    num.material.opacity = finale.on ? Math.min(1, Math.max(0, (finale.t - 0.6) / 0.8)) : 0;
    num.position.y = 1.4 + (finale.on ? Math.min(finale.t, 3) * 0.9 : 0); num.material.rotation = Math.sin(t * 2) * 0.08;
    if (!finale.on) bow.rotation.y = Math.sin(t * 0.8) * 0.1;
  });
  solid(GIFT.x, GIFT.z, 1.4);
  emitter({ n: 20, color: 0xfff0a0, size: 0.25, life: 1.6,
    origin: () => V(GIFT.x + rr(-0.8, 0.8), rr(0.2, 1.8), GIFT.z + rr(-0.8, 0.8)), vel: () => V(0, rr(0.2, 0.5), 0) });
  const sign = genPanel(['Para ' + CONFIG.nombre, 'Visita las 4 zonas para abrirlo'], 1.9, 0.75, { title: '#e85d75' });
  sign.position.set(GIFT.x - 1.9, 1.6, GIFT.z - 0.9); sign.rotation.y = faceTo(GIFT, PLAZA); scene.add(sign);
  box(0.08, 1.2, 0.08, 0xb89a72, scene, GIFT.x - 1.9, 0.6, GIFT.z - 0.9);
  solid(GIFT.x - 1.9, GIFT.z - 0.9, 0.3);
  addInteract(GIFT.x, GIFT.z, 3.2, null, openGift);
}

/* ============== FUEGOS ARTIFICIALES (al abrir el regalo) ============== */
(function fireworks() {
  const MAX = 1600;
  const pos = new Float32Array(MAX * 3), col = new Float32Array(MAX * 3), base = new Float32Array(MAX * 3), vel = new Float32Array(MAX * 3);
  const life = new Float32Array(MAX), maxL = new Float32Array(MAX), drag = new Float32Array(MAX);
  for (let i = 0; i < MAX; i++) pos[i * 3 + 1] = -999;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.3, map: softTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  pts.frustumCulled = false; pts.userData.shared = true; scene.add(pts);
  let slot = 0;
  function spawn(x, y, z, vx, vy, vz, c, l, d) {
    const i = slot; slot = (slot + 1) % MAX;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
    base[i * 3] = c.r; base[i * 3 + 1] = c.g; base[i * 3 + 2] = c.b; life[i] = l; maxL[i] = l; drag[i] = d || 0.985;
  }
  const rockets = [], tmpC = new THREE.Color(), white = new THREE.Color(1, 0.95, 0.8);
  const PALETTE = [0xff6b8b, 0xffd166, 0x7ee0ff, 0xb57bff, 0x7dff9a, 0xff9a3c, 0xffffff];
  let timer = 0;
  function launch() {
    const a = Math.random() * TAU, r = (curWorld === 'ark' ? AR(a) : R(a)) - 0.8;
    rockets.push({ x: Math.cos(a) * r, y: 0.5, z: Math.sin(a) * r, vx: -Math.cos(a) * 1.5, vz: -Math.sin(a) * 1.5, vy: 20 + Math.random() * 6,
      ty: 16 + Math.random() * 14, c: new THREE.Color(PALETTE[Math.floor(Math.random() * PALETTE.length)]), kind: Math.floor(Math.random() * 3) });
  }
  function burst(rk) {
    const n = 80 + Math.floor(Math.random() * 40), sp = 7 + Math.random() * 4;
    for (let k = 0; k < n; k++) {
      let dx, dy, dz;
      if (rk.kind === 1) { const a = k / n * TAU; dx = Math.cos(a); dy = Math.sin(a) * 0.3 + (Math.random() - 0.5) * 0.15; dz = Math.sin(a); }
      else { const u = Math.random() * 2 - 1, a = Math.random() * TAU, s = Math.sqrt(1 - u * u); dx = s * Math.cos(a); dy = u; dz = s * Math.sin(a); }
      const v = sp * (rk.kind === 2 ? 0.5 + Math.random() * 0.5 : 0.9 + Math.random() * 0.2);
      tmpC.copy(rk.c); if (k % 7 === 0) tmpC.copy(white);
      spawn(rk.x, rk.y, rk.z, dx * v, dy * v, dz * v, tmpC, 1.4 + Math.random() * 0.9, 0.975);
    }
    spawn(rk.x, rk.y, rk.z, 0, 0, 0, white, 0.25, 1);
  }
  anims.push((t, dt) => {
    dt = Math.min(dt, 0.05);
    const on = finale.on && finale.t > 0.8;
    if (on) { timer -= dt; if (timer <= 0) { launch(); if (Math.random() < 0.4) launch(); timer = 0.28 + Math.random() * 0.35; } }
    for (let r = rockets.length - 1; r >= 0; r--) {
      const rk = rockets[r];
      rk.x += rk.vx * dt; rk.z += rk.vz * dt; rk.y += rk.vy * dt; rk.vy -= 3 * dt;
      tmpC.setRGB(1, 0.75, 0.4); spawn(rk.x, rk.y, rk.z, (Math.random() - 0.5) * 0.6, -1, (Math.random() - 0.5) * 0.6, tmpC, 0.45, 0.95);
      if (rk.y >= rk.ty || rk.vy <= 2) { burst(rk); rockets.splice(r, 1); }
    }
    let any = false;
    for (let i = 0; i < MAX; i++) {
      if (life[i] <= 0) continue;
      any = true; life[i] -= dt;
      if (life[i] <= 0) { pos[i * 3 + 1] = -999; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; continue; }
      vel[i * 3 + 1] -= 4.5 * dt; const d = drag[i];
      vel[i * 3] *= d; vel[i * 3 + 1] *= d; vel[i * 3 + 2] *= d;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      const k = life[i] / maxL[i], f = k * (0.75 + Math.random() * 0.25);
      col[i * 3] = base[i * 3] * f; col[i * 3 + 1] = base[i * 3 + 1] * f; col[i * 3 + 2] = base[i * 3 + 2] * f;
    }
    if (any || rockets.length) { geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true; }
  });
})();

/* ============== ÁRBOL CON COLUMPIO ============== */
let swingSeat;
(function swingTree() {
  const g = new THREE.Group(); g.position.set(SWING.x, 0, SWING.z); g.rotation.y = 0.6; scene.add(g);
  cyl(0.45, 0.65, 4.2, 7, 0x7a5233, g, 0, 2.1, 0);
  const br = cyl(0.22, 0.3, 3.4, 6, 0x7a5233, g, 1.4, 4.0, 0); br.rotation.z = -1.15;
  [[0, 5.6, 0, 2.6], [1.8, 5.2, 0.8, 2], [-1.4, 5.0, -0.5, 1.9], [2.6, 4.7, -0.6, 1.6], [0.4, 6.4, -0.8, 1.8], [-0.6, 5.4, 1.4, 1.7]]
    .forEach(c => ico(c[3], [0x5fae55, 0x6dbb5e, 0x57a24f][Math.floor(rnd() * 3)], g, c[0], c[1], c[2]));
  solid(SWING.x, SWING.z, 0.8);
  const pivot = new THREE.Group(); pivot.position.set(2.2, 3.6, 0); g.add(pivot);
  box(0.03, 2.6, 0.03, 0xd9c7a0, pivot, 0, -1.3, -0.35); box(0.03, 2.6, 0.03, 0xd9c7a0, pivot, 0, -1.3, 0.35);
  swingSeat = box(0.45, 0.07, 0.85, 0x9a6c45, pivot, 0, -2.6, 0);
  anims.push(t => { pivot.rotation.z = Math.sin(t * 1.4) * 0.25; });
})();

/* ============== INTERACTIVOS ============== */
// Letrero de bienvenida en la plaza
(function plazaPost() {
  const g = new THREE.Group(); g.position.set(PLAZA.x, 0, PLAZA.z); scene.add(g);
  cyl(0.1, 0.12, 3.2, 6, 0x6b4a2e, g, 0, 1.6, 0);
  [[ALB, 'Albion', 2.4], [LOL, 'League', 2.0], [BLX, 'Blox Fruits', 1.6], [GEN, 'Genshin (no)', 2.8], [{ x: 0, z: -2.5 }, 'La luz', 1.2]].forEach(d => {
    const a = Math.atan2(d[0].x - PLAZA.x, d[0].z - PLAZA.z);
    const arm = new THREE.Group(); arm.position.y = d[2]; arm.rotation.y = a - Math.PI / 2; g.add(arm);
    const tex = woodTexture([d[1]], 1.4, 0.32);
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.32, 0.06),
      [mat(0x7a5233), mat(0x7a5233), mat(0x7a5233), mat(0x7a5233), new THREE.MeshPhongMaterial({ map: tex }), new THREE.MeshPhongMaterial({ map: tex })]);
    b.position.x = 0.75; b.castShadow = true; arm.add(b);
  });
  solid(PLAZA.x, PLAZA.z, 0.4);
  addInteract(PLAZA.x, PLAZA.z, 2.5, 'Leer el letrero', () => say('Bienvenido, ' + CONFIG.nombre,
    'Visita las 4 zonas (busca los rombos dorados). Cuando las termines, algo pasará en el centro de la isla. Hay 5 cofres escondidos.'));
})();

// Buzón de cartas
let cartaIdx = 0;
(function mailbox() {
  const off = { x: Math.cos(BENCH_A + Math.PI / 2) * 3.4, z: Math.sin(BENCH_A + Math.PI / 2) * 3.4 };
  const p = { x: BENCH.x + off.x - Math.cos(BENCH_A) * 1.2, z: BENCH.z + off.z - Math.sin(BENCH_A) * 1.2 };
  const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = faceTo(p, PLAZA); scene.add(g);
  box(0.1, 1.1, 0.1, 0x6b4a2e, g, 0, 0.55, 0);
  const bodyG = new THREE.CylinderGeometry(0.22, 0.22, 0.6, 8, 1, false, 0, Math.PI); bodyG.rotateZ(Math.PI / 2); bodyG.rotateY(Math.PI / 2);
  mesh(bodyG, 0x3f7cc4, g, 0, 1.2, 0); box(0.44, 0.22, 0.6, 0x3f7cc4, g, 0, 1.11, 0);
  const flag = box(0.04, 0.3, 0.1, 0xe74c3c, g, 0.25, 1.35, -0.1);
  anims.push(t => { flag.rotation.x = cartaIdx < CONFIG.cartas.length ? -0.2 + Math.sin(t * 3) * 0.15 : 1.4; });
  solid(p.x, p.z, 0.4);
  addInteract(p.x, p.z, 2.4, 'Abrir el buzón', () => {
    say('📬 Carta ' + (cartaIdx % CONFIG.cartas.length + 1) + ' de ' + CONFIG.cartas.length, CONFIG.cartas[cartaIdx % CONFIG.cartas.length], 9);
    cartaIdx++; sfx('carta');
  });
})();

// Muñeco de práctica
const floaters = [];
function floatText(text, x, y, z, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d'); g.font = 'bold 72px Trebuchet MS'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.strokeStyle = '#3a2410'; g.strokeText(text, 256, 64); g.fillStyle = color || '#ffd84a'; g.fillText(text, 256, 64);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
  s.scale.set(2.4, 0.6, 1); s.position.set(x, y, z); scene.add(s); floaters.push({ s, t: 0 });
}
(function dummy() {
  const g = new THREE.Group(); g.position.set(DUMMY.x, 0, DUMMY.z); g.rotation.y = faceTo(DUMMY, PLAZA); scene.add(g);
  box(0.12, 1.0, 0.12, 0x6b4a2e, g, 0, 0.5, 0);
  disc(DUMMY.x, DUMMY.z, 1.1, [0xcaa56f], 0.093, 8);
  const body = new THREE.Group(); body.position.y = 0.9; g.add(body);
  cyl(0.3, 0.26, 0.9, 7, 0xd8c08a, body, 0, 0.45, 0);
  box(1.3, 0.12, 0.12, 0x6b4a2e, body, 0, 0.7, 0);
  ico(0.25, 0xd8c08a, body, 0, 1.15, 0);
  cyl(0.31, 0.31, 0.06, 7, 0xc0392b, body, 0, 0.3, 0); cyl(0.29, 0.29, 0.06, 7, 0xc0392b, body, 0, 0.6, 0);
  let wob = 0, wobV = 0;
  anims.push((t, dt) => { wobV += (-wob * 40 - wobV * 4) * dt; wob += wobV * dt; body.rotation.x = wob; });
  solid(DUMMY.x, DUMMY.z, 0.5);
  addInteract(DUMMY.x, DUMMY.z, 2.6, 'Golpear el muñeco', () => {
    wobV += 4; floatText(pick(CONFIG.danio), DUMMY.x + rr(-0.3, 0.3), 2.6, DUMMY.z, pick(['#ffd84a', '#ff6b6b', '#8fe3ff']));
    sfx('golpe');
  });
  woodSign(['Muñeco de práctica', 'golpéalo con E'], 1.5, 0.55, g, 1.4, 0.4, -0.3, 0.4);
})();

// Muelle de pesca
let fishing = 0, bobber;
(function fishDock() {
  const bx = riverX(FISH_Z) - RIVER_W;
  const g = new THREE.Group(); g.position.set(bx - 0.6, 0, FISH_Z); scene.add(g);
  for (let i = 0; i < 6; i++) box(0.5, 0.08, 1.4, i % 2 ? 0x9a6c45 : 0x8a5f3c, g, i * 0.52, 0.32, 0);
  [0, 2.6].forEach(x => [-0.6, 0.6].forEach(z => cyl(0.07, 0.07, 0.8, 6, 0x6b4a2e, g, x, 0.15, z)));
  box(0.05, 1.2, 0.05, 0x6b4a2e, g, 2.6, 0.9, 0.55);
  const rod = box(0.03, 1.8, 0.03, 0x4a3324, g, 2.6, 1.8, 0.55); rod.rotation.z = -0.7;
  cyl(0.28, 0.32, 0.4, 8, 0x5b7da0, g, 1.0, 0.56, -0.4);
  bobber = ico(0.09, 0xe74c3c, scene, bx + 2.6, 0.18, FISH_Z + 0.55, { noShadow: true });
  bobber.visible = false;
  addInteract(bx - 0.3, FISH_Z, 2.6, 'Pescar', () => {
    if (fishing > 0) return;
    fishing = 2.6; bobber.visible = true; say('🎣 Pescando...', 'Paciencia...', 2.4);
  });
})();

// Gong
let gongHit = 0;
(function gong() {
  const g = new THREE.Group(); g.position.set(GONG.x, 0, GONG.z); g.rotation.y = faceTo(GONG, PLAZA); scene.add(g);
  box(0.16, 2.6, 0.16, 0x8a2d2d, g, -1, 1.3, 0); box(0.16, 2.6, 0.16, 0x8a2d2d, g, 1, 1.3, 0);
  box(2.5, 0.18, 0.22, 0x8a2d2d, g, 0, 2.6, 0); box(2.8, 0.1, 0.3, 0x5c1d1d, g, 0, 2.72, 0);
  const disk = new THREE.Group(); disk.position.y = 2.45; g.add(disk);
  box(0.03, 0.3, 0.03, 0x333333, disk, 0, -0.15, 0);
  const dG = new THREE.CylinderGeometry(0.62, 0.62, 0.08, 14); dG.rotateX(Math.PI / 2);
  mesh(dG, mat(0xd4a017, { shininess: 60, specular: 0x666633 }), disk, 0, -0.95, 0);
  mesh(dG, 0xb88a10, disk, 0, -0.95, 0.03).scale.set(0.6, 0.6, 1);
  anims.push((t, dt) => { disk.rotation.x = Math.sin(t * 12) * gongHit * 0.25; gongHit = Math.max(0, gongHit - dt * 0.4); });
  solid(GONG.x, GONG.z, 1.2);
  addInteract(GONG.x, GONG.z, 3, 'Tocar el gong', () => { gongHit = 1; scatterBirds(); sfx('gong'); say('¡GONG!', 'Los pájaros salieron volando. Fran seguro dijo "¿qué fue eso?".', 4); });
})();

// Cofres escondidos
const chestsOpen = new Set();
(function chests() {
  const spots = [[-26, 9], [11, -23], [31, 9], [-14, 26], [15, 19]];
  spots.forEach((s, i) => {
    let [x, z] = s;
    if (!inside(x, z, 2.5)) { const k = (radAt(x, z) - 2.5) / Math.hypot(x, z); x *= k; z *= k; }
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rnd() * TAU; scene.add(g);
    box(0.7, 0.4, 0.48, 0x8a5f3c, g, 0, 0.2, 0);
    box(0.72, 0.06, 0.5, 0xd4a017, g, 0, 0.12, 0);
    const lid = new THREE.Group(); lid.position.set(0, 0.4, -0.24); g.add(lid);
    box(0.72, 0.16, 0.5, 0x9a6c45, lid, 0, 0.08, 0.24); box(0.12, 0.1, 0.04, 0xd4a017, lid, 0, 0.02, 0.5);
    solid(x, z, 0.5);
    keepOut.push([x, z, 1.4]);
    const sp = emitter({ n: 8, color: 0xffe58a, size: 0.2, life: 1.2,
      origin: () => V(x + rr(-0.3, 0.3), rr(0.3, 0.8), z + rr(-0.3, 0.3)), vel: () => V(0, 0.4, 0) });
    addInteract(x, z, 2, null, () => {
      if (chestsOpen.has(i)) { say('Cofre vacío', 'Ya lo abriste. La codicia es de Albion.'); return; }
      chestsOpen.add(i); lid.rotation.x = -1.9; sp.active = false; sfx('cofre');
      say('🪙 Cofre encontrado', CONFIG.cofres[Math.min(chestsOpen.size, CONFIG.cofres.length) - 1], 7);
      updateHud();
    });
    interactables[interactables.length - 1].label = () => chestsOpen.has(i) ? 'Cofre (vacío)' : 'Abrir cofre';
  });
})();

/* ============== VEGETACIÓN (instanciada) ============== */
keepOut.push([PLAZA.x, PLAZA.z, 6], [ALB.x, ALB.z, 9], [LOL.x, LOL.z, 9], [BLX.x, BLX.z, 9.5], [GEN.x, GEN.z, 7.5],
  [BENCH.x, BENCH.z, 4.5], [GIFT.x, GIFT.z, 4], [SWING.x, SWING.z, 4.5], [GONG.x, GONG.z, 3], [DUMMY.x, DUMMY.z, 3],
  [riverX(FISH_Z) - RIVER_W, FISH_Z, 3], [SPAWN.x, SPAWN.z, 3]);
function freeSpot(x, z, pad) {
  if (!inside(x, z, 1.6)) return false;
  if (Math.abs(x - riverX(z)) < RIVER_W + 2.2 + pad) return false;
  if (Math.abs(z - BRIDGE_Z) < 3 && Math.abs(x - riverX(BRIDGE_Z)) < 7) return false;
  for (const k of keepOut) if (Math.hypot(x - k[0], z - k[1]) < k[2] + pad) return false;
  for (let i = 0; i < pathPts.length; i += 1) { const p = pathPts[i]; if (Math.abs(p.x - x) < 2 + pad && Math.abs(p.z - z) < 2 + pad && Math.hypot(p.x - x, p.z - z) < 1.8 + pad) return false; }
  return true;
}
function scatter(n, pad, tries) {
  const out = []; let t = 0;
  while (out.length < n && t < (tries || n * 40)) {
    t++;
    const a = rnd() * TAU, r = Math.sqrt(rnd()) * 37;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!freeSpot(x, z, pad)) continue;
    if (out.some(o => Math.hypot(o.x - x, o.z - z) < pad * 2)) continue;
    out.push({ x, z });
  }
  return out;
}
const pineGeo = merge([
  { g: new THREE.CylinderGeometry(0.16, 0.22, 1.2, 5), c: 0x7a5233, m: Mx(0, 0.6, 0) },
  { g: new THREE.ConeGeometry(1.5, 2.0, 7), c: 0x3f9a5a, m: Mx(0, 1.9, 0) },
  { g: new THREE.ConeGeometry(1.15, 1.7, 7), c: 0x47a862, m: Mx(0, 3.0, 0) },
  { g: new THREE.ConeGeometry(0.75, 1.4, 7), c: 0x52b46a, m: Mx(0, 4.0, 0) }
]);
const roundGeo = merge([
  { g: new THREE.CylinderGeometry(0.14, 0.22, 1.8, 5), c: 0x7a5233, m: Mx(0, 0.9, 0) },
  { g: new THREE.IcosahedronGeometry(1.3, 0), c: 0x6dbb5e, m: Mx(0, 2.6, 0) },
  { g: new THREE.IcosahedronGeometry(0.9, 0), c: 0x79c766, m: Mx(0.7, 2.3, 0.4) },
  { g: new THREE.IcosahedronGeometry(0.85, 0), c: 0x5fae55, m: Mx(-0.6, 2.4, -0.3) }
]);
const bushGeo = merge([{ g: new THREE.IcosahedronGeometry(0.6, 0), c: 0x5aa653, m: Mx(0, 0.35, 0) },
  { g: new THREE.IcosahedronGeometry(0.45, 0), c: 0x65b25b, m: Mx(0.45, 0.3, 0.1) }]);
const rockGeo = merge([{ g: new THREE.DodecahedronGeometry(0.6, 0), c: 0xb7b2ad, m: Mx(0, 0.25, 0, 0, 0, 0, [1, 0.7, 1]) }]);
const tuftGeo = merge([0, 1, 2].map(i => ({ g: new THREE.ConeGeometry(0.06, 0.4, 3), c: 0x5fae4f, m: Mx(Math.cos(i * 2.1) * 0.08, 0.2, Math.sin(i * 2.1) * 0.08, Math.cos(i * 2.1) * 0.3, 0, Math.sin(i * 2.1) * 0.3) })), 0);
const flowerGeo = merge([{ g: new THREE.CylinderGeometry(0.015, 0.015, 0.3, 3), c: 0x4f9a45, m: Mx(0, 0.15, 0) },
  { g: new THREE.IcosahedronGeometry(0.07, 0), c: 0xffffff, m: Mx(0, 0.32, 0) }], 0);

function instance(geo, matl, list, sMin, sMax, colors, shadow, collR) {
  const im = new THREE.InstancedMesh(geo, matl, list.length);
  const m = new THREE.Matrix4(), c = new THREE.Color();
  list.forEach((p, i) => {
    const s = rr(sMin, sMax);
    im.setMatrixAt(i, Mx(p.x, 0, p.z, 0, rnd() * TAU, 0, s));
    if (colors) { c.set(colors[Math.floor(rnd() * colors.length)]); im.setColorAt(i, c); }
    if (collR) solid(p.x, p.z, collR * s);
  });
  im.castShadow = shadow; im.receiveShadow = true;
  scene.add(im); return im;
}
const treeSpots = scatter(150, 1.6);
const pines = treeSpots.filter((_, i) => i % 2 === 0), rounds = treeSpots.filter((_, i) => i % 2 === 1);
instance(pineGeo, swayMat, pines, 0.8, 1.35, [0xffffff, 0xe8f5e0, 0xd8eccc], true, 0.4);
instance(roundGeo, swayMat, rounds, 0.8, 1.3, [0xffffff, 0xf0f8d8, 0xdfeecb], true, 0.4);
instance(bushGeo, swayMat, scatter(110, 0.7), 0.7, 1.4, [0xffffff, 0xe0f0d0], true);
instance(rockGeo, vcMat, scatter(55, 0.8), 0.5, 1.8, [0xffffff, 0xe6e0d8, 0xcfc8bf], true, 0.5);
// pasto y flores (no bloquean)
function looseScatter(n) {
  const out = [];
  for (let i = 0; i < n * 3 && out.length < n; i++) {
    const a = rnd() * TAU, r = Math.sqrt(rnd()) * 36, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!inside(x, z, 0.8) || Math.abs(x - riverX(z)) < RIVER_W + 1.4) continue;
    if (Math.hypot(x - BLX.x, z - BLX.z) < 8.5 || Math.hypot(x - PLAZA.x, z - PLAZA.z) < 4.4) continue;
    out.push({ x, z });
  }
  return out;
}
instance(tuftGeo, swayMat, looseScatter(1100), 0.8, 1.6, [0xffffff, 0xd8f0c0, 0xc8e4b0], false);
instance(flowerGeo, vcMat, looseScatter(360), 0.8, 1.3, [0xffffff, 0xffe066, 0xff9fbf, 0xc9a6ff, 0xffb26b], false);

/* ============== CIELO: nubes, islas lejanas, pájaros ============== */
const cloudGeo = merge([
  { g: new THREE.IcosahedronGeometry(3, 0), c: 0xffffff, m: Mx(0, 0, 0) },
  { g: new THREE.IcosahedronGeometry(2.3, 0), c: 0xfff6fa, m: Mx(3, -0.6, 0.5) },
  { g: new THREE.IcosahedronGeometry(2.1, 0), c: 0xfbefff, m: Mx(-2.9, -0.8, -0.3) },
  { g: new THREE.IcosahedronGeometry(1.7, 0), c: 0xffffff, m: Mx(1, 1.6, -0.4) }
], 0.03);
const cloudMat = new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 0, emissive: 0x332830 });
const clouds = [];
for (let i = 0; i < 22; i++) {
  const c = new THREE.Mesh(cloudGeo, cloudMat);
  const a = rnd() * TAU, r = rr(60, 170), y = rr(-35, 30);
  c.userData = { a, r, y, sp: rr(0.004, 0.012) };
  c.scale.setScalar(rr(0.9, 2.2)); c.rotation.y = rnd() * TAU;
  scene.add(c); clouds.push(c);
}
const farIslands = [];
for (let i = 0; i < 7; i++) {
  const base = rr(4, 9), s1 = rnd() * 6, s2 = rnd() * 6;
  const Rf = a => base * (1 + 0.15 * Math.sin(3 * a + s1) + 0.1 * Math.sin(5 * a + s2));
  const g = new THREE.Group();
  buildIsland(Rf, base * 2.2, () => GRASS[Math.floor(rnd() * GRASS.length)], 5, 24, g);
  const nt = Math.floor(base / 2);
  for (let k = 0; k < nt; k++) {
    const a = rnd() * TAU, r = rnd() * base * 0.6;
    const t = new THREE.Mesh(rnd() < 0.5 ? pineGeo : roundGeo, vcMat); t.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    t.scale.setScalar(rr(0.8, 1.4)); g.add(t);
  }
  const a = i / 7 * TAU + rr(-0.3, 0.3), r = rr(95, 160);
  g.position.set(Math.cos(a) * r, rr(-25, 20), Math.sin(a) * r);
  g.userData.y = g.position.y; g.userData.ph = rnd() * TAU;
  scene.add(g); farIslands.push(g);
}
// pájaros
const birds = [];
let birdPanic = 0;
const wingG = new THREE.BufferGeometry();
wingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.18, 0, 0, 0.18, 0.7, 0, 0], 3));
wingG.computeVertexNormals();
for (let i = 0; i < 16; i++) {
  const b = new THREE.Group();
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.6, 4), mat(0x3d3a4a)); body.rotation.x = Math.PI / 2; b.add(body);
  const wm = new THREE.MeshBasicMaterial({ color: 0x4a4658, side: THREE.DoubleSide });
  const wl = new THREE.Mesh(wingG, wm), wr = new THREE.Mesh(wingG, wm); wr.scale.x = -1; b.add(wl); b.add(wr);
  b.userData = { wl, wr, a: rnd() * TAU, r: rr(18, 40), y: rr(16, 26), sp: rr(0.12, 0.22) * (rnd() < 0.5 ? 1 : -1), ph: rnd() * TAU };
  scene.add(b); birds.push(b);
}
function scatterBirds() { birdPanic = 1; }

/* ============== CONFETI FINAL ============== */
const confetti = emitter({ n: 500, size: 0.22, life: 4, gravity: 6, active: false, normal: true,
  tex: null, color: 0xffffff,
  origin: () => V(GIFT.x + rr(-0.5, 0.5), 1.6, GIFT.z + rr(-0.5, 0.5)),
  vel: () => V(rr(-3, 3), rr(5, 10), rr(-3, 3)) });
(function colorConfetti() {
  const col = new Float32Array(500 * 3); const c = new THREE.Color();
  for (let i = 0; i < 500; i++) { c.setHSL(Math.random(), 0.85, 0.62); col.set([c.r, c.g, c.b], i * 3); }
  confetti.g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  confetti.pts.material.vertexColors = true; confetti.pts.material.map = null; confetti.pts.material.needsUpdate = true;
})();

/* ============== PILAR DE LUZ (aparece al completar las 4 zonas) ============== */
const PILLAR = { x: 0, z: -2.5 };
const ARK_SPAWN = { x: 0, z: 17, yaw: 0 };
const ARK_RET = { x: 0, z: 21.5 };
let pillarOn = false;
function lightPillar(parent, x, z, color, label) {
  const g = new THREE.Group(); g.position.set(x, 0, z); parent.add(g);
  cyl(1.6, 1.8, 0.25, 12, 0xd8d2c4, g, 0, 0.12, 0); cyl(1.3, 1.3, 0.06, 12, 0xb8f4ff, g, 0, 0.26, 0, { noShadow: true });
  const beamG = new THREE.Group(); g.add(beamG);
  const outer = mesh(new THREE.CylinderGeometry(1.1, 1.1, 140, 20, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }), beamG, 0, 70, 0, { noShadow: true });
  mesh(new THREE.CylinderGeometry(0.4, 0.4, 140, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), beamG, 0, 70, 0, { noShadow: true });
  const ring = mesh(new THREE.TorusGeometry(1.5, 0.06, 6, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }), beamG, 0, 0.4, 0, { noShadow: true });
  ring.rotation.x = Math.PI / 2;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.set(6, 6, 1); glow.position.y = 1.5; beamG.add(glow);
  if (label) { const p = arkPanel(label, 3.2, 0.9); p.position.set(0, 4.2, 0); beamG.add(p); anims.push(t => { p.rotation.y = t * 0.6; p.position.y = 4.2 + Math.sin(t * 1.5) * 0.15; }); }
  const sp = emitter({ n: 50, color, size: 0.35, life: 2.2,
    origin: () => { const a = Math.random() * TAU, r = rr(0.3, 1.3); return V(x + Math.cos(a) * r, rr(0, 1), z + Math.sin(a) * r); }, vel: () => V(0, rr(2, 5), 0) });
  anims.push(t => { outer.material.opacity = 0.26 + Math.sin(t * 3) * 0.08; ring.scale.setScalar(1 + Math.sin(t * 2) * 0.1); });
  return { g, beamG, sp };
}
const mainPillar = lightPillar(scene, PILLAR.x, PILLAR.z, 0x5ff0ff, ['EL COMIENZO', 'Entra en la luz']);
mainPillar.beamG.visible = false; mainPillar.sp.active = false;
anims.push(() => {
  if (!pillarOn && zonesVisited.size >= 4) {
    pillarOn = true; mainPillar.beamG.visible = true; mainPillar.sp.active = true;
    setTimeout(() => { if (curWorld === 'main') say('✨ Algo se encendió', 'Una luz apareció en el centro de la isla. Entra en ella.', 8); }, 4500);
  }
});
// donde estaba el regalo: flores y un cartel
(function oldGiftSpot() {
  const cols = [0xff9fbf, 0xffe066, 0xc9a6ff, 0xffffff, 0xffb26b];
  for (let i = 0; i < 26; i++) { const a = rnd() * TAU, r = rr(0.2, 2.2); mesh(new THREE.IcosahedronGeometry(0.11, 0), cols[i % cols.length], scene, GIFT.x + Math.cos(a) * r, 0.3, GIFT.z + Math.sin(a) * r, { noShadow: true }); cyl(0.015, 0.015, 0.3, 3, 0x4f9a45, scene, GIFT.x + Math.cos(a) * r, 0.15, GIFT.z + Math.sin(a) * r, { noShadow: true }); }
  woodSign(['El regalo se mudó...', 'sigue la luz'], 1.7, 0.6, scene, GIFT.x - 1.2, GIFT.z - 0.6, faceTo(GIFT, PLAZA), 0.7);
  solid(GIFT.x - 1.2, GIFT.z - 0.6, 0.35);
})();

/* ============== ISLA "EL COMIENZO" (ARK) ============== */
const AR = a => 31 + 2.4 * Math.sin(3 * a + 2) + 1.6 * Math.sin(4 * a + 0.5) + 1.0 * Math.sin(7 * a + 1);
const arkInside = (x, z, inset) => Math.hypot(x, z) < AR(Math.atan2(z, x)) - (inset || 0);
const mainObjs = scene.children.slice();
const sharedObjs = new Set([sky, hemi, sun, sun.target, ...clouds, ...farIslands, ...birds, confetti.pts]);
scene.children.forEach(o => { if (o.userData && o.userData.shared) sharedObjs.add(o); });
buildWorld = 'ark';
(function arkIsland() {
  const JG = [0x5fae58, 0x56a350, 0x69b862, 0x4f9a4a, 0x74c06a];
  const DIRT = [0xc9a577, 0xbd9a6c];
  buildIsland(AR, 26, (x, z) => {
    if (Math.hypot(x + 12, z + 9) < 7 || Math.hypot(x, z) < 5.5) return DIRT[Math.floor(rnd() * 2)];
    if (Math.abs(x) < 1.6 && z > 4 && z < 19) return DIRT[Math.floor(rnd() * 2)];
    const n = Math.sin(x * 0.23) * Math.cos(z * 0.19);
    return JG[Math.floor((n + 1) / 2 * JG.length + rnd()) % JG.length];
  }, 16, 84);
  const keep = [[0, 0, 7], [-12, -9, 8], [0, 17, 3.5], [0, 21.5, 3], [4.6, 11.2, 2.2], [8, -6, 4], [-14, 8, 4], [6, 3, 2.6], [-18, -18, 5], [16, -14, 3.5], [-9, 15, 3], [-19, 4, 2.5], [17, 8, 3], [15, 5, 5]];
  const free = (x, z, pad) => {
    if (!arkInside(x, z, 1.8)) return false;
    if (Math.abs(x) < 2.6 && z > 3 && z < 22) return false;
    for (const k of keep) if (Math.hypot(x - k[0], z - k[1]) < k[2] + pad) return false;
    return true;
  };
  const scatterA = (n, pad) => { const out = []; let t = 0; while (out.length < n && t < n * 50) { t++; const a = rnd() * TAU, r = Math.sqrt(rnd()) * 33, x = Math.cos(a) * r, z = Math.sin(a) * r; if (!free(x, z, pad) || out.some(o => Math.hypot(o.x - x, o.z - z) < pad * 2)) continue; out.push({ x, z }); } return out; };
  // vegetación de selva
  const palmGeo = merge([
    ...[0, 1, 2, 3, 4].map(i => ({ g: new THREE.CylinderGeometry(0.15 - i * 0.012, 0.18 - i * 0.012, 0.9, 6), c: i % 2 ? 0x9a7650 : 0x8a6844, m: Mx(i * 0.08, 0.45 + i * 0.85, 0, 0, 0, -0.08) })),
    ...[0, 1, 2, 3, 4, 5, 6].map(i => ({ g: new THREE.ConeGeometry(0.32, 2.4, 4), c: i % 2 ? 0x4fa64a : 0x5bb555, m: Mx(0.4 + Math.sin(i / 7 * TAU) * 0.95, 4.2, Math.cos(i / 7 * TAU) * 0.95, Math.cos(i / 7 * TAU) * 1.9, 0, -Math.sin(i / 7 * TAU) * 1.9) }))
  ]);
  const fernGeo = merge([0, 1, 2, 3, 4, 5].map(i => ({ g: new THREE.ConeGeometry(0.16, 1.3, 3), c: i % 2 ? 0x3f8f48 : 0x4a9e52, m: Mx(Math.sin(i / 6 * TAU) * 0.35, 0.35, Math.cos(i / 6 * TAU) * 0.35, Math.cos(i / 6 * TAU) * 1.1, 0, -Math.sin(i / 6 * TAU) * 1.1, [1, 1, 0.35]) })), 0);
  const leafGeo = merge([0, 1, 2, 3].map(i => ({ g: new THREE.SphereGeometry(0.5, 6, 4), c: i % 2 ? 0x2f8a52 : 0x3a9a5c, m: Mx(Math.sin(i * 1.6) * 0.5, 0.5, Math.cos(i * 1.6) * 0.5, Math.cos(i * 1.6) * 0.9, i * 1.6, -Math.sin(i * 1.6) * 0.9, [0.45, 0.12, 1.3]) })), 0);
  const bigTreeGeo = merge([
    { g: new THREE.CylinderGeometry(0.35, 0.55, 5, 6), c: 0x6b4a2e, m: Mx(0, 2.5, 0) },
    { g: new THREE.IcosahedronGeometry(2.2, 0), c: 0x3f9a50, m: Mx(0, 5.6, 0) },
    { g: new THREE.IcosahedronGeometry(1.6, 0), c: 0x4aa85a, m: Mx(1.4, 5.0, 0.6) },
    { g: new THREE.IcosahedronGeometry(1.5, 0), c: 0x36904a, m: Mx(-1.3, 5.2, -0.5) }
  ]);
  const inst = (geo, matl, list, s0, s1, collR, shadow) => {
    const im = new THREE.InstancedMesh(geo, matl, list.length), c = new THREE.Color();
    list.forEach((p, i) => { const s = rr(s0, s1); im.setMatrixAt(i, Mx(p.x, 0, p.z, 0, rnd() * TAU, 0, s)); c.setHSL(0.3, 0.2, 0.85 + rnd() * 0.15); im.setColorAt(i, c); if (collR) solid(p.x, p.z, collR * s); });
    im.castShadow = shadow !== false; im.receiveShadow = true; scene.add(im); return im;
  };
  inst(bigTreeGeo, swayMat, scatterA(34, 2.2), 0.8, 1.25, 0.6);
  inst(palmGeo, swayMat, scatterA(30, 1.4), 0.8, 1.2, 0.3);
  inst(roundGeo, swayMat, scatterA(30, 1.4), 0.9, 1.3, 0.4);
  inst(fernGeo, swayMat, scatterA(160, 0.5), 0.7, 1.5, 0, false);
  inst(leafGeo, swayMat, scatterA(90, 0.6), 0.7, 1.4, 0, false);
  inst(rockGeo, vcMat, scatterA(40, 0.8), 0.6, 2.0, 0.5);
  const tufts = []; for (let i = 0; i < 900; i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * 31, x = Math.cos(a) * r, z = Math.sin(a) * r; if (arkInside(x, z, 0.8) && Math.hypot(x, z) > 5) tufts.push({ x, z }); }
  inst(tuftGeo, swayMat, tufts, 0.9, 1.8, 0, false);
  // niebla baja
  emitter({ n: 40, color: 0xffffff, size: 4, life: 8, normal: true, opacity: 0.12,
    origin: () => { const a = Math.random() * TAU, r = rr(6, 28); return V(Math.cos(a) * r, rr(0.3, 1.2), Math.sin(a) * r); }, vel: () => V(rr(-0.3, 0.3), 0.02, rr(-0.3, 0.3)) });

  // ---- Cartel de entrada y pilar de regreso ----
  const sign = arkPanel(['EL COMIENZO', 'Tribu NAMELESS'], 3.4, 1.1); sign.position.set(4.6, 2.6, 11.2); sign.rotation.y = -0.45; scene.add(sign);
  [-1, 1].forEach(s => { cyl(0.08, 0.1, 2.2, 6, 0x6b4a2e, scene, 4.6 + s * 1.3 * Math.cos(0.45), 1.1, 11.2 - s * 1.3 * Math.sin(0.45)); });
  solid(4.6, 11.2, 0.8);
  anims.push(t => { sign.position.y = 2.6 + Math.sin(t * 1.3) * 0.05; });
  lightPillar(scene, ARK_RET.x, ARK_RET.z, 0x5ff0ff, ['VOLVER', 'al lobby']);
  for (let i = 0; i < 9; i++) disc(rr(-0.6, 0.6), 5 + i * 1.6, rr(0.7, 1.0), DIRT, 0.11, 7);

  // ---- La fiesta: regalo, cartel y la tribu ----
  GIFT.x = 0; GIFT.z = 0;
  buildGift();
  const banner = arkPanel(['FELIZ CUMPLE FRAN1212', 'Tribu NAMELESS'], 6.2, 1.3, { title: '#ffe36b' }); banner.position.set(0, 4.6, -5.4); scene.add(banner);
  [-1, 1].forEach(s => { cyl(0.12, 0.15, 5.4, 6, 0x6b4a2e, scene, s * 3.4, 2.7, -5.4); solid(s * 3.4, -5.4, 0.3); mesh(new THREE.ConeGeometry(0.18, 0.4, 5), 0xffd166, scene, s * 3.4, 5.55, -5.4); });
  const pcol = [0xff6b8b, 0xffd166, 0x7ee0ff, 0xb57bff, 0x7dff9a];
  for (let i = 0; i < 14; i++) { const x = -3.2 + i * 0.49, y = 3.75 - Math.sin(i / 13 * Math.PI) * 0.4; const f = mesh(new THREE.ConeGeometry(0.16, 0.34, 3), pcol[i % 5], scene, x, y, -5.3, { noShadow: true }); f.rotation.x = Math.PI; }
  const TR = 3.5;
  const members = [
    { n: 'fran1212', a: Math.PI, hat: true, act: 'torch' }, { n: '4XM', a: 2.55, crown: true, act: 'jump' },
    { n: 'Ghost', a: -2.55, act: 'jump' }, { n: 'Rex', a: 1.95, act: 'drum' }, { n: 'blood', a: 1.35, act: 'jump' },
    { n: 'quaso', a: -2.05, act: 'clash' }, { n: 'Nacho', a: -1.5, act: 'clash' }
  ];
  members.forEach((m, i) => {
    const t = makeTribe({ crown: m.crown, partyHat: m.hat });
    const x = Math.sin(m.a) * TR, z = Math.cos(m.a) * TR;
    t.position.set(x, 0, z); t.rotation.y = Math.atan2(-x, -z); scene.add(t); solid(x, z, 0.45);
    const tag = nameTag(m.n, '[NAMELESS]', 1, '#7fe8ff'); tag.position.set(0, m.hat || m.crown ? 2.75 : 2.45, 0); t.add(tag);
    m.t = t; m.p = t.userData.parts; m.ph = i * 0.7;
  });
  const fran = members[0], torch = new THREE.Group(); fran.p.arms[1].userData.hand.add(torch); torch.rotation.x = Math.PI / 2;
  cyl(0.035, 0.035, 0.7, 5, 0x6b4a2e, torch, 0, 0.2, 0);
  const flame = mesh(new THREE.ConeGeometry(0.09, 0.28, 6), mat(0xffb03a, { emissive: 0xff6a00 }), torch, 0, 0.62, 0, { noShadow: true });
  const tW = V(0, 0, 0);
  emitter({ n: 20, color: 0xffa040, size: 0.3, life: 0.6, origin: () => { flame.getWorldPosition(tW); return tW.clone().add(V(rr(-0.05, 0.05), 0.1, rr(-0.05, 0.05))); }, vel: () => V(rr(-0.2, 0.2), rr(0.8, 1.4), rr(-0.2, 0.2)) });
  const clash = members.filter(m => m.act === 'clash');
  const a0 = clash[0].t.position, a1 = clash[1].t.position;
  clash[0].t.rotation.y = Math.atan2(a1.x - a0.x, a1.z - a0.z); clash[1].t.rotation.y = Math.atan2(a0.x - a1.x, a0.z - a1.z);
  clash.forEach(m => { const sw = ironSword(); sw.rotation.x = Math.PI / 2; m.p.arms[1].userData.hand.add(sw); });
  const drummer = members.find(m => m.act === 'drum');
  const drum = new THREE.Group(); drum.position.set(0, 0, 0.6); drummer.t.add(drum);
  cyl(0.38, 0.4, 0.7, 10, 0x7a5233, drum, 0, 0.35, 0); cyl(0.39, 0.39, 0.04, 10, 0xe8d6b0, drum, 0, 0.72, 0);
  anims.push(t => {
    members.forEach(m => {
      const p = m.p;
      if (m.act === 'jump') {
        const k = Math.abs(Math.sin(t * 3.2 + m.ph)); m.t.position.y = k * 0.35;
        p.arms.forEach((a, i) => { a.rotation.x = -2.7 + Math.sin(t * 6.4 + m.ph + i) * 0.25; a.rotation.z = (i ? -1 : 1) * 0.25; });
        p.legs.forEach(l => l.rotation.x = -k * 0.25);
      } else if (m.act === 'torch') {
        m.t.position.y = Math.abs(Math.sin(t * 2.2)) * 0.15;
        p.arms[1].rotation.x = -2.5 + Math.sin(t * 2.2) * 0.2; p.arms[0].rotation.x = -0.3 + Math.sin(t * 4) * 0.3;
        p.head.rotation.y = Math.sin(t * 0.8) * 0.3;
      } else if (m.act === 'drum') {
        p.arms.forEach((a, i) => { a.rotation.x = -1.0 + Math.max(0, Math.sin(t * 9 + i * Math.PI)) * -0.6; });
        p.head.rotation.x = Math.sin(t * 9) * 0.08;
      } else if (m.act === 'clash') {
        const k = Math.sin(t * 2.6 + (m === clash[0] ? 0 : Math.PI));
        p.arms[1].rotation.x = -2.3 + k * 0.5; p.arms[1].rotation.z = -0.2; p.torso.rotation.x = 0.05 + k * 0.05;
      }
    });
    flame.scale.set(1, 1 + Math.sin(t * 14) * 0.2, 1);
    banner.position.y = 4.6 + Math.sin(t * 1.2) * 0.04;
  });
  const sparks = emitter({ n: 16, color: 0xfff0a0, size: 0.2, life: 0.35, gravity: 4,
    origin: () => V((a0.x + a1.x) / 2, 2.6, (a0.z + a1.z) / 2), vel: () => V(rr(-2, 2), rr(0.5, 2.5), rr(-2, 2)) });
  anims.push(t => { sparks.active = Math.sin(t * 2.6) > 0.92; });
  addInteract(-2.8, -2.6, 3.2, 'Saludar a la tribu', () => say('Tribu NAMELESS', pick(CONFIG.ark.tribu)), null);

  // ---- Meli en la jaula ----
  const MC = { x: 6.6, z: 2.6 };
  const cage = new THREE.Group(); cage.position.set(MC.x, 0, MC.z); scene.add(cage);
  box(1.9, 0.18, 1.9, 0x5a5f68, cage, 0, 0.09, 0); box(1.9, 0.16, 1.9, 0x5a5f68, cage, 0, 2.6, 0);
  for (let i = 0; i < 16; i++) { const s = i % 4, k = Math.floor(i / 4), off = -0.85 + s * 0.57, sx = [[off, -0.9], [0.9, off], [-off, 0.9], [-0.9, -off]][k]; cyl(0.035, 0.035, 2.5, 5, 0x7a808a, cage, sx[0], 1.35, sx[1]); }
  const meli = makeTribe(); meli.rotation.y = -1.9; cage.add(meli); solid(MC.x, MC.z, 1.25);
  const mp = meli.userData.parts;
  const mt = nameTag('Meli', '[NAMELESS]', 0.25, '#7fe8ff'); mt.position.set(0, 3.15, 0); cage.add(mt);
  const mb = chatBubble('¿Me sacan? ...¿hola?', 2.2); mb.position.set(0, 3.75, 0); cage.add(mb);
  anims.push(t => { mp.arms.forEach((a, i) => { a.rotation.x = -1.4 + Math.sin(t * 5 + i * 2) * 0.25; }); mp.head.rotation.y = Math.sin(t * 0.9) * 0.6; mb.position.y = 3.75 + Math.sin(t * 1.8) * 0.06; meli.position.x = Math.sin(t * 0.7) * 0.15; });
  addInteract(MC.x, MC.z, 3.0, 'Hablar con Meli', () => say('Meli (enjaulado)', pick(CONFIG.ark.meli)), null);

  // ---- Base de la tribu ----
  const BX = -12, BZ = -9;
  function hut(x, z, r, ry) {
    const h = new THREE.Group(); h.position.set(x, 0, z); h.rotation.y = ry; scene.add(h);
    for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; if (Math.abs(a - Math.PI / 2) < 0.3) continue; cyl(0.15, 0.15, 2.0, 5, i % 2 ? 0x8a6844 : 0x7a5a3a, h, Math.cos(a) * r, 1.0, Math.sin(a) * r); }
    const roof = mesh(new THREE.ConeGeometry(r + 0.7, 2.0, 10), 0xd9b860, h, 0, 3.0, 0); roof.rotation.y = 0.2;
    mesh(new THREE.ConeGeometry(r + 0.4, 1.6, 10), 0xc8a54e, h, 0, 3.3, 0);
    box(0.9, 1.6, 0.1, 0x2a1c12, h, 0, 0.8, r - 0.02);
    solid(x, z, r + 0.3);
  }
  hut(BX - 3, BZ - 2.5, 1.6, 0.9); hut(BX + 2.5, BZ - 4, 1.4, 0.2);
  for (let i = 0; i < 16; i++) {
    const a = -2.6 + i * 0.12, x = BX + Math.cos(a) * 7.2, z = BZ + Math.sin(a) * 7.2;
    if (!arkInside(x, z, 1)) continue;
    cyl(0.22, 0.22, 2.6, 6, i % 2 ? 0x7a5a3a : 0x8a6844, scene, x, 1.3, z); mesh(new THREE.ConeGeometry(0.22, 0.5, 6), 0x8a6844, scene, x, 2.85, z); solid(x, z, 0.3);
  }
  // fogata
  const FX = BX + 2.5, FZ = BZ + 1.5;
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; ico(0.18, 0x8a8c96, scene, FX + Math.cos(a) * 0.6, 0.12, FZ + Math.sin(a) * 0.6); }
  [0, 1, 2].forEach(i => { const l = cyl(0.08, 0.08, 0.9, 5, 0x6b4a2e, scene, FX, 0.2, FZ); l.rotation.set(Math.PI / 2 - 0.3, i * 1.05, 0); });
  const fireM = mat(0xffb03a, { emissive: 0xff6a00 }); const fls = [0, 1, 2].map(i => mesh(new THREE.ConeGeometry(0.22 - i * 0.05, 0.7 - i * 0.12, 6), fireM, scene, FX + (i - 1) * 0.12, 0.45, FZ, { noShadow: true }));
  emitter({ n: 30, color: 0xffa040, size: 0.35, life: 0.9, origin: () => V(FX + rr(-0.2, 0.2), 0.5, FZ + rr(-0.2, 0.2)), vel: () => V(rr(-0.2, 0.2), rr(1, 1.8), rr(-0.2, 0.2)) });
  anims.push(t => fls.forEach((f, i) => f.scale.set(1, 1 + Math.sin(t * 12 + i * 2) * 0.25, 1)));
  solid(FX, FZ, 0.8);
  box(1.0, 0.12, 2.0, 0x4f9a45, scene, BX - 0.5, 0.12, BZ + 2.8); box(0.9, 0.1, 0.5, 0x6fb35f, scene, BX - 0.5, 0.2, BZ + 2.05);
  box(1.0, 0.7, 0.7, 0x8a5f3c, scene, BX + 4.2, 0.35, BZ - 1.0); box(1.05, 0.1, 0.75, 0x5a3a22, scene, BX + 4.2, 0.72, BZ - 1.0); solid(BX + 4.2, BZ - 1.0, 0.6);
  addInteract(FX, FZ, 3.0, 'Calentarse en la fogata', () => say('Base NAMELESS', pick(CONFIG.ark.base)), null);

  // ---- Dinosaurios ----
  const rex = voxBuild(() => makeTheropod({ c1: 0x8c7b55, c2: 0x6a5c3e, belly: 0xe2d2a8, saddle: true, s: 1.05 }));
  rex.position.set(9, 0, -6.5); rex.rotation.y = -0.9; scene.add(rex); voxelize(rex, 0.09); solid(9, -6.5, 2.0); solid(10.4, -5.4, 1.0);
  const rt = nameTag('T-rex', '[NAMELESS]', 1, '#7fe8ff'); rt.position.set(0, 5.4, 0.6); rt.scale.set(2.4, 0.82, 1); rex.add(rt);
  const raptor = voxBuild(() => makeTheropod({ c1: 0xc0763a, c2: 0x8a4e24, belly: 0xf0d8b0, stripes: 0x6a3a1a, crest: 0x3fa0d8, sickle: true, s: 0.42 }));
  raptor.position.set(-5, 0, 7.5); raptor.rotation.y = 2.4; scene.add(raptor); voxelize(raptor, 0.05); solid(-5, 7.5, 0.9);
  const rpt = nameTag('Raptor', '[NAMELESS]', 1, '#7fe8ff'); rpt.position.set(0, 9, 0); rpt.scale.set(4.5, 1.5, 1); raptor.add(rpt);
  anims.push(t => {
    [[rex, 0], [raptor, 1.3]].forEach(([d, ph]) => {
      const u = d.userData, c = (t + ph * 3) % 7, roar = c > 5.6 && c < 6.6;
      u.neck.rotation.x = roar ? -0.35 : Math.sin(t * 0.9 + ph) * 0.06; u.neck.rotation.y = Math.sin(t * 0.5 + ph) * 0.3;
      u.jaw.rotation.x = roar ? 0.55 : Math.max(0, Math.sin(t * 1.3 + ph)) * 0.08;
      u.tail.forEach((s, i) => s.rotation.y = Math.sin(t * 1.4 + ph - i * 0.5) * 0.12);
      u.b.position.y = Math.sin(t * 1.2 + ph) * 0.04;
    });
  });
  // braquiosaurio caminando
  const brach = voxBuild(makeBrachio); scene.add(brach); voxelize(brach, 0.16);
  const bd = brach.userData;
  anims.push((t, dt) => {
    const a = t * 0.035, r = 23.5; brach.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); brach.rotation.y = -a;
    bd.legs.forEach((l, i) => l.rotation.x = Math.sin(t * 1.5 + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI : 0)) * 0.18);
    bd.neck.forEach((n, i) => n.rotation.y = Math.sin(t * 0.4 - i * 0.2) * 0.05); bd.tail.forEach((s, i) => s.rotation.y = Math.sin(t * 0.8 - i * 0.4) * 0.1);
  });
  // pterodáctilos
  const pts = [0, 1, 2, 3].map(i => { const p = voxBuild(() => makePtero([0xd87a5a, 0xc86a4a, 0xe08a6a, 0xb85a3a][i])); scene.add(p); voxelize(p, 0.07); p.userData.ph = i * 1.6; p.userData.r = 18 + i * 4; p.userData.y = 16 + i * 2.5; return p; });
  anims.push(t => pts.forEach((p, i) => { const u = p.userData, a = t * (0.18 + i * 0.03) + u.ph; p.position.set(Math.cos(a) * u.r, u.y + Math.sin(t + i) * 1.2, Math.sin(a) * u.r); p.rotation.y = -a + Math.PI; p.rotation.z = 0.3; const f = Math.sin(t * 3 + i) * 0.35; u.wings[0].rotation.z = f; u.wings[1].rotation.z = -f; }));
  // dodo que se mete en la fiesta
  const dodo = voxBuild(makeDodo); scene.add(dodo); voxelize(dodo, 0.035); const dd = { x: 2.5, z: 2.5, tx: 2.5, tz: 2.5, wait: 0 };
  const dt2 = nameTag('Dodo', 'el verdadero jefe', 1, '#ffe36b'); dt2.position.set(0, 1.45, 0); dt2.scale.set(1.2, 0.41, 1); dodo.add(dt2);
  anims.push((t, dt) => {
    const dx = dd.tx - dd.x, dz = dd.tz - dd.z, d = Math.hypot(dx, dz);
    if (d < 0.1) { dd.wait -= dt; if (dd.wait <= 0) { const a = Math.random() * TAU, r = rr(2.0, 5.5); dd.tx = Math.cos(a) * r; dd.tz = Math.sin(a) * r; dd.wait = rr(1, 3); } }
    else { const sp = Math.min(d, dt * 1.1); dd.x += dx / d * sp; dd.z += dz / d * sp; dodo.rotation.y = Math.atan2(dx, dz); }
    const walking = d >= 0.1; dodo.position.set(dd.x, walking ? Math.abs(Math.sin(t * 10)) * 0.06 : 0, dd.z);
    dodo.userData.legs.forEach((l, i) => l.rotation.x = walking ? Math.sin(t * 10 + i * Math.PI) * 0.5 : 0);
    dodo.userData.head.rotation.x = walking ? Math.sin(t * 10) * 0.15 : Math.sin(t * 2) * 0.2;
  });
  addInteract(0, 3.6, 2.6, 'Mirar al dodo', () => say('Dodo', pick(CONFIG.ark.dodo)), null);
  // dragón de hielo
  const iw = voxBuild(makeIceWolf); iw.scale.setScalar(1.4); iw.position.set(-14, 0, 8); iw.rotation.y = 2.3; scene.add(iw); voxelize(iw, 0.06); solid(-14, 8, 1.6);
  const iwt = nameTag('Dragón de hielo', '[NAMELESS]', 1, '#7fe8ff'); iwt.position.set(0, 3.3, 0); iw.add(iwt);
  emitter({ n: 30, color: 0xe6faff, size: 0.2, life: 1.8, origin: () => V(-14 + rr(-1.2, 1.2), rr(0.3, 2.4), 8 + rr(-1.2, 1.2)), vel: () => V(rr(-0.1, 0.1), rr(0.2, 0.5), rr(-0.1, 0.1)) });
  // wyvern eléctrico flotando
  const wy = voxBuild(makeStormWyvern); wy.scale.setScalar(1.35); scene.add(wy); voxelize(wy, 0.065); const WP = { x: 15, z: 5 };
  const wyt = nameTag('Wyvern eléctrico', '[NAMELESS]', 1, '#7fe8ff'); wyt.position.set(0, 2.0, 0); wy.add(wyt);
  const wyW = V(0, 0, 0);
  emitter({ n: 30, color: 0xfff27a, size: 0.25, life: 0.3, origin: () => { wy.getWorldPosition(wyW); return wyW.clone().add(V(rr(-1.5, 1.5), rr(-0.6, 0.8), rr(-1.5, 1.5))); }, vel: () => V(rr(-3, 3), rr(-3, 3), rr(-3, 3)) });
  // planeadora y pantera sombría
  const gl = voxBuild(() => makeGlider()); gl.scale.setScalar(1.2); gl.position.set(-9, 0, 15); gl.rotation.y = 2.6; scene.add(gl); voxelize(gl, 0.055); solid(-9, 15, 1.4);
  const glt = nameTag('Planeadora', '[NAMELESS]', 1, '#7fe8ff'); glt.position.set(0, 2.6, 0); gl.add(glt);
  const sc = voxBuild(makeShadowCat); sc.scale.setScalar(1.3); sc.position.set(16, 0, -14); sc.rotation.y = -0.8; scene.add(sc); voxelize(sc, 0.05); solid(16, -14, 1.4);
  const sct = nameTag('Pantera sombría', '[NAMELESS]', 1, '#7fe8ff'); sct.position.set(0, 3.0, 0); sc.add(sct);
  emitter({ n: 16, color: 0x6ff0ff, size: 0.22, life: 1.4, origin: () => V(16 + rr(-0.8, 0.8), rr(1.2, 2.4), -14 + rr(-0.8, 0.8)), vel: () => V(0, rr(0.2, 0.5), 0) });
  anims.push(t => {
    const iu = iw.userData; iu.head.rotation.y = Math.sin(t * 0.6) * 0.4; iu.wings.forEach((w, i) => w.rotation.z = (i ? -1 : 1) * (0.15 + Math.sin(t * 1.5) * 0.12)); iu.tail.forEach((s, i) => s.rotation.y = Math.sin(t * 1.6 - i * 0.5) * 0.15); iu.b.position.y = Math.sin(t * 1.3) * 0.03;
    const wu = wy.userData; wy.position.set(WP.x + Math.sin(t * 0.4) * 1.5, 3.6 + Math.sin(t * 1.6) * 0.5, WP.z + Math.cos(t * 0.3) * 1.2); wy.rotation.y = -2.4 + Math.sin(t * 0.4) * 0.3;
    wu.wings.forEach((w, i) => w.rotation.z = (i ? -1 : 1) * Math.sin(t * 4) * 0.5); wu.tail.forEach((s, i) => s.rotation.y = Math.sin(t * 2 - i * 0.5) * 0.15); wu.head.rotation.x = Math.sin(t * 0.9) * 0.1;
    const gu = gl.userData; gu.b.scale.y = 1 + Math.sin(t * 1.6) * 0.03; gu.head.rotation.y = Math.sin(t * 0.7) * 0.4; const fk = Math.max(0, Math.sin(t * 0.5)) * 0.35; gu.flaps.forEach((f, i) => f.rotation.z = (i ? -1 : 1) * (0.05 + fk)); gu.tail.rotation.y = Math.sin(t * 1.2) * 0.3; if (gu.baby) { gu.baby.userData.b.scale.y = 1 + Math.sin(t * 2.4) * 0.04; gu.baby.userData.head.rotation.x = 0.3 + Math.sin(t * 0.8) * 0.1; }
    const su = sc.userData; su.pulse.emissiveIntensity = 0.7 + Math.sin(t * 2.5) * 0.5; su.head.rotation.y = Math.sin(t * 0.5) * 0.35; su.tail.forEach((s, i) => s.rotation.y = Math.sin(t * 1.3 - i * 0.4) * 0.2); su.b.position.y = Math.sin(t * 1.4) * 0.03;
  });
  addInteract(9, -3.5, 4.2, 'Mirar al T-rex', () => say('T-rex', pick(CONFIG.ark.trex)), null);
  addInteract(-14, 8, 3.6, 'Mirar al dragón de hielo', () => say('Dragón de hielo', pick(CONFIG.ark.dinos)), null);
  addInteract(-9, 15, 3.2, 'Acariciar a la planeadora', () => say('Planeadora', pick(CONFIG.ark.dinos)), null);
  addInteract(16, -14, 3.4, 'Mirar a la pantera sombría', () => say('Pantera sombría', pick(CONFIG.ark.dinos)), null);

  // ---- Cajas de suministros ----
  [[-19, 4, 0x5f9bff], [17, 8.5, 0xc77bff], [-3, -16, 0xffd166]].forEach(([x, z, c]) => {
    if (!arkInside(x, z, 1.5)) return;
    const cr = new THREE.Group(); cr.position.set(x, 0, z); cr.rotation.y = rnd() * TAU; scene.add(cr);
    box(1.1, 0.9, 1.1, 0x5a6470, cr, 0, 0.45, 0); [-1, 1].forEach(s => box(1.14, 0.12, 0.14, c, cr, 0, 0.45, s * 0.3));
    mesh(new THREE.CylinderGeometry(0.6, 0.6, 120, 10, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }), cr, 0, 60, 0, { noShadow: true });
    solid(x, z, 0.8);
  });
  addInteract(-3, -16, 2.6, 'Abrir la caja de suministros', () => say('Caja de suministros', pick(CONFIG.ark.caja)), null);

  // ---- Cascada en un acantilado ----
  const WX = -18, WZ = -18;
  [[0, 2.2, 0, 3.2], [2.2, 1.6, 0.8, 2.4], [-2.3, 1.8, 0.6, 2.6], [0.8, 4.6, -0.6, 2.2], [-1.2, 4.2, -0.3, 2.0]].forEach(r => { const m = ico(r[3], r[0] % 2 ? 0x7a8a78 : 0x8a9a86, scene, WX + r[0], r[1], WZ + r[2]); m.scale.y = 1.1; });
  sphM(1.2, 0x5fa652, scene, WX, 6.3, WZ - 0.4, 1.8, 0.35, 1.4);
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 5.6), new THREE.MeshPhongMaterial({ map: fallTex, transparent: true, opacity: 0.85, shininess: 60, side: THREE.DoubleSide }));
  const wdir = Math.atan2(-WX, -WZ); fall.position.set(WX + Math.sin(wdir) * 2.5, 3.2, WZ + Math.cos(wdir) * 2.5); fall.rotation.y = wdir; scene.add(fall);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(2.4, 20), new THREE.MeshPhongMaterial({ map: waterTex, color: 0x9fe6ff, transparent: true, opacity: 0.9, shininess: 80 }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(WX + Math.sin(wdir) * 4.2, 0.12, WZ + Math.cos(wdir) * 4.2); scene.add(pool);
  const pp = pool.position;
  emitter({ n: 30, color: 0xffffff, size: 0.6, life: 1.2, normal: true, opacity: 0.5, origin: () => V(pp.x + rr(-0.7, 0.7), 0.3, pp.z + rr(-0.7, 0.7)), vel: () => V(rr(-0.4, 0.4), rr(0.4, 1.1), rr(-0.4, 0.4)) });
  solid(WX, WZ, 3.8); solid(pp.x, pp.z, 2.2);

  // ---- Tres torres de cristal (roja, verde y azul) ----
  function crystalTower(x, y, z, c, em, beamC) {
    const tw = new THREE.Group(); tw.position.set(x, y, z); tw.rotation.y = Math.atan2(-x, -z); scene.add(tw);
    const ROCK = smat(0x8a8494, { shin: 6 }), ROCK2 = smat(0x6e6878), MOSS = smat(0x6fae62, { shin: 4 });
    const CRY = smat(c, { shin: 140, spec: 0xffffff, em, op: 0.9 }), CORE = smat(beamC, { em: beamC, shin: 60 });
    const METAL = smat(0xb8bcc6, { shin: 120, spec: 0xffffff }), DARK = smat(0x3a3d48, { shin: 60, spec: 0x777777 });
    const prof = new THREE.CubicBezierCurve(new THREE.Vector2(0.2, -11), new THREE.Vector2(2.5, -8), new THREE.Vector2(6.5, -2.2), new THREE.Vector2(6.2, 0)).getPoints(22);
    prof.push(new THREE.Vector2(5.6, 0.5), new THREE.Vector2(0, 0.6));
    sm(new THREE.LatheGeometry(prof, 24), ROCK, tw, 0, 0, 0, true);
    [-1.4, -4.0].forEach((yy, i) => { const r = sm(new THREE.TorusGeometry(6.0 - i * 2.2, 0.3, 8, 36), ROCK2, tw, 0, yy, 0); r.rotation.x = Math.PI / 2; r.scale.z = 0.7; });
    sm(new THREE.CylinderGeometry(5.7, 5.7, 0.22, 28), MOSS, tw, 0, 0.62, 0);
    [[3.6, 0.6, 1.0], [2.7, 0.6, 1.6]].forEach(([r, h, yy]) => sm(new THREE.CylinderGeometry(r, r * 1.05, h, 8), smat(0xd8d2c4, { shin: 20 }), tw, 0, yy, 0, true));
    // casco metálico alargado alrededor del cristal (perfil de Bézier)
    const hull = new THREE.CubicBezierCurve(new THREE.Vector2(2.0, 0), new THREE.Vector2(2.6, 10), new THREE.Vector2(1.9, 26), new THREE.Vector2(0.9, 38)).getPoints(40);
    [0, 1, 2, 3].forEach(k => {
      const g = new THREE.LatheGeometry(hull, 6, k * Math.PI / 2 + 0.25, Math.PI / 2 - 0.5);
      const m = new THREE.Mesh(g, smat(0x9aa0ad, { shin: 100, spec: 0xcccccc, side: THREE.DoubleSide })); m.position.y = 1.9; m.castShadow = true; tw.add(m);
    });
    const spire = sm(new THREE.LatheGeometry(new THREE.CubicBezierCurve(new THREE.Vector2(1.5, 0), new THREE.Vector2(2.0, 12), new THREE.Vector2(1.2, 30), new THREE.Vector2(0.02, 46)).getPoints(48), 8), CRY, tw, 0, 1.9, 0, true);
    const core = sm(new THREE.CylinderGeometry(0.35, 0.6, 40, 10), CORE, tw, 0, 21, 0);
    const bands = [5, 11, 17, 23, 29, 35].map((yy, i) => { const r = [2.75, 2.7, 2.5, 2.25, 1.95, 1.55][i]; const bd = sm(new THREE.TorusGeometry(r, 0.12, 8, 40), METAL, tw, 0, 1.9 + yy, 0); bd.rotation.x = Math.PI / 2; return bd; });
    [8, 20, 32].forEach(yy => { for (let k = 0; k < 4; k++) { const a = k / 4 * TAU; const p = sm(new THREE.BoxGeometry(0.5, 2.2, 0.12), DARK, tw, Math.cos(a) * 2.45, 1.9 + yy, Math.sin(a) * 2.45); p.rotation.y = -a + Math.PI / 2; } });
    const tip = sm(new THREE.OctahedronGeometry(0.9), CORE, tw, 0, 50, 0); tip.scale.y = 2.4;
    const ring = new THREE.Group(); ring.position.y = 16; tw.add(ring);
    sm(new THREE.TorusGeometry(5.2, 0.14, 10, 72), METAL, ring, 0, 0, 0);
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; blob(0.3, CORE, ring, Math.cos(a) * 5.2, Math.sin(a) * 5.2, 0); }
    const shards = [];
    for (let i = 0; i < 6; i++) { const cc = sm(new THREE.OctahedronGeometry(rr(0.35, 0.6)), CRY, tw, 0, 0, 0); cc.scale.y = 2.4; shards.push({ c: cc, a: rnd() * TAU, r: rr(3.4, 4.8), y: rr(4, 30), sp: rr(0.2, 0.45) }); }
    mesh(new THREE.CylinderGeometry(1.2, 1.2, 140, 16, 1, true), new THREE.MeshBasicMaterial({ color: beamC, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }), tw, 0, 120, 0, { noShadow: true });
    mesh(new THREE.CylinderGeometry(0.35, 0.35, 140, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), tw, 0, 120, 0, { noShadow: true });
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: beamC, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })); glow.scale.set(16, 16, 1); glow.position.y = 22; tw.add(glow);
    const ph = rnd() * TAU;
    anims.push((t, dt) => {
      tw.position.y = y + Math.sin(t * 0.35 + ph) * 0.9; core.rotation.y = t * 0.4;
      bands.forEach((b, i) => b.scale.setScalar(1 + Math.sin(t * 2 - i * 0.6 + ph) * 0.03));
      ring.rotation.set(Math.PI / 2 + Math.sin(t * 0.3 + ph) * 0.3, 0, t * 0.25);
      shards.forEach(s => { s.a += dt * s.sp; s.c.position.set(Math.cos(s.a) * s.r, s.y + Math.sin(t + s.r) * 0.5, Math.sin(s.a) * s.r); s.c.rotation.y = s.a * 2; });
      glow.material.opacity = 0.38 + Math.sin(t * 1.5 + ph) * 0.1;
    });
    return tw;
  }
  crystalTower(-58, 6, -42, 0xff8a96, 0x8a1020, 0xff4a5a);
  crystalTower(0, 9, -70, 0x9affb8, 0x157a3a, 0x4aff8a);
  crystalTower(58, 6, -42, 0x9ac8ff, 0x16408a, 0x4aa8ff);
  addInteract(0, -27, 5, 'Mirar las torres', () => say('Las tres torres', pick(CONFIG.ark.titanes)), null);
})();
buildWorld = 'main';
const arkObjs = scene.children.filter(o => !mainObjs.includes(o) && !sharedObjs.has(o));
const mainOnly = mainObjs.filter(o => !sharedObjs.has(o));
function setWorld(w) {
  curWorld = w;
  mainOnly.forEach(o => o.visible = w === 'main');
  arkObjs.forEach(o => o.visible = w === 'ark');
  if (w === 'ark') { player.x = ARK_SPAWN.x; player.z = ARK_SPAWN.z; yaw = ARK_SPAWN.yaw; pitch = -0.05; }
  else { player.x = PILLAR.x; player.z = PILLAR.z + 3.6; yaw = 0; pitch = -0.05; }
}
arkObjs.forEach(o => o.visible = false);
/* Viaje entre islas */
const travel = { on: false, t: 0, to: null, swapped: false };
function startTravel(to) {
  if (travel.on || finale.on) return;
  travel.on = true; travel.t = 0; travel.to = to; travel.swapped = false;
  $('ttext').textContent = to === 'ark' ? 'VIAJANDO AL COMIENZO...' : 'VOLVIENDO AL LOBBY...';
  $('travel').classList.add('show'); sfx('gong');
}
anims.push((t, dt) => {
  if (travel.on) {
    travel.t += dt;
    if (travel.t > 0.8 && !travel.swapped) { setWorld(travel.to); travel.swapped = true; }
    if (travel.t > 3.8) $('travel').classList.remove('show');
    if (travel.t > 4.6) travel.on = false;
    return;
  }
  if (state !== 'play' || finale.on) return;
  if (curWorld === 'main' && pillarOn && Math.hypot(player.x - PILLAR.x, player.z - PILLAR.z) < 1.3) startTravel('ark');
  if (curWorld === 'ark' && Math.hypot(player.x - ARK_RET.x, player.z - ARK_RET.z) < 1.3) startTravel('main');
});

/* ============== UI ============== */
const $ = id => document.getElementById(id);
let cardTimer = 0;
function say(title, text, secs) {
  $('ct').textContent = title; $('cp').textContent = text; $('card').classList.add('show');
  clearTimeout(cardTimer); cardTimer = setTimeout(() => $('card').classList.remove('show'), (secs || 7) * 1000);
}
function updateHud() {
  $('zc').textContent = zonesVisited.size; $('cc').textContent = chestsOpen.size;
  if (zonesVisited.size === 4) { $('hudz').classList.add('done'); $('pz').classList.add('done'); }
  $('pz').textContent = '⭐ Zonas ' + zonesVisited.size + '/4'; $('pc').textContent = '🪙 Cofres ' + chestsOpen.size + '/5';
}
$('t2').textContent = CONFIG.nombre.toUpperCase();

/* ============== Sonido (opcional: archivos en /sonidos) ============== */
const audio = {};
let muted = false, audioStarted = false;
function loadAudio(name, loop, vol) {
  const a = new Audio('sonidos/' + name + '.mp3'); a.loop = loop; a.volume = vol; a.preload = 'auto';
  a.addEventListener('error', () => { a.dead = true; });
  audio[name] = a;
}
loadAudio('musica', true, SETTINGS.volumenMusica);
loadAudio('ambiente', true, SETTINGS.volumenAmbiente);
loadAudio('rio', true, 0);
loadAudio('lluvia', true, 0);
['gong', 'regalo', 'cofre', 'golpe', 'carta', 'pesca'].forEach(n => loadAudio(n, false, 0.7));
function startAudio() {
  if (audioStarted) return; audioStarted = true;
  ['musica', 'ambiente', 'rio', 'lluvia'].forEach(n => { const a = audio[n]; if (!a.dead) a.play().catch(() => {}); });
}
function sfx(n) { const a = audio[n]; if (!a || a.dead || muted) return; try { a.currentTime = 0; a.play().catch(() => {}); } catch (e) {} }
function setMuted(m) { muted = m; Object.values(audio).forEach(a => a.muted = m); $('mute').textContent = m ? '🔇 Sonido: no' : '🔊 Sonido: sí'; }

/* ============== Regalo y final ============== */
const finale = { on: false, t: 0, from: new THREE.Vector3(), fromQ: new THREE.Quaternion() };
function openGift() {
  if (zonesVisited.size < 4) { say('🔒 Todavía no', 'Te faltan ' + (4 - zonesVisited.size) + ' zonas. Busca los rombos dorados en el lobby.', 5); return; }
  if (finale.on) return;
  finale.on = true; finale.t = 0;
  finale.from.copy(camera.position); finale.fromQ.copy(camera.quaternion);
  confetti.active = true; for (let i = 0; i < confetti.life.length; i++) confetti.life[i] = -Math.random() * 0.6; sfx('regalo');
  $('tip').style.display = 'none'; $('card').classList.remove('show');
  if (audio.musica && !audio.musica.dead) audio.musica.volume = Math.min(1, SETTINGS.volumenMusica * 1.6);
}
function endFinale() {
  finale.on = false; $('final').classList.remove('show'); confetti.active = false;
}
$('fttl').textContent = '¡Feliz cumpleaños, ' + CONFIG.nombre + '!';
$('fage').textContent = CONFIG.edad + ' años';
$('fmsg').textContent = CONFIG.mensajeFinal;

/* ============== Controles y pantallas ============== */
const keys = {};
let locked = false, yaw = SPAWN.yaw, pitch = 0;
/* estados: welcome → loading → swoop → play ⇄ paused → bye */
let state = 'welcome', prevState = 'play', hasPlayed = false;
const LOAD_TIME = 5, SWOOP_TIME = 2.6;
const LOAD_TEXTS = ['Cargando planeta...', 'Plantando árboles...', 'Escondiendo cofres...'];
let loadT = 0, swoopT = 0;
const swoop = { from: new THREE.Vector3(), fromQ: new THREE.Quaternion() };
const player = { x: SPAWN.x, z: SPAWN.z };
let nearest = null;
const show = (id, on) => $(id).classList.toggle('off', !on);
function setHud(on) { $('hud').style.display = $('cross').style.display = on ? 'block' : 'none'; if (!on) $('tip').style.display = 'none'; }
function lockMouse() { try { const p = renderer.domElement.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) {} }

function startSwoop() {
  state = 'swoop'; swoopT = 0;
  swoop.from.copy(camera.position); swoop.fromQ.copy(camera.quaternion);
}
$('enter').addEventListener('click', () => {
  startAudio(); lockMouse();
  renderer.domElement.classList.remove('gray');
  show('welcome', false);
  if (!hasPlayed && state === 'welcome') {
    state = 'loading'; loadT = 0; show('loading', true);
  } else startSwoop();
});
$('cont').addEventListener('click', () => { lockMouse(); });
$('exit').addEventListener('click', () => {
  state = 'bye'; show('pause', false); setHud(false);
  $('t1').textContent = 'TE ESPERAMOS,'; $('t2').textContent = CONFIG.nombre.toUpperCase() + '...';
  $('mission').innerHTML = 'el lobby sigue aquí cuando quieras volver';
  $('enter').textContent = 'VOLVER';
  renderer.domElement.classList.add('gray');
  show('welcome', true);
});
$('mute').addEventListener('click', () => setMuted(!muted));

addEventListener('keydown', e => {
  keys[e.code] = true;
  const k = document.querySelector('.key[data-k="' + (e.code === 'ShiftRight' ? 'ShiftLeft' : e.code) + '"]');
  if (k) k.classList.add('pressed');
  if (e.code === 'KeyE' && locked && state === 'play' && !finale.on && nearest) {
    const it = nearest;
    if (it.zone && !zonesVisited.has(it.zone)) {
      zonesVisited.add(it.zone);
      if (markers[it.zone]) markers[it.zone].visible = false;
      it.action(); updateHud();
      if (zonesVisited.size === 4) setTimeout(() => say('✅ ¡Las 4 zonas!', 'Algo está pasando en el centro de la isla...', 5), 4000);
    } else it.action();
  }
  if (e.code === 'KeyR' && finale.on && finale.t > 4) endFinale();
  if (e.code === 'KeyF') $('fps').classList.toggle('show');
  if (e.code === 'KeyM') setMuted(!muted);
});
addEventListener('keyup', e => {
  keys[e.code] = false;
  const k = document.querySelector('.key[data-k="' + (e.code === 'ShiftRight' ? 'ShiftLeft' : e.code) + '"]');
  if (k) k.classList.remove('pressed');
});
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === renderer.domElement;
  if (locked) {
    if (state === 'paused') { state = prevState; show('pause', false); if (state === 'play') setHud(true); }
  } else if (state === 'play' || state === 'loading' || state === 'swoop') {
    prevState = state; state = 'paused'; setHud(false); updateHud(); show('pause', true);
    setTimeout(() => document.querySelectorAll('.key.pressed').forEach(k => k.classList.remove('pressed')), 50);
  }
});
document.addEventListener('mousemove', e => {
  if (state === 'welcome' || state === 'bye') {
    const m = $('mouseIcon'); m.style.transform = 'rotate(' + Math.max(-14, Math.min(14, e.movementX)) + 'deg)';
  }
  if (!locked || state !== 'play' || finale.on) return;
  yaw -= e.movementX * SETTINGS.sensibilidad; pitch -= e.movementY * SETTINGS.sensibilidad;
  pitch = Math.max(-1.45, Math.min(1.45, pitch));
});
const PR = 0.42;
function blocked(x, z) {
  if (curWorld === 'ark') {
    if (!arkInside(x, z, 1.3)) return true;
    for (const c of arkCircles) { const dx = x - c.x, dz = z - c.z, r = c.r + PR; if (dx * dx + dz * dz < r * r) return true; }
    return false;
  }
  if (!(inside(x, z, 1.3) || onDock(x, z))) return true;
  if (Math.abs(x - riverX(z)) < RIVER_W + 0.5 && Math.abs(z - BRIDGE_Z) > 0.85) return true;
  for (const c of circles) { const dx = x - c.x, dz = z - c.z, r = c.r + PR; if (dx * dx + dz * dz < r * r) return true; }
  return false;
}


/* ---- vistas de prueba (tecla P / O) ---- */
const VIEWS = [
  [SPAWN.x, SPAWN.z, SPAWN.yaw, -0.05], [ALB.x + 8, ALB.z + 4, -2.0, -0.1], [LOL.x + 2, LOL.z + 9, 0.1, 0.05],
  [BLX.x + 7, BLX.z - 6, 0.8, -0.05], [riverX(BRIDGE_Z) - 5, BRIDGE_Z + 0.5, -1.45, -0.05], [GEN.x - 8, GEN.z + 1, -1.5, 0.08],
  [GIFT.x + 1, GIFT.z - 5, Math.PI - 0.1, -0.12], [8, 20, -0.7, 0]
];
let viewIdx = -1;
addEventListener('keydown', e => {
  if (e.code === 'KeyP' && !locked && e.shiftKey) {
    viewIdx = (viewIdx + 1) % VIEWS.length; const v = VIEWS[viewIdx];
    state = 'play'; hasPlayed = true; player.x = v[0]; player.z = v[1]; yaw = v[2]; pitch = v[3];
    ['welcome', 'loading', 'pause'].forEach(id => show(id, false));
  }
  if (e.code === 'KeyO' && !locked && e.shiftKey) {
    ['albion', 'league', 'blox', 'genshin'].forEach(z => zonesVisited.add(z)); state = 'play'; hasPlayed = true;
    ['welcome', 'loading', 'pause'].forEach(id => show(id, false)); if (curWorld !== 'ark') setWorld('ark'); camera.position.set(player.x, 1.65, player.z); openGift();
  }
});

/* ============== Bucle principal ============== */
const clock = new THREE.Clock();
const dirV = new THREE.Vector3();
let fpsAcc = 0, fpsN = 0, skyK = 0;
const lookTarget = new THREE.Vector3();
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  timeU.value = t;
  let moving = false, onBridge = false;

  if (locked && state === 'play' && !finale.on && !travel.on) {
    const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    if (f || s) {
      moving = true;
      const sp = (keys.ShiftLeft || keys.ShiftRight ? SETTINGS.velocidadCorrer : SETTINGS.velocidad) * dt;
      let dx = -Math.sin(yaw) * f + Math.cos(yaw) * s, dz = -Math.cos(yaw) * f - Math.sin(yaw) * s;
      const l = Math.hypot(dx, dz); dx = dx / l * sp; dz = dz / l * sp;
      if (!blocked(player.x + dx, player.z)) player.x += dx;
      if (!blocked(player.x, player.z + dz)) player.z += dz;
    }
  }
  onBridge = curWorld === 'main' && Math.abs(player.x - riverX(player.z)) < RIVER_W + 1.3 && Math.abs(player.z - BRIDGE_Z) < 1.2;
  const baseY = 1.65 + (onBridge ? 0.38 : 0) + (curWorld === 'main' && onDock(player.x, player.z) ? 0.1 : 0);

  if (state === 'loading' || (state === 'paused' && prevState === 'loading')) {
    loadT += dt;
    const k = Math.min(1, loadT / LOAD_TIME);
    $('lfill').style.width = (k * 100) + '%';
    $('ltext').textContent = LOAD_TEXTS[Math.min(LOAD_TEXTS.length - 1, Math.floor(k * LOAD_TEXTS.length))];
    if (k >= 1 && state === 'loading') { show('loading', false); startSwoop(); }
    else if (k >= 1) { show('loading', false); prevState = 'swoop'; swoopT = 0; swoop.from.copy(camera.position); swoop.fromQ.copy(camera.quaternion); }
  }
  if (finale.on) {
    finale.t += dt;
    const k = Math.min(1, finale.t / 4.5), e = k * k * (3 - 2 * k);
    const a = finale.t * 0.07 + yaw;
    const target = new THREE.Vector3(Math.sin(a) * 62 + GIFT.x * 0.3, 34, Math.cos(a) * 62 + GIFT.z * 0.3);
    camera.position.copy(finale.from).lerp(target, e);
    lookTarget.set(GIFT.x * 0.3, -2, GIFT.z * 0.3);
    const q2 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(camera.position, lookTarget, camera.up));
    camera.quaternion.copy(finale.fromQ).slerp(q2, e);
    skyK = Math.min(1, skyK + dt / 4);
    if (finale.t > 3.5) $('final').classList.add('show');
    giftLid.position.y = 1.35 + Math.min(finale.t, 1.2) * 2.5; giftLid.rotation.x = Math.min(finale.t, 1.2) * 1.2;
    duo.forEach((d, i) => { const a2 = d.userData.parts.arms[i ? 0 : 1]; a2.sh.rotation.x = -2.8 + Math.sin(t * 6 + i) * 0.3; a2.sh.rotation.z = 0; a2.el.rotation.set(0, 0, 0); });
  } else if (state === 'swoop' || (state === 'paused' && prevState === 'swoop')) {
    swoopT += dt;
    const k = Math.min(1, swoopT / SWOOP_TIME), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    const to = new THREE.Vector3(player.x, baseY, player.z);
    const mid = swoop.from.clone().lerp(to, 0.5); mid.y += 6;
    const a = swoop.from.clone().lerp(mid, e), b = mid.clone().lerp(to, e);
    camera.position.copy(a.lerp(b, e));
    const toQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    camera.quaternion.copy(swoop.fromQ).slerp(toQ, e);
    if (k >= 1) {
      hasPlayed = true;
      if (state === 'swoop') { state = 'play'; setHud(true); } else prevState = 'play';
    }
  } else if (!hasPlayed || state === 'bye') {
    const a = t * 0.06;
    camera.position.set(Math.sin(a) * 78, 38, Math.cos(a) * 78);
    camera.lookAt(0, -4, 0);
  } else {
    const bob = moving ? Math.sin(t * 10) * 0.045 : 0;
    const wob = onBridge && moving ? Math.sin(t * 7) * 0.05 : 0;
    camera.position.set(player.x, baseY + bob, player.z);
    camera.rotation.order = 'YXZ'; camera.rotation.set(pitch, yaw, wob);
    if (skyK > 0) skyK = Math.max(0, skyK - dt / 6);
  }
  if (skyK > 0 || paintSky.last !== skyK) {
    paintSky(skyK); paintSky.last = skyK;
    sun.color.setHex(0xfff1e2).lerp(new THREE.Color(0xffa060), skyK);
    sun.position.set(38, 60 - skyK * 38, 26 + skyK * 20);
    hemi.color.setHex(0xfff0f6).lerp(new THREE.Color(0xffc9a8), skyK);
  }

  // interacción
  nearest = null;
  if (locked && state === 'play' && !finale.on) {
    camera.getWorldDirection(dirV);
    const hx = dirV.x, hz = dirV.z, hl = Math.hypot(hx, hz) || 1;
    let best = 1e9;
    for (const it of interactables) {
      if (it.world !== curWorld) continue;
      const dx = it.x - player.x, dz = it.z - player.z, d = Math.hypot(dx, dz);
      if (d > it.r) continue;
      const dot = d < 1.2 ? 1 : (dx * hx + dz * hz) / (d * hl);
      if (dot > 0.6 && d < best) { best = d; nearest = it; }
    }
  }
  const tip = $('tip');
  if (nearest) {
    let label = typeof nearest.label === 'function' ? nearest.label() : nearest.label;
    if (label === null) label = zonesVisited.size < 4 ? 'Regalo (te faltan ' + (4 - zonesVisited.size) + ' zonas)' : 'Abrir el regalo 🎁';
    tip.textContent = '[E] ' + label; tip.style.display = 'block';
  } else tip.style.display = 'none';

  // pesca
  if (fishing > 0) {
    fishing -= dt; bobber.position.y = 0.16 + Math.sin(t * 8) * 0.03 + (fishing < 0.6 ? Math.sin(t * 30) * 0.04 : 0);
    if (fishing <= 0) { bobber.visible = false; sfx('pesca'); say('🎣 ¡Pescaste algo!', pick(CONFIG.pesca), 7); }
  }

  // animaciones
  for (const a of anims) a(t, dt);
  for (const mx of mixers) mx.update(dt);
  updateEmitters(dt);
  waterTex.offset.y -= dt * 0.25; waterTex.offset.x = Math.sin(t * 0.3) * 0.05;
  fallTex.offset.y += dt * 0.9;
  for (const c of clouds) { const u = c.userData; u.a += u.sp * dt; c.position.set(Math.cos(u.a) * u.r, u.y + Math.sin(t * 0.2 + u.r) * 1.5, Math.sin(u.a) * u.r); }
  for (const g of farIslands) { g.position.y = g.userData.y + Math.sin(t * 0.3 + g.userData.ph) * 1.5; g.rotation.y += dt * 0.01; }
  birdPanic = Math.max(0, birdPanic - dt * 0.15);
  for (const b of birds) {
    const u = b.userData; const sp = u.sp * (1 + birdPanic * 3);
    u.a += sp * dt;
    const r = u.r + birdPanic * 25, y = u.y + birdPanic * 14 + Math.sin(t * 0.5 + u.ph) * 2;
    b.position.set(Math.cos(u.a) * r, y, Math.sin(u.a) * r);
    b.rotation.y = -u.a + (sp > 0 ? 0 : Math.PI);
    const fl = Math.sin(t * (8 + birdPanic * 10) + u.ph) * 0.6;
    u.wl.rotation.z = fl; u.wr.rotation.z = -fl;
  }
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i]; f.t += dt; f.s.position.y += dt * 1.2; f.s.material.opacity = 1 - f.t / 1.6;
    if (f.t > 1.6) { scene.remove(f.s); floaters.splice(i, 1); }
  }
  // sonido del río y lluvia según distancia
  if (audioStarted && !muted && curWorld === 'main') {
    const dr = Math.abs(player.x - riverX(player.z));
    if (!audio.rio.dead) audio.rio.volume = Math.max(0, Math.min(1, 1 - dr / 14)) * SETTINGS.volumenAmbiente;
    const dg = Math.hypot(player.x - GEN.x, player.z - GEN.z);
    if (!audio.lluvia.dead) audio.lluvia.volume = Math.max(0, Math.min(1, 1 - dg / 12)) * SETTINGS.volumenAmbiente;
  }
  renderer.render(scene, camera);

  fpsAcc += dt; fpsN++;
  if (fpsAcc > 0.5) { $('fps').textContent = Math.round(fpsN / fpsAcc) + ' FPS'; fpsAcc = 0; fpsN = 0; }
}
updateHud();
loop();
