// Missions for Ski Cranmore 3D: tricks to land, races down real trails through gates, gold snowflakes to collect,
// lifts to ride and machines to drive. Progress is kept in this browser (localStorage).
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const KEY = 'cranmore3d.missions';
  let S; try { S = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { S = {}; }
  S.done = S.done || {}; S.best = S.best || {}; S.tokens = S.tokens || []; S.lifts = S.lifts || [];
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };
  const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
  const RACES = ['Skimeister', 'Arlberg', 'Hurricane', 'East Slope', 'The Ledges', 'South Slope'];
  const TOKENS = 15;
  const BOT = { Skimeister: 37, Arlberg: 33, Hurricane: 23.5, 'East Slope': 33.5, 'The Ledges': 34, 'South Slope': 32 };

  // ---- the list
  const M = [
    { id: 'pop', t: 'Pop a jump', d: 'Hold jump, let go: land 1 second of air', trick: (e) => e.air >= 1 },
    { id: 'r180', t: 'Ride switch', d: 'Land a 180 and ride away backwards', trick: (e) => Math.abs(e.halfs) % 2 === 1 },
    { id: 'r360', t: 'Land a 360', d: 'Spin with A/D (stick) in the air', trick: (e) => Math.abs(e.halfs) >= 2 },
    { id: 'grab', t: 'Stomp a grab', d: 'Shift / G (RB / LB) in the air, let go before you land', trick: (e) => e.grabs.length && e.grade === 'stomped' },
    { id: 'back', t: 'Land a backflip', d: 'S (right stick ↓) once you are in the air', trick: (e) => e.flips < 0 },
    { id: 'front', t: 'Land a front flip', d: 'W (right stick ↑) once you are in the air', trick: (e) => e.flips > 0 },
    { id: 'big', t: 'Two seconds of air', d: 'Find a big roller and pop off its lip', trick: (e) => e.air >= 2 },
    { id: 'r720', t: 'Go big: a 720 or a flip with a 360', d: 'Spin twice, or flip and spin', trick: (e) => Math.abs(e.halfs) >= 4 || (e.flips && Math.abs(e.halfs) >= 2) },
    { id: 'combo', t: 'Combo of three', d: 'Three tricks, each within 4 seconds of the last', check: (G) => G.P.combo.n >= 3 },
    { id: 'speed', t: 'Hit 45 mph', d: 'Tuck (W / RT) down a steep run', check: (G) => G.P.vel.length() * 2.237 >= 45 },
    { id: 'score', t: 'Score 5,000 points', d: 'Points from tricks add up all session', check: (G) => G.P.score >= 5000 },
    { id: 'lifts', t: 'Ride three different lifts', d: 'E / Y at the bottom of a lift', prog: () => `${Math.min(3, S.lifts.length)}/3`, check: () => S.lifts.length >= 3 },
    { id: 'sled', t: 'Drive a snowmobile', d: 'Find one by the lifts: E / Y to get on', ev: (k, v) => k === 'drive' && v === 'sled' },
    { id: 'cat', t: 'Drive the groomer', d: 'It lays corduroy behind it', ev: (k, v) => k === 'drive' && v === 'cat' },
    { id: 'tokens', t: `Collect the ${TOKENS} gold snowflakes`, d: 'One on each of the longest trails, a little way down', prog: () => `${S.tokens.length}/${TOKENS}`, check: () => S.tokens.length >= TOKENS },
    ...RACES.map((n) => ({ id: 'race:' + n, t: `Race ${n}`, d: 'Through every gate, top to bottom', race: n })),
  ];
  const isDone = (m) => (m.race ? !!S.best[m.race] : !!S.done[m.id]);
  const medal = (n) => { const r = races[n], b = S.best[n]; if (!r || !b) return ''; return b <= r.gold ? '🥇' : b <= r.silver ? '🥈' : b <= r.bronze ? '🥉' : '✓'; };

  // ---- the panel and the tracker
  const css = document.createElement('style');
  css.textContent = `
  .mtrack { position: absolute; left: 16px; top: max(12px, env(safe-area-inset-top)); max-width: min(46vw, 330px); background: rgba(16,42,67,.78); color: #fff; padding: 8px 12px; border-radius: 12px; font-size: 13px; line-height: 1.35; cursor: pointer; }
  .mtrack b { display: block; font-size: 14px; } .mtrack small { opacity: .75; }
  .mrace { position: absolute; top: 58px; left: 0; right: 0; text-align: center; color: #fff; font: 800 30px/1.2 system-ui, sans-serif; text-shadow: 0 2px 8px rgba(0,0,0,.6); font-variant-numeric: tabular-nums; pointer-events: none; }
  .mrace small { display: block; font-size: 15px; font-weight: 600; }
  .mpanel { position: absolute; inset: 0; background: rgba(8,20,34,.55); display: flex; align-items: center; justify-content: center; z-index: 20; }
  .mpanel .box { background: #f7f9fb; color: #102a43; border-radius: 16px; padding: 18px 20px; width: min(560px, 92vw); max-height: 86vh; overflow: auto; box-shadow: 0 12px 40px rgba(0,0,0,.35); }
  .mpanel h2 { margin: 0 0 4px; font-size: 22px; } .mpanel p.s { margin: 0 0 10px; color: #486581; font-size: 13px; }
  .mpanel ul { list-style: none; margin: 0; padding: 0; }
  .mpanel li { display: flex; gap: 10px; align-items: center; padding: 7px 8px; border-radius: 10px; }
  .mpanel li.sel { background: #dceefb; } .mpanel li .c { width: 26px; text-align: center; font-size: 18px; }
  .mpanel li .x { flex: 1; } .mpanel li .x b { display: block; font-size: 15px; } .mpanel li .x span { font-size: 12px; color: #486581; }
  .mpanel li button { background: #2463c5; color: #fff; border: 0; border-radius: 8px; padding: 6px 12px; font-weight: 700; cursor: pointer; }
  .mpanel .close { margin-top: 10px; width: 100%; background: #102a43; color: #fff; border: 0; border-radius: 10px; padding: 10px; font-weight: 700; cursor: pointer; }`;
  document.head.appendChild(css);
  const hud = $('hud');
  const track = document.createElement('div'); track.className = 'mtrack'; hud.appendChild(track);
  const raceEl = document.createElement('div'); raceEl.className = 'mrace'; raceEl.hidden = true; hud.appendChild(raceEl);
  const panel = document.createElement('div'); panel.className = 'mpanel'; panel.hidden = true; document.body.appendChild(panel);
  track.addEventListener('click', () => openPanel(true));
  let sel = 0;
  function renderPanel() {
    const G = window.cranmore3d, pad = G && G.usingPad();
    const n = M.filter(isDone).length;
    panel.innerHTML = `<div class="box"><h2>Missions</h2><p class="s">${n} of ${M.length} done · ${pad ? 'D-pad to choose, A to race, B to close' : 'J or Esc to close'}</p><ul>${M.map((m, i) => {
      const r = m.race && races[m.race];
      const sub = m.race ? (r ? `${Math.round(r.len)} m, ${r.gates.length} gates · 🥇 ${fmt(r.gold)} 🥈 ${fmt(r.silver)} 🥉 ${fmt(r.bronze)}${S.best[m.race] ? ` · best ${fmt(S.best[m.race])}` : ''}` : '') : m.d + (m.prog ? ` · ${m.prog()}` : '');
      return `<li data-i="${i}" class="${i === sel ? 'sel' : ''}"><span class="c">${m.race ? medal(m.race) || '🏁' : isDone(m) ? '✅' : '◻️'}</span><span class="x"><b>${m.t}</b><span>${sub}</span></span>${m.race ? `<button data-race="${m.race}">Race</button>` : ''}</li>`;
    }).join('')}</ul><button class="close">Back to skiing</button></div>`;
    panel.querySelectorAll('button[data-race]').forEach((b) => b.addEventListener('click', () => { openPanel(false); startRace(b.dataset.race); }));
    panel.querySelector('.close').addEventListener('click', () => openPanel(false));
    const li = panel.querySelector('li.sel'); if (li) li.scrollIntoView({ block: 'nearest' });
  }
  function openPanel(on) { api.paused = on; panel.hidden = !on; if (on) renderPanel(); }
  addEventListener('keydown', (e) => {
    const G = window.cranmore3d; if (!G || !G.started()) return;
    if (e.code === 'KeyJ') { openPanel(panel.hidden); e.stopImmediatePropagation(); return; }
    if (panel.hidden) return;
    if (e.code === 'Escape') { openPanel(false); e.stopImmediatePropagation(); }
    else if (e.code === 'ArrowDown' || e.code === 'ArrowUp') { sel = (sel + (e.code === 'ArrowDown' ? 1 : M.length - 1)) % M.length; renderPanel(); e.preventDefault(); }
    else if (e.code === 'Enter' && M[sel].race) { openPanel(false); startRace(M[sel].race); }
  }, true);

  let toastT = 0;
  function complete(m) {
    if (isDone(m)) return;
    S.done[m.id] = true; save();
    const t = $('trick'); t.innerHTML = `<b>Mission complete</b><span>${m.t}</span>`; t.classList.remove('out'); t.hidden = false; toastT = 2.6;
    refreshTrack();
  }
  function refreshTrack() {
    const G = window.cranmore3d, pad = G && G.usingPad();
    const key = pad ? 'D-pad ↑' : 'J';
    if (race) { track.innerHTML = `<b>Race ${race.n}</b><small>${pad ? 'Start' : 'R'}: give up</small>`; return; }
    const next = M.find((m) => !m.race && !isDone(m));
    const n = M.filter(isDone).length;
    track.innerHTML = next ? `<b>${next.t}${next.prog ? ` · ${next.prog()}` : ''}</b>${next.d}<br><small>${n}/${M.length} missions · ${key}: all missions and races</small>`
      : `<b>All missions done 🎉</b><small>${key}: races — beat your times</small>`;
  }

  // ---- races: gates every 70 m down a trail, two red or blue poles across it; 2 s for each one missed
  const races = {};
  let race = null, gateMeshes = [];
  function buildRaces(G) {
    const W = G.W();
    for (const n of RACES) {
      const t = W.trails.filter((x) => x.n === n).sort((a, b) => b.p.length - a.p.length)[0]; if (!t) continue;
      let p = t.p.slice(); if (G.heightAt(p[0][0], p[0][1]) < G.heightAt(p[p.length - 1][0], p[p.length - 1][1])) p.reverse();
      const gates = []; let acc = 0, len = 0;
      for (let i = 1; i < p.length; i++) {
        const [ax, az] = p[i - 1], [bx, bz] = p[i], L = Math.hypot(bx - ax, bz - az); len += L;
        for (let s = 70 - acc; s <= L; s += 70) { const u = s / L; gates.push({ x: ax + (bx - ax) * u, z: az + (bz - az) * u, dx: (bx - ax) / L, dz: (bz - az) / L }); }
        acc = (acc + L) % 70;
      }
      const [lx, lz] = p[p.length - 1], [mx, mz] = p[p.length - 2];
      const ll = Math.hypot(lx - mx, lz - mz) || 1;
      if (!gates.length || Math.hypot(gates[gates.length - 1].x - lx, gates[gates.length - 1].z - lz) > 30) gates.push({ x: lx, z: lz, dx: (lx - mx) / ll, dz: (lz - mz) / ll });
      else Object.assign(gates[gates.length - 1], { x: lx, z: lz });
      gates[gates.length - 1].finish = true;
      // medal times: gold is what a test racer that tucks and steers straight at each gate managed
      const ref = BOT[n] || len / 13;
      races[n] = { n, p, gates, len, gold: Math.round(ref), silver: Math.round(ref * 1.2), bronze: Math.round(ref * 1.5) };
    }
  }
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.9, 6); poleGeo.translate(0, 0.95, 0);
  const flagGeo = new THREE.PlaneGeometry(0.9, 0.55); flagGeo.translate(0.45, 1.55, 0);
  const beamGeo = new THREE.CylinderGeometry(1.2, 1.2, 40, 12, 1, true); beamGeo.translate(0, 20, 0);
  function startRace(n) {
    const G = window.cranmore3d, r = races[n]; if (!r) return;
    endRace(); $('trick').hidden = true; toastT = 0;
    const g0 = r.gates[0], s = [g0.x - g0.dx * 30, g0.z - g0.dz * 30];   // on the trail, 30 m above the first gate
    G.placeAt(s[0], s[1], Math.atan2(g0.dx, g0.dz));
    r.gates.forEach((gt, i) => {
      const grp = new THREE.Group(), col = gt.finish ? '#2b9a3e' : i % 2 ? '#2463c5' : '#d64545';
      const pm = new THREE.MeshLambertMaterial({ color: col }), fm = new THREE.MeshLambertMaterial({ color: col, side: THREE.DoubleSide });
      const half = gt.finish ? 9 : 6.5;
      for (const sd of [-1, 1]) {
        const x = gt.x - gt.dz * half * sd, z = gt.z + gt.dx * half * sd;
        const pole = new THREE.Mesh(poleGeo, pm); pole.position.set(x, G.heightAt(x, z), z); grp.add(pole);
        const fl = new THREE.Mesh(flagGeo, fm); fl.position.copy(pole.position); fl.rotation.y = Math.atan2(gt.dx, gt.dz) + (sd > 0 ? Math.PI : 0) + Math.PI / 2; grp.add(fl);
      }
      const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, depthWrite: false }));
      beam.position.set(gt.x, G.heightAt(gt.x, gt.z), gt.z); beam.visible = false; grp.add(beam); grp.userData.beam = beam;
      G.scene.add(grp); gateMeshes.push(grp);
    });
    race = { n, r, next: 0, t: 0, count: 3, missed: 0, hold: { x: s[0], z: s[1] } };
    raceEl.hidden = false; refreshTrack();
  }
  function endRace() {
    const G = window.cranmore3d;
    gateMeshes.forEach((m) => G.scene.remove(m)); gateMeshes = [];
    race = null; raceEl.hidden = true; refreshTrack();
  }
  function updateRace(dt, G) {
    const P = G.P, r = race.r;
    if (race.count > 0) {
      race.count -= dt; P.vel.set(0, 0, 0); P.pos.x = race.hold.x; P.pos.z = race.hold.z; P.pos.y = G.heightAt(P.pos.x, P.pos.z);
      raceEl.innerHTML = race.count > 0 ? `${Math.ceil(race.count)}<small>Race ${race.n}: ${r.gates.length} gates</small>` : 'Go!';
      return;
    }
    race.t += dt;
    gateMeshes.forEach((m, i) => (m.userData.beam.visible = i === race.next));
    // a gate is passed by crossing its line between the poles; reaching a later gate first misses the ones before
    for (let j = race.next; j < Math.min(r.gates.length, race.next + 4); j++) {
      const gt = r.gates[j], half = gt.finish ? 10 : 7.5;
      const along = (P.pos.x - gt.x) * gt.dx + (P.pos.z - gt.z) * gt.dz, side = Math.abs(-(P.pos.x - gt.x) * gt.dz + (P.pos.z - gt.z) * gt.dx);
      if (along > -0.5 && along < 6 && side < half) {
        if (j > race.next) { race.missed += j - race.next; G.flash(`Missed ${j - race.next > 1 ? (j - race.next) + ' gates' : 'a gate'}: +${2 * (j - race.next)} s`); }
        race.next = j + 1; gateMeshes[j].visible = false;
        if (gt.finish) return finishRace(G);
        break;
      }
    }
    const gt = r.gates[race.next];
    if (gt && Math.hypot(P.pos.x - gt.x, P.pos.z - gt.z) > 260) { G.flash(`Off course: race ${race.n} abandoned`); endRace(); return; }
    raceEl.innerHTML = `${fmt(race.t + race.missed * 2)}<small>Gate ${race.next + 1} of ${r.gates.length}${race.missed ? ` · ${race.missed} missed` : ''}</small>`;
  }
  function finishRace(G) {
    const r = race.r, tt = race.t + race.missed * 2, prev = S.best[r.n];
    if (!prev || tt < prev) S.best[r.n] = tt; save();
    const m = tt <= r.gold ? '🥇 Gold' : tt <= r.silver ? '🥈 Silver' : tt <= r.bronze ? '🥉 Bronze' : 'Finished';
    const t = $('trick'); t.innerHTML = `<b>${m} · ${fmt(tt)}</b><span>${r.n}${race.missed ? ` · ${race.missed} gates missed (+${race.missed * 2} s)` : ''}${prev && tt < prev ? ' · new best!' : prev ? ` · best ${fmt(prev)}` : ''}</span>`;
    t.classList.remove('out'); t.hidden = false; toastT = 4;
    endRace();
  }

  // ---- gold snowflakes: one at a spot on each of the fifteen longest trails
  let tokens = [];
  function buildTokens(G) {
    const W = G.W();
    const seen = new Set(), list = W.trails.filter((t) => t.n && !t.g).map((t) => {
      let L = 0; for (let i = 1; i < t.p.length; i++) L += Math.hypot(t.p[i][0] - t.p[i - 1][0], t.p[i][1] - t.p[i - 1][1]); return { t, L };
    }).sort((a, b) => b.L - a.L).filter(({ t }) => !seen.has(t.n) && seen.add(t.n)).slice(0, TOKENS);
    const geo = new THREE.OctahedronGeometry(0.7, 0); geo.scale(1, 1.3, 0.35);
    const mat = new THREE.MeshStandardMaterial({ color: '#f0b429', emissive: '#a86b00', emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.3 });
    const ring = new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0.35, depthWrite: false });
    const rg = new THREE.TorusGeometry(1.15, 0.06, 6, 24);
    list.forEach(({ t }, i) => {
      const k = Math.floor(t.p.length * (0.35 + 0.3 * ((i * 7) % 5) / 4)), [x, z] = t.p[Math.min(t.p.length - 1, k)];
      const m = new THREE.Group(); m.add(new THREE.Mesh(geo, mat)); m.add(new THREE.Mesh(rg, ring));
      m.position.set(x, G.heightAt(x, z) + 1.4, z); m.visible = !S.tokens.includes(i); G.scene.add(m);
      tokens.push({ i, m, x, z, n: t.n });
    });
  }

  // ---- each frame
  let ready = false, padHeldUp = false;
  const api = {
    paused: false,
    update(dt, inp) {
      const G = window.cranmore3d; if (!G) return;
      if (!ready) { if (!G.W()) return; buildRaces(G); buildTokens(G); ready = true; refreshTrack(); }
      if (toastT > 0 && (toastT -= dt) <= 0.4) $('trick').classList.add('out');
      if (inp.pad) {
        if (inp.dUp && !padHeldUp) openPanel(panel.hidden);
        padHeldUp = inp.dUp;
        if (!panel.hidden) {
          if (inp.dDown) { sel = (sel + 1) % M.length; renderPanel(); }
          if (inp.aNew && M[sel].race) { openPanel(false); startRace(M[sel].race); }
          if (inp.flip) openPanel(false);
        }
      }
      if (api.paused) return;
      const P = G.P;
      if (race) updateRace(dt, G);
      for (const m of M) if (m.check && !isDone(m) && m.check(G)) complete(m);
      const tm = performance.now() / 1000;
      for (const tk of tokens) {
        if (!tk.m.visible) continue;
        tk.m.rotation.y = tm * 2 + tk.i; tk.m.position.y = G.heightAt(tk.x, tk.z) + 1.4 + Math.sin(tm * 2.5 + tk.i) * 0.2;
        if (Math.hypot(P.pos.x - tk.x, P.pos.z - tk.z) < 2.6 && Math.abs(P.pos.y - tk.m.position.y) < 3) {
          tk.m.visible = false; if (!S.tokens.includes(tk.i)) S.tokens.push(tk.i); save();
          G.flash(`Gold snowflake on ${tk.n}: ${S.tokens.length} of ${TOKENS}`); refreshTrack();
        }
      }
    },
    trick(e) { for (const m of M) if (m.trick && !isDone(m) && m.trick(e)) complete(m); },
    event(k, v) {
      if (k === 'lift' && !S.lifts.includes(v)) { S.lifts.push(v); save(); refreshTrack(); }
      if (k === 'reset' && race) { endRace(); }
      for (const m of M) if (m.ev && !isDone(m) && m.ev(k, v)) complete(m);
    },
    state: () => ({ S, races, tokens: tokens.length, race: race && { n: race.n, next: race.next, t: race.t } }),
    startRace,
  };
  window.cranmoreMissions = api;
})();
