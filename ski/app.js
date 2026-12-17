'use strict';
// Should we go skiing at Cranmore? One answer up top, the next 10 days under it, and the drive from North Falmouth.
// Data (all fetched by the browser, no server):
//   NWS api.weather.gov  – the official forecast grid (hourly snow, ice, wind chill, gusts) for Cranmore and six points
//                          along the drive, days 1–7; active alerts; the latest observation at Fryeburg (KIZG); and the
//                          Gray, ME forecasters' discussion.
//   NOAA GFS model       – via Open-Meteo: days 8–10, the hours NWS doesn't cover, and the past 3 days of snowfall.
// Cranmore's own trail and lift report has no feed a page on another site may read, so it is a link.

const TZ = 'America/New_York';
const RESORT = { name: 'Cranmore', lat: 44.0556, lon: -71.1092 };
// the usual way up: Rt 28 → I-495 → I-95 → Spaulding Turnpike → Rt 16; minutes from home at a normal pace
const ROUTE = [
  { name: 'North Falmouth', lat: 41.6565, lon: -70.6205, min: 0 },
  { name: 'Bourne Bridge', lat: 41.7454, lon: -70.5986, min: 15 },
  { name: 'I-495 · Lowell', lat: 42.6334, lon: -71.3162, min: 95 },
  { name: 'I-95 · Portsmouth', lat: 43.0718, lon: -70.7626, min: 135 },
  { name: 'Rt 16 · Rochester', lat: 43.3045, lon: -70.9756, min: 155 },
  { name: 'Rt 16 · Ossipee', lat: 43.6853, lon: -71.1167, min: 185 },
  { name: 'Cranmore', lat: RESORT.lat, lon: RESORT.lon, min: 210, resort: true },
];
const DRIVE_MIN = 210, DRIVE_MILES = 200;
const SKI_FROM = 9, SKI_TO = 16;   // lifts, roughly 9 to 4
const DAYS = 11;                   // today and the next 10
const H = 36e5;

// ---------- time, all in New Hampshire time ----------

