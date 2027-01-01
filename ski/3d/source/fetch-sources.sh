#!/bin/sh
# Fetch (or refresh) the public sources the 3D mountain is built from, into this folder. Then run build-data.py.
#   sh fetch-sources.sh          everything but the traced trails (trails-traced.json is hand-edited: keep it)
#   sh fetch-sources.sh imagery  just the aerial photos (not kept in the repo; needed to rebuild the trees)
set -e
cd "$(dirname "$0")"
what=${1:-all}
OVP=https://overpass-api.de/api/interpreter
if [ "$what" = all ] || [ "$what" = dem ]; then
  # USGS 3DEP elevation (public domain), 1500 x 1300 samples over the mountain
  mkdir -p dl && curl -sS -m 120 -o dl/dem2.tif "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox=-71.125,44.033,-71.065,44.072&bboxSR=4326&imageSR=4326&size=1500,1300&format=tiff&pixelType=F32&noData=0&interpolation=RSP_BilinearInterpolation&f=image"
fi
if [ "$what" = all ] || [ "$what" = osm ]; then
  # OpenStreetMap (ODbL): trails and lifts, lift towers, buildings and parking
  mkdir -p osm
  curl -sS -m 120 -o osm/cm.json "$OVP" --data-urlencode 'data=[out:json][timeout:60];(way(44.04,-71.12,44.07,-71.08)["piste:type"];way(44.04,-71.12,44.07,-71.08)["aerialway"];);out geom;'
  curl -sS -m 120 -o osm/pylons.json "$OVP" --data-urlencode 'data=[out:json][timeout:60];way(44.045,-71.113,44.067,-71.079)["aerialway"];node(w)["aerialway"];out;'
  curl -sS -m 120 -o osm/extra.json "$OVP" --data-urlencode 'data=[out:json][timeout:60];(way(44.048,-71.118,44.064,-71.095)["building"];way(44.048,-71.118,44.064,-71.095)["landuse"];way(44.048,-71.118,44.064,-71.095)["amenity"="parking"];);out geom;'
fi
if [ "$what" = all ] || [ "$what" = imagery ]; then
  # Esri World Imagery, zoom 17, 12 x 10 tiles from (39643, 47627), stitched into z17/sat17.jpg
  mkdir -p z17/tiles
  for y in $(seq 47627 47636); do for x in $(seq 39643 39654); do
    [ -s z17/tiles/$x-$y.jpg ] || curl -sS -m 60 -o z17/tiles/$x-$y.jpg "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/17/$y/$x"
  done; done
  python3 -c "
from PIL import Image
im=Image.new('RGB',(12*256,10*256))
for j in range(10):
  for i in range(12): im.paste(Image.open('z17/tiles/%d-%d.jpg'%(39643+i,47627+j)).convert('RGB'),(i*256,j*256))
im.save('z17/sat17.jpg',quality=92)"
  echo '17 39643 47627' > z17/origin.txt
fi
echo done
