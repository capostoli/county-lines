"""Build one game board (territories, links, regions) for one US state.

Input:  the Census cartographic boundary archive for counties (read in memory,
        the archive is not extracted) and, optionally, the Census county
        adjacency list for a check of the links.
Output: one JavaScript data file that registers the board for the game page.

Run with the isolated flag because the input files are downloaded data:

  python -I tools/build_board.py --zip data/census_boundaries/cb_2025_us_county_5m.zip \
      --state 12 --adjacency data/census_adjacency/county_adjacency2025.txt \
      --out docs/boards/12.js

The script uses only the Python standard library.
"""
import argparse
import csv
import heapq
import itertools
import json
import math
import os
import struct
import sys
import zipfile
from collections import Counter, defaultdict

EARTH_KM = 6371.0088
KM_PER_MILE = 1.609344
BOARD_SIZE = 1000.0  # the longer side of the board, in board units


# ---------------------------------------------------------------- shapefile

def read_dbf(buf, encoding):
    nrec, hlen, rlen = struct.unpack('<IHH', buf[4:12])
    fields = []
    pos = 32
    while buf[pos] != 0x0D:
        name = buf[pos:pos + 11].split(b'\x00')[0].decode('ascii')
        fields.append((name, buf[pos + 16]))
        pos += 32
    rows = []
    for i in range(nrec):
        rec = buf[hlen + i * rlen: hlen + (i + 1) * rlen]
        p = 1
        row = {}
        for name, flen in fields:
            row[name] = rec[p:p + flen].decode(encoding, 'replace').strip()
            p += flen
        rows.append(row)
    return rows


def read_shp(buf):
    """Return one list of rings for each record. A ring is a list of (lon, lat)."""
    shapes = []
    pos = 100
    while pos < len(buf):
        _, clen = struct.unpack('>ii', buf[pos:pos + 8])
        pos += 8
        content = buf[pos:pos + clen * 2]
        pos += clen * 2
        stype = struct.unpack('<i', content[:4])[0]
        if stype == 0:
            shapes.append([])
            continue
        if stype not in (5, 15, 25):
            raise ValueError('shape type %d is not a polygon' % stype)
        nparts, npoints = struct.unpack('<ii', content[36:44])
        parts = struct.unpack('<%di' % nparts, content[44:44 + 4 * nparts])
        off = 44 + 4 * nparts
        pts = struct.unpack('<%dd' % (2 * npoints), content[off:off + 16 * npoints])
        rings = []
        for j in range(nparts):
            a = parts[j]
            b = parts[j + 1] if j + 1 < nparts else npoints
            rings.append([(pts[2 * k], pts[2 * k + 1]) for k in range(a, b)])
        shapes.append(rings)
    return shapes


_ARCHIVE = {}


def load_archive(zip_path):
    if zip_path in _ARCHIVE:
        return _ARCHIVE[zip_path]
    with zipfile.ZipFile(zip_path) as z:
        names = z.namelist()

        def member(ext):
            found = [n for n in names if n.lower().endswith(ext)]
            if len(found) != 1:
                raise ValueError('expected one %s file in the archive, found %d' % (ext, len(found)))
            return z.read(found[0])

        try:
            encoding = member('.cpg').decode('ascii').strip() or 'utf-8'
        except ValueError:
            encoding = 'utf-8'
        rows = read_dbf(member('.dbf'), encoding)
        shapes = read_shp(member('.shp'))
    if len(rows) != len(shapes):
        raise ValueError('record counts differ: %d attributes, %d shapes' % (len(rows), len(shapes)))
    _ARCHIVE[zip_path] = (rows, shapes)
    return rows, shapes


def load_counties(zip_path, state_fips):
    rows, shapes = load_archive(zip_path)
    out = []
    for row, rings in zip(rows, shapes):
        if row['STATEFP'] == state_fips and rings:
            out.append((row, rings))
    out.sort(key=lambda rr: rr[0]['GEOID'])
    return out


# --------------------------------------------------------------- geometry

