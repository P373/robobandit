// The neighborhood: the streets, the neighbors' houses and the woods, from tools/fetch_surroundings.py's data.
//
// Houses: walls on the real footprints (MassGIS Building Structures), as tall as the assessor's stories, with hip
// roofs colored from the aerial photo. Their siding and windows are typical, not observed.
// Trees: grown by trees.js. Trees on ground the plan grades are cleared, so the house sits in its clearing; with
// grading off the woods are back.
'use strict';

const Hood = (() => {
  const group = new THREE.Group(), roadsG = new THREE.Group(), housesG = new THREE.Group(), treesG = Trees.group;
  group.add(roadsG, housesG, treesG);
  let footprints = [];

  // ---- geometry helpers
  function merge(parts) {   // non-indexed position+normal geometries into one
    const geos = parts.map(g => (g.index ? g.toNonIndexed() : g));
    let n = 0; for (const g of geos) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3); let o = 0;
    for (const g of geos) { pos.set(g.attributes.position.array, o * 3); nrm.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
    const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); return m;
  }
  // ---- houses
  const wallTex = (() => {   // siding with one window per bay (3.2 m wide, 2.9 m story)
    const c = document.createElement('canvas'); c.width = 128; c.height = 128; const x = c.getContext('2d');
    x.fillStyle = '#d8d8d8'; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = 'rgba(0,0,0,0.12)'; for (let y = 0; y < 128; y += 6) { x.beginPath(); x.moveTo(0, y); x.lineTo(128, y); x.stroke(); }
    x.fillStyle = '#f4f4f0'; x.fillRect(40, 30, 48, 62);
    x.fillStyle = '#28323c'; x.fillRect(45, 35, 38, 52);
    x.fillStyle = '#f4f4f0'; x.fillRect(45, 59, 38, 4); x.fillRect(62, 35, 4, 52);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const SIDING = ['#8f8a82', '#a29a8c', '#eeeeea', '#c9b99c', '#9aa59a', '#7f8790'].map(c => new THREE.MeshStandardMaterial({ color: c, map: wallTex, roughness: 0.9 }));
  const FOUND = new THREE.MeshStandardMaterial({ color: '#9d9a94', roughness: 1 });
  // drop corners that are nearly straight or very close, so the roof's inset works
  function simplify(pts) {
    let p = pts.slice();
    for (let again = true; again && p.length > 3;) {
      again = false;
      for (let i = 0; i < p.length; i++) {
        const a = p[(i - 1 + p.length) % p.length], b = p[i], c = p[(i + 1) % p.length];
        const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
        if (Math.abs(cross) / (l1 * l2 + 1e-9) < 0.08 || l2 < 0.6) { p.splice(i, 1); again = true; break; }
      }
    }
    return p;
  }
  // a polygon moved in by d (out if negative), each corner along its bisector
  function offset(p, d) {
    const area = p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0), sg = area > 0 ? 1 : -1;
    return p.map((b, i) => {
      const a = p[(i - 1 + p.length) % p.length], c = p[(i + 1) % p.length];
      const n1 = norm([-(b[1] - a[1]) * sg, (b[0] - a[0]) * sg]), n2 = norm([-(c[1] - b[1]) * sg, (c[0] - b[0]) * sg]);
      const m = norm([n1[0] + n2[0], n1[1] + n2[1]]), k = Math.min(3, 1 / Math.max(0.3, m[0] * n1[0] + m[1] * n1[1]));
      return [b[0] + m[0] * d * k, b[1] + m[1] * d * k];
    });
  }
  const norm = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
  function minWidth(p) {   // the footprint's narrow way across: twice the largest circle inside, roughly (from its bounding box and area)
    const xs = p.map(q => q[0]), zs = p.map(q => q[1]);
    const area = Math.abs(p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;
    const per = p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + Math.hypot(r[0] - q[0], r[1] - q[1]); }, 0);
    return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), 4 * area / per);
  }
  function buildHouse(b, idx) {
    const pts = simplify(b.pts); if (pts.length < 3) return;
    const st = b.stories, story = 2.9, eaveH = st >= 2 ? 2 * story : st >= 1.5 ? story + 0.4 : story;
    const floor = b.top + 0.4, eave = floor + eaveH;
    const pitch = /cape|colonial/i.test(b.style) || st === 1.5 || st === 2.5 ? 0.85 : st > 1.5 && st < 2 ? 0.75 : 0.5;   // rise per run
    const g = new THREE.Group();
    // walls (and the foundation below the first floor, down to the lowest ground)
    const wall = (y0, y1, mat, uvs) => {
      const pos = [], nrm = [], uv = []; let along = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], c = pts[(i + 1) % pts.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]), nx = (c[1] - a[1]) / len, nz = -(c[0] - a[0]) / len;
        const q = [[a[0], y0, a[1], along], [c[0], y0, c[1], along + len], [c[0], y1, c[1], along + len], [a[0], y1, a[1], along]];
        for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k][0], q[k][1], q[k][2]); nrm.push(nx, 0, nz); uv.push(q[k][3] / 3.2, (q[k][1] - floor) / story); }
        along += len;
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const m = new THREE.Mesh(geo, mat); m.material.side = THREE.DoubleSide; m.castShadow = m.receiveShadow = true; g.add(m);
    };
    wall(b.base - 0.5, floor, FOUND); wall(floor, eave, SIDING[idx % SIDING.length]);
    // a hip roof: eaves 0.4 m out, the inset polygon up the pitch, a flat cap
    const d = Math.min(4.2, minWidth(pts) * 0.45), out = offset(pts, -0.4), inn = offset(pts, d), top = eave + (d + 0.4) * pitch;
    const pos = [];
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length, a = out[i], c = out[j], e = inn[j], f = inn[i];
      pos.push(a[0], eave - 0.05, a[1], c[0], eave - 0.05, c[1], e[0], top, e[1], a[0], eave - 0.05, a[1], e[0], top, e[1], f[0], top, f[1]);
    }
    const tri = THREE.ShapeUtils.triangulateShape(inn.map(q => new THREE.Vector2(q[0], q[1])), []);
    for (const [i0, i1, i2] of tri) pos.push(inn[i0][0], top, inn[i0][1], inn[i1][0], top, inn[i1][1], inn[i2][0], top, inn[i2][1]);
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.computeVertexNormals();
    const rc = new THREE.Color(b.roof); rc.offsetHSL(0, -0.05, -0.04);
    const roof = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: rc, roughness: 0.95, side: THREE.DoubleSide })); roof.castShadow = roof.receiveShadow = true; g.add(roof);
    housesG.add(g);
    footprints.push({ pts, floor, eave, top, box: [Math.min(...pts.map(q => q[0])), Math.min(...pts.map(q => q[1])), Math.max(...pts.map(q => q[0])), Math.max(...pts.map(q => q[1]))] });
  }

  // ---- streets
  function buildRoads(R) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x47484a, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1 });
    for (const r of R.roads) {
      if (r.pts.length < 2) continue;
      const m = Site.ribbon(r.pts, r.w, mat.clone(), { lift: 0.05, step: 2 }); m.receiveShadow = true; m.renderOrder = 1; roadsG.add(m);
    }
  }

  // is (x, z) on a street or within `shoulder` meters of its edge?
  function onRoad(roads, shoulder) {
    const segs = [];
    for (const r of roads) for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i];
      segs.push({ ax, az, bx, bz, w: r.w / 2 + shoulder, x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) });
    }
    return (x, z) => segs.some(s => {
      if (x < s.x0 - s.w || x > s.x1 + s.w || z < s.z0 - s.w || z > s.z1 + s.w) return false;
      const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.w;
    });
  }
  function build(R, B, T) {
    if (R) buildRoads(R);
    if (B) B.buildings.forEach(buildHouse);
    if (T) Trees.build(T, R && onRoad(R.roads, 3));
    World.scene.add(group);
  }
  const inside = (x, z, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
  return {
    build, group, roads: roadsG, houses: housesG, trees: treesG, setSeason: Trees.setSeason, setClearing: Trees.setClearing,
    get count() { return Trees.count; },
    // is (x, z) inside a neighbor's house, within pad meters?
    inBuilding(x, z, pad = 0) {
      for (const f of footprints) {
        if (x < f.box[0] - pad || x > f.box[2] + pad || z < f.box[1] - pad || z > f.box[3] + pad) continue;
        if (inside(x, z, f.pts)) return true;
        if (pad && [[pad, 0], [-pad, 0], [0, pad], [0, -pad]].some(([a, b]) => inside(x + a, z + b, f.pts))) return true;
      }
      return false;
    },
    treeNear: Trees.near,
  };
})();
