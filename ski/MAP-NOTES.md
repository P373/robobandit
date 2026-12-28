# Mountain scene: map-rendering notes

How hand-painted trail maps are made, and what the ski page's scene (`scene.js`) takes from them. Keep adding to this as we learn.

## What painted trail maps do

- **Shadows first, then trees.** James Niehues airbrushes the sky and snow, paints every tree shadow next, then works down the slope adding detail. The shadows carry the shape of the land. ([Gear Patrol](https://gearpatrol.com/2016/02/19/art-of-painting-ski-trail-maps/), [Daily Times](https://dailytimes.com.pk/725279/meet-the-artist-who-has-hand-painted-the-mountain-trail-guides-including-every-tree/))
- **A shadow's angle shows the slope.** Longer, steeper-angled tree shadows mean steeper ground. ([Cartographic Perspectives interview](https://cartographicperspectives.org/index.php/journal/article/download/1769/2081?inline=1))
- **One light source, from the upper left.** Shaded faces get reflected light on the snow, not black. Steep ground gets shadow even where the sun doesn't reach. (same interview)
- **Distance fades.** Far ranges lose contrast and detail, so the resort stands forward. (same interview)
- **Trails are cuts through the forest.** A trail is the absence of trees. Its edge is a ragged line of tree crowns and shadows, never an outline drawn on top.
- **Hardwoods and conifers differ.** Bare hardwoods are a fine stubble of single trunk strokes in warm greys and pinks. Conifers are dark green crowns, usually low down and in islands.
- **The panorama bends the truth to show everything.** The view is twisted so every trail faces the viewer, at some cost to accuracy. ([99% Invisible](https://99percentinvisible.org/article/flattening-mountains-the-complex-creative-art-of-ski-area-cartography/), [Fast Company](https://www.fastcompany.com/90293656/why-every-ski-trail-map-looks-the-same))
- **Usability limits.** Eye-tracking and user studies find panoramas good for the overview but weaker for route-finding. Interactive maps add highlighting, pop-ups and live open/closed status to make up for it. ([ISPRS 2016](https://isprs-archives.copernicus.org/articles/XLI-B2/361/2016/), [Konstanz thesis](https://kops.uni-konstanz.de/server/api/core/bitstreams/e2b1c299-f62f-4bd7-b779-bce22d3321ef/content), [Salzburg 3D ski map](https://m4rtnstbblr.github.io/projects/i3))

## Adopted in the Cranmore scene

- Trails traced point by point from Cranmore's own trail map. The junctions follow the map: Split Decision to Middle, Ledges and Koessler off the summit field, Artist Falls to Jimmy's Run, Jimmy's Run to the mid lodge.
- Trails drawn as ribbons that widen downhill, with ragged edges, cool shadows cast into the snow and a fringe of tree dabs along each edge.
- Relief: soft dark shading in the gullies and on the shaded flanks, light on the ridges, a cool tint over the right-hand flank, and faded far ranges.
- Open snow areas from the map (summit field, Middle and Hurricane swath, the run-out bowl, mid lodge apron, slow beginner area) turn white only when a trail or lift through them is open. Tree islands stay between the beginner trails.
- Conditions over decoration: open trails are bright snow and closed ones are faint cuts. Lifts are green when open and muted red when closed, with chairs moving only when a lift runs. A badge and an Open or Closed line sit on each lift.
- Interaction for route-finding: hovering or tapping shows a status card with the report time. Pointing at a trail lights every open way down through it in pale gold.

## Next ideas, not yet built

1. **Real hillshade: in trial at `/ski/?relief=terrain`.** Shading is computed from USGS 3DEP elevation (`dl/dem.tif`, 600×520 over -71.125..-71.065, 44.033..44.072), lit from azimuth 200° at 22° altitude, the winter noon sun. It is warped onto the map view by a homography fitted to five landmarks (summit hut, Lookout lodge, Schneider bottom, Lookout top area, South Quad bottom), then saved as `cranmore-shade.png`. **Where the sun is:** Cranmore's ski face looks west over North Conway, so the trail map looks east, with north on the left and south on the right. The winter sun crosses the southern sky, so it belongs on the upper right, low; the trial page puts it there and casts tree shadows to the left. The current live page still has the sun on the upper left, as the painted map does.
2. **Slope-aware tree shadows.** Longer shadows on steep pitches (Ledges, Koessler, Hurricane) and short ones on the beginner slopes, as Niehues does.
3. **Difficulty colour, kept quiet.** A thin centre line or a small circle, square or diamond at the top of each trail, kept subtle so open/closed stays the main signal.
4. **Contrast floor for status.** Check that open trails against the forest, and the green and red lift lines against both snow and trees, keep about 3:1 contrast in every weather (fog and night especially).
5. **Labels for the busiest trails** at wide sizes, set along the trail like the map's lettering. Hide them on phones, where the hover card does the job.
6. **Grooming state.** Corduroy only on trails the report lists as groomed, if the report gives grooming.
7. **Seasonal palette check.** The bare-hardwood pink suits mid-winter. Early season and spring want warmer greys and browns, matched to how much snow is on the ground.
