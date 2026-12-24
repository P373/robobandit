#!/usr/bin/env node
// Bakes a beach crowd for Pine Key from EBITDA Hero's people (Quaternius' CC0 bodies and animations): four beachgoers,
// each simplified to about 1,500 triangles, with every frame of a few animations written out as positions, so the
// graphics card can animate hundreds at once with no skeletons.
//   node tools/pine-key-crowd.js <path to an ebitdahero checkout> <folder with node_modules/meshoptimizer>
// → beercan/assets/people/crowd.json (the layout) and crowd.bin (per person: index u16, region u8, shade u8, then per
//   frame int16 positions (mm) and int8 normals).
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const [EH, MODS] = process.argv.slice(2).map(p => path.resolve(p)), OUT = path.join(__dirname, '../beercan/assets/people');
const FRAMES = 14, REGION = { skin: 0, top: 1, bottom: 2, hair: 3, dark: 4 };
const DRY = ['Idle_Loop', 'Idle_Talking_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Punch_Jab', 'Punch_Cross', 'Hit_Head', 'Hit_Chest', 'Death01'];   // (the last five play once)
const PEOPLE = {
  m1: { o: { sex: 'm', hairStyle: 'short', outfit: 'tee' }, bare: true, clips: [...DRY, 'Swim_Idle_Loop'] },
  m2: { o: { sex: 'm', hairStyle: 'buzz', beard: 'full', outfit: 'tee' }, clips: DRY },
  f1: { o: { sex: 'f', hairStyle: 'long', outfit: 'tee' }, tank: true, clips: [...DRY, 'Swim_Idle_Loop'] },
  f2: { o: { sex: 'f', hairStyle: 'bun', outfit: 'tee' }, clips: DRY },
};
(async () => {
  const { MeshoptSimplifier } = await import(path.join(MODS, 'node_modules/meshoptimizer/index.js')); await MeshoptSimplifier.ready;
  const browser = await chromium.launch(), chunks = [], meta = { frames: FRAMES, people: {} }; let at = 0;
  for (const [name, spec] of Object.entries(PEOPLE)) {
    const page = await browser.newPage(); page.on('pageerror', e => console.log('page:', e.message));
    await page.route('**/*', r => { const u = new URL(r.request().url()), f = path.join(EH, u.pathname); return u.pathname.startsWith('/assets/') ? r.fulfill({ body: fs.readFileSync(f) }) : r.fulfill({ contentType: 'text/html', body: '<p>' }); });
    await page.goto('http://bake.test/');
    for (const f of ['vendor/three.min.js', 'js/three-setup.js', 'js/graphics.js', 'js/models.js', 'js/models-extra.js', 'js/humans.js']) await page.addScriptTag({ content: fs.readFileSync(path.join(EH, f), 'utf8') });
    const raw = await page.evaluate(async ({ spec, FRAMES }) => {
      await Humans.load();
      const G = Humans.GARMENTS;
      G.pants.cover = G.shorts.cover; G.shoes.cover = () => 0;   // swim shorts, bare feet
      if (spec.tank) G.tee.cover = G.vest.cover;
      if (spec.bare) G.tee.cover = () => 0;
      const g = Humans.make(spec.o), u = g.userData, scene = new THREE.Scene(); scene.add(g);
      const parts = [];
      g.traverse(m => {
        if (!m.isMesh || !m.visible || !m.geometry.attributes.position.count) return;
        for (let p = m; p; p = p.parent) if (/^foot|^ball/.test(p.name)) return;   // (no shoes)
        const mat = [].concat(m.material)[0], n = m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count; if (!n) return;
        parts.push({ m, mat, skin: !!m.isSkinnedMesh });
      });
      const canvasOf = map => { const c = document.createElement('canvas'); c.width = map.image.width; c.height = map.image.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(map.image, 0, 0); return x.getImageData(0, 0, c.width, c.height); };
      const out = parts.map(({ m, mat, skin }) => {
        const P = m.geometry.attributes.position, uv = m.geometry.attributes.uv, hex = mat.color ? '#' + mat.color.getHexString() : '', shade = [];
        let img = null; if (mat.map && mat.map.image && uv) img = canvasOf(mat.map);
        for (let i = 0; i < P.count; i++) { if (!img) { shade.push(1); continue; } const x = Math.min(img.width - 1, Math.max(0, (uv.getX(i) % 1) * img.width | 0)), y = Math.min(img.height - 1, Math.max(0, (uv.getY(i) % 1) * img.height | 0)), k = (y * img.width + x) * 4; shade.push((img.data[k] * 0.3 + img.data[k + 1] * 0.59 + img.data[k + 2] * 0.11) / 255); }
        return { name: m.name, matName: mat.name, hex, skin, count: P.count, index: m.geometry.index ? [...m.geometry.index.array] : [...Array(P.count).keys()], shade, frames: [] };
      });
      const v = new THREE.Vector3(), pose = () => { scene.updateMatrixWorld(true); parts.forEach(({ m, skin }, k) => { const P = m.geometry.attributes.position, a = new Array(P.count * 3); if (skin) m.skeleton.update(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); if (skin) m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld); a[i * 3] = +v.x.toFixed(4); a[i * 3 + 1] = +v.y.toFixed(4); a[i * 3 + 2] = +v.z.toFixed(4); } out[k].frames.push(a); }); };
      const dur = {};
      for (const c of spec.clips) {
        for (const a of Object.values(u.acts)) a.stop();
        const a = u.acts[c]; a.reset().setEffectiveWeight(1).setEffectiveTimeScale(1).play(); dur[c] = a.getClip().duration;
        for (let f = 0; f < FRAMES; f++) { u.mixer.setTime(dur[c] * f / FRAMES); pose(); }
      }
      return { out, dur };
    }, { spec, FRAMES });
    await page.close();
    // simplify each part (welded on place), keep the surviving corners, and gather their frames
    const idx = [], region = [], shade = [], pick = []; const F = spec.clips.length * FRAMES;
    for (const p of raw.out) {
      const f0 = p.frames[0], tag = (p.name + ' ' + p.matName).toLowerCase();
      const kind = /brow/.test(tag) || (/eye/.test(tag)) ? 'dark' : /hair/.test(tag) || /beard/.test(tag) ? 'hair' : p.hex === '#' ? 'skin' : null;
      p.kind = kind; const map = new Map(), rep = [], to = [];
      for (let i = 0; i < p.count; i++) { const k = [0, 1, 2].map(a => Math.round(f0[i * 3 + a] * 4000)).join(); if (!map.has(k)) { map.set(k, rep.length); rep.push(i); } to.push(map.get(k)); }
      const I = new Uint32Array(p.index.map(i => to[i])), pos = new Float32Array(rep.length * 3); rep.forEach((i, j) => { for (let a = 0; a < 3; a++) pos[j * 3 + a] = f0[i * 3 + a]; });
      p.rep = rep; p.I = I; p.pos = pos;
    }
    const total = raw.out.reduce((s, p) => s + p.I.length, 0);
    let n = 0; const log = [];
    raw.out.forEach((p, pi) => {
      let t = Math.max(60, Math.min(p.I.length / 3, Math.round(1500 * p.I.length / total)));
      const [S] = MeshoptSimplifier.simplify(p.I, p.pos, 3, t * 3, 0.06, []);
      log.push(`${p.name}/${p.matName}/${p.hex}:${p.I.length / 3}->${S.length / 3}`);
      const seen = new Map();
      for (const j of S) { if (!seen.has(j)) { seen.set(j, n++); pick.push([pi, p.rep[j]]); shade.push(Math.round(255 * Math.min(1, p.shade[p.rep[j]]))); } idx.push(seen.get(j)); }
    });
    console.log(name, log.join('  '), n, 'verts', idx.length / 3, 'tris');
    // regions: by the material's name and color as listed above
    const reg = p => /brow|eye/i.test(p.name + p.matName) ? 'dark' : /hair|beard/i.test(p.name + p.matName) ? 'hair' : /superhero|sphere|body|regular|MI_/i.test(p.name + p.matName) && p.matName ? 'skin' : null;
    let cloth = 0; const order = raw.out.map(p => { const r = reg(p); return r || (cloth++ === 0 && !spec.bare ? 'top' : 'bottom'); });
    for (const [pi] of pick) region.push(REGION[order[pi]]);
    const P16 = new Int16Array(n * 3 * F), N8 = new Int8Array(n * 3 * F);
    for (let f = 0; f < F; f++) {
      const q = new Float32Array(n * 3), nn = new Float32Array(n * 3);
      pick.forEach(([pi, i], j) => { for (let a = 0; a < 3; a++) q[j * 3 + a] = raw.out[pi].frames[f][i * 3 + a]; });
      for (let k = 0; k < idx.length; k += 3) {
        const [a, b, c] = [idx[k] * 3, idx[k + 1] * 3, idx[k + 2] * 3], e = [0, 1, 2].map(m => q[b + m] - q[a + m]), g = [0, 1, 2].map(m => q[c + m] - q[a + m]);
        const cr = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]]; for (const v of [a, b, c]) for (let m = 0; m < 3; m++) nn[v + m] += cr[m];
      }
      for (let j = 0; j < n; j++) { const L = Math.hypot(nn[j * 3], nn[j * 3 + 1], nn[j * 3 + 2]) || 1; for (let a = 0; a < 3; a++) { P16[(f * n + j) * 3 + a] = Math.round(q[j * 3 + a] * 1000); N8[(f * n + j) * 3 + a] = Math.round(nn[j * 3 + a] / L * 127); } }
    }
    const push = ta => { const b = Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength), pad = (4 - b.length % 4) % 4, o = at; chunks.push(b, Buffer.alloc(pad)); at += b.length + pad; return o; };
    meta.people[name] = { verts: n, tris: idx.length / 3, clips: spec.clips, dur: spec.clips.map(c => raw.dur[c]), index: push(new Uint16Array(idx)), region: push(new Uint8Array(region)), shade: push(new Uint8Array(shade)), pos: push(P16), nor: push(N8) };
    console.log('  regions', order.join(','));
  }
  fs.writeFileSync(path.join(OUT, 'crowd.json'), JSON.stringify(meta)); fs.writeFileSync(path.join(OUT, 'crowd.bin'), Buffer.concat(chunks));
  console.log('crowd.bin', at / 1024 | 0, 'KB'); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
