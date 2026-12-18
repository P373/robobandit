// What's drawn on the land: the lot and neighboring parcel lines, the setback line, the house on its graded pad, the
// driveway, and the labels. Lines are thin ribbons laid on the ground so they follow the terrain.
'use strict';

const Site = (() => {
  const group = new THREE.Group(), lines = new THREE.Group(), drive = new THREE.Group();
  let S = null, P = null, house = null, toWorld = null, path = null, graded = true, pad = null, yardIn = null;

  // a ribbon on the ground along a polyline: every `step` meters, `width` wide (or width(distance along)), `lift` above
  // the ground
  function ribbon(pts, width, mat, { lift = 0.25, step = 1, dash = 0, closed = false, heightAt = World.heightAt } = {}) {
    // points every `step` along the line, each pushed out square to the line's direction there (the average of the
    // pieces either side, widened at a corner to keep the full width), so curves and corners have no gaps or notches
    const P2 = closed ? [...pts, pts[0]] : pts, Q = [];
    let along = 0;
    for (let i = 0; i < P2.length - 1; i++) {
      const [ax, az] = P2[i], [bx, bz] = P2[i + 1], len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-6) continue;
      const n = Math.max(1, Math.ceil(len / step));
      for (let j = 0; j < n; j++) Q.push([ax + (bx - ax) * j / n, az + (bz - az) * j / n, along + len * j / n]);
      along += len;
    }
    if (!closed) Q.push([...P2[P2.length - 1], along]);
    const m = Q.length, pos = [], idx = [];
    const unit = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
    for (let k = 0; k < m; k++) {
      const prev = Q[k > 0 ? k - 1 : closed ? m - 1 : k], next = Q[k < m - 1 ? k + 1 : closed ? 0 : k];
      const u1 = k > 0 || closed ? unit(prev, Q[k]) : unit(Q[k], next), u2 = k < m - 1 || closed ? unit(Q[k], next) : u1;
      let ux = u1[0] + u2[0], uz = u1[1] + u2[1]; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l;
      const miter = 1 / Math.max(0.5, ux * u2[0] + uz * u2[1]);
      const [x, z, s] = Q[k], w = (typeof width === 'function' ? width(s) : width) * miter, ox = -uz * w / 2, oz = ux * w / 2;
      pos.push(x + ox, heightAt(x + ox, z + oz) + lift, z + oz, x - ox, heightAt(x - ox, z - oz) + lift, z - oz);
    }
    const seg = (a, b, s) => { if (!dash || Math.floor(s / dash) % 2 === 0) idx.push(2 * a, 2 * a + 1, 2 * b, 2 * a + 1, 2 * b + 1, 2 * b); };
    for (let k = 1; k < m; k++) seg(k - 1, k, (Q[k - 1][2] + Q[k][2]) / 2);
    if (closed && m > 2) seg(m - 1, 0, (Q[m - 1][2] + along) / 2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    mat.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 2; return mesh;
  }
  const lineMat = color => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, fog: false });

  // the setback line: each edge moved in by its setback (front edge more), corners where neighbors meet
  function inset(poly, dists) {
    // drop nearly-straight corners first: offsetting them is unstable
    let p = poly.map((v, i) => ({ v, d: dists[i] }));
    for (let again = true; again;) {
      again = false;
      for (let i = 0; i < p.length && p.length > 3; i++) {
        const a = p[(i - 1 + p.length) % p.length].v, b = p[i].v, c = p[(i + 1) % p.length].v;
        const t1 = Math.atan2(b[1] - a[1], b[0] - a[0]), t2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
        let d = Math.abs(t2 - t1); if (d > Math.PI) d = 2 * Math.PI - d;
        if (d < 0.12 || Math.hypot(c[0] - b[0], c[1] - b[1]) < 0.5) { p[(i - 1 + p.length) % p.length].d = Math.max(p[(i - 1 + p.length) % p.length].d, p[i].d); p.splice(i, 1); again = true; break; }
      }
    }
    const area = p.reduce((s, q, i) => { const r = p[(i + 1) % p.length].v; return s + q.v[0] * r[1] - r[0] * q.v[1]; }, 0), sgn = area > 0 ? 1 : -1;
    const lns = p.map((q, i) => {
      const a = q.v, b = p[(i + 1) % p.length].v, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const nx = -(b[1] - a[1]) / len * sgn, nz = (b[0] - a[0]) / len * sgn;   // inward, for either winding
      return { a: [a[0] + nx * q.d, a[1] + nz * q.d], u: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] };
    });
    return lns.map((l, i) => {
      const m = lns[(i - 1 + lns.length) % lns.length];
      const den = m.u[0] * l.u[1] - m.u[1] * l.u[0];
      if (Math.abs(den) < 1e-6) return l.a;
      const t = ((l.a[0] - m.a[0]) * l.u[1] - (l.a[1] - m.a[1]) * l.u[0]) / den;
      return [m.a[0] + m.u[0] * t, m.a[1] + m.u[1] * t];
    });
  }

  const inLot = (x, z) => { const p = S.lot; let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, zi] = p[i], [xj, zj] = p[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
  // distances for grading
  const rectDist = ([x0, z0, x1, z1], x, z) => { const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1); return Math.hypot(dx, dz) || -Math.min(x - x0, x1 - x, z - z0, z1 - z); };
  function nearestOnPath(x, z) {
    let best = { d: 1e9, s: 0 };
    for (const sg of path.segs) {
      const t = Math.max(0, Math.min(1, ((x - sg.ax) * sg.ux + (z - sg.az) * sg.uz) / sg.len));
      const px = sg.ax + sg.ux * sg.len * t, pz = sg.az + sg.uz * sg.len * t, d = Math.hypot(x - px, z - pz);
      if (d < best.d) best = { d, s: sg.s + sg.len * t };
    }
    best.half = path.halfAt ? path.halfAt(best.s) : 0;
    return best;
  }

  // the nearest point on any street centerline: { x, z, ux, uz (along), w (paved width), d }
  function nearestStreet(roads, x, z) {
    let best = null;
    for (const r of roads) for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1], len = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / len, uz = (bz - az) / len;
      const t = Math.max(0, Math.min(len, (x - ax) * ux + (z - az) * uz)), px = ax + ux * t, pz = az + uz * t, d = Math.hypot(x - px, z - pz);
      if (!best || d < best.d) best = { x: px, z: pz, ux, uz, w: r.w, d, name: r.name };
    }
    return best;
  }

  function build(property, site, roads = []) {
    P = property; S = site;
    const D = P.design, ffe = D.ffeFt * FT, padY = D.padFt * FT, f2 = ft => ft * FT;
    // house frame -> world
    const hx = S.house.x, hz = S.house.z, rot = S.house.rot || 0, cr = Math.cos(rot), sr = Math.sin(rot);
    toWorld = (x, z) => [hx + x * cr + z * sr, hz - x * sr + z * cr];
    const toHouse = (x, z) => { const dx = x - hx, dz = z - hz; return [dx * cr - dz * sr, dx * sr + dz * cr]; };

    // ---- the house
    house = House.build(D, { min: Math.min(S.house.groundMin, padY) - ffe, max: S.house.groundMax - ffe });
    house.position.set(hx, ffe, hz); house.rotation.y = rot;
    group.add(house);
    const U = house.userData;

    // ---- the driveway: a smooth curve through the planned points, from the edge of the street to the pad east of the
    // garage, flaring out to a wide opening where it meets the street
    // (with a loop, design.driveway.loop: a ring of laneFt round a planted island islandFt across, in front of the porch;
    // the drive is cut short where it nears the loop and runs into it, aimed at its center; centerFt [east, north] of the
    // house's middle puts it somewhere else than straight out from the porch)
    const LP = D.driveway.loop, loop = LP ? (() => {
      const lane = f2(LP.laneFt ?? 12), Ri = f2(LP.islandFt ?? 40) / 2, Rc = Ri + lane / 2, Ro = Ri + lane, pf = U.porchFront;
      const c = LP.centerFt ? toWorld(f2(LP.centerFt[0]), -f2(LP.centerFt[1])) : toWorld(pf[0], pf[1] - Ro), r = { lane, Ri, Rc, Ro, c };
      return r;
    })() : null;
    Site.loop = loop;
    let dpts = S.driveway.slice();
    // (design.driveway.toPad: the planned line stops where the first plan's pad was; carry it on to this plan's pad,
    // coming in square to the garage doors)
    if (D.driveway.toPad) {
      const [x0, z0, x1, z1] = U.pad, zm = (z0 + z1) / 2, lead = toWorld(x1 + 13, zm), lead2 = toWorld(x1 + 5, zm);
      while (dpts.length > 2 && Math.hypot(dpts[dpts.length - 1][0] - lead[0], dpts[dpts.length - 1][1] - lead[1]) < 24) dpts.pop();
      dpts.push(lead, lead2, toWorld((x0 + x1) / 2, zm));
    }
    if (loop) {
      while (dpts.length > 2 && Math.hypot(dpts[dpts.length - 1][0] - loop.c[0], dpts[dpts.length - 1][1] - loop.c[1]) < loop.Rc + 10) dpts.pop();
      const [lx, lz] = dpts[dpts.length - 1], d = Math.hypot(lx - loop.c[0], lz - loop.c[1]);
      dpts.push([loop.c[0] + (lx - loop.c[0]) / d * loop.Rc, loop.c[1] + (lz - loop.c[1]) / d * loop.Rc]);
    }
    const way = dpts.map(([x, z]) => new THREE.Vector3(x, 0, z));
    const st = roads.length ? nearestStreet(roads, dpts[0][0], dpts[0][1]) : null;
    let streetEdge = null;
    if (st && st.d < 40) {
      const nx = (dpts[0][0] - st.x) / st.d, nz = (dpts[0][1] - st.z) / st.d, e = st.w / 2 - 0.2;
      streetEdge = [st.x + nx * e, st.z + nz * e];
      // square to the street for the first few meters, then on to the planned line
      const lead = Math.min(4, st.d - e - 1);
      way.unshift(new THREE.Vector3(streetEdge[0], 0, streetEdge[1]), ...(lead > 1.5 ? [new THREE.Vector3(streetEdge[0] + nx * lead, 0, streetEdge[1] + nz * lead)] : []));
    }
    const padHouse = U.pad;   // [x0, z0, x1, z1] in the house frame
    const curve = new THREE.CatmullRomCurve3(way, false, 'centripetal', 0.5);
    const len0 = curve.getLength(), pts = curve.getSpacedPoints(Math.ceil(len0 / 1.5)).map(v => [v.x, v.z]);
    path = { pts, segs: [], len: 0 };
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az);
      path.segs.push({ ax, az, ux: (bx - ax) / len, uz: (bz - az) / len, len, s: path.len }); path.len += len;
    }
    const roadY = streetEdge ? World.existingAt(...streetEdge) : D.roadEndFt * FT, half = D.driveway.widthFt * FT / 2, maxGrade = (D.driveway.maxGradePct || 5) / 100;
    // half the width, s meters in from the street: the flare's curved returns run back about 12 ft
    const open = (D.driveway.openingFt || 0) * FT / 2, flare = (D.driveway.flareFt || 12) * FT;
    const halfAt = s => (streetEdge && open > half && s < flare ? half + (open - half) * (1 - s / flare) ** 2 : half);
    path.halfAt = halfAt;
    // the driveway's profile: the land along it, smoothed over about 30 ft, held to the maximum grade, and pinned to the
    // road at one end and the pad at the other
    const step = 1.5, n = Math.ceil(path.len / step) + 1;
    const at = s => { const sg = path.segs.find(q => q.s + q.len >= s) || path.segs[path.segs.length - 1], t = Math.max(0, Math.min(sg.len, s - sg.s)); return [sg.ax + sg.ux * t, sg.az + sg.uz * t]; };
    const land = Array.from({ length: n }, (_, i) => World.existingAt(...at(i * step))), win = Math.round(4.5 / step);
    const prof = land.map((_, i) => { let a = 0, c = 0; for (let j = Math.max(0, i - win); j <= Math.min(n - 1, i + win); j++) { a += land[j]; c++; } return a / c; });
    for (let pass = 0; pass < 4; pass++) {
      prof[0] = roadY; for (let i = 1; i < n; i++) prof[i] = Math.min(prof[i - 1] + maxGrade * step, Math.max(prof[i - 1] - maxGrade * step, prof[i]));
      prof[n - 1] = padY; for (let i = n - 2; i >= 0; i--) prof[i] = Math.min(prof[i + 1] + maxGrade * step, Math.max(prof[i + 1] - maxGrade * step, prof[i]));
    }
    const driveY = s => { const f = Math.max(0, Math.min(n - 1, s / step)), i = Math.min(n - 2, Math.floor(f)); return prof[i] + (prof[i + 1] - prof[i]) * (f - i); };
    Site.driveProfile = { prof, land, step };
    // ---- the landing: over its last 30 ft or so the drive flares out on curved sides until its edges meet the two near
    // corners of the parking pad, so drive and pad are one paved apron rather than a strip ending in a box
    const inPad = (x, z) => { const [a2, b2] = toHouse(x, z); return a2 > padHouse[0] && a2 < padHouse[2] && b2 > padHouse[1] && b2 < padHouse[3]; };
    let apron = null;
    {
      // where the drive reaches the pad: where it crosses into it, or (if it stops short) its end
      let sIn = path.len; for (let s2 = 0; s2 <= path.len; s2 += 0.25) if (inPad(...at(s2))) { sIn = s2; break; }
      if (sIn > 4 && !loop && !D.driveway.toPad) {
        // the pad's edge nearest that point, and its two corners, sorted to the drive's left (+) and right (-) sides
        const [pa2, pb2] = toHouse(...at(sIn)), [x0, z0, x1, z1] = padHouse;
        const edges = [[[x1, z0], [x1, z1]], [[x0, z0], [x0, z1]], [[x0, z1], [x1, z1]], [[x0, z0], [x1, z0]]];
        const segD = ([[ax, az], [bx, bz]]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((pa2 - ax) * dx + (pb2 - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(pa2 - ax - dx * t, pb2 - az - dz * t); };
        const edge = edges.reduce((m, e) => (segD(e) < segD(m) ? e : m));
        const c = at(sIn), c2 = at(sIn - 1), ux = c[0] - c2[0], uz = c[1] - c2[1], l = Math.hypot(ux, uz), nx = -uz / l, nz = ux / l;
        const corners = edge.map(([a2, b2]) => toWorld(a2, b2)).sort((p, q) => ((q[0] - c[0]) * nx + (q[1] - c[1]) * nz) - ((p[0] - c[0]) * nx + (p[1] - c[1]) * nz));
        const s0 = Math.max(1, sIn - Math.min(9, sIn * 0.5)), N = 28, left = [], right = [];
        for (let i = 0; i <= N; i++) {
          const t = i / N, s2 = s0 + (sIn - s0) * t, p = at(s2), q = at(Math.max(0, s2 - 0.5)), vx = p[0] - q[0], vz = p[1] - q[1], vl = Math.hypot(vx, vz) || 1;
          const ex = -vz / vl * half, ez = vx / vl * half, w = t * t;   // (a curb return's curve: slow, then sweeping out)
          left.push([p[0] + ex + (corners[0][0] - p[0] - ex) * w, p[1] + ez + (corners[0][1] - p[1] - ez) * w, s2]);
          right.push([p[0] - ex + (corners[1][0] - p[0] + ex) * w, p[1] - ez + (corners[1][1] - p[1] + ez) * w, s2]);
        }
        apron = { s0, sIn, left, right };
        // its half-width at s, for the grading and the clearing round it
        const wide = s2 => { const i = Math.round((s2 - s0) / (sIn - s0) * N); if (i < 0 || i > N) return 0; const p = at(s2); return Math.max(Math.hypot(left[i][0] - p[0], left[i][1] - p[1]), Math.hypot(right[i][0] - p[0], right[i][1] - p[1])); };
        path.halfAt = s2 => Math.max(halfAt(s2), wide(s2));
      }
    }
    const halfAll = path.halfAt;
    const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
    // graded areas: the driveway corridor, and a pad around the house, garage and parking (2.5 to 1 cut and fill slopes)
    const houseBoxes = [...U.footprints, ...U.pads, U.porch];
    const graders = [
      { box: [Math.min(...xs) - 25, Math.min(...zs) - 25, Math.max(...xs) + 25, Math.max(...zs) + 25], reach: 22, slope: 0.4,
        dist: (x, z) => { const q = nearestOnPath(x, z); return q.d - halfAll(q.s) - 0.8; }, target: (x, z) => driveY(nearestOnPath(x, z).s) },
      { box: [hx - 45, hz - 45, hx + 45, hz + 45], reach: 22, slope: 0.4,
        dist: (x, z) => { const [a, b] = toHouse(x, z); return Math.min(...houseBoxes.map(r => rectDist(r, a, b))) - 3; }, target: () => padY },
    ];
    // (and the drive's own surface once more, so where it runs close past the house the house's level doesn't stand
    // up through it)
    if (D.driveway.toPad) graders.push({ ...graders[0], reach: 0 });
    if (loop) graders.push({ box: [loop.c[0] - loop.Ro - 25, loop.c[1] - loop.Ro - 25, loop.c[0] + loop.Ro + 25, loop.c[1] + loop.Ro + 25], reach: 22, slope: 0.4,
      dist: (x, z) => { const d = Math.hypot(x - loop.c[0], z - loop.c[1]); return d < loop.Rc ? -1 : d - loop.Rc - loop.lane / 2 - 0.8; }, target: () => padY });
    Site.graders = graders;
    World.grade(graded ? graders : null);

    // driveway surface and parking pad (asphalt), drawn on the graded ground
    const asphaltMat = new THREE.MeshStandardMaterial({ color: 0x3c3d3f, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2 });
    // the strip up to where the landing's flare begins (or all of it), then the landing itself
    const stripPts = apron ? [...pts.filter((_, i) => i * (path.len / (pts.length - 1)) < apron.s0), at(apron.s0)] : pts;
    const dr = ribbon(stripPts, s => halfAt(s) * 2, asphaltMat, { lift: 0.06, step: 0.5 }); dr.receiveShadow = true; drive.add(dr);
    if (apron) {
      const pos = [], idx = [], L2 = apron.left, R2 = apron.right;
      L2.forEach((l, i) => { const r = R2[i]; pos.push(l[0], World.heightAt(l[0], l[1]) + 0.06, l[1], r[0], World.heightAt(r[0], r[1]) + 0.06, r[1]); if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i); });
      const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g2.setIndex(idx); g2.computeVertexNormals();
      const ap = new THREE.Mesh(g2, asphaltMat); ap.renderOrder = 2; ap.receiveShadow = true; drive.add(ap);
    }
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0x8c8a84, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
    // cobblestone edging, following the flare (finely spaced there, so the curve is smooth)
    const fine = [];
    const sEnd = apron ? apron.s0 : path.len;
    for (let s = 0; s <= sEnd; s += s < flare + 2 ? 0.4 : 1.5) { const p = at(s); if (loop && Math.hypot(p[0] - loop.c[0], p[1] - loop.c[1]) < loop.Ro + 0.3) break; fine.push([s, ...p]); }
    for (const s of [-1, 1]) {
      const off = fine.map(([d, ...p], i) => { const q = fine[Math.min(i + 1, fine.length - 1)], r = fine[Math.max(i - 1, 0)], dx = q[1] - r[1], dz = q[2] - r[2], l = Math.hypot(dx, dz) || 1, e = halfAt(d) + 0.15; return [p[0] - dz / l * s * e, p[1] + dx / l * s * e]; });
      // (and on round the landing's curved side to the pad's corner, just outside the paving)
      if (apron) for (const [x, z] of (s > 0 ? apron.left : apron.right).slice(1)) { const p = at(apron.sIn), dx = x - p[0], dz = z - p[1], l = Math.hypot(dx, dz) || 1; off.push([x + dx / l * 0.15, z + dz / l * 0.15]); }
      drive.add(ribbon(off, 0.3, edgeMat, { lift: 0.07 }));
    }
    if (loop) {
      const ring = r => Array.from({ length: 96 }, (_, i) => [loop.c[0] + Math.cos(i / 96 * Math.PI * 2) * r, loop.c[1] + Math.sin(i / 96 * Math.PI * 2) * r]);
      const lr = ribbon(ring(loop.Rc), loop.lane, asphaltMat, { closed: true, lift: 0.06, step: 0.5 }); lr.receiveShadow = true; drive.add(lr);
      drive.add(ribbon(ring(loop.Ri - 0.15), 0.3, edgeMat, { closed: true, lift: 0.07 }));   // the island's curb
      // the outer curb, broken where the drive and the parking court open off the loop
      const open = (x, z) => { const q = nearestOnPath(x, z); if (q.d < half + 1) return true; const [a2, b2] = toHouse(x, z); return U.pads.some(r => a2 > r[0] - 1 && a2 < r[2] + 1 && b2 > r[1] - 1 && b2 < r[3] + 1); };
      let run2 = [];
      const outer = ring(loop.Ro + 0.15); outer.push(outer[0]);
      for (const p of outer) { if (open(...p)) { if (run2.length > 1) drive.add(ribbon(run2, 0.3, edgeMat, { lift: 0.07 })); run2 = []; } else run2.push(p); }
      if (run2.length > 1) drive.add(ribbon(run2, 0.3, edgeMat, { lift: 0.07 }));
    }
    for (const r of U.pads) {   // (square to the house, so they turn with it)
      const c = toWorld((r[0] + r[2]) / 2, (r[1] + r[3]) / 2);
      // its outline, walked round in steps; where a loop's island reaches into it, the edge follows the island's curb
      // instead (pushed out to it from the island's middle), so the island stays planted
      const hw = (r[2] - r[0]) / 2, hd = (r[3] - r[1]) / 2, outline = [];
      const isl = loop && (() => { const [a2, b2] = toHouse(...loop.c); return [a2 - (r[0] + r[2]) / 2, b2 - (r[1] + r[3]) / 2, loop.Ri - 0.15]; })();
      for (const [x0, z0, x1, z1] of [[-hw, -hd, hw, -hd], [hw, -hd, hw, hd], [hw, hd, -hw, hd], [-hw, hd, -hw, -hd]]) {
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.25));
        for (let i = 0; i < n; i++) {
          let x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n;
          if (isl) { const dx = x - isl[0], dz = z - isl[1], d = Math.hypot(dx, dz); if (d < isl[2]) { x = isl[0] + dx / d * isl[2]; z = isl[1] + dz / d * isl[2]; } }
          outline.push(new THREE.Vector2(x, -z));
        }
      }
      const geo = new THREE.ShapeGeometry(new THREE.Shape(outline)); geo.rotateX(-Math.PI / 2);
      pad = new THREE.Mesh(geo, asphaltMat); pad.position.set(c[0], padY + 0.06, c[1]); pad.rotation.y = rot; pad.receiveShadow = true; drive.add(pad);
    }
    const walkGeo = new THREE.PlaneGeometry(1.5, 3); walkGeo.rotateX(-Math.PI / 2);   // flagstone walk from the pad to the porch
    const walk = new THREE.Mesh(walkGeo, new THREE.MeshStandardMaterial({ color: 0xb7b0a4, roughness: 1 }));
    if (U.breezeway) { const b = U.breezeway, l = b[1] - U.pad[3]; walk.scale.set(1.3, 1, l / 3); }
    const pc = U.breezeway ? toWorld((U.breezeway[0] + U.breezeway[2]) / 2, (U.pad[3] + U.breezeway[1]) / 2) : toWorld((U.porch[2] + U.pad[0]) / 2 + 0.6, (U.porch[1] + U.porch[3]) / 2 - 0.5);
    walk.position.set(pc[0], padY + 0.07, pc[1]); walk.rotation.y = rot; walk.receiveShadow = true; drive.add(walk);
    group.add(drive);

    // ---- lines on the ground
    const sb = P.setbacks, front = S.frontage;
    lines.add(ribbon(S.lot, 0.6, lineMat(0xff3b30), { closed: true, lift: 0.3 }));
    const dists = S.lot.map((_, i) => (i === front ? sb.frontFt : sb.sideRearFt) * FT);
    // the west yard (design.clearing.westYard): everything south of a line run due west from the house's northwest
    // corner, from the house out to the setback line on the west and down to the lot line on the south, cleared for a
    // yard and the afternoon sun, plus an optional strip north of that line out to the lot line. (South-facing lot lines aren't set back: the yard runs to the line itself.)
    yardIn = null;
    if (P.design.clearing?.westYard) {
      const [x0, z0, x1, z1] = U.footprints[0], corners = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([a2, b2]) => toWorld(a2, b2));   // (the main block's)
      const nw = corners.reduce((m, c) => (c[0] + c[1] < m[0] + m[1] ? c : m)), east = Math.max(...corners.map(c => c[0]));
      const area2 = S.lot.reduce((s2, q, i) => { const r = S.lot[(i + 1) % S.lot.length]; return s2 + q[0] * r[1] - r[0] * q[1]; }, 0), sg = area2 > 0 ? 1 : -1;
      const yd = S.lot.map((q, i) => { const r = S.lot[(i + 1) % S.lot.length], len = Math.hypot(r[0] - q[0], r[1] - q[1]), inZ = (r[0] - q[0]) / len * sg; return inZ < -0.5 ? 0 : dists[i]; });   // (inward normal pointing north: a south line)
      const poly = inset(S.lot, yd);
      const inside = (pg, x, z) => { let c = false; for (let i = 0, j = pg.length - 1; i < pg.length; j = i++) { const [xi, zi] = pg[i], [xj, zj] = pg[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
      // and a strip (stripFt wide) north of that line, from the corner all the way west to the lot line itself
      const strip = (P.design.clearing.westYardStripFt || 0) * FT;
      yardIn = (x, z) => (z >= nw[1] && x <= east && inside(poly, x, z)) || (strip > 0 && z >= nw[1] - strip && z < nw[1] + 0.01 && x <= nw[0] && inside(S.lot, x, z));
      Site.westYard = { nw, east, poly, strip };
    }
    lines.add(ribbon(inset(S.lot, dists), 0.35, lineMat(0xffd60a), { closed: true, dash: 2.5, lift: 0.3 }));
    const nbMat = lineMat(0xf2f2f2); nbMat.opacity = 0.55;
    for (const ring of S.neighbors) lines.add(ribbon(ring, 0.25, nbMat, { lift: 0.25, step: 2 }));
    group.add(lines);
    World.scene.add(group);

    // labels: [text, x, z, y or null (ground), kind]
    const hs = toWorld(0, 0);
    Site.labels = [
      [P.short, ((S.lot[0][0] + S.lot[1][0] + S.lot[4][0]) / 3 + hx) / 2 - 8, ((S.lot[0][1] + S.lot[1][1] + S.lot[4][1]) / 3 + hz) / 2, null, 'lot'],
      [`Low ${Math.round(S.low[2] / FT)} ft`, S.low[0], S.low[1], null, 'pt'],
      [`High ${Math.round(S.high[2] / FT)} ft`, S.high[0], S.high[1], null, 'pt'],
      [`First floor ${D.ffeFt} ft`, hs[0], hs[1], ffe + U.ridge + 2, 'house'],
      [`Street ${Math.round(roadY / FT)} ft`, pts[0][0], pts[0][1], null, 'pt'],
      ['Kettle hole (possible wetland)', S.low[0] - 30, S.low[1] - 45, null, 'warn'],
    ];
    Site.street = st;
    return { house, path };
  }

  return {
    build, group, lines, drive, ribbon, nearestStreet,
    get house() { return house; },
    get path() { return path; },
    toWorld: (x, z) => toWorld(x, z),
    setGraded(on) { graded = on; World.grade(on ? Site.graders : null); },
    get graded() { return graded; },
    // is (x, z) ground the plan clears? The yard round the house (wider to the south, for the solar dormer's winter
    // sun), a strip each side of the driveway, and any regraded bank; only on the lot itself
    clears(x, z) {
      if (!S) return false;
      const C = P.design.clearing || {}, around = (C.aroundFt ?? 40) * FT, south = (C.southFt ?? 80) * FT, side = (C.driveFt ?? 10) * FT;
      // the driveway itself is cleared all the way to the street, across the town's strip between the lot line and the
      // pavement too (cut with the curb-cut permit); everything else only on the lot
      if (!inLot(x, z)) { const q = nearestOnPath(x, z); return q.d < q.half + 1.5; }
      const U = house.userData, hx = S.house.x, hz = S.house.z, rot = S.house.rot || 0, cr = Math.cos(rot), sr = Math.sin(rot);
      const dx = x - hx, dz = z - hz, a = dx * cr - dz * sr, b = dx * sr + dz * cr;
      const boxes = [...U.footprints, ...U.pads, U.porch];
      if (Math.min(...boxes.map(r => rectDist(r, a, b))) < around) return true;
      if (yardIn && yardIn(x, z)) return true;
      const m = U.footprints[0]; if (b > m[3] && b < m[3] + south && a > m[0] - around && a < m[2] + around) return true;
      const q = nearestOnPath(x, z); if (q.d < q.half + side) return true;
      if (Site.loop && Math.hypot(x - Site.loop.c[0], z - Site.loop.c[1]) < Site.loop.Ro + side) return true;
      return Math.abs(World.heightAt(x, z) - World.existingAt(x, z)) > 0.25;
    },
    // is a world point inside a building? (for keeping walkers out)
    inBuilding(x, z, pad = 0.35) {
      if (!house || !house.visible) return false;
      const U = house.userData, hx = S.house.x, hz = S.house.z, rot = S.house.rot || 0, cr = Math.cos(rot), sr = Math.sin(rot);
      const dx = x - hx, dz = z - hz, a = dx * cr - dz * sr, b = dx * sr + dz * cr;
      const inR = (r, p) => a > r[0] - p && a < r[2] + p && b > r[1] - p && b < r[3] + p;
      if (U.garageInside && inR(U.footprints[2], pad)) {
        // the garage: only its walls are solid; its room and the open door's bay are free
        if (inR(U.garageInside, -pad)) return false;
        if (U.garageDoors.some(r => inR(r, -pad))) return false;
        return true;
      }
      return U.footprints.some(r => inR(r, pad));
    },
  };
})();
