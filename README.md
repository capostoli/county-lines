# County Lines

A board game of area control on real maps. Each board is one US state. Each territory is one county, with its real shape and its real neighbors. The game is in the style of Risk.

**Play:** https://capostoli.github.io/county-lines/

The game opens on Florida (67 counties) with one person against two computer players. Select a different state in **New game**.

The game has two sets of rules. Select one with **Rules** in **New game**:

- **Classic:** all counties are equal.
- **Realistic:** the real population, income, resources, land area and land cover of each county change the game.

## How to play

1. **Reinforce.** You get 1 army for each 3 counties that you hold (3 armies minimum), plus the bonus of each region that you hold fully. Place the armies on your counties.
2. **Attack.** Select one of your counties with 2 or more armies, then a rival county next to it. The attacker rolls a maximum of 3 dice and the defender a maximum of 2. The highest dice are compared in pairs. The lower die of a pair loses 1 army. The defender wins a tie.
3. **Fortify.** Move armies one time between two of your counties that a path through your counties connects. Then your turn ends.

You win when you hold the number of counties that the game goal gives, or when you are the last player. A game has 2 to 5 players. Each player is a person at the same screen or the computer.

## Satellite map

The map opens with a real satellite and aerial image of the state below the county lines. A color band along the inner side of each county line shows the owner of the county. The buttons **Satellite** and **Drawn** at the top of the map change between the image and the drawn map. The rules are the same with the two map styles.

- The images are from The National Map of the US Geological Survey (service `USGSImageryOnly`, credit "USDA, USGS The National Map: Orthoimagery", data refreshed June 2024). Each board has one image file in `docs/boards/sat/`.
- The source image is a plain grid of longitude and latitude. The page draws it again in the map projection of the board (`docs/geo.js`), so that the image and the county lines agree.
- The source has no picture of the sea, and no picture of some closed military areas (for example in south Nevada and near Pensacola in Florida). The map shows the sea in one dark color and those areas in one dark land color.

## Realistic rules

The Realistic setting uses five real facts about each county. The classic rules stay in force for all that this section does not change.

| Real fact | Effect in the game | Reason |
|---|---|---|
| Population | People points, 1 to 4. A county starts with 1 army for each people point. | People are the source of soldiers. |
| Median household income | Wealth points, 0 to 2. | Money pays for armies. |
| Access to resources: the yearly output of farms, forests, fisheries, mines and wells, and the water area | Resource points, 0 to 2. | Food, fuel and ports supply armies. |
| Land area | An attack on a large county uses 2 dice at most (3 in the classic game). | Distance helps the defender. |
| Land cover from satellite data: the share of forest, wetland, farm land, city land and open land | Rough terrain: an attack on a county that is mostly forest and wetland uses 2 dice at most. | Forest and swamp help the defender. |

**County value.** The value of a county is the sum of its people, wealth and resource points: 1 to 8 points. You get 1 army in each turn for each 10 value points that you hold (3 armies minimum), plus the region bonuses.

**Scales.** Each scale compares a county with the median county of the same state.

| Points | Rule |
|---|---|
| People | Below 1/2 of the median population: 1. Below 2 times: 2. Below 8 times: 3. 8 times or more: 4. |
| Wealth | Income below 0.9 times the median: 0. 1.1 times or more: 2. Between them: 1. |
| Resources | Output of 2 times the median or more: 1. 8 times or more: 2. Water on 1/3 or more of the county area: 1 more. Maximum 2. |
| Large county | Land area of 1.5 times the median or more. |
| Rough terrain | Forest plus wetland is 67% or more of the land of the county. This scale does not use the median: it is the same in all states. |

The map shows a large county and rough terrain with a line texture. A county that is large and rough has the same limit of 2 dice. Of the 2,001 counties, 329 are large, 382 are rough terrain, and 625 are one or the two.

**Deal.** The counties are put in order of value and cut into bands of one county for each player. Each player gets one county of each band, thus all players start with almost the same total value. Then each player gets armies up to the same total.

**Why one large county does not decide the game.** Miami-Dade County has 349 times the population of Liberty County, and it is worth 8 points against 1 point. On each board the best county is worth 2.4 average counties or less, and it has 1.8% to 13.5% of the value of the board. In 2,040 test games with 3 computer players, the player who got the best county at the deal won 33.0% of the games. An even game gives 33.3%. The numbers are in `research/balance_report.txt`.

Point at a county to see its data and its points. The **Value** button colors the map by county value. The **Land** button colors the map by land type: forest and wetland, farm, city, or open land.

## Boards

34 states have a board:

Alabama, Arizona, Arkansas, California, Colorado, Florida, Idaho, Indiana, Iowa, Maine, Maryland, Michigan, Minnesota, Mississippi, Montana, Nebraska, Nevada, New Jersey, New Mexico, New York, North Carolina, North Dakota, Ohio, Oklahoma, Oregon, Pennsylvania, South Carolina, South Dakota, Tennessee, Utah, Washington, West Virginia, Wisconsin, Wyoming.

A state has a board if it has 15 to 100 areas and 9 of 10 or more are named "County". Texas (254) and Georgia (159) have too many counties for the game as it is. Louisiana and Alaska do not use the word "County".

