'use strict';
// Should we go skiing at Cranmore? One answer up top, the next 10 days under it, the mountain's own report, and a
// trip planner for the drive from North Falmouth.
// Data (all fetched by the browser, no server):
//   NWS api.weather.gov  – the official forecast grid (hourly snow, ice, wind chill, gusts, humidity) for Cranmore and
//                          six points along the drive, days 1–7; active alerts; the latest observation at Fryeburg
//                          (KIZG); and the Gray, ME forecasters' discussion.
//   NOAA GFS model       – via Open-Meteo: days 8–10, the hours NWS doesn't cover, snow so far this season, natural
//                          snow on the ground, sunrise and sunset.
//   cranmore.json        – Cranmore's own report, hours, events and cams, saved here every couple of hours by
//                          tools/ski-report.js (a browser can't read cranmore.com from another site), and
//                          cranmore-history.json, one snapshot a day, for which trails were open when.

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
const DAYS = 11;                   // today and the next 10
const SNOWMAKING_WB = 27;          // °F wet-bulb: cold and dry enough to make snow
const H = 36e5;

// ---------- time, all in New Hampshire time ----------

const fmtParts = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
function local(t) {
  const m = fmtParts.format(new Date(t)).match(/(\d+)\/(\d+)\/(\d+),?\s*(\d+):(\d+)/);
  return { key: `${m[3]}-${m[1]}-${m[2]}`, hour: +m[4] % 24, min: (+m[4] % 24) * 60 + +m[5] };
}
function addDays(key, n) {
  const p = key.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10);
}
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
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
const shortTime = (m) => { const h = Math.floor(m / 60), mm = m % 60; return `${h % 12 || 12}${mm ? ':' + String(mm).padStart(2, '0') : ''}${h < 12 ? 'am' : 'pm'}`; };
const hhmm = (s) => { const p = s.split(':').map(Number); return p[0] * 60 + p[1]; };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r0 = (n) => Math.round(n);
const inch = (n) => (n >= 9.5 ? Math.round(n) : Math.round(n * 10) / 10) + '″';
const shortDate = (key) => { const n = dayName(key, 9); return `${n.short} ${n.date}`; };

// wet-bulb temperature (Stull 2011), °F in, °F out
function wetBulb(tF, rh) {
  if (tF == null || rh == null) return null;
  const t = (tF - 32) * 5 / 9;
  const w = t * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) + Math.atan(t + rh) - Math.atan(rh - 1.676331)
    + 0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) - 4.686035;
  return w * 9 / 5 + 32;
}

// ---------- fetching ----------

const within = (ms, p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timed out')), ms))]);
function getJSON(url, opts) {
  return within(25000, fetch(url, Object.assign({ headers: { Accept: 'application/geo+json, application/json' } }, opts))).then((res) => {
    if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
    return res.json();
  });
}
const NWS = 'https://api.weather.gov';
const OPEN_METEO = 'https://api.open-meteo.com/v1/forecast?';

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
  const pop = series(p.probabilityOfPrecipitation, same), sky = series(p.skyCover, same), rh = series(p.relativeHumidity, same);
  const snow = series(p.snowfallAmount, toIn, true), qpf = series(p.quantitativePrecipitation, toIn, true), ice = series(p.iceAccumulation, toIn, true);
  const wind = series(p.windSpeed, toMph), gust = series(p.windGust, toMph);
  const out = new Map();
  for (const h of temp.keys()) {
    const t = temp.get(h), s = snow.get(h) || 0, q = qpf.get(h) || 0, ic = ice.get(h) || 0;
    const f = feels.has(h) ? feels.get(h) : chill.has(h) ? Math.min(t, chill.get(h)) : t;
    // rain is the liquid that isn't falling as snow (about 10:1) or ice, when it's above freezing
    const rain = t > 33 ? Math.max(0, q - s / 10 - ic) : 0;
    out.set(h, { temp: t, feels: f, pop: pop.get(h) || 0, sky: sky.has(h) ? sky.get(h) : null, rh: rh.has(h) ? rh.get(h) : null, snow: s, rain, ice: ic,
      wind: wind.get(h), gust: Math.max(gust.get(h) || 0, wind.get(h) || 0), src: 'nws' });
  }
  return out;
}

// A point's NWS forecast grid and (for the resort) the day-by-day text
function loadNWSPoint(lat, lon, withText) {
  return getJSON(`${NWS}/points/${lat},${lon}`).then((pt) => Promise.all([
    getJSON(pt.properties.forecastGridData).then(nwsHours),
    withText ? getJSON(pt.properties.forecast).then((f) => f.properties.periods).catch(() => null) : null,
  ])).then((r) => ({ hours: r[0], periods: r[1] }));
}

function loadAlerts() {
  const pts = [RESORT].concat(ROUTE.filter((p) => !p.resort && p.min > 0));
  return Promise.all(pts.map((p) => getJSON(`${NWS}/alerts/active?point=${p.lat},${p.lon}`).then((d) => d.features.map((f) => Object.assign({ where: p === RESORT ? 'Cranmore' : p.name }, f.properties))).catch(() => [])))
    .then((lists) => {
      const seen = {};
      const all = [];
      for (const list of lists) for (const a of list) {
        const k = a.event + '|' + (a.ends || a.expires);   // the same advisory issued for several zones is one alert
        if (seen[k]) { if (seen[k].where.indexOf(a.where) < 0) seen[k].where += ', ' + a.where; continue; }
        seen[k] = a; all.push(a);
      }
      return all.map((a) => ({ id: a.id, event: a.event, severity: a.severity, headline: a.headline, ends: a.ends || a.expires, where: a.where }));
    });
}

