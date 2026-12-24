// What grows and lies about on the key: Australian pines and mangrove-edge trees (grown the way the Cairn Ridge
// viewer grows its woods, ../345/src/trees.js: bark limbs with cards of leaves, lit as a round crown and stirring in
// the wind), the pale bare-stemmed trees at the edge, understory, beach grass, driftwood, and the rubble breakwaters.
'use strict';

const Nature = (() => {
  const TAU = Math.PI * 2, V3 = THREE.Vector3, trunks = [], CELL = 6, hash = new Map(), key = (i, j) => i * 100003 + j;
  const Q = new THREE.Quaternion(), M4 = new THREE.Matrix4(), up = new V3(0, 1, 0);
  let seed = 1013; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

  const bark = canvasTex(128, 256, g => { g.fillStyle = '#a89a8a'; g.fillRect(0, 0, 128, 256); for (let i = 0; i < 260; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(40,32,24,.35)' : 'rgba(226,214,196,.35)'; g.fillRect(rnd() * 128, rnd() * 256, 1 + rnd() * 3, 20 + rnd() * 80); } });
  bark.wrapS = bark.wrapT = THREE.RepeatWrapping;
  const leafTex = canvasTex(256, 256, g => { for (let i = 0; i < 170; i++) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * 114, L = 7 + rnd() * 6, v = Math.round(150 + rnd() * 100); g.save(); g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.rotate(a + (rnd() - 0.5) * 1.8); g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(0, -L); g.quadraticCurveTo(L * 0.6, 0, 0, L); g.quadraticCurveTo(-L * 0.6, 0, 0, -L); g.fill(); g.restore(); } });
  // the pines' foliage: long, fine, drooping needles in clumps
  const needleTex = canvasTex(256, 256, g => { for (let t = 0; t < 26; t++) { const x0 = 128 + (rnd() - 0.5) * 170, y0 = 118 + (rnd() - 0.5) * 150, a = rnd() * TAU, L = 40 + rnd() * 50; for (let i = 0; i < 60; i++) { const f = rnd() - 0.5, px = x0 + Math.cos(a) * L * f, py = y0 + Math.sin(a) * L * f * 0.6, n = 16 + rnd() * 26, b = Math.PI / 2 + (rnd() - 0.5) * 1.5, v = Math.round(135 + rnd() * 115); g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 2; g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + Math.cos(b) * n * 0.6, py + Math.sin(b) * n * 0.3, px + Math.cos(b) * n, py + Math.sin(b) * n); g.stroke(); } } });
  const grassTex = canvasTex(128, 128, g => { for (let i = 0; i < 46; i++) { const x = 64 + (rnd() - 0.5) * 34, v = Math.round(130 + rnd() * 115), tx = 64 + (rnd() - 0.5) * 124, ty = 6 + rnd() * 60; g.strokeStyle = `rgb(${v},${v},${Math.round(v * 0.8)})`; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x + (tx - x) * 0.25, 70, tx, ty); g.stroke(); } });

  function sway(mat, lo, hi, amt) {
    mat.onBeforeCompile = sh => { sh.uniforms.uWind = World.time;
      sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
        #else
          float ph = 0.0;
        #endif
        float wk = smoothstep(${lo.toFixed(2)}, ${hi.toFixed(2)}, position.y) * ${amt.toFixed(3)};
        transformed.x += sin(uWind * 1.5 + ph + position.y * 0.3) * wk; transformed.z += cos(uWind * 1.2 + ph * 1.7 + position.x * 0.4) * wk * 0.7;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);'); };
    mat.customProgramCacheKey = () => 'sway' + lo + hi + amt; return mat;
  }
  const foliage = (map, lo, hi, amt) => sway(new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.95, envMapIntensity: 0.35 }), lo, hi, amt);

  function grower() {
    const wood = [], cards = [];
    return { wood, cards,
      limb(a, dir, len, r0, r1, rings = 1, sides = 6) { const d = dir.clone().normalize(), g = new THREE.CylinderGeometry(r1, r0, len, sides, rings, true).translate(0, len / 2, 0); g.applyMatrix4(M4.compose(a, Q.setFromUnitVectors(up, d), new V3(1, 1, 1))); wood.push(g); return a.clone().addScaledVector(d, len); },
      card(p, size, n, upright) { const q = new THREE.Quaternion().setFromEuler(upright ? new THREE.Euler((rnd() - 0.5) * 0.7, rnd() * TAU, (rnd() - 0.5) * 0.5, 'YXZ') : new THREE.Euler(rnd() * TAU, rnd() * TAU, rnd() * TAU)), x = new V3(size / 2, 0, 0).applyQuaternion(q), y = new V3(0, size / 2, 0).applyQuaternion(q); cards.push([[p.clone().sub(x).sub(y), p.clone().add(x).sub(y), p.clone().add(x).add(y), p.clone().sub(x).add(y)], n]); } };
  }
  const cardGeo = cards => { const pos = [], nor = [], uv = [], idx = []; for (const [c, n] of cards) { const b = pos.length / 3; for (const v of c) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); } uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g; };
  function merge(list) { const pos = [], nor = [], uv = [], idx = []; let base = 0; for (const g of list) { const P = g.attributes.position, Nn = g.attributes.normal, U = g.attributes.uv; for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(Nn.getX(i), Nn.getY(i), Nn.getZ(i)); uv.push(U.getX(i), U.getY(i) * 3); } for (const i of g.index.array) idx.push(base + i); base += P.count; g.dispose(); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); o.setIndex(idx); return o; }

  // an Australian pine: a tall trunk, ragged clumps of drooping foliage on rising limbs, open at the bottom
  function pine(s0) {
    seed = s0; const G = grower(), H = 15, tr = [new V3(0, -0.4, 0)];
    for (let i = 0; i < 4; i++) tr.push(G.limb(tr[i], new V3((rnd() - 0.5) * 0.16, 1, (rnd() - 0.5) * 0.16), H / 4, 0.27 - i * 0.055, 0.215 - i * 0.055, 1, 7));
    const at = y => { const k = Math.min(3, Math.floor(y / (H / 4))); return tr[k].clone().lerp(tr[k + 1], y / (H / 4) - k); };
    for (let i = 0; i < 20; i++) {
      const y = 4.2 + (H - 4.6) * (i / 20) ** 0.9, a = i * 2.4 + rnd(), f = 1 - (y - 4) / (H - 3), L = (1.6 + 2.6 * Math.sin(Math.PI * Math.min(1, f + 0.12)) ** 0.8) * (0.75 + rnd() * 0.5), d = new V3(Math.cos(a), 0.45 + rnd() * 0.5, Math.sin(a)), from = at(y), end = G.limb(from, d, L, 0.05 + 0.05 * f, 0.02, 1, 4);
      for (const t of [0.45, 0.75, 1.02]) { const p = from.clone().lerp(end, t); for (let k = 0; k < 3; k++) { const q = p.clone().add(new V3((rnd() - 0.5) * 1.5, (rnd() - 0.45) * 1.1, (rnd() - 0.5) * 1.5)); G.card(q, 1.7 + rnd() * 1.0, new V3(q.x * 0.8, 0.9 + (q.y - y) * 0.6, q.z * 0.8).normalize(), true); } }
    }
    for (let i = 0; i < 7; i++) G.card(tr[4].clone().add(new V3((rnd() - 0.5) * 1.2, -0.8 + i * 0.25, (rnd() - 0.5) * 1.2)), 1.6, new V3(rnd() - 0.5, 1, rnd() - 0.5).normalize(), true);
    return { wood: merge(G.wood), leaves: cardGeo(G.cards), H };
  }
  // a broad crown on a leaning, forking trunk (leafy: how full; bare: the pale, nearly leafless ones by the beach)
  function broad(s0, { stems = 1, fork, spread, limbs, len, leafy }) {
    seed = s0; const G = grower(), tips = [];
    for (let s = 0; s < stems; s++) {
      const a0 = s / stems * TAU + rnd(), lean = stems > 1 ? 0.35 : 0.1, top = G.limb(new V3(stems > 1 ? Math.cos(a0) * 0.15 : 0, -0.3, stems > 1 ? Math.sin(a0) * 0.15 : 0), new V3(Math.cos(a0) * lean, 1, Math.sin(a0) * lean), fork + 0.3, 0.2 / Math.sqrt(stems) + 0.05, 0.13 / Math.sqrt(stems) + 0.03, 2, 6);
      for (let i = 0; i < limbs; i++) {
        const a = a0 * (stems > 1) + (i / limbs) * TAU * (stems > 1 ? 0.55 : 1) + rnd() * 0.7, e = G.limb(top.clone(), new V3(Math.cos(a) * spread, 0.8 + rnd() * 0.7, Math.sin(a) * spread), len * (0.75 + rnd() * 0.5), 0.09, 0.05, 1, 5); tips.push(e);
        for (let j = 0; j < 3; j++) { const b = a + (j - 1) * 0.8 + (rnd() - 0.5) * 0.5, e2 = G.limb(e, new V3(Math.cos(b) * spread, 0.6 + rnd() * 0.9, Math.sin(b) * spread), len * (0.4 + rnd() * 0.35), 0.045, 0.015, 1, 4); tips.push(e2); if (!leafy) for (let k = 0; k < 2; k++) { const c = b + (rnd() - 0.5) * 1.6; tips.push(G.limb(e2, new V3(Math.cos(c), 0.8 + rnd(), Math.sin(c)), len * 0.3, 0.016, 0.006, 1, 3)); } }
      }
    }
    const box = new THREE.Box3().setFromPoints(tips), c = box.getCenter(new V3());
    if (leafy) for (const t of tips) for (let i = 0; i < 4; i++) { const p = t.clone().add(new V3((rnd() - 0.5) * 2, (rnd() - 0.35) * 1.5, (rnd() - 0.5) * 2)); G.card(p, 1.5 + rnd() * 0.9, p.clone().sub(c).multiply(new V3(1, 0.9, 1)).add(new V3(0, 0.6, 0)).normalize()); }
    else for (const t of tips) if (rnd() < 0.4) G.card(t, 0.9 + rnd() * 0.5, new V3(rnd() - 0.5, 1, rnd() - 0.5).normalize());
    return { wood: merge(G.wood), leaves: cardGeo(G.cards), H: box.max.y + 0.8 };
  }
  function bush(s0) { seed = s0; const c = []; for (let i = 0; i < 16; i++) { const a = rnd() * TAU, e = rnd() * 1.3, p = new V3(Math.cos(a) * Math.cos(e) * 0.75, 0.35 + Math.sin(e) * 0.75, Math.sin(a) * Math.cos(e) * 0.75), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6)), x = new V3(0.55, 0, 0).applyQuaternion(q), y = new V3(0, 0.55, 0).applyQuaternion(q); c.push([[p.clone().sub(x).sub(y), p.clone().add(x).sub(y), p.clone().add(x).add(y), p.clone().sub(x).add(y)], new V3(p.x, p.y + 0.2, p.z).normalize()]); } return cardGeo(c); }
  function tuft() { const c = []; for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3, x = new V3(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5), y = new V3(0, 0.95, 0), p = new V3(0, -0.05, 0); c.push([[p.clone().sub(x), p.clone().add(x), p.clone().add(x).add(y), p.clone().sub(x).add(y)], new V3(0, 1, 0)]); } return cardGeo(c); }

  const D = new THREE.Object3D(), C = new THREE.Color();
  // Planted in squares, so what's behind you or far off isn't drawn: far, how many meters away the smaller things are
  // still worth drawing (stretched when you're up high looking down)
  const plots = [], rocky = [], PLOT = 44;
  function plant(all, parts, opt = {}) { const by = new Map(); for (const e of all) { const k = Math.floor(e[0] / PLOT) + ',' + Math.floor(e[2] / PLOT); if (!by.has(k)) by.set(k, []); by.get(k).push(e); } let base = 0; for (const list of by.values()) { plantOne(list, parts, opt, base); base += list.length; } }
  let detail = 1;
  function update(cam) { const c = cam.position, up = Math.max(0, c.y - 8) * 1.5; for (const p of plots) p.I.visible = Math.hypot(p.x - c.x, p.z - c.z) < p.far * detail + up; for (const r of rocky) { r.I.visible = Math.hypot(r.x - c.x, r.z - c.z, c.y) < 75; r.F.visible = !r.I.visible; } }
  function plantOne(list, parts, { cast = true, far = 0 }, base) {   // parts: [geometry, material, color fn]; list: [x, y, z, ry, sx, sy]
    for (const [geo, mat, tint] of parts) {
      const I = new THREE.InstancedMesh(geo, mat, list.length); list.forEach(([x, y, z, ry, sx, sy], i) => { D.position.set(x, y, z); D.rotation.set(0, ry, 0); D.scale.set(sx, sy, sx); D.updateMatrix(); I.setMatrixAt(i, D.matrix); if (tint) I.setColorAt(i, tint(i + base, C)); });
      I.castShadow = cast; I.receiveShadow = true; I.computeBoundingSphere(); World.scene.add(I); if (far) plots.push({ I, x: I.boundingSphere.center.x, z: I.boundingSphere.center.z, far: far + I.boundingSphere.radius });
    }
  }
  function scatter(polys, gap, tries, rand, ok) { const out = [], g = new Map(); for (let t = 0; t < tries; t++) { const P = polys[Math.floor(rand() * polys.length)], xs = P.map(p => p[0]), zs = P.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), x = x0 + rand() * (x1 - x0), z = z0 + rand() * (z1 - z0); if (!Plan.inside(P, x, z) || !ok(x, z)) continue; const i = Math.floor(x / gap), j = Math.floor(z / gap); let hit = false; for (let a = -1; a < 2 && !hit; a++) for (let b = -1; b < 2; b++) for (const q of g.get(key(i + a, j + b)) || []) if (Math.hypot(q[0] - x, q[1] - z) < gap) hit = true; if (hit) continue; const k = key(i, j); if (!g.has(k)) g.set(k, []); g.get(k).push([x, z]); out.push([x, z]); } return out; }

  function build() {
    const R = Plan.seeded(77), low = World.lowPower;
    const clear = pad => (x, z) => !Build.near(x, z, pad) && Plan.heightAt(x, z) > 0.45;
    const woodMat = new THREE.MeshStandardMaterial({ map: bark, roughness: 1, color: '#8f8272' }), paleMat = new THREE.MeshStandardMaterial({ map: bark, roughness: 1, color: '#d8cfc0' });
    const pineLeaf = foliage(needleTex, 4, 15, 0.16), leaf = foliage(leafTex, 2.5, 8, 0.1);
    const greens = (a, b) => (i, c) => c.set(a).lerp(new THREE.Color(b), (i * 0.618) % 1).multiplyScalar(0.85 + ((i * 0.37) % 1) * 0.3);
    const kinds = [[pine(4099), 0.34, woodMat, pineLeaf, greens('#74864a', '#969f58'), [11, 18.5]], [pine(911), 0.2, woodMat, pineLeaf, greens('#67793f', '#858f4e'), [9, 15]],
      [broad(8933, { fork: 3.4, spread: 0.95, limbs: 5, len: 2.7, leafy: true }), 0.34, woodMat, leaf, greens('#647a3a', '#939c50'), [7, 11]], [broad(271, { stems: 3, fork: 2.6, spread: 0.7, limbs: 3, len: 2.4, leafy: false }), 0.12, paleMat, leaf, greens('#8a8a55', '#a09a66'), [6.5, 9]]];
    const lists = kinds.map(() => []);
    const spots = [...scatter([Plan.WOODS], low ? 5.2 : 4.5, 9000, R, (x, z) => clear(2.6)(x, z) && Plan.fbm(x / 11 + 7, z / 11 + 2) > 0.36).map(p => [...p, 0]), ...scatter([Plan.THICKET, Plan.FRONT], 5, 1500, R, clear(2.6)).map(p => [...p, 1])];
    for (const [x, z, edge] of spots) {
      const inner = -Plan.signed(Plan.WOODS, x, z); let r = R(), k = 0;
      if (edge || inner < 4) k = r < 0.15 ? 0 : r < 0.62 ? 2 : 3; else for (; k < 3 && r > kinds[k][1]; k++) r -= kinds[k][1];
      const [T, , , , , [h0, h1]] = kinds[k], h = (h0 + R() * (h1 - h0)) * (edge ? 0.75 : 1), s = h / T.H; lists[k].push([x, Plan.heightAt(x, z) - 0.1, z, R() * TAU, s * (0.9 + R() * 0.35), s]);
      const t = { x, z, r: k === 3 ? 0.4 : 0.28 }; trunks.push(t); const c = key(Math.floor(x / CELL), Math.floor(z / CELL)); if (!hash.has(c)) hash.set(c, []); hash.get(c).push(t);
    }
    kinds.forEach(([T, , wm, lm, tint], i) => plant(lists[i], [[T.wood, wm], [T.leaves, lm, tint]]));
    // understory, thickest at the woods' edge, and sea oats on the dunes
    const under = scatter([Plan.WOODS, Plan.THICKET, Plan.FRONT], 1.7, low ? 2500 : 6000, R, clear(1.5)).filter(([x, z]) => R() < (Plan.signed(Plan.WOODS, x, z) > -7 ? 0.75 : 0.3));
    plant(under.map(([x, z]) => { const s = 0.7 + R() * 1.1; return [x, Plan.heightAt(x, z) - 0.1, z, R() * TAU, s, s * (0.8 + R() * 0.5)]; }), [[bush(31), foliage(leafTex, 0.3, 1.6, 0.05), greens('#66763c', '#8f9355')]], { far: 170 });
    const oats = scatter([Plan.SHORE], 1.3, low ? 5000 : 14000, R, (x, z) => { const h = Plan.heightAt(x, z), w = Plan.signed(Plan.WOODS, x, z); return h > 0.75 && w > -2 && !Build.near(x, z, 1) && Plan.fbm(x / 9, z / 9 + 12) > (w < 9 ? 0.45 : 0.66); });
    plant(oats.map(([x, z]) => { const s = 0.6 + R() * 0.7; return [x, Plan.heightAt(x, z), z, R() * TAU, s, s]; }), [[tuft(), foliage(grassTex, 0.1, 1, 0.09), greens('#93985a', '#c0b47c')]], { cast: false, far: 85 });
    rocks(R); logs(R);
  }

  // rubble: rough blocks heaped along each traced line, thicker at the middle; the dock's slope is flat slabs
  function boulder(s0, flat, detail = World.lowPower ? 0 : 1) {
    seed = s0; const g = new THREE.IcosahedronGeometry(1, detail), P = g.attributes.position, v = new V3(), cuts = [...Array(9)].map(() => [new V3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), 0.55 + rnd() * 0.25]);
    cuts.push([new V3(0, 1, 0), flat ? 0.42 : 0.62], [new V3(0, -1, 0), 0.5]);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).normalize(); let t = 1; for (const [n, d] of cuts) { const k = v.dot(n); if (k > 1e-3) t = Math.min(t, d / k); } v.multiplyScalar(t); P.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals(); return g;
  }
  function rocks(R) {
    const lists = [[], [], [], []];
    for (const r of Plan.ROCKS) for (let s = 1; s < r.pts.length; s++) {
      const a = r.pts[s - 1], b = r.pts[s], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, size = r.groin ? 0.62 : r.slope ? 0.95 : r.y ? 1.0 : 0.9, step = size * (World.lowPower ? 1.25 : 1.02);
      for (let t = -r.half * 0.6; t < L + r.half * 0.6; t += step) for (let o = -r.half; o <= r.half; o += step) {
        const over = Math.max(0, -t, t - L), d = Math.hypot(o, over) / r.half; if (d > 1.02 || R() < 0.05) continue;
        const jx = (R() - 0.5) * step * 0.7, jz = (R() - 0.5) * step * 0.7, x = a[0] + ux * t - uz * o + jx, z = a[1] + uz * t + ux * o + jz, gy = Plan.heightAt(x, z), f = 1 - d * d;
        if (r.path && Math.abs(o) < 0.8 && t > 0) continue;   // (the pale walk along the Y's spine)
        const y = Math.max(gy + 0.1, Math.min(0, gy) + (r.top + 0.35 - Math.min(0, gy)) * (0.12 + 0.88 * f) - size * 0.45) + (R() - 0.5) * 0.3;
        lists[(r.slope ? 2 : 0) + (R() < 0.5 ? 0 : 1)].push([x, y, z, size * (0.75 + R() * 0.55), R]);
        if (y - size > gy) lists[0].push([x + jz, (y - size * 0.9 + gy) / 2, z + jx, size * 1.15, R]);
      }
    }
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true, envMapIntensity: 0.6 });
    mat.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRW = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRW;' + World.NOISE).replace('#include <color_fragment>', '#include <color_fragment>\n float rn = fbm(vRW.xz * 2.2 + vRW.y * 3.0); diffuseColor.rgb *= 0.7 + 0.6 * rn; diffuseColor.rgb *= mix(vec3(0.42, 0.4, 0.33), vec3(1.0), smoothstep(-0.05, 0.4, vRW.y + (rn - 0.5) * 0.3));'); };
    [[17, false], [5711, false], [907, true], [33, true]].forEach(([sd, slab], k) => {
      const g = boulder(sd, slab), g0 = World.lowPower ? null : boulder(sd, slab, 0);   // (and one with fewer faces, for far off)
      const q = Plan.seeded(k + 5), by = new Map(); for (const e of lists[k]) { const c = Math.floor(e[0] / 70) + ',' + Math.floor(e[2] / 70); if (!by.has(c)) by.set(c, []); by.get(c).push(e); }
      for (const list of by.values()) { const I = new THREE.InstancedMesh(g, mat, list.length); list.forEach(([x, y, z, s], i) => { D.position.set(x, y, z); if (k > 1) D.rotation.set((q() - 0.5) * 0.4, q() * TAU, (q() - 0.5) * 0.4); else D.rotation.set(q() * TAU, q() * TAU, q() * TAU); D.scale.set(s * (0.85 + q() * 0.4), s * (0.7 + q() * 0.4), s * (0.85 + q() * 0.4)); D.updateMatrix(); I.setMatrixAt(i, D.matrix); I.setColorAt(i, C.set(q() < 0.2 ? '#a79b8a' : '#8f8a82').multiplyScalar(0.75 + q() * 0.45)); });
      I.castShadow = I.receiveShadow = true; I.computeBoundingSphere(); World.scene.add(I); if (g0) { const F = new THREE.InstancedMesh(g0, mat, list.length); F.instanceMatrix = I.instanceMatrix; F.instanceColor = I.instanceColor; F.receiveShadow = true; F.boundingSphere = I.boundingSphere; F.visible = false; World.scene.add(F); rocky.push({ I, F, x: I.boundingSphere.center.x, z: I.boundingSphere.center.z }); } }
    });
  }
  function logs(R) {
    const geo = new THREE.CylinderGeometry(0.1, 0.2, 5, 7, 4).rotateZ(Math.PI / 2), P = geo.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) + Math.sin(P.getX(i) * 0.9) * 0.15); geo.computeVertexNormals();
    const at = [[779, 498], [786, 508], [770, 486], [797, 520], [778, 262], [772, 352], [768, 300], [812, 556], [845, 572]].map(Plan.m), I = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map: bark, color: '#cfc4b2', roughness: 1 }), at.length * 2);
    at.forEach(([x, z], i) => { for (const k of [0, 1]) { const px = x + (R() - 0.5) * 3 * k, pz = z + (R() - 0.5) * 3 * k; D.position.set(px, Plan.heightAt(px, pz) + 0.12, pz); D.rotation.set(R() * 3, R() * TAU, (R() - 0.5) * 0.12); D.scale.setScalar(k ? 0.6 : 1); D.updateMatrix(); I.setMatrixAt(i * 2 + k, D.matrix); } });
    I.castShadow = I.receiveShadow = true; I.frustumCulled = false; World.scene.add(I);
  }
  // the nearest trunk within r (plus its own girth) of (x, z): how to push out of it
  function trunkNear(x, z, r) { const i = Math.floor(x / CELL), j = Math.floor(z / CELL); let best = null; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const t of hash.get(key(i + a, j + b)) || []) { const d = Math.hypot(x - t.x, z - t.z) - t.r - r; if (d < 0 && (!best || d < best.d)) best = { d, x: t.x, z: t.z }; } return best; }
  return { build, update, set detail(k) { detail = k; }, trunkNear, canvasTex, bark, get trees() { return trunks.length; } };
})();
