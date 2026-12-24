#!/usr/bin/env node
// Bakes EBITDA Hero's boats into the 3D models Pine Key uses (pine-key/assets/boats/<kind>.glb).
//   node tools/pine-key-boats.js <path to an ebitdahero checkout> <folder with node_modules/three and esbuild>
// Each file holds a few paint jobs (v0, v1 ...) that share one shape. A boat is flattened to a handful of meshes so a
// bay full of them draws quickly: hull (textured), paint (vertex colors), steel (vertex colors, metal), glass; and per
// motor the same again, with its propeller apart so it can spin. Extras: len, width, seat, stern.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const [EH, MODS] = process.argv.slice(2).map(p => path.resolve(p)), OUT = path.join(__dirname, '../pine-key/assets/boats');
const PAINTS = { runabout: ['#1d3f73', '#2a7a9a', '#8a1c1c'], bowrider: ['#1d4f9a', '#1e1e22', '#b0202a'], pontoon: ['#2a3a4a', '#7a2a22', '#8a7a5c'], cruiser: ['#1d2f5a', '#1e1e22'],
  sailboat: ['#1d2f5a', '#2a7a7a'], jetski: ['#c8302a', '#1d6fb0'], paddleboard: ['#e0522a', '#2a8aa8'], kayak: ['#e07a1a', '#1d8a9a'] };

