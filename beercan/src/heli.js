// The helicopter on the helipad: GAMICO's Robinson R66 (assets/vehicles/heli.glb; its license is in LICENSE.txt there).
// It flies the way EBITDA Hero's does: up, down, forward, back and turn, and it hovers where it is when you let go.
'use strict';

const Heli = (() => {
  const a = { x: 0, y: 0, z: 0, h: 0, v: 0, slip: 0, vy: 0, vx: 0, vz: 0, turn: 0, pitch: 0, roll: 0, rpm: 0, flying: false, landed: true, ready: false, len: 9, wid: 2.4, root: new THREE.Group(), seat: { x: 0.345, y: 0.85, z: -1.0 }, hands: [[0.16, 1.1, -1.52], [0.42, 1.12, -1.5]] };
  const HOME = Plan.PLACES.helipad, TOP = 260, smooth = (k, dt) => 1 - Math.exp(-k * dt); let rotor = null, tail = null, disc = null, bumped = 0, spray = 0;
  async function load() {
    try {
      const L = new THREE.GLTFLoader(), g = await new Promise(async (res, rej) => { try { L.parse(await Files.binary('assets/vehicles/heli.glb'), 'assets/vehicles/', res, rej); } catch (e) { rej(e); } }), turned = new THREE.Group(); turned.rotation.y = Math.PI; turned.add(g.scene);
      g.scene.traverse(o => { if (o.name === 'Rotor') rotor = o; if (o.name === 'TailRotor') tail = o; if (o.isMesh) { const clear = o.material.transparent; o.castShadow = !clear; o.receiveShadow = true; o.material.envMapIntensity = 1.1; if (clear) { o.material.depthWrite = false; o.renderOrder = 2; o.material.roughness = 0.08; o.material.opacity = 0.2; } } });
      const fade = document.createElement('canvas'); fade.width = fade.height = 128; const x = fade.getContext('2d'), G = x.createRadialGradient(64, 64, 4, 64, 64, 64); G.addColorStop(0, 'rgba(30,32,34,.1)'); G.addColorStop(0.9, 'rgba(30,32,34,.5)'); G.addColorStop(0.93, 'rgba(240,238,230,.6)'); G.addColorStop(1, 'rgba(240,238,230,0)'); x.fillStyle = G; x.fillRect(0, 0, 128, 128);
      disc = new THREE.Mesh(new THREE.CircleGeometry(5.05, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(fade), transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0 })); disc.position.y = 3.36; disc.renderOrder = 5; a.root.add(turned, disc);
      [a.x, a.z] = HOME; a.h = -0.9; a.y = Build.floorAt(a.x, a.z, 9); World.scene.add(a.root); a.ready = true; pose(0);
    } catch (e) { console.warn('No helicopter model:', e.message); }
  }
  // what's under it: decks, sand, rocks; over deep water, the water (it settles on it and lifts off again)
  const under = (x, z, y) => Math.max(0.05, Build.floorAt(x, z, y, 0.6));
  function step(dt, inp) {
    const on = a.flying, up = on ? (inp.lift || 0) : 0, fore = on ? inp.fore : 0, steer = on ? inp.steer : 0; a.rpm += ((on || !a.landed ? 1 : 0) - a.rpm) * smooth(on ? 0.9 : 0.35, dt); if (a.rpm < 0.01 && !on) a.rpm = 0;
    const power = Plan.sm(0.6, 0.95, a.rpm), floor = under(a.x, a.z, a.y), agl = a.y - floor;
    if (!on && !a.landed) { a.vy += (-(4 + Math.min(5, agl * 0.1)) * Math.min(1, 0.25 + agl / 9) - a.vy) * smooth(1.2, dt); a.turn += (0.5 - a.turn) * smooth(0.5, dt); a.v *= Math.pow(0.72, dt); a.slip *= Math.pow(0.6, dt); }   // (nobody aboard: it winds itself down)
    else { a.vy += ((up > 0 ? up * 10 : up * 8.5) * power - (power < 0.5 && !a.landed ? 3 : 0) - a.vy) * smooth(up ? 1.9 : 2.8, dt); a.turn += (steer * (1.25 - 0.45 * Math.min(1, Math.abs(a.v) / 40)) * power - a.turn) * smooth(3.4, dt); }
    if (a.landed) { a.v *= Math.pow(0.02, dt); a.slip *= Math.pow(0.02, dt); a.turn *= Math.pow(0.02, dt); if (a.vy < 0) a.vy = 0; if (a.vy > 0.4) a.landed = false; }
    else { const top = inp.surge ? 62 : 46; a.v += ((fore > 0 ? fore * top : fore * 16) - a.v) * smooth(fore ? 0.62 : 0.85, dt) * (on ? 1 : 0); a.slip += (a.turn * a.v * 0.28 - a.slip) * smooth(1.1, dt); }
    a.h += a.turn * dt; const fx = Math.sin(a.h), fz = -Math.cos(a.h); a.vx = fx * a.v + fz * a.slip; a.vz = fz * a.v - fx * a.slip;   // (it slides to the outside of a fast turn)
    let nx = a.x + a.vx * dt, nz = a.z + a.vz * dt, ny = a.y + a.vy * dt, hit = 0; const sp = Math.hypot(a.v, a.slip);
    if (ny > TOP) { ny = TOP; a.vy = Math.min(0, a.vy); } const far = Math.hypot(nx, nz); if (far > 1700) { nx *= 1700 / far; nz *= 1700 / far; }
    // trees to their tops, the tower and the lookout, and anything else that stands up
    if (ny < 17 && !a.landed) { const t = Nature.trunkNear(nx, nz, ny > 9 ? 3.2 : 4.4), o = ny < 12 ? Build.push(nx, nz, 2.6) : { hit: null }; if (t) { const dx = nx - t.x, dz = nz - t.z, d = Math.hypot(dx, dz) || 1; if (ny > 12.5) { ny = Math.max(ny, a.y + dt * 2); a.vy = Math.max(a.vy, 1.5); hit = sp * 0.4; } else { nx = a.x + dx / d * 3 * dt; nz = a.z + dz / d * 3 * dt; hit = sp; } } else if (o.hit) { nx = o.x; nz = o.z; hit = sp; } }
    if (hit > 2) { if ((bumped -= dt) <= 0 || hit > 8) { if (bumped <= 0) { Sound.bump(Math.min(1, hit / 25)); if (on) Cam.shake(Math.min(1, hit / 18)); } bumped = 0.6; } a.v *= -0.25; a.slip *= -0.25; } else bumped = Math.max(0, bumped - dt);
    const f = under(nx, nz, ny); if (ny <= f) { const sink = -a.vy; if (!a.landed) { if (sink > 3.2 || sp > 9) { Sound.bump(Math.min(1, (sink + sp * 0.4) / 14)); if (on) Cam.shake(Math.min(1, sink / 9)); } else Sound.thud(nx, nz, 0.6); if (f < 0.1) Boats.splash(nx, 0.2, nz, 30, 2.4); } if (sp > 9 && !a.landed) { a.vy = 1.6; a.v *= 0.72; ny = f + 0.02; } else { a.landed = up <= 0; ny = f; a.vy = Math.max(0, a.vy); } }
    else if (ny - f > 0.15) a.landed = false;
    a.x = nx; a.y = ny; a.z = nz;
    if (a.rpm > 0.55 && ny - f < 9) { if (!a.landed || Math.abs(a.vy) > 0.2) Crowd.shoo(nx, nz, 7.5); if (f < 0.1) { spray += dt * 50 * a.rpm; while (spray > 1) { spray--; const q = Math.random() * 6.283, r = 2.5 + Math.random() * 5; Boats.splash(nx + Math.cos(q) * r, 0.12, nz + Math.sin(q) * r, 1, 0.7); } } }
  }
  function pose(dt) {
    const loose = a.landed ? 0 : 1, t = World.time.value; a.pitch += ((a.landed ? 0 : -Math.max(-0.16, Math.min(0.3, (a.want || 0) * 0.17 + a.v * 0.0026))) - a.pitch) * smooth(2.6, dt); a.roll += ((a.landed ? 0 : -a.turn * (0.1 + Math.min(1, Math.abs(a.v) / 40) * 0.38)) - a.roll) * smooth(2.8, dt);
    a.root.position.set(a.x, a.y + loose * Math.sin(t * 1.3) * 0.06, a.z); a.root.rotation.set(a.pitch + loose * Math.sin(t * 0.9) * 0.012, -a.h, a.roll + loose * Math.sin(t * 1.1 + 1) * 0.014, 'YXZ');
    if (rotor) { rotor.rotation.y += a.rpm * 31 * dt; tail.rotation.x += a.rpm * 47 * dt; disc.material.opacity = Plan.sm(0.35, 0.95, a.rpm) * 0.55; }
  }
  function update(dt, inp) { if (!a.ready) return; if (!a.flying && a.landed && a.rpm === 0) return; a.want = a.flying ? inp.fore : 0; step(dt, inp); pose(dt); const c = World.camera.position; Sound.rotor(a.rpm, Math.min(1, Math.abs(a.vy) / 8), Math.hypot(c.x - a.x, c.y - a.y, c.z - a.z) - 11); if (!a.flying && a.landed && a.rpm === 0) Sound.rotor(0); }
  return { a, load, update, HOME, home() { [a.x, a.z] = HOME; a.y = Build.floorAt(a.x, a.z, 9); a.v = a.vy = a.slip = a.turn = 0; a.landed = true; pose(1); }, near: (x, z, y, r) => a.ready && a.landed && Math.hypot(a.x - x, a.z - z) < r && Math.abs(a.y - y) < 2.2, agl: () => a.y - under(a.x, a.z, a.y) };
})();
