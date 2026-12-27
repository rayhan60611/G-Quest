# EXP02-03 · Frozen grouped evaluation protocol

**Exploratory validation in an overlapping survey cohort.** Many respondents also took part in EXP01. This design estimates performance on held-out submissions for the same six perceived-difficulty questions. It cannot establish independent external validity, completion likelihood, recommendation benefit or production readiness.

## Frozen membership

The [prepared datasets](FEATURES.md) contain 613 supervised ratings from 108 contributing Germany submissions (318 Easy, 215 Medium, 80 Hard). Exclude all 41 non-target ratings and the submission without any supervised label. Each submission is the grouping proxy. Multiple submissions by the same individual cannot be ruled out.

Run from repository root with base R and GNU sha256sum.

```sh
Rscript --vanilla ml/experiments/exp02/test_folds.R
Rscript --vanilla ml/experiments/exp02/freeze_folds.R
```

The second command verifies the pinned inputs, regenerates assignments and verifies the saved bytes. It creates the private directory only if absent. Use the existing manifests under `../PrivateData/EXP02/folds-seed17-v1/` for future work. Require SHA-256 `dfd4fdef50d91f47a952b4793f68469aa3b107db344679ebb6672a521c4210ea` for SHA256SUMS and check every listed file plus the inputs in inputs.sha256. Stop on mismatch. No seed search or reassignment.

- outer.csv contains one test-fold number per submission. For outer fold o, train on the complement of o.
- inner.csv contains one validation-fold number per submission within each eligible outer training partition. Filter by o first. For inner fold i, train on the other two inner folds only. Never take the complement against the full dataset.
- Join by submission_id for each split. Require exact submission/challenge/target alignment and identical A columns in B. All candidates and baselines share the same held-out rows. Each supervised row receives one outer prediction per procedure. Inner validation membership covers each outer training row exactly once.
- R uses seed 17 once per plan, Mersenne-Twister, radix-sorted keys and seeded tie ordering. Divide each group's class counts by the desired per-fold totals. Place groups in descending squared vector length into the least-cost available fold by dot product. Sizes differ by at most one group. Improve normalized class balance with the best pairwise swap until no reduction above 1e-12 remains. Repeat inside each outer training subset using the continuing RNG stream. Labels are used here for stratification and support checks only. No predictive results enter allocation.

## Feature contract

Use `predictors(data, "A")` or `predictors(data, "B")` from folds.R separately on each partition. Enforce the ordered allowlist. Keep submission key, challenge verification key and target outside X. Only the six challenge indicators encode challenge identity. Exclude timestamps, willingness, unrelated ratings and outcome-derived fields.

Preserve A's fixed minutes/1440, unknown sentinel −1, time states and corresponding-habit indicators. Preserve all B categorical indicators including travel inapplicability. For the two additional count columns independently apply natural log(1 + count) to reduce scale differences. Retain the plant-based capacity value 100 unchanged on disk and use log(101) in X. No clipping, deletion or relabeling. Replace applicable NA by a fixed zero placeholder only with unknown=1. Answered zero retains answered=1. Inactive slots remain structural zero with both flags off. This deterministic transformation uses no estimated quantities. No resampling or learned preprocessing is planned. Any future amendment involving fitted scaling or imputation must use inner training alone and refit on outer training alone after selection.

## Controlled comparisons for a future approved run

Freeze the two [EXP01 validation-selected configurations](../exp01/RESULTS.md). Use seed 17, scikit-learn 1.5.1 and EXP01 estimator defaults otherwise. Keep settings identical across A and B. Use an experiment-specific future caller for B because the legacy serving layout assumes 17 features.

| Procedure | Predictors | Fixed settings |
|---|---:|---|
| Logistic Regression A | 17 | Balanced, C 1.0, L2, lbfgs, max_iter 500, tol 1e-6 |
| Logistic Regression B | 39 | Same logistic settings |
| Random Forest A | 17 | Balanced, 100 bootstrap trees, depth 4, sqrt features, min_samples_leaf 1, n_jobs 1 |
| Random Forest B | 39 | Same forest settings |

For each inner and outer split calculate the global majority and each challenge majority from fitting labels only. Use fitting global majority for an unseen challenge. The immutable EXP01 static catalogue predicts Easy for Green Commute, Public Transport Day, Plant-Based Meal and Energy Saver, and Medium for Zero Food Waste and Device Longevity. Use Easy, Medium, Hard order for class, mode and probability ties. No variant or eligibility data.

## Medium sensitivity and selection policy

1. Keep all four fixed procedures intact. Separately study a weight-selected forest for each dataset. Inside each outer fold and each inner fitting subset compute balanced weights n/(3 n_c) from that subset's rating counts. Multiply only Medium by 1.0, 1.25, 1.5 or 2.0. No other search. Recompute frequencies on outer training for the eventual refit. Never reuse global or validation frequencies.
2. Within each forest compare the three alternatives against 1.0 using unrounded equal-weight three-fold means. Require strictly higher Macro F1 and Medium recall, no decrease in Medium precision or balanced accuracy, no increase in Hard false-positive rate and positive recall for every class. If none qualify retain 1.0. Rank qualifying settings by Macro F1, then balanced accuracy, then smaller multiplier.
3. For an exploratory preferred procedure within each outer iteration, compare the four fixed candidates and qualifying forest variants using inner means only. Require Macro F1 above both learned majorities, balanced accuracy above 1/3 and positive recall for each class. If none qualify record no preference. Otherwise maximize Macro F1, then balanced accuracy, then lower Hard false-positive rate, then higher Medium precision. Remaining exact ties prefer A, then logistic, then the smaller multiplier. No preference implies no deployment recommendation.
4. Lock all five inner decisions before inspecting any outer predictions. Refit each fixed procedure and the selected forest settings on their respective outer training rows. Reuse 1.0 results when identical. Score held-out rows once. Report all four fixed comparisons regardless of preference, with paired within-family B minus A differences as the main contextual contrasts. Report weighted variants separately against their fixed forest. Report preference-policy performance only if defined for all five folds. Outer outcomes cannot change weights, hyperparameters, family or representation. Halt on failed fits or nonconvergence. Do not silently drop folds.

## Metrics and reporting

Use true rows and predicted columns in Easy, Medium, Hard order. Report the confusion matrix and true rating and distinct submission counts by class. Require all true classes. Precision = TP/(TP+FP), recall = TP/(TP+FN), F1 = 2TP/(2TP+FP+FN). Undefined precision or F1 counts as zero. Primary Macro F1 is the unweighted mean of the three class F1 scores. Balanced accuracy is mean recall. Accuracy is correct ratings divided by total ratings. Show per-class metrics, explicitly highlighting Medium recall and precision. Hard false-positive rate is true Easy or Medium ratings predicted Hard divided by all true Easy or Medium ratings.

Report per-fold results and equal-weight means with sample standard deviations across five outer folds, including paired deltas. Report inner summaries separately within each outer iteration. Pooled out-of-fold metrics are secondary. Overlapping training sets make folds dependent. Avoid treating fold variation as independent replication. Never publish submission memberships, predictions or sparse subgroup cross-tabs. No release decision follows from this protocol.
