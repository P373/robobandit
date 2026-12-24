// The game: loads the world, then puts you in it. You're looking around (an orbiting camera), on foot, or at the helm
// of a boat or the four-wheeler; places in the plan are found by getting to them.
'use strict';

(async () => {
  const $ = id => document.getElementById(id), m = Plan.m, at = (px, py) => m([px, py]);
  const status = (t, p) => { $('loadText').textContent = t; $('loadBar').style.width = Math.round(p * 100) + '%'; return new Promise(r => setTimeout(r, 16)); };
  const store = { get(k) { try { return localStorage.getItem('pk.' + k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem('pk.' + k, v); } catch (e) { /* private mode */ } } };
  const eye = (px, py, y, lx, ly, ly2) => ({ eye: [at(px, py)[0], y, at(px, py)[1]], look: [at(lx, ly)[0], ly2, at(lx, ly)[1]] });
  // the renderings' own viewpoints, matched by eye
  const VIEWS = {
    plan: { name: 'Straight down', note: 'The whole plan', ...eye(672, 426, 352, 672, 425.8, 0), yaw: 0 },
    aerial: { name: 'From the southeast', note: 'The Y, the breakwaters, the bay', ...eye(1177, 1024, 82, 715, 528, 0) },
    dock: { name: 'Over the dock', note: 'Dock, rock slope and woods', ...eye(1235, 150, 74, 850, 385, -6) },
    revetment: { name: 'From the rock slope', note: 'Boardwalk and lookout', ...eye(1030, 262, 7.5, 872, 246, 5.6) },
    swim: { name: 'From the shallows', note: 'Water slide and swimming beach', ...eye(868, 668, 6.5, 965, 560, 6.8) },
    slide: { name: 'Over the Y', note: 'Slide, beach and lagoon', ...eye(782, 800, 42, 905, 520, 0) },
  };
  const PLACES = [
    ['dock', 'The dock', 'A fishbone dock with slips on both sides, reaching out past the shallows.', PLAN('dockEnd'), 16], ['lookout', 'The lookout', 'Two decks in the treetops. The stair is on the south side: go up for the view.', PLAN('lookout'), 8],
    ['slide', 'The water slide', 'Two lanes, dropping toward the shallows. Walk to the stair behind the tower to ride it.', PLAN('slideEnd'), 11], ['pavilion', 'The beach pavilion', 'Long shade beside the swimming beach.', PLAN('pavilion'), 8],
    ['helipad', 'The helipad', 'On the quiet west side, clear of the trees.', PLAN('helipad'), 10], ['y', 'The Y', 'A three-armed rock breakwater with a flat walk along its spine.', PLAN('y'), 20],
    ['seagrass', 'The seagrass', 'Dark beds sheltered behind the outer breakwaters.', at(420, 560), 34], ['chain', 'The outer breakwaters', 'A chain of rock segments with gaps for the tide, and for you.', at(490, 372), 24],
    ['north', 'The north beach', 'A shade roof and open sand between the groins.', PLAN('shade'), 10], ['woods', 'The woods', 'The boardwalk runs through the middle, off the sand.', at(900, 430), 13],
  ];
  function PLAN(k) { return Plan.PLACES[k]; }

  try {
    World.resize(); Input.attach($('view'));
    await status('Reading the chart', 0.08); await Plan.load(); World.buildGround();
    await status('Launching the boats', 0.22); await Boats.load();
    await status('Building the dock', 0.45); Build.build();
    await status('Planting the island', 0.55); Nature.build();
    await status('Calling the crew', 0.7); await Promise.all([Player.load().catch(e => console.warn('No walker model', e)), ATV.load()]);
    await status('Opening the beach', 0.85); await Crowd.build(); Boats.build();
  } catch (e) { console.error(e); status('Could not load the island: ' + e.message, 1); return; }
  World.setTime(store.get('time') || 'afternoon');

  let mode = 'look', started = false, riding = null, sliding = null, prompt = null, clock = 0; const found = new Set((store.get('found') || '').split(',').filter(k => PLACES.some(p => p[0] === k)));
  const helm = { pos: new THREE.Vector3(), heading: 0, speed: 0, dist: 11, lift: 1.6 }, coarse = matchMedia('(pointer: coarse)').matches; let usingTouch = coarse;

  // ---- getting on, off and about
  function board(b, face) {
    if (riding) leave(true); const S = b.spec; Boats.take(b); if (face != null) b.h = face; mode = 'boat'; riding = b;
    const seat = Boats.kinds[b.kind].seat, how = b.kind === 'jetski' ? 'astride' : b.kind === 'kayak' ? 'kayak' : S.stand ? 'stand' : 'boat'; Player.sit(b.root, seat, how);
    Object.assign(helm, { heading: b.h, speed: 0, dist: S.cam * (innerWidth < innerHeight ? 1.25 : 1), lift: b.len > 8 ? 2.4 : 1.5 }); helm.pos.set(b.x, b.y, b.z); Cam.chase(helm, 'drive'); hud();
  }
  function mount() { if (riding) leave(true); const a = ATV.a; mode = 'atv'; riding = a; a.driving = true; Player.sit(a.root, { x: a.seat[0], y: a.seat[1], z: a.seat[2] }, 'astride', a.hands); Object.assign(helm, { heading: a.h, speed: 0, dist: 6.5, lift: 1.3 }); helm.pos.set(a.x, a.y, a.z); Cam.chase(helm, 'drive'); hud(); }
  function leave(silent) {
    const r = riding; riding = null; Sound.engine(false, 0, 0); Sound.rush(0); if (!r) return;
    if (r === ATV.a) { r.driving = false; const [fx, fz] = Boats.fwd(r.h); if (!silent) walk(r.x + fz * 1.2, r.z - fx * 1.2, r.h, r.y + 0.6); return; }
    Boats.leave(); if (silent) return;
    // off onto a dock or dry sand if there's any beside her, else into the water
    let best = null; for (let k = 0; k < 24; k++) { const a = k / 24 * 6.283, d = r.wid / 2 + 0.8 + (k % 2), x = r.x + Math.cos(a) * (d + r.len * 0.25), z = r.z + Math.sin(a) * (d + r.len * 0.25), f = Build.floorAt(x, z, 2), b = Boats.near(x, z, 0.3); if (b) continue; const s = f - Math.hypot(x - r.x, z - r.z) * 0.05; if (!best || s > best.s) best = { x, z, s }; }
    best = best || { x: r.x, z: r.z + r.wid }; walk(best.x, best.z, r.h, 2); if (Build.floorAt(best.x, best.z, 2) < -0.6) { Sound.splash(0.7); Boats.splash(best.x, 0.1, best.z, 30, 1.2); }
  }
  function walk(x, z, h, y) { mode = 'walk'; Player.start(x, z, h, y); hud(); }
  function look(v) { if (riding) leave(true); if (sliding) return; Player.off(); mode = 'look'; if (v) Cam.flyTo(v); else Cam.orbit(false); hud(); }
  function begin() { if (started) return; started = true; document.body.classList.remove('starting'); $('start').hidden = true; $('found').hidden = false; $('map').hidden = false; count(); }
  function use() {   // F, Y, or the prompt
    if (sliding) return; if (riding) return leave(); if (prompt) prompt.go();
  }

  // ---- what you could do here
  function offers() {
    if (mode !== 'walk' || Player.state !== 'walk') return null; const p = Player.pos, S = Build.slide;
    if (Math.hypot(p.x - S.foot[0], p.z - S.foot[1]) < 3.4 || (p.y > 8 && Math.hypot(p.x - S.a[0], p.z - S.a[1]) < 4)) return { text: 'Ride the slide', key: 'E', go() { sliding = Player.slide(() => { sliding = null; hud(); }); hud(); } };
    if (ATV.near(p.x, p.z, 2.8)) return { text: 'Drive the four-wheeler', key: 'F', go: mount };
    const b = Boats.near(p.x, p.z, p.y < -0.4 ? 5 : 2.6); if (b) return { text: (b.kind === 'paddleboard' || b.kind === 'kayak' ? 'Paddle the ' : b.kind === 'sailboat' ? 'Sail the ' : 'Drive the ') + b.spec.name.toLowerCase(), key: 'F', go: () => board(b) };
    return null;
  }
  const key = k => (Input.pad.connected ? (/playstation|dualsense|dualshock|054c/i.test(Input.pad.name) ? { F: '△', E: '✕' } : { F: 'Y', E: 'A' })[k] : k);
  let shown = '';
  function showPrompt() { prompt = started ? offers() : null; const text = prompt ? (usingTouch && !Input.pad.connected ? '' : `<kbd>${key(prompt.key)}</kbd>`) + prompt.text : ''; if (text === shown) return; shown = text; $('prompt').hidden = !text; $('prompt').innerHTML = text; }

  let cardT = 0; const card = (title, text, secs = 5) => { const c = $('card'); c.className = text ? '' : 'plain'; c.replaceChildren(); if (text) { const b = document.createElement('b'); b.textContent = title; c.append(b, text); } else c.textContent = title; c.hidden = false; cardT = secs; };
  const count = () => { $('found').textContent = `${found.size} of ${PLACES.length} places found`; };
  function discover() {
    if (mode === 'look') return; const p = riding ? helm.pos : Player.pos;
    for (const [k, name, text, [x, z], r] of PLACES) if (!found.has(k) && Math.hypot(p.x - x, p.z - z) < r) { found.add(k); store.set('found', [...found].join()); count(); Sound.chime(); card(name, found.size === PLACES.length ? text + ' That’s every place on the plan.' : text, 6); return; }
  }

  // ---- the panels
  let open = null; const menu = $('menu');
  const item = (t, note, go, on) => { const b = document.createElement('button'); b.textContent = t; if (note) { const s = document.createElement('small'); s.textContent = note; b.append(s); } if (on != null) b.setAttribute('aria-pressed', on); b.addEventListener('click', go); return b; };
  const head = t => { const h = document.createElement('h2'); h.textContent = t; return h; };
  const MENUS = {
    bViews: () => [head('The renderings’ viewpoints'), ...Object.values(VIEWS).map(v => item(v.name, v.note, () => { begin(); close(); look(v); }))],
    bBoats: () => [head('Put me at the helm of'), ...['bowrider', 'runabout', 'jetski', 'pontoon', 'cruiser', 'sailboat', 'kayak', 'paddleboard'].map(k => item(Boats.SPEC[k].name, null, () => { begin(); close(); fetchBoat(k); })), ...(ATV.a.ready ? [item('Four-wheeler', 'On the island', () => { begin(); close(); mount(); })] : []), item('On foot', 'The swimming beach', () => { begin(); close(); if (riding) leave(true); walk(...at(1024, 512), 3.6); })],
    bMore: () => { const rows = document.createElement('div'); rows.className = 'row'; for (const [k, n] of [['morning', 'Morning'], ['midday', 'Midday'], ['afternoon', 'Afternoon'], ['sunset', 'Sunset']]) rows.append(item(n, null, () => { World.setTime(k); store.set('time', k); render('bMore'); }, World.timeKey === k));
      const dl = document.createElement('dl'); for (const [a, b] of usingTouch ? [['Left thumb', 'Steer, or walk'], ['Right side', 'Drag to look']] : [['W A S D', 'Go, back, steer, walk'], ['Shift', 'Boost, run'], ['F', 'Get on or off'], ['E', 'Ride the slide'], ['Space', 'Jump, slow down'], ['H', 'Horn'], ['Z X R', 'Turn the camera'], ['Drag', 'Look around']]) { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = a; d.textContent = b; dl.append(t, d); }
      const note = document.createElement('p'); note.textContent = 'Built by eye from the concept renderings, so sizes and depths are approximate: not a survey, a chart or an engineered plan. Boats and people from EBITDA Hero; bodies and motion by Quaternius (CC0).' + (ATV.a.ready ? ' ' + (window.ATV_CREDIT || '') : '');
      return [head('Time of day'), rows, item(Sound.on ? 'Sound is on' : 'Sound is off', null, () => { Sound.start(); Sound.toggle(); render('bMore'); }, Sound.on), head('Controls'), dl, note]; },
  };
  function render(id) { menu.replaceChildren(...MENUS[id]()); }
  function close() { if (!open) return; $(open).setAttribute('aria-expanded', 'false'); open = null; menu.hidden = true; }
  for (const id of Object.keys(MENUS)) $(id).addEventListener('click', () => { const was = open; close(); if (was === id) return; open = id; $(id).setAttribute('aria-expanded', 'true'); render(id); menu.hidden = false; });
  $('view').addEventListener('pointerdown', close);
  // the nearest free boat of a kind, brought round to open water off the east side, bow to the island,
  function fetchBoat(k) { const b = Boats.fleet.find(f => f.kind === k && !f.live && !f.docked) || Boats.fleet.find(f => f.kind === k && f !== riding) || riding; if (!b) return; if (riding) leave(true); [b.x, b.z] = open_(); b.y = 0; board(b, 4.6); }
  function open_() { for (let i = 0; i < 40; i++) { const p = at(1400 + (i % 5) * 20, 300 - Math.floor(i / 5) * 20); if (!Boats.near(p[0], p[1], 6)) return p; } return at(1500, 200); }

  $('sBoat').addEventListener('click', () => { begin(); fetchBoat('bowrider'); }); $('sWalk').addEventListener('click', () => { begin(); walk(...at(1024, 512), 3.6); }); $('sFly').addEventListener('click', () => { begin(); look(VIEWS.aerial); });
  $('prompt').addEventListener('click', () => prompt && prompt.go());
  addEventListener('pointerdown', () => Sound.start(), { passive: true }); addEventListener('keydown', () => Sound.start());

  // ---- touch
  function hud() {
    showPrompt(); const T = usingTouch && !Input.pad.connected, drive = !!riding; Input.touch.on = T && started && mode !== 'look' && !sliding; document.body.classList.toggle('touching', T); $('touch').hidden = !Input.touch.on;
    for (const b of $('touch').querySelectorAll('button')) b.hidden = { go: !drive, brake: !drive, boost: !drive && mode !== 'walk', jump: drive, use: !drive }[b.dataset.t]; $('touch').querySelector('[data-t=boost]').textContent = drive ? 'Boost' : 'Run';
    $('dash').hidden = !drive; if (drive) $('ride').textContent = riding === ATV.a ? 'Four-wheeler' : riding.spec.name;
    if (!Input.touch.on) Object.assign(Input.touch, { x: 0, y: 0, go: false, brake: false, boost: false, jump: false });
  }
  for (const b of $('touch').querySelectorAll('button')) { const k = b.dataset.t, set = on => { b.classList.toggle('on', on); if (k !== 'use') Input.touch[k] = on; }; b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); set(true); if (k === 'use') use(); }); for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => set(false)); }
  Input.on('stick', s => { const el = $('stick'); el.hidden = !s; if (s) { el.style.left = s.x + 'px'; el.style.top = s.y + 'px'; el.firstElementChild.style.transform = `translate(${Input.touch.x * 33}px, ${Input.touch.y * 33}px)`; } });
  addEventListener('pointerdown', e => { const t = e.pointerType === 'touch'; if (t !== usingTouch) { usingTouch = t; hud(); } }, true);
  Input.on('key', (c, e) => { if (e.repeat || e.ctrlKey || e.metaKey) return; if (c === 'KeyF') use(); else if (c === 'KeyE') { if (!riding && prompt) prompt.go(); } else if (c === 'KeyR') Cam.recenter(); else if (c === 'KeyN') card(Sound.toggle() ? 'Sound on' : 'Sound off', '', 1.5); else if (c === 'Escape') close(); else if (c === 'Space' && e.target.tagName !== 'BUTTON') e.preventDefault(); });
  Input.on('button', i => { Sound.start(); if (!started) { if (i === 0) $('sBoat').click(); return; } if (i === 3) use(); else if (i === 0 && prompt && prompt.key === 'E') prompt.go(); else if (i === 11 || i === 4 || i === 5) Cam.recenter(); else if (i === 8) $('bViews').click(); else if (i === 9) $('bMore').click(); });
  Input.on('pad', () => { hud(); keys(); });
  const keys = () => { $('keys').textContent = Input.pad.connected ? 'Controller: triggers go and brake, left stick steers, the top button gets on and off.' : usingTouch ? 'Left thumb steers, right thumb goes. Pull up to any boat to take it.' : 'W A S D to drive or walk, F to get on or off, Shift to boost, drag to look. Pull up to any boat to take it.'; };

  // ---- the chart: drawn once from the ground, then turned under you
  const chart = (() => { const { BOX, N, M, H, COVER } = Plan, c = document.createElement('canvas'); c.width = N; c.height = M; const x = c.getContext('2d'), d = x.createImageData(N, M); for (let i = 0; i < N * M; i++) { const h = H[i], w = COVER[i * 2], g = COVER[i * 2 + 1], v = h > 0.05 ? (w > 0.5 ? [84, 108, 62] : [240, 228, 200]) : g > 0.4 && h > -1.6 ? [62, 88, 66] : h > -0.6 ? [190, 190, 150] : h > -1.6 ? [120, 152, 130] : [40, 80, 76]; d.data.set([...v, 255], i * 4); } x.putImageData(d, 0, 0); x.lineCap = 'round'; const line = (p, w, col) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); p.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a - BOX.x0, b - BOX.z0)); x.stroke(); }; for (const r of Plan.ROCKS) line(r.pts, r.half * 1.7, '#777468'); for (const p of [Plan.DOCK.main, ...Plan.DOCK.fingers]) line(p, 2.2, '#8a5f34'); for (const p of Plan.WALKS) line(p, 1.6, '#b58a55'); return c; })();
  function drawMap() {
    const g = $('map').getContext('2d'), p = riding ? helm.pos : mode === 'look' ? Cam.o.target : Player.pos, h = riding ? helm.heading : mode === 'look' ? Cam.o.yaw : Cam.o.yaw, k = 1.15; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#28504c'; g.fillRect(0, 0, 300, 300); g.translate(150, 150); g.rotate(-h); g.scale(k, k); g.translate(-p.x, -p.z); g.imageSmoothingEnabled = true; g.drawImage(chart, Plan.BOX.x0, Plan.BOX.z0);
    g.fillStyle = '#f6f4ec'; for (const b of Boats.fleet) if (b !== riding && Math.hypot(b.x - p.x, b.z - p.z) < 135) { g.beginPath(); g.arc(b.x, b.z, 1.9, 0, 7); g.fill(); } for (const [n, , , [x, z]] of PLACES) if (!found.has(n)) { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), q = Math.min(1, 116 / d); g.fillStyle = '#f2b81c'; g.beginPath(); g.arc(p.x + dx * q, p.z + dz * q, 4.6, 0, 7); g.fill(); g.strokeStyle = '#231a02'; g.lineWidth = 1; g.stroke(); }
    if (ATV.a.ready && riding !== ATV.a) { g.fillStyle = '#d8402c'; g.fillRect(ATV.a.x - 3, ATV.a.z - 3, 6, 6); }
    g.setTransform(1, 0, 0, 1, 150, 150); g.fillStyle = '#d8402c'; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.fill(); g.stroke();
  }

  // ---- every frame
  let last = performance.now(), n = 0, grounded = 0, auto = 1, slow = 0;
  const idleInput = { throttle: 0, brake: 0, steer: 0, moveX: 0, moveZ: 0 };
  function step(dt, inp) {
    World.time.value += dt; clock += dt; if (!started) { inp.moveX = inp.moveZ = inp.zoom = 0; }
    if (mode === 'look') inp.zoom = inp.zoom || 0; else inp.zoom = 0;
    Boats.update(dt, riding && riding !== ATV.a ? inp : idleInput); ATV.update(dt, riding === ATV.a ? inp : idleInput); if (sliding) sliding(dt); else Player.update(dt, inp); Crowd.update(dt); Build.update();
    if (riding) { const b = riding; helm.pos.set(b.x, b.y, b.z); helm.heading = b.h; helm.speed = b === ATV.a ? b.v : b.speed; const top = b === ATV.a ? 15 : b.spec.max, s = Math.abs(helm.speed); Sound.engine(b === ATV.a || !b.spec.quiet, Math.min(1.3, s / top), inp.throttle, b === ATV.a ? 62 : b.kind === 'jetski' ? 70 : b.kind === 'cruiser' ? 36 : 48); Sound.rush(b === ATV.a ? 0 : Math.min(1, s / 20)); if (b.grounded && inp.throttle > 0.3 && (grounded += dt) > 0.7 && cardT <= 0) { card('Too shallow here. Back off, or get out and wade.', '', 2.5); grounded = 0; } }
    Sound.horn(riding && inp.horn); Cam.update(dt, inp);
    if (cardT > 0 && (cardT -= dt) <= 0) $('card').hidden = true;
  }
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); const raw = (now - last) / 1000; last = now; const inp = Input.frame(); step(dt, inp); n++;
    if (n % 6 === 0 && started) { showPrompt(); discover(); if (riding) $('speed').firstElementChild.textContent = Math.round(Math.abs(helm.speed) * 2.237); drawMap(); }
    // a slow machine gets fewer pixels rather than a stutter
    slow += ((raw > 0.034 ? 1 : raw < 0.02 ? -0.5 : 0) - slow * 0.01); if (slow > 45 && auto > 0.55) { auto *= 0.8; slow = 0; World.renderer.setPixelRatio(Math.min(devicePixelRatio, World.lowPower ? 1.5 : 2) * auto); World.resize(); }
    World.aimSun(mode === 'look' ? Cam.o.target : riding ? helm.pos : Player.pos, mode === 'look' ? Cam.o.dist : 0.8 * Cam.o.dist + 40); World.render(); requestAnimationFrame(frame);
  }
  window.PK = { board, mount, walk, look, leave, step, fetchBoat, begin, VIEWS, found, use, get mode() { return mode; }, get riding() { return riding; }, get prompt() { return prompt; }, get sliding() { return !!sliding; } };
  keys(); hud(); document.body.classList.add('starting'); $('start').hidden = false; Cam.jump({ eye: [175, 38, 95], look: [8, 0, -8] }); Cam.orbit(!matchMedia('(prefers-reduced-motion: reduce)').matches);
  await status('Ready', 1); requestAnimationFrame(t => { last = t; frame(t); $('loading').classList.add('done'); document.body.dataset.ready = '1'; });
})();
