// Ski Cranmore in 3D: the real mountain (USGS 3DEP elevation), its forest (one tree for each crown read off the
// satellite imagery, between OpenStreetMap's trails), its lifts and lodges, and today's trails and lifts from
// Cranmore's report. Ski or snowboard with an Xbox (or any standard) controller, the keyboard or touch.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const canvas = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const SKY = new THREE.Color('#a9c9e8');
  scene.background = SKY;
  scene.fog = new THREE.FogExp2(SKY, 0.000032);   // a light winter haze: Mt Washington, 25 km off, stands clear but soft
  const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 90000);
  const resize = () => { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();

  // the winter sun at about noon: low in the south (+z is south here, +x east)
  scene.add(new THREE.HemisphereLight('#dfe9ff', '#7d84a3', 0.85));
  const sun = new THREE.DirectionalLight('#fff4e2', 2.6);
  sun.position.set(-150, 420, 900); scene.add(sun);

  let W, G, HQ, NX, NZ, CELL, HALFX, HALFZ;
  const heightAt = (x, z) => {
    let fx = (x + HALFX) / CELL, fz = (z + HALFZ) / CELL;
    fx = Math.max(0, Math.min(NX - 1.001, fx)); fz = Math.max(0, Math.min(NZ - 1.001, fz));
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * NX + i;
    // the same two triangles per cell the terrain mesh draws, so skis sit exactly on the snow you see
    const a = HQ[k], d = HQ[k + 1], b = HQ[k + NX], c = HQ[k + NX + 1];
    return (u + v <= 1 ? a + (d - a) * u + (b - a) * v : c + (b - c) * (1 - u) + (d - c) * (1 - v)) * G.scale;
  };
  const normalAt = (x, z) => {
    const e = 1.5, hx = heightAt(x + e, z) - heightAt(x - e, z), hz = heightAt(x, z + e) - heightAt(x, z - e);
    return new THREE.Vector3(-hx, 2 * e, -hz).normalize();
  };

  // ---- the report: what's open today
  let report = { trails: {}, lifts: {} };
  fetch('../reports/cranmore.json', { cache: 'no-cache' }).then((r) => r.json()).then((j) => {
    (j.trails || []).forEach((t) => (report.trails[t.name.toLowerCase()] = t.status));
    (j.lifts || []).forEach((t) => (report.lifts[t.name.toLowerCase()] = t.status));
    if (typeof refreshSigns === 'function' && W) refreshSigns();
  }).catch(() => {});
  const status = (kind, name) => report[kind][String(name).toLowerCase()];

  // ---- load the mountain
  const load = async () => {
    const [w, hb, tb, tex, fb, ftex] = await Promise.all([
      fetch('data/world.json').then((r) => r.json()),
      fetch('data/height.bin').then((r) => r.arrayBuffer()),
      fetch('data/trees.bin').then((r) => r.arrayBuffer()),
      new Promise((res) => new THREE.TextureLoader().load('data/ground.webp', res)),
      fetch('data/far.bin').then((r) => r.arrayBuffer()),
      new Promise((res) => new THREE.TextureLoader().load('data/far.webp', res)),
    ]);
    W = w; G = w.grid; NX = G.nx; NZ = G.nz; CELL = G.cell; HQ = new Uint16Array(hb);
    HALFX = (NX - 1) * CELL / 2; HALFZ = (NZ - 1) * CELL / 2;
    buildTerrain(tex); buildTrees(tb); buildLifts(); buildBuildings(); buildFar(fb, ftex); buildSigns(); buildVehicles();
  };

  function buildTerrain(tex) {
    const geo = new THREE.PlaneGeometry((NX - 1) * CELL, (NZ - 1) * CELL, NX - 1, NZ - 1);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) p.setY(k, HQ[k] * G.scale);
    geo.computeVertexNormals();
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    // fine snow grain, tiled, over the trail texture
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(150,160,190,${Math.random() * 0.12})`; g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1); }
    const grain = new THREE.CanvasTexture(c); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.repeat.set(NX / 6, NZ / 6); grain.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshLambertMaterial({ map: tex });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.grain = { value: grain };
      sh.uniforms.rep = { value: new THREE.Vector2(NX / 6, NZ / 6) };
      sh.fragmentShader = 'uniform sampler2D grain; uniform vec2 rep;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= texture2D(grain, vMapUv * rep).rgb;');
    };
    const mesh = new THREE.Mesh(geo, mat);
    scene.add(mesh);
  }

  // the view: the Presidentials and the Mount Washington Valley, 50 by 60 km round Cranmore, under the near terrain
  function buildFar(buf, tex) {
    const F = W.far, q = new Uint16Array(buf), [w0, s0, e0, n0] = F.bbox;
    const KX = 111320 * Math.cos(W.center.lat * Math.PI / 180), KY = 111320;
    const x0 = (w0 - W.center.lon) * KX, x1 = (e0 - W.center.lon) * KX, z0 = -(n0 - W.center.lat) * KY, z1 = -(s0 - W.center.lat) * KY;
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, F.nx - 1, F.nz - 1);
    geo.rotateX(-Math.PI / 2); geo.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), z = p.getZ(k);
      let y = q[k] * F.scale - G.hmin;
      // tuck it under the detailed mountain where they overlap
      if (Math.abs(x) < HALFX + 150 && Math.abs(z) < HALFZ + 150) y = Math.min(y, heightAt(x, z)) - 30;
      p.setY(k, y);
    }
    geo.computeVertexNormals();
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex })));
  }

  // ---- trees: instanced, only those near the rider drawn; a hash of all of them for collisions
  let TX, TZ, TH, TC, TK, TN, treeMeshes, hash = new Map();
  const HC = 10;
  const hkey = (i, j) => i * 100003 + j;
  function buildTrees(buf) {
    const n = new DataView(buf).getUint32(0, true); TN = n;
    const xz = new Int16Array(buf, 4, n * 2), h = new Uint8Array(buf, 4 + n * 4, n), c = new Uint8Array(buf, 4 + n * 5, n), k = new Uint8Array(buf, 4 + n * 6, n);
    TX = new Float32Array(n); TZ = new Float32Array(n); TH = new Float32Array(n); TC = new Float32Array(n); TK = k;
    for (let i = 0; i < n; i++) {
      TX[i] = xz[2 * i] / 10; TZ[i] = xz[2 * i + 1] / 10; TH[i] = h[i] / 10; TC[i] = c[i] / 20;
      const key = hkey(Math.floor(TX[i] / HC), Math.floor(TZ[i] / HC));
      let a = hash.get(key); if (!a) hash.set(key, (a = [])); a.push(i);
    }
    // a conifer: dark spruce tiers with snow on them; a hardwood: a grey trunk and a bare lilac-grey crown
    // limbs: cylinders from points on the trunk out and up, merged into one geometry (unit tree: 1 tall, crown radius 1)
    function limbs() {
      const parts = [], rnd = (() => { let a = 7; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })();
      const limb = (from, to, r) => {
        const d = new THREE.Vector3().subVectors(to, from), len = d.length();
        const c = new THREE.CylinderGeometry(r * 0.6, r, len, 4, 1, true); c.translate(0, len / 2, 0);
        c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); c.translate(from.x, from.y, from.z);
        parts.push(c.toNonIndexed());
      };
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2 + rnd() * 0.6, y0 = 0.3 + rnd() * 0.25, out = 0.55 + rnd() * 0.35;
        const p0 = new THREE.Vector3(0, y0, 0), p1 = new THREE.Vector3(Math.cos(a) * out, y0 + 0.35 + rnd() * 0.15, Math.sin(a) * out);
        limb(p0, p1, 0.035);
        for (let k = 0; k < 2; k++) { const b = a + (k ? 0.5 : -0.5); limb(p1, new THREE.Vector3(p1.x + Math.cos(b) * 0.3, p1.y + 0.2 + rnd() * 0.1, p1.z + Math.sin(b) * 0.3), 0.018); }
      }
      let n = 0; parts.forEach((p) => (n += p.attributes.position.count));
      const pos = new Float32Array(n * 3); let o = 0;
      parts.forEach((p) => { pos.set(p.attributes.position.array, o); o += p.attributes.position.array.length; });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
    }
    const cone = (r0, y0, y1) => { const g = new THREE.ConeGeometry(r0, y1 - y0, 7, 1); g.translate(0, (y0 + y1) / 2, 0); return g; };
    const MAXI = 26000;
    const mk = (geo, color, extra) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(Object.assign({ color, flatShading: true }, extra || {})), MAXI); m.count = 0; m.frustumCulled = false; scene.add(m); return m; };
    treeMeshes = {
      trunk: mk((() => { const g = new THREE.CylinderGeometry(0.05, 0.09, 1, 5); g.translate(0, 0.5, 0); return g; })(), '#5a4a42'),
      fir: [mk(cone(1, 0.15, 0.6), '#24412f'), mk(cone(0.78, 0.4, 0.82), '#2a4a36'), mk(cone(0.5, 0.62, 1.02), '#335a40')],
      firSnow: mk(cone(0.6, 0.55, 0.74), '#f2f5fb'),
      // a bare hardwood: limbs reaching up and out in a vase, and a faint haze of twigs that gives the woods
      // their lilac-grey winter colour from a distance
      crown: mk((() => { const g = new THREE.IcosahedronGeometry(1, 1); g.scale(1, 0.6, 1); g.translate(0, 0.68, 0); return g; })(), '#b9a3b3', { transparent: true, opacity: 0.17, depthWrite: false }),
      branch: mk(limbs(), '#6a5a58'),
    };
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  let lastTreeAt = null;
  const TREE_R = 420;
  function updateTrees(px, pz, force) {
    if (!force && lastTreeAt && Math.hypot(px - lastTreeAt[0], pz - lastTreeAt[1]) < 35) return;
    lastTreeAt = [px, pz];
    const M = treeMeshes; let nf = 0, nh = 0;
    const r = Math.ceil(TREE_R / HC), ci = Math.floor(px / HC), cj = Math.floor(pz / HC);
    const set = (mesh, idx, x, y, z, sx, sy, yaw) => { _q.setFromAxisAngle(_up, yaw); _s.set(sx, sy, sx); _p.set(x, y, z); _m.compose(_p, _q, _s); mesh.setMatrixAt(idx, _m); };
    for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
      if (di * di + dj * dj > r * r) continue;
      const a = hash.get(hkey(ci + di, cj + dj)); if (!a) continue;
      for (const i of a) {
        const x = TX[i], z = TZ[i], y = heightAt(x, z) - 0.2, hgt = TH[i], cr = TC[i], yaw = (i * 2.399) % 6.283;
        if (TK[i]) {
          if (nf >= 26000) continue;
          set(M.trunk, nf + nh, x, y, z, cr * 0.5, hgt, yaw);
          M.fir.forEach((m) => set(m, nf, x, y, z, cr, hgt, yaw)); set(M.firSnow, nf, x, y + hgt * 0.03, z, cr * 1.02, hgt, yaw + 0.4); nf++;
        } else {
          if (nh >= 26000 - nf) continue;
          set(M.trunk, nf + nh, x, y, z, cr * 0.45, hgt * 0.75, yaw);
          set(M.crown, nh, x, y, z, cr * 0.95, hgt, yaw); set(M.branch, nh, x, y, z, cr, hgt, yaw + 1); nh++;
        }
      }
    }
    window.__trees = [nf, nh, TN];
    M.trunk.count = nf + nh; M.fir.forEach((m) => (m.count = nf)); M.firSnow.count = nf; M.crown.count = nh; M.branch.count = nh;
    [M.trunk, M.firSnow, M.crown, M.branch, ...M.fir].forEach((m) => (m.instanceMatrix.needsUpdate = true));
  }
  // the nearest trunk the rider would hit
  function treeHit(x, z, rad) {
    const ci = Math.floor(x / HC), cj = Math.floor(z / HC);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const a = hash.get(hkey(ci + di, cj + dj)); if (!a) continue;
      for (const i of a) { const dx = TX[i] - x, dz = TZ[i] - z, rr = rad + 0.18 + TC[i] * 0.06; if (dx * dx + dz * dz < rr * rr) return i; }
    }
    return -1;
  }

  // ---- lifts, as Cranmore has them: the Skimobile Express (a detachable quad) and the South Quad, the Lookout
  // and Schneider triples, the C-More double, and two magic carpets. Tubular towers with a crossarm and sheave
  // trains, bullwheel terminals, a cable each way, and chairs with the right number of seats, backrest,
  // armrests and a safety bar with footrest.
  const LIFT_KIND = { 'skimobile express': { seats: 4, detach: true, color: '#1f5fc2', gap: 38 }, 'south quad': { seats: 4, color: '#3e4c59', gap: 24 },
    'lookout triple': { seats: 3, color: '#3e4c59', gap: 22 }, 'schneider triple': { seats: 3, color: '#3e4c59', gap: 22 }, 'c-more double': { seats: 2, color: '#3e4c59', gap: 18 } };
  // merge simple parts, each coloured, into one geometry
  function merge(parts) {
    let n = 0; parts.forEach(([g]) => (n += g.toNonIndexed().attributes.position.count));
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
    parts.forEach(([g, c]) => { const ng = g.toNonIndexed(), p = ng.attributes.position.array, cc = new THREE.Color(c); pos.set(p, o * 3); for (let i = 0; i < p.length / 3; i++) col.set([cc.r, cc.g, cc.b], (o + i) * 3); o += p.length / 3; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
  }
  const bx = (w, h, d, x, y, z, rx = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); g.translate(x, y, z); return g; };
  const cyl = (r, h, x, y, z, axis) => { const g = new THREE.CylinderGeometry(r, r, h, 8); if (axis === 'x') g.rotateZ(Math.PI / 2); if (axis === 'z') g.rotateX(Math.PI / 2); g.translate(x, y, z); return g; };
  function chairGeometry(seats, color) {
    // origin at the grip on the cable; the chair hangs 2.3 m below, facing +z (down the hill when going up)
    const W2 = seats * 0.56, P = [];
    const frame = '#2d3748', pad = color;
    P.push([cyl(0.04, 2.0, 0, -1.0, -0.25), frame]);                                  // hanger
    P.push([bx(0.12, 0.12, 0.35, 0, 0, -0.1), '#1f2933']);                              // grip
    P.push([bx(0.06, 0.06, 0.35, 0, -2.0, -0.08), frame]);
    P.push([bx(W2, 0.06, 0.06, 0, -2.0, 0.08), frame]);                                 // top bar
    P.push([bx(W2, 0.1, 0.5, 0, -2.3, 0.15), pad]);                                     // seat
    P.push([bx(W2, 0.55, 0.08, 0, -2.0, -0.08, -0.12), pad]);                           // backrest
    [-W2 / 2, W2 / 2].forEach((x) => { P.push([bx(0.05, 0.05, 0.5, x, -2.05, 0.15), frame]); P.push([cyl(0.025, 0.3, x, -2.2, 0.38), frame]); });   // armrests
    P.push([bx(W2 * 0.9, 0.04, 0.04, 0, -1.75, 0.55), frame]);                          // safety bar, up
    P.push([bx(0.04, 0.04, 0.55, -W2 * 0.45, -1.75, 0.3), frame], [bx(0.04, 0.04, 0.55, W2 * 0.45, -1.75, 0.3), frame]);
    return merge(P);
  }
  function towerGeometry(h) {
    const P = [];
    const t = new THREE.CylinderGeometry(0.28, 0.42, h, 10); t.translate(0, h / 2, 0); P.push([t, '#7b8794']);
    P.push([bx(6.2, 0.35, 0.35, 0, h + 0.1, 0), '#7b8794']);                            // crossarm
    [-2.3, 2.3].forEach((x) => { P.push([bx(0.35, 0.3, 2.2, x, h - 0.15, 0), '#3e4c59']); for (let k = -2; k <= 2; k++) P.push([cyl(0.13, 0.08, x, h - 0.3, k * 0.42, 'x'), '#1f2933']); });   // sheave trains
    P.push([bx(5.4, 0.06, 0.6, 0, h + 0.4, 0.5), '#9aa5b1']);                            // catwalk
    return merge(P);
  }
  function terminalGeometry(detach) {
    const P = [];
    if (detach) {   // the Skimobile's long terminal house with its bullwheel inside
      P.push([bx(9, 4.5, 16, 0, 4.2, 0), '#e4e7eb'], [bx(10, 0.5, 17, 0, 6.7, 0), '#1f5fc2'], [bx(0.8, 6.5, 0.8, -3.5, 1.0, 5), '#7b8794'], [bx(0.8, 6.5, 0.8, 3.5, 1.0, -5), '#7b8794']);
    } else {
      P.push([cyl(0.5, 7.5, 0, 3.75, 0), '#7b8794']);
      const wheel = new THREE.CylinderGeometry(2.4, 2.4, 0.35, 24); wheel.translate(0, 8.6, 0); P.push([wheel, '#c53030']);
      P.push([bx(1.2, 1.0, 1.2, 0, 8.0, 0), '#3e4c59']);
    }
    return merge(P);
  }
  const lifts = [];
  function buildLifts() {
    const vmat = new THREE.MeshLambertMaterial({ vertexColors: true });
    W.lifts.forEach((L) => {
      const [a, b] = L.p, carpet = L.k === 'magic_carpet';
      const ya = heightAt(a[0], a[1]), yb = heightAt(b[0], b[1]);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const st = status('lifts', L.n);
      const lift = { name: L.n, a: new THREE.Vector3(a[0], ya, a[1]), b: new THREE.Vector3(b[0], yb, b[1]), len, carpet, chairs: [] };
      lifts.push(lift);
      if (carpet) {   // a covered conveyor belt
        const m = new THREE.Mesh(merge([[bx(1.3, 0.2, len, 0, 0.1, 0), '#2d3748'], [bx(1.8, 0.08, len, 0, 2.3, 0), '#8ecae6'], [bx(0.08, 2.2, len, -0.9, 1.2, 0), '#d9e2ec'], [bx(0.08, 2.2, len, 0.9, 1.2, 0), '#d9e2ec']]), vmat);
        m.position.set((a[0] + b[0]) / 2, (ya + yb) / 2, (a[1] + b[1]) / 2); m.lookAt(b[0], yb, b[1]); scene.add(m); return;
      }
      const K = LIFT_KIND[L.n.toLowerCase()] || { seats: 3, color: '#3e4c59', gap: 22 };
      const dir = new THREE.Vector3(b[0] - a[0], 0, b[1] - a[1]).normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x), yaw = Math.atan2(dir.x, dir.z);
      const H = 9.5, nT = Math.max(2, Math.round(len / 75));
      // where the cable runs: towers carry it H above the ground, or above the straight line between the terminals
      const topAt = (t) => { const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; return Math.max(heightAt(x, z), ya + (yb - ya) * t) + H; };
      const cable = (off) => { const pts = []; for (let i = 0; i <= nT * 4; i++) { const t = i / (nT * 4), x = a[0] + (b[0] - a[0]) * t + side.x * off, z = a[1] + (b[1] - a[1]) * t + side.z * off; const tt = (i % 4) / 4, sag = Math.sin(tt * Math.PI) * 0.6; pts.push(new THREE.Vector3(x, topAt(t) - sag, z)); } return pts; };
      for (let i = 1; i < nT; i++) {
        const t = i / nT, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, gy = heightAt(x, z), top = topAt(t);
        const m = new THREE.Mesh(towerGeometry(top - gy), vmat); m.position.set(x, gy, z); m.rotation.y = yaw + Math.PI / 2; scene.add(m);
      }
      [[a, ya, 0], [b, yb, 1]].forEach(([p, y, top]) => { const m = new THREE.Mesh(terminalGeometry(K.detach), vmat); m.position.set(p[0], y, p[1]); m.rotation.y = yaw; scene.add(m); });
      [2.3, -2.3].forEach((off) => { const g = new THREE.BufferGeometry().setFromPoints(cable(off)); scene.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#1f2933' }))); });
      lift.up = cable(2.3); lift.down = cable(-2.3); lift.seats = K.seats;
      const cg = chairGeometry(K.seats, K.color), nC = Math.max(4, Math.round(len / K.gap));
      for (let i = 0; i < nC * 2; i++) { const m = new THREE.Mesh(cg, vmat); scene.add(m); lift.chairs.push({ g: m, t: (i % nC) / nC + (i >= nC ? 0.5 / nC : 0), up: i < nC }); }
      lift.moving = st !== 'closed';
      // place them now (a closed lift's chairs hang still)
      lift.chairs.forEach((c) => { const p = along(c.up ? lift.up : lift.down, c.up ? c.t : 1 - c.t); c.g.position.copy(p); c.g.rotation.y = yaw + (c.up ? 0 : Math.PI); });
    });
  }
  const along = (pts, t) => { const f = Math.max(0, Math.min(0.9999, t)) * (pts.length - 1), i = f | 0, u = f - i; return pts[i].clone().lerp(pts[i + 1], u); };
  function updateChairs(dt) {
    lifts.forEach((L) => {
      if (!L.up || !L.moving) return;
      L.chairs.forEach((c) => {
        c.t = (c.t + dt * 2.3 / L.len) % 1;
        const p = along(c.up ? L.up : L.down, c.up ? c.t : 1 - c.t);
        c.g.position.copy(p);
      });
    });
  }

  // ---- snowmobiles and groomers, parked about the mountain: walk up, E / Y to get on, drive, E / Y to get off
  const vehicles = [];
  function sledGeometry() {
    const P = [], red = '#c8102e', blk = '#1f2933', gry = '#9aa5b1';
    P.push([bx(1.05, 0.45, 2.1, 0, 0.55, 0.15), red]);                          // body
    const hood = new THREE.CylinderGeometry(0.5, 0.55, 0.9, 10, 1, false, 0, Math.PI); hood.rotateZ(Math.PI / 2); hood.rotateY(Math.PI / 2); hood.translate(0, 0.75, 1.0); P.push([hood, red]);
    P.push([bx(0.9, 0.42, 0.05, 0, 1.15, 0.62, -0.5), '#a3d5f0']);             // windshield
    P.push([bx(0.55, 0.22, 1.1, 0, 0.92, -0.45), blk]);                          // seat
    P.push([bx(0.95, 0.06, 0.08, 0, 1.12, 0.35), blk]);                          // handlebar
    P.push([bx(0.55, 0.35, 2.0, 0, 0.22, -0.4), blk]);                           // track
    [-0.48, 0.48].forEach((x) => { P.push([bx(0.12, 0.05, 1.2, x, 0.03, 1.25), gry]); P.push([bx(0.06, 0.45, 0.08, x, 0.28, 1.2), blk]); });   // skis and struts
    P.push([bx(0.5, 0.12, 0.05, 0, 0.75, 1.42), '#fff6c2']);                     // headlight
    return merge(P);
  }
  function catGeometry() {
    // a modern piste groomer, after a PistenBully 600: red body and cab, wide black tracks on road wheels with
    // grip cleats, a white 12-way blade in front on hydraulic arms, a tiller with a rubber finisher behind,
    // a glass cab with black pillars, LED lights and an orange beacon
    const P = [], red = '#d0021b', blk = '#16191d', dk = '#2d3339', gry = '#6b7580', wht = '#eef1f4', glass = '#7fb2cf';
    const L = 5.0;   // track length
    [-1, 1].forEach((sd) => {
      const x = sd * 1.75;
      P.push([bx(1.25, 0.18, L - 0.5, x, 1.05, 0), blk], [bx(1.25, 0.18, L - 0.5, x, 0.09, 0), blk]);     // the belt, top and bottom
      [-1, 1].forEach((e) => { const w = new THREE.CylinderGeometry(0.52, 0.52, 1.25, 16); w.rotateZ(Math.PI / 2); w.translate(x, 0.57, e * (L / 2 - 0.25)); P.push([w, blk]); });   // round ends
      for (let k = 0; k < 22; k++) P.push([bx(1.3, 0.05, 0.07, x, 1.15, -L / 2 + 0.35 + k * 0.205), gry]);   // cleats
      for (let k = 0; k < 22; k++) P.push([bx(1.3, 0.05, 0.07, x, 0.0, -L / 2 + 0.35 + k * 0.205), gry]);
      for (let k = 0; k < 6; k++) { const w = cyl(0.36, 0.22, x - sd * 0.05, 0.52, -1.9 + k * 0.76, 'x'); P.push([w, dk]); P.push([cyl(0.16, 0.24, x - sd * 0.05, 0.52, -1.9 + k * 0.76, 'x'), gry]); }   // road wheels
      P.push([bx(0.12, 0.5, L - 0.8, x - sd * 0.7, 0.6, 0), dk]);                 // inner frame
    });
    P.push([bx(2.3, 0.7, 4.3, 0, 1.0, -0.1), dk]);                                // chassis
    P.push([bx(2.5, 0.75, 2.6, 0, 1.65, -1.0), red]);                             // engine hood behind the cab
    P.push([bx(2.5, 0.12, 2.6, 0, 2.06, -1.0), '#a80018']);
    P.push([bx(1.0, 0.55, 0.06, 0, 1.75, -2.31), blk]);                           // grille
    // the cab: red base, glass all round between black pillars, a red roof with a light bar and beacon
    P.push([bx(2.3, 0.55, 2.0, 0, 1.6, 1.15), red]);
    P.push([bx(2.2, 1.25, 1.9, 0, 2.5, 1.15), glass]);
    [[-1.1, 0.2], [1.1, 0.2], [-1.1, 2.1], [1.1, 2.1]].forEach(([x, z]) => P.push([bx(0.1, 1.3, 0.1, x, 2.5, z), blk]));
    P.push([bx(2.4, 0.2, 2.15, 0, 3.22, 1.12), red], [bx(2.0, 0.1, 0.25, 0, 3.36, 1.95), blk]);
    for (let k = -3; k <= 3; k++) P.push([bx(0.18, 0.1, 0.06, k * 0.28, 3.36, 2.09), '#fffbe0']);   // LED bar
    const bea = new THREE.CylinderGeometry(0.1, 0.12, 0.22, 10); bea.translate(0.75, 3.45, 0.6); P.push([bea, '#ff8a00']);
    P.push([bx(0.06, 0.6, 0.5, -1.22, 2.4, 1.6), blk], [bx(0.06, 0.6, 0.5, 1.22, 2.4, 1.6), blk]);   // mirrors' arms
    // the blade: three white plates, angled like a 12-way blade, on arms from the chassis
    P.push([bx(2.8, 1.25, 0.18, 0, 0.8, 3.5, -0.18), wht]);
    [-1, 1].forEach((sd) => {
      const g = new THREE.BoxGeometry(1.5, 1.25, 0.18); g.rotateX(-0.18); g.rotateY(-sd * 0.42); g.translate(sd * 2.05, 0.8, 3.22); P.push([g, wht]);
      P.push([bx(0.16, 0.16, 1.6, sd * 0.85, 0.8, 2.6), gry]);                    // push arms
      const h = cyl(0.07, 1.4, sd * 0.55, 1.35, 2.75, 'z'); h.rotateX(0); P.push([h, '#c8cdd2']);   // hydraulic rams
    });
    P.push([bx(5.6, 0.08, 0.2, 0, 0.18, 3.55), '#9aa5b1']);                       // cutting edge
    // the tiller behind: a grey housing on an arm, and a long rubber finisher dragging on the snow
    P.push([bx(0.4, 0.3, 1.0, 0, 0.85, -2.95), gry]);
    P.push([bx(4.4, 0.65, 1.0, 0, 0.5, -3.75), '#c9ced3'], [bx(4.4, 0.12, 1.05, 0, 0.86, -3.75), red]);
    P.push([bx(4.5, 0.04, 1.3, 0, 0.05, -4.85), '#20252b']);
    [-2.25, 2.25].forEach((x) => P.push([bx(0.12, 0.55, 1.0, x, 0.5, -3.75), gry]));
    return merge(P);
  }
  // groomed corduroy left behind a groomer: strips laid flat on the snow
  const cordTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#f4f6fb'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#d8dde8'; for (let x = 0; x < 64; x += 8) g.fillRect(x, 0, 3, 64); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })();
  const cordMat = new THREE.MeshLambertMaterial({ map: cordTex, transparent: true, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
  const cord = []; let cordLast = null;
  function layCorduroy(V) {
    const p = V.pos;
    if (cordLast && Math.hypot(p.x - cordLast.x, p.z - cordLast.z) < 2) return;
    cordLast = p.clone();
    const back = new THREE.Vector3(Math.sin(V.head), 0, Math.cos(V.head)).multiplyScalar(-5.2);
    const g = new THREE.PlaneGeometry(4.6, 2.2); g.rotateX(-Math.PI / 2);
    const m = cord.length >= 600 ? cord.shift() : new THREE.Mesh(g, cordMat);
    const x = p.x + back.x, z = p.z + back.z;
    m.position.set(x, heightAt(x, z) + 0.06, z); m.rotation.set(0, V.head, 0);
    const n = normalAt(x, z); m.quaternion.multiplyQuaternions(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), V.head));
    if (!m.parent) scene.add(m); cord.push(m);
  }
  // the snowmobile: "Ski Patrol Snowmobile MEDPOLY" by sixonetwo (CC BY 4.0)
  let sledModel = null;
  const sledReady = new Promise((res) => {
    if (!THREE.GLTFLoader) return res(null);
    new THREE.GLTFLoader().load('vehicles/snowmobile.glb', (g) => {
      const o = g.scene, b = new THREE.Box3().setFromObject(o), sz = b.getSize(new THREE.Vector3()), k = 3.2 / sz.z;
      o.scale.setScalar(k); o.position.set(-(b.min.x + b.max.x) / 2 * k, -b.min.y * k, -(b.min.z + b.max.z) / 2 * k);
      sledModel = o; res(o);
    }, null, (e) => { console.warn('snowmobile', e); res(null); });
  });
  function buildVehicles() {
    const vmat = new THREE.MeshLambertMaterial({ vertexColors: true }), sg = sledGeometry(), cg = catGeometry();
    const put = (kind, x, z, head) => {
      // nudge onto open snow, clear of trees
      for (let r = 0; r < 60 && treeHit(x, z, kind === 'cat' ? 4 : 2) >= 0; r += 3) { x += 3 * Math.cos(r); z += 3 * Math.sin(r); }
      const m = new THREE.Group(); m.add(new THREE.Mesh(kind === 'cat' ? cg : sg, vmat)); scene.add(m);
      if (kind === 'sled') sledReady.then((o) => { if (o) { m.clear(); m.add(o.clone()); } });
      const V = { kind, mesh: m, pos: new THREE.Vector3(x, heightAt(x, z), z), head, v: 0, name: kind === 'cat' ? 'groomer' : 'snowmobile' };
      vehicles.push(V); placeVehicle(V);
    };
    const sky = lifts.find((l) => l.name === 'Skimobile Express'), sq = lifts.find((l) => l.name === 'South Quad');
    if (sky) { const d = sky.b.clone().sub(sky.a).setY(0).normalize(); put('sled', sky.b.x + d.z * 14, sky.b.z - d.x * 14, Math.atan2(-d.x, -d.z)); put('sled', sky.b.x + d.z * 17, sky.b.z - d.x * 17, Math.atan2(-d.x, -d.z)); put('cat', sky.b.x - d.z * 22 + d.x * 10, sky.b.z + d.x * 22 + d.z * 10, Math.atan2(-d.x, -d.z)); }
    if (sq) { const d = sq.b.clone().sub(sq.a).setY(0).normalize(); put('sled', sq.a.x - d.z * 14, sq.a.z + d.x * 14, Math.atan2(d.x, d.z)); put('cat', sq.a.x + d.z * 26 - d.x * 15, sq.a.z - d.x * 26 - d.z * 15, Math.atan2(d.x, d.z)); }
  }
  function placeVehicle(V) {
    const n = normalAt(V.pos.x, V.pos.z), f = new THREE.Vector3(Math.sin(V.head), 0, Math.cos(V.head)); f.addScaledVector(n, -f.dot(n)).normalize();
    const r = new THREE.Vector3().crossVectors(n, f).normalize();
    V.mesh.position.copy(V.pos); V.mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, n, f));
  }
  function drive(dt, inp) {
    const V = P.drive, cat = V.kind === 'cat';
    const top = cat ? 6.5 : 24, acc = cat ? 2.2 : 9, turn = cat ? 0.9 : 1.9;
    const n = normalAt(V.pos.x, V.pos.z), f = new THREE.Vector3(Math.sin(V.head), 0, Math.cos(V.head));
    const slope = -(n.x * f.x + n.z * f.z) * -1;   // + when the way ahead runs downhill
    V.v += (inp.tuck * acc - inp.brake * (V.v > 0.3 ? acc * 1.4 : acc * 0.5) + slope * 9.81 * (cat ? 0.05 : 0.25)) * dt;
    V.v -= V.v * (cat ? 1.2 : 0.35) * dt * (inp.tuck ? 0.15 : 1);
    V.v = Math.max(cat ? -3 : -5, Math.min(top, V.v));
    V.head -= inp.steer * turn * dt * Math.sign(V.v || 1) * Math.min(1, 0.3 + Math.abs(V.v) / 4);
    const nx = V.pos.x + Math.sin(V.head) * V.v * dt, nz = V.pos.z + Math.cos(V.head) * V.v * dt;
    if (treeHit(nx, nz, cat ? 2.6 : 1) >= 0) { if (cat) { /* a groomer pushes small trees aside... not here: it stops */ } if (Math.abs(V.v) > 8 && inp.pad) rumble(inp.pad, 300, 0.8); V.v = 0; }
    else { V.pos.x = Math.max(-HALFX + 8, Math.min(HALFX - 8, nx)); V.pos.z = Math.max(-HALFZ + 8, Math.min(HALFZ - 8, nz)); }
    V.pos.y = heightAt(V.pos.x, V.pos.z);
    placeVehicle(V);
    if (cat && Math.abs(V.v) > 0.5) layCorduroy(V);
    if (inp.pad && Math.abs(V.v) > 1) rumble(inp.pad, 60, cat ? 0.25 : 0.08 + Math.abs(V.v) / 120);
    // the rider goes with it: on the seat, or in the cab
    P.pos.copy(V.pos); P.head = V.head; P.vel.set(Math.sin(V.head) * V.v, 0, Math.cos(V.head) * V.v);
  }

  // ---- a sign at the top of every trail: its name, its difficulty, and open or closed today
  const signs = [];
  function signTexture(t) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
    const st = status('trails', t.n), open = st !== 'closed';
    g.fillStyle = '#f7f3ea'; g.strokeStyle = '#5a3d2b'; g.lineWidth = 10; g.beginPath(); g.roundRect(6, 6, 500, 116, 18); g.fill(); g.stroke();
    const sx = 64, sy = 64;
    if (t.d === 'freestyle') { g.fillStyle = '#f08a24'; g.beginPath(); g.roundRect(sx - 30, sy - 18, 60, 36, 10); g.fill(); }
    else if (t.d === 'advanced' || t.d === 'expert') { g.fillStyle = '#111'; g.beginPath(); g.moveTo(sx, sy - 34); g.lineTo(sx + 34, sy); g.lineTo(sx, sy + 34); g.lineTo(sx - 34, sy); g.fill(); }
    else if (t.d === 'intermediate') { g.fillStyle = '#1f5fc2'; g.fillRect(sx - 28, sy - 28, 56, 56); }
    else { g.fillStyle = '#2b9a3e'; g.beginPath(); g.arc(sx, sy, 30, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#1f2933'; g.font = '700 44px Inter, system-ui, sans-serif'; g.textBaseline = 'middle';
    let fs = 44; while (g.measureText(t.n).width > 300 && fs > 24) { fs -= 2; g.font = `700 ${fs}px Inter, system-ui, sans-serif`; }
    g.fillText(t.n, 112, st ? 48 : 64);
    if (st) { g.font = '700 26px Inter, system-ui, sans-serif'; g.fillStyle = open ? '#2b9a3e' : '#b5413b'; g.fillText(open ? 'OPEN' : 'CLOSED', 112, 92); }
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; return tx;
  }
  function buildSigns() {
    const seen = new Set(), post = new THREE.MeshLambertMaterial({ color: '#5a3d2b' }), postG = new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6);
    W.trails.forEach((t) => {
      if (seen.has(t.n)) return; seen.add(t.n);
      const [x, z] = t.p[0], [x2, z2] = t.p[Math.min(2, t.p.length - 1)];
      // set at the trail's edge, facing up the hill
      const dx = x2 - x, dz = z2 - z, l = Math.hypot(dx, dz) || 1, sx = x - dz / l * 9, sz = z + dx / l * 9, y = heightAt(sx, sz);
      const p = new THREE.Mesh(postG, post); p.position.set(sx, y + 1.2, sz); scene.add(p);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: signTexture(t), depthTest: true }));
      sp.scale.set(3.2, 0.8, 1); sp.position.set(sx, y + 2.6, sz); scene.add(sp);
      signs.push({ sp, y, sx, sz, n: t.n });
    });
  }
  // after the report arrives, the signs say open or closed
  const refreshSigns = () => signs.forEach((s) => { const t = W.trails.find((x) => x.n === s.n); s.sp.material.map = signTexture(t); s.sp.material.needsUpdate = true; });

  // ---- lodges and huts from OpenStreetMap's footprints
  function buildBuildings() {
    const wall = new THREE.MeshLambertMaterial({ color: '#7b4b2a' }), roof = new THREE.MeshLambertMaterial({ color: '#f4f6fa' });
    W.buildings.forEach((b) => {
      const sh = new THREE.Shape(b.p.map(([x, z]) => new THREE.Vector2(x, -z)));
      const y = Math.min(...b.p.map(([x, z]) => heightAt(x, z)));
      const h = b.n ? 9 : 6;
      const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, wall); m.position.y = y - 1; scene.add(m);
      const r = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.8, bevelEnabled: false }).rotateX(-Math.PI / 2), roof); r.position.y = y - 1 + h; scene.add(r);
    });
  }

  // ---- input: the controller (standard mapping, as Xbox pads report), the keyboard, touch
  const keys = new Set();
  addEventListener('keydown', (e) => { keys.add(e.code); if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); });
  addEventListener('keyup', (e) => keys.delete(e.code));
  const touch = { steer: 0, brake: false, jump: false, lift: false, map: false };
  let tId = null, tX0 = 0;
  canvas.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; tId = t.identifier; tX0 = t.clientX; }, { passive: true });
  canvas.addEventListener('touchmove', (e) => { for (const t of e.changedTouches) if (t.identifier === tId) touch.steer = Math.max(-1, Math.min(1, (t.clientX - tX0) / 90)); }, { passive: true });
  canvas.addEventListener('touchend', (e) => { for (const t of e.changedTouches) if (t.identifier === tId) { tId = null; touch.steer = 0; } }, { passive: true });
  const hold = (id, k) => { const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); touch[k] = true; }); ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, () => (touch[k] = false))); };
  hold('t-brake', 'brake'); hold('t-jump', 'jump'); hold('t-lift', 'lift'); hold('t-map', 'map');
  let padPrev = [], usingPad = false;
  function readInput() {
    const k = (...c) => c.some((x) => keys.has(x));
    const inp = {
      steer: (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0) + touch.steer,
      tuck: k('KeyW', 'ArrowUp') ? 1 : 0, brake: k('KeyS', 'ArrowDown') || touch.brake ? 1 : 0,
      jump: k('Space') || touch.jump, grab: k('ShiftLeft', 'ShiftRight') ? 'mute' : k('KeyG') ? 'tail' : '', flipAx: 0, spinAx: 0, lift: k('KeyE') || touch.lift, swap: k('Tab'), reset: k('KeyR'), flip: k('KeyQ'), map: k('KeyM') || touch.map, cam: k('KeyC'),
    };
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter((g) => g && g.connected) : [];
    const g = pads[0];
    if (g) {
      const btn = (i) => g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > 0.5);
      const ax = Math.abs(g.axes[0]) > 0.12 ? g.axes[0] : 0;
      if (ax || g.buttons.some((b) => b.pressed)) usingPad = true;
      inp.steer += ax;
      inp.tuck = Math.max(inp.tuck, g.buttons[7] ? g.buttons[7].value : 0);
      inp.brake = Math.max(inp.brake, g.buttons[6] ? g.buttons[6].value : 0);
      inp.jump = inp.jump || btn(0); inp.lift = inp.lift || btn(3); inp.swap = inp.swap || btn(2); inp.reset = inp.reset || btn(9); inp.flip = inp.flip || btn(1); inp.map = inp.map || btn(8); inp.cam = inp.cam || btn(11); inp.dUp = btn(12) && !padPrev[12]; inp.dDown = btn(13) && !padPrev[13];
      const rx = Math.abs(g.axes[2]) > 0.3 ? g.axes[2] : 0, ry = Math.abs(g.axes[3]) > 0.3 ? g.axes[3] : 0;
      inp.spinAx = rx; inp.flipAx = -ry; if (!inp.grab) inp.grab = btn(5) ? 'mute' : btn(4) ? 'tail' : '';
      inp.pad = g; inp.start = btn(9) && !padPrev[9]; inp.aNew = btn(0) && !padPrev[0];
      padPrev = g.buttons.map((b) => b.pressed);
    }
    inp.steer = Math.max(-1, Math.min(1, inp.steer));
    return inp;
  }
  const rumble = (pad, ms, mag) => { try { pad && pad.vibrationActuator && pad.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: mag, weakMagnitude: mag }); } catch (e) { /* no rumble */ } };

  // ---- the rider: one of Quaternius' rigged people (CC0, as EBITDA Hero uses them) in a ski suit, helmet and
  // goggles, on skis with poles or on a board, in a motion-captured athletic crouch that deepens as you tuck
  const rider = new THREE.Group(); scene.add(rider);
  let body, sport = 'ski', person = null;
  const jacket = ['#d64545', '#2463c5', '#f0b429', '#2b9a3e', '#7c5cc4'][Math.floor(Math.random() * 5)];
  const sex = Math.random() < 0.5 ? 'm' : 'f';
  let PEOPLE = null;
  const peopleReady = new Promise((res) => {
    if (!THREE.GLTFLoader || !THREE.SkeletonUtils) return res(null);
    const L = new THREE.GLTFLoader(), get = (f) => new Promise((r, j) => L.load('people/' + f, r, null, j));
    Promise.all(['man.glb', 'woman.glb', 'anims.glb'].map(get)).then(([m, w, an]) => {
      PEOPLE = { m, f: w, clips: {} }; an.animations.forEach((c) => (PEOPLE.clips[c.name] = c)); res(PEOPLE);
    }).catch((e) => { console.warn('people', e); res(null); });
  });
  // the riders picked from Sketchfab (CC BY): Skiing Lady by lancehuang526 and Snowboarder Onirix by onirix
  let PRO = {}; let look = 'pro';
  const proReady = new Promise((res) => {
    if (!THREE.GLTFLoader || !THREE.SkeletonUtils) return res(null);
    const L = new THREE.GLTFLoader(), get = (f) => new Promise((r) => L.load('people/' + f, r, null, (e) => { console.warn(f, e); r(null); }));
    Promise.all([get('lady.glb'), get('onirix.glb')]).then(([a, b]) => { PRO = { ski: a, board: b }; res(PRO); });
  });
  function makePro(kind) {
    const g = PRO[kind]; if (!g) return null;
    const sc = THREE.SkeletonUtils.clone(g.scene);
    sc.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; if (/ground/i.test(o.name)) o.visible = false; } });
    const inner = new THREE.Group(); inner.add(sc);
    const holder = new THREE.Group(); holder.add(inner);
    const mixer = new THREE.AnimationMixer(sc), A = {};
    g.animations.forEach((c) => (A[c.name] = mixer.clipAction(c)));
    let hips = null; sc.traverse((o) => { if (!hips && o.isBone && /spine_02|^spine_24/.test(o.name)) hips = o; });
    const skis = []; sc.traverse((o) => { if (/^ski[._]?[LR]$/.test(o.name)) skis.push(o); });
    const first = A.Scene || A.Idle; first.play(); mixer.update(0);
    // scale to a rider in a skiing crouch, about 1.5 m, feet on the snow
    sc.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(sc, true), h = box.max.y - box.min.y;
    const k = 1.5 / h; inner.scale.setScalar(k); inner.position.y = -box.min.y * k;
    if (kind === 'board') holder.rotation.y = -Math.PI / 2;
    return { kind, holder, inner, mixer, A, hips, skis, k, ox: (box.min.x + box.max.x) / 2 * k, oz: (box.min.z + box.max.z) / 2 * k };
  }
  const V = () => new THREE.Vector3();
  function makePerson() {
    const sc = THREE.SkeletonUtils.clone(PEOPLE[sex].scene);
    const C = (h) => new THREE.Color(h);
    const COL = { skin: C(sex === 'm' ? '#e0a98a' : '#edbf9f'), jacket: C(jacket), pants: C('#22303f'), glove: C('#14181f'), boot: C('#39424e') };
    sc.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      o.frustumCulled = false;
      if (o.material.name === 'MI_Eyes') return;
      if (o.material.name === 'MI_Hair_1') { o.visible = false; return; }
      const g = (o.geometry = o.geometry.clone()), SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, bones = o.skeleton.bones;
      const cols = new Float32Array(SI.count * 3);
      for (let i = 0; i < SI.count; i++) {
        let best = 0, bw = -1;
        for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w > bw) { bw = w; best = SI.getComponent(i, k); } }
        const n = bones[best].name;
        const c = /^Head/.test(n) ? COL.skin : /hand|thumb|index|middle|ring|pinky/.test(n) ? COL.glove : /foot|ball/.test(n) ? COL.boot : /pelvis|thigh|calf/.test(n) ? COL.pants : COL.jacket;
        cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      o.material = new THREE.MeshLambertMaterial({ vertexColors: true });
    });
    const holder = new THREE.Group(); holder.add(sc);
    sc.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(sc), hgt = bb.max.y - bb.min.y;
    sc.scale.multiplyScalar(1.74 / hgt); sc.position.y = -bb.min.y * 1.74 / hgt;
    const mixer = new THREE.AnimationMixer(sc);
    const act = (n, once) => { const c = PEOPLE.clips[n]; if (!c) return null; const a = mixer.clipAction(c); if (once) { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; } a.play(); a.setEffectiveWeight(0); return a; };
    const A = { idle: act('Idle_Loop'), land: act('Jump_Land'), air: act('Jump_Loop'), sit: act('Sitting_Idle_Loop'), fall: act('Roll', true) };
    // find the landing's deepest crouch and hold it
    const pel = sc.getObjectByName('pelvis');
    let tc = 0;
    if (A.land && pel) {
      let low = 1e9; A.land.setEffectiveWeight(1);
      for (let t = 0; t <= A.land.getClip().duration; t += 0.04) { A.land.time = t; mixer.update(0); sc.updateMatrixWorld(true); const y = pel.getWorldPosition(V()).y; if (y < low) { low = y; tc = t; } }
      A.land.time = tc; A.land.paused = true; A.land.setEffectiveWeight(0);
    }
    holder.add(sc);
    // helmet and goggles ride on the head bone
    mixer.update(0); holder.updateMatrixWorld(true);
    const head = sc.getObjectByName('Head');
    if (head) {
      const hp = head.getWorldPosition(V());
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 10, 0, Math.PI * 2, 0, Math.PI / 1.75), new THREE.MeshLambertMaterial({ color: '#1f2933' }));
      helmet.position.set(hp.x, hp.y + 0.1, hp.z - 0.005); holder.add(helmet); head.attach(helmet);
      const gog = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.065, 0.05), new THREE.MeshLambertMaterial({ color: '#f0b429', emissive: '#6b4b00' }));
      gog.position.set(hp.x, hp.y + 0.085, hp.z + 0.1); holder.add(gog); head.attach(gog);
    }
    return { holder, sc, mixer, A, tc, hands: [sc.getObjectByName('hand_l'), sc.getObjectByName('hand_r')], feet: [sc.getObjectByName('foot_l'), sc.getObjectByName('foot_r')], fallT: 0 };
  }
  function buildRider() {
    if (body) rider.remove(body);
    body = new THREE.Group();
    const M = (c) => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c)); m.position.set(x, y, z); return m; };
    person = PEOPLE ? makePerson() : null;
    if (person) {
      body.add(person.holder);
      if (sport === 'board') person.holder.rotation.y = -Math.PI / 2;
    } else {
      // (until the people load, or if they can't: a simple figure)
      const hips = new THREE.Group(); hips.name = 'hips'; body.add(hips);
      hips.add(box(0.36, 0.55, 0.26, jacket, 0, 0.42, 0));
      const hd = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), M('#1f2933')); hd.position.set(0, 0.84, 0.02); hips.add(hd);
      body.add(box(0.13, 0.6, 0.15, '#22303f', -0.11, 0.3, 0), box(0.13, 0.6, 0.15, '#22303f', 0.11, 0.3, 0));
      if (sport === 'board') hips.rotation.y = -1.2;
    }
    const gear = new THREE.Group(); gear.name = 'gear'; body.add(gear);
    if (sport === 'ski') {
      const skiG = new THREE.BoxGeometry(0.085, 0.03, 1.72); skiG.translate(0, 0.015, 0.06);
      const tip = new THREE.BoxGeometry(0.085, 0.03, 0.14); tip.rotateX(-0.45); tip.translate(0, 0.045, 0.98);
      const skiM = M('#e12d39');
      body.userData.skis = [-0.1, 0.1].map((x) => { const g2 = new THREE.Group(); g2.add(new THREE.Mesh(skiG, skiM), new THREE.Mesh(tip, skiM)); g2.position.x = x; gear.add(g2); return g2; });
      const poleG = new THREE.CylinderGeometry(0.011, 0.011, 1, 6); poleG.translate(0, -0.5, 0);
      const poleM = M('#b7c0cb');
      body.userData.poles = [0, 1].map(() => { const p = new THREE.Mesh(poleG, poleM); const bsk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.01, 8), M('#1f2933')); bsk.position.y = -0.92; p.add(bsk); body.add(p); return p; });
    } else {
      const bg = new THREE.BoxGeometry(0.29, 0.035, 1.5); bg.translate(0, 0.018, 0);
      gear.add(new THREE.Mesh(bg, M('#2b6cb0')));
      const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.035, 16, 1, false, 0, Math.PI), M('#2b6cb0'));
      nose.position.set(0, 0.018, 0.75); nose.rotation.y = -Math.PI / 2; gear.add(nose);
      const tail = nose.clone(); tail.position.z = -0.75; tail.rotation.y = Math.PI / 2; gear.add(tail);
    }
    const seat = new THREE.Group(); seat.name = 'seat';
    seat.visible = false; body.add(seat);
    body.userData.pro = look === 'pro' ? makePro(sport) : null;
    if (body.userData.pro) body.add(body.userData.pro.holder);
    rider.add(body);
  }
  peopleReady.then((p) => { if (p && body) buildRider(); });
  proReady.then((p) => { if (p && body) buildRider(); });

  // ---- state and physics
  const P = { drive: null, pos: new THREE.Vector3(), vel: new THREE.Vector3(), head: 0, air: false, vy: 0, crash: 0, riding: null, lean: 0, tuck: 0, skate: 0, skateT: 0, leg: 0, charge: 0, yawVis: 0, spin: 0,
    edge: 0, side: 1, skid: 0, brake: 0, wobble: 0, comp: 0, flip: 0, spinRate: 0, flipRate: 0, flipArm: true, airT: 0, peak: 0, popped: false, grab: '', grabMix: 0, grabs: [], grabT: 0, hold: 0, landT: 0, score: 0, combo: { n: 0, pts: 0, t: 0 } };
  const startAtSummit = () => {
    // the top of Middle, below the summit hut, pointing down the fall line
    const t = W.trails.find((x) => x.n === 'Middle') || W.trails[0];
    const [ax, az] = t.p[0];
    P.pos.set(ax, 0, az); P.pos.y = heightAt(ax, az);
    const n = normalAt(ax, az); P.head = Math.atan2(n.x, n.z); P.vel.set(0, 0, 0); P.air = false; P.crash = 0; P.riding = null; P.drive = null; if (rider) rider.visible = true;
    updateTrees(P.pos.x, P.pos.z, true);
  };
  const g = 9.81;
  // riding backwards: pointing against the way you're going
  const isSwitch = () => P.vel.length() > 1 && Math.cos(P.head - Math.atan2(P.vel.x, P.vel.z)) < 0;
  let swapHeld = false, liftHeld = false, jumpHeld = false, flipHeld = false;
  function step(dt, inp) {
    if (inp.swap && !swapHeld) { sport = sport === 'ski' ? 'board' : 'ski'; buildRider(); }
    swapHeld = inp.swap;
    if (inp.reset) { startAtSummit(); if (window.cranmoreMissions) window.cranmoreMissions.event('reset'); return; }
    if (P.drive) {
      if (inp.lift && !liftHeld) {   // get off beside it
        const V = P.drive, side = V.kind === 'cat' ? 3.2 : 1.6;
        P.pos.set(V.pos.x + Math.cos(V.head) * side, 0, V.pos.z - Math.sin(V.head) * side); P.pos.y = heightAt(P.pos.x, P.pos.z);
        P.vel.set(0, 0, 0); P.drive = null; rider.visible = true; liftHeld = true; updateTrees(P.pos.x, P.pos.z, true); return;
      }
      liftHeld = inp.lift; drive(dt, inp); return;
    }
    if (P.riding) { rideLift(dt); return; }
    if (P.crash > 0) {
      P.crash -= dt; P.vel.multiplyScalar(Math.exp(-3 * dt)); P.pos.addScaledVector(P.vel, dt); P.pos.y = heightAt(P.pos.x, P.pos.z);
      if (P.crash <= 0) { P.vel.set(0, 0, 0); }
      return;
    }
    const n = normalAt(P.pos.x, P.pos.z);
    const ski = sport === 'ski';
    const speed = P.vel.length();
    // The riding model follows Rimefall's (github.com/ammosu/rimefall, MIT): the edge rolls toward the stick and
    // the turn it carves is capped by speed; a charged pop; spins and flips that keep their momentum and spot the
    // nearest landing when you let go; grabs; and a landing graded by how hard and how square you come down.
    const clamp1 = (v) => Math.max(-1, Math.min(1, v)), sat = (v) => Math.max(0, Math.min(1, v));
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    P.wobble = Math.max(0, P.wobble - dt * 0.7);
    P.comp += (0 - P.comp) * Math.min(1, dt * 5);
    // W / RT: slow, you skate (push off one leg, then the other); fast, you tuck
    const skating = !P.air && inp.tuck > 0.3 && speed < 9;
    P.skate += ((skating ? 1 : 0) - P.skate) * Math.min(1, dt * 6);
    P.tuck += ((skating || P.air ? 0 : inp.tuck) - P.tuck) * Math.min(1, dt * 6);
    P.brake += (inp.brake - P.brake) * Math.min(1, dt * 12);
    // B / Q: a quick 180, to ride backwards (switch) or back again
    if (inp.flip && !flipHeld && !P.air) { P.head += Math.PI; P.yawVis -= Math.PI; flash(isSwitch() ? 'Riding switch' : 'Facing forward'); }
    flipHeld = inp.flip;
    P.yawVis *= Math.exp(-dt * 9);
    // hold jump to crouch and load it (full in half a second); let go to pop
    let pop = 0;
    if (!inp.jump && jumpHeld) { const c = sat(P.charge / 0.48); pop = ski ? 2.6 + 3.2 * c : 2.3 + 3.4 * c; }
    P.charge = inp.jump ? P.charge + dt : 0;
    const fwdH = new THREE.Vector3(Math.sin(P.head), 0, Math.cos(P.head));
    const fwd = fwdH.clone().addScaledVector(n, -fwdH.dot(n)).normalize();   // along the snow
    if (P.air) {
      P.airT += dt;
      if (pop && !P.popped && P.airT < 0.16) { P.vy += pop; P.popped = true; }   // a late pop off a lip still counts
      // spins (A/D, stick) and flips (W/S, right stick: pressed after you leave the snow) build while held; let go
      // and you open out toward the nearest half turn (spin) or whole turn (flip) you can still reach
      if (!inp.tuck && !inp.brake && !inp.flipAx) P.flipArm = true;
      const flipIn = P.flipArm ? clamp1((inp.tuck > 0.5 ? 1 : 0) - (inp.brake > 0.5 ? 1 : 0) + (inp.flipAx || 0)) : 0;
      const turnInAir = (angle, rate, input, top, interval) => {
        if (input) return rate + (input * top - rate) * Math.min(1, 13 * dt);
        const target = Math.round((angle + rate * 0.085) / interval) * interval, delta = target - angle;
        if (Math.abs(delta) > 1.26) return rate + (0 - rate) * Math.min(1, (rate * delta < 0 ? 6 : 1.1) * dt);
        return rate + (Math.max(-top, Math.min(top, delta * 10)) - rate) * Math.min(1, 24 * dt);
      };
      P.spinRate = turnInAir(P.spin, P.spinRate, -clamp1(inp.steer + (inp.spinAx || 0)), 8.1, Math.PI);
      P.flipRate = turnInAir(P.flip, P.flipRate, flipIn, 6.25, Math.PI * 2);
      P.head += P.spinRate * dt; P.spin += P.spinRate * dt; P.flip += P.flipRate * dt;
      // grabs: Shift / RB a mute (an indy on a board), G / LB a tail; held a fifth of a second, it counts
      if (inp.grab) {
        P.grabMix = Math.min(1, P.grabMix + 6 * dt); P.hold += dt;
        if (P.hold > 0.18 && !P.grabs.includes(inp.grab)) P.grabs.push(inp.grab);
        P.grabT = Math.max(P.grabT, P.hold);
      } else { P.grabMix = Math.max(0, P.grabMix - 5.5 * dt); P.hold = 0; }
      P.grab = inp.grab || (P.grabMix > 0 ? P.grab : '');
      const drag = 1 - 0.0017 * speed * dt; P.vel.multiplyScalar(drag); P.vy *= drag;
      P.vy -= g * dt; P.pos.addScaledVector(P.vel, dt); P.pos.y += P.vy * dt;
      P.peak = Math.max(P.peak, P.pos.y - heightAt(P.pos.x, P.pos.z));
      const gy = heightAt(P.pos.x, P.pos.z);
      if (P.pos.y <= gy) { P.pos.y = gy; land(n, inp, ski); if (P.crash > 0) return; }
    } else {
      // the edge rolls toward the stick; the turn it carves tightens with speed, up to a limit
      P.edge += (clamp1(inp.steer) - P.edge) * Math.min(1, dt * (ski ? 13.8 : 10.5));
      const e = Math.abs(P.edge);
      if (e > 0.2) P.side = Math.sign(P.edge);
      P.lean += ((-P.edge * Math.min(1, speed / 8)) * 0.55 * (1 + 0.3 * P.wobble * Math.sin(P.airT * 0 + performance.now() / 60)) - P.lean) * Math.min(1, dt * 8);
      let rate = Math.min(1.7, 28 / Math.max(1, speed), speed / (16 * Math.cos(Math.min(1.2, e))) + 0.7) + 0.35 * P.brake;
      rate = Math.max(rate, 1.8 * sat(1 - speed / 4));   // at a standstill you step round
      P.head -= Math.sign(P.edge) * e * rate * (ski ? 1 : 0.92) * (1 - 0.55 * P.wobble) * dt;
      // gravity along the slope, snow friction, air drag
      const ga = new THREE.Vector3(0, -g, 0); ga.addScaledVector(n, -ga.dot(n));
      P.vel.addScaledVector(ga, dt);
      P.vel.addScaledVector(n, -P.vel.dot(n));
      const along = P.vel.dot(fwd);
      const lat = P.vel.clone().addScaledVector(fwd, -along);
      // the edges hold: sideways speed bleeds off (a skid); flat skis slip more than edged ones
      const grip = (ski ? 5.5 : 4.8) + 3 * e + 4 * P.brake;
      lat.multiplyScalar(Math.exp(-grip * dt));
      let a2 = along;
      // braking at speed is a hockey stop: the skis come round sideways and scrub hard
      const sv = Math.abs(a2);
      const decel = (0.045 * n.y * g) + (0.0062 * (1 - 0.42 * P.tuck) + 0.0012 * e * e) * sv * sv + 0.9 * e * e * sat(sv / 5)
        + P.brake * (5 + 0.45 * sv) + (isSwitch() ? 0.3 : 0) + P.wobble * 0.9;
      a2 = Math.sign(a2) * Math.max(0, sv - decel * dt);
      P.skid += ((P.brake > 0.3 && sv > 4 ? P.side * P.brake * 1.25 : P.edge * 0.08) - P.skid) * Math.min(1, dt * 9);
      // skating: a push every half second, off alternate legs, along the way you're pointing
      if (skating) {
        P.skateT -= dt;
        if (P.skateT <= 0) { P.skateT = ski ? 0.45 : 0.65; P.leg ^= 1; a2 += (a2 < -0.5 ? -1 : 1) * (ski ? 1.9 : 1.3); if (inp.pad) rumble(inp.pad, 50, 0.2); }
      }
      a2 = Math.max(-36, Math.min(36, a2));
      P.vel.copy(fwd).multiplyScalar(a2).add(lat);
      // trees: a trunk stops you; fast, it's a crash
      const nx = P.pos.x + P.vel.x * dt, nz = P.pos.z + P.vel.z * dt;
      const hit = treeHit(nx, nz, 0.35);
      if (hit >= 0) {
        const sp = P.vel.length();
        if (sp > 6) { P.crash = 1.6; P.vel.multiplyScalar(-0.15); flash('Tree! 🌲'); endCombo(); if (inp.pad) rumble(inp.pad, 400, 1); }
        else {   // slow: glance off the trunk and slide round it
          const tx = P.pos.x - TX[hit], tz = P.pos.z - TZ[hit], tl = Math.hypot(tx, tz) || 1, into = (P.vel.x * tx + P.vel.z * tz) / tl;
          if (into < 0) { P.vel.x -= into * tx / tl; P.vel.z -= into * tz / tl; }
          P.vel.multiplyScalar(0.85); P.pos.x += tx / tl * 0.03 + P.vel.x * dt; P.pos.z += tz / tl * 0.03 + P.vel.z * dt; P.pos.y = heightAt(P.pos.x, P.pos.z);
          if (inp.pad) rumble(inp.pad, 60, 0.25);
        }
        return;
      }
      P.pos.x = nx; P.pos.z = nz;
      const gy = heightAt(P.pos.x, P.pos.z);
      P.pos.y = gy;
      const takeoff = (vy, popped) => { P.air = true; P.vy = vy; P.vel.y = 0; P.pos.y += 0.05; P.popped = popped; P.airT = 0; P.peak = 0;
        P.spin = P.flip = P.spinRate = P.flipRate = 0; P.grabs = []; P.grabT = 0; P.hold = 0; P.grabMix = 0; P.flipArm = !(inp.tuck > 0.3 || inp.brake > 0.3); };
      if (pop && speed < 40) takeoff(P.vel.y + pop, true);
      else {
        // over a crest: if the snow ahead drops away below the arc you'd fly on, you leave it. Crouched (jump held)
        // you soak up the small ones
        const sp2 = Math.hypot(P.vel.x, P.vel.z);
        if (sp2 > 7) {
          const T = 0.22, vy0 = P.vel.y, ax = P.pos.x + P.vel.x * T, az = P.pos.z + P.vel.z * T;
          const arc = P.pos.y + vy0 * T - 0.5 * g * T * T;
          if (heightAt(ax, az) < arc - (inp.jump ? 0.5 : 0.18)) takeoff(vy0, false);
        }
      }
      if (P.combo.n && (P.combo.t -= dt) <= 0) endCombo();
    }
    jumpHeld = inp.jump;
    // keep to the mapped mountain
    P.pos.x = Math.max(-HALFX + 5, Math.min(HALFX - 5, P.pos.x)); P.pos.z = Math.max(-HALFZ + 5, Math.min(HALFZ - 5, P.pos.z));
    // lifts: at a bottom station, ride
    const near = lifts.find((L) => !L.carpet && L.up && Math.hypot(P.pos.x - L.a.x, P.pos.z - L.a.z) < 22);
    const pr = $('prompt'), tl = $('t-lift');
    const car = vehicles.find((V) => Math.hypot(P.pos.x - V.pos.x, P.pos.z - V.pos.z) < (V.kind === 'cat' ? 7 : 4.5));
    if (car && P.vel.length() < 4) {
      pr.hidden = false; tl.hidden = false; tl.textContent = 'Drive';
      pr.textContent = `${usingPad ? 'Y' : matchMedia('(pointer: coarse)').matches ? 'Drive' : 'E'}: drive the ${car.name}`;
      if (inp.lift && !liftHeld) { if (window.cranmoreMissions) window.cranmoreMissions.event('drive', car.kind); P.drive = car; car.v = 0; rider.visible = car.kind !== 'cat'; pr.hidden = true; flash(`${usingPad ? 'RT go · LT brake/reverse · Y get off' : 'W go · S brake/reverse · E get off'}`); }
    } else if (near && P.vel.length() < 6) { tl.textContent = 'Ride';
      const st = status('lifts', near.name), closed = st === 'closed';
      pr.hidden = false; tl.hidden = closed;
      pr.textContent = closed ? `${near.name} is closed today` : `${usingPad ? 'Y' : matchMedia('(pointer: coarse)').matches ? 'Ride' : 'E'}: ride the ${near.name}`;
      if (!closed && inp.lift && !liftHeld) { P.riding = { L: near, t: 0 }; if (window.cranmoreMissions) window.cranmoreMissions.event('lift', near.name); const seat = body.getObjectByName('seat'); seat.clear(); const cm = new THREE.Mesh(chairGeometry(near.seats || 3, (LIFT_KIND[near.name.toLowerCase()] || {}).color || '#3e4c59'), new THREE.MeshLambertMaterial({ vertexColors: true })); cm.position.set(0.28 * ((near.seats || 3) - 1) / 2 - 0.28 * ((near.seats || 3) - 1), 2.75, 0.05); seat.add(cm); pr.hidden = true; tl.hidden = true; }
    } else { pr.hidden = true; tl.hidden = true; }
    liftHeld = inp.lift;
  }

  // ---- tricks: a name for what you did, points for it, and a combo for tricks strung together
  const GRAB_NAME = { mute: () => (sport === 'ski' ? 'Mute' : 'Indy'), tail: () => 'Tail' };
  function trickName(halfs, flips, grabs) {
    const parts = [];
    if (flips) parts.push((Math.abs(flips) === 2 ? 'Double ' : Math.abs(flips) > 2 ? Math.abs(flips) + '× ' : '') + (flips > 0 ? 'Front flip' : 'Backflip'));
    if (halfs) parts.push(String(Math.abs(halfs) * 180));
    grabs.forEach((gname) => parts.push(GRAB_NAME[gname]() + ' grab'));
    return parts.join(' + ');
  }
  function endCombo() {
    if (P.combo.n > 1) flash(`Combo ×${P.combo.n}: ${P.combo.pts.toLocaleString()} points`);
    P.combo = { n: 0, pts: 0, t: 0 };
  }
  function land(n, inp, ski) {
    const vh = Math.atan2(P.vel.x, P.vel.z), hs = Math.hypot(P.vel.x, P.vel.z);
    const d = wrapA(P.head - vh), back = Math.abs(d) > Math.PI / 2;
    const spinErr = hs > 2 ? wrapA(back ? d - Math.PI : d) : 0;
    const flips = Math.round(P.flip / (Math.PI * 2)), flipErr = P.flip - flips * Math.PI * 2;
    const halfs = Math.round(P.spin / Math.PI);
    const impact = Math.max(0, -(P.vel.x * n.x + P.vy * n.y + P.vel.z * n.z));
    const offAxis = Math.hypot(spinErr / (ski ? 1.06 : 0.95), flipErr / 0.95);
    const load = impact + Math.max(0, hs - 24) * 0.15 + offAxis * 2.5 + P.wobble * 2.4;
    const grade = P.grabMix > 0.62 || offAxis > 1 || load > 13.8 ? 'crash'
      : offAxis > 0.6 || P.grabMix > 0.28 || P.wobble > 0.72 ? 'back-seat' : load > 7.6 || offAxis > 0.38 ? 'heavy' : 'stomped';
    const name = trickName(halfs, flips, P.grabs);
    P.air = false; P.flip = 0; P.flipRate = 0; P.spinRate = 0; P.landT = 0;
    if (inp.pad) rumble(inp.pad, 90 + impact * 20, Math.min(1, 0.2 + impact / 12));
    if (grade === 'crash') {
      P.crash = 1.6; P.spin = 0; P.vel.multiplyScalar(0.4);
      flash(P.grabMix > 0.62 ? 'Still grabbing!' : offAxis > 1 ? 'Landed sideways!' : 'Too hard a landing!');
      endCombo(); if (inp.pad) rumble(inp.pad, 400, 1); return;
    }
    // keep the speed along the snow, along the line you land on (backwards if you came round that way)
    P.head = back ? vh + Math.PI : vh;
    if (halfs % 2 && !back) P.head = vh;   // spotted round: the heading already says which way you face
    const fwd = new THREE.Vector3(Math.sin(P.head), 0, Math.cos(P.head)); fwd.addScaledVector(n, -fwd.dot(n)).normalize();
    const v = P.vel.clone().add(new THREE.Vector3(0, P.vy, 0)); v.addScaledVector(n, -v.dot(n));
    const along = v.dot(fwd), loss = { stomped: 0.02, heavy: 0.11, 'back-seat': 0.23 }[grade];
    P.vel.copy(fwd).multiplyScalar(along * (1 - loss)).addScaledVector(v.sub(fwd.clone().multiplyScalar(along)), 0.3);
    P.comp = Math.min(1, impact / 12 + P.peak * 0.03);
    if (grade === 'back-seat') P.wobble = 0.93; else if (grade === 'heavy') P.wobble = Math.max(P.wobble, 0.31);
    // points: air time, rotation, flips and grabs, scaled by how clean the landing was
    const air = P.airT, pts0 = (air > 0.6 ? Math.round(air * 60) : 0) + Math.abs(halfs) * 90 + Math.abs(flips) * 450
      + P.grabs.length * 120 + Math.round(P.grabT * 150);
    const mult = { stomped: 1, heavy: 0.6, 'back-seat': 0.3 }[grade];
    P.spin = 0;
    if (!name && air < 0.9) return;
    if (name) P.combo.n++;
    const pts = Math.round(pts0 * mult * Math.max(1, P.combo.n));
    P.combo.pts += pts; P.combo.t = 4; P.score += pts;
    if (window.cranmoreMissions) window.cranmoreMissions.trick({ name, halfs, flips, grabs: P.grabs.slice(), air, grade, pts, switchLand: isSwitch() });
    showTrick(name || `${air.toFixed(1)} s of air`, `${{ stomped: 'Stomped!', heavy: 'Heavy landing', 'back-seat': 'Back seat…' }[grade]}  +${pts.toLocaleString()}${P.combo.n > 1 ? ` ×${P.combo.n}` : ''}${halfs % 2 ? ' · to switch' : ''}`);
    $('score').hidden = false; $('score').textContent = `${P.score.toLocaleString()} pts`;
  }
  let trickT = 0;
  function showTrick(a, b) { const t = $('trick'); t.innerHTML = `<b>${a}</b><span>${b}</span>`; t.classList.remove('out'); t.hidden = false; trickT = 2.2; }
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  function rideLift(dt) {
    const R = P.riding, L = R.L;
    R.t += dt * 40 / L.len;     // a sped-up ride
    const p = along(L.up, R.t); p.y -= 2.75;
    P.pos.copy(p); P.head = Math.atan2(L.b.x - L.a.x, L.b.z - L.a.z); P.vel.set(0, 0, 0);
    if (R.t >= 1) {
      const dir = new THREE.Vector3(L.b.x - L.a.x, 0, L.b.z - L.a.z).normalize();
      P.pos.set(L.b.x + dir.x * 12, 0, L.b.z + dir.z * 12); P.pos.y = heightAt(P.pos.x, P.pos.z);
      // face downhill
      const n = normalAt(P.pos.x, P.pos.z); P.head = Math.atan2(n.x, n.z);
      P.riding = null; updateTrees(P.pos.x, P.pos.z, true);
    }
  }
  let flashT = 0;
  const flash = (t) => { const p = $('prompt'); p.textContent = t; p.hidden = false; flashT = 1.2; };

  // ---- the trail you're on (or the woods), and whether it's open
  const trailAt = (x, z) => {
    let best = null, bd = 1e9;
    for (const t of W.trails) {
      const half = t.g ? 14 : 16;
      for (let i = 0; i < t.p.length - 1; i++) {
        const [ax, az] = t.p[i], [bx, bz] = t.p[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(x - ax - dx * u, z - az - dz * u);
        if (d < half && d < bd) { bd = d; best = t; }
      }
    }
    return best;
  };
  let hudT = 0, lastTrail = '';
  function hud(dt) {
    if (trickT > 0 && (trickT -= dt) <= 0.4) $('trick').classList.add('out');
    $('spd').textContent = Math.round(P.vel.length() * 2.237);
    hudT -= dt; if (flashT > 0 && (flashT -= dt) <= 0) $('prompt').hidden = true;
    if (hudT > 0) return; hudT = 0.25;
    $('alt').textContent = `${Math.round(((overview ? orb.target.y : P.pos.y) + G.hmin) * 3.281).toLocaleString()} ft`;
    let html;
    if (P.riding) html = `On the ${P.riding.L.name}`;
    else {
      const t = overview ? trailAt(orb.target.x, orb.target.z) : trailAt(P.pos.x, P.pos.z);
      if (t) { const st = status('trails', t.n); html = `${t.n}${st ? `<span class="st ${st === 'open' ? 'open' : 'closed'}">${st === 'open' ? 'Open' : 'Closed'}</span>` : ''}`; }
      else html = overview ? 'Cranmore Mountain' : 'In the trees';
    }
    if (html !== lastTrail) { $('trail').innerHTML = html; lastTrail = html; }
    if (overview) $('hint').textContent = usingPad ? 'Left stick move · right stick turn · RT/LT zoom · View: back to skiing' : 'Drag to turn · right-drag or WASD to move · wheel or Q/E to zoom · arrows tilt · M back to skiing';
    else $('hint').textContent = usingPad ? 'View: map · Stick steer · RT skate/tuck · LT brake · hold A, let go to jump · in the air: sticks spin and flip, RB/LB grab · B 180 · Y lift · X ski/board' : 'A/D steer · W skate/tuck · S brake · hold Space, let go to jump · in the air: A/D spin, W/S flip, Shift/G grab · Q 180 · E lift · M map · R summit';
  }

  // ---- camera: behind and above, swinging round with your line
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  let camHead = 0;
  // M / View: the whole mountain from above the valley, as the trail map shows it, signs big enough to read
  let overview = 0, mapHeld = false;
  const orb = { target: new THREE.Vector3(80, 180, 0), yaw: Math.atan2(-1580, 250), pitch: 0.42, dist: 1750 };
  // mouse: drag to turn, right-drag (or shift-drag) to move, wheel to zoom; touch: one finger turns, two pinch and move
  const ptrs = new Map(); let pinch0 = 0;
  const panBy = (right, back) => {   // move the point you look at: right and back on screen, further when zoomed out
    const sc = orb.dist / 700, fx = -Math.sin(orb.yaw), fz = -Math.cos(orb.yaw), rx = -fz, rz = fx;
    orb.target.x += (rx * right - fx * back) * sc; orb.target.z += (rz * right - fz * back) * sc;
    orb.target.x = Math.max(-HALFX, Math.min(HALFX, orb.target.x)); orb.target.z = Math.max(-HALFZ, Math.min(HALFZ, orb.target.z));
    orb.target.y = heightAt(orb.target.x, orb.target.z);
  };
  const zoomBy = (f) => (orb.dist = Math.max(60, Math.min(6000, orb.dist * f)));
  canvas.addEventListener('contextmenu', (e) => overview && e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => { if (!overview) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, sh: e.shiftKey }); canvas.setPointerCapture(e.pointerId); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); } });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!overview || !p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0) zoomBy(pinch0 / d); pinch0 = d; panBy(-dx, -dy); }
    else if (p.b === 2 || p.sh) panBy(-dx * 1.5, -dy * 1.5);
    else { orb.yaw -= dx * 0.005; orb.pitch = Math.max(0.05, Math.min(1.5, orb.pitch + dy * 0.004)); }
  });
  ['pointerup', 'pointercancel'].forEach((ev) => canvas.addEventListener(ev, (e) => { ptrs.delete(e.pointerId); pinch0 = 0; }));
  canvas.addEventListener('wheel', (e) => { if (!overview) return; e.preventDefault(); zoomBy(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  // keys and the controller, each frame
  function exploreInput(dt, inp) {
    const k = (...c) => c.some((x) => keys.has(x));
    const pan = 500 * dt;
    if (k('KeyW')) panBy(0, -pan); if (k('KeyS')) panBy(0, pan); if (k('KeyA')) panBy(-pan, 0); if (k('KeyD')) panBy(pan, 0);
    if (k('ArrowLeft')) orb.yaw += 1.2 * dt; if (k('ArrowRight')) orb.yaw -= 1.2 * dt;
    if (k('ArrowUp')) orb.pitch = Math.min(1.5, orb.pitch + dt); if (k('ArrowDown')) orb.pitch = Math.max(0.05, orb.pitch - dt);
    if (k('Equal', 'NumpadAdd', 'KeyE')) zoomBy(Math.exp(-1.5 * dt)); if (k('Minus', 'NumpadSubtract', 'KeyQ')) zoomBy(Math.exp(1.5 * dt));
    const g = inp.pad;
    if (g) {
      const a = (i) => (Math.abs(g.axes[i] || 0) > 0.15 ? g.axes[i] : 0);
      panBy(a(0) * pan * 1.4, a(1) * pan * 1.4); orb.yaw -= a(2) * 1.6 * dt; orb.pitch = Math.max(0.05, Math.min(1.5, orb.pitch - a(3) * dt));
      zoomBy(Math.exp(((g.buttons[6] ? g.buttons[6].value : 0) - (g.buttons[7] ? g.buttons[7].value : 0)) * 1.8 * dt));
    }
    // close in, the woods come back round where you're looking; the signs shrink to fit
    const near = orb.dist < 700, tm = treeMeshes;
    [tm.trunk, tm.firSnow, tm.crown, tm.branch, ...tm.fir].forEach((m) => (m.visible = near));
    if (near) updateTrees(orb.target.x, orb.target.z);
    const sk = Math.max(1.5, Math.min(26, orb.dist / 70));
    signs.forEach((s) => { s.sp.scale.set(3.2 * sk, 0.8 * sk, 1); s.sp.position.y = s.y + 1.6 + sk * 0.85; });
  }
  const CAMS = [{ n: 'Chase camera', k: 1 }, { n: 'Close camera', k: 0.62 }, { n: 'Far camera', k: 1.75 }];
  let camMode = +(localStorage.getItem('cranmore3d.cam') || 0) % 3, camHeld = false;
  function updateCamera(dt, first) {
    if (overview > 0.01) {
      // a free camera round the mountain: orbit, zoom and pan
      const O = orb, t = O.target;
      const cp = Math.cos(O.pitch), want = new THREE.Vector3(t.x + Math.sin(O.yaw) * cp * O.dist, t.y + Math.sin(O.pitch) * O.dist, t.z + Math.cos(O.yaw) * cp * O.dist);
      want.y = Math.max(want.y, heightAt(want.x, want.z) + 6);
      const k = Math.min(1, dt * 6);
      camPos.lerp(want, k); camLook.lerp(t, k);
      camera.fov += (45 - camera.fov) * Math.min(1, dt * 2); camera.updateProjectionMatrix();
      camera.position.copy(camPos); camera.lookAt(camLook);
      return;
    }
    const sp = P.vel.length();
    const travel = sp > 2 ? Math.atan2(P.vel.x, P.vel.z) : P.head;
    let d = travel - camHead; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    camHead += d * Math.min(1, dt * 3);
    if (first) camHead = travel;
    const big = P.drive && P.drive.kind === 'cat', back = (big ? 13 : 7) + Math.min(4, sp * 0.12), up = (big ? 5.5 : 2.8) + Math.min(2, sp * 0.05);
    const cz = CAMS[camMode].k, want = new THREE.Vector3(P.pos.x - Math.sin(camHead) * back * cz, 0, P.pos.z - Math.cos(camHead) * back * cz);
    want.y = Math.max(heightAt(want.x, want.z) + 1.5, P.pos.y + up * cz);
    if (first) camPos.copy(want); else camPos.lerp(want, Math.min(1, dt * 5));
    camPos.y = Math.max(camPos.y, heightAt(camPos.x, camPos.z) + 1.2);   // never inside the hill
    const look = P.pos.clone().add(new THREE.Vector3(Math.sin(camHead) * 6, 1.2, Math.cos(camHead) * 6));
    if (first) camLook.copy(look); else camLook.lerp(look, Math.min(1, dt * 8));
    camera.fov += ((62 + Math.min(14, sp * 0.4)) - camera.fov) * Math.min(1, dt * 2); camera.updateProjectionMatrix();
    camera.position.copy(camPos); camera.lookAt(camLook);
  }
  const _hv = new THREE.Vector3();
  function poseRider(dt) {
    rider.position.copy(P.pos);
    const n = P.riding ? new THREE.Vector3(0, 1, 0) : normalAt(P.pos.x, P.pos.z);
    // stand on the slope, facing the way you point, leaning into the turn
    const yv = P.head + P.yawVis + (P.air ? 0 : P.skid), f = new THREE.Vector3(Math.sin(yv), 0, Math.cos(yv)); f.addScaledVector(n, -f.dot(n)).normalize();
    const r = new THREE.Vector3().crossVectors(n, f).normalize();
    rider.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, n, f));
    if (P.air && P.flip) {   // a flip turns you about your middle, not your feet
      const qf = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), P.flip);
      const off = new THREE.Vector3(0, 0.9, 0).sub(new THREE.Vector3(0, 0.9, 0).applyQuaternion(qf)).applyQuaternion(rider.quaternion);
      rider.position.add(off); rider.quaternion.multiply(qf);
    }
    const riding = !!P.riding || !!P.drive, crash = P.crash > 0;
    if (P.drive) { const V = P.drive; rider.position.copy(V.mesh.position).add(new THREE.Vector3(0, 0.62, 0).applyQuaternion(V.mesh.quaternion)).add(new THREE.Vector3(-Math.sin(V.head) * 0.35, 0, -Math.cos(V.head) * 0.35)); rider.quaternion.copy(V.mesh.quaternion); }
    body.rotation.z = crash || riding ? 0 : P.lean * (sport === 'board' ? 0.8 : 1);
    body.getObjectByName('seat').visible = !!P.riding;
    body.getObjectByName('gear').position.y = riding ? 0.12 : 0;
    const pro = body.userData.pro, usePro = !!pro && !P.riding && !P.drive;
    if (pro) {
      pro.holder.visible = usePro;
      if (person) person.holder.visible = !usePro;
      body.getObjectByName('gear').visible = !usePro;
    }
    if (usePro) {
      const sp = P.vel.length(), A = pro.A;
      if (pro.kind === 'ski') {
        // her clip is a carve each way: her body tilts left (+) and right (-) as her skis swing ±36° about the fall
        // line. Hold the frame whose tilt matches your lean (upright at 0.13 s, full left 0.68 s, full right 1.42 s);
        // skating, rock from one edge to the other with each push
        let l = Math.max(-1, Math.min(1, P.lean / 0.4));
        if (P.skate > 0.2) l = (P.leg ? 0.75 : -0.75) * P.skate;
        const d = A.Scene.getClip().duration;
        pro.t = pro.t == null ? 0.13 : pro.t;
        pro.t += (0.13 + l * 0.55 - pro.t) * Math.min(1, dt * (P.skate > 0.2 ? 10 : 7));
        A.Scene.timeScale = 0; A.Scene.time = ((pro.t % d) + d) % d;
      } else {
        const w = { Idle: 1, Turn_Left: 0, Turn_Right: 0, Fall: 0 }, l = Math.max(-1, Math.min(1, P.lean / 0.4));
        if (crash) { w.Idle = 0; w.Fall = 1; } else { w.Turn_Left = Math.max(0, l); w.Turn_Right = Math.max(0, -l); w.Idle = 1 - Math.abs(l); }
        for (const key in w) if (A[key]) { if (!A[key].isRunning()) A[key].play(); A[key].setEffectiveWeight(w[key]); }
        if (A.Turn_Left) A.Turn_Left.time = 0.5; if (A.Turn_Right) A.Turn_Right.time = 0.5;
      }
      const crouch = Math.min(1, Math.min(1, P.charge / 0.48) * 0.6 + P.grabMix + P.comp * 0.8);
      pro.holder.rotation.x = crash && pro.kind === 'ski' ? -1.2 : crouch * 0.38;
      pro.holder.scale.y = 1 - crouch * 0.16;
      pro.holder.rotation.z = P.skate * (P.leg ? 0.12 : -0.12);
      pro.mixer.update(dt);
      // her cycle swings her about the hips: keep her centred over the spot you're at
      if (pro.skis && pro.skis.length) {
        // the skis' yaw in her own frame; turn her so they run straight along your line
        pro.inner.updateMatrixWorld(true);
        const qi = new THREE.Quaternion(); pro.inner.getWorldQuaternion(qi); qi.invert();
        let yx = 0, yz = 0;
        pro.skis.forEach((sk) => { const q = new THREE.Quaternion(); sk.getWorldQuaternion(q); const dv = new THREE.Vector3(0, 1, 0).applyQuaternion(qi.clone().multiply(q)); yx += dv.x; yz += dv.z; });
        pro.inner.rotation.y = -Math.atan2(yx, yz) + Math.PI + (P.skate > 0.2 ? (P.leg ? -0.25 : 0.25) * P.skate : 0);
      }
      if (pro.hips) { pro.inner.updateMatrixWorld(true); pro.hips.getWorldPosition(_hv); pro.holder.worldToLocal(_hv); pro.inner.position.x -= _hv.x; pro.inner.position.z -= _hv.z; }
    }
    if (person) {
      const A = person.A, k = Math.min(1, 0.3 + 0.55 * P.tuck + Math.min(1, P.charge / 0.48) * 0.6 + P.grabMix + P.comp * 0.8);
      const w = { idle: 0, land: 0, air: 0, sit: 0, fall: 0 };
      if (riding) w.sit = 1; else if (crash) w.fall = 1; else if (P.air && P.grabMix < 0.3) { w.air = 0.6; w.land = 0.4; } else { w.idle = 1 - k; w.land = k; }
      if (crash && !person.falling) { person.falling = true; A.fall && A.fall.reset().play(); }
      if (!crash) person.falling = false;
      for (const key in A) if (A[key]) A[key].setEffectiveWeight(w[key]);
      // a deeper crouch: hold the landing clip a little later into its compression as you tuck
      if (A.land) A.land.time = person.tc;
      person.mixer.update(dt);
      person.holder.position.y = riding ? 0.05 : 0;
      // skating: the body swings over the pushing leg, that ski angled out
      const sw = P.skate * Math.sin((P.skateT / (sport === 'ski' ? 0.45 : 0.65)) * Math.PI) * (P.leg ? 1 : -1);
      person.holder.rotation.z = sw * 0.12; person.holder.position.x = sw * 0.08;
      if (body.userData.skis) body.userData.skis.forEach((sk, i) => (sk.rotation.y = P.skate * (i ? -0.32 : 0.32) * (P.leg === i ? 1 : 0.4)));
      // skis under the boots
      const skis = body.userData.skis;
      if (skis) skis.forEach((sk) => (sk.visible = !P.drive));
      if (skis && person.feet[0]) skis.forEach((sk, i) => { person.feet[i].getWorldPosition(_hv); body.worldToLocal(_hv); sk.position.x += (Math.max(-0.2, Math.min(0.2, _hv.x)) - sk.position.x) * Math.min(1, dt * 20); });
      // poles from the gloves to the snow, a little behind and outside
      const poles = body.userData.poles;
      if (poles && person.hands[0]) {
        poles.forEach((p, i) => {
          p.visible = !crash && !P.drive && !usePro;
          person.hands[i].getWorldPosition(_hv); body.worldToLocal(_hv);
          p.position.copy(_hv);
          const tip = new THREE.Vector3(_hv.x * 1.6 + (i ? 0.08 : -0.08), riding ? _hv.y - 1 : 0.02, _hv.z - 0.45 - P.tuck * 0.3);
          const d = tip.sub(_hv); const L = d.length();
          p.scale.set(1, Math.min(1.25, L), 1);
          p.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize());
        });
      }
    } else {
      const hips = body.getObjectByName('hips');
      hips.position.y = 0.55 - P.tuck * 0.18 - (crash ? 0.4 : 0); hips.rotation.x = 0.15 + P.tuck * 0.45;
      if (riding) { hips.rotation.x = -0.2; hips.position.y = 0.45; }
    }
  }

  window.cranmore3d = { P, lifts, heightAt, normalAt, vehicles, scene, W: () => W, flash, trailAt, isSwitch, usingPad: () => usingPad, started: () => started,
    placeAt: (x, z, head) => { P.pos.set(x, heightAt(x, z), z); P.head = head; P.vel.set(0, 0, 0); P.air = false; P.crash = 0; P.riding = null; P.drive = null; if (rider) rider.visible = true; P.combo = { n: 0, pts: 0, t: 0 }; updateTrees(x, z, true); first = true; },
    rider: () => rider, body: () => body, snap: () => { poseRider(0.016); updateCamera(0.016, true); }, treeHit,
    // tests: run the physics alone at 60 steps a second, return what happened
    sim: (n, keys = {}) => { const T = []; for (let i = 0; i < n; i++) { const inp = { steer: 0, tuck: 0, brake: 0, jump: false, lift: false, swap: false, reset: false, flip: false, map: false, ...keys }; step(1 / 60, inp); T.push([+P.vel.length().toFixed(2), P.air ? 1 : 0, +(P.pos.y - heightAt(P.pos.x, P.pos.z)).toFixed(3), P.crash > 0 ? 1 : 0, +P.pos.x.toFixed(1), +P.pos.z.toFixed(1)]); } return T; } };   // for tests
  // ---- go
  let started = false, last = performance.now(), first = true;
  document.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => { const g = b.dataset.sport ? 'sport' : 'look'; document.querySelectorAll(`.choice[data-${g}]`).forEach((x) => x.classList.toggle('on', x === b)); if (g === 'sport') sport = b.dataset.sport; else look = b.dataset.look; }));
  const go = $('go'); go.disabled = true;
  const begin = () => { if (go.disabled) return; $('menu').hidden = true; $('hud').hidden = false; buildRider(); startAtSummit(); first = true; started = true; };
  go.addEventListener('click', begin);
  // explore: the mountain alone, free camera, no skiing
  $('explore').addEventListener('click', () => { if (go.disabled) return; begin(); keys.add('KeyM'); setTimeout(() => keys.delete('KeyM'), 120); });
  load().then(() => {
    go.disabled = false; $('explore').disabled = false; $('loading').textContent = 'Ready. Press A on a controller, Enter, or tap the button.';
    // a view of the mountain behind the menu
    camera.position.set(-1400, 520, 300); camera.lookAt(0, 250, 0);
    if (location.hash === '#explore') $('explore').click();
  }).catch((e) => { $('loading').textContent = 'Could not load the mountain: ' + e.message; });
  addEventListener('keydown', (e) => { if (!started && e.code === 'Enter') begin(); if (started && e.code === 'Escape') { $('menu').hidden = false; started = false; $('hud').hidden = true; } });
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const inp = readInput();
    if (!started) {
      if (inp.aNew && !go.disabled) begin();
      if (inp.pad && inp.swap) { sport = 'board'; document.querySelectorAll('.choice[data-sport]').forEach((x) => x.classList.toggle('on', x.dataset.sport === 'board')); }
    } else {
      if (inp.start && P.crash <= 0 && false) startAtSummit();
      const sub = dt > 0.02 ? 2 : 1;
      if (inp.map && !mapHeld) {
        overview = overview ? 0 : 1;
        if (overview) { orb.target.set(80, heightAt(80, 0), 0); orb.yaw = Math.atan2(-1580, 250); orb.pitch = 0.42; orb.dist = 1750; }
        else {
          signs.forEach((s) => { s.sp.scale.set(3.2, 0.8, 1); s.sp.position.y = s.y + 2.6; });
          const tm = treeMeshes; [tm.trunk, tm.firSnow, tm.crown, tm.branch, ...tm.fir].forEach((m) => (m.visible = true));
          updateTrees(P.pos.x, P.pos.z, true);
        }
        $('spd').parentNode.querySelectorAll('b, span').forEach((e) => (e.style.display = overview ? 'none' : ''));
        $('prompt').hidden = true;
      }
      mapHeld = inp.map;
      if (inp.cam && !camHeld) { camMode = (camMode + 1) % 3; localStorage.setItem('cranmore3d.cam', camMode); flash(CAMS[camMode].n); }
      camHeld = inp.cam;
      if (window.cranmoreMissions && !overview) window.cranmoreMissions.update(dt, inp);
      if (overview) exploreInput(dt, inp); else if (!(window.cranmoreMissions && window.cranmoreMissions.paused)) for (let i = 0; i < sub; i++) step(dt / sub, inp);
      if (!overview) updateTrees(P.pos.x, P.pos.z);
      poseRider(dt); updateCamera(dt, first); first = false; hud(dt);
    }
    if (lifts.length) updateChairs(dt);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
