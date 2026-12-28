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
    const sunX = P.profile === 'cranmore' ? 140 : 330, sunY = P.profile === 'cranmore' ? 22 : 50;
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
      peakX = 214; peakY = 60; snowline = 230;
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

    // Cranmore as you see it from North Conway village, looking east: Kearsarge North's cone and
    // fire tower off to the left, Black Cap's higher ridge behind on the right, and Cranmore in front,
    // a broad hardwood hill with the Meister Hut on top and wide open slopes running down to the base.
    // Trails and lifts are named, so each can show the report's own open or closed.
    function cranmore() {
      const winter = temp !== 'warm';
      const stat = (list) => { const m = {}; (list || []).forEach((x) => { m[String(x.name).toLowerCase()] = x.status; }); return m; };
      const trailStat = stat(P.trails), liftStat = stat(P.lifts);
      const haze = night ? '#2e4266' : sky === 'fog' ? '#d3d9de' : /storm|overcast/.test(sky) ? '#97a3b0' : '#9db4cc';
      const haze2 = night ? '#33476b' : sky === 'fog' ? '#c6cdd4' : /storm|overcast/.test(sky) ? '#86939f' : '#86a0bb';
      // far left: Kearsarge North, a steep cone with its fire tower
      o(`<path d="M0 240 L0 96 L22 80 L46 54 L62 38 L70 34 L78 39 L96 58 L122 84 L150 104 L150 240 Z" fill="${haze}"/>`);
      if (winter) o(`<path d="M52 47 L62 38 L70 34 L78 39 L88 49 L80 51 L72 45 L66 50 L58 49 Z" fill="${night ? '#c8d4e6' : '#f1f6fb'}" opacity="${sky === 'fog' ? 0.5 : 0.85}"/>`);
      o(`<rect x="68.6" y="28.5" width="2.8" height="6" fill="#52606d"/><path d="M67.6 29 L70 26.4 L72.4 29 Z" fill="#52606d"/>`);
      // behind on the right: Black Cap and the Green Hills, higher than Cranmore
      o(`<path d="M190 240 L190 70 L232 58 L262 50 L290 40 L306 36 L322 42 L348 52 L372 50 L400 58 L400 240 Z" fill="${haze2}"/>`);
      if (winter) o(`<path d="M282 43 L290 40 L306 36 L322 42 L330 46 L318 45 L306 41 L294 45 Z" fill="#eef4fa" opacity="${night ? 0.5 : 0.6}"/>`);
      // Cranmore's skyline, left to right
      const RIDGE = [[0, 128], [30, 118], [60, 106], [90, 92], [120, 80], [150, 70], [178, 64], [200, 61], [214, 60], [228, 61], [246, 66], [270, 74], [300, 86], [330, 98], [365, 110], [400, 120]];
      const ridgeY = (x) => { for (let i = 1; i < RIDGE.length; i++) if (x <= RIDGE[i][0]) { const [x0, y0] = RIDGE[i - 1], [x1, y1] = RIDGE[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); } return RIDGE[RIDGE.length - 1][1]; };
      const CM = 'M0 240 L' + RIDGE.map((p) => p.join(' ')).join(' L') + ' L400 240 Z';
      const snowy = depth >= 18 && cover >= 0.6;
      const ft = snowy ? (night ? ['#8d8aa0', '#6f6b80'] : ['#ddd9e3', '#c4bdca']) : depth > 0 ? (night ? ['#6b6373', '#544c5c'] : ['#b9a9b2', '#9c8b90']) : temp === 'warm' ? ['#7d8a55', '#5d7a3e'] : ['#8f7f6f', '#7a6f5a'];
      o(`<defs><linearGradient id="${uid}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ft[0]}"/><stop offset="1" stop-color="${ft[1]}"/></linearGradient><clipPath id="${uid}k"><path d="${CM}"/></clipPath></defs>`);
      o(`<path d="${CM}" fill="url(#${uid}c)"/><g clip-path="url(#${uid}k)">`);
      // the bare hardwood forest: a fine grey stubble of trunks, the look of an NH hill in winter
      const stub = depth > 0 ? (night ? '#4f4858' : '#7d6c76') : temp === 'warm' ? '#4f6a33' : '#5e5140';
      let tr = '';
      for (let i = 0; i < 900; i++) { const x = R(0, 400), y = R(ridgeY(x) - 1, 240), h = R(2, 4.5) * (0.7 + (y - 60) / 240); tr += `M${f1(x)} ${f1(y)}v-${f1(h)}`; }
      o(`<path d="${tr}" stroke="${stub}" stroke-width=".55" opacity="${temp === 'warm' ? 0.5 : 0.55}"/>`);
      if (depth > 0) { let sp = ''; for (let i = 0; i < Math.min(500, 120 + depth * 10); i++) { const x = R(0, 400), y = R(ridgeY(x), 240); sp += `M${f1(x)} ${f1(y)}h.9`; } o(`<path d="${sp}" stroke="#fff" stroke-width=".9" stroke-linecap="round" opacity=".75"/>`); }
      // dark spruce stands: the summit cap, the right shoulder and the lower left
      const spruce = (x0, x1, yTop, y1, n) => { for (let i = 0; i < n; i++) { const x = R(x0, x1), y = R(Math.max(yTop, ridgeY(x) + 3), y1), h = R(3.5, 6.5); o(`<path d="M${f1(x)} ${f1(y - h)} L${f1(x + h * 0.36)} ${f1(y)} L${f1(x - h * 0.36)} ${f1(y)} Z" fill="${treeFill}" opacity=".9"/>`); } };
      spruce(300, 400, 0, 200, 60); spruce(0, 70, 0, 200, 40); spruce(150, 200, 0, 90, 16);
      // trails, named: [name, x at the ridge (or a start point), x at the bottom, width, bottom y, a bend]
      const T = [
        ['Kandahar', 120, 28, 4.5, 240, -6], ['Rattlesnake', 146, 70, 4, 200, 4], ['Skimeister', 166, 96, 5, 240, -4], ['Arlberg', 184, 128, 5.5, 240, 6],
        ['North Conway', 198, 156, 4.5, 214, -5], ['Middle', 210, 186, 5, 205, 3], ['The Ledges', 222, 212, 5, 205, -3], ['Koessler', 236, 240, 4.5, 214, 4],
        ['Hurricane', 250, 262, 5.5, 240, -4], ['Schneider', 268, 300, 5.5, 240, 5], ['East Slope', 292, 340, 5, 240, -6], ['Gibson', 320, 376, 4, 240, 4],
      ];
      const LOW = [   // the wide-open lower slopes and runs below the mid lodge
        ['North Slope', 150, 214, 128, 240, 18], ['South Slope', 196, 205, 236, 240, 20], ['Competition Slope', 170, 200, 160, 240, 10],
        ['The Alley', 216, 205, 210, 240, 9], ['Lower Arlberg', 128, 200, 106, 240, 6], ['Lower Skimeister', 96, 200, 76, 240, 5],
        ['Lower Hurricane', 262, 205, 276, 240, 6], ['Lower Schneider', 300, 205, 312, 240, 6], ['Lower East Slope', 340, 205, 354, 240, 5],
        ['Beginner Basin', 82, 222, 150, 236, 8], ["Upper Beginner's Luck", 236, 214, 290, 226, 4.5], ["Jimmy's Run", 182, 208, 232, 212, 4],
      ];
      const known = T.concat(LOW).filter((t) => trailStat[t[0].toLowerCase()]).length;
      const order = ['South Slope', 'North Slope', 'The Alley', 'Competition Slope', 'Lower Hurricane', 'Hurricane', 'Middle', 'The Ledges', 'Schneider', 'Lower Schneider', 'Arlberg', 'Lower Arlberg', 'Koessler', 'Skimeister', 'Lower Skimeister', 'East Slope', 'Lower East Slope', 'Kandahar', 'North Conway', 'Rattlesnake', 'Gibson', "Jimmy's Run", "Upper Beginner's Luck", 'Beginner Basin'];
      const nGuess = depth <= 0 || cover <= 0 ? 0 : Math.max(1, Math.round(cover * order.length));
      const isOpen = (name) => (known ? trailStat[name.toLowerCase()] === 'open' : order.indexOf(name) < nGuess);
      const closedC = depth > 0 ? (night ? '#7d7487' : '#cfc6cf') : '#a08e6c';
      const openC = surface === 'ice' ? '#d6e3ee' : surface === 'slush' ? '#ece4d2' : snowFill;
      const draw = (name, d, w) => {
        const on = isOpen(name);
        o(`<path d="${d}" fill="none" stroke="${on ? openC : closedC}" stroke-width="${on ? w : f1(w * 0.8)}" stroke-linecap="round" stroke-linejoin="round" opacity="${on ? 1 : 0.5}"/>`);
        if (on && surface === 'groomed' && w >= 5 && w <= 6) o(`<path d="${d}" fill="none" stroke="#c9d6e3" stroke-width="${f1(w * 0.4)}" stroke-dasharray="1.2 2.2" opacity=".7"/>`);
      };
      // closed first, so the open ones read on top
      const all = [];
      T.forEach(([name, xt, xb, w, yb, bend]) => { const yt = ridgeY(xt) + 1.5, ym = (yt + yb) / 2; all.push([name, `M${xt} ${f1(yt)} C${f1(xt + bend + (xb - xt) * 0.15)} ${f1(yt + (yb - yt) * 0.35)} ${f1((xt + xb) / 2 + bend)} ${f1(ym)} ${f1(xb + bend * 0.3)} ${f1(yb)}`, w]); });
      LOW.forEach(([name, xt, yt, xb, yb, w]) => all.push([name, `M${xt} ${yt} Q${f1((xt + xb) / 2 + 4)} ${f1((yt + yb) / 2)} ${xb} ${yb}`, w]));
      all.filter((t) => !isOpen(t[0])).forEach((t) => draw(...t));
      all.filter((t) => isOpen(t[0])).forEach((t) => draw(...t));
      if (surface === 'ice') ['M160 120 L176 112', 'M200 170 L216 162', 'M262 150 L276 143'].forEach((d) => o(`<path d="${d}" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".85"/>`));
      // lifts: green when the report says open, muted red when closed; chairs ride the open ones
      const LIFTS = [['Skimobile Express', [188, 236], [212, 62], 'Skimobile', 1, 22], ['Lookout Triple', [104, 238], [176, 66], 'Lookout', -1, 30],
        ['Schneider Triple', [316, 236], [240, 66], 'Schneider', 1, 34], ['South Quad', [226, 238], [232, 200], 'South Quad', 1, 2], ['C-More Double', [74, 238], [96, 206], 'C-More', -1, 2],
        ['Magic Carpet', [160, 238], [164, 226], ''], ['Flying Carpet', [140, 238], [144, 228], '']];
      const lifts = [];
      LIFTS.forEach(([name, a0, a1, label, side, dy]) => {
        const st = liftStat[name.toLowerCase()], on = st === 'open';
        const col = st ? (on ? '#2b9a3e' : '#b5706c') : '#7b8794';
        const [x0, y0] = a0, [x1, y1] = a1, len = Math.hypot(x1 - x0, y1 - y0), carpet = /carpet/i.test(name);
        o(`<path d="M${x0} ${y0} L${x1} ${y1}" stroke="${col}" stroke-width="${carpet ? 2.4 : on ? 1.8 : 1.4}" stroke-linecap="round" opacity="${st && !on ? 0.85 : 1}"/>`);
        if (carpet) return;
        for (let t = 0.1; t < 0.95; t += 0.14) o(`<rect x="${f1(x0 + (x1 - x0) * t - 0.5)}" y="${f1(y0 + (y1 - y0) * t - 0.5)}" width="1" height="4" fill="#52606d"/>`);
        const n = Math.max(3, Math.round(len / 13)), dur = (len / 9).toFixed(1);
        const chair = '<path d="M0 0 L0 2.6 M-1.3 2.6 L1.3 2.6 L1.3 1.4" fill="none" stroke="#243b53" stroke-width=".7" stroke-linecap="round"/>';
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n;
          if (on && moving) o(`<g>${chair}<animateMotion path="M${x0} ${y0} L${x1} ${y1}" dur="${dur}s" begin="-${(t * dur).toFixed(2)}s" repeatCount="indefinite"/></g>`);
          else o(`<g transform="translate(${f1(x0 + (x1 - x0) * t)} ${f1(y0 + (y1 - y0) * t)})">${chair}</g>`);
        }
        lifts.push({ label, on, st, x: x1, y: y1, side, dy });
      });
      o('</g>');
      // buildings: the Meister Hut on top, the mid lodge, the base lodge with its clock tower
      o(`<rect x="207" y="54" width="13" height="7" fill="#7b4b2a"/><path d="M205.5 54.5 L213.5 49 L221.5 54.5 Z" fill="#3e4c59"/>${depth > 0 ? '<path d="M207 54 L213.5 49.6 L220 54 Z" fill="#fff" opacity=".85"/>' : ''}`);
      o(`<rect x="225" y="196" width="16" height="7" fill="#6b3f2a"/><path d="M223 196.5 L233 191 L243 196.5 Z" fill="#3e4c59"/>`);
      o(`<rect x="150" y="214" width="44" height="12" fill="#6b3f2a"/><path d="M147 214.5 L172 203 L197 214.5 Z" fill="#3e4c59"/>${depth > 0 ? '<path d="M150 213.6 L172 203.8 L194 213.6 Z" fill="#fff" opacity=".85"/>' : ''}<rect x="170" y="196" width="4" height="9" fill="#6b3f2a"/><path d="M169 196.5 L172 192.5 L175 196.5 Z" fill="#3e4c59"/>${[156, 164, 180, 188].map((x) => `<rect x="${x}" y="217" width="3.5" height="4" fill="#fce588"/>`).join('')}`);
      if (opts.liftLabels !== false) lifts.forEach((l) => {
        if (!l.label || !l.st) return;
        const left = l.side < 0, tx = l.x + (left ? -3 : 3), ty = l.y + l.dy;
        o(`<g font-family="Inter,system-ui,sans-serif" font-size="5.4" font-weight="700"><circle cx="${f1(left ? tx - 1.6 : tx + 1.6)}" cy="${f1(ty - 1.8)}" r="1.6" fill="${l.on ? '#2b9a3e' : '#b5706c'}"/><text x="${f1(left ? tx - 4.4 : tx + 4.4)}" y="${f1(ty)}" text-anchor="${left ? 'end' : 'start'}" fill="${l.on ? '#14532d' : '#7a3b38'}" stroke="rgba(255,255,255,.9)" stroke-width="1.8" paint-order="stroke">${l.label}${l.on ? ' · open' : ' · closed'}</text></g>`);
      });
      if (making) [[150, 120], [196, 150], [252, 128]].forEach(([x, y], gi) => gun(x, y, gi));
      [[8, 226, 0.8], [26, 234, 0.65], [380, 230, 0.8], [396, 222, 0.95]].forEach(([x, y, sc]) => tree(x, y, sc));
    }
    return `<svg viewBox="0 0 400 240" preserveAspectRatio="${opts.align || 'xMidYMid'} slice" aria-hidden="true" focusable="false">${out.join('')}</svg>`;
  };
})();
