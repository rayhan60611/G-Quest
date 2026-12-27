# EXP02-02 · Paired feature sets v1

The fixed EXP02 survey has 111 consented submissions and 22 columns. The Germany cohort has 109 submissions and 654 ratings. Of those, 108 submissions contribute 613 supervised ratings. The remaining submission contributes only non-targets. Retain all six ratings per submission across the supervised and non-target partitions. These are label categories, not evaluation splits.

## Reproduction

Run at repository root with UTF-8, GNU sha256sum, R and jsonlite on the R library path. The earlier standalone audit still uses base R. Preparation reuses EXP01's manifest, checkbox parser, habit mapping and project() function, including its in-memory JSON conversion. The audit requires both original private snapshots for its aggregate comparison. No prepared EXP01 files or splits are read.

```sh
Rscript --vanilla ml/experiments/exp02/test.R
Rscript --vanilla ml/experiments/exp02/prepare.R
Rscript --vanilla ml/experiments/exp02/prepare.R
(cd ../PrivateData/EXP02/prepared-v1 && sha256sum -c SHA256SUMS)
```

The first run publishes the three CSVs and SHA256SUMS only after validation and CSV round trips. Subsequent runs rebuild privately and compare all files byte for byte without overwriting. Run with an owner-only EXP02 directory. The output directory uses 0700 and each file uses 0600. Keep this directory outside Git.

## Files and predictor boundaries

| File | Rows | Columns including metadata | Predictors |
|---|---:|---:|---:|
| A.csv | 613 | 20 | 17 |
| B.csv | 613 | 42 | 39 |
| non_targets.csv | 41 | 42 | 39 retained for audit only |

The first three columns are always metadata. Use submission_id only for future grouping, challenge_id for alignment checks and target for the original label. Never include these three columns in X. Private submission IDs are deterministic ordinals within the frozen Germany cohort, unrelated to timestamp values. A and B have identical keys, labels, order and baseline values. Rows follow submission order then the EXP01 challenge order. Timestamps, willingness, unrelated ratings, identifiers and target-derived fields do not enter either feature matrix. One ambiguous willingness selection has no effect on row inclusion.

### Dataset A · EXP01 baseline

Columns 4–9 are challenge indicators in the order below. Column 10 is available daily minutes divided by 1440, with the original fixed −1 sentinel for unknown. Columns 11–14 identify answered, unknown, skipped or untouched time. Columns 15–20 encode the corresponding G2 habit as false, true, unknown, skipped, untouched or withheld. Explicit none means false. Survey blanks in time mean unknown. Of 613 supervised ratings, 104 have unknown time and 45 have explicit zero. The normalization is a fixed unit conversion.

### Dataset B · 22 additional columns

Only the matching challenge block is active. All unrelated blocks contain structural zeros. Each categorical block activates exactly one indicator, including explicit inapplicability where available. Numeric blocks use an unscaled count and answered/unknown flags. An applicable blank has CSV NA in its value slot and unknown=1. An explicit zero has value 0 and answered=1. Inactive count slots have value 0 and neither flag set. Read NA as missing. No missing row was dropped.

| Challenge | Columns and mobile key | Ordered suffixes | Easy / Medium / Hard | Context known / supervised |
|---|---|---|---|---:|
| Green Commute | 21–24 active_travel_feasibility | yes, no, not_applicable_no_short_car_journeys, unknown | 55 / 33 / 6 | 94 / 94 |
| Public Transport Day | 25–28 public_transport_feasibility | yes, no, not_applicable_no_car, unknown | 79 / 14 / 9 | 102 / 102 |
| Plant-Based Meal | 29–31 plant_based_capacity_week | value, answered, unknown | 36 / 41 / 27 | 102 / 104 |
| Zero Food Waste | 32–34 food_waste_incidents_30_days | value, answered, unknown | 53 / 37 / 14 | 99 / 104 |
| Energy Saver | 35–38 electricity_control | full_control, partial_control, no_control, unknown | 54 / 47 / 6 | 107 / 107 |
| Device Longevity | 39–42 device_maintenance_ability | independent, with_assistance, currently_unable, unknown | 41 / 43 / 18 | 101 / 102 |

Totals are 318 Easy, 215 Medium and 80 Hard. Context is known for 605 of 613 ratings, including explicit travel inapplicability. Eight ratings retain unknown context. The 41 separate non-targets comprise 23 “Not possible for me”, 12 “Not applicable” and 6 “Unable to judge”. These labels never become predictors or Hard ratings.

## Limitations

The plant-based capacity outlier of 100 main meals/week was retained unchanged. Food waste counts reach 50 incidents in 30 days and use a separate unit. Travel inconsistencies remain as reported. Do not equate reported ability with eligibility. Any learned scaling or imputation must wait until training and be fitted exclusively within each training fold. Keep all ratings from each submission together. The snapshot cannot confirm distinct people or establish independence from EXP01. This exploratory preparation provides no performance evidence.
