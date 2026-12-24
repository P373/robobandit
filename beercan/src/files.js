// Binary files (terrain heights, 3D models) by fetch. Where a host won't serve a file type (a Claude artifact serves
// no .bin or .glb), the copy published there has each one as <name>.txt, base64 text, and this falls back to that.
'use strict';

const Files = {
  async binary(url) {
    const r = await fetch(url).catch(() => null);
    if (r && r.ok) return r.arrayBuffer();
    const t = await fetch(url + '.txt');
    if (!t.ok) throw new Error(url + ': ' + (r ? r.status : 'unreachable'));
    const s = atob((await t.text()).trim()), b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b.buffer;
  },
};

// without WebGL nothing here can draw: say so on the loading screen rather than sitting there
(() => {
  let ok = false;
  try { const c = document.createElement('canvas'); ok = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { /* no WebGL */ }
  if (!ok) addEventListener('DOMContentLoaded', () => {
    const t = document.getElementById('loadText');
    if (t) t.textContent = 'This 3D view needs WebGL, which this browser has turned off. Try another browser, or turn on hardware acceleration.';
  });
})();
