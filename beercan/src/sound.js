// Sound, all made on the spot: water and breeze, the outboard's note as it climbs, splashes, bumps and a horn. It
// starts with your first press, and N (or the menu) turns it off.
'use strict';

const Sound = (() => {
  let ac = null, out = null, on = true, eng = null, sea = null, noise = null, hornG = null; try { on = localStorage.getItem('pk.sound') !== 'off'; } catch (e) { /* private mode */ }
  function start() {
    if (ac) { ac.resume(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ac = new AC(); out = ac.createGain(); out.gain.value = on ? 0.8 : 0; out.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); const d = noise.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.12; d[i] = b * 1.6; }
    const loop = (f, q, type, g) => { const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), gg = ac.createGain(); s.buffer = noise; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; gg.gain.value = g; s.connect(fl).connect(gg).connect(out); s.start(Math.random()); return { f: fl.frequency, g: gg.gain }; };
    sea = loop(520, 0.5, 'lowpass', 0.16); const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.13; lg.gain.value = 0.07; lfo.connect(lg).connect(sea.g); lfo.start();
    const rush = loop(1400, 0.4, 'bandpass', 0), g = ac.createGain(), lp = ac.createBiquadFilter(); g.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = 400; lp.connect(g).connect(out);
    const os = [[1, 'sawtooth', 0.4], [2.01, 'square', 0.16], [0.5, 'triangle', 0.5]].map(([k, type, v]) => { const o = ac.createOscillator(), og = ac.createGain(); o.type = type; og.gain.value = v; o.connect(og).connect(lp); o.start(); return [o, k]; }); eng = { g: g.gain, lp: lp.frequency, os, rush };
    hornG = ac.createGain(); hornG.gain.value = 0; hornG.connect(out); for (const f of [233, 294]) { const o = ac.createOscillator(), w = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = f; w.gain.value = 0.12; o.connect(w).connect(hornG); o.start(); }
  }
  const to = (p, v, t = 0.1) => ac && p.setTargetAtTime(v, ac.currentTime, t);
  function engine(run, speed, gas, base = 48) { if (!eng) return; to(eng.g, run ? 0.07 + gas * 0.07 : 0, 0.12); const f = base * (0.8 + speed * 1.9 + gas * 0.35); for (const [o, k] of eng.os) to(o.frequency, f * k, 0.15); to(eng.lp, 260 + speed * 900 + gas * 500); }
  const burst = (f, len, v, type = 'bandpass') => { if (!ac) return; const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = noise; fl.type = type; fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(f * 0.4, t + len); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(fl).connect(g).connect(out); s.start(t, Math.random() * 2, len); };
  return { start, engine, rush(k) { if (eng) to(eng.rush.g, k * 0.5, 0.2); }, splash(k) { burst(1500, 0.7, 0.7 * k); burst(500, 0.4, 0.6 * k, 'lowpass'); }, bump(k) { burst(190, 0.35, 0.4 + k, 'lowpass'); }, horn(h) { if (hornG) to(hornG.gain, h ? 0.7 : 0, 0.02); },
    chime() { if (!ac) return; [660, 880, 1320].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.09; o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6); o.connect(g).connect(out); o.start(t); o.stop(t + 0.7); }); },
    toggle() { on = !on; try { localStorage.setItem('pk.sound', on ? 'on' : 'off'); } catch (e) { /* private mode */ } if (out) to(out.gain, on ? 0.8 : 0, 0.05); return on; }, get on() { return on; } };
})();
