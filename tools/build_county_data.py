"""Make the county data set for the Realistic setting: one row for each county on a board.

Input files are downloaded data. The script reads them as data only, and the archive is
not extracted. Run with the isolated flag:

  python -I tools/build_county_data.py \
      --zip data/census_boundaries/cb_2025_us_county_5m.zip \
      --population data/census_population/co-est2025-alldata.csv \
      --income data/census_saipe/est25all.txt \
      --gdp data/bea_cagdp2/CAGDP2.zip \
      --landcover data/usda_nass_cdl/County_Pixel_Count.zip \
      --downloaded 2026-12-10 \
      --out research/county_data.csv

Output: the CSV file, and sources.json in the same folder (source, file, data year, size and
SHA-256 of each input file). The script prints the coverage of each field.

The script uses only the Python standard library.
"""
import argparse
import csv
import hashlib
import io
import json
import os
import re
import sys
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_board  # noqa: E402  (the shapefile reader and the rule that lists a state)

SQM_PER_SQMI = 1609.344 ** 2

GDP_LINES = {
    'All industry total': 'gdp',
    'Agriculture, forestry, fishing and hunting': 'farm',
    'Mining, quarrying, and oil and gas extraction': 'mining',
    'Natural resources and mining': 'resource',
}


# Land cover groups of the USDA NASS Cropland Data Layer, by category code. A category that is
# not in this list is a crop: it goes to the group "farm".
LANDCOVER_GROUPS = {
    'forest': {63, 141, 142, 143},
    'wetland': {87, 190, 195},
    'city': {82, 121, 122, 123, 124},
    'open': {64, 65, 112, 131, 152, 176},   # shrubland, barren land, ice and snow, grass and pasture
    'water': {83, 111},
    'nodata': {81, 88},
}
LAND_GROUPS = ('forest', 'wetland', 'farm', 'city', 'open')


def landcover_group(code):
    for name, codes in LANDCOVER_GROUPS.items():
        if code in codes:
            return name
    return 'farm'


def read_landcover(path):
    """USDA NASS Cropland Data Layer, acres of each land cover category in each county.
    The archive has one table for each year: the newest year is used.
    Returns ({geoid: {group: acres}}, data year, the name of the archive member)."""
    with zipfile.ZipFile(path) as z:
        years = {}
        for name in z.namelist():
            m = re.match(r'^CDL_Cnty_Acres_(\d{4})\.csv$', name)
            if m:
                years[int(m.group(1))] = name
        if not years:
            raise SystemExit('no CDL_Cnty_Acres_<year>.csv file in %s' % path)
        year = max(years)
        text = z.read(years[year]).decode('latin-1')
    reader = csv.reader(io.StringIO(text))
    header = next(reader)
    fips_col = [i for i, c in enumerate(header) if c.strip().lower() == 'fips']
    if len(fips_col) != 1:
        raise SystemExit('expected one FIPS column in %s' % years[year])
    cats = []
    for i, c in enumerate(header):
        m = re.match(r'^(?:Category_)?(\d{3})(?:_|$)', c.strip())
        if m:
            cats.append((i, landcover_group(int(m.group(1)))))
    if len(cats) < 100:
        raise SystemExit('expected 100 or more category columns in %s, found %d' % (years[year], len(cats)))
    out = {}
    for row in reader:
        if len(row) < len(header):
            continue
        acres = {name: 0.0 for name in list(LANDCOVER_GROUPS) + ['farm']}
        for i, name in cats:
            cell = row[i].strip()
            if cell:
                acres[name] += float(cell)
        out[row[fips_col[0]].strip().zfill(5)] = acres
    return out, year, years[year]