const fmtParts = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false });
function local(t) {
  const m = fmtParts.format(new Date(t)).match(/(\d+)\/(\d+)\/(\d+),?\s*(\d+)/);
  return { key: `${m[3]}-${m[1]}-${m[2]}`, hour: +m[4] % 24 };
}
function addDays(key, n) {
  const p = key.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10);
}
// the hour number (epoch hours) of local midnight on a day
function midnightHour(key) {
  const p = key.split('-').map(Number);
  for (const off of [5, 4]) {
    const t = Date.UTC(p[0], p[1] - 1, p[2], off);
    const l = local(t);
    if (l.key === key && l.hour === 0) return t / H;
  }
  return Date.UTC(p[0], p[1] - 1, p[2], 5) / H;
}
const hourOf = (key, h) => midnightHour(key) + h;   // fine for ski season: no clock change between Nov and Mar
function dayName(key, i) {
  const d = new Date(key + 'T12:00:00Z');
  const wk = d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  return { long: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : wk, wk, short: wk.slice(0, 3), date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }), dow: d.getUTCDay() };
}
const clock = (h) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
const clockMin = (m) => { m = ((m % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mm = m % 60; return `${h % 12 || 12}:${String(mm).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r0 = (n) => Math.round(n);
const inch = (n) => (n >= 9.5 ? Math.round(n) : Math.round(n * 10) / 10) + '″';

// ---------- fetching ----------

const within = (ms, p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timed out')), ms))]);
function getJSON(url) {
  return within(20000, fetch(url, { headers: { Accept: 'application/geo+json, application/json' } })).then((res) => {
    if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
    return res.json();
  });
}
const NWS = 'https://api.weather.gov';

// Turn an NWS grid series ("2026-12-17T14:00:00+00:00/PT3H") into one value per hour.
// Amounts (snow, rain, ice) are spread evenly over their hours; everything else holds for each hour.
function series(prop, conv, amount) {
  const out = new Map();
  if (!prop || !prop.values) return out;
  for (const v of prop.values) {
    if (v.value == null) continue;
    const parts = v.validTime.split('/');
    const m = parts[1].match(/P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/);
    const n = ((+(m[1] || 0)) * 24 + +(m[2] || 0)) || 1;
    const h0 = Math.round(Date.parse(parts[0]) / H);
    const val = conv(v.value, prop.uom || '');
    for (let i = 0; i < n; i++) out.set(h0 + i, amount ? val / n : val);
  }
  return out;
}
const toF = (v, u) => (/degF/.test(u) ? v : v * 9 / 5 + 32);
const toMph = (v, u) => (/km_h/.test(u) ? v / 1.609 : /m_s/.test(u) ? v * 2.237 : /kt|knot/.test(u) ? v * 1.151 : v);
const toIn = (v, u) => (/mm/.test(u) ? v / 25.4 : /cm/.test(u) ? v / 2.54 : /m$/.test(u) ? v * 39.37 : v);
const same = (v) => v;

function nwsHours(grid) {
  const p = grid.properties;
  const temp = series(p.temperature, toF), feels = series(p.apparentTemperature, toF), chill = series(p.windChill, toF);
  const pop = series(p.probabilityOfPrecipitation, same), sky = series(p.skyCover, same);
  const snow = series(p.snowfallAmount, toIn, true), qpf = series(p.quantitativePrecipitation, toIn, true), ice = series(p.iceAccumulation, toIn, true);
  const wind = series(p.windSpeed, toMph), gust = series(p.windGust, toMph);
  const wx = new Map();
  for (const v of (p.weather && p.weather.values) || []) {
    const words = (v.value || []).filter((w) => w && w.weather).map((w) => w.weather.replace(/_/g, ' ')).join(', ');
    if (!words) continue;
    const parts = v.validTime.split('/'), m = parts[1].match(/P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/);
    const n = ((+(m[1] || 0)) * 24 + +(m[2] || 0)) || 1, h0 = Math.round(Date.parse(parts[0]) / H);
    for (let i = 0; i < n; i++) wx.set(h0 + i, words);
  }
  const out = new Map();
  for (const h of temp.keys()) {
    const t = temp.get(h), s = snow.get(h) || 0, q = qpf.get(h) || 0, ic = ice.get(h) || 0;
    const f = feels.has(h) ? feels.get(h) : chill.has(h) ? Math.min(t, chill.get(h)) : t;
    // rain is the liquid that isn't falling as snow (about 10:1) or ice, when it's above freezing
    const rain = t > 33 ? Math.max(0, q - s / 10 - ic) : 0;
    out.set(h, { temp: t, feels: f, pop: pop.get(h) || 0, sky: sky.has(h) ? sky.get(h) : null, snow: s, rain, ice: ic,
      wind: wind.get(h), gust: Math.max(gust.get(h) || 0, wind.get(h) || 0), wx: wx.get(h) || '', src: 'nws' });
  }
  return out;
}

// A point's NWS forecast grid, its zone alerts and (for the resort) the day-by-day text
function loadNWSPoint(lat, lon, withText) {
  return getJSON(`${NWS}/points/${lat},${lon}`).then((pt) => Promise.all([
    getJSON(pt.properties.forecastGridData).then(nwsHours),
    withText ? getJSON(pt.properties.forecast).then((f) => f.properties.periods).catch(() => null) : null,
  ])).then((r) => ({ hours: r[0], periods: r[1] }));
}

function loadAlerts() {
  const pts = [RESORT].concat(ROUTE.filter((p) => !p.resort && p.min > 0));
  return Promise.all(pts.map((p) => getJSON(`${NWS}/alerts/active?point=${p.lat},${p.lon}`).then((d) => d.features.map((f) => Object.assign({ where: p.resort || p === RESORT ? 'Cranmore' : p.name }, f.properties))).catch(() => [])))
    .then((lists) => {
      const seen = {};
      const all = [];
      for (const list of lists) for (const a of list) {
        if (seen[a.id]) { if (seen[a.id].where.indexOf(a.where) < 0) seen[a.id].where += ', ' + a.where; continue; }
        seen[a.id] = a; all.push(a);
      }
      return all.map((a) => ({ id: a.id, event: a.event, severity: a.severity, headline: a.headline, ends: a.ends || a.expires, where: a.where }));
    });
}

function loadObs() {
  return getJSON(`${NWS}/stations/KIZG/observations/latest`).then((d) => {
    const p = d.properties;
    return { t: Date.parse(p.timestamp), temp: p.temperature && p.temperature.value != null ? toF(p.temperature.value, '') : null,
      text: p.textDescription || '', snowDepth: p.snowDepth && p.snowDepth.value != null ? toIn(p.snowDepth.value, 'm') : null,
      wind: p.windSpeed && p.windSpeed.value != null ? toMph(p.windSpeed.value, p.windSpeed.unitCode || 'km_h') : null };
  });
}

function loadDiscussion() {
  return getJSON(`${NWS}/products/types/AFD/locations/GYX`).then((l) => getJSON(l['@graph'][0]['@id'])).then((p) => {
    const text = p.productText || '';
    const pick = (name) => {
      const m = text.match(new RegExp('^\\.' + name + '[^\\n]*?\\.\\.\\.\\s*([\\s\\S]*?)(?=\\n\\s*\\n\\s*\\.|\\n\\s*&&|\\n\\s*\\$\\$)', 'm'));
      return m ? m[1].replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim() : '';
    };
    return { issued: p.issuanceTime, key: pick('KEY MESSAGES'), synopsis: pick('SYNOPSIS') };
  });
}

// NOAA's GFS for the resort (with the past 3 days) and every point on the drive, in one request
function loadGFS() {
  const pts = [RESORT].concat(ROUTE.filter((p) => !p.resort));
  const q = ['latitude=' + pts.map((p) => p.lat).join(','), 'longitude=' + pts.map((p) => p.lon).join(','),
    'hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,rain,snowfall,weather_code,cloud_cover,wind_speed_10m,wind_gusts_10m',
    'models=gfs_seamless', 'temperature_unit=fahrenheit', 'wind_speed_unit=mph', 'precipitation_unit=inch', 'timezone=GMT', 'past_days=3', 'forecast_days=' + DAYS].join('&');
  return getJSON('https://api.open-meteo.com/v1/forecast?' + q).then((data) => {
    const list = Array.isArray(data) ? data : [data];
    return list.map((d) => {
      const h = d.hourly, out = new Map();
      h.time.forEach((t, i) => {
        if (h.temperature_2m[i] == null) return;
        const code = h.weather_code[i];
        const frz = code === 56 || code === 57 || code === 66 || code === 67;
        out.set(Math.round(Date.parse(t + 'Z') / H), { temp: h.temperature_2m[i], feels: h.apparent_temperature[i], pop: h.precipitation_probability[i] || 0,
          sky: h.cloud_cover[i], snow: h.snowfall[i] || 0, rain: frz ? 0 : h.rain[i] || 0, ice: frz ? h.precipitation[i] || 0 : 0,
          wind: h.wind_speed_10m[i], gust: Math.max(h.wind_gusts_10m[i] || 0, h.wind_speed_10m[i] || 0), code, wx: '', src: 'gfs' });
      });
      return out;
    });
  });
}

// Run a loader; keep the last good copy for up to `hours` in case a source is down
function cached(name, hours, loader, pack, unpack) {
  const key = 'ski:' + name;
  return loader().then((value) => {
    try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), v: pack ? pack(value) : value })); } catch (e) { /* storage full or off */ }
    return { value };
  }).catch((error) => {
    console.error(name, error);
    try {
      const s = JSON.parse(localStorage.getItem(key));
      if (s && Date.now() - s.at < hours * H) return { value: unpack ? unpack(s.v) : s.v, staleSince: s.at, error };
    } catch (e) { /* bad copy */ }
    return { value: null, error };
  });
}
const packMap = (m) => (m ? Array.from(m.entries()) : null);
const unpackMap = (a) => (a ? new Map(a) : null);
const packPoint = (p) => ({ hours: packMap(p.hours), periods: p.periods });
const unpackPoint = (p) => ({ hours: unpackMap(p.hours), periods: p.periods });

// ---------- one day: what it'll be like, and is it worth the drive? ----------

// prefer the official NWS hour; fall back on GFS
function merged(nws, gfs) {
  return (h) => (nws && nws.get(h)) || (gfs && gfs.get(h)) || null;
}
const sum = (arr, f) => arr.reduce((s, x) => s + (x ? f(x) : 0), 0);
const max = (arr, f) => arr.reduce((m, x) => (x && f(x) != null && f(x) > m ? f(x) : m), -Infinity);
const min = (arr, f) => arr.reduce((m, x) => (x && f(x) != null && f(x) < m ? f(x) : m), Infinity);

function skyWord(hrs) {
  const s = hrs.filter((x) => x && x.sky != null);
  if (!s.length) return null;
  return s.reduce((a, x) => a + x.sky, 0) / s.length;
}

function summarizeDay(state, key, i) {
  const at = merged(state.resort.nws, state.resort.gfs);
  const ski = [];
  for (let h = SKI_FROM; h < SKI_TO; h++) ski.push(at(hourOf(key, h)));
  const all = [];
  for (let h = 0; h < 24; h++) all.push(at(hourOf(key, h)));
  const before = [];   // the 48 hours before first chair: that's the fresh snow
  for (let h = -39; h < SKI_FROM; h++) before.push(at(hourOf(key, h)));
  const overnight = before.slice(-17);   // 4pm the day before to 9am
  const known = ski.filter(Boolean);
  if (!known.length) return null;
  const d = {
    key, i, name: dayName(key, i),
    hi: max(all, (x) => x.temp), lo: min(all, (x) => x.temp),
    feelsMin: min(ski, (x) => x.feels), tempSki: max(ski, (x) => x.temp),
    snowDay: sum(all, (x) => x.snow), snowSki: sum(ski, (x) => x.snow), overnight: sum(overnight, (x) => x.snow), fresh: sum(before, (x) => x.snow),
    rainSki: sum(ski, (x) => x.rain), iceDay: sum(all, (x) => x.ice), popSki: max(ski, (x) => x.pop),
    gust: max(ski, (x) => x.gust), wind: max(ski, (x) => x.wind), sky: skyWord(ski),
    src: known.filter((x) => x.src === 'nws').length >= known.length / 2 ? 'nws' : 'gfs',
    text: '',
  };
  if (state.resort.periods) {
    const p = state.resort.periods.find((x) => x.isDaytime && x.startTime.slice(0, 10) === key);
    if (p) { d.text = p.shortForecast; d.detail = p.detailedForecast; }
  }
  d.cond = condition(d);
  d.drive = driveFor(state, key, state.leave, state.back);
  judge(d, state);
  return d;
}

function condition(d) {
  if (d.iceDay > 0.01) return { icon: 'mix', word: 'Freezing rain' };
  if (d.rainSki > 0.05 && d.snowSki > 0.3) return { icon: 'mix', word: 'Rain & snow' };
  if (d.rainSki > 0.05) return { icon: 'rain', word: 'Rain' };
  if (d.snowSki >= 0.3 || d.snowDay >= 1) return { icon: 'snow', word: d.snowDay >= 4 ? 'Heavy snow' : 'Snow' };
  if (d.sky == null) return { icon: 'cloud', word: 'Cloudy' };
  if (d.sky < 30) return { icon: 'sun', word: 'Sunny' };
  if (d.sky < 70) return { icon: 'partly', word: 'Partly sunny' };
  return { icon: 'cloud', word: 'Cloudy' };
}

// The drive on a given day: leave home at `leave` (minutes after midnight), leave the mountain at `back`
function driveFor(state, key, leave, back) {
  const legs = [];
  ROUTE.forEach((p, idx) => {
    const src = p.resort ? state.resort : state.route[idx];
    if (!src) return;
    const at = merged(src.nws, src.gfs);
    const go = leave + p.min, ret = back + (DRIVE_MIN - p.min);
    const hGo = hourOf(key, 0) + Math.floor(go / 60), hRet = hourOf(key, 0) + Math.floor(ret / 60);
    // snow falling in the hour you pass, plus the 3 hours before (it's still on the road)
    const span = (h0) => { const a = []; for (let h = h0 - 3; h <= h0; h++) a.push(at(h)); return a; };
    legs.push({ name: p.name, goMin: go, retMin: ret, go: roadAt(at(hGo), span(hGo)), ret: roadAt(at(hRet), span(hRet)) });
  });
  const level = (dir) => legs.reduce((m, l) => Math.max(m, l[dir] ? l[dir].lv : 0), 0);
  return { legs, goLv: level('go'), retLv: level('ret') };
}
function roadAt(x, span) {
  if (!x) return null;
  const snow = sum(span, (y) => y.snow), ice = sum(span, (y) => y.ice), rain = sum(span, (y) => y.rain);
  let lv = 0, word = 'Dry';
  if (ice > 0.01) { lv = 2; word = 'Freezing rain'; }
  else if (snow >= 1) { lv = 2; word = `Snow, ${inch(snow)}`; }
  else if (snow >= 0.2) { lv = 1; word = `Light snow`; }
  else if (rain > 0.02 && x.temp <= 34) { lv = 2; word = 'Rain near freezing'; }
  else if (rain > 0.02) { lv = 0; word = 'Wet'; }
  return { lv, word, temp: x.temp };
}

function isBusy(d) {
  const md = d.key.slice(5);
  if (md >= '12-24' || md <= '01-01') return 'Holiday week: busy';
  if (d.name.dow === 0 || d.name.dow === 6) return 'Weekend: busier';
  return '';
}

function judge(d, state) {
  const bad = [], good = [];
  const g = r0(d.gust), f = r0(d.feelsMin);
  if (d.iceDay > 0.01) bad.push([2, 'Freezing rain']);
  if (d.rainSki >= 0.1) bad.push([2, 'Rain on the slopes']);
  else if (d.rainSki >= 0.02) bad.push([1, 'Some rain']);
  if (g >= 45) bad.push([2, `Gusts to ${g} mph: lifts may stop`]);
  else if (g >= 32) bad.push([1, `Windy, gusts to ${g} mph`]);
  if (f <= -15) bad.push([2, `Wind chill ${f}°`]);
  else if (f <= 0) bad.push([1, `Feels like ${f}°`]);
  if (d.tempSki >= 46) bad.push([1, `Warm (${r0(d.tempSki)}°): slushy`]);
  const dl = Math.max(d.drive.goLv, d.drive.retLv);
  if (dl) bad.push([dl, dl === 2 ? 'Rough drive' : 'Some snow on the drive']);

  if (d.fresh >= 6) good.push(`Powder: ${inch(d.fresh)} in 48 hrs`);
  else if (d.fresh >= 2) good.push(`Fresh snow: ${inch(d.fresh)}`);
  if (d.snowSki >= 1 && !bad.length) good.push(`Snowing while you ski`);
  if (d.cond.icon === 'sun') good.push('Sunny');
  if (f > 5 && d.tempSki < 40 && g < 25) good.push(`Comfortable, ${r0(d.tempSki)}°`);

  d.bad = bad.sort((a, b) => b[0] - a[0]);
  d.good = good;
  d.level = bad.length ? Math.max.apply(null, bad.map((b) => b[0])) : 0;
  d.busy = isBusy(d);
  // too late to make the drive today?
  if (d.i === 0) {
    const nowMin = local(Date.now()).hour * 60 + new Date().getMinutes();
    if (nowMin + DRIVE_MIN > SKI_TO * 60 - 120) d.late = true;
  }
  d.score = 100 - 45 * bad.filter((b) => b[0] === 2).length - 15 * bad.filter((b) => b[0] === 1).length
    + Math.min(30, d.fresh * 4) + (d.cond.icon === 'sun' ? 8 : d.cond.icon === 'partly' ? 4 : 0)
    - (d.busy ? 6 : 0) - (d.src === 'gfs' ? 6 : 0) - d.i * 0.5;
}

// ---------- drawing ----------

const ICONS = {
  sun: '<circle cx="12" cy="12" r="4.5" class="i-sun"/><g class="i-ray"><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></g>',
  partly: '<circle cx="9" cy="9" r="3.6" class="i-sun"/><g class="i-ray"><path d="M9 2.5v1.6M2.5 9h1.6M4.4 4.4l1.1 1.1M13.6 4.4l-1.1 1.1"/></g><path class="i-cloud" d="M8 20h9.5a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.2A3 3 0 0 0 8 20Z"/>',
  cloud: '<path class="i-cloud" d="M6.5 19h11a4 4 0 0 0 .5-8 6 6 0 0 0-11.6 1.5A3.3 3.3 0 0 0 6.5 19Z"/>',
  snow: '<path class="i-cloud" d="M6.5 14h11a3.6 3.6 0 0 0 .5-7.2 5.6 5.6 0 0 0-10.9 1.4A3 3 0 0 0 6.5 14Z"/><g class="i-snow"><circle cx="8" cy="17.5" r="1.1"/><circle cx="12" cy="19.5" r="1.1"/><circle cx="16" cy="17.5" r="1.1"/><circle cx="10" cy="22" r="1"/><circle cx="14" cy="22" r="1"/></g>',
  rain: '<path class="i-cloud" d="M6.5 14h11a3.6 3.6 0 0 0 .5-7.2 5.6 5.6 0 0 0-10.9 1.4A3 3 0 0 0 6.5 14Z"/><g class="i-rain"><path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3"/></g>',
  mix: '<path class="i-cloud" d="M6.5 14h11a3.6 3.6 0 0 0 .5-7.2 5.6 5.6 0 0 0-10.9 1.4A3 3 0 0 0 6.5 14Z"/><g class="i-rain"><path d="M8 17l-1 3M14 17l-1 3"/></g><g class="i-snow"><circle cx="11" cy="19" r="1.1"/><circle cx="17" cy="19" r="1.1"/></g>',
};
const icon = (name, cls) => `<svg class="wx ${cls || ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.cloud}</svg>`;
const LEVEL = [{ cls: 'go', word: 'Go' }, { cls: 'maybe', word: 'Maybe' }, { cls: 'skip', word: 'Skip' }];
const $ = (id) => document.getElementById(id);

function hourIcon(x) {
  if (!x) return 'cloud';
  if (x.ice > 0.005) return 'mix';
  if (x.snow >= 0.05 && x.rain > 0.01) return 'mix';
  if (x.snow >= 0.05) return 'snow';
  if (x.rain > 0.01) return 'rain';
  if (x.sky == null) return 'cloud';
  return x.sky < 30 ? 'sun' : x.sky < 70 ? 'partly' : 'cloud';
}

function renderAnswer(state) {
  const days = state.days.filter(Boolean);
  const cand = days.filter((d) => !d.late);
  if (!cand.length) { $('answer').innerHTML = '<p class="loading">No forecast yet.</p>'; return; }
  const goDays = cand.filter((d) => d.level === 0).sort((a, b) => b.score - a.score);
  const maybe = cand.filter((d) => d.level === 1).sort((a, b) => b.score - a.score);
  const best = goDays[0] || maybe[0] || cand.slice().sort((a, b) => b.score - a.score)[0];
  const when = best.i === 0 ? 'today' : best.i === 1 ? 'tomorrow' : best.name.wk;
  let head, cls;
  if (best.level === 0) { head = best.i <= 1 ? `Yes, go ${when}.` : `Go ${when}.`; cls = 'go'; }
  else if (best.level === 1) { head = `Maybe ${when}.`; cls = 'maybe'; }
  else { head = 'Not this week.'; cls = 'skip'; }
  const others = goDays.filter((d) => d !== best).sort((a, b) => a.i - b.i).slice(0, 3).map((d) => (d.i === 1 ? 'tomorrow' : d.i < 7 ? d.name.wk : `${d.name.short} ${d.name.date}`));
  const why = best.level < 2 ? best.good.concat(best.bad.map((b) => b[1])) : [];
  const today = days[0];
  $('answer').className = 'answer ' + cls;
  $('answer').innerHTML = `
    <p class="eyebrow">Should we go skiing at Cranmore?</p>
    <h1>${esc(head)}</h1>
    <p class="answer-date">${best.level < 2 ? `${esc(best.name.wk)}, ${esc(best.name.date)} · ${icon(best.cond.icon, 'sm')} ${esc(best.cond.word)}, ${r0(best.tempSki)}° on the hill` : 'Rain, wind or a rough drive every day in the next ten.'}</p>
    ${why.length ? `<ul class="why">${why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    ${others.length ? `<p class="also">Also good: ${esc(others.join(', '))}</p>` : ''}
    ${today && today.late ? `<p class="also">Too late to drive up today: it's about ${Math.round(DRIVE_MIN / 30) / 2} hours.</p>` : ''}
    <div class="answer-actions">
      <button type="button" class="btn btn-primary" data-pick="${best.key}">See ${best.i === 0 ? 'today' : best.i === 1 ? 'tomorrow' : esc(best.name.wk)}</button>
      <a class="btn btn-ghost" href="https://cranmore.com/snow-report" target="_blank" rel="noopener">Is it open? Cranmore's report ↗</a>
    </div>`;
}

function renderStrip(state) {
  $('days').innerHTML = state.days.map((d, idx) => {
    if (!d) return '';
    const lv = d.late ? { cls: 'late', word: 'Too late' } : LEVEL[d.level];
    const snow = d.snowDay >= 0.1 ? `<span class="d-snow">${inch(d.snowDay)}</span>` : '';
    return `<button type="button" class="day ${d.key === state.pick ? 'on' : ''} ${d.src === 'gfs' ? 'model' : ''}" data-pick="${d.key}" aria-pressed="${d.key === state.pick}">
      <span class="d-name">${esc(d.i < 2 ? d.name.long : d.name.short)}</span>
      <span class="d-date">${esc(d.name.date)}</span>
      ${icon(d.cond.icon)}
      <span class="d-temp"><b>${r0(d.hi)}°</b> ${r0(d.lo)}°</span>
      ${snow || '<span class="d-snow none">–</span>'}
      <span class="pill ${lv.cls}">${lv.word}</span>
    </button>`;
  }).join('');
}

function renderDay(state) {
  const d = state.days.find((x) => x && x.key === state.pick) || state.days.find(Boolean);
  if (!d) return;
  const at = merged(state.resort.nws, state.resort.gfs);
  const lv = d.late ? { cls: 'late', word: 'Too late to drive up' } : LEVEL[d.level];
  const hours = [];
  for (let h = SKI_FROM - 1; h <= SKI_TO; h++) hours.push([h, at(hourOf(d.key, h))]);
  const facts = [
    ['New snow before first chair', d.fresh >= 0.1 ? inch(d.fresh) : 'None', 'last 48 hours'],
    ['Snow while skiing', d.snowSki >= 0.1 ? inch(d.snowSki) : 'None', '9am–4pm'],
    ['Coldest it feels', `${r0(d.feelsMin)}°`, 'wind chill'],
    ['Strongest gusts', `${r0(d.gust)} mph`, d.gust >= 40 ? 'lift holds likely' : d.gust >= 30 ? 'top may be closed' : 'lifts fine'],
  ];
  $('day').innerHTML = `
    <header class="day-head">
      <div>
        <h2>${esc(d.name.long)} <span class="muted">${esc(d.i < 2 ? d.name.wk + ', ' : '')}${esc(d.name.date)}</span></h2>
        <p class="day-text">${esc(d.text || d.cond.word)}${d.busy ? ` · <span class="muted">${esc(d.busy)}</span>` : ''}</p>
      </div>
      <span class="pill lg ${lv.cls}">${lv.word}</span>
    </header>
    ${d.bad.length || d.good.length ? `<ul class="reasons">${d.bad.map((b) => `<li class="r-${b[0] === 2 ? 'skip' : 'maybe'}">${esc(b[1])}</li>`).join('')}${d.good.map((g) => `<li class="r-go">${esc(g)}</li>`).join('')}</ul>` : ''}
    <dl class="facts">${facts.map((f) => `<div><dt>${esc(f[0])}</dt><dd>${esc(f[1])}</dd><dd class="sub">${esc(f[2])}</dd></div>`).join('')}</dl>
    <div class="hours" role="table" aria-label="Hour by hour on the mountain">
      ${hours.map((p) => { const x = p[1]; return x ? `<div class="hr" role="row">
        <span class="h-t">${clock(p[0])}</span>${icon(hourIcon(x), 'sm')}
        <span class="h-temp">${r0(x.temp)}°</span><span class="h-feels">feels ${r0(x.feels)}°</span>
        <span class="h-snow">${x.snow >= 0.05 ? inch(x.snow) : x.rain > 0.01 ? 'rain' : ''}</span>
        <span class="h-wind ${x.gust >= 40 ? 'hot' : ''}">${r0(x.wind || 0)}<small>–${r0(x.gust)} mph</small></span></div>` : ''; }).join('')}
    </div>
    <p class="src">${d.src === 'nws' ? 'National Weather Service forecast' : 'NOAA GFS model: beyond the official forecast, so less certain'}${d.detail ? ` · <span class="muted">${esc(d.detail)}</span>` : ''}</p>
    ${renderDrive(d, state)}`;
}

function renderDrive(d, state) {
  const leg = (l, dir) => {
    const c = l[dir];
    const t = dir === 'go' ? l.goMin : l.retMin;
    return `<li class="leg lv${c ? c.lv : 0}"><span class="l-t">${clockMin(t)}</span><span class="l-name">${esc(l.name)}</span>
      <span class="l-wx">${c ? `${esc(c.word)} · ${r0(c.temp)}°` : '<span class="muted">no forecast</span>'}</span></li>`;
  };
  const opts = (sel, from, to, step) => { let s = ''; for (let m = from; m <= to; m += step) s += `<option value="${m}" ${m === sel ? 'selected' : ''}>${clockMin(m)}</option>`; return s; };
  const word = (lv) => (lv === 2 ? 'Rough' : lv === 1 ? 'Some snow' : 'Clear');
  const back = d.drive.legs.slice().reverse();
  return `<section class="drive" aria-label="The drive">
    <div class="drive-head">
      <h3>The drive <span class="muted">· about ${DRIVE_MILES} mi, ${Math.floor(DRIVE_MIN / 60)}h ${DRIVE_MIN % 60}m</span></h3>
      <div class="drive-ctl">
        <label>Leave home <select id="leave">${opts(state.leave, 240, 600, 30)}</select></label>
        <label>Head home <select id="back">${opts(state.back, 720, 1080, 30)}</select></label>
      </div>
    </div>
    <div class="legs">
      <div><h4>Up <span class="pill ${['go', 'maybe', 'skip'][d.drive.goLv]}">${word(d.drive.goLv)}</span></h4><ol>${d.drive.legs.map((l) => leg(l, 'go')).join('')}</ol></div>
      <div><h4>Home <span class="pill ${['go', 'maybe', 'skip'][d.drive.retLv]}">${word(d.drive.retLv)}</span></h4><ol>${back.map((l) => leg(l, 'ret')).join('')}</ol></div>
    </div>
    <p class="src">Road weather is the forecast where you'll be at that time, counting snow from the 3 hours before. It isn't traffic: check <a href="https://www.google.com/maps/dir/North+Falmouth,+MA/Cranmore+Mountain+Resort,+North+Conway,+NH" target="_blank" rel="noopener">Google Maps</a> before you leave.</p>
  </section>`;
}

function renderSnow(state) {
  const gfs = state.resort.gfs, now = Math.floor(Date.now() / H);
  let past = null;
  if (gfs) { past = 0; for (let h = now - 72; h < now; h++) { const x = gfs.get(h); if (x) past += x.snow; } }
  const next = [];
  const at = merged(state.resort.nws, state.resort.gfs);
  let n3 = 0;
  for (let h = now; h < now + 72; h++) { const x = at(h); if (x) n3 += x.snow; }
  const o = state.obs;
  const cards = [
    ['Last 3 days', past != null ? (past >= 0.1 ? inch(past) : 'None') : '–', 'snow fell (NOAA GFS estimate)'],
    ['Next 3 days', n3 >= 0.1 ? inch(n3) : 'None', 'snow forecast (NWS)'],
    ['Right now', o && o.temp != null ? `${r0(o.temp)}°` : '–', o ? `${o.text || 'Fryeburg airport'} · KIZG` : 'Fryeburg airport (KIZG)'],
  ];
  if (o && o.snowDepth != null) cards.push(['On the ground', inch(o.snowDepth), 'at Fryeburg airport']);
  next.push(cards.map((c) => `<div class="stat"><dt>${esc(c[0])}</dt><dd>${esc(c[1])}</dd><dd class="sub">${esc(c[2])}</dd></div>`).join(''));
  const disc = state.disc;
  $('snow').innerHTML = `
    <h2>Snow</h2>
    <dl class="stats">${next.join('')}</dl>
    <div class="links">
      <a class="link-card" href="https://cranmore.com/snow-report" target="_blank" rel="noopener"><b>Cranmore mountain report</b><span>Trails and lifts open, base depth, grooming, hours. The only place for these.</span></a>
      <a class="link-card" href="https://www.nohrsc.noaa.gov/nearest/index.html?city=North+Conway%2C+NH&county=&l=5&u=e" target="_blank" rel="noopener"><b>NOAA snow analysis</b><span>Measured snow depth and new snow from stations near North Conway (NOHRSC).</span></a>
      <a class="link-card" href="https://maps.cocorahs.org/?maptype=snowfall&units=us&base=std&cp=BluYlwRed&datetype=daily&displayna=0&nwslabels=0&counties=0&cwa=0&rfc=0&state=0&lat=44.05&lng=-71.13&zoom=10" target="_blank" rel="noopener"><b>CoCoRaHS snowfall</b><span>This morning's measurements from volunteer weather spotters, on a map.</span></a>
    </div>
    ${disc && (disc.key || disc.synopsis) ? `<details class="disc"><summary>What the forecasters in Gray, Maine are saying</summary>
      <p>${esc(disc.key || disc.synopsis)}</p>
      <p class="src">NWS Gray, ME area forecast discussion · <a href="https://forecast.weather.gov/product.php?site=GYX&issuedby=GYX&product=AFD" target="_blank" rel="noopener">read it all</a></p></details>` : ''}`;
}

function renderAlerts(state) {
  const list = (state.alerts || []).filter((a) => !/^Test/i.test(a.event));
  $('alerts').hidden = !list.length;
  $('alerts').innerHTML = list.map((a) => `<div class="alert ${/warning/i.test(a.event) ? 'warn' : ''}"><b>${esc(a.event)}</b> <span>${esc(a.where)}${a.ends ? ` · until ${esc(new Date(a.ends).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', hour: 'numeric', minute: '2-digit' }))}` : ''}</span></div>`).join('');
}

function renderStatus(state) {
  const s = state.status;
  const bits = [];
  const t = new Date(state.loadedAt).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  bits.push(`Updated ${t}`);
  const down = Object.keys(s).filter((k) => s[k] && s[k].error && !s[k].staleSince);
  const stale = Object.keys(s).filter((k) => s[k] && s[k].staleSince);
  if (stale.length) bits.push(`saved copy for ${stale.join(', ')}`);
  if (down.length) bits.push(`couldn't load ${down.join(', ')}`);
  $('status').textContent = bits.join(' · ');
}

function render(state) {
  state.days = [];
  const today = local(Date.now()).key;
  for (let i = 0; i < DAYS; i++) state.days.push(summarizeDay(state, addDays(today, i), i));
  if (!state.pick || !state.days.some((d) => d && d.key === state.pick)) {
    const first = state.days.find((d) => d && !d.late);
    state.pick = first ? first.key : today;
  }
  renderAnswer(state);
  renderStrip(state);
  renderDay(state);
  renderSnow(state);
  renderAlerts(state);
  renderStatus(state);
}

// ---------- start ----------

const state = { resort: {}, route: [], leave: 360, back: 960, pick: null };
try {
  const p = JSON.parse(localStorage.getItem('ski:prefs')) || {};
  if (p.leave) state.leave = p.leave;
  if (p.back) state.back = p.back;
} catch (e) { /* first visit */ }

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pick]');
  if (!b || !state.loadedAt) return;
  state.pick = b.getAttribute('data-pick');
  renderStrip(state); renderDay(state);
  if (b.closest('#answer')) $('day').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
document.addEventListener('change', (e) => {
  if (e.target.id !== 'leave' && e.target.id !== 'back') return;
  state[e.target.id] = +e.target.value;
  try { localStorage.setItem('ski:prefs', JSON.stringify({ leave: state.leave, back: state.back })); } catch (err) { /* off */ }
  render(state);
});

function load() {
  const routePts = ROUTE.filter((p) => !p.resort);
  return Promise.all([
    cached('nws', 12, () => loadNWSPoint(RESORT.lat, RESORT.lon, true), packPoint, unpackPoint),
    cached('gfs', 12, loadGFS, (l) => l.map(packMap), (l) => l.map(unpackMap)),
    Promise.all(routePts.map((p, i) => cached('route' + i, 12, () => loadNWSPoint(p.lat, p.lon, false), packPoint, unpackPoint))),
    cached('alerts', 1, loadAlerts),
    cached('obs', 3, loadObs),
    cached('afd', 12, loadDiscussion),
  ]).then((r) => {
    const nws = r[0], gfs = r[1], route = r[2];
    const g = gfs.value || [];
    state.resort = { nws: nws.value && nws.value.hours, periods: nws.value && nws.value.periods, gfs: g[0] || null };
    state.route = routePts.map((p, i) => ({ nws: route[i].value && route[i].value.hours, gfs: g[i + 1] || null }));
    state.alerts = r[3].value || [];
    state.obs = r[4].value;
    state.disc = r[5].value;
    const routeErr = route.filter((x) => x.error);
    state.status = { 'NWS forecast': nws, 'GFS model': gfs, alerts: r[3], 'Fryeburg obs': r[4], discussion: r[5],
      'road forecast': routeErr.length ? { error: true, staleSince: routeErr.every((x) => x.staleSince) ? routeErr[0].staleSince : 0 } : null };
    state.loadedAt = Date.now();
    if (!state.resort.nws && !state.resort.gfs) {
      $('answer').innerHTML = '<p class="eyebrow">Should we go skiing at Cranmore?</p><h1>No forecast right now.</h1><p class="answer-date">The weather services didn\'t answer. Try again in a few minutes.</p>';
      return;
    }
    render(state);
  });
}

load();
setInterval(load, 30 * 60 * 1000);