## How a board is made

`tools/build_board.py` reads two public files from the US Census Bureau and writes one data file for each state.

| Step | Method |
|---|---|
| Shapes | County polygons from the 2025 cartographic boundary file (1:5,000,000), drawn with an Albers equal-area projection. |
| Links | Two counties are neighbors if they share one or more boundary segments. |
| Water links | A pair that the Census neighbor list gives with a border length above 0, and that shares no land border, gets a water link. |
| Check | Each link from the shapes must be in the Census neighbor list. For all 34 boards, no link is missing from the list. |
| Regions | Counties are grouped by position (k-means on county centers), then repaired so that each region is one connected piece. |
| Bonus | `0.4 x counties + 0.4 x border counties`, rounded. This is a first estimate. |
| Satellite image | One image for each board from USGS The National Map, with the same longitude and latitude box as the board and its margin. The board file gives the box and the numbers of the map projection. |
| County data | Population, median household income, resource output, water area and land cover of each county, from `research/county_data.csv`. `tools/build_county_data.py` makes this file from public files of the US Census Bureau, the US Bureau of Economic Analysis and the USDA National Agricultural Statistics Service. `research/README.md` gives the sources, the data years and the limits. |

The regions are calculated groups. They are not official regions. The 8 Florida region names are from a hand-made file, `tools/region_names.json`. The other states use compass names.

## Build the boards again

You need Python 3 and Node.js. No packages are necessary.

```sh
mkdir -p data/census_boundaries data/census_adjacency
curl -o data/census_boundaries/cb_2025_us_county_5m.zip https://www2.census.gov/geo/tiger/GENZ2025/shp/cb_2025_us_county_5m.zip
curl -o data/census_adjacency/county_adjacency2025.txt https://www2.census.gov/geo/docs/reference/county_adjacency/county_adjacency2025.txt

python -I tools/build_board.py --zip data/census_boundaries/cb_2025_us_county_5m.zip --state all \
  --adjacency data/census_adjacency/county_adjacency2025.txt --names tools/region_names.json \
  --county-data research/county_data.csv --out docs/boards
```

For one state, give its FIPS code and an output file, for example `--state 12 --out docs/boards/12.js` for Florida.

The county data set `research/county_data.csv` is in the repository. `research/README.md` gives the commands to make it again from the source files.

The satellite images are in the repository (`docs/boards/sat/`, 34 files, 27,934,976 bytes). To get them again, print the address of each image, download each file, then build the boards with the image folder:

```sh
python -I tools/build_board.py --zip data/census_boundaries/cb_2025_us_county_5m.zip --state all \
  --adjacency data/census_adjacency/county_adjacency2025.txt --names tools/region_names.json --satellite-urls
# download each address to docs/boards/sat/<state FIPS>.jpg, then add this option to the board command:
#   --satellite docs/boards/sat
```

The board tool stops if an image does not have the pixel size that the board needs.

## Checks

```sh
node tools/test_engine.js docs/boards/[0-9]*.js
```

The script checks the data of each board, the rules of the two rule sets, and the satellite map (the projection, each image file, and the position of the image on the board). On each board it plays 200 complete classic games and 200 complete realistic games between computer players. It also compares the classic game with a fingerprint (`tools/classic_baseline.json`) that was made before the Realistic setting was added, to show that the classic game did not change. The result of the last run is in `test_all_boards.log`.

```sh
node tools/balance_report.js 60 docs/boards/[0-9]*.js
```

This script prints the balance numbers of the realistic game. The result of the last run is in `research/balance_report.txt`.

## Files

| Path | Contents |
|---|---|
| `docs/` | The game site. GitHub Pages serves this folder. |
| `docs/engine.js` | The rules and the computer player. No page code. |
| `docs/ui.js`, `docs/index.html` | The page. |
| `docs/geo.js` | The map projection of a board and the fit of the satellite image. No page code. |
| `docs/boards/sat/` | One satellite image for each board. |
| `docs/boards/` | One data file for each state, and `index.js`, the list of boards. |
| `tools/build_board.py` | Makes the boards from the Census files and the county data set. |
| `tools/build_county_data.py` | Makes the county data set from the source files. |
| `tools/test_engine.js` | The checks. |
| `tools/classic_digest.js`, `tools/classic_baseline.json` | The fingerprint of the classic game. |
| `tools/balance_report.js` | Balance numbers of the realistic game. |
| `research/` | The county data set, its sources, a report on Florida, and the balance numbers. |
| `HANDOFF.md` | Status, evidence, deviations and open items. |
| `LICENSE` | The MIT License. |

To play from a local copy, run `python -m http.server 4173 --directory docs --bind 127.0.0.1` and open `http://localhost:4173`.

## Data

County boundaries, the county neighbor list, population and income are from the US Census Bureau. Resource output is from the US Bureau of Economic Analysis. Land cover is from the Cropland Data Layer of the USDA National Agricultural Statistics Service. The satellite and aerial images are from USDA and USGS, The National Map: Orthoimagery. These agencies do not endorse or certify this game.

## License

MIT License. See `LICENSE`.
