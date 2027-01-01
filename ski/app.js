'use strict';
// Should we go skiing? One answer up top for one mountain (Cranmore unless the link says ?m=…), a switcher that
// compares all of them, the next 10 days, the mountain's own report, and a trip planner for the drive.
// resorts.js lists the mountains. Data, all fetched by the browser:
//   NWS api.weather.gov  – the official forecast grid at each summit and base (hourly snow, ice, wind chill, gusts,
//                          humidity), days 1–7, and along the drive; alerts; the nearest airport observation; the
//                          Gray, ME forecasters' discussion (Gray covers all five mountains).
//   NOAA GFS model       – via Open-Meteo: days 8–10, hours NWS doesn't cover, snow so far this season, natural snow
//                          on the ground, sunrise and sunset.
//   reports/<id>.json    – the mountain's own report, saved here every couple of hours by tools/ski-report.js.
//   OpenStreetMap        – Nominatim, only to find a home town you type in.

const TZ = 'America/New_York';
const DAYS = 11;                   // today and the next 10
const SNOWMAKING_WB = 27;          // °F wet-bulb: cold and dry enough to make snow
const H = 36e5;
const MPH = 55;                    // average speed for drives from a home town we have no route for
const ROAD = 1.25;                 // road miles per straight-line mile

// ---------- time, all in Eastern time ----------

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
const shortTime = (m) => { m = ((m % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mm = m % 60; return `${h % 12 || 12}${mm ? ':' + String(mm).padStart(2, '0') : ''}${h < 12 ? 'am' : 'pm'}`; };
const hhmm = (s) => { const p = s.split(':').map(Number); return p[0] * 60 + p[1]; };
// Sunrise and sunset worked out locally (NOAA's simple formula), for when the weather service is busy
function sunTimes(lat, lon, key) {
  const rad = Math.PI / 180, [y, m, dd] = key.split('-').map(Number);
  const n = Math.round((Date.UTC(y, m - 1, dd) - Date.UTC(y, 0, 0)) / 864e5), g = 2 * Math.PI / 365 * (n - 1);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = Math.acos(Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(dec)) - Math.tan(lat * rad) * Math.tan(dec)) / rad;
  const noon = new Date(Date.UTC(y, m - 1, dd, 12)), off = local(noon).min - 720;   // the zone's offset that day
  return { rise: Math.round(720 - 4 * (lon + ha) - eq + off), set: Math.round(720 - 4 * (lon - ha) - eq + off) };
}
const dur = (m) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, '0')}m`;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r0 = (n) => Math.round(n);
const inch = (n) => (n >= 9.5 ? Math.round(n) : Math.round(n * 10) / 10) + '″';
const shortDate = (key) => { const n = dayName(key, 9); return `${n.short} ${n.date}`; };
const today = () => local(Date.now()).key;
function miles(a, b) {   // straight-line miles
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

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

// Run a loader; keep the last good copy for up to `hours`, and reuse a fresh one for `freshMin` minutes
const mem = {};
function cached(name, hours, loader, pack, unpack, freshMin) {
  const key = 'ski:' + name;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch (e) { /* bad copy */ }
  if (mem[key] && Date.now() - mem[key].at < (freshMin || 0) * 6e4) return Promise.resolve({ value: mem[key].v });
  if (freshMin && saved && Date.now() - saved.at < freshMin * 6e4) {
    const v = unpack ? unpack(saved.v) : saved.v;
    mem[key] = { at: saved.at, v };
    return Promise.resolve({ value: v });
  }
  return loader().then((value) => {
    mem[key] = { at: Date.now(), v: value };
    try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), v: pack ? pack(value) : value })); } catch (e) { /* storage full or off */ }
    return { value };
  }).catch((error) => {
    console.error(name, error);
    if (saved && Date.now() - saved.at < hours * H) return { value: unpack ? unpack(saved.v) : saved.v, staleSince: saved.at, error };
    return { value: null, error };
  });
}
const packMap = (m) => (m ? Array.from(m.entries()) : null);
const unpackMap = (a) => (a ? new Map(a) : null);
const ptKey = (p) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;

// An NWS forecast grid for a point (with the day-by-day text if asked)
function nwsPoint(p, withText) {
  return cached('nws:' + ptKey(p) + (withText ? ':t' : ''), 12, () => getJSON(`${NWS}/points/${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).then((pt) => Promise.all([
    getJSON(pt.properties.forecastGridData).then(nwsHours),
    withText ? getJSON(pt.properties.forecast).then((f) => f.properties.periods).catch(() => null) : null,
  ])).then((r) => ({ hours: r[0], periods: r[1] })), (v) => ({ hours: packMap(v.hours), periods: v.periods }), (v) => ({ hours: unpackMap(v.hours), periods: v.periods }), 45);
}

// NOAA's GFS at a list of points (elevations in feet, or null for the model's own), in one request
function gfsPoints(name, pts, past) {
  return cached('gfs:' + name, 12, () => {
    const q = ['latitude=' + pts.map((p) => p.lat.toFixed(4)).join(','), 'longitude=' + pts.map((p) => p.lon.toFixed(4)).join(',')];
    if (pts.some((p) => p.ft)) q.push('elevation=' + pts.map((p) => (p.ft ? Math.round(p.ft * 0.3048) : 'nan')).join(','));
    q.push('hourly=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,rain,snowfall,weather_code,cloud_cover,wind_speed_10m,wind_gusts_10m',
      'models=gfs_seamless', 'temperature_unit=fahrenheit', 'wind_speed_unit=mph', 'precipitation_unit=inch', 'timezone=GMT', 'past_days=' + (past || 0), 'forecast_days=' + DAYS);
    return getJSON(OPEN_METEO + q.join('&')).then((data) => (Array.isArray(data) ? data : [data]).map((d) => {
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
    }));
  }, (l) => l.map(packMap), (l) => l.map(unpackMap), 45);
}

// The season at a summit: daily snowfall since Nov 1, natural snow on the ground now, sunrise and sunset
function loadSeason(r) {
  return cached('season:' + r.id, 24, () => {
    const t = today(), y = +t.slice(0, 4), start = (+t.slice(5, 7) >= 8 ? y : y - 1) + '-11-01';
    const past = Math.max(1, Math.min(92, dayDiff(start, t)));
    const q = [`latitude=${r.summit.lat}`, `longitude=${r.summit.lon}`, `elevation=${Math.round(r.summit.ft * 0.3048)}`, 'daily=snowfall_sum,sunrise,sunset', 'hourly=snow_depth', 'models=gfs_seamless',
      'precipitation_unit=inch', 'timezone=America%2FNew_York', 'past_days=' + past, 'forecast_days=' + DAYS].join('&');
    return getJSON(OPEN_METEO + q).then((d) => {
      const dl = d.daily, sun = {}, snow = {};
      dl.time.forEach((k, i) => { snow[k] = dl.snowfall_sum[i] || 0; sun[k] = { rise: hhmm(dl.sunrise[i].slice(11, 16)), set: hhmm(dl.sunset[i].slice(11, 16)) }; });
      const n = local(Date.now()), stamp = `${n.key}T${String(n.hour).padStart(2, '0')}:00`;
      const idx = d.hourly.time.indexOf(stamp);
      const depthFt = idx >= 0 ? d.hourly.snow_depth[idx] : null;
      return { start: past < dayDiff(start, t) ? addDays(t, -past) : start, snow, sun, depth: depthFt == null ? null : depthFt * 12 };
    });
  }, null, null, 60);
}

function loadAlerts(r, pts) {
  return cached('alerts:' + r.id + ':' + pts.length, 1, () => Promise.all(pts.map((p) => getJSON(`${NWS}/alerts/active?point=${p.lat.toFixed(4)},${p.lon.toFixed(4)}`)
    .then((d) => d.features.map((f) => Object.assign({ where: p.name }, f.properties))).catch(() => [])))
    .then((lists) => {
      const seen = {}, all = [];
      for (const list of lists) for (const a of list) {
        const k = a.event + '|' + (a.ends || a.expires);   // the same advisory issued for several zones is one alert
        if (seen[k]) { if (seen[k].where.indexOf(a.where) < 0) seen[k].where += ', ' + a.where; continue; }
        seen[k] = a; all.push(a);
      }
      return all.map((a) => ({ event: a.event, ends: a.ends || a.expires, where: a.where }));
    }), null, null, 15);
}

function loadObs(station) {
  return cached('obs:' + station, 3, () => getJSON(`${NWS}/stations/${station}/observations/latest`).then((d) => {
    const p = d.properties;
    return { t: Date.parse(p.timestamp), temp: p.temperature && p.temperature.value != null ? toF(p.temperature.value, '') : null,
      text: p.textDescription || '', snowDepth: p.snowDepth && p.snowDepth.value != null ? toIn(p.snowDepth.value, 'm') : null };
  }), null, null, 20);
}

function loadDiscussion() {
  return cached('afd', 12, () => getJSON(`${NWS}/products/types/AFD/locations/GYX`).then((l) => getJSON(l['@graph'][0]['@id'])).then((p) => {
    const text = p.productText || '';
    const pick = (name) => {
      const m = text.match(new RegExp('^\\.' + name + '[^\\n]*?\\.\\.\\.\\s*([\\s\\S]*?)(?=\\n\\s*\\n\\s*\\.|\\n\\s*&&|\\n\\s*\\$\\$)', 'm'));
      return m ? m[1].replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim() : '';
    };
    return { issued: p.issuanceTime, key: pick('KEY MESSAGES'), synopsis: pick('SYNOPSIS') };
  }), null, null, 60);
}

const bust = () => '?t=' + Math.floor(Date.now() / 6e5);
const loadReport = (r) => (r.report ? cached('report:' + r.id, 72, () => getJSON(r.report + bust(), { headers: {} }), null, null, 10) : Promise.resolve({ value: null }));
const loadHistory = (r) => (r.history ? getJSON(r.history + bust(), { headers: {} }).catch(() => null) : Promise.resolve(null));

// ---------- the drive: from home, joining the mountain's route where it's quickest ----------

function routeFor(r, home) {
  const nf = Math.abs(home.lat - HOME_DEFAULT.lat) < 0.02 && Math.abs(home.lon - HOME_DEFAULT.lon) < 0.02;
  if (nf) return { points: r.route.map((p, i) => Object.assign({}, p, { name: i === 0 ? home.name : p.name })), total: r.route[r.route.length - 1].min, miles: r.miles, exact: true };
  const end = r.route[r.route.length - 1];
  let best = null;
  r.route.forEach((p, i) => {
    if (i === 0) return;
    const approach = miles(home, p) * ROAD / MPH * 60;
    const t = approach + (end.min - p.min);
    if (!best || t < best.t) best = { i, t, approach };
  });
  const join = r.route[best.i], pts = [{ name: home.name, lat: home.lat, lon: home.lon, min: 0 }];
  const steps = best.approach > 150 ? 3 : best.approach > 60 ? 2 : best.approach > 30 ? 1 : 0;
  for (let s = 1; s <= steps; s++) {
    const f = s / (steps + 1);
    pts.push({ name: 'Along the way', lat: home.lat + (join.lat - home.lat) * f, lon: home.lon + (join.lon - home.lon) * f, min: Math.round(best.approach * f), approx: true });
  }
  for (let i = best.i; i < r.route.length; i++) pts.push(Object.assign({}, r.route[i], { min: Math.round(best.approach + r.route[i].min - join.min) }));
  let mi = 0;
  for (let i = 1; i < pts.length; i++) mi += miles(pts[i - 1], pts[i]) * ROAD;
  return { points: pts, total: pts[pts.length - 1].min, miles: Math.round(mi / 5) * 5, exact: false };
}

// ---------- one mountain's hours: summit for wind, cold and snow; the worse of summit and base for rain ----------

function merged(nws, gfs) {
  return (h) => (nws && nws.get(h)) || (gfs && gfs.get(h)) || null;
}
function mountainAt(d) {
  const top = merged(d.summitNws, d.summitGfs), bot = merged(d.baseNws, d.baseGfs);
  return (h) => {
    const s = top(h), b = bot(h);
    if (!s && !b) return null;
    if (!s || !b) return Object.assign({ base: (b || s).temp, top: (s || b).temp }, s || b);
    return { temp: b.temp, base: b.temp, top: s.temp, feels: Math.min(s.feels, b.feels), rh: b.rh, pop: Math.max(s.pop, b.pop), sky: s.sky != null ? s.sky : b.sky,
      snow: Math.max(s.snow, b.snow), rain: Math.max(s.rain, b.rain), ice: Math.max(s.ice, b.ice), wind: s.wind, gust: Math.max(s.gust, b.gust),
      src: s.src === 'nws' || b.src === 'nws' ? 'nws' : 'gfs' };
  };
}

// ---------- what the mountain says ----------

// first and last chair on a day
function liftHours(r, rep, key) {
  const hrs = rep && rep.hours;
  if (hrs) {
    if (hrs.today && hrs.today.date === key && hrs.today.open && hrs.today.close) {
      const night = hrs.today.nightClose ? hhmm(hrs.today.nightClose) : null;
      return { open: hhmm(hrs.today.open), close: night && night > hhmm(hrs.today.close) ? night : hhmm(hrs.today.close), sure: true };
    }
    const dated = (hrs.dated || []).filter((x) => key >= x.from && key <= x.to);
    const one = dated.find((x) => x.from === x.to) || dated[0];
    if (one) return { open: hhmm(one.open), close: hhmm(one.close), sure: true };
    const dow = new Date(key + 'T12:00:00Z').getUTCDay();
    const w = (hrs.weekly || []).find((x) => x.dow.indexOf(dow) >= 0);
    if (w) return { open: hhmm(w.open), close: hhmm(w.close), sure: false };
  }
  return { open: hhmm(r.hours.open), close: hhmm(r.hours.close), sure: false };
}
// closed for skiing on this day?
// Hasn't opened for the season and hasn't said when: closed, no lifts or trails, nothing scheduled
const preseason = (rep) => !!rep && !rep.reopen && rep.resortStatus === 'closed' && /^0\//.test(rep.openLifts || '') && /^0\//.test(rep.openTrails || '')
  && !(rep.lifts || []).some((l) => /open|scheduled|hold/.test(l.status));
