# Self-reported category suitability v1 — DRAFT, blocked for real data

The [proposal, section 9](https://docs.google.com/document/d/1FpIa-M7lPfxmZFPQ0IUfGrZjjrhfJVw5oiKW_24J9Y0/edit)
calls for respondent-level evaluation of profile–challenge suitability using a
reviewed proxy informed by feasibility, willingness and preferences. Its planned
30-question form and three ratings grids cannot be reconstructed from the available
blank form. [GQUEST-23](https://gquest.atlassian.net/browse/GQUEST-23) instead
specifies the 9 December 2026 difficulty revision. Preserve that experiment under
`python -B -m ml.selection` and `/api/recommendations`. Easy, Medium and Hard
describe perceived effort. Hard remains possible. Neither objective measures
completion, carbon savings or the effort of a particular Phase 23B action variant.

## Instrument reconciliation

See [the exact field dictionary](README.md#evidence-and-version-conflict) for types,
units and Android enums. The available blank PDF printed 14 December has SHA-256
`ac5eef1724736e1d88570ea25092290db4e09ec1a95c8c3eefc7d19c0f26299c`.
This comparison establishes semantics only. There is no verified blank export binding.

| Revised | Blank | Android V2 | Use |
|---|---|---|---|
| 1 | 1 | No predictor | Separate explicit research consent required. Review purpose for suitability. |
| 2–4 | 2–4 | No predictors | Age, country and main transport excluded. |
| 5 | 5 | car_km_week | Positive km for car replacement. |
| 6 | 6 | public_transport_feasibility | Transit requires yes. No-car excludes both transport actions. |
| 7 | 7 | active_travel_feasibility | Revised preference differs from blank and V2 short-trip feasibility. Never translate preference into yes. |
| 8 | absent | bicycle_access | No imputation. Access affects safe cycling advice. |
| 9 | 8 | plant_based_capacity_week | At least one feasible meal. |
| 10 | 9 | food_waste_incidents_30_days | Known count required. Zero means maintenance. |
| 11 | 10 | electricity_control | Full or partial, Hard requires full. |
| 12 | 11 | device_maintenance_ability | Independent only. |
| 13 | 12 | available_minutes_day | 0–1440 integer. Local positive time and action budget checks. |
| 14 | 13 | existing_habits | Per-category corresponding habit only. |
| 15 | 14 | No assessment equivalent | Six seven-day difficulty ratings. Preserve Not possible for me, Not applicable and Unable to judge separately. |
| 16 | 15 | preferred_challenges | Up to three willing choices, exclusive none or undecided. Selection suggests interest. Nonselection is censored. |

No explicit independent suitable/unsuitable rating exists. Neither a blank nor a
nonselection supplies a negative. None blocks local offers but is no binary label.
Preserve answered zero/false, unknown, skipped and untouched. Prefer not to answer
maps to withheld for habits. An ambiguous export blank cannot identify these states.
Calculator context, bus/train distances, household kWh and size, other diet and
purchase fields, identifiers, participation history and outcomes stay outside X.

## Draft contract

One JSON array of strict envelopes with research_consent equal to true and row
validated by ml.suitability.Row. Inspect its model_json_schema() for exact structure.
One pseudonymous 32-lowercase-hex participant_id per person, up to six unique pairs.
The six base IDs are car-free-commute, public-transport-day, plant-based-meal,
zero-food-waste, energy-saver and device-longevity. Duplicate, unconsented or
invalid input stops the run. Review eligibility independently before canonicalization.

- version = gquest.suitability.v1-draft. features uses the frozen nested
  gquest.difficulty.v1-draft input shape for wire compatibility. No difficulty
  answer is present. gquest.suitability.features.v1-draft reuses exactly the
  17 deterministic columns in features.py without fitting transforms.
- suitability.state = answered requires explicit suitable or unsuitable and
  evidence = independent_rating. This is a proposed evidence requirement only.
  Missing states, not_possible, not_applicable and unable_to_judge carry null.
  Use unavailable evidence when no rating exists. No current survey conversion.
- eligible, preferred and zero_waste are nullable booleans from independent
  pre-rating context, never model features. Only eligible=true rows with an
  explicit label enter comparison. Unknown eligibility is excluded. Zero-waste
  candidates require known maintenance context. Never use a label source as
  baseline evidence. If adopting a composite proxy, version the contract and
  remove overlapping evidence from every comparator before running it.

## Comparison

Default seed 17, 20% outer holdout and three shared participant-grouped inner
folds. Both classes must be represented in each partition. Structural checks
cannot certify statistical adequacy. Compare pinned LR and RF defaults, training
majority (ties unsuitable), and the ordinal scoring component of
src/services/recommender/lifestyleRules.ts on the same eligible pairs.
The comparator mirrors +2 preferred and +1 known novel except zero-waste
maintenance. It adapts the ordinal score to binary via the training-only macro-F1
maximizing cut from 0 through 4 inclusive, smallest tie first. It does not simulate
a daily deck. LR/RF use P(suitable) > 0.5. Select by mean validation macro F1
(LR on ties), then evaluate both fixed models and both baselines once on the same
holdout. Never reselect on holdout. Report precision, recall, F1, support,
balanced accuracy, actual-by-predicted confusion in unsuitable/suitable order,
per-category class counts and imbalance. No top-three agreement without independent
preference evidence. No approval follows from structural coverage or test metrics.

## Offline execution

From the worktree root in the existing pinned ML/API environment, use new private
output directories outside any checkout. These examples assume a private parent
directory exists. The manifest contains pseudonymous group IDs and is sensitive.

```sh
umask 077
python -B -m ml.train_private --synthetic --seed 17 --output "$PRIVATE/smoke"
# Future commands only after review
python -B -m ml.train_private --canonical "$PRIVATE/canonical.json" --seed 17 --output "$PRIVATE/evaluation"
python -B -m ml.train_private --canonical "$PRIVATE/canonical.json" --seed 17 --export-version reviewed-v1 --output "$PRIVATE/candidate"
```

report.json contains configuration, versions, input digest and metrics. splits.json
lists train, test and each validation membership. The inner train is outer train
minus that validation list. Keep both files private. A repeat with the same digest
and seed is a replay, never a new independent evaluation. There is no CSV importer.
REVIEWED_INPUTS must pin reviewed canonical bytes after instrument, headers,
eligibility, consent and label approval. EXPORT_RUNS separately pins digest, seed
and version for private candidate.skops export. Both registries are empty.
Synthetic CLI export is forbidden. Release requires independent review of real
provenance, adequate data, performance, protocol, versions and exact artifact
digest in suitability_release.APPROVED. No current release.

## Serving boundary

POST /api/suitability takes schema_version, feature_version and candidates
(1–6 unique validated nested feature objects). Response rows include challenge_id,
both versions, model_version and probabilities for unsuitable and suitable.
Incompatible requests return 422 and no approved model returns 503.
GQUEST_SUITABILITY_PATH is optional and loaded once. Existing health describes
difficulty only. The Android objective setting EXPO_PUBLIC_RECOMMENDATION_OBJECTIVE
defaults to the existing difficulty adapter. The suitability model allowlist is
empty. Before activation review consent and replace difficulty-specific UI wording.
Existing build flag, session consent and explicit request remain required.
The schema-tagged SQLite cache reuses three numeric slots in order for unsuitable,
suitable and sentinel -1. Cross-version entries miss. Local ordering minimizes
1 − P(suitable) on rule ties only. Offers retain local eligibility, effort,
active participation and 21-day history. No synthetic model should be deployed.
