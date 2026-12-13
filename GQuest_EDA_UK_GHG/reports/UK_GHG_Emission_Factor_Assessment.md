# GreenQuest | Emission factor assessment for Germany

## 1. Purpose and scope

GreenQuest encourages achievable changes in daily habits. An indicative weekly estimate can explain the scale of selected activities. It cannot establish avoided emissions, verify challenge outcomes or determine which recommendation is most achievable. No challenge ranking, training labels or application coefficients are changed here. All proposals require review.

## 2. Review of UK candidate records

The [assessment](../outputs/uk_ghg_candidate_assessment.csv) retains all 3,429 Phase 02 rows. Every ID, hierarchy label, qualifier, unit, gas indicator, value and blank matched the corresponding workbook row. The [EDA](UK_GHG_EDA_Report.md) found 514 energy-output records in the full workbook. None entered this pool. A kWh input for electricity is legitimate when the output is kg CO₂e.

| Indicator | Numeric | Missing | Total |
|---|---:|---:|---:|
| Total CO₂e | 806 | 244 | 1,050 |
| Gas contributions expressed as CO₂e | 1,827 | 552 | 2,379 |
| All | 2,633 | 796 | 3,429 |

CO₂, CH₄ and N₂O contributions cannot individually substitute for a total. Adding them to a published total would count the same emissions twice. Blank values remain unavailable. A published numeric zero is retained within its original boundary.

## 3. Factor selection criteria

The [UK reference register](../outputs/uk_ghg_reference_factors.csv) includes 17 available total CO₂e rows for context. It uses published average classes where possible and records separate components for electric cars and electricity. Inclusion grants no permission to apply a row in Germany. Another 301 rows with suitable metric units remain under review for alternative services, technologies or boundaries. The remaining 3,111 include unavailable values, gas contributions, managed assets, fuel inputs and alternative units. Exclusion applies only to this shortlist.

For a German proposal require an official local source, matching activity and denominator, total GHG indicator, explicit energy boundary, reference year and a feasible input. Prefer a reported aggregate over constructing an average. Use the same activity once. Retain the requested unit where source support is absent and leave the factor missing.

## 4. Official UK methodology

