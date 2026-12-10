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

## Realistic setting (2026-12-10)

Task from the owner: "Can we make a realistic version using real map data? just make it a setting" and "Do research on every county based on size, population, income, access to resources. I want to update to make the game feel more realistic to the real world".

### Done

- `research/county_data.csv`: one row for each of the 2,001 counties on the 34 boards, with land area, water area, population, median household income and resource output. `research/sources.json` and `research/README.md` give the source address, file name, data year, download date, size and SHA-256 for each field.
- `research/florida_report.md`: what the data shows, with Florida as the example and a reference for each figure.
- `tools/build_county_data.py` makes the data set. `tools/build_board.py` has the new option `--county-data` and puts the data into each board file (`pop`, `inc`, `farm`, `mine`, `res`, `water` for each county, and `data.source` for the board).
- `docs/engine.js`: the state has a `mode`, `classic` or `realistic`. A state with no mode is a classic game. The numbers of the realistic rules are in the object `REAL`. `README.md` gives the rules and the reason for each rule.
- `docs/index.html`, `docs/ui.js`: the setting **Rules** in the New game dialog, the county data and points in the tooltip, the **Value** map view, a line texture on large counties, the rules text of the realistic game.
- `tools/test_engine.js`: checks for the realistic game, added after the old checks. `tools/classic_digest.js` and `tools/classic_baseline.json`: a fingerprint of the classic game.
- `tools/balance_report.js`: balance numbers. Its output is in `research/balance_report.txt`.

### Decisions by the owner on 2026-12-10

- The definition of "access to resources": part 1, the output of farms, forests, fisheries, mines and wells (BEA GDP by county, group "Natural resources and mining"). Part 2, the water area inside the county line (Census field `AWATER`). Not included: power plants, timber volume, soil, roads and ports. The owner's answer: "Yes, use it (Recommended)".
- The downloads. The owner's answer: "All 4 files (Recommended)". The session that started this work sent the two answers.

### Data

| File | Source | Size |
|---|---|---|
| `data/census_population/co-est2025-alldata.csv` | https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/counties/totals/ | 2,071,735 bytes |
| `data/census_saipe/est24all.txt` | https://www2.census.gov/programs-surveys/saipe/datasets/2024/2024-state-and-county/ | 846,940 bytes |
| `data/bea_cagdp2/CAGDP2.zip` | https://apps.bea.gov/regional/zip/ | 15,846,280 bytes |

Coverage: each of the 2,001 counties has a value for each field. The rule for a county with no value (middle level) is in the engine and has a check, but no county uses it now.

### Verification

7. County data set.
   Command: `python -I tools/build_county_data.py --zip data/census_boundaries/cb_2025_us_county_5m.zip --population data/census_population/co-est2025-alldata.csv --income data/census_saipe/est24all.txt --gdp data/bea_cagdp2/CAGDP2.zip --downloaded 2026-12-10 --out research/county_data.csv`
   Result: exit code 0. "counties on boards: 2001". Population, income and resource output: "2001 of 2001 counties have a value". Data years: population 2025, income 2024, GDP total 2025, farm line 2023, mining line 2024.
8. Boards with the county data.
   Command: the board command of item 2, with `--county-data research/county_data.csv`.
   Result: exit code 0, "index: 34 boards", column `notInCensus` is 0 for all boards. A one-time Node comparison showed that each of the 34 new board files is equal to the old file when the new fields are removed, and `index.js` is equal.
9. Old checks on the unchanged code at commit `5dbaab2`, before the work.
   Command: `node tools/test_engine.js docs/boards/[0-9]*.js`
   Result: `PASS: 17569047 checks`, exit code 0.
10. All checks, the two rule sets, all 34 boards, after the work.
    Command: `node tools/test_engine.js docs/boards/[0-9]*.js`
    Result: `Checks that existed before the Realistic setting: 17569047. Checks for the Realistic setting: 23232713.` and `PASS: 40801760 checks`, exit code 0. Full output is in `test_all_boards.log`. The run has 6,800 complete classic games and 6,800 complete realistic games. The longest realistic game was 202 rounds (Utah, 4 players, goal "all"). The count of the old checks is the same as in item 9.
