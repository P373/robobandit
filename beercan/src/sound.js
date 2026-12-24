// Sound. Recordings (assets/sound/, all CC0: see LICENSE.txt there) for what's around you: single waves breaking near
// and far, never in the same order twice, gulls passing over, the beach's chatter as you get close to it, splashes,
// footsteps, blows. Under them a soft bed of surf and wind, and engines built firing by firing, made on the spot. It
// starts with your first press, and N (or the menu) turns it off.
'use strict';

const Sound = (() => {
  const NAMES = ['wave1', 'wave2', 'wave3', 'wave4', 'gull1', 'gull2', 'gull3', 'gull5', 'crowd', 'laugh1', 'laugh2', 'heli', 'splash1', 'splash2', 'splash3', 'swing', 'punch0', 'punch1', 'punch2', 'punch3', 'ko', 'thud', 'crash', 'clank', 'wreck', 'sand0', 'sand1', 'sand2', 'sand3', 'wood0', 'wood1', 'wood2', 'wood3'];
  let ac = null, out = null, on = true, bufs = {}, bed = null, eng = null, hornG = null, amb = null; try { on = localStorage.getItem('pk.sound') !== 'off'; } catch (e) { /* private mode */ }
  const to = (p, v, t = 0.1) => ac && p.setTargetAtTime(v, ac.currentTime, t), rnd = (a, b) => a + Math.random() * (b - a);

  // a loop with no seam: its tail faded into its head
  function seamless(b, fade) { const n = b.length, f = Math.floor(fade * b.sampleRate), o = ac.createBuffer(b.numberOfChannels, n - f, b.sampleRate); for (let c = 0; c < b.numberOfChannels; c++) { const s = b.getChannelData(c), d = o.getChannelData(c); for (let i = 0; i < n - f; i++) { const k = i / f; d[i] = i < f ? s[i] * Math.sqrt(k) + s[n - f + i] * Math.sqrt(1 - k) : s[i]; } } return o; }
  function noise(secs) { const b = ac.createBuffer(2, ac.sampleRate * secs, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let a = 0, e = 0, f = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; a = 0.997 * a + w * 0.03; e = 0.985 * e + w * 0.07; f = 0.9 * f + w * 0.12; d[i] = (a * 1.6 + e + f * 0.6) * 0.5; } } return seamless(b, 1); }   // (pinkish, and different in each ear)
  // an engine: one firing after another, each a thump that rings in the block and pipe, no two quite alike
  function engine(kind) {
    const E = { outboard: { fire: 52, n: 24, ring: [[78, 9, 1], [165, 14, 0.7], [340, 26, 0.35], [760, 45, 0.12]], hiss: 0.1, loose: 0.09, odd: [1, 0.86, 0.95] }, big: { fire: 34, n: 16, ring: [[48, 8, 1.1], [96, 10, 0.9], [205, 20, 0.45], [430, 34, 0.18]], hiss: 0.12, loose: 0.12, odd: [1, 0.8, 0.92, 0.85] }, buzz: { fire: 58, n: 22, ring: [[118, 16, 1], [236, 22, 0.8], [510, 40, 0.5], [1150, 70, 0.24]], hiss: 0.2, loose: 0.13, odd: [1, 0.7] } }[kind];
    const sr = ac.sampleRate, L = Math.floor(sr * E.n / E.fire), b = ac.createBuffer(1, L, sr), d = b.getChannelData(0);
    for (let k = 0; k < E.n; k++) { const t0 = Math.floor(L * k / E.n + rnd(-1, 1) * E.loose * 0.1 * L / E.n), amp = E.odd[k % E.odd.length] * (1 - Math.random() * E.loose); for (let i = 0; i < sr * 0.16; i++) { const t = i / sr; let v = 0; for (const [f, q, a] of E.ring) v += a * Math.sin(6.2832 * f * t) * Math.exp(-q * t); v += (Math.random() * 2 - 1) * E.hiss * Math.exp(-55 * t); d[(t0 + i + L) % L] += v * amp * Math.min(1, i / 24); } }
    let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < L; i++) d[i] = Math.tanh(d[i] / m * 1.6) * 0.8; return b;
  }
  function loop(b, dest, { type = 'lowpass', f = 20000, q = 0.5, g = 0, rate = 1 } = {}) { const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), gg = ac.createGain(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; fl.type = type; fl.frequency.value = f; fl.Q.value = q; gg.gain.value = g; s.connect(fl).connect(gg).connect(dest); s.start(0, Math.random() * b.duration); return { g: gg.gain, f: fl.frequency, r: s.playbackRate }; }

  function start() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ac = new AC();
    const lim = ac.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 5; lim.attack.value = 0.004; lim.release.value = 0.2; out = ac.createGain(); out.gain.value = on ? 0.85 : 0; out.connect(lim).connect(ac.destination); amb = ac.createGain(); amb.gain.value = 2; amb.connect(out);
    const n = noise(7); bed = { low: loop(n, amb, { f: 320, g: 0.05 }), hiss: loop(n, amb, { type: 'bandpass', f: 2600, q: 0.35, g: 0.012, rate: 0.83 }), wind: loop(n, amb, { type: 'bandpass', f: 480, q: 0.6, rate: 1.13 }), rush: loop(n, out, { type: 'bandpass', f: 1500, q: 0.4, rate: 1.31 }), low2: loop(n, out, { f: 240, rate: 0.7 }) };
    eng = { outboard: loop(engine('outboard'), out, { f: 900 }), big: loop(engine('big'), out, { f: 700 }), buzz: loop(engine('buzz'), out, { f: 1300 }) };
    hornG = ac.createGain(); hornG.gain.value = 0; hornG.connect(out); for (const [f, a] of [[233, 1], [294, 0.8], [235.5, 0.5]]) { const o = ac.createOscillator(), w = ac.createGain(), fl = ac.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f; w.gain.value = 0.12 * a; fl.type = 'peaking'; fl.frequency.value = 900; fl.gain.value = 9; o.connect(fl).connect(w).connect(hornG); o.start(); }
    for (const k of NAMES) Files.binary('assets/sound/' + k + '.mp3').then(b => ac.decodeAudioData(b)).then(b => { bufs[k] = k === 'crowd' || k === 'heli' ? seamless(b, 1.6) : b; if (k === 'crowd') bed.crowd = loop(bufs[k], amb, { f: 2400 }); if (k === 'heli') bed.heli = loop(bufs[k], out, { f: 5000 }); }).catch(() => {});   // (a sound that won't load is only missed)
    setInterval(around, 250);
  }
  function play(name, { vol = 1, rate = 1, pan = 0, dest = null, soft = 0, delay = 0 } = {}) {
    const b = ac && on && bufs[name]; if (!b || document.hidden) return; const s = ac.createBufferSource(), g = ac.createGain(); let e = s; s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol;
    if (soft) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = soft; e.connect(f); e = f; } if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); e.connect(p); e = p; } e.connect(g).connect(dest || out); s.start(ac.currentTime + delay);
  }
  // from a place: quieter and duller with distance, and from its side of the view
  function at(x, z, name, o = {}) { const c = World.camera.position, d = Math.hypot(x - c.x, z - c.z), v = (o.vol ?? 1) * Math.min(1, 9 / (d + 2)); if (v < 0.015) return; const y = Cam.o.yaw, r = ((x - c.x) * Math.cos(y) + (z - c.z) * Math.sin(y)) / (d + 1); play(name, { ...o, vol: v, pan: r * 0.8, soft: d > 25 ? Math.max(700, 9000 - d * 70) : 0 }); }

  // what's around, a few times a second: how far the water's edge and the crowd are, and whose turn it is to be heard
  let nextWave = 0, nextGull = 4, nextLaugh = 9;
  function around() {
    if (!bed || ac.state !== 'running') return; const c = World.camera.position, up = Math.max(0, c.y - 6), shore = Math.abs(Plan.signed(Plan.SHORE, c.x, c.z)), near = Math.max(0.12, 1 - shore / 90) / (1 + up / 45), people = Crowd.crowding ? Crowd.crowding(c.x, c.z) / (1 + up / 30) : 0, t = ac.currentTime;
    to(bed.low.g, 0.05 + near * 0.1, 1); to(bed.hiss.g, 0.004 + near * 0.012, 1); to(bed.wind.g, 0.015 + Math.min(0.12, up / 500) + Math.sin(t * 0.21) * 0.008, 1); if (bed.crowd) to(bed.crowd.g, Math.min(0.3, people * 0.032), 0.8);
    if (t > nextWave) { const far = Math.random() < 0.45; play('wave' + (1 + Math.floor(Math.random() * 4)), { vol: near * (far ? rnd(0.1, 0.2) : rnd(0.28, 0.5)), rate: far ? rnd(0.55, 0.75) : rnd(0.72, 0.98), pan: rnd(-0.8, 0.8), soft: far ? 1300 : rnd(3500, 7000), dest: amb }); nextWave = t + rnd(0.9, 3.1); }
    if (t > nextGull) { const g = ['gull1', 'gull2', 'gull3', 'gull5'][Math.floor(Math.random() * 4)], p = rnd(-0.9, 0.9), v = rnd(0.05, 0.22); play(g, { vol: v, rate: rnd(0.9, 1.08), pan: p, soft: rnd(2500, 8000), dest: amb }); if (Math.random() < 0.4) play('gull3', { vol: v * 0.6, rate: rnd(0.85, 1.05), pan: -p, soft: 2600, delay: rnd(0.8, 2), dest: amb }); nextGull = t + rnd(5, 19); }
    if (t > nextLaugh) { if (people > 2) play(Math.random() < 0.5 ? 'laugh1' : 'laugh2', { vol: Math.min(0.16, people * 0.015), rate: rnd(0.9, 1.12), pan: rnd(-0.8, 0.8), soft: 3000, dest: amb }); nextLaugh = t + rnd(8, 26); }
  }

  let was = null, rev = 0;
  // an engine at work: which, how fast it's going (0 to 1), how much gas. The note climbs with both, and lags a little
  function motor(kind, speed, gas) {
    if (!eng) return; for (const [k, e] of Object.entries(eng)) if (k !== kind) to(e.g, 0, 0.12); if (!kind) { was = null; return; } if (was !== kind) { was = kind; rev = 0; }
    const want = Math.max(gas * 0.55, 0) + speed * 0.75; rev += (want - rev) * 0.07; const e = eng[kind], base = { outboard: 0.5, big: 0.52, buzz: 0.48 }[kind];
    to(e.r, base + rev * { outboard: 1.75, big: 1.35, buzz: 2.1 }[kind], 0.05); to(e.g, 0.13 + gas * 0.12 + rev * 0.05, 0.08); to(e.f, 380 + rev * 1700 + gas * 900, 0.1);
  }
  const pick = (n, c) => n + Math.floor(Math.random() * c);
  return { start, motor, play, at,
    rush(k) { if (bed) { to(bed.rush.g, k * 0.36, 0.2); to(bed.rush.f, 900 + k * 1500, 0.2); to(bed.low2.g, k * 0.3, 0.2); } },
    rotor(k, load = 0, far = 0) { if (bed && bed.heli) { to(bed.heli.g, k * 1.7 * Math.min(1, 14 / (far + 14)), 0.15); to(bed.heli.r, 0.55 + k * 0.45 + load * 0.07, 0.2); to(bed.heli.f, 900 + 5200 * Math.min(1, 20 / (far + 20)), 0.2); } },
    splash(k) { play('splash1', { vol: 0.75 * k, rate: rnd(0.85, 1.1) }); if (k > 0.6) play('splash3', { vol: 0.5 * k, rate: 0.8 }); }, bump(k) { play('crash', { vol: 0.3 + k * 0.7, rate: rnd(0.55, 0.7) }); play('thud', { vol: 0.4 + k * 0.6, rate: rnd(0.6, 0.8) }); if (k > 0.55) play('wreck', { vol: k * 0.5, rate: rnd(0.85, 1) }); },
    clunk(x, z, k) { at(x, z, 'clank', { vol: 0.5 + k * 0.6, rate: rnd(0.45, 0.6) }); at(x, z, 'thud', { vol: 0.4 + k * 0.4, rate: 0.9 }); },
    punch(x, z, hard) { at(x, z, hard ? 'ko' : pick('punch', 4), { vol: hard ? 1.2 : 0.95, rate: rnd(0.85, 1.05) }); }, swing() { play('swing', { vol: 0.3, rate: rnd(1.5, 1.8) }); }, thud(x, z, k = 1) { at(x, z, 'thud', { vol: 0.8 * k, rate: rnd(0.75, 0.95) }); },
    step(what, run) { if (what === 'water') play('splash2', { vol: 0.14, rate: rnd(0.8, 1.2) }); else play(pick(what, 4), { vol: (run ? 0.3 : 0.2) * rnd(0.8, 1.1), rate: rnd(0.88, 1.1), soft: what === 'sand' ? 2600 : 0 }); },
    horn(h) { if (hornG) to(hornG.gain, h ? 0.75 : 0, 0.02); },
    chime() { if (!ac) return; [660, 880, 1320].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.09; o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6); o.connect(g).connect(out); o.start(t); o.stop(t + 0.7); }); },
    toggle() { on = !on; try { localStorage.setItem('pk.sound', on ? 'on' : 'off'); } catch (e) { /* private mode */ } if (out) to(out.gain, on ? 0.85 : 0, 0.05); return on; }, get on() { return on; }, get loaded() { return Object.keys(bufs).length; }, get ac() { return ac; }, tap() { const a = ac.createAnalyser(); out.connect(a); return a; } };
})();
