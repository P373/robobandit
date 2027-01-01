# Sources for the 3D mountain

Everything the game loads is hosted here on robobandit.com, in `../data/`:
`height.bin` (the ground), `trees.bin` (every tree: place, height, crown, kind), `ground.webp` (the snow and
trail texture), `far.bin` / `far.webp` (the valley and the mountains round it) and `world.json` (trails, lifts,
buildings). The game fetches nothing from the public map services while you play; only today's trail and lift
report comes from `../../reports/cranmore.json`, which the site refreshes.

`build-data.py` makes those files from the public sources kept in this folder:

| file | what | source |
| --- | --- | --- |
| `dl/dem2.tif` | elevation, 1500 x 1300 | USGS 3DEP (public domain) |
| `osm/cm.json`, `osm/pylons.json`, `osm/extra.json` | trails, lifts, lift towers, buildings, parking | OpenStreetMap (ODbL) |
| `trails-traced.json` | the trails as lines in metres, with the ones traced or corrected by hand off the aerial photos | OSM + our edits |
| `z17/sat17.jpg` | aerial photos (not kept in the repo) | Esri World Imagery |

## Updating

1. `sh fetch-sources.sh imagery` (the photos are needed to find the trees), or `sh fetch-sources.sh` to refresh the
   elevation and OpenStreetMap files too. Keep `trails-traced.json`: it holds our trail fixes.
2. Trail corrections go in `build-data.py` (the "trail review" blocks) or in `trails-traced.json`.
3. `python3 ../build-data.py`, then bump `DV` in `../game.js` so browsers fetch the new data.