(async () => {
  const exporter = require(path.join(MODS, 'node_modules/esbuild')).buildSync({ stdin: { contents: "export { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'", resolveDir: MODS }, bundle: true, format: 'iife', globalName: 'EXP', write: false }).outputFiles[0].text;
  const browser = await chromium.launch(), page = await browser.newPage();
  page.on('pageerror', e => console.log('page:', e.message));
  await page.route('**/*', r => r.fulfill({ contentType: 'text/html', body: '<canvas id="c"></canvas>' }));
  await page.goto('http://bake.test/');
  for (const f of ['vendor/three.min.js', 'js/three-setup.js', 'js/graphics.js', 'js/models.js', 'js/models-extra.js', 'js/humans.js']) await page.addScriptTag({ content: fs.readFileSync(path.join(EH, f), 'utf8') });
  await page.addScriptTag({ content: exporter });
  for (const [kind, paints] of Object.entries(PAINTS)) {
    const r = await page.evaluate(async ({ kind, paints }) => {
      let seed = 11; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const scene = new THREE.Scene(), shape = {};   // shape: positions and normals, shared by the paint jobs
      let tris = 0, first = null, warn = [];
      paints.forEach((paint, vi) => {
        const g = Models.vehicle('boat', paint, { kind }), ud = g.userData, body = ud.body;
        ud.driver.removeFromParent(); ud.wake.removeFromParent(); body.rotation.set(0, 0, 0); g.updateMatrixWorld(true);
        const V = new THREE.Group(); V.name = 'v' + vi; scene.add(V);
        const wheels = ud.wheels || [], prop = wheels.map(w => w.children[0]);
        const owner = o => { for (let p = o; p; p = p.parent) { if (prop.includes(p)) return 'prop' + prop.indexOf(p); if (wheels.includes(p)) return 'motor' + wheels.indexOf(p); if (p === ud.paddle) return 'paddle'; } return 'body'; };
        const frames = { body: g }; wheels.forEach((w, i) => { frames['motor' + i] = w; frames['prop' + i] = prop[i]; }); if (ud.paddle) frames.paddle = ud.paddle;
        const parts = {};
        body.traverse(m => {
          if (!m.isMesh || !m.visible) return;
          const own = owner(m), inv = frames[own].matrixWorld.clone().invert(), mw = inv.multiply(m.matrixWorld), nm = new THREE.Matrix3().getNormalMatrix(mw);
          const mats = [].concat(m.material), geo = m.geometry, I = geo.index ? geo.index.array : [...Array(geo.attributes.position.count).keys()];
          const groups = Array.isArray(m.material) && geo.groups.length ? geo.groups : [{ start: 0, count: I.length, materialIndex: 0 }];
          for (const gr of groups) {
            const mat = mats[gr.materialIndex] || mats[0]; if (mat.visible === false) continue;
            const slot = mat.map ? 'map_' + (mat.alphaTest ? 'cut' : 'skin') + (mat.metalness > 0.4 ? 'm' : '') : mat.transparent ? 'glass' : mat.metalness > 0.6 ? 'steel' : 'paint';
            const P = (parts[own + '.' + slot] ||= { own, slot, mat, pos: [], nor: [], uv: [], col: [], n: 0 });
            const v = new THREE.Vector3(), c = mat.color, G = geo.attributes, flip = mw.determinant() < 0;
            for (let i = gr.start; i < gr.start + gr.count; i += 3) for (const k of flip ? [i, i + 2, i + 1] : [i, i + 1, i + 2]) {
              const q = I[k];
              v.fromBufferAttribute(G.position, q).applyMatrix4(mw); P.pos.push(v.x, v.y, v.z);
              v.fromBufferAttribute(G.normal, q).applyMatrix3(nm).normalize(); P.nor.push(v.x, v.y, v.z);
              if (mat.map) P.uv.push(G.uv.getX(q), G.uv.getY(q)); else P.col.push(c.r, c.g, c.b);
              P.n++;
            }
          }
        });
        const nodes = {};
        for (const [name, f] of Object.entries(frames)) {
          const n = nodes[name] = new THREE.Group(); n.name = `v${vi}.${name}`;
          if (name === 'body') V.add(n);
          else { const rel = new THREE.Matrix4().copy((name.startsWith('prop') ? frames[name.replace('prop', 'motor')] : g).matrixWorld).invert().multiply(f.matrixWorld); rel.decompose(n.position, n.quaternion, n.scale); (name.startsWith('prop') ? nodes[name.replace('prop', 'motor')] : V).add(n); }
        }
        for (const [key, P] of Object.entries(parts)) {
          // one index for all paint jobs: corners are welded on place, normal and (textured) uv; colors are per corner's part,
          // so weld on them too and share only if every paint job welds alike
          const map = new Map(), idx = [], pos = [], nor = [], uv = [], col = [];
          for (let i = 0; i < P.n; i++) {
            const a = [...P.pos.slice(i * 3, i * 3 + 3), ...P.nor.slice(i * 3, i * 3 + 3), ...(P.uv.length ? P.uv.slice(i * 2, i * 2 + 2) : [])].map(x => Math.round(x * 2000)).join() + (P.col.length ? ',' + P.col.slice(i * 3, i * 3 + 3).map(x => Math.round(x * 255)).join() : '');
            let j = map.get(a);
            if (j == null) { j = pos.length / 3; map.set(a, j); pos.push(...P.pos.slice(i * 3, i * 3 + 3)); nor.push(...P.nor.slice(i * 3, i * 3 + 3)); if (P.uv.length) uv.push(...P.uv.slice(i * 2, i * 2 + 2)); if (P.col.length) col.push(...P.col.slice(i * 3, i * 3 + 3)); }
            idx.push(j);
          }
          const geo = new THREE.BufferGeometry(), sig = pos.length + ':' + idx.length, S = shape[key];
          if (S && S.sig === sig) { for (const [n, a] of Object.entries(S.attr)) geo.setAttribute(n, a); geo.setIndex(S.index); }
          else {
            if (S) warn.push(key);
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nor.map(x => Math.round(x * 127))), 3, true));
            if (uv.length) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
            geo.setIndex(idx);
            if (!S) shape[key] = { sig, attr: { ...geo.attributes }, index: geo.index };
          }
          if (col.length) geo.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(col.map(x => Math.round(Math.min(1, x) * 255))), 3, true));
          const M = P.mat, mat = new THREE.MeshStandardMaterial({ map: M.map || null, vertexColors: !!col.length, side: M.side, roughness: P.slot === 'paint' ? 0.5 : M.roughness, metalness: P.slot === 'paint' ? 0 : M.metalness, transparent: P.slot === 'glass', opacity: P.slot === 'glass' ? 0.5 : 1, alphaTest: M.alphaTest });
          if (P.slot === 'paint') mat.side = THREE.DoubleSide;
          const mesh = new THREE.Mesh(geo, mat); mesh.name = `v${vi}.${key}`; nodes[P.own].add(mesh); if (!vi) tris += idx.length / 3;
        }
        first ||= { kind, len: ud.len, width: ud.width, seat: { x: ud.seat.x, y: ud.seat.y, z: ud.seat.z }, stern: ud.wake.position.z, paints: paints.length };
      });
      scene.userData = first;
      const buf = await new EXP.GLTFExporter().parseAsync(scene, { binary: true }), b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
      let meshes = 0; scene.children[0].traverse(o => { if (o.isMesh) meshes++; });
      return { b64: btoa(s), tris, meshes, first, warn };
    }, { kind, paints });
    fs.writeFileSync(path.join(OUT, kind + '.glb'), Buffer.from(r.b64, 'base64'));
    console.log(kind, (r.b64.length * 0.75 / 1024 | 0) + ' KB', r.tris, 'tris', r.meshes, 'meshes', JSON.stringify(r.first), 'unshared:', r.warn.join() || 'none');
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
