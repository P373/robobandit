// Ski Cranmore in 3D: the real mountain (USGS 3DEP elevation), its forest (one tree for each crown read off the
// satellite imagery, between OpenStreetMap's trails), its lifts and lodges, and today's trails and lifts from
// Cranmore's report. Ski or snowboard with an Xbox (or any standard) controller, the keyboard or touch.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const canvas = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(matchMedia('(pointer: coarse)').matches ? 1.5 : 2, window.devicePixelRatio || 1));   // phones: a lighter load, steadier frame rate
  const scene = new THREE.Scene();
  const SKY = new THREE.Color('#a9c9e8');
  scene.background = SKY;
  scene.fog = new THREE.FogExp2(SKY, 0.000032);   // a light winter haze: Mt Washington, 25 km off, stands clear but soft
  const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 90000);
  const resize = () => { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();

  // the winter sun at about noon: low in the south (+z is south here, +x east)
  const hemi = new THREE.HemisphereLight('#dfe9ff', '#7d84a3', 0.85); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff4e2', 2.6);
  sun.position.set(-150, 420, 900); scene.add(sun); scene.add(sun.target);
  const SUN_DIR = sun.position.clone().normalize();
  // shadows from the sun round wherever you are: trees, towers, lodges and you on the snow (not on phones)
  const SHADOWS = !matchMedia('(pointer: coarse)').matches;
  if (SHADOWS) {
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = sc.bottom = -70; sc.right = sc.top = 70; sc.near = 50; sc.far = 1200; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
  }
  // ---- graphics quality: High, Medium or Low, or Auto, which starts at the top and steps down (and back up) to hold a
  // smooth frame rate. Each level sets the screen resolution, the sun's shadows, how far the 3D trees reach (the far
  // trees' pictures take over past that), how far the far trees reach, and how many other skiers are out
  let markLoaded; const loadedP = new Promise((r) => (markLoaded = r));
  const COARSE = matchMedia('(pointer: coarse)').matches;
  const QL = [
    { name: 'Low', pr: 1, shadow: 0, treeR: 170, far: 9000, skiers: 8 },
    { name: 'Medium', pr: 1.25, shadow: 1024, treeR: 250, far: 9000, skiers: 16 },
    { name: 'High', pr: COARSE ? 1.5 : 2, shadow: 2048, treeR: 340, far: 9000, skiers: 26 },
  ];
  const quality = {
    pick: localStorage.getItem('cranmore3d.quality') || 'auto',   // 'auto' or 0-2
    cur: COARSE ? 1 : 2, fps: 60, acc: 0, frames: 0, hold: 3, good: 0, drops: 0,
    label() { return this.pick === 'auto' ? `Auto (${QL[this.cur].name})` : QL[this.cur].name; },
    set(p) { this.pick = p; localStorage.setItem('cranmore3d.quality', String(p)); if (p !== 'auto') this.cur = +p; this.hold = 3; this.apply(); },
    cycle() { const o = ['auto', 2, 1, 0], i = o.indexOf(this.pick === 'auto' ? 'auto' : +this.pick); this.set(o[(i + 1) % o.length]); },
    apply() {
      const L = QL[this.cur];
      renderer.setPixelRatio(Math.min(L.pr, window.devicePixelRatio || 1));
      if (SHADOWS) {
        const on = L.shadow > 0;
        if (sun.castShadow !== on) sun.castShadow = on;
        if (on && sun.shadow.mapSize.x !== L.shadow) { sun.shadow.mapSize.set(L.shadow, L.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
      }
      if (typeof TREE_R !== 'undefined') {
        TREE_R = L.treeR;
        if (farTrees) farTrees.uniforms.uFar.value = L.far;
        if (lastTreeAt) updateTrees(lastTreeAt[0], lastTreeAt[1], true);
      }
      
      if (typeof resize === 'function') resize();
    },
    // called every frame: the average frame rate over the last two seconds, and a step down when it sags (or back
    // up when there's plenty to spare for a good while)
    tick(dt) {
      this.acc += dt; this.frames++; if (this.hold > 0) this.hold -= dt;
      if (this.acc < 2) return;
      this.fps = this.frames / this.acc; this.acc = 0; this.frames = 0;
      if (this.pick !== 'auto' || this.hold > 0 || document.hidden) return;
      if (this.fps < 42 && this.cur > 0) { this.cur--; this.drops++; this.good = 0; this.hold = 5; this.apply(); }
      else if (this.fps > 57) { if ((this.good += 2) >= 20 * this.drops + 20 && this.cur < 2) { this.cur++; this.good = 0; this.hold = 5; this.apply(); } }
      else this.good = 0;
    },
  };
  if (quality.pick !== 'auto') quality.cur = +quality.pick;
  const followSun = (p) => { sun.target.position.copy(p); sun.position.copy(p).addScaledVector(SUN_DIR, 600); };
  let SKYU;
  // ---- night skiing: Cranmore lights South Slope and The Alley. Under a dark sky (a few stars, a little moonlight) the
  // lamps along both trails throw warm pools on the snow (worked into the ground's own shader, every lamp at once),
  // and the four lamps nearest you are real lights too, so they catch you, the skiers and the trees
  const night = {
    on: false, lamps: [], U: { uLamps: { value: [] }, uNightK: { value: 0 } }, pts: [], poles: null,
    hook(sh) {
      sh.uniforms.uLamps = this.U.uLamps; sh.uniforms.uNightK = this.U.uNightK;
      sh.vertexShader = 'varying vec3 vNW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vNW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'varying vec3 vNW; uniform vec4 uLamps[64]; uniform float uNightK;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
        if (uNightK > 0.0) { vec3 L = vec3(0.0);
          for (int i = 0; i < 64; i++) { vec4 q = uLamps[i]; if (q.w <= 0.0) continue; vec3 d = vNW - q.xyz; float r2 = dot(d, d);
            L += vec3(1.0, 0.82, 0.55) * q.w * 140.0 / (r2 + 70.0) * smoothstep(1400.0, 500.0, r2); }
          outgoingLight += diffuseColor.rgb * L * uNightK; }
        #include <opaque_fragment>`);
    },
    build() {
      const poleG = new THREE.CylinderGeometry(0.09, 0.13, 9, 6); poleG.translate(0, 4.5, 0);
      const headG = new THREE.BoxGeometry(0.9, 0.35, 0.5);
      W.trails.filter((t) => /^(south slope|the alley)$/i.test(t.n)).forEach((t) => {
        const hw = HW[t.d] || 15; let acc = 0, side = 1;
        for (let q = 1; q < t.p.length; q++) {
          const [ax, az] = t.p[q - 1], [bx, bz] = t.p[q], L = Math.hypot(bx - ax, bz - az) || 1e-6, ux = (bx - ax) / L, uz = (bz - az) / L;
          for (let u = (38 - acc % 38) % 38; u < L; u += 38) {
            side = -side; const x = ax + ux * u - uz * (hw + 1.5) * side, z = az + uz * u + ux * (hw + 1.5) * side;
            if (this.pts.some((p) => Math.hypot(p.x - x, p.z - z) < 20)) continue;
            this.pts.push({ x, z, y: heightAt(x, z), sx: uz * side, sz: -ux * side });
          }
          acc += L;
        }
      });
      const n = this.pts.length, poleM = new THREE.MeshLambertMaterial({ color: '#4a4f57' }), headM = new THREE.MeshBasicMaterial({ color: '#5a5d63' });
      const poles = new THREE.InstancedMesh(poleG, poleM, n), heads = new THREE.InstancedMesh(headG, headM, n), m = new THREE.Matrix4(), qt = new THREE.Quaternion();
      this.pts.forEach((p, i) => {
        m.makeTranslation(p.x, p.y - 0.3, p.z); poles.setMatrixAt(i, m);
        qt.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(p.sx, p.sz)); m.compose(new THREE.Vector3(p.x + p.sx * 0.6, p.y + 8.7, p.z + p.sz * 0.6), qt, new THREE.Vector3(1, 1, 1)); heads.setMatrixAt(i, m);
        p.ly = p.y + 8.4; p.lx = p.x + p.sx * 2.2; p.lz = p.z + p.sz * 2.2;
      });
      poles.castShadow = SHADOWS; scene.add(poles, heads); this.poles = poles; this.heads = heads;
      this.U.uLamps.value = Array.from({ length: 64 }, (_, i) => this.pts[i] ? new THREE.Vector4(this.pts[i].lx, this.pts[i].ly, this.pts[i].lz, 1) : new THREE.Vector4(0, 0, 0, 0));
    },
    set(on) {
      this.on = on; localStorage.setItem('cranmore3d.night', on ? '1' : '0');
      if (on && !this.real) { this.real = [0, 1, 2, 3].map(() => { const l = new THREE.PointLight('#ffd08a', 0, 45, 1.6); scene.add(l); return l; }); }
      const k = on ? 1 : 0; this.U.uNightK.value = k;
      hemi.intensity = on ? 0.16 : 0.85; hemi.color.set(on ? '#6f7fb0' : '#dfe9ff'); hemi.groundColor.set(on ? '#2a2f44' : '#7d84a3');
      sun.intensity = on ? 0.32 : 2.6; sun.color.set(on ? '#9fb0ff' : '#fff4e2');
      SKYU.top.value.set(on ? '#03070f' : '#3f77bd'); SKYU.mid.value.set(on ? '#0a1427' : '#8fb6dd'); SKYU.hor.value.set(on ? '#18233a' : SKY); SKYU.glow.value = on ? 0 : 1;
      scene.fog.color.set(on ? '#18233a' : SKY);
      if (this.heads) this.heads.material.color.set(on ? '#fff3c4' : '#5a5d63');
      if (farTrees) farTrees.uniforms.uLight.value = on ? 0.16 : 1;
      if (!on && this.real) this.real.forEach((l) => (l.intensity = 0));
    },
    // the real lights go to the lamps nearest the camera
    update(cx, cz) {
      if (!this.on || !this.real) return;
      const near = this.pts.map((p) => [(p.lx - cx) ** 2 + (p.lz - cz) ** 2, p]).sort((a, b) => a[0] - b[0]);
      this.real.forEach((l, i) => { const e = near[i]; if (!e || e[0] > 200 * 200) { l.intensity = 0; return; } const p = e[1]; l.position.set(p.lx, p.ly, p.lz); l.intensity = 220; });
    },
  };
  // the sky: deep blue overhead, paling to a hazy white at the horizon, with a glow round the low winter sun
  {
    const g = new THREE.SphereGeometry(80000, 32, 16);
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: SKYU = { sunDir: { value: SUN_DIR }, top: { value: new THREE.Color('#3f77bd') }, mid: { value: new THREE.Color('#8fb6dd') }, hor: { value: SKY.clone() }, glow: { value: 1 } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.99999; }',
      fragmentShader: 'uniform vec3 sunDir, top, mid, hor; uniform float glow; varying vec3 vD; void main(){ float h = max(vD.y, 0.0); vec3 c = mix(hor, mid, smoothstep(0.0, 0.12, h)); c = mix(c, top, smoothstep(0.12, 0.7, h)); float s = max(dot(vD, sunDir), 0.0); c += vec3(1.0, 0.93, 0.8) * (pow(s, 12.0) * 0.25 + pow(s, 600.0) * 1.2) * glow; c += (1.0 - glow) * vec3(0.9) * step(0.9993, fract(sin(dot(floor(vD * 900.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453)) * smoothstep(0.05, 0.3, vD.y); if (vD.y < 0.0) c = hor; gl_FragColor = vec4(c, 1.0); }' });
    const sky = new THREE.Mesh(g, m); sky.frustumCulled = false; sky.renderOrder = -1; sky.onBeforeRender = (r, sc, cam) => sky.position.copy(cam.position); scene.add(sky);
  }

  let W, G, HQ, NX, NZ, CELL, HALFX, HALFZ;
  let mogOn = localStorage.getItem('cranmore3d.moguls') === '1';   // moguls only if you turn them on (Pause menu)
  const heightAt = (x, z) => gridAt(x, z) + (FEAT.length ? featAt(x, z) : 0) + (mogOn && MOG.length ? mogulAt(x, z) : 0);
  const gridAt = (x, z) => {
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
  // the snow under the skis or board: probe the tips, the tails and both edges (as ski and skate games do, rather
  // than one point under the boots) and stand on the plane they make; where the snow dips between them the skis
  // bridge it, where it crests under the boots the tips lift. Returns the plane's normal and the height to stand at.
  const _fp = { n: new THREE.Vector3(), y: 0 };
  const footprint = (x, z, head, half = 0.8, side = 0.35) => {
    const fx = Math.sin(head), fz = Math.cos(head), rx = fz, rz = -fx;
    const ht = heightAt(x + fx * half, z + fz * half), hb = heightAt(x - fx * half, z - fz * half);
    const hr = heightAt(x + rx * side, z + rz * side), hl = heightAt(x - rx * side, z - rz * side), hc = heightAt(x, z);
    const F = new THREE.Vector3(fx * 2 * half, ht - hb, fz * 2 * half), R = new THREE.Vector3(rx * 2 * side, hr - hl, rz * 2 * side);
    _fp.n.crossVectors(F, R).normalize(); if (_fp.n.y < 0) _fp.n.negate();
    _fp.y = Math.max(hc, (ht + hb) / 2, (hr + hl) / 2);
    return _fp;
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
const DV = '?v=20270107a';   // bumped whenever the map data changes, so browsers fetch it fresh
  // what's loading, with a bar: each file's bytes as they arrive (sizes known roughly ahead, in case the server
  // doesn't say)
  const prog = { items: [], show() {
    let g = 0, t = 0; this.items.forEach((it) => { t += it.t; g += Math.min(it.g, it.t); });
    const el = $('loadbar'); if (el) el.style.width = (t ? Math.round(100 * g / t) : 0) + '%';
  } };
  const fetchP = async (url, guess) => {
    const it = { g: 0, t: guess }; prog.items.push(it);
    const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
    if (!r.body || !r.body.getReader) { const b = await r.arrayBuffer(); it.g = it.t; prog.show(); return b; }
    const rd = r.body.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; it.g = n; prog.show(); }
    it.g = it.t; prog.show();
    const out = new Uint8Array(n); let o = 0; parts.forEach((p) => { out.set(p, o); o += p.length; }); return out.buffer;
  };
  const texP = async (url, guess) => { const b = await fetchP(url, guess), img = await createImageBitmap(new Blob([b]), { imageOrientation: 'flipY' }); const t = new THREE.Texture(img); t.flipY = false; t.needsUpdate = true; return t; };
  const load = async () => {
    const [w, hb, tb, tex, fb, ftex] = await Promise.all([
      fetchP('data/world.json' + DV, 40e3).then((b) => JSON.parse(new TextDecoder().decode(b))),
      fetchP('data/height.bin' + DV, 835e3),
      fetchP('data/trees.bin' + DV, 1677e3),
      texP('data/ground.webp' + DV, 145e3),
      fetchP('data/far.bin' + DV, 441e3),
      texP('data/far.webp' + DV, 637e3),
    ]);
    $('loading').textContent = 'Growing the trees…';
    await new Promise((r) => setTimeout(r, 30));
    W = w; G = w.grid; NX = G.nx; NZ = G.nz; CELL = G.cell; HQ = new Uint16Array(hb);
    HALFX = (NX - 1) * CELL / 2; HALFZ = (NZ - 1) * CELL / 2;
    shapeTerrain(); buildTerrain(tex); buildTrailEdges(); buildPark(); buildMoguls(); buildTrees(tb); buildLifts(); liftModel.then((g) => g && upgradeLifts(g)); buildBuildings(); buildFar(fb, ftex); buildSigns(); buildVehicles(); buildSledRace();
    // the far trees: all of them, less those cleared along the race course
    const alive = new Uint8Array(TN); hash.forEach((a) => a.forEach((i) => (alive[i] = 1)));
    const keep = []; for (let i = 0; i < TN; i++) if (alive[i]) keep.push(i);
    const pick = (A) => Float32Array.from(keep, (i) => A[i]);
    farTrees = CranFarTrees.build({ renderer, scene, TX: pick(TX), TZ: pick(TZ), TH: pick(TH), TC: pick(TC), TK: Uint8Array.from(keep, (i) => TK[i]), heightAt });
    crowds.build(); night.build(); if (localStorage.getItem('cranmore3d.night') === '1' || location.hash === '#night') night.set(true);
    quality.apply();
    markLoaded();
  };

  // ---- the snow as the groomers leave it: on every trail the hollows are filled and the humps cut down (the cats push
  // snow off the high spots into the low ones), so the pistes run smooth across; Competition Slope is groomed flat
  // across like a race hill, with a few big rollers left in it
  const HW = { novice: 19, easy: 17, beginner: 17, intermediate: 15, advanced: 13, expert: 12, freestyle: 12 };
  const downhill = (p) => (gridAt(p[0][0], p[0][1]) < gridAt(p[p.length - 1][0], p[p.length - 1][1]) ? p.slice().reverse() : p);
  // ---- light dashed lines along both edges of every trail, to read the way down at a glance; left out where the
  // edge runs into another trail (at junctions and where trails merge) so they never cross open snow
  function buildTrailEdges() {
    const own = new Int32Array(NX * NZ);   // which trail's snow each cell is (well inside its edges)
    const trails = W.trails.filter((t) => !t.g && t.p.length > 1 && t.d !== 'freestyle');
    trails.forEach((t, ti) => {
      const hw = (HW[t.d] || 15) - 3;
      for (let q = 1; q < t.p.length; q++) {
        const [ax, az] = t.p[q - 1], [bx, bz] = t.p[q], L = Math.hypot(bx - ax, bz - az) || 1e-6;
        for (let s = 0; s <= L; s += 2) {
          const x = ax + (bx - ax) * s / L, z = az + (bz - az) * s / L, r = Math.ceil(hw / CELL);
          const ci = Math.round((x + HALFX) / CELL), cj = Math.round((z + HALFZ) / CELL);
          for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { if ((di * di + dj * dj) * CELL * CELL > hw * hw) continue; const i = ci + di, j = cj + dj; if (i >= 0 && j >= 0 && i < NX && j < NZ && !own[j * NX + i]) own[j * NX + i] = ti + 1; }
        }
      }
    });
    const pos = [];
    trails.forEach((t, ti) => {
      const hw = (HW[t.d] || 15) - 1.2;
      // walk the centre line at an even pace, laying a 2.2 m dash every 6 m on each side
      const P2 = t.p; let acc = 0;
      for (let q = 1; q < P2.length; q++) {
        const [ax, az] = P2[q - 1], [bx, bz] = P2[q], L = Math.hypot(bx - ax, bz - az) || 1e-6, ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;
        for (let s = (6 - acc % 6) % 6; s < L; s += 6) {
          for (const sd of [-1, 1]) {
            const x = ax + ux * s + nx * hw * sd, z = az + uz * s + nz * hw * sd;
            const ci = Math.round((x + HALFX) / CELL), cj = Math.round((z + HALFZ) / CELL); if (ci < 0 || cj < 0 || ci >= NX || cj >= NZ) continue;
            const o = own[cj * NX + ci]; if (o && o !== ti + 1) continue;
            const x2 = x + ux * 2.2, z2 = z + uz * 2.2, w = 0.11, y1 = heightAt(x, z) + 0.06, y2 = heightAt(x2, z2) + 0.06;
            pos.push(x - nx * w, y1, z - nz * w, x + nx * w, y1, z + nz * w, x2 + nx * w, y2, z2 + nz * w, x - nx * w, y1, z - nz * w, x2 + nx * w, y2, z2 + nz * w, x2 - nx * w, y2, z2 - nz * w);
          }
        }
        acc += L;
      }
    });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#7fa6d8', transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide }));
    m.renderOrder = 1; scene.add(m);
  }
  function shapeTerrain() {
    const N = NX * NZ, Hf = new Float32Array(N), mask = new Float32Array(N), comp = new Float32Array(N), sC = new Float32Array(N);
    for (let k = 0; k < N; k++) Hf[k] = HQ[k] * G.scale;
    const paint = (p, hw, arr, sArr) => {
      let s0 = 0;
      for (let q = 1; q < p.length; q++) {
        const [ax, az] = p[q - 1], [bx, bz] = p[q], L = Math.hypot(bx - ax, bz - az) || 1e-6, ux = (bx - ax) / L, uz = (bz - az) / L;
        const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - hw + HALFX) / CELL)), i1 = Math.min(NX - 1, Math.ceil((Math.max(ax, bx) + hw + HALFX) / CELL));
        const j0 = Math.max(0, Math.floor((Math.min(az, bz) - hw + HALFZ) / CELL)), j1 = Math.min(NZ - 1, Math.ceil((Math.max(az, bz) + hw + HALFZ) / CELL));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const x = i * CELL - HALFX, z = j * CELL - HALFZ, t = Math.max(0, Math.min(L, (x - ax) * ux + (z - az) * uz));
          const d = Math.hypot(x - ax - ux * t, z - az - uz * t), m = d < hw - 6 ? 1 : d < hw ? (hw - d) / 6 : 0, k = j * NX + i;
          if (m > arr[k]) { arr[k] = m; if (sArr) sArr[k] = s0 + t; }
        }
        s0 += L;
      }
      return s0;
    };
    const blur = (src, r) => {
      let a = Float32Array.from(src), b = new Float32Array(N);
      for (let pass = 0; pass < 2; pass++) {
        for (let j = 0; j < NZ; j++) { let acc = 0; const row = j * NX; for (let i = -r; i <= r; i++) acc += a[row + Math.max(0, Math.min(NX - 1, i))];
          for (let i = 0; i < NX; i++) { b[row + i] = acc / (2 * r + 1); acc += a[row + Math.min(NX - 1, i + r + 1)] - a[row + Math.max(0, i - r)]; } }
        for (let i = 0; i < NX; i++) { let acc = 0; for (let j = -r; j <= r; j++) acc += b[Math.max(0, Math.min(NZ - 1, j)) * NX + i];
          for (let j = 0; j < NZ; j++) { a[j * NX + i] = acc / (2 * r + 1); acc += b[Math.min(NZ - 1, j + r + 1) * NX + i] - b[Math.max(0, j - r) * NX + i]; } }
      }
      return a;
    };
    let compL = 0;
    W.trails.forEach((t) => {
      if (t.g) return;
      paint(t.p, HW[t.d] || 15, mask);
      if (t.n === 'Competition Slope') compL = paint(downhill(t.p), (HW[t.d] || 15) + 3, comp, sC);
    });
    const B = blur(Hf, 3);
    for (let k = 0; k < N; k++) if (mask[k]) { const d = B[k] - Hf[k]; Hf[k] += mask[k] * (d > 0 ? 0.85 * d : 0.4 * d); }
    if (compL) {
      const B2 = blur(Hf, 6);
      for (let k = 0; k < N; k++) if (comp[k]) {
        Hf[k] += comp[k] * (B2[k] - Hf[k]);
        // rollers: big, smooth swells across the whole slope, 18 m long and 1.4 m high
        for (const f of [0.3, 0.5, 0.7]) { const u = (sC[k] - f * compL) / 9; if (Math.abs(u) < 1) Hf[k] += comp[k] * 1.4 * Math.cos(u * Math.PI / 2) ** 2; }
      }
    }
    // the summit hub, graded as ski areas grade them: one broad, gently sloping area where the Skimobile
    // Express, the Lookout and the Schneider unload side by side, running out onto Easy Street and the trails
    {
      const tops = W.lifts.filter((l) => l.k === 'chair_lift').map((l) => l.p[1]).filter(([x, z]) => Math.hypot(x - 265, z + 170) < 120);
      if (tops.length) {
        let cx = 0, cz = 0; tops.forEach(([x, z]) => { cx += x; cz += z; }); cx /= tops.length; cz /= tops.length;
        const at = (x, z) => Hf[Math.round((z + HALFZ) / CELL) * NX + Math.round((x + HALFX) / CELL)];
        let hT = 0; tops.forEach(([x, z]) => (hT += at(x, z))); hT /= tops.length;
        const R0 = 48, R1 = 95;
        for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
          const x = i * CELL - HALFX, z = j * CELL - HALFZ, d = Math.hypot(x - cx, z - cz); if (d > R1) continue;
          const w = d < R0 ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * (d - R0) / (R1 - R0)), k = j * NX + i;
          const plat = hT - d * 0.03;   // a 3% fall from the middle so it never pools
          Hf[k] += (plat - Hf[k]) * w;
        }
      }
    }
    for (let k = 0; k < N; k++) HQ[k] = Math.max(0, Math.min(65535, Math.round(Hf[k] / G.scale)));
  }

  // ---- terrain parks: snow features built on the park trails. Morton's 60 gets the big line: four tabletops (a
  // kicker, a flat deck to clear, a long landing) and two rails; the other parks small kickers, boxes and a rail.
  // The features are part of the snow (heightAt), so you ride up them, pop off the lips and land on the knuckles
  const FEAT = [], RAILS = [];
  const PARKS = {
    "Morton's 60": [['t', 45, 0, 2.6, 9, 8, 16, 10], ['t', 103, 0, 2.8, 9, 11, 17, 10], ['t', 164, 0, 3.0, 10, 13, 18, 11], ['t', 230, 0, 2.8, 9, 11, 17, 10], ['r', 288, -3.5, 0.95, 10], ['b', 318, 3.5, 0.7, 9]],
    'The 38 Terrain Park': [['t', 22, 0, 1.0, 5, 2, 7, 6], ['b', 55, 0, 0.55, 7]],
    "Reed's Progression Park": [['t', 40, 0, 0.9, 5, 2, 7, 7], ['t', 85, 0, 1.2, 6, 3, 8, 7], ['b', 130, -2, 0.5, 7], ['t', 170, 0, 1.4, 6, 4, 9, 8], ['r', 220, 2, 0.7, 8]],
    "Tschol's Terrain Garden": [['t', 35, 0, 1.2, 6, 3, 8, 7], ['b', 80, 2, 0.55, 7], ['t', 120, 0, 1.6, 7, 5, 10, 8], ['r', 170, -2, 0.8, 8]],
  };
  const runPt = (p, s) => { let acc = 0; for (let q = 1; q < p.length; q++) { const L = Math.hypot(p[q][0] - p[q - 1][0], p[q][1] - p[q - 1][1]); if (acc + L >= s || q === p.length - 1) { const u = Math.min(1, (s - acc) / L), dx = (p[q][0] - p[q - 1][0]) / L, dz = (p[q][1] - p[q - 1][1]) / L; return [p[q - 1][0] + dx * L * u, p[q - 1][1] + dz * L * u, dx, dz]; } acc += L; } };
  const tableH = (f, u, v) => {
    const av = Math.abs(v), hw = f.w / 2 + 1.5; if (av > hw) return 0;
    let h; if (u < -f.Lr) return 0; else if (u < 0) h = f.H * ((u + f.Lr) / f.Lr) ** 2; else if (u < f.Ld) h = f.H; else if (u < f.Ld + f.Ll) h = f.H * 0.5 * (1 + Math.cos(Math.PI * (u - f.Ld) / f.Ll)); else return 0;
    const sv = Math.min(1, (hw - av) / 1.5); return h * sv * sv * (3 - 2 * sv);
  };
  function featAt(x, z) {
    let h = 0;
    for (const f of FEAT) {
      if (Math.abs(x - f.cx) > f.R || Math.abs(z - f.cz) > f.R) continue;
      const rx = x - f.x, rz = z - f.z; h = Math.max(h, tableH(f, rx * f.dx + rz * f.dz, -rx * f.dz + rz * f.dx));
    }
    return h;
  }
  function buildPark() {
    const geos = [];
    for (const name in PARKS) {
      const t = W.trails.filter((q) => q.n === name).sort((a, b) => b.p.length - a.p.length)[0]; if (!t) continue;
      const p = downhill(t.p);
      PARKS[name].forEach(([k, s, off, H, a, b, c, w]) => {
        const at = runPt(p, s); if (!at) return;
        const [x0, z0, dx, dz] = at, x = x0 - dz * off, z = z0 + dx * off;
        if (k === 't') { const f = { x, z, dx, dz, H, Lr: a, Ld: b, Ll: c, w }; const mid = (b + c - a) / 2; f.cx = x + dx * mid; f.cz = z + dz * mid; f.R = (a + b + c) / 2 + w; FEAT.push(f); }
        else {
          // a rail or a box, with a little snow ramp up to it
          const ramp = { x, z, dx, dz, H: H - 0.12, Lr: 4, Ld: 0.8, Ll: 1.2, w: 3 }; ramp.cx = x; ramp.cz = z; ramp.R = 6; FEAT.push(ramp);
          const L = a, xs = x + dx * 0.6, zs = z + dz * 0.6;
          RAILS.push({ x0: xs, z0: zs, dx, dz, L, box: k === 'b', h: H, y0: 0, y1: 0 });
        }
      });
    }
    // rails follow the ground under them (set after every feature is in place)
    RAILS.forEach((R) => { R.y0 = gridAt(R.x0, R.z0) + R.h; R.y1 = gridAt(R.x0 + R.dx * R.L, R.z0 + R.dz * R.L) + R.h; });
    // the features' snow, drawn finer than the terrain: white, with blue dye lines on the lips and knuckles
    const snowM = new THREE.MeshLambertMaterial({ vertexColors: true });
    FEAT.forEach((f) => {
      const u0 = -f.Lr - 0.5, u1 = f.Ld + f.Ll + 0.5, v0 = f.w / 2 + 1.7, nu = Math.ceil((u1 - u0) / 0.5), nv = Math.ceil(v0 * 2 / 0.5);
      const geo = new THREE.PlaneGeometry(1, 1, nu, nv), pa = geo.attributes.position, col = new Float32Array(pa.count * 3);
      for (let i = 0; i < pa.count; i++) {
        const u = u0 + (pa.getX(i) + 0.5) * (u1 - u0), v = (pa.getY(i)) * v0 * 2, x = f.x + f.dx * u - f.dz * v, z = f.z + f.dz * u + f.dx * v;
        const fh = tableH(f, u, v); pa.setXYZ(i, x, gridAt(x, z) + featAt(x, z) + (fh > 0.02 ? 0.03 : -0.25), z);
        const dye = fh > 0.3 && (Math.abs(u) < 0.22 || (f.Ld > 1.5 && Math.abs(u - f.Ld) < 0.22)) ? 1 : 0;
        col.set(dye ? [0.2, 0.45, 0.95] : [0.95, 0.965, 0.99], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
      // PlaneGeometry faces +z; after placing vertices in world space make sure the faces point up
      const nrm = geo.attributes.normal; let up = 0; for (let i = 0; i < nrm.count; i++) up += nrm.getY(i);
      if (up < 0) { const idx = geo.index.array; for (let i = 0; i < idx.length; i += 3) { const tmp = idx[i]; idx[i] = idx[i + 2]; idx[i + 2] = tmp; } geo.computeVertexNormals(); }
      const m = new THREE.Mesh(geo, snowM); m.receiveShadow = true; m.castShadow = SHADOWS; scene.add(m);
    });
    const steel = new THREE.MeshLambertMaterial({ color: '#c2cad3' }), dark = new THREE.MeshLambertMaterial({ color: '#2f3a45' }), top = new THREE.MeshLambertMaterial({ color: '#f2c12e' });
    RAILS.forEach((R) => {
      const yaw = Math.atan2(R.dx, R.dz), pitch = Math.atan2(R.y1 - R.y0, R.L), len = Math.hypot(R.L, R.y1 - R.y0);
      const grp = new THREE.Group(); grp.position.set(R.x0, R.y0, R.z0); grp.rotation.set(0, yaw, 0, 'YXZ'); scene.add(grp);
      const inner = new THREE.Group(); inner.rotation.x = -pitch; grp.add(inner);
      if (R.box) { const bx3 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, len), top); bx3.position.set(0, -0.06, len / 2); inner.add(bx3); const side = new THREE.Mesh(new THREE.BoxGeometry(0.46, R.h - 0.1, len), dark); side.position.set(0, -0.06 - (R.h - 0.1) / 2, len / 2); inner.add(side); }
      else { const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 10), steel); pipe.rotation.x = Math.PI / 2; pipe.position.set(0, -0.05, len / 2); inner.add(pipe); }
      for (let u = 0.3; u < R.L; u += R.box ? 100 : 2.2) { const gy = gridAt(R.x0 + R.dx * u, R.z0 + R.dz * u), ry = R.y0 + (R.y1 - R.y0) * u / R.L, post = new THREE.Mesh(new THREE.BoxGeometry(0.07, ry - gy + 0.3, 0.07), dark); post.position.set(R.x0 + R.dx * u, (ry + gy - 0.3) / 2 - 0.08, R.z0 + R.dz * u); scene.add(post); }
      grp.traverse((o) => { if (o.isMesh) o.castShadow = SHADOWS; });
    });
  }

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
      night.hook(sh);
    };
    const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true;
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
    const mk = (geo, color, extra) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(Object.assign({ color, flatShading: true }, extra || {})), MAXI); m.count = 0; m.frustumCulled = false; m.castShadow = !extra; scene.add(m); return m; };
    // a pine's crown: flat tufts of needles on long limbs, in layers up the top third of a tall bare trunk
    function tufts() {
      const parts = [], rnd = (() => { let a = 11; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })();
      for (let i = 0; i < 7; i++) {
        const y = 0.62 + i * 0.055, a = i * 2.4 + rnd(), o = i === 6 ? 0 : 0.25 + rnd() * 0.45;
        const t = new THREE.IcosahedronGeometry(0.42 - i * 0.03, 0); t.scale(1, 0.38, 1); t.translate(Math.cos(a) * o, y, Math.sin(a) * o); parts.push(t.toNonIndexed());
      }
      let n = 0; parts.forEach((p) => (n += p.attributes.position.count));
      const pos = new Float32Array(n * 3); let o = 0; parts.forEach((p) => { pos.set(p.attributes.position.array, o); o += p.attributes.position.array.length; });
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gg.computeVertexNormals(); return gg;
    }
    treeMeshes = {
      trunk: mk((() => { const g = new THREE.CylinderGeometry(0.05, 0.09, 1, 5); g.translate(0, 0.5, 0); return g; })(), '#ffffff'),
      pine: mk(tufts(), '#ffffff'), pineSnow: mk((() => { const t = tufts(); t.scale(0.92, 0.5, 0.92); t.translate(0, 0.5, 0); return t; })(), '#f2f5fb'),
      fir: [mk(cone(1, 0.15, 0.6), '#24412f'), mk(cone(0.78, 0.4, 0.82), '#2a4a36'), mk(cone(0.5, 0.62, 1.02), '#335a40')],
      firSnow: mk(cone(0.6, 0.55, 0.74), '#f2f5fb'),
      // a bare hardwood: limbs reaching up and out in a vase, and a faint haze of twigs that gives the woods
      // their lilac-grey winter colour from a distance
      crown: mk((() => { const g = new THREE.IcosahedronGeometry(1, 1); g.scale(1, 0.6, 1); g.translate(0, 0.68, 0); return g; })(), '#ffffff', { transparent: true, opacity: 0.2, depthWrite: false }),
      branch: mk(limbs(), '#6a5a58'),
    };
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  let lastTreeAt = null;
  const C_ONE = new THREE.Color(1, 1, 1), C_BARK = new THREE.Color('#5a4a42'), C_BIRCH = new THREE.Color('#e9e6df'), C_RPINE = new THREE.Color('#9a5a3a'),
    C_HEM = new THREE.Color(0.82, 0.92, 0.98), C_WPN = new THREE.Color('#3d5e46'), C_RPN = new THREE.Color('#4a6a44'),
    C_MAPLE = new THREE.Color('#b9a3b3'), C_BEECH = new THREE.Color('#c8a06a'), C_BIRCHC = new THREE.Color('#cfc3cc'), C_BIRCHB = new THREE.Color('#d8d2cc');
  // the 3D trees stand within TREE_R of you (set by the graphics quality); past that, every tree on the map is drawn
  // as a picture (trees-far.js) out to the horizon
  let TREE_R = 340, farTrees = null;
  function updateTrees(px, pz, force) {
    if (!force && lastTreeAt && Math.hypot(px - lastTreeAt[0], pz - lastTreeAt[1]) < 35) return;
    lastTreeAt = [px, pz];
    if (farTrees) farTrees.uniforms.uNear.value.set(px, pz, TREE_R);
    const R2 = TREE_R * TREE_R;
    const M = treeMeshes; let nf = 0, nh = 0, np = 0, nt = 0;
    const r = Math.ceil(TREE_R / HC), ci = Math.floor(px / HC), cj = Math.floor(pz / HC);
    const set = (mesh, idx, x, y, z, sx, sy, yaw) => { _q.setFromAxisAngle(_up, yaw); _s.set(sx, sy, sx); _p.set(x, y, z); _m.compose(_p, _q, _s); mesh.setMatrixAt(idx, _m); };
    for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
      if (di * di + dj * dj > r * r) continue;
      const a = hash.get(hkey(ci + di, cj + dj)); if (!a) continue;
      for (const i of a) {
        if ((TX[i] - px) ** 2 + (TZ[i] - pz) ** 2 >= R2) continue;
        const x = TX[i], z = TZ[i], y = heightAt(x, z) - 0.2, hgt = TH[i], cr = TC[i], yaw = (i * 2.399) % 6.283;
        const k = TK[i];
        if (nt >= 26000) continue;
        if (k === 1 || k === 3) {
          // spruce and fir: dense dark tiers; hemlock: softer, a little broader and bluer
          set(M.trunk, nt, x, y, z, cr * 0.5, hgt, yaw); M.trunk.setColorAt(nt, C_BARK); nt++;
          const w = k === 3 ? cr * 1.12 : cr; M.fir.forEach((m) => { set(m, nf, x, y, z, w, hgt, yaw); m.setColorAt(nf, k === 3 ? C_HEM : C_ONE); });
          set(M.firSnow, nf, x, y + hgt * 0.03, z, w * 1.02, hgt, yaw + 0.4); nf++;
        } else if (k === 2 || k === 6) {
          // white pine: tall, open, flat tufts on its upper limbs; red pine: shorter, rounder, an orange-red trunk
          set(M.trunk, nt, x, y, z, cr * 0.42, hgt * 0.98, yaw); M.trunk.setColorAt(nt, k === 6 ? C_RPINE : C_BARK); nt++;
          set(M.pine, np, x, y, z, cr * (k === 6 ? 0.85 : 1), hgt, yaw); M.pine.setColorAt(np, k === 6 ? C_RPN : C_WPN);
          set(M.pineSnow, np, x, y + hgt * 0.02, z, cr * (k === 6 ? 0.85 : 1), hgt, yaw); np++;
        } else {
          // the bare hardwoods: maple and oak lilac-grey; birch with its white trunk, finer and paler; beech holding
          // its dead tan leaves
          set(M.trunk, nt, x, y, z, cr * (k === 4 ? 0.36 : 0.45), hgt * 0.75, yaw); M.trunk.setColorAt(nt, k === 4 ? C_BIRCH : C_BARK); nt++;
          set(M.crown, nh, x, y, z, cr * 0.95, hgt, yaw); M.crown.setColorAt(nh, k === 5 ? C_BEECH : k === 4 ? C_BIRCHC : C_MAPLE);
          set(M.branch, nh, x, y, z, cr, hgt, yaw + 1); M.branch.setColorAt(nh, k === 4 ? C_BIRCHB : C_ONE); nh++;
        }
      }
    }
    window.__trees = [nf, nh, TN];
    M.trunk.count = nt; M.fir.forEach((m) => (m.count = nf)); M.firSnow.count = nf; M.crown.count = nh; M.branch.count = nh; M.pine.count = M.pineSnow.count = np;
    [M.trunk, M.firSnow, M.crown, M.branch, M.pine, M.pineSnow, ...M.fir].forEach((m) => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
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
  // up: which side of the line (looking up the hill) the loaded chairs go up: the Skimobile Express on the left
  const LIFT_KIND = { 'skimobile express': { seats: 4, detach: true, color: '#1f5fc2', gap: 38, upLeft: true }, 'south quad': { seats: 4, color: '#3e4c59', gap: 24 },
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
  // a lift tower as built: a tapered galvanised tube on a concrete footing, a ladder up it, a crossarm with a
  // catwalk, and at each end a sheave train, its wheels laid along the cable. Where the cable bends down over the
  // tower (a crest) the wheels carry it from below; where it bends up (a dip) they hold it down from above. The
  // train is tilted to the cable's pitch, curved to its bend, and longer the harder the cable bends. Local z runs
  // up the line, x across it; the cable sits at y = h.
  function towerGeometry(h, pitch, bend) {
    const P = [], steel = '#a3acb5', dark = '#3e4a56', liner = '#15181c', yel = '#e0b12a';
    const support = bend >= 0, nW = Math.max(4, Math.min(12, 2 * Math.round(2 + Math.abs(bend) * 18))), step = 0.46, Lt = (nW - 1) * step;
    const armY = support ? h - 1.05 : h + 0.95;
    P.push([bx(1.6, 0.5, 1.6, 0, -0.1, 0), '#a7a29a']);                                           // footing
    const pole = new THREE.CylinderGeometry(0.32, 0.46, armY + 0.2, 12); pole.translate(0, (armY + 0.2) / 2, 0); P.push([pole, steel]);
    // ladder up the downhill side, and the crossarm with its catwalk and rail
    [-0.2, 0.2].forEach((x) => P.push([bx(0.04, armY, 0.04, x, armY / 2, -0.52), dark]));
    for (let y = 0.8; y < armY - 0.2; y += 0.35) P.push([bx(0.4, 0.03, 0.03, 0, y, -0.52), dark]);
    P.push([bx(6.0, 0.42, 0.42, 0, armY, 0), steel]);
    P.push([bx(5.4, 0.05, 0.7, 0, armY + 0.25, -0.55), '#8d99a6']);
    P.push([bx(5.4, 0.04, 0.04, 0, armY + 1.25, -0.88), dark]);
    for (let x = -2.6; x <= 2.61; x += 1.3) P.push([bx(0.04, 1.0, 0.04, x, armY + 0.75, -0.88), dark]);
    if (support) P.push([bx(0.5, 1.2, 0.5, 0, armY + 0.75, 0), steel]);   // the lifting frame's stub above the arm
    // the sheave trains: wheels on an arc that follows the cable's bend, the whole train pitched with the cable
    const k = bend / Math.max(1, Lt);                                           // curvature
    const rot = (y, z) => { const c = Math.cos(pitch), s = Math.sin(pitch); return [y * c + z * s, -y * s + z * c]; };
    [-2.3, 2.3].forEach((x) => {
      const hang = support ? -0.24 : 0.24;   // wheel centres under (or over) the cable
      const beam = []; for (let j = 0; j < nW; j++) { const z = (j - (nW - 1) / 2) * step, y = -0.5 * k * z * z; beam.push([y, z]); }
      beam.forEach(([y0, z0]) => {
        const [y, z] = rot(y0 + hang, z0);
        const w = new THREE.CylinderGeometry(0.21, 0.21, 0.09, 14); w.rotateZ(Math.PI / 2); w.translate(x, h + y, z); P.push([w, liner]);
        const hub = new THREE.CylinderGeometry(0.12, 0.12, 0.11, 8); hub.rotateZ(Math.PI / 2); hub.translate(x, h + y, z); P.push([hub, yel]);
      });
      // the train's side plates: short beams linking each pair of wheels
      for (let j = 0; j + 1 < nW; j += 2) {
        const [ya, za] = rot(beam[j][0] + hang, beam[j][1]), [yb, zb] = rot(beam[j + 1][0] + hang, beam[j + 1][1]);
        [x - 0.08, x + 0.08].forEach((xx) => { const p = bx(0.03, 0.16, Math.hypot(zb - za, yb - ya) + 0.3, 0, 0, 0); p.rotateX(-Math.atan2(yb - ya, zb - za)); p.translate(xx, h + (ya + yb) / 2, (za + zb) / 2); P.push([p, dark]); });
      }
      // the rocker beam down (or up) to the crossarm
      const [ym] = rot(hang * 2.2, 0); P.push([bx(0.22, Math.abs(armY - (h + ym)) + 0.2, 0.3, x, (armY + h + ym) / 2, 0), dark]);
      const [yf, zf] = rot(hang * 2.2, -Lt / 2 - 0.1), [yl, zl] = rot(hang * 2.2, Lt / 2 + 0.1);
      const bm = bx(0.14, 0.2, Math.hypot(zl - zf, yl - yf), 0, 0, 0); bm.rotateX(-Math.atan2(yl - yf, zl - zf)); bm.translate(x, h + (yf + yl) / 2, (zf + zl) / 2); P.push([bm, dark]);
    });
    return merge(P);
  }
  function terminalGeometry(detach, color, Hc) {
    // the bullwheel turns at the cable's height, 9.5 m up, centred on the line's end; legs run well into the
    // ground so a terminal on a slope never floats
    const P = [], steel = '#8d99a6', dark = '#2f3a45', conc = '#a7a29a', H = (Hc || 3.4) + 1.6, roofC = color || '#3e4c59';   // the bullwheel just above the chairs' grips
    P.push([bx(8, 0.6, 8, 0, -0.2, 0), conc]);                                                   // the pad
    const leg = (x, z, top) => P.push([bx(0.45, top + 6, 0.45, x, (top - 6) / 2, z), steel]);
    if (detach) {
      // a long housing on four legs: the bullwheel and the detach rails inside, a white canopy with a blue band
      [[-4.4, -6], [4.4, -6], [-4.4, 6], [4.4, 6]].forEach(([x, z]) => leg(x, z, H - 1.4));   // outside the chairs' path
      P.push([bx(9.4, 2.6, 17, 0, H + 0.4, 0), '#e9edf1'], [bx(9.6, 0.55, 17.2, 0, H + 1.9, 0), roofC], [bx(9.0, 0.3, 16.4, 0, H - 0.9, 0), dark]);
      P.push([bx(9.5, 0.8, 1.0, 0, H + 0.3, 8.6), '#e9edf1'], [bx(9.5, 0.8, 1.0, 0, H + 0.3, -8.6), '#e9edf1']);
      for (let k = -2; k <= 2; k++) P.push([bx(9.45, 1.2, 0.08, 0, H + 0.4, k * 3.2), '#c9d1d9']);   // panel seams
    } else {
      // an A-frame of two steel legs, the red bullwheel under a drive house and a little canopy
      [[-1.2, 0], [1.2, 0]].forEach(([x, z]) => leg(x, z, H + 0.4));
      P.push([bx(3.2, 0.4, 0.5, 0, H + 0.4, 0), steel]);
      const wheel = new THREE.CylinderGeometry(2.35, 2.35, 0.32, 28); wheel.translate(0, H - 1.6, 0); P.push([wheel, '#b83232']);
      const hub = new THREE.CylinderGeometry(0.55, 0.55, 0.7, 12); hub.translate(0, H - 1.6, 0); P.push([hub, dark]);
      for (let k = 0; k < 6; k++) { const sp = bx(4.4, 0.12, 0.14, 0, H - 1.6, 0); sp.rotateY((k * Math.PI) / 6); sp.translate(0, 0, 0); P.push([sp, '#8f2525']); }
      P.push([bx(2.0, 1.4, 2.4, 0, H + 1.3, 0), '#d9dee3'], [bx(5.4, 0.25, 5.4, 0, H + 2.15, 0), roofC]);
    }
    // the operator's hut by the loading spot, with windows on three sides
    P.push([bx(2.6, 2.6, 2.6, 6.6, 1.3, -5), '#7b4b2a'], [bx(3.0, 0.35, 3.0, 6.6, 2.75, -5), '#f2f5f8']);
    P.push([bx(2.62, 0.9, 1.8, 6.6, 1.7, -5), '#7fa9c9'], [bx(1.8, 0.9, 2.62, 6.6, 1.7, -5), '#7fa9c9']);
    // the loading line painted on the snow-covered deck, and the ramp
    P.push([bx(6.4, 0.03, 0.18, 0, 0.13, -1.2), '#c8102e']);
    return merge(P);
  }
  // a magic carpet as they are: a ribbed rubber belt about 75 cm wide running flush with the snow, following the
  // ground; low aluminium side skirts; a tunnel of clear arched panels on hoops over most of it; a flat loading deck
  // with a comb at the bottom, a steel drive housing and an unloading ramp at the top
  const carpetBelts = [];
  function buildCarpet(lift, a, b) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, sx = -dz, sz = dx;
    const n = Math.max(2, Math.ceil(len / 1.2)), pts = [];
    for (let i = 0; i <= n; i++) { const t = i / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; pts.push([x, heightAt(x, z) + 0.1, z, t * len]); }
    // smooth the belt's line a little, so it rolls over the ground rather than copying every bump
    for (let k = 0; k < 2; k++) for (let i = 1; i < n; i++) pts[i][1] = Math.max(heightAt(pts[i][0], pts[i][2]) + 0.06, (pts[i - 1][1] + pts[i][1] * 2 + pts[i + 1][1]) / 4);
    // a ribbon along the line: offsets (across, up) give its two edges
    const ribbon = (o0, o1, uv) => {
      const P = [], U = [], I = [];
      pts.forEach(([x, y, z, s], i) => { P.push(x + sx * o0[0], y + o0[1], z + sz * o0[0], x + sx * o1[0], y + o1[1], z + sz * o1[0]); U.push(0, s / uv, 1, s / uv);
        if (i) { const q = (i - 1) * 2; I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } });
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setIndex(I); geo.computeVertexNormals(); return geo;
    };
    // the belt: dark rubber with cross ribs that move up the hill
    const cv = document.createElement('canvas'); cv.width = 16; cv.height = 64; const c2 = cv.getContext('2d');
    c2.fillStyle = '#2b2f36'; c2.fillRect(0, 0, 16, 64); c2.fillStyle = '#4a505a'; for (let y = 0; y < 64; y += 8) c2.fillRect(0, y, 16, 3);
    const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
    const belt = new THREE.Mesh(ribbon([-0.38, 0], [0.38, 0], 0.5), new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
    belt.receiveShadow = true; scene.add(belt); carpetBelts.push(tex);
    // side skirts and their top rails, and the snow-coloured aprons that meet them
    const alu = new THREE.MeshLambertMaterial({ color: '#b8c2cc', side: THREE.DoubleSide });
    [-1, 1].forEach((sd) => {
      scene.add(new THREE.Mesh(ribbon([sd * 0.42, -0.12], [sd * 0.42, 0.1], 1), alu));
      scene.add(new THREE.Mesh(ribbon([sd * 0.42, 0.1], [sd * 0.55, 0.1], 1), alu));
      scene.add(new THREE.Mesh(ribbon([sd * 0.55, 0.1], [sd * 0.9, -0.08], 1), new THREE.MeshLambertMaterial({ color: '#eef2f7', side: THREE.DoubleSide })));
    });
    lift.belt = pts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    // bottom: a flat loading deck with a comb plate; top: the drive housing and a ramp down off the belt
    const yaw = Math.atan2(dx, dz), P0 = pts[0], P1 = pts[n];
    const bot = new THREE.Mesh(merge([[bx(1.8, 0.14, 2.2, 0, 0.0, -1.3), '#c7d0d9'], [bx(0.9, 0.05, 0.25, 0, 0.1, -0.15), '#f0b429'], [bx(0.06, 0.9, 0.06, -0.75, 0.45, -2.2), '#f0b429'], [bx(0.06, 0.9, 0.06, 0.75, 0.45, -2.2), '#f0b429']]), new THREE.MeshLambertMaterial({ vertexColors: true }));
    bot.position.set(P0[0], P0[1], P0[2]); bot.rotation.y = yaw; scene.add(bot);
    const top = new THREE.Mesh(merge([[bx(1.5, 0.55, 1.1, 0, 0.18, 0.6), '#5b6b7a'], [bx(1.56, 0.06, 1.16, 0, 0.47, 0.6), '#f0b429'], [bx(1.8, 0.12, 2.2, 0, -0.02, 2.2, -0.12), '#c7d0d9'], [bx(0.5, 1.2, 0.35, 1.2, 0.6, 0.6), '#3e4c59']]), new THREE.MeshLambertMaterial({ vertexColors: true }));
    top.position.set(P1[0], P1[1], P1[2]); top.rotation.y = yaw; top.castShadow = true; scene.add(top);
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
      if (carpet) { buildCarpet(lift, a, b); return; }
      const K = LIFT_KIND[L.n.toLowerCase()] || { seats: 3, color: '#3e4c59', gap: 22 };
      const dir = new THREE.Vector3(b[0] - a[0], 0, b[1] - a[1]).normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x), yaw = Math.atan2(dir.x, dir.z);
      const H = CHAIR_DROP + 0.05;
      // the towers where they really stand (OpenStreetMap's mapped pylons, as fractions of the way up the line), or
      // if a lift has none mapped, one every 55 m
      let ts = (L.towers || []).map(([x, z]) => ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / (len * len)).filter((t) => t > 0.01 && t < 0.99).sort((p, q) => p - q);
      if (!ts.length) { const n = Math.max(2, Math.round(len / 55)); for (let i = 1; i < n; i++) ts.push(i / n); }
      ts = [0, ...ts, 1]; const nT = ts.length - 1;
      // the cable: at the terminals' bullwheels it's at loading height; each tower's height is chosen from the ground
      // under it and its neighbours, so the cable runs in fairly straight spans (short towers on crests, tall ones
      // across dips) and keeps well clear of the snow between them
      const gAt = (t) => heightAt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
      const tops = []; for (let i = 0; i <= nT; i++) tops.push(i === 0 ? ya + H : i === nT ? yb + H : gAt(ts[i]) + 8);
      for (let it = 0; it < 40; it++) {
        for (let i = 1; i < nT; i++) { const gy = gAt(ts[i]); tops[i] = Math.max(gy + 5.5, Math.min(gy + 14, 0.5 * tops[i] + 0.25 * (tops[i - 1] + tops[i + 1]))); }
        for (let i = 0; i < nT; i++) for (let q = 1; q < 8; q++) {   // clearance along each span
          const u = q / 8, t = ts[i] + (ts[i + 1] - ts[i]) * u, y = tops[i] + (tops[i + 1] - tops[i]) * u - Math.sin(u * Math.PI) * 0.6, dEnd = Math.min(t, 1 - t) * len, need = gAt(t) + Math.min(5, H + dEnd * 0.12) - y;
          if (need > 0) { if (i > 0) tops[i] += need * (1 - u); if (i + 1 < nT) tops[i + 1] += need * u; }
        }
      }
      const spanAt = (t) => { let i = 0; while (i < nT - 1 && t > ts[i + 1]) i++; return [i, (t - ts[i]) / (ts[i + 1] - ts[i])]; };
      const topAt = (t) => { const [i, u] = spanAt(t); return tops[i] + (tops[i + 1] - tops[i]) * u; };
      // points evenly spaced along the line (chairs move at a steady speed), sagging a little between towers
      const cable = (off) => { const pts = [], n = Math.max(8, Math.round(len / 4)); for (let i = 0; i <= n; i++) { const t = i / n, x = a[0] + (b[0] - a[0]) * t + side.x * off, z = a[1] + (b[1] - a[1]) * t + side.z * off; const [, u] = spanAt(t), sag = Math.sin(Math.max(0, Math.min(1, u)) * Math.PI) * 0.6; pts.push(new THREE.Vector3(x, topAt(t) - sag, z)); } return pts; };
      for (let i = 1; i < nT; i++) {
        const t = ts[i], x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, gy = heightAt(x, z), top = tops[i];
        const sIn = (tops[i] - tops[i - 1]) / ((ts[i] - ts[i - 1]) * len), sOut = (tops[i + 1] - tops[i]) / ((ts[i + 1] - ts[i]) * len);
        const m = new THREE.Mesh(towerGeometry(top - gy, Math.atan((sIn + sOut) / 2), Math.atan(sIn) - Math.atan(sOut)), vmat);
        m.position.set(x, gy, z); m.rotation.y = yaw; m.castShadow = true; scene.add(m);
        (lift.towers = lift.towers || []).push({ m, x, z, gy, top, yaw });
      }
      [[a, ya, 0], [b, yb, 1]].forEach(([p, y, top]) => { const m = new THREE.Mesh(terminalGeometry(K.detach, K.color, H), vmat); m.position.set(p[0], y, p[1]); m.rotation.y = yaw; m.castShadow = m.receiveShadow = true; scene.add(m); });
      [2.3, -2.3].forEach((off) => { const g = new THREE.BufferGeometry().setFromPoints(cable(off)); scene.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#1f2933' }))); });
      const us = K.upLeft ? -1 : 1; lift.up = cable(2.3 * us); lift.down = cable(-2.3 * us); lift.seats = K.seats;
      const cg = chairGeometry(K.seats, K.color), nC = Math.max(4, Math.round(len / K.gap));
      for (let i = 0; i < nC * 2; i++) { const m = new THREE.Mesh(cg, vmat); scene.add(m); lift.chairs.push({ g: m, yaw, t: (i % nC) / nC + (i >= nC ? 0.5 / nC : 0), up: i < nC }); }
      lift.moving = st !== 'closed';
      // place them now (a closed lift's chairs hang still)
      lift.chairs.forEach((c) => { const p = along(c.up ? lift.up : lift.down, c.up ? c.t : 1 - c.t); c.g.position.copy(p); c.g.rotation.y = yaw + (c.up ? 0 : Math.PI); });
    });
  }
  const CHAIR_DROP = 2.75;   // cable to the rider's skis when seated
  const along = (pts, t) => { const f = Math.max(0, Math.min(0.9999, t)) * (pts.length - 1), i = f | 0, u = f - i; return pts[i].clone().lerp(pts[i + 1], u); };
  function updateChairs(dt, only) {
    lifts.forEach((L) => {
      if (!L.up || !L.moving) return;
      if (only ? L !== only : P.riding && P.riding.L === L) return;   // the lift you're on moves with your ride
      L.chairs.forEach((c) => {
        c.t = (c.t + dt * 2.3 * (L.boost || 1) / L.len) % 1;
        const p = along(c.up ? L.up : L.down, c.up ? c.t : 1 - c.t);
        if (c.inst != null) placeChair(c, p); else c.g.position.copy(p);
      });
    });
    if (liftInst) liftInst.allChairs.forEach((im) => (im.instanceMatrix.needsUpdate = true));
    crowds.flush();
  }
  // ---- the real thing: a galvanised tower with its sheave trains and a detachable quad chair from Kagelok's
  // "Chair Lift" (Sketchfab, CC BY 4.0), one instanced mesh per part for every tower and chair on the mountain
  let liftInst = null;
  const _m4 = new THREE.Matrix4(), _lq = new THREE.Quaternion(), _ls = new THREE.Vector3(), _lup = new THREE.Vector3(0, 1, 0);
  function placeChair(c, p) {
    _lq.setFromAxisAngle(_lup, c.yaw + (c.up ? Math.PI : 0));   // the model's seat faces its -z: riders going up face up the hill
    _ls.set(liftInst.k, liftInst.k, liftInst.k);
    _m4.compose(p, _lq, _ls); liftInst.chairs[c.seats].forEach((im) => im.setMatrixAt(c.inst, _m4));
    if (typeof crowds !== 'undefined') crowds.place(c, p);
  }
  const liftModel = new Promise((res) => { if (!THREE.GLTFLoader) return res(null); new THREE.GLTFLoader().load('vehicles/chairlift.glb', res, null, (e) => { console.warn('chairlift', e); res(null); }); });
  function upgradeLifts(g) {
    g.scene.updateMatrixWorld(true);
    const parts = (test) => { const out = []; g.scene.traverse((o) => { if (o.isMesh && test(o.parent.name)) { const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); out.push({ geo, mat: o.material }); } }); return out; };
    const box = (P) => { const b = new THREE.Box3(); P.forEach((p) => { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox); }); return b; };
    const tw = parts((n) => !/^D?06$/.test(n)), ch = parts((n) => /^D?06$/.test(n));
    // tower: centred, the cable's level (just under the top of the sheave trains) at y = 0; chair: the grip at 0
    const tb = box(tw), cableY = tb.max.y - 0.075, h0 = cableY - tb.min.y, tc = tb.getCenter(new THREE.Vector3());
    tw.forEach((p) => p.geo.translate(-tc.x, -cableY, -tc.z));
    const cb = box(ch), cc = cb.getCenter(new THREE.Vector3());
    ch.forEach((p) => p.geo.translate(-cc.x, -cb.max.y, -cc.z));
    const k = 4.6 / (tb.max.x - tb.min.x - 0.04);   // the two cables 4.6 m apart sit on the sheaves
    const T = [], C = [];
    lifts.forEach((L) => { L.chairs.forEach((c) => { scene.remove(c.g); c.seats = Math.max(2, Math.min(4, L.seats || 3)); C.push(c); }); });
    const inst = (P, n) => P.map((p) => { p.mat.side = THREE.DoubleSide; const im = new THREE.InstancedMesh(p.geo, p.mat, n); im.frustumCulled = false; im.castShadow = true; scene.add(im); return im; });
    // the model's chair is a quad: a triple or a double is the same chair with the middle taken out (a quarter of its
    // width for a triple, half for a double), the outer seats closing in; the hanger and grip stay in the middle
    const cw = box(ch.filter((p) => p.mat.name !== 'Attache_Sige')), half = (cw.max.x - cw.min.x) / 2;
    const narrow = (seats) => ch.map((p) => {
      if (seats === 4 || p.mat.name === 'Attache_Sige') return p;
      const cut = half * (seats === 3 ? 0.25 : 0.5), geo = p.geo.clone(), a = geo.attributes.position;
      for (let i = 0; i < a.count; i++) { const x = a.getX(i); a.setX(i, x > cut ? x - cut : x < -cut ? x + cut : 0); }
      geo.computeVertexNormals(); return { geo, mat: p.mat };
    });
    const chairs = {}; [2, 3, 4].forEach((s) => { const cs = C.filter((c) => c.seats === s); cs.forEach((c, i) => (c.inst = i)); chairs[s] = cs.length ? inst(narrow(s), cs.length) : []; });
    liftInst = { k, towers: inst(tw, T.length), chairs, allChairs: [].concat(chairs[2], chairs[3], chairs[4]) };
    T.forEach((t, i) => { _lq.setFromAxisAngle(_lup, t.yaw); _ls.set(k, (t.top - t.gy) / h0, k); _m4.compose(new THREE.Vector3(t.x, t.top, t.z), _lq, _ls); liftInst.towers.forEach((im) => im.setMatrixAt(i, _m4)); });
    C.forEach((c) => placeChair(c, c.g.position));
    liftInst.allChairs.forEach((im) => (im.instanceMatrix.needsUpdate = true));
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
    if (V.roll || V.pitch) V.mesh.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(V.pitch || 0, 0, V.roll || 0)));
    if (V.bob) V.mesh.position.addScaledVector(n, V.bob);
  }
  function drive(dt, inp) {
    if (P.drive.kind !== 'cat') return driveSled(dt, inp);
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

  // ---- a snowmobile, driven: throttle (W / RT) drives the track, with its power falling off toward top speed;
  // gravity pulls you along the slope; the skis grip across but let the back end slide out in a hard turn; it
  // steers quicker slow than fast; it leaves the snow over crests and lands on its suspension; the body rolls out of
  // a turn and pitches under the throttle while the rider leans in; the track throws up snow behind
  function driveSled(dt, inp) {
    const V = P.drive, race = V.kind === 'race';
    // stance: sit by default; hold jump (Space / A) to stand on the running boards (higher, quicker to turn, soaks up
    // the bumps, and letting go pops the sled off a crest); hold grab (Shift / RB) to crouch low over the bars (less
    // wind, more top speed). The stick leans you into the turn; standing, you hang right off the side and it carves tighter
    const wantSt = inp.jump ? 1 : 0, wantCr = inp.grab && !inp.jump ? 1 : 0;
    V.stand = (V.stand || 0) + (wantSt - (V.stand || 0)) * Math.min(1, dt * 7); V.crouch = (V.crouch || 0) + (wantCr - (V.crouch || 0)) * Math.min(1, dt * 7);
    const popNow = V.wasStand && !inp.jump && !V.air; V.wasStand = inp.jump;
    const top = race ? 44 : 32, acc = race ? 17 : 10.5;
    V.vel = V.vel || new THREE.Vector3(); V.vy = V.vy || 0; V.bob = V.bob || 0; V.bobV = V.bobV || 0; V.roll = V.roll || 0; V.pitch = V.pitch || 0;
    const f = new THREE.Vector3(Math.sin(V.head), 0, Math.cos(V.head));
    if (V.air) {
      V.vy -= g * dt; V.pos.addScaledVector(V.vel, dt); V.pos.y += V.vy * dt;
      V.pitch += (0.25 - V.pitch) * Math.min(1, dt * 1.2);   // the nose drops in the air
      V.head -= inp.steer * 0.3 * dt;
      const gy = heightAt(V.pos.x, V.pos.z);
      if (V.pos.y <= gy) {
        const n = normalAt(V.pos.x, V.pos.z), imp = Math.max(0, -(V.vel.x * n.x + V.vy * n.y + V.vel.z * n.z));
        V.air = false; V.pos.y = gy; V.bobV -= imp * 0.5; V.pitch = 0;
        if (imp > 4) sprayAt(V.pos, V.vel, Math.min(5, imp * 0.4), 0.45, 18);
        if (inp.pad) rumble(inp.pad, 120, Math.min(1, imp / 10));
      }
    } else {
      const n = normalAt(V.pos.x, V.pos.z), fw = f.clone().addScaledVector(n, -f.dot(n)).normalize();
      const ga = new THREE.Vector3(0, -g, 0); ga.addScaledVector(n, -ga.dot(n));
      V.vel.addScaledVector(ga, dt);
      let along = V.vel.dot(fw); const lat = V.vel.clone().addScaledVector(fw, -along); lat.addScaledVector(n, -lat.dot(n));
      const thr = inp.tuck, brk = inp.brake;
      along += (thr * acc * Math.max(0, 1 - along / top) - (brk ? (along > 0.5 ? 14 : -4.5 * Math.max(0, 1 + along / 6)) : 0)) * dt;
      const cd = (race ? 0.0042 : 0.006) * (1 - 0.25 * V.crouch + 0.15 * V.stand);   // air drag: crouched, less of it
      along -= (0.5 * Math.sign(along) + cd * along * Math.abs(along)) * dt;
      if (!thr && !brk && Math.abs(along) < 0.3) along *= 0.9;
      // the skis steer it: quicker slow than fast, reversed going backwards; the back end slides out a little
      const sp = Math.abs(along), yaw = inp.steer * (race ? 2.0 : 1.7) * (1 + 0.35 * V.stand) * Math.min(1, 0.25 + sp / 5) / (1 + sp / 34);
      V.head -= yaw * Math.sign(along || 1) * dt;
      lat.multiplyScalar(Math.exp(-(race ? 4.5 : 3.6) * (1 + 0.3 * V.stand) * dt));
      V.vel.copy(fw).multiplyScalar(along).add(lat);
      // over a crest: airborne
      const T = 0.2, ax = V.pos.x + V.vel.x * T, az = V.pos.z + V.vel.z * T, arc = V.pos.y + V.vel.y * T - 0.5 * g * T * T;
      const nx = V.pos.x + V.vel.x * dt, nz = V.pos.z + V.vel.z * dt;
      V.grace = Math.max(0, (V.grace || 0) - dt);
      const ti = V.grace ? -1 : treeHit(nx, nz, 1.1);
      let mx = nx, mz = nz;
      if (ti >= 0) {
        // glance off the trunk: pushed clear of it, the part of your speed into it gone, and some of the rest
        const dx = nx - TX[ti], dz = nz - TZ[ti], dl = Math.hypot(dx, dz) || 1, ux = dx / dl, uz = dz / dl, rr = 1.1 + 0.2 + TC[ti] * 0.06;
        const into = V.vel.x * ux + V.vel.z * uz, hit = Math.max(0, -into);
        if (into < 0) { V.vel.x -= into * ux; V.vel.z -= into * uz; }
        V.vel.multiplyScalar(hit > 8 ? 0.4 : 0.85);
        mx = TX[ti] + ux * rr; mz = TZ[ti] + uz * rr;
        if (hit > 3) { if (inp.pad) rumble(inp.pad, 300, Math.min(1, hit / 12)); if (hit > 8) flash('Tree! 🌲'); sfx.play('tree', Math.min(1, hit / 12)); }
      }
      {
        const py = V.pos.y; V.pos.x = Math.max(-HALFX + 8, Math.min(HALFX - 8, mx)); V.pos.z = Math.max(-HALFZ + 8, Math.min(HALFZ - 8, mz)); V.pos.y = heightAt(V.pos.x, V.pos.z);
        if (sp > 9 && heightAt(ax, az) < arc - (V.stand > 0.5 ? 0.6 : 0.35)) { V.air = true; V.vy = (V.pos.y - py) / dt; }
        if (popNow && sp > 3) { V.air = true; V.vy = Math.max((V.pos.y - py) / dt, 0) + 3.2; V.bobV += 1.5; }
      }
      // the track throws snow
      if (thr > 0.2 && sp > 2 && Math.random() < 0.8) { const back = V.pos.clone().addScaledVector(fw, -1.6); sprayAt(back, fw.clone().multiplyScalar(-3 - sp * 0.15), 1.2 + sp * 0.05, 0.3, 2); }
      V.roll += (inp.steer * Math.min(1, sp / 10) * 0.14 - V.roll) * Math.min(1, dt * 5);
      V.pitch += ((thr - brk) * -0.05 * Math.min(1, sp / 6 + 0.3) - V.pitch) * Math.min(1, dt * 4);
    }
    // suspension: a spring under the seat, kicked by landings and by the ground's bumps
    V.bobV += (-90 * V.bob - (9 + 8 * V.stand) * V.bobV) * dt; V.bob += V.bobV * dt; V.bob = Math.max(-0.18, Math.min(0.12, V.bob));
    V.lean = -inp.steer * Math.min(1, V.vel.length() / 8) * (1 + 0.8 * V.stand);   // the rider leans into the turn
    V.v = V.vel.length();
    placeVehicle(V);
    if (inp.pad && V.v > 1) rumble(inp.pad, 60, 0.08 + V.v / 120);
    P.pos.copy(V.pos); P.head = V.head; P.vel.copy(V.vel);
    if (race) sledRaceStep(dt);
  }
  // the race sled: "SkiDoo Summit 2024 Orange and Black High Poly" by gabrielnault8 (Sketchfab, CC BY 4.0), slimmed
  // for the web; the rivals' sleds tinted in their colours. Until it loads, a simple drawn sled stands in.
  let raceModel = null;
  const raceModelReady = loadedP.then(() => new Promise((res) => { if (!THREE.GLTFLoader) return res(null); new THREE.GLTFLoader().load('vehicles/racesled.glb', (gl) => {
    const root = gl.scene; root.updateMatrixWorld(true);
    const drop = []; root.traverse((o) => { if (o.isMesh) { const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()); if (c.x < 1.2) drop.push(o); } });
    drop.forEach((o) => o.parent.remove(o));
    const bb = new THREE.Box3().setFromObject(root), c = bb.getCenter(new THREE.Vector3());
    const wrap = new THREE.Group(); root.position.set(-c.x, -bb.min.y - 0.05, -c.z); wrap.add(root);   // nose to +z, the track's lugs just in the snow
    wrap.traverse((o) => { if (o.isMesh) { o.castShadow = SHADOWS; o.receiveShadow = true; } });
    raceModel = wrap; res(wrap); }, null, (e) => { console.warn('race sled', e); res(null); }); }));
  function raceSledMesh(col, num, tint) {
    if (!raceModel) return raceSledGeometry(col, num);
    const m = raceModel.clone(true);
    if (tint) { const k = new THREE.Color(col); m.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.lerp(k, 0.55); } }); }
    return m;
  }
  function raceSledGeometry(col, num) {
    const P2 = [], blk = '#15181c', gry = '#9aa5b1', wht = '#f4f6f8';
    P2.push([bx(0.95, 0.32, 2.2, 0, 0.5, 0.1), col]);                                  // belly pan
    const hood = new THREE.CylinderGeometry(0.2, 0.52, 1.15, 4, 1); hood.rotateY(Math.PI / 4); hood.rotateX(Math.PI / 2); hood.scale(1, 0.75, 1); hood.translate(0, 0.78, 1.0); P2.push([hood, col]);
    P2.push([bx(0.98, 0.05, 1.5, 0, 0.67, 0.15), wht]);                                  // livery stripe
    P2.push([bx(0.6, 0.22, 0.05, 0, 1.06, 0.5, -0.9), '#9fd0ea']);                        // short windscreen
    P2.push([bx(0.5, 0.2, 1.25, 0, 0.9, -0.55), blk]);                                   // seat
    P2.push([bx(1.0, 0.05, 0.06, 0, 1.08, 0.3), blk]); [-0.5, 0.5].forEach((x) => P2.push([bx(0.08, 0.1, 0.1, x, 1.08, 0.3), '#222']));   // bars and grips
    P2.push([bx(0.55, 0.4, 2.3, 0, 0.24, -0.45), blk]);                                  // track tunnel
    for (let k = 0; k < 14; k++) P2.push([bx(0.56, 0.05, 0.05, 0, 0.03, -1.55 + k * 0.16), '#2b2f36']);   // lugs
    P2.push([bx(0.5, 0.35, 0.05, 0, 0.55, -1.62), blk]);                                 // snow flap
    [-0.52, 0.52].forEach((x) => { P2.push([bx(0.11, 0.05, 1.15, x, 0.03, 1.25), gry]); P2.push([bx(0.05, 0.5, 0.08, x, 0.3, 1.15), col]); P2.push([bx(0.25, 0.06, 0.9, x * 0.92, 0.42, -0.35), gry]); });   // skis, struts, running boards
    P2.push([bx(0.3, 0.12, 0.04, 0, 0.78, 1.55), '#fff6c2']);                             // light
    const g2 = merge(P2);
    // the number board on the nose
    const c = document.createElement('canvas'); c.width = 128; c.height = 96; const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 96); x.fillStyle = '#111'; x.font = 'bold 72px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(num), 64, 52);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
    const grp = new THREE.Group(); grp.add(new THREE.Mesh(g2, new THREE.MeshLambertMaterial({ vertexColors: true })));
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), new THREE.MeshLambertMaterial({ map: tx })); plate.position.set(0, 0.9, 1.33); plate.rotation.x = -0.65; grp.add(plate);
    grp.traverse((o) => { if (o.isMesh) o.castShadow = SHADOWS; });
    return grp;
  }
  // a rider on each racing sled: a simple suited figure crouched over the bars
  function sledRiderMesh(col) {
    const m = new THREE.MeshLambertMaterial({ color: col }), d = new THREE.MeshLambertMaterial({ color: '#222' }), grp = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 0.3), m); torso.position.set(0, 1.3, -0.3); torso.rotation.x = 0.55; grp.add(torso);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshLambertMaterial({ color: '#f4f6f8' })); helm.position.set(0, 1.62, -0.05); grp.add(helm);
    [-1, 1].forEach((sd) => {
      const th = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.5), d); th.position.set(sd * 0.17, 1.02, -0.35); grp.add(th);
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.5, 0.14), d); sh.position.set(sd * 0.3, 0.72, -0.2); sh.rotation.x = 0.35; grp.add(sh);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.55), m); arm.position.set(sd * 0.3, 1.3, 0.05); arm.rotation.x = 0.45; grp.add(arm);
    });
    return grp;
  }

  // ---- the sled race, in the style of the old console snowmobile racers: get on the race sled at the top of Upper
  // Tommy's Trail and you're on the grid with three other sleds; race them round the east and south side of the
  // mountain down Upper Tommy's and on down Lower Beginner's Luck to the base, through the checkpoints
  const sledRace = { route: null, L: 0, on: false, bots: [], cps: [], next: 0, t: 0, count: 0, sled: null, hud: null };
  function buildSledRace() {
    const tr = (n) => { const t = W.trails.filter((q) => q.n === n).sort((a, b) => b.p.length - a.p.length)[0]; return t ? downhill(t.p) : null; };
    const a = tr("Upper Tommy's Trail"), b = tr("Lower Beginner's Luck"); if (!a) return;
    const pts = a.concat(b && Math.hypot(b[0][0] - a[a.length - 1][0], b[0][1] - a[a.length - 1][1]) < 150 ? b : []);
    // resample every 4 m, and smooth so the racing line flows
    const raw = []; for (let i = 1; i < pts.length; i++) { const L = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]), n = Math.max(1, Math.ceil(L / 4)); for (let k = 0; k < n; k++) raw.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k / n, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k / n]); }
    raw.push(pts[pts.length - 1]);
    for (let it = 0; it < 6; it++) for (let i = 1; i < raw.length - 1; i++) raw[i] = [(raw[i - 1][0] + 2 * raw[i][0] + raw[i + 1][0]) / 4, (raw[i - 1][1] + 2 * raw[i][1] + raw[i + 1][1]) / 4];
    const s = [0]; for (let i = 1; i < raw.length; i++) s.push(s[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
    sledRace.route = raw; sledRace.s = s; sledRace.L = s[s.length - 1];
    for (let d = 60; d < sledRace.L - 20; d += 60) sledRace.cps.push(routeAt(d));
    sledRace.cps.push(routeAt(sledRace.L - 2));
    // the race sled, parked on the grid, and the start banner
    const st = routeAt(6), m = raceSledMesh('#e8541e', 1);
    const V = { kind: 'race', mesh: m, pos: new THREE.Vector3(st.x, heightAt(st.x, st.z), st.z), head: st.h, v: 0, name: 'race sled', seat: [1.02, -0.5] };
    scene.add(m); vehicles.push(V); placeVehicle(V); sledRace.sled = V; sledRace.home = { x: st.x, z: st.z, h: st.h };
    raceModelReady.then((r) => { if (!r) return; scene.remove(V.mesh); V.mesh = raceSledMesh('#e8541e', 1); scene.add(V.mesh); placeVehicle(V); });
    // a clear racing lane: no trees within 7 m of the course line (it runs through the woods where it cuts a bend)
    for (let i = 0; i < raw.length; i += 1) {
      const [x, z] = raw[i], ci = Math.floor(x / HC), cj = Math.floor(z / HC);
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const a = hash.get(hkey(ci + di, cj + dj)); if (!a) continue; for (let j = a.length - 1; j >= 0; j--) { const t = a[j]; if ((TX[t] - x) ** 2 + (TZ[t] - z) ** 2 < 49) a.splice(j, 1); } }
    }
    buildCourseMarkers();
    const c = document.createElement('canvas'); c.width = 512; c.height = 96; const x = c.getContext('2d');
    x.fillStyle = '#111'; x.fillRect(0, 0, 512, 96); for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? '#fff' : '#111'; x.fillRect(i * 32, 0, 32, 14); x.fillStyle = i % 2 ? '#111' : '#fff'; x.fillRect(i * 32, 82, 32, 14); }
    x.fillStyle = '#ffd23f'; x.font = 'bold 50px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('SLED RACE', 256, 50);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
    const ban = new THREE.Group(), post = new THREE.MeshLambertMaterial({ color: '#1f2933' }), b0 = routeAt(14);
    for (const sd of [-1, 1]) { const px = b0.x + Math.cos(b0.h) * 6 * sd, pz = b0.z - Math.sin(b0.h) * 6 * sd, p = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.2, 0.3), post); p.position.set(px, heightAt(px, pz) + 2.1, pz); ban.add(p); }
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(12, 1.6), new THREE.MeshLambertMaterial({ map: tx, side: THREE.DoubleSide })); pl.position.set(b0.x, heightAt(b0.x, b0.z) + 3.6, b0.z); pl.rotation.y = b0.h + Math.PI; ban.add(pl);
    scene.add(ban);
    const hud = document.createElement('div'); hud.style.cssText = 'position:absolute;right:16px;top:60px;background:rgba(16,42,67,.82);color:#fff;padding:8px 14px;border-radius:12px;font:600 15px system-ui,sans-serif;text-align:right;display:none;pointer-events:none';
    document.body.appendChild(hud); sledRace.hud = hud;
  }
  // the course, marked the way snocross courses are: tall orange poles with flags every 10 m down both sides,
  // chevron boards on the outside of each bend, and a bright dashed line down the middle; shown while you race
  function buildCourseMarkers() {
    const SR = sledRace, grp = new THREE.Group(), L = SR.L, W2 = 7.5;
    const pole = new THREE.CylinderGeometry(0.07, 0.09, 2.6, 6).translate(0, 1.3, 0), flag = new THREE.PlaneGeometry(0.75, 0.5).translate(0.4, 2.3, 0);
    const ring = new THREE.CylinderGeometry(0.1, 0.1, 0.35, 6).translate(0, 1.9, 0);
    const spots = [];
    for (let d = 8; d < L - 4; d += 10) { const p = routeAt(d); for (const sd of [-1, 1]) { const x = p.x + Math.cos(p.h) * W2 * sd, z = p.z - Math.sin(p.h) * W2 * sd; spots.push([x, heightAt(x, z), z, p.h, sd]); } }
    const mk = (geo, mat) => { const im = new THREE.InstancedMesh(geo, mat, spots.length); im.frustumCulled = false; grp.add(im); return im; };
    const poles = mk(pole, new THREE.MeshLambertMaterial({ color: '#ff6a00' })), rings = mk(ring, new THREE.MeshLambertMaterial({ color: '#ffffff' }));
    const flags = mk(flag, new THREE.MeshBasicMaterial({ color: '#ff2d55', side: THREE.DoubleSide }));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    spots.forEach(([x, y, z, h, sd], i) => { q.setFromAxisAngle(up, h + (sd > 0 ? Math.PI : 0)); m4.compose(new THREE.Vector3(x, y, z), q, one); poles.setMatrixAt(i, m4); rings.setMatrixAt(i, m4); flags.setMatrixAt(i, m4); });
    // chevrons on the outside of the bends, pointing the way
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const c = cv.getContext('2d');
    c.fillStyle = '#ffd400'; c.fillRect(0, 0, 256, 128); c.fillStyle = '#111';
    for (let k = 0; k < 3; k++) { const x0 = 30 + k * 70; c.beginPath(); c.moveTo(x0, 14); c.lineTo(x0 + 40, 64); c.lineTo(x0, 114); c.lineTo(x0 + 22, 114); c.lineTo(x0 + 62, 64); c.lineTo(x0 + 22, 14); c.fill(); }
    const ctex = new THREE.CanvasTexture(cv); ctex.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.PlaneGeometry(2.4, 1.2), bm = new THREE.MeshBasicMaterial({ map: ctex, side: THREE.DoubleSide }), post = new THREE.MeshLambertMaterial({ color: '#333' });
    for (let d = 20; d < L - 20; d += 12) {
      const a = routeAt(d - 10), b = routeAt(d + 14), turn = wrapA(b.h - a.h); if (Math.abs(turn) < 0.35) continue;
      const p = routeAt(d + 4), sd = turn > 0 ? -1 : 1;   // the outside of the bend
      const x = p.x + Math.cos(p.h) * (W2 + 1.5) * sd, z = p.z - Math.sin(p.h) * (W2 + 1.5) * sd, y = heightAt(x, z);
      const bd = new THREE.Mesh(board, bm); bd.position.set(x, y + 1.6, z); bd.rotation.y = p.h + Math.PI; bd.scale.x = turn > 0 ? 1 : -1; grp.add(bd);
      [-0.9, 0.9].forEach((o) => { const s = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.6, 0.1), post); s.position.set(x + Math.cos(p.h + Math.PI) * o * 0 + Math.cos(p.h) * o * 0, y + 0.8, z); s.position.x += Math.sin(p.h + Math.PI / 2) * o; s.position.z += Math.cos(p.h + Math.PI / 2) * o; grp.add(s); });
      d += 24;
    }
    // a bright dashed racing line down the middle
    const pos = [];
    for (let d = 10; d < L - 4; d += 5) { const a = routeAt(d), b = routeAt(d + 2.6), w = 0.35, nx = Math.cos(a.h), nz = -Math.sin(a.h), y1 = heightAt(a.x, a.z) + 0.08, y2 = heightAt(b.x, b.z) + 0.08;
      pos.push(a.x - nx * w, y1, a.z - nz * w, a.x + nx * w, y1, a.z + nz * w, b.x + nx * w, y2, b.z + nz * w, a.x - nx * w, y1, a.z - nz * w, b.x + nx * w, y2, b.z + nz * w, b.x - nx * w, y2, b.z - nz * w); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    grp.add(new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: '#ff7a00', transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide })));
    grp.visible = false; scene.add(grp); SR.markers = grp;
  }
  function routeAt(d) {
    const R = sledRace.route, s = sledRace.s; let i = 1; while (i < s.length - 1 && s[i] < d) i++;
    const u = Math.max(0, Math.min(1, (d - s[i - 1]) / (s[i] - s[i - 1] || 1))), a = R[i - 1], b = R[i];
    return { x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, h: Math.atan2(b[0] - a[0], b[1] - a[1]) };
  }
  const routeProgress = (x, z, near) => {   // distance along the route nearest (x, z), searching round a guess
    const R = sledRace.route, s = sledRace.s; let best = 1e9, bi = 0, ic = 0; while (ic < s.length - 1 && s[ic] < near) ic++;
    const i0 = Math.max(0, ic - 30), i1 = Math.min(R.length - 1, ic + 60);
    for (let i = i0; i <= i1; i++) { const d = (R[i][0] - x) ** 2 + (R[i][1] - z) ** 2; if (d < best) { best = d; bi = i; } }
    return s[bi];
  };
  function startSledRace() {
    const SR = sledRace; if (!SR.route) return;
    SR.on = true; SR.next = 0; SR.t = 0; SR.count = 3; SR.prog = 6; SR.done = false;
    const V = SR.sled, h = SR.home; V.pos.set(h.x, heightAt(h.x, h.z), h.z); V.head = h.h; V.vel = new THREE.Vector3(); V.air = false; placeVehicle(V);
    // three rivals beside you on the grid, each with its own pace and line
    SR.bots.forEach((B) => scene.remove(B.mesh)); SR.bots = [];
    [['#1f6fd6', 2, 2.8, 34], ['#2fa84f', 3, -2.8, 32], ['#f2c12e', 4, 0, 33]].forEach(([col, num, off, vmax], i) => {
      const mesh = raceSledMesh(col, num, true); const rd = sledRiderMesh(col); if (raceModel) rd.position.y = -0.05; mesh.add(rd); scene.add(mesh);
      SR.bots.push({ mesh, d: i === 2 ? 0 : 6, off, lane: off, lane0: off, v: 0, vmax: vmax * (0.96 + Math.random() * 0.06), ph: Math.random() * 6, pos: new THREE.Vector3(), head: 0, vy: 0, y: 0, done: 0 });
    });
    V.pos.x += Math.cos(h.h) * 0; SR.hud.style.display = 'block'; if (SR.markers) SR.markers.visible = true;
    flash('Sled race: 3 · 2 · 1 …');
  }
  // straight onto the race sled on the grid, with the countdown running (the pause menu's "Snowmobile race")
  function goRace() {
    const SR = sledRace, h = SR.home; if (!h) return;
    if (SR.on) endSledRace();
    P.pos.set(h.x, heightAt(h.x, h.z), h.z); P.head = h.h; P.vel.set(0, 0, 0); P.air = false; P.crash = 0; P.riding = null; P.rag = null;
    P.drive = SR.sled; SR.sled.v = 0; liftHeld = true; rider.visible = true; updateTrees(h.x, h.z, true);
    if (window.cranmoreMissions) window.cranmoreMissions.event('drive', 'sled');
    startSledRace();
  }
  function endSledRace() { const SR = sledRace; SR.on = false; if (SR.markers) SR.markers.visible = false; SR.hud.style.display = 'none'; SR.bots.forEach((B) => scene.remove(B.mesh)); SR.bots = []; }
  function sledRaceStep(dt) {
    const SR = sledRace; if (!SR.on) return;
    const V = SR.sled;
    if (SR.count > 0) { SR.count -= dt; V.vel.set(0, 0, 0); const h = SR.home; V.pos.set(h.x, heightAt(h.x, h.z), h.z); V.head = h.h; placeVehicle(V); SR.hud.innerHTML = `<div style="font-size:34px">${Math.ceil(SR.count)}</div>Sled race`; if (SR.count <= 0) flash('Go!'); }
    else if (!SR.done) SR.t += dt;
    // rivals: follow the route at their pace (slower in the bends), weaving a little, bumping over the snow
    SR.bots.forEach((B) => {
      if (SR.count > 0) { B.v = 0; } else {
        const a = routeAt(B.d), b = routeAt(B.d + 25), bend = Math.abs(wrapA(b.h - a.h));
        // rivals make mistakes: now and then one runs wide through a bend, or bobbles and backs off, and once in a
        // while one spins out and stops dead for a moment
        B.mis = B.mis || { next: 8 + Math.random() * 14, t: 0, kind: 0 };
        if (!B.done && (B.mis.next -= dt) <= 0) { const r = Math.random(); B.mis = { next: 12 + Math.random() * 18, t: r < 0.15 ? 2.2 : 1.3, kind: r < 0.15 ? 2 : r < 0.6 ? 1 : 0 }; if (B.pos.distanceTo(P.pos) < 60 && B.mis.kind === 2) flash('A rival spun out!'); }
        const mk = B.mis.t > 0 ? (B.mis.t -= dt, B.mis.kind === 2 ? 0.08 : B.mis.kind === 1 ? 0.55 : 0.75) : 1;
        if (B.mis.t > 0 && B.mis.kind !== 1) B.lane += (Math.sign(B.lane || 1) * 5.5 - B.lane) * Math.min(1, dt * 2); else B.lane += (B.lane0 - B.lane) * Math.min(1, dt * 0.8);
        const want = B.vmax * (1 - Math.min(0.45, bend * 0.9)) * (B.done ? 0.2 : 1) * mk;
        const gap = (SR.prog - B.d) / 80; const rubber = 1 + Math.max(-0.15, Math.min(0.12, gap * 0.1));   // keep it close
        B.v += (want * rubber - B.v) * Math.min(1, dt * 0.7); B.d += B.v * dt;
        if (B.d >= SR.L - 2 && !B.done) { B.done = SR.t; }
      }
      B.ph += dt * 0.6; B.off += (B.lane + Math.sin(B.ph) * 2.5 - B.off) * Math.min(1, dt);
      const p = routeAt(Math.min(SR.L, B.d)), x = p.x + Math.cos(p.h) * B.off, z = p.z - Math.sin(p.h) * B.off;
      B.pos.set(x, heightAt(x, z), z); B.head = p.h;
      const n = normalAt(x, z), f = new THREE.Vector3(Math.sin(p.h), 0, Math.cos(p.h)); f.addScaledVector(n, -f.dot(n)).normalize();
      const r = new THREE.Vector3().crossVectors(n, f).normalize();
      B.mesh.position.copy(B.pos).addScaledVector(n, 0.03 * Math.sin(B.ph * 17)); B.mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, n, f));
      if (B.mis && B.mis.t > 0 && B.mis.kind === 2) B.mesh.rotateY(Math.sin(B.mis.t * 2.8) * 1.2);
      if (B.v > 3 && Math.random() < 0.5) sprayAt(B.pos.clone().addScaledVector(f, -1.6), f.clone().multiplyScalar(-4), 1.5, 0.3, 1);
    });
    if (SR.count > 0) return;
    // you: progress along the route and the checkpoints
    SR.prog = routeProgress(V.pos.x, V.pos.z, SR.prog);
    const cp = SR.cps[SR.next];
    if (cp && Math.hypot(V.pos.x - cp.x, V.pos.z - cp.z) < 22) { SR.next++; if (SR.next === SR.cps.length) { SR.done = true; finishSledRace(); return; } }
    const place = 1 + SR.bots.filter((B) => B.d > SR.prog || B.done).length;
    const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
    SR.hud.innerHTML = `<div style="font-size:30px">${['1st', '2nd', '3rd', '4th'][place - 1]}</div>${fmt(SR.t)} · checkpoint ${SR.next + 1}/${SR.cps.length}`;
    // stuck in the trees, or lost: back onto the route
    SR.stuck = V.v < 1.5 ? (SR.stuck || 0) + dt : 0;
    // off the course (more than 30 m from the line), or stuck for a couple of seconds: back onto the line a little
    // way on, clear of trees, pointing down the course and already rolling, with a moment's grace from the trees
    const onLine = routeAt(SR.prog), off = Math.hypot(V.pos.x - onLine.x, V.pos.z - onLine.z);
    SR.offT = off > 30 ? (SR.offT || 0) + dt : 0;
    if (SR.stuck > 2 || SR.offT > 1.5 || (cp && Math.hypot(V.pos.x - cp.x, V.pos.z - cp.z) > 200)) {
      SR.stuck = 0; SR.offT = 0; flash('Back on the course');
      let d = SR.prog + 4, q = routeAt(d); for (let k = 0; k < 20 && treeHit(q.x, q.z, 2.5) >= 0; k++) { d += 3; q = routeAt(d); }
      V.pos.set(q.x, heightAt(q.x, q.z), q.z); V.head = q.h; V.vel.set(Math.sin(q.h) * 6, 0, Math.cos(q.h) * 6); V.air = false; V.vy = 0; V.pitch = V.roll = 0; V.grace = 1.2; SR.prog = d;
    }
  }
  function finishSledRace() {
    const SR = sledRace, place = 1 + SR.bots.filter((B) => B.done && B.done <= SR.t).length;
    const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
    showTrick(`${['🥇 1st', '🥈 2nd', '🥉 3rd', '4th'][place - 1]} · ${fmt(SR.t)}`, "Sled race: Upper Tommy's and Lower Beginner's Luck"); trickT = 5;
    if (window.cranmoreMissions) window.cranmoreMissions.event('sledrace', place);
    setTimeout(endSledRace, 4000);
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
  // a trail's sign stands where you choose it: at its entrance, the point going down from its top where it parts from
  // the trails it shares snow with (at the summit, at a junction), on its own outer edge, away from the trail it leaves
  // (so a sign never stands in the middle of another run, or at the top of a lift it only passes)
  function buildSigns() {
    const post = new THREE.MeshLambertMaterial({ color: '#5a3d2b' }), postG = new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6);
    const all = W.trails.filter((t) => t.p.length > 1);
    const segD = (x, z, p) => { let best = 1e9; for (let q = 1; q < p.length; q++) { const [ax, az] = p[q - 1], [bx, bz] = p[q], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-6, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); const d = Math.hypot(ax + dx * t - x, az + dz * t - z); if (d < best) best = d; } return best; };
    const nearOther = (x, z, name) => { let best = 1e9, who = null; for (const o of all) { if (o.n === name) continue; const d = segD(x, z, o.p) - (HW[o.d] || 15); if (d < best) { best = d; who = o; } } return [best, who]; };
    // each trail once: its highest piece
    const byName = new Map();
    all.forEach((t) => { const p = downhill(t.p), top = gridAt(p[0][0], p[0][1]), o = byName.get(t.n); if (!o || top > o.top) byName.set(t.n, { t, p, top }); });
    const placed = [], splits = [];
    byName.forEach(({ t, p }) => {
      const hw = HW[t.d] || 15;
      // walk down from the top, 3 m at a time, to the first point clear of every other trail (at most 260 m)
      let at = null, dir = null, walked = 0;
      const pts = []; for (let q = 1; q < p.length; q++) { const [ax, az] = p[q - 1], [bx, bz] = p[q], L = Math.hypot(bx - ax, bz - az) || 1e-6; for (let u = 0; u < L; u += 3) pts.push([ax + (bx - ax) * u / L, az + (bz - az) * u / L, (bx - ax) / L, (bz - az) / L, walked + u]); walked += L; }
      for (const q of pts) { if (q[4] > Math.min(260, walked * 0.5)) break; if (nearOther(q[0], q[1], t.n)[0] > hw * 0.6) { at = q; break; } }
      if (!at) at = pts.find((q) => q[4] >= Math.min(15, walked * 0.3)) || pts[0];
      // a little way in from the split, so it's read as you turn in
      at = pts.find((q) => q[4] >= at[4] + 4) || at;
      let [x, z, ux, uz] = at;
      const [, who] = nearOther(x, z, t.n);
      if (who && at[4] > 12) splits.push({ t, x, z, ux, uz, who });
      // the outer edge: the side away from the trail it's leaving (else the left, skier's left)
      let nx = -uz, nz = ux;
      if (who) { const sideD = (k) => segD(x + nx * k * hw, z + nz * k * hw, who.p); if (sideD(1) < sideD(-1)) { nx = -nx; nz = -nz; } }
      let sx = x + nx * (hw - 1.5), sz = z + nz * (hw - 1.5);
      for (let k = 0; k < 6 && placed.some((q) => Math.hypot(q[0] - sx, q[1] - sz) < 7); k++) { sx += ux * 7; sz += uz * 7; }
      placed.push([sx, sz]);
      const y = heightAt(sx, sz);
      const pm = new THREE.Mesh(postG, post); pm.position.set(sx, y + 1.2, sz); scene.add(pm);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: signTexture(t), depthTest: true }));
      sp.scale.set(3.2, 0.8, 1); sp.position.set(sx, y + 2.6, sz); scene.add(sp);
      signs.push({ sp, y, sx, sz, n: t.n });
    });
    junctionSigns(splits, placed, segD, post, postG);
  }
  // ---- junction boards: where trails split off a run, a board on that run a little above the split, facing you as you
  // come down it, with an arrow to each way on (and the run itself, straight on), as the mountain's own signs do
  function junctionSigns(splits, placed, segD, post, postG) {
    const groups = [];
    splits.forEach((q) => { const g = groups.find((G) => G.who.n === q.who.n && Math.hypot(G.x - q.x, G.z - q.z) < 45); if (g) g.list.push(q); else groups.push({ who: q.who, x: q.x, z: q.z, list: [q] }); });
    groups.forEach((G) => {
      const par = downhill(G.who.p);
      // where the run passes the split, and which way it runs there
      let bi = 1, bd = 1e9, bu = 0; for (let i = 1; i < par.length; i++) { const [ax, az] = par[i - 1], [bx, bz] = par[i], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-6, u = Math.max(0, Math.min(1, ((G.x - ax) * dx + (G.z - az) * dz) / L2)), d = Math.hypot(ax + dx * u - G.x, az + dz * u - G.z); if (d < bd) { bd = d; bi = i; bu = u; } }
      const [ax, az] = par[bi - 1], [bx, bz] = par[bi], L = Math.hypot(bx - ax, bz - az) || 1, rx = (bx - ax) / L, rz = (bz - az) / L;
      // 22 m back up the run from the split
      let cx = ax + (bx - ax) * bu, cz = az + (bz - az) * bu, back = 22, i = bi;
      while (back > 0 && i > 0) { const [px, pz] = par[i - 1], d = Math.hypot(cx - px, cz - pz); if (d >= back) { cx += (px - cx) * back / d; cz += (pz - cz) * back / d; back = 0; } else { cx = px; cz = pz; back -= d; i--; } }
      if (back > 15) return;   // the split is at the run's very top: its own entrance signs say it
      // each way on: left, right or straight, as a skier facing down the run sees it
      const rows = G.list.map((q) => { const cr = rx * q.uz - rz * q.ux, dot = rx * q.ux + rz * q.uz, side = Math.hypot(q.x - (ax + (bx - ax) * bu), q.z - (az + (bz - az) * bu)) > 3 ? Math.sign(rx * (q.z - az) - rz * (q.x - ax)) : Math.sign(cr);
        return { t: q.t, arrow: (side || Math.sign(cr) || 1) > 0 ? '→' : '←' }; });
      if (!rows.some((r) => r.t.n === G.who.n)) rows.push({ t: G.who, arrow: '↓' });
      const ord = { '←': 0, '↓': 1, '→': 2 }; rows.sort((a, b) => ord[a.arrow] - ord[b.arrow]);
      // on the run's edge, the side most of the branches go
      const hw = HW[G.who.d] || 15, lean = rows.reduce((k, r) => k + (r.arrow === '→' ? 1 : r.arrow === '←' ? -1 : 0), 0) >= 0 ? 1 : -1;
      // a right-hand side (skier facing +r) is (-rz, rx)
      let sx = cx - rz * lean * (hw - 2), sz = cz + rx * lean * (hw - 2);
      if (placed.some((q) => Math.hypot(q[0] - sx, q[1] - sz) < 6)) { sx -= rx * 8; sz -= rz * 8; }
      placed.push([sx, sz]);
      const y = heightAt(sx, sz), h = rows.length;
      const pm = new THREE.Mesh(postG, post); pm.scale.y = 1 + h * 0.18; pm.position.set(sx, y + 1.2 * pm.scale.y, sz); scene.add(pm);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: junctionTexture(rows), depthTest: true }));
      sp.scale.set(3.2, 0.62 * h + 0.12, 1); sp.position.set(sx, y + 2.4 * pm.scale.y + (0.62 * h) / 2 - 0.2, sz); scene.add(sp);
      jsigns.push({ sp, rows, y, sx, sz, n: G.who.n });
    });
  }
  const jsigns = [];
  function junctionTexture(rows) {
    const RH = 100, c = document.createElement('canvas'); c.width = 512; c.height = rows.length * RH + 20; const g = c.getContext('2d');
    g.fillStyle = '#5a3d2b'; g.beginPath(); g.roundRect(0, 0, 512, c.height, 16); g.fill();
    rows.forEach((r, i) => {
      const y0 = 10 + i * RH, st = status('trails', r.t.n), open = st !== 'closed';
      g.fillStyle = open ? '#f7f3ea' : '#e6ded2'; g.beginPath(); g.roundRect(10, y0 + 4, 492, RH - 8, 10); g.fill();
      const sx = 56, sy = y0 + RH / 2;
      if (r.t.d === 'freestyle') { g.fillStyle = '#f08a24'; g.beginPath(); g.roundRect(sx - 24, sy - 15, 48, 30, 8); g.fill(); }
      else if (r.t.d === 'advanced' || r.t.d === 'expert') { g.fillStyle = '#111'; g.beginPath(); g.moveTo(sx, sy - 27); g.lineTo(sx + 27, sy); g.lineTo(sx, sy + 27); g.lineTo(sx - 27, sy); g.fill(); }
      else if (r.t.d === 'intermediate') { g.fillStyle = '#1f5fc2'; g.fillRect(sx - 22, sy - 22, 44, 44); }
      else { g.fillStyle = '#2b9a3e'; g.beginPath(); g.arc(sx, sy, 24, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = open ? '#1f2933' : '#7b8794'; g.textBaseline = 'middle';
      let fs = 40; g.font = `700 ${fs}px Inter, system-ui, sans-serif`; while (g.measureText(r.t.n).width > 300 && fs > 22) { fs -= 2; g.font = `700 ${fs}px Inter, system-ui, sans-serif`; }
      g.fillText(r.t.n, 96, st === 'closed' ? sy - 12 : sy);
      if (st === 'closed') { g.font = '700 22px Inter, system-ui, sans-serif'; g.fillStyle = '#b5413b'; g.fillText('CLOSED', 96, sy + 24); }
      g.fillStyle = '#1f2933'; g.font = '800 58px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(r.arrow, 462, sy + 2); g.textAlign = 'left';
    });
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; return tx;
  }
  // after the report arrives, the signs say open or closed
  const refreshSigns = () => { signs.forEach((s) => { const t = W.trails.find((x) => x.n === s.n); s.sp.material.map = signTexture(t); s.sp.material.needsUpdate = true; }); jsigns.forEach((s) => { s.sp.material.map = junctionTexture(s.rows); s.sp.material.needsUpdate = true; }); };

  // ---- lodges and huts from OpenStreetMap's footprints
  function buildBuildings() {
    // the base village as the new lodges are built: a slate-blue board-and-batten ground floor, cedar-shingle
    // storeys above with orange-trimmed windows and black-railed balconies, shingled gable bays on a stone base
    // breaking up the long walls, and snowy roofs: a gable on the simple boxes, a hipped roof all round the rest
    const mkTex = (draw, w = 256, h = 192) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
    const glass = (c, x, y, w, h, trim) => {
      c.fillStyle = trim; c.fillRect(x - 6, y - 6, w + 12, h + 12);
      const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#a9c6da'); g.addColorStop(0.5, '#56718a'); g.addColorStop(1, '#2c3c4c'); c.fillStyle = g; c.fillRect(x, y, w, h);
      c.fillStyle = trim; c.fillRect(x + w / 2 - 2, y, 4, h); c.fillRect(x, y + h * 0.42, w, 4);
    };
    const boards = (c, w, h, col) => { c.fillStyle = col; c.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 16) { c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(x, 0, 3, h); c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(x + 3, 0, 4, h); } };
    const shingles = (c, w, h, col) => { c.fillStyle = col; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 9) for (let x = (y / 9) % 2 ? 0 : 7; x < w; x += 14) { c.fillStyle = `rgba(${Math.random() < 0.5 ? '60,35,15' : '255,230,190'},${0.05 + 0.1 * Math.random()})`; c.fillRect(x, y, 13, 8); c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(x, y + 8, 14, 1); } };
    const TRIM = '#c2652c';
    const groundT = mkTex((c, w, h) => { boards(c, w, h, '#4a5a6d'); glass(c, 40, 50, 66, 80, TRIM); glass(c, 150, 50, 66, 80, TRIM); c.fillStyle = TRIM; c.fillRect(0, 0, w, 8); });
    const upperT = mkTex((c, w, h) => { shingles(c, w, h, '#a58c6c'); glass(c, 44, 44, 60, 96, TRIM); glass(c, 152, 44, 60, 96, TRIM); c.fillStyle = TRIM; c.fillRect(0, h - 5, w, 5); });
    const bayT = mkTex((c, w, h) => { shingles(c, w, h, '#9d7650'); glass(c, 60, 46, 52, 92, TRIM); glass(c, 144, 46, 52, 92, TRIM); });
    // the slopeside residences: sage-grey lap siding, big orange-framed windows; a cedar-shingle and stone ground floor
    const lap = (c, w, h, col) => { c.fillStyle = col; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 7) { c.fillStyle = 'rgba(0,0,0,.16)'; c.fillRect(0, y + 5, w, 2); c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(0, y, w, 2); } };
    const big = (c, x, y, w, h) => { glass(c, x, y, w, h, '#b65a2a'); c.fillStyle = '#b65a2a'; c.fillRect(x + w / 4 - 1, y, 3, h); c.fillRect(x + 3 * w / 4 - 1, y, 3, h); };
    const resUpT = mkTex((c, w, h) => { lap(c, w, h, '#7d8a88'); big(c, 30, 40, 92, 100); big(c, 150, 40, 80, 100); c.fillStyle = '#b65a2a'; c.fillRect(0, h - 6, w, 6); });
    const resLowT = mkTex((c, w, h) => { shingles(c, w, h, '#8f7a62'); big(c, 30, 50, 92, 90); big(c, 150, 50, 80, 90); c.fillStyle = '#b65a2a'; c.fillRect(0, 0, w, 7); });
    const greenT = mkTex((c, w, h) => { boards(c, w, h, '#2f4a3d'); glass(c, 70, 60, 116, 90, '#1f2a24'); });
    const stoneT = mkTex((c, w, h) => { c.fillStyle = '#7d766d'; c.fillRect(0, 0, w, h); for (let i = 0; i < 160; i++) { const v = 90 + Math.random() * 70 | 0; c.fillStyle = `rgb(${v},${v - 6},${v - 14})`; c.beginPath(); c.ellipse(Math.random() * w, Math.random() * h, 8 + Math.random() * 14, 6 + Math.random() * 8, 0, 0, 7); c.fill(); } }, 128, 128);
    const M = (map) => new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
    const resUpM = M(resUpT), resLowM = M(resLowT), timberM = new THREE.MeshLambertMaterial({ color: '#a8672f' }), brownM = new THREE.MeshLambertMaterial({ color: '#8a5a34' });
    const groundM = M(groundT), upperM = M(upperT), bayM = M(bayT), greenM = M(greenT), stoneM = M(stoneT);
    const snowM = new THREE.MeshLambertMaterial({ color: '#f4f7fb', side: THREE.DoubleSide }), fasciaM = new THREE.MeshLambertMaterial({ color: '#4a2c1a', side: THREE.DoubleSide });
    const railM = new THREE.MeshLambertMaterial({ color: '#2a2420' }), deckM = new THREE.MeshLambertMaterial({ color: '#6b4a30' });
    const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
    const mesh = (pos, uv, mat) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return add(g, mat); };
    // a band of wall round a closed outline from y0 to y1, texture repeating every 4.2 m and every storey
    const band = (p, y0, y1, mat, vr) => {
      const pos = [], uv = []; let u = 0;
      for (let i = 0; i < p.length; i++) {
        const [x1, z1] = p[i], [x2, z2] = p[(i + 1) % p.length], u2 = u + Math.hypot(x2 - x1, z2 - z1) / 5.6;
        pos.push(x1, y0, z1, x2, y0, z2, x2, y1, z2, x1, y0, z1, x2, y1, z2, x1, y1, z1); uv.push(u, 0, u2, 0, u2, vr, u, 0, u2, vr, u, vr); u = Math.round(u2);
      }
      mesh(pos, uv, mat);
    };
    // inset a closed outline by d (mitred), for the hipped roof
    const inset = (p, d, sgn = inSign(p)) => p.map((v, i) => {
      const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length];
      const n1 = norm([-(v[1] - a[1]), v[0] - a[0]]), n2 = norm([-(b[1] - v[1]), b[0] - v[0]]);
      const m = norm([n1[0] + n2[0], n1[1] + n2[1]]), k = d / Math.max(0.35, m[0] * n1[0] + m[1] * n1[1]);
      return [v[0] + m[0] * k * sgn, v[1] + m[1] * k * sgn];
    });
    const inSign = (p) => { const [a, b] = [p[0], p[1]], n = norm([-(b[1] - a[1]), b[0] - a[0]]); return inside(p, (a[0] + b[0]) / 2 + n[0] * 0.5, (a[1] + b[1]) / 2 + n[1] * 0.5) ? 1 : -1; };
    const inside = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, zi] = p[i], [xj, zj] = p[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
    const norm = ([x, z]) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
    const balc = [], rails = [], lamps = [];
    const STYLE = { 'Fairbank Lodge': 5, 'Fairfield Inn & Suites': 4, 'Artist Falls Lodge': 4, 'Eating House': 2, 'Rentals': 2, 'Tickets': 1 };
    W.buildings.forEach((b) => {
      let p = b.p.slice(); if (p.length > 2 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]) p.pop();
      // wind anticlockwise seen from above (x east, z south), so edge normals (-dz, dx) point in
      let area = 0; for (let i = 0; i < p.length; i++) { const [x1, z1] = p[i], [x2, z2] = p[(i + 1) % p.length]; area += x1 * z2 - x2 * z1; }
      if (area > 0) p.reverse(); area = Math.abs(area) / 2;
      if (area < 30) return;
      const gys = p.map(([x, z]) => heightAt(x, z)), y0 = Math.min(...gys) - 1.5, base = Math.max(...gys) + 0.2;
      const storeys = STYLE[b.n] || (area > 1500 ? 4 : area > 900 ? 3 : area > 250 ? 2 : 1), SH = 3.2, top = base + storeys * SH;
      const tickets = b.n === 'Tickets', res = !b.n && storeys >= 2;
      // stone plinth where it meets the slope, then the storeys
      band(p, y0, base + 0.6, stoneM, 1);
      if (tickets) band(p, base + 0.6, top, greenM, 1);
      else if (res) { band(p, base + 0.6, base + SH, resLowM, 1); band(p, base + SH, top, resUpM, storeys - 1); }
      else { band(p, base + 0.6, base + SH, groundM, 1); if (storeys > 1) band(p, base + SH, top, upperM, storeys - 1); }
      // the rectangle the footprint sits in (principal axes)
      let cx = 0, cz = 0; p.forEach(([x, z]) => { cx += x; cz += z; }); cx /= p.length; cz /= p.length;
      let sxx = 0, szz = 0, sxz = 0; p.forEach(([x, z]) => { sxx += (x - cx) ** 2; szz += (z - cz) ** 2; sxz += (x - cx) * (z - cz); });
      const th = 0.5 * Math.atan2(2 * sxz, sxx - szz), ax = [Math.cos(th), Math.sin(th)], bz = [-Math.sin(th), Math.cos(th)];
      let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
      p.forEach(([x, z]) => { const s1 = (x - cx) * ax[0] + (z - cz) * ax[1], s2 = (x - cx) * bz[0] + (z - cz) * bz[1]; a0 = Math.min(a0, s1); a1 = Math.max(a1, s1); b0 = Math.min(b0, s2); b1 = Math.max(b1, s2); });
      const Lr = a1 - a0, Wr = b1 - b0, P2 = (s1, s2, y) => [cx + ax[0] * s1 + bz[0] * s2, y, cz + ax[1] * s1 + bz[1] * s2];
      const PITCH = tickets ? 0.75 : 0.68;
      if (area / (Lr * Wr) > 0.82) {
        const e = 0.9, A0 = a0 - e, A1 = a1 + e, B0 = b0 - e, B1 = b1 + e, mid = (b0 + b1) / 2, rise = Math.tan(PITCH) * (Wr / 2 + e);
        const q = [P2(A0, B0, top - 0.5), P2(A1, B0, top - 0.5), P2(A1, mid, top + rise - 0.5), P2(A0, mid, top + rise - 0.5), P2(A0, B1, top - 0.5), P2(A1, B1, top - 0.5)];
        const T = (...ix) => ix.flatMap((i) => q[i]);
        const rp = [...T(0, 2, 1), ...T(0, 3, 2), ...T(5, 2, 3), ...T(5, 3, 4)];
        mesh(rp, null, snowM).position.y = 0.05; mesh(rp, null, fasciaM).position.y = -0.3;
        const gpos = [], guv = [];
        [a0, a1].forEach((s1) => { [P2(s1, b0, top), P2(s1, b1, top), P2(s1, mid, top + rise - 0.6)].forEach((v) => gpos.push(...v)); guv.push(0, 0, Wr / 4.2, 0, Wr / 8.4, 1); });
        mesh(gpos, guv, tickets ? greenM : storeys > 1 ? upperM : groundM);
      } else {
        // hipped all round: roof planes from the eaves up to an inset ridge line, a snowy cap on top
        const d = Math.min(9, Wr * 0.4), e = 0.9, out = inset(p, -e), inn = inset(p, d), yE = top - 0.5, yR = top + Math.tan(PITCH) * (d + e) - 0.5;
        const rp = [];
        for (let i = 0; i < p.length; i++) { const j = (i + 1) % p.length, A = out[i], B = out[j], C = inn[j], D = inn[i]; rp.push(A[0], yE, A[1], B[0], yE, B[1], C[0], yR, C[1], A[0], yE, A[1], C[0], yR, C[1], D[0], yR, D[1]); }
        mesh(rp, null, snowM).position.y = 0.05; mesh(rp, null, fasciaM).position.y = -0.3;
        const cap = new THREE.ShapeGeometry(new THREE.Shape(inn.map(([x, z]) => new THREE.Vector2(x, -z)))); cap.rotateX(-Math.PI / 2); cap.translate(0, yR + 0.05, 0); add(cap, snowM);
      }
      // along each long wall: shingled gable bays on the big lodges, balconies on the upper floors
      for (let i = 0; i < p.length; i++) {
        const [x1, z1] = p[i], [x2, z2] = p[(i + 1) % p.length], L = Math.hypot(x2 - x1, z2 - z1); if (L < 9 || tickets) continue;
        const ux = (x2 - x1) / L, uz = (z2 - z1) / L; let ox = uz, oz = -ux;   // outward normal: flip it if it points in
        if (inside(p, (x1 + x2) / 2 + ox, (z1 + z2) / 2 + oz)) { ox = -ox; oz = -oz; }
        const bays = storeys >= 3 && L > 24 ? Math.max(1, Math.round(L / (storeys >= 4 ? 19 : 28))) : 0, bayAt = [];
        for (let k = 0; k < bays; k++) {
          const s = L * (k + 0.5) / bays, bw = 9, bd = 1.4, bx = x1 + ux * s, bzc = z1 + uz * s; bayAt.push(s);
          const c0 = [bx - ux * bw / 2, bzc - uz * bw / 2], c1 = [bx + ux * bw / 2, bzc + uz * bw / 2], c2 = [c1[0] + ox * bd, c1[1] + oz * bd], c3 = [c0[0] + ox * bd, c0[1] + oz * bd];
          band([c0, c1, c2, c3].reverse(), y0, base + SH, stoneM, 1); band([c0, c1, c2, c3].reverse(), base + SH, top, res ? resUpM : bayM, storeys - 1);
          // its own gable, ridge running out from the wall
          const rise = Math.tan(0.7) * (bw / 2 + 0.6), E = 0.6, yE = top - 0.3, back = -4;
          const l0 = [c3[0] - ux * E + ox * E, c3[1] - uz * E + oz * E], r0 = [c2[0] + ux * E + ox * E, c2[1] + uz * E + oz * E], m0 = [(l0[0] + r0[0]) / 2, (l0[1] + r0[1]) / 2];
          const l1 = [l0[0] + ox * (back - bd - E), l0[1] + oz * (back - bd - E)], r1 = [r0[0] + ox * (back - bd - E), r0[1] + oz * (back - bd - E)], m1 = [(l1[0] + r1[0]) / 2, (l1[1] + r1[1]) / 2];
          const V = (q, y) => [q[0], y, q[1]];
          const rp = [...V(l0, yE), ...V(m0, yE + rise), ...V(m1, yE + rise), ...V(l0, yE), ...V(m1, yE + rise), ...V(l1, yE), ...V(r0, yE), ...V(r1, yE), ...V(m1, yE + rise), ...V(r0, yE), ...V(m1, yE + rise), ...V(m0, yE + rise)];
          mesh(rp, null, snowM).position.y = 0.05; mesh(rp, null, fasciaM).position.y = -0.3;
          const f0 = [c3[0], c3[1]], f1 = [c2[0], c2[1]], fm = [(f0[0] + f1[0]) / 2, (f0[1] + f1[1]) / 2];
          mesh([...V(f0, top), ...V(f1, top), ...V(fm, top + rise - 0.6)], [0, 0, bw / 4.2, 0, bw / 8.4, 1], res ? resUpM : bayM);
          // the residences' timber entry porch under the bay: four posts, a beam and a little shingled gable
          if (res && k === 0) {
            const pd = 3.2, pw = 4.4, py = heightAt(bx + ox * (bd + pd / 2), bzc + oz * (bd + pd / 2)), yaw = Math.atan2(ux, uz);
            const grp = new THREE.Group(); grp.position.set(bx + ox * bd, Math.max(py, base), bzc + oz * bd); grp.rotation.y = Math.atan2(-oz, ox);   // local x points out from the wall
            const pst = new THREE.BoxGeometry(0.32, 3, 0.32);
            [[pd, -pw / 2], [pd, pw / 2]].forEach(([a, c2]) => { const m = new THREE.Mesh(pst, timberM); m.position.set(a, 1.5, c2); grp.add(m); });
            const beam = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.45, pw + 0.6), timberM); beam.position.set(pd, 3.1, 0); grp.add(beam);
            const half = new THREE.BoxGeometry(pd + 0.8, 0.15, pw / 2 + 0.9);
            [-1, 1].forEach((s) => { const r = new THREE.Mesh(half, brownM); r.position.set(pd / 2, 3.75, s * (pw / 4 + 0.2)); r.rotation.x = s * 0.55; grp.add(r); const sn = new THREE.Mesh(half, snowM); sn.position.set(pd / 2, 3.86, s * (pw / 4 + 0.15)); sn.rotation.x = s * 0.55; sn.scale.set(1, 0.6, 0.98); grp.add(sn); });
            grp.traverse((o) => { o.castShadow = o.receiveShadow = true; }); scene.add(grp);
          }
        }
        if (storeys < 2) continue;
        for (let s = 4; s < L - 3; s += 8.4) {
          if (bayAt.some((t) => Math.abs(t - s) < 7)) continue;
          for (let f = 1; f < storeys; f++) {
            const y = base + f * SH + 0.05, px = x1 + ux * s + ox * 0.75, pz = z1 + uz * s + oz * 0.75, yaw = Math.atan2(ux, uz);
            balc.push([px, y, pz, yaw]); rails.push([px + ox * 0.7, y + 0.55, pz + oz * 0.7, yaw]);
          }
        }
      }
      // Fairbank's slopeside patio: a timber deck along the uphill wall with a rail, tables and green umbrellas
      if (b.n === 'Fairbank Lodge') {
        let best = -1, bi = 0;
        for (let i = 0; i < p.length; i++) { const [x1, z1] = p[i], [x2, z2] = p[(i + 1) % p.length], L = Math.hypot(x2 - x1, z2 - z1), score = L * Math.max(0, (x1 + x2) / 2 - cx); if (score > best) { best = score; bi = i; } }
        const [x1, z1] = p[bi], [x2, z2] = p[(bi + 1) % p.length], L = Math.hypot(x2 - x1, z2 - z1), ux = (x2 - x1) / L, uz = (z2 - z1) / L;
        let ox = uz, oz = -ux; if (inside(p, (x1 + x2) / 2 + ox, (z1 + z2) / 2 + oz)) { ox = -ox; oz = -oz; }
        const dep = 14, len = Math.min(L - 4, 50), mx = (x1 + x2) / 2 + ox * dep / 2, mz = (z1 + z2) / 2 + oz * dep / 2, yaw = Math.atan2(ux, uz);
        const dk = new THREE.Mesh(new THREE.BoxGeometry(dep, 0.5, len), deckM); dk.position.set(mx, base + 0.35, mz); dk.rotation.y = Math.atan2(-oz, ox); dk.receiveShadow = true; scene.add(dk);
        const under = new THREE.Mesh(new THREE.BoxGeometry(dep, 6, len), stoneM); under.position.set(mx, base - 2.8, mz); under.rotation.y = Math.atan2(-oz, ox); scene.add(under);
        const rl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1, len), railM); rl.position.set(mx + ox * dep / 2, base + 1.1, mz + oz * dep / 2); rl.rotation.y = yaw; scene.add(rl);
        const umb = new THREE.MeshLambertMaterial({ color: '#2f7a4a' }), tbl = new THREE.MeshLambertMaterial({ color: '#3a3430' });
        for (let s = -len / 2 + 4; s < len / 2 - 2; s += 7) for (const d of [4, 10]) {
          const x = mx + ux * s + ox * (d - dep / 2), z = mz + uz * s + oz * (d - dep / 2);
          const t = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.08, 10), tbl); t.position.set(x, base + 1.35, z); scene.add(t);
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 5), tbl); pole.position.set(x, base + 1.9, z); scene.add(pole);
          const u = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.6, 8), umb); u.position.set(x, base + 3.2, z); u.castShadow = true; scene.add(u);
        }
      }
      // lamp posts round the lots and paths, as in the evening photos
      const per = inset(p, -9);
      for (let i = 0; i < per.length; i++) {
        const [x1, z1] = per[i], [x2, z2] = per[(i + 1) % per.length], L = Math.hypot(x2 - x1, z2 - z1);
        for (let s = 6; s < L; s += 22) { const x = x1 + (x2 - x1) * s / L, z = z1 + (z2 - z1) * s / L; lamps.push([x, heightAt(x, z), z]); }
      }
    });
    // balconies and rails as instances: a timber deck and a black railing front on each
    const inst = (geo, mat, list) => {
      const im = new THREE.InstancedMesh(geo, mat, list.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
      list.forEach(([x, y, z, yaw], i) => { q.setFromAxisAngle(up, yaw || 0); m4.compose(new THREE.Vector3(x, y, z), q, one); im.setMatrixAt(i, m4); });
      im.castShadow = true; im.receiveShadow = true; scene.add(im); return im;
    };
    if (balc.length) { inst(new THREE.BoxGeometry(0.18, 1.0, 3.4).translate(0, 0, 0), railM, rails); inst(new THREE.BoxGeometry(1.5, 0.2, 3.6), deckM, balc); }
    if (lamps.length) {
      const pole = new THREE.CylinderGeometry(0.07, 0.1, 5, 6).translate(0, 2.5, 0);
      inst(pole, railM, lamps);
      const head = new THREE.MeshBasicMaterial({ color: '#ffe2a8' });
      inst(new THREE.SphereGeometry(0.28, 8, 6).translate(0, 5.1, 0), head, lamps);
    }
  }


  // ---- input: the controller (standard mapping, as Xbox pads report), the keyboard, touch
  const keys = new Set();
  addEventListener('keydown', (e) => { keys.add(e.code); if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); });
  addEventListener('keyup', (e) => keys.delete(e.code));
  // touch, as phone games do it: a floating thumbstick wherever the left thumb lands (steer; push up to skate or
  // tuck, pull down to brake; in the air it spins and flips), big buttons under the right thumb (Jump with a ring
  // that fills as you load it, Grab, and Ride/Drive when there's something to ride), and dragging on the right of
  // the screen circles the camera
  const touch = { steer: 0, tuck: 0, brake: 0, jump: false, lift: false, map: false, grab: false };
  const stickEl = document.createElement('div'); stickEl.className = 'stick'; stickEl.innerHTML = '<div class="knob"></div><i class="ar u"></i><i class="ar d"></i><i class="ar l"></i><i class="ar r"></i>'; document.body.appendChild(stickEl);
  const stickHome = () => { stickEl.style.left = ''; stickEl.style.top = ''; stickEl.classList.remove('live'); stickEl.firstChild.style.transform = 'translate(-50%,-50%)'; };
  let stickId = null, sx0 = 0, sy0 = 0, camId = null, cx0 = 0, cy0 = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || !started || overview > 0.01) return;
    if (e.clientX < innerWidth * 0.5 && stickId === null) { stickId = e.pointerId; sx0 = e.clientX; sy0 = e.clientY; stickEl.classList.add('live'); stickEl.style.left = sx0 + 'px'; stickEl.style.top = sy0 + 'px'; stickEl.firstChild.style.transform = 'translate(-50%,-50%)'; }
    else if (camId === null) { camId = e.pointerId; cx0 = e.clientX; cy0 = e.clientY; }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickId) {
      let dx = e.clientX - sx0, dy = e.clientY - sy0; const r = Math.hypot(dx, dy), R = 56; if (r > R) { dx *= R / r; dy *= R / r; }
      touch.steer = Math.abs(dx) < 6 ? 0 : dx / R; touch.tuck = Math.max(0, -dy / R - 0.25) / 0.75; touch.brake = Math.max(0, dy / R - 0.25) / 0.75;
      stickEl.firstChild.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    } else if (e.pointerId === camId) { camOrbit += (e.clientX - cx0) * 0.009; camTilt = Math.max(-0.5, Math.min(1.2, camTilt + (e.clientY - cy0) * 0.006)); cx0 = e.clientX; cy0 = e.clientY; }
  });
  const upTouch = (e) => { if (e.pointerId === stickId) { stickId = null; touch.steer = touch.tuck = touch.brake = 0; stickHome(); } if (e.pointerId === camId) camId = null; };
  ['pointerup', 'pointercancel'].forEach((ev) => canvas.addEventListener(ev, upTouch));
  const hold = (id, k) => { const b = $(id); if (!b) return; b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); touch[k] = true; if (navigator.vibrate) navigator.vibrate(8); }); ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => b.addEventListener(ev, () => (touch[k] = false))); b.addEventListener('contextmenu', (e) => e.preventDefault()); };
  hold('t-jump', 'jump'); hold('t-lift', 'lift'); hold('t-map', 'map'); hold('t-grab', 'grab');
  let padPrev = [], usingPad = false;
  // ---- controller settings (as EBITDA Hero has them): stick dead zone, camera speed; saved with the game
  const padCfg = Object.assign({ dead: 1, cam: 1 }, (() => { try { return JSON.parse(localStorage.getItem('cranmore3d.pad') || '{}'); } catch (e) { return {}; } })());
  const DEADZ = [0.1, 0.18, 0.28], CAMSP = [0.65, 1, 1.45], DZN = ['Small', 'Medium', 'Large'], CSN = ['Slow', 'Normal', 'Fast'];
  const savePad = () => localStorage.setItem('cranmore3d.pad', JSON.stringify(padCfg));
  try { if ('gamepadInputEmulation' in navigator) navigator.gamepadInputEmulation = 'gamepad'; } catch (e) { /* old Xbox Edge only */ }
  // every connected pad counts (a second controller, or one that reconnected under a new index): buttons from any of
  // them, each stick from whichever is pushed furthest, and rumble goes to all of them
  function mergePads(list) {
    if (list.length === 1) return list[0];
    const buttons = [], axes = [0, 0, 0, 0];
    list.forEach((g) => { g.buttons.forEach((b, i) => { const o = buttons[i] || (buttons[i] = { pressed: false, value: 0 }); o.pressed = o.pressed || b.pressed; o.value = Math.max(o.value, b.value); }); for (let i = 0; i < 4; i++) if (Math.abs(g.axes[i] || 0) > Math.abs(axes[i])) axes[i] = g.axes[i] || 0; });
    return { buttons, axes, id: list[0].id, vibrationActuator: { playEffect: (t, o) => { list.forEach((g) => { try { g.vibrationActuator && g.vibrationActuator.playEffect(t, o).catch(() => {}); } catch (e) { /* none */ } }); return Promise.resolve(); } } };
  }
  // menu moves from the D-pad or the left stick, repeating while held (a pause, then quicker)
  const navRep = { dir: null, next: 0 };
  function navDir(g, now) {
    const b = (i) => g && g.buttons[i] && g.buttons[i].pressed, ax = g ? g.axes[0] || 0 : 0, ay = g ? g.axes[1] || 0 : 0;
    const k = (...c) => c.some((x) => keys.has(x));
    const dir = b(12) || ay < -0.55 ? 'up' : b(13) || ay > 0.55 ? 'down' : b(14) || ax < -0.55 ? 'left' : b(15) || ax > 0.55 ? 'right' : null;
    let out = null; if (dir && (dir !== navRep.dir || now >= navRep.next)) { out = dir; navRep.next = now + (dir === navRep.dir ? 130 : 380); }
    navRep.dir = dir; return out;
  }
  addEventListener('gamepadconnected', () => { usingPad = true; toast('🎮 Controller ready! Ⓐ to play · ☰ Menu to pause'); });
  function toast(t) { let el = document.getElementById('padtoast'); if (!el) { el = document.createElement('div'); el.id = 'padtoast'; el.className = 'padtoast'; document.body.appendChild(el); } el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 3200); }
  function readInput() {
    const k = (...c) => c.some((x) => keys.has(x));
    const inp = {
      steer: (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0) + touch.steer,
      tuck: Math.max(k('KeyW', 'ArrowUp') ? 1 : 0, Math.min(1, touch.tuck)), brake: Math.max(k('KeyS', 'ArrowDown') ? 1 : 0, Math.min(1, touch.brake)),
      jump: k('Space') || touch.jump, grab: k('ShiftLeft', 'ShiftRight') || touch.grab ? 'mute' : k('KeyG') ? 'tail' : '', flipAx: 0, spinAx: 0, lift: k('KeyE') || touch.lift, swap: k('Tab'), reset: false, flip: k('KeyQ'), map: k('KeyM') || touch.map, cam: k('KeyC'),
    };
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter((g) => g && g.connected) : [];
    const g = pads.length ? mergePads(pads) : null;
    if (g) {
      const btn = (i) => g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > 0.5);
      // a radial dead zone, rescaled so the stick still reaches full lock
      const DZ = DEADZ[padCfg.dead] ?? 0.18, lm = Math.hypot(g.axes[0] || 0, g.axes[1] || 0), ax = lm < DZ ? 0 : (g.axes[0] / lm) * Math.min(1, (lm - DZ) / (1 - DZ));
      if (ax || g.buttons.some((b) => b.pressed)) usingPad = true;
      inp.steer += ax;
      // triggers: a dead zone, since some pads rest a little pressed (that read as a constant half tuck)
      const trig = (i) => { const v = g.buttons[i] ? g.buttons[i].value : 0; return v < 0.15 ? 0 : (v - 0.15) / 0.85; };
      inp.tuck = Math.max(inp.tuck, trig(7));
      inp.brake = Math.max(inp.brake, trig(6));
      inp.jump = inp.jump || btn(0); inp.lift = inp.lift || btn(3); inp.swap = inp.swap || btn(2); inp.dLeft = btn(14) && !padPrev[14]; inp.dRight = btn(15) && !padPrev[15]; inp.bNew = btn(1) && !padPrev[1]; inp.flip = inp.flip || btn(1); inp.map = inp.map || btn(8); inp.cam = inp.cam || btn(11); inp.dUp = btn(12) && !padPrev[12]; inp.dDown = btn(13) && !padPrev[13];
      // a radial dead zone and a squared response: small pushes turn the camera gently, a full push swings it fast
      const RD = Math.max(0.1, (DEADZ[padCfg.dead] ?? 0.18) - 0.02), CS = CAMSP[padCfg.cam] ?? 1, rm = Math.hypot(g.axes[2], g.axes[3]), rk = rm > RD ? Math.pow((rm - RD) / (1 - RD), 2) / rm : 0, rx = g.axes[2] * rk * CS, ry = g.axes[3] * rk * CS;
      // right stick circles the camera round you (click it to swing back behind); in the air the left stick spins
      // (left/right) and flips (up/down)
      camIn.x = rx; camIn.y = ry; if (btn(10)) camIn.reset = true;
      const ly = Math.abs(g.axes[1]) > 0.5 ? g.axes[1] : 0;
      inp.spinAx = 0; inp.flipAx = -ly; if (!inp.grab) inp.grab = btn(5) ? 'mute' : btn(4) ? 'tail' : '';
      inp.pad = g; inp.start = btn(9) && !padPrev[9]; inp.aNew = btn(0) && !padPrev[0];
      padPrev = g.buttons.map((b) => b.pressed);
    }
    inp.nav = navDir(g, performance.now()); inp.raw = g;
    inp.steer = Math.max(-1, Math.min(1, inp.steer));
    return inp;
  }
  let rumbleOn = localStorage.getItem('cranmore3d.rumble') !== 'off';
  const rumble = (pad, ms, mag) => { if (!rumbleOn) return; if (!pad && navigator.vibrate && mag > 0.5) { navigator.vibrate(Math.min(300, ms)); return; } try { pad && pad.vibrationActuator && pad.vibrationActuator.playEffect('dual-rumble', { duration: ms * 1.2, strongMagnitude: Math.min(1, mag * 1.6), weakMagnitude: Math.min(1, mag * 1.3) }); } catch (e) { /* no rumble */ } };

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
  // the snowboarder picked from Sketchfab (CC BY): Snowboarder Onirix by onirix
  let PRO = {}; let look = localStorage.getItem('cranmore3d.look') || 'bjorn';
  // riders from Snow Run (CC BY, people/LICENSE.txt), posed by cc-rider.js; each in their own suit colours
  const KIT = {
    bjorn: { jacket: '#2f8f4e', accent: '#f4a52a', pants: '#3b3f46', boots: '#222222', gloves: '#222222' },
    kira: { jacket: '#7a4fd1', accent: '#73e0d2', pants: '#ece9f5', boots: '#2b2b2b', gloves: '#73e0d2' },
  };
  const CC = {};
  const ccReady = new Promise((res) => {
    if (!THREE.GLTFLoader || !THREE.SkeletonUtils || !window.CCRider) return res(null);
    const L = new THREE.GLTFLoader();
    Promise.all(Object.keys(KIT).map((n) => new Promise((r) => L.load('people/' + n + '.glb', (gl) => { CC[n] = gl; r(); }, null, (e) => { console.warn(n, e); r(); })))).then(() => res(CC));
  });
  const proReady = new Promise((res) => {
    if (!THREE.GLTFLoader || !THREE.SkeletonUtils) return res(null);
    const L = new THREE.GLTFLoader(), get = (f) => new Promise((r) => L.load('people/' + f, r, null, (e) => { console.warn(f, e); r(null); }));
    get('onirix.glb').then((b) => { PRO = { ski: null, board: b }; res(PRO); });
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
  // a penguin on skis (an original cartoon one, in a red beanie and scarf): the look of the little ones on
  // Cranmore's penguin-named trails
  function makePenguin() {
    // proportions of a real penguin (an Adélie-like build: a pear-shaped body, short legs and big webbed feet),
    // dressed for the hill in a red beanie and scarf; the feet stand on the skis, always in view
    const holder = new THREE.Group(), inner = new THREE.Group(); inner.position.y = 0.2; holder.add(inner);
    const M = (c) => new THREE.MeshLambertMaterial({ color: c }), blk = M('#15181f'), wht = M('#f4f6f8'), org = M('#f08a24'), pnk = M('#e9a06a'), red = M('#d62839'), gry = M('#2a2f38');
    const ball = new THREE.SphereGeometry(1, 22, 16);
    const ell = (rx, ry, rz, m, x, y, z) => { const s = new THREE.Mesh(ball, m); s.scale.set(rx, ry, rz); s.position.set(x, y, z); s.castShadow = true; return s; };
    const torso = new THREE.Group(); torso.position.y = 0.0; inner.add(torso);
    torso.add(ell(0.3, 0.3, 0.27, blk, 0, 0.26, -0.01), ell(0.25, 0.36, 0.23, blk, 0, 0.5, -0.02));   // the pear: round low, narrower up top
    torso.add(ell(0.25, 0.27, 0.17, wht, 0, 0.27, 0.12), ell(0.19, 0.3, 0.14, wht, 0, 0.5, 0.11));     // the white front
    const tail = ell(0.1, 0.03, 0.12, blk, 0, 0.06, -0.24); tail.rotation.x = -0.5; torso.add(tail);
    const head = new THREE.Group(); head.position.set(0, 0.86, 0.02); torso.add(head);
    head.add(ell(0.17, 0.17, 0.18, blk, 0, 0, 0));
    [1, -1].forEach((s) => { head.add(ell(0.045, 0.045, 0.02, wht, s * 0.08, 0.03, 0.145)); head.add(ell(0.02, 0.024, 0.012, blk, s * 0.08, 0.03, 0.163)); });
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 10), blk); beak.rotation.x = Math.PI / 2; beak.position.set(0, -0.03, 0.24); beak.scale.set(1, 1, 0.75); head.add(beak);
    const bt = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.06, 8), org); bt.rotation.x = Math.PI / 2; bt.position.set(0, -0.035, 0.3); head.add(bt);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.178, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), red); cap.position.y = 0.045; head.add(cap);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.03, 8, 24), wht); band.rotation.x = Math.PI / 2; band.position.y = 0.05; head.add(band);
    head.add(ell(0.055, 0.055, 0.055, wht, 0, 0.24, 0));
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 8, 24), red); scarf.rotation.x = Math.PI / 2; scarf.position.y = 0.72; torso.add(scarf);
    const sEnd = ell(0.055, 0.03, 0.13, red, 0.09, 0.62, 0.17); sEnd.rotation.x = 0.9; torso.add(sEnd);
    const flip = [1, -1].map((sg) => { const f = new THREE.Group(); f.position.set(sg * 0.25, 0.62, 0.0); torso.add(f); const w = ell(0.04, 0.24, 0.1, blk, 0, -0.2, 0); w.rotation.z = sg * 0.08; f.add(w); f.add(ell(0.02, 0.16, 0.07, wht, -sg * 0.025, -0.22, 0.01)); const hand = new THREE.Object3D(); hand.position.set(0, -0.42, 0.02); f.add(hand); f.userData.hand = hand; return f; });
    // legs: short, feathered to the ankle, then the bare scaly shank; the feet: broad, three webbed toes, flat on the ski
    const feet = [1, -1].map((sg) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.2, 10), gry); leg.position.set(sg * 0.12, 0.14, 0); leg.castShadow = true; holder.add(leg);
      const foot = new THREE.Group(); foot.position.set(sg * 0.12, 0.03, 0); holder.add(foot);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.06, 0.035, 3), org); pad.rotation.y = Math.PI / 6 + Math.PI; pad.scale.set(0.9, 1, 1.35); pad.position.z = 0.07; foot.add(pad);
      [-1, 0, 1].forEach((t) => foot.add(ell(0.028, 0.02, 0.065, pnk, t * 0.055, 0.01, 0.15 + (t ? -0.015 : 0))));
      foot.add(ell(0.05, 0.03, 0.05, pnk, 0, 0.02, -0.01));
      foot.userData.leg = leg; return foot;
    });
    function update(P, dt, riding, crash) {
      const ch = Math.min(1, P.charge / CHARGE), crouch = Math.min(1, 0.15 + 0.5 * ch + 0.6 * P.tuck + 0.5 * P.comp + 0.4 * P.grabMix);
      inner.scale.y = riding ? 0.92 : 1 - 0.16 * crouch; inner.position.y = 0.2 - 0.06 * crouch;
      feet.forEach((f) => { f.userData.leg.scale.y = 1 - 0.3 * crouch; f.userData.leg.position.y = 0.05 + 0.1 * (1 - 0.3 * crouch); });
      torso.rotation.x = riding ? 0.05 : crash ? -0.3 : 0.15 + 0.55 * P.tuck + 0.25 * ch;
      torso.rotation.y = P.air ? Math.max(-1, Math.min(1, P.spinRate / 8)) * 0.35 : 0;
      head.rotation.x = -torso.rotation.x * 0.7;
      const sk = P.skate * Math.sin((1 - P.skateT / (P.skateDur || 0.45)) * Math.PI);
      flip.forEach((f, i) => {
        const sg = i ? -1 : 1, spread = P.air ? 0.9 - 0.5 * Math.min(1, Math.abs(P.spinRate) / 8) : crash ? 1.2 : 0.35;
        f.rotation.set(-0.85 - 0.5 * P.tuck + (P.skate > 0.2 ? sk * 1.1 : 0) + (crash ? Math.sin(performance.now() / 90 + i) : 0), 0, sg * spread);
      });
      inner.rotation.z = P.skate * (P.leg ? 0.1 : -0.1);
    }
    return { holder, penguin: true, A: {}, mixer: null, tc: 0, hands: flip.map((f) => f.userData.hand), feet, update };
  }
  function buildRider() {
    if (body) rider.remove(body);
    body = new THREE.Group();
    const M = (c) => new THREE.MeshLambertMaterial({ color: c });
    const box = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c)); m.position.set(x, y, z); return m; };
    person = look === 'penguin' ? makePenguin() : CC[look] ? window.CCRider.make(CC[look], KIT[look]) : PEOPLE ? makePerson() : null;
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
      // skis in 24 sections along their length, so they can bend: reverse camber when an edge is loaded in a
      // carve, in a hockey stop and on landing
      const tip = new THREE.BoxGeometry(0.085, 0.03, 0.14); tip.rotateX(-0.45); tip.translate(0, 0.045, 0.98);
      const skiM = M('#e12d39');
      body.userData.skis = [0.1, -0.1].map((x) => {
        const skiG = new THREE.BoxGeometry(0.085, 0.03, 1.72, 1, 1, 24); skiG.translate(0, 0.015, 0.06);
        const g2 = new THREE.Group(), m = new THREE.Mesh(skiG, skiM), tp = new THREE.Mesh(tip, skiM); g2.add(m, tp); g2.position.x = x; gear.add(g2);
        g2.userData = { geo: skiG, y0: Float32Array.from(skiG.attributes.position.array), tip: tp, flex: 0 }; return g2; });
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
  ccReady.then((p) => { if (p && body) buildRider(); });

  // ---- state and physics
  const sat = (v) => Math.max(0, Math.min(1, v));
  const CHARGE = 0.9;   // seconds of holding jump for the deepest crouch and the biggest pop
  const P = { drive: null, pos: new THREE.Vector3(), vel: new THREE.Vector3(), head: 0, air: false, vy: 0, crash: 0, riding: null, lean: 0, tuck: 0, skate: 0, skateT: 0, leg: 0, charge: 0, yawVis: 0, spin: 0,
    edge: 0, side: 1, skid: 0, brake: 0, wobble: 0, comp: 0, flip: 0, spinRate: 0, flipRate: 0, flipArm: true, airT: 0, peak: 0, popped: false, grab: '', grabMix: 0, grabs: [], grabT: 0, hold: 0, landT: 0, score: 0, lift: 0, combo: { n: 0, pts: 0, t: 0 },
    slopeS: 0.2, grind: null, railT: 0, railName: '', recover: null, rag: null, popT: 0, skateDur: 0.45 };
  const startAtSummit = () => {
    // just off the Skimobile Express's unloading ramp at the summit, facing away from the lift, down the hill
    const L = lifts.find((l) => /skimobile/i.test(l.name)) || lifts.find((l) => !l.carpet);
    const d = new THREE.Vector3(L.b.x - L.a.x, 0, L.b.z - L.a.z).normalize(), sd = new THREE.Vector3(-d.z, 0, d.x);
    const ax = L.b.x + d.x * 18 + sd.x * 3, az = L.b.z + d.z * 18 + sd.z * 3;
    P.pos.set(ax, 0, az); P.pos.y = heightAt(ax, az);
    P.head = Math.atan2(d.x, d.z);   // on the level summit: facing on, away from the lift P.vel.set(0, 0, 0); P.air = false; P.crash = 0; P.riding = null; P.drive = null; if (rider) rider.visible = true;
    P.rag = null; P.grind = null; P.recover = null; clearGear();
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
        P.vel.set(0, 0, 0); P.drive = null; rider.visible = true; liftHeld = true; updateTrees(P.pos.x, P.pos.z, true); if (V.kind === 'race' && sledRace.on) endSledRace(); return;
      }
      liftHeld = inp.lift; drive(dt, inp); return;
    }
    if (P.riding) { rideLift(dt, inp); return; }
    if (P.crash > 0) { ragStep(dt); return; }
    const n = footprint(P.pos.x, P.pos.z, P.head).n.clone();
    const ski = sport === 'ski';
    const speed = P.vel.length();
    // The riding model follows Rimefall's (github.com/ammosu/rimefall, MIT): the edge rolls toward the stick and
    // the turn it carves is capped by speed; a charged pop; spins and flips that keep their momentum and spot the
    // nearest landing when you let go; grabs; and a landing graded by how hard and how square you come down.
    const clamp1 = (v) => Math.max(-1, Math.min(1, v));
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    P.wobble = Math.max(0, P.wobble - dt * 0.7);
    P.comp += (0 - P.comp) * Math.min(1, dt * 5);
    // W / RT: slow, you skate (push off one leg, then the other); fast, you tuck
    const skating = !P.air && inp.tuck > 0.3 && speed < 9;
    // skating while sliding backwards: spin round to face the way you're going first, then skate forwards
    if (skating && speed > 0.6 && Math.cos(P.head - Math.atan2(P.vel.x, P.vel.z)) < -0.2) { P.head += Math.PI; P.yawVis -= Math.PI; }
    P.skate += ((skating ? 1 : 0) - P.skate) * Math.min(1, dt * 6);
    // a racer's tuck opens up as they carve: hold the tuck and steer hard and you rise to a low athletic stance for the turn
    P.tuck += ((skating || P.air ? 0 : inp.tuck * (1 - 0.55 * sat((Math.abs(inp.steer) - 0.3) / 0.6))) - P.tuck) * Math.min(1, dt * 6);
    P.brake += (inp.brake - P.brake) * Math.min(1, dt * 12);
    // B / Q: a quick 180, to ride backwards (switch) or back again
    if (inp.flip && !flipHeld && !P.air) { P.head += Math.PI; P.yawVis -= Math.PI; flash(isSwitch() ? 'Riding switch' : 'Facing forward'); }
    flipHeld = inp.flip;
    P.yawVis *= Math.exp(-dt * 9);
    if (P.plant && (P.plant.t -= dt) <= 0) P.plant = null;
    // hold jump to crouch and load it (full in half a second); let go to pop
    let pop = 0;
    if (!inp.jump && jumpHeld) { const c = sat(P.charge / CHARGE); pop = ski ? 1.7 + 2.0 * c : 1.8 + 2.2 * c; }   // m/s up: a real ollie, 0.15 to 0.7 m on the flat
    P.charge = inp.jump ? P.charge + dt : 0;
    // a jump let go of in the air just before you land is kept and pops you as you touch down
    if (P.jumpBuf > 0) P.jumpBuf -= dt;
    if (!P.air && !P.grind && P.jumpBuf > 0 && !pop) { pop = P.bufPop; P.jumpBuf = 0; }
    // a flip started as you take off: the left stick pushed up or down (or W / S pressed fresh in the last third of a
    // second on the snow) as you leave a real jump starts the flip right away, no letting go first
    const rf = (inp.tuck > 0.5 ? 1 : 0) - (inp.brake > 0.5 ? 1 : 0), sf = Math.abs(inp.flipAx || 0) > 0.6 ? Math.sign(inp.flipAx) : 0;
    if (!P.air) { if (rf && rf !== P.rfPrevG) P.rfEdgeT = 0; P.rfEdgeT = (P.rfEdgeT ?? 9) + dt; P.rfPrevG = rf; P.preFlip = sf || (rf && P.rfEdgeT < 0.35 ? rf : 0); }
    else if (P.preFlip && P.airT < 0.3 && !P.flipGoal && P.vy > 4) { P.flipArm = true; P.flipPrev = true; P.flipGoal = Math.sign(P.preFlip) * Math.PI * 2; P.preFlip = 0; }
    else if (P.airT >= 0.3) P.preFlip = 0;
    const fwdH = new THREE.Vector3(Math.sin(P.head), 0, Math.cos(P.head));
    const fwd = fwdH.clone().addScaledVector(n, -fwdH.dot(n)).normalize();   // along the snow
    if (P.grind) { grindStep(dt, inp, pop); jumpHeld = inp.jump; return; }
    if (P.air) {
      P.airT += dt; P.popT = Math.max(0, P.popT - dt);
      // popped just as you leave a lip: timed right, the lip throws you much higher
      if (pop && !P.popped && P.airT < 0.25) { P.vy += pop * (1.3 - 1.6 * P.airT); P.popped = true; if (P.airT < 0.1) flash('Perfect pop!'); }
      else if (pop) { P.jumpBuf = 0.22; P.bufPop = pop; }
      // spins (A/D, stick) and flips (W/S, right stick: pressed after you leave the snow) build while held; let go
      // and you open out toward the nearest half turn (spin) or whole turn (flip) you can still reach
      // as in most ski and board games, a flip takes a fresh, deliberate input in the air: whatever you were holding
      // as you left the snow (a tuck, a crouch for the pop, a brake) has to be let go first, and the flip input has to
      // be held for a tenth of a second before the body commits, so a brush of a key or trigger doesn't send you over
      const rawFlip = (inp.tuck > 0.5 ? 1 : 0) - (inp.brake > 0.5 ? 1 : 0) + (Math.abs(inp.flipAx || 0) > 0.6 ? Math.sign(inp.flipAx) : 0);
      if (!rawFlip && inp.tuck < 0.2 && inp.brake < 0.2 && Math.abs(inp.flipAx || 0) < 0.3) P.flipArm = true;
      P.flipHold = P.flipArm && rawFlip ? (P.flipHold || 0) + dt : 0;
      // a tap is enough: pressed once in the air (W / S, RT / LT, or the left stick up / down) it carries you round
      // one whole flip; keep holding for a double
      if (P.flipArm && rawFlip && !P.flipPrev && !P.flipGoal) P.flipGoal = (Math.round(P.flip / (Math.PI * 2)) + Math.sign(rawFlip)) * Math.PI * 2;
      P.flipPrev = !!rawFlip;
      if (P.flipGoal && Math.abs(P.flipGoal - P.flip) < 1.1) P.flipGoal = 0;
      const flipIn = P.flipGoal ? Math.sign(P.flipGoal - P.flip) : P.flipArm && (P.flipHold > 0.1 || Math.abs(P.flipRate) > 0.5) ? clamp1(rawFlip) : 0;
      const turnInAir = (angle, rate, input, top, interval) => {
        if (input) return rate + (input * top - rate) * Math.min(1, 8 * dt);   // a body takes a moment to wind up
        const target = Math.round((angle + rate * 0.085) / interval) * interval, delta = target - angle;
        if (Math.abs(delta) > 1.26) return rate + (0 - rate) * Math.min(1, (rate * delta < 0 ? 6 : 1.1) * dt);
        return rate + (Math.max(-top, Math.min(top, delta * 10)) - rate) * Math.min(1, 24 * dt);
      };
      // the steer you carry off the snow doesn't spin you: a spin comes from a pre-wind at the pop, or from a steer
      // pushed (or pushed again) once you're up; held from the ground, it only starts to count after a fifth of a second
      const spinRaw = clamp1(inp.steer + (inp.spinAx || 0));
      if (P.airT < 0.05) P.spinHeld = Math.abs(spinRaw) > 0.3 && !P.spinRate;
      if (Math.abs(spinRaw) < 0.3) P.spinHeld = false;
      const spinIn = P.spinHeld ? 0 : -spinRaw;   // held from the snow: no spin until you let go and push again
      P.spinRate = turnInAir(P.spin, P.spinRate, spinIn, 8.1, Math.PI);
      P.flipRate = turnInAir(P.flip, P.flipRate, flipIn, 7.2, Math.PI * 2);
      P.head += P.spinRate * dt; P.spin += P.spinRate * dt; P.flip += P.flipRate * dt;
      // grabs: Shift / RB a mute (an indy on a board), G / LB a tail; held a fifth of a second, it counts
      // a grab button already held when you leave the snow doesn't count until you let go and press it again; and
      // you let go by yourself just before touchdown (about a fifth of a second out), as riders do
      if (P.airT < 0.05) P.grabHeld = !!inp.grab && !P.grabMix;
      if (!inp.grab) P.grabHeld = false;
      const above = P.pos.y - heightAt(P.pos.x, P.pos.z), soon = P.vy < 0 && above < -P.vy * 0.22 + 0.15;
      const grabIn = P.grabHeld || soon ? '' : inp.grab;
      if (grabIn) {
        P.grabMix = Math.min(1, P.grabMix + 6 * dt); P.hold += dt;
        if (P.hold > 0.18 && !P.grabs.includes(grabIn)) P.grabs.push(grabIn);
        P.grabT = Math.max(P.grabT, P.hold);
      } else { P.grabMix = Math.max(0, P.grabMix - 8 * dt); P.hold = 0; }
      P.grab = grabIn || (P.grabMix > 0 ? P.grab : '');
      const drag = 1 - 0.0017 * speed * dt; P.vel.multiplyScalar(drag); P.vy *= drag;
      P.vy -= g * dt; P.pos.addScaledVector(P.vel, dt); P.pos.y += P.vy * dt;
      P.peak = Math.max(P.peak, P.pos.y - heightAt(P.pos.x, P.pos.z));
      const gy = heightAt(P.pos.x, P.pos.z);
      if (P.vy < 1 && tryGrind()) { jumpHeld = inp.jump; return; }
      if (P.pos.y <= gy) { P.pos.y = gy; land(n, inp, ski); if (P.crash > 0) return; }
    } else {
      // the edge rolls toward the stick; the turn it carves tightens with speed, up to a limit
      P.edge += (clamp1(inp.steer) - P.edge) * Math.min(1, dt * (ski ? 13.8 : 10.5));
      const e = Math.abs(P.edge);
      // a new turn: plant the inside pole to mark it (steering right plants the right pole)
      if (e > 0.2 && Math.sign(P.edge) !== P.side && speed > 4 && ski) P.plant = { i: P.edge > 0 ? 1 : 0, t: 0.42 };
      if (e > 0.2) P.side = Math.sign(P.edge);
      // a hard landing: a moment to catch your balance (steer against the way you're tipping) or you go down
      if (P.recover) {
        const R = P.recover; R.t += dt;
        R.bal += (R.bal * (2.4 + 1.6 * R.sev) + inp.steer * 4.2 + R.dir * 0.4) * dt;
        P.wobble = Math.max(P.wobble, 0.8);
        if (Math.abs(R.bal) > 1) { P.recover = null; wipeout(speed, 'Lost it!'); return; }
        if (R.t > R.win) { P.recover = null; flash('Saved it!'); R.award(); P.wobble = 0.55; }
      }
      const leanT = (P.edge * Math.min(1, speed / 8) * 0.55 - Math.sign(P.skid) * Math.min(1, Math.abs(P.skid)) * 0.45 * sat(speed / 3)) * (1 + 0.3 * P.wobble * Math.sin(performance.now() / 60));
      P.lean += (leanT + (P.recover ? P.recover.bal * 0.55 : 0) - P.lean) * Math.min(1, dt * 8);
      // a carved turn follows the ski's sidecut: radius = sidecut radius × cos(edge angle) (16 m for a carving ski,
      // 8 m for a board; edges up to 65°), until the sideways pull passes what the edges can hold (about 1.3 g)
      const Rsc = ski ? 16 : 8, phi = e * 1.13, Rt = Rsc * Math.cos(phi);
      let rate = Math.min(speed / Math.max(3, Rt) + 0.55 * sat(1 - speed / 6), 12.7 / Math.max(1, speed) + 0.25) + 0.35 * P.brake;
      rate = Math.max(rate, 1.8 * sat(1 - speed / 7));   // slow, you skid or step round
      const sw = isSwitch();   // riding backwards: turns come slower and less sure
      P.head -= Math.sign(P.edge) * e * rate * (ski ? 1 : 0.92) * (sw ? 0.78 : 1) * (1 - 0.55 * P.wobble) * dt;
      if (sw && speed > 12) P.wobble = Math.max(P.wobble, 0.12 * sat((speed - 12) / 10));
      // gravity along the slope, snow friction, air drag
      const ga = new THREE.Vector3(0, -g, 0); ga.addScaledVector(n, -ga.dot(n));
      // how steep it's been lately (the last second or so): the top speed you can hold comes from it, about 30 mph
      // on a gentle pitch, 50 on a blue, 100+ tucked on the steepest chutes; a tuck on the steep stuff runs away
      // with you (a little more than real physics on a hill this size would give)
      const sinS = Math.sqrt(Math.max(0, 1 - n.y * n.y));
      P.slopeS += (sinS - P.slopeS) * Math.min(1, dt * 0.9);
      if (P.tuck > 0.1 && ga.dot(fwd) > 0) ga.multiplyScalar(1 + 1.3 * P.tuck * sat((P.slopeS - 0.17) / 0.2) * sat(ga.dot(fwd) / ga.length()));
      P.vel.addScaledVector(ga, dt);
      P.vel.addScaledVector(n, -P.vel.dot(n));
      const along = P.vel.dot(fwd);
      const lat = P.vel.clone().addScaledVector(fwd, -along);
      // the edges hold: sideways speed bleeds off (a skid); flat skis slip more than edged ones
      const SC = cond.here(); P.rough = SC.rough; P.sprayK = SC.spray;
      const grip = ((ski ? 5.5 : 4.8) + 3 * e) * SC.grip + 4 * P.brake;
      lat.multiplyScalar(Math.exp(-grip * dt));
      let a2 = along;
      // braking at speed is a hockey stop: the skis come round sideways and scrub hard
      const sv = Math.abs(a2);
      const decel = (0.045 * n.y * g) + (0.0062 * (1 - 0.68 * P.tuck) + 0.0012 * e * e) * sv * sv + 0.9 * e * e * sat(sv / 5)
        + P.brake * (5 + 0.45 * sv) * (0.75 + 0.25 * SC.grip) + (isSwitch() ? 0.3 : 0) + P.wobble * 0.9 + SC.drag * sat(sv / 3) + SC.dragV * sv * sv
        + Math.min(3, Math.max(0, sv - Math.max(10, (5 + 84 * P.slopeS) * (0.7 + 0.3 * P.tuck) * (sw ? 0.88 : 1))) * 0.5);
      a2 = Math.sign(a2) * Math.max(0, sv - decel * dt);
      P.skid += ((P.brake > 0.3 && sv > 4 ? -P.side * P.brake * 1.45 : -P.edge * 0.08) - P.skid) * Math.min(1, dt * 9);
      // skating: a push every half second, off alternate legs, along the way you're pointing
      // skating: strokes off alternate legs; the thrust comes while the leg drives out and back (the first 55% of the
      // stroke), so the body surges forward with each push. Strokes lengthen as you get going
      if (skating) {
        P.skateT -= dt;
        if (P.skateT <= 0) { P.skateDur = (ski ? 0.42 : 0.62) + 0.025 * Math.min(8, sv); P.skateT = P.skateDur; P.leg ^= 1; if (inp.pad) rumble(inp.pad, 50, 0.2); }
        const ph = 1 - P.skateT / P.skateDur;
        if (ph < 0.55) a2 += (ski ? 1.9 : 1.3) * (Math.PI / 2) * Math.sin(Math.PI * ph / 0.55) / (0.55 * P.skateDur) * dt * (1 - 0.6 * sat((sv - 8) / 3));
      }
      a2 = Math.max(-52, Math.min(52, a2));
      P.vel.copy(fwd).multiplyScalar(a2).add(lat); mortons.check(dt);
      // trees: a trunk stops you; fast, it's a crash
      const nx = P.pos.x + P.vel.x * dt, nz = P.pos.z + P.vel.z * dt;
      const hit = treeHit(nx, nz, 0.35);
      if (hit >= 0) {
        const sp = P.vel.length();
        if (sp > 6) { P.vel.multiplyScalar(-0.25); wipeout(sp, 'Tree! 🌲'); if (inp.pad) rumble(inp.pad, 400, 1); }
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
      if (tryGrind()) { jumpHeld = inp.jump; return; }
      // a hockey stop or a hard carve throws up snow
      if (Math.abs(P.skid) > 0.6 && speed > 6 && Math.random() < 0.7) sprayAt(P.pos, P.vel, Math.min(4, speed * 0.2) * Math.sqrt(P.sprayK || 1), 0.3, Math.round(3 * (P.sprayK || 1)), fwd.clone().multiplyScalar(0.8).add(new THREE.Vector3(0, 0.6, 0)));
      {
        const load = e * sat((speed - 6) / 14);   // snow comes off the edges in a carve: more the harder and faster
        if (load > 0.08 && Math.random() < Math.min(1, load * 1.6)) {
          const side = new THREE.Vector3().crossVectors(n, fwd).multiplyScalar(Math.sign(P.edge));   // the outside of the turn
          const tail = P.pos.clone().addScaledVector(fwd, -0.65).addScaledVector(side, 0.15);
          sprayAt(tail, P.vel.clone().multiplyScalar(0.3), (1.2 + speed * 0.1 * e) * Math.sqrt(P.sprayK || 1), 0.2 + 0.12 * load, Math.round((1 + (load > 0.5 ? 1 : 0)) * (P.sprayK || 1)), side.clone().add(new THREE.Vector3(0, 0.55, 0)).addScaledVector(fwd, -0.25).normalize());
        }
        if (speed > 18 && Math.random() < 0.25) sprayAt(P.pos.clone().addScaledVector(fwd, -0.8), P.vel.clone().multiplyScalar(0.2), 0.5, 0.18, 1);   // fine dust off the tails at speed
      }
      const takeoff = (vy, popped) => goAir(vy, popped, !popped && (inp.tuck > 0.3 || inp.brake > 0.3));   // popped: a trigger you're already holding flips you
      if (pop && speed < 40) {
        // timing: pop on the lip of a bump or a kicker (the snow ahead falls away from the line you're on, or you're
        // riding up a ramp) and the pop is far bigger than on a flat pitch
        const T = 0.22, arc = P.pos.y + P.vel.y * T - 0.5 * g * T * T * 0.35;
        const drop = arc - heightAt(P.pos.x + P.vel.x * T, P.pos.z + P.vel.z * T);
        const lip = Math.min(1, sat(drop / 0.5) + sat(P.vel.y / 4) * 0.6);
        const k = 1 + 0.5 * lip; if (lip > 0.5) flash('Perfect pop!');
        P.vel.x += n.x * pop; P.vel.z += n.z * pop; takeoff(P.vel.y + n.y * pop * k, true);
        // steering as you let go winds the spin up off the snow (a pre-spin, as in the snowboard games)
        P.spinRate = 0;   // no pre-wind from the steer you were carving with: spins are a fresh push once you're up
      }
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
    const near = lifts.find((L) => (L.carpet ? L.belt && Math.hypot(P.pos.x - L.a.x, P.pos.z - L.a.z) < 6 : L.up && Math.hypot(P.pos.x - L.a.x, P.pos.z - L.a.z) < 22));
    const pr = $('prompt'), tl = $('t-lift');
    const car = vehicles.find((V) => Math.hypot(P.pos.x - V.pos.x, P.pos.z - V.pos.z) < (V.kind === 'cat' ? 7 : 4.5));
    if (car && P.vel.length() < 4) {
      pr.hidden = false; tl.hidden = false; tl.textContent = 'Drive';
      pr.textContent = `${usingPad ? 'Y' : matchMedia('(pointer: coarse)').matches ? 'Drive' : 'E'}: drive the ${car.name}`;
      if (inp.lift && !liftHeld) { if (window.cranmoreMissions) window.cranmoreMissions.event('drive', car.kind === 'race' ? 'sled' : car.kind); P.drive = car; if (car.kind === 'race') startSledRace(); car.v = 0; rider.visible = car.kind !== 'cat'; pr.hidden = true; flash(`${usingPad ? 'RT go · LT brake/reverse · Y get off' : 'W go · S brake/reverse · E get off'}`); }
    } else if (near && P.vel.length() < 6) { tl.textContent = 'Ride';
      const st = status('lifts', near.name), closed = st === 'closed';
      pr.hidden = false; tl.hidden = closed;
      // closed today: it says so, but you can ride it anyway (it runs just for you)
      tl.hidden = false; tl.textContent = closed ? 'Ride anyway' : 'Ride';
      pr.textContent = closed ? `${near.name} is closed today · ${usingPad ? 'Y' : matchMedia('(pointer: coarse)').matches ? 'Ride anyway' : 'E'}: ride anyway` : `${usingPad ? 'Y' : matchMedia('(pointer: coarse)').matches ? 'Ride' : 'E'}: ride the ${near.name}`;
      if (closed && inp.lift && !liftHeld) near.moving = true;
      if (inp.lift && !liftHeld && near.carpet) { P.riding = { L: near, t: 0, carpet: true }; pr.hidden = true; tl.hidden = true; }
      else if (inp.lift && !liftHeld) { boardChair(near); if (window.cranmoreMissions) window.cranmoreMissions.event('lift', near.name); pr.hidden = true; tl.hidden = true; }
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
    if (impact > 1.5) sfx.play('land', Math.min(1, 0.2 + impact / 10), 1.1 - Math.min(0.3, impact / 40));
    // forgiving: up to about 55° off square you ride it out, to about 70° you get a moment to catch it; past that you
    // catch an edge and go down
    // a little hop (short air, no spin or flip meant) at low speed: you just land it, as a real skier would, pivoting
    // the skis back under you; the slower you go the less a slightly turned landing matters
    const hop = halfs === 0 && flips === 0;   // any straight air, big or small
    const slowK = hs < 3 ? 0.15 : hs < 12 ? 0.15 + 0.85 * (hs - 3) / 9 : 1;
    // made easier: about 80° off square still rides away, and big drops to the flat are soaked up by the legs
    const offAxis = Math.hypot(spinErr / (ski ? 1.6 : 1.5), flipErr / 1.5) * (hop ? 0.35 * slowK + 0.15 : 1);
    const load = impact * 0.8 + Math.max(0, hs - 26) * 0.12 + offAxis * 2.2 + P.wobble * 1.8;
    const grade = hop && load < 34 ? (load > 10 ? 'heavy' : 'stomped')
      : offAxis > 1.3 || load > 36 ? 'crash'
      : load > 22 || offAxis > 0.95 || P.grabMix > 0.6 ? 'recover'
      : offAxis > 0.7 || P.grabMix > 0.35 || P.wobble > 0.8 ? 'back-seat' : load > 10 || offAxis > 0.5 ? 'heavy' : 'stomped';
    let name = trickName(halfs, flips, P.grabs);
    if (P.railT > 0.25) name = [P.railName, name].filter(Boolean).join(' to ');
    if (P.airT > 1.1 && !P.crash) setTimeout(() => !P.crash && replay.offer(), 900);
    P.lastLand = { flips, halfs, spin: +P.spin.toFixed(2), air: +P.airT.toFixed(2), impact: +impact.toFixed(2), spinErr: +spinErr.toFixed(2), flipErr: +flipErr.toFixed(2), load: +load.toFixed(2), wob: +P.wobble.toFixed(2), grade };
    P.air = false; P.flip = 0; P.flipRate = 0; P.spinRate = 0; P.landT = 0; P.flipGoal = 0;
    mortons.landed(grade);
    if (hop && grade !== 'crash') { P.head -= spinErr; P.yawVis += spinErr; P.spin = Math.round(P.spin / Math.PI) * Math.PI; }   // skis pivot back in line
    if (inp.pad) rumble(inp.pad, 90 + impact * 20, Math.min(1, 0.2 + impact / 12));
    if (impact > 5) sprayAt(P.pos, P.vel, Math.min(5, impact * 0.35), 0.45, 20);
    if (grade === 'crash') {
      P.spin = 0; P.vel.y += P.vy;
      wipeout(Math.hypot(hs, impact), P.grabMix > 0.9 ? 'Still grabbing!' : offAxis > 1.0 ? 'Caught an edge!' : 'Too hard a landing!');
      if (inp.pad) rumble(inp.pad, 400, 1); return;
    }
    // keep the speed along the snow, along the line you land on (backwards if you came round that way)
    P.head = back ? vh + Math.PI : vh;
    if (halfs % 2 && !back) P.head = vh;   // spotted round: the heading already says which way you face
    const fwd = new THREE.Vector3(Math.sin(P.head), 0, Math.cos(P.head)); fwd.addScaledVector(n, -fwd.dot(n)).normalize();
    const v = P.vel.clone().add(new THREE.Vector3(0, P.vy, 0)); v.addScaledVector(n, -v.dot(n));
    const along = v.dot(fwd), loss = { stomped: 0.02, heavy: 0.11, 'back-seat': 0.23, recover: 0.3 }[grade];
    P.vel.copy(fwd).multiplyScalar(along * (1 - loss)).addScaledVector(v.sub(fwd.clone().multiplyScalar(along)), 0.3);
    P.comp = Math.min(1, impact / 12 + P.peak * 0.03);
    if (grade === 'back-seat') P.wobble = 0.93; else if (grade === 'heavy') P.wobble = Math.max(P.wobble, 0.31);
    if (grade === 'recover') {
      // about to go down: tipping one way; half a second or so to catch it
      const sev = Math.min(1, Math.max(0, (load - 12.5) / 10) + Math.max(0, offAxis - 0.7) * 2.5);
      const dir = Math.sign(spinErr || (Math.random() - 0.5)) || 1;
      P.recover = { t: 0, win: 0.75 - 0.25 * sev, sev, dir, bal: dir * (0.25 + 0.2 * sev), award: () => {} };
      flash(`Catch it! ${dir > 0 ? '← A' : 'D →'}`);
    }
    // points: air time, rotation, flips and grabs, scaled by how clean the landing was
    const air = P.airT; let pts0 = (air > 0.6 ? Math.round(air * 60) : 0) + Math.abs(halfs) * 90 + Math.abs(flips) * 450
      + P.grabs.length * 120 + Math.round(P.grabT * 150);
    const mult = { stomped: 1, heavy: 0.6, 'back-seat': 0.3, recover: 0.3 }[grade];
    P.spin = 0;
    if (P.railT > 0.25) { pts0 += 150 + Math.round(P.railT * 250); P.railT = 0; }
    if (!name && air < 0.9) return;
    if (grade === 'recover') { const g0 = P.recover; g0.award = () => scoreIt(name, halfs, flips, air, grade, pts0, mult); return; }
    scoreIt(name, halfs, flips, air, grade, pts0, mult);
  }
  function scoreIt(name, halfs, flips, air, grade, pts0, mult) {
    if (name) P.combo.n++;
    const pts = Math.round(pts0 * mult * Math.max(1, P.combo.n));
    P.combo.pts += pts; P.combo.t = 4; P.score += pts;
    if (window.cranmoreMissions) window.cranmoreMissions.trick({ name, halfs, flips, grabs: P.grabs.slice(), air, grade, pts, switchLand: isSwitch() });
    showTrick(name || `${air.toFixed(1)} s of air`, `${{ stomped: 'Stomped!', heavy: 'Heavy landing', 'back-seat': 'Back seat…', recover: 'Saved it!' }[grade]}  +${pts.toLocaleString()}${P.combo.n > 1 ? ` ×${P.combo.n}` : ''}${halfs % 2 ? ' · to switch' : ''}`);
    $('score').hidden = false; $('score').textContent = `${P.score.toLocaleString()} pts`;
  }
  // leaving the snow (off a lip, a pop, or the end of a rail)
  function goAir(vy, popped, armed) {
    mortons.takeoff = P.pos.clone();
    P.air = true; P.vy = vy; P.vel.y = 0; P.pos.y += 0.05; P.popped = popped; P.airT = 0; P.peak = 0; P.popT = popped ? 0.14 : 0;
    P.spin = P.flip = P.spinRate = P.flipRate = 0; P.grabs = []; P.grabT = 0; P.hold = 0; P.grabMix = 0; P.flipArm = false; P.flipHold = 0; P.railT = 0; P.flipGoal = 0; P.flipPrev = true;
  }
  // ---- rails and boxes: ride or drop onto one moving along it and you slide it to the end (Space pops you off)
  function tryGrind() {
    for (const R of RAILS) {
      const rx = P.pos.x - R.x0, rz = P.pos.z - R.z0, u = rx * R.dx + rz * R.dz;
      if (u < 0 || u > R.L - 0.6) continue;
      if (Math.abs(-rx * R.dz + rz * R.dx) > (R.box ? 0.5 : 0.38)) continue;
      const ry = R.y0 + (R.y1 - R.y0) * u / R.L, dy = P.pos.y - ry;
      if (dy < -0.35 || dy > 0.7) continue;
      const va = P.vel.x * R.dx + P.vel.z * R.dz; if (va < 2) continue;
      const railYaw = Math.atan2(R.dx, R.dz), ang = wrapA(P.head - railYaw), side = Math.abs(ang) > 0.6 && Math.abs(ang) < Math.PI - 0.6;
      if (!side) P.head = Math.abs(ang) < Math.PI / 2 ? railYaw : railYaw + Math.PI;
      else P.head = railYaw + Math.sign(ang) * Math.PI / 2;
      P.air = false; P.spin = P.flip = P.spinRate = P.flipRate = 0; P.grabMix = 0; P.recover = null;
      P.grind = { R, u, v: va, t: 0, name: side ? (sport === 'ski' ? (R.box ? 'Box slide' : 'Rail slide') : (R.box ? 'Boardslide' : 'Boardslide')) : (R.box ? 'Box 50-50' : '50-50') };
      flash(P.grind.name);
      return true;
    }
    return false;
  }
  function grindStep(dt, inp, pop) {
    const G_ = P.grind, R = G_.R, sl = (R.y1 - R.y0) / R.L;
    G_.t += dt; G_.v += (-g * sl / Math.sqrt(1 + sl * sl) - 0.7) * dt; G_.u += G_.v * dt;
    P.pos.set(R.x0 + R.dx * G_.u, R.y0 + sl * G_.u + (R.box ? 0.0 : 0.02), R.z0 + R.dz * G_.u);
    P.vel.set(R.dx * G_.v, 0, R.dz * G_.v);
    P.lean = 0.08 * Math.sin(G_.t * 9); P.tuck = 0; P.skid = 0;
    if (pop || G_.u >= R.L || G_.u < 0 || G_.v < 0.6) {
      P.grind = null; goAir(sl * G_.v + (pop ? pop * 0.75 : 0.3), !!pop, false); P.railT = G_.t; P.railName = G_.name;
    }
  }

  // ---- wipeouts, yard-sale style: you go down like a rag doll and tumble on down the hill, sliding to a stop, skis
  // and poles flying off (the harder the fall, the more of them), in a burst of snow; then you get up and your gear's
  // back on
  function wipeout(sp, msg) {
    if (/Tree/.test(msg || '')) sfx.play('tree', 0.9); sfx.play('crash', Math.min(1, 0.4 + (sp || 0) / 20));
    P.crash = 1; P.air = false; P.recover = null; P.grind = null; P.spin = P.flip = P.spinRate = P.flipRate = 0; P.grabMix = 0; P.skate = 0; P.tuck = 0;
    const h = Math.hypot(P.vel.x, P.vel.z), k = h > 0.1 ? Math.min(1, 30 / h) * 0.85 : 0;
    P.vel.set(P.vel.x * k, 0, P.vel.z * k);
    const dir = h > 0.5 ? Math.atan2(P.vel.x, P.vel.z) : P.head;
    P.rag = { t: 0, rest: 0, roll: 0, dir, sp0: sp, seed: Math.random() * 10, mode: sp > 9 && Math.random() < 0.45 ? 'tumble' : 'roll', side: Math.random() < 0.5 ? 1 : -1, lost: { ski: [false, false], pole: [false, false] }, yaw: 0, spin: (Math.random() - 0.5) * 3 };
    flash(msg); endCombo(); setTimeout(() => replay.offer(), 1200); if (sp > 14) setTimeout(() => patrol.call(sp), 2200);
    sprayAt(P.pos, P.vel, 1.5 + sp * 0.22, 0.3 + Math.min(1, sp / 20) * 0.45, Math.min(200, 20 + sp * 7));
    yardSale(sp);
  }
  function ragStep(dt) {
    const R = P.rag; if (!R) { P.crash = 0; return; }
    R.t += dt;
    const n = normalAt(P.pos.x, P.pos.z), ga = new THREE.Vector3(0, -g, 0); ga.addScaledVector(n, -ga.dot(n));
    P.vel.addScaledVector(ga, dt); P.vel.addScaledVector(n, -P.vel.dot(n));
    const sp = P.vel.length(), mu = 0.45 + 0.35 * R.t, dec = mu * g * n.y + 0.02 * sp * sp;
    if (sp > 1e-3) P.vel.multiplyScalar(Math.max(0, sp - dec * dt) / sp);
    const nx = P.pos.x + P.vel.x * dt, nz = P.pos.z + P.vel.z * dt;
    if (treeHit(nx, nz, 0.4) >= 0) P.vel.multiplyScalar(-0.2); else { P.pos.x = nx; P.pos.z = nz; }
    P.pos.y = heightAt(P.pos.x, P.pos.z);
    // rolling over and over while there's speed in it, then settling flat on your back or front
    const rate = Math.min(9, sp / 0.35) * (R.mode === 'tumble' ? 0.8 : 1);
    if (sp > 1.2) R.roll += rate * dt; else R.roll += (Math.round(R.roll / Math.PI) * Math.PI - R.roll) * Math.min(1, dt * 4);
    R.yaw += R.spin * dt * sat(sp / 4);
    if (sp > 3 && Math.random() < 0.4) sprayAt(P.pos, P.vel, 0.6 + sp * 0.08, 0.3, 2);
    if (sp < 0.35 && R.t > 0.9) { R.rest += dt; P.vel.set(0, 0, 0); }
    if (R.rest > 1.4) {
      // back up: facing down the hill, gear back on
      P.crash = 0; P.rag = null; P.vel.set(0, 0, 0); P.head = Math.atan2(n.x, n.z) || R.dir; P.lean = 0; P.wobble = 0; clearGear();
      flash('Back on your feet');
    }
  }
  // skis and poles off the rider: copies of them thrown clear, bouncing and sliding to a stop
  const loose = [];
  function yardSale(sp) {
    const L = P.rag.lost, skis = body.userData.skis, poles = body.userData.poles;
    if (!skis || (body.userData.pro && body.userData.pro.holder.visible)) return;
    const r = Math.random;
    if (sp > 15) { L.ski = [true, true]; L.pole = [true, true]; }
    else if (sp > 8) { const i = r() < 0.5 ? 0 : 1; L.ski[i] = true; L.pole[i] = true; if (r() < 0.5) L.pole[1 - i] = true; }
    else if (sp > 4.5) { if (r() < 0.6) L.pole[r() < 0.5 ? 0 : 1] = true; if (r() < 0.3) L.ski[r() < 0.5 ? 0 : 1] = true; }
    body.updateMatrixWorld(true);
    const throwIt = (m, isSki) => {
      if (!m) return;
      const c = m.clone(true); if (isSki && m.geometry) c.geometry = m.geometry.clone();
      m.matrixWorld.decompose(c.position, c.quaternion, c.scale); scene.add(c);
      const v = P.vel.clone().multiplyScalar(0.5 + 0.5 * r()).add(new THREE.Vector3((r() - 0.5) * 5, 2 + r() * 2 + sp * 0.12, (r() - 0.5) * 5));
      const w = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(5 + sp * 0.5);
      loose.push({ m: c, v, w, ski: isSki, rest: false, own: 'p' });
    };
    L.ski.forEach((x, i) => x && throwIt(skis[i], true));
    if (poles) L.pole.forEach((x, i) => x && throwIt(poles[i], false));
  }
  function clearGear(own = 'p') { for (let i = loose.length - 1; i >= 0; i--) if (loose[i].own === own) { scene.remove(loose[i].m); loose.splice(i, 1); } }
  // ---- running into other skiers: whoever is hit goes down, rolling or tumbling, and throws skis and poles; hit
  // hard on skis and you go down too; on a snowmobile you plough on, a little slower. They lie a moment, then get up
  // and ski on (their gear back on)
  function knockSkier(S, vx, vz, hard) {
    const sp = Math.hypot(vx, vz), r = Math.random;
    S.fall = { vel: new THREE.Vector3(vx, Math.min(6, 1 + sp * 0.15), vz), pos: S.g.position.clone(), t: 0, rest: 0, roll: 0, dir: Math.atan2(vx, vz) || S.head, seed: r() * 10,
      mode: sp > 8 && r() < 0.5 ? 'tumble' : 'roll', side: r() < 0.5 ? 1 : -1, yaw: 0, spin: (r() - 0.5) * 4, air: true };
    S.body.updateMatrixWorld(true);
    const lose = [...S.skis.map((m, i) => [m, true, sp > 5 || (hard && i === 0) || r() < 0.4]), ...S.poles.map((m) => [m, false, sp > 3 || r() < 0.6])];
    lose.forEach(([m, isSki, go]) => {
      if (!go) return; const c = m.clone(true); m.matrixWorld.decompose(c.position, c.quaternion, c.scale); scene.add(c); m.visible = false;
      const v = new THREE.Vector3(vx * (0.4 + 0.5 * r()) + (r() - 0.5) * 5, 2 + r() * 2 + sp * 0.12, vz * (0.4 + 0.5 * r()) + (r() - 0.5) * 5);
      loose.push({ m: c, v, w: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(5 + sp * 0.5), ski: isSki, rest: false, own: S });
    });
    sfx.play('crash', Math.min(1, 0.4 + sp / 18), 1.1); sprayAt(S.g.position, new THREE.Vector3(vx, 0, vz), 1 + sp * 0.1, 0.4, 10);
  }
  function fallStep(S, dt) {
    const F = S.fall, p = F.pos; F.t += dt;
    const gy = heightAt(p.x, p.z), n = normalAt(p.x, p.z);
    if (F.air) { F.vel.y -= g * dt; p.addScaledVector(F.vel, dt); if (p.y <= gy) { p.y = gy; F.air = false; F.vel.y = 0; sprayAt(p, F.vel, 0.8, 0.3, 6); } }
    else {
      const ga = new THREE.Vector3(0, -g, 0); ga.addScaledVector(n, -ga.dot(n)); F.vel.addScaledVector(ga, dt * 0.6); F.vel.addScaledVector(n, -F.vel.dot(n));
      const s = F.vel.length(), dec = 0.6 * g * n.y + 1; if (s > 1e-3) F.vel.multiplyScalar(Math.max(0, s - dec * dt) / s);
      const nx = p.x + F.vel.x * dt, nz = p.z + F.vel.z * dt; if (treeHit(nx, nz, 0.4) >= 0) F.vel.multiplyScalar(-0.2); else { p.x = nx; p.z = nz; } p.y = heightAt(p.x, p.z);
    }
    const sp = Math.hypot(F.vel.x, F.vel.z);
    if (sp > 1.2 || F.air) F.roll += Math.min(9, sp / 0.35 + 3) * (F.mode === 'tumble' ? 0.8 : 1) * dt; else F.roll += (Math.round(F.roll / Math.PI) * Math.PI - F.roll) * Math.min(1, dt * 4);
    F.yaw += F.spin * dt * Math.min(1, sp / 4);
    if (sp < 0.35 && !F.air && F.t > 0.9) F.rest += dt;
    // laid out on the snow, rolling over sideways or head over heels about the middle
    const yaw = F.dir + F.yaw, fr = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)); fr.addScaledVector(n, -fr.dot(n)).normalize();
    const rr = new THREE.Vector3().crossVectors(n, fr).normalize(), qb = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(rr, n, fr));
    let ql, lieH;
    if (F.mode === 'tumble') { ql = qb.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2 + F.roll)); lieH = 0.24 + 0.6 * Math.abs(Math.sin(F.roll)); }
    else { ql = qb.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), F.side * Math.PI / 2)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), F.roll * F.side)); lieH = 0.24; }
    const b = Math.min(1, F.t / 0.3), bb = b * b * (3 - 2 * b); S.g.quaternion.slerp(ql, bb);
    const base = new THREE.Vector3(p.x, p.y, p.z);
    S.g.position.copy(base).addScaledVector(n, 0.9 + (lieH - 0.9) * bb).sub(new THREE.Vector3(0, 0.9, 0).applyQuaternion(S.g.quaternion));
    S.fallBase = base;
    S.cc.pose({ crouch: 0.3, tuck: 0, lean: 0, fall: 1, rag: { a: Math.min(1, sp / 6), t: F.t, seed: F.seed } });
    S.body.rotation.z = 0;
    // back up after a moment: gear back on, skiing on from the nearest point of the run
    if (F.rest > 1.6) {
      clearGear(S); S.skis.forEach((m) => (m.visible = true)); S.poles.forEach((m) => (m.visible = true));
      const R = S.R; let best = 1e9, bd = S.d; for (let d = Math.max(0, S.d - 40); d < Math.min(R.L, S.d + 60); d += 2) { const [x, z] = runAt(R, d), e = (x - p.x) ** 2 + (z - p.z) ** 2; if (e < best) { best = e; bd = d; } }
      S.d = bd; S.v = 1; S.fall = null; S.fallBase = null; if (best > 60 * 60) startRun(S, false);
    }
  }
  function skierHits(S, x, y, z, head) {
    if (S.fall || P.crash > 0 || P.riding || overview) return;
    const V = P.drive, rad = V ? (V.kind === 'cat' ? 3.2 : 1.6) : 1.2;
    const dx = x - P.pos.x, dz = z - P.pos.z; if (dx * dx + dz * dz > rad * rad || Math.abs(y - P.pos.y) > 2) return;
    const sv = new THREE.Vector3(Math.sin(head) * S.v, 0, Math.cos(head) * S.v), pv = V ? V.vel : P.vel, rel = Math.hypot(pv.x - sv.x, pv.z - sv.z);
    if (rel < (V ? 1.5 : 2.5)) return;
    // the hit skier goes the way they were pushed: mostly your speed and direction
    knockSkier(S, sv.x * 0.3 + pv.x * 0.8, sv.z * 0.3 + pv.z * 0.8, !!V || rel > 8);
    if (V) { V.vel.multiplyScalar(V.kind === 'cat' ? 0.95 : 0.8); if (lastPad) rumble(lastPad, 250, 0.7); flash('Watch out! 💥'); if (window.cranmoreMissions) window.cranmoreMissions.event('hitskier'); return; }
    if (rel > 6.5 || P.air) { P.vel.multiplyScalar(0.6); wipeout(Math.hypot(P.vel.x, P.vel.z) + 4, 'Collision! 💥'); }
    else { P.vel.multiplyScalar(0.55); P.wobble = Math.max(P.wobble || 0, 0.8); flash('Bump! Sorry…'); if (lastPad) rumble(lastPad, 200, 0.6); }
  }
  const _lq2 = new THREE.Quaternion(), _m3 = new THREE.Matrix4();
  function updateLoose(dt) {
    loose.forEach((o) => {
      if (o.rest) return;
      const p = o.m.position, gy = heightAt(p.x, p.z) + (o.ski ? 0.03 : 0.02);
      if (p.y > gy + 0.02 || o.v.y > 0.5) {
        o.v.y -= g * dt; p.addScaledVector(o.v, dt);
        _lq2.setFromAxisAngle(o.w.clone().normalize(), o.w.length() * dt); o.m.quaternion.premultiply(_lq2);
        if (p.y < gy) { p.y = gy; if (o.v.y < -2) { o.v.y *= -0.3; o.v.x *= 0.7; o.v.z *= 0.7; o.w.multiplyScalar(0.55); } else o.v.y = 0; }
      } else {
        // sliding flat on the snow
        const n = normalAt(p.x, p.z), ga = new THREE.Vector3(0, -g, 0); ga.addScaledVector(n, -ga.dot(n));
        o.v.y = 0; o.v.addScaledVector(ga, dt); o.v.addScaledVector(n, -o.v.dot(n));
        const s = o.v.length(), dec = (o.ski ? 0.3 : 0.7) * g * n.y + 0.5;
        if (s > 1e-3) o.v.multiplyScalar(Math.max(0, s - dec * dt) / s);
        p.addScaledVector(o.v, dt); p.y = heightAt(p.x, p.z) + (o.ski ? 0.03 : 0.02);
        // lie down flat, long way along the snow
        const ax = new THREE.Vector3(0, o.ski ? 0 : 1, o.ski ? 1 : 0).applyQuaternion(o.m.quaternion); ax.addScaledVector(n, -ax.dot(n));
        if (ax.lengthSq() < 1e-4) ax.set(1, 0, 0); ax.normalize();
        const side = new THREE.Vector3().crossVectors(n, ax);
        if (o.ski) _m3.makeBasis(side, n, ax); else _m3.makeBasis(side, ax, n.clone().negate());
        _lq2.setFromRotationMatrix(_m3); o.m.quaternion.slerp(_lq2, Math.min(1, dt * 8));
        if (s < 0.05) o.rest = true;
      }
    });
  }
  // ---- snow spray: soft white puffs that burst out and drift down, fading
  const SPRAY_N = 700, spray = { pos: new Float32Array(SPRAY_N * 3), vel: new Float32Array(SPRAY_N * 3), life: new Float32Array(SPRAY_N), life0: new Float32Array(SPRAY_N), s0: new Float32Array(SPRAY_N), a: new Float32Array(SPRAY_N), s: new Float32Array(SPRAY_N), next: 0, mesh: null };
  function sprayMesh() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(spray.pos, 3)); geo.setAttribute('a', new THREE.BufferAttribute(spray.a, 1)); geo.setAttribute('s', new THREE.BufferAttribute(spray.s, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { k: { value: 600 } }, transparent: true, depthWrite: false,
      vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
attribute float a; attribute float s; uniform float k; varying float va;
void main() { va = a; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = s * k / max(0.5, -mv.z); gl_Position = projectionMatrix * mv;
#include <logdepthbuf_vertex>
}`,
      fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
varying float va;
void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5 || va <= 0.0) discard; gl_FragColor = vec4(0.96, 0.975, 1.0, va * smoothstep(0.5, 0.05, d));
#include <logdepthbuf_fragment>
}`,
    });
    spray.mesh = new THREE.Points(geo, mat); spray.mesh.frustumCulled = false; scene.add(spray.mesh);
  }
  function sprayAt(p, v, power, size, count = 2, dir = null) {
    if (!spray.mesh) sprayMesh();
    for (let c = 0; c < count; c++) {
      const i = spray.next; spray.next = (spray.next + 1) % SPRAY_N;
      const th = Math.random() * Math.PI * 2, up = 0.3 + Math.random() * 0.9, m = power * (0.35 + Math.random() * 0.8);
      spray.pos[i * 3] = p.x + (Math.random() - 0.5) * 0.8; spray.pos[i * 3 + 1] = p.y + 0.15 + Math.random() * 0.3; spray.pos[i * 3 + 2] = p.z + (Math.random() - 0.5) * 0.8;
      if (dir) { const sp = 0.35 * m; spray.vel[i * 3] = dir.x * m + Math.cos(th) * sp + v.x * 0.5; spray.vel[i * 3 + 1] = dir.y * m + up * sp; spray.vel[i * 3 + 2] = dir.z * m + Math.sin(th) * sp + v.z * 0.5; }
      else { spray.vel[i * 3] = Math.cos(th) * m + v.x * 0.35; spray.vel[i * 3 + 1] = up * m; spray.vel[i * 3 + 2] = Math.sin(th) * m + v.z * 0.35; }
      spray.life0[i] = spray.life[i] = 0.7 + Math.random() * 1.1; spray.s0[i] = size * (0.6 + Math.random() * 0.8);
    }
  }
  function updateSpray(dt) {
    if (!spray.mesh) return;
    spray.mesh.material.uniforms.k.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
    const dr = Math.exp(-2.2 * dt);
    for (let i = 0; i < SPRAY_N; i++) {
      if (spray.life[i] <= 0) { spray.a[i] = 0; continue; }
      spray.life[i] -= dt; const f = Math.max(0, spray.life[i] / spray.life0[i]);
      spray.vel[i * 3] *= dr; spray.vel[i * 3 + 2] *= dr; spray.vel[i * 3 + 1] = spray.vel[i * 3 + 1] * dr - 4 * dt;
      spray.pos[i * 3] += spray.vel[i * 3] * dt; spray.pos[i * 3 + 1] += spray.vel[i * 3 + 1] * dt; spray.pos[i * 3 + 2] += spray.vel[i * 3 + 2] * dt;
      spray.a[i] = 0.85 * f * Math.min(1, (1 - f) * 8); spray.s[i] = spray.s0[i] * (1 + (1 - f) * 1.6);
    }
    const ga = spray.mesh.geometry.attributes; ga.position.needsUpdate = ga.a.needsUpdate = ga.s.needsUpdate = true;
  }

  let trickT = 0;
  function showTrick(a, b) { const t = $('trick'); t.innerHTML = `<b>${a}</b><span>${b}</span>`; t.classList.remove('out'); t.hidden = false; trickT = 2.2; }
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  // boarding: stand in the loading spot and the next chair comes round the bullwheel and scoops you up (the
  // line is nudged so that chair is right there); you ride that chair, the whole lift running faster while
  // you're on it so no chair ever passes you, and you're off on the unloading ramp at the top
  function boardChair(L) {
    const ups = L.chairs.filter((c) => c.up); let c = ups[0]; ups.forEach((x) => { if (x.t < c.t) c = x; });
    const d = c.t - 0.004; L.chairs.forEach((x) => { x.t = (x.t - d + 1) % 1; });
    const seats = L.seats || 3, seat = Math.floor(Math.random() * seats);
    P.riding = { L, t: 0, chair: c, off: (seat - (seats - 1) / 2) * 0.52 }; P.vel.set(0, 0, 0);
  }
  function rideLift(dt, inp) {
    const R = P.riding, L = R.L;
    if (R.carpet) {
      // standing on the belt as it creeps up the hill (about 1.5 m/s here; hold jump to hurry it)
      R.fast = (R.fast || 1) + ((inp && inp.jump ? 4 : 1) - (R.fast || 1)) * Math.min(1, dt * 4);
      R.t += dt * 1.5 * R.fast / L.len;
      const p = along(L.belt, Math.min(1, R.t)); P.pos.copy(p); P.head = Math.atan2(L.b.x - L.a.x, L.b.z - L.a.z); P.vel.set(0, 0, 0);
      if (R.t >= 1) {
        const dir = new THREE.Vector3(L.b.x - L.a.x, 0, L.b.z - L.a.z).normalize();
        P.pos.set(L.b.x + dir.x * 4, 0, L.b.z + dir.z * 4); P.pos.y = heightAt(P.pos.x, P.pos.z);
        const n = normalAt(P.pos.x, P.pos.z); P.head = Math.atan2(n.x, n.z); P.riding = null;
      }
      return;
    }
    // a sped-up ride; hold jump (Space / A) to fast-forward to the top
    R.fast = (R.fast || 1) + ((inp && inp.jump ? 3 : 1) - (R.fast || 1)) * Math.min(1, dt * 4);
    L.boost = Math.min(10, 1 + (R.t < 0.02 ? R.t / 0.02 : 1) * 9) * R.fast;   // eases away from the station
    updateChairs(dt, L);
    const c = R.chair; R.t = c.t;
    const yaw = Math.atan2(L.b.x - L.a.x, L.b.z - L.a.z), p = along(L.up, c.t);
    p.x += Math.cos(yaw) * R.off - Math.sin(yaw) * 0.32; p.z -= Math.sin(yaw) * R.off + Math.cos(yaw) * 0.32; p.y -= CHAIR_DROP + 0.5;   // back in the seat
    P.pos.copy(p); P.head = yaw; P.vel.set(0, 0, 0);
    if (R.t >= 0.985) {
      L.boost = 1;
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
  // which trail you're on: the nearest centre line within that trail's own width, but where trails cross or merge
  // (Easy Street's switchbacks cut across most of the mountain) the one you're travelling along wins, and the
  // trail you were already on is kept until you're clearly off it
  let curTrail = null;
  const trailAt = (x, z, vx = 0, vz = 0, sticky = false) => {
    let best = null, bs = 1e9; const sp = Math.hypot(vx, vz);
    // first within each trail's width; if that finds none (open snow between two trails), the nearest within 10 m more
    for (const slack of [0, 10]) { if (best) break;
    for (const t of W.trails) {
      const half = t.g ? 14 : (HW[t.d] || 15) + 1;
      for (let i = 0; i < t.p.length - 1; i++) {
        const [ax, az] = t.p[i], [bx, bz] = t.p[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(x - ax - dx * u, z - az - dz * u);
        const keep = sticky && t === curTrail;
        if (d > half + slack + (keep ? 5 : 0)) continue;
        let s = d / half;
        if (sp > 2) s += 0.8 * (1 - Math.abs((vx * dx + vz * dz) / (sp * Math.sqrt(l2))));
        if (keep) s -= 0.45;
        if (s < bs) { bs = s; best = t; }
      }
    } }
    if (sticky) curTrail = best;
    return best;
  };
  let hudT = 0, lastTrail = '';
  function hud(dt) {
    const tj = $('t-jump'); if (tj && tj.offsetParent) { const c = Math.round(Math.min(1, P.charge / CHARGE) * 100); tj.style.background = c ? `conic-gradient(#f0b429 ${c}%, rgba(16,42,67,.72) 0)` : ''; }
    if (trickT > 0 && (trickT -= dt) <= 0.4) $('trick').classList.add('out');
    $('spd').textContent = Math.round(P.vel.length() * 2.237);
    hudT -= dt; if (flashT > 0 && (flashT -= dt) <= 0) $('prompt').hidden = true;
    if (hudT > 0) return; hudT = 0.25;
    $('alt').textContent = `${Math.round(((overview ? orb.target.y : P.pos.y) + G.hmin) * 3.281).toLocaleString()} ft`;
    let html;
    if (P.riding) html = `On the ${P.riding.L.name}`;
    else {
      const t = overview ? trailAt(orb.target.x, orb.target.z) : trailAt(P.pos.x, P.pos.z, P.vel.x, P.vel.z, true);
      if (t) { const st = status('trails', t.n); html = `${t.n}${st ? `<span class="st ${st === 'open' ? 'open' : 'closed'}">${st === 'open' ? 'Open' : 'Closed'}</span>` : ''}`; }
      else html = overview ? 'Cranmore Mountain' : 'In the trees';
    }
    if (html !== lastTrail) { $('trail').innerHTML = html; lastTrail = html; }
    if (overview) $('hint').textContent = usingPad ? 'Left stick fly · right stick turn and tilt · RT/LT zoom · A ski from here · Y whole mountain · View: back' : 'Drag to turn · right-drag or WASD to move · wheel or Q/E to zoom · arrows tilt · M back to skiing';
    else if (P.drive && P.drive.kind !== 'cat') $('hint').textContent = usingPad ? 'Stick steer and lean · RT throttle · LT brake · hold A stand (let go to pop) · hold RB crouch · Y get off' : 'A/D steer and lean · W throttle · S brake · hold Space stand (let go to pop) · hold Shift crouch · E get off';
    else $('hint').textContent = usingPad ? 'View: map · Stick steer · RT skate/tuck · LT brake · hold A, let go to jump · flips: push left stick ↑ / ↓ as you leave the lip (or RT / LT in the air) · stick spins · RB/LB grab · right stick: camera · B 180 · Y lift · X ski/board' : 'A/D steer · W skate/tuck · S brake · hold Space, let go to jump · in the air: A/D spin, W/S flip, Shift/G grab · Q 180 · E lift · M map · Esc/R menu';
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
  const exV = { px: 0, pz: 0, yaw: 0, pitch: 0, zoom: 0 }; let exA = true, exY = true;
  const camInvert = { x: localStorage.getItem('cranmore3d.invx') === '1', y: localStorage.getItem('cranmore3d.invy') === '1' };
  function closeOverview() {
    signs.forEach((s) => { s.sp.scale.set(3.2, 0.8, 1); s.sp.position.y = s.y + 2.6; });
    const tm = treeMeshes; [tm.trunk, tm.firSnow, tm.crown, tm.branch, tm.pine, tm.pineSnow, ...tm.fir].forEach((m) => (m.visible = true));
    updateTrees(P.pos.x, P.pos.z, true);
    $('spd').parentNode.querySelectorAll('b, span').forEach((el) => (el.style.display = ''));
  }
  function exploreInput(dt, inp) {
    const k = (...c) => c.some((x) => keys.has(x));
    const pan = 500 * dt;
    if (k('KeyW')) panBy(0, -pan); if (k('KeyS')) panBy(0, pan); if (k('KeyA')) panBy(-pan, 0); if (k('KeyD')) panBy(pan, 0);
    if (k('ArrowLeft')) orb.yaw += 1.2 * dt; if (k('ArrowRight')) orb.yaw -= 1.2 * dt;
    if (k('ArrowUp')) orb.pitch = Math.min(1.5, orb.pitch + dt); if (k('ArrowDown')) orb.pitch = Math.max(0.05, orb.pitch - dt);
    if (k('Equal', 'NumpadAdd', 'KeyE')) zoomBy(Math.exp(-1.5 * dt)); if (k('Minus', 'NumpadSubtract', 'KeyQ')) zoomBy(Math.exp(1.5 * dt));
    const g = inp.pad;
    if (g) {
      // like a drone or a map app: left stick flies over the ground (faster zoomed out), right stick circles and
      // tilts the view, triggers zoom (RT in, LT out), A drops you in to ski from the spot in the middle, Y shows the
      // whole mountain again; every move eases in and out, with a squared response for fine control
      const stick = (ix, iy) => { const x = g.axes[ix] || 0, y = g.axes[iy] || 0, m = Math.hypot(x, y); if (m < 0.15) return [0, 0]; const k = Math.pow(Math.min(1, (m - 0.15) / 0.85), 2) / m; return [x * k, y * k]; };
      const [lx, ly] = stick(0, 1), [rx, ry] = stick(2, 3), btn = (i) => !!(g.buttons[i] && g.buttons[i].pressed), tv = (i) => (g.buttons[i] ? g.buttons[i].value : 0);
      const e = exV, s = Math.min(1, dt * 8);
      e.px += (lx * 1.6 - e.px) * s; e.pz += (ly * 1.6 - e.pz) * s;
      e.yaw += (-rx * (camInvert.x ? -1 : 1) * 1.8 - e.yaw) * s; e.pitch += (-ry * (camInvert.y ? -1 : 1) * 1.1 - e.pitch) * s;
      e.zoom += ((tv(6) - tv(7) + (btn(13) ? 0.7 : 0) - (btn(12) ? 0.7 : 0)) * 1.6 - e.zoom) * s;
      panBy(e.px * pan, e.pz * pan); orb.yaw += e.yaw * dt; orb.pitch = Math.max(0.05, Math.min(1.5, orb.pitch + e.pitch * dt)); zoomBy(Math.exp(e.zoom * dt));
      if (btn(0) && !exA) { overview = 0; closeOverview(); const t = orb.target; placeAtSafe(t.x, t.z, orb.yaw + Math.PI); flash('Ski from here'); }
      if (btn(3) && !exY) { orb.target.set(80, heightAt(80, 0), 0); orb.yaw = Math.atan2(-1580, 250); orb.pitch = 0.42; orb.dist = 1750; }
      exA = btn(0); exY = btn(3);
    }
    // close in, the woods come back round where you're looking; the signs shrink to fit
    const near = orb.dist < 700, tm = treeMeshes;
    [tm.trunk, tm.firSnow, tm.crown, tm.branch, tm.pine, tm.pineSnow, ...tm.fir].forEach((m) => (m.visible = near));
    if (near) updateTrees(orb.target.x, orb.target.z);
    const sk = Math.max(1.5, Math.min(26, orb.dist / 70));
    signs.forEach((s) => { s.sp.scale.set(3.2 * sk, 0.8 * sk, 1); s.sp.position.y = s.y + 1.6 + sk * 0.85; });
  }
  const CAMS = [{ n: 'Chase camera', k: 1 }, { n: 'Close camera', k: 0.62 }, { n: 'Far camera', k: 1.75 }];
  let camMode = +(localStorage.getItem('cranmore3d.cam') || 0) % 3, camHeld = false;
  const camIn = { x: 0, y: 0, reset: false }; let camOrbit = 0, camTilt = 0, camOV = 0, camTV = 0, camIdle = 0; const camPivot = new THREE.Vector3();
  let camGround = null;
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
    camHead += d * Math.min(1, dt * 2.2);
    if (first) camHead = travel;
    // the orbit speeds up and slows down (no instant starts and stops); left alone for a few seconds while you're
    // moving, it swings back round behind you
    camOV += (camIn.x * (camInvert.x ? -1 : 1) * 3.2 - camOV) * Math.min(1, dt * 9); camTV += (-camIn.y * (camInvert.y ? -1 : 1) * 1.6 - camTV) * Math.min(1, dt * 9);
    camOrbit += camOV * dt; camTilt = Math.max(-0.35, Math.min(1.1, camTilt + camTV * dt));
    camIdle = Math.abs(camIn.x) + Math.abs(camIn.y) > 0.02 ? 0 : camIdle + dt;
    if (camIdle > 2.5 && sp > 3 && !P.riding) { camOrbit = Math.atan2(Math.sin(camOrbit), Math.cos(camOrbit)); camOrbit *= Math.exp(-dt * 1.4); camTilt *= Math.exp(-dt * 1.4); }
    if (camIn.reset) { camOrbit = 0; camTilt = 0; camOV = camTV = 0; camIn.reset = false; }
    // on a chair the camera comes in close from the rider's own side, a little ahead and just above the seat, so the
    // chair back, the hanger and the chairs behind don't come between you and the rider
    const onChair = P.riding && !P.riding.carpet, rs = onChair ? (Math.sign(P.riding.off) || 1) : 0;
    const big = P.drive && P.drive.kind === 'cat', back = onChair ? 4.2 : (big ? 13 : 7) + Math.min(4, sp * 0.12), up = onChair ? 0.5 : (big ? 5.5 : 2.8) + Math.min(2, sp * 0.05);
    const cz = onChair ? Math.min(1.3, CAMS[camMode].k) : CAMS[camMode].k, ch = camHead + camOrbit + (onChair ? rs * 2.0 : 0), tb = Math.cos(camTilt * 0.6), want = new THREE.Vector3(P.pos.x - Math.sin(ch) * back * cz * tb, 0, P.pos.z - Math.cos(ch) * back * cz * tb);
    want.y = Math.max(heightAt(want.x, want.z) + 1.5, P.pos.y + (up + camTilt * back * 0.6) * cz);
    // the camera sits on a sphere round a pivot that trails you smoothly, so orbiting swings it round you
    // instead of cutting across
    if (first) camPivot.copy(P.pos); else camPivot.lerp(P.pos, Math.min(1, dt * 6));
    want.sub(P.pos).add(camPivot); want.y = Math.max(want.y, heightAt(want.x, want.z) + 1.5);
    if (first) camPos.copy(want); else { const ky = Math.min(1, dt * 5), kx = Math.min(1, dt * 9); camPos.x += (want.x - camPos.x) * kx; camPos.z += (want.z - camPos.z) * kx; camPos.y += (want.y - camPos.y) * ky; }
    // never inside the hill: the ground under the camera, averaged over a few metres and eased, so it doesn't jump
    const gh = (heightAt(camPos.x, camPos.z) + heightAt(camPos.x + 2, camPos.z) + heightAt(camPos.x - 2, camPos.z) + heightAt(camPos.x, camPos.z + 2) + heightAt(camPos.x, camPos.z - 2)) / 5;
    camGround = first || camGround === null ? gh : camGround + (gh - camGround) * Math.min(1, dt * 6);
    camPos.y = Math.max(camPos.y, camGround + 1.2, heightAt(camPos.x, camPos.z) + 0.6);
    // on a lift (or stood still) the camera circles the rider; moving, it looks a little ahead of you
    const la = onChair || sp < 1 ? 0 : Math.max(0, 1 - Math.abs(Math.sin(camOrbit / 2)) * 1.6), look = P.pos.clone().add(new THREE.Vector3(Math.sin(ch) * 6 * la, onChair ? 0.6 : 1.2, Math.cos(ch) * 6 * la));
    if (first) camLook.copy(look); else { const kl = Math.min(1, dt * 7); camLook.x += (look.x - camLook.x) * kl; camLook.z += (look.z - camLook.z) * kl; camLook.y += (look.y - camLook.y) * Math.min(1, dt * 4); }
    camera.fov += ((62 + Math.min(14, sp * 0.4)) - camera.fov) * Math.min(1, dt * 2); camera.updateProjectionMatrix();
    camera.position.copy(camPos); camera.lookAt(camLook);
  }
  const _hv = new THREE.Vector3();
  const poseN = new THREE.Vector3(0, 1, 0);
  function poseRider(dt) {
    rider.position.copy(P.pos);
    let n;
    if (P.riding && !P.riding.carpet) n = new THREE.Vector3(0, 1, 0);
    else if (P.riding) { n = new THREE.Vector3(0, 1, 0); rider.position.y = P.pos.y; }
    else if (!P.air && !P.drive && !P.grind) { const fp = footprint(P.pos.x, P.pos.z, P.head + (P.skid || 0), sport === 'ski' ? 0.85 : 0.75); n = fp.n.clone(); rider.position.y = fp.y + 0.01; }
    else n = P.grind ? new THREE.Vector3(0, 1, 0) : normalAt(P.pos.x, P.pos.z);
    // ease the stance onto the new plane so crossing from one patch of snow to the next doesn't twitch
    poseN.lerp(n, Math.min(1, dt * 20)).normalize(); if (!P.riding && !P.drive) n = poseN.clone(); else poseN.copy(n);
    // stand on the slope, facing the way you point, leaning into the turn
    const yv = P.head + P.yawVis + (P.air ? 0 : P.skid), f = new THREE.Vector3(Math.sin(yv), 0, Math.cos(yv)); f.addScaledVector(n, -f.dot(n)).normalize();
    const r = new THREE.Vector3().crossVectors(n, f).normalize();
    rider.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, n, f));
    if (P.air && P.flip) {   // a flip turns you about your middle, not your feet
      const qf = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), P.flip);
      const off = new THREE.Vector3(0, 0.9, 0).sub(new THREE.Vector3(0, 0.9, 0).applyQuaternion(qf)).applyQuaternion(rider.quaternion);
      rider.position.add(off); rider.quaternion.multiply(qf);
    }
    const onCarpet = !!(P.riding && P.riding.carpet), onSled = !!(P.drive && P.drive.kind !== 'cat');
    const riding = (!!P.riding && !onCarpet) || !!P.drive, crash = P.crash > 0;
    if (crash && P.rag) {
      // down: laid out on the snow, rolling over sideways (or head over heels) about your middle as you tumble
      const R = P.rag, ng = normalAt(P.pos.x, P.pos.z), yaw = R.dir + R.yaw;
      const fr = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)); fr.addScaledVector(ng, -fr.dot(ng)).normalize();
      const rr = new THREE.Vector3().crossVectors(ng, fr).normalize();
      const qb = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(rr, ng, fr));
      let ql, lieH;
      if (R.mode === 'tumble') { ql = qb.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2 + R.roll)); lieH = 0.24 + 0.6 * Math.abs(Math.sin(R.roll)); }
      else { ql = qb.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), R.side * Math.PI / 2)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), R.roll * R.side)); lieH = 0.24; }
      const b = sat(R.t / 0.35), bb = b * b * (3 - 2 * b), q = rider.quaternion.clone().slerp(ql, bb);
      rider.quaternion.copy(q);
      rider.position.set(P.pos.x, heightAt(P.pos.x, P.pos.z), P.pos.z).addScaledVector(ng, 0.9 + (lieH - 0.9) * bb).sub(new THREE.Vector3(0, 0.9, 0).applyQuaternion(q));
    }
    if (P.drive) { const V = P.drive, seat = V.seat || (V.kind === 'sled' ? [0.86, -0.42] : [0.62, -0.35]); rider.position.copy(V.mesh.position).add(new THREE.Vector3(0, seat[0], seat[1]).applyQuaternion(V.mesh.quaternion)); rider.quaternion.copy(V.mesh.quaternion); }
    body.rotation.z = crash || riding ? 0 : P.lean * (sport === 'board' ? 0.8 : 1);
    body.getObjectByName('seat').visible = false;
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
        let l = Math.max(-1, Math.min(1, -P.lean / 0.4));
        if (P.skate > 0.2) l = (P.leg ? 0.75 : -0.75) * P.skate;
        const d = A.Scene.getClip().duration;
        pro.t = pro.t == null ? 0.13 : pro.t;
        pro.t += (0.13 + l * 0.55 - pro.t) * Math.min(1, dt * (P.skate > 0.2 ? 10 : 7));
        A.Scene.timeScale = 0; A.Scene.time = ((pro.t % d) + d) % d;
      } else {
        const w = { Idle: 1, Turn_Left: 0, Turn_Right: 0, Fall: 0 }, l = Math.max(-1, Math.min(1, -P.lean / 0.4));
        if (crash) { w.Idle = 0; w.Fall = 1; } else { w.Turn_Left = Math.max(0, l); w.Turn_Right = Math.max(0, -l); w.Idle = 1 - Math.abs(l); }
        for (const key in w) if (A[key]) { if (!A[key].isRunning()) A[key].play(); A[key].setEffectiveWeight(w[key]); }
        if (A.Turn_Left) A.Turn_Left.time = 0.5; if (A.Turn_Right) A.Turn_Right.time = 0.5;
      }
      const crouch = Math.min(1, Math.min(1, P.charge / CHARGE) * 0.9 + P.grabMix + P.comp * 0.8);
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
    if (person && person.cc) {
      // crouch: loading a jump sinks you lower the longer you hold it; landings and tucks fold you too
      const ch = Math.min(1, P.charge / CHARGE);
      const k = Math.min(1, 0.12 + 0.5 * ch + P.comp * 0.8);
      // skating, as the pros do it (a V2 skate): skis in a V, one leg drives out and back off an edged ski while the
      // other glides flat under the body; the pushing leg then lifts and comes back in; both poles plant as each push
      // begins and drive back through it
      const Tsk = P.skateDur || 0.45, ph = Math.min(1, Math.max(0, 1 - P.skateT / Tsk)), S = P.skate;
      const ext = ph < 0.55 ? Math.sin((ph / 0.55) * Math.PI / 2) : Math.cos(((ph - 0.55) / 0.45) * Math.PI / 2);
      const lift = ph > 0.55 ? Math.sin(((ph - 0.55) / 0.45) * Math.PI) * 0.1 : 0;
      const pushL = P.leg === 0;   // which leg drives this stroke
      const legs = { L: { out: 0, back: 0, lift: 0 }, R: { out: 0, back: 0, lift: 0 } }, pl = pushL ? legs.L : legs.R;
      pl.out = S * 0.34 * ext; pl.back = S * 0.16 * ext; pl.lift = S * lift;
      const swing = S ? Math.cos(Math.min(1, ph / 0.6) * Math.PI) : 0;   // 1: poles planted ahead; -1: pushed through
      const pole = S > 0.2 ? [0, 1].map((i) => new THREE.Vector3((i ? -1 : 1) * 0.1, -0.7 - 0.25 * Math.abs(swing), 0.55 * swing).normalize()) : null;
      // in the air: legs snap straight as you pop, then the knees come up (more in a flip or a fast spin) and reach
      // back down for the landing; the shoulders lead a spin and the head turns ahead to spot the landing; arms
      // pulled in to spin or flip fast, out wide to slow down and balance
      const air = P.air && !riding && !crash, sr = sat(Math.abs(P.spinRate) / 8.1), fr = sat(Math.abs(P.flipRate) / 6.25);
      let knees = 0;
      if (air) {
        const hAG = P.pos.y - heightAt(P.pos.x, P.pos.z);
        knees = P.popT > 0 ? 0 : sat(P.airT / 0.25) * (0.45 + 0.4 * fr + 0.15 * sr);
        if (P.vy < 0 && hAG < 1.4) knees *= 0.3 + 0.7 * sat((hAG - 0.2) / 1.2);
      }
      const hug = air ? Math.max(sr, fr) * (1 - P.grabMix) : 0;
      const spread = air ? (1 - hug) * 0.5 * (1 - P.grabMix) : P.recover ? 0.5 + 0.5 * Math.min(1, Math.abs(P.recover.bal)) : 0;
      const rag = crash && P.rag ? { t: P.rag.t, a: sat(P.vel.length() / 5) * (P.rag.rest > 0 ? 0 : 1), seed: P.rag.seed } : null;
      person.pose({ crouch: P.air ? 0.45 + 0.3 * P.grabMix : k + S * 0.25, tuck: P.tuck, grab: P.grabMix, lean: P.air || sport === 'board' ? 0 : P.lean, skid: P.air ? 0 : P.skid,
        load: P.air || crash ? 0 : ch, knees, twist: air ? Math.max(-1, Math.min(1, P.spinRate / 8.1)) * 0.5 : 0, hug, spread, flail: P.recover ? Math.min(1, Math.abs(P.recover.bal)) : 0, rag,
        sit: riding && !onSled ? 1 : 0, sled: onSled ? { lean: P.drive.lean || 0, stand: P.drive.stand || 0, crouch: P.drive.crouch || 0 } : null, fall: crash ? 1 : 0, board: sport === 'board', legs, swing: S * swing, pole,
        plant: P.plant && !P.air ? { sd: P.plant.i ? 'R' : 'L', k: Math.sin(Math.PI * (1 - P.plant.t / 0.42)) } : null });
      // the body rides over the gliding ski
      person.holder.position.x = S * (pushL ? -1 : 1) * 0.1 * ext; person.holder.rotation.z = S * (pushL ? 1 : -1) * 0.1 * ext;
      person.skate = { S, ext, pushL };
    }
    if (person && person.penguin) person.update(P, dt, riding, crash);
    if (person) {
      const A = person.A || {}, k = Math.min(1, 0.3 + 0.55 * P.tuck + Math.min(1, P.charge / CHARGE) * 0.6 + P.grabMix + P.comp * 0.8);
      const w = { idle: 0, land: 0, air: 0, sit: 0, fall: 0 };
      if (riding) w.sit = 1; else if (crash) w.fall = 1; else if (P.air && P.grabMix < 0.3) { w.air = 0.6; w.land = 0.4; } else { w.idle = 1 - k; w.land = k; }
      if (crash && !person.falling) { person.falling = true; A.fall && A.fall.reset().play(); }
      if (person.cc) for (const key in w) w[key] = 0;
      if (!crash) person.falling = false;
      for (const key in A) if (A[key]) A[key].setEffectiveWeight(w[key]);
      // a deeper crouch: hold the landing clip a little later into its compression as you tuck
      if (A.land) A.land.time = person.tc;
      if (person.mixer) person.mixer.update(dt);
      person.holder.position.y = riding ? (person.cc ? (onSled ? -(person.hipY || 0.9) + 0.42 * (P.drive.stand || 0) - 0.08 * (P.drive.crouch || 0) : -0.05) : 0.05) : 0;
      person.holder.position.x = onSled ? -0.22 * (P.drive.lean || 0) * (P.drive.stand || 0) : 0;
      if (person.cc && person.hipY == null) { person.holder.updateMatrixWorld(true); const hp = person.bone.Hip.getWorldPosition(new THREE.Vector3()); person.holder.worldToLocal(hp); person.hipY = hp.y; }
      // boot soles on the skis' top, not through them, however deep the crouch
      if (!riding && !person.penguin) {
        body.updateMatrixWorld(true);
        if (!person.low && person.cc && !P.air && !P.crash) {
          // the soles of both boots: the lowest vertices under each foot as the rider first stands
          const sides = [[], []]; person.holder.traverse((o) => { if (!o.isSkinnedMesh) return; const pa = o.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { o.getVertexPosition(i, _cv); _cv.applyMatrix4(o.matrixWorld); body.worldToLocal(_cv); if (_cv.y < 0.3) sides[_cv.x > 0 ? 0 : 1].push([_cv.y, o, i]); } });
          // every vertex near the bottom of each boot (the sole and its edges, so a rolled boot still finds its edge)
          person.low = [].concat(...sides.map((s) => { const m = Math.min(...s.map((a) => a[0])); return s.filter((a) => a[0] < m + 0.05).filter((a, j) => j % 2 === 0).map(([, o, i]) => [o, i]); }));
        }
        if (!person.low && !person.cc) { const all = []; person.holder.traverse((o) => { if (!o.isSkinnedMesh) return; const pa = o.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { o.getVertexPosition(i, _cv); _cv.applyMatrix4(o.matrixWorld); body.worldToLocal(_cv); all.push([_cv.y, o, i]); } }); all.sort((a, b) => a[0] - b[0]); person.low = all.slice(0, 150).map(([, o, i]) => [o, i]); }
        let lo = 1e9; for (const [o, i] of person.low || []) { o.getVertexPosition(i, _cv); _cv.applyMatrix4(o.matrixWorld); body.worldToLocal(_cv); lo = Math.min(lo, _cv.y); }
        // if the soles were measured in an odd moment (mid-trick, the skeleton not yet posed) they can come back
        // empty or nonsense: never trust that, measure again next frame and keep the rider on the skis meanwhile
        if (!isFinite(lo) || lo < -0.8 || lo > 0.8) { person.low = null; lo = 0.031 - (person.footY || 0); }
        person.footY = 0.031 - lo; person.holder.position.y = person.footY;
      }
      // skating: the body swings over the pushing leg, that ski angled out
      if (!person.cc) {
        const sw = P.skate * Math.sin((P.skateT / (sport === 'ski' ? 0.45 : 0.65)) * Math.PI) * (P.leg ? 1 : -1);
        person.holder.rotation.z = sw * 0.12; person.holder.position.x = sw * 0.08;
        if (body.userData.skis) body.userData.skis.forEach((sk, i) => (sk.rotation.y = P.skate * (i ? 0.32 : -0.32) * (P.leg === i ? 1 : 0.4)));
      }
      // skis under the boots
      const skis = body.userData.skis;
      const lost = P.rag && crash ? P.rag.lost : null;
      if (skis) skis.forEach((sk, i) => (sk.visible = !P.drive && !(lost && lost.ski[i])));
      if (skis && person.cc && !riding) {
        // each ski under its own boot: centred under the boot, lifted with it (the inside ski in a carve, the
        // pushing ski as it comes back in), in a V when skating, rolled onto its inside edge as a leg pushes
        body.updateMatrixWorld(true);
        const heel = [0, 1].map((i) => { person.feet[i].getWorldPosition(_hv); return body.worldToLocal(_hv.clone()); });
        const toe = [0, 1].map((i) => { person.toes[i].getWorldPosition(_hv); return body.worldToLocal(_hv.clone()); });
        const low = Math.min(heel[0].y, heel[1].y);
        const sk8 = person.skate || { S: 0, ext: 0, pushL: true };
        skis.forEach((sk, i) => {
          const mid = heel[i].clone().lerp(toe[i], 0.5);
          sk.position.set(mid.x, heel[i].y - low, mid.z - 0.09);
          const pushing = (i === 0) === sk8.pushL, sg = i ? -1 : 1;
          sk.rotation.set(0, sg * sk8.S * (pushing ? 0.42 : 0.22), -sg * (pushing ? sk8.S * 0.35 * sk8.ext : 0));
          if (crash) { sk.position.y = heel[i].y - 0.05; sk.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), toe[i].clone().sub(heel[i]).normalize()); }   // tumbling: on the boots whichever way they point
        });
      } else if (skis && person.feet[0]) skis.forEach((sk, i) => { person.feet[i].getWorldPosition(_hv); body.worldToLocal(_hv); sk.position.x += (Math.max(-0.2, Math.min(0.2, _hv.x)) - sk.position.x) * Math.min(1, dt * 20); });
      // the skis bend under load: the outside ski most in a carve, both in a hockey stop, both as you land
      if (skis) {
        const sp = P.vel.length(), carveLoad = Math.min(1, Math.abs(P.lean) / 0.45) * sat(sp / 12);
        skis.forEach((sk, i) => {
          const outside = P.lean > 0 ? i === 0 : i === 1;   // rolled toward the right foot: the left ski is on the outside
          const want = P.air ? -0.01 : 0.055 * carveLoad * (outside ? 1 : 0.45) + 0.05 * Math.min(1, Math.abs(P.skid) / 1.2) * sat(sp / 4) + 0.06 * P.comp;
          bendSki(sk, sk.userData.flex += (want - sk.userData.flex) * Math.min(1, dt * 14));
        });
      }
      // poles from the gloves to the snow, a little behind and outside
      const poles = body.userData.poles;
      if (poles && person.cc) {
        // the poles run through the fists, grip just above the index finger
        body.updateMatrixWorld(true);
        const bq = body.getWorldQuaternion(new THREE.Quaternion()).invert();
        poles.forEach((p, i) => {
          p.visible = !(lost && lost.pole[i]) && !P.drive && !usePro;
          const G = person.grip(i), d = G.d.clone().applyQuaternion(bq);
          const top = G.p.clone().addScaledVector(G.d, -0.07);
          let L = 1.2; const tip = top.clone().addScaledVector(G.d, L), under = heightAt(tip.x, tip.z) + 0.02 - tip.y;
          if (under > 0 && !riding && !crash) L = Math.max(0.5, L - under / Math.max(0.35, -G.d.y));   // the tip rests on the snow
          p.position.copy(body.worldToLocal(top));
          p.scale.set(1, L, 1);
          p.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d);
        });
      } else if (poles && person.hands[0]) {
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
    // ground contact, as foot IK does it: whatever the pose and lean, the lowest points of the skis or board rest on
    // the snow, never in it and never above it
    if (!riding && !P.air && !crash && !P.grind) {
      rider.updateMatrixWorld(true);
      const C = contactsFor(usePro ? pro : null);
      let gap = 1e9;
      for (const { o, idx } of C) for (const i of idx) {
        if (o.isSkinnedMesh) o.getVertexPosition(i, _cv); else _cv.fromBufferAttribute(o.geometry.attributes.position, i);
        _cv.applyMatrix4(o.matrixWorld); gap = Math.min(gap, _cv.y - heightAt(_cv.x, _cv.z));
      }
      if (gap < 1e8) { const want = -gap; P.lift += (want - P.lift) * Math.min(1, dt * 30); if (Math.abs(want - P.lift) > 0.25) P.lift = want; rider.position.y += P.lift; }
    } else P.lift = 0;
  }
  const _cv = new THREE.Vector3();
  // bend a ski: the middle stays on the snow and the tip and tail rise (reverse camber) by f metres at the ends
  function bendSki(sk, f) {
    const u = sk.userData; if (!u.geo) return;
    const a = u.geo.attributes.position, y0 = u.y0;
    for (let i = 0; i < a.count; i++) { const z = (y0[i * 3 + 2] - 0.06) / 0.86; a.array[i * 3 + 1] = y0[i * 3 + 1] + f * z * z; }
    a.needsUpdate = true; u.tip.position.y = f * 1.05;
  }
  // the vertices that can touch the snow: the gear's (classic rider), or the lowest hundred of a picked rider's
  // skinned mesh as she stands at first (her board or skis)
  function contactsFor(pro) {
    if (pro) {
      if (pro.contacts) return pro.contacts;
      pro.holder.updateMatrixWorld(true);
      const all = [];
      pro.holder.traverse((o) => { if (!o.isMesh) return; const pa = o.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { if (o.isSkinnedMesh) o.getVertexPosition(i, _cv); else _cv.fromBufferAttribute(pa, i); _cv.applyMatrix4(o.matrixWorld); all.push([_cv.y, o, i]); } });
      all.sort((a, b) => a[0] - b[0]);
      const by = new Map(); all.slice(0, 600).forEach(([, o, i]) => { if (!by.has(o)) by.set(o, []); by.get(o).push(i); });
      return (pro.contacts = [...by].map(([o, idx]) => ({ o, idx })));
    }
    if (body.userData.contacts) return body.userData.contacts;
    const out = []; const gear = body.getObjectByName('gear');
    gear.traverse((o) => { if (o.isMesh) out.push({ o, idx: [...Array(o.geometry.attributes.position.count).keys()] }); });
    return (body.userData.contacts = out);
  }

  const placeAtSafe = (x, z, head) => window.cranmore3d.placeAt(x, z, head);
  window.cranmore3d = { bear: () => bear, updateBear, camera, poseRider: (dt) => poseRider(dt), orb: () => orb, P, lifts, heightAt, normalAt, vehicles, scene, W: () => W, flash, trailAt, isSwitch, usingPad: () => usingPad, started: () => started,
    placeAt: (x, z, head) => { P.pos.set(x, heightAt(x, z), z); P.head = head; P.vel.set(0, 0, 0); P.air = false; P.crash = 0; P.riding = null; P.drive = null; if (rider) rider.visible = true; P.combo = { n: 0, pts: 0, t: 0 }; P.rag = null; P.grind = null; P.recover = null; clearGear(); updateTrees(x, z, true); first = true; },
    rider: () => rider, body: () => body, replay: () => replay, runs: () => runs, crowds: () => crowds, review: () => review, jsigns: () => jsigns, goMortons: () => mortons.go(), mortons: () => mortons, patrol: () => patrol, cond: () => cond, mogulAt: (x, z) => mogulAt(x, z), trails: () => W.trails, signs: () => signs.map((q) => [q.n, Math.round(q.sx), Math.round(q.sz)]), farTrees: () => farTrees, renderer, quality, night: () => night, skiers: () => skiers, sledRace: () => sledRace, goRace, sfx: () => sfx, goSledRace: () => { const h = sledRace.home; if (!h) return; const V = sledRace.sled; placeAtSafe(h.x - Math.cos(h.h) * 3, h.z + Math.sin(h.h) * 3, h.h); }, snap: () => { poseRider(0.016); updateCamera(0.016, true); }, treeHit,
    // tests: run the physics alone at 60 steps a second, return what happened
    sim: (n, keys = {}) => { const T = []; for (let i = 0; i < n; i++) { const inp = { steer: 0, tuck: 0, brake: 0, jump: false, lift: false, swap: false, reset: false, flip: false, map: false, ...keys }; step(1 / 60, inp); if (keys.world) { updateSkiers(1 / 60); updateBear(1 / 60); updateLoose(1 / 60); } T.push([+P.vel.length().toFixed(2), P.air ? 1 : 0, +(P.pos.y - heightAt(P.pos.x, P.pos.z)).toFixed(3), P.crash > 0 ? 1 : 0, +P.pos.x.toFixed(1), +P.pos.z.toFixed(1)]); } return T; } };   // for tests
  // ---- go
  let started = false, last = performance.now(), first = true;
  document.querySelectorAll('.choice[data-look]').forEach((x) => x.classList.toggle('on', x.dataset.look === look));
  document.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => { const g = b.dataset.sport ? 'sport' : 'look'; document.querySelectorAll(`.choice[data-${g}]`).forEach((x) => x.classList.toggle('on', x === b)); if (g === 'sport') sport = b.dataset.sport; else { look = b.dataset.look; localStorage.setItem('cranmore3d.look', look); } }));
  const go = $('go'); go.disabled = true;
  const begin = () => { if (go.disabled) return; $('menu').hidden = true; $('hud').hidden = false; buildRider(); startAtSummit(); first = true; started = true; if (!localStorage.getItem('cranmore3d.guide') && location.hash !== '#explore' && !navigator.webdriver) controlsGuide(true); };
  go.addEventListener('click', begin);
  // explore: the mountain alone, free camera, no skiing
  $('explore').addEventListener('click', () => { if (go.disabled) return; begin(); keys.add('KeyM'); setTimeout(() => keys.delete('KeyM'), 120); });
  load().then(() => {
    go.disabled = false; $('explore').disabled = false; $('loading').textContent = 'Ready. Press A on a controller, Enter, or tap the button.';
    // a view of the mountain behind the menu
    camera.position.set(-1400, 520, 300); camera.lookAt(0, 250, 0);
    if (location.hash === '#explore') $('explore').click();
  }).catch((e) => { $('loading').textContent = 'Could not load the mountain: ' + e.message; });
  addEventListener('keydown', (e) => {
    if (!started && e.code === 'Enter') begin();
    if (!started) return;
    if (e.code === 'Escape' || e.code === 'KeyR') { pauseMenu(!pause.open); e.preventDefault(); return; }
    if (!pause.open) return;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') { pause.sel = (pause.sel + 1) % PAUSE.length; renderPause(); }
    if (e.code === 'ArrowUp' || e.code === 'KeyW') { pause.sel = (pause.sel + PAUSE.length - 1) % PAUSE.length; renderPause(); }
    if (e.code === 'Enter' || e.code === 'Space') { PAUSE[pause.sel].f(); e.preventDefault(); }
  });
  // ---- the pause menu: Esc / R, Start on a controller, or the ❚❚ button: nothing happens until you choose
  const LOOKS = { bjorn: 'Bjorn', kira: 'Kira', penguin: 'Penguin 🐧', pro: 'Onirix (board)', classic: 'Classic' };
  const pause = { open: false, sel: 0, el: null };
  const setLook = (l) => { look = l; localStorage.setItem('cranmore3d.look', look); document.querySelectorAll('.choice[data-look]').forEach((x) => x.classList.toggle('on', x.dataset.look === look)); buildRider(); };
  // each item: its group, its name, and for a setting its current value (shown right-aligned, a muted pill; ← → or
  // a click steps it). t() keeps the old "Name: value ›" text for the controller's left/right stepping
  const it = (g, k, f, v, icon) => ({ g, k, v, icon, f, t: () => (v ? `${k}: ${v()} ›` : k) });
  const PAUSE = [
    it('', 'Resume', () => pauseMenu(false)),
    it('', 'Back to the summit', () => { pauseMenu(false); if (sledRace.on) endSledRace(); startAtSummit(); if (window.cranmoreMissions) window.cranmoreMissions.event('reset'); }, null, '⛰️'),
    it('', 'Instant replay', () => { pauseMenu(false); replay.start(); }, null, '▶'),
    it('Play', 'Missions and races', () => { pauseMenu(false); if (window.cranmoreMissions && window.cranmoreMissions.open) window.cranmoreMissions.open(); }, null, '🏆'),
    it('Play', 'Snowmobile race', () => { pauseMenu(false); goRace(); }, null, '🏁'),
    it('Play', 'Trail map', () => { pauseMenu(false); tmap.show(true); }, null, '🗺️'),
    it('Play', 'Explore the mountain', () => { pauseMenu(false); keys.add('KeyM'); setTimeout(() => keys.delete('KeyM'), 120); }, null, '🔭'),
    it('Play', 'Trail review', () => { pauseMenu(false); review.show(true); }, null, '📝'),
    it('Rider', 'Ride as', () => { sport = sport === 'ski' ? 'board' : 'ski'; buildRider(); renderPause(); }, () => (sport === 'ski' ? 'Skier' : 'Snowboarder')),
    it('Rider', 'Rider', () => { const ks = Object.keys(LOOKS); setLook(ks[(ks.indexOf(look) + 1) % ks.length]); renderPause(); }, () => LOOKS[look] || look),
    it('Mountain', 'Time of day', () => { night.set(!night.on); renderPause(); }, () => (night.on ? 'Night 🌙' : 'Day')),
    it('Mountain', 'Snow', () => { cond.cycleS(); renderPause(); }, () => cond.labelS()),
    it('Mountain', 'Weather', () => { cond.cycleW(); renderPause(); }, () => cond.labelW()),
    it('Mountain', 'Moguls (Koessler, Split Decision)', () => { mogOn = !mogOn; localStorage.setItem('cranmore3d.moguls', mogOn ? '1' : '0'); MOGM.forEach((m) => (m.visible = mogOn)); renderPause(); }, () => (mogOn ? 'On' : 'Off')),
    it('Settings', 'Sound', () => { sfx.toggle(); renderPause(); }, () => (sfx.on ? 'On' : 'Off')),
    it('Settings', 'Graphics', () => { quality.cycle(); renderPause(); }, () => quality.label()),
    it('Settings', 'Screen shake at speed', () => { shakeOn = !shakeOn; localStorage.setItem('cranmore3d.shake', shakeOn ? '1' : '0'); renderPause(); }, () => (shakeOn ? 'On' : 'Off')),
    it('Settings', 'Controls', () => { pauseMenu(false); controlsGuide(true); }, null, '⌨️'),
    it('Controller', 'Test and settings', () => { pauseMenu(false); padTest.show(true); }, null, '🎮'),
    it('Controller', 'Vibration', () => { rumbleOn = !rumbleOn; localStorage.setItem('cranmore3d.rumble', rumbleOn ? 'on' : 'off'); if (rumbleOn && lastPad) rumble(lastPad, 200, 0.6); renderPause(); }, () => (rumbleOn ? 'On' : 'Off')),
    it('Controller', 'Stick dead zone', () => { padCfg.dead = (padCfg.dead + 1) % 3; savePad(); renderPause(); }, () => DZN[padCfg.dead]),
    it('Controller', 'Camera speed', () => { padCfg.cam = (padCfg.cam + 1) % 3; savePad(); renderPause(); }, () => CSN[padCfg.cam]),
    it('Controller', 'Camera up/down', () => { camInvert.y = !camInvert.y; localStorage.setItem('cranmore3d.invy', camInvert.y ? '1' : '0'); renderPause(); }, () => (camInvert.y ? 'Inverted' : 'Normal')),
    it('Controller', 'Camera left/right', () => { camInvert.x = !camInvert.x; localStorage.setItem('cranmore3d.invx', camInvert.x ? '1' : '0'); renderPause(); }, () => (camInvert.x ? 'Inverted' : 'Normal')),
    it('end', 'Main menu', () => { pauseMenu(false); $('menu').hidden = false; started = false; $('hud').hidden = true; }),
  ];
  let lastPad = null;
  function renderPause() {
    if (!pause.el) {
      const el = pause.el = document.createElement('div'); el.className = 'pmenu';
      el.innerHTML = '<div class="pm-card" role="dialog" aria-label="Paused"><div class="pm-head"><h2>Paused</h2><span class="pm-keys">Esc to resume</span></div><div class="pm-body"></div></div>';
      el.addEventListener('click', (e) => { const li = e.target.closest('[data-i]'); if (li) { pause.sel = +li.dataset.i; PAUSE[pause.sel].f(); } else if (e.target === el) pauseMenu(false); });
      document.body.appendChild(el);
    }
    let html = '', g = null;
    PAUSE.forEach((x, i) => {
      if (x.g !== g) { if (g !== null) html += '</div>'; g = x.g; html += `<div class="pm-grp pm-g-${g || 'top'}">${g && g !== 'end' ? `<h3>${g}</h3>` : ''}`; }
      const on = i === pause.sel ? ' on' : '', main = i === 0 ? ' pm-primary' : '';
      html += `<button type="button" data-i="${i}" class="pm-row${on}${main}${x.v ? ' pm-set' : ''}">${x.icon ? `<span class="pm-ic" aria-hidden="true">${x.icon}</span>` : ''}<span class="pm-k">${x.k}</span>${x.v ? `<span class="pm-v">${x.v()}</span><span class="pm-chev" aria-hidden="true">›</span>` : ''}</button>`;
    });
    pause.el.querySelector('.pm-body').innerHTML = html + '</div>';
  }
  const _rp = renderPause; renderPause = function () { _rp(); const li = pause.el && pause.el.querySelector(`[data-i="${pause.sel}"]`); if (li) li.scrollIntoView({ block: 'nearest' }); };
  function pauseMenu(on) { pause.open = on; if (on) { pause.sel = 0; renderPause(); } if (pause.el) pause.el.classList.toggle('show', on); }
  // ---- the controls, drawn: a first-run card (and Pause › Controls) with the controller, keyboard and touch layouts
  const guide = { open: false, el: null, i: 0, tab(d) { this.i = (this.i + d + 3) % 3; this.draw(); }, draw() {
    this.el.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', +b.dataset.tab === this.i));
    this.el.querySelectorAll('[data-pane]').forEach((p) => (p.hidden = +p.dataset.pane !== this.i));
  } };
  const PAD_SVG = (() => {
    // the pad drawn at (190..570), labels in columns either side with leader lines to each control
    const L = (x1, y1, x2, y2, t, anchor) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#9fb3c8" stroke-width="1.5"/><text x="${x2 + (anchor === 'end' ? -6 : 6)}" y="${y2 + 4}" text-anchor="${anchor}">${t}</text>`;
    return `<svg viewBox="-120 0 1000 320" class="padsvg" aria-label="Controller layout">
    <g transform="translate(100,40)">
    <path d="M150 70 Q280 50 410 70 Q470 78 490 130 L520 230 Q530 275 490 280 Q455 283 430 240 L400 200 Q280 190 160 200 L130 240 Q105 283 70 280 Q30 275 40 230 L70 130 Q90 78 150 70Z" fill="#1f2d3d" stroke="#0b1622" stroke-width="3"/>
    <rect x="110" y="40" width="80" height="22" rx="10" fill="#3b4b5e"/><rect x="370" y="40" width="80" height="22" rx="10" fill="#3b4b5e"/>
    <rect x="120" y="22" width="60" height="16" rx="7" fill="#566b82"/><rect x="380" y="22" width="60" height="16" rx="7" fill="#566b82"/>
    <circle cx="170" cy="125" r="28" fill="#3b4b5e"/><circle cx="170" cy="125" r="17" fill="#566b82"/>
    <circle cx="350" cy="185" r="26" fill="#3b4b5e"/><circle cx="350" cy="185" r="15" fill="#566b82"/>
    <g fill="#3b4b5e"><rect x="200" y="172" width="16" height="44" rx="3"/><rect x="186" y="186" width="44" height="16" rx="3"/></g>
    <circle cx="410" cy="150" r="13" fill="#2e8b57"/><circle cx="436" cy="125" r="13" fill="#c0392b"/><circle cx="384" cy="125" r="13" fill="#2f6fb5"/><circle cx="410" cy="100" r="13" fill="#d4a017"/>
    <g fill="#fff" font-size="12" font-weight="700" text-anchor="middle" font-family="system-ui"><text x="410" y="154">A</text><text x="436" y="129">B</text><text x="384" y="129">X</text><text x="410" y="104">Y</text></g>
    <circle cx="255" cy="118" r="8" fill="#566b82"/><circle cx="305" cy="118" r="8" fill="#566b82"/>
    </g>
    <g font-family="system-ui" font-size="15" fill="#102a43" font-weight="600">
      ${L(250, 70, 90, 20, 'LT brake · backflip', 'end')}${L(250, 92, 90, 48, 'LB tail grab', 'end')}
      ${L(270, 165, 90, 110, 'Left stick: steer · spin', 'end')}${L(308, 235, 90, 240, 'D-pad ↑ missions · ↓ replay', 'end')}${L(355, 158, 90, 175, 'View: map', 'end')}
      ${L(510, 70, 670, 20, 'RT skate · tuck · flip', 'start')}${L(510, 92, 670, 48, 'RB grab', 'start')}
      ${L(510, 140, 670, 90, 'Y lift · drive', 'start')}${L(536, 165, 670, 120, 'B 180 · back', 'start')}${L(510, 190, 670, 150, 'A jump (hold, let go)', 'start')}
      ${L(484, 165, 670, 180, 'X ski ⇄ board', 'start')}${L(405, 158, 670, 210, 'Menu: pause', 'start')}${L(450, 240, 670, 260, 'Right stick: camera', 'start')}
    </g></svg>`;
  })();
  function controlsGuide(on) {
    if (!guide.el) {
      const el = guide.el = document.createElement('div'); el.className = 'guide';
      const row = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
      el.innerHTML = `<div class="gcard"><h2>How to ride</h2>
        <div class="gtabs"><button data-tab="0">🎮 Controller</button><button data-tab="1">⌨️ Keyboard</button><button data-tab="2">📱 Touch</button></div>
        <div data-pane="0">${PAD_SVG}<p class="gsub">Hold A to crouch and load a jump; let go at the lip to pop. In the air: stick ← → spins, RT/LT flip, RB/LB grab. Steer against a wobble to save a landing.</p></div>
        <div data-pane="1"><table class="gkeys">${row('Steer · spin in the air', 'A / D or ← →')}${row('Skate (slow) · tuck (fast) · front flip', 'W or ↑')}${row('Brake · hockey stop · backflip', 'S or ↓')}${row('Jump: hold to load, let go to pop', 'Space')}${row('Grab (in the air)', 'Shift / G')}${row('Ride backwards (180)', 'Q')}${row('Lift · snowmobile · groomer', 'E')}${row('Ski ⇄ snowboard', 'Tab')}${row('Camera distance', 'C')}${row('Mountain map · free camera', 'M')}${row('Missions and races', 'J')}${row('Trail map (you are here)', 'N')}${row('Instant replay', 'V')}${row('Pause', 'Esc or R')}</table></div>
        <div data-pane="2"><table class="gkeys">${row('Steer (a stick appears under your thumb)', 'Drag on the left half')}${row('Tuck / skate · brake', 'Push the stick up · pull it down')}${row('Camera', 'Drag on the right half')}${row('Jump', 'Hold Jump, let go to pop')}${row('Grab', 'Grab (in the air)')}${row('Lift · snowmobile', 'Ride button when it shows')}${row('Map', 'Map')}${row('Pause and settings', '❚❚')}</table></div>
        <button class="go gok">Let's ride (A · Enter)</button></div>`;
      el.addEventListener('click', (e) => { const t = e.target.closest('[data-tab]'); if (t) { guide.i = +t.dataset.tab; guide.draw(); } else if (e.target.closest('.gok') || e.target === el) controlsGuide(false); });
      document.body.appendChild(el);
      addEventListener('keydown', (e) => { if (!guide.open) return; if (e.code === 'Enter' || e.code === 'Escape' || e.code === 'Space') { controlsGuide(false); e.preventDefault(); e.stopPropagation(); } if (e.code === 'ArrowRight') guide.tab(1); if (e.code === 'ArrowLeft') guide.tab(-1); }, true);
    }
    guide.open = on; guide.el.style.display = on ? 'flex' : 'none';
    if (on) { guide.i = lastPad || (navigator.getGamepads && [...navigator.getGamepads()].some(Boolean)) ? 0 : COARSE ? 2 : 1; guide.draw(); }
    else localStorage.setItem('cranmore3d.guide', '1');
  }
  // a pause button for touch screens
  { const pb = document.createElement('button'); pb.textContent = '❚❚'; pb.setAttribute('aria-label', 'Pause'); pb.className = 'pausebtn'; pb.addEventListener('click', () => started && pauseMenu(!pause.open)); document.getElementById('hud').appendChild(pb); }
  // ---- other skiers: riders in all sorts of suits skiing the open trails, linking turns across them at their
  // own speed, top to bottom, then starting again somewhere else
  const SUITS = [
    { jacket: '#c8102e', accent: '#ffffff', pants: '#101418', boots: '#101418', gloves: '#101418' },
    { jacket: '#1d5fc4', accent: '#f2c94c', pants: '#22262c', boots: '#e8e8e8', gloves: '#22262c' },
    { jacket: '#13a3a8', accent: '#f6d743', pants: '#24313a', boots: '#f1f1f1', gloves: '#f6d743' },
    { jacket: '#f08c1a', accent: '#1d2b44', pants: '#1d2b44', boots: '#111111', gloves: '#111111' },
    { jacket: '#f1f3f6', accent: '#d6336c', pants: '#d6336c', boots: '#f1f3f6', gloves: '#d6336c' },
    { jacket: '#222831', accent: '#e84a5f', pants: '#393e46', boots: '#222222', gloves: '#e84a5f' },
    { jacket: '#5c946e', accent: '#f4d35e', pants: '#2e3a3f', boots: '#222222', gloves: '#2e3a3f' },
    { jacket: '#e2453c', accent: '#ffffff', pants: '#2a2f38', boots: '#ffffff', gloves: '#2a2f38' },
  ];
  const skiers = [];
  function trailRun() {
    const open = W.trails.filter((t) => !t.g && t.p.length > 4 && status('trails', t.n) !== 'closed');
    const pool = open.length ? open : W.trails.filter((t) => !t.g && t.p.length > 4);
    const t = pool[Math.floor(Math.random() * pool.length)];
    let p = t.p; if (heightAt(p[0][0], p[0][1]) < heightAt(p[p.length - 1][0], p[p.length - 1][1])) p = p.slice().reverse();
    const s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    return { p, s, L: s[s.length - 1], wide: t.d === 'beginner' ? 7 : t.d === 'advanced' || t.d === 'expert' ? 4 : 5.5 };
  }
  const runAt = (R, d) => { let i = 1; while (i < R.s.length - 1 && R.s[i] < d) i++; const f = Math.max(0, Math.min(1, (d - R.s[i - 1]) / (R.s[i] - R.s[i - 1] || 1)));
    const a = R.p[i - 1], b = R.p[i]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, Math.atan2(b[0] - a[0], b[1] - a[1])]; };
  function makeSkier(i) {
    const names = Object.keys(CC).filter((n) => CC[n]); if (!names.length || !window.CCRider) return null;
    const cc = window.CCRider.make(CC[names[i % names.length]], SUITS[i % SUITS.length]); if (!cc) return null;
    const g = new THREE.Group(), body = new THREE.Group(); g.add(body); body.add(cc.holder);
    const skiM = new THREE.MeshLambertMaterial({ color: ['#e12d39', '#1f2933', '#f0b429', '#2b6cb0'][i % 4] });
    const skiG = new THREE.BoxGeometry(0.085, 0.03, 1.72); skiG.translate(0, 0.015, 0.06);
    const skis = [0, 1].map(() => { const m = new THREE.Mesh(skiG, skiM); body.add(m); return m; });
    const poleG = new THREE.CylinderGeometry(0.011, 0.011, 1, 5); poleG.translate(0, -0.5, 0);
    const poles = [0, 1].map(() => { const m = new THREE.Mesh(poleG, new THREE.MeshLambertMaterial({ color: '#b7c0cb' })); body.add(m); return m; });
    g.traverse((o) => { if (o.isMesh) o.castShadow = SHADOWS; });
    scene.add(g);
    const S = { g, body, cc, skis, poles, R: null, d: 0, v: 0, vmax: 7 + Math.random() * 7, ph: Math.random() * 6, per: 2.2 + Math.random() * 1.6, lean: 0, head: 0, pose: 0, footY: null, off: 0 };
    startRun(S, true); return S;
  }
  function startRun(S, anywhere) {
    S.R = trailRun(); S.d = anywhere ? Math.random() * S.R.L * 0.8 : 0; S.v = anywhere ? S.vmax * 0.7 : 2; S.ph = Math.random() * 6;
  }
  const _sv = new THREE.Vector3();
  // ---- now and then a black bear (the Mount Washington Valley has plenty; they're out early and late in the
  // season) lopes across the slope ahead of you, from the woods on one side to the woods on the other
  const bear = { g: null, on: false, wait: 40 + Math.random() * 50, t: 0 };
  function makeBear() {
    const B = new THREE.Group(), fur = new THREE.MeshLambertMaterial({ color: '#1c1917' }), muz = new THREE.MeshLambertMaterial({ color: '#8a6a4a' });
    const ball = new THREE.SphereGeometry(1, 14, 10), el = (m, sx, sy, sz, x, y, z) => { const s = new THREE.Mesh(ball, m); s.scale.set(sx, sy, sz); s.position.set(x, y, z); s.castShadow = true; return s; };
    const body = new THREE.Group(); body.position.y = 0.78; B.add(body);
    body.add(el(fur, 0.42, 0.42, 0.78, 0, 0, 0), el(fur, 0.44, 0.46, 0.42, 0, 0.08, -0.38));   // body and the rump
    const head = new THREE.Group(); head.position.set(0, 0.1, 0.82); body.add(head);
    head.add(el(fur, 0.26, 0.24, 0.3, 0, 0, 0), el(muz, 0.12, 0.11, 0.17, 0, -0.06, 0.26), el(fur, 0.05, 0.04, 0.04, 0, -0.02, 0.42));
    [-1, 1].forEach((s) => head.add(el(fur, 0.08, 0.08, 0.05, s * 0.16, 0.2, -0.04)));
    const legs = [[0.24, 0.5], [-0.24, 0.5], [0.24, -0.5], [-0.24, -0.5]].map(([x, z]) => { const l = new THREE.Group(); l.position.set(x, 0.72, z); l.add(el(fur, 0.12, 0.38, 0.14, 0, -0.34, 0)); l.add(el(fur, 0.13, 0.07, 0.18, 0, -0.7, 0.05)); B.add(l); return l; });
    B.userData = { body, head, legs }; B.visible = false; scene.add(B); return B;
  }
  const _fr = new THREE.Frustum(), _fm = new THREE.Matrix4();
  function updateBear(dt) {
    if (!started || overview > 0.01) return;
    if (!bear.g) bear.g = makeBear();
    const B = bear.g;
    if (!bear.on) {
      bear.wait -= dt; if (bear.wait > 0 || P.riding || P.crash > 0) return;
      // start in the trees to one side of the trail ahead, heading across the fall line
      const sp = P.vel.length(), fwd = sp > 2 ? new THREE.Vector3(P.vel.x, 0, P.vel.z).normalize() : new THREE.Vector3(Math.sin(P.head), 0, Math.cos(P.head));
      const ahead = P.pos.clone().addScaledVector(fwd, 45 + sp * 3), n = normalAt(ahead.x, ahead.z), across = new THREE.Vector3(-n.z, 0, n.x).normalize();
      if (across.lengthSq() < 0.1) across.set(-fwd.z, 0, fwd.x);
      const side = Math.random() < 0.5 ? 1 : -1; bear.from = ahead.clone().addScaledVector(across, -side * 45); bear.dir = across.clone().multiplyScalar(side);
      bear.on = true; bear.t = 0; bear.d = 0; bear.charge = 0; bear.chaseT = 0; bear.tumble = 0; bear.hitT = 0; bear.seen = false; bear.v = 8 + Math.random() * 3; B.visible = true;
    }
    // knocked over: it rolls once across the snow (slowing), scrambles up and bolts
    const tum = bear.tumble || 0; if (tum > 0) bear.tumble = Math.max(0, tum - dt);
    bear.t += dt; const step = (tum > 0 ? bear.v * 0.35 : bear.v) * dt; bear.d = (bear.d || 0) + step; const d = bear.d;
    // chased, it runs away from you (turning gradually, as an animal does), and keeps running as long as you follow
    if (!bear.pos) bear.pos = bear.from.clone();
    const away = new THREE.Vector3(bear.pos.x - P.pos.x, 0, bear.pos.z - P.pos.z), gap = away.length();
    // followed slowly and closely, it has had enough: it wheels round and lunges at you (a bluff charge that
    // knocks you flat if it reaches you), then turns and makes off
    const psp = Math.hypot(P.vel.x, P.vel.z), toB = away.clone().multiplyScalar(-1 / (gap || 1));
    const following = gap < 24 && psp > 0.5 && psp < 7 && !P.drive && !P.riding && P.crash <= 0 && (P.vel.x * -toB.x + P.vel.z * -toB.z) / (psp || 1) > 0.4;
    bear.chaseT = following ? (bear.chaseT || 0) + dt : Math.min(bear.chaseT || 0, 0) + (bear.chaseT < 0 ? dt : 0);
    if (!bear.charge && bear.chaseT > 1.2 && !tum) { bear.charge = 3; bear.chaseT = -8; flash('🐻 The bear turns on you!'); sfx.play('crash', 0.5, 0.5); }
    if (bear.charge > 0) {
      bear.charge -= dt; { const a0 = Math.atan2(bear.dir.x, bear.dir.z), a1 = Math.atan2(toB.x, toB.z); let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; const a = a0 + Math.sign(da) * Math.min(Math.abs(da), dt * 9); bear.dir.set(Math.sin(a), 0, Math.cos(a)); } bear.v = Math.abs(Math.atan2(bear.dir.x, bear.dir.z) - Math.atan2(toB.x, toB.z)) < 0.5 ? 12.5 : 3;
      if (gap < 1.8 && P.crash <= 0) { bear.charge = 0; P.vel.set(-toB.x * 7, 0, -toB.z * 7); P.vy = 3; wipeout(9, 'The bear got you! 🐻'); if (lastPad) rumble(lastPad, 500, 1); bear.hitT = 3; }
      if (bear.charge <= 0) { bear.charge = 0; bear.dir.copy(away.normalize()); bear.v = 12; }
    } else if (gap < 40 && gap > 0.1 && !tum) { away.normalize(); bear.dir.lerp(away, Math.min(1, dt * 1.6 * (1 - gap / 40))).setY(0).normalize(); bear.v = Math.min(14, bear.v + dt * 1.5); }
    bear.pos.addScaledVector(bear.dir, step);
    const p = bear.pos.clone(); p.y = heightAt(p.x, p.z);
    B.position.copy(p); B.rotation.set(0, Math.atan2(bear.dir.x, bear.dir.z), 0);
    if (tum > 0) { const k = 1 - tum / 1.1; B.rotateZ(bear.rollSide * k * Math.PI * 2); B.position.y += Math.sin(k * Math.PI) * 0.5; }
    // a lope: the back end and the front end rise and fall in turn
    const ph = bear.t * bear.v * 0.9, U = B.userData;
    U.body.rotation.x = Math.sin(ph) * 0.12; U.body.position.y = 0.78 + Math.abs(Math.sin(ph)) * 0.12; U.head.rotation.x = -Math.sin(ph) * 0.15;
    U.legs.forEach((l, i) => { l.rotation.x = Math.sin(ph + (i < 2 ? 0 : Math.PI) + (i % 2) * 0.35) * 0.9; });
    if (Math.random() < 0.3) sprayAt(p, bear.dir.clone().multiplyScalar(bear.v * 0.3), 1.2, 0.25, 1);
    const dist = B.position.distanceTo(P.pos);
    if (!bear.seen && dist < 45) { bear.seen = true; flash('🐻 A black bear!'); if (window.cranmoreMissions) window.cranmoreMissions.event('bear'); }
    // running into it: on skis you go down hard, thrown the way it was running; on a snowmobile you hit 180 kg
    // of bear and stop short. Either way the bear rolls over, gets up and runs off faster. It bowls over skiers too
    const V = P.drive, hitR = V ? (V.kind === 'cat' ? 3.2 : 2) : 1.6;
    if (!tum && !bear.hitT && !bear.charge && dist < hitR && P.crash <= 0 && !P.riding) {
      bear.tumble = 1.1; bear.hitT = 3; bear.rollSide = Math.random() < 0.5 ? 1 : -1; sfx.play('crash', 1, 0.75); sprayAt(p, bear.dir.clone().multiplyScalar(4), 2, 0.5, 14);
      if (lastPad) rumble(lastPad, 450, 1);
      if (V) { V.vel.multiplyScalar(V.kind === 'cat' ? 0.5 : 0.25); flash('Bear! 🐻💥'); }
      else { P.vel.addScaledVector(bear.dir, bear.v * 0.5); P.vy = Math.max(P.vy || 0, 2.5); wipeout(P.vel.length() + 6, 'Bear! 🐻'); }
    }
    bear.hitT = Math.max(0, (bear.hitT || 0) - dt); if (tum > 0 && bear.tumble === 0) bear.v *= 1.4;
    skiers.forEach((S) => { if (!S.fall && S.g.visible && !tum && S.g.position.distanceTo(p) < 1.6) knockSkier(S, bear.dir.x * bear.v * 0.7, bear.dir.z * bear.v * 0.7, true); });
    // it only leaves once it's well away from you and out of sight: it never pops out of view in front of you
    if (d > 95) {
      _fr.setFromProjectionMatrix(_fm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const seen = _fr.containsPoint(B.position) && dist < 400;
      if ((dist > 150 && !seen) || dist > 600 || bear.t > 240) { bear.on = false; bear.pos = null; B.visible = false; bear.wait = 70 + Math.random() * 110; }
    }
  }
  function updateSkiers(dt) {
    if (!skiers.length) {
      if (!ccLoaded) return;
      for (let i = 0; i < (matchMedia('(pointer: coarse)').matches ? 12 : 26); i++) { const S = makeSkier(i); if (S) skiers.push(S); }
      return;
    }
    const cam = camera.position;
    const nOut = QL[quality.cur].skiers;
    skiers.forEach((S, k) => {
      const R = S.R;
      if (k >= nOut && !S.fall) { S.g.visible = false; return; }
      if (S.fall) { fallStep(S, dt); S.g.visible = true; return; }
      // along the trail with linked turns across it: speed builds with the pitch, eases through the turns
      S.ph += dt * Math.PI * 2 / S.per;
      const [x0, z0, h0] = runAt(R, S.d), [x1, z1] = runAt(R, Math.min(R.L, S.d + 6));
      const pitch = (heightAt(x0, z0) - heightAt(x1, z1)) / 6;
      S.v += (Math.min(S.vmax, 3 + pitch * 40) - S.v) * Math.min(1, dt * 0.8);
      S.d += S.v * dt;
      const off = Math.sin(S.ph) * R.wide, dOff = Math.cos(S.ph) * R.wide * Math.PI * 2 / S.per;   // across the trail, and how fast
      const x = x0 + Math.cos(h0) * off, z = z0 - Math.sin(h0) * off;
      // the direction actually travelled: down the trail plus across it
      const head = h0 + Math.atan2(dOff, Math.max(1, S.v));
      const turn = wrapA(head - S.head) / Math.max(1e-3, dt); S.head = head;
      S.lean += (Math.max(-0.6, Math.min(0.6, -turn * S.v * 0.09)) - S.lean) * Math.min(1, dt * 6);
      const fp = footprint(x, z, head); S.g.position.set(x, fp.y + 0.01, z);
      const f = new THREE.Vector3(Math.sin(head), 0, Math.cos(head)); f.addScaledVector(fp.n, -f.dot(fp.n)).normalize();
      const r = new THREE.Vector3().crossVectors(fp.n, f).normalize(); S.g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, fp.n, f));
      S.body.rotation.z = S.lean;
      skierHits(S, x, fp.y, z, head);
      if (S.fall) return;
      if (S.d >= R.L - 2) startRun(S, false);
      // pose the ones near enough to see; the far ones every so often
      const dist = _sv.set(x, fp.y, z).distanceTo(cam);
      S.g.visible = dist < 700;
      if (!S.g.visible || (dist > 90 && (frameN + k) % 8)) return;
      S.cc.pose({ crouch: 0.3 + 0.15 * Math.abs(S.lean), tuck: 0, lean: S.lean });
      const h = S.cc.holder; h.position.y = 0; S.body.updateMatrixWorld(true);
      if (S.footY === null) { let lo = 1e9; h.traverse((o) => { if (!o.isSkinnedMesh) return; const pa = o.geometry.attributes.position; for (let i = 0; i < pa.count; i += 3) { o.getVertexPosition(i, _cv); _cv.applyMatrix4(o.matrixWorld); S.body.worldToLocal(_cv); lo = Math.min(lo, _cv.y); } }); S.footY = 0.031 - lo; }
      h.position.y = S.footY; S.body.updateMatrixWorld(true);
      const heel = [0, 1].map((i) => S.body.worldToLocal(S.cc.feet[i].getWorldPosition(new THREE.Vector3())));
      const toe = [0, 1].map((i) => S.body.worldToLocal(S.cc.toes[i].getWorldPosition(new THREE.Vector3())));
      const low = Math.min(heel[0].y, heel[1].y);
      S.skis.forEach((sk, i) => { const m = heel[i].clone().lerp(toe[i], 0.5); sk.position.set(m.x, heel[i].y - low, m.z - 0.09); });
      const bq = S.body.getWorldQuaternion(new THREE.Quaternion()).invert();
      S.poles.forEach((pl, i) => { const G = S.cc.grip(i), d = G.d.clone().applyQuaternion(bq); pl.position.copy(S.body.worldToLocal(G.p.clone().addScaledVector(G.d, -0.07))); pl.scale.set(1, 1.15, 1); pl.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d); });
    });
  }
  let ccLoaded = false, frameN = 0;
  ccReady.then((p) => { if (p && Object.keys(CC).length) ccLoaded = true; });
  // ---- sound: real recordings from Freesound (all CC0, see sounds/CREDITS.txt), mixed live. Skis and board on
  // the snow: a slide loop that gets louder, brighter and quicker with speed and scrapes harder in a skid or a
  // hockey stop; wind that builds with speed and in the air; a snowmobile's two-stroke that revs with the throttle
  // and the speed (rivals' engines heard as they come near); the chairlift's hum and the clack over each tower;
  // landings, crashes and trees. Starts on your first click, tap or key (browsers' rule); Sound on/off in the menu
  const sfx = (() => {
    const FILES = ['slide', 'wind', 'engine', 'chairlift', 'tower', 'crash', 'tree', 'land', 'step', 'crowd', 'birds'];
    let ctx = null, master = null, buf = {}, loops = {}, on = localStorage.getItem('cranmore3d.sound') !== '0', towerNear = false, lastLeg = null, rev = 0;
    const start = () => {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ctx = new AC(); master = ctx.createGain(); master.gain.value = on ? 0.9 : 0; master.connect(ctx.destination);
      FILES.forEach((n) => fetch('sounds/' + n + '.mp3' + DV).then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a)).then((b) => { buf[n] = b; if (['slide', 'wind', 'engine', 'chairlift', 'crowd', 'birds'].includes(n)) mkLoop(n); }).catch(() => {}));
    };
    ['pointerdown', 'keydown', 'touchend'].forEach((e) => addEventListener(e, start, { passive: true }));
    // a looping layer: source → low-pass → gain → out, with its level, pitch and brightness steered every frame
    function mkLoop(n, key = n) {
      const s = ctx.createBufferSource(); s.buffer = buf[n]; s.loop = true; s.loopStart = 0.03; s.loopEnd = buf[n].duration - 0.03;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2000; const gn = ctx.createGain(); gn.gain.value = 0;
      s.connect(f); f.connect(gn); gn.connect(master); s.start(0, Math.random() * buf[n].duration * 0.8);
      loops[key] = { s, f, g: gn }; return loops[key];
    }
    const set = (key, gain, rate, freq) => {
      const L = loops[key]; if (!L) { if (key === 'rivals' && buf.engine) mkLoop('engine', 'rivals'); return; }
      const t = ctx.currentTime; L.g.gain.setTargetAtTime(gain, t, 0.08); if (rate) L.s.playbackRate.setTargetAtTime(rate, t, 0.1); if (freq) L.f.frequency.setTargetAtTime(freq, t, 0.08);
    };
    function play(n, vol = 1, rate = 1) {
      if (!ctx || !buf[n] || !on) return;
      const s = ctx.createBufferSource(); s.buffer = buf[n]; s.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
      const gn = ctx.createGain(); gn.gain.value = vol; s.connect(gn); gn.connect(master); s.start();
    }
    function update(dt) {
      if (!ctx) return;
      const sat1 = (v) => Math.max(0, Math.min(1, v));
      const V = P.drive, riding = P.riding, onSnow = !P.air && !riding && !V && !(P.crash > 0) && !overview;
      const sp = V ? V.v || 0 : Math.hypot(P.vel.x, P.vel.z);
      // the skis: louder and brighter with speed; a skid or a hockey stop scrapes
      const skid = sat1(Math.abs(P.skid || 0) * 1.6 + (P.brake || 0) * 0.4), carve = sat1(Math.abs(P.lean || 0) / 0.45);
      const board = sport === 'board';
      set('slide', onSnow ? Math.pow(sat1(sp / 16), 0.7) * (0.5 + 0.25 * carve) + skid * sat1(sp / 4) * 0.45 : P.crash > 0 && sp > 2 ? 0.35 : 0,
        (board ? 0.7 : 0.8) + sp / 45 + skid * 0.18, 900 + sp * 140 + skid * 3500 + carve * 800);
      // wind, building with speed (and in the air); a breath of it always
      const air = P.air ? 0.15 : 0;
      set('wind', overview ? 0.05 : 0.05 + Math.pow(sat1((sp - 4) / 34), 1.5) * 0.75 + air, 0.85 + sat1(sp / 40) * 0.5, 800 + sp * 120);
      // the engine: revs with throttle and speed, a deep burble when it idles
      if (V && V.kind !== 'cat') { const top = V.kind === 'race' ? 44 : 32; rev += (Math.max((lastThr || 0) * 0.75, sp / top) - rev) * Math.min(1, dt * 4); }
      else rev += (0.15 - rev) * Math.min(1, dt * 2);
      set('engine', V ? (V.kind === 'cat' ? 0.5 : 0.42 + 0.25 * rev) : 0, V ? (V.kind === 'cat' ? 0.55 + sp / 12 : 0.85 + 1.75 * rev) : 1, V ? 1800 + rev * 5000 : 1500);
      // rivals in the sled race: the nearest one's engine, fading with distance
      let nd = 1e9, nv = 0; if (sledRace.on) sledRace.bots.forEach((B) => { const d = B.pos.distanceTo(P.pos); if (d < nd) { nd = d; nv = B.v; } });
      set('rivals', nd < 90 ? 0.35 * Math.pow(1 - nd / 90, 1.5) : 0, 0.9 + 1.5 * sat1(nv / 36), 2500);
      // the chairlift: its hum while you ride, a clack as you pass each tower
      const onChair = riding && !riding.carpet;
      set('chairlift', onChair ? 0.5 : riding ? 0.12 : 0, 1, 6000);
      if (onChair && riding.L.towers) { const near = riding.L.towers.some((T) => Math.hypot(T.x - P.pos.x, T.z - P.pos.z) < 5); if (near && !towerNear) play('tower', 0.6); towerNear = near; }
      // skating: a crunch at each push
      if (onSnow && P.skate > 0.3 && P.leg !== lastLeg && lastLeg !== null) play('step', 0.35, board ? 0.9 : 1.1);
      lastLeg = P.leg;
      // the place: the murmur of the crowd round the base lodges and lift lines; chickadees in the quiet of the woods
      const bc = crowds.base, db = bc ? Math.hypot(camera.position.x - bc.x, camera.position.z - bc.z) : 1e9;
      set('crowd', overview ? 0 : (db < 260 ? 0.32 * Math.pow(1 - db / 260, 1.4) : 0) * (night.on ? 0.6 : 1), 1, 3000);
      const woods = !riding && !V && (!curTrail || curTrail.g);
      set('birds', !overview && !night.on && woods ? 0.22 * (1 - sat1(sp / 12)) : 0, 1, 7000);
    }
    let lastThr = 0;
    return { play, update, start, throttle: (t) => (lastThr = t), get on() { return on; },
      toggle() { on = !on; localStorage.setItem('cranmore3d.sound', on ? '1' : '0'); start(); if (master) master.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.05); } };
  })();
  // ---- the snow today, and the weather: from the live forecast for Cranmore (Open-Meteo), or picked in the menu.
  // Powder after a good fall of snow (slow and deep off the groomed trails, a big spray in the turns), firm and fast
  // after a freeze-thaw (the edges skitter), soft spring snow on a warm day, packed powder otherwise; and snow
  // falling, or fog, when it's snowing or murky out there now
  const SNOWS = { packed: 'Packed powder', powder: 'Powder day', firm: 'Firm and fast', spring: 'Spring snow' };
  const WX = { clear: 'Clear', snowing: 'Snowing', fog: 'Fog' };
  const cond = {
    live: { snow: 'packed', wx: 'clear', said: '' }, pickS: localStorage.getItem('cranmore3d.snow') || 'live', pickW: localStorage.getItem('cranmore3d.wx') || 'live',
    get snow() { return this.pickS === 'live' ? this.live.snow : this.pickS; },
    get wx() { return this.pickW === 'live' ? this.live.wx : this.pickW; },
    labelS() { return this.pickS === 'live' ? `Live (${SNOWS[this.live.snow]})` : SNOWS[this.pickS]; },
    labelW() { return this.pickW === 'live' ? `Live (${WX[this.live.wx]})` : WX[this.pickW]; },
    cycleS() { const o = ['live', ...Object.keys(SNOWS)]; this.pickS = o[(o.indexOf(this.pickS) + 1) % o.length]; localStorage.setItem('cranmore3d.snow', this.pickS); },
    cycleW() { const o = ['live', ...Object.keys(WX)]; this.pickW = o[(o.indexOf(this.pickW) + 1) % o.length]; localStorage.setItem('cranmore3d.wx', this.pickW); },
    // what the snow does where you are: groomed trail, glade (ungroomed) or the woods
    here() {
      const t = curTrail, sn = this.snow, groomed = t && !t.g && t.d !== 'freestyle', woods = !t;
      const r = { grip: 1, drag: 0, dragV: 0, spray: 1, rough: 0 };
      if (sn === 'powder') { if (!groomed) { r.drag = woods ? 1.6 : 1.1; r.dragV = 0.004; r.spray = 2.6; } else r.spray = 1.5; }
      else if (sn === 'firm') { if (groomed) { r.grip = 0.72; r.rough = 0.35; r.spray = 0.5; } else { r.grip = 0.85; r.rough = 0.6; } }
      else if (sn === 'spring') { r.drag = groomed ? 0.5 : 0.9; r.spray = 1.3; }
      if (!groomed && !woods) r.rough += 0.2;
      return r;
    },
  };
  fetch('https://api.open-meteo.com/v1/forecast?latitude=44.056&longitude=-71.106&current=temperature_2m,snowfall,visibility,weather_code&daily=snowfall_sum,temperature_2m_max,temperature_2m_min&past_days=2&forecast_days=1&timezone=America%2FNew_York')
    .then((r) => r.json()).then((j) => {
      const c = j.current || {}, d = j.daily || {}, fall = (d.snowfall_sum || []).reduce((a, b) => a + (b || 0), 0), mx = d.temperature_2m_max || [], mn = d.temperature_2m_min || [];
      const L = cond.live;
      if (fall >= 4) { L.snow = 'powder'; L.said = `${Math.round(fall)} cm of new snow in the last two days`; }
      else if ((c.temperature_2m || 0) > 2) { L.snow = 'spring'; L.said = `${Math.round(c.temperature_2m * 9 / 5 + 32)}°F: soft spring snow`; }
      else if (mx.slice(0, 2).some((t) => t > 1) && (mn[mn.length - 1] ?? 0) < -3) { L.snow = 'firm'; L.said = 'a freeze after a thaw: firm and fast'; }
      else { L.snow = 'packed'; L.said = `${Math.round((c.temperature_2m || 0) * 9 / 5 + 32)}°F, packed powder`; }
      const code = c.weather_code || 0;
      L.wx = (c.snowfall || 0) > 0 || (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'snowing' : (c.visibility || 1e5) < 2500 || code === 45 || code === 48 ? 'fog' : 'clear';
    }).catch(() => {});
  // falling snow: flakes in a box that travels with the camera, drifting down on the wind
  const flakes = (() => {
    const N = 5000, pos = new Float32Array(N * 3), B = 60;
    for (let i = 0; i < N; i++) pos.set([(Math.random() - 0.5) * B * 2, Math.random() * 40, (Math.random() - 0.5) * B * 2], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    const m = new THREE.PointsMaterial({ size: 0.32, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, sizeAttenuation: true, opacity: 0.9 });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.visible = false; scene.add(pts);
    let fogK = 0;
    return { update(dt) {
      const wx = cond.wx, on = wx === 'snowing' && !overview; pts.visible = on;
      fogK += ((wx === 'fog' ? 1 : wx === 'snowing' ? 0.45 : 0) - fogK) * Math.min(1, dt * 0.8);
      scene.fog.density = 0.000032 + fogK * (overview ? 0.00025 : 0.0022);
      if (!on) return;
      const cp = camera.position, a = g.attributes.position.array, t = performance.now() / 1000;
      for (let i = 0; i < N; i++) {
        let y = a[i * 3 + 1] - dt * (1.1 + (i % 7) * 0.12); if (y < 0) y += 40; a[i * 3 + 1] = y;
        a[i * 3] += dt * (0.8 + Math.sin(t * 0.7 + i) * 0.4); if (a[i * 3] > B) a[i * 3] -= 2 * B;
      }
      g.attributes.position.needsUpdate = true; pts.position.set(Math.round(cp.x / 4) * 4, cp.y - 20, Math.round(cp.z / 4) * 4);
    } };
  })();

  // ---- moguls: fields of bumps on Koessler and Split Decision, a staggered egg-crate of lumps about 5 m apart and
  // up to 0.6 m high, faded in at the trail's edges; drawn on a finer mesh than the mountain's and felt by the skis
  const MOG = [], MOGM = [];
  function buildMoguls() {
    const mat = new THREE.MeshLambertMaterial({ color: '#f4f7fb' });
    for (const [name, f0, f1] of [['Koessler', 0.35, 0.95], ['Split Decision', 0.2, 0.9]]) {
      const t = W.trails.filter((q) => q.n === name).sort((a, b) => b.p.length - a.p.length)[0]; if (!t) continue;
      const p = downhill(t.p), cum = [0]; for (let q = 1; q < p.length; q++) cum.push(cum[q - 1] + Math.hypot(p[q][0] - p[q - 1][0], p[q][1] - p[q - 1][1]));
      const L = cum[cum.length - 1], hw = (HW[t.d] || 13) - 2, m = { p, cum, s0: L * f0, s1: L * f1, hw, box: [1e9, 1e9, -1e9, -1e9] };
      p.forEach(([x, z]) => { m.box[0] = Math.min(m.box[0], x - hw); m.box[1] = Math.min(m.box[1], z - hw); m.box[2] = Math.max(m.box[2], x + hw); m.box[3] = Math.max(m.box[3], z + hw); });
      MOG.push(m);
      // the mesh: strips across the trail every 0.8 m down it
      const pos = [], idx = [], nu = Math.ceil((m.s1 - m.s0) / 0.8), nv = Math.ceil(hw * 2 / 0.8);
      for (let i = 0; i <= nu; i++) {
        const sv = m.s0 + (m.s1 - m.s0) * i / nu; let q = 1; while (q < p.length - 1 && cum[q] < sv) q++;
        const u = (sv - cum[q - 1]) / (cum[q] - cum[q - 1] || 1), ux = (p[q][0] - p[q - 1][0]) / (cum[q] - cum[q - 1] || 1), uz = (p[q][1] - p[q - 1][1]) / (cum[q] - cum[q - 1] || 1);
        const cx = p[q - 1][0] + (p[q][0] - p[q - 1][0]) * u, cz = p[q - 1][1] + (p[q][1] - p[q - 1][1]) * u;
        for (let j = 0; j <= nv; j++) { const v = -hw + 2 * hw * j / nv, x = cx - uz * v, z = cz + ux * v; pos.push(x, gridAt(x, z) + featAt(x, z) + mogulAt(x, z) + 0.03, z); }
      }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      let upn = 0; const nn = g.attributes.normal; for (let k = 0; k < nn.count; k++) upn += nn.getY(k);
      if (upn < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const tmp = ix[k]; ix[k] = ix[k + 2]; ix[k + 2] = tmp; } g.computeVertexNormals(); }
      const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.visible = mogOn; scene.add(mesh); MOGM.push(mesh);
    }
  }

  // ---- mission: Morton's 60 jump line. You start up the slope above the park, on the line, with room to build
  // speed; clear all four tabletops (land past each deck) in one run without a fall
  const mortons = (() => {
    const M = { active: false, got: new Set(), tables: [], start: null, up: 70 };
    function setup() {
      if (M.start) return true;
      const t = W.trails.filter((q) => q.n === "Morton's 60").sort((a, b) => b.p.length - a.p.length)[0]; if (!t) return false;
      const p = downhill(t.p), [x0, z0] = p[0], a1 = runPt(p, 12), dx = a1[2], dz = a1[3];
      // start up the fall line above the park's top (on the open slope it shares with North Slope)
      // as far up as the run-in stays on a trail and clear of trees (checked every 2 m, 3 m either side of the line)
      let best = [x0, z0]; for (let d = 2; d <= M.up; d += 2) { const x = x0 - dx * d, z = z0 - dz * d; if (!trailAt(x, z) || treeHit(x, z, 3) >= 0 || treeHit(x - dz * 3, z + dx * 3, 2) >= 0 || treeHit(x + dz * 3, z - dx * 3, 2) >= 0) break; best = [x, z]; }
      M.start = { x: best[0], z: best[1], h: Math.atan2(dx, dz) };
      // better: up the trail that feeds the park from above (North Slope), up to 250 m of run-in, for 60-70 mph
      let feed = null, fd = 1e9; W.trails.forEach((q) => { if (q.n === "Morton's 60" || q.g) return; q.p.forEach(([x, z], i) => { const d = Math.hypot(x - x0, z - z0); if (d < fd && d < 45) { fd = d; feed = q; } }); });
      if (feed) { const fp = downhill(feed.p); let k = 0, kd = 1e9; fp.forEach(([x, z], i) => { const d = Math.hypot(x - x0, z - z0); if (d < kd) { kd = d; k = i; } });
        let acc = 0, j = k; while (j > 0 && acc < 250) { acc += Math.hypot(fp[j][0] - fp[j - 1][0], fp[j][1] - fp[j - 1][1]); j--; }
        if (acc > 80 && j + 1 < fp.length) { M.start = { x: fp[j][0], z: fp[j][1], h: Math.atan2(fp[j + 1][0] - fp[j][0], fp[j + 1][1] - fp[j][1]), run: Math.round(acc), via: feed.n }; M.path = fp.slice(j, k + 1).concat(p); } }
      M.tables = FEAT.filter((f) => f.Ld > 5 && PARKS["Morton's 60"] && Math.hypot(f.cx - x0, f.cz - z0) < 400).slice(0, 4);
      return M.tables.length > 0;
    }
    M.go = () => {
      if (!setup()) return; if (sledRace.on) endSledRace(); if (P.drive) P.drive = null;
      placeAtSafe(M.start.x, M.start.z, M.start.h); M.active = true; M.got = new Set(); M.t = 0;
      flash(`Morton's 60 jump line: tuck down ${M.start.via || 'the slope'} and bear right into the park at full speed (60+ mph) · clear all ${M.tables.length} tabletops · hold jump, let go at each lip`);
    };
    // a landing: which table's landing did you come down on?
    M.landed = (grade) => {
      if (!M.active) return;
      if (grade === 'crash') return;
      // every tabletop between where you took off and where you came down counts: the one you launched off, and any
      // you sailed clean over at speed
      const from = M.takeoff || P.pos, n0 = M.got.size;
      M.tables.forEach((f, i) => { const uA = (from.x - f.x) * f.dx + (from.z - f.z) * f.dz, uB = (P.pos.x - f.x) * f.dx + (P.pos.z - f.z) * f.dz, v = -(P.pos.x - f.x) * f.dz + (P.pos.z - f.z) * f.dx, vA = -(from.x - f.x) * f.dz + (from.z - f.z) * f.dx;
        if (uA < 2.5 && uB > f.Ld - 3 && (Math.abs(v) < f.w / 2 + 8 || Math.abs(vA) < f.w / 2 + 3)) M.got.add(i); });
      if (M.got.size > n0) flash(`Jump line ${M.got.size}/${M.tables.length} ✓${M.got.size - n0 > 1 ? ` (cleared ${M.got.size - n0} at once!)` : ''}`);
      if (M.got.size >= M.tables.length) { M.active = false; flash("Morton's 60 jump line cleared! 🏆"); if (window.cranmoreMissions) window.cranmoreMissions.event('mortons', 1); }
    };
    // the park's speed checks: on the run-in to each of Morton's tabletops the snow is cut soft, so you come into
    // the lip at a speed that lands you on the landing (about 27 mph at most), however fast you arrived
    M.check = (dt) => {
      if (!M.speedCheck || !setup() || P.air || P.drive || P.riding) return;
      M.tables.forEach((f) => { const u = (P.pos.x - f.x) * f.dx + (P.pos.z - f.z) * f.dz, v = -(P.pos.x - f.x) * f.dz + (P.pos.z - f.z) * f.dx;
        if (u > -32 && u < -3 && Math.abs(v) < f.w / 2 + 3) { const sp = Math.hypot(P.vel.x, P.vel.z), cap = 12.2; if (sp > cap) { const k = Math.max(cap / sp, Math.exp(-dt * 2.2)); P.vel.x *= k; P.vel.z *= k; } } });
    };
    M.update = (dt) => {
      if (!M.active) return; M.t += dt;
      if (P.crash > 0) { M.active = false; setTimeout(() => flash("Fell on the jump line: Missions (J) › Morton's 60 to try again"), 1500); return; }
      const far = M.tables.length && Math.min(...M.tables.map((f) => Math.hypot(P.pos.x - f.cx, P.pos.z - f.cz))) > 160 && M.t > 8;
      if (P.riding || far) { M.active = false; if (M.got.size) flash(`Jump line: ${M.got.size}/${M.tables.length}`); }
    };
    return M;
  })();
  function mogulAt(x, z) {
    for (const m of MOG) {
      if (x < m.box[0] || z < m.box[1] || x > m.box[2] || z > m.box[3]) continue;
      // along and across the fall line
      let best = 1e9, s = 0, v = 0; const p = m.p;
      for (let q = 1; q < p.length; q++) {
        const [ax, az] = p[q - 1], [bx, bz] = p[q], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-6, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const px = ax + dx * u - x, pz = az + dz * u - z, d = px * px + pz * pz;
        if (d < best) { best = d; const l = Math.sqrt(l2); s = m.cum[q - 1] + u * l; v = ((x - ax) * -dz + (z - az) * dx) / l; }
      }
      if (s < m.s0 || s > m.s1 || Math.abs(v) > m.hw) continue;
      const row = Math.floor(s / 5.2), su = 0.5 - 0.5 * Math.cos(2 * Math.PI * s / 5.2), vv = v + (row % 2 ? 2.3 : 0), sv = 0.5 - 0.5 * Math.cos(2 * Math.PI * vv / 4.6);
      const edge = Math.min(1, (m.hw - Math.abs(v)) / 3, (s - m.s0) / 10, (m.s1 - s) / 10);
      return 0.62 * su * sv * edge * edge;
    }
    return 0;
  }

  // ---- the feel of speed: past about 45 mph the picture shudders a little (more on firm snow and moguls) and
  // streaks close in round the edges of the screen
  let shakeOn = localStorage.getItem('cranmore3d.shake') === '1';   // the speed shudder: off unless you want it
  // ---- how to flip: while you're in the air (your first dozen jumps, and always on the jump line) a tip shows the keys
  const airTip = (() => {
    const el = document.createElement('div'); el.className = 'airtip'; el.hidden = true; document.body.appendChild(el);
    let n = +(localStorage.getItem('cranmore3d.airs') || 0), was = false;
    return { update() {
      const on = P.air && P.airT > 0.12 && !P.drive && !overview && (n < 12 || mortons.active);
      if (on && !was) { n++; localStorage.setItem('cranmore3d.airs', n); el.innerHTML = usingPad ? '<b>In the air</b> push the left stick ↑ / ↓ as you take off (or RT / LT in the air) to front flip / backflip · stick ← → spin · RB/LB grab' : COARSE ? '<b>In the air</b> stick ↑ front flip · ↓ backflip · ← → spin · Grab button' : '<b>In the air</b> tap W front flip · tap S backflip · A / D spin · Shift / G grab'; }
      el.hidden = !on; was = on;
    } };
  })();
  const speedFx = (() => {
    const el = document.createElement('div'); el.className = 'speedfx'; document.body.appendChild(el);
    let k = 0;
    return { update(dt, sp, rough) {
      const want = !P.riding && !overview ? Math.max(0, Math.min(1, (sp - 20) / 16)) : 0;
      k += (want - k) * Math.min(1, dt * 3); el.style.opacity = (k * 0.85).toFixed(3);
      const sh = shakeOn ? (k * 0.012 + rough * Math.min(1, sp / 15) * 0.012) * (P.air ? 0.2 : 1) : 0;
      if (sh > 0.002) { const t = performance.now() / 1000; camera.position.x += Math.sin(t * 53) * sh; camera.position.y += Math.sin(t * 61 + 1) * sh; camera.rotation.z += Math.sin(t * 37) * sh * 0.05; }
    } };
  })();

  // ---- instant replay: the last ten seconds of you (every part of the rider, frame by frame), played back slowed
  // from two film angles; after a wipeout or a big air the offer comes up (V, D-pad ↓, or the Replay button)
  const replay = (() => {
    const F = 600; let nodes = [], buf = null, dtb = new Float32Array(F), head = 0, count = 0, who = null, play = null, offerT = 0;
    const btn = document.createElement('button'); btn.className = 'replaybtn'; btn.textContent = '▶ Replay'; btn.hidden = true; document.body.appendChild(btn);
    btn.addEventListener('click', () => start());
    const banner = document.createElement('div'); banner.className = 'replaybar'; banner.hidden = true; banner.textContent = 'REPLAY · any button to skip'; document.body.appendChild(banner);
    function reset() { nodes = []; rider.traverse((o) => nodes.push(o)); buf = new Float32Array(F * nodes.length * 7); head = 0; count = 0; who = rider; }
    function record(dt) {
      if (play || !rider || P.riding || overview) return;
      if (who !== rider) reset();
      const o = head * nodes.length * 7;
      nodes.forEach((n, i) => { const k = o + i * 7; buf[k] = n.position.x; buf[k + 1] = n.position.y; buf[k + 2] = n.position.z; buf[k + 3] = n.quaternion.x; buf[k + 4] = n.quaternion.y; buf[k + 5] = n.quaternion.z; buf[k + 6] = n.quaternion.w; });
      dtb[head] = dt; head = (head + 1) % F; count = Math.min(F, count + 1);
    }
    function apply(f) {
      const o = f * nodes.length * 7;
      nodes.forEach((n, i) => { const k = o + i * 7; n.position.set(buf[k], buf[k + 1], buf[k + 2]); n.quaternion.set(buf[k + 3], buf[k + 4], buf[k + 5], buf[k + 6]); });
    }
    function start(secs = 7) {
      if (play || count < 10 || !started) return;
      const at = (f) => { const k = f * nodes.length * 7; return new THREE.Vector3(buf[k], buf[k + 1], buf[k + 2]); };
      // back through the buffer as far as secs, but not past a jump (the summit, a reset)
      let n = 0, t = 0; while (n < count - 1 && t < secs) { const f0 = (head - 1 - n + F) % F, f1 = (f0 - 1 + F) % F; if (at(f0).distanceTo(at(f1)) > 15) break; t += dtb[f0]; n++; }
      const first = (head - n + F) % F;
      play = { first, n, i: 0, acc: 0, spot: null, look: at(first).add(new THREE.Vector3(0, 0.9, 0)), at };
      btn.hidden = true; banner.hidden = false; offerT = 0;
    }
    function stop() { if (!play) return; apply((head - 1 + F) % F); play = null; banner.hidden = true; first = true; }
    function step(dt) {
      if (!play) return false;
      play.acc += dt * 0.5;   // half speed
      while (play.i < play.n - 1 && play.acc >= dtb[(play.first + play.i) % F]) { play.acc -= dtb[(play.first + play.i) % F]; play.i++; }
      const f = (play.first + play.i) % F; apply(f);
      // a broadcast camera: set up beside the track a little ahead of the rider, and cut to a new spot ahead once
      // they've gone by
      const here = rider.position;
      if (!play.spot || play.spot.distanceTo(here) > 24) {
        const ahead = play.at((play.first + Math.min(play.n - 1, play.i + 80)) % F), dir = ahead.clone().sub(here).setY(0); if (dir.lengthSq() < 0.5) dir.set(Math.sin(P.head), 0, Math.cos(P.head)); dir.normalize();
        const sd = (play.cut = (play.cut || 0) + 1) % 2 ? 1 : -1;
        play.spot = ahead.clone().addScaledVector(new THREE.Vector3(dir.z, 0, -dir.x), 7 * sd).addScaledVector(dir, 4);
        play.spot.y = Math.max(heightAt(play.spot.x, play.spot.z) + 1.4, ahead.y + 1.1); play.look.copy(here).add(new THREE.Vector3(0, 0.9, 0));
      }
      camera.position.copy(play.spot); play.look.lerp(here.clone().add(new THREE.Vector3(0, 0.9, 0)), Math.min(1, dt * 8)); camera.lookAt(play.look);
      updateTrees(here.x, here.z);
      camera.fov += (38 - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix();
      if (play.i >= play.n - 1) stop();
      return true;
    }
    function offer() { offerT = 5; btn.hidden = false; }
    // the rider's path over the last secs, oldest first (the ski patrol follows it)
    function track(secs) { const out = []; let t = 0; for (let n = 0; n < count - 1 && t < secs; n++) { const f = (head - 1 - n + F) % F, k = f * nodes.length * 7; out.unshift(new THREE.Vector3(buf[k], buf[k + 1], buf[k + 2])); t += dtb[f]; } return out.filter((v, i, a) => i === 0 || v.distanceTo(a[i - 1]) > 0.5 || i === a.length - 1); }
    function tick(dt) { if (offerT > 0 && (offerT -= dt) <= 0) btn.hidden = true; }
    return { record, start, stop, step, offer, tick, track, get on() { return !!play; } };
  })();
  // ---- timed runs on every trail: start near a trail's top heading down and the clock runs until you reach its
  // foot; your best time on each is kept in this browser, and so is the run itself, which comes back as a see-through
  // ghost to race next time. In a terrain park the run is scored too: every trick point between its top and foot
  const runs = (() => {
    const el = document.createElement('div'); el.className = 'runclock'; el.hidden = true; document.body.appendChild(el);
    let R = null, info = null, ghost = null, lastPos = new THREE.Vector3();
    const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
    const best = (n) => +localStorage.getItem('cranmore3d.best.' + n) || 0;
    function trailsInfo() {
      if (info) return info; info = new Map();
      W.trails.forEach((t) => { if (t.p.length < 2) return; const p = downhill(t.p); let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
        const o = info.get(t.n); if (L > 120 && (!o || L > o.L)) info.set(t.n, { n: t.n, p, L, top: p[0], foot: p[p.length - 1], park: !!PARKS[t.n] }); });
      return info;
    }
    function ghostMesh() {
      const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: '#7fd4ff', transparent: true, opacity: 0.42, depthWrite: false });
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.75, 4, 8), m); body.position.y = 1.05; body.rotation.x = 0.35; g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), m); head.position.set(0, 1.62, 0.2); g.add(head);
      [-0.16, 0.16].forEach((x) => { const sk = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 1.7), m); sk.position.set(x, 0.03, 0.1); g.add(sk); const lg = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.5, 3, 6), m); lg.position.set(x, 0.42, 0.05); lg.rotation.x = -0.35; g.add(lg); });
      g.visible = false; scene.add(g); return g;
    }
    function start(T) {
      let path = null; try { path = JSON.parse(localStorage.getItem('cranmore3d.ghost.' + T.n) || 'null'); } catch (e) { /* none */ }
      R = { T, t: 0, rec: [], recT: 0, pts0: P.score || 0, off: 0, path };
      if (!ghost) ghost = ghostMesh(); ghost.visible = !!path;
      el.hidden = false; flash(`${T.n}: timed run${best(T.n) ? ` · best ${fmt(best(T.n))}` : ''}${path ? ' · race your ghost' : ''}`);
    }
    function stop() { R = null; el.hidden = true; if (ghost) ghost.visible = false; }
    function finish() {
      const T = R.T, t = R.t, b = best(T.n), pts = (P.score || 0) - R.pts0;
      let msg = `${T.n}: ${fmt(t)}`;
      if (!b || t < b) { localStorage.setItem('cranmore3d.best.' + T.n, t.toFixed(2)); try { localStorage.setItem('cranmore3d.ghost.' + T.n, JSON.stringify(R.rec)); } catch (e) { /* full */ } msg += b ? ` · new best! (was ${fmt(b)})` : ' · first run: your ghost is set'; }
      else msg += ` · best ${fmt(b)} (+${(t - b).toFixed(1)} s)`;
      if (T.park) { const pb = +localStorage.getItem('cranmore3d.park.' + T.n) || 0; if (pts > pb) localStorage.setItem('cranmore3d.park.' + T.n, pts); msg += ` · park score ${pts.toLocaleString()}${pts > pb && pb ? ' (best!)' : pb ? ` (best ${pb.toLocaleString()})` : ''}`; }
      flash(msg); if (window.cranmoreMissions) window.cranmoreMissions.event('run', T.n);
      stop();
    }
    function update(dt) {
      if (!W || overview || replay.on) return;
      const racing = (window.cranmoreMissions && window.cranmoreMissions.state && window.cranmoreMissions.state().race) || sledRace.on;
      const jumped = lastPos.distanceTo(P.pos) > 30; lastPos.copy(P.pos);
      if (R && (racing || P.riding || P.drive || jumped)) stop();
      if (!R) {
        if (racing || P.riding || P.drive || P.crash > 0 || !curTrail) return;
        const T = trailsInfo().get(curTrail.n), sp = P.vel.length(); if (!T || sp < 3) return;
        const d = Math.hypot(P.pos.x - T.top[0], P.pos.z - T.top[1]); if (d > 35) return;
        const [x1, z1] = T.p[Math.min(3, T.p.length - 1)], dn = (P.vel.x * (x1 - T.top[0]) + P.vel.z * (z1 - T.top[1])); if (dn <= 0) return;
        start(T); return;
      }
      R.t += dt; R.recT += dt;
      if (R.recT >= 0.1) { R.recT = 0; if (R.rec.length < 3000) R.rec.push([+R.t.toFixed(1), Math.round(P.pos.x * 10) / 10, Math.round(P.pos.z * 10) / 10]); }
      // wandered off onto another trail for good, or stopped a long while: the run's off
      R.off = curTrail && curTrail.n === R.T.n ? 0 : R.off + dt;
      if (R.off > 12 || (P.vel.length() < 0.5 && (R.still = (R.still || 0) + dt) > 20)) { flash(`${R.T.n}: run abandoned`); stop(); return; }
      if (P.vel.length() >= 0.5) R.still = 0;
      if (Math.hypot(P.pos.x - R.T.foot[0], P.pos.z - R.T.foot[1]) < 25) { finish(); return; }
      // the ghost, where your best run was at this moment
      let gap = '';
      if (R.path && R.path.length > 1) {
        const a = R.path; let i = 0; while (i < a.length - 2 && a[i + 1][0] < R.t) i++;
        const u = Math.max(0, Math.min(1, (R.t - a[i][0]) / ((a[i + 1][0] - a[i][0]) || 0.1))), x = a[i][1] + (a[i + 1][1] - a[i][1]) * u, z = a[i][2] + (a[i + 1][2] - a[i][2]) * u;
        ghost.position.set(x, heightAt(x, z), z); ghost.rotation.y = Math.atan2(a[i + 1][1] - a[i][1], a[i + 1][2] - a[i][2]); ghost.visible = R.t < a[a.length - 1][0];
        // ahead or behind: how long ago the ghost was where you are now
        let k = 0, bd = 1e9; for (let j = 0; j < a.length; j += 2) { const dd = (a[j][1] - P.pos.x) ** 2 + (a[j][2] - P.pos.z) ** 2; if (dd < bd) { bd = dd; k = j; } }
        if (bd < 900) { const dtg = R.t - a[k][0]; gap = ` <small class="${dtg > 0 ? 'behind' : 'ahead'}">${dtg > 0 ? '+' : '−'}${Math.abs(dtg).toFixed(1)}</small>`; }
      }
      el.innerHTML = `⏱ ${fmt(R.t)}${gap}${R.T.park ? ` <small>${((P.score || 0) - R.pts0).toLocaleString()} pts</small>` : ''}`;
    }
    return { update, stop, get on() { return !!R; } };
  })();
  // ---- people: lines of skiers waiting at the open lifts, a crowd out front of the base lodge, and skiers riding
  // the chairs (about two in five chairs going up carry someone). Simple figures, instanced, in all sorts of jackets
  const crowds = (() => {
    const JK = ['#c62828', '#1565c0', '#2e7d32', '#f9a825', '#6a1b9a', '#00838f', '#ef6c00', '#37474f', '#ad1457', '#4e342e', '#e0e0e0', '#283593'];
    const out = { base: null, stand: [], sit: [], seatsOf: new Map() };
    // the same Quaternius people as the rider (low-poly copies, about 1,800 triangles each), posed once and baked into
    // plain meshes so a whole lift line costs a few draw calls: the jacket part takes each person's colour
    const lo = new Promise((res) => {
      if (!THREE.GLTFLoader) return res(null);
      const L = new THREE.GLTFLoader(), get = (f) => new Promise((r) => L.load('people/' + f + DV, r, null, () => r(null)));
      Promise.all([get('man-lo.glb'), get('woman-lo.glb'), peopleReady]).then(([m, f]) => res(m && f && PEOPLE ? { m, f } : null));
    });
    const C = (h) => new THREE.Color(h);
    function bake(gl, clip, at, opts) {
      const sc = THREE.SkeletonUtils.clone(gl.scene), holder = new THREE.Group(); holder.add(sc);
      sc.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(sc), k = 1.74 / (bb.max.y - bb.min.y);
      sc.scale.multiplyScalar(k); sc.position.y = -bb.min.y * k + (opts.y || 0);
      const mixer = new THREE.AnimationMixer(sc), c = PEOPLE.clips[clip]; if (c) { mixer.clipAction(c).play(); mixer.update(at); }
      holder.updateMatrixWorld(true);
      const skin = opts.skin, jk = [], ot = [], jn = [], on = [], oc = [], v = new THREE.Vector3(), W = C('#ffffff');
      const COL = { skin: C(skin), pants: C(opts.pants), glove: C('#15191f'), boot: C('#39424e'), hat: C(opts.hat) };
      sc.traverse((o) => {
        if (!o.isSkinnedMesh || /Hair/.test(o.material.name)) return;
        const g = o.geometry, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, bones = o.skeleton.bones, idx = g.index ? g.index.array : [...Array(g.attributes.position.count).keys()];
        const part = (i) => { let best = 0, bw = -1; for (let q = 0; q < 4; q++) { const w = SW.getComponent(i, q); if (w > bw) { bw = w; best = SI.getComponent(i, q); } } const n = bones[best].name; return /^Head/.test(n) ? (/MI_Eyes/.test(o.material.name) ? 'eye' : 'skin') : /hand|thumb|index|middle|ring|pinky/.test(n) ? 'glove' : /foot|ball/.test(n) ? 'boot' : /pelvis|thigh|calf/.test(n) ? 'pants' : 'jacket'; };
        for (let t = 0; t < idx.length; t += 3) {
          const ps = [], kinds = [];
          for (let q = 0; q < 3; q++) { const i = idx[t + q]; o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); ps.push(v.x, v.y, v.z); kinds.push(part(i)); }
          const kd = kinds.sort()[1];
          if (kd === 'jacket') jk.push(...ps); else { ot.push(...ps); const cc = kd === 'eye' ? C('#222') : COL[kd]; for (let q = 0; q < 3; q++) oc.push(cc.r, cc.g, cc.b); }
        }
      });
      // a beanie over the head, and (on skis) skis under the boots and poles from the fists to the snow
      const bone = (n) => { const o = sc.getObjectByName(n); return o ? o.getWorldPosition(new THREE.Vector3()) : null; };
      const extra = (geo, col) => { const q = geo.toNonIndexed(); ot.push(...q.attributes.position.array); const c2 = C(col); for (let i = 0; i < q.attributes.position.count; i++) oc.push(c2.r, c2.g, c2.b); };
      const hd = bone('Head'); if (hd) extra(new THREE.SphereGeometry(0.125, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(hd.x, hd.y + 0.1, hd.z + 0.01), opts.hat);
      if (opts.skis) {
        ['l', 'r'].forEach((s) => { const f = bone('foot_' + s), h = bone('hand_' + s);
          if (f) extra(new THREE.BoxGeometry(0.09, 0.03, 1.7).translate(f.x, opts.skiY, f.z + 0.12), opts.ski);
          if (h) { const bot = new THREE.Vector3(h.x + (s === 'l' ? 0.1 : -0.1), opts.skiY, h.z + 0.2), dv = h.clone().sub(bot), len = dv.length(); extra(new THREE.CylinderGeometry(0.012, 0.012, len, 5).translate(0, len / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dv.normalize())).translate(bot.x, bot.y, bot.z), '#8a8f96'); }
        });
      }
      const mk = (arr, cols) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); if (cols) g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); g.computeVertexNormals(); return g; };
      return [mk(jk), mk(ot, oc)];
    }
    const mJ = new THREE.MeshLambertMaterial({ color: '#ffffff' }), mO = new THREE.MeshLambertMaterial({ vertexColors: true });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    const SK = ['#e0a98a', '#edbf9f', '#c68a64', '#8d5a3b', '#f1c9a8'], PN = ['#22303f', '#1b1b1b', '#3b3f46', '#4a5a6a', '#2c3e50'], HT = ['#1b1b1b', '#c62828', '#f0f0f0', '#1565c0', '#2e7d32', '#f9a825'];
    // variants: each sex in a couple of looks, so the crowd isn't all twins
    function variants(gl, clip, n, opts) { return [...Array(n)].map((_, i) => bake(gl, clip, 0.3 + i * 0.7, { ...opts, skin: SK[(i * 2 + (gl === LO.f ? 1 : 0)) % SK.length], pants: PN[(i * 3 + 1) % PN.length], hat: HT[(i * 5 + (gl === LO.f ? 2 : 0)) % HT.length] })); }
    let LO = null;
    function instanced(geos, spots, tag) {
      // spots: [matrix, colour]; spread over the variants round-robin
      const meshes = [];
      geos.forEach(([gj, go], vi) => {
        const mine = spots.filter((_, i) => i % geos.length === vi); const n = Math.max(1, mine.length);
        const J = new THREE.InstancedMesh(gj, mJ, n), O = new THREE.InstancedMesh(go, mO, n); J.count = O.count = mine.length;
        mine.forEach((sp, i) => { J.setMatrixAt(i, sp.m); O.setMatrixAt(i, sp.m); J.setColorAt(i, col.set(sp.c)); sp.ref = { J, O, i }; });
        J.frustumCulled = O.frustumCulled = false; J.castShadow = O.castShadow = SHADOWS && tag === 'stand';
        scene.add(J, O); meshes.push(J, O);
      });
      return meshes;
    }
    out.build = () => lo.then((L0) => {
      if (!L0) return; LO = L0;
      const stand = [...variants(LO.m, 'Idle_Loop', 2, { skis: true, skiY: 0.02, ski: '#c62828' }), ...variants(LO.f, 'Idle_Loop', 2, { skis: true, skiY: 0.02, ski: '#1565c0' })];
      const walk = [...variants(LO.m, 'Idle_Loop', 1, {}), ...variants(LO.f, 'Idle_Loop', 1, {})];
      const sit = [...variants(LO.m, 'Sitting_Idle_Loop', 2, { y: 0.05 }), ...variants(LO.f, 'Sitting_Idle_Loop', 2, { y: 0.05 })];
      const spots = [], loose = [];
      lifts.filter((L) => L.moving && !L.carpet && L.up).forEach((L) => {
        const d = L.b.clone().sub(L.a).setY(0).normalize(), sd = new THREE.Vector3(d.z, 0, -d.x);
        const n = 5 + Math.floor(Math.random() * 6);
        for (let i = 0; i < n; i++) { const row = Math.floor(i / 3), k = (i % 3) - 1, x = L.a.x - d.x * (7 + row * 2.2) + sd.x * k * 1.0 + (Math.random() - 0.5) * 0.3, z = L.a.z - d.z * (7 + row * 2.2) + sd.z * k * 1.0 + (Math.random() - 0.5) * 0.3; spots.push([x, z, Math.atan2(d.x, d.z) + (Math.random() - 0.5) * 0.4]); }
      });
      const bases = lifts.filter((L) => !L.carpet).map((L) => L.a); if (bases.length) out.base = bases.reduce((a, b) => a.clone().add(b), new THREE.Vector3()).multiplyScalar(1 / bases.length);
      const bl = (W.buildings || []).map((b) => { const xs = b.p.map((v) => v[0]), zs = b.p.map((v) => v[1]); return { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, a: (Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs)), r: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) / 2 }; })
        .filter((b) => out.base && Math.hypot(b.x - out.base.x, b.z - out.base.z) < 250).sort((a, b) => b.a - a.a)[0];
      if (bl) { const toward = out.base.clone().sub(new THREE.Vector3(bl.x, 0, bl.z)).setY(0).normalize();
        // little groups of two to four, chatting face to face
        for (let gI = 0; gI < 6; gI++) { const a = (Math.random() - 0.5) * 1.6, r = bl.r + 5 + Math.random() * 14, dir = toward.clone().applyAxisAngle(up, a), cx = bl.x + dir.x * r, cz = bl.z + dir.z * r, n = 2 + Math.floor(Math.random() * 3);
          for (let i = 0; i < n; i++) { const an = (i / n) * Math.PI * 2 + Math.random() * 0.4, x = cx + Math.sin(an) * 0.8, z = cz + Math.cos(an) * 0.8; if (treeHit(x, z, 0.8) < 0) loose.push([x, z, an + Math.PI]); } } }
      const toM = ([x, z, h], i) => { q.setFromAxisAngle(up, h); return { m: m4.clone().compose(new THREE.Vector3(x, heightAt(x, z), z), q, one), c: JK[(i * 5 + 3) % JK.length] }; };
      out.stand = [...instanced(stand, spots.map(toM), 'stand'), ...instanced(walk, loose.map(toM), 'stand')];
      // riders on the chairs going up: about two in five chairs carry someone
      const seatSpots = [];
      lifts.forEach((L) => { if (!L.moving || !L.chairs) return; L.chairs.forEach((c) => { if (!c.up || Math.random() > 0.4) return; const ns = c.seats || L.seats || 3, k = 1 + Math.floor(Math.random() * Math.min(ns, 3)); const pick = [...Array(ns).keys()].sort(() => Math.random() - 0.5).slice(0, k); const seats = pick.map((si) => { const sp = { off: (si - (ns - 1) / 2) * 0.52 * (ns > 2 ? 1 : 1.4), L, m: new THREE.Matrix4().makeScale(0, 0, 0), c: JK[(seatSpots.length * 7) % JK.length] }; seatSpots.push(sp); return sp; }); out.seatsOf.set(c, seats); }); });
      out.sit = instanced(sit, seatSpots, 'sit');
      lifts.forEach((L) => L.chairs && L.chairs.forEach((c) => { if (out.seatsOf.has(c)) out.place(c, along(L.up, c.t)); }));
      out.show(true);
    });
    const _o = new THREE.Vector3();
    out.place = (c, p) => {
      const seats = out.seatsOf.get(c); if (!seats || !p || !seats[0].ref) return;
      seats.forEach((st) => { const L = st.L, yaw = Math.atan2(L.b.x - L.a.x, L.b.z - L.a.z);
        if (P.riding && P.riding.chair === c && Math.abs(P.riding.off - st.off) < 0.3) m4.makeScale(0, 0, 0);
        else { _o.set(p.x + Math.cos(yaw) * st.off - Math.sin(yaw) * 0.32, p.y - CHAIR_DROP - 0.5, p.z - Math.sin(yaw) * st.off - Math.cos(yaw) * 0.32); q.setFromAxisAngle(up, yaw); m4.compose(_o, q, one); }
        st.ref.J.setMatrixAt(st.ref.i, m4); st.ref.O.setMatrixAt(st.ref.i, m4); });
      out.dirty = true;
    };
    out.flush = () => { if (out.dirty) { out.sit.forEach((im) => (im.instanceMatrix.needsUpdate = true)); out.dirty = false; } };
    out.show = (on) => { [...out.stand, ...out.sit].forEach((m) => (m.visible = on)); };
    return out;
  })();

  // ---- ski patrol: after a hard fall a patroller on a red snowmobile towing a rescue toboggan comes down your own
  // tracks, pulls up beside you, checks you're all right, and heads back up
  const patrol = (() => {
    let S = null, cool = 0;
    function mesh() {
      const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
      body.add(new THREE.Mesh(sledGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true })));
      sledReady.then((o) => { if (o) { body.clear(); body.add(o.clone()); } });
      const rd = sledRiderMesh('#c62828'); g.add(rd);
      const tob = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.32, 2.2), new THREE.MeshLambertMaterial({ color: '#c62828' })); tob.position.set(0, 0.2, -3.2); g.add(tob);
      const cr = new THREE.MeshBasicMaterial({ color: '#ffffff' }); const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.14), cr), c2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.5), cr); c1.position.set(0, 0.37, -3.2); c2.position.set(0, 0.37, -3.2); g.add(c1, c2);
      scene.add(g); return g;
    }
    function call(sp) {
      if (S || cool > 0 || P.drive || sledRace.on || !replay.track) return;
      const tr = replay.track(9); if (tr.length < 10) return;
      S = { g: mesh(), path: tr, d: 0, v: 0, state: 'in', t: 0 }; cool = 75;
      setTimeout(() => S && flash('Ski Patrol is on the way 🚑'), 1500);
    }
    function update(dt) {
      cool = Math.max(0, cool - dt); if (!S) return;
      const path = S.path, segL = (i) => path[i].distanceTo(path[i + 1]);
      const endD = (() => { let L = 0; for (let i = 0; i < path.length - 1; i++) L += segL(i); return L; })();
      const stopAt = Math.max(0, endD - 5);
      if (S.state === 'in') { S.v += (Math.min(9, (stopAt - S.d) * 0.8 + 1.5) - S.v) * Math.min(1, dt * 1.5); S.d += S.v * dt; if (S.d >= stopAt) { S.d = stopAt; S.state = 'wait'; S.t = 0; flash('Ski Patrol: you OK? 👍'); } }
      else if (S.state === 'wait') { if ((S.t += dt) > 4 && P.crash <= 0) { S.state = 'out'; flash('Ski Patrol: have a good one!'); } }
      else { S.v += (9 - S.v) * Math.min(1, dt); S.d -= S.v * dt; if (S.d <= 0) { scene.remove(S.g); S = null; return; } }
      // where along the path, and which way it's heading
      let d = S.d, i = 0; while (i < path.length - 2 && d > segL(i)) { d -= segL(i); i++; }
      const a = path[i], b = path[i + 1], u = Math.min(1, d / (segL(i) || 1)), x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u;
      const off = S.state === 'in' && S.d > stopAt - 12 ? Math.min(2.5, (S.d - (stopAt - 12)) * 0.25) : S.state === 'wait' ? 2.5 : 2.5;
      const dir = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize(), side = new THREE.Vector3(dir.z, 0, -dir.x);
      const px = x + side.x * off, pz = z + side.z * off, head = Math.atan2(dir.x, dir.z) + (S.state === 'out' ? Math.PI : 0);
      S.g.position.set(px, heightAt(px, pz), pz); S.g.rotation.set(0, head, 0);
    }
    return { call, update };
  })();

  // ---- the trail map: the whole mountain drawn flat as the trail maps are (from the base, looking up: the summit at
  // the top), every trail in its colour (closed ones faded), the lifts, and you. Tap a trail to go to its top
  const tmap = (() => {
    const el = document.createElement('div'); el.className = 'tmap'; el.hidden = true;
    el.innerHTML = '<div class="tcard"><div class="thead"><b>Cranmore trail map</b><span>tap a trail to go to its top · 🎮 stick picks a trail, Ⓐ go · N or Ⓑ to close</span><button class="tx">✕</button></div><canvas></canvas></div>';
    document.body.appendChild(el);
    const cv = el.querySelector('canvas'), g = cv.getContext('2d');
    const COL = { novice: '#2e9d4a', easy: '#2e9d4a', beginner: '#2e9d4a', intermediate: '#1f6fd6', advanced: '#111', expert: '#111', freestyle: '#f08c00' };
    let tf = null, hits = [];
    function layout() {
      const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, devicePixelRatio || 1); cv.width = w * dpr; cv.height = h * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; W.trails.forEach((t) => t.p.forEach(([x, z]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }));
      // screen x = z (south to the right, as you look up from the base), screen y = -x (the summit, east, at the top)
      const k = Math.min((w - 40) / (z1 - z0), (h - 40) / (x1 - x0));
      tf = { k, ox: (w - (z1 - z0) * k) / 2 - z0 * k, oy: (h - (x1 - x0) * k) / 2 + x1 * k };
    }
    const S2 = (x, z) => [tf.ox + z * tf.k, tf.oy - x * tf.k];
    function draw() {
      layout(); const w = cv.clientWidth, h = cv.clientHeight; hits = [];
      g.fillStyle = '#f3f6fa'; g.fillRect(0, 0, w, h);
      const st = (t) => status('trails', t.n);
      W.trails.forEach((t) => {
        const open = st(t) !== 'closed'; g.strokeStyle = COL[t.d] || '#1f6fd6'; g.globalAlpha = open ? 1 : 0.28; g.lineWidth = t.g ? 2 : 4; g.setLineDash(t.g ? [3, 4] : []); g.lineCap = 'round';
        g.beginPath(); t.p.forEach(([x, z], i) => { const [sx, sy] = S2(x, z); i ? g.lineTo(sx, sy) : g.moveTo(sx, sy); }); g.stroke();
        t.p.forEach(([x, z]) => hits.push([...S2(x, z), t]));
      });
      g.setLineDash([]); g.globalAlpha = 1;
      lifts.forEach((L) => { const [ax, ay] = S2(L.a.x, L.a.z), [bx2, by] = S2(L.b.x, L.b.z); g.strokeStyle = L.moving ? '#d93025' : '#9aa5b1'; g.lineWidth = 2; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx2, by); g.stroke(); g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(ax, ay, 3, 0, 7); g.arc(bx2, by, 3, 0, 7); g.fill(); });
      // names, along the longest piece of each trail
      g.font = '600 11px system-ui'; g.textAlign = 'center'; const done = new Set();
      W.trails.slice().sort((a, b) => b.p.length - a.p.length).forEach((t) => { if (done.has(t.n) || t.p.length < 3) return; done.add(t.n); const [x, z] = t.p[Math.floor(t.p.length / 2)], [sx, sy] = S2(x, z); g.fillStyle = 'rgba(255,255,255,.8)'; const tw = g.measureText(t.n).width; g.fillRect(sx - tw / 2 - 2, sy - 9, tw + 4, 13); g.fillStyle = st(t) === 'closed' ? '#8a96a3' : '#102a43'; g.fillText(t.n, sx, sy + 1); });
      if (pick >= 0) { const N = names(), nm = N[pick % N.length]; g.strokeStyle = '#ffd84a'; g.lineWidth = 9; g.globalAlpha = 0.85; W.trails.filter((t) => t.n === nm).forEach((t) => { g.beginPath(); t.p.forEach(([x, z], i) => { const [sx, sy] = S2(x, z); i ? g.lineTo(sx, sy) : g.moveTo(sx, sy); }); g.stroke(); }); g.globalAlpha = 1;
        const [sx, sy] = S2(...W.trails.find((t) => t.n === nm).p[0]); g.font = '800 14px system-ui'; const tw = g.measureText(nm).width; g.fillStyle = '#102a43'; g.fillRect(sx - tw / 2 - 8, sy - 30, tw + 16, 22); g.fillStyle = '#ffd84a'; g.fillText(nm + ' · Ⓐ go', sx, sy - 14); g.font = '600 11px system-ui'; }
      // you are here
      const [px, py] = S2(P.pos.x, P.pos.z), hd = P.head;
      g.fillStyle = 'rgba(240,140,0,.25)'; g.beginPath(); g.arc(px, py, 16, 0, 7); g.fill();
      g.save(); g.translate(px, py); g.rotate(Math.atan2(Math.sin(hd), -Math.cos(hd))); g.fillStyle = '#f08c00'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -10); g.lineTo(7, 7); g.lineTo(0, 3); g.lineTo(-7, 7); g.closePath(); g.fill(); g.stroke(); g.restore();
      g.font = '800 12px system-ui'; g.fillStyle = '#f08c00'; g.fillText('You are here', px, py - 20);
    }
    // with a controller: the stick or D-pad steps through the trails (the picked one drawn thick in yellow), A goes there
    let pick = -1; const names = () => [...new Set(W.trails.map((t) => t.n))].sort((a, b) => { const A = W.trails.find((t) => t.n === a), B2 = W.trails.find((t) => t.n === b); return S2(...A.p[0])[0] - S2(...B2.p[0])[0]; });
    function padPick(inp) {
      const N = names(); if (inp.nav) { if (pick < 0) { let bd = 1e9; N.forEach((n, i) => { const t = W.trails.find((q) => q.n === n), d = Math.hypot(t.p[0][0] - P.pos.x, t.p[0][1] - P.pos.z); if (d < bd) { bd = d; pick = i; } }); } else pick = (pick + (inp.nav === 'right' || inp.nav === 'down' ? 1 : N.length - 1)) % N.length; draw(); }
      if (inp.aNew && pick >= 0) goTo(W.trails.find((t) => t.n === N[pick]));
    }
    cv.addEventListener('click', (e) => {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, bd = 18 * 18;
      hits.forEach(([hx, hy, t]) => { const d = (hx - x) ** 2 + (hy - y) ** 2; if (d < bd) { bd = d; best = t; } });
      if (best) goTo(best);
    });
    function goTo(best) {
      const t = W.trails.filter((q) => q.n === best.n).sort((a, b) => b.p.length - a.p.length)[0], p = downhill(t.p), [x0, z0] = p[0], [x1, z1] = p[Math.min(2, p.length - 1)];
      show(false); if (sledRace.on) endSledRace(); if (overview) keys.add('KeyM'), setTimeout(() => keys.delete('KeyM'), 120);
      placeAtSafe ? placeAtSafe(x0, z0, Math.atan2(x1 - x0, z1 - z0)) : 0; flash(`${best.n}${st2(best) === 'closed' ? ' (closed today)' : ''}`);
    }
    const st2 = (t) => status('trails', t.n);
    el.querySelector('.tx').addEventListener('click', () => show(false));
    el.addEventListener('click', (e) => { if (e.target === el) show(false); });
    function show(on) { el.hidden = !on; tmap.open = on; if (on) { pick = -1; draw(); } }
    const tmap = { open: false, show, toggle: () => show(el.hidden), pad: padPick };
    return tmap;
  })();
  // ---- 🎮 the controller tester (like EBITDA Hero's): a pad that lights up every button as you press it, where each
  // stick sits (and the dead zone round it), how far each trigger is in, plus the settings and a vibration test
  const padTest = (() => {
    const el = document.createElement('div'); el.className = 'tmap padtest'; el.hidden = true;
    const B = (i, x, y, r, t, c) => `<circle data-b="${i}" cx="${x}" cy="${y}" r="${r}" fill="${c || '#3b4b5e'}"/>` + (t ? `<text x="${x}" y="${y + 4}" text-anchor="middle" fill="#fff" font-size="12" font-weight="700">${t}</text>` : '');
    el.innerHTML = `<div class="tcard ptcard"><div class="thead"><b>Controller</b><span id="ptname">No controller found: plug one in or press a button</span><button class="tx">✕</button></div>
      <svg viewBox="0 0 600 300" class="ptsvg" font-family="system-ui">
        <path d="M150 80 Q300 58 450 80 Q515 90 535 145 L565 245 Q575 292 530 296 Q492 298 468 252 L438 212 Q300 200 162 212 L132 252 Q108 298 70 296 Q25 292 35 245 L65 145 Q85 90 150 80Z" fill="#1f2d3d"/>
        <rect data-b="4" x="110" y="52" width="80" height="20" rx="9" fill="#3b4b5e"/><rect data-b="5" x="410" y="52" width="80" height="20" rx="9" fill="#3b4b5e"/>
        <rect x="120" y="14" width="60" height="34" rx="8" fill="#3b4b5e"/><rect id="lt" x="120" y="48" width="60" height="0" fill="#f0b429"/>
        <rect x="420" y="14" width="60" height="34" rx="8" fill="#3b4b5e"/><rect id="rt" x="420" y="48" width="60" height="0" fill="#f0b429"/>
        <text x="150" y="36" text-anchor="middle" fill="#fff" font-size="12" font-weight="700">LT</text><text x="450" y="36" text-anchor="middle" fill="#fff" font-size="12" font-weight="700">RT</text>
        <circle cx="170" cy="140" r="34" fill="#2a3a4c"/><circle id="ldz" cx="170" cy="140" r="6" fill="none" stroke="#6b7f95" stroke-dasharray="3 3"/>${B(10, 170, 140, 16, '', '#566b82')}
        <circle cx="380" cy="205" r="32" fill="#2a3a4c"/><circle id="rdz" cx="380" cy="205" r="6" fill="none" stroke="#6b7f95" stroke-dasharray="3 3"/>${B(11, 380, 205, 15, '', '#566b82')}
        <rect data-b="12" x="212" y="172" width="18" height="20" rx="3" fill="#3b4b5e"/><rect data-b="13" x="212" y="214" width="18" height="20" rx="3" fill="#3b4b5e"/>
        <rect data-b="14" x="190" y="194" width="20" height="18" rx="3" fill="#3b4b5e"/><rect data-b="15" x="232" y="194" width="20" height="18" rx="3" fill="#3b4b5e"/>
        ${B(0, 450, 170, 15, 'A', '#2e8b57')}${B(1, 480, 140, 15, 'B', '#c0392b')}${B(2, 420, 140, 15, 'X', '#2f6fb5')}${B(3, 450, 110, 15, 'Y', '#d4a017')}
        ${B(8, 265, 130, 10, '⧉')}${B(9, 335, 130, 10, '☰')}
      </svg>
      <ol class="ptset"></ol></div>`;
    document.body.appendChild(el);
    const svg = el.querySelector('svg'), setEl = el.querySelector('.ptset');
    let sel = 0, open = false;
    const rows = () => [
      { t: `Stick dead zone: ${DZN[padCfg.dead]} ›`, f: () => { padCfg.dead = (padCfg.dead + 1) % 3; savePad(); } },
      { t: `Camera speed: ${CSN[padCfg.cam]} ›`, f: () => { padCfg.cam = (padCfg.cam + 1) % 3; savePad(); } },
      { t: `Camera up/down: ${camInvert.y ? 'inverted' : 'normal'} ›`, f: () => { camInvert.y = !camInvert.y; localStorage.setItem('cranmore3d.invy', camInvert.y ? '1' : '0'); } },
      { t: `Camera left/right: ${camInvert.x ? 'inverted' : 'normal'} ›`, f: () => { camInvert.x = !camInvert.x; localStorage.setItem('cranmore3d.invx', camInvert.x ? '1' : '0'); } },
      { t: `Vibration: ${rumbleOn ? 'on' : 'off'} ›`, f: () => { rumbleOn = !rumbleOn; localStorage.setItem('cranmore3d.rumble', rumbleOn ? 'on' : 'off'); } },
      { t: 'Test vibration 📳', f: () => { const was = rumbleOn; rumbleOn = true; rumble(lastPad || mergePads([...navigator.getGamepads()].filter(Boolean)), 400, 0.8); rumbleOn = was; } },
      { t: 'Done (B)', f: () => show(false) },
    ];
    function draw() { setEl.innerHTML = rows().map((r, i) => `<li data-i="${i}" class="${i === sel ? 'on' : ''}">${r.t}</li>`).join(''); }
    setEl.addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) { sel = +li.dataset.i; rows()[sel].f(); draw(); } });
    el.querySelector('.tx').addEventListener('click', () => show(false));
    function show(on) { open = on; el.hidden = !on; if (on) { sel = 0; draw(); } }
    function update(inp) {
      const g = inp.raw, name = el.querySelector('#ptname');
      name.textContent = g ? (g.id || 'Controller').replace(/\(.*?\)/g, '').trim().slice(0, 60) + ' · press anything' : 'No controller found: plug one in or press a button';
      svg.querySelectorAll('[data-b]').forEach((n) => { const b = g && g.buttons[+n.dataset.b]; n.style.filter = b && (b.pressed || b.value > 0.5) ? 'brightness(2.2) drop-shadow(0 0 6px #ffd84a)' : ''; });
      const dz = (DEADZ[padCfg.dead] ?? 0.18) * 34; svg.querySelector('#ldz').setAttribute('r', dz); svg.querySelector('#rdz').setAttribute('r', dz * 32 / 34);
      const st = (i, id, cx, cy, R) => { const n = svg.querySelector(`[data-b="${id}"]`); n.setAttribute('cx', cx + (g ? g.axes[i] || 0 : 0) * R); n.setAttribute('cy', cy + (g ? g.axes[i + 1] || 0 : 0) * R); };
      st(0, 10, 170, 140, 20); st(2, 11, 380, 205, 18);
      const tr = (id, i) => { const v = g && g.buttons[i] ? g.buttons[i].value : 0, r = svg.querySelector(id); r.setAttribute('y', 48 - v * 34); r.setAttribute('height', v * 34); };
      tr('#lt', 6); tr('#rt', 7);
      if (inp.nav === 'down' || inp.nav === 'up') { sel = (sel + (inp.nav === 'down' ? 1 : rows().length - 1)) % rows().length; draw(); }
      if (inp.aNew || inp.nav === 'right' || inp.nav === 'left') { if (inp.aNew || /›$/.test(rows()[sel].t)) { rows()[sel].f(); if (open) draw(); } }
      if (inp.bNew) show(false);
    }
    return { show, update, get open() { return open; } };
  })();

  // ---- trail review: ski each trail and say whether it's right. A list of every trail; Ski it takes you to its top
  // with the mapped line painted on the snow; ✓ or ✗ (with what's wrong, and where you were) is kept in this browser,
  // and Copy report gives a text to paste back to whoever maintains the map
  const review = (() => {
    const KEY = 'cranmore3d.review'; let R; try { R = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { R = {}; }
    const save = () => localStorage.setItem(KEY, JSON.stringify(R));
    const names = () => [...new Set(W.trails.map((t) => t.n))].sort((a, b) => a.localeCompare(b));
    const el = document.createElement('div'); el.className = 'tmap review'; el.hidden = true; document.body.appendChild(el);
    const bar = document.createElement('div'); bar.className = 'revbar'; bar.hidden = true; document.body.appendChild(bar);
    let cur = null, line = null, sel = 0;
    const lonlat = (x, z) => { const KX = 111320 * Math.cos(W.center.lat * Math.PI / 180); return [(W.center.lat - z / 111320).toFixed(5), (W.center.lon + x / KX).toFixed(5)]; };
    const icon = (n) => (R[n] ? (R[n].ok ? '✅' : '❌') : '◻️');
    const DIFF = { novice: '🟢', easy: '🟢', beginner: '🟢', intermediate: '🟦', advanced: '◆', expert: '◆◆', freestyle: '🟧' };
    function list() {
      const N = names(), done = N.filter((n) => R[n]).length;
      el.innerHTML = `<div class="tcard revcard"><div class="thead"><b>Trail review</b><span>${done} of ${N.length} checked · pick a trail and ski it, then mark it</span><button class="tx">✕</button></div>
        <ol class="revlist">${N.map((n, i) => { const t = W.trails.find((q) => q.n === n); return `<li data-i="${i}" class="${i === sel ? 'on' : ''}"><span class="ri">${icon(n)}</span><span class="rn">${DIFF[t.d] || ''} ${n}${R[n] && R[n].note ? `<small>${R[n].why ? R[n].why + ': ' : ''}${R[n].note}</small>` : R[n] && R[n].why ? `<small>${R[n].why}</small>` : ''}</span><button data-ski="${i}">Ski it</button></li>`; }).join('')}</ol>
        <div class="revfoot"><button class="revcopy">📋 Copy report</button><button class="revnext">Next unchecked ▶</button><button class="revclear">Clear all</button></div></div>`;
      el.querySelector('.tx').onclick = () => show(false);
      el.querySelectorAll('[data-ski]').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); ski(N[+b.dataset.ski]); }));
      el.querySelectorAll('li[data-i]').forEach((li) => (li.onclick = () => { sel = +li.dataset.i; ski(N[sel]); }));
      el.querySelector('.revcopy').onclick = copy;
      el.querySelector('.revnext').onclick = () => { const n = N.find((q) => !R[q]); if (n) ski(n); };
      el.querySelector('.revclear').onclick = () => { if (confirm('Clear every mark?')) { R = {}; save(); list(); } };
      const on = el.querySelector('li.on'); if (on) on.scrollIntoView({ block: 'nearest' });
    }
    function paint(n) {
      if (line) { scene.remove(line); line.geometry.dispose(); line = null; }
      if (!n) return;
      const pos = [];
      W.trails.filter((t) => t.n === n).forEach((t) => { for (let i = 1; i < t.p.length; i++) { const [ax, az] = t.p[i - 1], [bx2, bz] = t.p[i], L = Math.hypot(bx2 - ax, bz - az), k = Math.max(1, Math.ceil(L / 3)); for (let j = 0; j < k; j++) { const u0 = j / k, u1 = (j + 1) / k, x0 = ax + (bx2 - ax) * u0, z0 = az + (bz - az) * u0, x1 = ax + (bx2 - ax) * u1, z1 = az + (bz - az) * u1, nx = -(z1 - z0), nz = x1 - x0, nl = Math.hypot(nx, nz) || 1, w = 0.35, ox = (nx / nl) * w, oz = (nz / nl) * w, y0 = heightAt(x0, z0) + 0.12, y1 = heightAt(x1, z1) + 0.12; pos.push(x0 - ox, y0, z0 - oz, x0 + ox, y0, z0 + oz, x1 + ox, y1, z1 + oz, x0 - ox, y0, z0 - oz, x1 + ox, y1, z1 + oz, x1 - ox, y1, z1 - oz); } } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      line = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ffd84a', side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false })); line.renderOrder = 2; scene.add(line);
    }
    function ski(n) {
      const t = W.trails.filter((q) => q.n === n).sort((a, b) => b.p.length - a.p.length)[0], p = downhill(t.p), [x0, z0] = p[0], [x1, z1] = p[Math.min(2, p.length - 1)];
      show(false); if (sledRace.on) endSledRace(); if (overview) { keys.add('KeyM'); setTimeout(() => keys.delete('KeyM'), 120); }
      placeAtSafe(x0, z0, Math.atan2(x1 - x0, z1 - z0)); cur = n; sel = names().indexOf(n); paint(n); drawBar();
    }
    function drawBar(form) {
      if (!cur) { bar.hidden = true; return; }
      bar.hidden = false; const N = names();
      bar.innerHTML = form ? `<b>What's wrong with ${cur}?</b><div class="revwhy">${['Wrong place', 'Wrong shape or route', 'Too wide', 'Too narrow', 'Too long / too short', 'Wrong difficulty', "Doesn't connect", 'Trees on it', 'Other'].map((w) => `<button data-why="${w}">${w}</button>`).join('')}</div><input class="revnote" placeholder="Say more (optional), e.g. it should stay left of the lift"><div><button class="revsave">Save ✗</button><button class="revcancel">Cancel</button></div>`
        : `<b>Reviewing ${cur}</b> <span>(${N.indexOf(cur) + 1}/${N.length}) · yellow line = where the map has it</span><button class="revok">✓ Accurate <kbd>1</kbd></button><button class="revbad">✗ Something's wrong <kbd>2</kbd></button><button class="revgo">Next ▶ <kbd>3</kbd></button><button class="revlist2">List <kbd>4</kbd></button><button class="revend">Done</button>`;
      if (form) {
        let why = ''; bar.querySelectorAll('[data-why]').forEach((b) => (b.onclick = () => { why = b.dataset.why; bar.querySelectorAll('[data-why]').forEach((x) => x.classList.toggle('on', x === b)); }));
        const inp = bar.querySelector('.revnote'); inp.addEventListener('keydown', (e) => e.stopPropagation()); inp.addEventListener('keyup', (e) => e.stopPropagation()); setTimeout(() => inp.focus(), 50);
        bar.querySelector('.revsave').onclick = () => mark(false, why, inp.value.trim());
        bar.querySelector('.revcancel').onclick = () => drawBar();
      } else {
        bar.querySelector('.revok').onclick = () => mark(true); bar.querySelector('.revbad').onclick = () => drawBar(true);
        bar.querySelector('.revgo').onclick = next; bar.querySelector('.revlist2').onclick = () => show(true); bar.querySelector('.revend').onclick = end;
      }
      review.form = !!form;
    }
    function mark(ok, why, note) {
      const [la, lo] = lonlat(P.pos.x, P.pos.z);
      R[cur] = ok ? { ok: true, t: Date.now() } : { ok: false, why: why || '', note: note || '', at: `${la}, ${lo}`, xz: [Math.round(P.pos.x), Math.round(P.pos.z)], t: Date.now() };
      save(); flash(`${cur}: ${ok ? '✓ accurate' : '✗ noted'}`); next();
    }
    function next() { const N = names(), i = N.indexOf(cur); const n = N.slice(i + 1).concat(N.slice(0, i)).find((q) => !R[q]) || N[(i + 1) % N.length]; ski(n); }
    function end() { cur = null; paint(null); drawBar(); }
    function copy() {
      const N = names(), bad = N.filter((n) => R[n] && !R[n].ok), ok = N.filter((n) => R[n] && R[n].ok), todo = N.filter((n) => !R[n]);
      const txt = `Cranmore 3D trail review (${new Date().toLocaleDateString()}): ${ok.length} right, ${bad.length} wrong, ${todo.length} not checked\n\nWrong:\n${bad.map((n) => `✗ ${n}: ${[R[n].why, R[n].note].filter(Boolean).join(': ') || '(no note)'} (at ${R[n].at}; game x,z ${R[n].xz.join(', ')})`).join('\n') || '(none)'}\n\nRight:\n${ok.map((n) => '✓ ' + n).join('\n') || '(none)'}\n\nNot checked:\n${todo.join(', ') || '(none)'}\n`;
      const done = () => flash('Report copied: paste it in the chat');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => fallback(txt)); else fallback(txt);
    }
    function fallback(txt) { const ta = document.createElement('textarea'); ta.value = txt; ta.className = 'revta'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); flash('Report copied: paste it in the chat'); } catch (e) { /* shown to copy by hand */ } setTimeout(() => ta.remove(), 15000); }
    function show(on) { el.hidden = !on; review.open = on; if (on) list(); }
    // keys while reviewing: 1 accurate, 2 wrong, 3 next, 4 list; on a controller D-pad ↑ accurate, ↓ wrong, → next
    addEventListener('keydown', (e) => {
      if (!cur || review.form || e.target.closest && e.target.closest('input,textarea')) return;
      if (e.code === 'Digit1') mark(true); else if (e.code === 'Digit2') drawBar(true); else if (e.code === 'Digit3') next(); else if (e.code === 'Digit4') show(true); else return;
      e.preventDefault();
    });
    function pad(inp) {
      if (review.open) { const N = names(); if (inp.nav === 'down' || inp.nav === 'up') { sel = (sel + (inp.nav === 'down' ? 1 : N.length - 1)) % N.length; list(); } if (inp.aNew) ski(N[sel]); if (inp.bNew) show(false); return true; }
      if (cur && !review.form) { if (inp.dUp) { mark(true); return true; } if (inp.dDown) { drawBar(true); return true; } if (inp.dRight) { next(); return true; } }
      return false;
    }
    const review = { open: false, form: false, show, pad, get on() { return !!cur; }, data: () => R, ski, copy };
    return review;
  })();

  // the highlight the controller moves round the start menu (the nearest button in the pushed direction)
  let menuFocus = null;
  function setMenuFocus(el) { if (menuFocus) menuFocus.classList.remove('padfocus'); menuFocus = el; if (el) { el.classList.add('padfocus'); el.scrollIntoView({ block: 'nearest' }); } }
  function spatial(from, list, dir) {
    const a = from.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
    let best = null, bc = 1e9;
    list.forEach((el) => { if (el === from) return; const b = el.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2, along = (bx - ax) * dx + (by - ay) * dy, side = Math.abs((bx - ax) * dy - (by - ay) * dx); if (along <= 4) return; const c = along + side * 2.2; if (c < bc) { bc = c; best = el; } });
    return best;
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (started && !pause.open) quality.tick((now - (frame.prev || now)) / 1000); frame.prev = now;
    const inp = readInput();
    if (inp.aNew || inp.start) sfx.start();   // a pad press may count as the page's first gesture
    if (!started) {
      const mb = [...document.querySelectorAll('#menu button')].filter((b) => b.offsetParent && !b.disabled);
      if (inp.nav && mb.length) { const cur = mb.includes(menuFocus) ? menuFocus : null; setMenuFocus(cur ? spatial(cur, mb, inp.nav) || cur : mb.find((b) => b.id === 'go') || mb[0]); }
      if (inp.aNew && menuFocus && mb.includes(menuFocus) && menuFocus.id !== 'go') menuFocus.click();
      else if (inp.aNew && !go.disabled) begin();
      if (inp.pad && inp.swap) { sport = 'board'; document.querySelectorAll('.choice[data-sport]').forEach((x) => x.classList.toggle('on', x.dataset.sport === 'board')); }
    } else {
      if (inp.start && P.crash <= 0 && false) startAtSummit();
      const sub = dt > 0.02 ? 2 : 1;
      if (inp.map && !mapHeld) {
        overview = overview ? 0 : 1;
        if (overview) { orb.target.set(80, heightAt(80, 0), 0); orb.yaw = Math.atan2(-1580, 250); orb.pitch = 0.42; orb.dist = 1750; exA = exY = true; }
        else closeOverview();
        $('spd').parentNode.querySelectorAll('b, span').forEach((e) => (e.style.display = overview ? 'none' : ''));
        $('prompt').hidden = true;
      }
      mapHeld = inp.map;
      if (document.body.classList.contains('explore') !== !!overview) { document.body.classList.toggle('explore', !!overview); $('t-map').textContent = overview ? 'Ski' : 'Map'; }
      if (inp.cam && !camHeld) { camMode = (camMode + 1) % 3; localStorage.setItem('cranmore3d.cam', camMode); flash(CAMS[camMode].n); }
      camHeld = inp.cam;
      if (window.cranmoreMissions && !overview && !pause.open) window.cranmoreMissions.update(dt, inp);
      if (inp.pad) lastPad = inp.pad;
      const nk = keys.has('KeyN'); if (nk && !frame.nHeld && !pause.open && !guide.open) tmap.toggle(); frame.nHeld = nk;
      if (tmap.open) { if (inp.bNew || inp.start) { tmap.show(false); inp.start = false; } else tmap.pad(inp); }
      if (padTest.open) { padTest.update(inp); inp.start = false; inp.aNew = inp.bNew = false; }
      if (!pause.open && review.pad(inp)) { inp.dUp = inp.dDown = false; inp.aNew = inp.bNew = false; inp.start = false; }
      if (guide.open) { if (inp.aNew || inp.bNew || inp.start) controlsGuide(false); else if (inp.dRight || inp.dLeft) guide.tab(inp.dRight ? 1 : -1); }
      else if (inp.start) pauseMenu(!pause.open);
      else if (pause.open) {
        if (inp.nav === 'down') { pause.sel = (pause.sel + 1) % PAUSE.length; renderPause(); }
        if (inp.nav === 'up') { pause.sel = (pause.sel + PAUSE.length - 1) % PAUSE.length; renderPause(); }
        if (inp.nav === 'left' || inp.nav === 'right') { const it = PAUSE[pause.sel]; if (/›$/.test(it.t())) it.f(); }
        if (inp.aNew) PAUSE[pause.sel].f(); else if (inp.bNew) pauseMenu(false);
      }
      const rk = keys.has('KeyV'); if (rk && !frame.vHeld && !pause.open) { if (replay.on) replay.stop(); else replay.start(); } frame.vHeld = rk;
      if (inp.dDown && !pause.open && !guide.open && !replay.on) replay.start();
      if (replay.on && (inp.aNew || inp.bNew || inp.start || keys.has('Space') || keys.has('Escape'))) { replay.stop(); inp.start = false; }
      replay.tick(dt);
      if (replay.on) { replay.step(dt); updateSpray(dt); flakes.update(dt); hud(dt); sfx.update(0); }
      else {
      if (pause.open || guide.open || tmap.open || padTest.open || review.open) { /* paused */ }
      else if (overview) exploreInput(dt, inp); else if (!(window.cranmoreMissions && window.cranmoreMissions.paused)) for (let i = 0; i < sub; i++) step(dt / sub, inp);
      if (!overview) updateTrees(P.pos.x, P.pos.z);
      poseRider(dt); updateCamera(dt, first); first = false; hud(dt); sfx.throttle(inp.tuck || 0); sfx.update(pause.open ? 0 : dt);
      speedFx.update(dt, P.drive ? P.drive.v || 0 : P.vel.length(), P.drive ? 0 : P.rough || 0); flakes.update(dt);
      if (!pause.open && !guide.open) { replay.record(dt); runs.update(dt); }
      frameN++; updateSkiers(dt); updateLoose(dt); updateSpray(dt); updateBear(dt); patrol.update(dt); mortons.update(dt); airTip.update();
      }
      night.update(camera.position.x, camera.position.z);
      if (window.__camHook) window.__camHook();   // tests
      if (SHADOWS) { followSun(overview ? orb.target : P.pos); rider.traverse((o) => { if (o.isMesh) o.castShadow = true; }); }
    }
    if (lifts.length) updateChairs(dt);
    carpetBelts.forEach((t) => (t.offset.y -= dt * 1.6));   // the belt creeps up the hill
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
