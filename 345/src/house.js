// The house, built from the design in property.json: a Cape main block with a south shed dormer (solar on top), a
// dining sunroom, a covered entry porch on the east gable and an attached garage, drawn as a contemporary passive house
// in Cape form: large single-pane tilt-turn windows in slim charcoal frames, a full-glass European front door, a
// standing-seam metal roof with deep (18 in) overhangs, cedar shingles and little trim. One garage door stands open and
// the garage can be walked into, with a door through to the house. All sizes are feet in the design and meters here. The house's own frame: origin at the center of the main block on the first floor,
// x east, z south (before the house is turned by its rotation).
'use strict';

const House = (() => {
  // ---- materials, with textures drawn in a canvas so the page needs no image files for them
  function canvasTex(w, h, draw, repeatM) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8; t.userData.repeatM = repeatM; return t;
  }
  const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(12345);
  function shingles(base) {
    // weathered cedar shingles: 8 courses (5 in exposure) per 1.016 m of texture
    return canvasTex(512, 512, (g, w, h) => {
      const col = new THREE.Color(base), rows = 8, rh = h / rows;
      for (let r = 0; r < rows; r++) {
        let x = -rnd() * 40;
        while (x < w) {
          const sw = 28 + rnd() * 46, k = 0.82 + rnd() * 0.3, c2 = col.clone().multiplyScalar(k);
          g.fillStyle = `#${c2.getHexString()}`; g.fillRect(x, r * rh, sw - 2, rh);
          g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x + sw - 2, r * rh, 2, rh);
          for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(0,0,0,${0.05 + rnd() * 0.06})`; g.fillRect(x + rnd() * sw, r * rh, 1, rh); }
          x += sw;
        }
        g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, r * rh + rh - 4, w, 4);
      }
    }, 1.016);
  }
  function asphalt(base) {
    return canvasTex(512, 512, (g, w, h) => {
      const col = new THREE.Color(base), rows = 6, rh = h / rows;
      for (let r = 0; r < rows; r++) {
        let x = -rnd() * 60;
        while (x < w) {
          const sw = 30 + rnd() * 60, k = 0.75 + rnd() * 0.45;
          g.fillStyle = `#${col.clone().multiplyScalar(k).getHexString()}`; g.fillRect(x, r * rh, sw, rh); x += sw;
        }
        g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(0, r * rh + rh - 5, w, 5);
      }
      for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.07})`; g.fillRect(rnd() * w, rnd() * h, 1.5, 1.5); }
    }, 1.7);
  }
  function standingSeam(base) {
    // a metal roof: pans 16 in wide between raised seams (the texture runs down the slope)
    return canvasTex(256, 64, (g, w, h) => {
      const col = new THREE.Color(base); g.fillStyle = `#${col.getHexString()}`; g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 64) {
        g.fillStyle = `#${col.clone().multiplyScalar(1.45).getHexString()}`; g.fillRect(x, 0, 3, h);
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x + 3, 0, 3, h);
        g.fillStyle = 'rgba(255,255,255,0.03)'; g.fillRect(x + 20, 0, 18, h);
      }
    }, 1.626);
  }
  // texture coordinates in meters on each face of a geometry (call before turning the mesh)
  function worldUV(geo, repeatM = 1) {
    const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
      const [u, v] = ay > ax && ay > az ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
      uv[i * 2] = u / repeatM; uv[i * 2 + 1] = v / repeatM;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return geo;
  }

  function build(D, ground) {
    const f = v => v * FT, C = D.colors;
    const M = {
      wall: new THREE.MeshStandardMaterial({ map: shingles(C.shingle), roughness: 0.9 }),
      roof: new THREE.MeshStandardMaterial({ map: standingSeam(C.roof), roughness: 0.45, metalness: 0.35 }),
      trim: new THREE.MeshStandardMaterial({ color: C.trim, roughness: 0.6 }),
      // (dark, with the sun's glint: there's no sky picture for a metal-like glass to mirror, which drew it black)
      glass: new THREE.MeshPhysicalMaterial({ color: 0x3a4d5c, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, specularIntensity: 1 }),
      frame: new THREE.MeshStandardMaterial({ color: C.frame || 0x2b2e31, roughness: 0.45, metalness: 0.2 }),   // windows, doors, fascia
      drywall: new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.95 }),
      concrete: new THREE.MeshStandardMaterial({ color: 0xa8a59e, roughness: 0.95 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x9a7350, roughness: 0.6 }),
      sunGlass: new THREE.MeshPhysicalMaterial({ color: 0x9fc0d6, roughness: 0.05, metalness: 0, transmission: 0.6, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
      found: new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 1 }),
      door: new THREE.MeshStandardMaterial({ color: C.door, roughness: 0.5 }),
      gdoor: new THREE.MeshStandardMaterial({ color: C.garageDoor, roughness: 0.55 }),
      solar: new THREE.MeshStandardMaterial({ color: 0x14203a, roughness: 0.25, metalness: 0.5 }),
      stone: new THREE.MeshStandardMaterial({ color: 0xa9a49a, roughness: 1 }),
      copper: new THREE.MeshStandardMaterial({ color: 0x4f8f7f, roughness: 0.5, metalness: 0.4 }),
    };
    let g = new THREE.Group(); const parts = {};   // (g is where the helpers below add: the garage is built in a group of its own)
    const mesh = (geo, mat, uvM) => { if (uvM) worldUV(geo, uvM); const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; return m; };
    const box = (w, h, d, mat, x, y, z, uvM) => { const m = mesh(new THREE.BoxGeometry(w, h, d), mat, uvM); m.position.set(x, y, z); g.add(m); return m; };
    // a prism: a cross-section in (a, y) pushed along an axis ('x': a is z; 'z': a is x), from s0 to s1
    function prism(pts, axis, s0, s1, mat, uvM) {
      const sh = new THREE.Shape(pts.map(([a, y]) => new THREE.Vector2(a, y)));
      const geo = new THREE.ExtrudeGeometry(sh, { depth: s1 - s0, bevelEnabled: false });
      // extrusion runs along +z with the shape in (x, y): turn it so the shape's 'a' lies on the right axis
      if (axis === 'x') { geo.rotateY(-Math.PI / 2); geo.translate(s1, 0, 0); }
      else geo.translate(0, 0, s0);
      geo.computeVertexNormals();
      const m = mesh(geo, mat, uvM); g.add(m); return m;
    }
    // a roof slab: from (x0..x1) along a line in (z, y) from a to b, thickness t, hanging over by `over` at the low end
    function roofSlab(x0, x1, a, b, mat, t = 0.12) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const m = mesh(new THREE.BoxGeometry(x1 - x0, t, len), mat, mat === M.roof ? 1.626 : 0);
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      let nz = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;   // the slab's normal, pointing up: it sits on the line
      if (ny < 0) { nz = -nz; ny = -ny; }
      m.position.set((x0 + x1) / 2, (a[1] + b[1]) / 2 + ny * t / 2, (a[0] + b[0]) / 2 + nz * t / 2);
      m.rotation.x = -ang; g.add(m); return m;
    }

    // ---- main block: walls and gables in one shingled prism, ridge east-west
    const L = f(D.main.lengthFt), W = f(D.main.depthFt), E = f(D.main.eaveFt), pitch = D.main.pitch / 12, R = E + W / 2 * pitch;
    // overhangs: the eaves past the long walls and the rakes past the gable ends (18 in by default)
    const ov = f(D.main.eaveOverhangFt ?? 1.5), rk = f(D.main.rakeOverhangFt ?? 1.5);
    prism([[-W / 2, 0], [W / 2, 0], [W / 2, E], [0, R], [-W / 2, E]], 'x', -L / 2, L / 2, M.wall, 1.016);
    roofSlab(-L / 2 - rk, L / 2 + rk, [-W / 2 - ov, E - ov * pitch], [0, R], M.roof);   // north slope
    roofSlab(-L / 2 - rk, L / 2 + rk, [W / 2 + ov, E - ov * pitch], [0, R], M.roof);    // south slope
    box(L + 2 * rk, 0.2, 0.04, M.frame, 0, E - ov * pitch - 0.04, W / 2 + ov);           // slim dark fascias
    box(L + 2 * rk, 0.2, 0.04, M.frame, 0, E - ov * pitch - 0.04, -W / 2 - ov);
    // the rakes: the roof's thin edge past each gable, with a dark trim along it, and a soffit under the overhang
    const rakeLen = Math.hypot(W / 2 + ov, R - E + ov * pitch), rakeAng = Math.atan(pitch);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const r = box(0.04, 0.2, rakeLen, M.frame, sx * (L / 2 + rk), (E - ov * pitch + R) / 2 - 0.02, sz * (W / 2 + ov) / 2);
      r.rotation.x = sz * rakeAng;
    }
    for (const sz of [-1, 1]) box(L + 2 * rk, 0.02, ov, M.trim, 0, E - ov * pitch * 0.5 - 0.06, sz * (W / 2 + ov / 2));   // eave soffits

    // ---- south shed dormer (three-quarters of the roof), with solar panels on it
    const dx0 = -L / 2 + f(D.dormer.fromWestFt), dx1 = dx0 + f(D.dormer.lengthFt), zf = W / 2 - f(D.dormer.setbackFt);
    const dp = D.dormer.pitch / 12, top = R - zf * dp, roofAt = z => E + (W / 2 - z) * pitch;
    prism([[0, R - 0.02], [zf, top], [zf, roofAt(zf)]], 'x', dx0, dx1, M.wall, 1.016);
    const dOv = f(0.8);
    roofSlab(dx0 - 0.15, dx1 + 0.15, [zf + dOv, top - dOv * dp], [-0.05, R + 0.03], M.roof);
    box(dx1 - dx0 + 0.3, 0.2, 0.05, M.trim, (dx0 + dx1) / 2, top - dOv * dp - 0.04, zf + dOv);
    if (D.dormer.solar) {
      const rows = 2, panelW = 1.05, panelL = 1.75, gap = 0.03, ang = Math.atan(dp);
      const cols = Math.floor((dx1 - dx0 - 1.4) / (panelW + gap));
      const x0 = (dx0 + dx1) / 2 - cols * (panelW + gap) / 2 + panelW / 2;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const s = 0.5 + r * (panelL + gap) + panelL / 2, zz = zf - s * Math.cos(ang), yy = top + s * Math.sin(ang) + 0.17;
        if (zz < 0.4) continue;
        const p = mesh(new THREE.BoxGeometry(panelW, 0.04, panelL), M.solar); p.position.set(x0 + c * (panelW + gap), yy, zz); p.rotation.x = ang; g.add(p);
      }
    }
    // a small north dormer over the stair top (only if the design has one)
    if (D.northDormer) {
    const nx0 = -L / 2 + f(D.northDormer.fromWestFt), nx1 = nx0 + f(D.northDormer.lengthFt), nz = -W / 2 + f(3);
    prism([[nz, roofAt(-nz)], [nz, roofAt(-nz) + f(5)], [-f(4), R - f(1)], [-f(4), roofAt(f(4))]].map(([a, y]) => [a, y]), 'x', nx0, nx1, M.wall, 1.016);
    roofSlab(nx0 - 0.1, nx1 + 0.1, [nz - 0.3, roofAt(-nz) + f(5) - 0.15], [-f(4), R - f(1) + 0.05], M.roof);
    }

    // ---- windows: European tilt-turn units, one big pane each in a slim charcoal frame, set into a deep reveal (the
    // thick, super-insulated walls of a passive house), with a metal sill. On a wall at x or z, from..to (ft from the
    // corner) and sill..head (ft). Tall ones to the floor are doors.
    function windowAt(face, a0, a1, y0, y1) {
      const w = f(a1 - a0), h = f(y1 - y0), cy = f((y0 + y1) / 2), fw = 0.075, rev = 0.16;
      const grp = new THREE.Group();
      const glass = new THREE.Mesh(new THREE.BoxGeometry(w - 2 * fw, h - 2 * fw, 0.03), M.glass); glass.position.z = -rev + 0.02; grp.add(glass);
      const fr = (ww, hh, x, y, d = 0.07, z = -rev + 0.035, mat = M.frame) => { const m = new THREE.Mesh(new THREE.BoxGeometry(ww, hh, d), mat); m.position.set(x, y, z); m.castShadow = true; grp.add(m); return m; };
      fr(w, fw, 0, h / 2 - fw / 2); fr(w, fw, 0, -h / 2 + fw / 2); fr(fw, h, -w / 2 + fw / 2, 0); fr(fw, h, w / 2 - fw / 2, 0);
      // the reveal: the wall's thickness round the opening, lined in the frame's color where the light can't reach
      fr(w + 0.04, 0.02, 0, h / 2 + 0.01, rev + 0.02, -rev / 2 + 0.01, M.found); fr(0.02, h, -w / 2 - 0.01, 0, rev + 0.02, -rev / 2 + 0.01, M.found); fr(0.02, h, w / 2 + 0.01, 0, rev + 0.02, -rev / 2 + 0.01, M.found);
      if (y0 > 0.5) fr(w + 0.06, 0.025, 0, -h / 2 - 0.012, rev + 0.06, -rev / 2 + 0.03);   // sill
      // the walls are solid (no holes cut), so the window stands proud of the siding: its reveal becomes a slim box
      // surround, the deep-set look of a thick passive-house wall
      for (const c of grp.children) c.position.z += rev + 0.012;
      const a = f((a0 + a1) / 2);
      if (face === 'S') grp.position.set(-L / 2 + a, cy, W / 2 + 0.02);
      if (face === 'N') { grp.position.set(-L / 2 + a, cy, -W / 2 - 0.02); grp.rotation.y = Math.PI; }
      if (face === 'E') { grp.position.set(L / 2 + 0.02, cy, -W / 2 + a); grp.rotation.y = Math.PI / 2; }
      if (face === 'W') { grp.position.set(-L / 2 - 0.02, cy, -W / 2 + a); grp.rotation.y = -Math.PI / 2; }
      g.add(grp); return grp;
    }
    // south: big glass for winter sun (passive solar), with a pair of tall doors to the yard; north kept small
    // (laid out for a sunroom at the east end; mirrored when it's at the west end, so none is hidden behind it)
    const sunWest = D.sunroom.side !== 'east', mir = (a, b) => (sunWest ? [D.main.lengthFt - b, D.main.lengthFt - a] : [a, b]);
    for (const [a, b] of [[3, 8], [10.5, 17.5], [20, 24.5], [26, 30.5], [33, 39.5], [41.5, 46]]) windowAt('S', ...mir(a, b), a === 10.5 || a === 33 ? 0 : 1.5, 8.2);
    for (const [a, b, y0 = 3.5, y1 = 7.5] of D.windows?.N || [[3, 6], [19, 22.5], [36.5, 38.5]]) windowAt('N', a, b, y0, y1);
    for (const [a, b, y0 = 1.5, y1 = 8.2] of D.windows?.W || [[6, 11], [18, 23], [24.5, 28]]) windowAt('W', a, b, y0, y1);
    for (const [a, b] of [[17, 21], [24.5, 28.5]]) windowAt('E', a, b, 1.5, 8.2);
    for (const face of ['E', 'W']) windowAt(face, 12.5, 19.5, 11.6, 17.4);   // one big gable window each end
    // dormer windows (on the dormer face, set back from the wall)
    for (const [a, b] of [[9, 15], [17, 22], [27, 32], [34, 40], [43, 48]]) {
      const w = windowAt('S', a, b, 11.8, 15.4); w.position.z = zf + 0.02;
    }
    // ---- front door under the porch, with sidelights: on the east gable, or (side "north") a bolder gabled entry porch
    // in the middle of the long north wall, facing the arrival court
    const P = D.porch, pNorth = P.side === 'north', pd = f(P.depthFt), pW = f(P.widthFt);
    const pzC = pNorth ? 0 : -W / 2 + f(P.fromNorthFt) + pW / 2, pxC = pNorth ? -L / 2 + f(P.fromWestFt ?? D.main.lengthFt / 2) : 0;
    const pz0 = pzC - pW / 2, pz1 = pzC + pW / 2;   // (east porch: its span along the gable)
    // a European entry door: one tall pane of (privacy) glass in a charcoal frame, a fixed glass sidelight, a long pull
    const door = new THREE.Group(); g.add(door);
    if (pNorth) { door.position.set(pxC - f(0.8), 0, -W / 2 - 0.03); door.rotation.y = Math.PI; } else { door.position.set(L / 2 + 0.03, 0, pzC); door.rotation.y = Math.PI / 2; }
    const dm = (w, h, x, y, mat, d = 0.06, z = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; door.add(m); return m; };
    const dW = f(3.3), dH = f(8), sW = f(1.6);
    dm(dW + sW + 0.08, 0.08, sW / 2, dH + 0.04, M.frame, 0.12); dm(0.08, dH, -dW / 2 - 0.04, dH / 2, M.frame, 0.12); dm(0.08, dH, dW / 2 + sW + 0.04, dH / 2, M.frame, 0.12);
    dm(0.06, dH, dW / 2 + 0.03, dH / 2, M.frame, 0.12);
    dm(dW, dH, 0, dH / 2, M.frame, 0.05, -0.02);                                 // the leaf
    dm(dW - 0.26, dH - 0.4, 0, dH / 2 + 0.05, M.glass, 0.03, 0.01);             // its pane
    dm(sW - 0.12, dH - 0.12, dW / 2 + 0.06 + sW / 2, dH / 2, M.glass, 0.03);     // the sidelight
    if (pNorth) dm(sW - 0.12, dH - 0.12, -dW / 2 - 0.06 - sW / 2, dH / 2, M.glass, 0.03);   // (and one each side)
    dm(0.035, f(4), dW / 2 - 0.12, dH * 0.5, new THREE.MeshStandardMaterial({ color: 0xb8b8b4, metalness: 0.9, roughness: 0.25 }), 0.04, 0.07);   // long pull
    let porchRect, porchFront;
    if (!pNorth) {
      // porch: level stone floor, white columns, gable roof facing east
      box(pd, 0.1, pz1 - pz0, M.stone, L / 2 + pd / 2, -0.05, pzC);
      for (const z of [pz0 + 0.2, pz1 - 0.2]) box(0.15, f(8.8), 0.15, M.frame, L / 2 + pd - 0.2, f(4.4), z);   // slim square steel posts
      const pE = f(8.8), pR = pE + f(P.widthFt / 2) * (10 / 12);
      prism([[pz0 - 0.15, pE], [pz1 + 0.15, pE], [pzC, pR]], 'x', L / 2 - 0.05, L / 2 + pd + 0.2, M.wall, 1.016);
      const prs = Math.hypot(f(P.widthFt / 2) + 0.35, pR - pE);
      for (const s of [-1, 1]) {
        const r = mesh(new THREE.BoxGeometry(pd + 0.45, 0.1, prs), M.roof, 1.626);
        const ang = Math.atan2(pR - pE, f(P.widthFt / 2) + 0.15);
        r.position.set(L / 2 + pd / 2 + 0.05, (pE + pR) / 2 + 0.06, pzC + s * (f(P.widthFt / 4) + 0.04)); r.rotation.x = s * ang; g.add(r);
      }
      box(pd + 0.2, 0.22, pz1 - pz0 + 0.3, M.frame, L / 2 + pd / 2, pE - 0.11, pzC);
      porchRect = [L / 2, pz0, L / 2 + pd, pz1]; porchFront = [L / 2 + pd, pzC];
    } else {
      // the north entry: a stone floor two steps up from the court, a pair of stout posts on stone plinths each side, and
      // a steep gable (the main roof's 12:12) whose ridge runs back into the main roof
      const px0 = pxC - pW / 2, px1 = pxC + pW / 2, zF = -W / 2 - pd, pE = f(P.eaveFt ?? 9), pp = D.main.pitch / 12, pR = pE + (pW / 2 + 0.2) * pp;
      box(pW, 0.12, pd, M.stone, pxC, -0.06, (zF + -W / 2) / 2);
      box(pW * 0.6, 0.12, 0.4, M.stone, pxC, -0.18, zF - 0.2); box(pW * 0.6, 0.12, 0.4, M.stone, pxC, -0.3, zF - 0.6);   // the steps down
      for (const x of [px0 + 0.3, px0 + 0.75, px1 - 0.75, px1 - 0.3]) {
        box(0.5, f(2.6), 0.5, M.stone, x, f(1.3), zF + 0.35);
        box(0.24, pE - f(2.6), 0.24, M.frame, x, f(2.6) + (pE - f(2.6)) / 2, zF + 0.35);
      }
      const zBack = -W / 2 + (pR - E) / pitch + 0.15;   // where its ridge meets the main roof
      prism([[px0 - 0.2, pE], [px1 + 0.2, pE], [pxC, pR]], 'z', zF - 0.25, zF + 0.05, M.wall, 1.016);   // the front pediment
      prism([[px0 + 0.1, pE], [px1 - 0.1, pE], [pxC, pR - 0.15]], 'z', zF + 0.05, -W / 2, M.trim);        // the ceiling's hollow, in trim
      const run = pW / 2 + 0.5, ang = Math.atan(pp);
      for (const s2 of [-1, 1]) {
        const r = mesh(new THREE.BoxGeometry(Math.hypot(run, run * pp), 0.12, zBack - zF + 0.5), M.roof);
        worldUV(r.geometry, 1.626); { const uv = r.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i)); }
        r.position.set(pxC + s2 * run / 2, pR - run * pp / 2 + 0.07, (zF - 0.5 + zBack) / 2); r.rotation.z = -s2 * ang; g.add(r);
      }
      box(pW + 0.5, 0.26, 0.3, M.frame, pxC, pE - 0.13, zF + 0.1);   // the beam over the posts
      porchRect = [px0, zF, px1, -W / 2]; porchFront = [pxC, zF - 0.8];
    }

    // ---- dining sunroom (the southwest corner, off the kitchen, for the evening sun at dinner; or southeast with
    // side "east"): low shingled wall, tall glass, shed roof
    const S = D.sunroom, west = S.side !== 'east', sx0 = west ? -L / 2 : L / 2 - f(S.widthFt), sx1 = west ? -L / 2 + f(S.widthFt) : L / 2, sz0 = W / 2, sz1 = W / 2 + f(S.depthFt), sE = f(S.eaveFt);
    const knee = f(2.2);
    box(sx1 - sx0, knee, 0.2, M.wall, (sx0 + sx1) / 2, knee / 2, sz1 - 0.1, 1.016);
    box(0.2, knee, sz1 - sz0, M.wall, sx1 - 0.1, knee / 2, (sz0 + sz1) / 2, 1.016);
    box(0.2, knee, sz1 - sz0, M.wall, sx0 + 0.1, knee / 2, (sz0 + sz1) / 2, 1.016);
    box(sx1 - sx0 - 0.3, sE - knee - 0.3, 0.03, M.sunGlass, (sx0 + sx1) / 2, knee + (sE - knee) / 2 - 0.1, sz1 - 0.1);
    box(0.03, sE - knee - 0.3, sz1 - sz0 - 0.2, M.sunGlass, sx1 - 0.1, knee + (sE - knee) / 2 - 0.1, (sz0 + sz1) / 2);
    box(0.03, sE - knee - 0.3, sz1 - sz0 - 0.2, M.sunGlass, sx0 + 0.1, knee + (sE - knee) / 2 - 0.1, (sz0 + sz1) / 2);
    for (let i = 0; i <= 5; i++) box(0.08, sE - knee, 0.08, M.frame, sx0 + 0.1 + i * (sx1 - sx0 - 0.2) / 5, knee + (sE - knee) / 2, sz1 - 0.08);
    for (let i = 1; i <= 3; i++) for (const x of [sx0 + 0.1, sx1 - 0.1]) box(0.08, sE - knee, 0.08, M.frame, x, knee + (sE - knee) / 2, sz0 + i * (sz1 - sz0) / 4);
    box(sx1 - sx0, 0.18, 0.12, M.frame, (sx0 + sx1) / 2, sE - 0.06, sz1 - 0.08);
    const shedHi = E - 0.25;
    roofSlab(sx0 - 0.25, sx1 + 0.25, [sz1 + 0.35, sE - 0.35 * (shedHi - sE) / (sz1 - sz0)], [sz0, shedHi], M.roof);

    // ---- garage: north of the east end, ridge north-south, doors facing east. Built as real walls round a room, so the
    // door nearest the house can stand open and the garage be walked into; its floor is the parking pad's level.
    // (offsetFt slides it east past the house's east end, so the two don't line up: an offset rather than one flat wall.)
    // Or (side "west") the same building, square to the house the same way, slid over to stand on its own west of the
    // house past a breezeway (breezewayFt) and pushed forwardFt north of the house's north wall; its doors are then on
    // its west side (its east side faces the breezeway), onto a parking court reached by a lane past its north end.
    // Or (at "west") the first one simply slid west, not turned, to the house's west end: still north of the house,
    // doors still facing east, so house and garage make an L with the parking in its crook; outFt is how far its west
    // wall stands past the house's (negative: in from it).
    // It's drawn in its own frame, doors on its +x wall and its length along z; the west one is turned end for end.
    const Ga = D.garage, gWest = Ga.side === 'west', gOff = f(Ga.offsetFt || 0);
    const gDx = !gWest && Ga.at === 'west' ? -L / 2 - f(Ga.outFt || 0) - (L / 2 - f(Ga.widthFt) + gOff) : 0;   // (the slide, in x)
    const gx0 = gWest ? -f(Ga.widthFt) / 2 : L / 2 - f(Ga.widthFt) + gOff, gx1 = gWest ? f(Ga.widthFt) / 2 : L / 2 + gOff;
    const gz0 = gWest ? -f(Ga.depthFt) / 2 : -W / 2 - f(Ga.depthFt), gz1 = gWest ? f(Ga.depthFt) / 2 : -W / 2 + 0.3, gzE = gWest ? gz1 : -W / 2;
    const gxE = -L / 2 - f(Ga.breezewayFt ?? 10), gzN = -W / 2 - f(Ga.forwardFt ?? 10);   // (the west one's east wall and north wall, in the house frame)
    const gOx = gxE - (gx1 - gx0) / 2, gOz = gzN + (gz1 - gz0) / 2;
    const gH = (a, b) => (gWest ? [gOx - a, gOz - b] : [a + gDx, b]);   // garage frame -> house frame
    const gRect = ([a0, b0, a1, b1]) => { const p = gH(a0, b0), q = gH(a1, b1); return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])]; };
    const gg = new THREE.Group(), gMain = g; g = gg;
    const gE = f(Ga.eaveFt), gp = Ga.pitch / 12, gw = gx1 - gx0, gR = gE + gw / 2 * gp, gxc = (gx0 + gx1) / 2, wt = 0.2;
    const gFloor = Math.min(0, (D.padFt - D.ffeFt) * FT);
    const gable = [[gx0, gFloor], [gx1, gFloor], [gx1, gE], [gxc, gR], [gx0, gE]];
    prism(gable, 'z', gz0, gz0 + wt, M.wall, 1.016);                 // north gable
    prism(gable, 'z', gWest ? gz1 - wt : -W / 2 - 0.05, gz1, M.wall, 1.016);   // south gable, against the house (or the west one's east end)
    box(wt, gE - gFloor, gzE - gz0, M.wall, gx0 + wt / 2, (gE + gFloor) / 2, (gz0 + gzE) / 2, 1.016);   // back wall
    // roof slopes run east-west on this one, and carry on south into the house's north slope until they meet it: the
    // ridge dies into the main roof and each slope meets it in a valley, with no gap or step between the two roofs
    const rz0 = gz0 - rk, rz1 = gWest ? gz1 + rk : -W / 2 + (gR + 0.15 - E) / pitch + 0.1;
    // (where the garage stands east of the house, the part of its east slope past the main roof's rake has nothing to
    // run into, so it stops at the garage's own south wall with a short overhang)
    const slab = (s2, u0, u1, z0, z1) => {
      const len = Math.hypot(u1 - u0, (u1 - u0) * gp), r = mesh(new THREE.BoxGeometry(len, 0.12, z1 - z0), M.roof);
      worldUV(r.geometry, 1.626); { const uv = r.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i)); }   // (the seams run down the slope, which here is across the box)
      r.position.set(gxc + s2 * (u0 + u1) / 2, gR - (u0 + u1) / 2 * gp + 0.06, (z0 + z1) / 2); r.rotation.z = -s2 * Math.atan(gp); g.add(r);
    };
    for (const s2 of [-1, 1]) {
      const hxc = gxc + gDx, run = gw / 2 + ov, past = gWest ? run : Math.max(0, Math.min(run, s2 > 0 ? L / 2 + rk - hxc : hxc + L / 2 + rk));
      if (past > 0) slab(s2, 0, past, rz0, rz1);
      if (past < run) slab(s2, past, run, rz0, gz1 + ov * 0.6);
      box(0.04, 0.2, rz1 - rz0, M.frame, gxc + s2 * (gw / 2 + ov), gE - ov * gp - 0.04, (rz0 + Math.min(rz1, gz1 + rk)) / 2);
    }
    // the east wall: piers between the doors and a header above; the open door's bay is left clear
    const dw = f(Ga.doorWidthFt), dh = f(Ga.doorHeightFt), gap = (f(Ga.depthFt) - Ga.doors * dw) / (Ga.doors + 1);
    const openI = Ga.openDoor ?? Ga.doors - 1, doorZ = i => gz0 + gap + dw / 2 + i * (dw + gap);
    box(wt, gE - dh, gzE - gz0, M.wall, gx1 - wt / 2, (gE + dh) / 2, (gz0 + gzE) / 2, 1.016);
    for (let i = 0; i <= Ga.doors; i++) {
      const z0 = i === 0 ? gz0 : doorZ(i - 1) + dw / 2, z1 = i === Ga.doors ? gzE : doorZ(i) - dw / 2;
      box(wt, dh - gFloor, z1 - z0, M.wall, gx1 - wt / 2, (dh + gFloor) / 2, (z0 + z1) / 2, 1.016);
    }
    for (let i = 0; i < Ga.doors; i++) {
      const z = doorZ(i);
      box(0.06, 0.12, dw + 0.12, M.frame, gx1 + 0.03, dh + 0.06, z);                         // head trim
      if (i === openI) {
        // open: the door rolled up under the ceiling on its tracks
        box(dh, 0.05, dw - 0.05, M.frame, gx1 - wt - dh / 2, dh + 0.12, z);
        for (const s2 of [-1, 1]) box(dh + 0.4, 0.04, 0.05, M.concrete, gx1 - wt - dh / 2 - 0.2, dh + 0.17, z + s2 * (dw / 2 + 0.02));
        continue;
      }
      // closed: flush charcoal panels with a band of frosted glass
      box(0.06, dh - gFloor, dw, M.frame, gx1 + 0.02, (dh + gFloor) / 2, z);
      for (let k = 1; k < 4; k++) box(0.07, 0.015, dw - 0.1, M.found, gx1 + 0.03, gFloor + k * (dh - gFloor) / 4, z);
      box(0.07, f(1.1), dw - 0.3, M.sunGlass, gx1 + 0.04, dh - f(1.1), z);
    }
    const gwin = (x, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(f(4), f(3), 0.05), M.glass); m.position.set(x, y, gz0 - 0.03); g.add(m); box(f(4.1), f(3.1), 0.04, M.frame, x, y, gz0 - 0.01); };
    gwin(gxc, gE + f(2.2));
    // inside: concrete floor, drywall, a ceiling, the door to the house (a mudroom) up one step, and a light
    const ix0 = gx0 + wt, ix1 = gx1 - wt, iz0 = gz0 + wt, iz1 = gzE - (gWest ? wt : 0);
    box(ix1 - ix0, 0.14, iz1 - iz0, M.concrete, (ix0 + ix1) / 2, gFloor - 0.03, (iz0 + iz1) / 2);   // (a little above the graded ground, which otherwise flickers through it)
    box(ix1 - ix0, 0.04, iz1 - iz0, M.drywall, (ix0 + ix1) / 2, gE - 0.1, (iz0 + iz1) / 2);
    box(0.02, gE - gFloor, iz1 - iz0, M.drywall, ix0 + 0.01, (gE + gFloor) / 2, (iz0 + iz1) / 2);
    box(ix1 - ix0, gE - gFloor, 0.02, M.drywall, (ix0 + ix1) / 2, (gE + gFloor) / 2, iz0 + 0.01);
    box(ix1 - ix0, gE - gFloor, 0.02, M.drywall, (ix0 + ix1) / 2, (gE + gFloor) / 2, iz1 - 0.01);
    // the door into the house (or, for the west one, out its back wall to the breezeway), with a step
    const mx = gDx < 0 ? ix1 - f(5) : ix0 + f(4), bzL = gOz - (-W / 2 + f(Ga.breezeFromNorthFt ?? 1.5) + f(Ga.breezewayWidthFt ?? 10) / 2);
    if (!gWest) {
      box(f(3), f(6.8), 0.05, M.wood, mx, f(3.4), iz1 - 0.04);
      box(f(3.3), f(7), 0.03, M.frame, mx, f(3.45), iz1 - 0.02);
      box(f(4), -gFloor, f(2), M.concrete, mx, gFloor / 2, iz1 - f(1));
    } else {
      box(wt + 0.06, f(6.8), f(3), M.wood, gx0 + wt / 2, f(3.4), bzL);
      box(wt + 0.04, f(7), f(3.3), M.frame, gx0 + wt / 2, f(3.45), bzL);
      box(f(2), -gFloor, f(4), M.concrete, ix0 + f(1), gFloor / 2, bzL);
    }
    const lamp = new THREE.PointLight(0xfff1d8, 2.5, 12, 1.6); lamp.position.set(gxc, gE - 0.4, (iz0 + iz1) / 2); g.add(lamp);
    if (Ga.cupola) {
      const cy = gR, cs = f(3);
      box(cs, f(2.6), cs, M.trim, gxc, cy + f(1.1), (gz0 + gz1) / 2);
      for (const s2 of [-1, 1]) { box(0.02, f(1.4), cs * 0.7, M.glass, gxc + s2 * (cs / 2 + 0.01), cy + f(1.5), (gz0 + gz1) / 2); box(cs * 0.7, f(1.4), 0.02, M.glass, gxc, cy + f(1.5), (gz0 + gz1) / 2 + s2 * (cs / 2 + 0.01)); }
      const cap = mesh(new THREE.ConeGeometry(cs * 0.85, f(2.2), 4), M.copper); cap.rotation.y = Math.PI / 4; cap.position.set(gxc, cy + f(3.5), (gz0 + gz1) / 2); g.add(cap);
    }

    // the garage's frost wall, under its walls only (its floor is a slab on the ground)
    const gfy = Math.min(gFloor - 0.2, ground.min - 0.3);
    for (const [x0, x1, z0, z1] of [[gx0, gx0 + wt, gz0, gzE], [gx1 - wt, gx1, gz0, gzE], [gx0, gx1, gz0, gz0 + wt], ...(gWest ? [[gx0, gx1, gz1 - wt, gz1]] : [])]) box(x1 - x0 + 0.04, gFloor - gfy, z1 - z0 + 0.04, M.found, (x0 + x1) / 2, (gFloor + gfy) / 2 - 0.01, (z0 + z1) / 2);

    // the garage's parts, in the house frame
    const gDoorRects = [gRect([ix1 - 0.6, doorZ(openI) - dw / 2, gx1 + 0.6, doorZ(openI) + dw / 2])];   // (the open door's bay)
    if (gWest) gDoorRects.push(gRect([gx0 - 0.8, bzL - f(1.8), ix0 + 0.6, bzL + f(1.8)]));         // (and the door to the breezeway)
    g = gMain; g.add(gg);
    if (gWest) { gg.rotation.y = Math.PI; gg.position.set(gOx, 0, gOz); } else gg.position.x = gDx;

    // ---- the breezeway (west garage only): a covered way from the garage's side door to a glass door in the house's
    // west wall, open at the sides on slim posts, under a low gable roof between the two buildings' end walls
    let breeze = null;
    if (gWest) {
      const bz0 = -W / 2 + f(Ga.breezeFromNorthFt ?? 1.5), bz1 = bz0 + f(Ga.breezewayWidthFt ?? 10), bzc = (bz0 + bz1) / 2, bE = f(8.5), bp = 8 / 12;
      const bR = bE + ((bz1 - bz0) / 2 + 0.3) * bp, bx0 = gxE, bx1 = -L / 2;
      box(bx1 - bx0, 0.1, bz1 - bz0 + 0.6, M.stone, (bx0 + bx1) / 2, -0.05, bzc);
      for (const x of [bx0 + 0.35, bx1 - 0.35]) for (const z of [bz0 - 0.1, bz1 + 0.1]) box(0.16, bE, 0.16, M.frame, x, bE / 2, z);
      for (const z of [bz0 - 0.1, bz1 + 0.1]) box(bx1 - bx0, 0.24, 0.16, M.frame, (bx0 + bx1) / 2, bE - 0.12, z);
      for (const s2 of [-1, 1]) roofSlab(bx0, bx1, [bzc + s2 * ((bz1 - bz0) / 2 + 0.35), bE - 0.25 * bp], [bzc, bR], M.roof);
      box(bx1 - bx0, 0.03, bz1 - bz0 + 0.2, M.trim, (bx0 + bx1) / 2, bE - 0.02, bzc);   // its ceiling
      breeze = [bx0, bz0, bx1, bz1];
    }

    // ---- foundation: concrete from the floor down to the ground, so a sloping site shows it
    const lowest = ground.min, fy = Math.min(-0.2, lowest - 0.3);
    const fnd = (x0, x1, z0, z1) => box(x1 - x0 + 0.06, -fy, z1 - z0 + 0.06, M.found, (x0 + x1) / 2, fy / 2 - 0.01, (z0 + z1) / 2);
    fnd(-L / 2, L / 2, -W / 2, W / 2); fnd(sx0, sx1, sz0, sz1); fnd(...porchRect);
    parts.footprints = [   // in the house frame, for grading and for keeping walkers out
      [-L / 2, -W / 2, L / 2, W / 2], [sx0, sz0, sx1, sz1], gRect([gx0, gz0, gx1, gzE]),
    ];
    parts.porch = porchRect; parts.porchFront = porchFront; parts.breezeway = breeze; parts.garageWest = gWest;
    // where to measure the day's sun: the sunroom's glass, and the middle of the solar panels [x, z, height above floor]
    parts.sunSpots = { sunroom: [(sx0 + sx1) / 2, sz1 + 0.1, 1.4], solar: [(dx0 + dx1) / 2, zf / 2, (R + top) / 2 + 0.3] };
    parts.garage = gRect([gx0, gz0, gx1, gz1]);
    parts.garageInside = gRect([ix0, iz0, ix1, iz1]);                   // the room, which may be walked in
    parts.garageDoors = gDoorRects;                                     // the open door's bay (and a side door): free to walk
    parts.garageFloor = gFloor + 0.04;
    parts.bayFront = (i, d) => gH(gx1 + d, doorZ(i));                    // d meters out in front of door i
    // the parking: a pad east of the garage; or for the west one a court west of it, in front of its doors, and a lane
    // from the court past the garage's north end east to the loop
    if (gWest) {
      const gxW = gxE - (gx1 - gx0), cx0 = gxW - f(D.pad.depthFt), lz1 = gzN - 0.6, lz0 = lz1 - f(D.pad.laneFt ?? 14);
      parts.pads = [[cx0, lz0, -L / 2 + f(D.pad.laneEastFt ?? 8), lz1], [cx0, lz0, gxW, gzN + (gz1 - gz0)]];
    } else parts.pads = [[gx1 + gDx, gz0, gx1 + gDx + f(D.pad.widthFt), gz0 + f(D.pad.depthFt)]];
    parts.pad = parts.pads[0];
    parts.ridge = R;
    g.userData = parts;
    return g;
  }
  return { build };
})();
