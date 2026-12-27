"""EXP02 inner-only execution. Run from repository root with -B -m."""
import csv
import hashlib
import json
import os
import subprocess
import warnings
from collections import Counter
from fractions import Fraction
from pathlib import Path
from statistics import mean, stdev
from tempfile import TemporaryDirectory

import numpy as np
import sklearn
from sklearn.ensemble import RandomForestClassifier
from sklearn.exceptions import ConvergenceWarning
from sklearn.linear_model import LogisticRegression
from threadpoolctl import threadpool_limits

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3] / "PrivateData" / "EXP02"
FOLDS = ROOT / "folds-seed17-v1"
LOCK = ROOT / "inner-seed17-v1"
LOCK_PIN = "ffef451820298a8ed45da1092ad46cc44d5a1ad5c9b459bdca6acc77bdba25f3"
PIN = "dfd4fdef50d91f47a952b4793f68469aa3b107db344679ebb6672a521c4210ea"
CLASSES = ("Easy", "Medium", "Hard")
CATALOGUE = dict(zip(("car-free-commute", "public-transport-day", "plant-based-meal",
                      "zero-food-waste", "energy-saver", "device-longevity"),
                     ("Easy", "Easy", "Easy", "Medium", "Easy", "Medium"), strict=True))
MULT = (1.0, 1.25, 1.5, 2.0)
BASE = ("Global", "Challenge", "Static")
CANDIDATES = {f"{family}-{v}" + (f"-{m:g}" if family == "RF" else ""): (family, v, m)
              for v in "AB" for family in ("LR", "RF")
              for m in (MULT if family == "RF" else (1.0,))}


def check(condition, reason):
    if not condition:
        raise ValueError(reason)


def digest(path):
    check(path.resolve() == path, "Unexpected link")
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify():
    check(sklearn.__version__ == "1.5.1", "Unexpected scikit-learn")
    check(ROOT.stat().st_mode & 0o077 == 0, "Insecure private directory")
    check(digest(FOLDS / "SHA256SUMS") == PIN, "Untrusted split manifest")
    for folder, manifest, size in [(FOLDS, FOLDS / "SHA256SUMS", 3),
                                   (ROOT, FOLDS / "inputs.sha256", 5),
                                   (ROOT / "prepared-v1", ROOT / "prepared-v1/SHA256SUMS", 3)]:
        lines = manifest.read_text().splitlines()
        check(len(lines) == size, "Incomplete manifest")
        for line in lines:
            expected, path = line.split("  ")
            check(digest(folder / path) == expected, "Frozen checksum mismatch")
    check(digest(HERE / "PROTOCOL.md") ==
          "5f5d2ceab225acea5eb98f7ec949a1b313fd7a317e085aed43297ef5052a64be"
          and digest(HERE / "folds.R") ==
          "49a86f19d943ab57c6f9d27298df2410ee01215e834917da8c14f7e338558556",
          "Frozen protocol or projection changed")


def check_split(rows, allowed, excluded):
    ids = {r[0] for r in rows}
    check(ids == allowed and not ids.intersection(excluded), "Partition isolation failure")
    check(len({r[:2] for r in rows}) == len(rows) and {r[2] for r in rows} == set(CLASSES),
          "Invalid pairs or class coverage")


def roster(o):
    check(o in range(1, 6), "Invalid outer iteration")
    with (FOLDS / "outer.csv").open() as stream:
        outer = {r["submission_id"]: int(r["outer"]) for r in csv.DictReader(stream)}
    with (FOLDS / "inner.csv").open() as stream:
        inner = {r["submission_id"]: int(r["inner"]) for r in csv.DictReader(stream)
                 if int(r["outer"]) == o}
    excluded = {key for key, fold in outer.items() if fold == o}
    check(set(inner) == outer.keys() - excluded and len(outer) == 108, "Inner roster mismatch")
    return inner, excluded


