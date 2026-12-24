// The camera: an overview that orbits, slides and zooms, smooth flights to the renderings' own viewpoints, and a follow
// camera behind whoever you're walking or driving. From the Cairn Ridge viewer (../345/src/camera.js).
'use strict';

const Cam = (() => {
  const cam = World.camera, o = { target: new THREE.Vector3(12, 2, 6), yaw: -0.7, pitch: 0.42, dist: 230 };
  let near = 230, fly = null, mode = 'orbit', follow = null, idle = 0, shook = 0, spin = false; const ease = { yaw: 0, pitch: 0, px: 0, pz: 0 };
  const dir = (yaw, pitch) => new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  function place() {
    const d = dir(o.yaw, o.pitch); cam.position.copy(o.target).addScaledVector(d, -o.dist);
    const g = Math.max(World.heightAt(cam.position.x, cam.position.z), 0) + 0.7; if (cam.position.y < g) cam.position.y = g;
    // nothing between you and the camera: under a beach umbrella it comes in closer, rather than looking through the thatch
    if (follow && o.dist < 30) { let free = o.dist; for (const s of Build.shades) { if (Math.hypot(s.x - o.target.x, s.z - o.target.z) > o.dist + s.r) continue; for (let q = 0.9; q < free; q += 0.2) { const k = q / o.dist, x = o.target.x + (cam.position.x - o.target.x) * k, y = o.target.y + (cam.position.y - o.target.y) * k, z = o.target.z + (cam.position.z - o.target.z) * k, r = Math.hypot(x - s.x, z - s.z); if (r < s.r + 0.15 && y > s.low - 0.15 && y < s.low + (s.top - s.low) * (1 - r / (s.r + 0.15)) + 0.2) { free = q - 0.25; break; } } } near += (free - near) * (free < near ? 0.5 : 0.06); near = Math.min(near, o.dist); if (near < o.dist - 0.01) { cam.position.lerpVectors(o.target, cam.position, Math.max(0.7, near) / o.dist); } } else near = o.dist;
    cam.lookAt(o.target); if (shook > 0) { cam.position.x += (Math.random() - 0.5) * shook * 0.4; cam.position.y += (Math.random() - 0.5) * shook * 0.4; }
  }
  const toOrbit = v => { const e = new THREE.Vector3(...v.eye), l = new THREE.Vector3(...v.look), d = l.clone().sub(e), dist = d.length(); d.normalize(); return { target: l, yaw: Math.atan2(d.x, -d.z), pitch: Math.asin(-d.y), dist }; };
  function flyTo(v, secs = 2.4) { const to = toOrbit(v), from = { target: o.target.clone(), yaw: o.yaw, pitch: o.pitch, dist: o.dist }; if (v.yaw != null) to.yaw = v.yaw; fly = { from, to: { ...to, yaw: from.yaw + wrap(to.yaw - from.yaw) }, t: 0, secs }; Object.assign(ease, { yaw: 0, pitch: 0, px: 0, pz: 0 }); mode = 'orbit'; follow = null; spin = false; }
  function jump(v) { Object.assign(o, toOrbit(v)); if (v.yaw != null) o.yaw = v.yaw; fly = null; mode = 'orbit'; follow = null; spin = false; place(); }
  // follow: { pos, heading, speed, dist, lift }
  function chase(who, m) { const was = mode; follow = who; mode = m; fly = null; spin = false; o.dist = who.dist; o.pitch = m === 'walk' ? 0.2 : 0.24; if (was === 'orbit' || m !== 'walk') o.yaw = who.heading; idle = 9; }
  function update(dt, inp) {
    shook = Math.max(0, shook - dt * 2); const m = inp.mouse, touched = m.dx || m.dy || m.zoom !== 1 || m.panX || m.panY || inp.lookX || inp.lookY;
    if (fly) { fly.t = Math.min(1, fly.t + dt / fly.secs); const s = fly.t * fly.t * (3 - 2 * fly.t), f = fly.from, t = fly.to; o.target.lerpVectors(f.target, t.target, s); o.yaw = f.yaw + (t.yaw - f.yaw) * s; o.pitch = f.pitch + (t.pitch - f.pitch) * s; o.dist = Math.exp(Math.log(f.dist) + (Math.log(t.dist) - Math.log(f.dist)) * s); if (fly.t >= 1 || (touched && fly.t > 0.2)) fly = null; place(); return; }
    if (spin) { if (touched) spin = false; o.yaw += dt * 0.035; }
    if (mode !== 'orbit') { m.dx += m.panX; m.dy += m.panY; m.panX = m.panY = 0; }
    const per = 2 * Math.PI / Math.max(300, innerHeight); ease.yaw += m.dx * per * 0.8; ease.pitch += m.dy * per * 0.8;
    const k = 2 * o.dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / Math.max(300, innerHeight), fw = [Math.sin(o.yaw), -Math.cos(o.yaw)], rt = [Math.cos(o.yaw), Math.sin(o.yaw)], along = m.panY * k / Math.max(0.35, Math.sin(o.pitch));
    ease.px += -rt[0] * m.panX * k + fw[0] * along; ease.pz += -rt[1] * m.panX * k + fw[1] * along;
    const f = 1 - Math.pow(0.93, dt * 60), dy = ease.yaw * f, dp = ease.pitch * f; ease.yaw -= dy; ease.pitch -= dp;
    o.yaw += dy + inp.lookX * dt * 2.4 + inp.turn * dt * 1.6; o.pitch = Math.max(mode === 'orbit' ? 0.03 : -0.35, Math.min(1.54, o.pitch + dp + inp.lookY * dt * 1.5));
    if (mode !== 'orbit' && follow) {
      idle = m.dx || m.dy || inp.lookX || inp.lookY || inp.turn ? 0 : idle + dt;
      if (mode === 'drive' && (idle > 1 || follow.pitch) && Math.abs(follow.speed) > 0.6) { const want = follow.speed < -2 ? follow.heading + Math.PI : follow.heading; o.yaw += wrap(want - o.yaw) * Math.min(1, dt * 2.6); o.pitch += ((follow.pitch || 0.2) - o.pitch) * Math.min(1, dt * (follow.pitch ? 6 : 0.8)); }
      o.dist = Math.max(1.8, Math.min(60, o.dist / m.zoom)); ease.px = ease.pz = 0;
      const p = follow.pos, y = p.y + follow.lift; o.target.x = p.x; o.target.z = p.z; o.target.y += (y - o.target.y) * (Math.abs(y - o.target.y) > 3 ? 1 : Math.min(1, dt * 9)); place(); return;
    }
    o.dist = Math.max(5, Math.min(1400, o.dist / m.zoom * Math.exp(inp.zoom * dt * 1.4))); const ks = o.dist * 0.8 * dt * (inp.run ? 2.5 : 1);
    o.target.x += ease.px * f + rt[0] * inp.moveX * ks - fw[0] * inp.moveZ * ks; o.target.z += ease.pz * f + rt[1] * inp.moveX * ks - fw[1] * inp.moveZ * ks; ease.px *= 1 - f; ease.pz *= 1 - f;
    const r = Math.hypot(o.target.x, o.target.z); if (r > 900) { o.target.x *= 900 / r; o.target.z *= 900 / r; } place();
  }
  return { o, update, flyTo, jump, chase, recenter() { if (follow) { o.yaw = follow.heading; o.pitch = 0.22; } }, orbit(s) { mode = 'orbit'; follow = null; spin = !!s; }, shake(k) { shook = Math.max(shook, k); }, place, get mode() { return mode; }, get flying() { return !!fly; } };
})();
