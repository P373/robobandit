// The 3D world: renderer, sky and sun, and the ground. Everything is in meters: x east, z south, y the real height
// above sea level (NAVD88), so heights can be read straight off in feet (y / 0.3048).
//
// The ground is height grids from USGS lidar, all centerd on the lot: a fine one (1 m) for the neighborhood, a coarse
// one (8 m) out to about a mile and a quarter, and a coarser one (32 m) out to the horizon, about five miles. Each is draped with the matching MassGIS aerial photo. The
// fine grid can be regraded (house pad and driveway) and shows contour lines and the wetland buffer in its shader.
'use strict';

const FT = 0.3048;

const World = (() => {
  const lowPower = (navigator.deviceMemory && navigator.deviceMemory <= 4) || matchMedia('(pointer: coarse)').matches;
  const canvas = document.getElementById('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, lowPower ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.3, 30000);
  scene.fog = new THREE.Fog(0xc9d6e2, 5000, 26000);
  // the sky: a dome shaded from the horizon (the fog's color, so distant land melts into it) to the zenith
  const skyU = { top: { value: new THREE.Color(0x3f7cc4) }, horizon: { value: new THREE.Color(0xc9d6e2) } };
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(24000, 32, 16), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform vec3 top, horizon; varying vec3 vP; void main(){ float t = clamp(normalize(vP).y * 2.2, 0.0, 1.0); gl_FragColor = vec4(mix(horizon, top, pow(t, 0.7)), 1.0); }',
  }));
  skyDome.renderOrder = -1; scene.add(skyDome);

  // ---- light: a sun that follows the date and time, sky light, and a sky color to match
  const hemi = new THREE.HemisphereLight(0xe3ebf5, 0x6b5a40, 0.9); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lowPower ? 2048 : 4096, lowPower ? 2048 : 4096);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.35;
  const sc = sun.shadow.camera; sc.left = -140; sc.right = 140; sc.top = 140; sc.bottom = -140; sc.near = 1; sc.far = 2000;
  scene.add(sun, sun.target);
  const sunState = { alt: 30, az: 180, dir: new THREE.Vector3(0, 1, 0), lightDir: new THREE.Vector3(0, 1, 0) };
  const dirOf = (alt, az, v) => { const a = alt * Math.PI / 180, b = az * Math.PI / 180; return v.set(Math.cos(a) * Math.sin(b), Math.sin(a), -Math.cos(a) * Math.cos(b)); };   // azimuth from north (-z), clockwise

  // ---- the night sky: the moon (a ball lit by the real sun's direction, so its phase and the tilt of its horns are
  // right), drawn about twice its true size so it reads on a screen, and stars
  const moonU = { sunDir: { value: new THREE.Vector3(0, 1, 0) }, night: { value: 0 } };
  const moonBall = new THREE.Mesh(new THREE.SphereGeometry(190, 32, 16), new THREE.ShaderMaterial({
    uniforms: moonU, transparent: true, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vN, vL; void main(){ vN = normalize(mat3(modelMatrix) * normal); vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // gray maria from a little noise, the lit side bright, the dark side faint with earthshine at night
    fragmentShader: `uniform vec3 sunDir; uniform float night; varying vec3 vN, vL;
      float h(vec3 p){ return fract(sin(dot(floor(p), vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float n(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(mix(h(i), h(i+vec3(1,0,0)), f.x), mix(h(i+vec3(0,1,0)), h(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i+vec3(0,0,1)), h(i+vec3(1,0,1)), f.x), mix(h(i+vec3(0,1,1)), h(i+vec3(1,1,1)), f.x), f.y), f.z); }
      void main(){
        float lit = smoothstep(-0.03, 0.12, dot(normalize(vN), sunDir));
        float mare = 0.78 + 0.22 * smoothstep(0.35, 0.7, n(vL / 70.0) * 0.6 + n(vL / 28.0) * 0.4);
        vec3 c = vec3(0.98, 0.96, 0.9) * mare * lit + vec3(0.05, 0.06, 0.08) * night;
        gl_FragColor = vec4(c, max(lit * mix(0.55, 1.0, night), night * 0.95));
      }`,
  }));
  moonBall.renderOrder = -0.5; moonBall.frustumCulled = false; scene.add(moonBall);
  const stars = (() => {
    const n = 2200, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) {
      const y = rnd() * 1.05 - 0.05, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - y * y), b = 0.25 + 0.75 * Math.pow(rnd(), 3);
      pos.set([22000 * r * Math.cos(a), 22000 * y, 22000 * r * Math.sin(a)], i * 3);
      const warm = rnd(); col.set([b * (0.85 + 0.15 * warm), b * 0.9, b * (1 - 0.15 * warm)], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    p.renderOrder = -0.8; p.frustumCulled = false; scene.add(p); return p;
  })();
  const moonState = { alt: -90, az: 0, lit: 0, phase: 0, dir: new THREE.Vector3() };

  // the sun lights the day; once it is down the same light (and its shadows) follows the moon, as bright as the moon
  // is full and high. Even with no moon there is starlight and sky glow, so the night is dark blue, never black.
  function setSun(alt, az, moon) {
    sunState.alt = alt; sunState.az = az; dirOf(alt, az, sunState.dir);
    if (moon) { Object.assign(moonState, moon); dirOf(moon.alt, moon.az, moonState.dir); }
    const day = THREE.MathUtils.smoothstep(alt, -6, 8), low = 1 - THREE.MathUtils.smoothstep(alt, 2, 25);
    const dark = 1 - THREE.MathUtils.smoothstep(alt, -14, -2);            // full night once the sun is well down
    const moonK = moonState.lit * THREE.MathUtils.smoothstep(moonState.alt, -1, 12) * THREE.MathUtils.smoothstep(Math.max(0, moonState.alt), 0, 35) ** 0.4;
    const byMoon = alt < -1 && moonK > 0.02;
    sunState.lightDir.copy(byMoon ? moonState.dir : sunState.dir);
    if (byMoon) { sun.intensity = 1.2 * moonK * dark; sun.color.setRGB(0.62, 0.72, 0.95); }
    else { sun.intensity = 2.8 * THREE.MathUtils.smoothstep(alt, -1, 6); sun.color.setRGB(1, 0.93 - 0.25 * low, 0.84 - 0.45 * low); }
    hemi.intensity = 0.15 + 0.85 * day + dark * (0.8 + 0.2 * moonK);
    hemi.color.setHex(0xe3ebf5).lerp(new THREE.Color(0x7d93c4), dark); hemi.groundColor.setHex(0x6b5a40).lerp(new THREE.Color(0x2a3040), dark);
    const nightSky = new THREE.Color(0x0d1626).lerp(new THREE.Color(0x24375a), moonK * 0.8);
    const sky = nightSky.lerp(new THREE.Color(0x8fb6dd), day).lerp(new THREE.Color(0xf0b48a), low * day * 0.45);
    scene.fog.color.copy(sky).lerp(new THREE.Color(0xffffff), 0.3 * day);
    skyU.horizon.value.copy(scene.fog.color);
    skyU.top.value.copy(new THREE.Color(0x060b14).lerp(new THREE.Color(0x14223c), moonK * 0.8).lerp(new THREE.Color(0x3f7cc4), day));
    scene.background = scene.fog.color;
    renderer.toneMappingExposure = 0.55 + 0.5 * day + 0.8 * dark;
    moonU.sunDir.value.copy(sunState.dir); moonU.night.value = 1 - day;
    moonBall.visible = moonState.alt > -2;
    stars.material.opacity = dark * (1 - 0.6 * moonK);   // the moon washes out the fainter stars
    stars.visible = dark > 0.02;
  }
  // keep the shadow box on what the camera is looking at
  function aimSun(focus) {
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(sunState.lightDir.y > 0.02 ? sunState.lightDir : new THREE.Vector3(0, 1, 0), 800);
    // the sky stays centered on the viewer, so the moon and stars don't drift as you move
    moonBall.position.copy(camera.position).addScaledVector(moonState.dir, 20000); stars.position.copy(camera.position);
  }

  // ---- ground
  const G = { near: null, far: null, outer: null, base: null };   // height grids: { n, step, half, h: Float32Array }
  let nearMesh = null, farMesh = null, nearUniforms = null;
  const loadBin = async url => new Uint16Array(await Files.binary(url));
  // photos come by fetch (pages hosted as artifacts can fetch their own files but may not load them as plain images)
  async function loadTex(url) {
    const r = await fetch(url); if (!r.ok) throw new Error(url + ': ' + r.status);
    const bmp = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY' });
    const t = new THREE.Texture(bmp); t.flipY = false; t.needsUpdate = true;
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; return t;
  }
  const toGrid = (u16, half, step) => { const n = Math.round(Math.sqrt(u16.length)), h = new Float32Array(u16.length); for (let i = 0; i < h.length; i++) h[i] = u16[i] / 100 - 20; return { n, step, half, h }; };

  function sample(g, x, z) {
    const c = (x + g.half) / g.step - 0.5, r = (z + g.half) / g.step - 0.5;
    const c0 = Math.max(0, Math.min(g.n - 2, Math.floor(c))), r0 = Math.max(0, Math.min(g.n - 2, Math.floor(r)));
    const fc = Math.max(0, Math.min(1, c - c0)), fr = Math.max(0, Math.min(1, r - r0)), i = r0 * g.n + c0;
    return g.h[i] * (1 - fc) * (1 - fr) + g.h[i + 1] * fc * (1 - fr) + g.h[i + g.n] * (1 - fc) * fr + g.h[i + g.n + 1] * fc * fr;
  }
  const inGrid = (g, x, z, m = 0) => g && Math.abs(x) < g.half - g.step - m && Math.abs(z) < g.half - g.step - m;
  // ground height (m) anywhere in the world
  function heightAt(x, z) {
    if (inGrid(G.near, x, z)) return sample(G.near, x, z);
    if (inGrid(G.far, x, z)) return sample(G.far, x, z);
    if (G.outer) return sample(G.outer, x, z);
    return G.far ? sample(G.far, x, z) : 0;
  }
  const existingAt = (x, z) => (inGrid(G.base, x, z) ? sample(G.base, x, z) : heightAt(x, z));

  // a mesh of a height grid, with every `every`-th point
  function gridMesh(g, every, mat, drop) {
    const m = Math.floor((g.n - 1) / every) + 1, span = (m - 1) * every * g.step, x0 = -g.half + g.step / 2;
    const pos = new Float32Array(m * m * 3), uv = new Float32Array(m * m * 2);
    for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) {
      const k = r * m + c, x = x0 + c * every * g.step, z = x0 + r * every * g.step;
      pos[k * 3] = x; pos[k * 3 + 2] = z; pos[k * 3 + 1] = g.h[r * every * g.n + c * every] - (drop ? drop(x, z) : 0);
      uv[k * 2] = (x + g.half) / (2 * g.half); uv[k * 2 + 1] = 1 - (z + g.half) / (2 * g.half);
    }
    const idx = new Uint32Array((m - 1) * (m - 1) * 6); let j = 0;
    for (let r = 0; r < m - 1; r++) for (let c = 0; c < m - 1; c++) {
      const a = r * m + c, b = a + 1, d = a + m, e = d + 1;
      idx[j++] = a; idx[j++] = d; idx[j++] = b; idx[j++] = b; idx[j++] = d; idx[j++] = e;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeVertexNormals();
    geo.userData = { m, every, span };
    const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; return mesh;
  }

  // The photo's color, as the eye remembers the place: aerial photos are shot through haze and come out flat and gray,
  // and the filmic tone curve flattens them again, so they're given back some saturation and contrast here.
  const GRADE = `
          { float gl = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
            diffuseColor.rgb = max(vec3(0.0), mix(vec3(gl), diffuseColor.rgb, 1.45));
            diffuseColor.rgb = max(vec3(0.0), (diffuseColor.rgb - 0.18) * 1.12 + 0.18); }`;
  function graded(mat) {
    mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>' + GRADE); };
    mat.customProgramCacheKey = () => 'photo-graded';
    return mat;
  }
  // lawn: blades of grass drawn on a tile (gray, so the season's color tints it), seen at two scales so it doesn't repeat
  const grassTex = (() => {
    const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
    let sd = 4242; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    g.fillStyle = '#6e6e6e'; g.fillRect(0, 0, N, N);
    for (let i = 0; i < 400; i++) { const v = 90 + r() * 50; g.fillStyle = `rgba(${v},${v},${v},.25)`; g.beginPath(); g.arc(r() * N, r() * N, 10 + r() * 40, 0, 7); g.fill(); }
    g.lineCap = 'round';
    for (let i = 0; i < 26000; i++) {
      const x = r() * N, y = r() * N, a = -Math.PI / 2 + (r() - 0.5) * 1.6, L = 3 + r() * 7, v = Math.round(70 + r() * 120), w = r() * 18 - 6;
      g.strokeStyle = `rgb(${v + w},${v + 8},${Math.max(0, v - 18 - w)})`; g.lineWidth = 0.8 + r() * 1.1;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
      for (const [dx, dy] of [[N, 0], [-N, 0], [0, N], [0, -N]]) if (x + dx > -10 && x + dx < N + 10 && y + dy > -10 && y + dy < N + 10) { g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx + Math.cos(a) * L, y + dy + Math.sin(a) * L); g.stroke(); }
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t;
  })();

  // the fine ground's shader: the photo, plus contour lines every 2 ft (heavier every 10 ft) and the wetland buffer
  function nearMaterial(photo, overlay) {
    const mat = new THREE.MeshStandardMaterial({ map: photo, roughness: 0.95, metalness: 0 });
    // the photo is 22 cm a pixel, soft up close: fine detail (leaf litter, twigs, grit) tiled in near the camera
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), d = x.createImageData(256, 256);
    let sd = 99; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const v = new Float32Array(256 * 256).fill(0.5);
    for (const [n, size, amp] of [[900, 6, 0.16], [3000, 2.5, 0.12], [9000, 1, 0.08]]) for (let i = 0; i < n; i++) {
      const cx = r() * 256, cy = r() * 256, a = (r() - 0.5) * amp * 2, rr = size * (0.5 + r());
      for (let yy = -rr; yy <= rr; yy++) for (let xx = -rr * 1.6; xx <= rr * 1.6; xx++) {
        const px = ((Math.round(cx + xx) % 256) + 256) % 256, py = ((Math.round(cy + yy) % 256) + 256) % 256, f = 1 - Math.hypot(xx / 1.6, yy) / (rr + 0.01);
        if (f > 0) v[py * 256 + px] += a * f;
      }
    }
    for (let i = 0; i < v.length; i++) { const g = Math.max(0, Math.min(255, v[i] * 255)); d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = g; d.data[i * 4 + 3] = 255; }
    x.putImageData(d, 0, 0);
    const detail = new THREE.CanvasTexture(c); detail.wrapS = detail.wrapT = THREE.RepeatWrapping; detail.anisotropy = renderer.capabilities.getMaxAnisotropy();
    nearUniforms = { overlay: { value: overlay }, contours: { value: 0 }, wetland: { value: 0 }, graded: { value: 0 }, detail: { value: detail }, grass: { value: grassTex },
      lawn: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, lawnBox: { value: new THREE.Vector4(0, 0, 0, 0) }, lawnColor: { value: new THREE.Color(0x7a8251) } };
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, nearUniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vH, vCam;\nvarying vec2 vOv, vXZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y;\nvOv = uv;\nvXZ = (modelMatrix * vec4(position, 1.0)).xz;\nvCam = distance((modelMatrix * vec4(position, 1.0)).xyz, cameraPosition);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH, vCam;\nvarying vec2 vOv, vXZ;\nuniform sampler2D overlay, detail, lawn, grass;\nuniform vec4 lawnBox;\nuniform vec3 lawnColor;\nuniform float contours, wetland;')
        .replace('#include <map_fragment>', `#include <map_fragment>${GRADE}
          float near = 1.0 - smoothstep(25.0, 70.0, vCam);
          float dt = texture2D(detail, vXZ / 2.6).r * 0.6 + texture2D(detail, vXZ / 0.9 + 0.37).r * 0.4;
          // cleared ground (the yard): lawn and loam in place of the photo's treetops
          vec2 lu = (vXZ - lawnBox.xy) / (lawnBox.zw - lawnBox.xy);
          if (lu.x > 0.0 && lu.x < 1.0 && lu.y > 0.0 && lu.y < 1.0) {
            // (a ragged edge where lawn meets the woods' floor, not a smooth blur)
            float cl = smoothstep(0.35, 0.65, texture2D(lawn, lu).r + (texture2D(detail, vXZ / 3.1).r - 0.5) * 0.7);
            vec3 gr = texture2D(grass, vXZ / 1.7).rgb * 0.65 + texture2D(grass, vXZ / 6.3 + 0.21).rgb * 0.35;
            vec3 lawnC = lawnColor * gr * 2.3 * (0.85 + texture2D(detail, vXZ / 11.0).r * 0.3);
            diffuseColor.rgb = mix(diffuseColor.rgb, lawnC, cl);
            near *= 1.0 - 0.7 * cl;   // (the litter detail is for the woods' floor)
          }
          if (near > 0.0) diffuseColor.rgb *= mix(1.0, 0.45 + dt * 1.1, near);
          vec4 ov = texture2D(overlay, vOv);
          if (wetland > 0.5) {
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.6, 0.95), 0.16 * ov.g);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.35, 0.9), min(0.38, ov.r * 2.0));
          }
          if (contours > 0.5) {
            float f = vH / 0.3048 / 2.0, w = fwidth(f);
            float line = 1.0 - smoothstep(0.0, w * 1.1, abs(fract(f - 0.5) - 0.5));
            float f10 = vH / 0.3048 / 10.0, w10 = fwidth(f10);
            float idx = 1.0 - smoothstep(0.0, w10 * 2.2, abs(fract(f10 - 0.5) - 0.5));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.55 * line);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.75, 0.2), 0.85 * idx);
          }`);
    };
    return mat;
  }

  // land beyond the data, out to the horizon, so the world has no edge: a ring from the coarse grid's border outward
  function skirt(g) {
    const pos = [], idx = [], R = g.half * 3, n = g.n, e = g.half - g.step / 2, ring = [];
    for (let i = 0; i < n; i += 4) ring.push([-e + i * g.step, -e]);
    for (let i = 0; i < n; i += 4) ring.push([e, -e + i * g.step]);
    for (let i = 0; i < n; i += 4) ring.push([e - i * g.step, e]);
    for (let i = 0; i < n; i += 4) ring.push([-e, e - i * g.step]);
    ring.forEach(([x, z], i) => {
      const a = Math.atan2(z, x), s = R / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) / e;
      pos.push(x, sample(g, x, z) - 0.5, z, x * s, 15, z * s);
      const j = (i + 1) % ring.length; idx.push(i * 2, j * 2, i * 2 + 1, j * 2, j * 2 + 1, i * 2 + 1);
    });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x66665a, roughness: 1, side: THREE.DoubleSide }));
  }

  async function load(base, P, onProgress) {
    const A = P.area, step = (label, p) => onProgress && onProgress(label, p);
    step('Heights', 0.1);
    const [nb, fb, ob] = await Promise.all([loadBin(base + 'data/terrain-near.bin'), loadBin(base + 'data/terrain-far.bin'), A.outerHalf ? loadBin(base + 'data/terrain-outer.bin') : null]);
    G.near = toGrid(nb, A.nearHalf, A.nearStep); G.far = toGrid(fb, A.farHalf, A.farStep); if (ob) G.outer = toGrid(ob, A.outerHalf, A.outerStep);
    G.base = { ...G.near, h: G.near.h.slice() };
    step('Aerial photos', 0.35);
    const [pNear, pFar, ov, pOuter] = await Promise.all([loadTex(base + 'data/photo-near.jpg'), loadTex(base + 'data/photo-far.jpg'), loadTex(base + 'data/overlay-near.png'), G.outer ? loadTex(base + 'data/photo-outer.jpg') : null]);
    ov.colorSpace = THREE.NoColorSpace; ov.magFilter = THREE.LinearFilter;
    step('Building the ground', 0.8);
    // the coarse ground sinks out of sight under the fine ground, so the two never fight
    const inner = A.nearHalf - 12;
    farMesh = gridMesh(G.far, 1, graded(new THREE.MeshStandardMaterial({ map: pFar, roughness: 1 })), (x, z) => (Math.abs(x) < inner && Math.abs(z) < inner ? 6 : 0));
    nearMesh = gridMesh(G.near, lowPower ? 2 : 1, nearMaterial(pNear, ov));
    scene.add(farMesh, nearMesh);
    if (G.outer) {
      const inner2 = A.farHalf - 40;
      scene.add(gridMesh(G.outer, 1, graded(new THREE.MeshStandardMaterial({ map: pOuter, roughness: 1 })), (x, z) => (Math.abs(x) < inner2 && Math.abs(z) < inner2 ? 12 : 0)));
    }
    scene.add(skirt(G.outer || G.far));
  }

  // rebuild the fine ground's heights (after grading changes)
  function refreshNear() {
    const geo = nearMesh.geometry, { m, every } = geo.userData, pos = geo.attributes.position.array, g = G.near;
    for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) pos[(r * m + c) * 3 + 1] = g.h[r * every * g.n + c * every];
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
  }
  // graders: [{ dist(x, z) -> meters outside the graded area (<=0 inside), target(x, z) -> height, slope }]
  function grade(graders) {
    const g = G.near; g.h.set(G.base.h);
    if (!graders) return refreshNear();
    for (const gr of graders) {
      const [x0, z0, x1, z1] = gr.box;
      const c0 = Math.max(0, Math.floor((x0 + g.half) / g.step)), c1 = Math.min(g.n - 1, Math.ceil((x1 + g.half) / g.step));
      const r0 = Math.max(0, Math.floor((z0 + g.half) / g.step)), r1 = Math.min(g.n - 1, Math.ceil((z1 + g.half) / g.step));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const x = -g.half + (c + 0.5) * g.step, z = -g.half + (r + 0.5) * g.step, d = gr.dist(x, z), i = r * g.n + c;
        if (d > gr.reach) continue;
        const t = gr.target(x, z), s = Math.max(0, d) * gr.slope;   // cut and fill slopes out to existing ground
        g.h[i] = Math.min(t + s, Math.max(t - s, g.h[i]));
      }
    }
    refreshNear();
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);

  return {
    scene, camera, renderer, sun, sunState, moonState, lowPower, G, load, heightAt, existingAt, grade, setSun, aimSun, resize,
    // the yard as lawn: a canvas mask (white: lawn) over [x0, z0, x1, z1], or null for none
    setLawn(canvas, box, color) {
      if (!nearUniforms) return;
      if (!canvas) { nearUniforms.lawnBox.value.set(0, 0, 0, 0); return; }
      if (nearUniforms.lawn.value.image !== canvas) { const t = new THREE.CanvasTexture(canvas); t.flipY = false; nearUniforms.lawn.value = t; }
      nearUniforms.lawnBox.value.set(...box);
      if (color) nearUniforms.lawnColor.value.set(color);
    },
    set contours(on) { if (nearUniforms) nearUniforms.contours.value = on ? 1 : 0; },
    set wetland(on) { if (nearUniforms) nearUniforms.wetland.value = on ? 1 : 0; },
    render() { renderer.render(scene, camera); },
  };
})();