11. The classic game did not change. The fingerprint (2 complete games on each board: deal, and each event of each game) was made from the engine at commit `5dbaab2`. The check "the classic game is the same as the baseline" is part of item 10 and passed for all 34 boards.
12. Balance.
    Command: `node tools/balance_report.js 60 docs/boards/[0-9]*.js`
    Result, in `research/balance_report.txt`:
    - The best county of a board is worth 1.38 to 2.4 average counties and has 1.8% to 13.5% of the value of the board (13.5% is Arizona, which has 15 counties).
    - The deal: in 8,160 deals, the income from county value in the first turn was different between the players by 1 army at most.
    - 2,040 games with 3 computer players, goal 75%: the player who got the best county at the deal won 33.6% (an even game gives 33.3%).
    - Wins by seat in the same games: 37.1%, 30.8%, 32.1% with realistic rules, and 35.9%, 32.6%, 31.5% with classic rules. The median game is 20 rounds (realistic) and 21 rounds (classic).
    - Computer player: in 4,080 realistic games with 2 players, the computer player that uses the county data won 61.2% against a computer player that sees a classic game. The seeds of these games were not used to select the weight.
13. Page, in a browser at `http://localhost:4173` (1280 x 800).
    - A saved classic game with no `mode` field (the format of the live site) loaded as a classic game: classic header, 4 rules, "Income this turn: 7 for 22 counties".
    - New game dialog: the setting Rules shows Classic and Realistic with a line of help text.
    - Realistic game on Florida with real clicks: header "realistic rules", 10 counties with the line texture, the tooltip of Miami-Dade County showed People 2,802,029 (4 points), Income $75,779 for a household (2 points), Resources "farms $573 million, mines $322 million, water 489 sq mi (20% of the area)" (2 points), Value 8, and the large county note. Placed 7 armies on Palm Beach. Attacked Broward (large): 2 dice for the attacker, and the text "Broward is a large county. The attacker rolls 2 dice at most." Ended the turn. The two computer players moved, and round 2 started with "Income this turn: 6 for 62 value points in 18 counties".
    - Reload: the saved realistic game came back as a realistic game in round 2.
    - Value view: looked at in the light theme and the dark theme, with the key "County value 1 to 8".
    - California, realistic, 3 computer players with no pause: the game ended with the win banner ("Marlin wins, 44 of 58 counties in 18 rounds"), 22 counties with the line texture.
    - Classic game after a realistic game: classic header, classic tooltip, no Value button, no texture.
    - 375 px wide layout: no horizontal scroll.
    - No console errors in all these steps.

### Deviations

- **Branch.** The brief said "work on a branch, not on main". The owner answered the branch question of the app with the checked-out branch, which is `main`. The work is on `main` in the local repository. Nothing is pushed, thus the live site did not change.
- **Income year.** The plan was the 2025 SAIPE file. The Census server answered the download of `est25all.txt` with a 246-byte page "Request Rejected". The data set uses the approved replacement `est24all.txt` (2024).
- **Resource years.** The confirmed definition named the BEA group "Natural resources and mining", 2025. BEA gives that group for only 1,140 of the 2,001 counties in 2025, because it hides values. The data set uses the two lines that make the group, each from the newest year that has a number for all counties: farm line 2023, mining line 2024. `research/README.md` has the counts for each year.
- **Fourth file.** The owner approved the USDA county typology file as an option. It was not necessary and was not downloaded.
- **Value view colors.** The lightest step of the color ramp has less than 2:1 contrast with the map water. The validator of the chart rules gives a fail for that one item. The county lines and the coast line show the county shape, as with the region colors that the page had before.
- `tools/test_engine.js`: no old check was changed. The new checks are after the old checks, and the last line prints the two counts.

### Not done, not verified

- No person played a complete realistic game. The balance numbers are from games between computer players.
- The first player wins more than an even share with the two rule sets (classic 35.9%, realistic 37.1% of 2,040 games with 3 players). The realistic rules did not correct this, and I did not prove that they do not make it larger.
- The computer player that uses the county data did not win on all boards: Maine 40.0% and Nevada 40.8% of 120 games each, and New Jersey and Wisconsin near 49%. A larger weight (4) won 63.6% in total, and lost more on Nevada, New Jersey and Wisconsin (40% to 45% of 600 games each).
- The computer player does not attack a large county with more care. A test version with more care won fewer games (41.2% of 816) against the plain player, thus it is not used.
- Only Florida and California were looked at in the browser with realistic rules. The other 32 boards passed the automated checks only.
- The figures of the data set were not compared with a second source.
- The numbers in `REAL` (limits of each scale, 10 value points for 1 army, 2 dice) are my estimates from the data and from test games. They are not a standard.
- Touch input was not tested on a real device.

