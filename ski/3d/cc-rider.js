// Riders on a Character-Creator-style skeleton (Hip, Pelvis, Waist, Spine01/02, L_/R_Thigh, Calf, Foot, Clavicle,
// Upperarm, Forearm, Hand, Head), as in the ski-suited riders of Snow Run (github.com/hNnicolas/snow-run, models
// CC BY 4.0, credits in people/LICENSE.txt). They come in a T-pose with plain suits: this colours the suit and puts
// them in a skiing stance by turning bones about the rider's own axes (x right, y up, z forward), so it works
// whatever way each rig's bones happen to point.
(() => {
  'use strict';
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _r = new THREE.Quaternion(), _v = new THREE.Vector3();
  function make(gltf, colors) {
    const root = THREE.SkeletonUtils.clone(gltf.scene);
    const bone = {}; root.traverse((o) => { if (o.isBone || o.type === 'Bone' || /^(L_|R_)?[A-Z]/.test(o.name)) if (!bone[o.name]) bone[o.name] = o; });
    const need = ['Hip', 'Waist', 'Spine01', 'Spine02', 'Head', 'L_Thigh', 'L_Calf', 'L_Foot', 'R_Thigh', 'R_Calf', 'R_Foot', 'L_Upperarm', 'L_Forearm', 'L_Hand', 'R_Upperarm', 'R_Forearm', 'R_Hand'];
    if (need.some((n) => !bone[n])) return null;
    // the suit's colours, by material name
    root.traverse((o) => {
      if (!o.isMesh) return; o.frustumCulled = false; o.castShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      o.material = mats.map((m) => { const c = m.clone(), k = (m.name || '').replace('suit-', ''); if (colors[k]) c.color.set(colors[k]); return c; });
      if (o.material.length === 1) o.material = o.material[0];
    });
    const rest = new Map(); Object.values(bone).forEach((b) => rest.set(b, b.quaternion.clone()));
    // size: 1.72 m from the soles to the top of the head, feet at y = 0, facing +z
    const holder = new THREE.Group(); holder.add(root);
    root.updateMatrixWorld(true);
    const hy = bone.Head.getWorldPosition(new THREE.Vector3()).y, fy = Math.min(bone.L_Foot.getWorldPosition(new THREE.Vector3()).y, bone.R_Foot.getWorldPosition(new THREE.Vector3()).y);
    const k = 1.5 / Math.max(1e-6, hy - fy);   // head bone to ankle is about 1.5 m on a 1.72 m person
    root.scale.multiplyScalar(k); root.updateMatrixWorld(true);
    const foot = bone.L_Foot.getWorldPosition(new THREE.Vector3()), hip = bone.Hip.getWorldPosition(new THREE.Vector3());
    root.position.set(-hip.x, -foot.y + 0.09, -hip.z);
    // turn a bone about one of the rider's axes, by an angle in radians (applied root to tip, in order)
    const turn = (b, axis, a) => {
      if (!a) return;
      b.parent.updateWorldMatrix(true, false);
      b.parent.getWorldQuaternion(_p); holder.getWorldQuaternion(_r);
      _p.premultiply(_r.invert());                          // the parent, seen from the rider
      _q.setFromAxisAngle(axis, a);
      b.quaternion.premultiply(_p.clone().invert().multiply(_q).multiply(_p));
    };
    // s: crouch 0..1, tuck 0..1, lean -1..1 (same sign as the classic rider's body.rotation.z), legL/legR 0..1 a leg pushed out (skating),
    // grab 0..1, sit 0/1 (on a chair), fall 0..1
    function pose(s) {
      rest.forEach((q, b) => b.quaternion.copy(q));
      const c = Math.min(1, s.crouch || 0), t = s.tuck || 0, g = s.grab || 0, l = s.lean || 0;
      const sit = s.sit || 0, fall = s.fall || 0;
      const knee = sit ? 1.15 : 0.8 + 0.45 * c + 0.45 * t + 0.6 * g + 0.5 * fall;
      // legs: thighs forward, knees back, ankles flexed so the boots stay flat on the skis
      for (const sd of ['L', 'R']) {
        const out = sd === 'L' ? (s.legL || 0) : (s.legR || 0), sg = sd === 'L' ? 1 : -1;
        turn(bone[sd + '_Thigh'], X, -knee * (sit ? 1.3 : 0.75));
        turn(bone[sd + '_Thigh'], Z, sg * (0.06 + out * 0.32));
        turn(bone[sd + '_Calf'], X, knee * 1.3);
        turn(bone[sd + '_Foot'], X, sit ? -0.3 : -knee * 0.55);
      }
      // body: forward over the boots, more in a tuck, into the turn
      turn(bone.Waist, X, sit ? -0.1 : fall ? -0.5 : 0.12 + 0.18 * c + 0.45 * t + 0.25 * g);
      turn(bone.Spine01, X, 0.08 + 0.2 * t);
      turn(bone.Waist, Z, l * 0.22);
      turn(bone.Head, X, -(0.15 + 0.45 * t + 0.2 * g));
      // arms: down from the T, out in front holding the poles; in a tuck, tucked in by the knees
      for (const sd of ['L', 'R']) {
        const sg = sd === 'L' ? 1 : -1;
        turn(bone[sd + '_Upperarm'], Z, -sg * (1.15 - 0.1 * t));
        turn(bone[sd + '_Upperarm'], X, -(0.5 + 0.5 * t + 0.4 * g) + (sit ? 0.2 : 0) - fall * 0.6);
        turn(bone[sd + '_Upperarm'], Y, sg * 0.15);
        turn(bone[sd + '_Forearm'], X, -(0.85 - 0.35 * t));
        turn(bone[sd + '_Hand'], X, 0.3);
      }
      holder.updateMatrixWorld(true);
    }
    pose({ crouch: 0.3 });
    return { cc: true, holder, root, bone, pose, k, hands: [bone.L_Hand, bone.R_Hand], feet: [bone.L_Foot, bone.R_Foot] };
  }
  window.CCRider = { make };
})();