def partitions(o):
    check(o in range(1, 6), "Invalid outer iteration")
    output = subprocess.run(["Rscript", "--vanilla", str(HERE / "inner.R"), str(o)],
                            stdout=subprocess.PIPE, text=True, check=True).stdout
    blocks = {(str(i), role): [] for i in range(1, 4) for role in ("train", "valid")}
    for line in output.splitlines():
        i, role, *row = line.split("\t")
        check(len(row) == 42 and row[1] in CATALOGUE, "Unexpected projection")
        blocks[i, role].append(tuple(row))
    reference = None
    for i in range(1, 4):
        train, valid = (blocks[str(i), r] for r in ("train", "valid"))
        combined = set(train + valid)
        if reference is None:
            reference = combined
        check(combined == reference, "Rows changed across inner folds")
        yield train, valid


def weights(y, m):
    counts = Counter(y)
    check(m in MULT and set(counts) == set(CLASSES), "Unexpected weights or labels")
    return {c: len(y) / (3 * counts[c]) * (m if c == "Medium" else 1) for c in CLASSES}


def classify(p, classes):
    check(set(classes) == set(CLASSES) and np.isfinite(p).all()
          and (p >= 0).all() and (p <= 1).all() and np.allclose(p.sum(axis=1), 1),
          "Invalid probabilities")
    order = [list(classes).index(c) for c in CLASSES]
    return [CLASSES[j] for j in p[:, order].argmax(axis=1)]


def metrics(y, pred):
    matrix = [[0] * 3 for _ in CLASSES]
    for actual, guess in zip(y, pred, strict=True):
        matrix[CLASSES.index(actual)][CLASSES.index(guess)] += 1
    values = {}
    for j, c in enumerate(CLASSES):
        n = sum(matrix[j])
        check(n > 0, "Missing class")
        called = sum(row[j] for row in matrix)
        tp = matrix[j][j]
        values[c + "_p"] = Fraction(tp, called or 1)
        values[c + "_r"] = Fraction(tp, n)
        values[c + "_f1"] = Fraction(2 * tp, n + called)
    values["macro"] = mean(values[c + "_f1"] for c in CLASSES)
    values["balanced"] = mean(values[c + "_r"] for c in CLASSES)
    values["accuracy"] = Fraction(sum(matrix[i][i] for i in range(3)), len(y))
    values["fpr"] = Fraction(matrix[0][2] + matrix[1][2], len(y) - sum(matrix[2]))
    return dict(values, matrix=matrix)


def baselines(train, valid):
    def mode(labels):
        counts = Counter(labels)
        return max(CLASSES, key=lambda c: counts[c])
    global_mode = mode(r[2] for r in train)
    modes = {key: mode(r[2] for r in train if r[1] == key) for key in {r[1] for r in train}}
    return {"Global": [global_mode] * len(valid),
            "Challenge": [modes.get(r[1], global_mode) for r in valid],
            "Static": [CATALOGUE[r[1]] for r in valid]}


def evaluate(o, i, train, valid):
    check(i in range(1, 4), "Inner validation only")
    inner, excluded = roster(o)
    held = {key for key, fold in inner.items() if fold == i}
    check_split(train, inner.keys() - held, excluded)
    check_split(valid, held, excluded)
    y = [r[2] for r in train]
    truth = [r[2] for r in valid]
    result = {k: metrics(truth, pred) for k, pred in baselines(train, valid).items()}
    x, z = (np.array([r[3:] for r in rows], dtype=float) for rows in (train, valid))
    for name, (family, v, m) in CANDIDATES.items():
        width = 17 if v == "A" else 39
        if family == "LR":
            model = LogisticRegression(random_state=17, C=1., penalty="l2", solver="lbfgs",
                                       class_weight="balanced", max_iter=500, tol=1e-6)
        else:
            model = RandomForestClassifier(random_state=17, n_estimators=100, max_depth=4,
                                           min_samples_leaf=1, max_features="sqrt", bootstrap=True,
                                           class_weight=weights(y, m), n_jobs=1)
        model.fit(x[:, :width], y)
        if family == "LR":
            check(np.isfinite(model.coef_).all() and np.isfinite(model.intercept_).all()
                  and max(model.n_iter_) < 500, "Failed logistic fit")
        pred = classify(model.predict_proba(z[:, :width]), model.classes_)
        result[name] = metrics(truth, pred)
    support = {c: [truth.count(c), len({r[0] for r in valid if r[2] == c})] for c in CLASSES}
    return dict(support=support, scores=result)


