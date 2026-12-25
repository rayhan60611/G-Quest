# EXP01 · EXP-06 through EXP-09

**Decision.** Retain balanced Random Forest at depth 4 as the validation-preferred research configuration. It met all preliminary criteria. The held-out results do not justify deployment or an inference about new populations.

The outcome is self-reported perceived difficulty over seven days. The 583 supervised ratings come from 103 Germany respondents. One further respondent had no supervised labels. All 41 non-target ratings stayed outside fitting and scoring. The fixed split contains 467 training observations from 82 people and 116 test observations from 21 people.

## EXP-06 · Comparators

Global and Challenge use the most frequent label overall and per challenge respectively, computed from each fitting partition alone. Challenge falls back to Global for unseen keys. Static uses the frozen catalogue labels, Medium for Zero Food Waste and Device Longevity and Easy for the other four. Eligibility, ranking and daily variants were excluded. Label and probability ties follow Easy, Medium, Hard.

## EXP-07 and EXP-08 · Inner validation

Seed 17 throughout. LR names give C then class weight. RF names give depth then weight. None means unrestricted depth in the depth position and no reweighting in the weight position. Balanced weights were computed by each estimator from its fitting labels. LR used L2, lbfgs, 500 iterations maximum and tolerance 1e-6. RF used 100 bootstrap trees, sqrt features, minimum leaf size 1 and one worker.

Individual fold Macro F1 and equally weighted mean with sample standard deviation follow. Display rounding did not affect selection.

| Method | Fold 1 | Fold 2 | Fold 3 | Mean | Sample SD |
| --- | --- | --- | --- | --- | --- |
| Global | 0.2222 | 0.2193 | 0.2493 | 0.2303 | 0.0166 |
| Challenge | 0.3436 | 0.3102 | 0.3858 | 0.3465 | 0.0379 |
| Static | 0.3138 | 0.3016 | 0.3818 | 0.3324 | 0.0432 |
| LR 0.1 None | 0.3779 | 0.3640 | 0.3618 | 0.3679 | 0.0088 |
| LR 0.1 balanced | 0.4034 | 0.3879 | 0.3511 | 0.3808 | 0.0269 |
| LR 1.0 None | 0.4020 | 0.3567 | 0.3437 | 0.3675 | 0.0306 |
| LR 1.0 balanced | 0.3997 | 0.4175 | 0.3883 | 0.4018 | 0.0147 |
| RF 4 None | 0.3944 | 0.3973 | 0.3583 | 0.3833 | 0.0217 |
| RF 4 balanced | 0.4108 | 0.4383 | 0.3707 | 0.4066 | 0.0340 |
| RF None None | 0.3913 | 0.3718 | 0.3969 | 0.3867 | 0.0131 |
| RF None balanced | 0.3516 | 0.4531 | 0.3525 | 0.3857 | 0.0583 |

The highest unrounded family means selected balanced LR with C 1.0 and balanced RF with depth 4. RF led by about 0.0048, a small gap relative to fold variation. No tie occurred. Exact ties would have favored smaller C or shallower depth, then no weighting, then LR across families.

## EXP-09 · Single held-out comparison

| Method | Accuracy | Macro F1 | Balanced accuracy |
| --- | --- | --- | --- |
| Global | 0.4914 | 0.2197 | 0.3333 |
| Challenge | 0.4655 | 0.3143 | 0.3450 |
| Static | 0.4828 | 0.3306 | 0.3609 |
| LR 1.0 balanced | 0.4483 | 0.4278 | 0.5018 |
| RF 4 balanced | 0.4655 | 0.4161 | 0.4934 |

RF Macro F1 exceeded both learned baselines (0.4161 vs 0.2197 and 0.3143). Balanced accuracy was 0.4934, above 1/3. Easy, Medium and Hard recalls were 0.6316, 0.1429 and 0.7059, all positive. RF accuracy was lower than the global majority's. LR had a higher held-out Macro F1 (0.4278), but the preferred family was locked before testing.

Hard recall satisfies the frozen nonzero requirement. Precision was only 0.3158 and F1 was 0.4364. Medium recall was particularly weak. The protocol set no separate operational threshold for Hard. Do not rely on these predictions for individual decisions.

Repeated ratings, a small holdout and inconsistent labels for identical features limit interpretation. No mobility subgroup met the frozen independent-support rules. Subgroup scores are suppressed. There is no fairness, population, completion or deployment claim. Future changes require a separate protocol and fresh independent evaluation data. Do not retune on this test set.

## EXP-10 · Final verification

The stored aggregates confirm the preliminary pass for Random Forest with `max_depth=4` and `class_weight=balanced`. The higher test Macro F1 for Logistic Regression does not change the validation decision. The static catalogue is a contextual comparator. Only Global and Challenge enter the baseline criterion.

| Actual rating | Predicted Easy | Predicted Medium | Predicted Hard |
|---|---:|---:|---:|
| Easy | 36 | 10 | 11 |
| Medium | 21 | 6 | 15 |
| Hard | 5 | 0 | 12 |

Only 6 of 42 Medium ratings were recognized. Of 38 Hard predictions, 26 were false positives, including 15 Medium ratings. The forest recognized 12 of 17 Hard ratings, with only 12 people contributing those 17 observations. Across the [full sample](SUMMARY.md), Easy outnumbered Hard by about four to one. Class weighting cannot increase the number of independent respondents.

For independent validation, preregister the configuration, feature mapping, baselines and acceptable Medium recall and Hard false-positive rate before collecting a new cohort. Recruit enough independent respondents across classes and mobility groups to estimate uncertainty by respondent. Evaluate once on unseen people. Extending the claim to other countries or challenges requires direct evidence from those settings.
