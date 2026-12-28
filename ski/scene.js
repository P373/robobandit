// The mountain scene: one picture of the day, built from layers (sky, falling weather, wind,
// snow depth, cover, surface and extras). skiScene(params) returns an SVG string.
(function () {
  'use strict';
  const MTN = 'M0 240 L0 178 L60 150 L110 112 L150 84 L182 58 L205 46 L228 62 L262 92 L300 118 L345 140 L400 158 L400 240 Z';
  const TREE = 'M0 -34 L9 -20 L5 -20 L12 -9 L7 -9 L14 0 L-14 0 L-7 -9 L-12 -9 L-5 -20 L-9 -20 Z';
  const f1 = (n) => Math.round(n * 10) / 10;
  let uidN = 0;

  window.skiScene = function (P, opts) {
    opts = opts || {};
    const sky = P.sky || 'clear', precip = P.precip || 'none', wind = P.wind || 'calm', temp = P.temp || 'cold';
    const depth = Math.max(0, P.depth || 0), fresh = P.fresh || 0, making = !!P.making, drips = !!P.drips;
    const surface = P.surface || 'groomed';
    const cover = depth <= 0 ? 0 : Math.max(0, Math.min(1, P.cover == null ? 1 : P.cover));
    const showStake = P.stake !== false;
    const uid = 'sc' + (++uidN);
    let seed = (P.seed || 3) * 9301 + 49297;
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    const R = (a, b) => a + rnd() * (b - a);
    const moving = opts.moving !== false;
    const anim = (s) => (moving ? s : '');
    const night = sky === 'night';
    const out = [];
    const o = (s) => out.push(s);

    // sky
    // terrain relief: Cranmore's face looks west over North Conway, so on the map you look east; the winter sun
    // crosses the southern sky, which is to the right, low (about 22° at noon in late December)
    const terrain = P.profile === 'cranmore' && (opts.relief === 'terrain' || opts.relief === 'data');
    // with P.sun ({az, alt}: degrees, azimuth from north), the sun sits where it really is in the sky: the view looks
    // east, so due east is the middle, south (noon) is toward the right, and it rises higher as alt grows
    const sun = terrain && P.sun ? P.sun : terrain ? { az: 180, alt: 22 } : null;
    const sunX = P.profile === 'cranmore' ? (sun ? Math.max(30, Math.min(370, 200 + (sun.az - 90) * 1.6)) : 120) : 330;
    const sunY = P.profile === 'cranmore' ? (sun ? Math.max(9, 68 - sun.alt * 2.5) : 16) : 50;
    // and the way a tree's shadow falls on the snow, in screen terms: away from the sun along the ground; the
    // ground recedes up the screen (east), so an afternoon sun from behind the viewer throws shadows uphill
    const shV = sun ? (() => { const a = sun.az * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a) * 0.5, l = Math.hypot(dx, dy) || 1, len = Math.max(1, Math.min(4.5, 0.9 / Math.tan(Math.max(4, sun.alt) * Math.PI / 180))); return [dx / l * len, dy / l * len]; })() : null;
    const skies = { bluebird: ['#1565c0', '#9fd4ff'], clear: ['#3f86d0', '#c3e2fb'], partly: ['#5b93c9', '#d3e4f2'], overcast: ['#8a96a3', '#cfd6dd'], storm: ['#5f6b78', '#a7b1bb'], fog: ['#b7bfc7', '#e4e8eb'], night: ['#08162e', '#2c4470'] };
    let [skyTop, skyBot] = skies[sky] || skies.clear;
    if (temp === 'warm' && /bluebird|clear|partly/.test(sky)) skyBot = '#ffe3bf';
    const sunGlow = temp === 'warm' ? '#ffcf7a' : '#fff3c4';
    const groundTop = temp === 'arctic' || temp === 'cold' ? '#7f7a63' : '#7c7350', groundBot = temp === 'warm' || temp === 'mild' ? '#5d7a3e' : '#56653f';
    o(`<defs><linearGradient id="${uid}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${skyTop}"/><stop offset="1" stop-color="${skyBot}"/></linearGradient>
<linearGradient id="${uid}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${groundTop}"/><stop offset="1" stop-color="${groundBot}"/></linearGradient>
<radialGradient id="${uid}l"><stop offset="0" stop-color="${sunGlow}" stop-opacity=".75"/><stop offset="1" stop-color="${sunGlow}" stop-opacity="0"/></radialGradient>
<radialGradient id="${uid}f" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#eaf6ff" stop-opacity=".85"/></radialGradient>
<clipPath id="${uid}m"><path d="${MTN}"/></clipPath></defs>
<rect width="400" height="240" fill="url(#${uid}s)"/>`);
    if (night) for (let i = 0; i < 26; i++) o(`<circle cx="${f1(R(0, 400))}" cy="${f1(R(0, 90))}" r="${f1(R(0.5, 1.3))}" fill="#fff" opacity="${f1(R(0.4, 1))}"/>`);
    if (/bluebird|clear|partly/.test(sky)) o(`<circle cx="${sunX}" cy="${sunY}" r="${temp === 'warm' ? 70 : 46}" fill="url(#${uid}l)"/><circle cx="${sunX}" cy="${sunY}" r="${P.profile === 'cranmore' ? 12 : 17}" fill="${temp === 'warm' ? '#ffd166' : '#ffe08a'}"/>`);
    if (night) o(`<circle cx="${sunX - 10}" cy="${sunY - 6}" r="13" fill="#f4f1e4"/><circle cx="${sunX - 4}" cy="${sunY - 10}" r="12" fill="${skyTop}"/>`);
    const cloudN = sky === 'partly' ? 3 : sky === 'overcast' || sky === 'storm' ? 6 : sky === 'fog' ? 2 : 0;
    const cFill = sky === 'storm' ? '#7d8894' : sky === 'overcast' ? '#aeb8c2' : '#fff';
    for (let i = 0; i < cloudN; i++) {
      const x = R(-20, 400), y = sky === 'partly' ? R(22, 70) : R(10, 50), rx = R(28, 60);
      o(`<g fill="${cFill}" opacity="${sky === 'partly' ? 0.95 : 0.9}"><ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rx)}" ry="${f1(rx * 0.32)}"/><ellipse cx="${f1(x + rx * 0.5)}" cy="${f1(y - rx * 0.18)}" rx="${f1(rx * 0.55)}" ry="${f1(rx * 0.3)}"/>${anim(`<animateTransform attributeName="transform" type="translate" values="0 0;${R(12, 30).toFixed(0)} 0;0 0" dur="${R(16, 30).toFixed(1)}s" repeatCount="indefinite"/>`)}</g>`);
    }
    const snowFill = { powder: '#fff', groomed: '#f3f7fb', ice: '#cfdde8', slush: '#e9e3d4', bare: '#f3f7fb' }[surface] || '#f3f7fb';
    let snowline = 46 + Math.max(0.04, cover) * 200;
    const caps = fresh >= 1 || (surface === 'powder' && cover > 0.8) || precip === 'heavy snow';
    const iced = precip === 'freezing rain' || surface === 'ice';
    const bend = wind === 'strong';
    const treeFill = night ? '#1d3b2c' : sky === 'fog' ? '#5d7464' : '#2f5d3f';
    const farFill = night ? '#33476b' : sky === 'fog' ? '#c3cad1' : /storm|overcast/.test(sky) ? '#8794a2' : '#7f9bb8';
    const tree = (x, y, s) => o(`<g transform="translate(${x} ${y}) scale(${s})${bend ? ' skewX(-8)' : ''}">${bend && moving ? '<animateTransform attributeName="transform" type="skewX" values="-6;-12;-6" dur="1.6s" additive="sum" repeatCount="indefinite"/>' : ''}<rect x="-1.6" y="-3" width="3.2" height="6" fill="#4a3728"/><path d="${TREE}" fill="${treeFill}"${iced ? ' stroke="#e8f6ff" stroke-width="1.2"' : ''}/>`
      + (fresh >= 6 ? `<path d="${TREE}" fill="#fff" opacity=".45"/>` : '')
      + (caps ? '<path d="M0 -34 L5 -26 L-5 -26 Z M-7 -18 L-3 -15 L3 -16 L7 -18 L5 -20 L-5 -20 Z M-10 -7 L-4 -5 L4 -6 L10 -7 L7 -9 L-7 -9 Z" fill="#fff"/>' : '')
      + (iced ? '<path d="M-11 0 L-10 4 M-5 0 L-4.5 5 M2 0 L2.5 4 M9 0 L9.5 5 M-8 -9 L-7.5 -6 M6 -9 L6.5 -5.5" stroke="#e3f4ff" stroke-width="1" stroke-linecap="round"/>' : '') + '</g>');
    const gun = (x, y, gi) => {
      o(`<path d="M${x + 1} ${y + 8} L${x + 1} ${y + 2} L${x + 5} ${y - 1}" fill="none" stroke="#3e4c59" stroke-width="1.4" stroke-linecap="round"/>`);
      for (let k = 0; k < 4; k++) o(`<circle cx="${x + 6 + k * 6}" cy="${y - 3 - k * 3}" r="${f1(3 + k * 2.2)}" fill="#fff" opacity="${f1(0.75 - k * 0.15)}">${anim(`<animate attributeName="opacity" values="0;.9;0" dur="2.4s" begin="-${(gi * 0.7 + k * 0.6).toFixed(1)}s" repeatCount="indefinite"/><animateTransform attributeName="transform" type="translate" values="0 0;${10 + k * 4} -${6 + k * 3}" dur="2.4s" begin="-${(gi * 0.7 + k * 0.6).toFixed(1)}s" repeatCount="indefinite"/>`)}</circle>`);
    };
    let peakX = 205, peakY = 46;
    if (P.profile === 'cranmore') {
      peakX = 217; peakY = 34; snowline = 230;
      cranmore();
    } else {
    // far ridge
    o(`<path d="M0 240 L0 150 L50 128 L95 104 L130 118 L170 96 L210 82 L260 100 L300 86 L345 108 L400 98 L400 240 Z" fill="${farFill}"/>`);
    if (depth > 0 && cover > 0.15) o(`<path d="M95 104 L113 112 L122 110 L130 118 L150 106 L170 96 L190 92 L210 82 L235 92 L260 100 L280 94 L300 86 L322 98 L345 108 L360 104 L400 98 L400 112 L345 122 L300 104 L260 114 L210 98 L170 110 L130 128 L95 116 L50 140 L50 128 Z" fill="${night ? '#c8d4e6' : '#eef4fa'}" opacity=".9"/>`);
    // the mountain, its snow and trails
    o(`<path d="${MTN}" fill="url(#${uid}g)"/><g clip-path="url(#${uid}m)">`);
    if (cover > 0) {
      let d = 'M0 0 L400 0 ';
      for (let x = 400; x >= 0; x -= 20) d += `L${x} ${f1(snowline + R(-9, 9))} `;
      o(`<path d="${d}Z" fill="${snowFill}"/>`);
    }
    if (cover > 0 && (surface === 'slush' || surface === 'bare') && cover < 0.9) for (let i = 0; i < 9; i++) o(`<ellipse cx="${f1(R(60, 340))}" cy="${f1(R(snowline - 40, snowline - 4))}" rx="${f1(R(6, 16))}" ry="${f1(R(2, 5))}" fill="${i % 3 ? '#8a7f5f' : '#6c7f48'}"/>`);
    if (surface === 'slush' && cover >= 0.9) for (let i = 0; i < 7; i++) o(`<ellipse cx="${f1(R(60, 340))}" cy="${f1(R(110, 220))}" rx="${f1(R(6, 14))}" ry="${f1(R(2, 4))}" fill="#cfc4ab"/>`);
    if (depth > 0) {
      const trailFill = cover < 0.98 ? (surface === 'ice' ? '#c3d4e2' : surface === 'slush' ? '#e2dac7' : '#f7fafc') : snowFill;
      [['M203 50 C 192 110, 172 165, 150 240', 11, 5], ['M214 56 C 236 120, 252 172, 272 240', 10, 4.5], ['M192 62 C 160 120, 122 170, 96 240', 7, 3]].forEach(([d, w, cw]) => {
        o(`<path d="${d}" fill="none" stroke="${trailFill}" stroke-width="${w}" stroke-linecap="round"/>`);
        if (surface === 'groomed') o(`<path d="${d}" fill="none" stroke="#c9d6e3" stroke-width="${cw}" stroke-dasharray="1.2 2.2" stroke-linecap="round" opacity=".8"/>`);
      });
    }
    if (surface === 'ice') ['M120 150 L160 128', 'M230 120 L268 140', 'M150 200 L190 178', 'M250 190 L292 210', 'M70 190 L104 172'].forEach((d) => o(`<path d="${d}" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".85"/>`));
    o('</g>');
    if (making) [[176, 128], [236, 150], [128, 186]].forEach(([x, y], gi) => gun(x, y, gi));
    [[30, 214, 1.15], [56, 196, 0.9], [88, 178, 0.75], [118, 206, 1], [128, 150, 0.6], [244, 132, 0.6], [300, 158, 0.75], [338, 170, 0.7], [292, 214, 0.95], [12, 196, 0.8], [232, 210, 0.9]].forEach(([x, y, sc]) => tree(x, y, sc));
    }
    // puddles
    if ((surface === 'slush' || precip === 'rain' || drips) && depth < 30) for (let i = 0; i < 3; i++) {
      const x = f1(R(40, 300)), y = f1(R(226, 236)), rx = f1(R(10, 18)), b = R(0, 1.8).toFixed(2);
      o(`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="3" fill="#8fb3c9" opacity=".8"/><ellipse cx="${x}" cy="${y}" rx="3" ry="1" fill="none" stroke="#e6f2f8" stroke-width=".8">${anim(`<animate attributeName="rx" values="2;${rx}" dur="1.8s" begin="-${b}s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;0" dur="1.8s" begin="-${b}s" repeatCount="indefinite"/>`)}</ellipse>`);
    }
    // the snow stake and the bank: depth in inches, 1.5 units each
    const pxIn = P.profile === 'cranmore' ? 1.15 : 1.5, bankH = Math.min(110, depth * (P.profile === 'cranmore' ? 0.45 : pxIn));
    const sk = opts.stakeScale || 1, skT = sk === 1 ? '' : ` transform="translate(376 240) scale(${sk}) translate(-376 -240)"`;
    if (showStake) {
      o(`<g${skT}>`);
      o(`<rect x="366" y="${f1(240 - 72 * pxIn - 6)}" width="10" height="${f1(72 * pxIn + 6)}" fill="#fff" stroke="#9aa5b1" stroke-width=".6"/>`);
      for (let i = 0; i < 72; i += 12) o(`<rect x="366" y="${f1(240 - (i + 6) * pxIn)}" width="10" height="${f1(6 * pxIn)}" fill="#d64545"/>`);
      for (let i = 12; i <= 72; i += 12) o(`<text x="362" y="${f1(240 - i * pxIn + 3)}" text-anchor="end" font-size="9" font-weight="700" font-family="Inter,system-ui,sans-serif" fill="${night ? '#dfe7f2' : '#102a43'}" stroke="${night ? '#102a43' : 'rgba(255,255,255,.85)'}" stroke-width="2.4" paint-order="stroke">${i}</text>`);
      o('</g>');
    }
    if (depth > 0) {
      const top = 240 - bankH;
      let d = `M0 240 L0 ${f1(top + 4)} `;
      for (let x = 0; x <= 400; x += 25) d += `Q ${x + 12.5} ${f1(top + R(-4, 4))} ${x + 25} ${f1(top + R(-1, 3))} `;
      o(`<path d="${d}L400 240 Z" fill="${surface === 'slush' ? '#ece6d8' : surface === 'ice' ? '#dbe7f0' : '#fff'}"/>`);
      if (surface === 'powder') for (let i = 0; i < 9; i++) o(`<ellipse cx="${f1(R(10, 350))}" cy="${f1(top + R(-1, 3))}" rx="${f1(R(14, 30))}" ry="${f1(R(6, 10))}" fill="#fff"/>`);
    }
    if (drips) for (let i = 0; i < 10; i++) {
      const x = R(70, 340), y = Math.min(232, snowline + R(-6, 6)), du = R(1.2, 2.2).toFixed(2), b = R(0, 2).toFixed(2);
      o(`<circle cx="${f1(x)}" cy="${f1(y)}" r="1.5" fill="#7fb2d6">${anim(`<animate attributeName="cy" values="${f1(y)};${f1(y + 16)}" dur="${du}s" begin="-${b}s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;1;0" dur="${du}s" begin="-${b}s" repeatCount="indefinite"/>`)}</circle>`);
    }
    if ((surface === 'powder' || temp === 'arctic' || sky === 'bluebird') && depth > 0 && precip === 'none') for (let i = 0; i < 14; i++) {
      const x = R(40, 360), y = R(Math.max(70, 240 - bankH - 60), 236), s = R(1.5, 3);
      o(`<path d="M${f1(x)} ${f1(y - s)} L${f1(x + s * 0.3)} ${f1(y - s * 0.3)} L${f1(x + s)} ${f1(y)} L${f1(x + s * 0.3)} ${f1(y + s * 0.3)} L${f1(x)} ${f1(y + s)} L${f1(x - s * 0.3)} ${f1(y + s * 0.3)} L${f1(x - s)} ${f1(y)} L${f1(x - s * 0.3)} ${f1(y - s * 0.3)} Z" fill="#fff" opacity="${moving ? 0 : 0.9}">${anim(`<animate attributeName="opacity" values="0;1;0" dur="${R(1.6, 3.4).toFixed(2)}s" begin="-${R(0, 3).toFixed(2)}s" repeatCount="indefinite"/>`)}</path>`);
    }
    if (wind === 'strong' && depth > 0) for (let i = 0; i < 8; i++) o(`<ellipse cx="${peakX + i * 8}" cy="${peakY - i * 2}" rx="${12 + i * 6}" ry="${f1(5 + i * 1.5)}" fill="#fff" opacity="${f1(0.85 - i * 0.08)}">${anim(`<animateTransform attributeName="transform" type="translate" values="0 0;${40 + i * 12} -${4 + i}" dur="${(2.2 + i * 0.2).toFixed(1)}s" begin="-${(i * 0.35).toFixed(2)}s" repeatCount="indefinite"/><animate attributeName="opacity" values=".2;.95;0" dur="${(2.2 + i * 0.2).toFixed(1)}s" begin="-${(i * 0.35).toFixed(2)}s" repeatCount="indefinite"/>`)}</ellipse>`);
    if (sky === 'fog') for (let i = 0; i < 6; i++) o(`<ellipse cx="${f1(R(0, 400))}" cy="${f1(R(90, 200))}" rx="${f1(R(90, 160))}" ry="${f1(R(10, 20))}" fill="#eef2f5" opacity="${f1(R(0.45, 0.7))}">${anim(`<animateTransform attributeName="transform" type="translate" values="0 0;${R(20, 40).toFixed(0)} 0;0 0" dur="${R(14, 24).toFixed(1)}s" repeatCount="indefinite"/>`)}</ellipse>`);
    // falling weather
    const drift = wind === 'strong' ? 140 : wind === 'breezy' ? 50 : 14;
    const nF = precip === 'heavy snow' ? 110 : precip === 'light snow' ? 45 : precip === 'mix' ? 30 : 0;
    for (let i = 0; i < nF; i++) {
      const du = precip === 'heavy snow' ? R(2.2, 4.2) : R(4, 8);
      o(`<circle cx="${f1(R(-drift, 400))}" cy="${f1(R(-10, 240))}" r="${f1(precip === 'heavy snow' ? R(1.2, 2.8) : R(0.8, 2))}" fill="#fff" opacity="${f1(R(0.7, 1))}">${anim(`<animateTransform attributeName="transform" type="translate" values="0 -250;${drift} 10" dur="${du.toFixed(2)}s" begin="-${R(0, du).toFixed(2)}s" repeatCount="indefinite"/>`)}</circle>`);
    }
    const nD = precip === 'rain' ? 80 : precip === 'freezing rain' ? 70 : precip === 'mix' ? 40 : 0;
    for (let i = 0; i < nD; i++) {
      const x = R(-20, 410), y = R(-10, 240), du = R(0.5, 0.9);
      o(`<line x1="${f1(x)}" y1="${f1(y)}" x2="${f1(x - 2.5)}" y2="${f1(y + 11)}" stroke="${precip === 'freezing rain' ? '#e3f2ff' : '#d4e6f5'}" stroke-width="1.1" stroke-linecap="round" opacity=".75">${anim(`<animateTransform attributeName="transform" type="translate" values="0 -250;-14 10" dur="${du.toFixed(2)}s" begin="-${R(0, du).toFixed(2)}s" repeatCount="indefinite"/>`)}</line>`);
    }
    if (wind !== 'calm') for (let i = 0; i < (wind === 'strong' ? 9 : 4); i++) {
      const x = R(-60, 300), y = R(30, 200), l = R(30, 60), du = R(1.4, 2.6).toFixed(2), b = R(0, 2.6).toFixed(2);
      o(`<path d="M${f1(x)} ${f1(y)} q ${f1(l / 2)} -4 ${f1(l)} 0" fill="none" stroke="${night ? '#dfe7f2' : '#52606d'}" stroke-width="1.4" stroke-linecap="round" opacity=".7">${anim(`<animateTransform attributeName="transform" type="translate" values="0 0;${wind === 'strong' ? 160 : 90} 0" dur="${du}s" begin="-${b}s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;.8;0" dur="${du}s" begin="-${b}s" repeatCount="indefinite"/>`)}</path>`);
    }
    if (showStake) {
      const tagY = Math.max(8, 240 - bankH - 22), tx = 376 - (376 - 300) * sk;
      o(`<rect x="${f1(tx - 20)}" y="${f1(tagY)}" width="40" height="16" rx="4" fill="#102a43" opacity=".88"/><text x="${f1(tx)}" y="${f1(tagY + 11.5)}" text-anchor="middle" font-size="10" font-weight="700" font-family="Inter,system-ui,sans-serif" fill="#fff">${depth > 0 ? Math.round(depth) + '″' : 'bare'}</text>`);
    }
    if (temp === 'arctic') o(`<rect width="400" height="240" fill="url(#${uid}f)"/>`);
    const tint = temp === 'warm' ? ['#ffb347', 0.08] : temp === 'arctic' ? ['#8fc8ff', 0.14] : sky === 'storm' ? ['#4b5563', 0.12] : null;
    if (tint) o(`<rect width="400" height="240" fill="${tint[0]}" opacity="${tint[1]}"/>`);

    // Cranmore in the trail map's view: the Meister Hut on top, Cranmore's summit dome and Black Cap
    // behind, the long blue trails off to the left, the steep cuts down the middle, the wide open lower
    // slopes and the beginner trails to the right, all through a pink-and-lilac winter hardwood forest.
    // Points are in trail-map units (1600 × 1250), mapped onto the 400 × 240 scene.
    // Trails and lifts are named, so each can show the report's own open or closed.
    function cranmore() {
      const M = ([x, y]) => [x / 4, 15 + (y - 80) * 0.177];
      const line = (pts) => {   // a smooth path through map points
        const p = pts.map(M);
        let d = `M${f1(p[0][0])} ${f1(p[0][1])}`;
        for (let i = 0; i < p.length - 1; i++) {
          const p0 = p[i - 1] || p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] || p2;
          d += ` C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])} ${f1(p2[1])}`;
        }
        return d;
      };
      const poly = (pts) => 'M' + pts.map(M).map((p) => `${f1(p[0])} ${f1(p[1])}`).join(' L') + ' Z';
      const winter = depth > 0, warm = temp === 'warm';
      const stat = (list) => { const m = {}; (list || []).forEach((x) => { m[String(x.name).toLowerCase()] = x.status; }); return m; };
      const trailStat = stat(P.trails), liftStat = stat(P.lifts), hits = [];
      const tip = (k, name, st) => `data-k="${k}" data-n="${name.replace(/"/g, '&quot;')}" data-s="${st || ''}"`;
      // palette: the map's pink-and-lilac hardwoods in winter, browns when bare, greens in summer
      const pal = night ? { far: ['#3b4a70', '#31406a'], base: ['#4b4768', '#3d3a5a'], dots: ['#6d6690', '#5b5880', '#7e7aa3', '#9b97bd'], snow: '#c9d3ea', fir: '#173326' }
        : !winter ? (warm ? { far: ['#9fb3a0', '#8aa58e'], base: ['#6f8a4c', '#5c7a3f'], dots: ['#7d9852', '#5f7f3f', '#8fa65c', '#4f6b36'], snow: '#e9efe4', fir: '#2b4a2f' }
          : { far: ['#b7b3bd', '#a5a3b2'], base: ['#9a8778', '#857565'], dots: ['#a48f80', '#8c7a6b', '#b29f91', '#7b6e66'], snow: '#ece8e4', fir: '#2c4a35' })
        : sky === 'fog' ? { far: ['#dfe2e8', '#d5d9e0'], base: ['#d6c9d6', '#c9bccb'], dots: ['#cdb7c9', '#c0b3cc', '#d8c8d6', '#b7c0d4'], snow: '#f3f5f8', fir: '#5d7464' }
          : { far: ['#e4d3e2', '#c9cbe2'], base: ['#d9b3c8', '#c3a1bf'], dots: ['#e6b9cf', '#c992b5', '#b39bcb', '#94acd3', '#f4e3ee', '#a983ad'], snow: snowFill, fir: '#1f4d3a' };
      // the data-drawn mountain: USGS elevation seen from the west, OpenStreetMap's trails and lifts on it,
      // the forest and its light and shadow baked into one image; the trails and lifts drawn live from the report
      const DD = opts.relief === 'data' && window.CRANMORE_DATA;
      if (DD) {
        const winter = depth > 0;
        const known = DD.trails.some((t) => trailStat[t.n.toLowerCase()]);
        const isOpen = (n) => (known ? trailStat[n.toLowerCase()] === 'open' : winter && cover > 0.3);
        const openC = surface === 'ice' ? '#dfe9f2' : surface === 'slush' ? '#efe7d6' : '#fbfcff';
        const closedC = winter ? (night ? '#6f6a90' : '#c9b9cf') : warm ? '#8fa06a' : '#a8978a';
        const ground = night ? '#5d6488' : winter ? '#eef0f6' : warm ? '#7b8f55' : '#a08c7a';
        // zoomed in a little and set right of centre, clear of the answer card at the top left
        o('<g transform="translate(-2 -26) scale(1.2)">');
        o(`<path d="M0 240 L${DD.sky.map(([x, y]) => `${x} ${y}`).join(' L')} L400 240 Z" fill="${ground}"/>`);
        o(`<image href="cranmore-terrain.webp" x="0" y="0" width="400" height="240" preserveAspectRatio="none"${night ? ' opacity=".75"' : ''}/>`);
        // segments of each trail that are in view (a ridge can hide part of one)
        const segs = (p) => { const out = []; let cur = []; p.forEach((q) => { if (q[2]) cur.push(q); else { if (cur.length > 1) out.push(cur); cur = []; } }); if (cur.length > 1) out.push(cur); return out; };
        const pathD = (pts) => 'M' + pts.map((q) => `${q[0]} ${q[1]}`).join(' L');
        const reach = (start, g) => { const seen = new Set([start]), q = [start]; while (q.length) { const x = q.shift(); (g[x] || []).forEach((y) => { if (!seen.has(y) && isOpen(y)) { seen.add(y); q.push(y); } }); } return seen; };
        const up = {}; Object.entries(DD.down).forEach(([a, bs]) => bs.forEach((b) => (up[b] = up[b] || []).push(a)));
        const hl = [];
        const draw = (t, open) => segs(t.p).forEach((sg) => {
          const w = Math.min(2.6, Math.max(0.6, 0.55 * sg.reduce((a, q) => a + q[3], 0) / sg.length)), d = pathD(sg);
          if (t.d === 'freestyle') { o(open ? `<path d="${d}" fill="none" stroke="${openC}" stroke-width="${f1(w + 0.8)}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#f08a24" stroke-width="${f1(Math.max(0.7, w * 0.45))}" stroke-linecap="round"/>` : `<path d="${d}" fill="none" stroke="#e7a86c" stroke-width="${f1(w * 0.6)}" stroke-linecap="round" opacity=".55"/>`); }
          else if (t.g) { if (open) o(`<path d="${d}" fill="none" stroke="${openC}" stroke-width="${f1(w)}" stroke-dasharray=".6 1.4" stroke-linecap="round" opacity=".9"/>`); }
          else if (open) o(`<path d="${d}" fill="none" stroke="#8d93c4" stroke-width="${f1(w + 0.6)}" stroke-linecap="round" stroke-linejoin="round" opacity=".35" transform="translate(.35 .3)"/><path d="${d}" fill="none" stroke="${openC}" stroke-width="${f1(w)}" stroke-linecap="round" stroke-linejoin="round"/>`);
          else o(`<path d="${d}" fill="none" stroke="${closedC}" stroke-width="${f1(w * 0.7)}" stroke-linecap="round" stroke-linejoin="round" opacity="${winter ? 0.6 : 0.5}"/>`);
          hl.push(`<path class="hl" opacity="0" data-hl="${t.n.replace(/"/g, '&quot;')}" d="${d}" fill="none" stroke="#ffd84d" stroke-width="${f1(w + 1.4)}" stroke-linecap="round" stroke-linejoin="round"/>`);
          const path = [...new Set([...reach(t.n, DD.down), ...reach(t.n, up)])].join('|').replace(/"/g, '&quot;');
          hits.push(`<path d="${d}" fill="none" stroke="#000" stroke-opacity="0" stroke-width="${f1(Math.max(4, w + 2))}" pointer-events="stroke" ${tip('trail', t.n, trailStat[t.n.toLowerCase()])} data-path="${path}"/>`);
        });
        DD.trails.filter((t) => !isOpen(t.n)).forEach((t) => draw(t, false));
        DD.trails.filter((t) => isOpen(t.n)).forEach((t) => draw(t, true));
        // a quiet difficulty mark at the top of each open trail: circle, square, diamond, as on the trail map
        DD.trails.filter((t) => isOpen(t.n) && !t.g && t.d !== 'freestyle').forEach((t) => {
          const q = t.p.find((x) => x[2]); if (!q) return;
          const x = q[0], y = q[1] + 1.6, r = 1.05;
          o(t.d === 'advanced' || t.d === 'expert' ? `<path d="M${f1(x)} ${f1(y - r * 1.3)} L${f1(x + r * 1.3)} ${f1(y)} L${f1(x)} ${f1(y + r * 1.3)} L${f1(x - r * 1.3)} ${f1(y)} Z" fill="#1f2933" stroke="#fff" stroke-width=".35"/>`
            : t.d === 'intermediate' ? `<rect x="${f1(x - r)}" y="${f1(y - r)}" width="${f1(r * 2)}" height="${f1(r * 2)}" fill="#2463c5" stroke="#fff" stroke-width=".35"/>`
              : `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="#2b9a3e" stroke="#fff" stroke-width=".35"/>`);
        });
        o(`<g class="hl-layer">${hl.join('')}</g>`);
        // buildings from OpenStreetMap: walls and a pitched roof, snow on it in winter, lit windows
        const roof = winter ? '#f6f7fb' : '#55606e';
        DD.blds.filter((b) => b.v).sort((a, b) => a.y - b.y).forEach((b) => {
          const w = Math.max(2.2, b.x1 - b.x0), h = Math.max(1.6, b.h * 1.4), x = b.x0, y = b.y - (b.y - b.yt) * 0.35;
          o(`<rect x="${f1(x)}" y="${f1(y - h)}" width="${f1(w)}" height="${f1(h)}" fill="#8a5a3c"/><path d="M${f1(x - 0.5)} ${f1(y - h + 0.3)} L${f1(x + w * 0.5)} ${f1(y - h - h * 0.6)} L${f1(x + w + 0.5)} ${f1(y - h + 0.3)} Z" fill="${roof}" stroke="#3e4c59" stroke-width=".3"/>`);
          if (w > 3.5) { let d = ''; for (let wx = x + 0.8; wx < x + w - 1; wx += 1.8) d += `M${f1(wx)} ${f1(y - h * 0.6)}h.9v.8h-.9Z`; o(`<path d="${d}" fill="#ffe7a3" opacity="${night ? 1 : 0.8}"/>`); }
        });
        // the summit's Meister Hut at the top of the Skimobile, the mid lodge at the top of the South Quad
        const hut = (q) => o(`<rect x="${f1(q[0] - 2.2)}" y="${f1(q[1] - 2.6)}" width="4.4" height="2.6" fill="#7b4b2a"/><path d="M${f1(q[0] - 2.9)} ${f1(q[1] - 2.4)} L${f1(q[0])} ${f1(q[1] - 4.6)} L${f1(q[0] + 2.9)} ${f1(q[1] - 2.4)} Z" fill="${roof}" stroke="#3e4c59" stroke-width=".3"/><rect x="${f1(q[0] + 3.2)}" y="${f1(q[1] - 5.4)}" width="2.4" height="2.4" fill="#fff" stroke="#c81e1e" stroke-width=".3"/><path d="M${f1(q[0] + 4.4)} ${f1(q[1] - 5)} v1.6 M${f1(q[0] + 3.6)} ${f1(q[1] - 4.2)} h1.6" stroke="#c81e1e" stroke-width=".5"/>`);
        ['Skimobile Express', 'South Quad'].forEach((n) => { const l = DD.lifts.find((x) => x.n === n); if (l) { const q = l.p[l.p.length - 1]; hut([q[0] + (n === 'South Quad' ? 3.5 : -3.5), q[1] + 0.6]); } });
        // lifts, with chairs riding the open ones and the label on the line
        const labels = [];
        DD.lifts.forEach((l) => {
          const st = liftStat[l.n.toLowerCase()], on = st === 'open', carpet = l.k === 'magic_carpet';
          const col = st ? (on ? '#2b9a3e' : '#b5706c') : '#7b8794', d = pathD(l.p);
          o(`<path d="${d}" fill="none" stroke="#fff" stroke-width="${carpet ? 2.6 : 2.2}" stroke-linecap="round" opacity=".6"/><path d="${d}" fill="none" stroke="${col}" stroke-width="${carpet ? 1.6 : 1.3}" stroke-linecap="round"/>`);
          o(`<path class="hl" opacity="0" data-hl="${l.n}" d="${d}" fill="none" stroke="#ffd84d" stroke-width="4.5" stroke-linecap="round"/>`);
          hits.push(`<path d="${d}" fill="none" stroke="#000" stroke-opacity="0" stroke-width="6" pointer-events="stroke" ${tip('lift', l.n, st)} data-path="${l.n}"/>`);
          if (carpet) return;
          const a = l.p[0], b = l.p[l.p.length - 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(3, Math.round(len / 10)), dur = (len / 8).toFixed(1);
          const chair = '<path d="M0 0 L0 2 M-1 2 L1 2 L1 1.1" fill="none" stroke="#1f2a44" stroke-width=".6" stroke-linecap="round"/>';
          for (let k = 0; k < n; k++) {
            const t = (k + 0.5) / n;
            if (on && moving) o(`<g>${chair}<animateMotion path="${d}" dur="${dur}s" begin="-${(t * dur).toFixed(2)}s" repeatCount="indefinite"/></g>`);
            else { const q = l.p[Math.min(l.p.length - 1, Math.round(t * (l.p.length - 1)))]; o(`<g transform="translate(${q[0]} ${q[1]})">${chair}</g>`); }
          }
          const q = l.p[Math.round((l.p.length - 1) * ({ 'Lookout Triple': 0.34, 'Skimobile Express': 0.62, 'South Quad': 0.45, 'C-More Double': 0.45 }[l.n] || 0.55))] || a, label = l.n.replace(/ (Express|Triple|Double|Quad)$/, (m0) => (/Quad/.test(m0) ? ' Quad' : ''));
          labels.push({ x: q[0], y: q[1], label, on, st, name: l.n });
        });
        // trail names, set along the slope like a trail map's lettering, closed ones fainter; hidden on phones
        const placed = [];
        DD.trails.filter((t) => !t.g).sort((a, b) => isOpen(b.n) - isOpen(a.n)).forEach((t) => {
          const op = isOpen(t.n);
          const sg = segs(t.p).sort((a, b) => b.length - a.length)[0]; if (!sg || sg.length < 6) return;
          const len = sg.reduce((a, q, i) => a + (i ? Math.hypot(q[0] - sg[i - 1][0], q[1] - sg[i - 1][1]) : 0), 0), fs = 3.1;
          if (len < t.n.length * fs * 0.62 + 6) return;
          const nearLift = (x, y) => DD.lifts.some((l) => l.p.some((r) => Math.hypot(r[0] - x, r[1] - y) < 4));
          const half = t.n.length * 0.85; let hx = half, hy = 1.6; const free = (x, y) => !placed.some((p) => Math.abs(p[0] - x) < p[2] + hx + 1.5 && Math.abs(p[1] - y) < p[3] + hy + 1.5) && !labels.some((l) => Math.abs(l.x - x) < l.label.length * 1.6 + 10 && Math.abs(l.y - y) < 9) && !nearLift(x, y);
          // try the middle of the trail first, then nearer its ends, and beside a lift that runs over it
          let i, lx, ly;
          for (const f of [0.45, 0.3, 0.6, 0.2, 0.75]) {
            const k = Math.floor(sg.length * f), x = sg[k][0], y = sg[k][1], p0 = sg[Math.max(0, k - 2)], p1 = sg[Math.min(sg.length - 1, k + 2)], an = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
            hx = half * Math.abs(Math.cos(an)) + 1.6 * Math.abs(Math.sin(an)); hy = half * Math.abs(Math.sin(an)) + 1.6 * Math.abs(Math.cos(an));
            const dx = [0, -6, 6].find((d) => free(x + d, y));
            if (dx !== undefined) { i = k; lx = x + dx; ly = y; break; }
          }
          if (i === undefined) return;
          const a = sg[Math.max(0, i - 2)], b = sg[Math.min(sg.length - 1, i + 2)];
          placed.push([lx, ly, hx, hy]);
          let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
          o(`<text class="tlabel" x="${f1(lx)}" y="${f1(ly)}" transform="rotate(${f1(ang)} ${f1(lx)} ${f1(ly)})" text-anchor="middle" dy="-1.6" font-family="Inter,system-ui,sans-serif" font-size="${fs}" font-weight="${op ? 600 : 500}" fill="${op ? '#243b53' : '#7b6f86'}" stroke="#fff" stroke-width=".9" paint-order="stroke" stroke-linejoin="round" pointer-events="none">${t.n.replace(/&/g, '&amp;')}</text>`);
        });
        labels.forEach((l) => {
          const wName = l.label.length * 2.6, cx = l.x - wName / 2 - 1.6, cy = l.y - 1.4;
          const badge = `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="2.3" fill="${l.on ? '#2b9a3e' : '#b5706c'}" stroke="#fff" stroke-width=".5"/><path d="M${f1(cx - 1.6)} ${f1(cy - 0.9)} L${f1(cx + 1.6)} ${f1(cy - 1.35)} M${f1(cx)} ${f1(cy - 1.1)} v1.4 M${f1(cx - 0.85)} ${f1(cy + 0.3)} h1.7 v-.75" fill="none" stroke="#fff" stroke-width=".45" stroke-linecap="round"/>`;
          o(`<g font-family="Inter,system-ui,sans-serif" font-size="4.4" font-weight="700" style="cursor:help" ${tip('lift', l.name, l.st)} data-path="${l.name}"><rect x="${f1(cx - 3.1)}" y="${f1(l.y - 5.4)}" width="${f1(wName + 7.4)}" height="10.6" rx="2.6" fill="rgba(255,255,255,.85)"/>${badge}<text x="${f1(cx + 3.1)}" y="${f1(l.y)}" fill="${l.on ? '#14532d' : '#7a3b38'}">${l.label}<tspan x="${f1(cx + 3.1)}" dy="4.2" font-size="3.6" font-weight="600">${l.on ? 'Open' : 'Closed'}</tspan></text></g>`);
        });
        o(`<g class="hits" style="cursor:help">${hits.join('')}</g>`);
        o('</g>');
        return;
      }
      // behind: the far ridges, Cranmore's summit dome and Black Cap on the right
      o(`<path d="M0 240 L0 46 L30 38 L60 31 L84 28 L104 31 L130 40 L160 50 L160 240 Z" fill="${pal.far[0]}" opacity=".9"/>`);
      o(`<path d="M220 240 L232 70 L270 50 L300 36 L324 24 L342 17 L360 22 L384 34 L400 40 L400 240 Z" fill="${pal.far[1]}"/>`);
      { let bd = ''; for (let i = 0; i < 500; i++) { const x = R(228, 400), y = R(18, 140); if (y > 17 + Math.abs(x - 342) * 0.45) bd += `M${f1(x)} ${f1(y)}h0`; } o(`<path d="${bd}" stroke="${pal.dots[1] || '#999'}" stroke-width="1.3" stroke-linecap="round" opacity=".45"/>`); }
      o(`<path d="M0 34 L40 30 L90 26 L150 29 L220 24 L280 28 L340 25 L400 30 L400 40 L0 44 Z" fill="${night ? '#2a3a5e' : '#aebfd8'}" opacity=".35"/>`);
      if (winter && !night) o(`<path d="M330 22 L342 17 L360 22 L352 34 L346 52 L340 30 Z M362 26 L376 32 L372 50 L366 38 Z" fill="#fff" opacity=".55"/>`);
      const SKY = [[0, 420], [180, 352], [380, 300], [560, 262], [700, 228], [800, 196], [870, 176], [930, 186], [1000, 218], [1080, 262], [1180, 330], [1300, 420], [1420, 520], [1600, 610]];
      const CM = poly([[0, 1400]].concat(SKY, [[1600, 1400]]));
      o(`<defs><linearGradient id="${uid}c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${pal.base[0]}"/><stop offset="1" stop-color="${pal.base[1]}"/></linearGradient><clipPath id="${uid}k"><path d="${CM}"/></clipPath>
<linearGradient id="${uid}sh" x1="${terrain ? 1 : 0}" y1="0" x2="${terrain ? 0 : 1}" y2="0"><stop offset=".55" stop-color="#6f86c0" stop-opacity="0"/><stop offset="1" stop-color="#6f86c0" stop-opacity="${winter && !night ? 0.28 : 0.15}"/></linearGradient></defs>`);
      o(`<defs><filter id="${uid}b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter><filter id="${uid}b2" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter></defs>`);
      o(`<path d="${CM}" fill="url(#${uid}c)"/><g clip-path="url(#${uid}k)">`);
      // relief: shadowed gullies and flanks, lit ridges, the way the map paints them
      const dark = night ? '#1f2244' : !winter ? (warm ? '#3f5a2a' : '#5c4c40') : '#7a5d98', lit = night ? '#9aa3c8' : !winter ? (warm ? '#a7bb73' : '#c9b8a6') : '#fbe9f3';
      // shading from USGS 3DEP elevation, lit from the south-southwest at the winter sun's height
      if (terrain) o(`<image href="cranmore-shade.png" x="0" y="0" width="400" height="240" preserveAspectRatio="none" opacity="${night ? 0.3 : winter ? 0.42 : 0.38}"/>`);
      else {
      [[[870, 200], 120, 40, 0, dark, 0.35], [[560, 520], 150, 46, -32, dark, 0.28], [[1180, 560], 170, 60, 52, dark, 0.32], [[1450, 700], 160, 90, 70, dark, 0.3], [[300, 760], 130, 70, -55, dark, 0.25],
          [[700, 330], 160, 24, -22, lit, 0.4], [[1060, 380], 150, 22, 38, lit, 0.35], [[420, 620], 120, 26, -40, lit, 0.3], [[200, 520], 100, 22, -28, lit, 0.3]].forEach(([c, rx, ry, rot, col, op]) => {
          const [x, y] = M(c); o(`<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${f1(rx / 4)}" ry="${f1(ry / 4)}" transform="rotate(${rot} ${f1(x)} ${f1(y)})" fill="${col}" opacity="${op}" filter="url(#${uid}b2)"/>`);
        });
      }
      // the forest: thousands of small dabs, one path per colour; the summit ridge a touch darker
      const dabs = pal.dots.map(() => []);
      for (let i = 0; i < 3400; i++) {
        const x = R(0, 400), y = R(14, 240);
        const k = Math.floor(rnd() * pal.dots.length);
        dabs[k].push(`M${f1(x)} ${f1(y)}h0`);
      }
      dabs.forEach((d, k) => o(`<path d="${d.join('')}" stroke="${pal.dots[k]}" stroke-width="${k % 2 ? 1.5 : 1.9}" stroke-linecap="round" opacity=".9"/>`));
      if (winter && !night) { let w = ''; for (let i = 0; i < 700; i++) w += `M${f1(R(0, 400))} ${f1(R(20, 240))}h0`; o(`<path d="${w}" stroke="#fff" stroke-width="1.1" stroke-linecap="round" opacity=".8"/>`); }
      o(`<rect width="400" height="240" fill="url(#${uid}sh)"/>`);
      // dark firs low down: the bottom band, the lower left and the lower right
      const firs = (pts, n) => { const P0 = pts.map(M), xs = P0.map((p) => p[0]), ys = P0.map((p) => p[1]); let t = ''; for (let i = 0; i < n; i++) { const x = R(Math.min(...xs), Math.max(...xs)), y = R(Math.min(...ys), Math.max(...ys)), h = R(2.2, 4.2); t += `M${f1(x)} ${f1(y - h)}l${f1(h * 0.36)} ${f1(h)}h-${f1(h * 0.72)}Z`; } o(`<path d="${t}" fill="${pal.fir}" opacity=".92"/>`); };
      firs([[0, 1150], [180, 1300]], 40); firs([[840, 1150], [1600, 1300]], 170); firs([[1000, 1040], [1600, 1180]], 140); firs([[0, 980], [120, 1150]], 40);
      // trails, traced from Cranmore's trail map: [name, map points, width]
      const TR = [
        ['Kandahar', [[905, 300], [760, 310], [620, 330], [480, 380], [306, 497]], 3], ['Lower Kandahar', [[306, 497], [187, 544], [110, 585], [69, 687], [47, 769], [62, 812], [100, 881], [150, 960], [178, 1030], [200, 1082]], 3],
        ['Rattlesnake', [[900, 306], [700, 345], [560, 410], [450, 470], [350, 575]], 2.6], ['Skimeister', [[895, 310], [700, 370], [560, 440], [420, 540], [325, 619]], 3],
        ['Lower Skimeister', [[325, 619], [275, 706], [187, 787], [134, 844], [131, 937], [140, 1000]], 3], ['Bandit', [[309, 519], [350, 600], [387, 650], [437, 744]], 2.6],
        ['Arlberg', [[890, 315], [740, 400], [620, 470], [480, 560], [394, 631], [369, 681]], 3.2], ['Lower Arlberg', [[369, 681], [337, 750], [262, 812], [169, 869], [140, 884]], 3],
        ['Evergreen', [[362, 856], [281, 881], [187, 937], [150, 969]], 2.6],
        ['North Conway', [[887, 309], [800, 375], [675, 456], [606, 537], [569, 600], [566, 628]], 3],
        ['Hurricane', [[900, 312], [819, 394], [775, 456], [731, 503], [669, 569], [619, 625], [575, 640]], 3.6], ['Lower Hurricane', [[575, 640], [500, 719], [450, 770], [400, 830], [394, 862]], 3.2],
        ['Zip Trail', [[606, 650], [560, 730], [512, 819], [484, 852]], 2.4], ['Quad Chute', [[480, 850], [520, 940], [534, 1030]], 2.4],
        ['Split Decision', [[915, 305], [880, 350], [843, 392]], 2.6],
        ['Middle', [[843, 392], [834, 430], [837, 470], [834, 506], [800, 600], [756, 675]], 3.4], ['The Ledges', [[930, 300], [962, 322], [978, 350], [980, 382], [968, 410], [942, 432], [887, 512], [862, 600], [850, 662]], 3.4],
        ['Quickway', [[850, 662], [881, 690], [925, 737]], 2.4], ['Southway', [[756, 675], [820, 700], [862, 720], [930, 760]], 2.4],
        ['Competition Slope', [[694, 656], [640, 720], [590, 780], [525, 931]], 5], ['North Slope', [[737, 687], [680, 800], [619, 944], [560, 1060], [535, 1123]], 6],
        ['The Alley', [[831, 762], [800, 850], [762, 912], [712, 1042]], 5], ['South Slope', [[887, 769], [880, 880], [850, 985], [827, 1108], [810, 1150]], 5.5],
        ['Koessler', [[985, 340], [1000, 394], [1044, 462], [1075, 544], [1106, 619], [1131, 662], [1187, 700]], 3], ['Lower Koessler', [[1194, 703], [1250, 737], [1306, 775], [1337, 800]], 2.6],
        ["Jimmy's Run", [[1194, 700], [1131, 709], [1044, 712], [994, 744], [945, 765]], 2.8],
        ['Schneider', [[1000, 312], [1087, 394], [1150, 431], [1175, 469], [1212, 512], [1262, 544], [1312, 580], [1381, 597]], 3.2], ['Lower Schneider', [[1394, 600], [1425, 650], [1462, 687], [1490, 720]], 3],
        ['Artist Falls', [[1240, 650], [1222, 678], [1196, 700]], 2.6],   // its branch over to Jimmy's Run
        ['Artist Falls', [[1162, 450], [1175, 500], [1194, 544], [1225, 600], [1250, 656], [1287, 706], [1312, 731]], 2.6],
        ['East Slope', [[1005, 305], [1150, 375], [1225, 394], [1300, 431], [1350, 469], [1381, 512], [1400, 525]], 3.2], ['Lower East Slope', [[1400, 525], [1450, 575], [1481, 619], [1500, 700], [1500, 737]], 3],
        ['Easy Street', [[981, 284], [1062, 312], [1212, 328], [1300, 362], [1412, 450], [1387, 562], [1375, 650]], 2.6], ['Gibson', [[1375, 650], [1362, 687], [1337, 737], [1319, 775], [1350, 862]], 2.6],
        ["Upper Beginner's Luck", [[1009, 750], [1125, 781], [1212, 812], [1306, 844], [1350, 862], [1362, 912]], 2.8], ['Snow Train', [[1000, 762], [1081, 806], [1162, 850], [1244, 887]], 2.4],
        ['Lucky Pitch', [[1250, 900], [1250, 962], [1252, 1022]], 2.4], ['Outta Luck', [[892, 1000], [1012, 985], [1196, 938], [1244, 887]], 2.4], ['Lower Gibson', [[1362, 912], [1375, 925], [1390, 950]], 2.4],
        ['Triple Shot', [[1350, 862], [1400, 837], [1440, 850], [1472, 874]], 2.2], ["Lower Tommy's Trail", [[1440, 955], [1300, 987], [1196, 1046]], 2.4],
        ["Lower Beginner's Luck", [[1420, 945], [1196, 1046], [988, 1119], [804, 1188]], 2.8], ["C-More's Return", [[790, 1050], [735, 1069], [581, 1135], [519, 1150], [442, 1158]], 2.4],
        ["Upper Tommy's Trail", [[1500, 737], [1494, 800], [1474, 880], [1452, 945]], 2.4],
        ['Macaroni', [[438, 881], [404, 969], [381, 1054]], 2.6], ['Chinstrap', [[419, 988], [350, 1085]], 2.4], ['Gentoo', [[435, 938], [458, 1008], [473, 1092]], 2.4],
        ['Emperor', [[404, 900], [327, 908], [258, 1000], [196, 1077]], 2.4], ['Rockhopper', [[258, 1031], [327, 1027], [352, 1100]], 2.2], ['Beginner Basin', [[330, 1160], [420, 1175]], 5],
      ];
      const known = TR.filter((t) => trailStat[t[0].toLowerCase()]).length;
      const order = ['South Slope', 'North Slope', 'The Alley', 'Competition Slope', 'Hurricane', 'Lower Hurricane', 'Middle', 'The Ledges', 'Schneider', 'Arlberg', 'Lower Arlberg', 'Koessler', 'Skimeister', 'Lower Skimeister', 'East Slope', 'Lower East Slope', 'Kandahar', 'Lower Kandahar', 'North Conway', 'Rattlesnake', "Jimmy's Run", "Upper Beginner's Luck", "Lower Beginner's Luck", 'Beginner Basin', 'Macaroni', 'Chinstrap'];
      const nGuess = depth <= 0 || cover <= 0 ? 0 : Math.max(1, Math.round(cover * TR.length));
      const isOpen = (name) => (known ? trailStat[name.toLowerCase()] === 'open' : (order.indexOf(name) >= 0 ? order.indexOf(name) : 99) < nGuess);
      const openC = surface === 'ice' ? '#d6e3ee' : surface === 'slush' ? '#ece4d2' : snowFill;
      const closedC = winter ? (night ? '#8f8aae' : '#efe3ec') : warm ? '#a3b27c' : '#b9a998';
      const shade = night ? '#2c2f52' : '#8a8fc0';
      // open snow the map shows between trails: the summit field, the swath round Middle and Hurricane,
      // the bowl where Middle and the Ledges run out, the mid lodge apron, and the slow-skiing beginner area
      // at the base. Each is white when a trail through it is open (or its lift runs), with the map's tree
      // islands left standing between the trails near the bottom.
      let AREAS = [];
      {
        const runL = (n) => liftStat[n.toLowerCase()] === 'open';
        AREAS = [
          [[[895, 292], [960, 284], [1012, 300], [1016, 345], [1006, 420], [976, 442], [946, 434], [972, 402], [966, 345], [930, 318], [905, 312]], ['The Ledges', 'Koessler', 'Middle', 'Split Decision', 'Schneider', 'East Slope'], ['Skimobile Express', 'Schneider Triple']],
          [[[805, 398], [848, 386], [866, 420], [862, 520], [836, 562], [800, 520], [792, 450]], ['Middle', 'Hurricane', 'Split Decision'], []],
          [[[690, 612], [760, 562], [846, 598], [872, 668], [862, 742], [812, 786], [740, 772], [700, 712]], ['Middle', 'The Ledges', 'North Slope', 'The Alley', 'Competition Slope', 'Southway', 'Quickway'], []],
          [[[880, 742], [960, 732], [1012, 748], [995, 792], [930, 802], [880, 792]], ["Jimmy's Run", 'South Slope', "Upper Beginner's Luck", 'Southway', 'Quickway'], ['South Quad']],
          [[[188, 1078], [258, 1092], [330, 1130], [398, 1052], [482, 1032], [640, 1022], [800, 1058], [832, 1150], [820, 1300], [185, 1300]], ['Beginner Basin', 'Macaroni', 'Chinstrap', "C-More's Return", 'North Slope', 'South Slope'], ['C-More Double', 'Skimobile Express', 'South Quad', 'Magic Carpet', 'Flying Carpet']],
        ];
        AREAS.forEach(([pts, via, lifts]) => {
          const on = via.some(isOpen) || lifts.some(runL);
          if (on || winter) o(`<path d="${poly(pts)}" fill="${on ? openC : closedC}" opacity="${on ? 0.9 : 0.35}" filter="url(#${uid}b)"/>`);
        });
        // the tree islands between the beginner trails, as the map paints them
        [[[180, 935], [290, 1065], 46], [[255, 1030], [330, 1120], 18], [[355, 930], [410, 1070], 14], [[445, 890], [520, 1085], 42], [[405, 1110], [460, 1175], 12],
          [[585, 1135], [625, 1230], 10], [[645, 880], [710, 1075], 26], [[720, 880], [775, 1055], 20], [[815, 870], [860, 1090], 18]].forEach(([a, b, n]) => {
          const [x0, y0] = M(a), [x1, y1] = M(b);
          o(`<ellipse cx="${f1((x0 + x1) / 2)}" cy="${f1((y0 + y1) / 2)}" rx="${f1((x1 - x0) / 2)}" ry="${f1((y1 - y0) / 2)}" fill="${pal.fir}" opacity=".18" filter="url(#${uid}b)"/>`);
          firs([a, b], Math.round(n * 2.6));
        });
      }
      // each trail as a painted ribbon: sampled along its traced line, a little wider as it drops, with ragged
      // tree-lined edges and a cool shadow on its downhill side, the way the map's artist paints them
      const sampleMap = (pts, n) => { const out = []; for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2; for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; out.push([0, 1].map((c) => 0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3))); } } out.push(pts[pts.length - 1]); return out; };
      let edges = [];
      const ribbon = (pts, w, jit) => {
        const p = sampleMap(pts, 6).map(M), L = [], Rr = [], n = p.length;
        for (let i = 0; i < n; i++) {
          const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
          const t = i / (n - 1), half = (w / 2) * (0.75 + 0.45 * t) * (1 + (jit ? R(-0.18, 0.18) : 0)) * (i === 0 || i === n - 1 ? 0.6 : 1);
          const nx = -dy / len, ny = dx / len, j1 = jit ? R(-0.25, 0.25) : 0, j2 = jit ? R(-0.25, 0.25) : 0;
          L.push([p[i][0] + nx * (half + j1), p[i][1] + ny * (half + j1)]); Rr.push([p[i][0] - nx * (half + j2), p[i][1] - ny * (half + j2)]);
          edges.push([L[i], nx, ny, 1], [Rr[i], -nx, -ny, -1]);
        }
        return 'M' + L.concat(Rr.slice().reverse()).map((q) => `${f1(q[0])} ${f1(q[1])}`).join(' L') + ' Z';
      };
      // which trails feed which: one runs into another where its end meets the other's line, or the other
      // branches off it; used to light up every open way down through a trail you point at
      const dense = TR.map(([, pts]) => sampleMap(pts, 6));
      const near = (q, arr, from, to) => { for (let k = from; k < to; k++) if (Math.hypot(arr[k][0] - q[0], arr[k][1] - q[1]) < 34) return true; return false; };
      const down = TR.map(() => new Set());
      TR.forEach((a, ia) => TR.forEach((b, ib) => {
        if (ia === ib) return;
        const A = dense[ia], B = dense[ib];
        if (near(A[A.length - 1], B, 0, Math.max(1, B.length - 3))) down[ia].add(ib);                    // a's bottom joins b
        if (near(B[0], A, 2, A.length)) down[ia].add(ib);                                                   // b branches off a
      }));
      // hubs where trails meet in an open area: the summit, the mid lodge, the bowl below Middle and the Ledges
      [[925, 300, 60], [945, 765, 75], [790, 690, 70]].forEach(([hx, hy, r]) => {
        const ends = [], starts = [];
        dense.forEach((A, k) => { const e = A[A.length - 1], b = A[0]; if (Math.hypot(e[0] - hx, e[1] - hy) < r) ends.push(k); if (Math.hypot(b[0] - hx, b[1] - hy) < r) starts.push(k); });
        ends.forEach((x) => starts.forEach((y) => { if (x !== y) down[x].add(y); }));
      });
      // and the open snow areas: a trail that ends in one leads to every trail that starts in it
      const inPoly = (q, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > q[1]) !== (yj > q[1]) && q[0] < ((xj - xi) * (q[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };
      const nearPoly = (q, P) => inPoly(q, P) || P.some((v, i) => { const w = P[(i + 1) % P.length], dx = w[0] - v[0], dy = w[1] - v[1], t = Math.max(0, Math.min(1, ((q[0] - v[0]) * dx + (q[1] - v[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(v[0] + t * dx - q[0], v[1] + t * dy - q[1]) < 25; });
      AREAS.forEach(([P]) => {
        const ends = [], starts = [];
        dense.forEach((A, k) => { if (nearPoly(A[A.length - 1], P)) ends.push(k); if (nearPoly(A[0], P)) starts.push(k); });
        ends.forEach((x) => starts.forEach((y) => { if (x !== y) down[x].add(y); }));
      });
      const up = TR.map(() => new Set()); down.forEach((set, ia) => set.forEach((ib) => up[ib].add(ia)));
      const reach = (start, g) => { const seen = new Set([start]), q = [start]; while (q.length) { const x = q.shift(); g[x].forEach((y) => { if (!seen.has(y) && isOpen(TR[y][0])) { seen.add(y); q.push(y); } }); } return seen; };
      const pathOf = TR.map((t, i) => { const s1 = reach(i, down), s2 = reach(i, up); return [...new Set([...s1, ...s2])].map((k) => TR[k][0]); });
      const trailEdges = [];
      const trails = TR.map(([name, pts, w], i) => { edges = []; const d = ribbon(pts, w, true); trailEdges.push(edges); return [name, d, w, isOpen(name), pts, i]; });
      trails.forEach(([name, , w, , pts, i]) => hits.push(`<path d="${line(pts)}" fill="none" stroke="#000" stroke-opacity="0" stroke-width="${f1(Math.max(5, w + 3))}" pointer-events="stroke" ${tip('trail', name, trailStat[name.toLowerCase()])} data-path="${pathOf[i].join('|').replace(/"/g, '&quot;')}"/>`));
      trails.filter((t) => !t[3]).forEach(([, d]) => o(`<path d="${d}" fill="${closedC}" opacity="${winter ? 0.45 : 0.55}"/>`));
      trails.filter((t) => t[3]).forEach(([, d, w]) => o(`<path d="${d}" fill="${shade}" opacity=".4" transform="translate(.7 .6)"/><path d="${d}" fill="${openC}"/>${surface === 'groomed' && w < 4 ? '' : ''}`));
      // blend trail and forest the way the map's painter does: tree shadows laid on the snow first (cool blue,
      // falling away from the sun on the upper left), then a fringe of trees along each edge that spills a
      // little over the snow, so a trail reads as a cut through the woods, not a line drawn on top of them
      {
        const sh = [], fr = pal.dots.map(() => []), stub = [];
        trailEdges.forEach((E) => E.forEach(([q, nx, ny, side], k) => {
          if (k % 2) return;
          // shadows: on the side away from the sun, short strokes cast into the trail
          if (shV) { if (shV[0] * -nx + shV[1] * -ny > 0.15) { const k2 = R(0.6, 1.1); sh.push(`M${f1(q[0])} ${f1(q[1])}l${f1(shV[0] * k2)} ${f1(shV[1] * k2)}`); } }
          else if (nx > -0.2 || side < 0) { const len = R(0.8, 2.2); sh.push(`M${f1(q[0])} ${f1(q[1])}l${f1(-nx * len + 0.6)} ${f1(-ny * len + 0.5)}`); }
          // the tree fringe: dabs on the edge and just outside it, some spilling just over it
          for (let m = 0; m < 2; m++) {
            const off = R(-0.5, 1.6), x = q[0] + nx * off + R(-0.6, 0.6), y = q[1] + ny * off + R(-0.6, 0.6);
            fr[Math.floor(rnd() * fr.length)].push(`M${f1(x)} ${f1(y)}h0`);
          }
          if (rnd() < 0.35) stub.push(`M${f1(q[0] + nx * 0.6)} ${f1(q[1] + ny * 0.6)}v-${f1(R(1.4, 2.6))}`);
        }));
        o(`<path d="${sh.join('')}" stroke="${night ? '#3a3f6e' : '#7c8fc6'}" stroke-width="1.1" stroke-linecap="round" opacity="${winter ? 0.45 : 0.3}"/>`);
        fr.forEach((d, k) => o(`<path d="${d.join('')}" stroke="${pal.dots[k]}" stroke-width="${k % 2 ? 1.5 : 1.8}" stroke-linecap="round" opacity=".95"/>`));
        o(`<path d="${stub.join('')}" stroke="${night ? '#3d3858' : !winter ? '#4f5a3a' : '#8a6a8e'}" stroke-width=".45" opacity=".6"/>`);
      }
      // the highlight layer: pale gold, shown only while a trail or lift is pointed at
      o(`<g class="hl-layer">${trails.map(([name, d]) => `<path class="hl" opacity="0" data-hl="${name.replace(/"/g, '&quot;')}" d="${d}" fill="#ffd84d" stroke="#ffd84d" stroke-width="1.2" stroke-linejoin="round"/>`).join('')}</g>`);
      if (surface === 'ice') [[640, 820], [860, 560], [760, 900]].map(M).forEach(([x, y]) => o(`<path d="M${f1(x)} ${f1(y)} l12 -5" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".85"/>`));
      // the base area: when two neighbouring lifts both run, groomed snow joins their bottom stations
      {
        const run = (n) => liftStat[n.toLowerCase()] === 'open';
        // and the top stations: snow round each open lift's top, so the trails up there join up
        const tops = { 'Skimobile Express': [920, 303], 'Lookout Triple': [819, 381], 'Schneider Triple': [997, 309], 'South Quad': [940, 762], 'C-More Double': [442, 881] };
        const summit = ['Skimobile Express', 'Lookout Triple', 'Schneider Triple'].filter(run);
        let tg = '';
        if (summit.length) { const [x, y] = M([940, 300]); tg += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="15" ry="4.2" fill="${openC}"/>`; summit.forEach((n) => { tg += `<path d="${line([[940, 300], tops[n]])}" stroke="${openC}" stroke-width="5" stroke-linecap="round"/>`; }); }
        Object.keys(tops).forEach((n) => { if (run(n)) { const [x, y] = M(tops[n]); tg += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="${n === 'South Quad' ? 12 : 7}" ry="${n === 'South Quad' ? 4.5 : 3.2}" fill="${openC}"/>`; } });
        if (run('South Quad')) tg += `<path d="${line([[994, 744], [945, 765], [887, 769], [831, 762]])}" fill="none" stroke="${openC}" stroke-width="5" stroke-linecap="round"/>`;
        if (tg) o(`<g filter="url(#${uid}b)" opacity=".95">${tg}</g>`);
        const B = { sk: [440, 1232], sq: [704, 1281], cm: [296, 1146], lo: [205, 1092] };
        const pads = [], links = [];
        [['Skimobile Express', 'South Quad', 'sk', 'sq', [[570, 1262]]], ['C-More Double', 'Lookout Triple', 'cm', 'lo', [[248, 1122]]], ['C-More Double', 'Skimobile Express', 'cm', 'sk', [[365, 1196]]]]
          .forEach(([a1, a2, k1, k2, via]) => { if (run(a1) && run(a2)) { links.push(line([B[k1]].concat(via, [B[k2]]))); pads.push(B[k1], B[k2]); } });
        if (links.length) {
          const g = links.map((d) => `<path d="${d}" fill="none" stroke="${openC}" stroke-width="9" stroke-linecap="round"/>`).join('') + pads.map((p) => { const [x, y] = M(p); return `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="9" ry="4.5" fill="${openC}"/>`; }).join('');
          o(`<g filter="url(#${uid}b)" opacity=".9">${g}</g><g opacity=".95">${links.map((d) => `<path d="${d}" fill="none" stroke="${openC}" stroke-width="5.5" stroke-linecap="round"/>`).join('')}</g>`);
        }
      }
      // lifts: green when the report says open, muted red when closed; chairs ride the open ones
      const LIFTS = [['Skimobile Express', [440, 1232], [920, 303], 'Skimobile', [0, 0, 0, 0.55]], ['Lookout Triple', [205, 1092], [819, 381], 'Lookout', [0, 0, 0, 0.72]],
        ['Schneider Triple', [1444, 953], [997, 309], 'Schneider', [0, 0, 0, 0.55]], ['South Quad', [704, 1281], [940, 762], 'South Quad', [0, 0, 0, 0.5]], ['C-More Double', [296, 1146], [442, 881], 'C-More', [0, 0, 0, 0.6]],
        ['Magic Carpet', [388, 1196], [369, 1231], ''], ['Flying Carpet', [335, 1138], [304, 1181], '']];
      const lifts = [];
      LIFTS.forEach(([name, a0, a1, label, at]) => {
        const st = liftStat[name.toLowerCase()], on = st === 'open';
        const col = st ? (on ? '#2b9a3e' : '#b5706c') : '#7b8794';
        const [x0, y0] = M(a0), [x1, y1] = M(a1), len = Math.hypot(x1 - x0, y1 - y0), carpet = /carpet/i.test(name);
        o(`<path d="M${f1(x0)} ${f1(y0)} L${f1(x1)} ${f1(y1)}" stroke="#fff" stroke-width="${carpet ? 3.4 : 2.8}" stroke-linecap="round" opacity=".55"/><path d="M${f1(x0)} ${f1(y0)} L${f1(x1)} ${f1(y1)}" stroke="${col}" stroke-width="${carpet ? 2.2 : on ? 1.7 : 1.4}" stroke-linecap="round"/>`);
        hits.push(`<path d="M${f1(x0)} ${f1(y0)} L${f1(x1)} ${f1(y1)}" stroke="#000" stroke-opacity="0" stroke-width="6" pointer-events="stroke" ${tip('lift', name, st)} data-path="${name}"/>`);
        o(`<path class="hl" opacity="0" data-hl="${name}" d="M${f1(x0)} ${f1(y0)} L${f1(x1)} ${f1(y1)}" stroke="#ffd84d" stroke-width="5" stroke-linecap="round"/>`);
        if (carpet) return;
        for (let t = 0.1; t < 0.95; t += 0.13) o(`<rect x="${f1(x0 + (x1 - x0) * t - 0.45)}" y="${f1(y0 + (y1 - y0) * t - 0.4)}" width=".9" height="3.4" fill="#3e4c59"/>`);
        const n = Math.max(3, Math.round(len / 12)), dur = (len / 9).toFixed(1);
        const chair = '<path d="M0 0 L0 2.4 M-1.2 2.4 L1.2 2.4 L1.2 1.3" fill="none" stroke="#1f2a44" stroke-width=".7" stroke-linecap="round"/>';
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n;
          if (on && moving) o(`<g>${chair}<animateMotion path="M${f1(x0)} ${f1(y0)} L${f1(x1)} ${f1(y1)}" dur="${dur}s" begin="-${(t * dur).toFixed(2)}s" repeatCount="indefinite"/></g>`);
          else o(`<g transform="translate(${f1(x0 + (x1 - x0) * t)} ${f1(y0 + (y1 - y0) * t)})">${chair}</g>`);
        }
        lifts.push({ label, on, st, at, name, x0, y0, x1, y1 });
      });
      o('</g>');
      // buildings: the Meister Hut with its red cross, the mid-mountain lodge, the base lodges
      const hut = (x, y, w, h, roof, cross) => o(`<rect x="${f1(x - w / 2)}" y="${f1(y - h)}" width="${w}" height="${h}" fill="#7b4b2a"/><path d="M${f1(x - w / 2 - 1.5)} ${f1(y - h + 0.5)} L${f1(x)} ${f1(y - h - roof)} L${f1(x + w / 2 + 1.5)} ${f1(y - h + 0.5)} Z" fill="${winter ? '#f4f6fa' : '#3e4c59'}" stroke="#3e4c59" stroke-width=".5"/>${cross ? `<rect x="${f1(x + w / 2 + 1)}" y="${f1(y - h - 6)}" width="5" height="5" fill="#fff" stroke="#e12d39" stroke-width=".5"/><path d="M${f1(x + w / 2 + 2.9)} ${f1(y - h - 5.2)} h1.2 v1.3 h1.3 v1.2 h-1.3 v1.3 h-1.2 v-1.3 h-1.3 v-1.2 h1.3 Z" fill="#e12d39"/>` : ''}`);
      const [hx, hy] = M([928, 292]); hut(hx, hy, 9, 5, 4, true);
      const [mx, my] = M([945, 770]); hut(mx, my, 10, 4.5, 3.5, true);
      // the base, placed as the satellite view lays it out, north (left) to south: the trailside condos in the
      // trees, the maintenance barn, the Lookout lodge, Zip's, the 10th Mountain pavilion, Fairbank Lodge
      // and the Kearsarge Brook condos. Snowy roofs in winter, lit windows.
      const roof = winter ? '#f4f6fa' : '#4a5563', edge = '#3e4c59';
      const bld = (mxy, w, h, wall, pitch, win) => {
        const [x, y] = M(mxy), x0 = x - w / 2;
        o(`<rect x="${f1(x0)}" y="${f1(y - h)}" width="${w}" height="${h}" fill="${wall}"/>`);
        o(pitch ? `<path d="M${f1(x0 - 1)} ${f1(y - h + 0.4)} L${f1(x)} ${f1(y - h - pitch)} L${f1(x0 + w + 1)} ${f1(y - h + 0.4)} Z" fill="${roof}" stroke="${edge}" stroke-width=".45"/>` : `<rect x="${f1(x0 - 0.6)}" y="${f1(y - h - 1.2)}" width="${f1(w + 1.2)}" height="1.6" fill="${roof}" stroke="${edge}" stroke-width=".4"/>`);
        if (win) { let d = ''; for (let wx = x0 + 1.6; wx < x0 + w - 2; wx += 3.2) d += `M${f1(wx)} ${f1(y - h * 0.62)}h1.6v1.5h-1.6Z`; o(`<path d="${d}" fill="${night || /storm|overcast|fog/.test(sky) ? '#fce588' : '#ffeebf'}" opacity="${night ? 1 : 0.85}"/>`); }
      };
      [[40, 1060], [80, 1100], [30, 1140], [120, 1130], [70, 1180], [150, 1190], [180, 1150]].forEach((p) => bld(p, 4, 2.6, '#8a6a52', 2.2));   // trailside condos
      bld([227, 1127], 7, 3.4, '#7b4b2a', 2.8, true);           // training center
      bld([250, 1180], 9, 3.6, '#80634e', 3, true);            // learning center
      bld([304, 1262], 14, 4.2, '#7b8794', 0);                 // maintenance barn
      bld([477, 1264], 15, 5.2, '#6b3f2a', 4.2, true);         // the Lookout, the main base lodge
      bld([527, 1262], 7, 3.8, '#7b4b2a', 3, true);            // Zip's pub
      bld([500, 1300], 10, 3.2, '#e9edf2', 3.4);               // 10th Mountain pavilion
      bld([583, 1252], 12, 6, '#5b3a29', 4.4, true);           // Fairbank Lodge
      [[645, 1296], [672, 1306], [740, 1300]].forEach((p) => bld(p, 6, 4.6, '#80634e', 3.2, true));   // Kearsarge Brook condos
      if (making) [[640, 760], [790, 830], [560, 980]].map(M).forEach(([x, y], gi) => gun(x, y, gi));
      if (opts.liftLabels !== false) lifts.forEach((l) => {
        if (!l.label || !l.st) return;
        // the label sits right on its lift line: the badge and name centred over the cable, open or closed beneath
        const t = l.at[3] || 0.5, tx = l.x0 + (l.x1 - l.x0) * t, ty = l.y0 + (l.y1 - l.y0) * t;
        const wName = l.label.length * 3.05, cx = tx - wName / 2 - 1.8, cy = ty - 1.6;
        const badge = `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="2.7" fill="${l.on ? '#2b9a3e' : '#b5706c'}" stroke="#fff" stroke-width=".6"/><path d="M${f1(cx - 1.9)} ${f1(cy - 1.1)} L${f1(cx + 1.9)} ${f1(cy - 1.6)} M${f1(cx)} ${f1(cy - 1.35)} v1.7 M${f1(cx - 1)} ${f1(cy + 0.35)} h2 v-.9" fill="none" stroke="#fff" stroke-width=".5" stroke-linecap="round"/>`;
        o(`<g font-family="Inter,system-ui,sans-serif" font-size="5.2" font-weight="700" style="cursor:help" ${tip('lift', l.name, l.st)} data-path="${l.name}"><rect x="${f1(cx - 3.6)}" y="${f1(ty - 6.4)}" width="${f1(wName + 8.6)}" height="12.6" rx="3" fill="rgba(255,255,255,.82)"/>${badge}<text x="${f1(cx + 3.6)}" y="${f1(ty)}" fill="${l.on ? '#14532d' : '#7a3b38'}">${l.label}<tspan x="${f1(cx + 3.6)}" dy="5" font-size="4.2" font-weight="600">${l.on ? 'Open' : 'Closed'}</tspan></text></g>`);
      });
      o(`<g class="hits" style="cursor:help">${hits.join('')}</g>`);
    }
    return `<svg viewBox="0 0 400 240" preserveAspectRatio="${opts.align || 'xMidYMid'} slice" aria-hidden="true" focusable="false">${out.join('')}</svg>`;
  };
})();
