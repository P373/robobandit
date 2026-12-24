// The four-wheeler: a real modeled ATV (assets/vehicles/atv.glb; its maker and license are in LICENSE.txt there) with
// simple, sure-footed physics on the sand. Trees, rocks and posts stop it, deep water bogs it down, and it kicks up sand.
'use strict';

const ATV = (() => {
  const a = { x: 0, z: 0, y: 0, h: 0, v: 0, steer: 0, pitch: 0, roll: 0, vy: 0, spin: 0, len: 2.1, wid: 1.2, driving: false, ready: false, root: new THREE.Group(), wheels: [], bars: null };
  const fwd = h => [Math.sin(h), -Math.cos(h)], HOME = Plan.m([1000, 432]);
  // the model faces -z with its wheels on y = 0; nodes named wheel_fl, wheel_fr, wheel_rl, wheel_rr spin (the front ones
  // steer) and handlebar turns; extras: seat [x, y, z], hands [[..], [..]], len, wid, r (wheel radius)
  async function load() {
    try {
      const L = new THREE.GLTFLoader(), g = await new Promise(async (res, rej) => { try { L.parse(await Files.binary('assets/vehicles/atv.glb'), 'assets/vehicles/', res, rej); } catch (e) { rej(e); } });
      const X = g.parser.json.scenes[0].extras || {}; Object.assign(a, { len: X.len || 2, wid: X.wid || 1.2, r: X.r || 0.3, seat: X.seat || [0, 0.95, 0.3], hands: X.hands });
      g.scene.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } if (/^wheel_/.test(o.name)) { o.rotation.order = 'YXZ'; a.wheels.push(o); } if (o.name === 'handlebar') a.bars = o; }); a.root.add(g.scene);
      [a.x, a.z] = HOME; a.h = 2.6; a.y = Plan.heightAt(a.x, a.z); World.scene.add(a.root); a.ready = true; pose(1);
    } catch (e) { console.warn('No four-wheeler model:', e.message); }
  }
  const G = (x, z) => Build.floorAt(x, z, a.y, 0.4);
  function pose(dt) {
    const [fx, fz] = fwd(a.h), L = 0.65, W = 0.45, f = G(a.x + fx * L, a.z + fz * L), b = G(a.x - fx * L, a.z - fz * L), l = G(a.x + fz * W, a.z - fx * W), r = G(a.x - fz * W, a.z + fx * W), y = (f + b) / 2, k = Math.min(1, dt * 12);
    a.vy -= 14 * dt; const ny = a.y + a.vy * dt; if (ny <= y || a.v === 0) { const up = (y - a.y) / Math.max(dt, 1e-3); a.air = false; a.vy = Math.max(-1, Math.min(5, up * 0.6)); a.y += (y - a.y) * Math.min(1, dt * 22); } else { a.y = ny; a.air = a.y - y > 0.08; }
    if (!a.air) { a.pitch += (Math.atan2(f - b, 2 * L) - a.pitch) * k; a.roll += (Math.atan2(l - r, 2 * W) + a.steer * Math.min(1, Math.abs(a.v) / 14) * 0.09 - a.roll) * k; }
    a.root.position.set(a.x, a.y, a.z); a.root.rotation.set(a.pitch, -a.h, a.roll, 'YXZ'); for (const w of a.wheels) { w.rotation.x = -a.spin; w.rotation.y = /_f/.test(w.name) ? -a.steer * 0.45 : 0; } if (a.bars) a.bars.rotation.y = -a.steer * 0.35;
  }
  function update(dt, inp) {
    if (!a.ready) return; if (!a.driving) { if (Math.abs(a.v) > 0.05) a.v *= Math.pow(0.05, dt); else { a.v = 0; return; } }
    const max = 15 * (inp.boost ? 1.35 : 1), wade = -Plan.heightAt(a.x, a.z), I = a.driving ? inp : { throttle: 0, brake: 0, steer: 0 };
    if (!a.air) { if (I.throttle) a.v += (a.v < 0 ? 14 : 8.5 * Math.max(0, 1 - a.v / max)) * I.throttle * dt; if (I.brake) a.v -= (a.v > 0.3 ? 16 : 5 * Math.max(0, 1 + a.v / 5)) * I.brake * dt; if (I.handbrake) a.v *= Math.pow(0.05, dt); a.v *= Math.pow(I.throttle ? 0.96 : 0.5, dt); if (wade > 0.1 && Build.floorAt(a.x, a.z, a.y) < 0) a.v *= Math.pow(Math.max(0.02, 0.7 - wade), dt); if (!I.throttle && !I.brake && Math.abs(a.v) < 0.12) a.v = 0; }
    a.steer += (I.steer - a.steer) * Math.min(1, dt * 7); if (!a.air) a.h += a.v / 1.35 * Math.tan(a.steer * 0.62 / (1 + Math.abs(a.v) / 9)) * dt * (I.handbrake ? 1.4 : 1); a.spin += a.v * dt / a.r;
    const [fx, fz] = fwd(a.h); let nx = a.x + fx * a.v * dt, nz = a.z + fz * a.v * dt, hit = null;
    for (const k of [0.6, -0.6]) { const px = nx + fx * k, pz = nz + fz * k, o = Build.push(px, pz, 0.6, { rocks: a.y < 1.5 }); if (o.hit) { nx += o.x - px; nz += o.z - pz; hit = 1; } const t = Nature.trunkNear(px, pz, 0.55); if (t) { const dx = px - t.x, dz = pz - t.z, d = Math.hypot(dx, dz) || 1; nx += dx / d * -t.d; nz += dz / d * -t.d; hit = 1; } }
    const b = Boats.near(nx, nz, 0.6); if (b && !b.spec.stand) { nx = a.x; nz = a.z; hit = 1; }
    if (-Build.floorAt(nx, nz, a.y) > 0.75 && Build.floorAt(nx, nz, a.y) < Build.floorAt(a.x, a.z, a.y)) { nx = a.x; nz = a.z; a.v *= 0.5; a.deep = true; } else a.deep = false;
    if (hit) { const went = ((nx - a.x) * fx + (nz - a.z) * fz) / Math.max(dt, 1e-3); if (Math.abs(a.v) - Math.abs(went) > 2.5) { Sound.bump(Math.min(1, Math.abs(a.v) / 14)); Cam.shake(Math.min(0.8, Math.abs(a.v) / 14)); } a.v = Math.abs(went) < Math.abs(a.v) ? went * 0.9 : a.v; }
    a.x = nx; a.z = nz; Crowd.shoo(a.x + fx, a.z + fz, 1.7, dt); pose(dt); if (wade > 0.05 && Math.abs(a.v) > 2) Boats.splash(a.x - fx * 0.7, 0.1, a.z - fz * 0.7, 2, 0.7);
  }
  return { a, load, update, HOME, near: (x, z, r) => a.ready && Math.hypot(a.x - x, a.z - z) < r };
})();
