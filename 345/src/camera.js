// The camera: an overview camera that orbits, pans and zooms around a point on the ground, smooth flights between
// views, and a follow camera behind the walker. It never goes below the ground.
'use strict';

const Cam = (() => {
  const cam = World.camera;
  // orbit state: the point looked at, the compass heading of the view (radians clockwise from north), how far down
  // the view looks (radians), and the distance
  const o = { target: new THREE.Vector3(), yaw: 0, pitch: 0.6, dist: 300 };
  let fly = null, mode = 'orbit', follow = null;
  // drags still to be applied: eased out over a few frames, like OrbitControls with damping on
  const ease = { yaw: 0, pitch: 0, px: 0, pz: 0 };
  const lookDir = (yaw, pitch) => new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

  function place() {
    const d = lookDir(o.yaw, o.pitch);
    cam.position.copy(o.target).addScaledVector(d, -o.dist);
    const g = World.heightAt(cam.position.x, cam.position.z) + 1.4;
    if (cam.position.y < g) cam.position.y = g;
    cam.lookAt(o.target);
  }
  // a view: { eye: [x, y, z], look: [x, y, z] } or { target, yaw, pitch, dist }
  function toOrbit(v) {
    if (!v.eye) return { target: new THREE.Vector3(...v.target), yaw: v.yaw, pitch: v.pitch, dist: v.dist };
    const e = new THREE.Vector3(...v.eye), l = new THREE.Vector3(...v.look), d = l.clone().sub(e), dist = d.length(); d.normalize();
    return { target: l, yaw: Math.atan2(d.x, -d.z), pitch: Math.asin(-d.y), dist };
  }
  function flyTo(v, secs = 2.2) {
    const to = toOrbit(v), from = { target: o.target.clone(), yaw: o.yaw, pitch: o.pitch, dist: o.dist };
    let dy = to.yaw - from.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    fly = { from, to: { ...to, yaw: from.yaw + dy }, t: 0, secs, hop: Math.max(0, Math.min(1.2, from.target.distanceTo(to.target) / Math.max(from.dist, to.dist) - 0.3)) };
    ease.yaw = ease.pitch = ease.px = ease.pz = 0; setMode('orbit');
  }
  function jump(v) { Object.assign(o, toOrbit(v)); fly = null; ease.yaw = ease.pitch = ease.px = ease.pz = 0; place(); }

  // 'walk' follows a person; 'drive' follows a car from farther back, swinging round behind it as it turns
  let idle = 0;
  function setMode(m, who) {
    follow = who || null; mode = m === 'drive' ? 'walk' : m; chase = m === 'drive';
    if (follow) { o.dist = chase ? 9 : 5.5; o.pitch = chase ? 0.3 : 0.22; o.yaw = follow.heading; }
  }
  let chase = false;

  function update(dt, inp) {
    const m = inp.mouse;
    if (fly) {
      fly.t = Math.min(1, fly.t + dt / fly.secs);
      const s = fly.t * fly.t * (3 - 2 * fly.t), f = fly.from, t = fly.to;
      o.target.lerpVectors(f.target, t.target, s); o.yaw = f.yaw + (t.yaw - f.yaw) * s; o.pitch = f.pitch + (t.pitch - f.pitch) * s;
      // zoom out and back in on long flights, so the trip reads as a flight
      o.dist = Math.exp(Math.log(f.dist) + (Math.log(t.dist) - Math.log(f.dist)) * s) * (1 + fly.hop * Math.sin(Math.PI * s));
      if (fly.t >= 1) fly = null;
      if (m.dx || m.dy || m.zoom !== 1 || m.panX || m.panY || inp.moveX || inp.moveZ || inp.lookX || inp.lookY) fly = null;   // any input takes over
      place(); return;
    }
    if (mode === 'walk') { m.dx += m.panX; m.dy += m.panY; m.panX = m.panY = 0; }   // walking, any drag looks around
    // a drag across the window's height turns the view a full circle, as in OrbitControls; the land turns with the hand
    const per = 2 * Math.PI / Math.max(300, innerHeight);
    ease.yaw += m.dx * per; ease.pitch += m.dy * per;
    // a slide keeps the ground under the pointer (near the point looked at) under the pointer
    const k = 2 * o.dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / Math.max(300, innerHeight);
    const fwd = new THREE.Vector3(Math.sin(o.yaw), 0, -Math.cos(o.yaw)), right = new THREE.Vector3(Math.cos(o.yaw), 0, Math.sin(o.yaw));
    const along = m.panY * k / Math.max(0.35, Math.sin(o.pitch));
    ease.px += -right.x * m.panX * k + fwd.x * along; ease.pz += -right.z * m.panX * k + fwd.z * along;
    const f = 1 - Math.pow(0.95, dt * 60), dyaw = ease.yaw * f, dpitch = ease.pitch * f;
    ease.yaw -= dyaw; ease.pitch -= dpitch;
    // looking about: drag, right stick, Q/E
    o.yaw += dyaw + inp.lookX * dt * 2.2 + inp.turn * dt * 1.2;
    o.pitch = Math.max(mode === 'walk' ? -0.5 : 0.03, Math.min(1.45, o.pitch + dpitch + inp.lookY * dt * 1.5));
    if (mode === 'walk' && follow) {
      idle = m.dx || m.dy || inp.lookX || inp.lookY ? 0 : idle + dt;
      if (chase && idle > 1.2 && Math.abs(follow.v) > 0.5) {   // behind the car (in front when reversing), unless looking about
        const want = follow.v < 0 && Math.abs(follow.v) > 2 ? follow.heading + Math.PI : follow.heading;
        o.yaw += Math.atan2(Math.sin(want - o.yaw), Math.cos(want - o.yaw)) * Math.min(1, dt * 2.5);
      }
      o.dist = Math.max(2, Math.min(chase ? 40 : 25, o.dist / m.zoom));
      ease.px = ease.pz = 0;
      o.target.set(follow.pos.x, follow.pos.y + (chase ? 1.4 : 1.55), follow.pos.z);
      place(); return;
    }
    // zoom toward the target: scroll, pinch, triggers, R/F
    o.dist = Math.max(4, Math.min(9000, o.dist / m.zoom * Math.exp(inp.zoom * dt * 1.6)));
    o.target.x += ease.px * f; o.target.z += ease.pz * f; ease.px *= 1 - f; ease.pz *= 1 - f;
    const ks = o.dist * 0.9 * dt * (inp.run ? 2.5 : 1);
    o.target.addScaledVector(right, inp.moveX * ks).addScaledVector(fwd, -inp.moveZ * ks);
    const lim = 1950; o.target.x = Math.max(-lim, Math.min(lim, o.target.x)); o.target.z = Math.max(-lim, Math.min(lim, o.target.z));
    o.target.y += (World.heightAt(o.target.x, o.target.z) - o.target.y) * Math.min(1, dt * 6);
    place();
  }
  return { o, update, flyTo, jump, setMode, place, get mode() { return mode; }, get flying() { return !!fly; } };
})();
