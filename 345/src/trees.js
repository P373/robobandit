// The woods: one tree for each crown read off the spring aerial photos (tools/fetch_surroundings.py), as EBITDA Hero's
// staging branch grows its trees (accounts/email-sign-in, js/world.js streetTreeKinds and farTreeShapes):
//   - wood: a bark-textured trunk forking into limbs and twigs;
//   - foliage: a few dozen cards, each a spray of leaves or needles on nothing (see-through between), lit as the
//     crown's round surface rather than as flat cards, stirring in the wind, the higher the more;
//   - from farther than about 150 m, a cheap stand-in: a lumpy ball on a trunk, or a cone of tiers for a pine.
// Kinds: pitch pine (a tall bare trunk and an irregular, flat-topped crown of upturned tufts), white pine (tall, in
// open tiers of level boughs), white oak (broad), black / scarlet oak (taller trunk, more open), red maple (an oval
// crown, in the wet bottom of the kettle). Each kind is grown once and instanced, scaled to each tree's height and
// crown. The oaks and maples follow the season: bare branches with a few brown leaves held through the winter (as
// Cape oaks keep some), green from late May, red and brown in late October.
'use strict';

const Trees = (() => {
  const group = new THREE.Group(), TAU = Math.PI * 2;
  const WIND = { value: 0 };
  let trees = [], kinds = [], K = [], cleared = null, season = -1, dirty = true, lastCam = new THREE.Vector3(1e9, 0, 0), lastAt = 0;
  const hash = new Map(), CELL = 8, key = (i, j) => i * 100003 + j;
  // full trees within NEAR meters of the camera (at most NEAR_MAX of them), stand-ins out to FAR, and none beyond: from
  // farther the aerial photo on the ground already shows the woods, and is the truer picture of them
  const NEAR = 130, NEAR_MAX = 2200, FAR = 320;
  // except round the house: the trees within HOME_R of it are always drawn, from any height or distance, because they
  // are what the design is weighed against (shade, views, what is cleared)
  // (each tree's own reach is jittered so the stand round the house has a ragged edge, not a circle, and from more
  // than HOME_SEE away, a long way up, the photo alone shows the woods again)
  const HOME_R = 150, HOME_SEE = 650; let home = null;
  // the trees are a sketch of the woods, not a survey: their colors are kept soft (pulled toward the photo's grays) so
  // they sit with the land and don't take the eye from it
  const MUTE = new THREE.Color('#8a8778'), MUTE_K = 0.35;

  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  let seed = 1013; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // ---- textures (pale, so each tree's color tints them)
  const bark = canvasTex(128, 256, g => {   // gray-brown bark in vertical furrows
    g.fillStyle = '#8a7a6c'; g.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 260; i++) { const x = rnd() * 128, w = 1 + rnd() * 3; g.fillStyle = rnd() < 0.5 ? 'rgba(30,24,18,.45)' : 'rgba(200,184,164,.35)'; g.fillRect(x, rnd() * 256, w, 20 + rnd() * 80); }
  });
  bark.wrapS = bark.wrapT = THREE.RepeatWrapping;
  const leafTex = canvasTex(256, 256, g => {   // a spray of leaves: each a pointed oval with its midrib
    for (let i = 0; i < 170; i++) {
      const a = rnd() * TAU, r = Math.sqrt(rnd()) * 112, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, L = 11 + rnd() * 9;
      const v = Math.round(170 + rnd() * 80);
      g.save(); g.translate(x, y); g.rotate(a + (rnd() - 0.5) * 1.6);
      g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(0, -L); g.quadraticCurveTo(L * 0.55, 0, 0, L); g.quadraticCurveTo(-L * 0.55, 0, 0, -L); g.fill();
      g.strokeStyle = 'rgba(40,40,40,.4)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -L); g.lineTo(0, L); g.stroke(); g.restore();
    }
  });
  const needleTex = canvasTex(256, 256, g => {   // a spray of needles: twigs with needles fanning off them
    for (let t = 0; t < 14; t++) {
      const x0 = 128 + (rnd() - 0.5) * 130, y0 = 128 + (rnd() - 0.5) * 130, a = rnd() * TAU, L = 70 + rnd() * 60;
      g.strokeStyle = 'rgba(70,64,52,.9)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x0 - Math.cos(a) * L / 2, y0 - Math.sin(a) * L / 2); g.lineTo(x0 + Math.cos(a) * L / 2, y0 + Math.sin(a) * L / 2); g.stroke();
      for (let i = 0; i < 70; i++) {
        const f = rnd() - 0.5, px = x0 + Math.cos(a) * L * f, py = y0 + Math.sin(a) * L * f, side = i % 2 ? 1 : -1, b = a + side * (0.6 + rnd() * 0.7), n = 14 + rnd() * 14;
        const v = Math.round(160 + rnd() * 90); g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * n, py + Math.sin(b) * n); g.stroke();
      }
    }
  });
  // foliage materials: the crown stirs in the wind, the higher the more, each tree in its own time
  function foliageMat(map, alphaTest, needles) {
    const m = new THREE.MeshStandardMaterial({ map, alphaTest, side: THREE.DoubleSide, roughness: needles ? 1 : 0.85 });
    m.onBeforeCompile = sh => {
      sh.uniforms.ehWind = WIND;
      sh.vertexShader = 'uniform float ehWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float ehPh = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
        #else
          float ehPh = 0.0;
        #endif
        float ehK = smoothstep(4.0, 16.0, position.y) * 0.12;
        transformed.x += sin(ehWind * 1.6 + ehPh + position.y * 0.3) * ehK;
        transformed.z += cos(ehWind * 1.3 + ehPh * 1.7 + position.x * 0.4) * ehK * 0.7;`);
      // needles: lit by the bough's outward normal on both faces (a level spray seen from below isn't a pale underside)
      if (needles) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize( vNormal );');
    };
    m.customProgramCacheKey = () => (needles ? 'needles-wind' : 'leaves-wind') + alphaTest;
    return m;
  }

  // ---- growing a kind, in meters, about 15-20 m tall (each tree then scaled to its own size)
  const up = new THREE.Vector3(0, 1, 0), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion();
  function grower() {
    const wood = [], cards = [];
    const limb = (a, dir, len, r0, r1, rings = 1) => {
      const geo = new THREE.CylinderGeometry(r1, r0, len, 6, rings, true).translate(0, len / 2, 0);
      geo.applyMatrix4(M4.compose(a, Q.setFromUnitVectors(up, dir.clone().normalize()), new THREE.Vector3(1, 1, 1)));
      wood.push(geo); return a.clone().addScaledVector(dir.clone().normalize(), len);
    };
    // a card at p, `size` across, facing any way (or lying mostly level), lit by the normal n
    const card = (p, size, n, level) => {
      const q = new THREE.Quaternion().setFromEuler(level ? new THREE.Euler(-Math.PI / 2 + (rnd() - 0.5) * 0.8, rnd() * TAU, (rnd() - 0.5) * 0.5, 'YXZ') : new THREE.Euler(rnd() * TAU, rnd() * TAU, rnd() * TAU));
      const ux = new THREE.Vector3(1, 0, 0).applyQuaternion(q).multiplyScalar(size / 2), uy = new THREE.Vector3(0, 1, 0).applyQuaternion(q).multiplyScalar(size / 2);
      cards.push({ c: [p.clone().sub(ux).sub(uy), p.clone().add(ux).sub(uy), p.clone().add(ux).add(uy), p.clone().sub(ux).add(uy)], n });
    };
    return { wood, cards, limb, card };
  }
  function cardGeo(cards) {
    const pos = [], nor = [], uv = [], idx = [];
    for (const { c, n } of cards) {
      const b = pos.length / 3; for (const v of c) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); }
      uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    return geo;
  }
  function mergeGeos(list) {
    const pos = [], nor = [], uv = [], idx = []; let base = 0;
    for (const g of list) {
      const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
      for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); uv.push(U.getX(i), U.getY(i) * 3); }
      for (const i of g.index.array) idx.push(base + i);
      base += P.count; g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); out.setIndex(idx);
    return out;
  }
  // a broad-leaved tree: trunk to the fork at `fork` m, limbs out and up (spread: how wide), twigs off each, and leaf
  // cards round the tips and through the middle of the crown
  function broadleaf({ fork, spread, limbs, limbLen, crownH, s0 }) {
    seed = s0; const G = grower();
    const top = G.limb(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3((rnd() - 0.5) * 0.08, 1, (rnd() - 0.5) * 0.08), fork + 0.3, 0.32, 0.2, 6);
    const tips = [];
    for (let i = 0; i < limbs; i++) {
      const a = (i / limbs) * TAU + rnd() * 0.6, rise = 0.8 + rnd() * 0.7, from = top.clone().add(new THREE.Vector3(0, -rnd() * 1.2, 0));
      const end = G.limb(from, new THREE.Vector3(Math.cos(a) * spread, rise, Math.sin(a) * spread), limbLen * (0.8 + rnd() * 0.4), 0.17, 0.08);
      for (let j = 0; j < 2; j++) {
        const b = a + (j ? 0.7 : -0.7) * (0.6 + rnd() * 0.6);
        tips.push(G.limb(end, new THREE.Vector3(Math.cos(b) * spread, 0.6 + rnd() * 0.8, Math.sin(b) * spread), limbLen * (0.45 + rnd() * 0.3), 0.07, 0.025));
      }
      tips.push(end);
    }
    const center = new THREE.Vector3(0, fork + crownH * 0.5, 0), squash = new THREE.Vector3(1, 0.7, 1);
    const quad = (p, size) => G.card(p, size, p.clone().sub(center).multiply(squash).normalize());
    for (const t of tips) for (let i = 0; i < 5; i++) quad(t.clone().add(new THREE.Vector3((rnd() - 0.5) * 2.6, (rnd() - 0.3) * 2, (rnd() - 0.5) * 2.6)), 2.4 + rnd() * 1.2);
    for (let i = 0; i < 18; i++) { const a = rnd() * TAU, r = rnd() * limbLen * spread; quad(center.clone().add(new THREE.Vector3(Math.cos(a) * r, (rnd() - 0.5) * crownH * 0.6, Math.sin(a) * r)), 2.8 + rnd() * 1.2); }
    const box = new THREE.Box3(); for (const c of G.cards) for (const v of c.c) box.expandByPoint(v);
    return { wood: mergeGeos(G.wood), leaves: cardGeo(G.cards), H: box.max.y, R: Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z) * 0.8, far: 'ball', center: (box.min.y + box.max.y) / 2, crownHalf: (box.max.y - box.min.y) / 2 };
  }
  // a pine: a trunk, whorls of boughs up it (shorter toward the top), each carrying needle sprays
  function conifer({ H, low, step, reach, droop, per, gaps, r0, tips, s0 }) {
    seed = s0; const G = grower();
    G.limb(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3((rnd() - 0.5) * 0.06, 1, (rnd() - 0.5) * 0.06), H + 0.4, r0, 0.06, 10);
    const spray = (p, size, level) => G.card(p, size, new THREE.Vector3(p.x, 0.35, p.z).normalize(), level);
    let whorl = 0;
    for (let y = low; y < H - 0.8; y += step * (0.8 + rnd() * 0.4), whorl++) {
      const f = (H - y) / (H - low), n = per + Math.floor(rnd() * 2);
      for (let i = 0; i < n; i++) {
        if (rnd() < gaps) continue;
        const a = (i / n) * TAU + whorl * 1.3 + rnd() * 0.7, L = reach * (0.3 + 0.7 * f) * (0.8 + rnd() * 0.4), dir = new THREE.Vector3(Math.cos(a), droop + rnd() * 0.14, Math.sin(a)).normalize(), from = new THREE.Vector3(0, y, 0);
        G.limb(from, dir, L, 0.06 + 0.08 * f, 0.02);
        for (let t = 0.3; t <= 1.001; t += 0.23) {
          const at = from.clone().addScaledVector(dir, L * t); at.y += tips * t * t * L;   // (a pine's tips turn up)
          spray(at, 2.6 * (0.75 + 0.5 * f), true); if (rnd() < 0.5) spray(at, 2.1 * (0.7 + 0.5 * f), false);
        }
      }
    }
    for (let i = 0; i < 5; i++) spray(new THREE.Vector3((rnd() - 0.5) * 0.5, H - 0.9 + i * 0.3, (rnd() - 0.5) * 0.5), 1.4, i % 2 === 0);   // (the leader)
    return { wood: mergeGeos(G.wood), leaves: cardGeo(G.cards), H: H + 0.5, R: reach * 0.85, far: 'cone', low };
  }
  // the stand-ins from afar, in the same meters as their kind (one geometry each, tinted per tree; trunk in bark)
  function farShape(T) {
    const pos = [], nor = [], col = [], add = (g0, c) => { const g = g0.index ? g0.toNonIndexed() : g0; g.computeVertexNormals(); const P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); col.push(...c); } };
    const leaf = [1, 1, 1], barkC = [0.42, 0.33, 0.27];
    if (T.far === 'ball') {
      const ball = new THREE.IcosahedronGeometry(1, 1), p = ball.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + 0.12 * Math.sin(v.x * 5.1 + v.y * 3.7) * Math.cos(v.z * 4.3); p.setXYZ(i, v.x * k, v.y * k, v.z * k); }
      ball.scale(T.R, T.crownHalf * 0.85, T.R).translate(0, T.center, 0);
      add(ball, leaf); add(new THREE.CylinderGeometry(0.2, 0.3, T.center, 5).translate(0, T.center / 2, 0), barkC);
    } else {
      const h = T.H - T.low;
      for (const [r, y0, y1] of [[1, 0, 0.5], [0.72, 0.3, 0.75], [0.45, 0.6, 1]]) add(new THREE.ConeGeometry(T.R * r, h * (y1 - y0), 7).translate(0, T.low + h * (y0 + y1) / 2, 0), leaf);
      add(new THREE.CylinderGeometry(0.15, 0.25, T.low + 0.5, 5).translate(0, (T.low + 0.5) / 2, 0), barkC);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }

  const FORMS = {
    'pitch pine': () => conifer({ H: 15, low: 8.5, step: 1.1, reach: 3.4, droop: 0.12, per: 4, gaps: 0.4, r0: 0.3, tips: 0.12, s0: 4099 }),
    'white pine': () => conifer({ H: 20, low: 5, step: 1.5, reach: 4.8, droop: 0.04, per: 4, gaps: 0.25, r0: 0.38, tips: 0.06, s0: 6151 }),
    'white oak': () => broadleaf({ fork: 6.5, spread: 1.15, limbs: 6, limbLen: 4.2, crownH: 7, s0: 1013 }),
    'black oak': () => broadleaf({ fork: 8, spread: 0.9, limbs: 5, limbLen: 3.8, crownH: 6.5, s0: 8933 }),
    'red maple': () => broadleaf({ fork: 5, spread: 0.75, limbs: 6, limbLen: 3.6, crownH: 7.5, s0: 2741 }),
  };
  // foliage color by season: [winter, spring, summer, fall]; deciduous winter is the few leaves oaks hold
  const LEAF = {
    'pitch pine': ['#5c6e3c', '#66803f', '#63803e', '#5f733d'],
    'white pine': ['#4c6a58', '#567a62', '#557a60', '#516f5c'],
    'white oak': ['#b08a62', '#a6b86a', '#5f803a', '#a0622e'],
    'black oak': ['#9a7a58', '#9cb060', '#557633', '#b0442a'],
    'red maple': ['#8a7a6a', '#c0645a', '#66903e', '#d24a20'],
  };
  const deciduous = k => /oak|maple/.test(k);

  // off(x, z): ground no tree stands on (the streets and their shoulders: crowns read off the photo there overhang it)
  function build(T, off) {
    if (!T) return;
    kinds = T.kinds; trees = off ? T.trees.filter(t => !off(t[0], t[1])) : T.trees;
    K = kinds.map((k, ki) => {
      const F = FORMS[k](), needles = F.far === 'cone', list = trees.filter(t => t[2] === ki);
      const wood = new THREE.InstancedMesh(F.wood, new THREE.MeshStandardMaterial({ map: bark, roughness: 1 }), Math.min(list.length, NEAR_MAX));
      const leaves = new THREE.InstancedMesh(F.leaves, foliageMat(needles ? needleTex : leafTex, needles ? 0.4 : 0.45, needles), Math.min(list.length, NEAR_MAX));
      const far = new THREE.InstancedMesh(farShape(F), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: false }), list.length);
      wood.castShadow = leaves.castShadow = far.castShadow = true; wood.receiveShadow = leaves.receiveShadow = far.receiveShadow = true;
      wood.count = leaves.count = far.count = 0;
      for (const m of [wood, leaves, far]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
      leaves.setColorAt(0, new THREE.Color()); far.setColorAt(0, new THREE.Color());
      wood.material.color.set(k === 'pitch pine' ? '#b0947e' : k === 'white pine' ? '#a09890' : k === 'black oak' ? '#8f8780' : '#aaa59e');
      group.add(wood, leaves, far);
      return { k, F, list, wood, leaves, far, color: new THREE.Color(), bare: 0 };
    });
    trees.forEach((t, i) => { const kk = key(Math.floor(t[0] / CELL), Math.floor(t[1] / CELL)); if (!hash.has(kk)) hash.set(kk, []); hash.get(kk).push(i); });
  }

  // which trees are drawn in full (the nearest to the camera) and which as stand-ins: redone as the camera moves
  const tmp = new THREE.Object3D(), c = new THREE.Color();
  function layout(cam) {
    const near = [];
    // (from high up, the photo is the woods: only trees near the camera in 3D are drawn, and no stand-ins; nor stand-ins
    // for bare winter trees, which from afar would only be pale blobs over the photo's truer gray-brown)
    const high = cam.y - World.heightAt(cam.x, cam.z) > 90;
    const homeOn = home && Math.hypot(cam.x - home[0], cam.z - home[1], cam.y - World.heightAt(home[0], home[1])) < HOME_SEE;
    for (const m of K) for (const t of m.list) {
      if (t.gone) continue;
      const d = Math.hypot(t[0] - cam.x, t[1] - cam.z), d3 = Math.hypot(d, cam.y - t[5] - t[3] / 2);
      const atHome = homeOn && Math.hypot(t[0] - home[0], t[1] - home[1]) < HOME_R * (0.7 + 0.6 * (((t[0] * 0.731 + t[1] * 0.377) % 1 + 1) % 1));
      t.out = (d3 > FAR && !atHome) || (d < 5 && cam.y < t[5] + t[3]);   // (and none right in front of a low camera)
      if ((d3 < NEAR || atHome) && !t.out) near.push([d3, t]);
      else if (high || m.bare > 0.5) t.out = true;
    }
    near.sort((a, b) => a[0] - b[0]);
    const full = new Set(near.slice(0, NEAR_MAX).map(n => n[1]));
    for (const m of K) {
      let nw = 0, nf = 0;
      for (const t of m.list) {
        if (t.gone || t.out) continue;
        const [x, z, , h, r, gy] = t, sy = h / m.F.H, sxz = Math.max(0.5, Math.min(1.6, r * 1.15 / m.F.R));
        tmp.position.set(x, gy - 0.25, z); tmp.rotation.set(0, (x * 12.9898 + z * 78.233) % TAU, 0); tmp.scale.set(sxz, sy, sxz); tmp.updateMatrix();
        const v = 0.86 + (((x * 7.31 + z * 3.17) % 1) + 1) % 1 * 0.28; c.copy(m.color).lerp(MUTE, MUTE_K).multiplyScalar(v);
        if (full.has(t)) { m.wood.setMatrixAt(nw, tmp.matrix); m.leaves.setMatrixAt(nw, tmp.matrix); m.leaves.setColorAt(nw, c); nw++; }
        else { if (m.bare > 0.5) { tmp.scale.set(sxz * 0.8, sy, sxz * 0.8); tmp.updateMatrix(); } m.far.setMatrixAt(nf, tmp.matrix); m.far.setColorAt(nf, m.bare > 0.5 ? c.setRGB(0.5, 0.47, 0.43).multiplyScalar(v) : c); nf++; }
      }
      m.wood.count = m.leaves.count = nw; m.far.count = nf;
      for (const mm of [m.wood, m.leaves, m.far]) { mm.instanceMatrix.needsUpdate = true; if (mm.instanceColor) mm.instanceColor.needsUpdate = true; }
    }
    lastCam.copy(cam); dirty = false;
  }

  return {
    group, build,
    setHome(x, z) { home = [x, z]; dirty = true; },
    get count() { return trees.length; },
    // every frame: the wind, and the full trees kept round the camera
    update(dt, cam) {
      WIND.value += dt;
      if (!K.length || !group.visible) return;
      const now = performance.now();
      if (dirty || (now - lastAt > 300 && (Math.hypot(cam.x - lastCam.x, cam.z - lastCam.z) > 8 || Math.abs(cam.y - lastCam.y) > 6))) { lastAt = now; layout(cam); }
    },
    // the season, from a date: 0 winter, 1 spring, 2 summer, 3 fall (blended between)
    setSeason(month, day) {
      const doy = (month - 1) * 30.4 + day;   // roughly: leaf-out late May, peak color late October, bare by late November
      const ramp = [[0, 0], [120, 0], [140, 1], [165, 2], [280, 2], [298, 3], [318, 3], [335, 0], [366, 0]];
      let s = 0; for (let i = 0; i < ramp.length - 1; i++) if (doy >= ramp[i][0] && doy <= ramp[i + 1][0]) { const t = (doy - ramp[i][0]) / (ramp[i + 1][0] - ramp[i][0]); s = ramp[i][1] + (ramp[i + 1][1] - ramp[i][1]) * t; break; }
      if (Math.abs(season - s) < 0.02) return;
      season = s;
      const b = new THREE.Color();
      for (const m of K) {
        const L = LEAF[m.k], i0 = Math.floor(s) % 4, i1 = (i0 + 1) % 4, f = s - Math.floor(s);
        m.color.set(L[i0]).lerp(b.set(L[i1]), f);
        m.bare = deciduous(m.k) ? (s < 1 ? 1 - s : s > 3 ? s - 3 : 0) : 0;
        // bare: only a few leaves held on (the cards thinned), so the branches show
        if (deciduous(m.k)) { const at = 0.45 + 0.43 * m.bare; if (Math.abs(m.leaves.material.alphaTest - at) > 0.01) { m.leaves.material.alphaTest = at; m.leaves.material.needsUpdate = true; } }
      }
      dirty = true;
    },
    // how much of the sun gets from (x, y, z) along the unit vector d (toward the sun) past the hills and the standing
    // trees within 200 m: 0 blocked, 1 clear. Crowns are ellipsoids; bare oaks and maples let about half through.
    sunlight(x, y, z, d) {
      let light = 1; const seen = new Set();
      for (let s = 1.5; s < 200 && light > 0.05; s += 2) {
        const px = x + d.x * s, py = y + d.y * s, pz = z + d.z * s;
        if (World.heightAt(px, pz) > py) return 0;
        const ci = Math.floor(px / CELL), cj = Math.floor(pz / CELL);
        for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const k of hash.get(key(i, j)) || []) {
          if (seen.has(k)) continue;
          const t = trees[k]; if (t.gone) continue;
          const [tx, tz, ki, h, r, gy] = t, cy = gy + h * 0.62, ry = h * 0.4, rr = Math.max(1.5, r);
          const dx = px - tx, dy = py - cy, dz = pz - tz;
          if ((dx * dx + dz * dz) / (rr * rr) + (dy * dy) / (ry * ry) < 1) { seen.add(k); light *= K[ki]?.bare > 0.5 ? 0.55 : 0.12; }
        }
      }
      return light;
    },
    // where trees give way to the plan: fn(x, z) true for a tree to clear (null: none)
    setClearing(fn) { cleared = fn; for (const t of trees) t.gone = !!(cleared && cleared(t[0], t[1])); dirty = true; },
    // the nearest standing trunk within r of (x, z): { x, z, d } or null
    // every standing trunk within r of (x, z), as [x, z] (for cars bumping into them)
    around(x, z, r) {
      const out = []; if (!group.visible) return out;
      const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const k of hash.get(key(i, j)) || []) { const t = trees[k]; if (!t.gone && Math.hypot(t[0] - x, t[1] - z) < r) out.push(t); }
      return out;
    },
    near(x, z, r) {
      if (!group.visible) return null;
      let best = null; const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const k of hash.get(key(i, j)) || []) {
        const t = trees[k]; if (t.gone) continue;
        const d = Math.hypot(t[0] - x, t[1] - z) - 0.3; if (d < r && (!best || d < best.d)) best = { x: t[0], z: t[1], d };
      }
      return best;
    },
  };
})();
