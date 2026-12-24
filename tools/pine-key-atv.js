#!/usr/bin/env node
// Bakes Pine Key's four-wheeler from barking_dogo's 'ATV from game "PURE"' (Sketchfab, CC BY 4.0): levels it on its
// wheels, splits off the wheels and handlebar so they turn, and brings 263,000 triangles and 26 MB down to phone size.
//   node tools/pine-key-atv.js <atv.glb as downloaded> <folder with node_modules/meshoptimizer>
// → beercan/assets/vehicles/atv.glb, facing +z, wheels on y = 0, in meters
'use strict';
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const [SRC, MODS] = process.argv.slice(2).map(p => path.resolve(p)), OUT = path.join(__dirname, '../beercan/assets/vehicles/atv.glb');
(async () => {
  const browser = await chromium.launch(), page = await browser.newPage(); page.on('pageerror', e => console.log('page:', e.message));
  await page.route('**/*', r => { const u = new URL(r.request().url()).pathname; if (u === '/') return r.fulfill({ contentType: 'text/html', body: '<p>' }); const f = u === '/atv' ? SRC : u === '/three.js' ? path.join(__dirname, '../beercan/vendor/three.min.js') : path.join(MODS, 'node_modules', path.normalize(u)); return r.fulfill({ contentType: /js$/.test(f) ? 'text/javascript' : 'model/gltf-binary', body: fs.readFileSync(f) }); });
  await page.goto('http://bake.test/'); await page.addScriptTag({ url: '/three.js' });
  await page.addScriptTag({ content: require(path.join(MODS, 'node_modules/esbuild')).buildSync({ stdin: { contents: "export { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'", resolveDir: MODS }, bundle: true, format: 'iife', globalName: 'EXP', write: false }).outputFiles[0].text });
  const r = await page.evaluate(async () => {
    const { MeshoptSimplifier: S } = await import('/meshoptimizer/index.js'); await S.ready;
    const Exporter = EXP.GLTFExporter, V = THREE.Vector3, log = [];
    const g = await new Promise(async (ok, no) => new THREE.GLTFLoader().parse(await (await fetch('/atv')).arrayBuffer(), '', ok, no)); g.scene.updateMatrixWorld(true);
    // as modeled the front wheels hang higher than the back ones: tip it down on its wheels, then scale and drop it
    const K = 0.0315, tip = Math.atan2(-2.35 + 5.25, 19.05 + 26.35), fit = new THREE.Matrix4().makeRotationX(tip).premultiply(new THREE.Matrix4().makeScale(K, K, K));
    const front = new V(0, -2.35, 19.05).applyMatrix4(fit), rear = new V(0, -5.25, -26.35).applyMatrix4(fit), R = 7.6 * K; fit.premultiply(new THREE.Matrix4().makeTranslation(0, R - (front.y + rear.y) / 2, -(front.z + rear.z) / 2));
    front.set(0, -2.35, 19.05).applyMatrix4(fit); rear.set(0, -5.25, -26.35).applyMatrix4(fit); const bars = new V(0, 18, 6.2).applyMatrix4(fit);
    const at = { Body: new V(), Handlebar: bars, Wheel_FL: new V(14.75 * K, front.y, front.z), Wheel_FR: new V(-14.75 * K, front.y, front.z), Wheel_RL: new V(14.6 * K, rear.y, rear.z), Wheel_RR: new V(-14.6 * K, rear.y, rear.z) };
    const root = new THREE.Group(), nodes = {}; root.name = 'ATV'; for (const [n, p] of Object.entries(at)) { nodes[n] = new THREE.Group(); nodes[n].name = n; nodes[n].position.copy(p); root.add(nodes[n]); }
    const bins = {}, mats = {};
    g.scene.traverse(m => {
      if (!m.isMesh) return; const G = m.geometry, P = G.attributes.position, N = G.attributes.normal, I = G.index.array, n = P.count, W = [], v = new V(); mats[m.material.name] = m.material;
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); W.push(v.x, v.y, v.z); }
      // loose parts: corners joined by place, then by triangle
      const par = Int32Array.from({ length: n }, (_, i) => i), f = x => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; }, seen = new Map();
      for (let i = 0; i < n; i++) { const k = [0, 1, 2].map(k => Math.round(W[i * 3 + k] * 200)).join(); if (seen.has(k)) par[f(i)] = f(seen.get(k)); else seen.set(k, i); }
      for (let i = 0; i < I.length; i += 3) { par[f(I[i])] = f(I[i + 1]); par[f(I[i + 1])] = f(I[i + 2]); }
      const box = new Map(); for (const i of I) { const c = f(i); let b = box.get(c); if (!b) box.set(c, b = new THREE.Box3()); b.expandByPoint(v.set(W[i * 3], W[i * 3 + 1], W[i * 3 + 2])); }
      const part = new Map(); for (const [c, b] of box) {
        let name = 'Body'; const side = b.min.x > 10.7 ? 'L' : b.max.x < -10.7 ? 'R' : '';
        if (side && m.material.name === 'wheels') for (const [e, y, z] of [['F', -2.35, 19.05], ['R', -5.25, -26.35]]) if (b.min.y > y - 8 && b.max.y < y + 8 && b.min.z > z - 8 && b.max.z < z + 8) name = 'Wheel_' + e + side;
        if (b.min.y > 10.5 && b.max.y > 19 && b.max.z < 12 && b.min.z > 0) name = 'Handlebar'; part.set(c, name);
      }
      const nm = new THREE.Matrix3().getNormalMatrix(new THREE.Matrix4().multiplyMatrices(fit, m.matrixWorld)), uv = G.attributes.uv, u1 = G.attributes.uv1, u2 = G.attributes.uv2; let off = 0; for (let i = 0; i < n; i += 97) off = Math.max(off, Math.abs(uv.getX(i) - u1.getX(i)), Math.abs(uv.getY(i) - u2.getY(i))); log.push(m.name + ' uv sets differ by ' + off.toFixed(4));
      const q = new V(); for (let i = 0; i < I.length; i += 3) { const name = part.get(f(I[i])), key = name + '|' + m.material.name, b = bins[key] ||= { p: [], n: [], u: [], i: [], map: new Map() }, o = at[name];
        for (let k = 0; k < 3; k++) { const s = I[i + k]; v.set(W[s * 3], W[s * 3 + 1], W[s * 3 + 2]).applyMatrix4(fit).sub(o); q.fromBufferAttribute(N, s).applyMatrix3(nm).normalize(); const h = [v.x * 5e3, v.y * 5e3, v.z * 5e3, q.x * 12, q.y * 12, q.z * 12, uv.getX(s) * 2048, uv.getY(s) * 2048].map(Math.round).join(); let j = b.map.get(h); if (j == null) { j = b.p.length / 3; b.map.set(h, j); b.p.push(v.x, v.y, v.z); b.n.push(q.x, q.y, q.z); b.u.push(uv.getX(s), uv.getY(s)); } b.i.push(j); } }
    });
    // textures: the same pictures as JPEGs, the two that need less detail at half size
    const small = (t, size) => { if (!t) return null; const c = document.createElement('canvas'); c.width = c.height = size; c.getContext('2d').drawImage(t.image, 0, 0, size, size); const o = new THREE.CanvasTexture(c); o.flipY = false; o.colorSpace = t.colorSpace; o.wrapS = t.wrapS; o.wrapT = t.wrapT; o.userData.mimeType = 'image/jpeg'; return o; }, made = {};
    for (const [n, M] of Object.entries(mats)) { const mr = small(M.metalnessMap, 512); made[n] = new THREE.MeshStandardMaterial({ name: n, map: small(M.map, 1024), normalMap: small(M.normalMap, n === 'parts_and_engine' ? 1024 : 512), metalnessMap: mr, roughnessMap: mr, metalness: 1, roughness: 1, side: THREE.DoubleSide }); }
    let tris = 0; for (const [key, b] of Object.entries(bins)) {
      const [name, mat] = key.split('|'), P = new Float32Array(b.p), I = new Uint32Array(b.i), n = P.length / 3, A = new Float32Array(n * 5); for (let i = 0; i < n; i++) A.set([b.n[i * 3], b.n[i * 3 + 1], b.n[i * 3 + 2], b.u[i * 2], b.u[i * 2 + 1]], i * 5);
      const want = Math.floor(I.length / 3 * (name === 'Body' ? 0.24 : /Wheel/.test(name) ? 0.42 : 0.35)) * 3, [ix, err] = S.simplifyWithAttributes(I, P, 3, A, 5, [0.35, 0.35, 0.35, 1.2, 1.2], null, want, 0.02, ['Prune']), [re, unique] = S.compactMesh(ix);
      const p = new Float32Array(unique * 3), nn = new Int8Array(unique * 3), uu = new Float32Array(unique * 2); for (let i = 0; i < n; i++) { const j = re[i]; if (j === 0xffffffff) continue; p.set(P.subarray(i * 3, i * 3 + 3), j * 3); nn.set([0, 1, 2].map(k => Math.round(b.n[i * 3 + k] * 127)), j * 3); uu.set([b.u[i * 2], b.u[i * 2 + 1]], j * 2); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nn, 3, true)); geo.setAttribute('uv', new THREE.BufferAttribute(uu, 2)); geo.setIndex(new THREE.BufferAttribute(unique < 65536 ? new Uint16Array(ix) : ix, 1));
      const me = new THREE.Mesh(geo, made[mat]); me.name = name + '_' + mat; nodes[name].add(me); tris += ix.length / 3; log.push(`${key} ${I.length / 3} -> ${ix.length / 3} (${err.toFixed(4)})`);
    }
    root.updateMatrixWorld(true); const B = new THREE.Box3().setFromObject(root); log.push('box ' + [...B.min.toArray(), ...B.max.toArray()].map(v => v.toFixed(2)), 'bars ' + bars.toArray().map(v => v.toFixed(3)), 'R ' + R.toFixed(3), 'tris ' + tris);
    const buf = new Uint8Array(await new Exporter().parseAsync(root, { binary: true })); let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192)); return { log, b64: btoa(s) };
  });
  fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, Buffer.from(r.b64, 'base64')); console.log(r.log.join('\n'), '\n' + (fs.statSync(OUT).size / 1024 | 0) + ' KB'); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
