# County data for the Realistic setting

This folder has the county data set that the Realistic setting of County Lines uses, and the evidence for it.

| File | Contents |
|---|---|
| `county_data.csv` | One row for each of the 2,001 counties on the 34 boards. The key is the county GEOID. |
| `sources.json` | For each field: publisher, address, file name, data year, download date, size and SHA-256 of the file. `tools/build_county_data.py` writes it. |
| `florida_report.md` | A short report of what the data shows, with Florida as the example. |
| `balance_report.txt` | Output of `tools/balance_report.js`: the balance numbers of the realistic game. |

## Fields

| Column | Unit | Meaning |
|---|---|---|
| `geoid` | | State FIPS code (2 digits) plus county FIPS code (3 digits) |
| `state`, `county` | | Postal code of the state, legal name of the county |
| `land_sqmi` | square miles | Land area |
| `water_sqmi` | square miles | Water area inside the county line. For a coast county this includes sea water. |
| `population` | people | Resident population on 2025-07-01 |
| `median_household_income` | dollars | Median household income in 2024 |
| `farm_output_kusd` | thousands of dollars | GDP of the industry "Agriculture, forestry, fishing and hunting" in 2023 |
| `mining_output_kusd` | thousands of dollars | GDP of the industry "Mining, quarrying, and oil and gas extraction" in 2024 |
| `resource_output_kusd` | thousands of dollars | `farm_output_kusd` plus `mining_output_kusd`. This is the measure for "access to resources", part 1. |
| `gdp_kusd` | thousands of dollars | GDP of all industries in 2025. The game does not use it. |
| `forest_pct`, `wetland_pct`, `farm_pct`, `city_pct`, `open_pct` | percent of the land | Land cover in 2025 from satellite images: the share of each group in the mapped land of the county. Open water is not land. The five shares add up to 100. |
| `notes` | | A note where BEA gives no number for a line in 2025 |

"Access to resources" has two parts. The owner confirmed this definition on 2026-12-10. Part 1 is the resource output. Part 2 is the water area.

Land cover groups (category codes of the Cropland Data Layer):

| Group | Categories |
|---|---|
| forest | 141 deciduous forest, 142 evergreen forest, 143 mixed forest (and the old code 63) |
| wetland | 190 woody wetlands, 195 herbaceous wetlands (and the old code 87) |
| city | 121 to 124 developed land, from open space to high intensity (and the old code 82) |
| open | 152 shrubland, 131 barren land, 176 grass and pasture, 112 ice and snow (and the old codes 64 and 65) |
| farm | all crop categories, which are all other codes |
| not land | 111 open water (and the old code 83). Codes 81 and 88 mean "no data": no county on a board has such pixels. |

The owner selected the rule for land cover on 2026-12-10: a county where forest plus wetland is 67% or more of the land is rough terrain.

## Sources

All files were downloaded on 2026-12-10. The owner approved each download.

| Field | Publisher and title | Address | File | Data year | Size |
|---|---|---|---|---|---|
| `land_sqmi`, `water_sqmi` | US Census Bureau, cartographic boundary file, counties, 1:5,000,000, fields `ALAND` and `AWATER` | https://www2.census.gov/geo/tiger/GENZ2025/shp/ | `cb_2025_us_county_5m.zip` | 2025 | 2,983,552 bytes |
| `population` | US Census Bureau, Vintage 2025 county population estimates | https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/counties/totals/ | `co-est2025-alldata.csv` | 2025 | 2,071,735 bytes |
| `median_household_income` | US Census Bureau, Small Area Income and Poverty Estimates (SAIPE) | https://www2.census.gov/programs-surveys/saipe/datasets/2024/2024-state-and-county/ | `est24all.txt` | 2024 | 846,940 bytes |
| `farm_output_kusd`, `mining_output_kusd`, `resource_output_kusd`, `gdp_kusd` | US Bureau of Economic Analysis, table CAGDP2, GDP by county and industry, current dollars | https://apps.bea.gov/regional/zip/ | `CAGDP2.zip`, member `CAGDP2__ALL_AREAS_2001_2025.csv` | 2023, 2024, 2025 | 15,846,280 bytes |
| `forest_pct`, `wetland_pct`, `farm_pct`, `city_pct`, `open_pct` | USDA National Agricultural Statistics Service, Cropland Data Layer, acres of each land cover category in each county (from satellite images) | https://www.nass.usda.gov/sites/default/files/Research_and_Science/Cropland/docs/ | `County_Pixel_Count.zip`, member `CDL_Cnty_Acres_2025.csv` | 2025 | 10,859,656 bytes |

`sources.json` has the SHA-256 of each file. The downloaded files are not in the repository (git ignores the folder `data/`).