def file_facts(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            h.update(block)
    return {'file': os.path.basename(path), 'bytes': os.path.getsize(path), 'sha256': h.hexdigest()}


def board_counties(zip_path):
    """The counties of each state that has a board, from the boundary archive."""
    rows, _ = build_board.load_archive(zip_path)
    by_state = {}
    for row in rows:
        by_state.setdefault(row['STATEFP'], []).append(row)
    out = {}
    for fips in sorted(by_state):
        if not build_board.is_listed(by_state[fips]):
            continue
        for row in by_state[fips]:
            out[row['GEOID']] = {
                'geoid': row['GEOID'],
                'state': row.get('STUSPS', ''),
                'county': row.get('NAMELSAD', row['NAME']),
                'land_sqmi': round(float(row.get('ALAND') or 0) / SQM_PER_SQMI, 1),
                'water_sqmi': round(float(row.get('AWATER') or 0) / SQM_PER_SQMI, 1),
            }
    return out


def read_population(path):
    """Census county population estimates. Returns ({geoid: people}, data year)."""
    with open(path, encoding='latin-1', newline='') as f:
        reader = csv.DictReader(f)
        years = sorted(int(m.group(1)) for m in (re.match(r'^POPESTIMATE(\d{4})$', c) for c in reader.fieldnames) if m)
        if not years:
            raise SystemExit('no POPESTIMATE column in %s' % path)
        year = years[-1]
        col = 'POPESTIMATE%d' % year
        out = {}
        for row in reader:
            if row['SUMLEV'] != '050':
                continue
            text = row[col].strip()
            if text.isdigit():
                out[row['STATE'].zfill(2) + row['COUNTY'].zfill(3)] = int(text)
    return out, year


def read_income(path):
    """Census SAIPE state and county file with fixed columns.
    Layout: positions 1-2 state FIPS, 4-6 county FIPS, 134-139 median household income,
    243-264 a tag with the file name. Returns ({geoid: dollars}, data year)."""
    out = {}
    year = None
    with open(path, encoding='latin-1') as f:
        for line in f:
            if len(line) < 139:
                continue
            state = line[0:2].strip().zfill(2)
            county = line[3:6].strip()
            if year is None:
                m = re.search(r'est(\d{2})', line[242:264], re.I)
                if m:
                    year = 2000 + int(m.group(1))
            if not county.isdigit() or int(county) == 0:
                continue
            text = line[133:139].strip().replace(',', '')
            if text.isdigit():
                out[state + county.zfill(3)] = int(text)
    return out, year


def read_gdp(path):
    """BEA table CAGDP2 (GDP by county and industry, thousands of dollars).
    Returns ({line name: {year: {geoid: number, or the mark that BEA gives in place of a number}}},
    the years in the table, the unit, the name of the archive member)."""
    with zipfile.ZipFile(path) as z:
        names = [n for n in z.namelist() if re.search(r'ALL_AREAS.*\.csv$', n, re.I)]
        if len(names) != 1:
            raise SystemExit('expected one ALL_AREAS csv file in %s, found %s' % (path, names))
        text = z.read(names[0]).decode('latin-1')
    reader = csv.reader(io.StringIO(text))
    header = next(reader)
    year_cols = sorted((int(c), i) for i, c in enumerate(header) if c.strip().isdigit())
    i_fips, i_desc, i_unit = header.index('GeoFIPS'), header.index('Description'), header.index('Unit')
    table = {name: {year: {} for year, _ in year_cols} for name in GDP_LINES.values()}
    units = set()
    for row in reader:
        if len(row) <= year_cols[-1][1]:
            continue
        fips = row[i_fips].replace('"', '').strip()
        name = GDP_LINES.get(row[i_desc].strip())
        if name is None or not re.match(r'^\d{5}$', fips) or fips.endswith('000'):
            continue
        units.add(row[i_unit].strip())
        for year, col in year_cols:
            cell = row[col].strip()
            try:
                table[name][year][fips] = float(cell)
            except ValueError:
                table[name][year][fips] = cell
    if len(units) != 1:
        raise SystemExit('expected one unit in the GDP table, found %s' % sorted(units))
    return table, [year for year, _ in year_cols], units.pop(), names[0]


def newest_complete_year(by_year, geoids):
    """The newest year in which each county in geoids has a number. BEA hides some values
    (mark "(D)") to protect the data of one company. The pattern is different in each year."""
    for year in sorted(by_year, reverse=True):
        if all(isinstance(by_year[year].get(g), float) for g in geoids):
            return year
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--zip', required=True)
    ap.add_argument('--population', required=True)
    ap.add_argument('--income', required=True)
    ap.add_argument('--gdp', required=True)
    ap.add_argument('--landcover', required=True)
    ap.add_argument('--downloaded', required=True, help='the date of the downloads, for example 2026-12-10')
    ap.add_argument('--out', required=True)
    args = ap.parse_args()

    counties = board_counties(args.zip)
    pop, pop_year = read_population(args.population)
    inc, inc_year = read_income(args.income)
    cover, cover_year, cover_member = read_landcover(args.landcover)
    table, gdp_years, gdp_unit, gdp_member = read_gdp(args.gdp)
    if gdp_unit != 'Thousands of dollars':
        raise SystemExit('the GDP unit is "%s", not thousands of dollars' % gdp_unit)
    # Each line comes from one year for all counties, so that the counties compare correctly.
    line_year = {name: newest_complete_year(table[name], counties) for name in ('gdp', 'farm', 'mining', 'resource')}
    newest = gdp_years[-1]
    print('BEA table years: %d to %d' % (gdp_years[0], newest))
    for name in ('gdp', 'farm', 'mining', 'resource'):
        shown = [(year, sum(1 for g in counties if isinstance(table[name][year].get(g), float))) for year in gdp_years[-4:]]
        print('BEA line %-8s newest year with a number for all %d counties: %s. Counties with a number: %s'
              % (name, len(counties), line_year[name], ', '.join('%d: %d' % ys for ys in shown)))
    for name in ('gdp', 'farm', 'mining'):
        if line_year[name] is None:
            raise SystemExit('no year has a number for each county in the line "%s"' % name)

    fields = ['geoid', 'state', 'county', 'land_sqmi', 'water_sqmi', 'population', 'median_household_income',
              'resource_output_kusd', 'farm_output_kusd', 'mining_output_kusd', 'gdp_kusd',
              'forest_pct', 'wetland_pct', 'farm_pct', 'city_pct', 'open_pct', 'notes']
    missing = {'population': [], 'median_household_income': [], 'resource_output_kusd': [], 'forest_pct': []}
    cover_ratio = []
    hidden = {'farm': 0, 'mining': 0}
    rows = []
    for geoid in sorted(counties):
        c = dict(counties[geoid])
        notes = []
        c['population'] = pop.get(geoid)
        c['median_household_income'] = inc.get(geoid)
        c['gdp_kusd'] = table['gdp'][line_year['gdp']][geoid]
        c['farm_output_kusd'] = table['farm'][line_year['farm']][geoid]
        c['mining_output_kusd'] = table['mining'][line_year['mining']][geoid]
        # Resource output: the farm line plus the mining line. This is the BEA group
        # "Natural resources and mining". BEA does not show the group for each county in one year.
        c['resource_output_kusd'] = c['farm_output_kusd'] + c['mining_output_kusd']
        # Land cover: the share of each group in the mapped land of the county (open water is not land).
        acres = cover.get(geoid)
        land = sum(acres[name] for name in LAND_GROUPS) if acres else 0.0
        for name in LAND_GROUPS:
            c[name + '_pct'] = round(100 * acres[name] / land, 1) if land > 0 else None
        if land > 0:
            cover_ratio.append(land / 640.0 / c['land_sqmi'])
            if acres['nodata'] > 0.001 * land:
                notes.append('land cover has no data for %.1f%% of the county' % (100 * acres['nodata'] / land))
        for name in ('farm', 'mining'):
            if not isinstance(table[name][newest].get(geoid), float):
                hidden[name] += 1
                notes.append('BEA gives %s and no number for the %s line in %d' % (table[name][newest].get(geoid), name, newest))
        for key in missing:
            if c[key] is None:
                missing[key].append('%s %s (%s)' % (geoid, c['county'], c['state']))
        c['notes'] = '; '.join(notes)
        rows.append(c)

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, 'w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=fields, lineterminator='\n')
        w.writeheader()
        for c in rows:
            w.writerow({k: ('' if c[k] is None else ('%d' % c[k] if isinstance(c[k], float) and k.endswith('_kusd') else c[k])) for k in fields})

    def source(path, **more):
        facts = file_facts(path)
        facts['downloaded'] = args.downloaded
        facts.update(more)
        return facts

    sources = {
        'counties': len(rows),
        'fields': {
            'land_sqmi, water_sqmi': source(
                args.zip, publisher='US Census Bureau', data_year=2025,
                title='Cartographic boundary file, counties, 1:5,000,000, fields ALAND and AWATER',
                address='https://www2.census.gov/geo/tiger/GENZ2025/shp/cb_2025_us_county_5m.zip'),
            'population': source(
                args.population, publisher='US Census Bureau', data_year=pop_year,
                title='Vintage %d county population estimates, resident population on July 1' % pop_year,
                address='https://www2.census.gov/programs-surveys/popest/datasets/2020-%d/counties/totals/%s'
                        % (pop_year, os.path.basename(args.population))),
            'median_household_income': source(
                args.income, publisher='US Census Bureau', data_year=inc_year,
                title='Small Area Income and Poverty Estimates (SAIPE), median household income',
                address='https://www2.census.gov/programs-surveys/saipe/datasets/%d/%d-state-and-county/%s'
                        % (inc_year, inc_year, os.path.basename(args.income))),
            'resource_output_kusd, farm_output_kusd, mining_output_kusd, gdp_kusd': source(
                args.gdp, publisher='US Bureau of Economic Analysis', member=gdp_member,
                data_year={'farm_output_kusd': line_year['farm'], 'mining_output_kusd': line_year['mining'],
                           'gdp_kusd': line_year['gdp']},
                title='Table CAGDP2, gross domestic product by county and industry, current dollars, thousands of dollars. '
                      'Lines: "Agriculture, forestry, fishing and hunting" (farm), "Mining, quarrying, and oil and gas '
                      'extraction" (mining), "All industry total" (gdp). resource_output_kusd is farm plus mining. '
                      'Each line is from the newest year in which each county on a board has a number.',
                address='https://apps.bea.gov/regional/zip/%s' % os.path.basename(args.gdp)),
            'forest_pct, wetland_pct, farm_pct, city_pct, open_pct': source(
                args.landcover, publisher='USDA National Agricultural Statistics Service', data_year=cover_year,
                member=cover_member,
                title='Cropland Data Layer, acres of each land cover category in each county, from satellite images. '
                      'The values are raw pixel counts, not official acreage estimates. Each field is the share of '
                      'a group of categories in the mapped land of the county (open water is not land).',
                groups={name: sorted(codes) for name, codes in LANDCOVER_GROUPS.items()},
                address='https://www.nass.usda.gov/sites/default/files/Research_and_Science/Cropland/docs/%s'
                        % os.path.basename(args.landcover)),
        },
    }
    with open(os.path.join(os.path.dirname(os.path.abspath(args.out)), 'sources.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(sources, f, indent=1)
        f.write('\n')

    print('counties on boards: %d' % len(rows))
    print('data years: population %s, income %s, GDP total %s, farm line %s, mining line %s, land cover %s'
          % (pop_year, inc_year, line_year['gdp'], line_year['farm'], line_year['mining'], cover_year))
    cover_ratio.sort()
    print('land cover: mapped land divided by Census land area: lowest %.3f, median %.3f, highest %.3f'
          % (cover_ratio[0], cover_ratio[len(cover_ratio) // 2], cover_ratio[-1]))
    for key in ('population', 'median_household_income', 'resource_output_kusd', 'forest_pct'):
        print('%s: %d of %d counties have a value' % (key, len(rows) - len(missing[key]), len(rows)))
        for line in missing[key]:
            print('  no value: ' + line)
    print('counties with no number in %d: farm line %d, mining line %d' % (newest, hidden['farm'], hidden['mining']))
    low = [c for c in rows if c['resource_output_kusd'] <= 0]
    print('counties with a resource output of zero or less: %d' % len(low))


if __name__ == '__main__':
    main()
