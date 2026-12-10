# What the county data shows: Florida

Date: 2026-12-10. This report is for the owner of County Lines. It uses the data set `research/county_data.csv` (2,001 counties on 34 boards) and shows Florida (67 counties) as the example.

## References

Each figure in this report has a reference code. The 5-digit number after a code is the county GEOID, which is the row key in `research/county_data.csv`.

| Code | Source |
|---|---|
| P | US Census Bureau, Vintage 2025 county population estimates, file `co-est2025-alldata.csv`, column `POPESTIMATE2025`. https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/counties/totals/ |
| I | US Census Bureau, SAIPE 2024, file `est24all.txt`, median household income. https://www2.census.gov/programs-surveys/saipe/datasets/2024/2024-state-and-county/ |
| B | US Bureau of Economic Analysis, table CAGDP2, file `CAGDP2.zip`. Farm line: 2023. Mining line: 2024. All industries: 2025. https://apps.bea.gov/regional/zip/ |
| C | US Census Bureau, 2025 cartographic boundary file, fields `ALAND` and `AWATER`. https://www2.census.gov/geo/tiger/GENZ2025/shp/ |
| D | Calculated from `research/county_data.csv` (sum, median, share or ratio of the 67 Florida rows) |
| L | USDA National Agricultural Statistics Service, Cropland Data Layer 2025, land cover from satellite images, file `County_Pixel_Count.zip`, table `CDL_Cnty_Acres_2025.csv`. https://www.nass.usda.gov/sites/default/files/Research_and_Science/Cropland/docs/ |
| G | Game values: `docs/engine.js`, function `stats`, with the board file `docs/boards/12.js` |

All source files were downloaded on 2026-12-10. `research/README.md` gives the sizes, the SHA-256 values and the limits of the data.

## Coverage

All 2,001 counties have a value for population, income, resource output, land area and water area (output of `tools/build_county_data.py`, recorded in `research/README.md`). No county needs a replacement value.

## The four facts for Florida

| Fact | Lowest county | Median county | Highest county | Highest divided by lowest | Reference |
|---|---|---|---|---|---|
| Population | 8,035 (Liberty) | 157,772 (Sumter) | 2,802,029 (Miami-Dade) | 349 | P 12077, P 12119, P 12086, D |
| Median household income | $48,859 (Hamilton) | $68,768 | $117,178 (St. Johns) | 2.4 | I 12047, I 12109, D |
| Land area | 243.9 sq mi (Union) | 696.5 sq mi | 1,997.0 sq mi (Collier) | 8.2 | C 12125, C 12021, D |
| Resource output | $2.2 million (Franklin) | $91.1 million (Sumter) | $1,370.4 million (Palm Beach) | 633 | B 12037, B 12119, B 12099, D |

## What the data shows

1. **Population is very unequal.** The 67 counties have 23,462,518 people (D). Miami-Dade has 11.9% of them, Broward (2,013,317) has 8.6% and Palm Beach (1,575,726) has 6.7%: 3 counties have 27.2% of the people (P 12086, P 12011, P 12099, D). 26 counties have fewer than 50,000 people, and 6 have more than 1,000,000 (D). A game rule that is proportional to population gives Miami-Dade 349 times the weight of Liberty. The game thus uses a logarithm scale with a maximum.
2. **Income is much more equal than population.** The highest county income is 2.4 times the lowest (D). The 5 highest are St. Johns ($117,178), Collier ($97,022), Monroe ($94,752), Martin ($94,583) and Nassau ($94,297) (I 12109, I 12021, I 12087, I 12085, I 12089). The 5 lowest are Hamilton ($48,859), Dixie ($50,887), Madison ($51,714), Putnam ($52,250) and Holmes ($52,901) (I 12047, I 12029, I 12079, I 12107, I 12059). Income thus changes the county value by a small step, not by a multiple.
3. **Resources are not where the people are.** Hendry County has 48,276 people and a resource output of $838.1 million, the third highest in the state (P 12051, B 12051). Broward has 2,013,317 people and a resource output of $117.2 million (P 12011, B 12011). The 6 highest outputs are Palm Beach ($1,370.4 million), Miami-Dade ($894.3 million), Hendry ($838.1 million), Polk ($666.6 million), Collier ($519.3 million) and DeSoto ($359.4 million) (B 12099, B 12086, B 12051, B 12105, B 12021, B 12027). Resources thus give value to some small rural counties.
4. **Farms give most of the resource output.** The farm line of the 67 counties is $9,002.6 million and the mining line is $1,662.9 million (B, D). Mining is important in a small number of counties: Miami-Dade ($321.6 million), Polk ($306.9 million), Bradford ($100.8 million), Lee ($98.5 million) and Duval ($98.1 million) (B 12086, B 12105, B 12007, B 12071, B 12031).
5. **Resource output is a small part of the economy.** The resource output of the 67 counties is $10.7 billion. The GDP of all industries is $1,805.6 billion (B, D). The share is approximately 0.6%. The years are different (2023, 2024 and 2025), thus this share is an estimate.
6. **Water follows the coast.** The Census water area includes sea water inside the county line. Monroe County (the Florida Keys) has 4,306.5 sq mi of water, which is 81% of its area. Pinellas has 593.0 sq mi, which is 68% (C 12087, C 12103, D). 11 counties have water on 1/3 or more of their area: Bay, Brevard, Citrus, Escambia, Franklin, Hernando, Lee, Monroe, Pinellas, Sarasota and Wakulla (G). All 11 are coast counties. With a limit of 1/5, 26 of the 67 counties get the water point, which is too many to be a special property. The game thus uses 1/3.
7. **Ten counties are large.** A county is large when its land area is 1.5 times the median (1,045 sq mi) or more: Broward, Collier, Hendry, Levy, Marion, Miami-Dade, Osceola, Palm Beach, Polk and Volusia (C, G).

