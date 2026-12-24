// You: the same rigged, motion-captured person as the Cairn Ridge viewer's walker, in a tee and swim shorts. Walks the
// sand, the dock and the boardwalk, climbs the lookout, wades, swims once it's over your chest, and sits at the helm.
'use strict';

const Player = (() => {
  const pos = new THREE.Vector3(), root = new THREE.Group(), me = { pos, heading: 0, speed: 0, dist: 4.6, lift: 1.5 }; let vy = 0, air = false, held = true, person = null, state = 'off', ride = null, wet = 0, fall = null, blow = null, push = null, flinch = 0, stride = 0, bumpT = 0;
  root.visible = false; World.scene.add(root);
  async function load() {
    await Humans.load('assets/people/');
    person = Humans.make({ sex: 'm', skin: '#dcab86', hair: '#4a3222', hairStyle: 'short', eyes: '#4f6a80', outfit: 'tee', top: '#e9e4d6', pants: '#1f6f8f', shorts: true, shoes: '#8a6a4a', shoe: 'sneaker', glasses: '#1c1c1e' });
    person.traverse(o => { if (o.isMesh) { o.castShadow = true; } }); root.add(person);
  }
  function start(x, z, h, y = 8) { drop(); fall = blow = push = null; flinch = 0; pos.set(x, Build.floorAt(x, z, y), z); me.heading = h; me.speed = 0; vy = 0; air = false; held = true; state = 'walk'; root.visible = true; root.rotation.set(0, -h, 0); Cam.chase(me, 'walk'); }
  function drop() { if (ride) { root.removeFromParent(); World.scene.add(root); ride = null; } if (person) { Humans.resetPose(person); person.userData.scrub = null; person.userData.manual = false; person.position.set(0, 0, 0); person.rotation.set(0, 0, 0); } }
  // seated (or standing on a board) on something that moves: parent, where the hips go, and how
  function sit(parent, seat, how, hands) {
    drop(); state = 'ride'; ride = { parent, seat, how, hands }; root.removeFromParent(); parent.add(root); root.visible = true; root.rotation.set(0, 0, 0); root.position.set(seat.x, seat.y - 0.95, seat.z);
    if (!person) return; const u = person.userData; u.pose = null; u.gait = 0;
    const A = { boat: [1.35, -1.25, 1.05, 0.65, 0.07], astride: [1.12, -1.15, 1.0, 0.5, 0.42], kayak: [1.5, -0.18, 1.25, 0.5, 0.07], stand: [0.06, -0.12, 1.2, 0.5, 0.12] }[how];
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; u.legs[i].rotation.set(A[0], 0, s * A[4]); u.knees[i].rotation.set(A[1], 0, 0); u.arms[i].rotation.set(A[2], 0, how === 'kayak' ? s * 0.38 : 0); u.elbows[i].rotation.set(A[3], 0, 0); }
    u.manual = true;
  }
  function update(dt, inp) {
    if (state === 'off') return;
    if (state === 'ride') { if (person) { if (ride.hands) Humans.hands(person, ride.parent, ride.hands); person.userData.manual = true; Humans.tick(person, dt); } return; }
    if (state === 'slide') return; if (state === 'fall') return tumbling(dt);
    const yaw = Cam.o.yaw, mx = inp.moveX, mz = inp.moveZ, mag = Math.min(1, Math.hypot(mx, mz)), sea = World.waveAt(pos.x, pos.z), bed = Build.floorAt(pos.x, pos.z, pos.y), depth = sea - bed, swim = depth > 1.25;
    let want = mag > 0.05 ? (Crowd.foe && !inp.run ? 2.9 : inp.run ? 7 : 3.5) * mag : 0; if (blow) want *= 0.35; if (depth > 0.25) want *= swim ? 0.45 : 1 - 0.5 * Math.min(1, depth / 1.2);
    me.speed += (want - me.speed) * (1 - Math.exp(-dt * 11));
    if (mag > 0.05) { const dx = Math.cos(yaw) * mx - Math.sin(yaw) * mz, dz = Math.sin(yaw) * mx + Math.cos(yaw) * mz, d = Math.atan2(dx, -dz) - me.heading; me.heading += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-dt * 14)); }
    // squared up to someone: you face them whichever way you step
    const foe = Crowd.foe; let mvx = Math.sin(me.heading) * me.speed, mvz = -Math.cos(me.heading) * me.speed; if (foe && !inp.run) { const d = Math.atan2(foe.x - pos.x, -(foe.z - pos.z)) - look; look += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-dt * 16)); } else look = me.heading;
    if (push) { mvx += push.x; mvz += push.z; if ((push.t -= dt) <= 0) push = null; }
    let nx = pos.x + mvx * dt, nz = pos.z + mvz * dt; const p = Build.push(nx, nz, 0.3); if (pos.y < 4) { nx = p.x; nz = p.z; }
    const t = Nature.trunkNear(nx, nz, 0.3); if (t && pos.y < 5) { const dx = nx - t.x, dz = nz - t.z, d = Math.hypot(dx, dz) || 1; nx += dx / d * -t.d; nz += dz / d * -t.d; }
    const b = Boats.near(nx, nz, 0.15); if (b && pos.y < 1.1 && !b.spec.stand && b.kind !== 'kayak') { const dx = nx - b.x, dz = nz - b.z, now = Boats.near(pos.x, pos.z, 0.15); if (!now) { nx = pos.x; nz = pos.z; } else { const d = Math.hypot(dx, dz) || 1; nx = pos.x + dx / d * dt * 2; nz = pos.z + dz / d * dt * 2; } }
    // people: walk into one and they give a little; run into one and over they go
    const w = pos.y < 7 && Crowd.near(nx, nz, 0.62); if (w && !w.fly && Math.abs(w.y - pos.y) < 1.2) { const dx = nx - w.x, dz = nz - w.z, d = Math.hypot(dx, dz) || 1; if (me.speed > 5.2 && !swim && (dx * mvx + dz * mvz) < 0) { Crowd.launch(w, mvx, mvz, me.speed, 'you'); w.said2 = 1; Sound.punch(w.x, w.z, false); me.speed *= 0.45; Cam.shake(0.25); } else { nx = w.x + dx / d * 0.62; nz = w.z + dz / d * 0.62; if (me.speed > 2 && World.time.value > bumpT && !w.fight) { bumpT = World.time.value + 5; if (Player.onBump) Player.onBump(w); } } }
    const f = Build.floorAt(nx, nz, pos.y); if (f - pos.y < 0.75 || air) { pos.x = nx; pos.z = nz; }
    const floor = Build.floorAt(pos.x, pos.z, pos.y), far = Math.hypot(pos.x, pos.z); if (far > 900) { pos.x *= 900 / far; pos.z *= 900 / far; }
    const gy = swim ? Math.max(floor, sea - 1.42) : floor;
    if (!air && inp.jump && !held && !swim) { air = true; vy = 4.4; } held = !!inp.jump;
    if (!air && pos.y - gy > 0.6) { air = true; vy = 0; }
    if (air) { vy -= 11 * dt; pos.y += vy * dt; if (pos.y <= gy && vy < 0) { if (sea - floor > 0.5) { Boats.splash(pos.x, sea + 0.1, pos.z, 26, 1.1); Sound.splash(0.6); } pos.y = gy; air = false; vy = 0; } } else pos.y += (gy - pos.y) * Math.min(1, dt * 14);
    if (depth > 0.12 && depth < 1.2 && me.speed > 1.2 && (wet -= dt) < 0) { wet = 0.24; Boats.splash(pos.x, sea + 0.05, pos.z, 3, 0.5); }
    if (!air && !swim && (stride += me.speed * dt) > (me.speed > 5 ? 1.25 : me.speed > 2.1 ? 1.05 : 0.72)) { stride = 0; Sound.step(depth > 0.08 ? 'water' : pos.y - Plan.heightAt(pos.x, pos.z) > 0.18 ? 'wood' : 'sand', me.speed > 5); }
    if (swim) { me.vx = mvx; me.vz = mvz; Build.nudge({ x: pos.x, z: pos.z, h: me.heading, vx: mvx, vz: mvz, len: 0.6, wid: 0.5 }, pos.x, pos.z, dt); }
    root.position.copy(pos); root.rotation.set(0, -(foe && !inp.run ? look : me.heading), 0); fists(dt, !!foe && !swim);
    if (person) { const u = person.userData; u.manual = false; u.pose = swim ? (me.speed > 0.4 ? 'Swim_Fwd_Loop' : 'Swim_Idle_Loop') : air && !blow ? 'Jump_Loop' : null; if (swim) u.scrub = null; person.position.y += ((swim ? (me.speed > 0.4 ? 1.12 : 1.2) : 0) - person.position.y) * Math.min(1, dt * 6); u.gait = me.speed; Humans.tick(person, dt); }
  }
  // ---- fists and feet: jab, cross and a big right in turn, or a kick. Each lands partway through, if there's anyone there
  let look = 0, combo = 0, last = -9; const BLOWS = { jab: { clip: 'Punch_Jab', secs: 0.42, from: 0.05, to: 0.8, land: 0.4, power: 0.8 }, cross: { clip: 'Punch_Cross', secs: 0.48, from: 0.08, to: 0.8, land: 0.45, power: 1.1 }, haymaker: { clip: 'Punch_Cross', secs: 0.62, from: 0, to: 0.85, land: 0.5, power: 1.7 }, kick: { secs: 0.58, land: 0.42, power: 1.5 } };
  function strike(kick) {
    if (state !== 'walk' || blow && blow.t < blow.B.secs * 0.72) return; const t = World.time.value; combo = t - last < 0.95 ? combo + 1 : 0; last = t; const B = kick ? BLOWS.kick : [BLOWS.jab, BLOWS.cross, BLOWS.haymaker][combo % 3]; blow = { B, t: 0, kick, landed: false }; Sound.swing();
    const f = Crowd.foe || Crowd.ahead(pos.x, pos.z, me.heading, 2.6, pos.y); if (f) { const dx = f.x - pos.x, dz = f.z - pos.z, d = Math.hypot(dx, dz) || 1; look = me.heading = Math.atan2(dx, -dz); if (d > 1.15 && d < 2.8) push = { x: dx / d * (d - 1.05) / 0.2, z: dz / d * (d - 1.05) / 0.2, t: 0.2 }; }   // (a step in to reach them)
  }
  const ease = k => k * k * (3 - 2 * k);
  function fists(dt, guard) {
    if (!person) return; const u = person.userData; flinch = Math.max(0, flinch - dt * 2.8); let arms = null, body = 0;
    if (blow) { const B = blow.B, k = (blow.t += dt) / B.secs; if (!blow.landed && k >= B.land) { blow.landed = true; if (Player.onBlow) Player.onBlow(B.power, blow.kick); }
      if (blow.kick) { u.scrub = null; const up = Math.sin(Math.min(1, k * 1.15) * Math.PI), out = Math.max(0, Math.sin(Math.min(1, Math.max(0, k - 0.18) * 1.5) * Math.PI)); u.legs[1].rotation.set(1.45 * up, 0, 0); u.knees[1].rotation.set(-1.7 * up * (1 - out), 0, 0); u.legs[0].rotation.set(-0.12 * up, 0, 0); u.knees[0].rotation.set(-0.2 * up, 0, 0); body = 0.24 * up; arms = [0.6, 1.5]; } else u.scrub = { name: B.clip, k: B.from + (B.to - B.from) * Math.min(1, k) };
      if (k >= 1) { blow = null; u.scrub = null; for (const j of [...u.legs, ...u.knees]) j.rotation.set(0, 0, 0); } }
    else if (flinch > 0.35) u.scrub = { name: 'Hit_Head', k: (1 - flinch) * 1.4 }; else { const still = guard && me.speed < 0.3; u.scrub = still ? { name: 'Punch_Jab', k: 0 } : null; if (guard && !still && me.speed < 3.4) arms = [0.95, 2.1]; }
    for (let i = 0; i < 2; i++) { const s = i ? -1 : 1, a = arms || [0, 0], q = 1 - Math.exp(-dt * 16), A = u.arms[i].rotation, E = u.elbows[i].rotation; A.x += (a[0] - A.x) * q; A.z += ((arms ? s * 0.14 : 0) - A.z) * q; E.x += (a[1] - E.x) * q; if (Math.abs(A.x) < 1e-3) A.x = 0; if (Math.abs(E.x) < 1e-3) E.x = 0; if (Math.abs(A.z) < 1e-3) A.z = 0; } person.rotation.x += (body - person.rotation.x) * (1 - Math.exp(-dt * 18));
  }
  // hit: rocked back a step
  function struck(ux, uz) { flinch = 1; push = { x: ux * 2.6, z: uz * 2.6, t: 0.14 }; blow = null; }

  // ---- off something moving, or knocked down: over and over, a splash or a thud, a moment flat out, and up again
  function tumble(x, y, z, vx, vy, vz, then) {
    drop(); blow = push = null; state = 'fall'; pos.set(x, y, z); root.visible = true; const sp = Math.hypot(vx, vz); me.heading = sp > 0.5 ? Math.atan2(vx, -vz) : me.heading; me.speed = 0;
    fall = { vx, vy, vz, rx: 0, rz: 0, spin: -(1.6 + sp * 0.32), twist: (Math.random() < 0.5 ? -1 : 1) * (0.8 + sp * 0.09), k: 0, lie: 0, up: 0, t: 0, then }; Cam.chase({ pos, get heading() { return me.heading; }, get speed() { return 0; }, dist: 6, lift: 1.1 }, 'walk'); if (person) { const u = person.userData; u.pose = null; u.gait = 0; }
  }
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  function tumbling(dt) {
    const f = fall; f.t += dt; const floor = Build.floorAt(pos.x, pos.z, pos.y + 0.3), sea = World.waveAt(pos.x, pos.z), deep = sea - floor > 0.9, g = deep ? sea - 0.5 : floor;
    if (!f.lie) {
      f.vy -= 11 * dt; const nx = pos.x + f.vx * dt, nz = pos.z + f.vz * dt, o = Build.push(nx, nz, 0.35, { rocks: pos.y < 1 }), t = Nature.trunkNear(nx, nz, 0.35); if (pos.y < 9 && (o.hit || t)) { if (Math.hypot(f.vx, f.vz) > 2) Sound.thud(pos.x, pos.z); f.vx *= -0.3; f.vz *= -0.3; } else { pos.x = nx; pos.z = nz; } pos.y += f.vy * dt; f.rx += f.spin * dt; f.rz += f.twist * dt; f.k = Math.min(0.42, f.k + dt * 1.2);
      if (pos.y <= g) {
        const sp = Math.hypot(f.vx, f.vz), drop = -f.vy; pos.y = g;
        if (deep) { const skip = sp > 9 && !f.wet; Boats.splash(pos.x, sea + 0.1, pos.z, skip ? 30 : 60, skip ? 1.2 : 1.7); Sound.splash(Math.min(1, 0.5 + sp / 14 + drop / 20)); if (skip) { f.wet = 1; f.vy = Math.min(3.2, 1.4 + sp * 0.09); f.vx *= 0.55; f.vz *= 0.55; f.spin *= 1.1; } else { const h = me.heading, then = f.then; state = 'walk'; start(pos.x, pos.z, h, 0.5); pos.y = sea - 2.1; if (then) then('water'); return; } }   // (fast enough, you skip once)
        else if (drop > 2) { Sound.thud(pos.x, pos.z, Math.min(1.2, 0.4 + drop / 9)); Cam.shake(Math.min(0.6, drop / 12)); f.vy = drop * 0.24; f.vx *= 0.62; f.vz *= 0.62; f.spin *= 0.62; f.twist *= -0.5; if (Boats && floor < 1.5) Boats.splash(pos.x, floor + 0.1, pos.z, 5, 0.5); }
        else { f.vy = 0; const s = Math.max(0, 1 - 3.4 * dt); f.vx *= s; f.vz *= s; f.spin += (-sp / 0.75 - f.spin) * Math.min(1, dt * 5); f.twist *= s; if (sp < 1.5) { f.lie = 1; f.rx = wrap(f.rx); f.rz = wrap(f.rz); } }
      }
    } else if (!f.up) { const q = Math.exp(-dt * 11); f.rx *= q; f.rz *= q; f.k += (0.99 - f.k) * (1 - Math.exp(-dt * 8)); pos.y += (g - pos.y) * Math.min(1, dt * 10); if ((f.lie += dt) > 2.1) f.up = 1e-6; }
    else { f.up += dt; f.rx = f.rz = 0; f.k = 0.99 * (1 - ease(Math.min(1, f.up / 1.05))); if (f.up > 1.05) { const then = f.then, y = pos.y; start(pos.x, pos.z, me.heading, y + 0.3); if (then) then('land'); return; } }
    const c = 0.9 * (f.lie ? 0.35 + 0.65 * Math.min(1, f.up) : 1); root.rotation.set(f.rx, -me.heading, f.rz, 'YXZ'); root.position.set(pos.x, pos.y + (f.lie ? 0 : 0), pos.z); tv.set(0, -c, 0).applyQuaternion(root.quaternion); root.position.add(tv); root.position.y += c; if (!f.lie) root.position.y -= 0.35 * Math.min(1, f.t * 3) * (pos.y - g < 0.5 ? 1 : 0.4);
    if (person) { const u = person.userData; u.scrub = { name: 'Death01', k: f.k }; if (!f.lie) for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, t = f.t * 8 + i * 2; u.arms[i].rotation.set(Math.sin(t) * 1.1, 0, s * (0.7 + 0.4 * Math.sin(t * 0.7))); u.legs[i].rotation.set(0.4 + Math.sin(t * 0.8 + 1) * 0.6, 0, s * 0.2); u.knees[i].rotation.set(-0.7 - 0.5 * Math.sin(t * 0.9), 0, 0); u.elbows[i].rotation.set(0.6 + 0.4 * Math.sin(t), 0, 0); } else { const q = Math.exp(-dt * 9); for (const j of [...u.arms, ...u.elbows, ...u.legs, ...u.knees]) { j.rotation.x = Math.abs(j.rotation.x) < 2e-3 ? 0 : j.rotation.x * q; j.rotation.z = Math.abs(j.rotation.z) < 2e-3 ? 0 : j.rotation.z * q; } } Humans.tick(person, dt); }
  }
  const tv = new THREE.Vector3();
  // down the water slide: up at the top in a blink, then gravity
  function slide(done) {
    const S = Build.slide; drop(); state = 'slide'; let s = 1.2, v = 1.2, end = false; const lane = Math.random() < 0.5 ? -S.lane : S.lane; me.heading = Math.atan2(S.ux, -S.uz); Cam.chase({ pos, get heading() { return me.heading; }, get speed() { return v; }, get pitch() { return 0.24 + Math.max(0, -Math.atan((S.yAt(s + 1) - S.yAt(s - 5)) / 6)); }, dist: 6.5, lift: 1.1 }, 'drive');
    if (person) { const u = person.userData; u.pose = null; for (let i = 0; i < 2; i++) { u.legs[i].rotation.set(1.35, 0, 0); u.knees[i].rotation.set(-0.12, 0, 0); u.arms[i].rotation.set(2.5, 0, (i ? 1 : -1) * 0.3); } }
    return dt => { if (end) return; const slope = (S.yAt(s + 0.3) - S.yAt(s - 0.3)) / 0.6; v += (-slope * 9.8 * 0.8 - v * (s > S.L * 0.62 ? 0.55 : 0.06)) * dt; v = Math.max(1.6, v); s += v * dt; pos.set(S.a[0] + S.ux * s - S.uz * lane, S.yAt(s) - 0.72, S.a[1] + S.uz * s + S.ux * lane); root.position.copy(pos); root.rotation.set(-Math.atan(slope) * -1 * 0.8, -me.heading, 0, 'YXZ'); if (Math.random() < v / 12) Boats.splash(pos.x, pos.y + 0.85, pos.z, 3, 0.6);
      if (person) { person.userData.manual = true; Humans.tick(person, dt); } if (s >= S.L - 0.4) { end = true; if (person) { Humans.resetPose(person); person.userData.manual = false; } Boats.splash(pos.x, pos.y + 0.8, pos.z, 40, 1.4); Sound.splash(1); start(S.b[0] + S.ux * 1.5, S.b[1] + S.uz * 1.5, me.heading, 3); done(); } };
  }
  return { load, start, update, sit, slide, strike, struck, tumble, onBlow: null, onBump: null, pos, me, root, off() { drop(); state = 'off'; root.visible = false; }, get state() { return state; }, get person() { return person; } };
})();
