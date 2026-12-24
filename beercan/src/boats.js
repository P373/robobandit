// The boats: EBITDA Hero's models (assets/boats/, baked by tools/pine-key-boats.js), a hundred of them where the
// renderings have them, riding the swell at anchor, on the sand or tied up at the dock. Walk or steer up to any powered
// one and it's yours: it comes out of the crowd as a real boat with a wake. How each kind handles is EBITDA Hero's too.
'use strict';

const Boats = (() => {
  const SPEC = {
    runabout: { name: 'Center console', max: 22, accel: 6, turn: 1.25, cam: 11 }, bowrider: { name: 'Bowrider', max: 24, accel: 6.5, turn: 1.25, cam: 11.5 }, pontoon: { name: 'Pontoon boat', max: 12, accel: 3.5, turn: 1.0, cam: 13 },
    cruiser: { name: 'Cabin cruiser', max: 18, accel: 3.5, turn: 0.8, cam: 18 }, sailboat: { name: 'Sailboat', max: 4.5, accel: 1.2, turn: 0.7, cam: 17, quiet: 1 }, jetski: { name: 'Jet ski', max: 27, accel: 10, turn: 2.2, cam: 7.5 },
    paddleboard: { name: 'Paddleboard', max: 2.2, accel: 0.9, turn: 1.2, cam: 6.5, quiet: 1, stand: 1 }, kayak: { name: 'Kayak', max: 2.6, accel: 1.2, turn: 1.4, cam: 6.5, quiet: 1 } };
  const DRAFT = { cruiser: 0.55, sailboat: 0.9, runabout: 0.32, bowrider: 0.34, pontoon: 0.26, jetski: 0.2, paddleboard: 0.08, kayak: 0.1 };
  const kinds = {}, fleet = [], sets = []; let mine = null, ghost = null, wet = null;   // (yours; the one you bailed out of; whose wake it is)
  const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), GONE = new THREE.Matrix4().makeScale(0, 0, 0);
  const fwd = h => [Math.sin(h), -Math.cos(h)];

  async function load(base = 'assets/boats/') {
    const L = new THREE.GLTFLoader();
    await Promise.all(Object.keys(SPEC).map(async k => {
      const g = await new Promise(async (res, rej) => { try { L.parse(await Files.binary(base + k + '.glb'), base, res, rej); } catch (e) { rej(e); } });
      const root = g.scene, info = { ...g.parser.json.nodes.find(n => n.extras).extras }, variants = [];
      root.updateMatrixWorld(true);
      root.traverse(o => { if (o.isMesh) { o.material.envMapIntensity = 1.1; if (o.material.transparent) { o.material.depthWrite = false; o.renderOrder = 2; } } });
      for (let i = 0; i < info.paints; i++) variants.push(root.getObjectByName('v' + i));
      kinds[k] = { ...info, variants };
    }));
  }
  function build() {
    const R = Plan.seeded(31), by = {};
    for (const f of Plan.FLEET) {
      const K = kinds[f.kind], v = Math.floor(R() * K.variants.length), b = { ...f, v, len: K.len, wid: K.width, phase: R() * 10, h0: f.h, spec: SPEC[f.kind] };
      const g = Plan.heightAt(b.x, b.z); b.aground = g > -DRAFT[f.kind] - 0.12; b.y = b.aground ? g + DRAFT[f.kind] * 0.9 : 0; fleet.push(b); (by[f.kind + v] ||= []).push(b);
    }
    for (const list of Object.values(by)) {
      const { kind, v } = list[0], parts = []; const src = kinds[kind].variants[v]; src.updateWorldMatrix(true, true);
      src.traverse(o => { if (!o.isMesh) return; const I = new THREE.InstancedMesh(o.geometry, o.material, list.length); I.castShadow = !o.material.transparent; I.receiveShadow = true; I.frustumCulled = false; I.renderOrder = o.renderOrder; World.scene.add(I); parts.push({ I, m: o.matrixWorld.clone() }); });
      list.forEach((b, i) => { b.set = parts; b.i = i; }); sets.push(...parts);
    }
  }
  function place(b, m) { for (const p of b.set) p.I.setMatrixAt(b.i, m ? M2.multiplyMatrices(m, p.m) : GONE); }

  // ---- one of them made real, to drive
  const wakeTex = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 128; const x = c.getContext('2d'), d = x.createImageData(128, 128); for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) { const u = Math.abs(i / 63.5 - 1), n = Plan.fbm(i / 7, j / 9) * 0.6 + Plan.noise(i / 2.5, j / 3) * 0.4, core = Math.max(0, 1 - u * 2.4) * 0.8, arm = Math.exp(-(((u - 0.8) / 0.12) ** 2)); d.data.set([255, 255, 255, 255 * Math.min(1, (core + arm) * Plan.sm(0.3, 0.72, n) * 1.5)], (j * 128 + i) * 4); } x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapT = THREE.RepeatWrapping; return t; })();
  const TRAIL = 90, trail = [], wakeGeo = new THREE.BufferGeometry(), wp = new Float32Array(TRAIL * 6), wu = new Float32Array(TRAIL * 4), wc = new Float32Array(TRAIL * 8).fill(1);
  wakeGeo.setAttribute('position', new THREE.BufferAttribute(wp, 3)); wakeGeo.setAttribute('uv', new THREE.BufferAttribute(wu, 2)); wakeGeo.setAttribute('color', new THREE.BufferAttribute(wc, 4)); wakeGeo.setIndex([...Array(TRAIL - 1).keys()].flatMap(i => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3]));
  const wake = new THREE.Mesh(wakeGeo, new THREE.MeshBasicMaterial({ map: wakeTex, transparent: true, depthWrite: false, vertexColors: true, side: THREE.DoubleSide, color: '#e6e8e2' })); wake.frustumCulled = false; wake.renderOrder = 3; World.scene.add(wake);
  // spray: soft drops thrown off the bow and the prop
  const NS = 160, sp = new Float32Array(NS * 3).fill(-50), sv = [...Array(NS)].map(() => ({ life: 0, x: 0, y: 0, z: 0 })), sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  const spray = new THREE.Points(sg, new THREE.PointsMaterial({ map: dot, size: 0.34, transparent: true, depthWrite: false, opacity: 0.6, color: '#f2f4f0' })); spray.frustumCulled = false; spray.renderOrder = 4; World.scene.add(spray); let si = 0;
  function splash(x, y, z, n, k = 1) { for (let i = 0; i < n; i++) { const s = sv[si]; sp.set([x + (Math.random() - 0.5) * k, y, z + (Math.random() - 0.5) * k], si * 3); s.life = 0.5 + Math.random() * 0.5; s.x = (Math.random() - 0.5) * 3 * k; s.y = (1 + Math.random() * 2.2) * Math.sqrt(k); s.z = (Math.random() - 0.5) * 3 * k; si = (si + 1) % NS; } }

  function take(b) {
    place(b, null); for (const p of b.set) p.I.instanceMatrix.needsUpdate = true;
    if (!b.root) {
      const src = kinds[b.kind].variants[b.v], root = new THREE.Group(), body = src.clone(true); root.add(body); body.traverse(o => { if (o.isMesh) { o.castShadow = !o.material.transparent; o.receiveShadow = true; } });
      b.root = root; b.body = body; b.motors = []; b.props = []; body.traverse(o => { if (/motor\d$/.test(o.name)) b.motors.push(o); if (/prop\d$/.test(o.name)) { b.props.push(o); o.userData.q = o.quaternion.clone(); } if (/paddle$/.test(o.name)) b.paddle = o; });
      World.scene.add(root);
    }
    b.live = true; b.aground = false; b.docked = false; b.vx = b.vz = 0; b.steer = 0; b.pitch = b.roll = 0; b.v = b.v || 0; b.speed = 0; mine = b; if (ghost === b) ghost = null; if (wet !== b) trail.length = 0; wet = b; return b;
  }
  // step off, or (on the move) bail out: then she carries on without you, throttle where you left it, until it runs down
  function leave(gas = null) { const b = mine; mine = null; if (!b) return b; b.h0 = b.h; if (gas == null) b.speed = b.vx = b.vz = 0; else { if (ghost) stop(ghost); ghost = b; b.gas = Math.max(0.35, gas); b.bias = (Math.random() - 0.5) * 0.5; } return b; }
  const G = { throttle: 0, brake: 0, steer: 0 };
  function stop(b) { b.speed = b.vx = b.vz = b.steer = 0; b.h0 = b.h; if (ghost === b) ghost = null; }
  function coast(b, dt) { b.gas = Math.max(0, b.gas - dt * (b.spec.quiet ? 0.5 : 0.055)); G.throttle = b.gas > 0.12 ? b.gas : 0; G.steer = b.bias + Math.sin(World.time.value * 0.7 + b.phase) * 0.22; drive(b, dt, G); if (!G.throttle && Math.hypot(b.vx, b.vz) < 0.25) stop(b); }

  function drive(b, dt, inp) {
    const S = b.spec, max = S.max * (inp.boost ? 1.3 : 1), depth = -Plan.heightAt(b.x, b.z), shoal = Plan.sm(DRAFT[b.kind] - 0.05, DRAFT[b.kind] + 0.35, depth);
    let [fx, fz] = fwd(b.h), along = b.vx * fx + b.vz * fz, side = b.vx * -fz + b.vz * fx;   // (side: to the right)
    if (inp.throttle) along += S.accel * (inp.boost ? 1.6 : 1) * inp.throttle * Math.max(0, 1 - along / max) * (along < 0 ? 2.5 : 1.15) * dt;
    if (inp.brake) along -= (along > 0.4 ? S.accel * 1.1 + 2 : S.accel * 0.6 * Math.max(0, 1 + along / 4)) * inp.brake * dt;
    if (inp.handbrake) along *= Math.pow(0.25, dt);
    along *= Math.pow(inp.throttle ? 0.97 : S.quiet ? 0.75 : 0.62, dt); along *= Math.pow(0.05 + 0.95 * shoal, dt * 3);
    side *= Math.pow(b.kind === 'jetski' ? 0.12 : 0.2, dt);   // (a hull skids wide through a turn, then grips)
    b.steer += (inp.steer - b.steer) * Math.min(1, dt * 5);
    const bite = Math.min(1, Math.abs(along) / 5) * (1 - 0.35 * Math.min(1, Math.abs(along) / S.max)) + (inp.throttle ? 0.15 : 0);
    b.h += b.steer * S.turn * bite * (along < -0.3 ? -1 : 1) * dt;
    b.vx = fx * along - fz * side; b.vz = fz * along + fx * side; b.speed = along;
    let nx = b.x + b.vx * dt, nz = b.z + b.vz * dt; const r = b.wid * 0.5, sp0 = Math.hypot(b.vx, b.vz); let hit = null;
    // rocks, docks and buoys, felt at the bow, amidships and the stern
    [fx, fz] = fwd(b.h);
    for (const k of [0.36, 0, -0.32]) { const px = nx + fx * b.len * k, pz = nz + fz * b.len * k, o = Build.push(px, pz, r * (k > 0 ? 0.7 : 0.95), { rocks: true, docks: true }); if (o.hit) { nx += o.x - px; nz += o.z - pz; hit = o.hit; } }
    if (sp0 > 0.2) { const k = Build.nudge(b, nx, nz, dt); if (k > 1.5) { b.vx *= 1 - Math.min(0.06, 0.5 / b.len); b.vz *= 1 - Math.min(0.06, 0.5 / b.len); if (b === mine) Cam.shake(Math.min(0.35, k / 40)); } }   // (a buoy gives way)
    for (const o of fleet) if (o !== b) { const dx = nx - o.x, dz = nz - o.z, d2 = Math.abs(dx) + Math.abs(dz); if (d2 > 20) continue; for (const k of [0.3, -0.3]) for (const q of [0.3, -0.3]) { const [ox, oz] = fwd(o.h), ax = nx + fx * b.len * k, az = nz + fz * b.len * k, bx = o.x + ox * o.len * q, bz = o.z + oz * o.len * q, d = Math.hypot(ax - bx, az - bz), R2 = r + o.wid * 0.5; if (d < R2 && d > 0.001) { nx += (ax - bx) / d * (R2 - d); nz += (az - bz) / d * (R2 - d); hit = 'boat'; } } }
    // too shallow for her draft: she grounds, and can only back off
    const bow = -Plan.heightAt(nx + fx * b.len * 0.25, nz + fz * b.len * 0.25), mid = -Plan.heightAt(nx, nz), lim = DRAFT[b.kind] * 0.8; b.grounded = false;
    if (Math.min(bow, mid) < lim && Math.min(bow, mid) < Math.min(-Plan.heightAt(b.x + fx * b.len * 0.25, b.z + fz * b.len * 0.25), -Plan.heightAt(b.x, b.z)) + 1e-4) { nx = b.x; nz = b.z; b.vx *= 0.2; b.vz *= 0.2; b.grounded = true; if (sp0 > 3) hit = hit || 'sand'; }
    if (hit) { const lost = Math.max(0, sp0 - Math.hypot(nx - b.x, nz - b.z) / Math.max(dt, 1e-3)); const kx = (nx - b.x) / Math.max(dt, 1e-3), kz = (nz - b.z) / Math.max(dt, 1e-3), kk = Math.min(1, sp0 / (Math.hypot(kx, kz) || 1)); b.vx = kx * kk * 0.9; b.vz = kz * kk * 0.9; if (lost > 2.5 && (b.bumped || 0) <= 0) { b.bumped = 0.7; const k = Math.min(1, lost / 14); if (b === mine) { Sound.bump(k); Cam.shake(k); if (lost > 11 && Boats.onCrash) Boats.onCrash(b, lost); } else { Sound.at(b.x, b.z, 'crash', { vol: k, rate: 0.6 }); b.gas = Math.min(b.gas, 0.3); b.bias = -Math.sign(b.bias || 1) * 0.8; } } }
    b.bumped = (b.bumped || 0) - dt; const far = Math.hypot(nx, nz); if (far > 1600) { nx *= 1600 / far; nz *= 1600 / far; }
    b.x = nx; b.z = nz; const n = Crowd.vehicle(b, dt, 'you'); if (n && b === mine) Cam.shake(0.25);
  }
  let tt = 0;
  function pose(b, dt) {
    const t = World.time.value, sp = Math.abs(b.speed || 0), [fx, fz] = fwd(b.h), big = Math.min(1.2, 7 / b.len), plane = Math.min(1, sp / 9) * (1 - 0.45 * Math.min(1, Math.max(0, sp - 12) / 12));
    const f = World.waveAt(b.x + fx * b.len * 0.4, b.z + fz * b.len * 0.4), a = World.waveAt(b.x - fx * b.len * 0.4, b.z - fz * b.len * 0.4), l = World.waveAt(b.x + fz * 1.2, b.z - fx * 1.2), r = World.waveAt(b.x - fz * 1.2, b.z + fx * 1.2), chop = Math.sin(t * (5 + sp * 0.35) + b.phase) * 0.012 * Math.min(1, sp / 8);
    const bed = Plan.heightAt(b.x, b.z) + DRAFT[b.kind] * 0.9, y = Math.max(bed, (f + a) / 2 + plane * (b.kind === 'jetski' ? 0.1 : 0.16));
    b.y += (y - b.y) * Math.min(1, dt * 8);
    b.pitch += (Math.atan2(f - a, b.len * 0.8) + (S(b).stand ? 0 : 0.115 * plane) + chop + Math.sin(t * 1.2 + b.phase) * 0.012 * big - b.pitch) * Math.min(1, dt * 5);
    b.roll += (Math.atan2(l - r, 2.4) * 0.7 - (b.steer || 0) * (b.kind === 'jetski' ? 0.34 : b.kind === 'pontoon' ? 0.05 : 0.2) * Math.min(1, sp / 10) + Math.sin(t * 1.05 + b.phase * 2) * 0.022 * big - b.roll) * Math.min(1, dt * 5);
    b.root.position.set(b.x, b.y, b.z); b.root.rotation.set(b.pitch, -b.h, b.roll, 'YXZ');
    for (const m of b.motors) m.rotation.y = (b.steer || 0) * 0.5;
    for (const p of b.props) p.children.forEach(c => { c.rotation.x += (b.speed * 3 + (b === mine ? 4 : 0)) * dt; });
    if (b.paddle) { const ph = t * 2.6; if (b.kind === 'kayak') { b.paddle.rotation.z = sp > 0.2 ? Math.sin(ph) * 0.55 : 0; b.paddle.rotation.y = sp > 0.2 ? Math.cos(ph) * 0.22 : 0; } else b.paddle.rotation.set(sp > 0.2 ? Math.sin(ph) * 0.42 : 0, 0, -0.12); }
  }
  const S = b => b.spec;
  function wakes(dt) {
    if (wet && wet !== mine && wet !== ghost) wet = ghost; const b = wet, t = World.time.value;
    if (b) { const [fx, fz] = fwd(b.h), sp = Math.abs(b.speed), st = kinds[b.kind].stern * 0.92, last = trail[1], x = b.x - fx * st, z = b.z - fz * st; if (!last || Math.hypot(last.x - x, last.z - z) > 0.9) {   // (the newest point rides at the stern)
        trail.unshift({ x, z, fx, fz, k: b.spec.quiet ? sp / 14 : Math.min(1, sp / 7), t, w: b.wid * 0.45, d: (trail[0] ? trail[0].d : 0) + 1 }); if (trail.length > TRAIL) trail.pop(); } else Object.assign(trail[0], { x, z, fx, fz, t });
      if (sp > 5 && !b.spec.quiet) { const n = Math.random() < sp / 26 ? 2 : 1; splash(b.x + fx * b.len * 0.18 - fz * b.wid * 0.5, 0.2, b.z + fz * b.len * 0.18 + fx * b.wid * 0.5, n, 0.6); splash(b.x + fx * b.len * 0.18 + fz * b.wid * 0.5, 0.2, b.z + fz * b.len * 0.18 - fx * b.wid * 0.5, n, 0.6); if (b.kind === 'jetski') splash(x, 0.2, z, 2, 0.8); } }
    for (let i = 0; i < TRAIL; i++) { const p = trail[Math.min(i, trail.length - 1)]; if (!p) { wp.fill(-60, i * 6, i * 6 + 6); continue; } const age = t - p.t, w = p.w + age * 1.15 * Math.min(1, p.k + 0.2), a = i >= trail.length ? 0 : p.k * Math.max(0, 1 - age / 7) * (1 - i / TRAIL), y = World.waveAt(p.x, p.z) + 0.05; wp.set([p.x - p.fz * w, y, p.z + p.fx * w, p.x + p.fz * w, y, p.z - p.fx * w], i * 6); wu.set([0, p.d * 0.13, 1, p.d * 0.13], i * 4); wc[i * 8 + 3] = wc[i * 8 + 7] = a * 0.85; }
    for (const a of ['position', 'uv', 'color']) wakeGeo.attributes[a].needsUpdate = true; wake.visible = trail.length > 1;
    for (let i = 0; i < NS; i++) { const s = sv[i]; if (s.life <= 0) continue; s.life -= dt; s.y -= 9 * dt; sp[i * 3] += s.x * dt; sp[i * 3 + 1] += s.y * dt; sp[i * 3 + 2] += s.z * dt; if (s.life <= 0 || sp[i * 3 + 1] < -0.2) { s.life = 0; sp[i * 3 + 1] = -50; } } sg.attributes.position.needsUpdate = true;
  }
  function update(dt, inp) {
    const t = World.time.value; tt++;
    for (const b of fleet) {
      if (b.live) { if (b === mine) drive(b, dt, inp); else if (b === ghost) coast(b, dt); else b.speed = 0; pose(b, dt); continue; }
      if (b.aground && tt > 3) continue;
      const w = b.aground ? 0 : 1; if (!b.docked && w) b.h = b.h0 + Math.sin(t * 0.07 + b.phase) * 0.12;
      const y = b.aground ? b.y : World.waveAt(b.x, b.z); b.y = y; M.compose(P.set(b.x, y, b.z), Q.setFromEuler(E.set(Math.sin(t * 1.1 + b.phase) * 0.02 * w + (b.aground ? 0.015 : 0), -b.h, Math.sin(t * 1.3 + b.phase * 2) * 0.03 * w)), ONE); place(b, M);
    }
    for (const p of sets) p.I.instanceMatrix.needsUpdate = true;
    wakes(dt);
  }
  // the nearest boat to (x, z), measured to its hull
  function near(x, z, r) { let best = null, bd = r; for (const b of fleet) { const [fx, fz] = fwd(b.h), dx = x - b.x, dz = z - b.z, u = Math.max(-b.len / 2, Math.min(b.len / 2, dx * fx + dz * fz)), d = Math.hypot(dx - fx * u, dz - fz * u) - b.wid / 2; if (d < bd) { bd = d; best = b; } } return best; }
  return { load, build, update, take, leave, near, splash, fleet, SPEC, kinds, fwd, onCrash: null, get mine() { return mine; }, get ghost() { return ghost; } };
})();