function closedOn(rep, key) {
  if (!rep) return null;
  const t = today();
  const none = /^0\//.test(rep.openLifts || '');
  if (preseason(rep)) return { until: null, why: 'Not open for the season yet', season: true };
  if (rep.reopen && key < rep.reopen.key && rep.reopen.key > t && (none || rep.resortStatus === 'closed')) return { until: rep.reopen.key };
  if (key === t && rep.updatedKey === t) {
    if (rep.resortStatus === 'closed') return { until: null, why: 'Closed today' };
    if (none && /suspend(ed)? operations|closed (for )?today|remain closed/i.test(rep.report || '')) return { until: null, why: 'Not running today' };
  }
  if (key === t && rep.resortStatus === 'closed' && rep.updatedKey && dayDiff(rep.updatedKey, t) <= 1) return { until: null, why: 'Not open yet' };
  return null;
}
const eventsOn = (rep, key) => ((rep && rep.events) || []).filter((e) => e.date === key);

// ---------- one day: what it'll be like, and is it worth the drive? ----------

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
    const wb = x && wetBulb(x.top != null ? x.top : x.temp, x.rh);
    if (wb == null) continue;
    known++;
    if (wb <= SNOWMAKING_WB) n++;
  }
  return known ? n : null;
}

// a guess at the surface from the last three days: rain then a hard freeze means firm, icy snow
function surface(at, key, fresh) {
  let rain = 0, lastRain = null;
  for (let h = -63; h < 9; h++) { const x = at(hourOf(key, h)); if (x && x.rain > 0.01) { rain += x.rain; lastRain = h; } }
  if (fresh >= 3) return null;
  if (rain >= 0.1 && lastRain != null) {
    let coldest = Infinity;
    for (let h = lastRain + 1; h < 12; h++) { const x = at(hourOf(key, h)); if (x) coldest = Math.min(coldest, x.temp); }
    if (coldest <= 28) return { lv: 1, word: 'Firm, icy snow likely (rain, then a freeze)' };
  }
  return null;
}

