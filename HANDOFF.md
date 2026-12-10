# County Lines: handoff

Date: 2026-12-10. Task: a Risk-style board game on a real map of Florida, a test of the same method on other states, and a public GitHub repository with GitHub Pages.

## Done

- `tools/build_board.py` makes a board from Census county boundaries: map shapes, links between neighbor counties, regions, region bonuses, label points, graticule, scale.
- `docs/engine.js` has the rules and a computer player. It has no page code, thus Node can test it.
- `docs/index.html` and `docs/ui.js` are the page: map, turn column, players, regions, log, new game dialog, zoom, light and dark theme, saved game.
- `docs/boards/12.js` is the Florida board: 67 counties, 143 links, 8 regions.
- `docs/boards/` has 34 state boards from the same script. `docs/boards/index.js` is the list. The page loads a board file when a game needs it.
- The site folder has the name `docs` because GitHub Pages can serve a `docs` folder from a branch. `docs/.nojekyll` tells GitHub Pages to serve the files as they are.

## GitHub

- Repository: https://github.com/capostoli/county-lines, public, made on 2026-12-10.
- Site: https://capostoli.github.io/county-lines/ (GitHub Pages, branch `main`, folder `/docs`), live on 2026-12-10.
- The repository and the Pages setting were made in a browser with the owner's sign-in. The GitHub CLI is not installed on the computer that did the work.
- The commits use the GitHub login as the author name and the GitHub no-reply address as the email. This keeps personal contact data out of the public history.
- The downloaded Census files are not in the repository. `README.md` gives the download commands.
- License: MIT, file `LICENSE`. The owner selected it on 2026-12-10. The copyright line uses the GitHub login.

## Data

| File | Source | Size |
|---|---|---|
| `data/census_boundaries/cb_2025_us_county_5m.zip` | https://www2.census.gov/geo/tiger/GENZ2025/shp/ | 2,983,552 bytes |
| `data/census_adjacency/county_adjacency2025.txt` | https://www2.census.gov/geo/docs/reference/county_adjacency/ | 1,062,648 bytes |

The owner approved the two downloads on 2026-12-10.

## Verification

1. Links against the Census neighbor list, Florida.
   Command: `python -I tools/build_board.py --zip data/census_boundaries/cb_2025_us_county_5m.zip --state 12 --adjacency data/census_adjacency/county_adjacency2025.txt --names tools/region_names.json --out docs/boards/12.js`
   Result: 143 links from the shapes. All 143 are in the Census list. The Census list has 17 more pairs, and each has a border length of 0 (the counties touch at one point). The board does not link them.
2. Links against the Census neighbor list, all 34 boards.
   Command: the same, with `--state all --out docs/boards`.
   Result: column `notInCensus` is 0 for all 34 boards. Pairs that the Census list has with a length above 0 and that share no land border became water links: CA 5, MD 9, MI 17, NY 5, NC 11, WA 11, WI 3.
3. Board data and rules, run again after the folder got the name `docs`.
   Command: `node tools/test_engine.js docs/boards/[0-9]*.js`
   Result: `PASS: 17569047 checks`, exit code 0. Full output is in `test_all_boards.log`. The run includes 6,800 complete games between computer players (34 boards, 2 to 5 players, 2 game goals, 25 seeds each). The longest game was 253 rounds (New Mexico, 4 players, goal "all").
4. Page, in a browser at `http://localhost:4173` (1280 x 800, light theme), before the folder got its new name.
   Result: one full turn with real clicks on Florida (place 7 armies, attack, conquest, move armies, fortify, end turn), then two computer turns, then round 2. No console errors. Michigan loaded from the dialog and a game between computer players ended with the win banner. Zoom, Fit, the Regions view, the dark theme and a 375 px wide layout were each looked at one time.
5. First push, commit `e1f1196`.
   Command: `git push -u origin main`, then `git ls-remote origin`.
   Result: `* [new branch] main -> main`. The remote `refs/heads/main` was `e1f1196214941adde14bb51752e10c22e1cf9cb6`.
6. Live site, after the first GitHub Pages build.
   Command: `curl -s -o /dev/null -w "%{http_code} %{size_download}" https://capostoli.github.io/county-lines/<file>` for the page and 5 script files.
   Result: status 200 for each. Page 21,045 bytes. `engine.js` 15,551. `ui.js` 38,859. `boards/index.js` 3,061. `boards/12.js` 148,919. `boards/26.js` 154,447.
   Browser check of the live address: Florida loaded with 67 counties, the board list had 34 boards, and there were no console errors. One click put an army on Seminole County (5 to 6).

## Deviations

- Florida region names come from a hand-made file, `tools/region_names.json`. The regions are calculated. Only the 8 names are hand-made. The other 33 boards use compass names from a 3 x 3 grid, and some of these names are a poor fit for the shape of the state.
- Regions are calculated groups (k-means on county centers, then a repair step for connected regions). They are not official regions.
- The computer player was changed two times after the first test run showed games of more than 400 rounds. The check logic was not changed.
- `tools/test_engine.js` got one path change (`game` to `docs`) when the site folder got its new name. No check was changed.

## Not done, not verified

- Only Florida and Michigan were looked at in the browser. The other 32 boards passed the automated checks only.
- No person tested the game balance. The bonus formula (`0.4 x counties + 0.4 x border counties`) is a first estimate.
- Touch input (pinch zoom) was not tested on a real device.
- 22 areas in the Census file have no board. The script lists a state only if it has 15 to 100 areas and 9 of 10 or more are named "County". Examples: Texas (254) and Georgia (159) have too many counties. Louisiana and Alaska do not use the word "County". Delaware (3) has too few.
- The game has no cards and no missions.

## Suggestions (not in scope)

- A merge step for states with more than 100 counties.
- A unit name for each board (parish, borough), then add Louisiana, Alaska and Puerto Rico.
- Census population data, to name each region after its largest county.
- Boards for countries from Natural Earth or geoBoundaries data.

## How to run

- Play from a local copy: `python -m http.server 4173 --directory docs --bind 127.0.0.1`, then open `http://localhost:4173`.
- Build all boards again: see Verification, command 2. `README.md` gives the download commands for the Census files.
