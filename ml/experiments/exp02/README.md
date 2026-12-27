# EXP02 · Contextual perceived difficulty

**Research complete.** The 111-response snapshot is final. No further survey collection is planned. Production personalized ML remains disabled. The [existing EXP01 demonstration](../exp01/RENDER.md) stays unchanged.

Start with the [final assessment and hybrid strategy](SUMMARY.md) or the [model comparisons and confusion matrices](RESULTS.md).

## Method and findings

R audited the frozen source, preserved missing states and original labels, and produced paired representations of the same 613 supervised ratings. [A uses three conceptual inputs and B uses four](FEATURES.md), encoded into 17 and 39 predictors. The [protocol](PROTOCOL.md) grouped submissions across five outer folds and three inner folds per iteration with seed 17. R projected each partition separately. Scikit-learn 1.5.1 compared fixed logistic regression and Random Forest configurations against three baselines.

[Inner validation](INNER_RESULTS.md) locked weighting and preference decisions before [outer evaluation](OUTER_RESULTS.md). Context changed mean Macro F1 by −0.0058 for logistic regression and +0.0113 for Random Forest. Weighting improved Medium recall at a cost in precision and Macro F1. The locked policy averaged 0.4165 Macro F1. These measurements concern self-reported difficulty, not ranking effectiveness. The survey overlaps EXP01 and cannot establish independent external validity.

## Reproduce the report from aggregates

From the repository root with Python 3 and GNU coreutils, run

```sh
set -o pipefail
p=ml/experiments/exp02
sha256sum "$p/outer_results.json" "$p/OUTER_RESULTS.md"
python3 -B -m ml.experiments.exp02.outer_report | cmp - "$p/OUTER_RESULTS.md"
```

Expected SHA-256 values

```text
860b1fa3ef2113ac44fb1792a7f6f9a7c8406129dd63cda0fa4a3a21b1aac94f  outer_results.json
b152fd68024d4a42ffff6812b5da4a574accd54ebfa9a8b785a4b80a3bbfb316  OUTER_RESULTS.md
```

The standard-library reporter validates all 50 stored procedure/fold summaries against aggregate confusion counts. A successful byte comparison produces no output. Omit the pipe to read the report. This route needs no private data, estimator or network connection. Do not rerun inner.py or outer.py to produce documentation.

For additional tests use R and the experiment Python environment with scikit-learn 1.5.1. The synthetic preparation test also needs jsonlite and the existing EXP01 directory layout. The Python suite uses mocks, synthetic examples and saved aggregates.

```sh
for check in test test_folds test_inner test_outer; do
  Rscript --vanilla "ml/experiments/exp02/$check.R" || exit 1
done
python -B -m unittest ml.experiments.exp02.test_inner ml.experiments.exp02.test_outer
```

## Audit reference

The original private audit used base R, UTF-8, GNU sha256sum and both pinned survey snapshots. The [feature notes](FEATURES.md) and [protocol](PROTOCOL.md) document private preparation and allocation. Keep all source surveys, memberships, projections, credentials, decisions and model files outside Git. Only the aggregate results and reviewed source belong here.

## Cohort and data quality

The final snapshot contains 111 responses and 22 columns. The 21 question headers match EXP01 in order. The first field is a timestamp rather than a participant key. All 111 consented. Two non-Germany responses were excluded from cohort statistics. Of 109 Germany submissions, 108 contributed at least one supervised rating and one contributed only non-targets.

All timestamps parsed. There were zero repeated timestamps, zero repeated complete answer vectors excluding timestamps, and zero repeats on columns 3–15 alone. These are screening checks. Matching answers would not establish a duplicate, and different answers do not prove distinct people. No rows were removed as duplicates. **108 is the contributor count using one submission per person as a working assumption.** The number of independent people cannot be confirmed from this export. Six ratings from a submission are correlated. No cross-snapshot linkage was attempted.

| Measure | EXP01 | EXP02 |
|---|---:|---:|
| Consented / Germany / contributing submissions | 106 / 104 / 103 | 111 / 109 / 108 |
| Ratings / supervised / non-target | 624 / 583 / 41 | 654 / 613 / 41 |
| Easy / Medium / Hard ratings | 304 / 204 / 75 | 318 / 215 / 80 |
| Submissions with any Easy / Medium / Hard | 99 / 85 / 55 | 104 / 90 / 59 |
| Reported daily minutes / explicit zeros | 86 / 7 | 91 / 8 |

Class contributor groups overlap. Easy remains roughly four times as frequent as Hard. The 30 extra supervised ratings are an aggregate difference, not evidence of 30 independent observations.

