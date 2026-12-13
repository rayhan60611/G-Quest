# GreenQuest | German emission factor preprocessing

## 1. Objective

Prepare a versioned registry for technical review of the indicative weekly calculator. The estimate covers selected transport and household electricity only. It cannot establish a comprehensive personal footprint, verified savings or a ranking of challenges. Food, waste and general consumption remain qualitative. No application or recommendation rules were changed.

## 2. Inputs and outputs

Phase 03 provided the German factor register, proposed MVP subset and applicability matrix. The [preprocessing contract](../PREPROCESSING.md) links those inputs and the five outputs. The UK workbook and 17 UK references remain available for independent methodological review.

## 3. Selection

The release contains four core candidates, eight inactive extensions, two operational assumptions and one unsupported activity. Only verified total CO₂e series are eligible for numerical reference calculations. The following transport rates are kg CO₂e/passenger-km.

| Group | Activity and rate |
|---|---|
| Core | Average car 0.164, local bus 0.090, regional railway 0.044 |
| Optional cars | Petrol 0.165, diesel 0.175, hybrid 0.111, battery electric 0.070 |
| Optional public transport | Scheduled long-distance bus 0.030, long-distance rail 0.026, combined urban rail 0.042 |
| Optional electric assistance | Pedelec 0.003 |

The fourth core candidate is household electricity at 0.406 kg CO₂e/kWh.

## 4. Source traceability

The [Phase 03 assessment](UK_GHG_Emission_Factor_Assessment.md) records verification on 13 December 2026. UBA's [passenger table](https://www.umweltbundesamt.de/system/files/medien/366/bilder/dateien/vtv_2024_pv_tab_pdf.pdf), page 1, uses 2024 estimates from TREMOD 6.71B. It includes operation and energy provision and conversion, with national occupancy and load assumptions. UBA's [Climate Change 16/2026](https://www.umweltbundesamt.de/system/files/medien/11850/publikationen/2026-03/16_2026_CC.pdf), Table 3 on page 22, reports 406 g CO₂e/kWh including upstream processes for 2025. Phase 04 checks pinned transcriptions rather than repeating the publisher download.

## 5. Schema

The [registry](../outputs/greenquest_emission_factors.json) uses schema 1.0.0 and dataset 1.0.0-rc.1. Stable IDs separate activity identity from source vintage. The [CSV](../outputs/greenquest_emission_factors.csv) contains the same record fields, including source row, reporting boundary, units and distinct evidence and applicability statuses. Source dates are fixed.

## 6. Normalization

Only the numerator mass unit changes. For example, 164 g CO₂e/passenger-km divided by 1,000 gives 0.164 kg CO₂e/passenger-km. The workflow never treats a vehicle-kilometre as a passenger-kilometre or applies a UK-to-Germany multiplier.

## 7. Missing values

Motorcycle has an empty CSV rate and JSON null. No UK replacement is supplied. Walking and conventional cycling assume zero operational propulsion only. Neither has a verified zero lifecycle rate. Confirmed zero activity is computable for a supported factor. Unknown, skipped or invalid quantities must remain identifiable omissions.

## 8. Transport

Multiply personal weekly distance by the confirmed service factor. The car average embeds 1.4 people per vehicle. Dividing by the user's occupancy again would understate this model estimate. The method cannot reconstruct actual individual vehicle performance. Generic bus and rail responses require clarification.

## 9. Electricity

Use monthly household consumption × 12 / 52 / residents, then multiply by the upstream-inclusive electricity factor. Equal allocation assumes an average month and equal resident shares. Positive integer household size is mandatory for monthly allocation. A separately supplied personal weekly quantity bypasses this step. The 2025 rate is provisional and represents a national domestic-generation proxy adjusted for losses. It does not resolve imports or tariffs.

## 10. Overlap prevention

A journey contributes through one selected rate. Do not separately add upstream energy, grid losses or fuel volumes. For vehicle charging already represented by travel, remove known overlapping kWh from the household reading first. If unresolved, report the risk and omit household power from the sum. In the opt-in electric car test, 100 passenger-km contributes 7.00 kg CO₂e. Unknown charging leaves this subtotal partial.

## 11. Worked examples

The illustrative activities are disjoint and the home quantity excludes charging overlap.

| Activity | Computation | Display kg CO₂e/week |
|---|---|---:|
| Average passenger car | 100 × 0.164 | 16.40 |
| Local bus | 30 × 0.090 | 2.70 |
| Regional railway | 60 × 0.044 | 2.64 |
| Personal weekly electricity | 25 × 0.406 | 10.15 |
| Covered activities | Sum before display rounding | **31.89** |

A separate household example gives 240 × 12 / 52 / 2 × 0.406 = 11.243076923… kg CO₂e/week/person, displayed as **11.24**. It replaces the personal electricity example if used in a weekly estimate.

## 12. Test results

All [29 cases](../outputs/greenquest_calculation_test_cases.csv) and [10 validation checks](../outputs/preprocessing_validation.csv) passed. Tests include negative quantities, missing answers, invalid resident counts, incompatible units, duplicate occupancy division, unconfirmed services, unsupported modes, extension gating and partial coverage. Decimal test columns preserve round-trip precision. Only display values are rounded to two decimals. Two consecutive runs reproduced all five files byte for byte. Checksums of the 30 earlier CSVs, six figures and original workbook remained unchanged. Git continued to ignore the workbook.

## 13. Integration requirements

The existing standalone calculator takes weekly quantities. Confirm personal distance and allocated electricity before mapping those fields. The lifestyle flow currently divides car emissions by Q4 and uses 4.33 weeks per month. A future implementation needs the passenger method, exact annualization, service confirmation, charging status and visible omitted components. Update both sets of prototype tests during integration. The [mapping](../outputs/greenquest_activity_mapping.csv) keeps extensions and ambiguous answers distinct.

## 14. Limitations

The German urban rate groups tram, urban rail and metro. Separate mode-specific rates and motorcycle emissions remain unsupported. The UK light-rail discrepancy of 21.21 versus 24.44 g CO₂e/passenger-km remains unresolved and does not affect any German core factor. National averages and different reference years limit precision. Refresh the provisional electricity rate when revised. This release has no formal approval.

## 15. Reproduction

Follow the [installation and run instructions](../PREPROCESSING.md#reproduce). The [R script](../scripts/04_emission_factor_preprocessing.R) uses the exported JSON for the reference calculations. Output consistency checks compare all fields and preserve typed nulls.