function summarizeDay(r, d, key, i, trip) {
  const at = mountainAt(d);
  const lifts = liftHours(r, d.report, key);
  const from = Math.floor(lifts.open / 60), to = Math.min(16, Math.ceil(lifts.close / 60));   // daytime skiing, not the night session
  const ski = [], all = [], before = [];
  for (let h = from; h < to; h++) ski.push(at(hourOf(key, h)));
  for (let h = 0; h < 24; h++) all.push(at(hourOf(key, h)));
  for (let h = from - 48; h < from; h++) before.push(at(hourOf(key, h)));   // the 48 hours before first chair: the fresh snow
  const recent = [];
  for (let h = from - 72; h < from; h++) recent.push(at(hourOf(key, h)));   // the 3 days before: rain or a thaw since
  const rk = recent.filter(Boolean);
  const known = ski.filter(Boolean);
  if (!known.length) return null;
  const day = {
    key, i, name: dayName(key, i), lifts, sun: (d.season && d.season.sun[key]) || sunTimes(r.summit.lat, r.summit.lon, key),
    hi: max(all, (x) => x.temp), lo: min(all, (x) => x.temp), topLo: min(ski, (x) => x.top),
    feelsMin: min(ski, (x) => x.feels), tempSki: max(ski, (x) => x.temp),
    snowDay: sum(all, (x) => x.snow), snowSki: sum(ski, (x) => x.snow), fresh: sum(before, (x) => x.snow),
    rainSki: sum(ski, (x) => x.rain), rainDay: sum(all, (x) => x.rain), iceDay: sum(all, (x) => x.ice),
    gust: max(ski, (x) => x.gust), wind: max(ski, (x) => x.wind), sky: skyAvg(ski),
    src: known.filter((x) => x.src === 'nws').length >= known.length / 2 ? 'nws' : 'gfs',
    recent: rk.length >= 36 ? { rain: sum(rk, (x) => x.rain + x.ice), snow: sum(rk, (x) => x.snow), warm: max(rk, (x) => x.temp), thaw: rk.filter((x) => x.temp >= 45).length } : null,
    making: snowmakingHours(at, key), closed: closedOn(d.report, key), events: eventsOn(d.report, key), text: '',
  };
  day.surface = surface(at, key, day.fresh);
  const p = (d.periods || []).find((x) => x.isDaytime && x.startTime.slice(0, 10) === key);
  if (p) { day.text = p.shortForecast; day.detail = p.detailedForecast; }
  day.cond = condition(day);
  if (trip) {   // the day's own verdict assumes a day trip: up in the morning, home at last chair
    const leave = Math.max(4 * 60, lifts.open - trip.total);
    day.drive = { up: legs(d, trip, key, leave, 'up'), home: legs(d, trip, key, Math.min(lifts.close, 16 * 60), 'home') };
  }
  judge(day, trip);
  return day;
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

// One drive: leave at `start` (minutes after midnight on `key`), up from home or home from the mountain
function legs(d, trip, key, start, dir) {
  const pts = dir === 'up' ? trip.points : trip.points.slice().reverse();
  const out = pts.map((p) => {
    const src = d.route && d.route[ptKey(p)];
    const at = src ? merged(src.nws, src.gfs) : () => null;
    const m = start + (dir === 'up' ? p.min : trip.total - p.min);
    const h0 = hourOf(key, 0) + Math.floor(m / 60);
    const span = [];   // snow falling in the hour you pass, plus the 3 hours before (it's still on the road)
    for (let h = h0 - 3; h <= h0; h++) span.push(at(h));
    return { name: p.name, approx: p.approx, min: m, road: roadAt(at(h0), span) };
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

// ---------- holidays and the school vacation weeks New England skiers plan around ----------
function nthDow(y, m, dow, n) {   // the nth weekday (0 = Sunday) of month m (1-12), as a key
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return `${y}-${String(m).padStart(2, '0')}-${String(1 + ((dow - first + 7) % 7) + (n - 1) * 7).padStart(2, '0')}`;
}
const HOLIDAYS = {};
function holidayOn(key) {
  const y = +key.slice(0, 4);
  if (!HOLIDAYS[y]) HOLIDAYS[y] = { [`${y}-01-01`]: "New Year's Day", [nthDow(y, 1, 1, 3)]: 'MLK Day', [nthDow(y, 2, 1, 3)]: "Presidents' Day", [nthDow(y, 4, 1, 3)]: "Patriots' Day",
    [nthDow(y, 11, 4, 4)]: 'Thanksgiving', [`${y}-12-24`]: 'Christmas Eve', [`${y}-12-25`]: 'Christmas', [`${y}-12-31`]: "New Year's Eve" };
  return HOLIDAYS[y][key] || '';
}
// Christmas break, and the Massachusetts and New Hampshire February and April weeks: Saturday to the Sunday after the Monday holiday
function vacationOn(key) {
  const y = +key.slice(0, 4), md = key.slice(5);
  if (md >= '12-24' || md <= '01-01') return 'School break';
  for (const [m, name] of [[2, 'February vacation'], [4, 'April vacation']]) {
    const mon = nthDow(y, m, 1, 3);
    if (key >= addDays(mon, -2) && key <= addDays(mon, 6)) return name;
  }
  return '';
}
function isBusy(d) {
  const v = vacationOn(d.key), mlk = nthDow(+d.key.slice(0, 4), 1, 1, 3);
  if (v) return `${v}: busy`;
  if (d.key >= addDays(mlk, -2) && d.key <= mlk) return 'MLK weekend: busy';
  if (holidayOn(d.key) === 'Thanksgiving' || d.key === addDays(nthDow(+d.key.slice(0, 4), 11, 4, 4), 1)) return 'Thanksgiving: busy';
  if (d.name.dow === 0 || d.name.dow === 6) return 'Weekend: busier';
  return '';
}

// The 3 days before first chair: heavy rain or a long thaw without fresh snow since spoils the snow
function recentCheck(d) {
  const x = d.recent;
  if (!x) return null;
  const covered = d.fresh >= 2;
  if (!covered && x.rain >= 1.5 && x.warm >= 50) return { lv: 2, word: `Heavy, warm rain in the last 3 days (${inch(x.rain)}, up to ${r0(x.warm)}°): thin, washed-out cover` };
  if (!covered && x.rain >= 0.25) return { lv: 1, word: `Rain in the last 3 days (${inch(x.rain)}): snow likely wet or firm` };
  if (!covered && x.thaw >= 12) return { lv: 1, word: `A thaw in the last 3 days (${x.thaw} hours above 45°, up to ${r0(x.warm)}°): soft, then firm` };
  return { lv: 0, word: '' };
}
function judge(d, trip) {
  const bad = [], good = [];
  const g = r0(d.gust), f = r0(d.feelsMin);
  if (d.iceDay > 0.01) bad.push([2, 'Freezing rain']);
  if (d.rainSki >= 0.1) bad.push([2, 'Rain on the slopes']);
  else if (d.rainSki >= 0.02) bad.push([1, 'Some rain']);
  if (g >= 45) bad.push([2, `Gusts to ${g} mph up top: lifts may stop`]);
  else if (g >= 32) bad.push([1, `Windy up top, gusts to ${g} mph`]);
  if (f <= -15) bad.push([2, `Wind chill ${f}°`]);
  else if (f <= 0) bad.push([1, `Feels like ${f}° up top`]);
  if (d.tempSki >= 46) bad.push([1, `Warm (${r0(d.tempSki)}°): slushy`]);
  if (d.surface) bad.push([d.surface.lv, d.surface.word]);
  const rc = recentCheck(d);
  if (rc && rc.lv && !(d.surface && rc.lv === 1)) bad.push([rc.lv, rc.word]);
  // the drive gets its own verdict: a good ski day with an iffy drive stays a good ski day
  d.driveLv = 0;
  if (d.drive) {
    const u = d.drive.up.lv, h = d.drive.home.lv;
    d.driveLv = Math.max(u, h);
    const way = u && h ? 'both ways' : u ? 'on the way up' : 'on the way home';
    if (d.driveLv) d.driveWord = d.driveLv === 2 ? `Snow or ice on the roads ${way}` : `Some snow ${way}`;
  }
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
    const last = Math.min(d.lifts.close, 16 * 60);
    if (local(Date.now()).min + (trip ? trip.total : 210) > last - 120) d.late = true;
  }
  d.score = 100 - 45 * bad.filter((b) => b[0] === 2).length - 15 * bad.filter((b) => b[0] === 1).length
    + Math.min(30, d.fresh * 4) + (d.cond.icon === 'sun' ? 8 : d.cond.icon === 'partly' ? 4 : 0)
    - (d.driveLv === 2 ? 45 : d.driveLv === 1 ? 15 : 0)
    - (d.busy ? 6 : 0) - (d.src === 'gfs' ? 6 : 0) - d.i * 0.5;
}
// What went into a day's verdict, check by check, in the same thresholds judge() uses
function explain(d) {
  const r = R(), rows = [], g = r0(d.gust), f = r0(d.feelsMin), hrs = `${shortTime(d.lifts.open)}–${shortTime(Math.min(d.lifts.close, 16 * 60))}`;
  const add = (lv, label, text) => rows.push({ lv, label, text });   // lv: 0 fine, 1 worth a look, 2 deal-breaker, 'good' a plus
  if (d.closed) add(2, 'Open?', d.closed.until ? `${r.name} says it's closed until ${shortDate(d.closed.until)}.` : `${r.name}: ${(d.closed.why || 'closed').toLowerCase()}.`);
  else if (!r.report) add(1, 'Open?', `Unknown: Vail doesn't let other sites read ${r.name}'s lift status. Check its site.`);
  else add(0, 'Open?', `Nothing in ${r.name}'s report says it's closed.`);
  if (d.late) add(2, 'Time', `Too late to drive up: it's about ${dur(state.trip.route.total)} and lifts stop at ${shortTime(d.lifts.close)}.`);
  add(d.iceDay > 0.01 ? 2 : d.rainSki >= 0.1 ? 2 : d.rainSki >= 0.02 ? 1 : 0, 'Rain',
    d.iceDay > 0.01 ? `Freezing rain (${inch(d.iceDay)}).` : d.rainSki >= 0.02 ? `${inch(d.rainSki)} while lifts run (${hrs}). Skip at 0.1″, a look at 0.02″.` : `Dry while lifts run (${hrs}).`);
  add(g >= 45 ? 2 : g >= 32 ? 1 : 0, 'Wind', `Gusts to ${g} mph at the summit. ${g >= 45 ? 'Lifts may stop' : g >= 32 ? 'Top lifts may go on hold' : 'Fine for lifts'} (skip at 45, a look at 32).`);
  add(f <= -15 ? 2 : f <= 0 ? 1 : 0, 'Cold', `Feels like ${f}° at its coldest up top. ${f <= -15 ? 'Frostbite weather' : f <= 0 ? 'Bundle up' : 'Fine'} (skip at −15°, a look at 0°).`);
  add(d.tempSki >= 46 ? 1 : 0, 'Warmth', `${r0(d.tempSki)}° at the base at its warmest. ${d.tempSki >= 46 ? 'Soft, slushy snow' : 'Snow should hold up'} (a look at 46°).`);
  add(d.surface ? d.surface.lv : 0, 'Surface', d.surface ? d.surface.word + '.' : 'No rain-then-freeze in the last few days.');
  const rc = recentCheck(d);
  if (rc) {
    const x = d.recent, parts = [x.rain >= 0.05 ? `${inch(x.rain)} rain` : 'no rain', x.snow >= 0.1 ? `${inch(x.snow)} snow` : 'no snow', `up to ${r0(x.warm)}°`];
    add(rc.lv, 'Last 3 days', `${parts.join(', ')}.${rc.lv ? ' ' + rc.word.replace(/^[^:]*: /, '').replace(/^./, (c) => c.toUpperCase()) + '.' : d.fresh >= 2 && x.rain >= 0.25 ? ' Fresh snow since covers it.' : ' Nothing that spoils the snow.'} (Skip after 1.5″ of rain above 50°; a look after 0.25″ of rain or 12 hours above 45°, unless 2″ of snow fell since.)`);
  }
  if (d.drive) {
    const dl = Math.max(d.drive.up.lv, d.drive.home.lv);
    add(dl, 'Drive', dl === 2 ? 'Snow or ice on the roads: a rough drive.' : dl === 1 ? 'Some snow on the drive.' : `Clear roads expected both ways, leaving ${shortTime(Math.max(4 * 60, d.lifts.open - state.trip.route.total))}.`);
  }
  if (d.fresh >= 2) add('good', 'Fresh snow', `${inch(d.fresh)} in the 48 hours before first chair.`);
  if (d.cond.icon === 'sun') add('good', 'Sun', 'Sunny while you ski.');
  if (d.busy) add('note', 'Crowds', `${d.busy}. Doesn't change the verdict, but counts when picking the best day.`);
  add('note', 'Forecast', d.src === 'nws' ? 'National Weather Service, for the summit and base.' : 'NOAA\'s GFS model: this far out it\'s a rougher guess.');
  const lv = badge(d), worst = rows.filter((x) => typeof x.lv === 'number' && x.lv > 0 && x.label !== 'Drive').sort((a, b) => b.lv - a.lv);
  let why = d.closed ? 'The mountain says it\'s closed.' : d.late ? 'It\'s too late to get there today.'
    : !worst.length ? 'Nothing against the skiing.' : worst[0].lv === 2 ? `A deal-breaker: ${worst[0].label.toLowerCase()}.` : `Worth a look: ${worst.map((x) => x.label.toLowerCase()).join(', ')}.`;
  if (d.driveLv && !d.closed && !d.late) why += ` The drive is a separate ${d.driveLv === 2 ? 'skip' : 'maybe'}: ${d.driveWord.toLowerCase()}.`;
  return { lv, why, rows };
}
function whyHtml(d) {
  const e = explain(d), rank = { 2: 0, 1: 1, good: 2, 0: 3, note: 4 };
  e.rows.sort((a, b) => rank[a.lv] - rank[b.lv]);
  const mark = { 0: '✓', 1: '!', 2: '✕', good: '+', note: '·' }, cls = { 0: 'ok', 1: 'maybe', 2: 'skip', good: 'go', note: 'note' };
  return `<p class="why-head">${skiPill(e.lv)}${d.closed || d.late ? '' : driveHtml(d)} <b>${esc(d.name.wk)}, ${esc(d.name.date)}</b></p>
    <p class="why-sum">${esc(e.why)}</p>
    <ul class="why-list">${e.rows.map((x) => `<li class="w-${cls[x.lv]}"><span class="w-mark" aria-hidden="true">${mark[x.lv]}</span><span><b>${esc(x.label)}</b> ${esc(x.text)}</span></li>`).join('')}</ul>
    <p class="why-rule">Go, maybe or skip is for the skiing: go is nothing against it, maybe is something worth a look, skip is a deal-breaker. The car is the drive, judged on its own.</p>`;
}
const LEVEL = [{ cls: 'go', word: 'Go' }, { cls: 'maybe', word: 'Maybe' }, { cls: 'skip', word: 'Skip' }];
const CAR = '<svg class="car" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11l1.6-4.2A2 2 0 0 1 8.5 5.5h7a2 2 0 0 1 1.9 1.3L19 11h.5A1.5 1.5 0 0 1 21 12.5V16a1 1 0 0 1-1 1h-1v1.5a1 1 0 0 1-2 0V17H7v1.5a1 1 0 0 1-2 0V17H4a1 1 0 0 1-1-1v-3.5A1.5 1.5 0 0 1 4.5 11Zm2.2 0h9.6l-1.2-3.3a.6.6 0 0 0-.6-.4H9a.6.6 0 0 0-.6.4ZM6.5 15a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Zm11 0a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Z"/></svg>';
// the drive's own flag, shown beside the skiing verdict only when the roads look iffy
const CAM = '<svg class="cam" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h10A1.5 1.5 0 0 1 16 7.5v2.2l4.2-2.6a.5.5 0 0 1 .8.4v9a.5.5 0 0 1-.8.4L16 14.3v2.2a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 3 16.5Z"/></svg>';
const SKI = '<svg class="ski" viewBox="0 0 24 24" aria-hidden="true"><circle cx="15.5" cy="4" r="2.2"/><path d="M13.5 8 9.5 11l3.2 3-2 4.5M13.5 8l2.6 3.2 3.2-.8M3 17.5l17.5 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// the skiing verdict, with a skier so it reads apart from the drive's car
const skiPill = (lv, extra) => `<span class="pill ${lv.cls}"${extra || ''}>${/^(go|maybe|skip)$/.test(lv.cls) ? SKI : ''}${esc(lv.word)}</span>`;
const driveHtml = (d, long) => (d && d.driveLv ? `<span class="dv ${d.driveLv === 2 ? 'skip' : 'maybe'}" title="Drive: ${esc(d.driveWord)}">${CAR}<span>${long ? 'Drive: ' : ''}${d.driveLv === 2 ? 'Rough' : 'Maybe'}</span></span>` : '');
function badge(d) {
  if (d.closed) return { cls: 'late', word: 'Closed' };
  if (d.late) return { cls: 'late', word: 'Too late' };
  return LEVEL[d.level];
}
// the best day in a list of days, and how to say it
function bestOf(days) {
  const cand = days.filter((d) => d && !d.late && !d.closed);
  if (!cand.length) return null;
  const go = cand.filter((d) => d.level === 0).sort((a, b) => b.score - a.score);
  const maybe = cand.filter((d) => d.level === 1).sort((a, b) => b.score - a.score);
  return go[0] || maybe[0] || cand.slice().sort((a, b) => b.score - a.score)[0];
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
const CHEVRON = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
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

const R = () => RESORTS.find((r) => r.id === state.resort) || RESORTS[0];
const D = () => state.data[state.resort] || {};
const onPass = (r) => r.passes.filter((p) => state.passes.indexOf(p) >= 0);

function renderAnswer() {
  const r = R(), days = state.days.filter(Boolean);
  const rep = D().report;
  const reopen = rep && rep.reopen && days.some((d) => d.closed && d.closed.until) ? rep.reopen : null;
  const best = bestOf(days);
  const blind = !r.report;   // a mountain whose lift status we can't read
  const check = r.links.terrain || r.links.report;
  // everything to know before leaving, in one place: closures first, then cautions, then the check link
  const before = [];
  if (reopen) before.push(['stop', `<b>Closed until ${esc(dayName(reopen.key, 9).wk)}, ${esc(dayName(reopen.key, 9).date)}.</b> ${esc(reopen.said)}`]);
  else if (days[0] && days[0].closed && days[0].closed.season) before.push(['stop', `<b>${esc(r.name)} hasn't opened for the season yet</b> and hasn't said when it will.`]);
  else if (days[0] && days[0].closed && days[0].closed.why) before.push(['stop', `<b>${esc(r.name)}: ${esc(days[0].closed.why.toLowerCase())}.</b> See its report below.`]);
  if (blind) before.push(['warn', `<b>We can't see whether ${esc(r.name)} is open.</b> Vail doesn't let other sites read its lift status, so this is the weather only: closures and power cuts won't show here.`]);
  if (best && best.driveLv && best.level < 2) before.push(['warn', `<b>Drive: ${best.driveLv === 2 ? 'rough' : 'maybe'}.</b> ${esc(best.driveWord)}. The skiing looks fine; leave extra time or check the roads.`]);
  if (days[0] && days[0].late && !days[0].closed) before.push(['info', `Too late to drive up today: it's about ${dur(state.trip.route.total)}.`]);
  if (rep && rep.updatedKey && rep.updatedKey < today()) before.push(['info', `${esc(r.name)}'s own report was last updated ${esc(dayName(rep.updatedKey, 9).wk)}, ${esc(dayName(rep.updatedKey, 9).date)}.`]);
  before.push(['link', `<a href="${esc(check)}" target="_blank" rel="noopener">Check ${esc(r.name)}'s own site before you head out ↗</a>`]);
  let head, cls, sub = '', why = [];
  if (!best && days.length && days.every((d) => d.closed && d.closed.season)) { head = 'Not open yet.'; cls = 'skip'; }
  else if (!best) { head = 'Not in the next ten days.'; cls = 'skip'; }
  else {
    const when = best.i === 0 ? 'today' : best.i === 1 ? 'tomorrow' : best.i < 7 ? best.name.wk : `${best.name.wk}, ${best.name.date}`;
    if (blind && best.level < 2) { head = `${best.level === 0 ? 'Good' : 'Fair'} weather ${when}.`; cls = best.level === 0 ? 'go' : 'maybe'; }
    else if (best.level === 0) { head = best.i <= 1 ? `Yes, go ${when}.` : `Go ${when}.`; cls = 'go'; }
    else if (best.level === 1) { head = `Maybe ${when}.`; cls = 'maybe'; }
    else { head = 'Not in the next ten days.'; cls = 'skip'; }
    if (best.level < 2) {
      sub = `${esc(best.name.wk)}, ${esc(best.name.date)} · ${icon(best.cond.icon, 'sm')} ${esc(best.cond.word)}, ${r0(best.tempSki)}° at the base${best.topLo < Infinity ? `, ${r0(best.topLo)}° up top` : ''} · lifts ${shortTime(best.lifts.open)}–${shortTime(best.lifts.close)}${best.sun ? ` · <span class="sunt">sunrise ${shortTime(best.sun.rise)}, sunset ${shortTime(best.sun.set)}</span>` : ''}${best.driveLv ? ' ' + driveHtml(best, true) : ''}`;
      why = best.good.concat(best.bad.map((b) => b[1]));
    } else sub = 'Rain, wind or a rough drive every open day.';
  }
  const others = days.filter((d) => d !== best && !d.late && !d.closed && d.level === 0).sort((a, b) => a.i - b.i).slice(0, 3).map((d) => (d.i === 1 ? 'tomorrow' : d.i < 7 ? d.name.wk : shortDate(d.key)));
  $('answer').className = 'answer ' + cls;
  $('answer').innerHTML = `
    <p class="q">Should we go skiing at</p>
    ${pickerHtml(r)}
    <div class="answer-head"><h1>${esc(head)}</h1>${best ? `<button type="button" class="why-link" data-why="${best.key}" aria-haspopup="dialog">Why?</button>` : ''}</div>
    ${sub ? `<p class="answer-date">${sub}</p>` : ''}
    ${why.length ? `<ul class="why">${why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    ${others.length ? `<p class="also">Also good: ${esc(others.join(', '))}</p>` : ''}
    <div class="before"><p class="before-h">Before you go</p><ul>${before.map((b) => `<li class="b-${b[0]}">${b[1]}</li>`).join('')}</ul></div>
    <div class="answer-actions">
      ${best ? `<button type="button" class="btn btn-primary" data-pick="${best.key}" data-trip="1">Plan ${best.i === 0 ? 'today' : best.i === 1 ? 'tomorrow' : esc(best.name.wk)}</button>` : ''}
      <a class="btn btn-ghost" href="#mountain">${r.report ? 'Trails &amp; snowmaking' : 'Trails &amp; lifts'}</a>
      ${rep && rep.cams && rep.cams.youtube ? `<a class="btn btn-ghost" href="#cams">${CAM}Live cam</a>` : r.links.cams ? `<a class="btn btn-ghost" href="${esc(r.links.cams)}" target="_blank" rel="noopener">${CAM}Live cams ↗</a>` : ''}
      <button type="button" class="btn btn-ghost" data-share="1">Share</button>
    </div>`;
  $('mini').innerHTML = `<div class="mini-in"><button type="button" class="mini-name" data-mini-pick="1">${esc(r.name)}${CHEVRON}</button>
    <span class="mini-v ${cls}">${esc(head)}</span>
    ${best && best.level < 2 ? `<button type="button" class="btn-sm" data-pick="${best.key}" data-trip="1">Plan ${best.i === 0 ? 'today' : best.i === 1 ? 'tomorrow' : esc(best.name.short)}</button>` : ''}</div>`;
}

function pickerHtml(r) {
  return `<div class="picker">
    <button type="button" class="pick" id="pick" aria-haspopup="listbox" aria-expanded="${state.sheet}">${esc(r.name)}${CHEVRON}</button>
    <span class="pick-meta">${esc(r.town)} · ${dur(state.trip.route.total)} drive${onPass(r).length ? ` · <span class="tag pass on">On your ${esc(onPass(r).join(' & '))}</span>` : ''}</span>
  </div>`;
}

// the switcher's list: every mountain, its drive, the next 3 days' snow and its best day
// The list drops down from the mountain's name, wherever the name sits
function placeSheet() {
  const box = $('sheet'), pick = $('pick');
  if (box.hidden || !pick) return;
  const wrap = box.offsetParent.getBoundingClientRect(), r = pick.getBoundingClientRect();
  const w = Math.min(560, wrap.width), left = Math.max(0, Math.min(r.left - wrap.left - 8, wrap.width - w));
  box.style.top = `${r.bottom - wrap.top + 8}px`;
  box.style.left = `${left}px`;
  box.style.width = `${w}px`;
}
window.addEventListener('resize', placeSheet);
function renderSheet() {
  const box = $('sheet');
  box.hidden = !state.sheet;
  $('answer').classList.toggle('open', state.sheet);
  if (!state.sheet) return;
  requestAnimationFrame(placeSheet);
  const now = Math.floor(Date.now() / H);
  box.innerHTML = `<div class="sheet-list" role="listbox" aria-label="Mountains">${RESORTS.map((r) => {
    const s = state.list[r.id] || {};
    const route = routeFor(r, state.home);
    let snow = null;
    if (s.at) { snow = 0; for (let h = now; h < now + 72; h++) { const x = s.at(h); if (x) snow += x.snow; } }
    const b = s.best;
    const pill = s.preseason ? '<span class="pill late">Not open yet</span>' : s.closedAll ? `<span class="pill late">Closed${s.reopen ? ' till ' + esc(dayName(s.reopen, 9).short) : ''}</span>`
      : b ? `<span class="pill ${LEVEL[b.level].cls}">${LEVEL[b.level].word} ${esc(b.i === 0 ? 'today' : b.i === 1 ? 'tmrw' : b.name.short)}${r.report ? '' : '?'}</span>` : s.at ? '<span class="pill late">–</span>' : '<span class="pill late">…</span>';
    const mine = onPass(r);
    return `<button type="button" class="row ${r.id === state.resort ? 'on' : ''}" role="option" aria-selected="${r.id === state.resort}" data-resort="${r.id}">
      <span class="row-main"><b>${esc(r.name)}</b><small>${esc(r.town)} · ${dur(route.total)}${route.exact ? '' : ' (est.)'}${r.report ? '' : ' · lift status unknown'}</small>
        <small class="passes">${mine.length ? `<span class="tag pass on">On your ${esc(mine.join(' & '))}</span>` : `<span class="tag pass">${esc(r.passNote)}</span>`}</small></span>
      <span class="snow">${snow != null && snow >= 0.1 ? `${inch(snow)}<small>snow, 3 days</small>` : snow != null ? '<small>no snow, 3 days</small>' : ''}</span>
      ${pill}
    </button>`;
  }).join('')}</div>
  <div class="sheet-foot">
    <span>Your passes</span>
    ${PASSES.map((p) => `<button type="button" class="chip ${state.passes.indexOf(p) >= 0 ? 'on' : ''}" data-pass="${p}" aria-pressed="${state.passes.indexOf(p) >= 0}">${p}</button>`).join('')}
  </div>
  <p class="sheet-note">Snow is the next 3 days at the summit; the best day counts the mountain's weather and whether it's open, not yet the drive.</p>`;
}

// The week behind us: what fell and how cold it got, from the model's record of those days (GFS)
const PAST = 7;
function pastDay(at, key, n) {
  const all = [], ski = [];
  for (let h = 0; h < 24; h++) all.push(at(hourOf(key, h)));
  for (let h = 9; h < 16; h++) ski.push(at(hourOf(key, h)));
  if (all.filter(Boolean).length < 12) return null;
  const d = { key, ago: n, name: dayName(key, -n), hi: max(all, (x) => x.temp), lo: min(all, (x) => x.temp),
    snowDay: sum(all, (x) => x.snow), snowSki: sum(ski, (x) => x.snow), rainDay: sum(all, (x) => x.rain), rainSki: sum(all, (x) => x.rain),
    iceDay: sum(all, (x) => x.ice), sky: skyAvg(ski) };
  d.cond = condition(d);
  return d;
}
const wetHtml = (snow, rain, ice, past) => {
  const bits = [snow >= 0.1 ? `<span class="d-snow">${inch(snow)}${past ? ' snow' : ''}</span>` : '', rain + ice >= 0.05 ? `<span class="d-rain">${inch(rain + ice)} ${ice >= 0.05 ? 'ice' : 'rain'}</span>` : ''].filter(Boolean);
  return bits.length ? `<span class="c-wet">${bits.join('')}</span>` : `<span class="c-wet none">${past ? 'dry' : ''}</span>`;
};
// This week and next as a calendar, Sunday first: past days greyed with what fell, holidays and school vacations marked
function renderStrip() {
  const at = mountainAt(D()), td = today(), start = addDays(td, -new Date(td + 'T12:00:00Z').getUTCDay()), lastFc = addDays(td, DAYS - 1);
  const weeks = dayDiff(start, lastFc) >= 14 ? 3 : 2;
  const byKey = {};
  state.days.forEach((d) => { if (d) byKey[d.key] = d; });
  const hols = [];
  let html = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((n, i) => `<div class="cal-h ${i === 0 || i === 6 ? 'we' : ''}" aria-hidden="true">${n}</div>`).join('');
  for (let w = 0; w < weeks; w++) {
    for (let k = 0; k < 7; k++) {
      const key = addDays(start, w * 7 + k), n = dayName(key, 9), hol = holidayOn(key), vac = vacationOn(key);
      if (w === 2 && key > lastFc) { html += '<div class="cal-c blank" aria-hidden="true"></div>'; continue; }
      if (hol) hols.push(`${shortDate(key)}: ${hol}`);
      const label = key === td ? 'Today' : key.slice(8) === '01' || (w === 0 && k === 0) ? n.date : String(+key.slice(8));
      const top = `<span class="c-top"><span class="c-date">${key === td ? `<span class="full">Today</span><span class="short">${+key.slice(8)}</span>` : esc(label)}</span>${hol ? `<span class="c-hol">${esc(hol)}</span>` : ''}</span>`;
      const cls = ['cal-c', k === 0 || k === 6 ? 'we' : '', vac ? 'vac' : '', hol ? 'hol' : '', key === td ? 'today' : ''];
      const title = [`${n.wk}, ${n.date}`, hol, vac].filter(Boolean).join(' · ');
      const d = byKey[key];
      if (key < td) {
        const p = pastDay(at, key, dayDiff(key, td));
        html += `<div class="${cls.concat('past').join(' ')}" title="${esc(title)}${p ? ': ' + esc(p.cond.word) : ''}">${top}
          ${p ? `${icon(p.cond.icon)}<span class="d-temp"><b>${r0(p.hi)}°</b><span class="lo"> ${r0(p.lo)}°</span></span>${wetHtml(p.snowDay, p.rainDay, p.iceDay, true)}` : '<span class="c-none">–</span>'}</div>`;
      } else if (d) {
        const lv = badge(d), inTrip = key >= state.trip.up && key <= state.trip.home;
        html += `<button type="button" class="${cls.concat(key === state.pick ? 'on' : '', inTrip ? 'trip' : '', d.src === 'gfs' ? 'model' : '').filter(Boolean).join(' ')}" data-pick="${key}" data-why-hover="${key}" aria-pressed="${key === state.pick}" aria-label="${esc(title)}: ${esc(lv.word)}${d.driveLv && !d.closed && !d.late ? `; drive ${d.driveLv === 2 ? 'rough' : 'maybe'}` : ''}">${top}
          ${icon(d.cond.icon)}
          <span class="d-temp"><b>${r0(d.hi)}°</b><span class="lo"> ${r0(d.lo)}°</span></span>
          ${wetHtml(d.snowDay, d.rainDay || 0, d.iceDay, false)}
          <span class="c-v">${skiPill(lv, ` data-why="${key}"`)}<span class="c-dot ${lv.cls}" aria-hidden="true"></span>${d.closed || d.late ? '' : driveHtml(d)}</span>
          ${d.events.length ? `<span class="d-ev" title="${esc(d.events.map((e) => e.title).join(', '))}">${d.events.length} event${d.events.length > 1 ? 's' : ''}</span>` : ''}
        </button>`;
      } else html += `<div class="${cls.concat('empty').join(' ')}" title="${esc(title)}">${top}<span class="c-none">${key > lastFc ? 'no forecast yet' : '–'}</span></div>`;
    }
  }
  $('days').innerHTML = html;
  $('cal-key').innerHTML = `<span><i class="k-past"></i>Past days: the weather that fell</span><span><i class="k-vac"></i>School vacation</span>${hols.length ? `<span class="k-hols"><i class="k-hol"></i>${esc(hols.join(' · '))}</span>` : ''}<span><i class="k-model"></i>Shaded: days 8–10, a rougher guess</span>`;
}

function renderDay() {
  const r = R(), d = state.days.find((x) => x && x.key === state.pick) || state.days.find(Boolean);
  if (!d) { $('day').innerHTML = ''; return; }
  const at = mountainAt(D());
  const lv = d.closed ? { cls: 'late', word: 'Closed' } : d.late ? { cls: 'late', word: 'Too late to drive up' } : LEVEL[d.level];
  const from = Math.floor(d.lifts.open / 60), to = Math.min(20, Math.ceil(d.lifts.close / 60));
  const hours = [];
  for (let h = from; h <= to; h++) hours.push([h, at(hourOf(d.key, h))]);
  // the best 3 hours on the hill: dry, then least wind, then warmest, then sunniest
  const ski = hours.filter((p) => p[1] && p[0] * 60 < d.lifts.close && p[0] < 16);
  const score = (x) => -(x.rain * 300 + x.ice * 500) - Math.max(0, x.gust - 20) * 1.2 - Math.max(0, 10 - x.feels) * 0.6 - (x.sky != null ? x.sky : 50) * 0.06;
  let bw = null;
  if (!d.closed && ski.length >= 4) {
    const wins = [];
    for (let i = 0; i + 3 <= ski.length; i++) { const w = ski.slice(i, i + 3); wins.push({ from: w[0][0], s: sum(w, (p) => score(p[1])), feels: sum(w, (p) => p[1].feels) / 3, gust: sum(w, (p) => p[1].gust) / 3, wet: sum(w, (p) => p[1].rain + p[1].ice) }); }
    bw = wins.reduce((a, b) => (b.s > a.s ? b : a));
    const whyBits = [];
    if (bw.feels >= Math.max(...wins.map((x) => x.feels)) - 0.5) whyBits.push('warmest');
    if (bw.gust <= Math.min(...wins.map((x) => x.gust)) + 0.5) whyBits.push('calmest');
    if (bw.wet < 0.01 && wins.some((x) => x.wet >= 0.02)) whyBits.push('dry');
    bw.why = whyBits.length ? whyBits.join(', ') : 'the best mix of wind, warmth and sun';
  }
  const facts = [
    ['First chair', shortTime(d.lifts.open), `last chair ${shortTime(d.lifts.close)}${d.lifts.sure ? '' : ' (usual hours)'}`],
    ['Sunrise', d.sun ? shortTime(d.sun.rise) : '–', d.sun ? `sunset ${shortTime(d.sun.set)}` : ''],
    ['Summit', d.topLo < Infinity ? `${r0(d.topLo)}°` : '–', `${r.summit.ft.toLocaleString()} ft · base ${r0(d.tempSki)}° at ${r.base.ft.toLocaleString()} ft`],
    ['New snow before first chair', d.fresh >= 0.1 ? inch(d.fresh) : 'None', 'last 48 hours'],
    ['Coldest it feels', `${r0(d.feelsMin)}°`, 'wind chill, up top'],
    ['Strongest gusts', `${r0(d.gust)} mph`, d.gust >= 40 ? 'lift holds likely' : d.gust >= 30 ? 'top lifts may close' : 'lifts fine'],
  ];
  $('day').innerHTML = `
    <header class="day-head">
      <div>
        <h2>${esc(d.name.long)} <span class="muted">${esc(d.i < 2 ? d.name.wk + ', ' : '')}${esc(d.name.date)}</span></h2>
        <p class="day-text">${esc(d.text || d.cond.word)}${d.busy ? ` · <span class="muted">${esc(d.busy)}</span>` : ''}</p>
      </div>
      <div class="day-v"><button type="button" class="pill lg ${lv.cls} why-btn" data-why="${d.key}" aria-haspopup="dialog" title="What went into this">${/^(go|maybe|skip)$/.test(lv.cls) ? SKI : ''}${lv.word}<span class="why-q" aria-hidden="true">?</span></button>
      ${d.closed || d.late ? '' : driveHtml(d, true)}</div>
    </header>
    ${d.closed ? `<p class="closed-note light">${esc(r.name)} says it's ${d.closed.until ? `closed for skiing until ${esc(shortDate(d.closed.until))}` : esc((d.closed.why || 'closed').toLowerCase())}.</p>` : ''}
    ${d.bad.length || d.good.length || d.driveLv ? `<ul class="reasons">${d.bad.map((b) => `<li class="r-${b[0] === 2 ? 'skip' : 'maybe'}">${esc(b[1])}</li>`).join('')}${d.driveLv ? `<li class="r-drive r-${d.driveLv === 2 ? 'skip' : 'maybe'}">${CAR}Drive: ${esc(d.driveWord.toLowerCase())}</li>` : ''}${d.good.map((g) => `<li class="r-go">${esc(g)}</li>`).join('')}</ul>` : ''}
    <dl class="facts">${facts.map((f) => `<div><dt>${esc(f[0])}</dt><dd>${esc(f[1])}</dd><dd class="sub">${esc(f[2])}</dd></div>`).join('')}</dl>
    ${bw ? `<p class="best-hrs"><b>Best hours: ${clock(bw.from)}–${clock(bw.from + 3)}</b> · ${esc(bw.why)}</p>` : ''}
    <div class="hours" role="table" aria-label="Hour by hour on the mountain">
      ${hours.map((p) => { const x = p[1]; return x ? `<div class="hr ${p[0] * 60 < (d.sun ? d.sun.rise : 0) || p[0] * 60 >= (d.sun ? d.sun.set : 1440) ? 'dark' : ''} ${bw && p[0] >= bw.from && p[0] < bw.from + 3 ? 'best' : ''}" role="row">
        <span class="h-t">${clock(p[0])}</span>${icon(hourIcon(x), 'sm')}
        <span class="h-temp">${r0(x.temp)}°</span><span class="h-feels">top ${r0(x.top != null ? x.top : x.temp)}° · feels ${r0(x.feels)}°</span>
        <span class="h-snow">${x.snow >= 0.05 ? inch(x.snow) : x.rain > 0.01 ? 'rain' : ''}</span>
        <span class="h-wind ${x.gust >= 40 ? 'hot' : ''}">${r0(x.wind || 0)}<small>–${r0(x.gust)} mph</small></span></div>` : ''; }).join('')}
    </div>
    ${d.events.length ? `<div class="day-events"><h3>At ${esc(r.name)}</h3><ul>${d.events.map((e) => `<li><span class="ev-t">${e.time ? esc(shortTime(hhmm(e.time))) : 'All day'}</span> <a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a></li>`).join('')}</ul></div>` : ''}
    <p class="src">${d.src === 'nws' ? 'National Weather Service forecast' : 'NOAA GFS model: beyond the official forecast, so less certain'} at the summit and base${d.detail ? ` · <span class="muted">${esc(d.detail)}</span>` : ''}</p>`;
}

// ---------- the trip: the day up, the day home, and where you start ----------

function renderTrip() {
  const r = R(), t = state.trip, route = t.route, td = today(), last = addDays(td, DAYS - 1);
  const dateOpts = (sel, from) => { let s = ''; for (let k = from; k <= last; k = addDays(k, 1)) s += `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(k === td ? 'Today' : k === addDays(td, 1) ? 'Tomorrow' : shortDate(k))}</option>`; return s; };
  const timeOpts = (sel, from, to) => { let s = ''; for (let m = from; m <= to; m += 30) s += `<option value="${m}" ${m === sel ? 'selected' : ''}>${clockMin(m)}</option>`; return s; };
  const d = D();
  const up = legs(d, route, t.up, t.leave, 'up'), home = legs(d, route, t.home, t.back, 'home');
  const skiDays = state.days.filter((x) => x && x.key >= t.up && x.key <= t.home);
  const word = (x) => (!x.known ? 'No forecast' : x.lv === 2 ? 'Rough' : x.lv === 1 ? 'Some snow' : 'Clear');
  const cls = (x) => (!x.known ? 'late' : ['go', 'maybe', 'skip'][x.lv]);
  const list = (x) => x.legs.map((l) => `<li class="leg lv${l.road ? l.road.lv : 0} ${l.road ? '' : 'unknown'}"><span class="l-t">${clockMin(l.min)}</span><span class="l-name">${esc(l.name)}${l.approx ? ' <span class="muted">(est.)</span>' : ''}</span>
      <span class="l-wx">${l.road ? `${esc(l.road.word)} · ${r0(l.road.temp)}°` : '<span class="muted">no forecast yet</span>'}</span></li>`).join('');
  const nights = dayDiff(t.up, t.home);
  const arrive = t.leave + route.total, upDay = state.days.find((x) => x && x.key === t.up), homeDay = state.days.find((x) => x && x.key === t.home);
  const notes = [];
  if (upDay && arrive > upDay.lifts.open + 30 && arrive < upDay.lifts.close) notes.push(`You'd reach the lifts about ${shortTime(arrive)}, after first chair at ${shortTime(upDay.lifts.open)}.`);
  if (upDay && arrive >= upDay.lifts.close) notes.push(`You'd arrive after last chair on ${esc(shortDate(t.up))}: that's a travel day.`);
  if (homeDay && t.back < homeDay.lifts.close && t.back >= homeDay.lifts.open) notes.push(`Leaving at ${shortTime(t.back)} skips the last ${Math.round((homeDay.lifts.close - t.back) / 6) / 10} hours of lifts.`);
  if (t.up === td && local(Date.now()).min > t.leave) notes.push('That leave time has already passed today.');
  const isDefault = !state.homeCustom;
  const mapsUrl = `https://www.google.com/maps/dir/${encodeURIComponent(isDefault ? 'North Falmouth, MA' : `${state.home.lat},${state.home.lon}`)}/${encodeURIComponent(`${r.name}, ${r.town}`)}`;
  $('trip').innerHTML = `
    <div class="section-head"><h2>Plan the trip</h2><p class="muted">about ${route.miles} mi, ${dur(route.total)} each way${route.exact ? '' : ' (estimated)'}</p></div>
    <div class="home-row">
      ${state.editingHome ? `<form id="home-form" class="home-form"><label for="home-input">Driving from</label><input id="home-input" type="text" autocomplete="address-level2" placeholder="Town, state" value="${esc(state.homeCustom ? state.home.name : '')}"><button type="submit" class="btn-sm">Set</button>${state.homeCustom ? '<button type="button" class="btn-sm ghost" data-home-reset="1">North Falmouth</button>' : ''}<button type="button" class="btn-sm ghost" data-home-cancel="1">Cancel</button><span class="home-msg" id="home-msg">${esc(state.homeMsg || '')}</span></form>`
      : `<span>Driving from <b>${esc(state.home.name)}</b></span> <button type="button" class="link" data-home-edit="1">Change</button>`}
    </div>
    <div class="trip-ctl">
      <div class="trip-field"><span>Drive up</span><select id="trip-up" aria-label="Day to drive up">${dateOpts(t.up, td)}</select><select id="trip-leave" aria-label="Leave home at">${timeOpts(t.leave, 240, 1200)}</select></div>
      <div class="trip-field"><span>Drive home</span><select id="trip-home" aria-label="Day to drive home">${dateOpts(t.home, t.up)}</select><select id="trip-back" aria-label="Head home at">${timeOpts(t.back, 480, 1260)}</select></div>
    </div>
    <p class="trip-sum">${nights ? `${nights} night${nights > 1 ? 's' : ''} away · ` : 'Day trip · '}${skiDays.map((x) => { const b = badge(x); return `${skiPill({ cls: b.cls, word: `${x.name.short} ${b.word}` })}${x.closed || x.late ? '' : driveHtml(x)}`; }).join(' ')}</p>
    ${notes.length ? `<ul class="trip-notes">${notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}
    <div class="legs">
      <div><h4>Up · ${esc(shortDate(t.up))} <span class="pill ${cls(up)}">${word(up)}</span></h4><ol>${list(up)}</ol></div>
      <div><h4>Home · ${esc(shortDate(t.home))} <span class="pill ${cls(home)}">${word(home)}</span></h4><ol>${list(home)}</ol></div>
    </div>
    <p class="src">Road weather is the forecast where you'll be at that time, counting snow from the 3 hours before; days 8–10 are the GFS model.${route.exact ? '' : ' From a home town other than North Falmouth, the time to reach the usual route is an estimate (straight line × 1.25 at 55 mph).'} It isn't traffic: check <a href="${esc(mapsUrl)}" target="_blank" rel="noopener">Google Maps</a> and <a href="https://www.newengland511.org/" target="_blank" rel="noopener">New England 511</a> before you leave.</p>`;
}

// ---------- the mountain: its own report, trails, snowmaking, history, events ----------

function renderMountain() {
  const r = R(), d = D(), c = d.report, hist = d.history;
  if (!r.report) {
    $('mountain').innerHTML = `<div class="section-head"><h2>On the mountain</h2></div>
      <p class="muted small" style="margin-top:8px">${esc(r.name)} is a Vail resort, and Vail's site doesn't let other sites read its report, so trails, lifts and base depth are a tap away instead.</p>
      <div class="links">
        <a class="link-card" href="${esc(r.links.terrain)}" target="_blank" rel="noopener"><b>Trails &amp; lifts</b><span>What's open right now, on ${esc(r.name)}'s site.</span></a>
        <a class="link-card" href="${esc(r.links.report)}" target="_blank" rel="noopener"><b>Snow report</b><span>Base depth, new snow, grooming and the daily report.</span></a>
      </div>`;
    return;
  }
  if (!c) {
    $('mountain').innerHTML = `<h2>On the mountain</h2><p class="muted" style="margin-top:8px">${esc(r.name)}'s report hasn't loaded. <a href="${esc(r.links.report)}" target="_blank" rel="noopener">Read it on their site ↗</a></p>`;
    return;
  }
  const td = today();
  const age = c.updatedKey ? dayDiff(c.updatedKey, td) : null;
  const open = (s) => /open|scheduled/.test(s);
  const lastOpen = {};
  const days = hist ? Object.keys(hist.days).sort() : [];
  for (const k of days) for (const n of hist.days[k].open || []) lastOpen[n] = k;
  const groups = [];
  for (const t of c.trails) { let g = groups.find((x) => x.name === (t.group || 'Trails')); if (!g) groups.push(g = { name: t.group || 'Trails', trails: [] }); g.trails.push(t); }
  const making = (c.snowmaking && c.snowmaking.trails) || [];
  const dot = { green: 'diff-green', blue: 'diff-blue', black: 'diff-black', doubleblack: 'diff-black', park: 'diff-park' };
  const trailRow = (t) => `<li class="${open(t.status) ? 'open' : ''}">
      <span class="diff ${dot[t.difficulty] || ''}" title="${esc(t.difficulty || '')}"></span>
      <span class="t-name">${esc(t.name)}${making.indexOf(t.name) >= 0 ? ' <span class="tag snow">Making snow</span>' : ''}${t.night ? ' <span class="tag">Night</span>' : ''}</span>
      <span class="t-st">${open(t.status) ? `<b>${esc(t.status)}</b>${t.conditions ? ` · ${esc(t.conditions)}` : ''}` : lastOpen[t.name] ? `last open ${esc(shortDate(lastOpen[t.name]))}` : esc(t.status.replace(/-/g, ' '))}</span></li>`;
  const spark = days.slice(-30).map((k) => { const n = (hist.days[k].open || []).length; return `<span class="bar" style="height:${Math.max(2, n / Math.max(1, c.trails.length) * 100)}%" title="${esc(shortDate(k))}: ${n} open"></span>`; }).join('');
  const at = mountainAt(d);
  const nights = [];
  for (let i = 0; i < 7; i++) { const k = addDays(td, i + 1); const n = snowmakingHours(at, k); if (n != null) nights.push([addDays(k, -1), n]); }
  const upcoming = (c.events || []).filter((e) => e.date >= td && e.date <= addDays(td, DAYS - 1));
  const paras = (c.paragraphs || [c.report]).filter((p) => p && !/^Last Updated:/i.test(p));
  const runningLifts = c.lifts.filter((l) => /open/.test(l.status)), scheduled = c.lifts.filter((l) => /scheduled/.test(l.status));
  $('mountain').innerHTML = `
    <div class="section-head"><h2>On the mountain</h2><p class="muted">${esc(r.name)}'s report · updated ${esc(c.updated || '?')}${age != null && age > 1 ? ` <span class="tag warn">${age} days old</span>` : ''}</p></div>
    <dl class="stats">
      <div class="stat"><dt>Lifts open</dt><dd>${esc(c.openLifts || '–')}</dd><dd class="sub">${runningLifts.length ? runningLifts.slice(0, 4).map((l) => esc(l.name)).join(', ') + (runningLifts.length > 4 ? '…' : '') : scheduled.length ? `${scheduled.length} scheduled to run` : 'none running'}</dd></div>
      <div class="stat"><dt>Trails open</dt><dd>${esc(c.openTrails || '–')}</dd><dd class="sub">${c.acresOpen != null ? `${c.acresOpen} of ${c.acresTotal} acres` : c.nightTrails && c.nightTrails !== '0' ? `${esc(c.nightTrails)} at night` : 'plus terrain parks'}</dd></div>
      ${c.snow && c.snow.base != null ? `<div class="stat"><dt>Base depth</dt><dd>${inch(c.snow.base)}</dd><dd class="sub">${c.snow.baseMax && c.snow.baseMax !== c.snow.base ? `up to ${inch(c.snow.baseMax)} · ` : ''}${esc(c.snow.surface || 'resort-reported')}</dd></div>` : ''}
      <div class="stat"><dt>Making snow on</dt><dd class="small">${esc(making.slice(0, 5).concat((c.snowmaking && c.snowmaking.areas) || []).join(', ') || 'Not mentioned')}${making.length > 5 ? ` +${making.length - 5}` : ''}</dd><dd class="sub">${c.kind === 'boyne' ? 'trails marked for snowmaking' : 'from the report'}</dd></div>
      ${c.reopen && c.reopen.key > td ? `<div class="stat"><dt>Reopens</dt><dd>${esc(shortDate(c.reopen.key))}</dd><dd class="sub">for skiing and riding</dd></div>` : ''}
    </dl>
    <div class="report ${paras.join(' ').length > 360 ? 'clamp' : ''}" id="report-text">${paras.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
    ${paras.join(' ').length > 360 ? '<button type="button" class="link more" data-more="report-text" aria-expanded="false">Read the whole report</button>' : ''}
    ${nights.length ? `<h3 class="sub-h">Snowmaking weather</h3><p class="muted small">Hours each night (4pm–9am) cold and dry enough to make snow up top: wet-bulb ${SNOWMAKING_WB}°F or colder.</p>
      <div class="nights">${nights.map((n) => `<div class="night ${n[1] >= 10 ? 'good' : n[1] >= 4 ? 'some' : ''}"><span>${esc(n[0] === td ? 'Tonight' : dayName(n[0], 9).short)}</span><b>${n[1]}</b><small>hrs</small></div>`).join('')}</div>` : ''}
    ${days.length ? `<h3 class="sub-h">Trails open, day by day</h3><div class="spark" aria-label="Trails open each day">${spark}</div><p class="muted small">${days.length === 1 ? `Saved daily from ${esc(shortDate(days[0]))}; the chart fills in as the season goes.` : `${esc(shortDate(days[Math.max(0, days.length - 30)]))} to ${esc(shortDate(days[days.length - 1]))}`}</p>` : ''}
    <details class="trails"><summary>All ${c.trails.length} trails and parks · ${c.trails.filter((t) => open(t.status)).length} open</summary>
      ${groups.map((g) => `<h4>${esc(g.name)}</h4><ul class="trail-list">${g.trails.map(trailRow).join('')}</ul>`).join('')}
    </details>
    ${upcoming.length ? `<h3 class="sub-h">Events in the next 10 days</h3><ul class="events">${upcoming.map((e) => `<li><span class="ev-d">${esc(shortDate(e.date))}</span><span class="ev-t">${e.time ? esc(shortTime(hhmm(e.time))) : ''}</span><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.title)}</a></li>`).join('')}</ul>` : ''}
    <p class="src">From <a href="${esc(c.source)}" target="_blank" rel="noopener">${esc(r.name)}'s report</a>, checked every 2 hours (last change saved ${esc(new Date(c.fetchedAt).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', hour: 'numeric', minute: '2-digit' }))}).</p>`;
}

function renderSnow() {
  const r = R(), d = D(), now = Math.floor(Date.now() / H);
  const gfs = d.summitGfs;
  let past = null;
  if (gfs) { past = 0; for (let h = now - 72; h < now; h++) { const x = gfs.get(h); if (x) past += x.snow; } }
  const at = mountainAt(d);
  let n3 = 0;
  for (let h = now; h < now + 72; h++) { const x = at(h); if (x) n3 += x.snow; }
  const o = d.obs, s = d.season, td = today(), rs = d.report && d.report.snow;
  let season = null;
  if (s) { season = 0; for (const k in s.snow) if (k >= s.start && k <= td) season += s.snow[k]; }
  const cards = [];
  if (rs && rs.season != null) cards.push(['Season total', inch(rs.season), `reported by ${r.name}`]);
  cards.push(['Season so far', season != null ? inch(season) : '–', s ? `natural snow at the summit since ${shortDate(s.start)} (GFS)` : 'NOAA GFS']);
  cards.push(['On the ground', s && s.depth != null ? inch(s.depth) : '–', 'natural snow at the summit (GFS)']);
  if (rs && rs.h24 != null) cards.push(['Last 24 hours', inch(rs.h24), `reported by ${r.name}`]);
  else cards.push(['Last 3 days', past != null ? (past >= 0.1 ? inch(past) : 'None') : '–', 'snow fell (GFS)']);
  cards.push(['Next 3 days', n3 >= 0.1 ? inch(n3) : 'None', 'snow forecast (NWS)']);
  cards.push(['Right now', o && o.temp != null ? `${r0(o.temp)}°` : '–', `${o && o.text ? o.text + ' · ' : ''}${r.obs.name} (${r.obs.id})`]);
  if (o && o.snowDepth != null) cards.push([`${r.obs.name} snow depth`, inch(o.snowDepth), `measured, ${r.obs.id}`]);
  const disc = state.disc;
  $('snow').innerHTML = `
    <h2>Snow</h2>
    <dl class="stats">${cards.map((c) => `<div class="stat"><dt>${esc(c[0])}</dt><dd>${esc(c[1])}</dd><dd class="sub">${esc(c[2])}</dd></div>`).join('')}</dl>
    <p class="src">The model counts natural snow on a ~13 km grid, not what the snow guns have made; measured depths are at the links.</p>
    <div class="links">
      <a class="link-card" href="https://www.nohrsc.noaa.gov/nearest/index.html?city=${encodeURIComponent(r.town)}&county=&l=5&u=e" target="_blank" rel="noopener"><b>NOAA snow analysis</b><span>Measured snow depth and new snow from stations near ${esc(r.town)} (NOHRSC).</span></a>
      <a class="link-card" href="https://maps.cocorahs.org/?maptype=snowfall&units=us&base=std&cp=BluYlwRed&datetype=daily&displayna=0&nwslabels=0&counties=0&cwa=0&rfc=0&state=0&lat=${r.base.lat}&lng=${r.base.lon}&zoom=10" target="_blank" rel="noopener"><b>CoCoRaHS snowfall</b><span>This morning's measurements from volunteer weather spotters, on a map.</span></a>
      <a class="link-card" href="https://www.weather.gov/gyx/winter" target="_blank" rel="noopener"><b>NWS Gray: winter</b><span>Storm total maps and snowfall forecasts for Maine and New Hampshire.</span></a>
    </div>
    ${disc && (disc.key || disc.synopsis) ? `<details class="disc"><summary>What the forecasters in Gray, Maine are saying</summary>
      <p>${esc(disc.key || disc.synopsis)}</p>
      <p class="src">NWS Gray, ME area forecast discussion · <a href="https://forecast.weather.gov/product.php?site=GYX&issuedby=GYX&product=AFD" target="_blank" rel="noopener">read it all</a></p></details>` : ''}`;
}

function renderCams() {
  const r = R(), c = D().report;
  const yt = c && c.cams && c.cams.youtube;
  const box = $('cam-live');
  if (!yt) { box.hidden = true; box.innerHTML = ''; box.removeAttribute('data-id'); }
  else if (box.getAttribute('data-id') !== yt) {
    box.setAttribute('data-id', yt);
    box.hidden = false;
    box.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(yt)}?mute=1&playsinline=1" title="${esc(r.name)} live webcam" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
  }
  const links = [[`${r.name}'s cams`, `Live views of the slopes and base, on ${r.name}'s site.`, r.links.cams]];
  if (r.links.summitCam) links.push([`${r.name} summit cam`, 'Live from the top, run by the Mount Washington Observatory, with a daily timelapse.', r.links.summitCam]);
  links.push(['Mount Washington Valley cams', 'The summit of Mt Washington and the valley, for the bigger picture.', 'https://mountwashington.org/webcams/']);
  links.push(['Road cams & conditions', 'New England 511: state traffic cameras, plowing and incidents in NH, ME and MA.', 'https://www.newengland511.org/']);
  $('cam-links').innerHTML = links.map((l) => `<a class="link-card" href="${esc(l[2])}" target="_blank" rel="noopener"><b>${esc(l[0])}</b><span>${esc(l[1])}</span></a>`).join('');
}

function renderAlerts() {
  const list = (D().alerts || []).filter((a) => !/^Test/i.test(a.event));
  $('alerts').hidden = !list.length;
  const row = (a) => `<div class="alert ${/warning/i.test(a.event) ? 'warn' : ''}"><b>${esc(a.event)}</b> <span>${esc(a.where)}${a.ends ? ` · until ${esc(new Date(a.ends).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', hour: 'numeric', minute: '2-digit' }))}` : ''}</span></div>`;
  if (list.length < 2) { $('alerts').innerHTML = list.map(row).join(''); return; }
  const warn = list.some((a) => /warning/i.test(a.event)), names = list.map((a) => a.event).filter((x, i, all) => all.indexOf(x) === i);
  const sorted = list.slice().sort((a, b) => /warning/i.test(b.event) - /warning/i.test(a.event));
  $('alerts').innerHTML = `<details class="alert-group"><summary class="alert ${warn ? 'warn' : ''}"><b>${list.length} weather alerts</b> <span>${esc(names.join(' · '))}</span><span class="alert-more">Show</span></summary>
    <div class="alert-list">${sorted.map(row).join('')}</div></details>`;
}

// ---------- here vs there: the mountain's weather beside home's, for a call on staying put ----------
function sideDay(at, key) {   // the day outdoors, 9am to 4pm
  const all = [], day = [];
  for (let h = 0; h < 24; h++) all.push(at(hourOf(key, h)));
  for (let h = 9; h < 16; h++) day.push(at(hourOf(key, h)));
  if (day.filter(Boolean).length < 4) return null;
  const s = { hi: max(all, (x) => x.temp), lo: min(all, (x) => x.temp), snowDay: sum(all, (x) => x.snow), snowSki: sum(day, (x) => x.snow), rainSki: sum(day, (x) => x.rain),
    rainDay: sum(all, (x) => x.rain), iceDay: sum(all, (x) => x.ice), wetDay: sum(day, (x) => x.rain + x.ice), sky: skyAvg(day) };
  s.cond = condition(s);
  return s;
}
function outdoorScore(s, mountain) {   // dry and sun count for more than warmth; snow counts only on the mountain
  let v = -(s.wetDay >= 0.1 ? 40 : s.wetDay >= 0.02 ? 15 : 0) + (s.sky == null ? 0 : s.sky < 30 ? 10 : s.sky < 70 ? 4 : 0) + Math.max(0, Math.min(8, (s.hi - 20) / 3));
  if (mountain) v += s.snowDay >= 1 ? 15 : s.snowDay >= 0.3 ? 6 : 0;
  return v;
}
function cmpNote(m, h) {
  const mw = m.rainDay + m.iceDay >= 0.05, hw = h.rainDay + h.iceDay >= 0.05, ms = m.snowDay >= 0.3;
  if (ms && hw) return 'Snow there, rain here';
  if (ms) return 'Snow there';
  if (mw && hw) return 'Both wet';
  if (mw) return 'Rain there, dry here';
  if (hw) return 'Dry there, rain here';
  const dt = r0(h.hi - m.hi);
  if (Math.abs(dt) >= 8) return dt > 0 ? `${dt}° colder there` : `${-dt}° warmer there`;
  if (m.sky != null && h.sky != null && Math.abs(m.sky - h.sky) >= 30) return m.sky < h.sky ? 'Sunnier there' : 'Sunnier here';
  return 'Much the same';
}
function renderHome() {
  const r = R(), d = D(), td = today(), p0 = state.trip.route.points[0], src = d.route && d.route[ptKey(p0)];
  const box = $('home-cmp'), town = state.home.name;
  if (!src || (!src.nws && !src.gfs)) { box.innerHTML = `<h2>Here vs there</h2><p class="muted" style="margin-top:8px">${esc(town)}'s forecast hasn't loaded.</p>`; return; }
  const mAt = mountainAt(d), hAt = merged(src.nws, src.gfs);
  const side = (s) => s ? `<div class="side">${icon(s.cond.icon, 'sm')}<span class="t"><b>${r0(s.hi)}°</b> ${r0(s.lo)}°</span>${wetHtml(s.snowDay, s.rainDay, s.iceDay, true)}</div>` : '<div class="side muted">–</div>';
  const rows = [];
  if (state.homePast) for (let n = PAST; n >= 1; n--) rows.push({ key: addDays(td, -n), past: true });
  for (let i = 0; i < DAYS; i++) rows.push({ key: addDays(td, i), past: false });
  const body = rows.map((x) => {
    const m = sideDay(mAt, x.key), h = sideDay(hAt, x.key), n = dayName(x.key, dayDiff(td, x.key));
    if (!m && !h) return '';
    const tag = x.past ? 'div' : 'button';
    return `<${tag} ${x.past ? '' : `type="button" data-pick="${x.key}"`} class="crow ${x.past ? 'past' : ''} ${x.key === state.pick ? 'on' : ''}">
      <span class="cday"><b>${esc(x.key === td ? 'Today' : n.short)}</b><small>${esc(n.date)}</small></span>${side(m)}${side(h)}<span class="cnote">${m && h ? esc(cmpNote(m, h)) : ''}</span></${tag}>`;
  }).join('');
  const pm = sideDay(mAt, state.pick), ph = sideDay(hAt, state.pick), pn = dayName(state.pick, 9);
  let lead = '';
  if (pm && ph) {
    const diff = outdoorScore(pm, true) - outdoorScore(ph, false);
    const v = diff >= 8 ? ['go', 'Better up there'] : diff <= -8 ? ['skip', 'Better at home'] : ['maybe', 'About the same'];
    const say = (s) => `${r0(s.lo)}° to ${r0(s.hi)}°, ${s.cond.word.toLowerCase()}${s.snowDay >= 0.3 ? `, ${inch(s.snowDay)} snow` : ''}${s.rainDay + s.iceDay >= 0.05 ? `, ${inch(s.rainDay + s.iceDay)} rain` : ''}`;
    lead = `<div class="lead"><p><b>${esc(pn.wk)}, ${esc(pn.date)}</b> <span class="pill ${v[0]}">${v[1]}</span></p><p>${esc(r.name)}: ${esc(say(pm))}</p><p>${esc(town)}: ${esc(say(ph))}</p></div>`;
  }
  box.innerHTML = `<div class="section-head"><h2>Here vs there</h2><p class="muted">${esc(r.name)} and ${esc(town)}, side by side · <button type="button" class="link" data-home-edit="1">Change home</button></p></div>
    ${lead}
    <div class="chdr" aria-hidden="true"><span></span><span>${esc(r.name)}</span><span>${esc(town)}</span><span></span></div>
    <div class="clist">${body}</div>
    <button type="button" class="link more" data-home-past="1">${state.homePast ? 'Hide the past week' : 'Show the past week'}</button>
    <p class="src">Outdoors from 9am to 4pm. "Better" counts dry and sun first, then warmth; snow counts only on the mountain. ${esc(town)}: ${src.nws ? 'National Weather Service' : 'NOAA GFS model'}${state.homePast ? '; past days from the GFS model' : ''}.</p>`;
}

function renderStatus() {
  const s = D().status || {};
  const bits = [`Updated ${new Date(D().loadedAt || Date.now()).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })}`];
  const down = Object.keys(s).filter((k) => s[k] && s[k].error && !s[k].staleSince);
  const stale = Object.keys(s).filter((k) => s[k] && s[k].staleSince);
  if (stale.length) bits.push(`saved copy for ${stale.join(', ')}`);
  if (down.length) bits.push(`couldn't load ${down.join(', ')}`);
  $('status').textContent = bits.join(' · ');
}