def albers(lon0, lat0, lat1, lat2):
    r = math.radians
    n = (math.sin(r(lat1)) + math.sin(r(lat2))) / 2
    c = math.cos(r(lat1)) ** 2 + 2 * n * math.sin(r(lat1))
    rho0 = math.sqrt(c - 2 * n * math.sin(r(lat0))) / n

    def project(lon, lat):
        rho = math.sqrt(c - 2 * n * math.sin(r(lat))) / n
        th = n * r(lon - lon0)
        return rho * math.sin(th), rho0 - rho * math.cos(th)

    def inverse(x, y):
        """Longitude and latitude of a projected point (n is above 0 for all US states)."""
        rho = math.hypot(x, rho0 - y)
        th = math.atan2(x, rho0 - y)
        lat = math.degrees(math.asin((c - rho * rho * n * n) / (2 * n)))
        return lon0 + math.degrees(th / n), lat

    project.inverse = inverse
    return project


def haversine_km(a, b):
    r = math.radians
    dlat = r(b[1] - a[1])
    dlon = r(b[0] - a[0])
    h = math.sin(dlat / 2) ** 2 + math.cos(r(a[1])) * math.cos(r(b[1])) * math.sin(dlon / 2) ** 2
    return 2 * EARTH_KM * math.asin(math.sqrt(h))


def signed_area(ring):
    s = 0.0
    for i in range(len(ring) - 1):
        s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
    return s / 2


def ring_centroid(ring):
    a = signed_area(ring)
    if a == 0:
        return ring[0], 0.0
    cx = cy = 0.0
    for i in range(len(ring) - 1):
        f = ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
        cx += (ring[i][0] + ring[i + 1][0]) * f
        cy += (ring[i][1] + ring[i + 1][1]) * f
    return (cx / (6 * a), cy / (6 * a)), a


def point_in_ring(p, ring):
    x, y = p
    inside = False
    for i in range(len(ring) - 1):
        (x1, y1), (x2, y2) = ring[i], ring[i + 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def seg_dist2(p, a, b):
    px, py = p
    x, y = a
    dx, dy = b[0] - x, b[1] - y
    if dx or dy:
        t = ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy)
        if t > 1:
            x, y = b
        elif t > 0:
            x, y = x + dx * t, y + dy * t
    return (px - x) ** 2 + (py - y) ** 2


def signed_dist(p, rings):
    """Distance from p to the polygon edge. Positive when p is inside."""
    inside = False
    best = float('inf')
    for ring in rings:
        if point_in_ring(p, ring):
            inside = not inside
        for i in range(len(ring) - 1):
            d = seg_dist2(p, ring[i], ring[i + 1])
            if d < best:
                best = d
    d = math.sqrt(best)
    return d if inside else -d


def pole_of_inaccessibility(rings, precision):
    """The point inside the polygon that is farthest from its edge (the label point)."""
    outer = rings[0]
    xs = [p[0] for p in outer]
    ys = [p[1] for p in outer]
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    w, h = maxx - minx, maxy - miny
    cell = min(w, h)
    if cell == 0:
        return (minx, miny), 0.0
    half = cell / 2
    counter = itertools.count()
    queue = []

    def push(x, y, hh):
        d = signed_dist((x, y), rings)
        heapq.heappush(queue, (-(d + hh * math.sqrt(2)), next(counter), x, y, hh, d))
        return d

    x = minx
    while x < maxx:
        y = miny
        while y < maxy:
            push(x + half, y + half, half)
            y += cell
        x += cell
    (cx, cy), _ = ring_centroid(outer)
    best = (signed_dist((cx, cy), rings), cx, cy)
    bc = (signed_dist((minx + w / 2, miny + h / 2), rings), minx + w / 2, miny + h / 2)
    if bc[0] > best[0]:
        best = bc
    while queue:
        negmax, _, x, y, hh, d = heapq.heappop(queue)
        if d > best[0]:
            best = (d, x, y)
        if -negmax - best[0] <= precision:
            continue
        q = hh / 2
        for dx, dy in ((-q, -q), (q, -q), (-q, q), (q, q)):
            push(x + dx, y + dy, q)
    return (best[1], best[2]), best[0]


# ----------------------------------------------------------------- regions

def components(members, nbrs):
    members = set(members)
    seen = set()
    comps = []
    for m in sorted(members):
        if m in seen:
            continue
        comp = []
        stack = [m]
        seen.add(m)
        while stack:
            u = stack.pop()
            comp.append(u)
            for v in nbrs[u]:
                if v in members and v not in seen:
                    seen.add(v)
                    stack.append(v)
        comps.append(sorted(comp))
    return comps


