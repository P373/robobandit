// The beachgoers: hundreds of people who stand about, chat, walk and tread water. Their every pose was baked by
// tools/pine-key-crowd.js into crowd.bin; here it becomes a texture the graphics card reads, so each of the four bodies
// is drawn once for everybody who wears it, in their own colors and their own time. They wander, chat
// with you, jump out of the way, get knocked over and get up again, and some will put up a fight.
'use strict';

const Crowd = (() => {
  const SKIN = ['#f0cdb0', '#e3b08c', '#d29a72', '#b97f58', '#8f5c3c', '#6b432c', '#e8bd9b'], HAIR = ['#2a1c14', '#4b3120', '#7a5636', '#b98e54', '#1a1512', '#8a8078'], CLOTH = ['#d6402f', '#1f5f9e', '#f0efe8', '#1c2736', '#e9b53a', '#2f8f83', '#e07a5a', '#6c4f8f', '#3f9fd0', '#e6d9c0'];
  const NAMES = { m: ['Marcus', 'Danny', 'Luis', 'Theo', 'Jake', 'Omar', 'Chris', 'Nate', 'Rico', 'Ben', 'Andre', 'Kai', 'Tony', 'Will'], f: ['Maya', 'Jess', 'Carla', 'Nina', 'Tasha', 'Sam', 'Lena', 'Ana', 'Brooke', 'Kim', 'Zoe', 'Dani', 'Rosa', 'Mel'] };
  const pick2 = a => a[Math.floor(Math.random() * a.length)], LINES = Talk.LINES;
  const meshes = [], walkers = [], all = []; let total = 0, tick = 0;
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
  // each person has the motion they're in (anim) and the one they're leaving (was), blended over a fifth of a second. A
  // motion is [which, phase, rate, once]: a loop runs on the shared clock; a once starts at the time in its phase and holds
  // its last frame (backwards, if its rate is negative).
  const HEAD = `attribute vec2 part; attribute vec4 anim, was; attribute float since; attribute vec3 cSkin, cTop, cBot, cHair; uniform sampler2D tp, tn; uniform float uT, uF; varying vec3 vPC;
    vec3 clipAt(sampler2D t, vec4 a){ float f, b, x, r = a.x * uF; if (a.w > 0.5) { x = clamp((uT - a.y) * a.z + (a.z < 0.0 ? 1.0 : 0.0), 0.0, 1.0) * (uF - 1.0); f = floor(x); b = min(f + 1.0, uF - 1.0); } else { x = mod((uT * a.z + a.y) * uF, uF); f = floor(x); b = mod(f + 1.0, uF); }
      return mix(texelFetch(t, ivec2(gl_VertexID, int(r + f)), 0).xyz, texelFetch(t, ivec2(gl_VertexID, int(r + b)), 0).xyz, x - f); }
    vec3 vat(sampler2D t){ vec3 p = clipAt(t, anim); float k = clamp((uT - since) * 5.0, 0.0, 1.0); if (k < 1.0) p = mix(clipAt(t, was), p, k * k * (3.0 - 2.0 * k)); return p; }`;
  function wire(mat, p, depth) {
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, { tp: { value: p.tp }, tn: { value: p.tn }, uT: World.time, uF: { value: p.frames } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = vat(tp);' + (depth ? '' : ' vPC = (part.x < 0.5 ? cSkin * (0.55 + part.y * 0.62) : part.x < 1.5 ? cTop : part.x < 2.5 ? cBot : part.x < 3.5 ? cHair : cHair * 0.35);'));
      if (!depth) { s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize((vat(tn) * 255.0 - 128.0) / 127.0);'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPC;').replace('#include <color_fragment>', 'diffuseColor.rgb = vPC;'); }
    };
    mat.customProgramCacheKey = () => 'crowd' + depth; return mat;
  }
  const D = new THREE.Object3D();
  async function build() {
    const people = await load(), R = Plan.seeded(90210), pick = a => a[Math.floor(R() * a.length)], names = Object.keys(people), T = Plan.m, K = World.lowPower ? 0.5 : 1;
    const add = (x, z, o = {}) => {
      const g = Build.floorAt(x, z, o.y ?? 3), deep = g < -1.05, clip = deep ? 'Swim_Idle_Loop' : o.clip || (R() < 0.45 ? 'Idle_Talking_Loop' : 'Idle_Loop'), fit = names.filter(n => people[n].clips.includes(clip)), p = people[pick(fit)], ci = p.clips.indexOf(clip), size = 0.93 + R() * 0.12;
      const who = { x, z, y: deep ? -0.22 : g, h: o.h ?? R() * 6.28, ci, rate: (o.rate || 0.85 + R() * 0.3) / p.dur[ci], phase: R(), size, swim: deep, walk: o.walk, p, st: deep ? 'swim' : o.walk ? 'stroll' : 'stand', wait: 3 + R() * 45, up: (o.y ?? 0) > 5, name: NAMES[p === people.m1 || p === people.m2 ? 'm' : 'f'][Math.floor(R() * 14)], said: Math.floor(R() * 30), fly: null }; p.list.push(who); all.push(who); total++; if (o.walk) walkers.push(who); return who;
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
      g.setAttribute('anim', A(4, w => [w.ci, w.phase, w.rate, 0])); g.setAttribute('was', A(4, w => [w.ci, w.phase, w.rate, 0])); g.setAttribute('since', A(1, () => [-9])); for (const k of ['anim', 'was', 'since']) g.attributes[k].setUsage(THREE.DynamicDrawUsage); g.setAttribute('cSkin', A(3, col(SKIN))); g.setAttribute('cTop', A(3, col(CLOTH))); g.setAttribute('cBot', A(3, col(CLOTH))); g.setAttribute('cHair', A(3, col(HAIR)));
      const I = new THREE.InstancedMesh(g, wire(new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide, envMapIntensity: 0.6 }), p, 0), n); I.customDepthMaterial = wire(new THREE.MeshDepthMaterial(), p, 1); I.castShadow = !World.lowPower; I.receiveShadow = true; I.frustumCulled = false; p.I = I;
      p.list.forEach((w, i) => { w.I = I; w.i = i; put(w); }); World.scene.add(I); meshes.push(I);
    }
  }
  // where someone is drawn: upright, or (knocked down) turned about their middle
  const qv = new THREE.Vector3();
  function put(w) {
    D.rotation.set(w.rx || 0, -w.h, w.rz || 0, 'YXZ'); D.position.set(w.x, w.y, w.z); if (w.rx || w.rz) { qv.set(0, -0.9 * w.size, 0).applyQuaternion(D.quaternion); D.position.y += 0.9 * w.size; D.position.add(qv); }
    D.scale.setScalar(w.size); D.updateMatrix(); w.I.setMatrixAt(w.i, D.matrix); w.I.instanceMatrix.needsUpdate = true;
  }
  // change what someone's doing: a clip's name, times its natural speed; once: play it through and hold
  function act(w, clip, speed = 1, once = false) {
    const ci = w.p.clips.indexOf(clip); if (ci < 0 || (w.clip === clip && !once && Math.abs(w.speed - speed) < 0.12)) return; const t = World.time.value, g = w.p.g, a = g.attributes.anim, b = g.attributes.was, c = g.attributes.since, i = w.i, rate = speed / w.p.dur[ci];
    if (t - c.getX(i) > 0.08) { b.setXYZW(i, a.getX(i), a.getY(i), a.getZ(i), a.getW(i)); c.setX(i, t); b.needsUpdate = c.needsUpdate = true; }
    a.setXYZW(i, ci, once ? t : (Math.random() * (clip === 'Walk_Loop' ? 0.1 : 1) - t * rate) % 1, rate, once ? 1 : 0); a.needsUpdate = true; w.clip = clip; w.speed = speed; return w.p.dur[ci] / Math.abs(speed || 1);
  }

  // ---- what they get up to
  const angle = a => Math.atan2(Math.sin(a), Math.cos(a)), face = (w, x, z, k) => { w.h += angle(Math.atan2(x - w.x, -(z - w.z)) - w.h) * Math.min(1, k); };
  const canStand = (x, z, y) => { const f = Build.floorAt(x, z, y + 0.3); return f > -0.75 && f < y + 0.9 && !Build.push(x, z, 0.4, { rocks: y < 1.2 }).hit && !Nature.trunkNear(x, z, 0.4); };
  const idle = w => act(w, w.swim && w.p.clips.includes('Swim_Idle_Loop') ? 'Swim_Idle_Loop' : Math.random() < 0.4 ? 'Idle_Talking_Loop' : 'Idle_Loop', 0.9 + Math.random() * 0.2);
  function settle(w, wait = 6 + Math.random() * 40) { w.rx = w.rz = 0; w.goal = null; w.st = w.swim ? 'swim' : w.walk && !w.off ? 'stroll' : 'stand'; w.wait = wait; if (w.st === 'stroll') act(w, 'Walk_Loop', w.walk.v / 1.35); else idle(w); put(w); }
  function wander(w, far = 16) { for (let k = 0; k < 6; k++) { const a = Math.random() * 6.283, d = 4 + Math.random() * far, x = w.x + Math.cos(a) * d, z = w.z + Math.sin(a) * d; let ok = true; for (let q = 1; q <= 4 && ok; q++) ok = canStand(w.x + (x - w.x) * q / 4, w.z + (z - w.z) * q / 4, Math.max(0.6, w.y)); if (!ok) continue; w.goal = [x, z]; w.st = 'roam'; w.pace = 1 + Math.random() * 0.5; act(w, 'Walk_Loop', w.pace / 1.35); return true; } w.wait = 5 + Math.random() * 12; return false; }
  function move(w, dx, dz, dt, v) { const x = w.x + dx * v * dt, z = w.z + dz * v * dt; if (!canStand(x, z, Math.max(0.3, w.y))) return false; w.x = x; w.z = z; const f = Build.floorAt(x, z, w.y + 0.3); w.y += (f - w.y) * Math.min(1, dt * 12); return true; }

  // struck: off their feet with some of its speed, over and down, a moment on the sand, and up again
  function launch(w, vx, vz, speed, by) {
    if (w.fly) return false; const k = Math.min(9, speed * 0.55) / (Math.hypot(vx, vz) || 1); if (w === foe) Crowd.onLost && Crowd.onLost(w, 'hit'); w.fight = null; w.goal = null; w.st = 'down';
    w.fly = { vx: vx * k + (Math.random() - 0.5), vz: vz * k + (Math.random() - 0.5), vy: Math.min(5.5, 1.6 + speed * 0.22), t: 0, spin: speed > 7 ? (4 + Math.random() * 4) * (Math.random() < 0.5 ? -1 : 1) : 0, yaw: (Math.random() - 0.5) * 6, by, lie: 0 }; w.y += 0.15; act(w, 'Death01', 1.9, true); return true;
  }
  function falling(w, dt) {
    const f = w.fly; f.t += dt; const floor = Build.floorAt(w.x, w.z, w.y + 0.4), sea = floor < -0.95;
    if (!f.lie) {
      f.vy -= 11 * dt; const nx = w.x + f.vx * dt, nz = w.z + f.vz * dt, o = Build.push(nx, nz, 0.35, { rocks: false }), t = Nature.trunkNear(nx, nz, 0.35); if (o.hit || t) { f.vx *= -0.3; f.vz *= -0.3; } else { w.x = nx; w.z = nz; } w.y += f.vy * dt; w.h += f.yaw * dt; w.rx = (w.rx || 0) + f.spin * dt;
      const g = sea ? -0.35 : floor; if (w.y <= g) { w.y = g; if (sea) { Boats.splash(w.x, 0.1, w.z, 22, 1); Sound.at(w.x, w.z, 'splash1', { vol: 0.8 }); f.lie = 1.6; f.vx = f.vz = 0; f.wet = true; } else if (f.vy < -2.4) { Sound.thud(w.x, w.z, Math.min(1, -f.vy / 6)); f.vy *= -0.22; f.vx *= 0.55; f.vz *= 0.55; f.spin *= 0.3; } else { f.vy = 0; const s = Math.max(0, 1 - 5 * dt); f.vx *= s; f.vz *= s; f.yaw *= s; f.spin = 0; if (Math.hypot(f.vx, f.vz) < 0.35) f.lie = 1.8 + Math.random() * 1.6; } }
      if (!f.spin) w.rx = angle(w.rx || 0) * Math.max(0, 1 - dt * 9);
    } else {
      w.rx = angle(w.rx || 0) * Math.max(0, 1 - dt * 9); if (f.wet) w.y = World.waveAt(w.x, w.z) - 0.3;
      if (f.lie > 0 && (f.lie -= dt) <= 0) { if (f.wet) { w.swim = true; w.fly = null; w.off = true; w.y = -0.22; settle(w); Talk.say(w, pick2(LINES.wet), 2.6); return; } f.lie = -0.001; f.up = act(w, 'Death01', -1.7, true); }
      else if (f.lie < 0 && (f.up -= dt) <= 0) { const by = f.by; w.fly = null; w.off = true; w.rx = 0; settle(w, 5 + Math.random() * 8); if (Crowd.onUp) Crowd.onUp(w, by); }
    }
    put(w);
  }
  // a fight: they square up, keep to arm's length, and swing when there's an opening
  let foe = null;
  function engage(w) { if (w.fly) return; if (foe && foe !== w) drop(); foe = w; w.off = true; w.goal = null; w.st = 'fight'; w.fight = { hp: 5, max: 5, next: 1 + Math.random() * 0.6, swing: 0, side: Math.random() < 0.5 ? -1 : 1, hurt: 0, landed: false }; act(w, 'Punch_Jab', 0, true); return w.fight; }
  function drop() { const w = foe; foe = null; if (w && w.fight) { w.fight = null; if (!w.fly) settle(w, 4); } }
  function fighting(w, dt, you) {
    const F = w.fight, dx = you.x - w.x, dz = you.z - w.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d; face(w, you.x, you.z, dt * 9); F.hurt = Math.max(0, F.hurt - dt); F.next -= dt; F.side = Math.random() < dt * 0.6 ? -F.side : F.side;
    if (F.swing > 0) { F.swing -= dt; if (!F.landed && F.swing < 0.3) { F.landed = true; Crowd.onSwing && Crowd.onSwing(w, d); } if (F.swing <= 0) { act(w, 'Punch_Jab', 0, true); F.next = 0.8 + Math.random() * 1.1; } }
    else if (F.hurt <= 0) { const gap = d - 1.15, v = gap > 0.12 ? Math.min(3.4, 1 + gap * 2) : gap < -0.25 ? -1.4 : 0; if (v) move(w, ux * Math.sign(v), uz * Math.sign(v), dt, Math.abs(v)); else move(w, -uz * F.side, ux * F.side, dt, 0.5); const want = v > 2.2 ? 'Jog_Fwd_Loop' : v ? 'Walk_Loop' : null; if (want) { act(w, want, v > 2.2 ? 1.05 : v * 0.8); F.moving = true; } else if (F.moving) { F.moving = false; act(w, 'Punch_Jab', 0, true); }
      if (F.next <= 0 && d < 1.7) { F.landed = false; F.moving = false; const cross = Math.random() < 0.45; F.swing = act(w, cross ? 'Punch_Cross' : 'Punch_Jab', cross ? 1.5 : 1.45, true); } }
    put(w);
  }
  // you landed one: they rock back, or go down with the last they can take
  function hurt(w, ux, uz, power) { const F = w.fight; if (!F) return false; F.hp -= power; F.swing = 0; F.hurt = 0.35; F.next = Math.max(F.next, 0.5 + Math.random() * 0.4); move(w, ux, uz, 1, 0.22 * power); if (F.hp <= 0) { w.beaten = true; if (foe === w) foe = null; launch(w, ux, uz, 5.5 + power, 'you'); w.fly.lie = 0; return true; } act(w, Math.random() < 0.6 ? 'Hit_Head' : 'Hit_Chest', 1.1, true); put(w); return false; }

  // ---- every frame
  const cells = new Map(); let cellT = 0;
  function update(dt, you) {
    tick++; if ((cellT -= dt) < 0) { cellT = 0.5; cells.clear(); for (const w of all) { const k = Math.floor(w.x / 24) + ',' + Math.floor(w.z / 24); cells.set(k, (cells.get(k) || 0) + 1); } }
    for (const w of all) {
      if (w.fly) { falling(w, dt); continue; } if (w.fight) { if (you) fighting(w, dt, you); continue; }
      if (w.st === 'stroll') { const k = w.walk; k.t += k.v * dt; const L2 = k.L * 2, u = k.t % L2, back = u > k.L, s = back ? L2 - u : u; w.x = k.ax + k.ux * s; w.z = k.az + k.uz * s; const h = Math.atan2(k.ux * (back ? -1 : 1), -k.uz * (back ? -1 : 1)); w.h += angle(h - w.h) * Math.min(1, dt * 5); if ((w.i + tick) % 4 === 0) w.fy = Build.floorAt(w.x, w.z, k.y ?? 3); if (w.fy != null) w.y += (w.fy - w.y) * Math.min(1, dt * 10); put(w); }
      else if (w.st === 'roam') { const dx = w.goal[0] - w.x, dz = w.goal[1] - w.z, d = Math.hypot(dx, dz); if (d < 0.35 || !move(w, dx / d, dz / d, dt, w.pace)) { settle(w); continue; } face(w, w.goal[0], w.goal[1], dt * 5); put(w); }
      else if (w.st === 'dodge') { w.wait -= dt; move(w, w.goal[0], w.goal[1], dt, 4.6); face(w, w.x + w.goal[0], w.z + w.goal[1], dt * 14); if (w.wait <= 0) { w.off = true; settle(w, 3 + Math.random() * 6); } put(w); }
      else if (w.st === 'talk') { if (you) face(w, you.x, you.z, dt * 6); if ((w.wait -= dt) <= 0) settle(w, 5 + Math.random() * 20); put(w); }
      else if (w.st === 'stand') { if ((w.wait -= dt) <= 0 && !w.up) wander(w); }
      else if (w.off) { w.y = World.waveAt(w.x, w.z) - 0.22; put(w); }
    }
  }
  const near = (x, z, r) => { let best = null, bd = r; for (const w of all) if (Math.abs(w.x - x) < bd) { const d = Math.hypot(w.x - x, w.z - z); if (d < bd) { bd = d; best = w; } } return best; };
  // who's in front of someone at (x, z) facing h, within r
  function ahead(x, z, h, r, y = null) { let best = null, bd = 1e9; const fx = Math.sin(h), fz = -Math.cos(h); for (const w of all) { const dx = w.x - x, dz = w.z - z; if (Math.abs(dx) > r || Math.abs(dz) > r || w.fly || (y != null && Math.abs(w.y - y) > 1.6)) continue; const d = Math.hypot(dx, dz); if (d > r) continue; const c = d < 0.5 ? 1 : (dx * fx + dz * fz) / d; if (c < 0.25) continue; const s = d - c * 0.8; if (s < bd) { bd = s; best = w; } } return best; }
  function talk(w) { if (w.st !== 'talk' && !w.swim) act(w, 'Idle_Talking_Loop', 1.05); w.st = 'talk'; w.off = true; w.goal = null; w.wait = 7; }
  // a vehicle on the move: those who see it coming jump aside; those it reaches go flying. Slow, it only nudges them.
  function vehicle(o, dt, by = 'you') {
    const { x, z, h, vx, vz, len, wid } = o, sp = Math.hypot(vx, vz), fx = Math.sin(h), fz = -Math.cos(h); let hits = 0;
    for (const w of all) {
      const dx = w.x - x, dz = w.z - z; if (Math.abs(dx) > 30 || Math.abs(dz) > 30 || w.fly || w.y > (o.y || 0) + 2.2) continue; const u = dx * fx + dz * fz, s = -dx * fz + dz * fx, in_ = Math.abs(s) < wid / 2 + 0.3 && Math.abs(u) < len / 2 + 0.35;
      if (in_) { if (sp > 2.6) { if (launch(w, vx, vz, sp, by)) { hits++; Sound.punch(w.x, w.z, true); } } else { const k = Math.sign(s || 1) * (wid / 2 + 0.32 - Math.abs(s)) * Math.min(1, dt * 8), nx = w.x - fz * k, nz = w.z + fx * k; w.x = nx; w.z = nz; if (w.st === 'stroll') { w.off = true; settle(w, 3); } if (!w.swim) w.y = Build.floorAt(nx, nz, w.y + 0.4); put(w); } continue; }
      if (sp > 2.5 && !w.swim && w.st !== 'dodge' && !w.up) { const along = (dx * vx + dz * vz) / sp, side = (-dx * vz + dz * vx) / sp; if (along > 0 && along < sp * 0.95 + 2 && Math.abs(side) < wid / 2 + 1.1 && World.time.value > (w.saw || 0)) { w.saw = World.time.value + 2.5; if (Math.random() < (sp > 9 ? 0.55 : 0.8)) { const k = side >= 0 ? 1 : -1; if (w === foe) { foe = null; w.fight = null; Crowd.onLost && Crowd.onLost(w, 'ran'); } w.goal = [-vz / sp * k, vx / sp * k]; w.st = 'dodge'; w.wait = 0.55; act(w, 'Jog_Fwd_Loop', 1.5); if (Math.random() < 0.25) Talk.say(w, pick2(LINES.dodge), 1.8); } } }
    }
    return hits;
  }
  // out of the way: people within r step back (for the helicopter setting down)
  function shoo(x, z, r) { for (const w of all) { const dx = w.x - x, dz = w.z - z, d = Math.hypot(dx, dz); if (d < r && d > 0.01 && !w.fly && !w.swim && !w.fight && w.st !== 'dodge' && !w.up) { w.goal = [dx / d, dz / d]; w.st = 'dodge'; w.wait = 0.9 + Math.random() * 0.8; act(w, 'Jog_Fwd_Loop', 1.4); } } }
  const crowding = (x, z) => { let n = 0; const i = Math.floor(x / 24), j = Math.floor(z / 24); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) n += (cells.get((i + a) + ',' + (j + b)) || 0) * (a || b ? 0.15 : 0.5); return n; };
  return { build, update, near, ahead, shoo, vehicle, launch, engage, hurt, drop, talk, crowding, act, meshes, all, get foe() { return foe; }, get count() { return total; }, onSwing: null, onUp: null, onLost: null };
})();