function fixTrip() {
  const td = today(), last = addDays(td, DAYS - 1), t = state.trip;
  if (!t.up || t.up < td || t.up > last) t.up = state.pick || td;
  if (!t.home || t.home < t.up) t.home = t.up;
  if (t.home > last) t.home = last;
}

function render() {
  const r = R(), d = D();
  state.trip.route = routeFor(r, state.home);
  document.title = `Ski ${r.name}? · ${r.town}`;
  if (!d.loadedAt) { renderAnswerLoading(); renderSheet(); return; }
  state.days = [];
  const td = today();
  for (let i = 0; i < DAYS; i++) state.days.push(summarizeDay(r, d, addDays(td, i), i, state.trip.route));
  if (!state.pick || !state.days.some((x) => x && x.key === state.pick)) {
    const first = bestOf(state.days) || state.days.find(Boolean);
    state.pick = first ? first.key : td;
  }
  fixTrip();
  if (!d.summitNws && !d.baseNws && !d.summitGfs) {
    $('answer').className = 'answer';
    $('answer').innerHTML = `<p class="q">Should we go skiing at</p>${pickerHtml(r)}<h1>No forecast right now.</h1><p class="answer-date">The weather services didn't answer. Try again in a few minutes.</p>`;
  } else renderAnswer();
  renderSheet();
  renderScene();
  renderStrip();
  renderDay();
  renderTrip();
  renderHome();
  renderMountain();
  renderSnow();
  renderCams();
  renderAlerts();
  renderStatus();
}

