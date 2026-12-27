# /// script
# requires-python = ">=3.10"
# dependencies = ["osmium", "shapely"]
# ///
"""Builds places.json, the parks and paths behind tzel's place finder, from OpenStreetMap.

Run from this folder to refresh the data: uv run extract_places.py

Lines are flat integer lists in units of 1e-5 degrees (about 1 m): lon, lat, then the difference to each next point.
"""
import json
import tempfile
import urllib.request

import osmium
import shapely

SOURCE = 'https://download.bbbike.org/osm/bbbike/Jerusalem/Jerusalem.osm.pbf'
GREEN = {
    'leisure': {'park', 'garden', 'nature_reserve', 'common'},
    'landuse': {'grass', 'recreation_ground', 'forest', 'meadow', 'village_green'},
    'natural': {'wood', 'grassland'},
    'tourism': {'picnic_site'},
}
BLOCKED = {
    'natural': {'water'},
    'leisure': {'pitch', 'playground', 'swimming_pool'},
    'amenity': {'parking'},
}
PICNIC = {'leisure': {'picnic_table'}, 'tourism': {'picnic_site'}}
# Streets are included because they link the footpaths
PATHS = {'highway': {'footway', 'path', 'pedestrian', 'steps', 'track', 'cycleway',
                     'living_street', 'residential', 'unclassified', 'tertiary'}}
# Without these, a quarter of the paths would be cut off from the rest
LINKS = {'highway': {'primary', 'secondary', 'primary_link', 'secondary_link', 'tertiary_link', 'service'}}


def has(tags, wanted):
    return any(tags.get(key) in values for key, values in wanted.items())


def is_public(tags):
    return not {tags.get('access'), tags.get('foot')} & {'private', 'no'}


def path_kind(tags):
    """0: worth suggesting as a walk, 1: only good for joining up a route, 2: likewise, and underground. None: neither."""
    if not is_public(tags) or tags.get('indoor') == 'yes' or tags.get('service') in ('parking_aisle', 'driveway'):
        return None
    if not has(tags, PATHS) and not has(tags, LINKS):
        return None
    if tags.get('tunnel') == 'yes' or tags.get('layer', '').startswith('-'):
        return 2
    return 1 if has(tags, LINKS) or tags.get('area') == 'yes' else 0


def name(tags):
    return tags.get('name:en') or tags.get('name') or ''


def points(nodes):
    return [(round(node.lon * 1e5), round(node.lat * 1e5)) for node in nodes if node.location.valid()]


def flat(line):
    return [*line[0], *(b[k] - a[k] for a, b in zip(line, line[1:]) for k in (0, 1))]


parks, blocked, buildings, tables, paths = [], [], [], [], []
with tempfile.NamedTemporaryFile(suffix='.osm.pbf') as file:
    with urllib.request.urlopen(SOURCE) as response:
        file.write(response.read())
    file.flush()
    for item in osmium.FileProcessor(file.name).with_areas():
        tags = item.tags
        if item.is_node() and has(tags, PICNIC):
            tables.append([round(item.lon * 1e5), round(item.lat * 1e5)])
        elif item.is_way() and (kind := path_kind(tags)) is not None and len(line := points(item.nodes)) > 1:
            paths.append([kind, name(tags), flat(line)])
        elif item.is_area() and ('building' in tags or has(tags, BLOCKED) or has(tags, GREEN) and is_public(tags)):
            outers = [points(ring) for ring in item.outer_rings()]
            if 'building' in tags:
                buildings += outers
            elif has(tags, BLOCKED):
                blocked += outers
            else:
                parks.append((name(tags), outers + [points(hole) for ring in item.outer_rings() for hole in item.inner_rings(ring)]))

# The app names a spot after the first park around it, so put the smallest first
parks.sort(key=lambda park: sum(shapely.Polygon(ring).area for ring in park[1]))

# Only what lies in a park matters: nothing else is searched for picnic spots
grounds = shapely.STRtree([shapely.make_valid(shapely.Polygon(ring)) for _, rings in parks for ring in rings])
shapes = [shapely.make_valid(shapely.Polygon(ring)) for ring in blocked + buildings]
inside = sorted(set(grounds.query(shapes, predicate='intersects')[0]))

places = {
    'parks': [[title, [flat(ring) for ring in rings]] for title, rings in parks],
    'blocked': [flat((blocked + buildings)[i]) for i in inside],
    'tables': tables,
    'paths': paths,
}
with open('places.json', 'w', encoding='utf-8') as file:
    json.dump(places, file, ensure_ascii=False, separators=(',', ':'))
print({key: len(value) for key, value in places.items()})
