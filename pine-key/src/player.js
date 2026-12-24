// You: the same rigged, motion-captured person as the Cairn Ridge viewer's walker, in a tee and swim shorts. Walks the
// sand, the dock and the boardwalk, climbs the lookout, wades, swims once it's over your chest, and sits at the helm.
'use strict';

const Player = (() => {
  const pos = new THREE.Vector3(), root = new THREE.Group(), me = { pos, heading: 0, speed: 0, dist: 4.6, lift: 1.5 }; let vy = 0, air = false, held = true, person = null, state = 'off', ride = null, onLand = null, wet = 0;
  root.visible = false; World.scene.add(root);
  async function load() {
    await Humans.load('assets/people/');
    person = Humans.make({ sex: 'm', skin: '#dcab86', hair: '#4a3222', hairStyle: 'short', eyes: '#4f6a80', outfit: 'tee', top: '#e9e4d6', pants: '#1f6f8f', shorts: true, shoes: '#8a6a4a', shoe: 'sneaker', glasses: '#1c1c1e' });
    person.traverse(o => { if (o.isMesh) { o.castShadow = true; } }); root.add(person);
  }
  function start(x, z, h, y = 8) { drop(); pos.set(x, Build.floorAt(x, z, y), z); me.heading = h; me.speed = 0; vy = 0; air = false; held = true; state = 'walk'; root.visible = true; root.rotation.set(0, -h, 0); Cam.chase(me, 'walk'); }
  function drop() { if (ride) { root.removeFromParent(); World.scene.add(root); ride = null; if (person) { Humans.resetPose(person); person.position.set(0, 0, 0); person.rotation.set(0, 0, 0); } } }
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
    if (state === 'slide') return;
    const yaw = Cam.o.yaw, mx = inp.moveX, mz = inp.moveZ, mag = Math.min(1, Math.hypot(mx, mz)), sea = World.waveAt(pos.x, pos.z), bed = Build.floorAt(pos.x, pos.z, pos.y), depth = sea - bed, swim = depth > 1.25;
    let want = mag > 0.05 ? (inp.run ? 6.2 : 2.6) * mag : 0; if (depth > 0.25) want *= swim ? 0.45 : 1 - 0.5 * Math.min(1, depth / 1.2);
    me.speed += (want - me.speed) * Math.min(1, dt * 7);
    if (mag > 0.05) { const dx = Math.cos(yaw) * mx - Math.sin(yaw) * mz, dz = Math.sin(yaw) * mx + Math.cos(yaw) * mz, d = Math.atan2(dx, -dz) - me.heading; me.heading += Math.atan2(Math.sin(d), Math.cos(d)) * Math.min(1, dt * 10); }
    let nx = pos.x + Math.sin(me.heading) * me.speed * dt, nz = pos.z - Math.cos(me.heading) * me.speed * dt; const p = Build.push(nx, nz, 0.3); if (pos.y < 4) { nx = p.x; nz = p.z; }
    const t = Nature.trunkNear(nx, nz, 0.3); if (t && pos.y < 5) { const dx = nx - t.x, dz = nz - t.z, d = Math.hypot(dx, dz) || 1; nx += dx / d * -t.d; nz += dz / d * -t.d; }
    const b = Boats.near(nx, nz, 0.15); if (b && pos.y < 1.1 && !b.spec.stand && b.kind !== 'kayak') { const dx = nx - b.x, dz = nz - b.z, now = Boats.near(pos.x, pos.z, 0.15); if (!now) { nx = pos.x; nz = pos.z; } else { const d = Math.hypot(dx, dz) || 1; nx = pos.x + dx / d * dt * 2; nz = pos.z + dz / d * dt * 2; } }
    const f = Build.floorAt(nx, nz, pos.y); if (f - pos.y < 0.75 || air) { pos.x = nx; pos.z = nz; }
    const floor = Build.floorAt(pos.x, pos.z, pos.y), far = Math.hypot(pos.x, pos.z); if (far > 900) { pos.x *= 900 / far; pos.z *= 900 / far; }
    const gy = swim ? Math.max(floor, sea - 1.42) : floor;
    if (!air && inp.jump && !held && !swim) { air = true; vy = 4.4; } held = !!inp.jump;
    if (!air && pos.y - gy > 0.6) { air = true; vy = 0; }
    if (air) { vy -= 11 * dt; pos.y += vy * dt; if (pos.y <= gy && vy < 0) { if (sea - floor > 0.5) { Boats.splash(pos.x, sea + 0.1, pos.z, 26, 1.1); Sound.splash(0.6); } pos.y = gy; air = false; vy = 0; } } else pos.y += (gy - pos.y) * Math.min(1, dt * 14);
    if (depth > 0.12 && depth < 1.2 && me.speed > 1.2 && (wet -= dt) < 0) { wet = 0.24; Boats.splash(pos.x, sea + 0.05, pos.z, 3, 0.5); }
    root.position.copy(pos); root.rotation.set(0, -me.heading, 0);
    if (person) { const u = person.userData; u.manual = false; u.pose = swim ? (me.speed > 0.4 ? 'Swim_Fwd_Loop' : 'Swim_Idle_Loop') : air ? 'Jump_Loop' : null; person.position.y += ((swim ? (me.speed > 0.4 ? 1.12 : 1.2) : 0) - person.position.y) * Math.min(1, dt * 6); u.gait = me.speed; Humans.tick(person, dt); }
  }
  // down the water slide: up at the top in a blink, then gravity
  function slide(done) {
    const S = Build.slide; drop(); state = 'slide'; let s = 1.2, v = 1.2, end = false; const lane = Math.random() < 0.5 ? -S.lane : S.lane; me.heading = Math.atan2(S.ux, -S.uz); Cam.chase({ pos, get heading() { return me.heading; }, get speed() { return v; }, get pitch() { return 0.24 + Math.max(0, -Math.atan((S.yAt(s + 1) - S.yAt(s - 5)) / 6)); }, dist: 6.5, lift: 1.1 }, 'drive');
    if (person) { const u = person.userData; u.pose = null; for (let i = 0; i < 2; i++) { u.legs[i].rotation.set(1.35, 0, 0); u.knees[i].rotation.set(-0.12, 0, 0); u.arms[i].rotation.set(2.5, 0, (i ? 1 : -1) * 0.3); } }
    return dt => { if (end) return; const slope = (S.yAt(s + 0.3) - S.yAt(s - 0.3)) / 0.6; v += (-slope * 9.8 * 0.8 - v * (s > S.L * 0.62 ? 0.55 : 0.06)) * dt; v = Math.max(1.6, v); s += v * dt; pos.set(S.a[0] + S.ux * s - S.uz * lane, S.yAt(s) - 0.72, S.a[1] + S.uz * s + S.ux * lane); root.position.copy(pos); root.rotation.set(-Math.atan(slope) * -1 * 0.8, -me.heading, 0, 'YXZ'); if (Math.random() < v / 12) Boats.splash(pos.x, pos.y + 0.85, pos.z, 3, 0.6);
      if (person) { person.userData.manual = true; Humans.tick(person, dt); } if (s >= S.L - 0.4) { end = true; if (person) { Humans.resetPose(person); person.userData.manual = false; } Boats.splash(pos.x, pos.y + 0.8, pos.z, 40, 1.4); Sound.splash(1); start(S.b[0] + S.ux * 1.5, S.b[1] + S.uz * 1.5, me.heading, 3); done(); } };
  }
  return { load, start, update, sit, slide, pos, me, root, off() { drop(); state = 'off'; root.visible = false; }, get state() { return state; }, get person() { return person; } };
})();