// ---------- the scene: the picked day, drawn ----------
function sceneFor(day) {
  const d = D(), rep = d.report, r = R();
  const p = { seed: 3 };
  const pre = day.iceDay > 0.01 ? 'freezing rain' : day.rainSki > 0.05 && day.snowSki > 0.3 ? 'mix' : day.rainSki > 0.05 ? 'rain' : day.snowSki >= 4 ? 'heavy snow' : day.snowSki >= 0.3 ? 'light snow' : 'none';
  p.precip = pre;
  const cloud = day.sky == null ? 50 : day.sky;
  const fresh = (day.fresh || 0) + (day.snowSki || 0);
  if (/fog/i.test(day.text || '')) p.sky = 'fog';
  else if (day.snowSki >= 4 || day.rainSki >= 0.3 || pre === 'freezing rain') p.sky = 'storm';
  else if (pre !== 'none' || cloud >= 75) p.sky = 'overcast';
  else if (cloud >= 45) p.sky = 'partly';
  else p.sky = fresh >= 3 || cloud < 15 ? 'bluebird' : 'clear';
  p.wind = day.gust >= 40 ? 'strong' : day.gust >= 22 ? 'breezy' : 'calm';
  p.temp = day.tempSki >= 45 ? 'warm' : day.tempSki >= 36 ? 'mild' : day.feelsMin <= -5 ? 'arctic' : 'cold';
  // depth: the mountain's reported base, else the weather model's snow on the ground
  let depth = null, depthWord;
  if (rep && rep.snow && rep.snow.base != null) { depth = rep.snow.base; depthWord = `${r0(depth)}″ base`; }
  else if (d.season && d.season.depth != null) { depth = d.season.depth; depthWord = `about ${r0(depth)}″ on the ground (model)`; }
  if (depth != null && day.i > 0) depth += day.fresh || 0;
  // cover: open trails out of all
  const ot = rep && /^(\d+)\/(\d+)/.exec(rep.openTrails || '');
  const making = !!(rep && rep.snowmaking && (rep.snowmaking.trails.length || rep.snowmaking.areas.length));
  let cover, trailWord = '';
  if (ot && +ot[2] > 0) {
    cover = ot[1] / ot[2];
    trailWord = `${ot[1]} of ${ot[2]} trails open`;
    if (+ot[1] === 0 && (depth == null || depth > 0)) { cover = 0.2; p.making = true; trailWord += (rep.snowmaking && rep.snowmaking.said.length) || making ? ', making snow' : ''; }
  } else cover = depth == null ? 0.8 : depth >= 12 ? 0.9 : depth > 0 ? 0.5 : 0;
  if (making || (cover < 0.5 && day.making >= 6)) p.making = true;
  if (depth == null) depth = cover > 0 ? 10 + cover * 20 : 0;
  p.depth = depth; p.cover = cover; p.fresh = fresh;
  const rc = day.recent || {};
  p.surface = fresh >= 3 ? 'powder' : day.surface ? 'ice' : day.tempSki >= 40 && (day.rainSki > 0 || rc.thaw >= 6) ? 'slush' : rc.rain >= 0.5 && cover < 0.6 ? 'bare' : 'groomed';
  p.drips = day.tempSki >= 42 || (rc.rain >= 0.5 && day.tempSki >= 34);
  p.seed = 3 + (day.i % 5);
  if (r.id === 'cranmore') { p.profile = 'cranmore'; const rp = D().report; if (rp) { p.trails = rp.trails; p.lifts = rp.lifts; } }
  const cap = [day.i === 0 ? 'Today' : `${day.name.wk} ${day.name.date}`, depthWord || 'base not reported', trailWord].filter(Boolean).join(' · ');
  return { p, cap };
}
// where the sun is over Cranmore: right now if the day shown is today and it is up, otherwise at solar noon
// (about 11:45am in North Conway in winter), when it is due south and as high as it gets that day
function sunAt(when, lat, lon) {
  const rad = Math.PI / 180, jd = when.getTime() / 864e5 + 2440587.5, n = jd - 2451545;
  const L = (280.46 + 0.9856474 * n) % 360, g = ((357.528 + 0.9856003 * n) % 360) * rad;
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, eps = (23.439 - 4e-7 * n) * rad;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)), dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const gmst = (280.46061837 + 360.98564736629 * n) % 360, ha = (gmst + lon) * rad - ra;
  const la = lat * rad, alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha));
  return { az: ((az / rad) + 360) % 360, alt: alt / rad };
}
function sunFor(key) {
  const lat = 44.0576, lon = -71.0928, now = new Date();
  const td = local(now).key;
  if (key === td) { const s = sunAt(now, lat, lon); if (s.alt > 2) return { az: Math.round(s.az / 3) * 3, alt: Math.round(s.alt) }; }
  const [y, m, d] = String(key).split('-').map(Number);
  let best = null;
  for (let h = 15; h <= 18.5; h += 0.25) { const s = sunAt(new Date(Date.UTC(y, m - 1, d, 0, h * 60)), lat, lon); if (!best || s.alt > best.alt) best = s; }
  return { az: Math.round(best.az / 3) * 3, alt: Math.round(best.alt) };
}
// which version of the mountain: the painted-map style (default), ?relief=terrain, or the data-drawn ?map=data
const RELIEF = /[?&]map=data/.test(location.search) ? 'data' : /[?&]relief=terrain/.test(location.search) ? 'terrain' : '';
// the footer's links to the other views: mark this one, and carry the chosen mountain to the map views
document.querySelectorAll('.views a').forEach((a) => {
  if (a.dataset.v === RELIEF) a.setAttribute('aria-current', 'page');
  if (a.dataset.v !== 'game') a.addEventListener('click', () => { const m = new URL(location.href).searchParams.get('m'); if (m) { const u = new URL(a.href); u.searchParams.set('m', m); a.href = u.href; } });
});
if (RELIEF === 'data' && !window.CRANMORE_DATA) {
  const sc = document.createElement('script');
  sc.src = 'cranmore-data.js?v=' + (document.querySelector('script[src*="app.js"]')?.src.split('v=')[1] || '1');
  sc.onload = () => { sceneSig = ''; renderScene(); };
  document.head.appendChild(sc);
}
const quietMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
let sceneSig = '';
// the 3D still's trails and lifts, traced from the same camera (3d/hero.json: each one's visible stretches, in the
// picture's pixels), drawn over it in today's colours: open green, closed a faint dashed red, not reported grey
let HERO = null;
fetch('3d/hero.json?v=20270107a').then((r) => r.json()).then((j) => { HERO = j; sceneSig = ''; renderScene(); }).catch(() => {});
function heroLines(p, narrow) {
  if (!HERO) return '';
  const st = (list, n) => { const x = (list || []).find((q) => q.name.toLowerCase() === n.toLowerCase()); return x ? (/open|scheduled/.test(x.status) ? 'open' : /closed/.test(x.status) ? 'closed' : x.status) : ''; };
  const d = (segs) => segs.map((q) => 'M' + q.map((v) => v.join(' ')).join('L')).join('');
  const one = (k, n, segs, s) => `<g class="hl3 ${k} ${s || 'unk'}" data-k="${k}" data-n="${esc(n)}" data-s="${s}"><path class="hit" d="${d(segs)}"/><path class="halo" d="${d(segs)}"/><path class="ln" d="${d(segs)}"/></g>`;
  // closed first, so the open ones sit on top
  const T = HERO.trails.map((t) => ({ t, s: st(p.trails, t.n) })).sort((a, b) => (a.s === 'open') - (b.s === 'open'));
  return `<svg class="scene3d-lines" viewBox="0 0 ${HERO.w} ${HERO.h}" preserveAspectRatio="${narrow ? 'xMidYMax' : 'xMidYMid'} slice" aria-hidden="true">${T.map(({ t, s }) => one('trail', t.n, t.s, s)).join('')}${HERO.lifts.map((l) => one('lift', l.n, l.s, st(p.lifts, l.n))).join('')}</svg>`;
}
function renderScene() {
  const el = $('scene'); if (!el || !window.skiScene) return;
  const day = state.days && state.days.find((x) => x && x.key === state.pick);
  if (!day) return;
  const { p, cap } = sceneFor(day);
  const narrow = innerWidth <= 700;
  if (p.profile === 'cranmore') p.sun = sunFor(day.key);
  const sig = JSON.stringify([state.resort, p, narrow, quietMotion()]);
  // Cranmore: the mountain as the 3D game draws it (a still, so the page stays light), the day's weather over it
  const real = p.profile === 'cranmore' && !RELIEF;
  if (sig !== sceneSig) { sceneSig = sig; el.innerHTML = real
    ? `<img class="scene3d" src="3d/hero.webp" srcset="3d/hero-sm.webp 900w, 3d/hero.webp 1600w" sizes="100vw" alt="">${heroLines(p, narrow)}${/snow|mix/.test(p.precip || '') ? `<div class="scene-fall${/heavy/.test(p.precip) ? ' heavy' : ''}"></div>` : ''}`
    : skiScene(p, { relief: RELIEF, moving: !quietMotion(), align: narrow ? 'xMidYMax' : 'xMidYMax', stakeScale: narrow ? 1 : 0.6 }); }
  $('play3d').hidden = !real;
  $('scene-cap').textContent = cap + (RELIEF === 'data' && p.profile === 'cranmore' ? ' · map © OpenStreetMap, USGS' : '') + (real && HERO && p.trails ? ' · green: open' : '');
  $('hero').className = 'hero s-' + p.sky + ' t-' + p.temp + (real ? ' real' : '');
}
function renderAnswerLoading() {
  $('answer').className = 'answer';
  $('answer').innerHTML = `<p class="q">Should we go skiing at</p>${pickerHtml(R())}<h1 class="sk sk-h" aria-label="Checking the forecast…"></h1><p class="sk sk-l"></p><p class="sk sk-l short"></p>`;
  if (!$('days').children.length) $('days').innerHTML = Array.from({ length: 14 }, () => '<div class="cal-c sk-c"></div>').join('');
  if (!$('day').children.length) $('day').innerHTML = '<p class="sk sk-l short"></p><div class="sk sk-block"></div>';
}

