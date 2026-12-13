// Navigation: walk the real lot with a phone and see yourself on the model. The phone's GPS puts a blue dot (with a
// ring as wide as the fix's accuracy) on the ground, its compass turns the view to the way you face, and the panel
// says how far you are from the house and the lot lines. Browsers only give a page the location over https and
// outside sandboxed frames (the claude.ai viewer blocks it), so this needs the site at its own address.
'use strict';

const Nav = (() => {
  let active = false, watch = null, fix = null, heading = null, follow = true, P = null, KX = 1, KZ = 110540, onInfo = () => {};
  const pos = new THREE.Vector3(), shown = new THREE.Vector3();
  // the marker: drawn over everything (trees, roofs) so it's never lost
  const marker = new THREE.Group(); marker.visible = false; marker.renderOrder = 10;
  const top = m => { m.material.depthTest = false; m.material.transparent = true; m.renderOrder = 10; return m; };
  const ring = top(new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2f7cf6, opacity: 0.18, fog: false })));
  const halo = top(new THREE.Mesh(new THREE.CircleGeometry(1.25, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })));
  const dot = top(new THREE.Mesh(new THREE.CircleGeometry(0.95, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2f7cf6, fog: false })));
  const cone = new THREE.Shape([new THREE.Vector2(-1.6, -2.4), new THREE.Vector2(0, -7), new THREE.Vector2(1.6, -2.4)]);
  const beam = top(new THREE.Mesh(new THREE.ShapeGeometry(cone).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2f7cf6, opacity: 0.55, side: THREE.DoubleSide, fog: false })));
  halo.position.y = dot.position.y = 0.02; beam.position.y = 0.01;
  marker.add(ring, halo, dot, beam);

  function setup(property) { P = property; KX = Math.cos(P.center.lat * Math.PI / 180) * 111320; World.scene.add(marker); }
  const toLocal = (lat, lon) => [(lon - P.center.lon) * KX, -(lat - P.center.lat) * KZ];

  // the compass: iOS gives webkitCompassHeading (degrees from north); others an absolute alpha (counterclockwise)
  function onTurn(e) {
    if (e.webkitCompassHeading != null && !isNaN(e.webkitCompassHeading)) heading = e.webkitCompassHeading;
    else if (e.absolute && e.alpha != null) heading = (360 - e.alpha) % 360;
  }

  // start: must be called from a tap (iOS asks for the compass only then)
  async function start(info) {
    onInfo = info || onInfo;
    if (!navigator.geolocation) { onInfo({ error: 'This browser has no location.' }); return false; }
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') await DeviceOrientationEvent.requestPermission().catch(() => null);
    } catch (e) { /* no compass: the view just won't turn by itself */ }
    addEventListener('deviceorientationabsolute', onTurn); addEventListener('deviceorientation', onTurn);
    active = true; follow = true; fix = null; heading = null;
    onInfo({ waiting: true });
    watch = navigator.geolocation.watchPosition(p => {
      const [x, z] = toLocal(p.coords.latitude, p.coords.longitude);
      const first = !fix;
      fix = { x, z, acc: p.coords.accuracy, lat: p.coords.latitude, lon: p.coords.longitude, t: p.timestamp, gpsHeading: p.coords.heading };
      pos.set(x, World.heightAt(x, z), z);
      if (first) { shown.copy(pos); Cam.jump({ target: [x, pos.y, z], yaw: Cam.o.yaw, pitch: 1.05, dist: 70 }); }
      marker.visible = true;
    }, err => {
      onInfo({ error: err.code === 1 ? 'Location is blocked. Allow it for this site (iPhone: Settings, Privacy, Location Services, Safari Websites, While Using).' : 'No GPS fix yet (' + err.message + ').' });
    }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 });
    return true;
  }
  function stop() {
    active = false; marker.visible = false;
    if (watch != null) navigator.geolocation.clearWatch(watch); watch = null;
    removeEventListener('deviceorientationabsolute', onTurn); removeEventListener('deviceorientation', onTurn);
  }

  // every frame: glide the dot to the latest fix, keep the view on it (unless you've dragged away), turned to your heading
  function update(dt) {
    if (!active || !fix) return;
    shown.lerp(pos, Math.min(1, dt * 4));
    marker.position.set(shown.x, World.heightAt(shown.x, shown.z) + 0.25, shown.z);
    ring.scale.setScalar(Math.max(1.5, fix.acc));
    const hd = heading ?? (fix.gpsHeading != null && !isNaN(fix.gpsHeading) ? fix.gpsHeading : null);
    beam.visible = hd != null; if (hd != null) beam.rotation.y = -hd * Math.PI / 180;
    // (dot and halo stay a readable size from any height)
    const k = Math.max(1, Cam.o.dist / 60); halo.scale.setScalar(k); dot.scale.setScalar(k); beam.scale.setScalar(k);
    if (follow && !Cam.flying) {
      Cam.o.target.lerp(new THREE.Vector3(shown.x, shown.y, shown.z), Math.min(1, dt * 3));
      if (hd != null) { const want = hd * Math.PI / 180, d = Math.atan2(Math.sin(want - Cam.o.yaw), Math.cos(want - Cam.o.yaw)); Cam.o.yaw += d * Math.min(1, dt * 2); }
    }
  }
  return {
    setup, start, stop, update,
    get active() { return active; }, get fix() { return fix; }, get heading() { return heading; },
    get follow() { return follow; }, set follow(v) { follow = v; },
  };
})();