def make_regions(pts, nbrs, k):
    """Group territories into k connected regions. The result is the same for each run."""
    n = len(pts)

    def d2(a, b):
        return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2

    cx = sum(p[0] for p in pts) / n
    cy = sum(p[1] for p in pts) / n
    seeds = [max(range(n), key=lambda i: (d2(pts[i], (cx, cy)), -i))]
    while len(seeds) < k:
        seeds.append(max(range(n), key=lambda i: (min(d2(pts[i], pts[s]) for s in seeds), -i)))
    centers = [pts[s] for s in seeds]
    assign = [0] * n
    for _ in range(200):
        new = [min(range(k), key=lambda c: (d2(pts[i], centers[c]), c)) for i in range(n)]
        for c in range(k):
            mem = [pts[i] for i in range(n) if new[i] == c]
            if mem:
                centers[c] = (sum(p[0] for p in mem) / len(mem), sum(p[1] for p in mem) / len(mem))
        if new == assign:
            break
        assign = new

    def move_to_neighbor(group, own):
        counts = Counter(assign[j] for i in group for j in nbrs[i] if assign[j] != own)
        if not counts:
            return False
        top = max(counts.values())
        target = min(c for c, v in counts.items() if v == top)
        for i in group:
            assign[i] = target
        return True

    for _ in range(1000):
        changed = False
        for c in range(k):
            comps = components([i for i in range(n) if assign[i] == c], nbrs)
            comps.sort(key=lambda comp: (-len(comp), comp[0]))
            for comp in comps[1:]:
                changed = move_to_neighbor(comp, c) or changed
        # A region of one or two territories is too small to be a goal: join it to a neighbor.
        sizes = Counter(assign)
        for c in sorted(sizes):
            if sizes[c] < 3 and len(sizes) > 1:
                if move_to_neighbor([i for i in range(n) if assign[i] == c], c):
                    changed = True
                    break
        if not changed:
            break
    order = sorted(set(assign))
    remap = {c: i for i, c in enumerate(order)}
    return [remap[c] for c in assign]


COMPASS = ['Northwest', 'North', 'Northeast', 'West', 'Central', 'East', 'Southwest', 'South', 'Southeast']


def name_regions(region_pts, bounds):
    """Give each region a different compass name from its position in the state."""
    k = len(region_pts)
    if k > 9:
        return ['Region %d' % (i + 1) for i in range(k)]
    minx, miny, maxx, maxy = bounds
    slots = []
    for row in range(3):
        for col in range(3):
            slots.append((minx + (maxx - minx) * (col + 0.5) / 3, miny + (maxy - miny) * (row + 0.5) / 3))
    best = None
    for perm in itertools.permutations(range(9), k):
        cost = 0.0
        for r, s in enumerate(perm):
            cost += (region_pts[r][0] - slots[s][0]) ** 2 + (region_pts[r][1] - slots[s][1]) ** 2
            if best is not None and cost >= best[0]:
                break
        else:
            best = (cost, perm)
    return [COMPASS[s] for s in best[1]]


# ---------------------------------------------------------- satellite image

SAT_PAD = 60.0        # board units around the board that the image covers
SAT_LONG_SIDE = 2048  # pixels on the longer side of the image
# The image file of these states is above 1.5 MB at 2048 pixels. They use a smaller image.
SAT_LONG_SIDE_FOR = {'16': 1536, '18': 1536}
SAT_SERVICE = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export'
SAT_SOURCE = 'USDA, USGS The National Map: Orthoimagery, data refreshed June 2024'


def satellite_request(inverse, width, height, long_side=SAT_LONG_SIDE):
    """The longitude and latitude box, and the pixel size, of the satellite image for a board.
    The image is a plain longitude and latitude grid (EPSG:4326). The box covers the board and
    a margin. The box has the same shape as the pixel grid, thus the server does not change it."""
    lons, lats = [], []
    steps = 200
    for k in range(steps + 1):
        f = k / steps
        for x, y in ((-SAT_PAD + f * (width + 2 * SAT_PAD), -SAT_PAD),
                     (-SAT_PAD + f * (width + 2 * SAT_PAD), height + SAT_PAD),
                     (-SAT_PAD, -SAT_PAD + f * (height + 2 * SAT_PAD)),
                     (width + SAT_PAD, -SAT_PAD + f * (height + 2 * SAT_PAD))):
            lon, lat = inverse(x, y)
            lons.append(lon)
            lats.append(lat)
    west = math.floor(min(lons) * 1000) / 1000
    north = math.ceil(max(lats) * 1000) / 1000
    step = max(max(lons) - west, north - min(lats)) / long_side
    step = math.ceil(step * 1e6) / 1e6
    w = math.ceil((max(lons) - west) / step)
    h = math.ceil((north - min(lats)) / step)
    return {'west': west, 'south': round(north - h * step, 6), 'east': round(west + w * step, 6), 'north': north,
            'w': w, 'h': h}


