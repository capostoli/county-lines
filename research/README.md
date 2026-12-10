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
| `notes` | | A note where BEA gives no number for a line in 2025 |

"Access to resources" has two parts. The owner confirmed this definition on 2026-12-10. Part 1 is the resource output. Part 2 is the water area.

## Sources

All files were downloaded on 2026-12-10. The owner approved each download.

| Field | Publisher and title | Address | File | Data year | Size |
|---|---|---|---|---|---|
| `land_sqmi`, `water_sqmi` | US Census Bureau, cartographic boundary file, counties, 1:5,000,000, fields `ALAND` and `AWATER` | https://www2.census.gov/geo/tiger/GENZ2025/shp/ | `cb_2025_us_county_5m.zip` | 2025 | 2,983,552 bytes |
| `population` | US Census Bureau, Vintage 2025 county population estimates | https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/counties/totals/ | `co-est2025-alldata.csv` | 2025 | 2,071,735 bytes |
| `median_household_income` | US Census Bureau, Small Area Income and Poverty Estimates (SAIPE) | https://www2.census.gov/programs-surveys/saipe/datasets/2024/2024-state-and-county/ | `est24all.txt` | 2024 | 846,940 bytes |
| `farm_output_kusd`, `mining_output_kusd`, `resource_output_kusd`, `gdp_kusd` | US Bureau of Economic Analysis, table CAGDP2, GDP by county and industry, current dollars | https://apps.bea.gov/regional/zip/ | `CAGDP2.zip`, member `CAGDP2__ALL_AREAS_2001_2025.csv` | 2023, 2024, 2025 | 15,846,280 bytes |

`sources.json` has the SHA-256 of each file. The downloaded files are not in the repository (git ignores the folder `data/`).

## Coverage

Result of `tools/build_county_data.py` on 2026-12-10:

| Field | Counties with a value |
|---|---|
| `population` | 2,001 of 2,001 |
| `median_household_income` | 2,001 of 2,001 |
| `resource_output_kusd` | 2,001 of 2,001 |
| `land_sqmi`, `water_sqmi` | 2,001 of 2,001 |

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

## Limits of the data

- The resource output is value added in one year. It is not the quantity of resources in the ground. Farm output changes much from year to year. Example from the BEA file, farm line of Miami-Dade County: 572,674 thousand dollars in 2023, 242,610 in 2024, 165,528 in 2025.
- The Census water area of a coast county includes sea water inside the county line (bays, and the sea to the state limit). A county on the Great Lakes includes its part of the lake.
- The SAIPE income is a model estimate. The source file gives a 90% confidence interval for each county. The data set keeps only the estimate.
- The definition has no power plants, timber volume, soil quality, roads or ports.

## Build the data set again

```sh
mkdir -p data/census_population data/census_saipe data/bea_cagdp2
curl -o data/census_population/co-est2025-alldata.csv https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/counties/totals/co-est2025-alldata.csv
curl -o data/census_saipe/est24all.txt https://www2.census.gov/programs-surveys/saipe/datasets/2024/2024-state-and-county/est24all.txt
curl -o data/bea_cagdp2/CAGDP2.zip https://apps.bea.gov/regional/zip/CAGDP2.zip

python -I tools/build_county_data.py --zip data/census_boundaries/cb_2025_us_county_5m.zip \
  --population data/census_population/co-est2025-alldata.csv --income data/census_saipe/est24all.txt \
  --gdp data/bea_cagdp2/CAGDP2.zip --downloaded 2026-12-10 --out research/county_data.csv
```

Then build the boards with the option `--county-data research/county_data.csv` (see the main `README.md`). BEA and the Census Bureau replace these files with each new release, thus a later download can give different numbers.

The Census Bureau and the Bureau of Economic Analysis do not endorse or certify this game.
