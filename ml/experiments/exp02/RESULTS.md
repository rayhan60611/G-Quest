# EXP02 · Final research results

**Adding a fourth input did not consistently improve perceived-difficulty estimates.** Across five outer folds, the mean change in Macro F1 was +0.0113 for Random Forest and −0.0058 for logistic regression. Both differences were small relative to their variation across folds. Giving Medium more weight recovered some overlooked Medium ratings at a cost in precision and overall class balance.

## Final survey and preparation

The final 22-column snapshot contains 111 consented submissions. No further survey collection is planned. Two responses were outside Germany. Of 109 eligible submissions, 108 supplied at least one supervised rating. R retained all 654 ratings for audit. The analysis used 318 Easy, 215 Medium and 80 Hard responses. The other 41 were kept separately as “Not possible for me” (23), “Not applicable” (12) and “Unable to judge” (6). None became Hard by recoding.

R verified source hashes and response domains, screened for repeated answers and reshaped each submission into six challenge rows. No exact answer vectors repeated. A contradictory willingness selection was flagged without excluding the associated ratings. The submission key was used for grouping only. Identifiers, timestamps, willingness and other difficulty ratings were excluded from predictors.

| Representation | Conceptual inputs | Encoded predictors |
|---|---|---:|
| A | Challenge, daily minutes, corresponding existing habit | 17 |
| B | A plus the context applicable to the current challenge | 39 |

The fourth input represents walking/cycling or public transport feasibility, plant-based meal capacity, food-waste incidents, household electricity control or maintenance ability. Each has its own encoding. R preserved explicit zero, unknown and inapplicability. Context was available for 605 of 613 supervised ratings. All eight missing-context rows remained in both datasets. The numeric evaluation projection used separate log(1 + count) transforms, including log(101) for the recorded 100 meals/week. [Feature definitions](FEATURES.md) describe the masked zero placeholders and fixed time scaling.

## Evaluation design

[Five outer folds and three inner folds per outer iteration](PROTOCOL.md) used seed 17 and submission grouping as the participant proxy. All ratings from a submission stayed together. Both representations and all comparators used identical held-out rows. Each outer test fold contained 21–22 submissions, 63–64 Easy, 43 Medium and 16 Hard ratings. Each procedure covered each supervised rating once.

The fixed balanced models used the EXP01 settings. Logistic regression (LR) used L2, C=1 and lbfgs. Random Forest (RF) used 100 bootstrap trees, maximum depth 4 and square-root feature sampling. Training partitions alone determined class frequencies and both learned majorities. The static comparator used catalogue labels. It does not evaluate the app's rule-based ranking.

## Outer results

The primary measure is the equal-fold mean of the three-class Macro F1, with sample standard deviation across folds. Other columns are equal-fold means. Hard FPR is the fraction of true non-Hard ratings predicted Hard.

| Procedure | Macro F1 ± SD | Balanced accuracy | Accuracy | Medium precision | Medium recall | Hard FPR |
|---|---:|---:|---:|---:|---:|---:|
| Global majority | 0.2277 ± 0.0006 | 0.3333 | 0.5188 | 0.0000 | 0.0000 | 0.0000 |
| Challenge majority | 0.3142 ± 0.0265 | 0.3542 | 0.5106 | 0.3555 | 0.2419 | 0.0000 |
| Static catalogue | 0.3328 ± 0.0152 | 0.3588 | 0.4959 | 0.3896 | 0.3721 | 0.0000 |
| LR A | 0.4413 ± 0.0535 | 0.5044 | 0.4683 | 0.3907 | 0.2977 | 0.2570 |
| LR B | 0.4354 ± 0.0399 | 0.4810 | 0.4714 | 0.3953 | 0.3209 | 0.2534 |
| RF A | 0.4233 ± 0.0493 | 0.4925 | 0.4829 | 0.4017 | 0.1860 | 0.2758 |
| RF B | 0.4346 ± 0.0396 | 0.5104 | 0.5106 | 0.4551 | 0.1581 | 0.2646 |
| Weight-selected RF A | 0.4168 ± 0.0433 | 0.4730 | 0.4764 | 0.3817 | 0.2744 | 0.2496 |
| Weight-selected RF B | 0.4245 ± 0.0521 | 0.4899 | 0.4878 | 0.4104 | 0.2186 | 0.2534 |
| Locked preference policy | 0.4165 ± 0.0325 | 0.4576 | 0.4666 | 0.3838 | 0.3628 | 0.2235 |

