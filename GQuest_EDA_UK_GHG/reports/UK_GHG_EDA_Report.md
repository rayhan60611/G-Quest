# GreenQuest | UK GHG conversion factors 2026

## 1. Purpose and scope

This exploratory analysis assesses whether the workbook contains traceable activity-based conversion factors for transport and household electricity. The unit of observation is a conversion record. Counts describe workbook coverage, not activity frequency, emissions shares or household behaviour. The records are separate from OWID statistics and have no role as training observations for personalized recommendations.

## 2. Dataset source and version

The local source is the UK Government *GHG Conversion Factors for Company Reporting*, 2026 flat file, Final version 1.2. The front page gives 10 July 2026 as the update date. The [SHA-256 digest](../datasets/README.md) matches the approved local workbook. This establishes snapshot identity only. Independent verification against a publisher download remains outstanding.

## 3. Data import methodology

The [R script](../scripts/02_uk_ghg_eda.R) reads Factors by Category, A6:J8746, using readxl. Row 6 supplies headers. The range excludes the introductory rows, blank row 8747 and END marker. The first nine fields are text and the last is double precision. Explicit typing preserves all 434 Level 4 entries that automatic inference missed in a trial import.

The [Phase 01 XML inspection](UK_GHG_Inspection.md) ran independently of readxl. The comparison aligned cells by Excel address, including missing positions. In 1,200 Level 3 cells the XML reader left the greater-than sign encoded as `&gt;` in vehicle weight labels. Decoding it resolved every difference. All ten columns matched, including every numeric value and blank. Record exports use the original XML decimal representations after numeric verification to avoid rounding in CSV output.

## 4. Dataset overview

The [overview](../outputs/uk_ghg_overview.csv) covers 8,740 rows, 10 columns and 8,740 distinct IDs. Four scope labels, 33 major categories, 71 Level 2 labels, 15 input units and six output indicators occur. The [data dictionary](../outputs/uk_ghg_data_dictionary.csv) records field types and distinct nonmissing values.

| Output family | Records | Numeric | Missing | Positive | Zero | Negative |
|---|---:|---:|---:|---:|---:|---:|
| GHG indicators | 8,226 | 6,584 | 1,642 | 6,444 | 140 | 0 |
| Energy indicators | 514 | 451 | 63 | 413 | 38 | 0 |
| All records | 8,740 | 7,035 | 1,705 | 6,857 | 178 | 0 |

All four Phase 01 totals agree. The [indicator breakdown](../outputs/uk_ghg_indicator_missingness.csv) clarifies the meaning of the 7,035 numeric cells. Only 2,622 of 3,425 total kg CO2e records have values. Three further indicators describe contributions from CO2, CH4 and N2O expressed in CO2e. The CO2 contribution alone cannot represent the total. Adding components to the total would double count. The two SECR energy indicators, kWh (Net CV) and kWh (net), measure energy.

## 5. Data quality assessment

IDs, scopes, first and second category levels, units and indicators are complete. Uniqueness identifies a row but does not establish that its use is appropriate. Multiple records can describe the same activity under different units, technologies, indicators or accounting boundaries. Front page D14 reports corrections to unavailable car and hotel values previously shown as zero. The note does not establish why every value is missing.

## 6. Missing value analysis

The [column audit](../outputs/uk_ghg_missing_values.csv) shows 1,705 unavailable numerical values (19.51%). Level 3 is blank for three homeworking rows (0.03%). Level 4 is blank in 8,306 rows (95.03%) and Column Text in 1,298 (14.85%). These optional classification fields often have no finer detail. Their absence alone does not establish that a conversion value is missing. No values were imputed.

| Reporting label | Rows | Available | Missing | Missing % |
|---|---:|---:|---:|---:|
| Scope 1 | 3,059 | 2,531 | 528 | 17.26 |
| Scope 2 | 392 | 352 | 40 | 10.20 |
| Scope 3 | 5,231 | 4,096 | 1,135 | 21.70 |
| Outside of Scopes | 58 | 56 | 2 | 3.45 |

Percentages use each group's own row count. [Material use and waste disposal](../outputs/uk_ghg_category_missingness.csv) have the highest missing shares (57.74% and 52.72%). Managed assets- vehicles has the largest absolute gap (284). At [Level 2](../outputs/uk_ghg_level2_missingness.csv), Cars (by market segment) lacks 468 of 1,566 values across categories. All 205 passenger.km rows have values, while 574 of 3,089 km rows lack them. See the [unit](../outputs/uk_ghg_unit_missingness.csv) and [scope](../outputs/uk_ghg_scope_missingness.csv) tables for denominators.

## 7. Category and measurement unit analysis

Freighting goods (1,352), Managed assets- vehicles (1,232), Business travel- land (912) and Passenger vehicles (864) are the largest groups. The [hierarchy](../outputs/uk_ghg_hierarchy.csv) contains 849 observed four-level paths, with 393 distinct Level 3 and 42 Level 4 labels. For example, Business travel- land branches into Rail and then National rail or Light rail and tram. Level 4 can specify flight class. Column Text further distinguishes technologies or fuels.

