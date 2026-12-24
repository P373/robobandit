#!/usr/bin/env node
// Works out Pine Key's ground from the traced plan (pine-key/src/plan.js) and writes pine-key/assets/ground.bin: heights
// (int16, mm) then cover (u8 pairs: woods' floor, seagrass), 1 m apart. Run it after changing the plan's shapes.
//   node tools/pine-key-ground.js
'use strict';
const fs = require('fs'), path = require('path'), dir = path.join(__dirname, '../pine-key');
const Plan = new Function(fs.readFileSync(path.join(dir, 'src/plan.js'), 'utf8') + '; return Plan;')();
Plan.compute();
const h = Int16Array.from(Plan.H, v => Math.round(v * 1000)), c = Uint8Array.from(Plan.COVER, v => Math.round(Math.max(0, Math.min(1, v)) * 255));
fs.writeFileSync(path.join(dir, 'assets/ground.bin'), Buffer.concat([Buffer.from(h.buffer), Buffer.from(c.buffer)]));
console.log(`ground.bin: ${Plan.N} x ${Plan.M}`);
