# GreenQuest perceived difficulty v1 — DRAFT

See [the separate draft suitability contract](SUITABILITY.md) for proposal alignment and release blockers.

Synthetic validation only. Raw ingestion is blocked. No approved current form and matching blank export header row could be verified. No response sheet was opened.

## Evidence and version conflict

[GQUEST-23](https://gquest.atlassian.net/browse/GQUEST-23) references the 9 December 2026 16-item revision and explicitly leaves form validation and privacy review open. The local blank questionnaire in Prompt_Output, “GreenQuest — Sustainable Habits & Challenge Preferences Survey.pdf”, printed 14 December 2026 at 11:50, has 15 questions (SHA-256 ac5eef1724736e1d88570ea25092290db4e09ec1a95c8c3eefc7d19c0f26299c). Neither numbering nor the older 30-item design is a safe parser key.

The table describes meanings. Values are Android IDs from lib/questionnaireV2.ts and lib/questionnaireValidation.ts. They are not verified spreadsheet encodings.

| Jira 16 | PDF 15 | V2 key | Type, domain and disposition |
|---|---|---|---|
| Q1 | Q1 | — | Consent gate outside model. Never include in features. |
| Q2–4 | Q2–4 | — | Age, country and main transport excluded. |
| Q5 | Q5 | T1 car_km_week | Finite nonnegative decimal km/week. Reserved. |
| Q6 | Q6 | T4 public_transport_feasibility | yes, no, not_applicable_no_car. Reserved. |
| Q7 | Q7 | T5 active_travel_feasibility | Excluded. Jira asks for a preferred alternative. PDF and V2 ask feasibility for 1–3 km (yes, no, not_applicable_no_short_car_journeys). Preference cannot establish feasibility. |
| Q8 | absent | T6 bicycle_access | Excluded. regular_access, occasional_access, can_cycle_no_bicycle, unable_to_cycle, prefer_not_to_cycle, prefer_not_to_answer. |
| Q9 | Q8 | F1 plant_based_capacity_week | Nonnegative integer feasible meals/week. Reserved. |
| Q10 | Q9 | F2 food_waste_incidents_30_days | Nonnegative integer incidents/30 days. Reserved. |
| Q11 | Q10 | E3 electricity_control | full_control, partial_control, no_control. Reserved. |
| Q12 | Q11 | C1 device_maintenance_ability | independent, with_assistance, currently_unable. Reserved. |
| Q13 | Q12 | G1 available_minutes_day | Integer 0–1440 minutes/day. Predictor. |
| Q14 | Q13 | G2 existing_habits | Unique multiple selection. Derive corresponding_habit only. |
| Q15 | Q14 | survey only | One perceived difficulty response per challenge for next seven days. |
| Q16 | Q15 | G3 preferred_challenges | 1–3 distinct challenge IDs or exclusive none or undecided. Preference filtering only. |

Reserved inputs stay outside v1 until practical readiness has agreed rules, parity tests and a new version. Exclude all other fields including calculator context, free text, identifiers, timestamps, research events and observed outcomes.

## Shared schema

Use Python 3.10+ and Pydantic 2 (tested with 2.8.2). Run `python3 -B -m unittest discover -s ml` from the worktree root. Use `InferenceRequest` directly as a difficulty FastAPI request body. Its `model_json_schema()` describes the same object nested under TrainingRow.features. See SERVING.md for the endpoint and disabled release gate.

Synthetic request

```json
{"version":"gquest.difficulty.v1-draft","challenge_id":"energy-saver","available_minutes_day":{"state":"answered","value":0},"corresponding_habit":{"state":"answered","value":false}}
```

Use from_v2 for both normalized sources. The associations follow lib/challenges.ts, lib/questionnaireAdapters.ts and src/services/recommender/lifestyleRules.ts. Apply the app eligibility rules before requesting scores.

| Challenge | G2 option |
|---|---|
| car-free-commute | walking_cycling |
| public-transport-day | public_transport |
| plant-based-meal | plant_based_meals |
| zero-food-waste | food_waste_prevention |
| energy-saver | energy_saving |
| device-longevity | device_maintenance |

Answered G2 yields membership true/false. Exclusive none yields false. Exclusive prefer_not_to_answer yields withheld with null. Unknown, skipped and untouched each retain their state with null across G1, G2 and ratings. Zero is answered. Never infer the reason for an export blank. Quarantine ambiguous inputs until a blank policy is approved.

TrainingRow adds a random 32-character lowercase hex participant_id for grouped splitting only and perceived_difficulty. Keep all six candidate rows for one participant in one partition. Reject duplicate participant/challenge pairs at future ingestion. Fit preprocessing on the training partition only. Feed only challenge_id, minutes and habit with their missingness to a future estimator. Version is a validation guard.

supervised_pair() selects only answered Easy, Medium or Hard. Retain Not possible for me, Not applicable and Unable to judge separately for review, alongside explicit missing states. These ratings do not measure observed completion. No preference or behavioral fallback.

Before ingestion, obtain the approved dated instrument and a separately generated empty export. Verify exact headers including six matrix rows, option strings, locale, units, validation, multi-select and blank semantics, consent and withdrawal handling. Freeze explicit bindings and issue a new version with parity tests. Never use positional matching.

## Phase 14 canonical preprocessing

From the repository root, import `preprocess` from `ml.preprocessing`.
Supply one complete batch of decoded dictionaries with exactly two fields.

- `research_consent` must be the boolean true. This synthetic envelope assumes an upstream consent decision valid for the current protocol at processing time. It does not interpret survey responses or establish valid consent. A future approved intake must resolve withdrawals and exclude all ineligible participants before producing the batch.
- `row` must be a strict TrainingRow dictionary. Extra fields are rejected, including identifiers outside the grouping token.

Consent is checked before row validation. Among valid eligible records, all copies of a repeated participant/challenge pair are quarantined. Conflicts are counted separately from identical duplicates. There is no cross-batch memory, fuzzy matching or deduplication by answer similarity.

`batch.rows` retains eligible ratings including non-target states. Keep these records private. `batch.supervised()` yields validated inference inputs, difficulty and a separate group token. Split by group before fitting any transformation. Never pass the whole row to a model.

`batch.rejections` gives one-based positions and fixed reasons. `batch.summary()` counts rejected rows by reason and summarizes accepted participants, rating values, missing states and supervised counts. Review small cells before sharing aggregates. No file reader, CSV binding, imputation, encoding or fitting is included.

## Phase 15 fixed features and targets

Use `ml.features.extract(request)` with a validated InferenceRequest for both future FastAPI inference and offline preparation. `LAYOUT` identifies the draft feature revision. Persist it alongside the exact ordered `COLUMNS` and `LABELS` with any future model. Reject incompatible layouts and version any ordering or semantic change.

Both Logistic Regression and Random Forest can consume the same 17 floats. No vocabulary, scale or missing-value replacement is estimated from observations.

| Zero-based positions | Source | Fixed transformation |
|---|---|---|
| 0–5 | challenge_id | One-hot in contract Challenge order |
| 6 | available_minutes_day | Answered minutes divided by 1440, yielding 0–1. Missing uses the reserved out-of-range code −1 only in the vector. |
| 7–10 | minutes state | One-hot answered, unknown, skipped, untouched |
| 11–16 | corresponding_habit | One-hot false, true, unknown, skipped, untouched, withheld |

The state indicators come from the same two answers. No other survey fields enter the vector. The missing code has no duration meaning. Future evaluation should check sensitivity to missingness.

`prepare(batch)` consumes Batch.supervised(). Each Example carries vector, string label and split group separately. Only vector is predictive. Easy, Medium and Hard remain categorical perceived difficulty labels. Use batch.rows for separate analysis of missing and out-of-scope ratings.

For each future grouped split, pass the complete supervised participant sets to
`training_vectors(batch, train=train_ids, held_out=validation_and_test_ids)`.
It checks coverage, disjointness and nonempty sets and returns training vectors only, in prepared order. Use this selection for any future encoder or imputer fit. Repeat inside each fold, then reuse the frozen transformation for validation, test and serving. No splitter, fitted transformer, classifier or endpoint is included here.

## Phase 16 synthetic evaluation planning

```python
from ml.synthetic_fixtures import synthetic_records
from ml.preprocessing import preprocess
from ml.evaluation import readiness, plan
from ml.features import prepare

batch = preprocess(synthetic_records())
summary = readiness(batch, partitions=5)  # test plus four validation folds
split = plan(batch, seed=7, test_proportion=0.2, folds=4)
for fold in split.folds:
    training = tuple(prepare(fold.train))
    validation = tuple(prepare(fold.validation))
```

The standalone synthetic module cycles labels for branch coverage. Its IDs and patterns have no empirical meaning. Never mix fixtures with participant data. The evaluation module has no fixture dependency or CSV reader.

Readiness includes the original batch quality summary (including missing states), supervised group count, row and distinct participant counts per label, absent labels and insufficient group support. The largest/smallest class count ratio is undefined when a class is absent. No empirical imbalance threshold is assumed. These necessary checks cannot guarantee feasible allocation or statistical power.

The planner counts only participants with supervised labels. Their other accepted rows stay with them. Preserve the input batch for rejection diagnostics and participants with only non-target ratings. Test size rounds up by participant. Zero folds requests a holdout only. Otherwise each remaining group validates exactly once, with fold sizes differing by at most one. Choose the fold count before reserving test data and reuse the same plan throughout selection. Fit future transformations on each fold's training groups only.

For three-class evaluation every partition must cover all labels. A local seeded generator orders participants within class-coverage sets after sorting IDs. Smallest partitions receive covering groups first, with remaining groups shuffled into free slots. This enforces coverage, not equal frequencies. Allocation can bias class proportions. Invalid settings, insufficient independent support or failure within 128 attempts raise ValueError. Search exhaustion does not prove infeasibility. No fallback to row splitting or reduced coverage. Record seed, proportion, fold count, Python version and contract revision for reproduction.

## Phase 17 logistic regression

Use an isolated CPython 3.12 environment (tested with 3.12.7) and
`python -m pip install -r ml/requirements.txt`. The pins cover the canonical
validator, estimator and numerical stack. Use `python -B -m unittest discover -s ml`
for the synthetic smoke test. No files are read from survey storage or saved as models.

```python
from ml.evaluation import plan
from ml.logistic import Config, fit
from ml.preprocessing import preprocess
from ml.synthetic_fixtures import synthetic_records

split = plan(preprocess(synthetic_records()), seed=7, test_proportion=.2, folds=4)
config = Config(seed=17, C=1.0, class_weight=None)
for i, fold in enumerate(split.folds):
    model = fit(split, fold=i, config=config)
    probabilities = model.probabilities(fold.validation.rows[0].features)
```

The example checks wiring only. Use validation participants for future model
selection. Freeze the plan and configuration before explicitly calling
`fit(split, fold=None, config=config)` for a fresh outer-training fit. The
trainer checks outer test IDs for overlap only. It never uses their features
or ratings. Verify consent and use only plans from the canonical pipeline.

The fixed 17 columns require no fitted preprocessing. Each fit creates a fresh
three-class multinomial LBFGS estimator with L2 regularization. Smaller positive
C means stronger regularization. Choose None or "balanced" for class_weight.
Balanced weights use only the labels supplied to that fit. Defaults use 500
iterations and tolerance 1e-6. Convergence warnings abort the fit. The explicit
seed is passed through for reproducibility. LBFGS itself is deterministic and
does not use random_state. Fitting limits numerical threads to one. Different
platforms may still yield small numerical differences.

The in-memory metadata records configuration, fold, training counts, feature
layout, labels, iterations, convergence and Python/sklearn versions. Retain the
split seed and proportions separately with the plan. Probabilities are returned
as an ordered mapping (Easy, Medium, Hard) for perceived difficulty. Calibration,
accuracy and real survey suitability are untested. No artifact export is included.

## Phase 18 Random Forest

Use the existing pinned environment and the same frozen Plan object for both
classifiers. This synthetic example checks the interface without scoring models.

```python
from ml import logistic, random_forest
from ml.evaluation import plan
from ml.preprocessing import preprocess
from ml.synthetic_fixtures import synthetic_records

split = plan(preprocess(synthetic_records()), seed=7, test_proportion=.2, folds=4)
config = random_forest.Config(seed=17, n_estimators=100, class_weight="balanced")
for i, fold in enumerate(split.folds):
    baseline = logistic.fit(split, fold=i)
    forest = random_forest.fit(split, fold=i, config=config)
    request = fold.validation.rows[0].features
    probabilities = forest.probabilities(request)
```

Both estimators use the same validated training inputs, 17 columns and ordered
Easy, Medium, Hard probability mapping. Each fold fits a new forest. Reserve
fold=None for an outer-training refit after selection. Keep the test split
untouched during selection.

Defaults use seed 17, 100 bootstrap trees, unrestricted depth, one sample per
leaf, sqrt feature sampling and no weighting. Configure max_depth,
min_samples_leaf, n_estimators, seed, max_features (sqrt, log2 or None for
all features) and class_weight (None, balanced on fold training labels or
balanced_subsample per bootstrap). Execution uses one job and limits native
threads to one during fitting. Tree count and depth still affect runtime and
memory. Metadata records the training partition summary and parameters.
Synthetic smoke checks establish no predictive accuracy or calibration.

## Phase 19 synthetic model selection

Run `python -B -m ml.selection` from the worktree root to print a JSON report.
No model is written. Use the pinned Python environment for reproducibility.
The fixed 12-participant fixture and seed 7 create a 20% grouped holdout
(rounded up) and four shared inner folds. The planner uses labels for
coverage when creating the split. Freeze that plan before comparing models.

The grid uses LR C=0.1 and 1, then RF depth 4 and unrestricted, in that exact
tie order. Other defaults include estimator seed 17, 100 forest trees and no
class weighting. Select by the unweighted mean of inner-fold macro F1.
The fold-training majority reference uses one-hot probabilities and breaks
ties in Easy, Medium, Hard order. It is excluded from selection. Only the
winner is refitted on outer training rows and scored once on the test rows.

Other validation metrics pool out-of-fold predictions. Each rating counts
once. Macro metrics give each class equal weight. Review participant-level
class counts, imbalance ratio and rating support before interpreting results.
A missing target class or invalid fold fails evaluation. Unpredicted classes
receive zero precision. Confusion rows are actual and columns predicted in
Easy, Medium, Hard order. Log loss uses natural logs and floors the true-class
probability at float64 epsilon. Hard majority predictions can incur large losses.

Median wall time per request includes canonical validation, extraction and
probability ordering. Estimator size uses in-memory pickle protocol 5, with
median bytes across validation fits. These diagnostics are environment
dependent and never used for selection. Synthetic results test wiring only.
Difficulty ratings describe perceptions and cannot establish completion.
