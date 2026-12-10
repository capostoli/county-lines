# County Lines

A board game of area control on real maps. Each board is one US state. Each territory is one county, with its real shape and its real neighbors. The game is in the style of Risk.

**Play:** https://capostoli.github.io/county-lines/

The game opens on Florida (67 counties) with one person against two computer players. Select a different state in **New game**.

## How to play

1. **Reinforce.** You get 1 army for each 3 counties that you hold (3 armies minimum), plus the bonus of each region that you hold fully. Place the armies on your counties.
2. **Attack.** Select one of your counties with 2 or more armies, then a rival county next to it. The attacker rolls a maximum of 3 dice and the defender a maximum of 2. The highest dice are compared in pairs. The lower die of a pair loses 1 army. The defender wins a tie.
3. **Fortify.** Move armies one time between two of your counties that a path through your counties connects. Then your turn ends.

You win when you hold the number of counties that the game goal gives, or when you are the last player. A game has 2 to 5 players. Each player is a person at the same screen or the computer.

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

The regions are calculated groups. They are not official regions. The 8 Florida region names are from a hand-made file, `tools/region_names.json`. The other states use compass names.

## Build the boards again

You need Python 3 and Node.js. No packages are necessary.

```sh
mkdir -p data/census_boundaries data/census_adjacency
curl -o data/census_boundaries/cb_2025_us_county_5m.zip https://www2.census.gov/geo/tiger/GENZ2025/shp/cb_2025_us_county_5m.zip
curl -o data/census_adjacency/county_adjacency2025.txt https://www2.census.gov/geo/docs/reference/county_adjacency/county_adjacency2025.txt

python -I tools/build_board.py --zip data/census_boundaries/cb_2025_us_county_5m.zip --state all \
  --adjacency data/census_adjacency/county_adjacency2025.txt --names tools/region_names.json --out docs/boards
```

For one state, give its FIPS code and an output file, for example `--state 12 --out docs/boards/12.js` for Florida.

## Checks

```sh
node tools/test_engine.js docs/boards/[0-9]*.js
```

The script checks the data of each board and the rules, and plays 200 complete games between computer players on each board. The result of the last run is in `test_all_boards.log`.

## Files

| Path | Contents |
|---|---|
| `docs/` | The game site. GitHub Pages serves this folder. |
| `docs/engine.js` | The rules and the computer player. No page code. |
| `docs/ui.js`, `docs/index.html` | The page. |
| `docs/boards/` | One data file for each state, and `index.js`, the list of boards. |
| `tools/build_board.py` | Makes the boards from the Census files. |
| `tools/test_engine.js` | The checks. |
| `HANDOFF.md` | Status, evidence, deviations and open items. |
| `LICENSE` | The MIT License. |

To play from a local copy, run `python -m http.server 4173 --directory docs --bind 127.0.0.1` and open `http://localhost:4173`.

## Data

County boundaries and the county neighbor list are from the US Census Bureau. The Census Bureau does not endorse or certify this game.

## License

MIT License. See `LICENSE`.
