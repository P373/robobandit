// A person to walk the land with: a rigged, motion-captured body dressed by Humans (the same people as EBITDA Hero's
// streets) that walks, jogs and sprints over the real ground, onto the porch and pad, into the garage through its open
// door, and around (not through) the house.
'use strict';

const Player = (() => {
  const pos = new THREE.Vector3(), root = new THREE.Group();
  let heading = 0, speed = 0, vy = 0, air = false, jumpHeld = false, person = null, ready = false, active = false, floorAt = null;
  root.visible = false;

  async function load(base = 'assets/people/') {
    try {
      await Humans.load(base);
      // dressed for a walk on a building lot in December: a navy sweater, khaki chinos and brown leather boots
      person = Humans.make({ sex: 'm', skin: '#e9c3a6', hair: '#5a4330', hairStyle: 'short', eyes: '#4f6a80', outfit: 'sweater', top: '#2e3a4e', pants: '#9c8a6c', shoes: '#5a3a24', shoe: 'boot' });
      person.traverse(o => { if (o.isMesh) o.castShadow = true; });
      root.add(person);
    } catch (e) {
      console.warn('Walker model failed, using a simple figure', e);
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 1.2, 6, 12), new THREE.MeshStandardMaterial({ color: 0x3b5b7a }));
      body.position.y = 0.85; body.castShadow = true; root.add(body);
    }
    World.scene.add(root); ready = true;
  }

  // the nearest open ground to (x, z): not in a house, a car or a tree
  function freeSpot(x, z) {
    const free = (a, b) => !Site.inBuilding(a, b, 0.4) && !Hood.inBuilding(a, b, 0.5) && !Cars.blocks(a, b, 0.5) && !Hood.treeNear(a, b, 0.6);
    if (free(x, z)) return [x, z];
    for (let r = 1; r < 60; r += 1) for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (free(px, pz)) return [px, pz]; }
    return [x, z];
  }
  function start(x0, z0, face) {
    const [x, z] = freeSpot(x0, z0);
    pos.set(x, groundAt(x, z), z); heading = face || 0; speed = 0; vy = 0; air = false; jumpHeld = true; active = true; root.visible = true;
    Cam.setMode('walk', api);
  }
  function stop() { active = false; root.visible = false; Cam.setMode('orbit'); }
  // the walking surface: the ground, or the porch, pad and floors where they're higher
  function groundAt(x, z) { const g = World.heightAt(x, z); const f = floorAt ? floorAt(x, z) : null; return f != null ? Math.max(g, f) : g; }

  function update(dt, inp) {
    if (!ready || !active) return;
    // move relative to where the camera faces
    const yaw = Cam.o.yaw, mx = inp.moveX, mz = inp.moveZ, mag = Math.min(1, Math.hypot(mx, mz));
    const want = mag > 0.05 ? (inp.run ? 6 : mag > 0.92 && Input.pad.connected ? 3.4 : 1.9) * mag : 0;   // (a brisk walk; Shift runs)
    speed += (want - speed) * Math.min(1, dt * 6);
    if (mag > 0.05) {
      const dx = Math.cos(yaw) * mx - Math.sin(yaw) * mz, dz = Math.sin(yaw) * mx + Math.cos(yaw) * mz;
      const target = Math.atan2(dx, -dz);
      let d = target - heading; d = Math.atan2(Math.sin(d), Math.cos(d)); heading += d * Math.min(1, dt * 10);
    }
    const sx = Math.sin(heading) * speed * dt, sz = -Math.cos(heading) * speed * dt;
    // slide along walls rather than through them, and round trees (pushed aside, never caught on one); only a real step
    // up stops you (the ground under your feet now, not where your feet have got to, so a steep bank never traps you)
    const here = groundAt(pos.x, pos.z);
    const solid = (x, z) => Site.inBuilding(x, z) || Hood.inBuilding(x, z, 0.3) || Cars.blocks(x, z, 0.3);
    const trapped = solid(pos.x, pos.z);   // (started or left inside something: walk straight out of it)
    const tryMove = (nx, nz) => trapped || (!solid(nx, nz) && groundAt(nx, nz) - Math.max(here, pos.y) < 0.45);   // (a jump clears a higher step)
    let nx = pos.x + sx, nz = pos.z + sz;
    const t = Hood.treeNear(nx, nz, 0.35);
    if (t) { const dx = nx - t.x, dz = nz - t.z, d = Math.hypot(dx, dz) || 1; nx = t.x + dx / d * (0.3 + 0.36); nz = t.z + dz / d * (0.3 + 0.36); }
    if (tryMove(nx, nz)) { pos.x = nx; pos.z = nz; }
    else if (tryMove(pos.x + sx, pos.z)) pos.x += sx;
    else if (tryMove(pos.x, pos.z + sz)) pos.z += sz;
    // jumping: about 1.3 ft up off the ground, and down again under gravity; on the ground he follows it smoothly
    const gy = groundAt(pos.x, pos.z);
    if (!air && inp.jump && !jumpHeld) { air = true; vy = 3.6; }
    jumpHeld = !!inp.jump;
    if (air) { vy -= 9.8 * dt; pos.y += vy * dt; if (pos.y <= gy && vy < 0) { pos.y = gy; air = false; vy = 0; } }
    else pos.y += (gy - pos.y) * Math.min(1, dt * 14);
    root.position.copy(pos); root.rotation.y = -heading;   // (a person faces -z, north, at heading 0)
    if (person) { person.userData.gait = air ? speed * 0.4 : speed; Humans.tick(person, dt); }
  }
  const api = { load, start, stop, update, pos, get heading() { return heading; }, get active() { return active; }, set floorAt(fn) { floorAt = fn; }, root };
  return api;
})();
