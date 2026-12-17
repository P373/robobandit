// Reads each mountain's own snow report (a browser can't fetch them from another site) and writes what the /ski
// page needs into ski/reports/:
//   <id>.json          – the latest report: open lifts and trails, every trail's status, the report text, snowmaking,
//                        the reopening date if closed, snow totals and base depth where the resort gives them, lift
//                        hours, events and cams
//   <id>-history.json  – one snapshot a day, kept forever: which trails were open on which date
// Cranmore publishes plain HTML (cranmore.com); Sunday River and Pleasant Mountain (Boyne) publish a JSON feed.
// Attitash and Wildcat (Vail) refuse automated readers, so the page links to their reports instead.
// Run by .github/workflows/ski-report.yml every couple of hours; also by hand:   node tools/ski-report.js [ids…]
// node tools/ski-report.js --from DIR   reads Cranmore's pages (snow-report.html, events.html, hours.html, cams.html) from DIR
const fs = require('fs');
const path = require('path');

const OUT = path.resolve(__dirname, '..', 'ski', 'reports');
const SITE = 'https://cranmore.com';
const EVENT_PAGES = 4;
const from = process.argv.includes('--from') ? process.argv[process.argv.indexOf('--from') + 1] : null;
const BOYNE = {
  sundayriver: { name: 'Sunday River', host: 'https://www.sundayriver.com', page: 'https://www.sundayriver.com/mountain-report' },
  pleasantmountain: { name: 'Pleasant Mountain', host: 'https://www.pleasantmountain.com', page: 'https://www.pleasantmountain.com/mountain-report' },
};