8. **Most of Florida is forest and wetland.** In the median county, forest and wetland cover 54.6% of the land (L, D). Wetland is 94.7% of the land in Monroe, 82.1% in Franklin and 76.1% in Collier (L 12087, L 12037, L 12021). 18 counties are rough terrain, with forest and wetland on 67% or more of the land (G). Miami-Dade and Broward are two of them: wetland is 71.3% and 67.0% of their land, because the Everglades are inside the county lines (L 12086, L 12011).
9. **City land and farm land are in a small number of counties.** City land is 85.1% of Pinellas, 53.7% of Lee and 50.5% of Seminole (L 12103, L 12071, L 12117). Crop land is 30.6% of Palm Beach, and 1.4% in the median county (L 12099, D). Pasture is in the group "open": open land is 62.3% of DeSoto and 61.5% of Okeechobee (L 12027, L 12093).

## How the game uses the data

Each part compares a county with the median county of Florida (G).

| County | People | Income | Resources | Value | Large | Reference |
|---|---|---|---|---|---|---|
| Miami-Dade | 4 (2,802,029) | 2 ($75,779) | 2 ($894.3 million) | 8 | yes | P, I, B, C 12086 |
| Palm Beach | 4 (1,575,726) | 2 ($84,857) | 2 ($1,370.4 million) | 8 | yes | P, I, B, C 12099 |
| Orange | 4 (1,528,002) | 2 ($81,645) | 1 ($233.1 million) | 7 | no | P, I, B, C 12095 |
| Lee | 3 (875,607) | 2 ($83,479) | 2 ($190.5 million, and 48% water) | 7 | no | P, I, B, C 12071 |
| Broward | 4 (2,013,317) | 2 ($81,337) | 0 ($117.2 million) | 6 | yes | P, I, B, C 12011 |
| St. Johns | 3 (346,328) | 2 ($117,178) | 0 ($34.8 million) | 5 | no | P, I, B, C 12109 |
| Monroe | 2 (80,406) | 2 ($94,752) | 1 (81% water) | 5 | no | P, I, B, C 12087 |
| Hendry | 1 (48,276) | 0 ($57,691) | 2 ($838.1 million) | 3 | yes | P, I, B, C 12051 |
| Liberty | 1 (8,035) | 0 ($57,015) | 0 ($34.6 million) | 1 | no | P, I, B, C 12077 |

- An attack on a large county or on rough terrain uses 2 dice at most. Florida has 10 large counties and 18 counties with rough terrain. 25 counties have one or the two of these properties (G).
- The mean value of a Florida county is 3.51 points, and the total is 235 points (G). The best county (8 points) has 3.4% of the value of the board. Miami-Dade has 11.9% of the real population.
- 15 counties have 1 point, and 4 counties have 7 or 8 points (G).
- The rules and the reason for each rule are in the main `README.md`. The balance numbers are in `research/balance_report.txt`.

## Limits

- The income year is 2024. The 2025 file was on the Census server, but the server refused the download.
- The farm line is from 2023 and the mining line is from 2024, because BEA hides many values of 2025 (`research/README.md` has the counts).
- Farm output changes much from year to year. The farm line of Miami-Dade is 572,674 thousand dollars in 2023, 242,610 in 2024 and 165,528 in 2025 (B 12086). A different year can move a county across a limit.
- Resource output is the value that was made in one year. It is not the quantity of resources in the ground.
- The land cover values are raw pixel counts of a satellite map, not official acreage estimates (the source file says this).
- I did not compare the figures with a second source.
