// Eyes for the people: an eyeball each (white, iris and pupil under a wet, glossy surface) that glances about, and
// lids that blink. Taken from EBITDA Hero's js/models.js (its staging branch, accounts/email-sign-in): only the head
// measurements, the eyes and their animation, which js/humans.js needs. Kept under the same name, Models.
'use strict';

const Models = (() => {
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
  const cache = {};
  const shared = (key, make) => cache[key] || (cache[key] = keep(make()));   // (kept: Models.dispose never frees these)
  function keep(o) { if (o && o.userData) o.userData.shared = true; return o; }
  const srgb = t => { t.colorSpace = THREE.SRGBColorSpace; return t; };
  const V3 = THREE.Vector3, PI = Math.PI;
  const lerp = (a, b, t) => a + (b - a) * t, clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const sstep = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const spow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
  // ---- the head: an ellipsoid sculpted into a skull, a jaw and a face; the hair and beards grow out of the same grid
  const HEAD_W = 20, HEAD_H = 14;
  function headSpec(f, v = 0) {
    const s = f ? { A: 0.07, Bt: 0.112, Bb: 0.114, C: 0.093, jaw: 0.4, eyeX: 0.03, eyeY: 0.01, browY: 0.033, mouthY: -0.058, nose: 0.85, chin: 0.012 }
      : { A: 0.075, Bt: 0.118, Bb: 0.121, C: 0.099, jaw: 0.3, eyeX: 0.031, eyeY: 0.01, browY: 0.035, mouthY: -0.063, nose: 1, chin: 0.016 };
    if (v === 1) { s.A += 0.003; s.jaw -= 0.08; s.chin -= 0.004; }            // broader, squarer
    if (v === 2) { s.A -= 0.003; s.jaw += 0.05; s.Bb += 0.004; s.nose *= 1.1; }   // longer, narrower
    s.f = f; s.v = v; return s;
  }
  // the point of the head in the direction (θ from the crown, φ round from the face at -π/2)
  function headPt(th, ph, S) {
    const cy = Math.cos(th), ring = cy >= 0 ? Math.sin(th) : Math.pow(1 - Math.pow(-cy, 2.6), 1 / 2.6);
    const cx = Math.cos(ph), cz = Math.sin(ph), e = cz < 0 ? 0.8 : 1;   // a flatter face than the back of the head
    let x = S.A * ring * spow(cx, e), y = cy * (cy >= 0 ? S.Bt : S.Bb), z = S.C * ring * spow(cz, e);
    x *= 1 - S.jaw * sstep(-0.2, -1, cy);                       // the jaw narrows to the chin
    if (cz > 0) z *= 1 - 0.55 * sstep(0.15, -0.75, cy);          // the back of the head tucks in above the neck
    else {
      z -= S.chin * sstep(-0.45, -0.9, cy) * cz * cz;           // the chin
      const fr = sstep(-0.3, -0.8, cz), ex = Math.abs(x) - S.eyeX, ey = y - S.eyeY;
      z += 0.0085 * fr * Math.exp(-(ex * ex * 0.8 + ey * ey * 1.9) / 0.00036);                          // eye sockets (wide: an almond)
      z -= 0.004 * fr * Math.exp(-((y - S.browY) ** 2) / 0.00016) * sstep(0.06, 0.03, Math.abs(x));      // the brow
      x += Math.sign(x) * 0.005 * Math.exp(-((y + 0.022) ** 2) / 0.0005) * sstep(-0.15, -0.6, cz) * sstep(-0.97, -0.75, cz);   // cheekbones
      z -= 0.005 * fr * Math.exp(-(x * x) / 0.0008 - ((y - S.mouthY) ** 2) / 0.0008);                    // the mouth
    }
    return new V3(x, y, z);
  }
  // the face's surface at (x, y)
  function faceAt(x, y, S) {
    const th = Math.acos(Math.max(-1, Math.min(1, y / (y >= 0 ? S.Bt : S.Bb))));
    let lo = -PI / 2, hi = 0;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (headPt(th, mid, S).x < Math.abs(x)) lo = mid; else hi = mid; }
    const p = headPt(th, lo, S); p.x = x; return p;
  }
  // ---- the eyes: an eyeball each (white, with the iris and pupil on its front under a glossy, wet surface) that
  // turns as they look about, and the lids over it: the upper lid, with its lash line, closes for a blink ----
  const irisMat = color => shared('p.iris2.' + color, () => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), base = new THREE.Color(color), dk = '#' + base.clone().multiplyScalar(0.45).getHexString(), lt = '#' + base.clone().lerp(new THREE.Color('#e8d8a8'), 0.35).getHexString();
    const g = x.createRadialGradient(32, 32, 4, 32, 32, 31); g.addColorStop(0, lt); g.addColorStop(0.55, color); g.addColorStop(0.9, dk); g.addColorStop(1, '#1a1612');
    x.fillStyle = g; x.beginPath(); x.arc(32, 32, 31, 0, 2 * PI); x.fill();
    x.strokeStyle = 'rgba(0,0,0,0.18)'; x.lineWidth = 1;   // the fibres, out from the pupil
    for (let i = 0; i < 40; i++) { const a = i / 40 * 2 * PI; x.beginPath(); x.moveTo(32 + Math.cos(a) * 9, 32 + Math.sin(a) * 9); x.lineTo(32 + Math.cos(a) * 28, 32 + Math.sin(a) * 28); x.stroke(); }
    x.fillStyle = '#060506'; x.beginPath(); x.arc(32, 32, 10, 0, 2 * PI); x.fill();   // the pupil
    return new THREE.MeshPhysicalMaterial({ map: srgb(new THREE.CanvasTexture(c)), roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.04 });
  });
  const EYE_R = 0.0106;
  function eyeRig(S, color, skin, f, low = false) {
    const white = shared('p.sclera', () => new THREE.MeshPhysicalMaterial({ color: '#f4efe8', roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 }));
    const lash = shared('p.lash2', () => std('#17110e', { roughness: 0.7 }));
    const ballG = shared('p.eyeball.' + low, () => new THREE.SphereGeometry(EYE_R, low ? 10 : 18, low ? 6 : 12));
    const irisG = shared('p.irisG3.' + low, () => new THREE.CircleGeometry(EYE_R * 0.56, low ? 16 : 24).rotateY(PI).translate(0, 0, -EYE_R * 1.005));
    const lidG = shared('p.lid2.' + low, () => new THREE.SphereGeometry(EYE_R * 1.07, low ? 12 : 20, low ? 4 : 8, 0, 2 * PI, 0, 1.08));
    const lashG = shared('p.lashG2' + f + low, () => new THREE.SphereGeometry(EYE_R * 1.1, low ? 12 : 20, low ? 1 : 2, PI + 0.35, PI - 0.7, 1.02, f ? 0.1 : 0.07));
    const lowG = shared('p.lowlid2.' + low, () => new THREE.SphereGeometry(EYE_R * 1.04, low ? 12 : 20, low ? 3 : 6, 0, 2 * PI, 2.16, PI - 2.16));
    // the corners: skin over the sides of the eyeball, so what shows is an almond, not a ball
    const cornerG = shared('p.eyecorner2.' + low, () => new THREE.SphereGeometry(EYE_R * 1.05, low ? 8 : 14, low ? 3 : 10, -0.85, 1.7, 0.3, PI - 0.6));
    return [-1, 1].map(s => {
      const c = faceAt(s * S.eyeX, S.eyeY, S), g = new THREE.Group(); g.position.set(c.x - s * 0.0012, c.y, c.z + 0.0052);   // (set in, a little toward the nose)
      const look = new THREE.Group(); look.add(new THREE.Mesh(ballG, white), new THREE.Mesh(irisG, irisMat(color))); g.add(look);
      const lid = new THREE.Group(); lid.add(new THREE.Mesh(lidG, skin), new THREE.Mesh(lashG, lash)); lid.rotation.x = -0.14; g.add(lid);
      g.add(new THREE.Mesh(lowG, skin));
      for (const k of [0, PI]) { const cn = new THREE.Mesh(cornerG, skin); cn.rotation.y = k; g.add(cn); }   // (the inner and outer corners)
      g.rotation.y = s * 0.08;   // (each looks a touch outward, as eyes set in a rounded face do)
      return { g, look, lid };
    });
  }
  // every frame, for anyone close enough to see: blinks every few seconds (a tenth of a second down and back up) and
  // glances about (quick movements, then a while still)
  function faceTick(g, dt) {
    const u = g.userData; if (!u.eyes) return;
    u.blink -= dt; u.look -= dt;
    const shut = u.blink < 0 ? Math.max(0, 1 - Math.abs(u.blink + 0.07) / 0.07) : 0;
    if (u.blink < -0.14) u.blink = 2 + Math.random() * 4;
    if (u.look <= 0) { u.look = 0.6 + Math.random() * 2.4; u.gaze = [(Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.25]; }
    const gz = u.gaze || [0, 0];
    for (const e of u.eyes) {
      e.lid.rotation.x = -0.14 - shut * 1.05;
      e.look.rotation.y += (gz[0] - e.look.rotation.y) * Math.min(1, dt * 25); e.look.rotation.x += (gz[1] - e.look.rotation.x) * Math.min(1, dt * 25);
    }
  }
  return { headSpec, eyeRig, faceTick, EYE_R };
})();
