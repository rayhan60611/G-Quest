"""One-shot EXP02 outer run. Use outer_report for all subsequent reporting."""
import hashlib
import json
import os
import subprocess
import warnings
from collections import Counter

import numpy as np
from sklearn.exceptions import ConvergenceWarning
from threadpoolctl import threadpool_limits

from . import inner as m

DEST = m.ROOT / "outer-seed17-v1"
INNER_PIN = "ffef451820298a8ed45da1092ad46cc44d5a1ad5c9b459bdca6acc77bdba25f3"
EXPECTED = [(1., 1.25, "RF-B-1.25"), (1.25, 1., "RF-A-1.25"),
            (1., 1., "LR-B"), (1., 1., "LR-B"), (1., 1., "RF-B-1")]
FIXED = ("LR-A", "LR-B", "RF-A-1", "RF-B-1")
PROCEDURES = (*m.BASE, *FIXED, "Selected-A", "Selected-B", "Policy")


def verify_inputs():
    m.verify()
    m.check(m.LOCK_PIN == INNER_PIN, "Wrong decision pin")
    m.verify_lock()
    for file, pin in {
        "inner.py": "8b1c5460689695d86b9d32ce452f5ffe572fec19ef666bdc812b714f3feef47b",
        "outer.R": "40c7c07605bf12e77c8d4c518e7a8209900b45209f857c0937dd96ef02cc28ff",
        "FEATURES.md": "153bc359b235d252f0f813994e7b0974faa40fa5fc0ff4cf88d97f204f9ff95a",
        "INNER_RESULTS.md": "2d217c782af2e494786f3e7db558ef3802de8942fdf3ae1195367e2074424819",
    }.items():
        m.check(m.digest(m.HERE / file) == pin, "Configuration drift")
    record = json.loads((m.LOCK / "decisions.json").read_text())
    m.check(record["folds"] == m.PIN and record["protocol"] == m.digest(m.HERE / "PROTOCOL.md")
            and record["scores"] == m.digest(m.LOCK / "inner.json")
            and record["sklearn"] == m.sklearn.__version__ == "1.5.1", "Decision provenance")
    choices = record["iterations"]
    m.check(len(choices) == 5, "Incomplete decisions")
    return [schedule(o, choices[str(o)]) for o in range(1, 6)]


def schedule(o, decision):
    w = decision["weights"]
    policy = decision["preferred"]
    m.check((w["A"], w["B"], policy) == EXPECTED[o-1], "Decision drift")
    names = {k: k for k in (*m.BASE, *FIXED)}
    names.update({f"Selected-{v}": f"RF-{v}-{w[v]:g}" for v in "AB"})
    m.check(policy in names.values(), "Invalid preferred procedure")
    return dict(names, Policy=policy)


def partitions():
    pipe = subprocess.run(["Rscript", "--vanilla", str(m.HERE / "outer.R")],
                          stdout=subprocess.PIPE, text=True, check=True)
    blocks = {o: {"train": [], "test": []} for o in range(1, 6)}
    for line in pipe.stdout.splitlines():
        o, role, *row = line.split("\t")
        m.check(len(row) == 42 and row[1] in m.CATALOGUE, "Invalid projection")
        blocks[int(o)][role].append(tuple(row))
    reference = None
    covered = set()
    for o, block in blocks.items():
        train, test = block["train"], block["test"]
        inner, excluded = m.roster(o)
        m.check_split(train, set(inner), excluded)
        m.check_split(test, excluded, set(inner))
        rows = set(train + test)
        if reference is None:
            reference = rows
        m.check(rows == reference and not covered.intersection(test), "Invalid row coverage")
        covered.update(test)
    m.check(covered == reference and len(covered) == 613
            and len({r[0] for r in covered}) == 108
            and Counter(r[2] for r in covered) == dict(zip(m.CLASSES, (318, 215, 80))),
            "Incomplete frozen sample")
    return blocks


def fit_predict(name, x, y, z):
    family, variant, multiplier = m.CANDIDATES[name]
    width = 17 if variant == "A" else 39
    if family == "LR":
        model = m.LogisticRegression(random_state=17, C=1., penalty="l2", solver="lbfgs",
                                     class_weight="balanced", max_iter=500, tol=1e-6)
    else:
        model = m.RandomForestClassifier(random_state=17, n_estimators=100, max_depth=4,
                                         min_samples_leaf=1, max_features="sqrt", bootstrap=True,
                                         class_weight=m.weights(y, multiplier), n_jobs=1)
    model.fit(x[:, :width], y)
    if family == "LR":
        m.check(np.isfinite(model.coef_).all() and np.isfinite(model.intercept_).all()
                and max(model.n_iter_) < 500, "Failed logistic fit")
    return m.classify(model.predict_proba(z[:, :width]), model.classes_)


def evaluate(block, names, seen):
    train, test = block["train"], block["test"]
    x, z = (np.array([r[3:] for r in rows], dtype=float) for rows in (train, test))
    y = [r[2] for r in train]
    truth = [r[2] for r in test]
    predictions = m.baselines(train, test)
    for k in dict.fromkeys(names.values()):
        if k not in predictions:
            predictions[k] = fit_predict(k, x, y, z)
    scores = {k: m.metrics(truth, pred) for k, pred in predictions.items()}
    keys = {r[:2] for r in test}
    for procedure in PROCEDURES:
        m.check(len(keys) == len(test) and keys.isdisjoint(seen[procedure]), "Repeated prediction")
        seen[procedure].update(keys)
    support = [len({r[0] for r in test if r[2] == c}) for c in m.CLASSES]
    return dict(groups=len({r[0] for r in test}), support=support, ratings=[truth.count(c) for c in m.CLASSES],
                assignments=names, metrics={k: scores[names[k]] for k in PROCEDURES})


def reserve():
    # Atomic, persistent one-shot guard. Never auto-resume a partial scoring run.
    m.check(not (m.HERE / "outer_results.json").exists(), "Already published")
    DEST.mkdir(mode=0o700)


def save(path, data):
    with path.open("xb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    path.chmod(0o400)


def run():
    plans = verify_inputs()
    blocks = partitions()
    verify_inputs()
    reserve()
    seen = {k: set() for k in PROCEDURES}
    results = []
    with threadpool_limits(limits=1), warnings.catch_warnings():
        warnings.simplefilter("error", ConvergenceWarning)
        for o, names in enumerate(plans, 1):
            fold = evaluate(blocks[o], names, seen)
            save(DEST / f"fold{o}.json", m.encode(fold))
            results.append(fold)
    m.check(all(len(keys) == 613 and keys == seen["Policy"] for keys in seen.values()), "Missing OOF rows")
    verify_inputs()
    data = m.encode(dict(folds=results, decisions=INNER_PIN, splits=m.PIN,
                         protocol=m.digest(m.HERE / "PROTOCOL.md"), sklearn=m.sklearn.__version__,
                         coverage={name: len(keys) for name, keys in seen.items()}))
    save(DEST / "outer_results.json", data)
    hashes = "".join(f"{m.digest(f)}  {f.name}\n" for f in sorted(DEST.iterdir()))
    save(DEST / "SHA256SUMS", hashes.encode())
    DEST.chmod(0o500)
    print("Aggregate SHA-256", hashlib.sha256(data).hexdigest())


if __name__ == "__main__":
    os.umask(0o077)
    run()
