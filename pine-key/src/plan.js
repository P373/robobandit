// The plan: everything traced off the top-down concept rendering of Pine Key, in that picture's pixels, and turned
// into meters here (x east, z south, y up, 0 the water). The scale (0.4 m a pixel) comes from the boats and the
// helipad in the picture, not a survey. The ground is worked out from the traced shorelines: a dune-high island, sand
// flats a foot or three deep round it, and the bay falling away beyond them.
'use strict';

const Plan = (() => {
  const S = 0.4, OX = 860, OY = 400;
  const m = ([px, py]) => [(px - OX) * S, (py - OY) * S], ms = a => a.map(m);

  // the edge of the dry sand, clockwise from the north-west groin
  const SHORE = ms([[719, 214], [722, 209], [730, 209], [745, 217], [757, 225], [770, 218], [785, 211], [800, 209], [815, 209], [830, 216], [842, 228], [855, 240], [873, 243], [890, 240], [905, 250],
    [930, 253], [955, 255], [980, 254], [1000, 249], [1010, 254], [1012, 270], [1008, 290], [1006, 300], [1010, 330], [1012, 360], [1015, 390], [1018, 405], [1028, 425], [1038, 445], [1041, 465], [1039, 490],
    [1036, 515], [1036, 540], [1034, 560], [1026, 580], [1015, 595], [1000, 600], [980, 607], [965, 614], [948, 618], [930, 612], [912, 604], [895, 592], [880, 580], [855, 577], [835, 570], [822, 562], [815, 560],
    [800, 575], [790, 590], [780, 598], [770, 598], [766, 590], [772, 575], [785, 558], [797, 543], [806, 532], [800, 520], [790, 505], [778, 495], [780, 480], [775, 476], [750, 474], [730, 478], [715, 478],
    [710, 470], [716, 460], [735, 452], [752, 448], [752, 440], [750, 420], [750, 395], [752, 375], [758, 358], [765, 348], [755, 343], [735, 340], [710, 335], [700, 327], [703, 318], [720, 314], [745, 317],
    [765, 318], [775, 310], [778, 295], [776, 280], [774, 265], [768, 255], [755, 252], [742, 240], [730, 228], [722, 220]]);
  // the sand flats you can stand on, from the outer breakwaters round to the swimming beach
  const FLATS = ms([[262, 540], [290, 520], [420, 400], [550, 270], [680, 150], [775, 45], [835, 40], [985, 42], [990, 78], [835, 88], [815, 130], [830, 180], [880, 225], [940, 236], [1010, 233], [1040, 270],
    [1058, 330], [1075, 400], [1083, 470], [1080, 560], [1062, 620], [1030, 650], [960, 662], [920, 700], [918, 735], [800, 735], [740, 775], [700, 790], [668, 770], [680, 720], [700, 690], [680, 640], [655, 560],
    [675, 525], [720, 505], [700, 470], [670, 420], [660, 360], [640, 330], [600, 400], [560, 430], [520, 480], [480, 560], [455, 640], [440, 700], [400, 715], [350, 660], [270, 580]]);
  const SEAGRASS = ms([[722, 186], [708, 184], [676, 218], [630, 262], [560, 325], [500, 385], [440, 430], [385, 480], [345, 520], [331, 560], [338, 595], [375, 640], [410, 662], [438, 664], [442, 630], [438, 590], [452, 540], [470, 505], [520, 455],
    [575, 405], [610, 360], [645, 300], [668, 258], [700, 225]]);
  const WOODS = ms([[872, 312], [900, 306], [1004, 292], [1010, 330], [1010, 400], [997, 440], [1003, 460], [982, 482], [976, 512], [950, 545], [925, 560], [890, 565], [858, 556], [826, 545], [822, 500], [800, 480], [803, 432], [832, 415], [822, 395], [850, 378], [846, 345]]);
  const THICKET = ms([[790, 278], [815, 285], [815, 300], [862, 300], [872, 312], [846, 345], [850, 378], [815, 362], [800, 335], [782, 340], [770, 300]]);
  const FRONT = ms([[925, 282], [975, 278], [1000, 285], [1004, 298], [925, 304]]);   // (the hedge behind the dock's rocks)

  // rubble: breakwaters out on the flats, the walkable Y, the groins and the rock slope the dock crosses
  const rock = (pts, half, top, o = {}) => ({ pts: ms(pts), half: half * S, top, ...o });
  const ROCKS = [
    rock([[820, 62], [972, 62]], 9, 1.25, { name: 'north' }), rock([[694, 177], [803, 73]], 9, 1.25), rock([[564, 304], [671, 200]], 9, 1.25), rock([[434, 427], [543, 325]], 9, 1.25),
    rock([[299, 552], [411, 447]], 9, 1.25), rock([[293, 576], [404, 685]], 9, 1.25),
    rock([[688, 558], [757, 677]], 14, 1.7, { path: 1, y: 1 }), rock([[700, 760], [757, 677]], 13, 1.7, { path: 1, y: 1 }), rock([[757, 677], [903, 716]], 14, 1.7, { path: 1, y: 1 }),
    rock([[723, 215], [768, 254]], 4.5, 1.0, { groin: 1 }), rock([[703, 325], [758, 330]], 4.5, 1.0, { groin: 1 }), rock([[716, 468], [772, 458]], 4.5, 1.0, { groin: 1 }), rock([[772, 590], [808, 544]], 4.5, 1.0, { groin: 1 }),
    rock([[879, 250], [890, 252], [905, 261], [930, 266], [960, 267], [985, 263], [1002, 257]], 10, 1.35, { slope: 1 }),
  ];
  const DOCK = { main: ms([[897, 301], [972, 150]]), fingers: [[[942, 130], [998, 156]], [[952, 160], [988, 177]], [[934, 169], [970, 186]], [[938, 188], [974, 205]], [[928, 195], [957, 211]], [[924, 216], [948, 228]]].map(ms) };
  const WALKS = [[[897, 301], [868, 296], [845, 291]], [[897, 301], [906, 345], [891, 398], [905, 458], [944, 486], [984, 494]], [[891, 398], [834, 394], [807, 388]]].map(ms);
  const PLACES = { lookout: m([828, 274]), shade: m([803, 234]), pavilion: m([967, 571]), slideTop: m([991, 516]), slideEnd: m([929, 590]), helipad: m([785, 387]), tiki: m([972, 473]), dockEnd: m([963, 168]), y: m([757, 677]) };

  // ---- the fleet as drawn: [kind, x, y, heading] (r center console, w bowrider, p pontoon, c cruiser, s sailboat,
  // j jet ski, b paddleboard, k kayak); d: tied up at the dock
  const FLEET = `r 957 145 295 d;w 947 166 295 d;w 973 177 115 d;p 966 192 295 d;r 928 208 295 d;w 960 208 115 d;p 938 199 295 d;r 991 142 295 d;c 991 163 295 d;j 940 231 300 d
    c 881 154 15;c 890 201 35;r 886 180 55;p 977 243 40;p 1031 291 245;r 1046 304 270;p 1036 379 270;r 1064 394 255;p 1056 430 255;p 1062 448 255;r 1073 484 280;p 1067 494 285;r 1070 505 280;p 1060 525 265;r 1046 577 290;p 1042 590 300
    r 914 674 15;p 945 676 0;r 956 679 0;p 983 684 350;r 998 678 340;p 1025 677 330;p 1034 673 330;r 1061 661 330;p 960 719 20;p 976 726 10;r 1018 727 0;p 1028 728 345;w 1060 735 300;w 810 765 15;p 835 764 0;p 847 770 0;r 883 776 330;p 929 762 10;r 940 764 10;w 1015 769 0;w 1041 766 325;w 863 798 10;w 1071 803 320;w 1083 797 320
    w 1145 488 290;r 1182 470 330;c 1143 550 250;r 1162 390 270;w 1161 407 310;r 1167 590 50;p 1106 605 90;r 1181 613 95;w 1120 624 80;c 1131 671 280;r 1130 706 45;w 1137 742 0;w 1162 739 330;r 1172 731 300;w 1239 739 320;w 1217 768 10;r 1194 684 330;w 1203 676 320;p 1198 650 80;r 1225 650 40;w 1220 633 75;r 1247 632 25;w 1279 614 85;r 1285 582 290;w 1240 557 320;p 1247 540 90;c 1220 476 335;w 1182 832 300
    p 648 341 90;r 671 359 85;c 642 410 60;c 649 423 60;p 589 487 80;p 599 502 70;p 602 530 50;w 589 562 55;w 625 566 30;r 657 503 300;p 601 631 75;r 665 629 40;p 659 677 50;p 674 689 40;r 693 704 25;p 672 722 20;r 95 739 300
    s 150 825 330;s 1390 360 20;s 1320 640 340;s 470 130 60;s 200 330 80;s 1010 -60 100;s 700 -190 250;s 1500 820 10
    b 710 408 120;b 733 425 40;b 743 183 60;b 713 352 5;b 900 635 80;b 862 630 200;k 750 196 100;k 766 188 60;k 730 171 60;b 1100 470 30;k 1108 510 300;b 1090 590 10;j 1120 440 200;j 1135 590 40;j 640 560 100`
    .split(/[;\n]/).map(t => t.trim()).filter(Boolean).map(t => { const [k, x, y, h, d] = t.split(' '); const [wx, wz] = m([+x, +y]); return { kind: { r: 'runabout', w: 'bowrider', p: 'pontoon', c: 'cruiser', s: 'sailboat', j: 'jetski', b: 'paddleboard', k: 'kayak' }[k], x: wx, z: wz, h: h * Math.PI / 180, docked: !!d }; });
  // marker buoys: the swim-zone line off the beaches, and warning posts outside the breakwaters
  const BUOYS = ms([[1118, 228], [1097, 246], [1077, 263], [1114, 309], [1124, 373], [1128, 437], [1122, 505], [1117, 568], [1098, 640], [1088, 726], [985, 750], [775, 800], [640, 600], [65, 52], [1010, 60]]);
  const POSTS = (() => { const out = []; for (const r of ROCKS.slice(1, 6)) { const [a, b] = r.pts, L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L; for (let i = 0; i < 6; i++) { const t = (i + 0.5) / 6, s = nx * -100 + nz * -20 > 0 ? 1 : -1; out.push([a[0] + (b[0] - a[0]) * t + nx * s * 13, a[1] + (b[1] - a[1]) * t + nz * s * 13]); } } return out; })();

  // ---- geometry
  const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if (zi > z !== zj > z && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
  const segDist = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
  const lineDist = (x, z, P) => { let d = 1e9; for (let i = 1; i < P.length; i++) d = Math.min(d, segDist(x, z, P[i - 1], P[i])); return d; };
  const signed = (P, x, z) => { let d = 1e9; for (let i = 0, j = P.length - 1; i < P.length; j = i++) d = Math.min(d, segDist(x, z, P[j], P[i])); return inside(P, x, z) ? -d : d; };   // (minus inside)

  const h2 = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (h2(i, j) * (1 - a) + h2(i + 1, j) * a) * (1 - b) + (h2(i, j + 1) * (1 - a) + h2(i + 1, j + 1) * a) * b; };
  const fbm = (x, z) => noise(x, z) * 0.55 + noise(x * 2.1 + 9, z * 2.1) * 0.3 + noise(x * 4.3, z * 4.3 + 5) * 0.15;
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // ---- the ground on a 1 m grid, with what covers it: woods' litter, seagrass
  const BOX = { x0: -280, z0: -190, w: 430, d: 380 }, N = BOX.w + 1, M = BOX.d + 1;
  const H = new Float32Array(N * M), COVER = new Float32Array(N * M * 2);
  function groundAt(x, z) {
    const s = signed(SHORE, x, z) + (fbm(x / 7, z / 7) - 0.5) * 2.4;
    let h;
    if (s < 0) h = Math.min(1.75, -s * 0.12 + 0.02) + sm(8, 20, -s) * (fbm(x / 14, z / 14) - 0.4) * 1.1;
    else {
      const f = signed(FLATS, x, z) + (fbm(x / 18 + 40, z / 18) - 0.5) * 9;
      const shelf = -0.03 - 0.95 * (1 - Math.exp(-s / 24)) + (fbm(x / 10, z / 10 + 70) - 0.5) * 0.16;
      h = Math.min(shelf, shelf + (0 - Math.max(0, f)) * 0.17);
      if (f > 0) h = Math.max(-5.2, h - sm(0, 14, f) * 0.5);
    }
    // sand banked round the Y and the breakwaters
    for (const r of ROCKS) { const d = lineDist(x, z, r.pts) - r.half; if (d < 9) h = Math.max(h, (r.y ? 0.12 : r.groin || r.slope ? h : -0.35) - Math.max(0, d) * (r.y ? 0.1 : 0.12)); }
    return h;
  }
  // worked out once by tools/pine-key-ground.js (it takes seconds) and shipped as assets/ground.bin
  function compute() {
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      const x = BOX.x0 + i, z = BOX.z0 + j, k = j * N + i;
      H[k] = groundAt(x, z);
      const w = Math.min(signed(WOODS, x, z), signed(THICKET, x, z) + 2, signed(FRONT, x, z) + 1);
      COVER[k * 2] = 1 - sm(-5, 3.5, w + (fbm(x / 5, z / 5) - 0.5) * 9);
      COVER[k * 2 + 1] = (1 - sm(-4, 2, signed(SEAGRASS, x, z) + (fbm(x / 6, z / 6 + 30) - 0.5) * 7)) * sm(0.22, 0.45, fbm(x / 8 + 3, z / 8));
    }
  }
  async function load(base = 'assets/') {
    const buf = await Files.binary(base + 'ground.bin'), n = N * M, h = new Int16Array(buf, 0, n), c = new Uint8Array(buf, n * 2, n * 2);
    for (let i = 0; i < n; i++) H[i] = h[i] / 1000;
    for (let i = 0; i < n * 2; i++) COVER[i] = c[i] / 255;
  }
  function heightAt(x, z) {
    const u = x - BOX.x0, v = z - BOX.z0; if (u < 0 || v < 0 || u >= N - 1 || v >= M - 1) return -5.2;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * N + i;
    return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + N] * (1 - a) + H[k + N + 1] * a) * b;
  }
  const seeded = s => () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return { S, m, SHORE, FLATS, SEAGRASS, WOODS, THICKET, FRONT, ROCKS, DOCK, WALKS, PLACES, FLEET, BUOYS, POSTS, BOX, N, M, H, COVER, compute, load, heightAt, inside, signed, segDist, lineDist, noise, fbm, sm, seeded };
})();
