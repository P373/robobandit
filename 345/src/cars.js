// The family's cars, parked on the driveway, and driving them about the neighborhood.
//
// Two cars at their published sizes (2026 Tesla Model Y: 4.80 m long, 1.92 m wide, 1.62 m high, 2.89 m wheelbase;
// 2026 Subaru Ascent: 5.00 x 1.93 x 1.82 m with its roof rails, 2.89 m wheelbase), dressed in generic modeled bodies
// from EBITDA Hero's car pack (assets/vehicles/: Comrade1280's "Generic passenger car pack", CC BY 4.0), the
// hatchback for the Tesla and the SUV for the Subaru, stretched to each one's size and painted its color. They are
// stand-ins of the right size and kind, not the makers' designs. If the models can't load, a simple sketch from each
// car's side silhouette stands in.
//
// Driving: simple, steady car physics (go, brake, reverse once stopped, steering tighter at low speed) on the real
// ground, with the body tilting to it. Houses, trees and the other car stop it. The camera follows from behind.
'use strict';

const Cars = (() => {
  const group = new THREE.Group(), list = [];
  let driving = null, floorAt = null, PACK = {};

  // the pack's models: each body's meshes (paint, glass, lamps) and its wheel, with the size and wheel centers it was
  // built to (gltf extras: len, width, height, r, wheels; the nose toward -z, the wheels' outer face toward +x)
  async function load(base = 'assets/vehicles/') {
    const L = new THREE.GLTFLoader();
    await Promise.all(['hatchback', 'suv'].map(async name => {
      try {
        const buf = await Files.binary(base + name + '.glb'), gltf = await new Promise((res, rej) => L.parse(buf, base, res, rej));
        const part = n => { const out = []; gltf.scene.getObjectByName(n)?.traverse(m => { if (m.isMesh) out.push(m); }); return out; };
        gltf.scene.updateMatrixWorld(true);
        PACK[name] = { body: part('body'), wheel: part('wheel'), ...gltf.parser.json.extras, ...(gltf.parser.json.asset.extras || {}), ...(gltf.scene.userData || {}) };
      } catch (e) { console.warn('Car model ' + name + ' failed; a sketch stands in', e); }
    }));
  }
  // the pack's paint: where the picture's mask (its alpha) says paint, our color over the picture's shading
  // (the SUV's picture has no mask, and its shading is of a near-black car: `lift` brightens that shading and paints
  // all of it, so its trim is the paint's darker shade)
  function packPaint(src, color, lift) {
    const m = new THREE.MeshPhysicalMaterial({ map: src.map, color, metalness: 0, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 });
    m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', lift ? `#ifdef USE_MAP
        vec4 packTex = texture2D( map, vMapUv );
        diffuseColor.rgb *= clamp( pow( pow( packTex.rgb, vec3( 1.0 / 2.2 ) ) * ${lift.toFixed(1)}, vec3( 0.5 ) ), 0.1, 1.05 );   // (in the picture's own sRGB values)
      #endif` : `#ifdef USE_MAP
        vec4 packTex = texture2D( map, vMapUv );
        diffuseColor.rgb = mix( packTex.rgb, min( packTex.rgb * 1.25, vec3( 1.5 ) ) * diffuseColor.rgb, packTex.a );
      #endif`); };
    m.customProgramCacheKey = () => 'pack-paint' + (lift || '');
    return m;
  }
  function packModel(S, P) {
    const g = new THREE.Group(), inner = new THREE.Group(), body = new THREE.Group(); g.add(inner); inner.add(body);
    // stretched to the real car's size: the nose (the pack's -z) turned to +x
    const kx = S.W / P.width, ky = S.H / P.height, kz = S.L / P.len;
    body.rotation.y = -Math.PI / 2; body.scale.set(kx, ky, kz);
    const glass = new THREE.MeshPhysicalMaterial({ color: '#1a2026', roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.82, clearcoat: 1 });
    const lens = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.04, transparent: true, opacity: 0.18, depthWrite: false });
    for (const src of P.body) {
      const k = src.material.name, mat = k === 'glass' ? glass : k === 'lens' ? lens : k === 'optics' ? new THREE.MeshStandardMaterial({ map: src.material.map, roughness: 0.25, metalness: 0.2 }) : packPaint(src.material, S.paint, S.packLift);
      const m = new THREE.Mesh(src.geometry, mat); m.applyMatrix4(src.matrixWorld); m.castShadow = k !== 'glass' && k !== 'lens'; m.receiveShadow = true; body.add(m);
    }
    // wheels: at the pack's centers (stretched), round (scaled the same every way), the outer face out on each side
    const wmat = new THREE.MeshStandardMaterial({ map: P.wheel[0]?.material.map, roughness: 0.6, metalness: 0.3 }), kr = S.r / P.r, wheels = [];
    const front = Math.min(...P.wheels.map(c => c[2]));
    for (const c of P.wheels) {
      const w = new THREE.Group(), spin = new THREE.Group(), face = new THREE.Group();
      w.position.set(-c[2] * kz, c[1] * ky, c[0] * kx);   // (the pack's -z is our +x; its +x our +z)
      face.rotation.y = -Math.PI / 2; face.scale.set(c[0] < 0 ? -kr : kr, kr, kr);
      for (const src of P.wheel) { const m = new THREE.Mesh(src.geometry, wmat); m.castShadow = true; face.add(m); }
      spin.add(face); w.add(spin); inner.add(w); wheels.push({ w, front: Math.abs(c[2] - front) < 0.3 });
    }
    return { g, wheels };
  }

  const SPECS = {
    modelY: {
      name: 'Tesla Model Y', L: 4.797, W: 1.92, wheelbase: 2.89, frontOH: 0.93, track: 1.64, r: 0.355,
      H: 1.624, paint: '#a3121b', accel: 5.5, top: 27, pack: 'hatchback',
      // side silhouette, (x from the rear, y up), meters: the body, and the glass above the beltline
      body: [[0.05, 0.3], [4.6, 0.3], [4.77, 0.45], [4.797, 0.62], [4.72, 0.78], [3.85, 0.96], [0.3, 1.0], [0.06, 0.93], [0, 0.62]],
      cabin: [[0.28, 0.98], [3.82, 0.95], [3.05, 1.52], [2.6, 1.624], [1.25, 1.6], [0.5, 1.36], [0.2, 1.02]],
      glassRoof: true, rim: '#2d3035',
    },
    ascent: {
      name: 'Subaru Ascent', L: 4.998, W: 1.93, wheelbase: 2.89, frontOH: 0.98, track: 1.63, r: 0.37,
      H: 1.82, paint: '#eef0ef', accel: 3.6, top: 25, pack: 'suv', packLift: 9,
      body: [[0.06, 0.34], [4.75, 0.34], [4.95, 0.52], [4.998, 0.76], [4.9, 0.99], [3.95, 1.09], [0.15, 1.1], [0, 0.88], [0.02, 0.5]],
      cabin: [[0.12, 1.08], [3.93, 1.08], [3.2, 1.64], [2.85, 1.7], [0.45, 1.71], [0.12, 1.52]],
      roofRails: true, cladding: true, rim: '#b9bcbf',
    },
  };

  function model(S) {
    const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
    const paint = new THREE.MeshPhysicalMaterial({ color: S.paint, roughness: 0.28, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.08 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x14191e, roughness: 0.05, metalness: 0.7 });
    const black = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.6 });
    const add = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; inner.add(m); return m; };
    const extrude = (pts, depth, bevel) => {
      const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x - S.L / 2, y)));
      const geo = new THREE.ExtrudeGeometry(sh, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 4 });
      geo.translate(0, 0, -(depth - 2 * bevel) / 2); geo.computeVertexNormals(); return geo;
    };
    add(extrude(S.body, S.W, 0.07), paint);
    add(extrude(S.cabin, S.W * 0.84, 0.05), glass);
    if (!S.glassRoof) {   // a painted roof over the glass, with rails
      const roofPts = S.cabin.filter(([, y]) => y > 1.6);
      const x0 = Math.min(...roofPts.map(p => p[0])) - S.L / 2 + 0.05, x1 = Math.max(...roofPts.map(p => p[0])) - S.L / 2 - 0.05;
      const r = add(new THREE.BoxGeometry(x1 - x0, 0.04, S.W * 0.8), paint); r.position.set((x0 + x1) / 2, 1.72, 0);
      if (S.roofRails) for (const s of [-1, 1]) { const rr = add(new THREE.BoxGeometry(x1 - x0 + 0.2, 0.06, 0.05), black); rr.position.set((x0 + x1) / 2, 1.79, s * S.W * 0.36); }
    }
    // pillars between the side windows, in the body color (or black on the Tesla)
    const bPillar = add(new THREE.BoxGeometry(0.12, 0.5, S.W * 0.86), S.glassRoof ? black : paint); bPillar.position.set(S.L * 0.04, 1.28, 0);
    if (S.cladding) {   // black wheel-arch and rocker cladding
      const c = add(new THREE.BoxGeometry(S.L * 0.92, 0.14, S.W + 0.02), black); c.position.set(0, 0.38, 0);
    }
    // lights: a full-width light bar front and back on the Tesla; lamps and a grille on the Subaru
    const lit = (c, i) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i, roughness: 0.3 });
    if (S.glassRoof) {
      const f = add(new THREE.BoxGeometry(0.04, 0.025, S.W * 0.86), lit('#e8f2ff', 1.2), false); f.position.set(S.L / 2 - 0.08, 0.76, 0);
      const r = add(new THREE.BoxGeometry(0.04, 0.035, S.W * 0.9), lit('#d0101a', 0.8), false); r.position.set(-S.L / 2 + 0.07, 0.95, 0);
    } else {
      for (const s of [-1, 1]) {
        const h = add(new THREE.BoxGeometry(0.05, 0.1, 0.36), lit('#f4f8ff', 1), false); h.position.set(S.L / 2 - 0.08, 0.86, s * 0.66);
        const t = add(new THREE.BoxGeometry(0.05, 0.22, 0.2), lit('#c01018', 0.7), false); t.position.set(-S.L / 2 + 0.06, 0.95, s * 0.78);
      }
      const gr = add(new THREE.BoxGeometry(0.05, 0.26, 0.95), black); gr.position.set(S.L / 2 + 0.0, 0.72, 0);
    }
    // wheels: tires and rims, front ones on a steering knuckle
    const tire = new THREE.CylinderGeometry(S.r, S.r, 0.26, 24); tire.rotateX(Math.PI / 2);
    const rimG = new THREE.CylinderGeometry(S.r * 0.66, S.r * 0.66, 0.27, 10); rimG.rotateX(Math.PI / 2);
    const rimM = new THREE.MeshStandardMaterial({ color: S.rim, roughness: 0.35, metalness: 0.8 });
    const rearX = -S.L / 2 + (S.L - S.wheelbase - S.frontOH), frontX = rearX + S.wheelbase, wheels = [];
    for (const [x, front] of [[frontX, true], [rearX, false]]) for (const s of [-1, 1]) {
      const w = new THREE.Group(); w.position.set(x, S.r, s * (S.track / 2));
      const t = new THREE.Mesh(tire, black), rm = new THREE.Mesh(rimG, rimM); t.castShadow = true; w.add(t, rm); inner.add(w);
      wheels.push({ w, front });
    }
    // mirrors
    for (const s of [-1, 1]) { const m = add(new THREE.BoxGeometry(0.18, 0.1, 0.16), S.glassRoof ? paint : black); m.position.set(S.L / 2 - 1.75, 1.02, s * (S.W / 2 + 0.06)); }
    inner.rotation.y = 0;   // (the car's nose is +x; the outer group turns it to its heading)
    return { g, wheels };
  }

  function make(kind, x, z, heading) {
    const S = SPECS[kind], { g, wheels } = PACK[S.pack] ? packModel(S, PACK[S.pack]) : model(S);
    const car = { kind, S, g, wheels, pos: new THREE.Vector3(x, 0, z), heading, v: 0, steer: 0, roll: 0 };
    place(car); group.add(g); list.push(car); return car;
  }
  const fwd = h => [Math.sin(h), -Math.cos(h)];
  function groundAt(x, z) { const g = World.heightAt(x, z), f = floorAt ? floorAt(x, z) : null; return f != null ? Math.max(g, f) : g; }
  // sit the car on the ground at its four wheels, tilted to them
  function place(car) {
    const S = car.S, [fx, fz] = fwd(car.heading), rx = -fz, rz = fx, a = S.wheelbase / 2, b = S.track / 2;
    const h = (u, v) => groundAt(car.pos.x + fx * u + rx * v, car.pos.z + fz * u + rz * v);
    const fl = h(a, -b), fr = h(a, b), bl = h(-a, -b), br = h(-a, b);
    car.pos.y = (fl + fr + bl + br) / 4;
    const pitch = Math.atan2((fl + fr) - (bl + br), 2 * S.wheelbase), roll = Math.atan2((fr + br) - (fl + bl), 2 * S.track);
    car.g.position.copy(car.pos);
    car.g.rotation.set(0, 0, 0); car.g.rotateY(Math.PI / 2 - car.heading); car.g.rotateZ(pitch); car.g.rotateX(-roll);
    for (const wh of car.wheels) if (wh.front) wh.w.rotation.y = -car.steer * 0.55;
  }
  // would the car's outline at (x, z, heading) hit something?
  function hits(car, x, z, heading) {
    const S = car.S, [fx, fz] = fwd(heading), rx = -fz, rz = fx;
    for (const [u, v] of [[S.L / 2, 0], [S.L / 2, -S.W / 2], [S.L / 2, S.W / 2], [-S.L / 2, -S.W / 2], [-S.L / 2, S.W / 2], [0, -S.W / 2], [0, S.W / 2], [S.L / 4, 0], [-S.L / 2, 0]]) {
      const px = x + fx * u + rx * v, pz = z + fz * u + rz * v;
      if (Site.inBuilding(px, pz, 0.05) || Hood.inBuilding(px, pz)) return true;   // (trees are handled by treeBump)
    }
    for (const o of list) if (o !== car && Math.hypot(o.pos.x - x, o.pos.z - z) < (S.L + o.S.L) / 2 * 0.55) {
      // two cars: a closer check along their lengths
      const [ox, oz] = fwd(o.heading);
      for (let t = -0.45; t <= 0.45; t += 0.15) for (let u = -0.45; u <= 0.45; u += 0.15) {
        const ax = x + fx * S.L * t, az = z + fz * S.L * t, bx = o.pos.x + ox * o.S.L * u, bz = o.pos.z + oz * o.S.L * u;
        if (Math.hypot(ax - bx, az - bz) < (S.W + o.S.W) / 2 * 0.95) return true;
      }
    }
    return false;
  }

  // trees: a trunk (0.3 m) the car's outline overlaps pushes the car off it, and the car loses speed as squarely as
  // it hit: a glancing blow scrapes past, a head-on one stops it with a little bounce. Never a wall it can be wedged on.
  const TRUNK = 0.3;
  function treeBump(car, x, z, h) {
    const S = car.S, [fx, fz] = fwd(h), rx = -fz, rz = fx, L2 = S.L / 2, W2 = S.W / 2;
    let px = 0, pz = 0, head = 0;
    for (const t of Trees.around(x, z, Math.hypot(L2, W2) + TRUNK)) {
      const dx = t[0] - x, dz = t[1] - z, u = dx * fx + dz * fz, v = dx * rx + dz * rz;
      const cu = Math.max(-L2, Math.min(L2, u)), cv = Math.max(-W2, Math.min(W2, v));
      let nu = u - cu, nv = v - cv, d = Math.hypot(nu, nv), depth;
      if (d > 1e-4) { if (d >= TRUNK) continue; nu /= d; nv /= d; depth = TRUNK - d; }
      else {   // the trunk inside the outline: out by the nearest side
        const gaps = [[L2 - u, 1, 0], [u + L2, -1, 0], [W2 - v, 0, 1], [v + W2, 0, -1]].sort((a, b) => a[0] - b[0])[0];
        nu = gaps[1]; nv = gaps[2]; depth = gaps[0] + TRUNK;
      }
      px -= (nu * fx + nv * rx) * depth; pz -= (nu * fz + nv * rz) * depth;   // (n points from the car to the tree)
      if (Math.sign(nu) === Math.sign(car.v) && Math.abs(nu) > 0.3) head = Math.max(head, Math.abs(nu));
    }
    return { px, pz, head };
  }

  function update(dt, inp) {
    for (const car of list) {
      if (car !== driving) { if (Math.abs(car.v) > 0.01) car.v *= Math.pow(0.1, dt); else continue; }
      const S = car.S, mine = car === driving;
      if (mine) {
        // go and brake; once stopped, the brake reverses
        const boost = inp.boost ? 1.6 : 1, top = S.top * (inp.boost ? 1.25 : 1);   // (Shift / Ⓧ boosts, as in EBITDA Hero)
        if (inp.throttle > 0) car.v += (car.v < 0 ? 9 : S.accel * boost * (1 - Math.max(0, car.v) / top)) * inp.throttle * dt;
        if (inp.brake > 0) car.v -= (car.v > 0.3 ? 9 : 2.5) * inp.brake * dt;
        if (car.v < -6) car.v = -6;
        if (inp.handbrake) car.v *= Math.pow(0.02, dt);
        car.steer += (inp.steer - car.steer) * Math.min(1, dt * 6);
      }
      car.v *= Math.pow(0.82, dt);   // rolling resistance and air
      if (!inp.throttle && !inp.brake && Math.abs(car.v) < 0.15) car.v = 0;
      // the bicycle model: turning rate from speed, wheelbase and the wheels' angle (less lock at speed)
      const lock = 0.6 / (1 + Math.abs(car.v) / 14), turn = car.v / S.wheelbase * Math.tan(car.steer * lock);
      const nh = car.heading + turn * dt, [fx, fz] = fwd(nh), nx = car.pos.x + fx * car.v * dt, nz = car.pos.z + fz * car.v * dt;
      // too steep a step (a wall of earth) stops it like anything else
      const climb = groundAt(nx + fx * S.L / 2 * Math.sign(car.v || 1), nz + fz * S.L / 2 * Math.sign(car.v || 1)) - car.pos.y;
      // (already wedged against something: let it move, so it can always back or steer out)
      const wedged = hits(car, car.pos.x, car.pos.z, car.heading);
      car.blocked = wedged ? null : hits(car, nx, nz, nh) ? 'hit' : climb > 1.2 ? 'climb ' + climb.toFixed(2) : null;   // (why it stopped, for tests)
      let bx = nx, bz = nz;
      if (!car.blocked) {
        const b = treeBump(car, nx, nz, nh);
        if (b.px || b.pz) {
          bx += b.px; bz += b.pz;
          if (b.head > 0.85) { car.v *= -0.2; car.blocked = 'tree'; } else car.v *= 1 - 0.8 * b.head * Math.min(1, dt * 20);
          if (hits(car, bx, bz, nh) && !wedged) { bx = nx; bz = nz; }   // (pushed into a wall: stay where it was going)
        }
      }
      if (car.blocked === 'hit' || (car.blocked || '').startsWith('climb')) { car.v *= -0.15; }
      else { car.pos.x = bx; car.pos.z = bz; car.heading = nh; }
      const lim = 1900; car.pos.x = Math.max(-lim, Math.min(lim, car.pos.x)); car.pos.z = Math.max(-lim, Math.min(lim, car.pos.z));
      car.spin = (car.spin || 0) + car.v * dt / S.r;
      for (const wh of car.wheels) wh.w.children.forEach(c => { c.rotation.z = -car.spin; });
      place(car);
    }
  }

  return {
    group, list, load, make, update, SPECS,
    build() { World.scene.add(group); },
    set floorAt(fn) { floorAt = fn; },
    get driving() { return driving; },
    // the nearest car within r meters of (x, z)
    near(x, z, r = 3.5) { let best = null, bd = r; for (const c of list) { const d = Math.hypot(c.pos.x - x, c.pos.z - z) - c.S.L / 4; if (d < bd) { bd = d; best = c; } } return best; },
    enter(car) { driving = car; car.v = 0; },
    // out of the car: where the driver's door opens, or the other side if that's blocked
    exit() {
      const car = driving; if (!car) return null; driving = null; car.steer = 0;
      const [fx, fz] = fwd(car.heading), rx = -fz, rz = fx;
      for (const s of [-1, 1]) {
        const x = car.pos.x + rx * s * (car.S.W / 2 + 0.7) + fx * 0.3, z = car.pos.z + rz * s * (car.S.W / 2 + 0.7) + fz * 0.3;
        if (!Site.inBuilding(x, z) && !Hood.inBuilding(x, z, 0.3)) return { x, z, heading: car.heading };
      }
      return { x: car.pos.x + rx * -(car.S.W / 2 + 0.7), z: car.pos.z + rz * -(car.S.W / 2 + 0.7), heading: car.heading };
    },
    // is (x, z) inside a car, within pad meters? (for the walker)
    blocks(x, z, pad = 0) {
      for (const c of list) {
        const [fx, fz] = fwd(c.heading), dx = x - c.pos.x, dz = z - c.pos.z, u = dx * fx + dz * fz, v = dx * -fz + dz * fx;
        if (Math.abs(u) < c.S.L / 2 + pad && Math.abs(v) < c.S.W / 2 + pad) return true;
      }
      return false;
    },
  };
})();
