// The 3D world of Pine Key: renderer, sky with clouds, sun, sand and water. The engine is the Cairn Ridge lot viewer's
// (../345/src/world.js) with the lidar ground swapped for the traced island and a bay round it.
'use strict';

const World = (() => {
  const lowPower = (navigator.deviceMemory && navigator.deviceMemory <= 4) || matchMedia('(pointer: coarse)').matches;
  const canvas = document.getElementById('view');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(52, 1, 0.25, 20000), time = { value: 0 };
  const FAR = 14000;

  // ---- sky: one function shared by the dome, the water's reflections and the light on the boats
  const skyU = { sunDir: { value: new THREE.Vector3(0, 1, 0) }, top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, cloud: { value: new THREE.Color() }, uTime: time };
  const NOISE = `
    float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
    float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }`;
  const SKY = `uniform vec3 sunDir, top, horizon, glow, cloud;
    vec3 skyBase(vec3 d){
      float y = max(d.y, 0.0), s = max(dot(d, sunDir), 0.0);
      vec3 c = mix(horizon, top, pow(clamp(y * 1.7, 0.0, 1.0), 0.6));
      c += glow * (pow(s, 6.0) * 0.28 + pow(s, 48.0) * 0.5) * (1.0 - 0.5 * y);
      return c; }`;
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(FAR, 48, 24), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vP; uniform float uTime; ${NOISE} ${SKY}
      void main(){
        vec3 d = normalize(vP), c = skyBase(d);
        if (d.y > 0.015) {
          vec2 p = d.xz / (d.y + 0.12);
          float drift = uTime * 0.004;
          float hi = fbm(p * vec2(0.9, 2.6) + vec2(drift, 3.0)) * fbm(p * 0.7 + 9.0);          // high streaks
          float cu = smoothstep(0.56, 0.78, fbm(p * 1.5 + vec2(drift * 1.6, 40.0)));            // a few low puffs
          float lit = 0.75 + 0.5 * fbm(p * 4.0 + 5.0);
          float fade = smoothstep(0.015, 0.14, d.y);
          c = mix(c, cloud * 1.02, smoothstep(0.2, 0.5, hi) * 0.5 * fade);
          c = mix(c, cloud * lit, cu * 0.75 * fade);
        }
        float s = max(dot(d, sunDir), 0.0);
        c += glow * smoothstep(0.99955, 0.9998, s) * 14.0;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  skyDome.renderOrder = -10; skyDome.frustumCulled = false; scene.add(skyDome);

  const hemi = new THREE.HemisphereLight(0xdfeaf5, 0xb8a78a, 0.5); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 3); sun.castShadow = true;
  sun.shadow.mapSize.set(lowPower ? 2048 : 4096, lowPower ? 2048 : 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.12;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 900; scene.add(sun, sun.target);
  scene.fog = new THREE.Fog(0xffffff, 1500, 12500);
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(); let envRT = null;
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({ uniforms: skyU, side: THREE.BackSide, toneMapped: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vP; ${SKY} void main(){ vec3 d = normalize(vP); gl_FragColor = vec4(d.y > 0.0 ? skyBase(d) : mix(horizon * 0.7, vec3(0.28, 0.27, 0.22), clamp(-d.y * 3.0, 0.0, 1.0)), 1.0); }` })));

  // times of day: the sun's height and bearing, and the colors that go with them
  const TIMES = {
    morning: { alt: 24, az: 105, sun: '#ffe6c2', k: 3.0, top: '#4d86bd', hor: '#dfe6e6', glow: '#ffdcae', cloud: '#fbf6ee', exp: 0.82, hemi: 0.55 },
    midday: { alt: 63, az: 170, sun: '#fff6e6', k: 3.5, top: '#2f76bd', hor: '#cfe2ec', glow: '#fff2da', cloud: '#ffffff', exp: 0.78, hemi: 0.6 },
    afternoon: { alt: 34, az: 238, sun: '#ffe9c8', k: 3.4, top: '#4a82b4', hor: '#dde0db', glow: '#ffe2b8', cloud: '#fdf7ec', exp: 0.82, hemi: 0.55 },
    sunset: { alt: 6, az: 262, sun: '#ffa45c', k: 2.6, top: '#3f6595', hor: '#f3b98a', glow: '#ff9a4e', cloud: '#ffc9a0', exp: 0.92, hemi: 0.5 },
  };
  const sunDir = skyU.sunDir.value; let timeKey = '';
  function setTime(key) {
    const T = TIMES[key] || TIMES.afternoon; timeKey = key;
    const a = T.alt * Math.PI / 180, b = T.az * Math.PI / 180; sunDir.set(Math.cos(a) * Math.sin(b), Math.sin(a), -Math.cos(a) * Math.cos(b));
    skyU.top.value.set(T.top); skyU.horizon.value.set(T.hor); skyU.glow.value.set(T.glow); skyU.cloud.value.set(T.cloud);
    sun.color.set(T.sun); sun.intensity = T.k; hemi.intensity = T.hemi; renderer.toneMappingExposure = T.exp;
    scene.fog.color.set(T.hor);
    const old = envRT; envRT = pmrem.fromScene(envScene, 0.02); scene.environment = envRT.texture; scene.environmentIntensity = 0.55; if (old) old.dispose();
  }
  let boxSize = 0;
  function aimSun(focus, reach) {   // the shadow box follows what you look at, wider from higher up
    const size = reach > 150 ? 190 : reach > 60 ? 110 : 55, c = sun.shadow.camera; sun.shadow.normalBias = size * 0.001;
    if (size !== boxSize) { boxSize = size; c.left = c.bottom = -size; c.right = c.top = size; c.updateProjectionMatrix(); }
    const snap = size / 40; sun.target.position.set(Math.round(focus.x / snap) * snap, 0, Math.round(focus.z / snap) * snap);
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 400);
    skyDome.position.copy(camera.position); water.position.set(Math.round(camera.position.x), 0, Math.round(camera.position.z));
  }

  // ---- the sand (and what grows on it), colored in its shader by height, wetness and cover
  const { BOX, N, M, H, COVER } = Plan;
  let ground = null;
  function buildGround() {
    const pos = new Float32Array(N * M * 3), idx = new Uint32Array((N - 1) * (M - 1) * 6); let q = 0;
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const k = (j * N + i) * 3; pos[k] = BOX.x0 + i; pos[k + 1] = H[j * N + i]; pos[k + 2] = BOX.z0 + j; }
    for (let j = 0; j < M - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i; if (Math.max(H[a], H[a + 1], H[a + N], H[a + N + 1]) < -4.7) continue; idx[q++] = a; idx[q++] = a + N; idx[q++] = a + 1; idx[q++] = a + 1; idx[q++] = a + N; idx[q++] = a + N + 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('cover', new THREE.BufferAttribute(COVER, 2)); g.setIndex(new THREE.BufferAttribute(idx.slice(0, q), 1)); g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ roughness: 1 });
    mat.onBeforeCompile = sh => {
      sh.uniforms.uTime = time;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 cover; varying vec2 vCover; varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCover = cover; vW = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vCover; varying vec3 vW; uniform float uTime; ${NOISE}
          float sandH(vec2 p){ return fbm(p * 1.7) * 0.6 + vnoise(p * 7.0) * 0.16 + vnoise(p * 23.0) * 0.05; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float far = clamp(distance(vW, cameraPosition) / 90.0, 0.0, 1.0);
          float n1 = fbm(vW.xz * 0.22), n2 = fbm(vW.xz * 1.6 + 31.0), n3 = vnoise(vW.xz * 38.0);
          vec3 dry = mix(vec3(0.74, 0.655, 0.54), vec3(0.86, 0.785, 0.68), n1) * (0.93 + 0.14 * n2);
          dry *= 0.94 + 0.12 * mix(n3, 0.5, far);
          dry = mix(dry, vec3(0.56, 0.49, 0.4), smoothstep(0.66, 0.8, n2) * 0.4);                 // shell and wrack
          vec3 wet = mix(vec3(0.47, 0.375, 0.27), vec3(0.55, 0.45, 0.33), n1);
          float edge = vW.y + (n1 - 0.5) * 0.14;
          vec3 c = mix(wet, dry, smoothstep(0.08, 0.34, edge));
          // underwater: rippled sand
          float rip = sin(vW.x * 4.4 + vW.z * 2.1 + n1 * 14.0) * 0.5 + 0.5;
          c = mix(c, vec3(0.47, 0.41, 0.3) * (0.88 + 0.16 * mix(rip, 0.5, far)) , smoothstep(0.0, -0.3, vW.y));
          // the woods' floor: needles, leaves, patches of sand
          float lit = smoothstep(0.3, 0.7, vCover.x + (n2 - 0.5) * 0.7);
          c = mix(c, mix(vec3(0.2, 0.15, 0.1), vec3(0.36, 0.29, 0.2), n2) * (0.8 + 0.4 * n3), lit * 0.7);
          // seagrass beds
          float gr = smoothstep(0.2, 0.5, vCover.y + (n2 - 0.5) * 0.6);
          c = mix(c, mix(vec3(0.045, 0.06, 0.035), vec3(0.09, 0.11, 0.055), fbm(vW.xz * 3.0)), gr * 0.92);
          diffuseColor.rgb = c;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.45, 1.0, smoothstep(0.03, 0.22, vW.y));')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          { float amp = 0.55 * (1.0 - smoothstep(12.0, 80.0, distance(vW, cameraPosition))) * smoothstep(0.0, 0.3, vW.y); if (amp > 0.0) { float e = 0.05, h0 = sandH(vW.xz);
            vec3 wn = vec3(-(sandH(vW.xz + vec2(e, 0.0)) - h0) / e, 0.0, -(sandH(vW.xz + vec2(0.0, e)) - h0) / e) * amp * 0.35; normal = normalize(normal + (viewMatrix * vec4(wn, 0.0)).xyz); } }`);
    };
    const me = new THREE.Mesh(g, mat); me.receiveShadow = true; scene.add(me); ground = me;
    const d = depthTex.image.data; for (let i = 0; i < N * M; i++) { d[i * 2] = THREE.DataUtils.toHalfFloat(H[i]); d[i * 2 + 1] = THREE.DataUtils.toHalfFloat(COVER[i * 2 + 1]); } depthTex.needsUpdate = true;
  }

  // ---- water. Its height is the same small swell the boats ride (waveAt); its color comes from how deep the sand is
  // under it, the sky it mirrors and the sun's glitter; foam works along the beach.
  const depthTex = (() => { const d = new Uint16Array(N * M * 2); const t = new THREE.DataTexture(d, N, M, THREE.RGFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; return t; })();
  const WAVES = [[0.11, 0.035, 0.5, 0.07], [-0.19, 0.12, 0.83, 0.045], [0.08, 0.33, 1.15, 0.03]];   // kx, kz, speed, height
  const waveAt = (x, z) => { let y = 0; for (const [kx, kz, w, a] of WAVES) y += Math.sin(x * kx + z * kz + time.value * w * 1.6) * a; return y * (0.25 + 0.75 * Plan.sm(0.3, 2.5, -Plan.heightAt(x, z))); };
  const water = (() => {
    const pos = [], idx = [], rings = 110, seg = 128, r = i => (i ? 1.5 * Math.pow(FAR * 0.97 / 1.5, (i / rings) ** 0.92) : 0);
    for (let i = 0; i <= rings; i++) for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2; pos.push(Math.cos(a) * r(i), 0, Math.sin(a) * r(i)); }
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg; idx.push(a, b, a + seg, b, b + seg, a + seg); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...skyU, depthTex: { value: depthTex }, box: { value: new THREE.Vector4(BOX.x0, BOX.z0, BOX.w, BOX.d) }, fogRange: { value: new THREE.Vector2(1500, 12500) } }, transparent: true, depthWrite: false, fog: false,
      vertexShader: `uniform float uTime; uniform sampler2D depthTex; uniform vec4 box; varying vec3 vW;
        void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vec2 uv = (w.xz - box.xy + 0.5) / (box.zw + 1.0);
          float k = (0.25 + 0.75 * smoothstep(0.3, 2.5, -texture2D(depthTex, uv).r)) * (1.0 - smoothstep(120.0, 400.0, distance(w.xz, cameraPosition.xz)));
          ${WAVES.map(([a, b, c, h]) => `w.y += sin(w.x * ${a.toFixed(3)} + w.z * ${b.toFixed(3)} + uTime * ${(c * 1.6).toFixed(3)}) * ${h.toFixed(3)} * k;`).join(' ')}
          vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uTime; uniform sampler2D depthTex; uniform vec4 box; uniform vec2 fogRange; varying vec3 vW; ${NOISE} ${SKY}
        float ch(vec2 p, float t){ return vnoise(p * 0.55 + vec2(t * 0.35, t * 0.2)) * 0.9 + vnoise(p * vec2(1.5, 1.1) - vec2(t * 0.5, -t * 0.3)) * 0.42 + vnoise(p * 3.7 + vec2(-t * 0.8, t * 0.6)) * 0.15 + vnoise(p * 9.3 + vec2(t * 1.1, -t * 0.9)) * 0.05; }
        void main(){
          vec2 uv = (vW.xz - box.xy + 0.5) / (box.zw + 1.0); vec2 gd = texture2D(depthTex, uv).rg; float gy = gd.r, depth = max(0.0, vW.y - gy);
          float dist = distance(vW, cameraPosition), t = uTime; vec3 V = normalize(cameraPosition - vW);
          float e = 0.05 + dist * 0.0045, calm = mix(0.35, 1.0, smoothstep(0.2, 2.2, depth));
          float h0 = ch(vW.xz, t), hx = ch(vW.xz + vec2(e, 0.0), t), hz = ch(vW.xz + vec2(0.0, e), t);
          float swell = fbm(vW.xz * 0.018 + t * 0.012);
          float amp = calm * 0.34 / (1.0 + dist * 0.0045) * (0.55 + 0.9 * swell);
          vec3 n = normalize(vec3(-(hx - h0) / e * amp, 1.0, -(hz - h0) / e * amp));
          float f = 0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0); f *= mix(1.0, 0.5, smoothstep(150.0, 2200.0, dist));
          vec3 R = reflect(-V, n); R.y = abs(R.y) + 0.02; vec3 sky = skyBase(normalize(R));
          float day = clamp(sunDir.y * 2.2 + 0.32, 0.0, 1.0);
          vec3 shoal = mix(vec3(0.245, 0.215, 0.115), vec3(0.035, 0.05, 0.024), smoothstep(0.2, 0.6, gd.g)), mid = vec3(0.085, 0.14, 0.092), deep = vec3(0.034, 0.068, 0.056);
          vec3 body = mix(mix(shoal, mid, smoothstep(0.4, 2.2, depth)), deep, smoothstep(1.6, 4.8, depth)) * day * (0.86 + 0.28 * swell);
          float opacity = 1.0 - exp(-depth * 0.85 * (0.45 + 0.55 / max(V.y, 0.16))); opacity = max(opacity, smoothstep(3.0, 4.6, depth));
          vec3 Hh = normalize(V + sunDir); float g = max(dot(n, Hh), 0.0);
          vec3 spec = glow * (pow(g, 420.0) * 9.0 + pow(g, 60.0) * 0.18) * smoothstep(0.0, 0.1, sunDir.y);
          // foam: thin lines lapping at the sand, and the wet edge itself
          float lap = sin(depth * 30.0 - t * 1.3 + fbm(vW.xz * 0.35) * 9.0);
          float foam = smoothstep(0.72, 1.0, lap) * smoothstep(0.24, 0.03, depth) * smoothstep(0.42, 0.62, fbm(vW.xz * 2.3 + t * 0.08));
          foam = max(foam, smoothstep(0.045, 0.0, depth) * 0.45 * smoothstep(0.35, 0.6, fbm(vW.xz * 3.0 - t * 0.1)));
          float a = clamp(opacity + f, 0.0, 1.0);
          vec3 c = (body * opacity * (1.0 - f) + sky * f) / max(a, 0.02) + spec / max(a, 0.25);
          c = mix(c, vec3(0.93, 0.93, 0.9) * (0.35 + 0.65 * day), foam * 0.8); a = max(a, foam * 0.8); a *= smoothstep(0.0, 0.02, depth);
          float fg = smoothstep(fogRange.x, fogRange.y, dist); c = mix(c, horizon, fg * 0.94);
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    const w = new THREE.Mesh(g, mat); w.frustumCulled = false; w.renderOrder = 1; scene.add(w); return w;
  })();

  // ---- the shores of the bay, low and hazy: the east side near, the rest far off
  (() => {
    const pos = [], col = [], idx = [], n = 720, c = new THREE.Color();
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2, east = Math.max(0, Math.cos(a - 0.15)), gap = Plan.sm(0.35, 0.5, Plan.fbm(i / 40, 3)), R = 3000 + (1 - east ** 0.5) * 5200;
      const open = Plan.sm(-0.2, 0.25, Math.cos(a - 0.1)) * 0.75 + 0.25, y = (6 + Plan.fbm(i / 3.2, 8) * 16 + Plan.noise(i * 0.9, 2) * 5) * open * (0.35 + 0.65 * gap);
      pos.push(Math.cos(a) * R, -2, Math.sin(a) * R, Math.cos(a) * R, y, Math.sin(a) * R); c.set('#3f4a3a'); col.push(c.r, c.g, c.b, c.r * 1.2, c.g * 1.25, c.b * 1.1);
      if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    const s = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); s.frustumCulled = false; scene.add(s);
  })();

  // ---- keeping it smooth: when frames run long, ask less of the machine, a step at a time (and remember, so the next
  // visit starts near there). Sharpness goes first, then how often shadows are redrawn, then the grass far off.
  const LEVELS = [[1, 2, 1], [0.8, 2, 0.9], [0.68, 2, 0.8], [0.56, 2, 0.6], [0.45, 3, 0.4]], full = Math.min(devicePixelRatio, lowPower ? 1.5 : 1.75); let level = 0, frames = 0, spent = 0, tick = 0;
  try { level = Math.max(0, Math.min(3, (+localStorage.getItem('pk.level') || 0) - 1)); } catch (e) { /* private mode */ }
  function apply() { renderer.setPixelRatio(Math.max(0.6, full * LEVELS[level][0])); resize(); Nature.detail = LEVELS[level][2]; for (const I of Crowd.meshes) I.castShadow = !lowPower && level < 3; }
  function pace(raw) { if (raw > 0.4) return; spent += raw; if (++frames < 30) return; const avg = spent / frames; frames = spent = 0; if (avg > 0.0215 && level < LEVELS.length - 1) { level++; apply(); try { localStorage.setItem('pk.level', level); } catch (e) { /* private mode */ } } }
  renderer.shadowMap.autoUpdate = false;
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 64 : 52; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize);
  // In render: three counts a frame before drawing shadows and skips skins it thinks it has done: without the frame++ a frame with no shadows would draw the body a step behind its hair
  return { pace, apply, get level() { return level; }, scene, camera, renderer, sun, sunDir, time, lowPower, buildGround, water, TIMES, NOISE, setTime, aimSun, resize, waveAt, heightAt: Plan.heightAt, get timeKey() { return timeKey; }, render() { if (tick++ % LEVELS[level][1] === 0) renderer.shadowMap.needsUpdate = true; Nature.update(camera); renderer.info.render.frame++; renderer.render(scene, camera); } };
})();