### Suggestions (not in scope)

- Run the income download again when the 2025 SAIPE file is available, and build the data set again.
- A rule that corrects the advantage of the first player, for the two rule sets.
- A view that shows each of the three parts of the county value on the map.

## Satellite map (2026-12-10)

Task from the owner: "I want it more like satelite view and satelize data rather than art style".

### Decisions by the owner on 2026-12-10 (answers in a dialog of the work session)

- Download: "All 34 boards (Recommended)". One image for each board from USGS The National Map, service `USGSImageryOnly`, each file 1.5 MB or less.
- Look: "Default, with a switch (Recommended)". All games open with the satellite map. One button changes back to the drawn map.
- Data: "Add land cover to rules". See the section "Land cover and terrain".

### Done

- `docs/boards/sat/<state FIPS>.jpg`: 34 images, 27,934,976 bytes in total, the largest 1,274,834 bytes. Source: https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer (export operation, longitude and latitude grid, JPEG). Credit of the service: "USDA, USGS The National Map: Orthoimagery. Data refreshed June, 2024." Downloaded on 2026-12-10. The downloaded files are also in `data/usgs_imagery/`.
- `tools/build_board.py`: each board file now has the numbers of its map projection (`proj`), the longitude and latitude of each county label point (`lon`, `lat`), and the box and pixel size of its image (`sat`). New options: `--satellite-urls` prints the address of each image, `--satellite <folder>` adds the image to the board and stops if the pixel size is wrong.
- `docs/geo.js`: the projection (there and back) and the fit of the image to the board, with no page code.
- `docs/ui.js`, `docs/index.html`: the satellite map below the county lines, an owner color band on the inner side of each county line, the buttons Satellite and Drawn, and the image credit on the map. The selected map style is saved with the game. If an image does not load, the board uses the drawn map.
- `tools/test_engine.js`: checks for the satellite map, added after the other checks.

### Verification

14. Boards with projection data and images.
    Command: the board command of item 8, with `--satellite docs/boards/sat`.
    Result: exit code 0, "index: 34 boards". A one-time Node comparison showed that each of the 34 new board files is equal to the file before when the new fields (`proj`, `sat`, `lon`, `lat`) are removed.
15. All checks, after the satellite map.
    Command: `node tools/test_engine.js docs/boards/[0-9]*.js`
    Result: `Checks that existed before the Realistic setting: 17569047. Checks for the Realistic setting: 23232713. Checks for the satellite map: 16026.` and `PASS: 40817786 checks`, exit code 0. Full output is in `test_all_boards.log`. The first two counts are the same as in item 10.
    - The projection in `docs/geo.js` gives the label point of each of the 2,001 counties from its longitude and latitude. The largest difference is 0.07 board units. The board file has 1 decimal for a label point, thus 0.07 is the rounding.
    - Each of the 34 image files is a JPEG, has the pixel size that its board gives, and is 1.5 MB or less.
    - The image is in position to 1 pixel at 1,936 of 2,001 county label points, with a test picture in which the color of a pixel gives its position. The other 65 points are at a place where the test pattern starts again, and they have no position test.
16. Page, in a browser at `http://localhost:4173` (1024 x 768).
    - A new classic game on Florida opened with the satellite map. A click on Baker County put 1 army on it (2 to 3). The header had no "realistic rules" text.
    - The image agrees with the county lines and the coast on Florida, Nevada and New Mexico (looked at one time each).
    - The button Drawn gave the drawn map as before, with no image. The button Satellite gave the image again. The saved game kept the selection.
    - The Regions view and the Value view were looked at on the satellite map.
    - 375 px wide layout: the two button groups go on two lines, no horizontal scroll.
    - No console errors in all these steps.

### Deviations