const decode = (s) => s.replace(/&#0*39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&ndash;/g, '–').replace(/&mdash;/g, '—')
  .replace(/&rsquo;/g, '’').replace(/&lsquo;/g, '‘').replace(/&ldquo;/g, '“').replace(/&rdquo;/g, '”').replace(/&reg;/g, '®').replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
const text = (html) => decode(html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

async function get(name, url) {
  if (from) return fs.readFileSync(path.join(from, name), 'utf8');
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ski-report for a personal page)' } });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.text();
}

// ---------- the snow report ----------

function parseReport(html) {
  const main = html.slice(html.indexOf('<h1>Snow Report</h1>'));
  if (main.length === html.length + 1) throw new Error('no snow report on the page');
  const updated = (main.match(/Last Updated:\s*([A-Z][a-z]{2} \d{1,2}, \d{4})/) || [])[1] || null;
  const repHtml = (main.match(/Report:\s*([\s\S]*?)<div class="conditions">/) || [])[1] || '';
  const paragraphs = (repHtml.match(/<p[^>]*>[\s\S]*?<\/p>/g) || []).map(text).filter(Boolean);
  const value = (label) => { const m = main.match(new RegExp(`<h3>${label}</h3>\\s*<span class="value">([^<]*)</span>`)); return m ? m[1].trim() : null; };

  // the tables: Lifts, (Tubing and Rides), Trails, each row a name, a status and a few more columns
  const tables = {};
  let table = null, group = null;
  const re = /<h2>([^<]+)<\/h2>|<div[^>]*class="row">\s*<h3>([^<]+)<\/h3>|<div id="(\d+)" class="row">([\s\S]*?)(?=<div id="\d+" class="row">|<div[^>]*class="row">\s*<h3>|<h2>|<\/main>|<\/section>)/g;
  let m;
  while ((m = re.exec(main))) {
    if (m[1]) { table = m[1].trim(); group = null; tables[table] = []; continue; }
    if (m[2]) { group = decode(m[2].trim()); continue; }
    if (!table) continue;
    const cells = m[4].split(/<div class="col">/).slice(1);
    const status = (m[4].match(/class="status ([^"]+)"/) || [])[1] || text(cells[1] || '');
    const row = { name: text(cells[0] || ''), status: status.toLowerCase() };
    if (group) row.group = group;
    if (table === 'Trails') {
      row.night = !!text(cells[2] || '');
      row.difficulty = (m[4].match(/class="difficulty" alt="([^"]+)"/) || [])[1] || null;
      row.conditions = text(cells[4] || '') || null;
    } else if (cells[2]) row.hours = text(cells[2]) || null;
    if (row.name) tables[table].push(row);
  }
  const trails = tables.Trails || [];
  const lifts = tables.Lifts || [];
  const rides = tables['Tubing and Rides'] || lifts.filter((l) => l.group === 'Tubing and Rides');
  const report = paragraphs.join('\n\n');

  // where they're making snow: trails marked so, and trails named in the report's snowmaking sentences
  const snowSentences = report.split(/(?<=[.!?])\s+/).filter((s) => /snowmak|making snow|make snow|building snow|resurfac|guns|snow ?guns/i.test(s));
  const snowmaking = trails.filter((t) => /snowmak/i.test(t.status + ' ' + (t.conditions || ''))).map((t) => t.name);
  for (const t of trails) if (snowSentences.some((s) => s.toLowerCase().includes(t.name.toLowerCase())) && !snowmaking.includes(t.name)) snowmaking.push(t.name);
  // learning areas etc. that aren't trail names
  const areas = [];
  for (const s of snowSentences) { const a = s.match(/(learning area|terrain park|tubing park|beginner area)/i); if (a && !areas.includes(a[1].toLowerCase())) areas.push(a[1].toLowerCase()); }

  return {
    updated, updatedKey: updated ? toKey(updated) : null, report, paragraphs,
    openLifts: value('Open Lifts'), openTrails: value('Open Trails'), nightTrails: value('Night Trails'),
    reopen: findReopen(report, updated),
    lifts: lifts.filter((l) => !l.group), rides, trails,
    snowmaking: { trails: snowmaking, areas, said: snowSentences },
  };
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
function toKey(s) {
  const m = s.match(/([A-Za-z]+)\.? (\d{1,2}),? (\d{4})/);
  if (!m) return null;
  const mo = MONTHS.findIndex((x) => x.startsWith(m[1].toLowerCase().slice(0, 3))) + 1;
  return `${m[3]}-${String(mo).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}
// "push back our reopening for skiing and riding to Wednesday, December 23" → 2026-12-23
function findReopen(report, updated) {
  const year = updated ? +updated.slice(-4) : new Date().getFullYear();
  for (const s of report.split(/(?<=[.!?])\s+/)) {
    if (!/(re)?open(ing)?\b/i.test(s) || !/ski|ride|riding|lift|season|daily operations/i.test(s)) continue;
    const m = s.match(/(January|February|March|April|November|December)\.? (\d{1,2})/i);
    if (!m) continue;
    const mo = MONTHS.indexOf(m[1].toLowerCase()) + 1;
    const y = updated && mo < 6 && /dec/i.test(updated) ? year + 1 : year;
    return { key: `${y}-${String(mo).padStart(2, '0')}-${m[2].padStart(2, '0')}`, said: s.trim() };
  }
  return null;
}

// ---------- events ----------

function parseEvents(html) {
  const out = [];
  const re = /<a\s+href="([^"]+)"\s+class="event-card">([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html))) {
    const dt = (m[2].match(/datetime="([^"]+)"/) || [])[1];
    const title = text((m[2].match(/<h4[^>]*>([\s\S]*?)<\/h4>/) || [])[1] || '');
    if (!dt || !title) continue;
    // the site writes local wall-clock times with a +00:00 label; midnight means all day
    const time = dt.slice(11, 16);
    out.push({ date: dt.slice(0, 10), time: time === '00:00' ? null : time, title, url: m[1] });
  }
  return out;
}

function parseCams(html) {
  const frames = [...html.matchAll(/<iframe[^>]+src="([^"]+)"/g)].map((m) => m[1]);
  const yt = frames.map((u) => (u.match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]{6,})/) || [])[1]).find(Boolean) || null;
  return { youtube: yt, players: frames.filter((u) => !/youtube|googletagmanager|doubleclick|facebook/.test(u)) };
}

// ---------- lift hours: first and last chair by date ----------

const MON3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DOWS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const hm = (s) => { const m = s.match(/(\d{1,2})(?::(\d\d))?\s*(am|pm)?/i); let h = +m[1] % 12; if (/pm/i.test(m[3] || '')) h += 12; return `${String(h).padStart(2, '0')}:${m[2] || '00'}`; };
function parseHours(html, seasonYear) {
  const out = { dated: [], weekly: [] };
  const sections = html.split(/<h2>/).slice(1);
  for (const sec of sections) {
    const title = text(sec.slice(0, sec.indexOf('</h2>')));
    if (!/winter|christmas|holiday|vacation|presidents|february|spring|march/i.test(title)) continue;
    const col = sec.split(/<div class="col">/).find((c) => /<h3>\s*Lifts\s*<\/h3>/i.test(c));
    if (!col) continue;
    const lines = decode(col.replace(/<h3>[\s\S]*?<\/h3>/, '').replace(/<br\s*\/?>|<\/p>/g, '\n').replace(/<[^>]+>/g, '')).split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    let label = null;
    for (const line of lines) {
      const t = line.match(/^(\d{1,2}(?::\d\d)?\s*(?:am|pm)?)\s*[-–]\s*(\d{1,2}(?::\d\d)?\s*(?:am|pm))$/i);
      if (!t) { label = line; continue; }
      if (!label) continue;
      const open = hm(/am|pm/i.test(t[1]) ? t[1] : t[1] + (/am/i.test(t[2]) || +t[1].split(':')[0] < 12 && +t[1].split(':')[0] > 6 ? 'am' : 'pm')), close = hm(t[2]);
      const dates = datesIn(label, seasonYear);
      if (dates.length) {
        const range = dates.length === 2 && /[-–]| through | to /i.test(label);
        if (range) out.dated.push({ from: dates[0], to: dates[1], open, close, label });
        else for (const d of dates) out.dated.push({ from: d, to: d, open, close, label });
      } else {
        const dow = DOWS.map((d, i) => (label.toLowerCase().includes(d) ? i : -1)).filter((i) => i >= 0);
        if (dow.length) out.weekly.push({ dow, open, close, label, season: title });
      }
      label = null;
    }
  }
  return out;
}
// the dates a label names: "Saturday, Dec. 26 – Saturday, Jan. 2, 2027", "Christmas Eve & Christmas Day"
function datesIn(label, seasonYear) {
  const found = [];
  const re = /\b(Jan|Feb|Mar|Apr|Nov|Dec)[a-z]*\.? (\d{1,2})(?:, (\d{4}))?|Christmas Eve|Christmas Day|New Year'?s (?:Eve|Day)/gi;
  let m;
  while ((m = re.exec(label))) {
    let mo, d, y = m[3] ? +m[3] : null;
    if (m[1]) { mo = MON3.indexOf(m[1].toLowerCase().slice(0, 3)) + 1; d = +m[2]; }
    else if (/christmas eve/i.test(m[0])) { mo = 12; d = 24; } else if (/christmas day/i.test(m[0])) { mo = 12; d = 25; }
    else if (/new year'?s eve/i.test(m[0])) { mo = 12; d = 31; } else { mo = 1; d = 1; }
    if (!y) y = mo >= 8 ? seasonYear : seasonYear + 1;
    found.push(`${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return found;
}

// ---------- Boyne's feed (Sunday River, Pleasant Mountain) ----------

const DIFF = { beginner: 'green', intermediate: 'blue', advanced: 'black', expert: 'doubleblack', 'terrain-park': 'park' };
const statusOf = (s) => String(s || 'closed').toLowerCase().replace(/\s+/g, '-');
const inches = (o) => (o && o.inches != null && o.inches !== '' ? +o.inches : null);
const localKey = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

async function boyne(id) {
  const cfg = BOYNE[id];
  const res = await fetch(`${cfg.host}/api/reportpal?resortName=${id}&useReportPal=true`, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ski-report for a personal page)', Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${id}: ${res.status}`);
  const d = await res.json();
  const cc = d.currentConditions || {}, rw = cc.resortwide || {};
  const loc = ((cc.resortLocations || {}).location || [])[0] || {};
  const lifts = [], trails = [];
  for (const a of ((d.facilities || {}).areas || {}).area || []) {
    const group = a.name ? a.name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : null;
    for (const l of (a.lifts || {}).lift || []) lifts.push({ name: l.name, status: statusOf(l.status), hours: l.openTime && l.closeTime ? `${l.openTime}–${l.closeTime}` : (l.comment || '').trim() || null, group });
    for (const t of (a.trails || {}).trail || []) trails.push({ name: t.name, status: statusOf(t.status), group, difficulty: DIFF[t.difficultyIcon] || null,
      night: /open/i.test(t.nightStatus || ''), conditions: [t.groomed && 'Groomed', (t.comment || '').trim()].filter(Boolean).join(' · ') || null, snowmaking: !!t.snowMaking });
    for (const p of ((a.freestyleTerrain || {}).parks || {}).park || []) trails.push({ name: p.name, status: statusOf(p.status), group: 'Terrain Parks', difficulty: 'park', night: false, conditions: null, snowmaking: false });
  }
  // the written report: the comments that hold text (some are only a photo)
  const paragraphs = [];
  for (const c of (d.comments || {}).comment || []) {
    if (/alert$/i.test(c.name) && !c.text) continue;
    const t = text(String(c.text || '').replace(/<\/(p|h\d|li)>|<br\s*\/?>/g, '\n')).trim();
    if (!t || /^https?:\/\/\S+$/.test(t)) continue;
    const label = /^comment/i.test(c.name) ? '' : c.name;
    for (const part of String(c.text).split(/<\/p>|<\/h\d>/)) { const x = text(part); if (x && !/^https?:\/\/\S+$/.test(x)) paragraphs.push(label && paragraphs.indexOf(x) < 0 && part === String(c.text).split(/<\/p>|<\/h\d>/)[0] ? `${label}: ${x}` : x); }
  }
  const report = paragraphs.join('\n\n');
  const updated = d.updated ? new Date(d.updated).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' }) : null;
  const snowSentences = report.split(/(?<=[.!?])\s+/).filter((x) => /snowmak|making snow|make snow|guns/i.test(x));
  const making = trails.filter((t) => t.snowmaking).map((t) => t.name);
  for (const t of trails) if (snowSentences.some((x) => x.toLowerCase().includes(t.name.toLowerCase())) && making.indexOf(t.name) < 0) making.push(t.name);
  const op = d.operations || {};
  const open = lifts.filter((l) => /open|scheduled/.test(l.status)).length;
  return {
    id, name: cfg.name, source: cfg.page, kind: 'boyne',
    updated, updatedKey: d.updated ? localKey(d.updated) : null, updatedAt: d.updated || null, report, paragraphs,
    resortStatus: op.resortStatus ? String(op.resortStatus).toLowerCase() : null,
    openLifts: rw.numLiftsTotal != null ? `${rw.numLiftsOpen || 0}/${rw.numLiftsTotal}` : `${open}/${lifts.length}`,
    openTrails: rw.numTrailsTotal != null ? `${rw.numTrailsOpen || 0}/${rw.numTrailsTotal}` : null,
    nightTrails: null, acresOpen: rw.areaOpen ? rw.areaOpen.acres : null, acresTotal: rw.totalTrailArea ? rw.totalTrailArea.acres : null,
    groomed: rw.numTrailsGroomed, reopen: findReopen(report, updated),
    lifts, rides: [], trails,
    snowmaking: { trails: making, areas: [], said: snowSentences },
    snow: { overnight: inches(loc.snowOverNight), h24: inches(loc.snow24Hours), h48: inches(loc.snow48Hours), h72: inches(loc.snow72Hours),
      d7: inches(loc.snow7Days), season: inches(loc.snowSeasonTotal), base: inches(loc.base), baseMin: inches(loc.baseMin), baseMax: inches(loc.baseMax),
      surface: [loc.primarySurface, loc.secondarySurface].filter((x, i, a) => x && a.indexOf(x) === i).join(', ') || null },
    hours: { today: d.updated && op.openTime ? { date: localKey(d.updated), open: op.openTime, close: op.closeTime, nightOpen: op.nightOpenTime, nightClose: op.nightCloseTime } : null, dated: [], weekly: [] },
    events: [], cams: null,
  };
}

// ---------- history: one snapshot a day ----------

function updateHistory(rep) {
  const file = path.join(OUT, `${rep.id}-history.json`);
  let h = { about: `One snapshot a day of ${rep.name}'s snow report, saved by tools/ski-report.js.`, days: {} };
  try { h = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* first run */ }
  const key = rep.updatedKey || new Date().toISOString().slice(0, 10);
  const running = (s) => /open|scheduled|hold/.test(s);
  h.days[key] = {
    lifts: rep.openLifts, trails: rep.openTrails,
    open: rep.trails.filter((t) => running(t.status)).map((t) => t.name),
    liftsOpen: rep.lifts.filter((l) => running(l.status)).map((l) => l.name),
    snowmaking: rep.snowmaking.trails, reopen: rep.reopen ? rep.reopen.key : null,
  };
  if (rep.snow) h.days[key].snow = { base: rep.snow.base, season: rep.snow.season, h24: rep.snow.h24 };
  const sorted = {};
  for (const k of Object.keys(h.days).sort()) sorted[k] = h.days[k];
  h.days = sorted;
  fs.writeFileSync(file, JSON.stringify(h, null, 1) + '\n');
  return h;
}

function save(out) {
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `${out.id}.json`);
  out.fetchedAt = new Date().toISOString();
  // keep the file unchanged when nothing but the fetch time moved, so the workflow commits only real changes
  try {
    const old = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (JSON.stringify(Object.assign({}, old, { fetchedAt: 0 })) === JSON.stringify(Object.assign({}, out, { fetchedAt: 0 }))) out.fetchedAt = old.fetchedAt;
  } catch (e) { /* first run */ }
  fs.writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
  return updateHistory(out);
}

async function cranmore() {
  const rep = parseReport(await get('snow-report.html', `${SITE}/snow-report`));
  let events = [];
  for (let p = 1; p <= EVENT_PAGES; p++) {
    try { events = events.concat(parseEvents(await get(p === 1 ? 'events.html' : `events-${p}.html`, `${SITE}/events${p > 1 ? `?page=${p}` : ''}`))); } catch (e) { if (p === 1) console.error('events:', e.message); break; }
  }
  const seen = new Set();
  events = events.filter((e) => { const k = e.date + e.title; return !seen.has(k) && seen.add(k); }).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const now = new Date();
  const seasonYear = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  let hours = null;
  try { hours = parseHours(await get('hours.html', `${SITE}/hours`), seasonYear); } catch (e) { console.error('hours:', e.message); }
  let cams = null;
  try { cams = parseCams(await get('cams.html', `${SITE}/cams`)); } catch (e) { console.error('cams:', e.message); }
  if (!rep.trails.length) throw new Error('read no trails: the page layout may have changed');
  return Object.assign({ id: 'cranmore', name: 'Cranmore', source: `${SITE}/snow-report`, kind: 'cranmore' }, rep, { events, cams, hours });
}

(async () => {
  const want = process.argv.slice(2).filter((a) => !a.startsWith('--') && a !== from);
  const jobs = { cranmore, sundayriver: () => boyne('sundayriver'), pleasantmountain: () => boyne('pleasantmountain') };
  let failed = 0;
  for (const id of Object.keys(jobs)) {
    if (want.length && want.indexOf(id) < 0) continue;
    try {
      const rep = await jobs[id]();
      const h = save(rep);
      console.log(`${rep.name} ${rep.updated}: lifts ${rep.openLifts}, trails ${rep.openTrails}, ${rep.trails.length} trails read, reopen ${rep.reopen ? rep.reopen.key : '–'}, ` +
        `snowmaking [${rep.snowmaking.trails.slice(0, 6).join(', ')}${rep.snowmaking.trails.length > 6 ? '…' : ''}], ${rep.events.length} events` +
        `${rep.snow ? `, base ${rep.snow.base}″ season ${rep.snow.season}″` : ''}; history ${Object.keys(h.days).length} day(s)`);
    } catch (e) { failed++; console.error(`${id}: ${e.message}`); }
  }
  if (failed) process.exit(1);
})();
