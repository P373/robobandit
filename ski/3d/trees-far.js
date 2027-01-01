// Far trees: every tree on the map, out to the horizon, as one picture each (an impostor: two triangles turned to
// face the camera). The pictures are grown and photographed once when the page loads, one per kind of tree, the way
// our other 3D viewers grow their trees: a bark trunk forking into limbs and twigs, and cards of needle sprays or twig
// haze round the crown. Here they are dressed for a New Hampshire winter: spruce,
// fir and hemlock in dark tiers with snow lying on the boughs, white and red pine with flat upturned tufts, bare
// maple and oak in a lilac-grey haze of twigs, birch with its white trunk, beech holding its dead tan leaves.
// Near the camera the game's own 3D trees take over (updateTrees in game.js); this layer draws only beyond them.
'use strict';

const CranFarTrees = (() => {
  const TAU = Math.PI * 2;
  let seed = 1013; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };

  // ---- textures: pale, so the colors tint them
  const textures = () => {
    seed = 77;
    const needle = canvasTex(256, 256, (g) => {
      for (let t = 0; t < 14; t++) {
        const x0 = 128 + (rnd() - 0.5) * 130, y0 = 128 + (rnd() - 0.5) * 130, a = rnd() * TAU, L = 70 + rnd() * 60;
        g.strokeStyle = 'rgba(70,64,52,.9)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0 - Math.cos(a) * L / 2, y0 - Math.sin(a) * L / 2); g.lineTo(x0 + Math.cos(a) * L / 2, y0 + Math.sin(a) * L / 2); g.stroke();
        for (let i = 0; i < 70; i++) {
          const f = rnd() - 0.5, px = x0 + Math.cos(a) * L * f, py = y0 + Math.sin(a) * L * f, side = i % 2 ? 1 : -1, b = a + side * (0.6 + rnd() * 0.7), n = 14 + rnd() * 14;
          const v = Math.round(160 + rnd() * 90); g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 3;
          g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * n, py + Math.sin(b) * n); g.stroke();
        }
      }
    });
    // bare twigs: a fan of fine forking lines, the haze a leafless crown makes from afar
    const twig = canvasTex(256, 256, (g) => {
      const br = (x, y, a, L, w, d) => {
        const x2 = x + Math.cos(a) * L, y2 = y + Math.sin(a) * L; g.strokeStyle = `rgba(235,230,235,${0.95 - d * 0.06})`; g.lineWidth = w + 1.5;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
        if (d < 5) for (let i = 0; i < 2 + (rnd() < 0.4); i++) br(x2, y2, a + (rnd() - 0.5) * 1.3, L * (0.6 + rnd() * 0.2), Math.max(1, w * 0.7), d + 1);
      };
      for (let i = 0; i < 7; i++) br(128 + (rnd() - 0.5) * 60, 250, -Math.PI / 2 + (rnd() - 0.5) * 1.4, 52, 5, 0);
    });
    // a spray of dead beech leaves
    const leaf = canvasTex(256, 256, (g) => {
      for (let i = 0; i < 110; i++) {
        const a = rnd() * TAU, r = Math.sqrt(rnd()) * 112, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, L = 12 + rnd() * 8, v = Math.round(180 + rnd() * 70);
        g.save(); g.translate(x, y); g.rotate(a + (rnd() - 0.5) * 1.6); g.fillStyle = `rgb(${v},${v},${v})`;
        g.beginPath(); g.moveTo(0, -L); g.quadraticCurveTo(L * 0.55, 0, 0, L); g.quadraticCurveTo(-L * 0.55, 0, 0, -L); g.fill(); g.restore();
      }
    });
    return { needle, twig, leaf };
  };

  // ---- growing a tree, in meters (then photographed to fill its picture; each tree stretches it to its own size)
  const up = new THREE.Vector3(0, 1, 0), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion();
  function grower() {
    const wood = [], cards = [];
    const limb = (a, dir, len, r0, r1) => {
      const geo = new THREE.CylinderGeometry(r1, r0, len, 6, 1, true).translate(0, len / 2, 0);
      geo.applyMatrix4(M4.compose(a, Q.setFromUnitVectors(up, dir.clone().normalize()), new THREE.Vector3(1, 1, 1)));
      wood.push(geo); return a.clone().addScaledVector(dir.clone().normalize(), len);
    };
    // a card at p, `size` across, lying mostly level or facing any way; snow: lit white where it faces up
    const card = (p, size, level, snow) => {
      const q = new THREE.Quaternion().setFromEuler(level ? new THREE.Euler(-Math.PI / 2 + (rnd() - 0.5) * 0.8, rnd() * TAU, (rnd() - 0.5) * 0.5, 'YXZ') : new THREE.Euler(rnd() * TAU, rnd() * TAU, rnd() * TAU));
      const ux = new THREE.Vector3(1, 0, 0).applyQuaternion(q).multiplyScalar(size / 2), uy = new THREE.Vector3(0, 1, 0).applyQuaternion(q).multiplyScalar(size / 2);
      cards.push({ c: [p.clone().sub(ux).sub(uy), p.clone().add(ux).sub(uy), p.clone().add(ux).add(uy), p.clone().sub(ux).add(uy)], n: new THREE.Vector3(p.x, 0.5, p.z).normalize(), snow });
    };
    return { wood, cards, limb, card };
  }
  // the light is baked in: a crown lit from the upper left, in front (where the winter sun stands as you look at it)
  const LDIR = new THREE.Vector3(-0.6, 0.9, 1).normalize();
  function cardGeo(cards, col, snowCol) {
    const pos = [], nor = [], uv = [], cl = [], idx = [];
    for (const { c, n, snow } of cards) {
      const b = pos.length / 3, sh = snow ? 0.9 + 0.12 * Math.max(0, n.dot(LDIR)) : 0.62 + 0.55 * Math.max(0, n.dot(LDIR)) + 0.1 * (rnd() - 0.5), k = (snow ? snowCol : col).clone().multiplyScalar(sh);
      for (const v of c) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); cl.push(k.r, k.g, k.b); }
      uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); geo.setIndex(idx);
    return geo;
  }
  function mergeWood(list) {
    const pos = [], nor = [], idx = []; let base = 0;
    for (const g of list) {
      const P = g.attributes.position, N = g.attributes.normal;
      for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); }
      for (const i of g.index.array) idx.push(base + i);
      base += P.count; g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setIndex(idx);
    return out;
  }
  // a conifer: a trunk, whorls of boughs up it (shorter toward the top), each carrying needle sprays, snow on the level
  // ones; spire: a spruce's narrow point, against a pine's open, flat-topped crown
  function conifer({ H, low, step, reach, droop, per, gaps, r0, tips, snow, s0 }) {
    seed = s0; const G = grower();
    G.limb(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, 1, 0), H + 0.4, r0, 0.06);
    let whorl = 0;
    for (let y = low; y < H - 0.8; y += step * (0.8 + rnd() * 0.4), whorl++) {
      const f = (H - y) / (H - low), n = per + Math.floor(rnd() * 2);
      for (let i = 0; i < n; i++) {
        if (rnd() < gaps) continue;
        const a = (i / n) * TAU + whorl * 1.3 + rnd() * 0.7, L = reach * (0.25 + 0.75 * f) * (0.8 + rnd() * 0.4), dir = new THREE.Vector3(Math.cos(a), droop + rnd() * 0.14, Math.sin(a)).normalize(), from = new THREE.Vector3(0, y, 0);
        G.limb(from, dir, L, 0.06 + 0.08 * f, 0.02);
        for (let t = 0.3; t <= 1.001; t += 0.23) {
          const at = from.clone().addScaledVector(dir, L * t); at.y += tips * t * t * L;
          G.card(at, 2.4 * (0.75 + 0.5 * f), true, false); if (rnd() < 0.5) G.card(at, 2 * (0.7 + 0.5 * f), false, false);
          if (rnd() < snow) G.card(at.clone().add(new THREE.Vector3(0, 0.12, 0)), 1.9 * (0.75 + 0.5 * f), true, true);
        }
      }
    }
    for (let i = 0; i < 5; i++) G.card(new THREE.Vector3((rnd() - 0.5) * 0.4, H - 0.9 + i * 0.3, (rnd() - 0.5) * 0.4), 1.2, i % 2 === 0, false);
    return { G, H: H + 0.5, R: reach };
  }
  // a bare hardwood: trunk to the fork, limbs out and up, twigs off each, twig-haze cards round the tips (or, on a
  // beech, its dead leaves)
  function hardwood({ fork, spread, limbs, limbLen, crownH, haze, s0 }) {
    seed = s0; const G = grower();
    const top = G.limb(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3((rnd() - 0.5) * 0.08, 1, (rnd() - 0.5) * 0.08), fork + 0.3, 0.32, 0.2);
    const tips = [];
    for (let i = 0; i < limbs; i++) {
      const a = (i / limbs) * TAU + rnd() * 0.6, rise = 0.9 + rnd() * 0.8, from = top.clone().add(new THREE.Vector3(0, -rnd() * 1.2, 0));
      const end = G.limb(from, new THREE.Vector3(Math.cos(a) * spread, rise, Math.sin(a) * spread), limbLen * (0.8 + rnd() * 0.4), 0.17, 0.08);
      for (let j = 0; j < 2; j++) {
        const b = a + (j ? 0.7 : -0.7) * (0.6 + rnd() * 0.6);
        tips.push(G.limb(end, new THREE.Vector3(Math.cos(b) * spread, 0.7 + rnd() * 0.8, Math.sin(b) * spread), limbLen * (0.45 + rnd() * 0.3), 0.07, 0.025));
      }
      tips.push(end);
    }
    const center = new THREE.Vector3(0, fork + crownH * 0.5, 0);
    for (const t of tips) for (let i = 0; i < haze; i++) G.card(t.clone().add(new THREE.Vector3((rnd() - 0.5) * 2.4, (rnd() - 0.2) * 2, (rnd() - 0.5) * 2.4)), 2.6 + rnd() * 1.2, false, false);
    for (let i = 0; i < haze * 3; i++) { const a = rnd() * TAU, r = rnd() * limbLen * spread; G.card(center.clone().add(new THREE.Vector3(Math.cos(a) * r, (rnd() - 0.5) * crownH * 0.6, Math.sin(a) * r)), 3 + rnd(), false, false); }
    const box = new THREE.Box3(); for (const c of G.cards) for (const v of c.c) box.expandByPoint(v);
    return { G, H: box.max.y, R: Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z) * 0.85 };
  }

  // the kinds, numbered as trees.bin numbers them: 0 maple and oak, 1 spruce and fir, 2 white pine, 3 hemlock,
  // 4 birch, 5 beech, 6 red pine
  const C = (s) => new THREE.Color(s), SNOW = C('#eef3fa');
  const KINDS = [
    { grow: () => hardwood({ fork: 6, spread: 1, limbs: 6, limbLen: 4, crownH: 7, haze: 4, s0: 1013 }), bark: C('#5e504c'), card: C('#857a80'), tex: 'twig' },
    { grow: () => conifer({ H: 16, low: 1.2, step: 0.8, reach: 3.2, droop: -0.18, per: 6, gaps: 0.05, r0: 0.3, tips: 0.02, snow: 0.55, s0: 3301 }), bark: C('#4a3c34'), card: C('#3a6046'), tex: 'needle' },
    { grow: () => conifer({ H: 20, low: 6, step: 1.5, reach: 4.8, droop: 0.04, per: 4, gaps: 0.25, r0: 0.38, tips: 0.06, snow: 0.45, s0: 6151 }), bark: C('#5a4a42'), card: C('#4c7456'), tex: 'needle' },
    { grow: () => conifer({ H: 17, low: 1.5, step: 0.9, reach: 3.8, droop: -0.1, per: 6, gaps: 0.1, r0: 0.32, tips: 0.03, snow: 0.45, s0: 5023 }), bark: C('#4f4038'), card: C('#44705a'), tex: 'needle' },
    { grow: () => hardwood({ fork: 5, spread: 0.7, limbs: 5, limbLen: 3.4, crownH: 7, haze: 3, s0: 2741 }), bark: C('#e9e6df'), card: C('#958c92'), tex: 'twig' },
    { grow: () => hardwood({ fork: 4.5, spread: 0.95, limbs: 6, limbLen: 3.6, crownH: 6.5, haze: 4, s0: 8933 }), bark: C('#6a5c56'), card: C('#a0835c'), tex: 'leaf' },
    { grow: () => conifer({ H: 15, low: 7, step: 0.8, reach: 3.4, droop: 0.12, per: 5, gaps: 0.15, r0: 0.3, tips: 0.12, snow: 0.45, s0: 4099 }), bark: C('#9a5a3a'), card: C('#5a7e50'), tex: 'needle' },
  ];
  // the picture frames the tree from VB to VT of its height (seen from 10 degrees up, its base sits a little above the
  // frame's foot and the nearer boughs hang below it)
  const CELLS = 8, CW = 256, CH = 512, VB = -0.2, VT = 1.03;

  // grow each kind and photograph it from the side into its cell of one picture (2048 x 512, mipmapped)
  function bake(renderer) {
    const T = textures(), scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#e6eeff', '#8a8aa0', 1.3));
    const sun = new THREE.DirectionalLight('#fff4e2', 2.2); sun.position.set(-0.6, 0.9, 1); scene.add(sun);
    const rt = new THREE.WebGLRenderTarget(CELLS * CW, CH, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    const cam = new THREE.OrthographicCamera(-1, 1, 1, 0, -50, 50), tilt = 0.17; cam.position.set(0, 10 * Math.sin(tilt), 10 * Math.cos(tilt)); cam.lookAt(0, 0, 0);
    const prevT = renderer.getRenderTarget(), prevC = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha(), prevSh = renderer.shadowMap.enabled;
    renderer.setRenderTarget(rt); renderer.setClearColor('#4a5048', 0); renderer.clear();
    const sizes = [];
    KINDS.forEach((k, i) => {
      const t = k.grow(), grp = new THREE.Group();
      grp.add(new THREE.Mesh(mergeWood(t.G.wood), new THREE.MeshLambertMaterial({ color: k.bark })));
      grp.add(new THREE.Mesh(cardGeo(t.G.cards, k.card, SNOW), new THREE.MeshBasicMaterial({ map: T[k.tex], vertexColors: true, alphaTest: 0.35, side: THREE.DoubleSide })));
      // normalised: 1 tall, 1 in crown radius (each tree is stretched back out to its own height and crown)
      grp.scale.set(1 / t.R, 1 / t.H, 1 / t.R); scene.add(grp);
      cam.left = -1.1; cam.right = 1.1; cam.top = VT; cam.bottom = VB; cam.updateProjectionMatrix();
      rt.viewport.set(i * CW, 0, CW, CH); rt.scissor.set(i * CW, 0, CW, CH); rt.scissorTest = true;
      renderer.setRenderTarget(rt); renderer.render(scene, cam);
      scene.remove(grp); grp.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      sizes.push([t.H, t.R]);
    });
    rt.scissorTest = false; rt.viewport.set(0, 0, CELLS * CW, CH);
    renderer.setRenderTarget(prevT); renderer.setClearColor(prevC, prevA); renderer.shadowMap.enabled = prevSh;
    Object.values(T).forEach((t) => t.dispose());
    rt.texture.anisotropy = 4; rt.texture.rt = rt;
    return rt.texture;
  }

  // the layer: every tree as a picture, in tiles the camera can skip when they're out of view
  function build({ renderer, scene, TX, TZ, TH, TC, TK, heightAt, tile = 340 }) {
    const tex = bake(renderer), n = TX.length;
    const U = {
      uTex: { value: tex }, uNear: { value: new THREE.Vector3(0, 0, -1) }, uFar: { value: 6000 }, uLight: { value: 1 },
      uCells: { value: CELLS }, uLift: { value: 0 },
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: U, fog: true, side: THREE.DoubleSide,
      vertexShader: `
        attribute vec4 aP; attribute vec4 aS;
        uniform vec3 uNear; uniform float uFar; uniform float uCells; uniform float uLift;
        varying vec2 vUv; varying float vShade;
        #include <common>
        #include <fog_pars_vertex>
        #include <logdepthbuf_pars_vertex>
        void main() {
          vec3 base = aP.xyz; vec3 toCam = cameraPosition - base; float d = length(toCam.xz);
          float dn = length(base.xz - uNear.xy);
          // inside the near ring the 3D trees stand instead; beyond uFar, nothing
          if ((uNear.z > 0.0 && dn < uNear.z) || d > uFar) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
          vec3 side = normalize(vec3(toCam.z, 0.0, -toCam.x));
          // seen from high above, lean the picture back, part way toward facing the camera, so the woods don't go thin
          vec3 dc = normalize(toCam); vec3 full = normalize(vec3(0.0, 1.0, 0.0) - dc * dc.y);
          vec3 upv = normalize(mix(vec3(0.0, 1.0, 0.0), full, smoothstep(0.25, 1.0, dc.y) * 0.7));
          vec3 p = base + side * position.x * aS.x + upv * (-0.2000 + position.y * 1.2300) * aS.y;
          vUv = vec2((aS.z + (aS.x < 0.0 ? 1.0 - (position.x + 0.5) : position.x + 0.5)) / uCells, position.y);
          vShade = aP.w;
          vec4 mvPosition = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <logdepthbuf_vertex>
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform sampler2D uTex; uniform float uLight;
        varying vec2 vUv; varying float vShade;
        #include <common>
        #include <fog_pars_fragment>
        #include <logdepthbuf_pars_fragment>
        void main() {
          #include <logdepthbuf_fragment>
          vec4 c = texture2D(uTex, vUv);
          // far off, the mipmaps thin the fine boughs and twigs out; hold the crown's coverage as it shrinks
          vec2 px = vUv * vec2(2048.0, 512.0); float lod = max(0.0, 0.5 * log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px)))));
          c.a *= 1.0 + 0.28 * lod;
          if (c.a < 0.42) discard;
          gl_FragColor = vec4(c.rgb * vShade * uLight, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    // the quad: x across (-0.5..0.5), y up (0..1)
    const quad = new THREE.BufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
    // tiles
    const byTile = new Map();
    let minX = Infinity, minZ = Infinity; for (let i = 0; i < n; i++) { if (TX[i] < minX) minX = TX[i]; if (TZ[i] < minZ) minZ = TZ[i]; }
    for (let i = 0; i < n; i++) { const k = Math.floor((TX[i] - minX) / tile) * 1000 + Math.floor((TZ[i] - minZ) / tile); let a = byTile.get(k); if (!a) byTile.set(k, (a = [])); a.push(i); }
    const group = new THREE.Group(); group.name = 'farTrees';
    // widths and heights: the picture spans 2.2 crown radii across and 1.06 tree heights up (as the camera framed it)
    const WK = [2.2, 2.2, 2.2, 2.25, 2.2, 2.2, 2.2];
    for (const ids of byTile.values()) {
      const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position);
      const aP = new Float32Array(ids.length * 4), aS = new Float32Array(ids.length * 4), box = new THREE.Box3();
      ids.forEach((i, j) => {
        const y = heightAt(TX[i], TZ[i]) - 0.3, k = TK[i] % 7, h = TH[i], r = TC[i] * (k === 1 || k === 3 ? 1.02 : 1), flip = (i * 2654435761 >>> 0) % 2 ? -1 : 1;
        aP.set([TX[i], y, TZ[i], 0.82 + ((i * 40503) % 97) / 97 * 0.3], j * 4);
        aS.set([flip * r * WK[k], h, k, 0], j * 4);
        box.expandByPoint(new THREE.Vector3(TX[i], y, TZ[i])); box.expandByPoint(new THREE.Vector3(TX[i], y + h * 1.1, TZ[i]));
      });
      g.setAttribute('aP', new THREE.InstancedBufferAttribute(aP, 4)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(aS, 4));
      g.instanceCount = ids.length; box.expandByScalar(12); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(g, mat); m.frustumCulled = true; group.add(m);
    }
    scene.add(group);
    return { group, uniforms: U, material: mat, texture: tex };
  }
  return { build, bake, KINDS };
})();