All 111 bicycle-access cells were blank, including all 109 in Germany. Other blanks occurred only in Germany, with 2 for travel mode, 12 for car distance, 2 for meal capacity, 5 for waste, 1 for maintenance ability and 18 for minutes. All other fields had zero blanks. Keep blanks unknown without guessing skip reasons. Daily minutes ranged from 0 to 120 with median 10 in both cohorts. In EXP02, 83 reported positive minutes. An explicit zero remains answered.

No invalid numeric formats, unknown categories, invalid difficulty labels or habit selection violations were found. One willingness response combined “I have not decided yet” with a specific choice, violating EXP01 exclusivity. Flag willingness as ambiguous and exclude that field from prediction. Retain all original ratings. Do not silently correct plausibility flags below.

## Germany ratings and habits

Each row sums to 109 across the six original rating labels. Only the first three labels are supervised. Habits follow the corresponding G2 checkbox. None means false for all six, and no response was withheld.

| Challenge | Easy | Medium | Hard | Not possible for me | Not applicable | Unable to judge | Habit yes / no |
|---|---:|---:|---:|---:|---:|---:|---:|
| Green Commute |55|33|6|5|7|3|63 / 46|
| Public Transport Day |79|14|9|3|4|0|90 / 19|
| Plant-Based Meal |36|41|27|5|0|0|42 / 67|
| Zero Food Waste |53|37|14|4|0|1|63 / 46|
| Energy Saver |54|47|6|2|0|0|78 / 31|
| Device Longevity |41|43|18|4|1|2|48 / 61|
| Total |318|215|80|23|12|6| |

## Fourth input · challenge-specific context

Compare with `lib/questionnaireV2.ts`, `questionnaireValidation.ts` and `questionnaireAdapters.ts`. All six concepts have mobile fields. Valid means structurally compatible, including explicit feasibility inapplicability. Old coverage uses 104 Germany submissions. Current coverage uses 109. The final column counts supervised ratings with valid context.

| Challenge and mobile key | EXP01 valid | EXP02 valid / blank | Observed categories or range | Covered targets |
|---|---:|---:|---|---:|
| Green Commute · T5 active_travel_feasibility |104|109 / 0|Yes 41, no 13, no short car journeys 55|94 / 94|
| Public Transport Day · T4 public_transport_feasibility |104|109 / 0|Yes 37, no 13, no car travel 59|102 / 102|
| Plant-Based Meal · F1 plant_based_capacity_week |102|107 / 2|0–100 main meals/week, median 3, 26 zeros|102 / 104|
| Zero Food Waste · F2 food_waste_incidents_30_days |100|104 / 5|0–50 incidents, median 2, 43 zeros|99 / 104|
| Energy Saver · E3 electricity_control |104|109 / 0|Full 52, partial 51, none 6|107 / 107|
| Device Longevity · C1 device_maintenance_ability |103|108 / 1|Independent 79, assisted 15, unable 14|101 / 102|

Context is available for 605 of 613 supervised ratings. Only 506 also have known minutes and disclosed habits. These counts describe coverage, not a complete-case filter. Keep missingness explicit. Each context needs its own meaning and encoding alongside challenge, minutes and corresponding habit. Never pool unrelated units as a single numeric scale.

- **T5 and T4.** Use separate nominal indicators for yes, no and the field-specific inapplicable state. These questions closely resemble challenge feasibility and may proxy perceived effort. They do not determine the rating. With zero car distance, 17 reported active replacement and 13 transit replacement feasibility. With positive distance, 10 indicated no car travel for transit, up from 8 in EXP01. Preserve these mobile warning cases. Do not infer eligibility or substitute target non-applicability.
- **F1.** A self-estimate of capacity could proxy expected difficulty. Keep a nonnegative integer and missing flag. One value exceeded 21 in each snapshot. Mobile validation permits it, but 100 main meals/week warrants review before scaling. Do not cap or discard automatically.
- **F2.** A retrospective behavior count is less directly tied to the future rating but overlaps with the existing habit. Keep a nonnegative count and missing flag. One count exceeded 30 in each snapshot. Multiple incidents per day are possible. Both numeric fields retained their EXP01 ranges and medians.
- **E3.** Control may proxy agency and perceived feasibility. Use explicit categories without assuming equal spacing. No control remains sparse (6 versus 5).
- **C1.** Ability closely parallels feasibility. Preserve assisted, independent, unable and missing as distinct states. Unable is not a difficulty label.

All six questions precede the rating block and can be asked before prediction. None requires a label-derived value. Same-survey self-report can still inflate associations. Keep timestamps, identifiers, willingness, other ratings and target-derived fields out of predictors. Any future transformations learned from data must be fitted within training data only. The existing serving contract and production approvals are unchanged.