// ---------- loading ----------

// every mountain, cheaply: its summit forecast and report, for the switcher's list
function loadList() {
  const pts = RESORTS.map((r) => r.summit);
  return Promise.all([
    gfsPoints('summits', pts, 3),
    Promise.all(RESORTS.map((r) => nwsPoint(r.summit, false))),
    Promise.all(RESORTS.map((r) => (state.data[r.id] && state.data[r.id].report ? Promise.resolve({ value: state.data[r.id].report }) : loadReport(r)))),
  ]).then((res) => {
    const gl = res[0].value || [];
    RESORTS.forEach((r, i) => {
      const nws = res[1][i].value, rep = res[2][i].value;
      const d = { summitNws: nws && nws.hours, summitGfs: gl[i] || null, report: rep };
      const at = mountainAt(d);
      const days = [];
      for (let k = 0; k < DAYS; k++) days.push(summarizeDay(r, d, addDays(today(), k), k, null));
      const live = days.filter(Boolean);
      state.list[r.id] = { at, best: bestOf(live), closedAll: live.length && live.every((x) => x.closed || x.late), preseason: preseason(rep), reopen: rep && rep.reopen ? rep.reopen.key : null };
    });
    if (state.sheet) renderSheet();
  });
}

// one mountain, in full: base and summit, the drive, its report, alerts and the rest
function loadResort(r) {
  const route = routeFor(r, state.home), rpts = route.points.filter((p) => !(Math.abs(p.lat - r.base.lat) < 1e-3 && Math.abs(p.lon - r.base.lon) < 1e-3));
  const routeKey = r.id + ':' + ptKey(state.home);
  return Promise.all([
    nwsPoint(r.base, true),
    nwsPoint(r.summit, false),
    gfsPoints('resort:' + routeKey, [r.summit, r.base].concat(rpts), 7),   // one request: summit, base and the drive
    Promise.all(rpts.map((p) => nwsPoint(p, false))),
    loadAlerts(r, [{ name: r.name, lat: r.base.lat, lon: r.base.lon }].concat(rpts.filter((p) => !p.approx && p.min > 0))),
    loadObs(r.obs.id),
    loadDiscussion(),
    loadSeason(r),
    loadReport(r),
    loadHistory(r),
  ]).then((res) => {
    res.splice(3, 0, null);   // (the drive's GFS came in the same request as the mountain's)
    const g = res[2].value || [], gr = g.slice(2);
    const route = {};
    rpts.forEach((p, i) => { route[ptKey(p)] = { nws: res[4][i].value && res[4][i].value.hours, gfs: gr[i] || null }; });
    route[ptKey(r.base)] = { nws: res[0].value && res[0].value.hours, gfs: g[1] || null };
    const routeErr = res[4].filter((x) => x.error);
    state.data[r.id] = {
      baseNws: res[0].value && res[0].value.hours, periods: res[0].value && res[0].value.periods, summitNws: res[1].value && res[1].value.hours,
      summitGfs: g[0] || null, baseGfs: g[1] || null, route, alerts: res[5].value || [], obs: res[6].value, season: res[8].value,
      report: res[9].value, history: res[10], loadedAt: Date.now(), routeFor: routeKey,
      status: { 'NWS base': res[0], 'NWS summit': res[1], 'GFS model': res[2], alerts: res[5], observation: res[6], discussion: res[7], season: res[8],
        [`${r.name}'s report`]: r.report ? res[9] : null, 'road forecast': routeErr.length ? { error: true, staleSince: routeErr.every((x) => x.staleSince) ? routeErr[0].staleSince : 0 } : null },
    };
    state.disc = res[7].value;
  });
}

