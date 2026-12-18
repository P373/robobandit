// The page: loads a property, builds the world, and wires up the panel (views, layers, sun, walking).
// Which property: ?p=<id> in a website's address, or #<id> (the artifact viewer passes only a #name), else the first.
'use strict';

(async () => {
  const $ = id => document.getElementById(id);
  const PROPERTIES = ['345-cairn-ridge'];
  const fromUrl = (new URLSearchParams(location.search).get('p') || location.hash.slice(1)).replace(/[^a-z0-9-]/gi, '');
  const id = PROPERTIES.includes(fromUrl) ? fromUrl : PROPERTIES[0], base = `properties/${id}/`;
  const status = (t, p) => { $('loadText').textContent = t; if (p != null) $('loadBar').style.width = Math.round(p * 100) + '%'; };
  const store = { get(k) { try { return localStorage.getItem('rev.' + k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem('rev.' + k, v); } catch (e) { /* private mode */ } } };

  World.resize();
  Input.attach($('view'));
  let P, S, R, B, T;   // property, site, streets, buildings, trees (the last three optional)
  try {
    status('Property', 0.03);
    const json = f => fetch(base + f).then(r => (r.ok ? r.json() : null)).catch(() => null);
    [P, S, R, B, T] = await Promise.all([json('property.json'), json('data/site.json'), json('data/roads.json'), json('data/buildings.json'), json('data/trees.json')]);
    if (!P || !S) throw new Error('property files missing');
    await World.load(base, P, status);
  } catch (e) {
    status('Could not load the property: ' + e.message); console.error(e); return;
  }
  document.title = `${P.short}: 3D lot viewer`;
  $('addr').textContent = P.address;
  status('The house', 0.9);
  // the plan option (design.options: each a set of changes to the design), chosen in the panel and remembered; changing
  // it reloads the page, since the house, drive and grading are all built from it
  const OPTS = P.design.options || {}, optKeys = Object.keys(OPTS);
  let opt = store.get('option'); if (!OPTS[opt]) opt = optKeys[0];
  const merge = (a, b) => { for (const [k, v] of Object.entries(b || {})) a[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' ? merge({ ...a[k] }, v) : v; return a; };
  if (opt) P.design = merge({ ...P.design }, OPTS[opt].changes);
  if (optKeys.length > 1) {
    $('option').innerHTML = optKeys.map(k => `<option value="${k}">${OPTS[k].label}</option>`).join(''); $('option').value = opt;
    $('option').addEventListener('change', () => { store.set('option', $('option').value); status('Rebuilding the plan', 0.9); $('loading').classList.remove('done'); setTimeout(() => location.reload(), 50); });
    $('optNote').textContent = OPTS[opt].note || '';
  } else $('optRow').hidden = true;
  // the house moved from where the site data puts it (design.moveFt: [east, north]) and turned clockwise from due south
  // by turnDeg; then the ground under it measured again
  if (P.design.turnDeg != null) S.house.rot = -P.design.turnDeg * Math.PI / 180;
  if (P.design.moveFt) {
    S.house.x += P.design.moveFt[0] * FT; S.house.z -= P.design.moveFt[1] * FT;
    const D0 = P.design, hl = D0.main.lengthFt * FT / 2, hd = D0.main.depthFt * FT / 2, r = S.house.rot || 0, g = [];
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 4; j++) { const a = -hl + 2 * hl * i / 8, b = -hd + 2 * hd * j / 4; g.push(World.existingAt(S.house.x + a * Math.cos(r) + b * Math.sin(r), S.house.z - a * Math.sin(r) + b * Math.cos(r))); }
    S.house.groundMin = Math.min(...g); S.house.groundMax = Math.max(...g);
  }
  Site.build(P, S, R ? R.roads : []);
  Trees.setHome(S.house.x, S.house.z);
  Nav.setup(P);
  status('The neighborhood', 0.93);
  Hood.build(R, B, T);
  // the yard the plan clears: the trees there go, and the ground is drawn as lawn (a mask at 1 m round the house)
  const yard = (() => {
    const c = document.createElement('canvas'), n = 260, x0 = S.house.x - n / 2, z0 = S.house.z - n / 2; c.width = c.height = n;
    const g = c.getContext('2d'), d = g.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = Site.clears(x0 + i + 0.5, z0 + j + 0.5) ? 255 : 0, o = (j * n + i) * 4; d.data[o] = d.data[o + 1] = d.data[o + 2] = v; d.data[o + 3] = 255; }
    g.putImageData(d, 0, 0); g.filter = 'blur(1.5px)'; g.drawImage(c, 0, 0);   // (a soft edge to the woods)
    return { c, box: [x0, z0, x0 + n, z0 + n] };
  })();
  const today = Astro.easternToday();   // (up here: the clearing's sun-hours timer can fire while the cars load)
  const clearTrees = () => {
    const on = Site.house.visible && Site.graded;
    Hood.setClearing(on ? (x, z) => Site.clears(x, z) : null); if (typeof sunHoursSoon === 'function') sunHoursSoon();
    World.setLawn(on ? yard.c : null, yard.box);
  };
  clearTrees();
  const D = P.design, ffe = D.ffeFt * FT, U = Site.house.userData;

  // ---- facts
  const acres = S.areaM2 / 4046.86;
  const facts = [
    ['Lot', `${acres.toFixed(2)} ac`, `${P.parcel.acresAssessed} ac assessed`],
    ['Ground', `${Math.round(S.low[2] / FT)}–${Math.round(S.high[2] / FT)} ft`, `${Math.round((S.high[2] - S.low[2]) / FT)} ft of fall`],
    ['First floor', `${D.ffeFt} ft`, `ground under it ${(S.house.groundMin / FT).toFixed(0)}–${(S.house.groundMax / FT).toFixed(0)} ft`],
    ['Zone', P.parcel.zone, `setbacks ${P.setbacks.frontFt} ft front, ${P.setbacks.sideRearFt} ft side`],
  ];
  $('facts').innerHTML = facts.map(([k, v, s]) => `<div><b>${v}</b><span>${k}</span><small>${s}</small></div>`).join('');
  $('flags').innerHTML = P.flags.map(f => `<p><b>${f.title}.</b> ${f.text}</p>`).join('');
  $('nFlags').textContent = `(${P.flags.length})`;
  // panel sections fold away, and stay as the visitor left them
  for (const d of document.querySelectorAll('#panel details[data-k]')) {
    const v = store.get('open.' + d.dataset.k); if (v) d.open = v === '1';
    d.addEventListener('toggle', () => store.set('open.' + d.dataset.k, d.open ? '1' : '0'));
  }
  $('design').textContent = `${D.name}: ${D.main.lengthFt}×${D.main.depthFt} ft Cape, 1½ stories, ${D.main.pitch}/12 roof; south shed dormer with solar; ${D.sunroom.widthFt}×${D.sunroom.depthFt} ft sunroom; ${D.garage.widthFt}×${D.garage.depthFt} ft three-car garage${D.garage.side === 'west' ? `, ${D.garage.breezewayFt} ft west of the house past a breezeway` : ''}; ${D.porch.side === 'north' ? 'entry porch in the middle of the north wall, facing a loop round a planted island; ' : ''}driveway about ${D.driveway.lengthFt} ft. ${D.note}`;

  // ---- the walking surface: floors where they're above the ground
  const toHouse = (x, z) => { const dx = x - S.house.x, dz = z - S.house.z, r = S.house.rot || 0; return [dx * Math.cos(r) - dz * Math.sin(r), dx * Math.sin(r) + dz * Math.cos(r)]; };
  const inR = ([x0, z0, x1, z1], a, b) => a >= x0 && a <= x1 && b >= z0 && b <= z1;
  // floors to walk on: the porch, and the garage's slab
  const floorHere = (x, z) => {
    if (!Site.house.visible) return null;
    const [a, b] = toHouse(x, z);
    return inR(U.porch, a, b) || (U.breezeway && inR(U.breezeway, a, b)) ? ffe : inR(U.garageInside, a, b) ? ffe + U.garageFloor : null;
  };
  Player.floorAt = floorHere;

  // ---- the cars: the Tesla near the street end of the driveway, the Subaru on the pad by the garage, both nose in
  await Cars.load(); Cars.build(); Cars.floorAt = floorHere;
  const dpts = Site.path.pts, along = (s2) => { let acc = 0; for (let i = 0; i < dpts.length - 1; i++) { const d = Math.hypot(dpts[i + 1][0] - dpts[i][0], dpts[i + 1][1] - dpts[i][1]); if (acc + d >= s2) { const t = (s2 - acc) / d; return [dpts[i][0] + (dpts[i + 1][0] - dpts[i][0]) * t, dpts[i][1] + (dpts[i + 1][1] - dpts[i][1]) * t, Math.atan2(dpts[i + 1][0] - dpts[i][0], -(dpts[i + 1][1] - dpts[i][1]))]; } acc += d; } return [...dpts[dpts.length - 1], 0]; };
  const tesla = (() => { const [x, z, h] = along((D.driveway.flareFt || 12) * FT + 6.5); return Cars.make('modelY', x, z, h); })();
  const ascent = (() => {
    const [x, z] = Site.toWorld(...U.bayFront(1, 3.4)), [x2, z2] = Site.toWorld(...U.bayFront(1, 0));
    return Cars.make('ascent', x, z, Math.atan2(x2 - x, -(z2 - z)));
  })();

  // ---- views
  const hW = (a, b) => Site.toWorld(a, b), hy = ffe;
  const L = D.main.lengthFt * FT, W = D.main.depthFt * FT;
  const porch = hW(...U.porchFront), path = Site.path.pts;
  const arrive = path[Math.floor(path.length * 0.45)], mid = hW(0, 0), south = hW(0, W / 2 + 32), win = hW(-L / 4, W / 2 - 0.2);
  const lotC = [(S.lot[0][0] + S.lot[1][0] + S.lot[4][0]) / 3, (S.lot[0][1] + S.lot[1][1] + S.lot[4][1]) / 3];
  const at = (x, z, up = 0) => [x, World.heightAt(x, z) + up, z];
  const VIEWS = {
    mile: { name: 'The mile around', v: { target: at(lotC[0], lotC[1]), yaw: 0.35, pitch: 0.5, dist: 3600 } },
    lot: { name: 'The lot', v: { target: at(lotC[0] - 8, lotC[1] + 8), yaw: -0.6, pitch: 0.72, dist: 230 } },
    arrive: { name: 'Arriving up the drive', v: { eye: at(arrive[0], arrive[1], 1.7), look: [porch[0], hy + 2.2, porch[1]] } },
    south: { name: 'From the south lawn', v: { eye: at(south[0], south[1], 1.7), look: [mid[0], hy + 4.5, mid[1]] } },
    window: { name: 'View from upstairs', v: { eye: [win[0], hy + 4.6, win[1] + 0.4], look: [win[0] + 5, hy - 6, win[1] + 70] } },
    kettle: { name: 'Down to the kettle hole', v: { eye: at(S.low[0] + (S.house.x - S.low[0]) * 0.62, S.low[1] + (S.house.z - S.low[1]) * 0.62, 1.7), look: at(S.low[0] + 5, S.low[1] - 25, 0) } },
    top: { name: 'Plan from above', v: { target: at(lotC[0], lotC[1]), yaw: 0, pitch: 1.45, dist: 300 } },
  };
  const order = Object.keys(VIEWS); let viewIdx = 0;
  $('views').innerHTML = order.map(k => `<button data-view="${k}">${VIEWS[k].name}</button>`).join('');
  const go = k => { viewIdx = order.indexOf(k); if (Player.active) stopWalk(); if (Cars.driving) leaveCar(false); Cam.flyTo(VIEWS[k].v, k === 'mile' || k === 'lot' ? 2.6 : 2.2); markView(k); };
  const markView = k => document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === k));
  $('views').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) go(b.dataset.view); });

  // ---- layers
  const layers = {
    house: on => { Site.house.visible = on; Site.drive.visible = on; Site.setGraded(on && $('l-graded').checked); clearTrees(); },
    graded: on => { Site.setGraded(on && $('l-house').checked); clearTrees(); },
    trees: on => { Hood.trees.visible = on; sunHoursSoon(); },
    hood: on => { Hood.houses.visible = on; Hood.roads.visible = on; },
    cars: on => { Cars.group.visible = on; if (!on && Cars.driving) leaveCar(); },
    lines: on => { Site.lines.visible = on; },
    contours: on => { World.contours = on; },
    wetland: on => { World.wetland = on; },
    labels: on => { $('labels').hidden = !on; },
  };
  for (const [k, fn] of Object.entries(layers)) {
    const el = $('l-' + k), saved = store.get('layer.' + k);
    if (saved != null) el.checked = saved === '1';
    el.addEventListener('change', () => { fn(el.checked); store.set('layer.' + k, el.checked ? '1' : '0'); });
    fn(el.checked);
  }

  // ---- sun: date and time (Eastern), with presets for the solstices and equinox
  $('sDate').value = store.get('date') || today.date;
  $('sTime').value = store.get('time') || 600;
  const presets = { 'Dec 21': '-12-21', 'Mar 20': '-03-20', 'Jun 21': '-06-21', 'Today': null };
  $('sPresets').innerHTML = Object.keys(presets).map(k => `<button data-d="${k}">${k}</button>`).join('');
  $('sPresets').addEventListener('click', e => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    const v = presets[b.dataset.d]; $('sDate').value = v ? today.date.slice(0, 4) + v : today.date; sunUpdate();
  });
  function sunUpdate() {
    const [y, m, d] = ($('sDate').value || today.date).split('-').map(Number), mins = +$('sTime').value;
    const s = Astro.sun(P.center.lat, P.center.lon, Astro.utcOf(y, m - 1, d, mins));
    const mo = Astro.moon(P.center.lat, P.center.lon, Astro.utcOf(y, m - 1, d, mins));
    World.setSun(s.alt, s.az, mo); Hood.setSeason(m, d); World.setLawn(Site.house.visible && Site.graded ? yard.c : null, yard.box, m >= 5 && m <= 10 ? '#6f8a45' : m === 4 || m === 11 ? '#86874f' : '#8b8566');
    const rs = Astro.riseSet(P.center.lat, P.center.lon, y, m - 1, d);
    $('sClock').textContent = Astro.clock(mins);
    $('sInfo').textContent = s.alt > 0 ? `Sun ${s.alt.toFixed(0)}° up, in the ${compass(s.az)}` : 'Sun below the horizon';
    $('sMoon').textContent = `${Astro.phaseName(mo.phase)}, ${Math.round(mo.lit * 100)}% lit · ` + (mo.alt > 0 ? `${mo.alt.toFixed(0)}° up in the ${compass(mo.az)}` : 'below the horizon');
    day = rs;
    $('sRise').textContent = rs.rise != null ? `Sunrise ${Astro.clock(rs.rise)} · sunset ${Astro.clock(rs.set)}` : '';
    store.set('date', $('sDate').value); store.set('time', mins);
    if ($('sDate').value !== hoursFor) sunHoursSoon();
  }
  // hours of direct sun on this date at the sunroom's glass and on the solar panels, past the hills and the trees that
  // stay (everything off the lot: the neighbors' and conservation land's trees can't be cut), every 10 minutes
  var hoursFor = null, hoursTimer = 0;   // (var: the clearing can ask for this before this line has run)
  function sunHoursSoon() { clearTimeout(hoursTimer); hoursTimer = setTimeout(sunHours, 250); }
  function sunHours() {
    hoursFor = $('sDate').value;
    if (!Site.house.visible || !U.sunSpots) { $('sHours').textContent = ''; return; }
    const [y, m, d] = (hoursFor || today.date).split('-').map(Number), rs = Astro.riseSet(P.center.lat, P.center.lon, y, m - 1, d);
    if (rs.rise == null) return;
    const out = {}, dir = new THREE.Vector3();
    for (const [k, [a, b, up]] of Object.entries(U.sunSpots)) {
      const [x, z] = Site.toWorld(a, b); let h = 0, open = 0;
      for (let t = rs.rise; t <= rs.set; t += 10) {
        const s2 = Astro.sun(P.center.lat, P.center.lon, Astro.utcOf(y, m - 1, d, t)); if (s2.alt <= 0) continue;
        const al = s2.alt * Math.PI / 180, az = s2.az * Math.PI / 180;
        dir.set(Math.cos(al) * Math.sin(az), Math.sin(al), -Math.cos(al) * Math.cos(az));
        open += 10 / 60; h += Hood.trees.visible ? Trees.sunlight(x, ffe + up, z, dir) * 10 / 60 : 10 / 60;
      }
      out[k] = [h, open];
    }
    $('sHours').textContent = `Direct sun this day: sunroom ${out.sunroom[0].toFixed(1)} h, solar roof ${out.solar[0].toFixed(1)} h of ${out.solar[1].toFixed(1)} h of daylight, past the hills and the trees left standing (on the lot outside the clearing, and all of the neighbors' and conservation land's).`;
  }
  const compass = az => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(az / 45) % 8];
  $('sDate').addEventListener('change', sunUpdate); $('sTime').addEventListener('input', sunUpdate);
  // playing runs each day from just before sunrise to just after sunset in about a minute, then the next day, so the
  // seasons go by too
  let playing = false, day = {};
  const DAY_SECS = 60;
  $('sPlay').addEventListener('click', () => { playing = !playing; $('sPlay').textContent = playing ? 'Pause' : 'Play days'; });
  function playSun(dt) {
    const from = Math.max(0, (day.rise ?? 360) - 30), to = Math.min(1440, (day.set ?? 1140) + 30);
    let t = +$('sTime').value;
    if (t < from) t = from;
    t += dt * (to - from) / DAY_SECS;
    if (t > to) {
      const [y, m, d] = ($('sDate').value || today.date).split('-').map(Number), n = new Date(Date.UTC(y, m - 1, d + 1));
      $('sDate').value = n.toISOString().slice(0, 10); t = 0;   // the next day starts at its own sunrise
    }
    $('sTime').value = t; sunUpdate();
  }
  sunUpdate();

  // ---- walking
  await Player.load();
  function startWalk() {
    if (Cars.driving) leaveCar(false);
    // start where the camera is looking if that's near the lot, else at the bottom of the driveway
    const t = Cam.o.target, near = Math.hypot(t.x - lotC[0], t.z - lotC[1]) < 200 && Cam.o.dist < 400;
    const [x, z] = near ? [t.x, t.z] : path[2];
    Player.start(x, z, near ? Cam.o.yaw : Math.atan2(path[6][0] - path[2][0], -(path[6][1] - path[2][1])));
    $('walk').textContent = 'Stop walking'; $('walk').classList.add('on'); markView(null);
  }
  function stopWalk() { Player.stop(); $('walk').textContent = 'Walk the lot'; $('walk').classList.remove('on'); }
  $('walk').addEventListener('click', () => (Player.active ? stopWalk() : startWalk()));

  // ---- driving: get in the nearest car (walking, within a few steps; else the Tesla), out again beside it
  function enterCar(car) {
    if (!car) return;
    if (Player.active) Player.stop();
    $('l-cars').checked = true; Cars.group.visible = true;
    Cars.enter(car); Cam.setMode('drive', car); markView(null);
    $('drive').textContent = 'Get out'; $('drive').classList.add('on');
    $('walk').textContent = 'Walk the lot'; $('walk').classList.remove('on');
  }
  function leaveCar(walk = true) {
    const o = Cars.exit(); $('drive').textContent = 'Drive the Tesla'; $('drive').classList.remove('on'); $('probe').textContent = '';
    if (o && walk) { Player.start(o.x, o.z, o.heading); $('walk').textContent = 'Stop walking'; $('walk').classList.add('on'); } else Cam.setMode('orbit');
  }
  function toggleCar() {
    if (Cars.driving) return leaveCar();
    if (Player.active) return enterCar(Cars.near(Player.pos.x, Player.pos.z, 4));
    enterCar(tesla);
  }
  $('drive').addEventListener('click', toggleCar);
  // the horn: two notes a third apart through a little distortion, like a car's pair of horns, as long as it's held
  const Horn = (() => {
    let ac = null, on = false, nodes = null;
    return { set(want) {
      if (want === on) return; on = want;
      if (want) {
        ac = ac || new (window.AudioContext || window.webkitAudioContext)();
        const out = ac.createGain(); out.gain.value = 0; out.connect(ac.destination);
        const shaper = ac.createWaveShaper(), c = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; c[i] = Math.tanh(x * 3); } shaper.curve = c;
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; shaper.connect(lp); lp.connect(out);
        const osc = [400, 500].map(f => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const g = ac.createGain(); g.gain.value = 0.25; o.connect(g); g.connect(shaper); o.start(); return o; });
        out.gain.setTargetAtTime(0.22, ac.currentTime, 0.01); nodes = { out, osc };
      } else if (nodes) { const n = nodes; nodes = null; n.out.gain.setTargetAtTime(0, ac.currentTime, 0.02); setTimeout(() => n.osc.forEach(o => o.stop()), 200); }
    } };
  })();
  // ---- navigation: the phone's GPS on the model (see nav.js)
  const inPoly = (pg, x, z) => { let c = false; for (let i = 0, j = pg.length - 1; i < pg.length; j = i++) { const [xi, zi] = pg[i], [xj, zj] = pg[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
  const toLine = (pg, x, z) => { let best = 1e9; for (let i = 0; i < pg.length; i++) { const [ax, az] = pg[i], [bx, bz] = pg[(i + 1) % pg.length], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return best; };
  let navMsg = '', navAt = 0;
  function navInfo() {
    const f = Nav.fix;
    if (!f) { $('navInfo').textContent = navMsg || 'Finding you… (stand in the open for a minute)'; return; }
    const hc = Site.toWorld(0, 0), dh = Math.hypot(f.x - hc[0], f.z - hc[1]), far = Math.hypot(f.x, f.z);
    if (far > 1800) { $('navInfo').textContent = `You're ${(far / 1609).toFixed(1)} miles from the lot · GPS ±${Math.round(f.acc / FT)} ft`; return; }
    const on = inPoly(S.lot, f.x, f.z), dl = toLine(S.lot, f.x, f.z);
    $('navInfo').textContent = `GPS ±${Math.round(f.acc / FT)} ft · ${on ? 'on the lot' : 'off the lot'}, ${Math.round(dl / FT)} ft from the line · ${Math.round(dh / FT)} ft from the house center · ground ${Math.round(World.existingAt(f.x, f.z) / FT)} ft`;
  }
  async function navStart() {
    if (Nav.active) return;
    if (Cars.driving) leaveCar(false); if (Player.active) stopWalk();
    navMsg = ''; $('navbar').hidden = false; $('navGo').hidden = true; document.body.classList.add('nav');
    const ok = await Nav.start(m => { if (m.error) navMsg = m.error; navInfo(); });
    if (!ok) { $('navbar').hidden = false; }
  }
  function navStop() { Nav.stop(); document.body.classList.remove('nav'); $('navbar').hidden = true; $('navGo').hidden = false; }
  $('navGo').addEventListener('click', navStart); $('nav').addEventListener('click', navStart);
  $('navStop').addEventListener('click', navStop);
  $('navMe').addEventListener('click', () => { Nav.follow = true; });
  // the camera back behind whoever you are (R, or LB / RB)
  const recenter = () => { const who = Cars.driving || (Player.active ? Player : null); if (who) Cam.o.yaw = who.heading; };
  const nextView = () => go(order[(viewIdx + 1) % order.length]);
  Input.on('key', code => {
    if (code === 'KeyP') { if (Cars.driving) leaveCar(false); Player.active ? stopWalk() : startWalk(); }
    if (code === 'KeyF' || code === 'KeyC' || code === 'Enter') toggleCar();
    if (code === 'KeyE' && Player.active && Cars.near(Player.pos.x, Player.pos.z, 4)) toggleCar();
    if (code === 'KeyR') recenter();
    if (code === 'Escape' && Cars.driving) { leaveCar(false); go('lot'); }
    if (code === 'KeyV') nextView();
    if (code === 'Escape' && Player.active) { stopWalk(); go('lot'); }
  });
  Input.on('button', b => {
    if (b === 0 && !Player.active && !Cars.driving) startWalk();               // Ⓐ: from the overview, walk (on foot it jumps)
    if (b === 3) toggleCar();                                                // Ⓨ: in or out of a car
    if (b === 1 && Player.active) { stopWalk(); go('lot'); }                 // Ⓑ on foot: back to the overview
    if (b === 4 || b === 5) recenter();                                      // LB / RB
    if (b === 8) nextView();                                                 // View
    if (b === 9) $('panel').classList.toggle('closed');                      // Menu
  });
  Input.on('pad', (on, name) => { $('pad').hidden = !on; if (on) $('pad').textContent = 'Controller connected: left stick moves, right stick looks; Ⓐ walks and jumps, Ⓧ runs, Ⓨ gets in or out of a car, View changes the view.'; });
  $('toggle').addEventListener('click', () => $('panel').classList.toggle('closed'));
  if (matchMedia('(max-width: 720px)').matches) $('panel').classList.add('closed');

  // ---- labels: HTML text pinned to places in the world
  const lab = $('labels');
  lab.innerHTML = Site.labels.map(([t, , , , kind]) => `<span class="lab ${kind}">${t}</span>`).join('');
  const labEls = [...lab.children], v3 = new THREE.Vector3();
  // is the line from the camera to a point blocked by the ground? (sampled along the line)
  function behindHill(a, b) {
    const n = 24;
    for (let i = 2; i < n - 1; i++) {
      const t = i / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
      if (y < World.heightAt(x, z) - 0.5) return true;
    }
    return false;
  }
  function placeLabels() {
    if (lab.hidden) return;
    const cam = World.camera, w = innerWidth, h = innerHeight;
    Site.labels.forEach(([, x, z, y], i) => {
      v3.set(x, y != null ? y : World.heightAt(x, z) + 3, z);
      const d = v3.distanceTo(cam.position), hidden = behindHill(cam.position, v3); v3.project(cam);
      const show = !hidden && v3.z < 1 && d < 1400 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1 && !(Player.active && d < 6);
      labEls[i].style.display = show ? '' : 'none';
      if (show) labEls[i].style.transform = `translate(${(v3.x + 1) / 2 * w}px, ${(1 - v3.y) / 2 * h}px) translate(-50%, -100%)`;
    });
  }

  // ---- ground height under the pointer (marching along the ray over the height grid)
  const ray = new THREE.Raycaster();
  function probe() {
    const m = Input.mouse; if (!m.moved || Cars.driving || Player.active) return; m.moved = false;
    const r = $('view').getBoundingClientRect();
    ray.setFromCamera({ x: (m.x - r.left) / r.width * 2 - 1, y: -(m.y - r.top) / r.height * 2 + 1 }, World.camera);
    const o = ray.ray.origin, d = ray.ray.direction; let t = 0, hit = null, stepM = Math.max(0.5, Cam.o.dist / 400);
    for (let i = 0; i < 1500 && t < 6000; i++, t += stepM * (1 + i / 300)) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y < World.heightAt(x, z)) { hit = [x, z]; break; }
    }
    $('probe').textContent = hit ? `Ground here ${(World.heightAt(hit[0], hit[1]) / FT).toFixed(0)} ft` + (World.existingAt(hit[0], hit[1]) - World.heightAt(hit[0], hit[1]) > 0.15 ? ` (cut ${((World.existingAt(hit[0], hit[1]) - World.heightAt(hit[0], hit[1])) / FT).toFixed(1)} ft)` : World.heightAt(hit[0], hit[1]) - World.existingAt(hit[0], hit[1]) > 0.15 ? ` (fill ${((World.heightAt(hit[0], hit[1]) - World.existingAt(hit[0], hit[1])) / FT).toFixed(1)} ft)` : '') : '';
  }

  // ---- start: from a mile up, then fly down to the lot
  Cam.jump(VIEWS.mile.v);
  $('loading').classList.add('done');
  setTimeout(() => go('lot'), 600);
  let last = performance.now(), compassEl = $('needle'), whereAt = 0;
  // where the eye is: latitude and longitude (the same flat conversion the data tools use), height above sea level
  // (NAVD88) and above the ground under it, and which way it looks
  const KX = Math.cos(P.center.lat * Math.PI / 180) * 111320, KZ = 110540, camDir = new THREE.Vector3();
  function where() {
    const c = World.camera.position; World.camera.getWorldDirection(camDir);
    const hd = ((Math.atan2(camDir.x, -camDir.z) * 180 / Math.PI) % 360 + 360) % 360;
    const lat = P.center.lat - c.z / KZ, lon = P.center.lon + c.x / KX, agl = c.y - World.heightAt(c.x, c.z);
    $('where').textContent = `${Math.abs(lat).toFixed(5)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(5)}° ${lon < 0 ? 'W' : 'E'} · `
      + `${Math.round(c.y / FT)} ft elev. (${Math.round(agl / FT)} ft up) · heading ${Math.round(hd) % 360}° ${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(hd / 45) % 8]}`;
    return hd;
  }
  let heading = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const inp = Input.frame();
    if (Nav.active) {
      // a drag or pinch looks around on your own; Center on me follows you again
      const m = inp.mouse; if (m.dx || m.dy || m.panX || m.panY || inp.moveX || inp.moveZ) Nav.follow = false;
      Nav.update(dt); $('navMe').hidden = Nav.follow;
      if (now - navAt > 500) { navAt = now; navInfo(); }
    }
    Player.update(dt, inp);
    Cars.update(dt, Cars.driving ? inp : { throttle: 0, brake: 0, steer: 0 });
    Horn.set(!!Cars.driving && inp.horn);
    Cam.update(dt, Player.active || Cars.driving ? { ...inp, moveX: 0, moveZ: 0, zoom: Cars.driving ? 0 : inp.zoom } : inp);
    if (Cars.driving) $('probe').textContent = `${Cars.driving.S.name} · ${Math.round(Math.abs(Cars.driving.v) * 2.237)} mph${Cars.driving.v < -0.3 ? ' (reverse)' : ''}`;
    else if (Player.active) { const c = Cars.near(Player.pos.x, Player.pos.z, 4); $('probe').textContent = c ? `F (or Ⓨ) to get in the ${c.S.name}` : ''; }
    Trees.update(dt, World.camera.position);
    if (playing) playSun(dt);
    World.aimSun(Player.active ? Player.pos : Cars.driving ? Cars.driving.pos : Cam.o.target);
    World.render();
    placeLabels(); probe();
    if (now - whereAt > 150) { whereAt = now; heading = where(); }
    compassEl.style.transform = `rotate(${-heading}deg)`;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.Viewer = { World, Cam, Site, Player, Hood, Cars, go, startWalk, stopWalk, enterCar, leaveCar, VIEWS };   // for the test harness and the console
})();
