# Independent validation of conversion factors

## Purpose and provenance

This AI-assisted Python cross-check supplied through ChatGPT tests whether a second implementation can reconstruct the R results from the local source files. Codex repeated the check after the publication rename. Independence here refers to the implementation language and parsing path. No human audit, academic approval or fresh publisher verification is implied.

## Reproduction

Follow the [source instructions](../datasets/README.md) and [R workflow](../README.md) through Phase 05. From the repository root run the following command using standard-library Python 3 with assertions enabled.

```bash
python3 GQuest_EDA_UK_GHG/audit/independent_validation.py GQuest_EDA_UK_GHG
```

Use a trusted input directory containing only the pinned workbook. The [script](independent_validation.py) reads the first XLSX with fixed worksheet and row assumptions. Do not set PYTHONOPTIMIZE or use -O. Compare the printed SHA-256 with the published project checksum. The original and renamed scripts produced identical output on the same inputs.

## Results and interpretation

| Evidence | Finding |
|---|---|
| ZIP/XML workbook reconstruction | 8,740 unique IDs and rows, 7,035 numeric values including 178 zeros, 1,705 missing and no negatives |
| Conversion types | 6,584 available GHG values and 451 energy conversions. Of 3,425 total CO₂e rows, 2,622 have a value. |
| Grouped outputs | Seven summary tables reconciled. Source cells matched for 3,429 candidates and their assessments, including 17 shortlisted UK references. Another 301 require review and 3,111 were excluded. |
| Registry | All 450 fields across 15 rows matched semantically between CSV and JSON. The German comparison uses fixed expected values. The R audit checks the complete set of 12 external factors and their eligibility. |
| Reproduction | All 42 entries in the [rebuild manifest](../outputs/reproducibility_audit.csv) matched by hash. Python reads existing files. The R audit performs the rebuilds. |
| Decimal arithmetic | Independently recomputed 31.89 kg CO₂e per covered week and 11.243076923… kg CO₂e per person per week for the separate shared electricity example. |

Python inspected 29 original and 90 independent saved cases. The earlier baseline contained 66 independent cases before the 24 regressions. The [R audit](../scripts/05_quality_audit.R) separately executed calculator tests and checked 10 preprocessing and 31 audit results. See the regression evidence below and the [R quality audit](../reports/UK_GHG_Final_Quality_Audit.md) for limitations of key matching, reused libraries and methodological scope. These checks do not test Android or establish the validity of national averages for an individual.

## Defects, negative findings and regression evidence

| Question | Reproduction before correction | Decision and behavior after review |
|---|---|---|
| Direct product overflow | The largest finite double multiplied by 0.164 was finite. Every verified rate is positive and below one. | No direct rate-product overflow confirmed. No new scientific limits. |
| Monthly conversion | With the largest finite monthly quantity and two residents, multiplying by 12 overflowed before division. A finite answer was rejected. | Confirmed. Use the equivalent grouped ratio only when the annual intermediate overflows. The result is about 8.4215 × 10³⁰⁶ kg in this numerical stress test. |
| Sum overflow | Six individually finite subtotals could return covered with infinity. | Confirmed. The aggregate is unavailable with reason `aggregate_overflow`. |
| Positive underflow | The smallest positive representable distance yielded covered zero. | Confirmed. An unrepresentable positive product or allocation gives `numeric_range`. |
| Complex numbers | R rejected complex quantities, household sizes and subtotals. | The reported acceptance was not reproduced. Explicit real scalar checks and regressions include a complex value whose imaginary part is zero. |
| Fabricated component | A three-column row with an unknown activity, ok and 9 kg returned covered. An invented failure reason with a missing subtotal survived validation. | Confirmed. The aggregator replays the input attached by the component function and compares the full result. A missing request or altered component is invalid. |
| Invalid units or nonfinite rows | The component API already rejected incompatible units. The old aggregate rejected an individual infinite subtotal but lacked evidence of its original input unit. | No direct unit or individual infinity acceptance confirmed. Replay detects a changed denominator and other substitutions. |
| Same journey under two codes | Two 10 km entries for average and petrol cars, with the extension explicitly enabled, gave 3.29 kg. | This is correct for distinct trips. Without trip identities it cannot establish a duplicate. Do not reject equal distances. Require disjoint allocations or stable trip IDs at integration. |

The R behavior revision is **07A**. Its stricter in-memory contract requires new components from `component()`. Do not persist the attached request or log private inputs. Replaying a request checks consistency and cannot authenticate a journey. Neither registry nor schema version changes because both exports are byte-identical. If the calculator is distributed as a separate library, document the incompatibility with manually constructed rows before publishing its API.

All 29 original cases, 90 independent cases (66 retained plus 24 added), 10 preprocessing checks and 31 quality checks passed. The first 66 independent rows matched the prior bytes. Earlier example results remain 31.89 kg CO₂e per covered week and 11.243076923… kg for the separate shared household example. Only the independent test CSV and final audit results CSV changed among pre-existing analytical outputs. The two clean output builds matched the 42-entry manifest, including the workbook. They reuse host libraries and Git context. No fresh OS installation was tested.
