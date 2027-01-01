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
  const BOT = { Skimeister: 43, Arlberg: 26, Hurricane: 26, 'East Slope': 37, 'The Ledges': 26, 'South Slope': 36, Slalom: 75 };

  // ---- the list
  const M = [
    { id: 'pop', t: 'Pop a jump', d: 'Hold jump, let go on the lip of a roller or kicker: 1 second of air', trick: (e) => e.air >= 1 },
    { id: 'r180', t: 'Ride switch', d: 'Land a 180 and ride away backwards', trick: (e) => Math.abs(e.halfs) % 2 === 1 },
    { id: 'r360', t: 'Land a 360', d: 'Spin with A/D (stick) in the air', trick: (e) => Math.abs(e.halfs) >= 2 },
    { id: 'grab', t: 'Stomp a grab', d: 'Shift / G (RB / LB) in the air, let go before you land', trick: (e) => e.grabs.length && e.grade === 'stomped' },
    { id: 'back', t: 'Land a backflip', d: 'Off a jump, push the stick ↓ as you take off, or tap S / LT in the air', trick: (e) => e.flips < 0 },
    { id: 'front', t: 'Land a front flip', d: 'Off a jump, push the stick ↑ as you take off, or tap W / RT in the air', trick: (e) => e.flips > 0 },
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
    { id: 'sledwin', t: 'Win the sled race', d: 'Get on the orange race sled at the top of Upper Tommy\'s (press Enter / A here to go there)', go: () => window.cranmore3d.goSledRace(), ev: (k, v) => k === 'sledrace' && v === 1 },
    { id: 'mortons', t: "Morton's 60 jump line", d: 'Tuck down North Slope at 60+ mph and clear all four tabletops in one run (Enter / A to start)', go: () => window.cranmore3d.goMortons(), ev: (k) => k === 'mortons' },
    { id: 'race:Slalom', t: 'Slalom on Competition Slope', d: 'Tight gates, left and right: ski through the start arch or pick it here', race: 'Slalom' },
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
  .mpanel { position: absolute; inset: 0; background: rgba(10,25,40,.5); -webkit-backdrop-filter: blur(3px); backdrop-filter: blur(3px); display: flex; align-items: center; justify-content: center; z-index: 20; padding: 16px; }
  .mpanel .box { display: flex; flex-direction: column; background: #fff; color: #102a43; border-radius: 16px; width: min(560px, 100%); max-height: min(88vh, 860px); overflow: hidden; box-shadow: 0 24px 60px rgba(10,25,40,.35), 0 2px 6px rgba(10,25,40,.12); font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
  .mpanel .mhead { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 20px 24px 12px; }
  .mpanel h2 { margin: 0; font-size: 20px; font-weight: 800; letter-spacing: -.01em; } .mpanel p.s { margin: 2px 0 0; color: #829ab1; font-size: 12px; }
  .mpanel .mcount { text-align: right; line-height: 1; } .mpanel .mcount b { font-size: 26px; font-weight: 800; color: #2f6fd0; } .mpanel .mcount span { display: block; margin-top: 2px; font-size: 12px; color: #829ab1; }
  .mpanel .mprog { height: 4px; margin: 0 24px 8px; border-radius: 2px; background: #f0f4f8; overflow: hidden; } .mpanel .mprog i { display: block; height: 100%; background: #2f6fd0; border-radius: 2px; }
  .mpanel ul { list-style: none; margin: 0; padding: 0 12px 8px; overflow: auto; overscroll-behavior: contain; }
  .mpanel li.mh { padding: 14px 12px 4px; font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #829ab1; }
  .mpanel li[data-i] { display: flex; gap: 12px; align-items: center; min-height: 52px; padding: 6px 12px; border-radius: 10px; cursor: default; }
  .mpanel li[data-i]:hover { background: #f7fafc; }
  .mpanel li.sel { background: #e6f0ff; box-shadow: inset 3px 0 0 #2f6fd0; } .mpanel li .c { width: 24px; flex: none; text-align: center; font-size: 18px; }
  .mpanel .ck { display: inline-flex; width: 20px; height: 20px; border-radius: 50%; border: 2px solid #d9e2ec; align-items: center; justify-content: center; font-style: normal; font-size: 12px; font-weight: 800; box-sizing: border-box; vertical-align: middle; }
  .mpanel .ck.on { border-color: #2b8a3e; background: #2b8a3e; color: #fff; }
  .mpanel li .x { flex: 1; min-width: 0; } .mpanel li .x b { display: block; font-size: 15px; font-weight: 600; color: #102a43; } .mpanel li .x span { display: block; margin-top: 1px; font-size: 13px; line-height: 1.4; color: #627d98; }
  .mpanel li.done .x b { color: #627d98; } .mpanel li.done .x span { color: #9fb3c8; }
  .mpanel li button { flex: none; min-height: 34px; padding: 0 14px; border: 1px solid #d9e2ec; border-radius: 8px; background: #fff; color: #102a43; font: 600 13px system-ui, sans-serif; cursor: pointer; }
  .mpanel li button:hover { border-color: #2f6fd0; color: #2f6fd0; } .mpanel li.sel button { background: #2f6fd0; border-color: #2f6fd0; color: #fff; }
  .mpanel .close { flex: none; margin: 8px 24px 20px; min-height: 48px; background: #102a43; color: #fff; border: 0; border-radius: 12px; font: 700 15px system-ui, sans-serif; cursor: pointer; }
  .mpanel .close:hover { background: #1d3a57; }`;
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
    let firstRace = M.findIndex((m) => m.race);
    panel.innerHTML = `<div class="box"><div class="mhead"><div><h2>Missions</h2><p class="s">${pad ? 'D-pad to choose · A to go · B to close' : 'Click Go or Race · J or Esc to close'}</p></div><div class="mcount"><b>${n}</b><span>of ${M.length}</span></div></div><div class="mprog"><i style="width:${(100 * n / M.length).toFixed(1)}%"></i></div><ul><li class="mh">Tricks and challenges</li>${M.map((m, i) => {
      const r = m.race && races[m.race];
      const sub = m.race ? (r ? `${Math.round(r.len)} m, ${r.gates.length} gates · 🥇 ${fmt(r.gold)} 🥈 ${fmt(r.silver)} 🥉 ${fmt(r.bronze)}${S.best[m.race] ? ` · best ${fmt(S.best[m.race])}` : ''}` : '') : m.d + (m.prog ? ` · ${m.prog()}` : '');
      return `${i === firstRace ? '<li class="mh">Races</li>' : ''}<li data-i="${i}" class="${i === sel ? 'sel' : ''}${!m.race && isDone(m) ? ' done' : ''}"><span class="c">${m.race ? medal(m.race) || '🏁' : isDone(m) ? '<i class="ck on">✓</i>' : '<i class="ck"></i>'}</span><span class="x"><b>${m.t}</b><span>${sub}</span></span>${m.race ? `<button data-race="${m.race}">Race</button>` : m.go ? `<button data-go="${i}">Go</button>` : ''}</li>`;
    }).join('')}</ul><button class="close">Back to skiing</button></div>`;
    panel.querySelectorAll('button[data-race]').forEach((b) => b.addEventListener('click', () => { openPanel(false); startRace(b.dataset.race); }));
    panel.querySelectorAll('button[data-go]').forEach((b) => b.addEventListener('click', () => { openPanel(false); M[+b.dataset.go].go(); }));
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
    else if (e.code === 'Enter' && M[sel].go) { openPanel(false); M[sel].go(); }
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
    track.innerHTML = next ? `<b>${next.t}${next.prog ? ` · ${next.prog()}` : ''}</b>${next.d}<br><small>${n}/${M.length} missions · ${matchMedia("(pointer: coarse)").matches ? "tap here" : key}: all missions and races</small>`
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
    buildSlalom(G);
  }
  // ---- the slalom: a course set on Competition Slope that stays up, gates every 18 m swinging 4.5 m either side of
  // the fall line, a start arch at the top (ski through it and the clock starts) and a finish across the bottom
  function buildSlalom(G) {
    const W = G.W(), t = W.trails.filter((x) => x.n === 'Competition Slope').sort((a, b) => b.p.length - a.p.length)[0]; if (!t) return;
    let p = t.p.slice(); if (G.heightAt(p[0][0], p[0][1]) < G.heightAt(p[p.length - 1][0], p[p.length - 1][1])) p.reverse();
    const at = (s) => { let acc = 0; for (let i = 1; i < p.length; i++) { const L = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (acc + L >= s || i === p.length - 1) { const u = Math.min(1, (s - acc) / L), dx = (p[i][0] - p[i - 1][0]) / L, dz = (p[i][1] - p[i - 1][1]) / L; return { x: p[i - 1][0] + dx * L * u, z: p[i - 1][1] + dz * L * u, dx, dz }; } acc += L; } };
    let len = 0; for (let i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    const gates = []; let k = 0;
    // an even rhythm, as a course setter would set it: gates about 15 m apart down the fall line, 3.5 m either side, so
    // a low, fast skier can link clean carved turns through them
    for (let s = 40; s < len - 25; s += 15, k++) { const a = at(s), off = (k % 2 ? 1 : -1) * 3.5; gates.push({ x: a.x - a.dz * off, z: a.z + a.dx * off, dx: a.dx, dz: a.dz, half: 2.8, vis: 1.6 }); }
    const e = at(len - 8); gates.push({ x: e.x, z: e.z, dx: e.dx, dz: e.dz, finish: true });
    const st = at(22), ref = BOT.Slalom || len / 10.5;
    const r = races.Slalom = { n: 'Slalom', p, gates, len, start: st, gold: Math.round(ref), silver: Math.round(ref * 1.2), bronze: Math.round(ref * 1.5), perm: [] };
    // the gates, always up
    r.gates.forEach((gt, i) => r.perm.push(gateMesh(G, gt, i)));
    // the start arch: two posts and a banner across the top
    const arch = new THREE.Group(), y = G.heightAt(st.x, st.z), post = new THREE.MeshLambertMaterial({ color: '#1f2933' });
    for (const sd of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.4, 0.25), post); m.position.set(st.x - st.dz * 3.5 * sd, G.heightAt(st.x - st.dz * 3.5 * sd, st.z + st.dx * 3.5 * sd) + 1.7, st.z + st.dx * 3.5 * sd); arch.add(m); }
    const c = document.createElement('canvas'); c.width = 512; c.height = 96; const x = c.getContext('2d');
    x.fillStyle = '#c8102e'; x.fillRect(0, 0, 512, 96); x.fillStyle = '#fff'; x.font = 'bold 60px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('SLALOM  START', 256, 50);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const ban = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.2), new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
    ban.position.set(st.x, y + 3.0, st.z); ban.rotation.y = Math.atan2(st.dx, st.dz) + Math.PI; arch.add(ban);
    G.scene.add(arch);
  }
  function gateMesh(G, gt, i) {
    const grp = new THREE.Group(), col = gt.finish ? '#2b9a3e' : i % 2 ? '#2463c5' : '#d64545';
    const pm = new THREE.MeshLambertMaterial({ color: col }), fm = new THREE.MeshLambertMaterial({ color: col, side: THREE.DoubleSide });
    const half = gt.finish ? 9 : gt.vis || 6.5;
    for (const sd of [-1, 1]) {
      const x = gt.x - gt.dz * half * sd, z = gt.z + gt.dx * half * sd;
      const pole = new THREE.Mesh(poleGeo, pm); pole.position.set(x, G.heightAt(x, z), z); grp.add(pole);
      const fl = new THREE.Mesh(flagGeo, fm); fl.position.copy(pole.position); fl.rotation.y = Math.atan2(gt.dx, gt.dz) + (sd > 0 ? Math.PI : 0) + Math.PI / 2; grp.add(fl);
    }
    const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, depthWrite: false }));
    beam.position.set(gt.x, G.heightAt(gt.x, gt.z), gt.z); beam.visible = false; grp.add(beam); grp.userData.beam = beam;
    G.scene.add(grp); return grp;
  }
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.9, 6); poleGeo.translate(0, 0.95, 0);
  const flagGeo = new THREE.PlaneGeometry(0.9, 0.55); flagGeo.translate(0.45, 1.55, 0);
  const beamGeo = new THREE.CylinderGeometry(1.2, 1.2, 40, 12, 1, true); beamGeo.translate(0, 20, 0);
  function startRace(n, rolling) {
    const G = window.cranmore3d, r = races[n]; if (!r) return;
    endRace(); $('trick').hidden = true; toastT = 0;
    const g0 = r.gates[0], s = r.start ? [r.start.x - r.start.dx * 6, r.start.z - r.start.dz * 6] : [g0.x - g0.dx * 30, g0.z - g0.dz * 30];   // above the start arch, or 30 m above the first gate
    if (!rolling) G.placeAt(s[0], s[1], Math.atan2(g0.dx, g0.dz));
    if (r.perm) { gateMeshes = r.perm; gateMeshes.forEach((m) => (m.visible = true)); }
    else r.gates.forEach((gt, i) => gateMeshes.push(gateMesh(G, gt, i)));
    race = { n, r, next: 0, t: 0, count: rolling ? 0 : 3, missed: 0, hold: { x: s[0], z: s[1] } };
    if (rolling) G.flash('Slalom: go!');
    raceEl.hidden = false; refreshTrack();
  }
  function endRace() {
    const G = window.cranmore3d;
    gateMeshes.forEach((m) => { if (race && race.r.perm) { m.visible = true; m.userData.beam.visible = false; } else G.scene.remove(m); }); gateMeshes = [];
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
      const gt = r.gates[j], half = gt.finish ? 10 : gt.half || 7.5;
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
          else if (inp.aNew && M[sel].go) { openPanel(false); M[sel].go(); }
          if (inp.flip) openPanel(false);
        }
      }
      if (api.paused) return;
      const P = G.P;
      if (race) updateRace(dt, G);
      else if (races.Slalom && !P.crash && !P.air) {   // through the start arch, heading down: the clock starts
        const st = races.Slalom.start, rx = P.pos.x - st.x, rz = P.pos.z - st.z, along = rx * st.dx + rz * st.dz;
        if (along > 0 && along < 2.5 && Math.abs(-rx * st.dz + rz * st.dx) < 3.5 && P.vel.x * st.dx + P.vel.z * st.dz > 1) startRace('Slalom', true);
      }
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
    open: () => openPanel(true),
  };
  window.cranmoreMissions = api;
})();
