# EXP01 · Frozen perceived difficulty evaluation protocol

## Dataset and allocation

Use only the 583 supervised rows in prepared-v1/features.csv from R. Validate against the 624 consent envelopes with verify.py. One of 104 respondents has no target labels. Retain this respondent in quality counts only. Keep all 41 non-target ratings outside every fitting and scoring operation. Join by participant and challenge, require exact label parity and use only the ordered 17 numerical predictors. Neither identifiers nor targets are model inputs.

Use ml.evaluation.plan once with seed 17, test proportion 0.20 and three inner folds. The planner uses participant class sets for coverage, then random allocation within fixed capacities. It does not enforce equal label frequencies. Grouping prevents the six ratings from one respondent crossing either boundary. Independent respondents may legitimately share the same features. The estimand is perceived difficulty for new respondents on these six challenges.

The private manifest records sorted train/test membership and three validation lists. Inner training is outer training minus that fold's validation list. Freeze SHA-256 75af01461acf3be770bfc6d70a8d231be673cfa8ddecdc289806524318e9400c. Reject changes to membership, source or prepared hashes. No seed search or reselection.

| Partition | Respondents | Supervised rows | Easy / Medium / Hard rows | Distinct respondents by class |
|---|---:|---:|---|---|
| Outer train | 82 | 467 | 247 / 162 / 58 | 79 / 68 / 43 |
| Outer test | 21 | 116 | 57 / 42 / 17 | 20 / 17 / 12 |
| Inner train 1 | 54 | 307 | 167 / 104 / 36 | 53 / 44 / 26 |
| Validation 1 | 28 | 160 | 80 / 58 / 22 | 26 / 24 / 17 |
| Inner train 2 | 55 | 314 | 172 / 107 / 35 | 53 / 47 / 27 |
| Validation 2 | 27 | 153 | 75 / 55 / 23 | 26 / 21 / 16 |
| Inner train 3 | 55 | 313 | 155 / 113 / 45 | 52 / 45 / 33 |
| Validation 3 | 27 | 154 | 92 / 49 / 13 | 27 / 23 / 10 |

Respondents can support multiple classes. Hard has the fewest independent respondents, especially in validation 3 and the holdout. The test labels have been counted for support only. No predictive results have been examined.

## Comparison after separate training approval

Use the existing logistic and random_forest Config and train_estimator interfaces with the validated R matrices, and selection.metrics with probabilities in Easy, Medium, Hard order. The existing selection.GRID lacks balanced options and evaluate scores only a single winner. Do not use that orchestration unchanged. Its default training path rebuilds vectors from canonical rows. A later experiment-specific caller must instead supply the frozen R features and add accuracy, respondent support and both family evaluations.

| Family | First parameter in tie order | Second parameter in tie order | Fixed |
|---|---|---|---|
| Logistic regression | C 0.1, 1.0 | class_weight None, balanced | seed 17, lbfgs, L2, max_iter 500, tol 1e-6 |
| Random forest | max_depth 4, None | class_weight None, balanced | seed 17, 100 trees, bootstrap, sqrt features, min_samples_leaf 1, n_jobs 1 |

Cross both columns for four configurations per family. Compute balanced weights within the current fitting partition only. Keep remaining supported defaults. No resampling or learned transformations outside the training partition. Halt and document any failed fit or nonconvergence before opening the holdout.

Select each family by maximum unrounded arithmetic mean of three fold Macro F1 scores, weighting folds equally. Exact ties favor stronger regularization or shallower trees first, then no weighting. Freeze both configurations and the preferred family in a dated record before test scoring. Prefer higher validation mean and logistic regression on an exact family tie. Refit both on 82 groups and score each once on the same 21 test groups. Never promote the other family or retune using test results.

## Comparators and outcomes

For every fold and final evaluation learn the global modal class and the modal class per challenge from fitting rows only. Fall back to the fitting global mode for an unseen challenge. Break class and probability ties in Easy, Medium, Hard order. The fixed lib/challenges.ts catalogue at 87d007b assigns Easy to Green Commute, Public Transport Day, Plant-Based Meal and Energy Saver, Medium to Zero Food Waste and Device Longevity. Compare those six static labels on identical rows, noting that none predicts Hard. Exclude daily variants and eligibility/ranking scores. Ranking needs a separate relevance evaluation.

Report Macro F1 (mean of the three class F1 scores), accuracy, balanced accuracy (mean recall), per-class precision, recall and F1, confusion matrix (actual rows, predicted columns), observation and distinct participant counts by class. Undefined precision or F1 is zero. No scoring if a true class is absent. Report each inner fold, arithmetic mean and sample standard deviation separately from the single held-out result. Use pooled validation summaries only as secondary diagnostics.

The validation-preferred model meets the preliminary goal only if its test Macro F1 strictly beats both learned majority baselines, balanced accuracy exceeds 1/3 and each recall is positive. Report failures and limited support. This is exploratory evidence, with no production release decision.

For each mobility challenge separately, screen primary-car respondents and positive, zero and missing car-distance groups. Primary mode overlaps distance groups. As an exploratory reporting guard require at least 10 independent respondents and 5 per true class in the evaluated subset. These are conservative disclosure and stability rules, not a power calculation. No tested subgroup met both conditions in any validation fold or holdout. Suppress subgroup performance and small cross-tabs, keep identifiers private and make no fairness or population claims.
