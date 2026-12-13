# GreenQuest | Phase 05 final quality audit

13 December 2026 · data-analysis · schema 1.0.0 · dataset 1.0.0-rc.1

## 1. Executive summary

The German registry is internally consistent and reproducible on the tested host. The initial reference calculator overstated coverage for empty input and counted duplicate subtotals. Both defects and the related input checks were corrected. The release files and all earlier analytical outputs remain byte-identical. The R implementation demonstrates a calculation contract. The Android app still uses its prototype.

## 2. Audit scope

Reviewed the four scripts, all 34 original CSVs, the JSON, six figures, workbook, local dependency inventory, documentation and ignore rules. Reviewed repository instructions, OWID export conventions, the Android calculator, survey, domain types, tests and recommender as read-only context. The independent [audit script](../scripts/05_quality_audit.R) reads the actual exports before rebuilding. It invokes only the calculator function definitions for adversarial tests and supplies its own inputs and expected results. The legacy suites run separately during regeneration. No application tests, model training, publishing or PDF generation took place.

## 3. Scientific methodology review

Reopened the [UBA 2024 passenger comparison](https://www.umweltbundesamt.de/system/files/medien/366/bilder/dateien/vtv_2024_pv_tab_pdf.pdf), p. 1, and [UBA Climate Change 16/2026](https://www.umweltbundesamt.de/system/files/medien/11850/publikationen/2026-03/16_2026_CC.pdf), Tables 2 and 3, during this audit. The 11 transport values and electricity entry match the GHG columns. These are national model estimates. Passenger-km include energy supply and conversion. The car rate embodies 1.4 people per vehicle. No additional division is justified. The verified 2024 core rates are 0.164, 0.090 and 0.044 kg CO₂e per passenger-km for average car, local bus and regional rail respectively.

The 2025 electricity estimate is 406 g CO₂e/kWh inclusive of upstream processes. The alternatives 344 g CO₂ and 352 g direct CO₂e per kWh use different boundaries. German generation adjusted for losses is a provisional national proxy, without import-resolved household accounting. Do not add grid losses or upstream emissions again. Allocate the monthly household reading after removing overlapping charging, multiply by 12/52 and divide by a positive integer resident count. Unknown charging overlap withholds positive electricity and records a reason. The reference cannot verify the user's metering.

The [UK release](https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026) stays separate. Workbook row 5469 gives 21.21 g CO₂e per passenger-km for light rail and tram. Reopening the [methodology](https://assets.publishing.service.gov.uk/media/6a2940543b15d05a7ce3202e/2026-GHG-conversion-factors-methodology-report.pdf), Table 25 p. 79, confirmed 24.44. The discrepancy remains open and does not affect Germany. Phase 05 compared the local workbook with the publisher digest established in Phase 03. It did not download the binary again.

## 4. Data integrity review

The [31 checks](../outputs/final_quality_audit_results.csv) passed. The workbook contains 8,740 unique IDs, 7,035 numeric cells including 178 explicit zeros, 1,705 missing and no negative values. Of the numeric entries, 6,584 are GHG and 451 energy conversions. The pool of 3,429 matched workbook rows includes 796 missing values. Its 17 UK references, 301 review rows and 3,111 exclusions reconcile. All 17 references use total CO₂e. No international percentage comparison was calculated.

Independent CSV parsing and unsimplified JSON parsing reconciled 15 unique IDs and 30 fields including explicit nulls. The four core and eight opt-in factors have UBA provenance and original values, years, denominators, boundaries and source locations. Optional records cover four car technologies, scheduled coach, long-distance rail, combined urban rail and pedelec. Walking and conventional cycling have operational propulsion assumptions only. Their original values are missing. Motorcycle remains unsupported with a null rate. A preliminary audit flag arose because CSV inferred double zero and JSON parsed integer zero. Both are numbers. The final comparison requires exact numeric equality and rejects string, boolean or null substitutions.

## 5. Independent calculation testing

The [current suite](../outputs/independent_calculation_tests.csv) now includes 24 more cases. See the [regression analysis](../audit/Independent_Validation_Report.md) for updated behavior.

At Phase 05, all 66 independent cases, 29 earlier cases and 10 preprocessing checks passed. The independent mix of 12.5 car, 4.25 local bus and 9.75 regional rail passenger-km gives 2.8615 kg CO₂e. At 260 kWh/month for three residents, weekly personal consumption is 20 kWh and emissions 8.12 kg CO₂e. A 3.5 kWh direct weekly input gives 1.421 kg CO₂e. Two small components sum to 0.0089 kg before rounding, displayed as 0.01. The historical four-component example still gives 31.89 kg CO₂e.

The suite covers tiny and fractional quantities, zero, null, negative, malformed and nonfinite inputs, household sizes, unsupported and ambiguous modes, all optional gates, units, occupancy, charging, duplicate codes, empty requests, absent required modes, partial coverage and schema rejection. A covered result concerns only supplied and explicitly required activities. An entirely unavailable request has no numeric subtotal.

## 6. Reproducibility assessment

Ran Phases 01–04 in order from the repository root and repeated them twice in fresh temporary trees under this directory using separate Rscript --vanilla processes. Only source scripts, workbook, checksum documentation and ignore rules were copied. [SHA-256 results](../outputs/reproducibility_audit.csv) match for 34 CSVs, one JSON, six PNGs and the workbook. The original workbook digest is recorded in the [dataset note](../datasets/README.md). Each UK candidate and reference value was compared numerically with the Excel cell. Phase 02 also checks XML decimal agreement.

The host provided Linux, R 4.6.2, readxl 1.6.0, jsonlite 2.0.0, UTF-8, PNG support, Git and GNU sha256sum. The clean trees inherited installed libraries, graphics stack and Git context. This tests empty output directories, not a fresh OS, independent package installation or cross-platform rendering. The optional live PDF procedure requires curl and Poppler. No machine-specific absolute paths are needed by the scripts. See [run instructions](../README.md#phase-05--independent-quality-audit).

## 7. Documentation assessment

Relative file targets resolve. Official UBA and UK landing pages and cited PDF tables were reviewed. Automated file checks exclude heading fragments and network availability. The six figures distinguish counts from missing percentages and use readable labels at native resolution. Original phase reports retain their historical examples. Phase 03 used the questionnaire's 4.33 approximation. The current R contract uses 12/52. The inspection note now links forward. The dataset remains a technical review candidate without academic or team sign-off. It is not a training set.

## 8. Repository hygiene assessment

The workbook, .r-library, temporary files and local execution TXT are ignored. A pattern scan of publishable text found no obvious credentials, personal email addresses or local home paths. This limited check does not certify repository history or binary content.

The largest export is the 1,254,375-byte assessment CSV. The candidate input and assessment share records for traceability. The 2.7 MiB local package installation is excluded. Empty .gitkeep placeholders in populated outputs and visualizations are redundant but harmless. Keep the raw directory placeholder. No pre-existing file was deleted.

[README attribution](../README.md#source-attribution) identifies UK Crown material under the [OGL v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/) and UBA as the German data source, with modifications disclosed. [UBA terms](https://www.umweltbundesamt.de/datenschutz-haftung-urheberrecht) distinguish reusable data from other website materials. Preserve attribution when redistributing extracts. Review exceptions before including third-party graphics or documents. The root MIT licence does not establish rights to third-party material.

## 9. Identified issues and corrections

Severity reflects impact on interpretation, calculations or publication. No Critical issue was identified.

| Severity | Affected file and evidence | Impact | Correction or recommended action | Status |
|---|---|---|---|---|
| High | scripts/04_emission_factor_preprocessing.R, weekly(car,car) returned 32.8 for the same 100 km subtotal | Duplicate weekly emissions | Withhold repeated activity codes, report duplicate_activity and require pre-aggregated disjoint trips | Fixed |
| High | Same script, weekly() returned covered with NA, NULL arguments could disappear and intended scope was implicit | Missing data looked complete | Return unavailable for empty input, validate components, expose scope and optional required codes | Fixed |
| Medium | Same script, read path did not check schema_version | Incompatible schemas could be consumed | Require the exact supported string before use | Fixed |
| Medium | Same script, a one-cell matrix passed numeric checks and NaN was treated as missing | Malformed scalar inputs could enter calculations | Reject array quantities and resident counts, invalid codes and NaN | Fixed |
| Medium | PREPROCESSING.md and weekly(), average and specific car codes could label the same trip | Duplicate journeys across different codes cannot be inferred | Require disjoint journeys and design trip identity or mutually exclusive mappings before integration | Documented, open |
| Medium | lib/lifestyleQuestionnaire.ts and lib/carbonCalculator.ts use prototype constants, Q4 division or different input periods | Direct factor replacement would misstate results | Review inputs, service confirmation, charging and tests before switching | Open, outside scope |
| Medium | UK_GHG_Emission_Factor_Assessment.md and UK reference row 5469 differ from printed Table 25 | UK tram use could be misleading | Maintain the hold and seek publisher clarification before UK use | Open, isolated |
| Medium | README.md lacked explicit redistribution and change notices | Standalone reuse could lose attribution | Added UK and UBA notices. Include them in publication packages | Fixed locally |
| Low | README.md and Phase 01/03 reports omitted Git dependency or current cross-phase guidance | Confusing reproduction and annualization | Documented Git checkout, local library, completed checks and phase distinction | Fixed |
| Low | scripts/05_quality_audit.R initially treated integer 0 and double 0 as different JSON types | False failure for two method assumptions | Compare only numeric pairs by exact value | Fixed in audit |
| Informational | scripts/02–04 repeat digest and CSV checks, Phase 04 pins byte hashes | Line endings or changed source snapshots can force review | Preserve independent checks. Reassess pins on reviewed releases only | Retained |
| Informational | outputs/.gitkeep and visualizations/.gitkeep are redundant | Negligible clutter | Retain pending repository cleanup | Retained |

No source value, activation class, boundary, dataset or schema changed. The reference safeguards affect invalid requests only. No release candidate version increment is warranted.

## 10. Remaining limitations

No full lifecycle inventory, service-specific German tram or metro factors, motorcycle value, actual vehicle occupancy model or tariff-specific electricity estimate is available. The electricity year is provisional. Fresh-environment installation and Android execution remain untested. The audit does not authenticate arbitrary third-party registries. The reference requires callers to supply disjoint activities and reliable charging information.

## 11. Application integration readiness

The project aims to encourage achievable habits. The rule engine filters for feasibility and scores preferences, difficulty, estimated reductions and hotspots. Carbon estimates can influence ranking. The observed implementation is not solely a carbon-minimization objective, and this analysis does not measure adherence. Do not change recommendation rules through this dataset. Before integration confirm Q1 personal distance, Q2/Q3 service breakdown, monthly versus weekly inputs, resident validation, charging overlap and user-visible omissions. Update Android tests and verify ranking behavior separately. Food, waste and general consumption remain qualitative for this calculator.

## 12. Final technical verdict

| Area | Verdict | Basis |
|---|---|---|
| Academic data analysis | PASS | Reproducible evidence, source distinctions and explicit limits support the stated indicative scope. |
| Dataset release candidate | PASS | All records, types, sources, gates and calculations passed for technical review. |
| GitHub publication | CONDITIONAL PASS | Ignore and attribution controls are present. Review the redistribution scope before publishing. |
| Android integration | FAIL | Current application semantics and tests remain incompatible with direct substitution. No integration was performed. |

These are audit findings, not approval to publish or deploy.
