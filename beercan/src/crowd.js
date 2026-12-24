// The beachgoers: hundreds of people who stand about, chat, walk and tread water. Their every pose was baked by
// tools/pine-key-crowd.js into crowd.bin; here it becomes a texture the graphics card reads, so each of the four bodies
// is drawn once for everybody who wears it, in their own colors and their own time.
'use strict';

const Crowd = (() => {
  const SKIN = ['#f0cdb0', '#e3b08c', '#d29a72', '#b97f58', '#8f5c3c', '#6b432c', '#e8bd9b'], HAIR = ['#2a1c14', '#4b3120', '#7a5636', '#b98e54', '#1a1512', '#8a8078'], CLOTH = ['#d6402f', '#1f5f9e', '#f0efe8', '#1c2736', '#e9b53a', '#2f8f83', '#e07a5a', '#6c4f8f', '#3f9fd0', '#e6d9c0'];
  const meshes = [], walkers = [], all = []; let total = 0;
  async function load(base = 'assets/people/') {
    const meta = await fetch(base + 'crowd.json').then(r => r.json()), bin = await Files.binary(base + 'crowd.bin'), people = {};
    for (const [name, p] of Object.entries(meta.people)) {
      const F = meta.frames * p.clips.length, n = p.verts, P = new Int16Array(bin, p.pos, n * 3 * F), Nn = new Int8Array(bin, p.nor, n * 3 * F), hp = new Uint16Array(n * F * 4), hn = new Uint8Array(n * F * 4);
      for (let i = 0; i < n * F; i++) { for (let a = 0; a < 3; a++) { hp[i * 4 + a] = THREE.DataUtils.toHalfFloat(P[i * 3 + a] / 1000); hn[i * 4 + a] = Nn[i * 3 + a] + 128; } hn[i * 4 + 3] = 255; }
      const tp = new THREE.DataTexture(hp, n, F, THREE.RGBAFormat, THREE.HalfFloatType), tn = new THREE.DataTexture(hn, n, F, THREE.RGBAFormat, THREE.UnsignedByteType); tp.needsUpdate = tn.needsUpdate = true;
      const g = new THREE.BufferGeometry(), first = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) first[i] = P[i] / 1000;
      g.setAttribute('position', new THREE.BufferAttribute(first, 3)); const n0 = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) n0[i] = Nn[i] / 127; g.setAttribute('normal', new THREE.BufferAttribute(n0, 3));
      const rs = new Float32Array(n * 2), rg = new Uint8Array(bin, p.region, n), sh = new Uint8Array(bin, p.shade, n); for (let i = 0; i < n; i++) { rs[i * 2] = rg[i]; rs[i * 2 + 1] = sh[i] / 255; }
      g.setAttribute('part', new THREE.BufferAttribute(rs, 2)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, p.index, p.tris * 3).slice(), 1));
      people[name] = { ...p, frames: meta.frames, tp, tn, g, list: [] };
    }
    return people;
  }
  const HEAD = `attribute vec2 part; attribute vec4 anim; attribute vec3 cSkin, cTop, cBot, cHair; uniform sampler2D tp, tn; uniform float uT, uF; varying vec3 vPC;
    vec3 vat(sampler2D t, float frame){ float f = mod(frame, uF), a = floor(f), b = mod(a + 1.0, uF), r = anim.x * uF; return mix(texelFetch(t, ivec2(gl_VertexID, int(r + a)), 0).xyz, texelFetch(t, ivec2(gl_VertexID, int(r + b)), 0).xyz, f - a); }`;
  function wire(mat, p, depth) {
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, { tp: { value: p.tp }, tn: { value: p.tn }, uT: World.time, uF: { value: p.frames } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <begin_vertex>', '#include <begin_vertex>\n float fr = (uT * anim.z + anim.y) * uF; transformed = vat(tp, fr);' + (depth ? '' : ' vPC = (part.x < 0.5 ? cSkin * (0.55 + part.y * 0.62) : part.x < 1.5 ? cTop : part.x < 2.5 ? cBot : part.x < 3.5 ? cHair : cHair * 0.35);'));
      if (!depth) { s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize((vat(tn, (uT * anim.z + anim.y) * uF) * 255.0 - 128.0) / 127.0);'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPC;').replace('#include <color_fragment>', 'diffuseColor.rgb = vPC;'); }
    };
    mat.customProgramCacheKey = () => 'crowd' + depth; return mat;
  }
  const D = new THREE.Object3D();
  async function build() {
    const people = await load(), R = Plan.seeded(90210), pick = a => a[Math.floor(R() * a.length)], names = Object.keys(people), T = Plan.m, K = World.lowPower ? 0.5 : 1;
    const add = (x, z, o = {}) => {
      const g = Build.floorAt(x, z, o.y ?? 3), deep = g < -1.05, clip = deep ? 'Swim_Idle_Loop' : o.clip || (R() < 0.45 ? 'Idle_Talking_Loop' : 'Idle_Loop'), fit = names.filter(n => people[n].clips.includes(clip)), p = people[pick(fit)], ci = p.clips.indexOf(clip), size = 0.93 + R() * 0.12;
      const who = { x, z, y: deep ? -0.22 : g, h: o.h ?? R() * 6.28, ci, rate: (o.rate || 0.85 + R() * 0.3) / p.dur[ci], phase: R(), size, swim: deep, walk: o.walk }; p.list.push(who); all.push(who); total++; if (o.walk) walkers.push(who); return who;
    };
    // groups scattered over an area: [polygon in the picture's pixels, how many groups, group size, how deep they'll stand]
    const area = (poly, groups, most, deepest = -1.0) => { const Pz = poly.map(T), xs = Pz.map(p => p[0]), zs = Pz.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
      for (let k = 0, t = 0; k < groups * K && t < 4000; t++) { const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0), h = Plan.heightAt(x, z); if (!Plan.inside(Pz, x, z) || h < deepest || Build.push(x, z, 0.8, { rocks: true }).hit || Nature.trunkNear(x, z, 0.8)) continue; k++; const n = 1 + Math.floor(R() * most); for (let i = 0; i < n; i++) { const a = i / n * 6.28 + R(), d = n > 1 ? 0.55 + n * 0.12 + R() * 0.4 : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; add(px, pz, n > 1 ? { h: Math.atan2(x - px, -(z - pz)) + (R() - 0.5) * 0.6 } : {}); } } };
    area([[985, 440], [1038, 450], [1035, 560], [1015, 595], [950, 618], [905, 600], [985, 560]], 34, 4); area([[1040, 430], [1075, 440], [1072, 580], [1020, 650], [900, 660], [860, 600], [950, 620], [1020, 600]], 58, 4, -1.5);
    area([[775, 222], [815, 212], [845, 235], [820, 252], [780, 250]], 11, 4); area([[720, 260], [765, 262], [760, 310], [690, 300]], 6, 3); area([[690, 345], [750, 350], [750, 440], [690, 430]], 7, 3); area([[780, 600], [880, 590], [890, 660], [780, 650]], 9, 4);
    area([[1015, 290], [1050, 300], [1070, 430], [1025, 420]], 12, 3); area([[450, 480], [480, 470], [440, 640]], 5, 3); area([[948, 560], [990, 545], [1000, 575], [950, 590]], 6, 4);
    // strollers, back and forth: along the beach, the dock and the boardwalk
    const stroll = (a, b, n, y) => { for (let i = 0; i < n * K; i++) { const A = T(a), B = T(b), o = (R() - 0.5) * 1.2; const L = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L, v = 0.95 + R() * 0.4; add(A[0], A[1], { clip: 'Walk_Loop', rate: v / 1.35, y, walk: { ax: A[0] - uz * o, az: A[1] + ux * o, ux, uz, L, v, t: R() * L * 2, y } }); } };
    stroll([899, 297], [969, 156], 7, 2.4); stroll([1030, 440], [1032, 540], 6); stroll([1030, 548], [960, 610], 6); stroll([897, 301], [906, 345], 2, 2.4); stroll([1016, 330], [1026, 430], 4); stroll([783, 222], [835, 226], 3); stroll([760, 380], [752, 430], 2); stroll([700, 578], [755, 670], 2, 2); stroll([770, 681], [895, 713], 3, 2);
    for (const [x, z, y] of [[823, 268, 6], [832, 270, 6], [826, 280, 6]]) for (let i = 0; i < 2; i++) { const [a, b] = T([x + i * 2, z]); add(a, b, { y }); }   // (up on the lookout)
    for (const [x, z] of [[952, 172], [966, 146], [941, 198], [955, 164]]) { const [a, b] = T([x, z]); add(a, b, { y: 2 }); }
    const C = new THREE.Color();
    for (const p of Object.values(people)) {
      const n = p.list.length; if (!n) continue; const g = p.g, A = (k, f) => { const a = new Float32Array(n * k); p.list.forEach((w, i) => f(w).forEach((v, j) => { a[i * k + j] = v; })); return new THREE.InstancedBufferAttribute(a, k); }, col = list => () => { C.set(pick(list)); return [C.r, C.g, C.b]; };
      g.setAttribute('anim', A(4, w => [w.ci, w.phase, w.rate, 0])); g.setAttribute('cSkin', A(3, col(SKIN))); g.setAttribute('cTop', A(3, col(CLOTH))); g.setAttribute('cBot', A(3, col(CLOTH))); g.setAttribute('cHair', A(3, col(HAIR)));
      const I = new THREE.InstancedMesh(g, wire(new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide, envMapIntensity: 0.6 }), p, 0), n); I.customDepthMaterial = wire(new THREE.MeshDepthMaterial(), p, 1); I.castShadow = !World.lowPower; I.receiveShadow = true; I.frustumCulled = false;
      p.list.forEach((w, i) => { w.I = I; w.i = i; put(w); }); World.scene.add(I); meshes.push(I);
    }
  }
  function put(w) { D.position.set(w.x, w.y, w.z); D.rotation.set(0, -w.h, 0); D.scale.setScalar(w.size); D.updateMatrix(); w.I.setMatrixAt(w.i, D.matrix); }
  let tick = 0;
  function update(dt, you) {
    tick++;
    for (const m of meshes) m.instanceMatrix.needsUpdate = true;
    for (const w of walkers) { const k = w.walk; k.t += k.v * dt; const L2 = k.L * 2, u = k.t % L2, back = u > k.L, s = back ? L2 - u : u; w.x = k.ax + k.ux * s; w.z = k.az + k.uz * s; w.h = Math.atan2(k.ux * (back ? -1 : 1), -k.uz * (back ? -1 : 1)); if ((w.i + tick) % 4 === 0) w.fy = Build.floorAt(w.x, w.z, k.y ?? 3); if (w.fy != null) w.y += (w.fy - w.y) * Math.min(1, dt * 10); put(w); }
  }
  // someone within r of (x, z), for whoever is driving toward them
  const near = (x, z, r) => all.find(w => Math.abs(w.x - x) < r && Math.hypot(w.x - x, w.z - z) < r) || null;
  // out of the way of a boat or the four-wheeler: they hop aside, a step a frame
  function shoo(x, z, r, dt) { for (const w of all) { if (w.walk) continue; const dx = w.x - x, dz = w.z - z, d = Math.hypot(dx, dz); if (d < r && d > 0.01) { const k = Math.min(r - d, 5 * dt) / d; w.x += dx * k; w.z += dz * k; if (!w.swim) w.y = Build.floorAt(w.x, w.z, w.y + 0.3); put(w); } } }
  return { build, update, near, shoo, get count() { return total; } };
})();