- **Total size.** I told the owner "approximately 20 MB in total". The 34 files are 27.9 MB. Each file is below the approved limit of 1.5 MB.
- **Two smaller images.** The Idaho and Indiana images were above 1.5 MB at 2,048 pixels. They are 1,536 pixels on the long side (604,355 and 891,355 bytes).
- **The sea is not in the image.** The source gives white for the sea. The page shows the sea in one dark color.
- **Areas with no picture.** The source has no picture of some closed military areas (seen in south Nevada and near Pensacola in Florida). The page shows them in one dark land color.

### Not done, not verified

- Land cover data for the rules (the third decision of the owner): see the next section.
- Only Florida, Nevada and New Mexico were looked at with the satellite map. The other 31 boards passed the automated checks only. I did not look at each image for areas with no picture.
- The fit of the image takes approximately 0.5 second on the work computer for one board. It was not timed on a phone.
- Safari and Firefox were not tested. The page asks the browser for a WebP picture and the browser can give a PNG picture as a replacement.
- The repository and the site are 28 MB larger. The page loads only the image of the board in use.

## Land cover and terrain (2026-12-10)

Third decision of the owner for the satellite task: "Add land cover to rules".

### Decisions by the owner on 2026-12-10 (answers in a dialog of the work session)

- Download: "Both files (Recommended)". File 1: `County_Pixel_Count.zip`, USDA NASS Cropland Data Layer, 10,859,656 bytes. File 2: `RDS-2023-0017.zip`, USDA Forest Service, 9,454,614 bytes, to use only if file 1 is not usable.
- Rule: "Terrain for defence (Recommended)". A county that is mostly forest and wetland is rough terrain: an attack on it uses 2 dice at most. The tooltip shows the land cover shares, and a Land button colors the map by land type.

### Done

- `data/usda_nass_cdl/County_Pixel_Count.zip` downloaded on 2026-12-10 from https://www.nass.usda.gov/sites/default/files/Research_and_Science/Cropland/docs/ (10,859,656 bytes). Its table `CDL_Cnty_Acres_2025.csv` has the acres of each land cover category for each county in 2025.
- `tools/build_county_data.py`: new option `--landcover`. `research/county_data.csv` has 5 new columns: `forest_pct`, `wetland_pct`, `farm_pct`, `city_pct`, `open_pct`. `research/README.md` gives the groups of categories, the source and the limits.
- `tools/build_board.py`: each county in a board file has `lc`, the 5 shares in whole percent.
- `docs/engine.js`: rough terrain (`REAL.roughPercent` = 67). An attack on a large county or on rough terrain uses `REAL.hardDice` = 2 dice at most. The name `largeDice` is now `hardDice`.
- `docs/ui.js`, `docs/index.html`: the Land row in the county tooltip, the terrain note, the line texture on large and rough counties, the Land map view with its key, the rules text.
- `tools/test_engine.js`: checks for the land cover data and the terrain rule.

### Verification

17. County data set with land cover.
    Command: the command of item 7, with `--landcover data/usda_nass_cdl/County_Pixel_Count.zip`.
    Result: exit code 0. "forest_pct: 2001 of 2001 counties have a value". Land cover year 2025. "mapped land divided by Census land area: lowest 0.876, median 1.000, highest 1.277".
18. All checks, after the terrain rule.
    Command: `node tools/test_engine.js docs/boards/[0-9]*.js`
    Result: `Checks that existed before the Realistic setting: 17569047. Checks for the Realistic setting: 23974455. Checks for the satellite map: 16026.` and `PASS: 41559528 checks`, exit code 0. Full output is in `test_all_boards.log`. 329 counties are large, 382 are rough terrain, 625 are one or the two. The longest realistic game was 202 rounds (Utah, 4 players, goal "all").
19. Game length with rough terrain. A one-time Node run of 80 realistic games for each board compared the 67% limit with no rough terrain. Maine (16 of 16 counties with the dice limit): median 17 rounds against 18. West Virginia (50 of 55): median 25 against 21. Michigan: 23 against 24. All games ended.
20. Balance, after the terrain rule. Command: `node tools/balance_report.js 60 docs/boards/[0-9]*.js`. Result, in `research/balance_report.txt`:
    - 2,040 games with 3 computer players: the player who got the best county won 33.0% (an even game gives 33.3%).
    - Wins by seat: 36.9%, 32.1%, 31.1% with realistic rules, and 35.9%, 32.6%, 31.5% with classic rules. The median game is 21 rounds with the two rule sets.
    - The computer player that uses the county data won 61.4% of 4,080 realistic games against a computer player that sees a classic game.
    - These numbers replace the numbers of item 12, which were made before the terrain rule.