## Coverage

Result of `tools/build_county_data.py` on 2026-12-10:

| Field | Counties with a value |
|---|---|
| `population` | 2,001 of 2,001 |
| `median_household_income` | 2,001 of 2,001 |
| `resource_output_kusd` | 2,001 of 2,001 |
| `land_sqmi`, `water_sqmi` | 2,001 of 2,001 |
| `forest_pct` and the 4 other land cover fields | 2,001 of 2,001 |

No county has a resource output of zero or less.

The game has a rule for a county with no value, for a later data set that has gaps: the county gets the middle level (2 people points, 1 wealth point, 0 points for resource output). `tools/test_engine.js` checks this rule.

## Two facts about the sources that changed the plan

1. **Income is from 2024, not 2025.** The 2025 SAIPE file (`est25all.txt`) was on the Census server with the date 2026-12-10. The server answered the download with a 246-byte page "Request Rejected". The owner had approved the 2024 file as the replacement.
2. **BEA hides many values of the newest year.** BEA puts the mark `(D)` in place of a number when the number can show the data of one company. In the 2025 column, the farm line has no number for 863 of the 2,001 counties, and the mining line has no number for 4. The group "Natural resources and mining" is the sum of the two lines, and it has a number for only 1,140 counties in 2025. No single year has both lines for all counties:

   | Year | Farm line, counties with a number | Mining line, counties with a number |
   |---|---|---|
   | 2022 | 2,001 | 1,675 |
   | 2023 | 2,001 | 1,664 |
   | 2024 | 1,774 | 2,001 |
   | 2025 | 1,138 | 1,997 |

   The tool thus takes each line from the newest year in which all 2,001 counties have a number: farm 2023, mining 2024. All counties of one line come from the same year, so that the comparison between counties is correct. The cost is that the two parts are from different years.

The fourth approved file (USDA county typology codes) was not necessary and was not downloaded.

For land cover, the owner approved two files. The NASS file was usable and complete, thus the second file (USDA Forest Service, `RDS-2023-0017.zip`, land cover of 2016) was not downloaded.

## Limits of the data

- The resource output is value added in one year. It is not the quantity of resources in the ground. Farm output changes much from year to year. Example from the BEA file, farm line of Miami-Dade County: 572,674 thousand dollars in 2023, 242,610 in 2024, 165,528 in 2025.
- The Census water area of a coast county includes sea water inside the county line (bays, and the sea to the state limit). A county on the Great Lakes includes its part of the lake.
- The SAIPE income is a model estimate. The source file gives a 90% confidence interval for each county. The data set keeps only the estimate.
- The definition has no power plants, timber volume, soil quality, roads or ports.
- The land cover values are raw pixel counts of a satellite map. NASS states that they are not official acreage estimates, and that pixel counts are usually lower than the official estimates for crops.
- The mapped land of the land cover table is not exactly the Census land area. For the 2,001 counties, mapped land divided by Census land area is 0.876 at the lowest, 1.000 at the median and 1.277 at the highest. The differences are at the coast, where the two sources draw the line between land and water in different places. The game uses shares of the mapped land, not areas.
- The class "grass and pasture" is one class in the source. It is in the group "open", thus pasture is not in the group "farm".
- The game uses the shares as whole percent numbers. A county with 66.6% forest and wetland can show 66% or 67%.

## Build the data set again

```sh
mkdir -p data/census_population data/census_saipe data/bea_cagdp2 data/usda_nass_cdl
curl -o data/census_population/co-est2025-alldata.csv https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/counties/totals/co-est2025-alldata.csv
curl -o data/census_saipe/est24all.txt https://www2.census.gov/programs-surveys/saipe/datasets/2024/2024-state-and-county/est24all.txt
curl -o data/bea_cagdp2/CAGDP2.zip https://apps.bea.gov/regional/zip/CAGDP2.zip
curl -o data/usda_nass_cdl/County_Pixel_Count.zip https://www.nass.usda.gov/sites/default/files/Research_and_Science/Cropland/docs/County_Pixel_Count.zip

python -I tools/build_county_data.py --zip data/census_boundaries/cb_2025_us_county_5m.zip \
  --population data/census_population/co-est2025-alldata.csv --income data/census_saipe/est24all.txt \
  --gdp data/bea_cagdp2/CAGDP2.zip --landcover data/usda_nass_cdl/County_Pixel_Count.zip \
  --downloaded 2026-12-10 --out research/county_data.csv
```

Then build the boards with the option `--county-data research/county_data.csv` (see the main `README.md`). BEA and the Census Bureau replace these files with each new release, thus a later download can give different numbers.

The Census Bureau, the Bureau of Economic Analysis and the US Department of Agriculture do not endorse or certify this game.
