"""EXP01 in-memory comparison. Read the approved allocation, never plan a split."""
import csv
import json
import os
import sys
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from statistics import mean, stdev

import numpy as np

from ml import logistic, random_forest
from ml.features import CHALLENGES, LABELS
from ml.selection import metrics
from .splits import DEST, HASHES, ROOT, check, integrity
from .verify import verify

SPLIT = "75af01461acf3be770bfc6d70a8d231be673cfa8ddecdc289806524318e9400c"
OUT = ROOT / "comparison-v1"
STATIC = dict(zip(CHALLENGES, ("Easy", "Easy", "Easy", "Medium", "Easy", "Medium"), strict=True))
BASE = ("Global", "Challenge", "Static")
# Insertion order defines exact ties, first within families and then across them.
GRID = {}
for family, module, parameter, values in (
    ("LR", logistic, "C", (0.1, 1.0)),
    ("RF", random_forest, "max_depth", (4, None)),
):
    for value in values:
        for weight in (None, "balanced"):
            name = f"{family} {value} {weight}"
            GRID[name] = module, module.Config(**{parameter: value}, class_weight=weight, seed=17)


def frozen():
    integrity()
    check(DEST.resolve() == DEST, "Invalid manifest path")
    data = DEST.read_bytes()
    check(sha256(data).hexdigest() == SPLIT, "Wrong allocation")
    split = json.loads(data)
    check(split["inputs"] == HASHES and split["seed"] == 17, "Input mismatch")
    return split


def load():
    split = frozen()
    verify("prepared-v1")
    with (ROOT / "prepared-v1/features.csv").open() as stream:
        rows = list(csv.reader(stream))[1:]
    train, test = set(split["train"]), set(split["test"])
    folds = [set(ids) for ids in split["validation"]]
    check((len(train), len(test)) == (82, 21) and train.isdisjoint(test), "Outer overlap")
    check(train | test == {r[0] for r in rows}, "Wrong cohort")
    check([len(v) for v in folds] == [28, 27, 27] and
          Counter(g for v in folds for g in v) == Counter(train), "Validation overlap")
    check(len({(r[0], r[1]) for r in rows}) == len(rows) == 583, "Repeated observation")

    def subset(ids, size):
        part = [r for r in rows if r[0] in ids]
        check(len(part) == size and {r[2] for r in part} == set(LABELS), "Partition coverage")
        return part

    inner = [(subset(train - v, 467 - n), subset(v, n))
             for v, n in zip(folds, (160, 153, 154), strict=True)]
    frozen()
    return inner, subset(train, 467), subset(test, 116)


def mode(labels):
    return max(LABELS, key=Counter(labels).__getitem__)


def matrix(rows):
    x = np.asarray([r[3:] for r in rows], dtype=float)
    check(x.shape == (len(rows), 17) and np.isfinite(x).all(), "Feature mismatch")
    return x


def fit(rows, names):
    y = [r[2] for r in rows]
    global_label = mode(y)
    local = {c: mode(r[2] for r in rows if r[1] == c) for c in {r[1] for r in rows}}
    predictors = {
        "Global": lambda c: global_label,
        "Challenge": lambda c: local.get(c, global_label),
        "Static": STATIC.__getitem__,
    }
    x = matrix(rows)
    for name in names:
        module, config = GRID[name]
        model, _ = module.train_estimator(x, y, config)
        check(model.n_features_in_ == 17, "Unexpected predictor count")
        predictors[name] = model
    return predictors


def ordered(probabilities, native):
    native = list(native)
    check(len(native) == 3 and set(native) == set(LABELS), "Invalid classes")
    check(probabilities.ndim == 2 and probabilities.shape[1] == 3, "Invalid output")
    return probabilities[:, [native.index(label) for label in LABELS]]


def predict(models, rows):
    x = matrix(rows)
    outputs = {}
    for name, predictor in models.items():
        if name in BASE:
            p = np.eye(3)[[LABELS.index(predictor(r[1])) for r in rows]]
        else:
            p = ordered(predictor.predict_proba(x), predictor.classes_)
        check(p.shape == (len(rows), 3) and np.isfinite(p).all() and
              ((0 <= p) & (p <= 1)).all() and np.allclose(p.sum(axis=1), 1),
              "Invalid probability distribution")
        outputs[name] = p
    return outputs


def score(models, rows):
    y = [r[2] for r in rows]
    results = {}
    for name, p in predict(models, rows).items():
        m = metrics(y, p)
        del m["log_loss"]
        m["accuracy"] = float(np.trace(m["confusion"]) / len(y))
        m["class_groups"] = [len({r[0] for r in rows if r[2] == label}) for label in LABELS]
        results[name] = m
    return results


def winners(means):
    best = [max((k for k in GRID if k.startswith(f)), key=means.get) for f in ("LR", "RF")]
    return best, max(best, key=means.get)


def save(path, record):
    data = (json.dumps(record, indent=2, allow_nan=False) + "\n").encode()
    with path.open("xb") as stream:
        stream.write(data)
    return sha256(data).hexdigest()


def select(inner):
    OUT.mkdir(mode=0o700)
    scores = [score(fit(t, GRID), v) for t, v in inner]
    series = {k: [fold[k]["macro_f1"] for fold in scores] for k in scores[0]}
    means = {k: mean(v) for k, v in series.items()}
    best, preferred = winners(means)
    record = dict(utc=datetime.now(timezone.utc).isoformat(), manifest=SPLIT,
                  code=sha256(Path(__file__).read_bytes()).hexdigest(),
                  folds=scores, means=means, sd={k: stdev(v) for k, v in series.items()},
                  selected={k: GRID[k][1].model_dump() for k in best}, preferred=preferred)
    digest = save(OUT / "selection.json", record)
    with (OUT / "selection.sha256").open("x") as stream:
        stream.write(digest + "  selection.json\n")
    print(means, best, preferred, digest)


def evaluate(train, test, expected):
    check(OUT.resolve() == OUT and not (OUT / "holdout.json").exists(), "Already evaluated")
    data = (OUT / "selection.json").read_bytes()
    check(sha256(data).hexdigest() == expected ==
          (OUT / "selection.sha256").read_text().split()[0], "Selection digest mismatch")
    record = json.loads(data)
    best, preferred = winners(record["means"])
    check(record["manifest"] == SPLIT and record["code"] == sha256(Path(__file__).read_bytes()).hexdigest()
          and record["preferred"] == preferred and
          record["selected"] == {k: GRID[k][1].model_dump() for k in best}, "Selection changed")
    models = fit(train, best)
    predict(models, train)  # Validate refits before any holdout prediction.
    frozen()
    (OUT / "holdout.started").touch(exist_ok=False)
    results = score(models, test)
    digest = save(OUT / "holdout.json", dict(selection=expected, results=results))
    frozen()
    print("Holdout aggregate digest", digest)


if __name__ == "__main__":
    os.umask(0o077)
    inner, train, test = load()
    if sys.argv[1:] == ["select"]:
        select(inner)
    elif len(sys.argv) == 3 and sys.argv[1] == "holdout":
        evaluate(train, test, sys.argv[2])
    else:
        sys.exit("Use select or holdout <selection SHA-256>")