def satellite_url(req):
    return ('%s?bbox=%s,%s,%s,%s&bboxSR=4326&imageSR=4326&size=%d,%d&format=jpg&transparent=false&f=image'
            % (SAT_SERVICE, req['west'], req['south'], req['east'], req['north'], req['w'], req['h']))


def jpeg_size(path):
    """Width and height of a JPEG file, from its frame header. Raises ValueError for a file that is not a JPEG."""
    with open(path, 'rb') as f:
        buf = f.read()
    if buf[:2] != b'\xff\xd8':
        raise ValueError('%s is not a JPEG file' % path)
    pos = 2
    while pos + 9 < len(buf):
        if buf[pos] != 0xFF:
            raise ValueError('%s has a damaged JPEG header' % path)
        marker = buf[pos + 1]
        if marker in (0xC0, 0xC1, 0xC2):
            h, w = struct.unpack('>HH', buf[pos + 5:pos + 9])
            return w, h
        pos += 2 + struct.unpack('>H', buf[pos + 2:pos + 4])[0]
    raise ValueError('%s has no JPEG frame header' % path)


# -------------------------------------------------------------- county data

_COUNTY_DATA = {}


def load_county_data(path):
    """The county data set from tools/build_county_data.py, for the realistic game.
    Returns ({geoid: row}, a short text that names the sources)."""
    if path in _COUNTY_DATA:
        return _COUNTY_DATA[path]
    with open(path, encoding='utf-8', newline='') as f:
        rows = {row['geoid']: row for row in csv.DictReader(f)}
    with open(os.path.join(os.path.dirname(os.path.abspath(path)), 'sources.json'), encoding='utf-8') as f:
        fields = json.load(f)['fields']
    gdp_years = fields['resource_output_kusd, farm_output_kusd, mining_output_kusd, gdp_kusd']['data_year']
    label = ('US Census Bureau (population %d, median household income %d, land and water area %d), '
             'US Bureau of Economic Analysis (output of farms, forests and fisheries %d, output of mines and wells %d), '
             'USDA NASS Cropland Data Layer (land cover from satellite images %d)'
             % (fields['population']['data_year'], fields['median_household_income']['data_year'],
                fields['land_sqmi, water_sqmi']['data_year'], gdp_years['farm_output_kusd'], gdp_years['mining_output_kusd'],
                fields['forest_pct, wetland_pct, farm_pct, city_pct, open_pct']['data_year']))
    _COUNTY_DATA[path] = (rows, label)
    return rows, label


def whole(text):
    """A whole number from the data set, or None when the data set has no value."""
    text = (text or '').strip()
    return int(round(float(text))) if text else None


# -------------------------------------------------------------------- main

def is_listed(state_rows):
    """A state gets a board when it has 15 to 100 areas and 9 of 10 or more are named "County"."""
    n = len(state_rows)
    share = sum(1 for row in state_rows if row.get('NAMELSAD', '').endswith(' County')) / n
    return 15 <= n <= 100 and share >= 0.9


def fmt(v):
    s = '%.1f' % v
    return s[:-2] if s.endswith('.0') else s