Always predicting Easy gave 51.88% accuracy but missed every Medium and Hard rating. All four fixed models exceeded all three baselines on mean Macro F1. LR A had the largest observed mean Macro F1 and RF B the largest balanced accuracy. These descriptive comparisons do not authorize a new model choice.

### Paired changes and Medium weighting

| Within-fold contrast | Δ Macro F1 ± SD | Δ Medium precision | Δ Medium recall |
|---|---:|---:|---:|
| LR B minus A | −0.0058 ± 0.0415 | +0.0046 | +0.0233 |
| RF B minus A | +0.0113 ± 0.0285 | +0.0535 | −0.0279 |
| Weight-selected minus fixed RF A | −0.0065 ± 0.0145 | −0.0200 | +0.0884 |
| Weight-selected minus fixed RF B | −0.0101 ± 0.0226 | −0.0447 | +0.0605 |

These differences use unrounded fold scores. [Inner validation](INNER_RESULTS.md) considered Medium multipliers 1.0, 1.25, 1.5 and 2.0 relative to balanced weights. Alternatives needed higher Macro F1 and Medium recall without worse Medium precision, balanced accuracy or Hard FPR, plus positive recall for every class. Only B in fold 1 and A in fold 2 selected 1.25. The other eight choices retained 1.0. Each weighting contrast therefore depends on a single changed fold.

The locked policy used RF B ×1.25, RF A ×1.25, LR B, LR B and fixed RF B in order. It estimates the performance of that selection procedure across folds. It does not identify a single fitted model for serving.

## Pooled confusion matrices

Each cell below is one actual-class row with predicted counts in **Easy / Medium / Hard** order. Pooling helps interpret errors. The primary comparisons above average fold metrics separately.

| Procedure | Actual Easy (318) | Actual Medium (215) | Actual Hard (80) |
|---|---|---|---|
| Global majority | 318 / 0 / 0 | 215 / 0 / 0 | 80 / 0 / 0 |
| Challenge majority | 261 / 57 / 0 | 163 / 52 / 0 | 43 / 37 / 0 |
| Static catalogue | 224 / 94 / 0 | 135 / 80 / 0 | 48 / 32 / 0 |
| LR A | 168 / 90 / 60 | 74 / 64 / 77 | 11 / 14 / 55 |
| LR B | 174 / 84 / 60 | 71 / 69 / 75 | 14 / 20 / 46 |
| RF A | 204 / 49 / 65 | 93 / 40 / 82 | 18 / 10 / 52 |
| RF B | 226 / 33 / 59 | 99 / 34 / 82 | 19 / 8 / 53 |
| Weight-selected RF A | 189 / 72 / 57 | 80 / 59 / 76 | 16 / 20 / 44 |
| Weight-selected RF B | 203 / 58 / 57 | 90 / 47 / 78 | 13 / 18 / 49 |
| Locked preference policy | 170 / 97 / 51 | 69 / 78 / 68 | 11 / 31 / 38 |

RF B recognized only 34 of 215 Medium ratings. It called 141 non-Hard ratings Hard while correctly recognizing 53 Hard ratings. The policy recognized 78 Medium ratings but only 38 Hard ratings. This matters for ranking because an exaggerated difficulty estimate could demote a feasible activity. [Detailed outer tables](OUTER_RESULTS.md) include all per-fold and pooled metrics.

## Interpretation limits

EXP02 overlaps EXP01. The survey cannot authenticate unique individuals, and repeated ratings within a submission are correlated. Training sets overlap across folds. Fold SDs are descriptive, not confidence intervals. Small Hard support, self-reported context and effort, missing data and unusual counts constrain generalization. The measured outcome was perceived seven-day difficulty. Neither completion, safety, ranking benefit nor calibration was established. No independent external validation or production release is claimed.