function show(id, opts) {
  const r = RESORTS.find((x) => x.id === id) || RESORTS[0];
  state.resort = r.id;
  if (!(opts && opts.keepUrl)) {
    const url = new URL(location.href);
    if (r.id === RESORTS[0].id) url.searchParams.delete('m'); else url.searchParams.set('m', r.id);
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
  state.pick = null;
  render();
  const d = state.data[r.id];
  if (!d || !d.loadedAt || d.stale || d.routeFor !== r.id + ':' + ptKey(state.home) || Date.now() - d.loadedAt > 30 * 6e4) {
    loadResort(r).then(() => { if (state.resort === r.id) render(); });
  }
}

// ---------- state and events ----------

const state = { resort: RESORTS[0].id, data: {}, list: {}, sheet: false, pick: null, passes: [], home: HOME_DEFAULT, homeCustom: false,
  trip: { up: null, home: null, leave: 330, back: 960, route: null } };
try {
  const p = JSON.parse(localStorage.getItem('ski:prefs')) || {};
  if (p.leave) state.trip.leave = p.leave;
  if (p.back) state.trip.back = p.back;
  if (Array.isArray(p.passes)) state.passes = p.passes.filter((x) => PASSES.indexOf(x) >= 0);
  if (p.home && typeof p.home.lat === 'number') { state.home = p.home; state.homeCustom = true; }
} catch (e) { /* first visit */ }
const savePrefs = () => { try { localStorage.setItem('ski:prefs', JSON.stringify({ leave: state.trip.leave, back: state.trip.back, passes: state.passes, home: state.homeCustom ? state.home : null })); } catch (e) { /* off */ } };

function setSheet(open) {
  state.sheet = open;
  const b = $('pick');
  if (b) b.setAttribute('aria-expanded', open);
  renderSheet();
  if (open && !state.listLoaded) { state.listLoaded = true; loadList(); }
}

// The "why" popover: hover with a mouse, tap on a phone
let whyPinned = false;
function showWhy(el, pin) {
  const d = state.days.find((x) => x && x.key === (el.getAttribute('data-why') || el.getAttribute('data-why-hover')));
  if (!d) return;
  let pop = $('why-pop');
  if (!pop) { pop = document.createElement('div'); pop.id = 'why-pop'; pop.className = 'why-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'What went into this'); document.body.appendChild(pop); }
  pop.innerHTML = whyHtml(d) + (pin ? '<button type="button" class="why-close" data-why-close aria-label="Close">×</button>' : '');
  pop.dataset.key = d.key; pop.hidden = false; whyPinned = !!pin;
  const a = el.getBoundingClientRect(), w = Math.min(340, window.innerWidth - 16);
  pop.style.width = w + 'px';
  const left = Math.max(8, Math.min(a.left + a.width / 2 - w / 2, window.innerWidth - w - 8));
  const h = pop.offsetHeight, below = a.bottom + 8, above = a.top - h - 8;
  const top = el.hasAttribute('data-why-hover') || below + h <= window.innerHeight - 8 || above < 8 ? below : above;   // a day tile: always beneath it
  pop.style.left = left + window.scrollX + 'px'; pop.style.top = Math.max(8, top) + window.scrollY + 'px';
}
function hideWhy() { const pop = $('why-pop'); if (pop) pop.hidden = true; whyPinned = false; }
document.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse' || whyPinned) return;
  const el = e.target.closest('[data-why-hover]') || e.target.closest('[data-why]');
  if (el) showWhy(el, false);
});
document.addEventListener('pointerout', (e) => {
  if (e.pointerType !== 'mouse' || whyPinned) return;
  const el = e.target.closest('[data-why-hover]') || e.target.closest('[data-why]');
  if (el && !el.contains(e.relatedTarget)) hideWhy();
});
window.addEventListener('resize', hideWhy);

