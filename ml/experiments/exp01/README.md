# EXP01 · Perceived difficulty preparation

Run from the GreenQuest repository root. This offline experiment is separate from application ingestion, suitability, release approvals and training. It accepts only the December 24 frozen survey defined by manifest.R. Keep the snapshot under ../PrivateData/EXP01 outside Git. No network or database access is required.

Use UTF-8, R with jsonlite, GNU sha256sum, Python 3.12 and the Pydantic version in ml/requirements.txt. If needed, set R_LIBS to the directory containing jsonlite. The commands below assume the Python environment is active.

```sh
Rscript --vanilla ml/experiments/exp01/prepare.R
python -B -m ml.experiments.exp01.verify
Rscript --vanilla ml/experiments/exp01/test.R
PYTHON=$(command -v python) Rscript --vanilla ml/experiments/exp01/check_parity.R
PYTHONPATH=ml python -B -m unittest test_contract_v1 test_preprocessing test_features
```

Preparation reserves ../PrivateData/EXP01/prepared-v1 exclusively. If it already exists, verify it in place. The R test requires that baseline and creates and removes its own private repeat directory. To retain another run, pass a fresh simple name to both prepare.R and verify. An interrupted or failed write can leave a reserved directory. Verify before use.

- headers.json freezes all 22 ordered headings including embedded line breaks. The digest also binds the exact source bytes. The survey's observed checkbox spelling includes terminal periods. None is exclusive and false for each habit. The withheld branch is reserved and never observed in this snapshot. No inference from ambiguous travel responses.
- manifest.R specifies six aligned title, challenge and habit entries, target levels and ordered column names. prepare.R produces consent envelopes in canonical.jsonl, preserves non-target envelopes in non_targets.jsonl and writes features.csv for supervised observations only. Order is source order then manifest challenge order.
- In features.csv the first three columns are group, challenge verification key and target. Exclude all three from predictors. The next 17 columns follow ml/features.py. Unknown minutes have scalar -1 and an unknown indicator. Zero is answered. Other answered minutes divide by 1440. No fitted transformations.
- eda.R writes aggregate eda.txt inside the private output. Detailed subgroup tables stay private. See SUMMARY.md for public aggregates. verify.py opens only prepared outputs, validates canonical envelopes with preprocess and compares the supervised CSV in order with extract. It checks consistency with the contract, not independent survey transcription.
- Preparation ends before splitting. See [the frozen EXP-05 protocol](PROTOCOL.md). Model fitting requires separate approval.

## EXP-05 · Verify existing data and grouped splits only

Use CPython 3.12.7. From the repository root, create the private environment once. Keep the existing R and jsonlite setup above. No preparation rerun is needed.

```sh
D=../PrivateData/EXP01
python3.12 -m venv "$D/venv-exp01"
P="$D/venv-exp01/bin/python"
"$P" -m pip install -r ml/requirements.txt -c ml/experiments/exp01/constraints.txt
"$P" -m pip check
"$P" -B -m ml.experiments.exp01.splits
"$P" -B -m unittest ml.experiments.exp01.test_splits
Rscript --vanilla ml/experiments/exp01/support.R
```

The planner checks source bytes and prepared hashes, verifies parity and writes split-seed17-v1.json exclusively in the private directory. Reruns require identical bytes. Keep that file private. The R support check reads existing survey mode and distance fields in memory for support screening only. No dataset is regenerated.