The [category and unit table](../outputs/uk_ghg_category_units.csv) preserves parent categories because Rail can describe passenger travel or freight. A vehicle-kilometre measures one vehicle moving one kilometre. A passenger-kilometre measures one person travelling that distance. Relating them requires occupancy information. A tonne-kilometre measures freight movement. Fuel consumption in litres and electricity in kWh require matching input quantities. Gross and net calorific bases also differ. A global mean, dispersion or sum of these rates would have no consistent unit. No such statistic was computed.

## 8. Duplicate and unusual factor analysis

No repeated IDs or exact duplicate rows occurred across the original ten fields. Both duplicate exports and the negative-value export therefore contain headers only.

The [178 explicit zeros](../outputs/uk_ghg_zero_factors.csv) include 104 passenger vehicle and 32 delivery vehicle entries for battery electric vehicles. A zero under a direct operating boundary says nothing about charging electricity. Another 38 zeros belong to SECR energy conversions for battery electric vehicles. The remaining four cover R511A under a Kyoto-products qualifier, landfill gas in two upstream units and closed-loop wood. These observations remain as published pending methodological review. None establishes a zero lifecycle footprint.

## 9. Potential GreenQuest applications

The [candidate export](../outputs/uk_ghg_greenquest_candidates.csv) retains all ten fields, source Excel row and review activity. The [summary](../outputs/uk_ghg_candidate_summary.csv) covers 3,429 GHG records, including 2,633 numeric and 796 unavailable. All unavailable candidates are in the car group. Energy-output records are excluded.

| Review group | Rows | Interpretation |
|---|---:|---|
| Passenger car | 3,120 | Size and market segment alternatives in km or miles, including managed, business, electric and upstream contexts |
| Motorcycle | 104 | Motorbike and managed motorbike distance records |
| Bus | 20 | Local, London, average local and coach travel |
| Rail | 20 | National, international, tram/light rail and London Underground |
| Ferry | 15 | Additional passenger service, including upstream records |
| Taxi | 20 | Both vehicle and passenger distance |
| Road fuel proxy | 120 | Petrol, diesel, CNG and LPG in Fuels and WTT- fuels, without vehicle assignment |
| Household grid proxy | 10 | UK grid generation, network losses and upstream supply per kWh |

Bus and rail use passenger.km. Restricting those labels to land travel and its upstream equivalent excludes freight. Ferry and taxi broaden the review beyond bus and rail. A fuel-based calculation and a distance-based estimate for the same trip are alternatives. Scope 1 direct operation, Scope 2 purchased electricity, Scope 3 business travel or upstream activities and outside-scope records reflect different reporting perspectives. Well-to-tank (WTT) covers upstream fuel supply. No scopes were summed.

For household review, Excel rows 3066–3069 cover UK generation, 3627–3630 transmission and distribution (T&D), and 3939–3940 upstream generation and T&D. These are grid proxies without a household-specific tariff or location. EV distance factors and household meter readings could overlap if charging is already included.

## 10. Visualizations

The six 300 dpi Base R figures cover both output families. Counts include unavailable rows. Percentage charts use all records per column or the relevant category denominator.

| Figure | Reading guide |
|---|---|
| [1. Availability](../visualizations/uk_ghg_availability.png) | Numeric versus blank conversion cells |
| [2. Column missingness](../visualizations/uk_ghg_missing_values.png) | Optional detail dominates blank cells |
| [3. Category counts](../visualizations/uk_ghg_category_counts.png) | All 33 Level 1 groups |
| [4. Category missingness](../visualizations/uk_ghg_category_missingness.png) | Within-category percentages |
| [5. Reporting scopes](../visualizations/uk_ghg_scope_counts.png) | Scope 3 contains the most records |
| [6. Frequent units](../visualizations/uk_ghg_unit_counts.png) | Ten most common input labels by row count |

## 11. Geographic applicability

UK reporting factors cannot be assumed representative of Germany. Electricity supply, network losses, fleet composition, fuel blends and passenger occupancy can differ. London-specific services illustrate the geographic dependence of public transport assumptions. German source data, reporting year, boundaries and activity definitions would require separate review. No German validation or conversion was performed.

## 12. Key findings

The workbook supports a traceable review of transport and electricity options. The principal selection risks are mixing energy and emission outputs, confusing gas contributions with totals, and using multiple accounting perspectives for one activity. Keep unavailable values distinct from published zeros. No candidate has been approved for production.

## 13. Reproducibility

Follow the [Linux instructions](../README.md) from the repository root. R 4.6.2 and readxl 1.6.0 produced identical SHA-256 digests for all 22 CSVs and six PNGs across two consecutive runs. The script checks the workbook digest before and after execution, compares imported cells to XML, reconciles grouped totals, checks candidate IDs and units against source rows and reads back every CSV. The figures were visually reviewed for label placement.