def select(means):
    def positive(s):
        return all(s[c + "_r"] > 0 for c in CLASSES)

    pool = [k for k, (_, _, m) in CANDIDATES.items() if m == 1]
    chosen, qualified = {}, {}
    for v in "AB":
        ref = means[f"RF-{v}-1"]
        options = []
        for k, (family, variant, m) in CANDIDATES.items():
            if family != "RF" or variant != v or m == 1:
                continue
            s = means[k]
            if (s["macro"] > ref["macro"] and s["Medium_r"] > ref["Medium_r"]
                    and s["Medium_p"] >= ref["Medium_p"] and s["balanced"] >= ref["balanced"]
                    and s["fpr"] <= ref["fpr"] and positive(s)):
                options.append(k)
        pool.extend(options)
        qualified[v] = options
        best = max(options, key=lambda k: (means[k]["macro"], means[k]["balanced"],
                                           -CANDIDATES[k][2]), default=f"RF-{v}-1")
        chosen[v] = CANDIDATES[best][2]

    def rank(k):
        s = means[k]
        family, variant, m = CANDIDATES[k]
        return s["macro"], s["balanced"], -s["fpr"], s["Medium_p"], variant == "A", family == "LR", -m

    minimum = max(means[b]["macro"] for b in BASE[:2])
    eligible = [k for k in pool if means[k]["macro"] > minimum
                and means[k]["balanced"] > Fraction(1, 3) and positive(means[k])]
    return dict(weights=chosen, qualified=qualified, preferred=max(eligible, key=rank, default=None))


def verify_lock():
    check(digest(LOCK / "SHA256SUMS") == LOCK_PIN, "Untrusted decision manifest")
    for line in (LOCK / "SHA256SUMS").read_text().splitlines():
        expected, name = line.split("  ")
        check(digest(LOCK / name) == expected, "Untrusted inner results")


def run():
    verify()
    if LOCK.exists():
        verify_lock()
    results, decisions = {}, {}
    with threadpool_limits(limits=1), warnings.catch_warnings():
        warnings.simplefilter("error", ConvergenceWarning)
        for o in range(1, 6):
            folds = [evaluate(o, i, *pair) for i, pair in enumerate(partitions(o), 1)]
            keys = [k for k in folds[0]["scores"]["Global"] if k != "matrix"]
            series = {k: {metric: [f["scores"][k][metric] for f in folds] for metric in keys}
                      for k in (*BASE, *CANDIDATES)}
            means = {k: {m: mean(v) for m, v in cols.items()} for k, cols in series.items()}
            sd = {k: {m: stdev(v) for m, v in cols.items()} for k, cols in series.items()}
            results[str(o)] = dict(folds=folds, means=means, sd=sd)
            decisions[str(o)] = select(means)
    verify()
    return results, decisions


def encode(obj):
    return (json.dumps(obj, sort_keys=True, indent=2, default=float, allow_nan=False) + "\n").encode()


def lock(results, decisions):
    scores = encode(results)
    record = dict(protocol=digest(HERE / "PROTOCOL.md"), folds=PIN, sklearn=sklearn.__version__,
                  scores=hashlib.sha256(scores).hexdigest(), iterations=decisions)
    files = {"inner.json": scores, "decisions.json": encode(record)}
    files["SHA256SUMS"] = "".join(f"{hashlib.sha256(data).hexdigest()}  {name}\n"
                                    for name, data in files.items()).encode()
    check(hashlib.sha256(files["SHA256SUMS"]).hexdigest() == LOCK_PIN, "Decision drift")
    if not LOCK.exists():
        with TemporaryDirectory(dir=ROOT) as temp:
            path = Path(temp) / "lock"
            path.mkdir(mode=0o700)
            for name, data in files.items():
                with (path / name).open("xb") as stream:
                    stream.write(data)
                (path / name).chmod(0o400)
            path.rename(LOCK)
            LOCK.chmod(0o500)
    check(LOCK.resolve() == LOCK and {f.name for f in LOCK.iterdir()} == set(files), "Lock mismatch")
    for name, data in files.items():
        check(digest(LOCK / name) == hashlib.sha256(data).hexdigest(), "Frozen result mismatch")
    print("Verified private inner decision lock:", digest(LOCK / "SHA256SUMS"))


if __name__ == "__main__":
    os.umask(0o077)
    lock(*run())