DESNZ published the 2026 release and final [methodology](#references) on 11 June 2026. On 31 July it revised the flat file to restore blanks incorrectly shown as zeros for certain vehicles and hotels. The local v1.2 workbook carries a 10 July internal update date. The publisher download and local workbook had identical SHA-256 digests. The reporting year differs from several observation years.

- Cars use real-world adjustments and mileage weighting (p. 48, §5.14). The average car with unknown fuel is a UK reporting proxy. Hybrid and plug-in hybrid rows are separate. Electric energy estimates use Wh/km and account for charging losses in the test methodology (pp. 62–67).
- Bus factors use service activity and fuel data. The local average embeds 13.62 passengers. Coach data use 2024 operator emissions per passenger-km. The illustrative 18 occupants did not enter the calculation (pp. 75–76, Table 23). Motorcycle averages use older fleet information including 2019 licensing (pp. 76–77).
- National rail pools diesel and electric operations in 2024–25. Urban rail uses service-specific data. The workbook gives 21.21 g CO₂e/passenger-km for light rail and tram, while the printed average in Table 25 on p. 79 is 24.44. The discrepancy remains unresolved. Hold the row for clarification. WTT factors are reported separately (§§5.68–5.80, pp. 78–80).
- Table 9 (pp. 34–36) uses 2025 grid data including imports. Generation is 0.13096 kg CO₂e/kWh, of which 0.12943 is the CO₂ contribution. Network losses add a separate 0.01299. The table publishes 0.14396 including losses. Use the published figure if needed because displayed components are rounded. WTT generation and WTT losses remain separate in the workbook. The report is final, with individual inputs of different vintages.

## 5. German transportation data

The latest passenger comparison linked on UBA’s [Emissionsdaten page](https://www.umweltbundesamt.de/themen/verkehr/emissionsdaten) at review covered 2024. The [source register](../outputs/german_emission_factor_sources.csv) records TREMOD 6.71B (October 2025), page 1. The index was updated on 5 May 2026. The PDF gives no separate publication day or finality flag. Treat the results as published model estimates.

The GHG column covers CO₂, CH₄ and N₂O on an AR5 basis, including energy provision and conversion. Electric modes use average German electricity. Vehicle production and infrastructure are outside this comparison. Service averages embed passenger loads. The table lists 1.4 people per car across the fleet. It does not publish separate occupancies for each drivetrain. Load factors are 16% for local buses, 53% for scheduled long-distance buses, 30% for regional rail, 47% for long-distance rail and 19% for the combined urban rail group. These percentages are descriptive and must not be used as divisors.

## 6. German electricity data

UBA Climate Change 16/2026, March 2026, Table 3 (p. 22) reports estimated 2025 values per kWh. Direct CO₂ is 344 g, direct GHG is 352 g CO₂e and GHG including upstream processes is 406 g CO₂e. The 54 g upstream contribution is already included. Table 2 (p. 16) separately reports 330 g **CO₂** per kWh under the trade-balance calculation. Substituting it for total CO₂e would change both indicator and accounting convention.

For indicative household use, propose **0.406 kg CO₂e/kWh** as a provisional German national proxy. UBA deducts plant own-use, pumping and line losses from gross output in the denominator. The underlying mix does not incorporate actual import and export flows in this series (pp. 19–22). It approximates delivered electricity from domestic generation. It cannot identify a household’s physical import mix or supplier tariff. Upstream coverage can include generation equipment as well as fuel supply. Do not add a separate loss uplift, the 54 g component, or any UK WTT factor. If an import-resolved consumption mix is required, withhold this proxy.

## 7. Geographic applicability

The UK dataset supplies identifiers, detailed vehicle variants, gas distinctions and accounting boundaries. Germany has different fleets, occupancy, electricity supply and route patterns. The UK grid method explicitly includes interconnector imports and separates losses. Applying it to a German meter would import UK assumptions. Prefer German national evidence, document residual geographic uncertainty and leave gaps open. No geographic multiplier was used.

## 8. Unit harmonization

Multiply the activity quantity by the applicable rate. Divide grams by 1,000 to obtain kilograms without changing the gas basis or denominator. Thus 164 g CO₂e/passenger-km becomes 0.164 kg CO₂e/passenger-km. One individual travelling 100 km contributes 100 passenger-km. A car moving 100 km contributes 100 vehicle-km irrespective of passengers. Conversion between the two bases needs occupancy and a matching fleet and boundary. No such conversion was made.

## 9. Emission boundaries

UK Scope 1 vehicle operation, Scope 2 electricity and Scope 3 purchased services, losses and WTT are organisational categories. Scope 3 alone does not imply full lifecycle coverage. A battery car’s zero tailpipe entry excludes electricity. For a future metered route, use wall kWh per vehicle-km times vehicle-km and the relevant grid factor, then allocate among occupants. If using battery-side consumption, a documented charging efficiency is needed. A wall meter already captures charging losses. Never combine this route with a TREMOD electric-car rate for the same trip. Petrol or diesel volumes likewise offer alternative activity data.

TREMOD combines operation and energy provision. The electricity study has broader upstream coverage in some respects. Their sum describes covered activities with those specific boundaries. It is not a uniform lifecycle inventory. Walking and conventional cycling have zero operational propulsion emissions under this definition. Equipment production, food and infrastructure remain outside it. A pedelec uses energy. UBA reports 3 g CO₂e/passenger-km for one rider.

## 10. UK and German reference comparison

The [full comparison](../outputs/uk_germany_factor_comparison.csv) links sources, occupancy, years, components and constraints. The table below is a reference inventory. UK figures are kg CO₂e under the 2026 reporting convention. German figures are kg CO₂e per passenger-km (2024) or kWh (2025 estimate). No pair supports a direct percentage difference or comparative chart.

| Activity | UK value and denominator | German value | Matching constraint |
|---|---|---:|---|
| Average car | 0.16591 / vehicle-km | 0.164 | Unknown fuel vs fleet average, different denominator |
| Petrol | 0.16152 / vehicle-km | 0.165 | Direct vs energy-inclusive, different denominator |
| Diesel | 0.17265 / vehicle-km | 0.175 | Same limitation |
| Hybrid | 0.12961 / vehicle-km | 0.111 | Technology mix also unresolved |
| Battery car | 0 tailpipe, 0.02686 generation, 0.00266 losses / vehicle-km | 0.070 | Separate components vs inclusive passenger rate |
| Local bus | 0.10151 / passenger-km | 0.090 | Different loads and upstream coverage |
| Coach | 0.03948 / passenger-km | 0.030 | German scheduled long-distance service only |
| Regional rail | UK national only, 0.03092 / passenger-km | 0.044 | No UK service split, different energy coverage |
| Long-distance rail | Same UK national reference | 0.026 | No separate UK long-distance rate |
| Metro | London 0.01549 / passenger-km | 0.042 | German combined group only |
| Tram | Light rail and tram 0.02121 / passenger-km | 0.042 | Combined group, UK discrepancy |
| Motorcycle | 0.11367 / vehicle-km | — | No corresponding German table row |
| Household grid | 0.13096 generation, 0.01299 losses, 0.03682 and 0.00359 respective WTT / kWh | 0.406 | Different trade and upstream conventions |

## 11. Proposed MVP calculation methodology

The read-only review covered `lib/carbonCalculator.ts`, `lib/lifestyleQuestionnaire.ts`, `lib/domain.ts`, `components/nova/LifestyleAssessmentFlow.tsx`, `docs/carbon-estimation.md`, `lib/carbonCalculator.test.mjs` and `__tests__/questionnaire.test.ts`. Domain types retain both input models. Tests describe prototype behavior and cannot validate the science.

The standalone calculator accepts weekly car km and electricity kWh, uses 0.20 and 0.40 and has no allocation fields. Clarify personal travel and already allocated electricity before any switch. The questionnaire additionally uses 0.089 for bus and 0.041 for rail. It divides car emissions by Q4 and monthly household energy by 4.33 and Q6. The [applicability matrix](../outputs/emission_factor_applicability.csv) specifies each required input.

- Define Q1 as personal distance travelled in a car, including passenger travel. Use the population-average passenger rate once. Q4 may describe habits but must not divide this rate again. For a separate vehicle-rate design require actual occupancy including the driver. If unknown, skip that route. Never infer individual occupancy from the fleet average.
- Q2 and Q3 currently lack a service split. Ask for personal km separately for local bus, scheduled coach, regional rail, long-distance rail and combined urban rail. Defer ambiguous entries. Do not silently map all bus or train travel to local services.
- Allocate Q5 monthly non-transport household kWh equally over Q6 residents and 4.33 weeks per month for the historical Phase 03 example only. Phase 04 supersedes this approximation with monthly kWh × 12 / 52 / residents for the R reference. Equal sharing is a simplifying assumption. Use actual bill periods and individual metering if available. Withhold an individual estimate for positive use without a valid resident count. Retain explicit zeros and mark skipped or unknown responses as missing.
- Exclude any charging already represented in transport from the household input. If overlap cannot be separated, show components and withhold the combined estimate. Keep food, waste and general consumption qualitative.

## 12. Worked weekly examples

The [examples](../outputs/calculation_examples.csv) use hypothetical disjoint journeys, a known service type and a shared home with no transport charging. The [four proposals](../outputs/proposed_mvp_factors.csv) are conditional.

| Activity | Calculation | kg CO₂e/week |
|---|---|---:|
| Average car | 100 passenger-km × 0.164 | 16.40 |
| Local bus | 30 passenger-km × 0.090 | 2.70 |
| Regional train | 60 passenger-km × 0.044 | 2.64 |
| Household share | 216.5 kWh/month ÷ 4.33 ÷ 2 × 0.406 | 10.15 |
| Covered activities | 21.74 transport + 10.15 electricity | **31.89** |

This partial weekly estimate excludes other consumption. It cannot be interpreted as a complete personal footprint or measured savings.

## 13. Assumptions and limitations

National averages mask route, fuel, occupancy and seasonal differences. The model years differ. Electricity is provisional. Neither mode-specific metro and tram rates nor a motorcycle rate are supported by the German table. The UK rail discrepancy and hybrid definitions need clarification. No estimate of uncertainty intervals or individual precision follows from the reported decimals.

## 14. Recommendations

Review the four conditional proposals with the questionnaire owners. Resolve personal distance, service split and charging overlap before implementation. Refresh the UBA tables when revised and recheck all boundaries. Keep challenge feasibility, preferences and participation separate from estimated emissions. No production export has been prepared.

## 15. References and reproducibility

<a id="references"></a>

All sources accessed 13 December 2026. Titles, original units, individual rows, dates and source status are recorded in the two source registers linked above.

1. DESNZ. [Greenhouse gas reporting: conversion factors 2026](https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026), published 11 June, revised 31 July 2026. [Revised flat file](https://assets.publishing.service.gov.uk/media/6a6c9748862aaf18d9c62ac9/ghg-conversion-factors-2026-flat-format-revised.xlsx), Factors by Category, source rows recorded individually.
2. DESNZ. [2026 company reporting methodology, final paper](https://assets.publishing.service.gov.uk/media/6a2940543b15d05a7ce3202e/2026-GHG-conversion-factors-methodology-report.pdf), 11 June 2026. Chapters 3 and 5, especially Tables 9, 23 and 25.
3. Umweltbundesamt. [Emissionsdaten](https://www.umweltbundesamt.de/themen/verkehr/emissionsdaten), updated 5 May 2026, and [2024 passenger comparison](https://www.umweltbundesamt.de/system/files/medien/366/bilder/dateien/vtv_2024_pv_tab_pdf.pdf), p. 1, TREMOD 6.71B.
4. Umweltbundesamt. [German electricity mix 1990–2025, Climate Change 16/2026](https://www.umweltbundesamt.de/system/files/medien/11850/publikationen/2026-03/16_2026_CC.pdf), March 2026, Tables 2 and 3 and §§2.6–2.9.

Run [script 03](../scripts/03_emission_factor_assessment.R) using the [README instructions](../README.md). The [checks](../outputs/emission_factor_validation_checks.csv) cover workbook integrity, completeness, units and worked arithmetic. Source interpretation and comparability are documented judgments. The optional PDF run rechecked the transcribed UBA values and selected UK entries. Phases 01 and 02 reproduced the prior CSVs and figures. The eight assessment CSVs matched byte for byte between PDF-assisted and offline runs.
