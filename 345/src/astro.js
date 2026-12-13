// Sun and moon positions, and the moon's phase, for a place, date and time (low-precision ephemeris after V. Agafonkin's SunCalc), and US Eastern
// time helpers. From the 21 Pine Street model, made to take the place as arguments.
'use strict';

const Astro = (() => {
  const rad = Math.PI / 180, dayMs = 864e5, J1970 = 2440588, J2000 = 2451545, obl = rad * 23.4397;
  const toDays = t => t / dayMs - 0.5 + J1970 - J2000;
  const raOf = (l, b) => Math.atan2(Math.sin(l) * Math.cos(obl) - Math.tan(b) * Math.sin(obl), Math.cos(l));
  const decOf = (l, b) => Math.asin(Math.sin(b) * Math.cos(obl) + Math.cos(b) * Math.sin(obl) * Math.sin(l));
  function sunC(d) {
    const M = rad * (357.5291 + 0.98560028 * d), C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    const L = M + C + rad * 102.9372 + Math.PI;
    return { dec: decOf(L, 0), ra: raOf(L, 0) };
  }
  // altitude (degrees above the horizon) and azimuth (degrees clockwise from true north) of the sun
  function sun(lat, lon, utcMs) {
    const d = toDays(utcMs), c = sunC(d), lw = rad * -lon, phi = rad * lat;
    const H = rad * (280.16 + 360.9856235 * d) - lw - c.ra;
    const alt = Math.asin(Math.sin(phi) * Math.sin(c.dec) + Math.cos(phi) * Math.cos(c.dec) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(c.dec) * Math.cos(phi));
    return { alt: alt / rad, az: ((az / rad + 180) % 360 + 360) % 360 };
  }
  // the moon, after the same source: ecliptic place, then altitude and azimuth like the sun's
  function moonC(d) {
    const L = rad * (218.316 + 13.176396 * d), M = rad * (134.963 + 13.064993 * d), F = rad * (93.272 + 13.229350 * d);
    const l = L + rad * 6.289 * Math.sin(M), b = rad * 5.128 * Math.sin(F);
    return { ra: raOf(l, b), dec: decOf(l, b), dist: 385001 - 20905 * Math.cos(M) };
  }
  // altitude and azimuth of the moon, how much of it is lit (0-1) and where it is in its month
  // (phase 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter)
  function moon(lat, lon, utcMs) {
    const d = toDays(utcMs), m = moonC(d), s = sunC(d), lw = rad * -lon, phi = rad * lat;
    const H = rad * (280.16 + 360.9856235 * d) - lw - m.ra;
    const alt = Math.asin(Math.sin(phi) * Math.sin(m.dec) + Math.cos(phi) * Math.cos(m.dec) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(m.dec) * Math.cos(phi));
    const sDist = 149598000;
    const el = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
    const inc = Math.atan2(sDist * Math.sin(el), m.dist - sDist * Math.cos(el));
    const ang = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - m.ra), Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
    return { alt: alt / rad, az: ((az / rad + 180) % 360 + 360) % 360, lit: (1 + Math.cos(inc)) / 2, phase: 0.5 + 0.5 * inc * (ang < 0 ? -1 : 1) / Math.PI };
  }
  function phaseName(p) {
    const names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
    return names[Math.floor(((p % 1) * 8 + 0.5)) % 8];
  }
  const nthSun = (y, m, n) => 1 + ((7 - new Date(Date.UTC(y, m, 1)).getUTCDay()) % 7) + 7 * (n - 1);
  // UTC ms for a US Eastern local date (month 0-11) and minutes after midnight, with daylight saving time
  function utcOf(y, mo, da, mins) {
    const dstS = Date.UTC(y, 2, nthSun(y, 2, 2), 7), dstE = Date.UTC(y, 10, nthSun(y, 10, 1), 6);
    const guess = Date.UTC(y, mo, da) + mins * 6e4 + 5 * 36e5;
    return guess >= dstS && guess < dstE ? guess - 36e5 : guess;
  }
  // sunrise and sunset (minutes after midnight, Eastern) for a date, or null in polar cases
  function riseSet(lat, lon, y, mo, da) {
    let rise = null, set = null, prev = null;
    for (let t = 0; t <= 1440; t += 2) {
      const a = sun(lat, lon, utcOf(y, mo, da, t)).alt;
      if (prev !== null) { if (prev < -0.83 && a >= -0.83) rise = t; if (prev >= -0.83 && a < -0.83) set = t; }
      prev = a;
    }
    return { rise, set };
  }
  function easternToday() {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).map(x => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, mins: (+p.hour) * 60 + (+p.minute) };
  }
  const clock = m => { const h = Math.floor(m / 60) % 24, mi = Math.floor(m % 60); return (((h + 11) % 12) + 1) + ':' + String(mi).padStart(2, '0') + (h < 12 ? ' am' : ' pm'); };
  return { sun, moon, phaseName, utcOf, riseSet, easternToday, clock };
})();
