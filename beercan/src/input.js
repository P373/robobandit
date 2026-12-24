// Input from the keyboard, mouse, touch and game controllers, from the Cairn Ridge viewer (../345/src/input.js), on the
// RoboBandit controls standard (../CONTROLS.md): W A S D, Shift boosts or runs, Space jumps or holds you back, F gets on
// and off, E does what's offered, H the horn, Z / X / R the camera. Controller: RT and LT go and brake, left stick
// steers, A jumps or does what's offered, X boosts, Y on and off, B holds back. Touch: a floating stick on the left
// half of the screen, look with a drag on the right, buttons for the rest (main.js sets Input.touch).
'use strict';

const Input = (() => {
  const keys = new Set(), handlers = {};
  const pad = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, connected: false, name: '', pressed: new Set(), held: new Set() };
  const mouse = { drag: null, dx: 0, dy: 0, zoom: 1, panX: 0, panY: 0, x: 0, y: 0, moved: false };
  const touch = { x: 0, y: 0, go: false, brake: false, boost: false, jump: false, on: false };   // (set by the touch controls)
  const touches = new Map(); let pinch = null, stick = null;
  const on = (ev, fn) => (handlers[ev] = handlers[ev] || []).push(fn);
  const emit = (ev, ...a) => (handlers[ev] || []).forEach(fn => fn(...a));

  addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input, select, textarea')) return;
    keys.add(e.code); emit('key', e.code, e);
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  const k = (...codes) => codes.some(c => keys.has(c));

  function attach(el) {
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => {
      el.setPointerCapture(e.pointerId);
      if (e.pointerType === 'touch') { if (touch.on && e.clientX < innerWidth * 0.45 && !stick) { stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; emit('stick', stick); return; } touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch = null; return; }
      // the same as the 21 Pine Street model (three.js OrbitControls): drag turns the view around the point looked at;
      // right-drag (a two-finger click on a trackpad), middle-drag or Shift/Ctrl/Cmd-drag slides the land
      mouse.drag = e.button === 2 || e.button === 1 || e.shiftKey || e.ctrlKey || e.metaKey ? 'pan' : 'orbit'; mouse.lx = e.clientX; mouse.ly = e.clientY;
    });
    el.addEventListener('pointermove', e => {
      mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = true;
      if (stick && e.pointerId === stick.id) { let dx = (e.clientX - stick.x) / 52, dy = (e.clientY - stick.y) / 52; const d = Math.hypot(dx, dy); if (d > 1) { dx /= d; dy /= d; } touch.x = Math.abs(dx) < 0.12 ? 0 : dx; touch.y = Math.abs(dy) < 0.12 ? 0 : dy; emit('stick', stick); return; }
      if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
        const t = touches.get(e.pointerId), dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY;
        if (touches.size === 1) { mouse.dx += dx; mouse.dy += dy; }   // one finger turns the view
        else if (touches.size === 2) {
          const [a, b] = [...touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
          if (pinch) { mouse.zoom *= d / pinch.d; mouse.panX += cx - pinch.cx; mouse.panY += cy - pinch.cy; }   // two fingers pinch to zoom and slide the land
          pinch = { d, cx, cy };
        }
        return;
      }
      if (!mouse.drag) return;
      const dx = e.clientX - mouse.lx, dy = e.clientY - mouse.ly; mouse.lx = e.clientX; mouse.ly = e.clientY;
      if (mouse.drag === 'pan') { mouse.panX += dx; mouse.panY += dy; } else { mouse.dx += dx; mouse.dy += dy; }
    });
    const up = e => { if (stick && e.pointerId === stick.id) { stick = null; touch.x = touch.y = 0; emit('stick', null); return; } touches.delete(e.pointerId); pinch = null; mouse.drag = null; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    // scroll and pinch zoom as OrbitControls does: lines and pages scaled to pixels, and a trackpad pinch (which browsers
    // send as a wheel with Ctrl held) ten times stronger, so neither feels slow
    el.addEventListener('wheel', e => {
      e.preventDefault();
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1) * (e.ctrlKey ? 10 : 1);
      mouse.zoom *= Math.pow(0.95, d * 0.01);   // zoom: how much closer this frame (below 1 is farther)
    }, { passive: false });
    // Safari on a Mac sends a trackpad pinch as its own gesture events, not a wheel: zoom by them (and not the page)
    let gs = 1;
    el.addEventListener('gesturestart', e => { e.preventDefault(); gs = e.scale || 1; });
    el.addEventListener('gesturechange', e => { e.preventDefault(); const k = (e.scale || 1) / gs; gs = e.scale || 1; if (k > 0) mouse.zoom *= k; });
    el.addEventListener('gestureend', e => e.preventDefault());
    el.addEventListener('dblclick', e => emit('dblclick', e));
  }

  // ---- game controllers
  try { if ('gamepadInputEmulation' in navigator) navigator.gamepadInputEmulation = 'gamepad'; } catch (e) { /* old Edge only */ }
  addEventListener('gamepadconnected', e => emit('pad', true, e.gamepad.id));
  addEventListener('gamepaddisconnected', e => emit('pad', false, e.gamepad.id));
  const DEAD = 0.16, dz = v => (Math.abs(v) < DEAD ? 0 : Math.sign(v) * (Math.abs(v) - DEAD) / (1 - DEAD));
  function pollPad() {
    const list = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(g => g && g.connected);
    const g = list[0]; pad.pressed.clear();
    if (!g) { pad.connected = false; pad.lx = pad.ly = pad.rx = pad.ry = pad.lt = pad.rt = 0; pad.held.clear(); return; }
    pad.connected = true; pad.name = g.id;
    const ax = g.axes, b = i => g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > 0.5);
    let lx = dz(ax[0] || 0), ly = dz(ax[1] || 0);
    // the d-pad moves too
    if (b(14)) lx = -1; if (b(15)) lx = 1; if (b(12)) ly = -1; if (b(13)) ly = 1;
    pad.lx = lx; pad.ly = ly; pad.rx = dz(ax[2] || 0); pad.ry = dz(ax[3] || 0);
    pad.lt = g.buttons[6] ? g.buttons[6].value : 0; pad.rt = g.buttons[7] ? g.buttons[7].value : 0;
    for (let i = 0; i < g.buttons.length; i++) {
      if (b(i)) { if (!pad.held.has(i)) { pad.pressed.add(i); emit('button', i); } pad.held.add(i); } else pad.held.delete(i);
    }
  }
  // per frame: what moving and looking the person asked for (keyboard, mouse, touch and controller together)
  function frame() {
    pollPad();
    const m = { ...mouse }; mouse.dx = mouse.dy = mouse.panX = mouse.panY = 0; mouse.zoom = 1;
    const mx = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0) + pad.lx + touch.x;
    const mz = (k('KeyS') ? 1 : 0) - (k('KeyW') ? 1 : 0) + pad.ly + touch.y;
    return {
      moveX: Math.max(-1, Math.min(1, mx)), moveZ: Math.max(-1, Math.min(1, mz)),
      turn: (k('KeyX') ? 1 : 0) - (k('KeyZ') ? 1 : 0), lookX: pad.rx, lookY: pad.ry,
      zoom: (k('Minus') ? 1 : 0) - (k('Equal') ? 1 : 0) + pad.lt - pad.rt,
      fore: Math.max(-1, Math.min(1, -mz)), lift: Math.max(k('Space') ? 1 : 0, pad.rt, touch.go ? 1 : 0) - Math.max(k('ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight') ? 1 : 0, pad.lt, touch.brake ? 1 : 0), surge: pad.held.has(2) || touch.boost,   // (flying: tilt, climb, go faster)
      run: k('ShiftLeft', 'ShiftRight') || pad.held.has(2) || touch.boost, jump: k('Space') || pad.held.has(0) || touch.jump, horn: k('KeyH') || pad.held.has(10),
      // driving: go, brake (and reverse once stopped), steer, handbrake
      throttle: Math.max(k('KeyW') ? 1 : 0, pad.rt, touch.go ? 1 : 0), brake: Math.max(k('KeyS') ? 1 : 0, pad.lt, touch.brake ? 1 : 0),
      steer: Math.max(-1, Math.min(1, (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0) + pad.lx + touch.x)), handbrake: k('Space') || pad.held.has(1), boost: k('ShiftLeft', 'ShiftRight') || pad.held.has(2) || touch.boost,
      mouse: m,
    };
  }
  return { attach, frame, on, pad, mouse, touch };
})();
