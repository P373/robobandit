// Riders on a Character-Creator-style skeleton (Hip, Pelvis, Waist, Spine01/02, L_/R_Thigh, Calf, Foot, Clavicle,
// Upperarm, Forearm, Hand, fingers, Head), as in the ski-suited riders of Snow Run (github.com/hNnicolas/snow-run,
// models CC BY 4.0, credits in people/LICENSE.txt). They come in a T-pose with plain suits: this colours the suit,
// turns the shoes into chunky ski boots, and poses them every frame the way ski racers stand:
// - legs by two-bone IK from where each boot should be, so the soles sit flat on the skis; in a turn the inside leg
//   folds up and leads a little while the outside leg stays long and carries the load;
// - shins pressed into the boot tongues, back at about the angle of the shins, hands forward and a little out where
//   the skier can see them; in a tuck the back goes flat, elbows in front of the knees, hands in front of the chin and
//   the poles under the arms;
// - fingers curled round the pole grips, the poles running through the fists.
// Bones are aimed in the rider's own frame (x to the left hand, y up, z forward), so it works whatever way each rig's
// bones happen to point.
(() => {
  'use strict';
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  const V = () => new THREE.Vector3();
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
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
    // size: head bone to ankle about 1.5 m (a 1.72 m person), feet at y = 0, facing +z
    const holder = new THREE.Group(); holder.add(root);
    root.updateMatrixWorld(true);
    const wp = (b) => b.getWorldPosition(V());
    const k = 1.5 / Math.max(1e-6, wp(bone.Head).y - Math.min(wp(bone.L_Foot).y, wp(bone.R_Foot).y));
    root.scale.multiplyScalar(k); root.updateMatrixWorld(true);
    const foot0 = wp(bone.L_Foot), hip0 = wp(bone.Hip);
    root.position.set(-hip0.x, -foot0.y + 0.09, -hip0.z);
    // ski boots: the shoes made bigger and blockier
    for (const sd of ['L', 'R']) bone[sd + '_Foot'].scale.set(1.25, 1.2, 1.12);
    holder.updateMatrixWorld(true);

    // --- the rider's frame
    const _hq = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _m = new THREE.Matrix4();
    const frameQ = () => holder.getWorldQuaternion(_hq).invert();
    const pos = (b) => { b.updateWorldMatrix(true, false); return holder.worldToLocal(b.getWorldPosition(V())); };
    const dir = (a, b) => pos(b).sub(pos(a)).normalize();
    // rotate bone b by q, a rotation given in the rider's frame
    const rot = (b, q) => {
      b.parent.updateWorldMatrix(true, false);
      const p = frameQ().multiply(b.parent.getWorldQuaternion(_pq));    // the parent seen from the rider
      b.quaternion.premultiply(p.clone().invert().multiply(q).multiply(p));
    };
    const turn = (b, axis, a) => { if (a) rot(b, new THREE.Quaternion().setFromAxisAngle(axis, a)); };
    const aim = (b, child, target, amount = 1) => {   // point the bone at its child along target (rider frame)
      const q = new THREE.Quaternion().setFromUnitVectors(dir(b, child), target.clone().normalize());
      if (amount < 1) q.slerp(new THREE.Quaternion(), 1 - amount);
      rot(b, q);
    };
    const kid = (b, name) => bone[name] || b.children.find((c) => c.isBone || /^[LR]_/.test(c.name)) || b.children[0];
    const sides = ['L', 'R'].map((sd) => {
      const B = (n) => bone[sd + '_' + n];
      const toe = B('ToeBase') || kid(B('Foot'));
      const f = ['Index', 'Mid', 'Ring', 'Pinky'].map((n) => [1, 2, 3].map((i) => B(n + i)));
      return { sd, sg: sd === 'L' ? 1 : -1, thigh: B('Thigh'), calf: B('Calf'), foot: B('Foot'), toe, upper: B('Upperarm'), fore: B('Forearm'), hand: B('Hand'),
        fingers: f.every((r) => r.every(Boolean)) ? f : null, thumb: [1, 2, 3].map((i) => B('Thumb' + i)).every(Boolean) ? [1, 2, 3].map((i) => B('Thumb' + i)) : null };
    });
    // lengths and the standing foot's direction (flat on the floor), in the rider's frame
    sides.forEach((s) => {
      s.Lt = pos(s.calf).distanceTo(pos(s.thigh)); s.Ls = pos(s.foot).distanceTo(pos(s.calf));
      s.toeDir = dir(s.foot, s.toe); s.ankleUp = pos(s.foot).y;   // ankle height over the sole when standing
      if (s.fingers) {
        // which way the fingers curl: the way that brings the middle fingertip toward the palm (palms face down in a T)
        const kn = dir(s.fingers[0][0], s.fingers[3][0]), tip = () => pos(s.fingers[1][2]).y;
        const y0 = tip(); turn(s.fingers[1][0], kn, 0.5); s.curl = tip() < y0 ? 1 : -1; s.fingers[1][0].quaternion.copy(rest.get(s.fingers[1][0]));
        const fw = dir(s.hand, s.fingers[1][0]), t0 = pos(s.thumb ? s.thumb[2] : s.hand).y;
        if (s.thumb) { turn(s.thumb[0], fw, 0.5); s.tcurl = pos(s.thumb[2]).y < t0 ? 1 : -1; s.thumb[0].quaternion.copy(rest.get(s.thumb[0])); }
      }
    });

    // two-bone IK: put the ankle at target (rider frame, relative to the holder), knee bending forward
    const leg = (s, target) => {
      const H = pos(s.thigh), d = target.clone().sub(H), L = Math.min(d.length(), (s.Lt + s.Ls) * 0.995), u = d.normalize();
      const a = (s.Lt * s.Lt - s.Ls * s.Ls + L * L) / (2 * L), h = Math.sqrt(Math.max(0, s.Lt * s.Lt - a * a));
      const fwd = Z.clone().addScaledVector(u, -u.dot(Z)).normalize();
      const knee = H.clone().addScaledVector(u, a).addScaledVector(fwd, h);
      aim(s.thigh, s.calf, knee.clone().sub(H));
      aim(s.calf, s.foot, H.addScaledVector(u, L).sub(pos(s.calf)));
    };
    // s.crouch 0..1, s.tuck 0..1, s.lean (the body's roll into a turn, radians, + rolls toward the right foot),
    // s.skid (hockey stop, radians of yaw), s.legs {L, R: {out, back, lift}} where each boot goes when skating, s.swing -1..1 arms when skating, s.grab 0..1,
    // s.sit 0/1 (on a chair), s.fall 0..1, s.board (on a snowboard: wider, arms out along the board),
    // s.pole: [left, right] directions for the poles (rider frame), or none for the default
    const grips = [{ p: V(), d: V() }, { p: V(), d: V() }];
    function pose(s) {
      rest.forEach((q, b) => b.quaternion.copy(q));
      const c = Math.min(1, s.crouch || 0), t = s.tuck || 0, g = s.grab || 0, sit = s.sit || 0, fall = s.fall || 0, lean = s.lean || 0;
      const board = !!s.board, skid = s.skid || 0;
      holder.updateMatrixWorld(true);
      const H = pos(bone.Hip), legLen = sides[0].Lt + sides[0].Ls;
      // --- legs: where the ankles go
      const fold = sit ? 0 : Math.min(0.62, 0.1 + 0.16 * c + 0.34 * t + 0.25 * g + 0.2 * fall + 0.12 * Math.min(1, Math.abs(skid)));
      const inside = lean > 0 ? 'R' : 'L', carve = Math.min(1, Math.abs(lean) / 0.45);
      sides.forEach((q) => {
        if (sit) {   // on a chair: thighs level, shins hanging
          const kx = pos(q.thigh).add(new THREE.Vector3(q.sg * 0.03, -0.05, q.Lt));
          aim(q.thigh, q.calf, kx.clone().sub(pos(q.thigh))); aim(q.calf, q.foot, new THREE.Vector3(0, -1, 0.15));
        } else {
          const lg = (s.legs && s.legs[q.sd]) || { out: 0, back: 0, lift: 0 }, out = lg.out;
          const w = board ? 0.24 : 0.1 + 0.03 * carve;
          // the ankle below the hip joint and a touch ahead of it (hips over the boots); the inside boot lifts
          // by what the roll asks, plus a little more, and leads by a few centimetres
          const inn = q.sd === inside ? 1 : 0;
          const lift = inn * (2 * w * Math.sin(Math.abs(lean)) + 0.03 * carve) + lg.lift;
          const target = new THREE.Vector3(q.sg * (w + out),
            H.y - legLen * (1 - fold) + lift + q.ankleUp - sides[0].ankleUp, H.z + 0.05 + 0.12 * t + inn * 0.09 * carve - lg.back);
          leg(q, target);
        }
        // the boot flat on the ski, whatever the leg does
        aim(q.foot, q.toe, q.toeDir);
      });
      // --- body: forward from the hips at about the shins' angle; flat in a tuck; upright on a chair
      const shin = dir(sides[0].calf, sides[0].foot), shinA = Math.atan2(-shin.z, -shin.y);
      const torso = sit ? -0.12 : fall ? -0.45 : Math.min(1.35, Math.max(0.2, shinA + 0.08) + 0.75 * t + 0.35 * g);
      aim(bone.Waist, bone.Spine02, new THREE.Vector3(0, Math.cos(torso), Math.sin(torso)));
      // angulation: the upper body stays more level than the legs in a turn; in a hockey stop it faces down the hill
      turn(bone.Waist, Z, -lean * 0.55);
      turn(bone.Waist, Y, -skid * 0.65);
      // the head up, eyes ahead
      turn(bone.Head, X, -Math.max(0, torso) * 0.85);
      // --- arms
      sides.forEach((q) => {
        const sg = q.sg;
        let up = lerp3([sg * 0.38, -0.78, 0.5], [sg * 0.14, -0.72, 0.68], t), fo = lerp3([sg * 0.12, -0.32, 0.94], [-sg * 0.42, 0.22, 0.88], t);
        if (board) { up = [sg * 0.8, -0.55, sg * 0.15]; fo = [sg * 0.85, -0.25, sg * 0.35]; }
        up = lerp3(up, [sg * 0.2, -0.95, 0.25], g); fo = lerp3(fo, [0, -0.85, 0.5], g);
        const sw = s.swing || 0;   // skating: arms reach forward to plant (+1), then drive back past the hips (-1)
        if (sw > 0) { up = lerp3(up, [sg * 0.32, -0.3, 0.9], sw); fo = lerp3(fo, [sg * 0.08, -0.45, 0.89], sw); }
        if (sw < 0) { up = lerp3(up, [sg * 0.25, -0.8, -0.55], -sw); fo = lerp3(fo, [sg * 0.1, -0.9, -0.42], -sw); }
        // a pole plant: the inside hand reaches forward and the pole's tip touches the snow beside the boot tips
        const pk = s.plant && s.plant.sd === q.sd ? s.plant.k : 0;
        if (pk) { up = lerp3(up, [sg * 0.36, -0.62, 0.7], pk); fo = lerp3(fo, [sg * 0.18, -0.72, 0.67], pk); }
        if (sit) { up = [sg * 0.2, -0.9, 0.3]; fo = [sg * 0.05, -0.25, 0.97]; }
        if (fall) { up = lerp3(up, [sg * 0.8, 0.35, 0.2], fall); fo = lerp3(fo, [sg * 0.9, 0.4, 0], fall); }
        aim(q.upper, q.fore, new THREE.Vector3(...up));
        aim(q.fore, q.hand, new THREE.Vector3(...fo));
        if (!q.fingers) return;
        // the pole's line through the fist: down and back, tip behind and outside the boot; under the arm in a tuck
        let pd = s.pole && s.pole[q.sd === 'L' ? 0 : 1];
        if (!pd) pd = new THREE.Vector3(...lerp3([sg * 0.14, -0.86, -0.48], [sg * 0.06, 0.06, -1], t));
        if (pk) pd = new THREE.Vector3(...lerp3(pd.toArray(), [sg * 0.28, -0.9, 0.34], pk));
        pd.normalize();
        // turn the hand about the forearm so the knuckles line up with the pole (index on top, little finger below)
        const ax = dir(q.fore, q.hand), kn = dir(q.fingers[0][0], q.fingers[3][0]);
        const kp = kn.clone().addScaledVector(ax, -kn.dot(ax)), dp = pd.clone().addScaledVector(ax, -pd.dot(ax));
        if (kp.lengthSq() > 1e-6 && dp.lengthSq() > 1e-6) {
          kp.normalize(); dp.normalize();
          const a = Math.atan2(kp.clone().cross(dp).dot(ax), kp.dot(dp));
          turn(q.hand, ax, a);
        }
        // and bend the wrist the rest of the way (some of it: wrists don't fold flat)
        const kn2 = dir(q.fingers[0][0], q.fingers[3][0]);
        rot(q.hand, new THREE.Quaternion().setFromUnitVectors(kn2, pd).slerp(new THREE.Quaternion(), 0.35));
        // a fist round the grip
        const kn3 = dir(q.fingers[0][0], q.fingers[3][0]);
        const grip = board ? 0.45 : 1;
        q.fingers.forEach((r) => { turn(r[0], kn3, q.curl * 1.3 * grip); turn(r[1], kn3, q.curl * 1.45 * grip); turn(r[2], kn3, q.curl * 0.95 * grip); });
        if (q.thumb) { const fw = dir(q.hand, q.fingers[1][0]); turn(q.thumb[0], fw, q.tcurl * 0.7 * grip); turn(q.thumb[1], kn3, q.curl * 0.5 * grip); turn(q.thumb[2], kn3, q.curl * 0.6 * grip); }
      });
      holder.updateMatrixWorld(true);
    }
    // where the poles go through the fists, in world coordinates, as the rider stands now (call after the last move)
    function grip(i) {
      const q = sides[i], G = grips[i];
      if (!q.fingers) { q.hand.getWorldPosition(G.p); G.d.set(0, -1, 0); return G; }
      G.p.set(0, 0, 0);
      q.fingers.forEach((r) => { G.p.add(r[0].getWorldPosition(V())); G.p.add(r[1].getWorldPosition(V())); });
      G.p.multiplyScalar(1 / 8);
      G.d.copy(q.fingers[3][0].getWorldPosition(V())).sub(q.fingers[0][0].getWorldPosition(V())).normalize();
      return G;
    }
    pose({ crouch: 0.3 });
    return { cc: true, holder, root, bone, pose, k, grip, hands: [bone.L_Hand, bone.R_Hand], feet: [bone.L_Foot, bone.R_Foot], toes: sides.map((s) => s.toe) };
  }
  window.CCRider = { make };
})();
