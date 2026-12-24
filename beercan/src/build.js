// What's built on the key in the renderings: the fishbone dock, the boardwalk through the trees, the two-story lookout,
// the shade roof, the beach pavilion, the big blue water slide, the helipad, thatched umbrellas and the marker buoys.
// It also answers what the walkers, boats and the four-wheeler ask: where the floors are and what's solid.
'use strict';

const Build = (() => {
  const { m, PLACES, ROCKS, heightAt } = Plan, decks = [], solids = [], keepOut = [], TAU = Math.PI * 2, V3 = THREE.Vector3;
  const G = (x, z) => Math.max(0, heightAt(x, z));

  // ---- a batch: many boxes and poles of one material in one mesh. Boxes carry uvs in meters so planks stay plank-sized.
  function batch(mat, { cast = true } = {}) {
    const pos = [], nor = [], uv = [], idx = [], q = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ'), v = new V3(), n3 = new THREE.Matrix3();
    const add = (geo, M, uvOf) => { const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, b = pos.length / 3; n3.getNormalMatrix(M); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(N, i); const [a, c] = uvOf ? uvOf(P.getX(i), P.getY(i), P.getZ(i), v) : [U.getX(i), U.getY(i)]; uv.push(a, c); v.applyMatrix3(n3).normalize(); nor.push(v.x, v.y, v.z); v.fromBufferAttribute(P, i).applyMatrix4(M); pos.push(v.x, v.y, v.z); } for (const i of geo.index ? geo.index.array : [...Array(P.count).keys()]) idx.push(b + i); };
    const mk = (x, y, z, ry = 0, rx = 0, rz = 0) => q.makeRotationFromEuler(e.set(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
    return {
      add, mk,
      box(x, y, z, w, h, d, ry, rx, rz) { const g = new THREE.BoxGeometry(w, h, d); add(g, mk(x, y, z, ry, rx, rz), (a, b, c, n) => (Math.abs(n.y) > 0.5 ? [c, a] : Math.abs(n.x) > 0.5 ? [c, b] : [a, b])); g.dispose(); },
      pole(x, y0, y1, z, r) { const g = new THREE.CylinderGeometry(r, r * 1.05, y1 - y0, 8); add(g, mk(x, (y0 + y1) / 2, z)); g.dispose(); },
      rod(a, b, r) { const A = new V3(...a), B = new V3(...b), L = A.distanceTo(B), g = new THREE.CylinderGeometry(r, r, L, 6); add(g, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), B.sub(A).normalize()), new V3(1, 1, 1))); g.dispose(); },
      done() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); const o = new THREE.Mesh(g, mat); o.castShadow = cast; o.receiveShadow = true; World.scene.add(o); return o; },
    };
  }
  const tex = (w, h, draw, rep = 1) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8; return t; };
  const R = Plan.seeded(4242);
  // planks lie across the walk: along u (the length, meters) every 14 cm a gap
  const planks = tex(512, 512, g => { const n = 7; for (let i = 0; i < n; i++) { const v = 150 + R() * 45; g.fillStyle = `rgb(${v},${v * 0.86},${v * 0.68})`; g.fillRect(i * 512 / n, 0, 512 / n, 512); for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(70,50,30,${0.05 + R() * 0.12})`; g.fillRect(i * 512 / n + R() * 70, R() * 512, 1 + R() * 2, 40 + R() * 200); } g.fillStyle = 'rgba(30,22,14,.85)'; g.fillRect(i * 512 / n, 0, 5, 512); } });
  const timber = tex(256, 256, g => { g.fillStyle = '#b09468'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 260; i++) { g.fillStyle = R() < 0.5 ? 'rgba(80,56,32,.16)' : 'rgba(230,206,166,.16)'; g.fillRect(R() * 256, R() * 256, 1 + R() * 2, 30 + R() * 160); } });
  const metal = tex(256, 256, g => { g.fillStyle = '#b3aa98'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(60,54,46,.55)'; g.fillRect(i * 64, 0, 4, 256); g.fillStyle = 'rgba(255,250,240,.5)'; g.fillRect(i * 64 + 4, 0, 4, 256); } for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(110,80,54,${R() * 0.16})`; g.fillRect(R() * 256, R() * 256, 8 + R() * 30, 20 + R() * 90); } });
  const thatch = tex(256, 256, g => { g.fillStyle = '#a58a5c'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 1500; i++) { const v = 110 + R() * 110; g.strokeStyle = `rgba(${v},${v * 0.82},${v * 0.54},.7)`; g.beginPath(); const x = R() * 256, y = R() * 256; g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 12, y + 26); g.stroke(); } });
  const std = o => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });

  // a deck between two points: planks, edge beams, posts to the ground (or sea floor); a floor to walk on
  let plankB, woodB;
  function deck(a, b, w, y0, y1 = y0, { rail = 0, posts = 3, thick = 0.12, open = [] } = {}) {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, ry = Math.atan2(ux, uz), pitch = -Math.atan2(y1 - y0, L), cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, SL = Math.hypot(L, y1 - y0);
    decks.push({ a, ux, uz, L, hw: w / 2, y0, y1 }); keepOut.push({ a, b, r: w / 2 });
    plankB.box(cx, (y0 + y1) / 2 - thick / 2, cz, w, thick, SL, ry, pitch);
    for (const s of [-1, 1]) woodB.box(cx + uz * s * (w / 2 - 0.06), (y0 + y1) / 2 - thick - 0.1, cz - ux * s * (w / 2 - 0.06), 0.1, 0.22, SL, ry, pitch);
    const n = Math.max(1, Math.round(L / posts));
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
      const t = i / n * L, x = a[0] + ux * t + uz * s * (w / 2 + (rail ? -0.05 : 0.08)), z = a[1] + uz * t - ux * s * (w / 2 + (rail ? -0.05 : 0.08)), y = y0 + (y1 - y0) * i / n;
      woodB.pole(x, heightAt(x, z) - 0.4, y + (rail || (posts > 2.9 ? 0.75 : -0.05)), z, rail ? 0.055 : 0.13);
    }
    if (rail) for (const s of [-1, 1]) { if (open.includes(s)) continue; for (const h of [rail, rail * 0.55]) { const ox = uz * s * (w / 2 - 0.05), oz = -ux * s * (w / 2 - 0.05); woodB.rod([a[0] + ox, y0 + h, a[1] + oz], [b[0] + ox, y1 + h, b[1] + oz], 0.035); } }
  }
  const slide = { s: 0, L: 0 };
  function build() {
    plankB = batch(std({ map: planks })); woodB = batch(std({ map: timber }));
    // the dock and its fingers, at 1.35 m over the water
    const [d0, d1] = Plan.DOCK.main, Y = 1.35; deck(d0, d1, 2.2, 1.75, Y, { posts: 3.2 });
    for (const [a, b] of Plan.DOCK.fingers) deck(a, b, 1.25, Y - 0.02, Y - 0.02, { posts: 3.4 });
    // the boardwalk: each traced run in short lengths that follow the ground, half a meter up
    for (const W of Plan.WALKS) for (let i = 1; i < W.length; i++) {
      const a = W[i - 1], b = W[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 6)), at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], y = t => { const p = at(t), end = (i === 1 && t === 0) || (i === W.length - 1 && t === 1); return i === 1 && t === 0 ? 1.75 : G(...p) + (end ? 0.06 : 0.45); };
      for (let k = 0; k < n; k++) deck(at(k / n), at((k + 1) / n), 1.8, y(k / n), y((k + 1) / n), { posts: 2.4 });
    }
    lookout(); shade(); pavilion(); waterSlide(); helipad(); umbrellas(); buoys(); yWalk();
    plankB.done(); woodB.done();
    for (const r of ROCKS) solids.push({ pts: r.pts, r: r.half * 0.92, rock: 1, top: r.top });
  }

  // the lookout: a deck in the trees, a second one a story up under a hipped roof, and a long stair
  function lookout() {
    const [x, z] = PLACES.lookout, g = G(x, z), h = g + 3.4, W = 10, D = 7.5, roof = batch(std({ map: metal, color: '#cbb48c', side: THREE.DoubleSide }));
    deck([x, z - D / 2], [x, z + D / 2], W, g + 0.35, g + 0.35, { posts: 3.75 });
    deck([x, z - D / 2], [x, z + D / 2], W, h, h, { posts: 3.75, rail: 1.05 });
    woodB.rod([x - W / 2, h + 1.05, z - D / 2], [x + W / 2, h + 1.05, z - D / 2], 0.05); woodB.rod([x - W / 2, h + 0.6, z - D / 2], [x + W / 2, h + 0.6, z - D / 2], 0.035);
    woodB.rod([x - W / 2, h + 1.05, z + D / 2], [x + W / 2 - 2.4, h + 1.05, z + D / 2], 0.05); woodB.rod([x - W / 2, h + 0.6, z + D / 2], [x + W / 2 - 2.4, h + 0.6, z + D / 2], 0.035);
    for (let i = -10; i <= 10; i++) for (const s of [-1, 1]) if (s < 0 || i < 5) woodB.box(x + i * W / 21, h + 0.55, z + s * D / 2, 0.035, 1, 0.035);
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) { const px = x + sx * (W / 2 - 0.3), pz = z + sz * (D / 2 - 0.3); woodB.box(px, (g + h + 2.7) / 2, pz, 0.24, h + 2.7 - g + 0.4, 0.24); solids.push({ c: [px, pz], r: 0.2 }); }
    // the hipped roof
    const e = h + 2.65, t = e + 1.7, ox = W / 2 + 0.9, oz = D / 2 + 0.9, rx = W / 2 - D / 2 + 0.4, A = [[-ox, -oz], [ox, -oz], [ox, oz], [-ox, oz]].map(([a, b]) => [x + a, e, z + b]), r0 = [x - rx, t, z], r1 = [x + rx, t, z];
    const quad = (...p) => { const pos = [], uv = []; for (const [a, b, c] of p.length === 4 ? [[p[0], p[1], p[2]], [p[0], p[2], p[3]]] : [p]) for (const v of [a, b, c]) { pos.push(...v); uv.push((Math.abs(p[0][0] - p[1][0]) > 0.1 ? v[0] : v[2]) / 1.4, v[1]); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); q.computeVertexNormals(); roof.add(q, new THREE.Matrix4()); };
    quad(A[1], A[0], r0, r1); quad(A[3], A[2], r1, r0); quad(A[0], A[3], r0); quad(A[2], A[1], r1); roof.done();
    for (const s of [-1, 1]) { woodB.box(x, e, z + s * (oz - 0.1), ox * 2, 0.22, 0.14); woodB.box(x + s * (ox - 0.1), e, z, 0.14, 0.22, oz * 2); }
    // the stair: down toward the dock walk, the treads as a slope
    const sx = x + W / 2 - 1.2, sz = z + D / 2, foot = [sx, sz + 7.2], fy = G(...foot) + 0.12, steps = 18;
    decks.push({ a: [sx, sz], ux: 0, uz: 1, L: 7.2, hw: 0.95, y0: h, y1: fy }); keepOut.push({ a: [sx, sz], b: foot, r: 1.2 });
    for (let i = 0; i < steps; i++) { const f = (i + 0.5) / steps; plankB.box(sx, h + (fy - h) * f, sz + 7.2 * f, 1.8, 0.07, 0.42); }
    for (const s of [-0.95, 0.95]) { woodB.rod([sx + s, h - 0.15, sz], [sx + s, fy - 0.1, foot[1]], 0.09); woodB.rod([sx + s, h + 1.05, sz], [sx + s, fy + 1, foot[1]], 0.04); for (let i = 0; i <= 5; i++) { const f = i / 5, y = h + (fy - h) * f; woodB.pole(sx + s, G(sx, sz + 7.2 * f) - 0.2, y + 1.05, sz + 7.2 * f, 0.05); } }
  }
  function posts4(x, z, ry, L, W, y0, h, n, hx = 0) { const c = Math.cos(ry), s = Math.sin(ry); for (let i = 0; i < n; i++) for (const k of [-1, 1]) { const a = -L / 2 + 0.5 + (L - 1) * i / (n - 1), b = k * (W / 2 - 0.4), px = x + a * c + b * s, pz = z - a * s + b * c, top = h + (k > 0 ? hx : 0); woodB.box(px, (y0 + top) / 2 - 0.2, pz, 0.24, top - y0 + 0.4, 0.24, ry); solids.push({ c: [px, pz], r: 0.2 }); } }
  // the shade roof on the north beach: a single tilted plane on posts
  function shade() {
    const [x, z] = PLACES.shade, y = G(x, z), ry = 0.65, L = 11, W = 6.5; keepOut.push({ a: [x, z], b: [x, z], r: 6 });
    posts4(x, z, ry, L, W, y, y + 2.9, 3, 0.8);
    woodB.box(x, y + 3.45, z, L + 1.4, 0.16, W + 1.2, ry, -0.13); const c = Math.cos(ry), s = Math.sin(ry);
    for (let i = -4; i <= 4; i++) woodB.box(x + i * 1.3 * c, y + 3.28, z - i * 1.3 * s, 0.1, 0.2, W + 1, ry, -0.13);
  }
  // the beach pavilion beside the slide: a long gabled metal roof on heavy posts, picnic tables under it
  function pavilion() {
    const [x, z] = PLACES.pavilion, y = G(x, z), ry = Math.atan2(74, 62), L = 19, W = 8.5, c = Math.cos(ry), s = Math.sin(ry), roof = batch(std({ map: metal, side: THREE.DoubleSide })), e = y + 3.1; keepOut.push({ a: [x - c * L / 2, z + s * L / 2], b: [x + c * L / 2, z - s * L / 2], r: W / 2 + 0.6 });
    posts4(x, z, ry, L, W, y, e, 6);
    for (const k of [-1, 1]) { const b = k * (W / 4 + 0.3); roof.box(x + b * s, e + 0.85, z + b * c, L + 1.6, 0.07, W / 2 + 1.05, ry, k * 0.36); woodB.box(x + k * (W / 2 - 0.4) * s, e, z + k * (W / 2 - 0.4) * c, L, 0.26, 0.2, ry); }
    for (let i = 0; i < 6; i++) { const a = -L / 2 + 0.5 + (L - 1) * i / 5; woodB.box(x + a * c, e, z - a * s, 0.16, 0.24, W - 0.6, ry); woodB.box(x + a * c, e + 0.7, z - a * s, 0.16, 1.4, 0.16, ry); }
    roof.done();
    for (let i = 0; i < 4; i++) for (const k of [-1, 1]) { const a = -6.6 + i * 4.4, b = k * 1.8, px = x + a * c + b * s, pz = z - a * s + b * c; woodB.box(px, y + 0.76, pz, 1.9, 0.07, 0.8, ry); for (const q of [-0.75, 0.75]) woodB.box(px + q * s, y + 0.45, pz + q * c, 1.9, 0.06, 0.28, ry); for (const q of [-0.7, 0.7]) woodB.box(px + q * c, y + 0.37, pz - q * s, 0.09, 0.74, 0.7, ry); solids.push({ c: [px, pz], r: 0.85 }); }
  }

  // the water slide: two lanes off an 8.6 m tower, down a long drop and out along a flat run
  const TOP = 9.4;
  function waterSlide() {
    const a = PLACES.slideTop, b = PLACES.slideEnd, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, W = 2.5, base = G(...b) + 0.35;
    const yAt = s => { const f = Math.max(0, Math.min(1, (s - 3) / (L * 0.56))); return base + (TOP - base) * (1 - f * f * (3 - 2 * f)) + Math.sin(Math.PI * Math.min(1, Math.max(0, (f - 0.35) / 0.3))) * 0.35; };
    Object.assign(slide, { a, b, L, ux, uz, yAt, lane: 1.2 }); keepOut.push({ a, b, r: 4.2 });
    const P = (s, o, y) => [a[0] + ux * s - uz * o, y, a[1] + uz * s + ux * o], n = 60;
    const blue = std({ color: '#1f6fc0', roughness: 0.38 }), pale = std({ color: '#79b7e6', roughness: 0.25, side: THREE.DoubleSide }), yellow = std({ color: '#f2c81e', roughness: 0.4 });
    // the bed, wet and shining, with skirts down to the sand on both sides
    const strip = (o0, o1, f0, f1, mat) => { const pos = [], idx = []; for (let i = 0; i <= n; i++) { const s = i / n * L; pos.push(...P(s, o0, f0(s)), ...P(s, o1, f1(s))); if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const me = new THREE.Mesh(g, mat); me.castShadow = me.receiveShadow = true; World.scene.add(me); };
    strip(-W, W, yAt, yAt, pale);
    const skirt = std({ color: '#2a7fd0', roughness: 0.5, side: THREE.DoubleSide }), low = s => { const [x, , z] = P(s, 0, 0); return Math.max(G(x, z) - 0.2, yAt(s) - 2.2); };
    for (const o of [-W - 0.05, W + 0.05]) strip(o, o, yAt, low, skirt);
    const tube = (o, r, mat, up = 0.1, s0 = 0, s1 = L) => { const pts = []; for (let i = 0; i <= 30; i++) { const s = s0 + (s1 - s0) * i / 30; pts.push(new V3(...P(s, o, yAt(s) + up))); } const me = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, r, 10), mat); me.castShadow = true; me.receiveShadow = true; World.scene.add(me); };
    tube(-W, 0.42, blue, 0.2); tube(W, 0.42, blue, 0.2); tube(0, 0.2, blue, 0.12); tube(-W, 0.13, yellow, 0.66); tube(W, 0.13, yellow, 0.66);
    // the tower: a deck, fat blue legs splayed out like the rendering's, a yellow-topped arch, stairs behind
    const B = batch(blue), Yb = batch(yellow);
    for (const o of [-1, 1]) for (const [s, out] of [[0.2, 2.6], [5, 3.6], [9.5, 3.4]]) { const y = yAt(s) - 0.1, f = P(s - 0.5, o * (W + out), 0); B.rod(P(s, o * W, y), [f[0], G(f[0], f[2]) - 0.2, f[2]], 0.42); solids.push({ c: [f[0], f[2]], r: 0.5 }); }
    for (const o of [-1, 1]) B.rod(P(0.6, o * W, TOP), P(0.6, o * W, TOP + 2.5), 0.36);
    Yb.rod(P(0.6, -W - 0.4, TOP + 2.6), P(0.6, W + 0.4, TOP + 2.6), 0.42); Yb.box(...P(0.6, 0, TOP + 2.1), W * 2, 0.6, 0.12, Math.atan2(ux, uz)); B.done(); Yb.done();
    const st = P(-7.5, 0, 0), sy = G(st[0], st[2]); decks.push({ a: [st[0], st[2]], ux, uz, L: 7.5, hw: 1, y0: sy + 0.1, y1: TOP }, { a: [a[0], a[1]], ux, uz, L: 2.4, hw: W, y0: TOP, y1: TOP }); keepOut.push({ a: [st[0], st[2]], b: a, r: 1.6 });
    for (let i = 0; i < 26; i++) { const f = (i + 0.5) / 26, p = P(-7.5 + 7.5 * f, 0, sy + (TOP - sy) * f); plankB.box(p[0], p[1], p[2], 2, 0.07, 0.36, Math.atan2(ux, uz)); }
    for (const o of [-1, 1]) { woodB.rod(P(-7.5, o, sy), P(0, o, TOP - 0.1), 0.1); woodB.rod(P(-7.5, o, sy + 1), P(0, o, TOP + 1), 0.04); for (let i = 0; i < 5; i++) { const s = -7 + i * 1.6, p = P(s, o, 0); woodB.pole(p[0], G(p[0], p[2]) - 0.2, sy + (TOP - sy) * (s + 7.5) / 7.5 + 1, p[2], 0.06); } }
    slide.foot = [st[0] - ux * 1, st[2] - uz * 1];
  }
  function helipad() {
    const [x, z] = PLACES.helipad, y = G(x, z) + 0.32, r = 8.8, face = tex(1024, 1024, g => {
      g.fillStyle = '#17181a'; g.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(200,200,200,${R() * 0.06})`; g.fillRect(R() * 1024, R() * 1024, 3, 3); }
      g.strokeStyle = '#e9e6de'; g.lineWidth = 15; g.beginPath(); g.arc(512, 512, 405, 0, TAU); g.stroke(); g.lineWidth = 6; g.beginPath(); g.arc(512, 512, 490, 0, TAU); g.stroke(); g.lineWidth = 42; g.beginPath(); g.moveTo(400, 330); g.lineTo(400, 694); g.moveTo(624, 330); g.lineTo(624, 694); g.moveTo(400, 512); g.lineTo(624, 512); g.stroke(); });
    const top = new THREE.Mesh(new THREE.CircleGeometry(r, 64).rotateX(-Math.PI / 2), std({ map: face, roughness: 0.9 })); top.position.set(x, y + 0.004, z); top.receiveShadow = true;
    const side = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1.1, 64, 1, true), std({ color: '#2a2b2d' })); side.position.set(x, y - 0.55, z); side.receiveShadow = true; World.scene.add(top, side);
    decks.push({ c: [x, z], r, y0: y }); keepOut.push({ a: [x, z], b: [x, z], r: r + 1.5 });
  }
  // thatched umbrellas and loungers on the swimming beach, cloth ones to the north, and the round tiki hut
  const spots = [], shades = [];
  function umbrellas() {
    const th = batch(std({ map: thatch, side: THREE.DoubleSide })), loung = batch(std({ color: '#efe9dc' }));
    const cloth = ['#e8e2d2', '#4f86a8', '#c9523c', '#6e9c84'].map(c => batch(std({ color: c, side: THREE.DoubleSide }))), at = [[1000, 545], [1012, 572], [992, 583], [978, 592], [952, 602], [990, 598], [1020, 520], [1008, 500], [1022, 480], [1012, 455], [1024, 548], [935, 603]].map(p => [...m(p), 1]), at2 = [[782, 231], [788, 224], [794, 220], [826, 226], [831, 232], [820, 240], [783, 243], [998, 470], [1026, 500], [1006, 528]].map(p => [...m(p), 0]);
    for (const [x, z, t] of [...at, ...at2]) {
      const y = G(x, z), h = t ? 2.5 : 2.1, r = t ? 1.7 : 1.25; woodB.pole(x, y - 0.3, y + h + 0.3, z, t ? 0.07 : 0.03); solids.push({ c: [x, z], r: 0.15 }); keepOut.push({ a: [x, z], b: [x, z], r: 1.5 }); shades.push({ x, z, r, low: y + h + (t ? -0.225 : -0.15), top: y + h + (t ? 0.725 : 0.35) });
      const g = new THREE.ConeGeometry(r, t ? 0.95 : 0.5, t ? 14 : 8, 1, true), B = t ? th : cloth[Math.floor(R() * 4)]; B.add(g, B.mk(x, y + h + (t ? 0.25 : 0.1), z, R() * 3), (a, b, c) => [Math.atan2(a, c) * 2, b * 1.4]);
      for (const s of [-1, 1]) { const ry = R() * 0.5 - 0.9, c = Math.cos(ry), q = Math.sin(ry), px = x + s * 0.75 * c, pz = z - s * 0.75 * q; loung.box(px, y + 0.3, pz, 0.6, 0.07, 1.3, ry); loung.box(px - 0.85 * q, y + 0.5, pz - 0.85 * c, 0.6, 0.07, 0.75, ry, 0.7); for (const k of [-0.5, 0.5]) loung.box(px + k * q, y + 0.13, pz + k * c, 0.5, 0.26, 0.05, ry); spots.push([px, pz, ry]); }
    }
    const [x, z] = PLACES.tiki, y = G(x, z), g = new THREE.ConeGeometry(3.6, 2, 20, 1, true); th.add(g, th.mk(x, y + 3.5, z), (a, b, c) => [Math.atan2(a, c) * 4, b * 1.2]); keepOut.push({ a: [x, z], b: [x, z], r: 3.6 }); shades.push({ x, z, r: 3.6, low: y + 2.5, top: y + 4.5 });
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, px = x + Math.cos(a) * 2.7, pz = z + Math.sin(a) * 2.7; woodB.pole(px, y - 0.3, y + 2.8, pz, 0.09); solids.push({ c: [px, pz], r: 0.15 }); }
    const bar = new THREE.CylinderGeometry(1.7, 1.7, 1.05, 20, 1, true); woodB.add(bar, woodB.mk(x, y + 0.52, z)); const lid = new THREE.CylinderGeometry(1.9, 1.9, 0.07, 20); woodB.add(lid, woodB.mk(x, y + 1.07, z)); solids.push({ c: [x, z], r: 1.9 });
    th.done(); loung.done(); cloth.forEach(b => b.done());
  }
  // the white marker buoys, bobbing, with their yellow caps; and the posts outside the breakwaters
  let buoyI = [], posts = [];
  function buoys() {
    const lathe = (p, c, o) => new THREE.InstancedMesh(new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), 18), std({ color: c, roughness: 0.4, ...o }), Plan.BUOYS.length);
    buoyI = [lathe([[0, -0.5], [0.55, -0.4], [0.62, 0], [0.55, 0.25], [0.3, 0.45], [0.27, 1.65], [0, 1.66]], '#f2f1ea'), lathe([[0.3, 1.6], [0.31, 1.95], [0.16, 2.12], [0, 2.14]], '#efb21a'), lathe([[0.295, 1.15], [0.295, 1.3]], '#e0702a')];
    for (const I of buoyI) { I.castShadow = true; I.frustumCulled = false; World.scene.add(I); }
    floats = Plan.BUOYS.map(([x, z], i) => ({ hx: x, hz: z, x, z, vx: 0, vz: 0, tx: 0, tz: 0, wx: 0, wz: 0, y: 0, vy: 0, turn: i, vt: 0, quiet: 0 }));
    posts = Plan.POSTS; const P = batch(std({ color: '#e9e6dc' })), Q = batch(std({ color: '#d0582a' })); for (const [x, z] of posts) { P.pole(x, heightAt(x, z) - 0.5, 1.5, z, 0.09); Q.pole(x, 1.5, 1.8, z, 0.1); solids.push({ c: [x, z], r: 0.15 }); } P.done(); Q.done();
  }
  function yWalk() { const B = batch(std({ color: '#d8d0c2', roughness: 0.95 })); for (const r of ROCKS) if (r.path) { const [a, b] = r.pts, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ry = Math.atan2(b[0] - a[0], b[1] - a[1]); B.box((a[0] + b[0]) / 2, 0.85, (a[1] + b[1]) / 2, 1.7, 1.7, L - 1, ry); decks.push({ a, ux: (b[0] - a[0]) / L, uz: (b[1] - a[1]) / L, L, hw: 0.95, y0: 1.7, y1: 1.7 }); } B.done(); }

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), one = new V3(1, 1, 1), pv = new V3();
  // Each buoy floats on a chain: struck, it's shoved off and laid over, ducks under, then rolls upright, rocking, and
  // drifts back over its anchor. tx, tz: how far it's tipped toward +x and +z; y: how far it's lifted off its waterline.
  let floats = [];
  function update(dt) {
    const t = World.time.value, n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n;
    floats.forEach((b, i) => {
      const e = 0.6, w0 = World.waveAt(b.x, b.z), sx = (World.waveAt(b.x + e, b.z) - w0) / e, sz = (World.waveAt(b.x, b.z + e) - w0) / e;
      for (let k = 0; k < n; k++) {
        const dx = b.hx - b.x, dz = b.hz - b.z, d = Math.hypot(dx, dz), pull = d > 1.6 ? 1.1 + (d - 1.6) * 5.5 : d * 0.32, drag = 1.15 + 0.5 * Math.hypot(b.vx, b.vz);   // (slack chain, then taut)
        b.vx += ((d ? dx / d : 0) * pull - b.vx * drag) * h; b.vz += ((d ? dz / d : 0) * pull - b.vz * drag) * h; b.x += b.vx * h; b.z += b.vz * h;
        b.wx += (-(b.tx - (sx * 1.2 + Math.sin(t * 1.1 + i) * 0.06)) * 8.5 - b.wx * 1.15 + b.vx * 0.9) * h; b.wz += (-(b.tz - (sz * 1.2 + Math.cos(t * 0.9 + i * 2) * 0.06)) * 8.5 - b.wz * 1.15 + b.vz * 0.9) * h; b.tx += b.wx * h; b.tz += b.wz * h;
        const over = Math.hypot(b.tx, b.tz); if (over > 1.25) { b.tx *= 1.25 / over; b.tz *= 1.25 / over; b.wx *= -0.3; b.wz *= -0.3; }
        b.vy += (-b.y * 19 - b.vy * 2.1) * h; b.y += b.vy * h; b.vt *= 1 - 0.9 * h; b.turn += b.vt * h;
      }
      b.quiet -= dt; const over = Math.hypot(b.tx, b.tz); Q.setFromAxisAngle(pv.set(over ? b.tz / over : 1, 0, over ? -b.tx / over : 0), over); M.compose(pv.set(b.x, w0 + b.y - over * 0.12, b.z), Q.multiply(Q2.setFromAxisAngle(UP, b.turn)), one); for (const I of buoyI) I.setMatrixAt(i, M);
    }); for (const I of buoyI) I.instanceMatrix.needsUpdate = true;
  }
  const Q2 = new THREE.Quaternion(), UP = new V3(0, 1, 0);
  // a hull (or a swimmer) at (x, z) against the buoys: shoves any it touches, rocks the ones it passes; how hard it hit
  function nudge(o, x, z, dt) {
    let hard = 0; const fx = Math.sin(o.h), fz = -Math.cos(o.h), half = Math.max(0, (o.len - o.wid) / 2), r = o.wid * 0.46 + 0.55;
    for (const b of floats) {
      const dx = b.x - x, dz = b.z - z; if (Math.abs(dx) > 16 || Math.abs(dz) > 16) continue; const u = Math.max(-half, Math.min(half, dx * fx + dz * fz)); let ax = dx - fx * u, az = dz - fz * u, d = Math.hypot(ax, az); if (d < 0.01) { ax = -fz; az = fx; d = 1; } ax /= d; az /= d;
      const into = (o.vx - b.vx) * ax + (o.vz - b.vz) * az, sp = Math.hypot(o.vx, o.vz);
      if (d < r) {
        b.x += ax * (r - d) + 0; b.z += az * (r - d); if (into > 0) { const j = into * 1.25; b.vx += ax * j + o.vx * 0.12; b.vz += az * j + o.vz * 0.12; const kick = Math.min(7, into * 0.75); b.wx += ax * kick; b.wz += az * kick; b.vy -= Math.min(4.2, into * 0.42); b.vt += (Math.random() - 0.5) * into * 0.9; if (into > 1.2) { hard = Math.max(hard, into); if (b.quiet <= 0) { b.quiet = 0.35; Sound.clunk(b.x, b.z, Math.min(1, into / 10)); Boats.splash(b.x, 0.15, b.z, Math.min(26, 5 + into * 2 | 0), 0.9); } } }
        else { b.wx += o.vx * 0.5 * dt; b.wz += o.vz * 0.5 * dt; }   // (scraping along the side)
      } else if (d < 9 && sp > 3) { const k = (1 - d / 9) * Math.min(1, sp / 12) * dt * 2.6 * Math.sin(World.time.value * 3.1 + b.hx); b.wx += ax * k; b.wz += az * k; b.vy += k * 1.6; }   // (her wash)
    }
    return hard;
  }

  // the highest floor at (x, z) that someone at height y can be on: a deck, a stair, the rocks, or the sand
  function floorAt(x, z, y = 1e9, step = 0.55) {
    let best = heightAt(x, z);
    for (const d of decks) {
      let f; if (d.c) { if (Math.hypot(x - d.c[0], z - d.c[1]) > d.r) continue; f = d.y0; } else { const dx = x - d.a[0], dz = z - d.a[1], u = dx * d.ux + dz * d.uz; if (u < -0.15 || u > d.L + 0.15 || Math.abs(dx * d.uz - dz * d.ux) > d.hw) continue; f = d.y0 + (d.y1 - d.y0) * Math.max(0, Math.min(1, u / d.L)); }
      if (f <= y + step && f > best) best = f;
    }
    for (const s of solids) if (s.rock) { const d = Plan.lineDist(x, z, s.pts) / s.r; if (d < 1) { const f = best + (s.top + 0.25 - best) * (1 - d * d); if (f <= y + step + 0.2 && f > best) best = f; } }
    return best;
  }
  // pushed out of what's solid: [x, z] moved clear, and whether it hit. deckY: for boats, the docks' posts count too
  function push(x, z, r, { rocks = false, docks = false } = {}) {
    let hit = null;
    for (const s of solids) {
      if (s.rock) { if (!rocks) continue; for (let i = 1; i < s.pts.length; i++) [x, z] = out(s.pts[i - 1], s.pts[i], s.r + r, 'rock'); }
      else { const dx = x - s.c[0], dz = z - s.c[1], d = Math.hypot(dx, dz), R2 = s.r + r; if (d < R2) { const k = R2 / (d || 1e-3); x = s.c[0] + dx * k; z = s.c[1] + dz * k; hit = hit || 'post'; } }
    }
    if (docks) for (const [a, b] of [Plan.DOCK.main, ...Plan.DOCK.fingers]) [x, z] = out(a, b, 0.7 + r, 'dock');
    function out(a, b, R2, what) { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))), px = a[0] + dx * t, pz = a[1] + dz * t, d = Math.hypot(x - px, z - pz); if (d >= R2) return [x, z]; hit = what; const k = R2 / (d || 1e-3); return [px + (x - px) * k, pz + (z - pz) * k]; }
    return { x, z, hit };
  }
  const near = (x, z, pad) => keepOut.some(k => Plan.segDist(x, z, k.a, k.b) < k.r + pad);
  return { build, update, nudge, shades, floorAt, push, near, get floats() { return floats; }, slide, spots, batch, std };
})();