document.addEventListener('click', (e) => {
  const t = e.target;
  const whyEl = t.closest('[data-why]'), pop = $('why-pop');
  if (t.closest('[data-why-close]')) { hideWhy(); return; }
  if (whyEl) {
    const same = pop && !pop.hidden && whyPinned && pop.dataset.key === whyEl.getAttribute('data-why');
    if (same) hideWhy(); else requestAnimationFrame(() => { const now = document.querySelector(`[data-why="${whyEl.getAttribute('data-why')}"]${whyEl.classList.contains('why-link') ? '.why-link' : whyEl.classList.contains('lg') ? '.lg' : ':not(.lg):not(.why-link)'}`); showWhy(now || whyEl, true); });
    if (!whyEl.closest('[data-pick]')) return;   // a pill on a day card also picks that day
  } else if (pop && !pop.hidden && !t.closest('#why-pop')) hideWhy();
  if (t.closest('#pick')) { setSheet(!state.sheet); return; }
  const row = t.closest('[data-resort]');
  if (row) { setSheet(false); show(row.getAttribute('data-resort')); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  const pass = t.closest('[data-pass]');
  if (pass) {
    const p = pass.getAttribute('data-pass'), i = state.passes.indexOf(p);
    if (i >= 0) state.passes.splice(i, 1); else state.passes.push(p);
    savePrefs(); renderSheet(); if (D().loadedAt) renderAnswer(); else renderAnswerLoading(); return;
  }
  if (state.sheet && !t.closest('#sheet')) setSheet(false);
  if (t.closest('[data-share]')) { share(); return; }
  const more = t.closest('[data-more]');
  if (more) { const el = $(more.getAttribute('data-more')), open = el.classList.toggle('full'); more.setAttribute('aria-expanded', open); more.textContent = open ? 'Show less' : 'Read the whole report'; return; }
  if (t.closest('[data-home-past]')) { state.homePast = !state.homePast; renderHome(); return; }
  if (t.closest('[data-mini-pick]')) { window.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => setSheet(true), 350); return; }
  if (t.closest('[data-home-edit]')) { state.editingHome = true; state.homeMsg = ''; renderTrip(); const i = $('home-input'); if (i) i.focus(); return; }
  if (t.closest('[data-home-cancel]')) { state.editingHome = false; renderTrip(); return; }
  if (t.closest('[data-home-reset]')) { setHome(HOME_DEFAULT, false); return; }
  const b = t.closest('[data-pick]');
  if (!b || !D().loadedAt) return;
  const key = b.getAttribute('data-pick');
  if (state.trip.up === state.trip.home) { state.trip.up = key; state.trip.home = key; }   // a day trip follows the day you pick
  state.pick = key;
  renderScene(); renderStrip(); renderDay(); renderTrip(); renderHome();
  if (b.getAttribute('data-trip')) $('trip').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideWhy(); if (e.key === 'Escape' && state.sheet) { setSheet(false); const b = $('pick'); if (b) b.focus(); } });
document.addEventListener('change', (e) => {
  const id = e.target.id, t = state.trip;
  if (id === 'trip-up') { t.up = e.target.value; if (t.home < t.up) t.home = t.up; state.pick = t.up; }
  else if (id === 'trip-home') t.home = e.target.value;
  else if (id === 'trip-leave') t.leave = +e.target.value;
  else if (id === 'trip-back') t.back = +e.target.value;
  else return;
  savePrefs(); fixTrip();
  renderScene(); renderStrip(); renderDay(); renderTrip(); renderHome();
});
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'home-form') return;
  e.preventDefault();
  const q = $('home-input').value.trim();
  if (!q) return;
  $('home-msg').textContent = 'Finding it…';
  getJSON(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' } })
    .then((res) => {
      if (!res.length) { state.homeMsg = `Couldn't find "${q}". Try "Town, ST".`; $('home-msg').textContent = state.homeMsg; return; }
      const parts = res[0].display_name.split(',').map((s) => s.trim());
      setHome({ name: parts[0], lat: +res[0].lat, lon: +res[0].lon }, true);
    })
    .catch(() => { state.homeMsg = 'The town search didn\'t answer; try again.'; $('home-msg').textContent = state.homeMsg; });
});
function setHome(home, custom) {
  state.home = home; state.homeCustom = custom; state.editingHome = false; state.homeMsg = '';
  savePrefs();
  show(state.resort, { keepUrl: true });
}
function share() {
  const r = R(), url = location.origin + location.pathname + (r.id === RESORTS[0].id ? '' : `?m=${r.id}`);
  const text = $('answer').querySelector('h1') ? `Ski ${r.name}? ${$('answer').querySelector('h1').textContent}` : `Ski ${r.name}?`;
  if (navigator.share) navigator.share({ title: `Ski ${r.name}?`, text, url }).catch(() => {});
  else if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => { const b = document.querySelector('[data-share]'); if (b) { b.textContent = 'Link copied'; setTimeout(() => { b.textContent = 'Share'; }, 2000); } });
}

if ('IntersectionObserver' in window) new IntersectionObserver((es) => { $('mini').classList.toggle('show', !es[0].isIntersecting && !!D().loadedAt); }, { rootMargin: '-40px 0px 0px 0px' }).observe(document.querySelector('.answer-wrap'));
let sceneT;
addEventListener('resize', () => { clearTimeout(sceneT); sceneT = setTimeout(renderScene, 200); });
if (window.matchMedia) { const mq = matchMedia('(prefers-reduced-motion: reduce)'); if (mq.addEventListener) mq.addEventListener('change', renderScene); }
const start = new URL(location.href).searchParams.get('m');
show(RESORTS.some((r) => r.id === start) ? start : RESORTS[0].id, { keepUrl: true });
setInterval(() => { const d = state.data[state.resort]; if (d) d.stale = true; state.listLoaded = false; show(state.resort, { keepUrl: true }); }, 30 * 60 * 1000);

// the answer card folds away so the whole mountain shows
(function () {
  const btn = document.getElementById('card-toggle'), hero = document.getElementById('hero');
  if (!btn || !hero) return;
  btn.addEventListener('click', () => {
    const min = !hero.classList.contains('card-min');
    hero.classList.toggle('card-min', min);
    btn.setAttribute('aria-expanded', String(!min));
    const h = document.querySelector('#answer h1'), head = h ? h.textContent.trim() : '';
    btn.querySelector('.ct-label').textContent = min ? (head ? head + ' · Show' : 'Show the answer') : 'Hide the answer';
    btn.querySelector('.ct-min').textContent = min ? '+' : '–';
    btn.title = min ? 'Show the answer' : 'Hide this to see the whole mountain';
  });
})();

// hover (or tap) a lift or trail in the Cranmore scene: open or closed, and when that was checked
(function () {
  const scene = document.getElementById('scene'), hero = document.getElementById('hero');
  if (!scene || !hero) return;
  const box = document.createElement('div');
  box.className = 'scene-tip'; box.hidden = true; box.setAttribute('role', 'tooltip');
  hero.appendChild(box);
  const when = () => {
    const rp = D().report;
    if (!rp) return 'Not in a report: drawn from the snow cover estimate.';
    const at = rp.fetchedAt ? new Date(rp.fetchedAt) : null;
    const chk = at ? at.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }).replace(' AM', 'am').replace(' PM', 'pm') : '';
    return `From ${R().name}'s report, updated ${rp.updated || 'recently'}${chk ? `; checked ${chk}` : ''}.`;
  };
  const show = (el, x, y) => {
    const k = el.getAttribute('data-k'), n = el.getAttribute('data-n'), st = el.getAttribute('data-s');
    const rp = D().report, t = k === 'trail' && rp && (rp.trails || []).find((x) => x.name.toLowerCase() === n.toLowerCase());
    const kind = k === 'lift' ? 'Lift' : t && t.group ? `${t.group} trail` : 'Trail';
    const word = st === 'open' ? 'Open' : st === 'closed' ? 'Closed' : st ? st[0].toUpperCase() + st.slice(1) : 'Not listed';
    box.innerHTML = `<b>${esc(n)}</b> <span class="st-kind">${esc(kind)}</span><span class="st ${st === 'open' ? 'go' : st === 'closed' ? 'skip' : ''}">${esc(word)}</span><small>${esc(st ? when() : 'Not in the report, so shown from the snow cover estimate.')}</small>`;
    box.hidden = false;
    const hr = hero.getBoundingClientRect(), bw = box.offsetWidth, bh = box.offsetHeight;
    box.style.left = Math.max(8, Math.min(hr.width - bw - 8, x - hr.left + 14)) + 'px';
    box.style.top = Math.max(8, y - hr.top - bh - 12) + 'px';
  };
  let lit = '';
  const light = (el) => {   // pale gold on the lift, or on every open way down through the trail
    const key = el ? el.getAttribute('data-path') || '' : '';
    if (key === lit) return;
    lit = key;
    scene.querySelectorAll('.hl.on').forEach((x) => x.classList.remove('on'));
    if (!key) return;
    const names = new Set(key.split('|'));
    scene.querySelectorAll('.hl').forEach((x) => { if (names.has(x.getAttribute('data-hl'))) x.classList.add('on'); });
  };
  const pick = (e) => { const el = e.target.closest && e.target.closest('[data-k]'); if (el && scene.contains(el)) { show(el, e.clientX, e.clientY); light(el); } else { box.hidden = true; light(null); } };
  scene.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') pick(e); });
  scene.addEventListener('click', pick);
  scene.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { box.hidden = true; light(null); } });
})();
