// Real people, dressed: rigged, animated bodies (Quaternius' Universal Base Characters and Universal Animation Library,
// CC0: assets/people/). Ported from EBITDA Hero's js/humans.js on its staging branch (accounts/email-sign-in), which
// explains the method in full: everyday builds fitted round the bones, clothes as layers grown out of the body (so they
// bend with every animation), hair on the head bone, eyes that blink and glance about (src/faces.js). Only the loading
// differs: through Files (so the artifact's text copies work), and only the man's body, and swim shorts (o.shorts) for the beach.
'use strict';

const Humans = (() => {
  let A = null, loading = null;   // A: the loaded assets, per sex ('m', 'f'), and the clips
  const V3 = THREE.Vector3, Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler();
  const lerp = (a, b, t) => a + (b - a) * t, sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // how much each part is drawn in toward its bone (the packs' builds are superheroes')
  const SLIM = {
    m: { upperarm: 0.74, lowerarm: 0.84, clavicle: 0.78, spine_03: 0.84, spine_02: 0.9, spine_01: 0.94, neck_01: 0.88, thigh: 0.9, calf: 0.9, pelvis: 0.96 },
    f: { upperarm: 0.86, lowerarm: 0.9, clavicle: 0.88, spine_03: 0.93, spine_02: 0.94, spine_01: 0.96, neck_01: 0.92, thigh: 0.88, calf: 0.92, pelvis: 0.92 },
  };
  const CHILD = { pelvis: 'spine_01', spine_01: 'spine_02', spine_02: 'spine_03', spine_03: 'neck_01', neck_01: 'Head', clavicle: 'upperarm', upperarm: 'lowerarm', lowerarm: 'hand', thigh: 'calf', calf: 'foot', foot: 'ball' };
  const part = name => name.replace(/_[lr]$/, '');
  const side = name => (/_l$/.test(name) ? '_l' : /_r$/.test(name) ? '_r' : '');

  // ---- garments: how much of each part of the body a garment covers (0-1), from the part, how far along its bone a
  // point is (t: 0 at the joint, 1 at the next) and its height above the hips (dy)
  const GARMENTS = {
    curls: { off: 0.034, smooth: 3, curl: 0.006, cover: (p, t, dy, h) => p === 'Head' && h ? sstep(-0.006, 0.006, h.y - lerp(0.04, -0.075, (1 - h.f) / 2)) : 0 },
    curlsShort: { off: 0.016, smooth: 2, curl: 0.003, cover: (p, t, dy, h) => p === 'Head' && h ? sstep(-0.006, 0.006, h.y - lerp(0.045, -0.04, (1 - h.f) / 2)) : 0 },
    apron: { off: 0.032, smooth: 4, drape: 1, cover: (p, t, dy, h, v) => /spine|pelvis|thigh/.test(p) && v.z > 0.025 ? Math.min(sstep(-0.31, -0.28, dy), 1 - sstep(0.36, 0.39, dy), 1 - sstep(0.15, 0.18, Math.abs(v.x))) : 0 },
    tee: { off: 0.014, smooth: 4, drape: 1, cover: (p, t, dy) => /spine|clavicle/.test(p) ? 1 : p === 'pelvis' ? sstep(0.05, 0.07, dy) : p === 'upperarm' ? 1 - sstep(0.4, 0.5, t) : 0 },
    long: { off: 0.015, smooth: 4, drape: 1, cover: (p, t, dy) => /spine|clavicle|upperarm/.test(p) ? 1 : p === 'lowerarm' ? 1 - sstep(0.88, 0.95, t) : p === 'pelvis' ? sstep(0.04, 0.06, dy) : 0 },
    rolled: { off: 0.015, smooth: 4, drape: 1, cover: (p, t, dy) => /spine|clavicle|upperarm/.test(p) ? 1 : p === 'lowerarm' ? 1 - sstep(0.2, 0.3, t) : p === 'pelvis' ? sstep(0.04, 0.06, dy) : 0 },
    jacket: { off: 0.02, smooth: 5, drape: 1, cover: (p, t, dy) => /spine|clavicle|upperarm/.test(p) ? 1 : p === 'lowerarm' ? 1 - sstep(0.9, 0.97, t) : p === 'pelvis' ? sstep(-0.01, 0.01, dy) : 0 },
    coat: { off: 0.024, smooth: 5, drape: 1, cover: (p, t, dy) => /spine|clavicle|upperarm/.test(p) ? 1 : p === 'lowerarm' ? 1 - sstep(0.9, 0.97, t) : p === 'pelvis' ? sstep(-0.03, -0.01, dy) : 0 },   // (a coat's skirt, below: Humans' coatSkirt)
    vest: { off: 0.02, smooth: 5, drape: 1, cover: (p, t, dy) => /spine/.test(p) ? 1 : p === 'clavicle' ? 1 - sstep(0.55, 0.7, t) : p === 'pelvis' ? sstep(0.04, 0.06, dy) : 0 },
    pants: { off: 0.008, smooth: 4, cover: (p, t) => p === 'pelvis' || p === 'thigh' ? 1 : p === 'calf' ? 1 - sstep(0.9, 0.96, t) : p === 'spine_01' ? 1 - sstep(0.4, 0.5, t) : 0 },
    shorts: { off: 0.009, smooth: 4, cover: (p, t) => p === 'pelvis' ? 1 : p === 'thigh' ? 1 - sstep(0.4, 0.5, t) : p === 'spine_01' ? 1 - sstep(0.4, 0.5, t) : 0 },
    shoes: { off: 0.017, smooth: 8, sole: 1, cover: (p, t) => p === 'foot' || p === 'ball' ? 1 : p === 'calf' ? sstep(0.92, 0.96, t) : 0 },
    boots: { off: 0.019, smooth: 8, sole: 1, cover: (p, t) => p === 'foot' || p === 'ball' ? 1 : p === 'calf' ? sstep(0.62, 0.7, t) : 0 },
  };

  function load(base = 'assets/people/') {
    if (loading) return loading;
    const L = new THREE.GLTFLoader(), get = async f => { const buf = await Files.binary(base + f); return new Promise((res, rej) => L.parse(buf, base, res, rej)); };
    loading = Promise.all(['man.glb', 'hair.glb', 'anims.glb'].map(get)).then(([man, hair, anims]) => {
      A = { hair: {}, clips: {} };
      A.m = prepare(man, 'm', 'avg'); A.f = A.m;   // (one body shipped here; slim and heavy builds would be prepared as on staging)
      hair.scene.updateMatrixWorld(true);
      hair.scene.traverse(o => { if (o.isMesh) { A.hair[o.name.replace(/\.\d+$/, '')] = o; keep(o.material); } });
      for (const c of anims.animations) A.clips[c.name] = c;
      return A;
    });
    return loading;
  }

  // ---- once per sex and build: the body fitted, and what the garments need (where each point is along its bones)
  function prepare(gltf, sex, build = 'avg') {
    const scene = gltf.scene; scene.updateMatrixWorld(true);
    scene.traverse(o => { if (o.isMesh) { keep(o.geometry); for (const m of [].concat(o.material)) keep(m); } });
    let body = null, brows = null, eyes = null;
    scene.traverse(o => { if (o.isSkinnedMesh) { if (o.material.name === 'MI_Hair_1') brows = o; else if (o.material.name === 'MI_Eyes') eyes = o; else body = o; } });
    const sk = body.skeleton, bones = sk.bones.map(b => b.name), at = bones.map((_, i) => new V3().setFromMatrixPosition(new THREE.Matrix4().copy(sk.boneInverses[i]).invert()));
    const idx = n => bones.indexOf(n), g = body.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, n = P.count;
    const bind = body.bindMatrix, inv = body.bindMatrixInverse, hipY = at[idx('pelvis')].y;
    // each point: its bones and weights, and where it is along each of them
    const info = [], v = new V3();
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(bind);
      const ws = [];
      for (let k = 0; k < 4; k++) {
        const w = SW.getComponent(i, k); if (w < 1e-4) continue;
        const bn = bones[SI.getComponent(i, k)], p = part(bn), c = CHILD[p] ? idx(CHILD[p] + (/^(neck_01|Head|spine)/.test(CHILD[p]) ? '' : side(bn))) : -1;
        const a = at[idx(bn)], b = c >= 0 ? at[c] : null;
        let t = 0, foot = a;
        if (b) { const ab = new V3().subVectors(b, a), L2 = ab.lengthSq(); t = Math.max(0, Math.min(1, new V3().subVectors(v, a).dot(ab) / L2)); foot = a.clone().addScaledVector(ab, t); }
        ws.push({ p, w, t, foot, bone: bn });
      }
      info.push({ ws, dy: v.y - hipY, v: v.clone() });
    }
    // slim: each point drawn in toward the nearest point on its bones
    const S = { ...SLIM[sex] };
    for (const p of Object.keys(S)) {
      const trunk = /spine|pelvis/.test(p), limb = /arm|thigh|calf/.test(p);
      if (trunk || limb) S[p] *= build === 'heavy' ? (trunk ? 1.2 : 1.12) : build === 'slim' ? (trunk ? 0.9 : 0.92) : 1;
    }
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(bind);
      const out = new V3(); let tw = 0;
      for (const { p, w, foot } of info[i].ws) { const k = S[p] || 1; out.addScaledVector(foot.clone().add(v.clone().sub(foot).multiplyScalar(k)), w); tw += w; }
      if (tw > 0) { out.divideScalar(tw).applyMatrix4(inv); P.setXYZ(i, out.x, out.y, out.z); }   // (setXYZ: the points may be interleaved with the rest)
    }
    P.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere();
    // round the head: each point's height above the head's middle, and how far round to the face it is (1 front, -1 back)
    const hb = new THREE.Box3(); info.forEach(inf => { const m = inf.ws.reduce((a, b) => (b.w > a.w ? b : a), inf.ws[0]); if (m && m.p === 'Head' && m.w > 0.9) hb.expandByPoint(inf.v); });
    const hc = hb.getCenter(new V3());
    for (const inf of info) { const d = new V3(inf.v.x - hc.x, 0, inf.v.z - hc.z); inf.h = { y: inf.v.y - hc.y, f: d.length() > 1e-4 ? d.z / d.length() : 0 }; }
    body.material.normalScale = new THREE.Vector2(0.45, 0.45);   // (the painted muscles, softened)
    const chestDy = at[idx('spine_03')].y - hipY + 0.07;
    return { sex, build, chestDy, hipY, scene, body, brows, eyes, info, layers: {}, cover: {}, bodies: {}, headInv: new THREE.Matrix4().copy(sk.boneInverses[idx('Head')]) };
  }

  // ---- a garment's layer: the body's triangles it covers, cut along the hem, pushed out from the skin and smoothed
  function layer(T, kind) {
    if (T.layers[kind]) return T.layers[kind];
    const G = GARMENTS[kind], g = T.body.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
    const cov = T.cover[kind] = T.info.map(({ ws, dy, h, v }) => { let c = 0, tw = 0; for (const { p, w, t } of ws) { c += w * G.cover(p, t, dy, h, v); tw += w; } return tw ? c / tw - 0.5 : -0.5; });
    const verts = [], map = new Map(), out = [];
    const vert = i => { if (!map.has(i)) { map.set(i, verts.length); verts.push(src(i)); } return map.get(i); };
    const src = i => {   // (the pack's weights are stored as fractions of 255; an unused slot points at no bone)
      const w = [0, 1, 2, 3].map(k => [SI.getComponent(i, k), SW.getComponent(i, k)]), sum = w.reduce((s, x) => s + x[1], 0) || 1;
      const inf = T.info[i], main = inf.ws.reduce((a, b) => (b.w > a.w ? b : a), inf.ws[0] || { p: '' });
      return { p: new V3().fromBufferAttribute(P, i), n: new V3().fromBufferAttribute(N, i), u: [U.getX(i), U.getY(i)], w: w.map(([k, x]) => x > 0 ? [k, x / sum] : [0, 0]), part: main.p, bone: main.bone, t: main.t, foot: main.foot, dy: inf.dy };
    };
    const cut = (a, b) => {   // the hem: where the cover crosses one half along the edge a-b
      const key = a < b ? a + ',' + b : b + ',' + a; if (map.has(key)) return map.get(key);
      const t = cov[a] / (cov[a] - cov[b]), A = src(a), B = src(b), w = new Map();
      for (const [k, x] of A.w) w.set(k, (w.get(k) || 0) + x * (1 - t));
      for (const [k, x] of B.w) w.set(k, (w.get(k) || 0) + x * t);
      const top = [...w].sort((x, y) => y[1] - x[1]).slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0) || 1;
      while (top.length < 4) top.push([0, 0]);
      map.set(key, verts.length);
      verts.push({ p: A.p.clone().lerp(B.p, t), n: A.n.clone().lerp(B.n, t).normalize(), u: [lerp(A.u[0], B.u[0], t), lerp(A.u[1], B.u[1], t)], w: top.map(([k, x]) => [k, x / sum]), hem: true, part: A.part, bone: A.bone, t: A.t, foot: A.foot, dy: lerp(A.dy, B.dy, t) });
      return verts.length - 1;
    };
    const I = g.index.array;
    for (let f = 0; f < I.length; f += 3) {
      const tri = [I[f], I[f + 1], I[f + 2]], s = tri.map(i => cov[i] >= 0);
      if (!s[0] && !s[1] && !s[2]) continue;
      if (s[0] && s[1] && s[2]) { out.push(vert(tri[0]), vert(tri[1]), vert(tri[2])); continue; }
      const poly = [];
      for (let k = 0; k < 3; k++) { const a = tri[k], b = tri[(k + 1) % 3]; if (s[k]) poly.push(vert(a)); if (s[k] !== s[(k + 1) % 3]) poly.push(cut(a, b)); }
      for (let k = 1; k + 1 < poly.length; k++) out.push(poly[0], poly[k], poly[k + 1]);
    }
    // welded by position (the body's UV seams split its points): the smoothing and the normals see one surface
    const key = p => `${Math.round(p.x * 2e3)},${Math.round(p.y * 2e3)},${Math.round(p.z * 2e3)}`, weld = new Map(), wid = verts.map(v => { const k = key(v.p); if (!weld.has(k)) weld.set(k, weld.size); return weld.get(k); });
    const W = weld.size, wp = Array.from({ length: W }, () => new V3()), wn = Array.from({ length: W }, () => new V3()), cnt = new Array(W).fill(0), edge = Array.from({ length: W }, () => new Set()), hem = new Array(W).fill(false);
    const wv = new Array(W);
    verts.forEach((v, i) => { wp[wid[i]].add(v.p); wn[wid[i]].add(v.n); cnt[wid[i]]++; if (v.hem) hem[wid[i]] = true; wv[wid[i]] = v; });
    for (let i = 0; i < W; i++) { wp[i].divideScalar(cnt[i]); wn[i].normalize(); wp[i].addScaledVector(wn[i], G.off); }
    if (G.drape) drape(T, wp, wv);
    if (G.curl) wp.forEach((p, i) => { const q = p.clone().applyMatrix4(T.body.bindMatrix); p.addScaledVector(wn[i], G.curl * (Math.sin(q.x * 210) * Math.sin(q.y * 190) + Math.sin(q.z * 230 + q.x * 90))); });   // (in curls)
    tube(T, wp, wv, G.tube || 0.9);
    if (G.sole) { let lo = Infinity; for (const p of wp) lo = Math.min(lo, p.y); for (const p of wp) if (p.y < lo + 0.025) p.y = lo + Math.max(0, p.y - lo) * 0.3; }   // (a flat sole)
    for (let f = 0; f < out.length; f += 3) for (let k = 0; k < 3; k++) { const a = wid[out[f + k]], b = wid[out[f + (k + 1) % 3]]; edge[a].add(b); edge[b].add(a); }
    for (let it = 0; it < G.smooth * 2; it++) {   // (the muscles smoothed away under the cloth, without shrinking it: Taubin's way; the hem stays put)
      const k = it % 2 ? -0.53 : 0.5;
      const nx = wp.map((p, i) => {   // (a hem point is smoothed along the hem only, so it runs clean, not frayed)
        const nb = hem[i] ? [...edge[i]].filter(j => hem[j]) : [...edge[i]]; if (!nb.length) return p;
        const m = new V3(); for (const j of nb) m.add(wp[j]); return p.clone().lerp(m.divideScalar(nb.length), k);
      });
      for (let i = 0; i < W; i++) wp[i].copy(nx[i]);
    }
    const fn = Array.from({ length: W }, () => new V3()), e1 = new V3(), e2 = new V3();
    for (let f = 0; f < out.length; f += 3) { const [a, b, c] = [wid[out[f]], wid[out[f + 1]], wid[out[f + 2]]]; e1.subVectors(wp[b], wp[a]); e2.subVectors(wp[c], wp[a]); const fnorm = e1.cross(e2); fn[a].add(fnorm); fn[b].add(fnorm); fn[c].add(fnorm); }
    const geo = new THREE.BufferGeometry(), n = verts.length, pa = new Float32Array(n * 3), na = new Float32Array(n * 3), ua = new Float32Array(n * 2), ia = new Uint16Array(n * 4), wa = new Float32Array(n * 4);
    verts.forEach((v, i) => { wp[wid[i]].toArray(pa, i * 3); fn[wid[i]].clone().normalize().toArray(na, i * 3); ua[i * 2] = v.u[0]; ua[i * 2 + 1] = v.u[1]; v.w.forEach(([k, x], j) => { ia[i * 4 + j] = k; wa[i * 4 + j] = x; }); });
    geo.setAttribute('position', new THREE.BufferAttribute(pa, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(na, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(ua, 2));
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(ia, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(wa, 4)); geo.setIndex(out);
    geo.computeBoundingSphere();
    return (T.layers[kind] = keep(geo));
  }

  // a top hangs from the chest: below it, the cloth doesn't follow the waist in (seen from above, each point is
  // pushed out toward the chest's outline in its direction)
  function drape(T, wp, wv) {
    const bind = T.body.bindMatrix, inv = T.body.bindMatrixInverse, torso = i => wv[i] && /spine|pelvis/.test(wv[i].part), B = 48;
    const P = wp.map(p => p.clone().applyMatrix4(bind));
    const chest = T.chestDy, band = []; for (let i = 0; i < P.length; i++) if (torso(i) && Math.abs(wv[i].dy - chest) < 0.05) band.push(i);
    if (!band.length) return;
    const zc = band.reduce((s, i) => s + P[i].z, 0) / band.length, rmax = new Array(B).fill(0), bin = p => Math.floor(((Math.atan2(p.z - zc, p.x) / Math.PI + 1) / 2) * B) % B;
    for (const i of band) { const b = bin(P[i]); rmax[b] = Math.max(rmax[b], Math.hypot(P[i].x, P[i].z - zc)); }
    for (let b = 0; b < B; b++) if (!rmax[b]) rmax[b] = Math.max(rmax[(b + B - 1) % B], rmax[(b + 1) % B]);
    const k = T.sex === 'f' ? 0.9 : 0.97;
    for (let i = 0; i < P.length; i++) {
      if (!torso(i) || wv[i].dy >= chest) continue;
      const p = P[i], r = Math.hypot(p.x, p.z - zc), want = rmax[bin(p)] * k * lerp(0.94, 1, sstep(0, chest, wv[i].dy));
      if (r < want && r > 1e-4) { const s = lerp(1, want / r, 0.85); p.x *= s; p.z = zc + (p.z - zc) * s; wp[i].copy(p.applyMatrix4(inv)); }
    }
  }

  // shoes: a last lofted from heel to toe (sneaker, dress shoe or boot) with its sole, on the foot bone
  const SHOE = { sneaker: { h: 0.075, w: 0.05, sole: 0.028, collar: 0.1 }, dress: { h: 0.06, w: 0.046, sole: 0.018, collar: 0.085 }, boot: { h: 0.075, w: 0.054, sole: 0.03, collar: 0.2 },
    flat: { h: 0.045, w: 0.044, sole: 0.012, collar: 0.06 }, heel: { h: 0.05, w: 0.042, sole: 0.014, collar: 0.07, heel: 0.06 } };
  function shoeGeo(T, kind, s2) {
    const key = `shoe.${T.sex}.${kind}.${s2}`; if (T.layers[key]) return T.layers[key];
    const sk = T.body.skeleton, B = n => new V3().setFromMatrixPosition(new THREE.Matrix4().copy(sk.boneInverses[sk.bones.findIndex(b => b.name === n)]).invert());
    const ankle = B('foot' + s2), ball = B('ball' + s2), fwd = new V3(ball.x - ankle.x, 0, ball.z - ankle.z).normalize(), right = new V3(-fwd.z, 0, fwd.x);
    const S = SHOE[kind] || SHOE.sneaker, L0 = -0.07, L1 = new V3(ball.x - ankle.x, 0, ball.z - ankle.z).length() + 0.075, ground = Math.min(0, ball.y - 0.035);
    const ring = (t, grow, top, bot) => {   // a cross-section t of the way from heel to toe
      const d = lerp(L0, L1, t), w = (S.w + grow) * (t < 0.25 ? lerp(0.78, 1, t / 0.25) : t > 0.8 ? lerp(1, 0.55, (t - 0.8) / 0.2) : 1);
      const ht = (t < 0.45 ? S.collar : lerp(S.collar, S.h * 0.55, sstep(0.45, 1, t))) * (t > 0.9 ? lerp(1, 0.5, (t - 0.9) / 0.1) : 1) + top;
      const c = new V3(ankle.x, ground, ankle.z).addScaledVector(fwd, d);
      return Array.from({ length: 14 }, (_, j) => { const a = j / 14 * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); return c.clone().addScaledVector(right, w * Math.sign(x) * Math.pow(Math.abs(x), 0.6)).add(new V3(0, y > 0 ? bot + (ht - bot) * Math.pow(y, 0.7) : bot * (1 + y), 0)); });
    };
    const loft = (grow, top, bot, n = 12) => {
      const rows = Array.from({ length: n + 1 }, (_, i) => ring(i / n, grow, top, bot)), pos = [], idx = [];
      const end = (r, c) => { const m = r.reduce((a, p) => a.add(p), new V3()).divideScalar(r.length); return [m, ...r]; };
      rows.forEach(r => r.forEach(p => pos.push(p.x, p.y, p.z)));
      for (let i = 0; i < n; i++) for (let j = 0; j < 14; j++) { const a = i * 14 + j, b = i * 14 + (j + 1) % 14; idx.push(a, a + 14, b, b, a + 14, b + 14); }
      for (const [ri, flip] of [[0, true], [n, false]]) { const base = pos.length / 3, m = end(rows[ri])[0]; pos.push(m.x, m.y, m.z); for (let j = 0; j < 14; j++) { const a = ri * 14 + j, b = ri * 14 + (j + 1) % 14; if (flip) idx.push(base, b, a); else idx.push(base, a, b); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
    };
    const toBone = new THREE.Matrix4().copy(sk.boneInverses[sk.bones.findIndex(b => b.name === 'foot' + s2)]);
    const upper = loft(0, 0, S.sole).applyMatrix4(toBone), sole = loft(0.004, -(S.collar - S.sole) + 0.0001, 0).applyMatrix4(toBone);
    return (T.layers[key] = { upper: keep(upper), sole: keep(sole) });
  }

  // sleeves and trouser legs hang as tubes: each point pushed out toward the widest the limb gets at that point along it
  function tube(T, wp, wv, k) {
    const bind = T.body.bindMatrix, inv = T.body.bindMatrixInverse, limb = /^(upperarm|lowerarm|thigh|calf)$/, rmax = new Map(), key = v => v.bone + '.' + Math.min(9, Math.floor(v.t * 10));
    const P = wp.map(p => p.clone().applyMatrix4(bind)), r = (i) => P[i].distanceTo(wv[i].foot);
    for (let i = 0; i < P.length; i++) { const v = wv[i]; if (v && limb.test(v.part) && v.foot) rmax.set(key(v), Math.max(rmax.get(key(v)) || 0, r(i))); }
    for (let i = 0; i < P.length; i++) {
      const v = wv[i]; if (!v || !limb.test(v.part) || !v.foot) continue;
      const d = r(i), want = rmax.get(key(v)) * k;
      if (d < want && d > 1e-4) { P[i].sub(v.foot).multiplyScalar(lerp(1, want / d, 0.8)).add(v.foot); wp[i].copy(P[i].applyMatrix4(inv)); }
    }
  }

  // where the game's head (Models' hats are built round it: its center, facing -z, A wide) sits on this head bone
  function headFrame(T) {
    if (T.headFrame) return T.headFrame;
    const g = T.body.geometry, P = g.attributes.position, box = new THREE.Box3(), v = new V3();
    T.info.forEach((inf, i) => { const m = inf.ws.reduce((a, b) => (b.w > a.w ? b : a), inf.ws[0]); if (m && m.p === 'Head' && m.w > 0.9) box.expandByPoint(v.fromBufferAttribute(P, i).applyMatrix4(T.body.bindMatrix)); });
    const c = box.getCenter(new V3()), size = box.getSize(new V3()), S = Models.headSpec(T.sex === 'f', 0), k = (size.x / 2) / (S.A + 0.018);
    c.y = box.max.y - S.Bt * k;   // (the crown at the top of the head)
    const M = new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), Math.PI), new V3(k, k, k));
    return (T.headFrame = { M: new THREE.Matrix4().multiplyMatrices(T.headInv, M), S });
  }
  // lettering on a top, front ('f') or back ('b'): its layer's triangles there, a little out, mapped flat like a label
  function printGeo(T, kind, sd) {
    const key = `print.${kind}.${sd}`; if (T.layers[key]) return T.layers[key];
    const L = layer(T, kind), P = L.attributes.position, N = L.attributes.normal, I = L.index.array, bind = T.body.bindMatrix, inv = T.body.bindMatrixInverse;
    const y0 = T.hipY + T.chestDy - (sd === 'f' ? 0.17 : 0.24), y1 = T.hipY + T.chestDy + (sd === 'f' ? 0.08 : 0.1), w = sd === 'f' ? 0.13 : 0.15, front = sd === 'f';
    const W = i => new V3().fromBufferAttribute(P, i).applyMatrix4(bind), inside = p => Math.abs(p.x) < w + 0.02 && p.y > y0 - 0.02 && p.y < y1 + 0.02 && (front ? p.z > 0 : p.z < 0);
    const pos = [], nrm = [], uv = [], si = [], sw = [], A = L.attributes;
    for (let f = 0; f < I.length; f += 3) {
      const tri = [I[f], I[f + 1], I[f + 2]], ps = tri.map(W); if (!ps.every(inside)) continue;
      tri.forEach((i, k) => {
        const n = new V3().fromBufferAttribute(N, i), p = ps[k].clone().addScaledVector(n.clone().transformDirection(bind), 0.0025).applyMatrix4(inv);
        pos.push(p.x, p.y, p.z); nrm.push(n.x, n.y, n.z); const u = (ps[k].x + w) / (2 * w); uv.push(front ? u : 1 - u, (ps[k].y - y0) / (y1 - y0));
        for (let j = 0; j < 4; j++) { si.push(A.skinIndex.getComponent(i, j)); sw.push(A.skinWeight.getComponent(i, j)); }
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    return (T.layers[key] = keep(g));
  }
  // something rigid on a bone: geo built where it goes on the body at rest (meters, the pack's axes: facing +z, left +x)
  function onBone(T, body, bone, geo, mat) {
    const sk = T.body.skeleton, i = sk.bones.findIndex(b => b.name === bone), m = new THREE.Mesh(geo.clone().applyMatrix4(new THREE.Matrix4().copy(sk.boneInverses[i])), mat);
    m.castShadow = true; body.skeleton.getBoneByName(bone).add(m); return m;
  }
  // the front (or back) of the outermost layer at (x, y), at rest
  function surface(T, kinds, x, y, back) {
    let best = null; const v = new V3();
    for (const k of kinds) { const P = layer(T, k).attributes.position; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(T.body.bindMatrix); if (Math.abs(v.x - x) < 0.03 && Math.abs(v.y - y) < 0.03) { const z = back ? -v.z : v.z; if (!best || z > best) best = z; } } }
    return new V3(x, y, back ? -(best || 0.1) : best || 0.1);
  }

  // a skirt (or a dress's, or a coat's tails): a bell round both legs from the waist (top, meters above the hips) to
  // the hem (bottom), flaring out; each point weighted to the hips and, lower down, to the thigh on its side, so a
  // stride swings it
  function skirtGeo(T, top, bottom, flare) {
    const key = `skirt.${top}.${bottom}.${flare}`; if (T.layers[key]) return T.layers[key];
    const g = T.body.geometry, P = g.attributes.position, sk = T.body.skeleton, bi = n => sk.bones.findIndex(b => b.name === n);
    const pel = bi('pelvis'), tl = bi('thigh_l'), tr = bi('thigh_r'), xl = new V3().setFromMatrixPosition(new THREE.Matrix4().copy(sk.boneInverses[tl]).invert()).x;
    const ys = Array.from({ length: 9 }, (_, i) => T.hipY + lerp(top, bottom, i / 8)), R = 24, v = new V3();
    // the body's outline at each height (the hips and both legs together), seen from above
    const out = ys.map(() => ({ x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }));
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(T.body.bindMatrix); const p = T.info[i].ws.reduce((a, b) => (b.w > a.w ? b : a), T.info[i].ws[0]);
      if (!p || !/pelvis|thigh|spine_01/.test(p.p)) continue;
      ys.forEach((y, k) => { if (Math.abs(v.y - y) < 0.03) { const o = out[k]; o.x0 = Math.min(o.x0, v.x); o.x1 = Math.max(o.x1, v.x); o.z0 = Math.min(o.z0, v.z); o.z1 = Math.max(o.z1, v.z); } });
    }
    for (let k = 1; k < out.length; k++) if (!isFinite(out[k].x0)) out[k] = { ...out[k - 1] };
    const pos = [], si = [], sw = [], idx = [];
    ys.forEach((y, k) => {
      const t = k / 8, o = out[Math.min(k, 3)], grow = 0.028 + flare * t + 0.065 * t * t, cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2;
      const rx = Math.max((o.x1 - o.x0) / 2, (out[k].x1 - out[k].x0) / 2) + grow, rz = Math.max((o.z1 - o.z0) / 2, (out[k].z1 - out[k].z0) / 2) + grow * 0.9;
      for (let j = 0; j < R; j++) {
        const a = j / R * Math.PI * 2, x = cx + Math.cos(a) * rx, z = cz + Math.sin(a) * rz;
        new V3(x, y, z).applyMatrix4(T.body.bindMatrixInverse).toArray(pos, pos.length);
        const leg = 0.98 * sstep(0.05, 0.8, t), side = (x - cx) * xl > 0 ? tl : tr;
        si.push(pel, side, 0, 0); sw.push(1 - leg, leg, 0, 0);
      }
    });
    for (let k = 0; k < 8; k++) for (let j = 0; j < R; j++) { const a = k * R + j, b = k * R + (j + 1) % R; idx.push(a, b, a + R, b, b + R, a + R); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); geo.setIndex(idx); geo.computeVertexNormals();
    return (T.layers[key] = keep(geo));
  }

  // Pants beneath a closed coat need only their exposed lower part, just as skin beneath clothes is hidden.
  function underHem(T, kind, bottom) {
    const key = `${kind}.under.${bottom}`; if (T.layers[key]) return T.layers[key];
    const src = layer(T, kind), P = src.attributes.position, I = src.index.array, kept = [], v = new V3();
    const below = Array.from({ length: P.count }, (_, i) => v.fromBufferAttribute(P, i).applyMatrix4(T.body.bindMatrix).y < T.hipY + bottom + 0.04);
    for (let i = 0; i < I.length; i += 3) if (below[I[i]] && below[I[i + 1]] && below[I[i + 2]]) kept.push(I[i], I[i + 1], I[i + 2]);
    const geo = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(src.attributes)) geo.setAttribute(n, a); geo.setIndex(kept);
    return (T.layers[key] = keep(geo));
  }

  // the body without the skin its clothes cover all over (so none of it shows through as they move)
  function bodyUnder(T, kinds, skirtBottom = null) {
    const key = kinds.slice().sort().join(',') + ':' + skirtBottom;
    if (T.bodies[key]) return T.bodies[key];
    const g = T.body.geometry, I = g.index.array, kept = [], covs = kinds.map(k => (layer(T, k), T.cover[k]));
    // As with trousers, hide the skin covered by the skirt so a lifted thigh cannot break through the cloth.
    if (skirtBottom !== null) covs.push(T.info.map(({ dy, ws }) => dy > skirtBottom - 0.04 && ws.some(({ p, w }) => /pelvis|thigh|calf/.test(p) && w > 0.1) ? 1 : 0));
    for (let f = 0; f < I.length; f += 3) if (!covs.some(c => c[I[f]] > 0.12 && c[I[f + 1]] > 0.12 && c[I[f + 2]] > 0.12)) kept.push(I[f], I[f + 1], I[f + 2]);
    const b = new THREE.BufferGeometry();
    for (const [n, a] of Object.entries(g.attributes)) b.setAttribute(n, a);
    b.setIndex(kept); b.boundingSphere = g.boundingSphere;
    return (T.bodies[key] = keep(b));
  }

  // ---- materials, shared by color
  const cache = new Map(), keep = o => { if (o && o.userData) o.userData.shared = true; return o; };   // (kept: Models.dispose never frees these)
  const shared = (k, fn) => { if (!cache.has(k)) cache.set(k, keep(fn())); return cache.get(k); };
  const weave = () => shared('weave', () => {   // a fine cloth weave, as a normal map
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), d = x.createImageData(64, 64);
    for (let y = 0; y < 64; y++) for (let i = 0; i < 64; i++) { const a = Math.sin(i * Math.PI / 2) * 22 + (Math.random() - 0.5) * 18, b = Math.sin(y * Math.PI / 2) * 22 + (Math.random() - 0.5) * 18, o = (y * 64 + i) * 4; d.data[o] = 128 + a; d.data[o + 1] = 128 + b; d.data[o + 2] = 255; d.data[o + 3] = 255; }
    x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 40); return t;
  });
  const curlMap = () => shared('curlmap', () => {   // tight curls, as a normal map
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = 'rgb(128,128,255)'; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 900; i++) { const px = Math.random() * 128, py = Math.random() * 128, r = 2 + Math.random() * 3, g = x.createRadialGradient(px - r / 3, py - r / 3, 0, px, py, r); g.addColorStop(0, 'rgb(90,90,255)'); g.addColorStop(1, 'rgb(170,170,230)'); x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 6.3); x.fill(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 30); return t;
  });
  const cloth = (c, rough = 0.85) => shared(`cloth.${c}.${rough}`, () => new THREE.MeshStandardMaterial({ color: c, roughness: rough, normalMap: weave(), normalScale: new THREE.Vector2(0.35, 0.35) }));
  const REF = new THREE.Color('#e8b896');   // (about the color of the pack's skin)
  const skinMat = (T, c) => shared(`skin.${T.sex}.${c}`, () => {
    const m = T.body.material.clone(), k = new THREE.Color(c);
    m.color.setRGB(Math.min(1.4, k.r / REF.r), Math.min(1.4, k.g / REF.g), Math.min(1.4, k.b / REF.b)); return m;
  });
  const hairMat = c => shared(`hair.${c}`, () => { const m = A.hair.Hair_Long.material.clone(); m.color.set(c).multiplyScalar(1.6); m.side = THREE.DoubleSide; return m; });

  // ---- the hair styles of Models.person, in the pack's
  const HAIR = { short: 'Hair_SimpleParted', side: 'Hair_SimpleParted', slick: 'Hair_SimpleParted', buzz: 'Hair_Buzzed', curly: 'Hair_Buzzed',
    bob: 'Hair_Long', long: 'Hair_Long', pony: 'Hair_Long', fcurly: 'Hair_Long', bun: 'Hair_Buns', pixie: 'Hair_BuzzedFemale' };
  const TOPS = { tee: 'tee', polo: 'tee', scrubs: 'tee', hivis: 'tee', dress: 'tee', blouse: 'tee', shirt: 'long', fleece: 'long', sweater: 'long', hoodie: 'long',
    oilskin: 'jacket', jacket: 'jacket', blazer: 'jacket', cropped: 'jacket', turnout: 'coat', coat: 'coat', rolled: 'rolled' };

  // someone: o is what Models.person / Models.hero take (sex, skin, hair, hairStyle, beard, outfit, top, shirt, pants, shoes...)
  function make(o = {}) {
    if (!A) return null;
    const f = o.sex === 'f', build = /^(slim|heavy)$/.test(o.build) ? o.build : 'avg';
    const T = A[(f ? 'f' : 'm') + (build === 'avg' ? '' : '.' + build)], g = new THREE.Group(), model = THREE.SkeletonUtils.clone(T.scene);
    const height = Math.max(0.94, Math.min(1.06, o.height || 1));
    model.scale.y *= height;
    model.rotation.y = Math.PI;   // (the pack's people face +z; the game's face -z)
    g.add(model);
    let body = null, brows = null, oldEyes = null;
    model.traverse(o2 => { if (o2.isSkinnedMesh) { o2.frustumCulled = false; o2.castShadow = true; if (/brow/i.test(o2.name)) brows = o2; else if (/eye/i.test(o2.name)) oldEyes = o2; else body = o2; } });
    const hairC = o.hair || '#3b2618';
    body.material = skinMat(T, o.skin || '#d9a27c');
    if (brows) brows.material = shared(`brows.${hairC}`, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(hairC).multiplyScalar(0.8), roughness: 0.9 }));
    const outfit = o.outfit || 'shirt', coatBottom = outfit === 'turnout' ? -0.3 : outfit === 'coat' ? -0.45 : null;
    const worn = [], dress = (kind, c, rough) => { worn.push(kind); const s = new THREE.SkinnedMesh(kind === 'pants' && coatBottom !== null ? underHem(T, kind, coatBottom) : layer(T, kind), cloth(c, rough)); s.frustumCulled = false; s.castShadow = true; body.parent.add(s); s.bind(body.skeleton, body.bindMatrix); return s; };
    // clothes: the top (and a vest over it), the trousers or a skirt's shorts, the shoes
    const top = TOPS[outfit] || 'long', outerTop = outfit === 'hivis' || outfit === 'fleece' ? 'vest' : top;
    if (outfit === 'hivis' || outfit === 'fleece') { dress(top, o.shirt || '#2a2d33'); dress('vest', o.top || '#d8f02a', outfit === 'hivis' ? 0.6 : 0.9); }
    else dress(top, o.top || '#2a3a5a', outfit === 'oilskin' ? 0.35 : 0.85);
    if (o.apron) dress('apron', o.apron);
    const skirt = (top2, bottom, flare, c) => { const s2 = new THREE.SkinnedMesh(skirtGeo(T, top2, bottom, flare), shared(`skirtm.${c}`, () => { const m = cloth(c, 0.85).clone(); m.side = THREE.DoubleSide; return m; })); s2.frustumCulled = false; s2.castShadow = true; body.parent.add(s2); s2.bind(body.skeleton, body.bindMatrix); };
    const skirtBottom = o.skirt || outfit === 'dress' ? -(o.hem ? (1 - o.hem) * 0.9 : 0.42) : null;
    if (skirtBottom !== null) { worn.push('shorts'); skirt(0.1, skirtBottom, 0.06, o.skirt || o.top || '#2a2a2e'); }   // (bare legs below: the shorts' skin is hidden)
    else dress(o.shorts ? 'shorts' : 'pants', o.pants || '#2c3e5c', 0.9);
    if (coatBottom !== null) skirt(0.02, coatBottom, 0.04, o.top || '#3a3430');   // (the coat's tails)
    worn.push(o.shoe === 'boot' ? 'boots' : 'shoes');   // (the feet hidden: shoes go on them)
    const shoeKind = SHOE[o.shoe] ? o.shoe : f ? 'flat' : 'dress', shoeC = o.shoes || '#1a1a1c';
    for (const s2 of ['_l', '_r']) {
      const G2 = shoeGeo(T, shoeKind, s2), foot = body.skeleton.getBoneByName('foot' + s2);
      const up = new THREE.Mesh(G2.upper, shared(`shoe.${shoeC}.${shoeKind}`, () => new THREE.MeshStandardMaterial({ color: shoeC, roughness: shoeKind === 'sneaker' || shoeKind === 'boot' ? 0.75 : 0.32 })));
      const so = new THREE.Mesh(G2.sole, shared(`sole.${shoeKind}`, () => new THREE.MeshStandardMaterial({ color: shoeKind === 'sneaker' ? '#ecebe6' : '#1c1a18', roughness: 0.85 })));
      up.castShadow = so.castShadow = true; foot.add(up, so);
    }
    body.geometry = bodyUnder(T, worn, skirtBottom);
    const sideOf = n => { model.updateMatrixWorld(true); const p = new V3(); body.skeleton.getBoneByName(n + '_l').getWorldPosition(p); g.worldToLocal(p); return p.x < 0 ? ['_l', '_r'] : ['_r', '_l']; };
    const [left, right] = sideOf('thigh');   // (the game's left is -x)
    // everyday shoulders: the collarbones shorter (and the arms made their own size again)
    const sk = body.skeleton, narrow = f ? 0.92 : 0.86;
    for (const s2 of ['_l', '_r']) { sk.getBoneByName('clavicle' + s2).scale.setScalar(narrow); sk.getBoneByName('upperarm' + s2).scale.setScalar(1 / narrow); }
    // hair (and a beard) on the head bone
    const head = body.skeleton.getBoneByName('Head'), style = o.hairStyle === 'curly' && f ? 'fcurly' : o.hairStyle || (f ? 'long' : 'short');
    head.scale.x *= [1, 0.95, 1.04][Math.abs(o.face | 0) % 3];
    const lids = shared(`lids.${o.skin}`, () => new THREE.MeshStandardMaterial({ color: o.skin || '#d9a27c', roughness: 0.9 }));
    const eyes = Models.eyeRig(Models.headSpec(f), o.eyes || '#5a3e26', lids, f, true);
    const P = T.eyes.geometry.attributes.position;
    for (let i = 0; i < eyes.length; i++) {
      const box = new THREE.Box3(), v = new V3(), side = i ? -1 : 1;
      for (let j = 0; j < P.count; j++) { v.fromBufferAttribute(P, j).applyMatrix4(T.eyes.bindMatrix); if (v.x * side > 0) box.expandByPoint(v); }
      const radius = (box.max.x - box.min.x) / 2, scale = radius / Models.EYE_R;
      eyes[i].center = box.getCenter(new V3()); eyes[i].radius = radius;
      const frame = new THREE.Group(); frame.matrixAutoUpdate = false;
      frame.matrix.copy(T.headInv).multiply(new THREE.Matrix4().compose(eyes[i].center, new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), Math.PI), new V3(scale, scale, scale)));
      eyes[i].g.position.set(0, 0, 0); eyes[i].g.rotation.y = 0; eyes[i].frame = frame; frame.add(eyes[i].g); head.add(frame);
    }
    oldEyes.removeFromParent();
    if (oldEyes.skeleton !== body.skeleton && oldEyes.skeleton !== brows?.skeleton) oldEyes.skeleton.dispose();
    const wear = name => { const h = A.hair[name]; if (!h) return; const m = new THREE.Mesh(shared(`hairgeo.${f}.${name}`, () => h.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(T.headInv, h.matrixWorld))), hairMat(hairC)); head.add(m); };   // (no shadow on their own face: too coarse up close)
    if ((style === 'curly' || style === 'fcurly') && !(o.hat && !f)) {   // (curls: the pack has none, so they grow out of the scalp)
      const c = new THREE.SkinnedMesh(layer(T, f ? 'curls' : 'curlsShort'), shared(`curls.${hairC}`, () => new THREE.MeshStandardMaterial({ color: hairC, roughness: 1, normalMap: curlMap(), normalScale: new THREE.Vector2(1.2, 1.2) })));
      c.frustumCulled = false; body.parent.add(c); c.bind(body.skeleton, body.bindMatrix);
    } else if (HAIR[style]) wear(o.hat && !f ? 'Hair_Buzzed' : HAIR[style]);   // (under a hat, short hair)
    if (!f && (o.beard === 'full' || o.beard === true || o.beard === 'goatee')) wear('Hair_Beard');
    // a hat (Models' hats, fitted to this head), lettering, and what they carry
    if (o.helmet) {
      const HF = headFrame(T), helmet = new THREE.Group(); helmet.matrixAutoUpdate = false; helmet.matrix.copy(HF.M); head.add(helmet);
      const full = o.helmet === 'motorcycle';
      const shell = new THREE.Mesh(shared(`helmet.${full}`, () => new THREE.SphereGeometry(0.132, 18, 12, 0, Math.PI * 2, 0, Math.PI * (full ? 0.72 : 0.52))), shared('helmet.shell', () => new THREE.MeshStandardMaterial({ color: '#e8e8eb', roughness: 0.3, metalness: 0.15 })));
      shell.scale.set(1, 1.08, 1.1); shell.position.y = 0.035; helmet.add(shell);
      if (full) {
        const visor = new THREE.Mesh(shared('helmet.visor', () => new THREE.SphereGeometry(0.135, 16, 8, Math.PI * 1.18, Math.PI * 0.64, Math.PI * 0.38, Math.PI * 0.25)), shared('helmet.visor.mat', () => new THREE.MeshStandardMaterial({ color: '#182330', roughness: 0.15, metalness: 0.45 })));
        visor.position.y = 0.035; visor.scale.z = 1.11; helmet.add(visor);
      }
    }
    if (o.glasses) {
      const frame = new THREE.Group(); frame.matrixAutoUpdate = false; frame.matrix.copy(T.headInv); head.add(frame);
      const mat = shared(`glasses.${o.glasses}`, () => new THREE.MeshStandardMaterial({ color: typeof o.glasses === 'string' ? o.glasses : '#28292c', roughness: 0.4, metalness: 0.25 }));
      for (const eye of eyes) {
        const { center: c, radius: r } = eye, side = Math.sign(c.x), z = c.z + r * 1.6;
        const ring = new THREE.Mesh(shared('glasses.rim', () => new THREE.TorusGeometry(1, 0.09, 5, 16)), mat);
        ring.scale.set(r * 1.65, r * 1.2, r * 1.5); ring.position.set(c.x, c.y, z); frame.add(ring);
        const arm = new THREE.Mesh(shared('glasses.arm', () => new THREE.BoxGeometry(0.003, 0.003, 0.095)), mat);
        arm.position.set(c.x + side * (r * 1.65 + 0.012), c.y, z - 0.04); arm.rotation.y = -side * 0.25; frame.add(arm);
      }
      const eye = eyes[0], bridge = new THREE.Mesh(shared('glasses.bridge', () => new THREE.BoxGeometry(0.018, 0.003, 0.014)), mat);
      bridge.position.set(0, eye.center.y, eye.center.z + eye.radius * 1.6 + 0.005); frame.add(bridge);
    }
    if (o.hat) {
      const HF = headFrame(T), M = {
        hat: shared(`hat.${o.hat.kind}.${o.hat.c}`, () => new THREE.MeshStandardMaterial({ color: o.hat.c, roughness: { hardhat: 0.3, fire: 0.25, knit: 1, cap: 0.9 }[o.hat.kind] || 0.8, side: THREE.DoubleSide })),
        hatdark: shared('hatdark', () => new THREE.MeshStandardMaterial({ color: '#121214', roughness: 0.22, side: THREE.DoubleSide })),
        metal: shared('metal', () => new THREE.MeshStandardMaterial({ color: '#d8c8a0', metalness: 0.85, roughness: 0.25 })), shield: Models.shieldMat(o.hat.num || 1, o.hat.shield || '#141416') };
      const hg = new THREE.Group(); hg.matrixAutoUpdate = false; hg.matrix.copy(HF.M); head.add(hg);
      for (const [slot, geo] of Object.entries(Models.hatGeo(HF.S, o.hat.kind))) { const m = new THREE.Mesh(geo, M[slot] || M.hat); hg.add(m); }
      if (/Long|Buns/.test(HAIR[style] || '')) hg.scale.setScalar(1.06), hg.matrix.multiply(new THREE.Matrix4().makeScale(1.06, 1.06, 1.06));   // (over a head of hair)
    }
    if (o.print) for (const sd of ['f', 'b']) if (o.print[sd]) {
      const s3 = new THREE.SkinnedMesh(printGeo(T, outerTop, sd), Models.printMat(o.print[sd])); s3.frustumCulled = false; body.parent.add(s3); s3.bind(body.skeleton, body.bindMatrix);
    }
    const kit = (o.kit || []).filter(Boolean), metal = () => shared('metal', () => new THREE.MeshStandardMaterial({ color: '#d8c8a0', metalness: 0.85, roughness: 0.25 })), black = () => shared('kitblack', () => new THREE.MeshStandardMaterial({ color: '#18181a', roughness: 0.5 }));
    const chestY = T.hipY + T.chestDy;
    if (kit.includes('badge')) { const p = surface(T, [outerTop], 0.08, chestY - 0.04); onBone(T, body, 'spine_03', new THREE.CircleGeometry(0.024, 6).rotateZ(Math.PI / 2).translate(p.x, p.y, p.z + 0.004), metal()); }
    if (kit.includes('radio')) { const p = surface(T, [outerTop], 0.1, chestY + 0.07); onBone(T, body, 'spine_03', new THREE.BoxGeometry(0.035, 0.055, 0.025).translate(p.x, p.y, p.z + 0.012), black()); }
    if (kit.includes('duty') || kit.includes('tool')) {   // a heavy belt round the hips, with a holster or tool pouches
      const duty = kit.includes('duty'), mat = duty ? black() : shared('kitleather', () => new THREE.MeshStandardMaterial({ color: '#5a3822', roughness: 0.5 })), y = T.hipY + 0.07;
      const f0 = surface(T, ['pants'], 0, y), b0 = surface(T, ['pants'], 0, y, true), zc = (f0.z + b0.z) / 2, rz = (f0.z - b0.z) / 2 + 0.012;
      let rx = 0; const P = layer(T, 'pants').attributes.position, v = new V3(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(T.body.bindMatrix); if (Math.abs(v.y - y) < 0.02) rx = Math.max(rx, Math.abs(v.x)); }
      onBone(T, body, 'pelvis', new THREE.CylinderGeometry(1, 1, 0.05, 20, 1, true).scale(rx + 0.012, 1, rz).translate(0, y, zc), mat);
      if (duty) onBone(T, body, 'pelvis', new THREE.BoxGeometry(0.045, 0.17, 0.075).translate(-(rx + 0.03), y - 0.07, zc), mat);
      else for (const sx of [-1, 1]) onBone(T, body, 'pelvis', new THREE.BoxGeometry(0.06, 0.14, 0.11).translate(sx * (rx + 0.02), y - 0.07, zc + 0.03), mat);
    }
    if (kit.includes('pack')) { const p = surface(T, [outerTop], 0, chestY - 0.06, true); onBone(T, body, 'spine_03', new THREE.SphereGeometry(1, 12, 8).scale(0.15, 0.2, 0.075).translate(0, p.y, p.z - 0.06), cloth(o.pack || '#2a2d33', 0.8)); }
    if (kit.includes('briefcase')) onBone(T, body, 'hand' + right.replace('_', '_'), new THREE.BoxGeometry(0.4, 0.29, 0.075).translate(0, -0.17, 0).applyMatrix4(new THREE.Matrix4().makeTranslation(...new V3().setFromMatrixPosition(new THREE.Matrix4().copy(T.body.skeleton.boneInverses[T.body.skeleton.bones.findIndex(b => b.name === 'hand' + right)]).invert()).toArray())).translate(0, -0.03, 0), shared('case', () => new THREE.MeshStandardMaterial({ color: '#2a1e16', roughness: 0.45 })));
    if (kit.includes('coffee')) { const h = new V3().setFromMatrixPosition(new THREE.Matrix4().copy(T.body.skeleton.boneInverses[T.body.skeleton.bones.findIndex(b => b.name === 'hand' + left)]).invert()); onBone(T, body, 'hand' + left, new THREE.CylinderGeometry(0.042, 0.033, 0.14, 12).translate(h.x, h.y - 0.06, h.z + 0.04), shared('cup', () => new THREE.MeshStandardMaterial({ color: '#f2efe8', roughness: 0.6 }))); }
    // the handles the game poses people by: each turns its bone, on top of the animation
    const rig = [], handle = (bone, parentFrame) => {
      const b = body.skeleton.getBoneByName(bone), h = new THREE.Group(), align = new THREE.Group();
      b.add(align); align.add(h); rig.push({ b, h, align, clipQ: b.quaternion.clone().normalize(), clipP: b.position.clone(), restQ: b.quaternion.clone().normalize(), restP: b.position.clone(), neutralLeg: /^(pelvis|thigh|calf|foot)/.test(bone), pw: null }); return h;
    };
    const legs = [handle('thigh' + left), handle('thigh' + right)], knees = [handle('calf' + left), handle('calf' + right)];
    const arms = [handle('upperarm' + left), handle('upperarm' + right)], elbows = [handle('lowerarm' + left), handle('lowerarm' + right)];
    const hips = handle('pelvis'), headH = handle('Head'), torso = handle('spine_01'), feet = [handle('foot' + left), handle('foot' + right)];
    const footHeight = [left, right].map(s => new V3().setFromMatrixPosition(new THREE.Matrix4().copy(T.body.skeleton.boneInverses[T.body.skeleton.bones.findIndex(b => b.name === 'foot' + s)]).invert()).y);
    // each bone's parent's frame at rest, seen from the person (the game's axes): the handles' turns are made in it
    model.updateMatrixWorld(true); g.updateMatrixWorld(true);
    const gInv = new THREE.Quaternion().setFromRotationMatrix(g.matrixWorld).invert();
    for (const r of rig) {
      const pq = new THREE.Quaternion(); r.b.parent.getWorldQuaternion(pq); r.pw = gInv.clone().multiply(pq); r.pwInv = r.pw.clone().invert();
      const bq = new THREE.Quaternion(); r.b.getWorldQuaternion(bq); r.base = gInv.clone().multiply(bq).invert(); r.align.quaternion.copy(r.base);
    }
    const fingers = sk.bones.filter(b => /^(index|middle|ring|pinky|thumb)_0[123]_[lr]$/.test(b.name)).map(b => ({ b, rest: b.quaternion.clone().normalize(), clip: b.quaternion.clone().normalize() }));
    const mixer = new THREE.AnimationMixer(model), acts = {};
    for (const [k, c] of Object.entries(A.clips)) {
      const a = acts[k] = mixer.clipAction(c);
      if (/^Hit_|^Death01$/.test(k)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    }
    // culled like anything else (off screen, not drawn): one roomy sphere round the body at rest, worked out once per
    // body and shared by every layer, so a stride, a wave or a fall stays inside it
    if (!T.sphere) { body.skeleton.update(); body.computeBoundingSphere(); T.sphere = body.boundingSphere.clone(); T.sphere.radius *= 1.5; }
    model.traverse(o2 => { if (o2.isSkinnedMesh) { o2.frustumCulled = true; o2.boundingSphere = T.sphere; } });
    g.userData = { human: true, sex: f ? 'f' : 'm', build, height, hipHeight: T.hipY * height, wardrobe: { ...o }, legs, knees, arms, elbows, feet, footHeight, hips, head: headH, torso, rig, fingers, handBones: [left, right].map(s => sk.getBoneByName('hand' + s)), palmBones: [left, right].map(s => sk.getBoneByName('middle_01' + s)), mixer, acts, clip: null, gait: 0, eyes, blink: 1 + Math.random() * 3, look: 0, hat: o.hat?.kind || null, kit, model };
    play(g, 'Idle_Loop', 0);
    tick(g, 0); g.updateMatrixWorld(true);
    return g;
  }

  function play(g, name, fade = 0.25, speed = 1, restart = false) {
    const u = g.userData, a = u.acts[name]; if (!a) return;
    a.setEffectiveTimeScale(speed);
    if (u.clip === name && !restart) return;
    const old = u.acts[u.clip];
    a.reset().setEffectiveWeight(1).play(); if (old && old !== a && fade > 0) a.crossFadeFrom(old, fade, false); else if (old && old !== a) old.stop();
    u.clip = name;
  }
  // every frame for anyone in sight: the clip for their pace (u.gait, m/s; u.pose: a clip to hold instead), then the
  // game's handles on top
  function tick(g, dt) {
    const u = g.userData; if (!u.human) return;
    if (dt > 0 && u.eyes.some(e => e.frame.visible)) Models.faceTick(g, dt);
    for (const r of u.rig) { r.b.quaternion.copy(r.clipQ); r.b.position.copy(r.clipP); }
    for (const f of u.fingers) f.b.quaternion.copy(f.clip);
    const s = u.manual ? 0 : u.gait || 0;
    if (u.scrub) { play(g, u.scrub.name, 0.09, 0); const a = u.acts[u.scrub.name]; a.time = Math.max(0, Math.min(0.999, u.scrub.k)) * a.getClip().duration; }   // (a motion held at one moment of it: k, 0 to 1)
    else if (u.pose) play(g, u.pose);
    else if (s < 0.2) play(g, 'Idle_Loop', 0.18);
    else if (s < 2.1) play(g, 'Walk_Loop', 0.18, Math.max(0.8, s / 1.35));   // (never slower than people really step, or it looks like slow motion)
    else if (s < 5) play(g, 'Jog_Fwd_Loop', 0.18, Math.max(1, s / 3.3));
    else play(g, 'Sprint_Loop', 0.18, Math.max(1, s / 6));
    // Special gameplay poses need a still standing base, rather than a fading stride underneath them.
    if (u.manual && !u.pose && !u.manualLast) { for (const a of Object.values(u.acts)) if (a !== u.acts.Idle_Loop) a.stop(); u.acts.Idle_Loop.reset().stopFading().setEffectiveWeight(1).play(); }
    u.manualLast = !!(u.manual && !u.pose);
    u.mixer.update(u.manualLast ? 0 : dt);
    for (const f of u.fingers) { f.clip.copy(f.b.quaternion).normalize(); if (!u.manual && !u.pose) f.b.quaternion.slerp(f.rest, 0.72); }
    if (/^Hit_/.test(u.pose || '') && u.acts[u.pose].time >= u.acts[u.pose].getClip().duration) u.pose = null;
    for (const r of u.rig) {
      r.clipQ.copy(r.b.quaternion).normalize(); r.clipP.copy(r.b.position); r.b.quaternion.copy(r.clipQ);
      if (u.manualLast && r.neutralLeg) { r.b.quaternion.copy(r.restQ); r.b.position.copy(r.restP); }
      const h = r.h.quaternion;
      if (h.x === 0 && h.y === 0 && h.z === 0) { r.align.quaternion.copy(r.base); continue; }
      Q.copy(r.pwInv).multiply(h).multiply(r.pw);   // (the handle's turn, made in the bone's parent's frame)
      r.b.quaternion.premultiply(Q).normalize();
      r.align.quaternion.copy(r.base).multiply(Q2.copy(h).invert());   // (what hangs on a handle doesn't turn twice)
    }
    if (u.manual && !u.pose && u.handTargets) fitHands(g);
  }

  function posed(g, dt, distance) {
    const u = g?.userData; if (!u?.human || !g.visible) return;
    if (distance !== undefined) { u.model.visible = distance < 55; for (const e of u.eyes) e.frame.visible = distance < 25; }
    if (!u.model.visible) return;
    u.manual = u.rig.some(r => r.h.rotation.x || r.h.rotation.y || r.h.rotation.z);
    tick(g, dt);
  }

  // Two-bone arm fitting keeps palms on moving controls without stretching the model's limbs.
  const IK = Object.fromEntries(['a', 'b', 'c', 'target', 'axis', 'pole', 'elbow', 'end', 'from', 'to', 'tmp'].map(k => [k, new V3()]));
  const gripMatrix = new THREE.Matrix4(), aimDelta = new THREE.Quaternion(), aimParent = new THREE.Quaternion(), aimWorld = new THREE.Quaternion();
  function palm(g, i, out) { const u = g.userData; u.handBones[i].getWorldPosition(out); u.palmBones[i].getWorldPosition(IK.tmp); return out.lerp(IK.tmp, 0.5); }
  function aim(bone, from, to) {
    if (from.lengthSq() < 1e-10 || to.lengthSq() < 1e-10) return;
    aimDelta.setFromUnitVectors(from.normalize(), to.normalize());
    bone.getWorldQuaternion(aimWorld).normalize(); bone.parent.getWorldQuaternion(aimParent).normalize();
    bone.quaternion.copy(aimParent.invert().multiply(aimDelta).multiply(aimWorld)).normalize();
    bone.updateWorldMatrix(false, true);
  }
  function fitHands(g) {
    const u = g.userData; g.updateMatrixWorld(true);
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 2; i++) {
      if (!u.handTargets[i]) continue;
      const arm = u.arms[i].parent.parent, elbow = u.elbows[i].parent.parent;
      arm.getWorldPosition(IK.a); elbow.getWorldPosition(IK.b); palm(g, i, IK.c);
      IK.target.copy(u.handTargets[i]).applyMatrix4(g.matrixWorld); IK.axis.subVectors(IK.target, IK.a);
      const d = IK.axis.length(), l1 = IK.a.distanceTo(IK.b), l2 = IK.b.distanceTo(IK.c);
      if (d < 1e-5 || l1 < 1e-5 || l2 < 1e-5) continue;
      IK.axis.divideScalar(d);
      const reach = Math.max(Math.abs(l1 - l2) + 0.001, Math.min(l1 + l2 - 0.001, d));
      IK.end.copy(IK.a).addScaledVector(IK.axis, reach);
      IK.pole.set(i ? 0.3 : -0.3, -0.4, 0.1).transformDirection(g.matrixWorld);
      IK.pole.addScaledVector(IK.axis, -IK.pole.dot(IK.axis));
      if (IK.pole.lengthSq() < 1e-6) IK.pole.set(1, 0, 0).cross(IK.axis);
      IK.pole.normalize();
      const along = (l1 * l1 + reach * reach - l2 * l2) / (2 * reach), bend = Math.sqrt(Math.max(0, l1 * l1 - along * along));
      IK.elbow.copy(IK.a).addScaledVector(IK.axis, along).addScaledVector(IK.pole, bend);
      aim(arm, IK.from.subVectors(IK.b, IK.a), IK.to.subVectors(IK.elbow, IK.a));
      elbow.getWorldPosition(IK.b); palm(g, i, IK.c);
      aim(elbow, IK.from.subVectors(IK.c, IK.b), IK.to.subVectors(IK.end, IK.b));
    }
  }
  function hands(g, owner, points) {
    const u = g.userData; if (!u.human) return;
    if (!points) { u.handTargets = null; return; }
    g.updateWorldMatrix(true, false); owner.updateWorldMatrix(true, false);
    gripMatrix.copy(g.matrixWorld).invert().multiply(owner.matrixWorld);
    u.handTargets ||= [null, null];
    for (let i = 0; i < 2; i++) u.handTargets[i] = points[i] ? (u.handTargets[i] || new V3()).fromArray(points[i]).applyMatrix4(gripMatrix) : null;
  }

  function resetPose(g) {
    const u = g.userData; if (!u.human) return;
    u.handTargets = null;
    for (const r of u.rig) r.h.rotation.set(0, 0, 0);
  }

  // done with someone: their animations stopped, their skeleton's bone texture freed (the rest is Models.dispose's)
  function dispose(g) {
    const u = g.userData; if (!u.human || u.disposed) return;
    u.disposed = true;
    u.mixer.stopAllAction(); u.mixer.uncacheRoot(u.model);
    const seen = new Set(); u.model.traverse(o => { if (o.isSkinnedMesh && !seen.has(o.skeleton)) { seen.add(o.skeleton); o.skeleton.dispose(); } });
  }

  const _debugHead = sx => { const T = A[sx]; headFrame(T); const g = T.body.geometry, P = g.attributes.position, box = new THREE.Box3(), v = new V3(); T.info.forEach((inf, i) => { const m = inf.ws.reduce((a, b) => (b.w > a.w ? b : a), inf.ws[0]); if (m && m.p === 'Head' && m.w > 0.9) box.expandByPoint(v.fromBufferAttribute(P, i).applyMatrix4(T.body.bindMatrix)); }); const hb = new V3().setFromMatrixPosition(new THREE.Matrix4().copy(T.headInv).invert()); return { min: box.min.toArray().map(x => +x.toFixed(3)), max: box.max.toArray().map(x => +x.toFixed(3)), headBone: hb.toArray().map(x => +x.toFixed(3)) }; };
  return { _debugHead, load, make, tick, posed, hands, play, resetPose, dispose, get ready() { return !!A; }, GARMENTS };
})();
