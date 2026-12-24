#!/usr/bin/env node
// Bakes Pine Key's helicopter from GAMICO's "Robinson R66 Helicopter" (Sketchfab, CC BY 4.0): scales it to the real
// one's 10.06 m rotor, stands it on its skids, keeps the two rotors apart so they spin, and thins it out for phones.
//   node tools/pine-key-heli.js <helicopter.glb as downloaded> <folder with node_modules/meshoptimizer>
// → beercan/assets/vehicles/heli.glb: nodes Body, Rotor, TailRotor; facing +z, skids on y = 0, in meters
'use strict';
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const GAME = path.join(__dirname, '../beercan');
const [SRC, MODS] = process.argv.slice(2).map(p => path.resolve(p)), OUT = path.join(GAME, 'assets/vehicles/heli.glb');
(async () => {
  const browser = await chromium.launch(), page = await browser.newPage(); page.on('pageerror', e => console.log('page:', e.message));
  await page.route('**/*', r => { const u = new URL(r.request().url()).pathname; if (u === '/') return r.fulfill({ contentType: 'text/html', body: '<p>' }); const f = u === '/src' ? SRC : u === '/three.js' ? path.join(GAME, 'vendor/three.min.js') : path.join(MODS, 'node_modules', path.normalize(u)); return r.fulfill({ contentType: /js$/.test(f) ? 'text/javascript' : 'model/gltf-binary', body: fs.readFileSync(f) }); });
  await page.goto('http://bake.test/'); await page.addScriptTag({ url: '/three.js' });
  await page.addScriptTag({ content: require(path.join(MODS, 'node_modules/esbuild')).buildSync({ stdin: { contents: "export { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'", resolveDir: MODS }, bundle: true, format: 'iife', globalName: 'EXP', write: false }).outputFiles[0].text });
  const r = await page.evaluate(async () => {
    const { MeshoptSimplifier: S } = await import('/meshoptimizer/index.js'); await S.ready;
    const V = THREE.Vector3, log = [], g = await new Promise(async (ok, no) => new THREE.GLTFLoader().parse(await (await fetch('/src')).arrayBuffer(), '', ok, no)); g.scene.updateMatrixWorld(true);
    const find = n => { let f = null; g.scene.traverse(o => { if (!f && o.name === n) f = o; }); return f; }, boxOf = o => new THREE.Box3().setFromObject(o), rotor = find('_main_rotor_1'), tail = find('_tail_rotor_1'), blur = find('_blur'); blur.removeFromParent();
    // the rotor's reach (its farthest corner from the mast) sets the scale
    const hub = rotor.getWorldPosition(new V()), v = new V(); let reach = 0; rotor.traverse(m => { if (!m.isMesh) return; const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); reach = Math.max(reach, Math.hypot(v.x - hub.x, v.z - hub.z)); } });
    const K = 5.03 / reach, all = boxOf(g.scene), c = boxOf(find('_fuselage')).getCenter(new V()), noseIsZ = tail.getWorldPosition(new V()).z < c.z;
    const fit = new THREE.Matrix4().makeTranslation(-hub.x * K, -all.min.y * K, -hub.z * K).multiply(new THREE.Matrix4().makeScale(K, K, K)); log.push('nose +z: ' + noseIsZ);
    const at = { Body: new V(), Rotor: hub.clone().applyMatrix4(fit), TailRotor: boxOf(tail).getCenter(new V()).applyMatrix4(fit) }, root = new THREE.Group(), nodes = {}; root.name = 'Helicopter'; for (const [n, p] of Object.entries(at)) { nodes[n] = new THREE.Group(); nodes[n].name = n; nodes[n].position.copy(p); root.add(nodes[n]); log.push(n + ' ' + p.toArray().map(x => x.toFixed(2))); }
    const seat = boxOf(find('_pilot_seat')); log.push('pilot seat ' + [seat.min.clone().applyMatrix4(fit), seat.max.clone().applyMatrix4(fit)].map(p => p.toArray().map(x => x.toFixed(2)))); const hinge = find('_right_cyclic_hinge').getWorldPosition(new V()).applyMatrix4(fit); log.push('cyclic ' + hinge.toArray().map(x => x.toFixed(2)));
    const bins = {}, mats = {}, inside = (o, p) => { for (; o; o = o.parent) if (o === p) return true; return false; }, q = new V();
    g.scene.traverse(m => {
      if (!m.isMesh) return; const G = m.geometry, P = G.attributes.position, N = G.attributes.normal, U = G.attributes.uv, I = G.index.array, name = inside(m, rotor) ? 'Rotor' : inside(m, tail) ? 'TailRotor' : 'Body', key = name + '|' + m.material.name, o = at[name], b = bins[key] ||= { p: [], n: [], u: [], i: [], map: new Map() }, mw = new THREE.Matrix4().multiplyMatrices(fit, m.matrixWorld), nm = new THREE.Matrix3().getNormalMatrix(mw), flip = mw.determinant() < 0; mats[m.material.name] = m.material;
      for (let i = 0; i < I.length; i += 3) for (const s of flip ? [I[i], I[i + 2], I[i + 1]] : [I[i], I[i + 1], I[i + 2]]) { v.fromBufferAttribute(P, s).applyMatrix4(mw).sub(o); q.fromBufferAttribute(N, s).applyMatrix3(nm).normalize(); const uv = U ? [U.getX(s), U.getY(s)] : [0, 0], h = [v.x * 4e3, v.y * 4e3, v.z * 4e3, q.x * 10, q.y * 10, q.z * 10, uv[0] * 2048, uv[1] * 2048].map(Math.round).join(); let j = b.map.get(h); if (j == null) { j = b.p.length / 3; b.map.set(h, j); b.p.push(v.x, v.y, v.z); b.n.push(q.x, q.y, q.z); b.u.push(...uv); } b.i.push(j); }
    });
    const seen = new Map(), small = (t, max, png) => { if (!t) return null; const id = t.uuid + max; if (seen.has(id)) return seen.get(id); const w = Math.min(max, t.image.width), h = Math.min(max, t.image.height), c2 = document.createElement('canvas'); c2.width = w; c2.height = h; c2.getContext('2d').drawImage(t.image, 0, 0, w, h); const o = new THREE.CanvasTexture(c2); o.flipY = false; o.colorSpace = t.colorSpace; o.wrapS = t.wrapS; o.wrapT = t.wrapT; o.userData.mimeType = png ? 'image/png' : 'image/jpeg'; seen.set(id, o); return o; }, made = {};
    for (const [n, M] of Object.entries(mats)) { const clear = M.transparent, big = /Exterior/.test(n); made[n] = new THREE.MeshStandardMaterial({ name: n, color: M.color, map: small(M.map, big ? 1024 : 256, clear), normalMap: big ? small(M.normalMap, 512) : null, metalnessMap: big ? small(M.metalnessMap, 512) : null, roughnessMap: big ? small(M.roughnessMap, 512) : null, metalness: M.metalness, roughness: M.roughness, side: M.side, transparent: clear, opacity: clear ? Math.min(0.4, M.opacity) : 1 }); log.push(n + ' ' + M.color.getHexString() + (M.map ? ' map' : '') + (clear ? ' clear ' + M.opacity : '')); }
    let tris = 0; for (const [key, b] of Object.entries(bins)) {
      const [name, mat] = key.split('|'), P = new Float32Array(b.p), I = new Uint32Array(b.i), n = P.length / 3, A = new Float32Array(n * 5); for (let i = 0; i < n; i++) A.set([b.n[i * 3], b.n[i * 3 + 1], b.n[i * 3 + 2], b.u[i * 2], b.u[i * 2 + 1]], i * 5);
      const keep = /Exterior|Glass/.test(mat) ? 0.42 : /Bolts|Chair|Case|Set_6|474/.test(mat) ? 0.12 : 0.3, want = Math.max(40, Math.floor(I.length / 3 * keep)) * 3, [ix, err] = S.simplifyWithAttributes(I, P, 3, A, 5, [0.35, 0.35, 0.35, 0.6, 0.6], null, want, 0.02, ['Prune']); if (!ix.length) continue; const [re, unique] = S.compactMesh(ix);
      const p = new Float32Array(unique * 3), nn = new Int8Array(unique * 3), uu = new Float32Array(unique * 2); for (let i = 0; i < n; i++) { const j = re[i]; if (j === 0xffffffff) continue; p.set(P.subarray(i * 3, i * 3 + 3), j * 3); nn.set([0, 1, 2].map(k => Math.round(b.n[i * 3 + k] * 127)), j * 3); uu.set([b.u[i * 2], b.u[i * 2 + 1]], j * 2); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nn, 3, true)); if (made[mat].map || made[mat].normalMap) geo.setAttribute('uv', new THREE.BufferAttribute(uu, 2)); geo.setIndex(new THREE.BufferAttribute(unique < 65536 ? new Uint16Array(ix) : ix, 1));
      const me = new THREE.Mesh(geo, made[mat]); me.name = name + '_' + mat; nodes[name].add(me); tris += ix.length / 3; if (I.length > 6000) log.push(`${key} ${I.length / 3} -> ${ix.length / 3} (${err.toFixed(4)})`);
    }
    root.updateMatrixWorld(true); const B = new THREE.Box3().setFromObject(root); log.push('box ' + [...B.min.toArray(), ...B.max.toArray()].map(x => x.toFixed(2)), 'tris ' + tris);
    const buf = new Uint8Array(await new EXP.GLTFExporter().parseAsync(root, { binary: true })); let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192)); return { log, b64: btoa(s) };
  });
  fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, Buffer.from(r.b64, 'base64')); console.log(r.log.join('\n'), '\n' + (fs.statSync(OUT).size / 1024 | 0) + ' KB'); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