21. Page, in a browser at `http://localhost:4173` (1024 x 768), realistic game on Florida with the satellite map.
    - 25 counties have the line texture (10 large, 18 rough, 3 are the two).
    - The tooltip of Miami-Dade County showed the row "Land: forest 0%, wetland 71%, farm 3%, city 24%, open 2%" and the note "Large county with rough terrain: an attack on it uses 2 dice at most."
    - The Land button colored the map by land type (51 counties forest and wetland, 0 farm, 7 city, 9 open land) and showed the key. A reload kept the Land view.
    - Real clicks: 7 armies on Bay County, then an attack on Gulf County (rough terrain, not large). The attacker rolled 2 dice, and the text was "Gulf has rough terrain. The attacker rolls 2 dice at most."
    - No console errors.

### Deviations

- **Four colors, not five.** The Land view shows forest and wetland in one color, because a set of five colors did not pass the color validator (colors too close for people with color vision deficiency, and for one pair also with normal vision). The three colors in use pass the validator for the light and the dark map. Open land has a neutral tone. The tooltip gives all five shares.
- **The limit is 67%.** The owner approved "mostly forest and wetland". I set the limit at 2/3 of the land. The rule uses the whole percent numbers of the board file, thus a county with 66.6% can show 66 or 67.
- **The rough terrain scale does not use the state median.** All other scales of the realistic game compare a county with the median county of its state. With the median, Maine and West Virginia have no rough terrain, which is not true to the land.
- **Checks of the same day changed.** The checks for the attack dice, which I added on 2026-12-10 for the Realistic setting, now use "large or rough" in place of "large". No check from before 2026-12-10 was changed.
- The second approved file (USDA Forest Service) was not necessary and was not downloaded.

### Not done, not verified

- The computer player does not use the terrain when it selects a target. Its results on single boards are different: Nevada 40.8%, Maine 44.2% and Wisconsin 46.7% of 120 games each are below one half.
- On Maine all 16 counties have the dice limit, and on West Virginia 50 of 55. The terrain rule makes no difference between counties on these two boards.
- The Land view was looked at on Florida only.
- The land cover figures were not compared with a second source.

## Push of the Realistic setting, the satellite map and land cover (2026-12-10)

The owner asked for the push on 2026-12-10 ("Yes, push").

22. Push, commits `c430fe4` to `7a7669a` (7 commits).
    Command: `git push origin main`, then `git ls-remote origin refs/heads/main`.
    Result: `5dbaab2..7a7669a  main -> main`. The remote `refs/heads/main` was `7a7669ac105b8b47557bf0a106962ca114fd63d4`, the same as the local commit.
23. Live site, after the GitHub Pages build.
    Command: `curl -s -o /dev/null -w "%{http_code} %{size_download}" https://capostoli.github.io/county-lines/<file>` for 9 files.
    Result: status 200 for each, and each size is equal to the local file. Page 27,829 bytes. `engine.js` 24,732. `geo.js` 5,140. `ui.js` 51,274. `boards/index.js` 3,061. `boards/12.js` 157,932. `boards/sat/12.jpg` 497,279. `boards/32.js` 50,746. `boards/sat/32.jpg` 1,266,873.
    Browser check of the live address: Florida loaded with 67 counties on the satellite map, and the image was ready after 1.4 seconds. The board list had 34 boards. A new realistic game from the dialog showed "realistic rules", 25 counties with the line texture, and the buttons Value and Land. No console errors.

Deviation: the earlier sections of this file say "Nothing is pushed". That was true when they were written. This section gives the state after the push.

## How to run

- Play from a local copy: `python -m http.server 4173 --directory docs --bind 127.0.0.1`, then open `http://localhost:4173`.
- Build all boards again: see Verification, command 2. `README.md` gives the download commands for the Census files.
