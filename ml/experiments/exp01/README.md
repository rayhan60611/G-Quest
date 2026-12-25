# EXP01 · Predicting perceived challenge difficulty

Can a model predict how a new respondent will rate the difficulty of six GreenQuest challenges over seven days better than majority rules? The December 24, 2026 survey snapshot is the final dataset for EXP01. The [comparison](RESULTS.md) met preliminary criteria for balanced Random Forest at depth 4. This small survey does not establish production readiness.

Perceived difficulty is a respondent’s Easy, Medium or Hard judgment. Eligibility asks whether the person can undertake a challenge under its rules. Completion requires an observed outcome after attempting it. These ratings establish neither eligibility nor completion and do not validate ranking.

## From survey to predictors

R checked the source digest, schema, consent, duplicates, numeric ranges and response domains. Of 106 consenting respondents, 104 reported Germany. R expanded their answers into 624 respondent–challenge records. It kept 41 answers of “Not possible for me”, “Not applicable” or “Unable to judge” separate from the 583 labeled ratings contributed by 103 people. See [sample coverage](SUMMARY.md).

The 17 predictors comprise six challenge indicators, one scaled time value, four time-state indicators and six corresponding-habit indicators. R used the habit aligned with each challenge. Travel and demographic fields did not enter the model.

- headers.json freezes all 22 ordered headings including embedded line breaks. The digest also binds the exact source bytes. The survey's observed checkbox spelling includes terminal periods. None is exclusive and false for each habit. The withheld branch is reserved and never observed in this snapshot. No inference from ambiguous travel responses.
- manifest.R specifies six aligned title, challenge and habit entries, target levels and ordered column names. prepare.R produces consent envelopes in canonical.jsonl, preserves non-target envelopes in non_targets.jsonl and writes features.csv for supervised observations only. Order is source order then manifest challenge order.
- In features.csv the first three columns are group, challenge verification key and target. Exclude all three from predictors. The next 17 columns follow ml/features.py. Unknown minutes have scalar -1 and an unknown indicator. Zero is answered. Other answered minutes divide by 1440. No fitted transformations.
- eda.R writes aggregate eda.txt inside the private output. Detailed subgroup tables stay private. See SUMMARY.md for public aggregates. verify.py opens only prepared outputs, validates canonical envelopes with preprocess and compares the supervised CSV in order with extract. It checks consistency with the contract, not independent survey transcription.

## Python comparison and participant isolation

The [protocol](PROTOCOL.md) records the pre-evaluation plan. Its statements about unopened test results refer to that stage. The seed-17 allocation kept all ratings from each person together. Within 82 training respondents (467 rows), each person appeared in validation exactly once across three folds. Python fitted each candidate on the other two folds, using the checked R matrix. Fitting labels alone determined class weights and majority rules.

The highest mean validation Macro F1 selected balanced Logistic Regression (C 1.0) and balanced Random Forest (depth 4), with the forest preferred. Python refitted both on all training respondents for one comparison against three baselines on 21 separate respondents (116 rows). The holdout is closed. Do not rerun selection, fitting or evaluation.

## Reproduce the verification

From the repository root use the existing private files outside Git, CPython 3.12.7 with ml/requirements.txt constrained by ml/experiments/exp01/constraints.txt, UTF-8, GNU sha256sum and R with jsonlite on R_LIBS. Keep the private directory accessible only to authorized researchers. Never check in survey rows, identifiers, assignments, predictions or fitted artifacts.

```sh
D=../PrivateData/EXP01
P="$D/venv-exp01/bin/python"
E=ml/experiments/exp01
"$P" -m pip check
sed -n '/^# Verified SHA-256$/,/^# End hashes$/p' "$E/README.md" | (cd "$D" && sha256sum -c -)
(cd "$D/comparison-v1" && sha256sum -c selection.sha256)
"$P" -B -c 'from ml.experiments.exp01.compare import load; load()'
"$P" -B -m unittest ml.experiments.exp01.test_splits ml.experiments.exp01.test_compare
Rscript --vanilla "$E/test.R"
PYTHON="$P" Rscript --vanilla "$E/check_parity.R"
```

The split test reconstructs the allocation in memory for byte comparison. The R tests reproduce preparation in a temporary private directory and check that corrupted copies fail parity. Neither replaces frozen files.

For each stored confusion matrix, divide diagonal counts by column totals for precision and row totals for recall. Use zero for undefined precision or F1. Average class F1 and recall separately for Macro F1 and balanced accuracy. Accuracy is the diagonal sum divided by all observations. Compare unrounded fold means and sample standard deviations with selection.json, then check the locked choice against the [criteria](PROTOCOL.md) using holdout.json only.

## Verified inputs and aggregate records

Paths are relative to the private EXP01 directory. The last two records bind the historical comparison.

```text
# Verified SHA-256
d013429ea4abc67d043445917a7e670a231c787fd01a458c1249c0c5d1a30b6d  greenquest_exp01_survey_snapshot_2026-12-24.csv
b9c64aec0e273c854f02c0344d69fabb3954503374cfeb1ccc796f2f736fc7c6  prepared-v1/canonical.jsonl
0a99957b232b8cd4ef902772981a72245dc94ea73912027a126971fe1922be39  prepared-v1/features.csv
5747166e9bd29d92f4b2c6fb7f50d51c0c4c91b06bdb8c75751bd19d2159da38  prepared-v1/non_targets.jsonl
b52a16501c3092b9feaef6d90704355ef50a07f6abe1d8890e8498cf8160fb0c  prepared-v1/eda.txt
75af01461acf3be770bfc6d70a8d231be673cfa8ddecdc289806524318e9400c  split-seed17-v1.json
bb11e8815013fe22acd9c2e8cbbd3922b87120b01cfb61e63ffd70271ed87ebf  comparison-v1/selection.json
85ab628573afa3a786fa030eeff379bafb8dee9ab37162d2f45afc57e342ac04  comparison-v1/holdout.json
# End hashes
```