def build(args):
    counties = load_counties(args.zip, args.state)
    if not counties:
        raise SystemExit('no counties found for state FIPS %s' % args.state)
    n = len(counties)
    state_name = counties[0][0].get('STATE_NAME', args.state)
    state_abbr = counties[0][0].get('STUSPS', '')

    # Longitudes east of the antimeridian (Aleutian Islands) move to the west side.
    geo = []
    for row, rings in counties:
        geo.append([[(x - 360 if x > 0 else x, y) for x, y in ring] for ring in rings])

    lons = [p[0] for rings in geo for ring in rings for p in ring]
    lats = [p[1] for rings in geo for ring in rings for p in ring]
    lon_min, lon_max, lat_min, lat_max = min(lons), max(lons), min(lats), max(lats)
    lat_span = lat_max - lat_min
    project = albers((lon_min + lon_max) / 2, (lat_min + lat_max) / 2,
                     lat_min + lat_span / 6, lat_max - lat_span / 6)
    raw = [[[project(x, y) for x, y in ring] for ring in rings] for rings in geo]
    xs = [p[0] for rings in raw for ring in rings for p in ring]
    ys = [p[1] for rings in raw for ring in rings for p in ring]
    x_min, x_max, y_min, y_max = min(xs), max(xs), min(ys), max(ys)
    scale = BOARD_SIZE / max(x_max - x_min, y_max - y_min)
    width = (x_max - x_min) * scale
    height = (y_max - y_min) * scale
    km_per_unit = EARTH_KM / scale

    def to_board(p):
        return ((p[0] - x_min) * scale, (y_max - p[1]) * scale)

    def to_geo(x, y):
        """Longitude and latitude of a board point."""
        return project.inverse(x / scale + x_min, y_max - y / scale)

    board = [[[to_board(p) for p in ring] for ring in rings] for rings in raw]

    # Links: two counties are neighbors when they share one or more boundary segments.
    edge_owner = defaultdict(set)
    edge_geo = {}
    edge_xy = {}
    for i, rings in enumerate(geo):
        for ri, ring in enumerate(rings):
            for j in range(len(ring) - 1):
                a = (round(ring[j][0], 6), round(ring[j][1], 6))
                b = (round(ring[j + 1][0], 6), round(ring[j + 1][1], 6))
                if a == b:
                    continue
                key = (a, b) if a < b else (b, a)
                edge_owner[key].add(i)
                edge_geo[key] = (ring[j], ring[j + 1])
                edge_xy[key] = (board[i][ri][j], board[i][ri][j + 1])
    shared_km = defaultdict(float)
    for key, owners in edge_owner.items():
        if len(owners) == 2:
            a, b = sorted(owners)
            shared_km[(a, b)] += haversine_km(*edge_geo[key])
    links = {pair: 'land' for pair in shared_km}

    # Check against the Census county adjacency list. Pairs that the list has and the
    # shapes do not have are borders that meet in water: they become water links.
    report = {'territories': n, 'land_links': len(links)}
    if args.adjacency:
        index = {row['GEOID']: i for i, (row, _) in enumerate(counties)}
        census = {}
        with open(args.adjacency, encoding='utf-8', errors='replace') as f:
            next(f)
            for line in f:
                cols = line.rstrip('\n').split('|')
                if len(cols) < 4:
                    continue
                a, b = cols[1], cols[3]
                if a in index and b in index and a != b:
                    pair = tuple(sorted((index[a], index[b])))
                    length = float(cols[4]) if len(cols) > 4 and cols[4].strip() else 0.0
                    census[pair] = max(census.get(pair, 0.0), length)
        only_shapes = sorted(set(links) - set(census))
        only_census = sorted(set(census) - set(links))
        report['census_pairs'] = len(census)
        report['in_both'] = len(set(links) & set(census))
        report['only_in_shapes'] = [(counties[a][0]['NAME'], counties[b][0]['NAME'], round(shared_km[(a, b)], 2))
                                    for a, b in only_shapes]
        report['only_in_census'] = [(counties[a][0]['NAME'], counties[b][0]['NAME'], census[(a, b)])
                                    for a, b in only_census]
        for pair in only_census:
            if census[pair] > 0:
                links[pair] = 'water'

    county_data, data_label = load_county_data(args.county_data) if args.county_data else (None, None)

    # Label points and centroids.
    territories = []
    centroids = []
    all_outer_pts = []
    for i, (row, _) in enumerate(counties):
        rings_geo = geo[i]
        rings_xy = board[i]
        # In a shapefile an outer ring is clockwise (negative area in lon/lat axes).
        outers = [k for k, ring in enumerate(rings_geo) if signed_area(ring) < 0]
        holes = [k for k, ring in enumerate(rings_geo) if signed_area(ring) >= 0]
        if not outers:
            outers, holes = list(range(len(rings_geo))), []
        areas = {k: abs(signed_area(rings_xy[k])) for k in outers}
        main = max(outers, key=lambda k: areas[k])
        main_holes = [k for k in holes if point_in_ring(rings_xy[k][0], rings_xy[main])]
        label, radius = pole_of_inaccessibility([rings_xy[main]] + [rings_xy[k] for k in main_holes], 0.25)
        total = sum(areas.values())
        cx = sum(ring_centroid(rings_xy[k])[0][0] * areas[k] for k in outers) / total
        cy = sum(ring_centroid(rings_xy[k])[0][1] * areas[k] for k in outers) / total
        centroids.append((cx, cy))
        all_outer_pts.append([p for k in outers for p in rings_xy[k][::3]])
        d = ''.join('M' + 'L'.join(fmt(x) + ',' + fmt(y) for x, y in ring[:-1]) + 'Z' for ring in rings_xy)
        aland = float(row.get('ALAND') or 0)
        label_lon, label_lat = to_geo(label[0], label[1])
        territory = {
            'id': row['GEOID'],
            'name': row['NAME'],
            'full': row.get('NAMELSAD', row['NAME']),
            'sqmi': round(aland / 1e6 / (KM_PER_MILE ** 2)),
            'd': d,
            'x': round(label[0], 1),
            'y': round(label[1], 1),
            'r': round(radius, 1),
            'lon': round(label_lon, 5),
            'lat': round(label_lat, 5),
        }
        if county_data is not None:
            # Real county data for the realistic game. None means that the data set has no value.
            facts = county_data.get(row['GEOID'], {})
            territory['pop'] = whole(facts.get('population'))
            territory['inc'] = whole(facts.get('median_household_income'))
            territory['farm'] = whole(facts.get('farm_output_kusd'))
            territory['mine'] = whole(facts.get('mining_output_kusd'))
            territory['res'] = whole(facts.get('resource_output_kusd'))
            territory['water'] = round(float(row.get('AWATER') or 0) / 1e6 / (KM_PER_MILE ** 2))
            # Land cover from satellite data, percent of the land: forest, wetland, farm, city, open.
            cover = [facts.get(key + '_pct', '') for key in ('forest', 'wetland', 'farm', 'city', 'open')]
            territory['lc'] = [round(float(v)) for v in cover] if all(v != '' for v in cover) else None
        territories.append(territory)

    # Sea links: join the parts of the map that no land or water link reaches.
    def neighbor_lists():
        nb = [set() for _ in range(n)]
        for a, b in links:
            nb[a].add(b)
            nb[b].add(a)
        return nb

    nbrs = neighbor_lists()
    sea_added = []
    while True:
        comps = components(range(n), nbrs)
        if len(comps) == 1:
            break
        comps.sort(key=lambda comp: (-len(comp), comp[0]))
        mainland = set(comps[0])
        best = None
        for a in comps[1]:
            for b in mainland:
                for pa in all_outer_pts[a]:
                    for pb in all_outer_pts[b]:
                        dd = (pa[0] - pb[0]) ** 2 + (pa[1] - pb[1]) ** 2
                        if best is None or dd < best[0]:
                            best = (dd, a, b)
        pair = tuple(sorted((best[1], best[2])))
        links[pair] = 'sea'
        sea_added.append((territories[pair[0]]['name'], territories[pair[1]]['name'],
                          round(math.sqrt(best[0]) * km_per_unit / KM_PER_MILE)))
        nbrs = neighbor_lists()
    report['water_links'] = sum(1 for t in links.values() if t == 'water')
    report['sea_links'] = sea_added

    # Regions.
    k = args.regions or max(2, min(9, round(n / 8)))
    k = min(k, max(1, n // 3))
    assign = make_regions(centroids, nbrs, k) if k > 1 else [0] * n
    k = max(assign) + 1
    region_pts = []
    for r in range(k):
        mem = [centroids[i] for i in range(n) if assign[i] == r]
        region_pts.append((sum(p[0] for p in mem) / len(mem), sum(p[1] for p in mem) / len(mem)))
    cxs = [p[0] for p in centroids]
    cys = [p[1] for p in centroids]
    names = name_regions(region_pts, (min(cxs), min(cys), max(cxs), max(cys)))
    # Optional hand-made names: the region that contains the given county gets the name.
    if args.names:
        with open(args.names, encoding='utf-8') as f:
            overrides = json.load(f).get(args.state, {})
        geoids = [row['GEOID'] for row, _ in counties]
        for geoid, label in overrides.items():
            if geoid in geoids:
                names[assign[geoids.index(geoid)]] = label
        if len(set(names)) != len(names):
            raise SystemExit('region names are not all different: %s' % names)
    regions = []
    for r in range(k):
        mem = [i for i in range(n) if assign[i] == r]
        border = [i for i in mem if any(assign[j] != r for j in nbrs[i])]
        # More territories and more border territories make a region harder to hold.
        bonus = max(1, round(0.4 * len(mem) + 0.4 * len(border)))
        regions.append({'name': names[r], 'bonus': bonus, 'size': len(mem), 'borders': len(border),
                        'x': round(region_pts[r][0], 1), 'y': round(region_pts[r][1], 1)})
    for i, t in enumerate(territories):
        t['region'] = assign[i]

    # Line work: the coast and state line, county lines, region lines.
    def seg_path(keys):
        return ''.join('M%s,%sL%s,%s' % (fmt(edge_xy[key][0][0]), fmt(edge_xy[key][0][1]),
                                         fmt(edge_xy[key][1][0]), fmt(edge_xy[key][1][1])) for key in keys)

    outline, region_lines = [], []
    for key in sorted(edge_owner):
        owners = sorted(edge_owner[key])
        if len(owners) == 1:
            outline.append(key)
        elif len(owners) == 2 and assign[owners[0]] != assign[owners[1]]:
            region_lines.append(key)

    # Graticule: one line for each whole degree, with its label.
    step = 1 if max(lon_max - lon_min, lat_span) <= 12 else (2 if max(lon_max - lon_min, lat_span) <= 24 else 5)
    pad = 60.0

    def clipped(points):
        return [p for p in points if -pad <= p[0] <= width + pad and -pad <= p[1] <= height + pad]

    graticule = []
    lon = math.ceil((lon_min - 1) / step) * step
    while lon <= lon_max + 1:
        pts = clipped([to_board(project(lon, lat_min - 1.5 + 0.1 * s)) for s in range(int((lat_span + 3) / 0.1) + 1)])
        if len(pts) > 1:
            graticule.append({'d': 'M' + 'L'.join(fmt(x) + ',' + fmt(y) for x, y in pts),
                              'label': '%d°%s' % (abs(lon), 'W' if lon < 0 else 'E'),
                              'x': round(min(pts, key=lambda p: abs(p[1] - (height + 26)))[0], 1),
                              'y': round(height + 26, 1), 'axis': 'lon'})
        lon += step
    lat = math.ceil((lat_min - 1) / step) * step
    while lat <= lat_max + 1:
        pts = clipped([to_board(project(lon_min - 1.5 + 0.1 * s, lat))
                       for s in range(int((lon_max - lon_min + 3) / 0.1) + 1)])
        if len(pts) > 1:
            graticule.append({'d': 'M' + 'L'.join(fmt(x) + ',' + fmt(y) for x, y in pts),
                              'label': '%d°%s' % (abs(lat), 'N' if lat >= 0 else 'S'),
                              'x': -26.0,
                              'y': round(min(pts, key=lambda p: abs(p[0] + 26))[1], 1), 'axis': 'lat'})
        lat += step

    data = {
        'id': args.state,
        'name': state_name,
        'abbr': state_abbr,
        'unit': 'county',
        'source': args.source,
        'width': round(width, 1),
        'height': round(height, 1),
        'milesPerUnit': round(km_per_unit / KM_PER_MILE, 4),
        'territories': territories,
        'links': [[a, b, kind] for (a, b), kind in sorted(links.items())],
        'regions': regions,
        'outline': seg_path(outline),
        'regionLines': seg_path(region_lines),
        'graticule': graticule,
    }
    if county_data is not None:
        data['data'] = {'source': data_label}
        report['county_data'] = {key: sum(1 for t in territories if t[key] is not None) for key in ('pop', 'inc', 'res')}
    # The numbers of the map projection, so that the page can put a satellite image below the counties.
    data['proj'] = {'lon0': (lon_min + lon_max) / 2, 'lat0': (lat_min + lat_max) / 2,
                    'lat1': lat_min + lat_span / 6, 'lat2': lat_max - lat_span / 6,
                    'xMin': x_min, 'yMax': y_max, 'scale': scale}
    sat = satellite_request(to_geo, width, height, SAT_LONG_SIDE_FOR.get(args.state, SAT_LONG_SIDE))
    report['satellite'] = dict(sat, url=satellite_url(sat))
    if args.satellite:
        image = os.path.join(args.satellite, '%s.jpg' % args.state)
        if os.path.exists(image):
            size = jpeg_size(image)
            if size != (sat['w'], sat['h']):
                raise SystemExit('%s is %d x %d pixels, the board needs %d x %d' % (image, size[0], size[1], sat['w'], sat['h']))
            data['sat'] = dict(sat, file='boards/sat/%s.jpg' % args.state, source=SAT_SOURCE)
    report['regions'] = [(r['name'], r['size'], r['borders'], r['bonus']) for r in regions]
    report['smallest_label_radius'] = sorted((t['r'], t['name']) for t in territories)[:5]
    report['bad_label_points'] = [t['name'] for t in territories if t['r'] <= 0]
    report['degree'] = (min(len(s) for s in nbrs), max(len(s) for s in nbrs))
    return data, report


def write_board(args, data):
    text = json.dumps(data, separators=(',', ':'), ensure_ascii=False)
    with open(args.out, 'w', encoding='utf-8', newline='\n') as f:
        f.write('(function(g){(g.COUNTY_LINES_BOARDS=g.COUNTY_LINES_BOARDS||{})[%s]=%s;})'
                '(typeof window!=="undefined"?window:globalThis);\n' % (json.dumps(args.state), text))
    return len(text.encode('utf-8'))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--zip', required=True)
    ap.add_argument('--state', required=True, help='state FIPS code, for example 12 for Florida, or "all"')
    ap.add_argument('--adjacency')
    ap.add_argument('--names', help='JSON file with hand-made region names')
    ap.add_argument('--county-data', help='CSV file from tools/build_county_data.py: real county data for the realistic game')
    ap.add_argument('--satellite', help='folder with one satellite image for each board, <state FIPS>.jpg (docs/boards/sat)')
    ap.add_argument('--satellite-urls', action='store_true',
                    help='with --state all: print the download address of the satellite image for each board, and write no board')
    ap.add_argument('--regions', type=int, default=0)
    ap.add_argument('--out', help='output file, or output directory when --state is "all"')
    ap.add_argument('--source', default='US Census Bureau, 2025 cartographic boundary file, counties, 1:5,000,000')
    args = ap.parse_args()

    if args.state != 'all':
        data, report = build(args)
        if args.out:
            report['bytes'] = write_board(args, data)
        json.dump(report, sys.stdout, indent=1, ensure_ascii=False)
        sys.stdout.write('\n')
        return

    # All states: write a board for each state that the game can use as it is, and an index file.
    # A state is in the index when it has 15 to 100 areas and 9 of 10 or more are named "County".
    rows, _ = load_archive(args.zip)
    out_dir = args.out
    index = []
    print('fips st areas listed land water sea notInCensus censusOnly>0 minLabelRadius')
    for fips in sorted(set(row['STATEFP'] for row in rows)):
        args.state = fips
        args.out = None
        state_rows = [row for row in rows if row['STATEFP'] == fips]
        n = len(state_rows)
        listed = is_listed(state_rows)
        if not listed:
            print('%s %s %d no' % (fips, state_rows[0].get('STUSPS', ''), n))
            continue
        data, report = build(args)
        if args.satellite_urls:
            print('%s.jpg %s' % (fips, report['satellite']['url']))
            continue
        args.out = '%s/%s.js' % (out_dir, fips)
        size = write_board(args, data)
        index.append({'id': fips, 'name': data['name'], 'abbr': data['abbr'], 'count': n,
                      'regions': len(data['regions']), 'file': 'boards/%s.js' % fips})
        print('%s %s %d yes %d %d %d %d %d %s %d' % (
            fips, data['abbr'], n, report['land_links'], report['water_links'], len(report['sea_links']),
            len(report.get('only_in_shapes', [])),
            sum(1 for x in report.get('only_in_census', []) if x[2] > 0),
            report['smallest_label_radius'][0][0], size))
    if args.satellite_urls:
        return
    index.sort(key=lambda b: b['name'])
    with open('%s/index.js' % out_dir, 'w', encoding='utf-8', newline='\n') as f:
        f.write('(function(g){g.COUNTY_LINES_INDEX=%s;})(typeof window!=="undefined"?window:globalThis);\n'
                % json.dumps(index, separators=(',', ':'), ensure_ascii=False))
    print('index: %d boards' % len(index))


if __name__ == '__main__':
    main()