function loadObs() {
  return getJSON(`${NWS}/stations/KIZG/observations/latest`).then((d) => {
    const p = d.properties;
    return { t: Date.parse(p.timestamp), temp: p.temperature && p.temperature.value != null ? toF(p.temperature.value, '') : null,
      text: p.textDescription || '', snowDepth: p.snowDepth && p.snowDepth.value != null ? toIn(p.snowDepth.value, 'm') : null };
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
    'hourly=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,rain,snowfall,weather_code,cloud_cover,wind_speed_10m,wind_gusts_10m',
    'models=gfs_seamless', 'temperature_unit=fahrenheit', 'wind_speed_unit=mph', 'precipitation_unit=inch', 'timezone=GMT', 'past_days=3', 'forecast_days=' + DAYS].join('&');
  return getJSON(OPEN_METEO + q).then((data) => {
    const list = Array.isArray(data) ? data : [data];
    return list.map((d) => {
      const h = d.hourly, out = new Map();
      h.time.forEach((t, i) => {
        if (h.temperature_2m[i] == null) return;
        const code = h.weather_code[i];
        const frz = code === 56 || code === 57 || code === 66 || code === 67;
        out.set(Math.round(Date.parse(t + 'Z') / H), { temp: h.temperature_2m[i], feels: h.apparent_temperature[i], rh: h.relative_humidity_2m[i], pop: h.precipitation_probability[i] || 0,
          sky: h.cloud_cover[i], snow: h.snowfall[i] || 0, rain: frz ? 0 : h.rain[i] || 0, ice: frz ? h.precipitation[i] || 0 : 0,
          wind: h.wind_speed_10m[i], gust: Math.max(h.wind_gusts_10m[i] || 0, h.wind_speed_10m[i] || 0), src: 'gfs' });
      });
      return out;
    });
  });
}

// The season at the resort: daily snowfall since Nov 1, natural snow on the ground now, sunrise and sunset
function loadSeason() {
  const today = local(Date.now()).key;
  const y = +today.slice(0, 4), start = (+today.slice(5, 7) >= 8 ? y : y - 1) + '-11-01';
  const past = Math.max(1, Math.min(92, dayDiff(start, today)));
  const q = [`latitude=${RESORT.lat}`, `longitude=${RESORT.lon}`, 'daily=snowfall_sum,sunrise,sunset', 'hourly=snow_depth', 'models=gfs_seamless',
    'precipitation_unit=inch', 'timezone=America%2FNew_York', 'past_days=' + past, 'forecast_days=' + DAYS].join('&');
  return getJSON(OPEN_METEO + q).then((d) => {
    const dl = d.daily, sun = {}, snow = {};
    dl.time.forEach((k, i) => { snow[k] = dl.snowfall_sum[i] || 0; sun[k] = { rise: hhmm(dl.sunrise[i].slice(11, 16)), set: hhmm(dl.sunset[i].slice(11, 16)) }; });
    const nowKey = local(Date.now()), stamp = `${nowKey.key}T${String(nowKey.hour).padStart(2, '0')}:00`;
    const idx = d.hourly.time.indexOf(stamp);
    const depthFt = idx >= 0 ? d.hourly.snow_depth[idx] : null;
    return { start: past < dayDiff(start, today) ? addDays(today, -past) : start, snow, sun, depth: depthFt == null ? null : depthFt * 12 };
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

// ---------- the mountain's own report ----------

// first and last chair on a day, from Cranmore's hours page
function liftHours(state, key) {
  const hrs = state.cranmore && state.cranmore.hours;
  if (!hrs) return null;
  const dated = (hrs.dated || []).filter((r) => r.from <= key && key >= r.from && key <= r.to);
  const one = dated.find((r) => r.from === r.to) || dated[0];
  if (one) return { open: hhmm(one.open), close: hhmm(one.close), sure: true };
  const dow = new Date(key + 'T12:00:00Z').getUTCDay();
  const w = (hrs.weekly || []).find((r) => r.dow.indexOf(dow) >= 0);
  if (w) return { open: hhmm(w.open), close: hhmm(w.close), sure: false };
  return null;
}
// closed on this day? Only while the report says no lifts are open and names a later reopening day
function closedOn(state, key) {
  const c = state.cranmore;
  if (!c) return null;
  const none = /^0\b/.test(c.openLifts || '');
  if (!none) return null;
  if (c.reopen && key < c.reopen.key) return { until: c.reopen.key };
  if (!c.reopen && key === local(Date.now()).key) return { until: null };
  return null;
}
const eventsOn = (state, key) => ((state.cranmore && state.cranmore.events) || []).filter((e) => e.date === key);

// ---------- one day: what it'll be like, and is it worth the drive? ----------

// prefer the official NWS hour; fall back on GFS
function merged(nws, gfs) {
  return (h) => (nws && nws.get(h)) || (gfs && gfs.get(h)) || null;
}
const sum = (arr, f) => arr.reduce((s, x) => s + (x ? f(x) : 0), 0);
const max = (arr, f) => arr.reduce((m, x) => (x && f(x) != null && f(x) > m ? f(x) : m), -Infinity);
const min = (arr, f) => arr.reduce((m, x) => (x && f(x) != null && f(x) < m ? f(x) : m), Infinity);

function skyAvg(hrs) {
  const s = hrs.filter((x) => x && x.sky != null);
  return s.length ? s.reduce((a, x) => a + x.sky, 0) / s.length : null;
}

// hours cold and dry enough for snowmaking, from 4pm the day before to 9am
function snowmakingHours(at, key) {
  let n = 0, known = 0;
  for (let h = -8; h < 9; h++) {
    const x = at(hourOf(key, h));
    const wb = x && wetBulb(x.temp, x.rh);
    if (wb == null) continue;
    known++;
    if (wb <= SNOWMAKING_WB) n++;
  }
  return known ? n : null;
}

// a guess at the surface from the last three days: rain then a hard freeze is boilerplate ice
function surface(at, key, fresh) {
  let rain = 0, lastRain = null;
  for (let h = -63; h < 9; h++) { const x = at(hourOf(key, h)); if (x && x.rain > 0.01) { rain += x.rain; lastRain = h; } }
  if (fresh >= 3) return null;
  if (rain >= 0.1 && lastRain != null) {
    let coldest = Infinity;
    for (let h = lastRain + 1; h < 12; h++) { const x = at(hourOf(key, h)); if (x) coldest = Math.min(coldest, x.temp); }
    if (coldest <= 28) return { lv: 1, word: 'Firm, icy surfaces likely (rain, then a freeze)' };
  }
  return null;
}

function summarizeDay(state, key, i) {
  const at = merged(state.resort.nws, state.resort.gfs);
  const lh = liftHours(state, key) || { open: 9 * 60, close: 16 * 60, sure: false };
  const from = Math.floor(lh.open / 60), to = Math.min(16, Math.ceil(lh.close / 60));   // daytime skiing, not the night session
  const ski = [];
  for (let h = from; h < to; h++) ski.push(at(hourOf(key, h)));
  const all = [];
  for (let h = 0; h < 24; h++) all.push(at(hourOf(key, h)));
  const before = [];   // the 48 hours before first chair: that's the fresh snow
  for (let h = from - 48; h < from; h++) before.push(at(hourOf(key, h)));
  const known = ski.filter(Boolean);
  if (!known.length) return null;
  const d = {
    key, i, name: dayName(key, i), lifts: liftHours(state, key),
    sun: state.season && state.season.sun[key],
    hi: max(all, (x) => x.temp), lo: min(all, (x) => x.temp),
    feelsMin: min(ski, (x) => x.feels), tempSki: max(ski, (x) => x.temp),
    snowDay: sum(all, (x) => x.snow), snowSki: sum(ski, (x) => x.snow), fresh: sum(before, (x) => x.snow),
    rainSki: sum(ski, (x) => x.rain), iceDay: sum(all, (x) => x.ice),
    gust: max(ski, (x) => x.gust), wind: max(ski, (x) => x.wind), sky: skyAvg(ski),
    src: known.filter((x) => x.src === 'nws').length >= known.length / 2 ? 'nws' : 'gfs',
    making: snowmakingHours(at, key), closed: closedOn(state, key), events: eventsOn(state, key), text: '',
  };
  d.surface = surface(at, key, d.fresh);
  if (state.resort.periods) {
    const p = state.resort.periods.find((x) => x.isDaytime && x.startTime.slice(0, 10) === key);
    if (p) { d.text = p.shortForecast; d.detail = p.detailedForecast; }
  }
  d.cond = condition(d);
  // the day's own verdict assumes a day trip: up in the morning, home at last chair
  const leave = Math.max(4 * 60, (d.lifts ? d.lifts.open : 540) - DRIVE_MIN);
  d.drive = { up: legs(state, key, leave, 'up'), home: legs(state, key, Math.min(d.lifts ? d.lifts.close : 960, 16 * 60), 'home') };
  judge(d);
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

// One drive: leave at `start` (minutes after midnight on `key`), `dir` up from home or home from the mountain
function legs(state, key, start, dir) {
  const pts = dir === 'up' ? ROUTE : ROUTE.slice().reverse();
  const out = pts.map((p) => {
    const idx = ROUTE.indexOf(p);
    const src = p.resort ? state.resort : state.route[idx];
    const at = src ? merged(src.nws, src.gfs) : () => null;
    const m = start + (dir === 'up' ? p.min : DRIVE_MIN - p.min);
    const h0 = hourOf(key, 0) + Math.floor(m / 60);
    const span = [];   // snow falling in the hour you pass, plus the 3 hours before (it's still on the road)
    for (let h = h0 - 3; h <= h0; h++) span.push(at(h));
    return { name: p.name, min: m, road: roadAt(at(h0), span) };
  });
  return { key, start, legs: out, lv: out.reduce((m, l) => Math.max(m, l.road ? l.road.lv : 0), 0), known: out.some((l) => l.road) };
}
function roadAt(x, span) {
  if (!x) return null;
  const snow = sum(span, (y) => y.snow), ice = sum(span, (y) => y.ice), rain = sum(span, (y) => y.rain);
  let lv = 0, word = 'Dry';
  if (ice > 0.01) { lv = 2; word = 'Freezing rain'; }
  else if (snow >= 1) { lv = 2; word = `Snow, ${inch(snow)}`; }
  else if (snow >= 0.2) { lv = 1; word = 'Light snow'; }
  else if (rain > 0.02 && x.temp <= 34) { lv = 2; word = 'Rain near freezing'; }
  else if (rain > 0.02) { word = 'Wet'; }
  return { lv, word, temp: x.temp };
}

function isBusy(d) {
  const md = d.key.slice(5);
  if (md >= '12-24' || md <= '01-01') return 'Holiday week: busy';
  if (d.name.dow === 0 || d.name.dow === 6) return 'Weekend: busier';
  return '';
}

function judge(d) {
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
  if (d.surface) bad.push([d.surface.lv, d.surface.word]);
  const dl = Math.max(d.drive.up.lv, d.drive.home.lv);
  if (dl) bad.push([dl, dl === 2 ? 'Rough drive' : 'Some snow on the drive']);

  if (d.fresh >= 6) good.push(`Powder: ${inch(d.fresh)} in 48 hrs`);
  else if (d.fresh >= 2) good.push(`Fresh snow: ${inch(d.fresh)}`);
  if (d.snowSki >= 1 && !bad.length) good.push('Snowing while you ski');
  if (d.cond.icon === 'sun') good.push('Sunny');
  if (f > 5 && d.tempSki < 40 && g < 25) good.push(`Comfortable, ${r0(d.tempSki)}°`);
  if (d.lifts && d.lifts.close > 17 * 60) good.push(`Night skiing till ${shortTime(d.lifts.close)}`);

  d.bad = bad.sort((a, b) => b[0] - a[0]);
  d.good = good;
  d.level = bad.length ? Math.max.apply(null, bad.map((b) => b[0])) : 0;
  d.busy = isBusy(d);
  if (d.i === 0) {   // too late to make the drive today?
    const last = d.lifts ? Math.min(d.lifts.close, 16 * 60) : 16 * 60;
    if (local(Date.now()).min + DRIVE_MIN > last - 120) d.late = true;
  }
  d.score = 100 - 45 * bad.filter((b) => b[0] === 2).length - 15 * bad.filter((b) => b[0] === 1).length
    + Math.min(30, d.fresh * 4) + (d.cond.icon === 'sun' ? 8 : d.cond.icon === 'partly' ? 4 : 0)
    - (d.busy ? 6 : 0) - (d.src === 'gfs' ? 6 : 0) - d.i * 0.5;
}
// the pill for a day
function badge(d) {
  if (d.closed) return { cls: 'late', word: 'Closed' };
  if (d.late) return { cls: 'late', word: 'Too late' };
  return LEVEL[d.level];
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
  const cand = days.filter((d) => !d.late && !d.closed);
  const c = state.cranmore;
  const closedNote = c && c.reopen && days.some((d) => d.closed)
    ? `<p class="closed-note"><b>Cranmore is closed until ${esc(dayName(c.reopen.key, 9).wk)}, ${esc(dayName(c.reopen.key, 9).date)}.</b> ${esc(c.reopen.said)}</p>` : '';
  if (!cand.length) {
    $('answer').className = 'answer skip';
    $('answer').innerHTML = `<p class="eyebrow">Should we go skiing at Cranmore?</p><h1>Not in the next ten days.</h1>${closedNote}`;
    return;
  }
  const goDays = cand.filter((d) => d.level === 0).sort((a, b) => b.score - a.score);
  const maybe = cand.filter((d) => d.level === 1).sort((a, b) => b.score - a.score);
  const best = goDays[0] || maybe[0] || cand.slice().sort((a, b) => b.score - a.score)[0];
  const when = best.i === 0 ? 'today' : best.i === 1 ? 'tomorrow' : best.i < 7 ? best.name.wk : `${best.name.wk}, ${best.name.date}`;
  let head, cls;
  if (best.level === 0) { head = best.i <= 1 ? `Yes, go ${when}.` : `Go ${when}.`; cls = 'go'; }
  else if (best.level === 1) { head = `Maybe ${when}.`; cls = 'maybe'; }
  else { head = 'Not in the next ten days.'; cls = 'skip'; }
  const others = goDays.filter((d) => d !== best).sort((a, b) => a.i - b.i).slice(0, 3).map((d) => (d.i === 1 ? 'tomorrow' : d.i < 7 ? d.name.wk : shortDate(d.key)));
  const why = best.level < 2 ? best.good.concat(best.bad.map((b) => b[1])) : [];
  const today = days[0];
  $('answer').className = 'answer ' + cls;
  $('answer').innerHTML = `
    <p class="eyebrow">Should we go skiing at Cranmore?</p>
    <h1>${esc(head)}</h1>
    <p class="answer-date">${best.level < 2 ? `${esc(best.name.wk)}, ${esc(best.name.date)} · ${icon(best.cond.icon, 'sm')} ${esc(best.cond.word)}, ${r0(best.tempSki)}° on the hill${best.lifts ? ` · lifts ${shortTime(best.lifts.open)}–${shortTime(best.lifts.close)}` : ''}` : 'Rain, wind or a rough drive every open day.'}</p>
    ${why.length ? `<ul class="why">${why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    ${others.length ? `<p class="also">Also good: ${esc(others.join(', '))}</p>` : ''}
    ${today && today.late && !today.closed ? `<p class="also">Too late to drive up today: it's about ${Math.round(DRIVE_MIN / 30) / 2} hours.</p>` : ''}
    ${closedNote}
    <div class="answer-actions">
      <button type="button" class="btn btn-primary" data-pick="${best.key}" data-trip="1">Plan ${best.i === 0 ? 'today' : best.i === 1 ? 'tomorrow' : esc(best.name.wk)}</button>
      <a class="btn btn-ghost" href="#mountain">Trails &amp; snowmaking</a>
    </div>`;
}

function renderStrip(state) {
  $('days').innerHTML = state.days.map((d) => {
    if (!d) return '';
    const lv = badge(d);
    const snow = d.snowDay >= 0.1 ? `<span class="d-snow">${inch(d.snowDay)}</span>` : '<span class="d-snow none">–</span>';
    const inTrip = state.trip && d.key >= state.trip.up && d.key <= state.trip.home;
    return `<button type="button" class="day ${d.key === state.pick ? 'on' : ''} ${inTrip ? 'trip' : ''} ${d.src === 'gfs' ? 'model' : ''}" data-pick="${d.key}" aria-pressed="${d.key === state.pick}">
      <span class="d-name">${esc(d.i < 2 ? d.name.long : d.name.short)}</span>
      <span class="d-date">${esc(d.name.date)}</span>
      ${icon(d.cond.icon)}
      <span class="d-temp"><b>${r0(d.hi)}°</b> ${r0(d.lo)}°</span>
      ${snow}
      <span class="pill ${lv.cls}">${lv.word}</span>
      ${d.events.length ? `<span class="d-ev" title="${esc(d.events.map((e) => e.title).join(', '))}">${d.events.length} event${d.events.length > 1 ? 's' : ''}</span>` : '<span class="d-ev none"></span>'}
    </button>`;
  }).join('');
}

function renderDay(state) {
  const d = state.days.find((x) => x && x.key === state.pick) || state.days.find(Boolean);
  if (!d) return;
  const at = merged(state.resort.nws, state.resort.gfs);
  const lv = d.closed ? { cls: 'late', word: 'Closed' } : d.late ? { cls: 'late', word: 'Too late to drive up' } : LEVEL[d.level];
  const from = d.lifts ? Math.floor(d.lifts.open / 60) : 9, to = d.lifts ? Math.min(20, Math.ceil(d.lifts.close / 60)) : 16;
  const hours = [];
  for (let h = from; h <= to; h++) hours.push([h, at(hourOf(d.key, h))]);
  const facts = [
    ['First chair', d.lifts ? shortTime(d.lifts.open) : '–', d.lifts ? `last chair ${shortTime(d.lifts.close)}${d.lifts.sure ? '' : ' (usual hours)'}` : 'see Cranmore'],
    ['Sunrise', d.sun ? shortTime(d.sun.rise) : '–', d.sun ? `sunset ${shortTime(d.sun.set)}` : ''],
    ['New snow before first chair', d.fresh >= 0.1 ? inch(d.fresh) : 'None', 'last 48 hours'],
    ['Snow while skiing', d.snowSki >= 0.1 ? inch(d.snowSki) : 'None', d.lifts ? `${shortTime(d.lifts.open)}–${shortTime(Math.min(d.lifts.close, 960))}` : ''],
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
    ${d.closed ? `<p class="closed-note light">Cranmore says it's closed for skiing ${d.closed.until ? `until ${esc(shortDate(d.closed.until))}` : 'today'}. Tubing and the adventure park may be open.</p>` : ''}
    ${d.bad.length || d.good.length ? `<ul class="reasons">${d.bad.map((b) => `<li class="r-${b[0] === 2 ? 'skip' : 'maybe'}">${esc(b[1])}</li>`).join('')}${d.good.map((g) => `<li class="r-go">${esc(g)}</li>`).join('')}</ul>` : ''}
    <dl class="facts">${facts.map((f) => `<div><dt>${esc(f[0])}</dt><dd>${esc(f[1])}</dd><dd class="sub">${esc(f[2])}</dd></div>`).join('')}</dl>
    <div class="hours" role="table" aria-label="Hour by hour on the mountain">
      ${hours.map((p) => { const x = p[1]; return x ? `<div class="hr ${p[0] * 60 < (d.sun ? d.sun.rise : 0) || p[0] * 60 >= (d.sun ? d.sun.set : 1440) ? 'dark' : ''}" role="row">
        <span class="h-t">${clock(p[0])}</span>${icon(hourIcon(x), 'sm')}
        <span class="h-temp">${r0(x.temp)}°</span><span class="h-feels">feels ${r0(x.feels)}°</span>
        <span class="h-snow">${x.snow >= 0.05 ? inch(x.snow) : x.rain > 0.01 ? 'rain' : ''}</span>
        <span class="h-wind ${x.gust >= 40 ? 'hot' : ''}">${r0(x.wind || 0)}<small>–${r0(x.gust)} mph</small></span></div>` : ''; }).join('')}
    </div>
    ${d.events.length ? `<div class="day-events"><h3>At Cranmore</h3><ul>${d.events.map((e) => `<li><span class="ev-t">${e.time ? esc(shortTime(hhmm(e.time))) : 'All day'}</span> <a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a></li>`).join('')}</ul></div>` : ''}
    <p class="src">${d.src === 'nws' ? 'National Weather Service forecast' : 'NOAA GFS model: beyond the official forecast, so less certain'}${d.detail ? ` · <span class="muted">${esc(d.detail)}</span>` : ''}</p>`;
}

// ---------- the trip: pick the day up and the day home ----------

function renderTrip(state) {
  const today = local(Date.now()).key, last = addDays(today, DAYS - 1);
  const t = state.trip;
  const dateOpts = (sel, from) => { let s = ''; for (let k = from; k <= last; k = addDays(k, 1)) s += `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(k === today ? 'Today' : k === addDays(today, 1) ? 'Tomorrow' : shortDate(k))}</option>`; return s; };
  const timeOpts = (sel, from, to) => { let s = ''; for (let m = from; m <= to; m += 30) s += `<option value="${m}" ${m === sel ? 'selected' : ''}>${clockMin(m)}</option>`; return s; };
  const up = legs(state, t.up, t.leave, 'up'), home = legs(state, t.home, t.back, 'home');
  const skiDays = state.days.filter((d) => d && d.key >= t.up && d.key <= t.home);
  const word = (x) => (!x.known ? 'No forecast' : x.lv === 2 ? 'Rough' : x.lv === 1 ? 'Some snow' : 'Clear');
  const cls = (x) => (!x.known ? 'late' : ['go', 'maybe', 'skip'][x.lv]);
  const list = (x) => x.legs.map((l) => `<li class="leg lv${l.road ? l.road.lv : 0} ${l.road ? '' : 'unknown'}"><span class="l-t">${clockMin(l.min)}</span><span class="l-name">${esc(l.name)}</span>
      <span class="l-wx">${l.road ? `${esc(l.road.word)} · ${r0(l.road.temp)}°` : '<span class="muted">no forecast yet</span>'}</span></li>`).join('');
  const nights = dayDiff(t.up, t.home);
  const arrive = t.leave + DRIVE_MIN, upDay = state.days.find((d) => d && d.key === t.up), homeDay = state.days.find((d) => d && d.key === t.home);
  const notes = [];
  if (upDay && upDay.lifts && arrive > upDay.lifts.open + 30 && arrive < upDay.lifts.close) notes.push(`You'd reach the lifts about ${shortTime(arrive)}, after first chair at ${shortTime(upDay.lifts.open)}.`);
  if (upDay && upDay.lifts && arrive >= upDay.lifts.close) notes.push(`You'd arrive after last chair on ${esc(shortDate(t.up))}: that's a travel day.`);
  if (homeDay && homeDay.lifts && t.back < homeDay.lifts.close && t.back >= homeDay.lifts.open) notes.push(`Leaving at ${shortTime(t.back)} skips the last ${Math.round((homeDay.lifts.close - t.back) / 6) / 10} hours of lifts.`);
  if (t.up === today && local(Date.now()).min > t.leave) notes.push('That leave time has already passed today.');
  $('trip').innerHTML = `
    <div class="section-head"><h2>Plan the trip</h2><p class="muted">about ${DRIVE_MILES} mi, ${Math.floor(DRIVE_MIN / 60)}h ${DRIVE_MIN % 60}m each way</p></div>
    <div class="trip-ctl">
      <div class="trip-field"><span>Drive up</span><select id="trip-up" aria-label="Day to drive up">${dateOpts(t.up, today)}</select><select id="trip-leave" aria-label="Leave home at">${timeOpts(t.leave, 240, 1200)}</select></div>
      <div class="trip-field"><span>Drive home</span><select id="trip-home" aria-label="Day to drive home">${dateOpts(t.home, t.up)}</select><select id="trip-back" aria-label="Head home at">${timeOpts(t.back, 480, 1260)}</select></div>
    </div>
    <p class="trip-sum">${nights ? `${nights} night${nights > 1 ? 's' : ''} away · ` : 'Day trip · '}${skiDays.map((d) => { const b = badge(d); return `<span class="pill ${b.cls}">${esc(d.name.short)} ${esc(b.word)}</span>`; }).join(' ')}</p>
    ${notes.length ? `<ul class="trip-notes">${notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}
    <div class="legs">
      <div><h4>Up · ${esc(shortDate(t.up))} <span class="pill ${cls(up)}">${word(up)}</span></h4><ol>${list(up)}</ol></div>
      <div><h4>Home · ${esc(shortDate(t.home))} <span class="pill ${cls(home)}">${word(home)}</span></h4><ol>${list(home)}</ol></div>
    </div>
    <p class="src">Road weather is the forecast where you'll be at that time, counting snow from the 3 hours before; days 8–10 are the GFS model. It isn't traffic: check <a href="https://www.google.com/maps/dir/North+Falmouth,+MA/Cranmore+Mountain+Resort,+North+Conway,+NH" target="_blank" rel="noopener">Google Maps</a> and <a href="https://www.newengland511.org/" target="_blank" rel="noopener">New England 511</a> before you leave.</p>`;
}

// ---------- the mountain: Cranmore's report, trails, snowmaking, history, events ----------

function renderMountain(state) {
  const c = state.cranmore, hist = state.history;
  if (!c) {
    $('mountain').innerHTML = `<h2>On the mountain</h2><p class="muted" style="margin-top:8px">Cranmore's report hasn't been saved here yet. <a href="https://cranmore.com/snow-report" target="_blank" rel="noopener">Read it on cranmore.com ↗</a></p>`;
    return;
  }
  const today = local(Date.now()).key;
  const age = c.updatedKey ? dayDiff(c.updatedKey, today) : null;
  const open = (s) => s !== 'closed';
  // when each trail was last open, from the daily history
  const lastOpen = {}, firstOpen = {};
  const days = hist ? Object.keys(hist.days).sort() : [];
  for (const k of days) for (const n of hist.days[k].open || []) { lastOpen[n] = k; if (!firstOpen[n]) firstOpen[n] = k; }
  const groups = [];
  for (const t of c.trails) { let g = groups.find((x) => x.name === (t.group || 'Trails')); if (!g) groups.push(g = { name: t.group || 'Trails', trails: [] }); g.trails.push(t); }
  const making = (c.snowmaking && c.snowmaking.trails) || [];
  const dot = { green: 'diff-green', blue: 'diff-blue', black: 'diff-black', doubleblack: 'diff-black', park: 'diff-park' };
  const trailRow = (t) => `<li class="${open(t.status) ? 'open' : ''}">
      <span class="diff ${dot[(t.difficulty || '').replace(/[^a-z]/g, '')] || ''}" title="${esc(t.difficulty || '')}"></span>
      <span class="t-name">${esc(t.name)}${making.indexOf(t.name) >= 0 ? ' <span class="tag snow">Making snow</span>' : ''}${t.night ? ' <span class="tag">Night</span>' : ''}</span>
      <span class="t-st">${open(t.status) ? `<b>${esc(t.status)}</b>${t.conditions ? ` · ${esc(t.conditions)}` : ''}` : lastOpen[t.name] ? `last open ${esc(shortDate(lastOpen[t.name]))}` : esc(t.status)}</span></li>`;
  // trails open, day by day
  const spark = days.slice(-30).map((k) => { const n = (hist.days[k].open || []).length; return `<span class="bar" style="height:${Math.max(2, n / Math.max(1, c.trails.length) * 100)}%" title="${esc(shortDate(k))}: ${n} open"></span>`; }).join('');
  // snowmaking weather: the coming nights
  const at = merged(state.resort.nws, state.resort.gfs);
  const nights = [];
  for (let i = 0; i < 7; i++) { const k = addDays(today, i + 1); const n = snowmakingHours(at, k); if (n != null) nights.push([addDays(k, -1), n]); }
  const upcoming = (c.events || []).filter((e) => e.date >= today && e.date <= addDays(today, DAYS - 1));
  const paras = c.paragraphs || [c.report];
  $('mountain').innerHTML = `
    <div class="section-head"><h2>On the mountain</h2><p class="muted">Cranmore's report · updated ${esc(c.updated || '?')}${age != null && age > 1 ? ` <span class="tag warn">${age} days old</span>` : ''}</p></div>
    <dl class="stats">
      <div class="stat"><dt>Lifts open</dt><dd>${esc(c.openLifts || '–')}</dd><dd class="sub">${c.lifts.filter((l) => open(l.status)).map((l) => esc(l.name)).join(', ') || 'none running'}</dd></div>
      <div class="stat"><dt>Trails open</dt><dd>${esc(c.openTrails || '–')}</dd><dd class="sub">${c.nightTrails && c.nightTrails !== '0' ? `${esc(c.nightTrails)} at night` : 'plus terrain parks'}</dd></div>
      <div class="stat"><dt>Making snow on</dt><dd class="small">${esc(making.concat((c.snowmaking && c.snowmaking.areas) || []).join(', ') || 'Not mentioned')}</dd><dd class="sub">from the report</dd></div>
      ${c.reopen ? `<div class="stat"><dt>Reopens</dt><dd>${esc(shortDate(c.reopen.key))}</dd><dd class="sub">for skiing and riding</dd></div>` : ''}
    </dl>
    <div class="report">${paras.slice(0, 2).map((p) => `<p>${esc(p)}</p>`).join('')}
      ${paras.length > 2 ? `<details><summary>The rest of the report</summary>${paras.slice(2).map((p) => `<p>${esc(p)}</p>`).join('')}</details>` : ''}</div>
    ${nights.length ? `<h3 class="sub-h">Snowmaking weather</h3><p class="muted small">Hours each night (4pm–9am) cold and dry enough to make snow: wet-bulb ${SNOWMAKING_WB}°F or colder.</p>
      <div class="nights">${nights.map((n) => `<div class="night ${n[1] >= 10 ? 'good' : n[1] >= 4 ? 'some' : ''}"><span>${esc(n[0] === today ? 'Tonight' : dayName(n[0], 9).short)}</span><b>${n[1]}</b><small>hrs</small></div>`).join('')}</div>` : ''}
    ${days.length ? `<h3 class="sub-h">Trails open, day by day</h3><div class="spark" aria-label="Trails open each day">${spark}</div><p class="muted small">${days.length === 1 ? `Saved daily from ${esc(shortDate(days[0]))}; the chart fills in as the season goes.` : `${esc(shortDate(days[Math.max(0, days.length - 30)]))} to ${esc(shortDate(days[days.length - 1]))}`}</p>` : ''}
    <details class="trails"><summary>All ${c.trails.length} trails and parks · ${c.trails.filter((t) => open(t.status)).length} open</summary>
      ${groups.map((g) => `<h4>${esc(g.name)}</h4><ul class="trail-list">${g.trails.map(trailRow).join('')}</ul>`).join('')}
    </details>
    ${upcoming.length ? `<h3 class="sub-h">Events in the next 10 days</h3><ul class="events">${upcoming.map((e) => `<li><span class="ev-d">${esc(shortDate(e.date))}</span><span class="ev-t">${e.time ? esc(shortTime(hhmm(e.time))) : ''}</span><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a></li>`).join('')}</ul>` : ''}
    <p class="src">From <a href="${esc(c.source)}" target="_blank" rel="noopener">cranmore.com</a>, checked every 2 hours (last change saved ${esc(new Date(c.fetchedAt).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', hour: 'numeric', minute: '2-digit' }))}). Cranmore doesn't publish a base depth; see the snow numbers below.</p>`;
}

function renderSnow(state) {
  const gfs = state.resort.gfs, now = Math.floor(Date.now() / H);
  let past = null;
  if (gfs) { past = 0; for (let h = now - 72; h < now; h++) { const x = gfs.get(h); if (x) past += x.snow; } }
  const at = merged(state.resort.nws, state.resort.gfs);
  let n3 = 0;
  for (let h = now; h < now + 72; h++) { const x = at(h); if (x) n3 += x.snow; }
  const o = state.obs, s = state.season, today = local(Date.now()).key;
  let season = null;
  if (s) { season = 0; for (const k in s.snow) if (k >= s.start && k <= today) season += s.snow[k]; }
  const cards = [
    ['Season so far', season != null ? inch(season) : '–', s ? `natural snow since ${shortDate(s.start)} (GFS)` : 'NOAA GFS'],
    ['On the ground', s && s.depth != null ? inch(s.depth) : '–', 'natural snow (GFS)'],
    ['Last 3 days', past != null ? (past >= 0.1 ? inch(past) : 'None') : '–', 'snow fell (GFS)'],
    ['Next 3 days', n3 >= 0.1 ? inch(n3) : 'None', 'snow forecast (NWS)'],
    ['Right now', o && o.temp != null ? `${r0(o.temp)}°` : '–', o ? `${o.text || 'Fryeburg airport'} · KIZG` : 'Fryeburg airport (KIZG)'],
  ];
  if (o && o.snowDepth != null) cards.push(['Fryeburg snow depth', inch(o.snowDepth), 'measured, KIZG']);
  const disc = state.disc;
  $('snow').innerHTML = `
    <h2>Snow</h2>
    <dl class="stats">${cards.map((c) => `<div class="stat"><dt>${esc(c[0])}</dt><dd>${esc(c[1])}</dd><dd class="sub">${esc(c[2])}</dd></div>`).join('')}</dl>
    <p class="src">The model counts natural snow on a ~13 km grid, not what the guns have made; measured depths are at the links.</p>
    <div class="links">
      <a class="link-card" href="https://www.nohrsc.noaa.gov/nearest/index.html?city=North+Conway%2C+NH&county=&l=5&u=e" target="_blank" rel="noopener"><b>NOAA snow analysis</b><span>Measured snow depth and new snow from stations near North Conway (NOHRSC).</span></a>
      <a class="link-card" href="https://maps.cocorahs.org/?maptype=snowfall&units=us&base=std&cp=BluYlwRed&datetype=daily&displayna=0&nwslabels=0&counties=0&cwa=0&rfc=0&state=0&lat=44.05&lng=-71.13&zoom=10" target="_blank" rel="noopener"><b>CoCoRaHS snowfall</b><span>This morning's measurements from volunteer weather spotters, on a map.</span></a>
      <a class="link-card" href="https://www.weather.gov/gyx/winter" target="_blank" rel="noopener"><b>NWS Gray: winter</b><span>Storm total maps and snowfall forecasts for Maine and New Hampshire.</span></a>
    </div>
    ${disc && (disc.key || disc.synopsis) ? `<details class="disc"><summary>What the forecasters in Gray, Maine are saying</summary>
      <p>${esc(disc.key || disc.synopsis)}</p>
      <p class="src">NWS Gray, ME area forecast discussion · <a href="https://forecast.weather.gov/product.php?site=GYX&issuedby=GYX&product=AFD" target="_blank" rel="noopener">read it all</a></p></details>` : ''}`;
}

function renderCams(state) {
  const yt = state.cranmore && state.cranmore.cams && state.cranmore.cams.youtube;
  const box = $('cam-live');
  if (!yt || box.getAttribute('data-id') === yt) return;
  box.setAttribute('data-id', yt);
  box.hidden = false;
  box.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(yt)}?mute=1&playsinline=1" title="Cranmore live webcam" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
}

function renderAlerts(state) {
  const list = (state.alerts || []).filter((a) => !/^Test/i.test(a.event));
  $('alerts').hidden = !list.length;
  $('alerts').innerHTML = list.map((a) => `<div class="alert ${/warning/i.test(a.event) ? 'warn' : ''}"><b>${esc(a.event)}</b> <span>${esc(a.where)}${a.ends ? ` · until ${esc(new Date(a.ends).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', hour: 'numeric', minute: '2-digit' }))}` : ''}</span></div>`).join('');
}

function renderStatus(state) {
  const s = state.status;
  const bits = [`Updated ${new Date(state.loadedAt).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })}`];
  const down = Object.keys(s).filter((k) => s[k] && s[k].error && !s[k].staleSince);
  const stale = Object.keys(s).filter((k) => s[k] && s[k].staleSince);
  if (stale.length) bits.push(`saved copy for ${stale.join(', ')}`);
  if (down.length) bits.push(`couldn't load ${down.join(', ')}`);
  $('status').textContent = bits.join(' · ');
}

// keep the trip inside today … today+10, home on or after up
function fixTrip(state) {
  const today = local(Date.now()).key, last = addDays(today, DAYS - 1);
  const t = state.trip;
  if (!t.up || t.up < today || t.up > last) t.up = state.pick || today;
  if (!t.home || t.home < t.up) t.home = t.up;
  if (t.home > last) t.home = last;
}

function render(state) {
  state.days = [];
  const today = local(Date.now()).key;
  for (let i = 0; i < DAYS; i++) state.days.push(summarizeDay(state, addDays(today, i), i));
  if (!state.pick || !state.days.some((d) => d && d.key === state.pick)) {
    const first = state.days.find((d) => d && !d.late && !d.closed && d.level === 0) || state.days.find((d) => d && !d.late && !d.closed) || state.days.find(Boolean);
    state.pick = first ? first.key : today;
  }
  fixTrip(state);
  renderAnswer(state);
  renderStrip(state);
  renderDay(state);
  renderTrip(state);
  renderMountain(state);
  renderSnow(state);
  renderCams(state);
  renderAlerts(state);
  renderStatus(state);
}

// ---------- start ----------

const state = { resort: {}, route: [], pick: null, trip: { up: null, home: null, leave: 330, back: 960 } };
try {
  const p = JSON.parse(localStorage.getItem('ski:trip')) || {};
  if (p.leave) state.trip.leave = p.leave;
  if (p.back) state.trip.back = p.back;
} catch (e) { /* first visit */ }
const saveTrip = () => { try { localStorage.setItem('ski:trip', JSON.stringify({ leave: state.trip.leave, back: state.trip.back })); } catch (e) { /* off */ } };

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pick]');
  if (!b || !state.loadedAt) return;
  const key = b.getAttribute('data-pick');
  // a day trip follows the day you pick; a longer trip stays put
  if (state.trip.up === state.trip.home) { state.trip.up = key; state.trip.home = key; }
  state.pick = key;
  renderStrip(state); renderDay(state); renderTrip(state);
  if (b.getAttribute('data-trip')) $('trip').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
document.addEventListener('change', (e) => {
  const id = e.target.id, t = state.trip;
  if (id === 'trip-up') { t.up = e.target.value; if (t.home < t.up) t.home = t.up; state.pick = t.up; }
  else if (id === 'trip-home') t.home = e.target.value;
  else if (id === 'trip-leave') t.leave = +e.target.value;
  else if (id === 'trip-back') t.back = +e.target.value;
  else return;
  saveTrip();
  fixTrip(state);
  renderStrip(state); renderDay(state); renderTrip(state);
});

function load() {
  const routePts = ROUTE.filter((p) => !p.resort);
  const bust = '?t=' + Math.floor(Date.now() / 6e5);
  return Promise.all([
    cached('nws', 12, () => loadNWSPoint(RESORT.lat, RESORT.lon, true), packPoint, unpackPoint),
    cached('gfs', 12, loadGFS, (l) => l.map(packMap), (l) => l.map(unpackMap)),
    Promise.all(routePts.map((p, i) => cached('route' + i, 12, () => loadNWSPoint(p.lat, p.lon, false), packPoint, unpackPoint))),
    cached('alerts', 1, loadAlerts),
    cached('obs', 3, loadObs),
    cached('afd', 12, loadDiscussion),
    cached('season', 24, loadSeason),
    cached('cranmore', 72, () => getJSON('cranmore.json' + bust, { headers: {} })),
    getJSON('cranmore-history.json' + bust, { headers: {} }).catch(() => null),
  ]).then((r) => {
    const nws = r[0], gfs = r[1], route = r[2];
    const g = gfs.value || [];
    state.resort = { nws: nws.value && nws.value.hours, periods: nws.value && nws.value.periods, gfs: g[0] || null };
    state.route = ROUTE.map((p) => { const i = routePts.indexOf(p); return i < 0 ? null : { nws: route[i].value && route[i].value.hours, gfs: g[i + 1] || null }; });
    state.alerts = r[3].value || [];
    state.obs = r[4].value;
    state.disc = r[5].value;
    state.season = r[6].value;
    state.cranmore = r[7].value;
    state.history = r[8];
    const routeErr = route.filter((x) => x.error);
    state.status = { 'NWS forecast': nws, 'GFS model': gfs, alerts: r[3], 'Fryeburg obs': r[4], discussion: r[5], season: r[6], "Cranmore's report": r[7],
      'road forecast': routeErr.length ? { error: true, staleSince: routeErr.every((x) => x.staleSince) ? routeErr[0].staleSince : 0 } : null };
    state.loadedAt = Date.now();
    if (!state.resort.nws && !state.resort.gfs) {
      $('answer').innerHTML = '<p class="eyebrow">Should we go skiing at Cranmore?</p><h1>No forecast right now.</h1><p class="answer-date">The weather services didn\'t answer. Try again in a few minutes.</p>';
      if (state.cranmore) renderMountain(state);
      return;
    }
    render(state);
  });
}

load();
setInterval(load, 30 * 60 * 1000);
