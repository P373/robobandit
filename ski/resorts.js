'use strict';
// The mountains /ski knows. Cranmore is the default (robobandit.com/ski); ?m=<id> opens another.
// base and summit: where the forecasts are read (NWS grid and NOAA GFS at that elevation).
// route: the usual drive from North Falmouth, MA, with minutes from home at a normal pace; a home town set on the
// page joins the route at whichever point is quickest.
// report: Cranmore's, Sunday River's and Pleasant Mountain's own reports, saved here by tools/ski-report.js.
// Attitash and Wildcat (Vail) don't let other sites read theirs, so they're links.

const HOME_DEFAULT = { name: 'North Falmouth', lat: 41.6565, lon: -70.6205 };

const VIA_NH = [
  { name: 'North Falmouth', lat: 41.6565, lon: -70.6205, min: 0 },
  { name: 'Bourne Bridge', lat: 41.7454, lon: -70.5986, min: 15 },
  { name: 'I-495 · Lowell', lat: 42.6334, lon: -71.3162, min: 95 },
  { name: 'I-95 · Portsmouth', lat: 43.0718, lon: -70.7626, min: 135 },
  { name: 'Rt 16 · Rochester', lat: 43.3045, lon: -70.9756, min: 155 },
  { name: 'Rt 16 · Ossipee', lat: 43.6853, lon: -71.1167, min: 185 },
];
const VIA_ME = [
  { name: 'North Falmouth', lat: 41.6565, lon: -70.6205, min: 0 },
  { name: 'Bourne Bridge', lat: 41.7454, lon: -70.5986, min: 15 },
  { name: 'I-495 · Lowell', lat: 42.6334, lon: -71.3162, min: 95 },
  { name: 'I-95 · Portsmouth', lat: 43.0718, lon: -70.7626, min: 135 },
  { name: 'Maine Tpk · Portland', lat: 43.6926, lon: -70.3300, min: 170 },
];

const RESORTS = [
  {
    id: 'cranmore', name: 'Cranmore', town: 'North Conway, NH', passes: ['Indy'], passNote: 'Indy Pass · 2 Ikon visits',
    base: { lat: 44.0556, lon: -71.1092, ft: 500 }, summit: { lat: 44.0521, lon: -71.0962, ft: 1690 },
    obs: { id: 'KIZG', name: 'Fryeburg airport' }, hours: { open: '09:00', close: '16:00' }, miles: 200,
    route: VIA_NH.concat([{ name: 'Cranmore', lat: 44.0556, lon: -71.1092, min: 210 }]),
    report: 'reports/cranmore.json', history: 'reports/cranmore-history.json',
    links: { report: 'https://cranmore.com/snow-report', cams: 'https://cranmore.com/cams', summitCam: 'https://mountwashington.org/weather-cams/cranmore-mountain-mesiter-cam/' },
  },
  {
    id: 'attitash', name: 'Attitash', town: 'Bartlett, NH', passes: ['Epic'], passNote: 'Epic Pass',
    base: { lat: 44.0828, lon: -71.2295, ft: 600 }, summit: { lat: 44.0745, lon: -71.2475, ft: 2350 },
    obs: { id: 'KIZG', name: 'Fryeburg airport' }, hours: { open: '09:00', close: '16:00' }, miles: 210,
    route: VIA_NH.concat([{ name: 'North Conway', lat: 44.0537, lon: -71.1284, min: 205 }, { name: 'Attitash', lat: 44.0828, lon: -71.2295, min: 222 }]),
    links: { report: 'https://www.attitash.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx', terrain: 'https://www.attitash.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx', cams: 'https://www.attitash.com/the-mountain/mountain-conditions/mountain-cams.aspx' },
  },
  {
    id: 'wildcat', name: 'Wildcat', town: 'Pinkham Notch, NH', passes: ['Epic'], passNote: 'Epic Pass',
    base: { lat: 44.2590, lon: -71.2393, ft: 1950 }, summit: { lat: 44.2585, lon: -71.2045, ft: 4062 },
    obs: { id: 'KBML', name: 'Berlin airport' }, hours: { open: '09:00', close: '16:00' }, miles: 225,
    route: VIA_NH.concat([{ name: 'North Conway', lat: 44.0537, lon: -71.1284, min: 205 }, { name: 'Rt 16 · Jackson', lat: 44.1445, lon: -71.1856, min: 220 }, { name: 'Wildcat · Pinkham Notch', lat: 44.2590, lon: -71.2393, min: 238 }]),
    links: { report: 'https://www.skiwildcat.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx', terrain: 'https://www.skiwildcat.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx', cams: 'https://www.skiwildcat.com/the-mountain/mountain-conditions/mountain-cams.aspx' },
  },
  {
    id: 'sundayriver', name: 'Sunday River', town: 'Newry, ME', passes: ['Ikon'], passNote: 'Ikon Pass',
    base: { lat: 44.4734, lon: -70.8564, ft: 800 }, summit: { lat: 44.4655, lon: -70.8842, ft: 3140 },
    obs: { id: 'KBML', name: 'Berlin airport' }, hours: { open: '09:00', close: '16:00' }, miles: 235,
    route: VIA_ME.concat([{ name: 'Gray', lat: 43.885, lon: -70.332, min: 183 }, { name: 'Rt 26 · Norway', lat: 44.213, lon: -70.544, min: 210 }, { name: 'Bethel', lat: 44.404, lon: -70.791, min: 235 }, { name: 'Sunday River', lat: 44.4734, lon: -70.8564, min: 245 }]),
    report: 'reports/sundayriver.json', history: 'reports/sundayriver-history.json',
    links: { report: 'https://www.sundayriver.com/mountain-report', cams: 'https://www.sundayriver.com/mountain-report' },
  },
  {
    id: 'pleasantmountain', name: 'Pleasant Mountain', short: 'Pleasant Mtn', town: 'Bridgton, ME', passes: [], passNote: 'New England Pass (Boyne)',
    base: { lat: 44.0583, lon: -70.8172, ft: 700 }, summit: { lat: 44.0420, lon: -70.8240, ft: 1900 },
    obs: { id: 'KIZG', name: 'Fryeburg airport' }, hours: { open: '09:00', close: '16:00' }, miles: 200,
    route: VIA_ME.concat([{ name: 'Rt 302 · Windham', lat: 43.800, lon: -70.430, min: 185 }, { name: 'Bridgton', lat: 44.054, lon: -70.713, min: 208 }, { name: 'Pleasant Mountain', lat: 44.0583, lon: -70.8172, min: 215 }]),
    report: 'reports/pleasantmountain.json', history: 'reports/pleasantmountain-history.json',
    links: { report: 'https://www.pleasantmountain.com/mountain-report', cams: 'https://www.pleasantmountain.com/mountain-report' },
  },
];
const PASSES = ['Epic', 'Ikon', 'Indy'];
