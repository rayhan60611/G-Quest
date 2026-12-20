"""Paired model selection for synthetic perceived-difficulty fixtures."""
import json
import pickle
from collections import Counter
from statistics import mean, median
from time import perf_counter_ns

import numpy as np
from sklearn.dummy import DummyClassifier
from sklearn.metrics import balanced_accuracy_score, confusion_matrix, precision_recall_fscore_support

if __package__:
    from . import logistic, random_forest
    from .evaluation import plan, readiness
    from .features import LABELS
    from .preprocessing import preprocess
    from .synthetic_fixtures import synthetic_records
else:
    import logistic
    import random_forest
    from evaluation import plan, readiness
    from features import LABELS
    from preprocessing import preprocess
    from synthetic_fixtures import synthetic_records


# Grid order also breaks exact ties. The majority reference cannot win selection.
GRID = {
    "LR C=0.1": (logistic, logistic.Config(C=0.1)),
    "LR C=1": (logistic, logistic.Config(C=1)),
    "RF depth=4": (random_forest, random_forest.Config(max_depth=4)),
    "RF unrestricted": (random_forest, random_forest.Config()),
}


def metrics(labels, probabilities):
    """Integer indices keep probability columns in contract order, not alphabetical."""
    if set(labels) != set(LABELS):
        raise ValueError("Scoring requires every target class")
    y = np.array([LABELS.index(label) for label in labels])
    p = np.asarray(probabilities, dtype=float)
    if (p.shape != (len(y), len(LABELS)) or not np.isfinite(p).all()
            or np.any(p < 0) or np.any(p > 1) or not np.allclose(p.sum(axis=1), 1)):
        raise ValueError("Invalid probability matrix")
    predicted = p.argmax(axis=1)
    precision, recall, f1, support = precision_recall_fscore_support(
        y, predicted, labels=range(len(LABELS)), zero_division=0
    )
    correct = p[np.arange(len(y)), y]
    return {
        "macro_f1": float(f1.mean()),
        "balanced_accuracy": float(balanced_accuracy_score(y, predicted)),
        "log_loss": float(-np.log(np.maximum(correct, np.finfo(float).eps)).mean()),
        "confusion": confusion_matrix(y, predicted, labels=range(len(LABELS))).tolist(),
        "per_class": {
            name: dict(precision=float(precision[i]), recall=float(recall[i]),
                       f1=float(f1[i]), support=int(support[i]))
            for i, name in enumerate(LABELS)
        },
    }


def _majority(split, index):
    x, y, metadata = logistic.training_inputs(split, index)
    majority = max(LABELS, key=Counter(y).__getitem__)
    estimator = DummyClassifier(strategy="constant", constant=majority).fit(x, y)
    return logistic.Fitted(estimator, metadata)


def _observe(model, batch):
    labels, probabilities, times = [], [], []
    for request, label, _ in batch.supervised():
        start = perf_counter_ns()
        result = model.probabilities(request)
        times.append((perf_counter_ns() - start) / 1000)
        probabilities.append([result[key] for key in LABELS])
        labels.append(label)
    return labels, probabilities, times


def _validate_folds(split):
    if len(split.folds) < 2:
        raise ValueError("At least two validation folds required")
    seen = Counter()
    for fold in split.folds:
        seen.update({r.participant_id for r in fold.validation.rows})
        if readiness(fold.validation)["missing_classes"]:
            raise ValueError("Missing validation class")
    if seen != Counter({r.participant_id for r in split.train.rows}):
        raise ValueError("Each training participant must validate exactly once")
    # training_inputs additionally verifies exact fold contents and test disjointness.


def select(split):
    _validate_folds(split)
    results = {}
    for name in ("Majority", *GRID):
        labels, predictions, times, sizes, scores = [], [], [], [], []
        for i, fold in enumerate(split.folds):
            if name == "Majority":
                model = _majority(split, i)
            else:
                module, config = GRID[name]
                model = module.fit(split, fold=i, config=config)
            y, p, elapsed = _observe(model, fold.validation)
            scores.append(metrics(y, p)["macro_f1"])
            labels.extend(y)
            predictions.extend(p)
            times.extend(elapsed)
            sizes.append(len(pickle.dumps(model.estimator, protocol=5)))
        results[name] = {
            "fold_macro_f1": scores, "mean_macro_f1": mean(scores),
            "pooled": metrics(labels, predictions),
            "median_us": median(times), "median_bytes": median(sizes),
        }
    winner = max(GRID, key=lambda key: results[key]["mean_macro_f1"])
    return winner, results


def evaluate(split):
    winner, validation = select(split)
    module, config = GRID[winner]
    model = module.fit(split, fold=None, config=config)
    labels, p, times = _observe(model, split.test)
    return {
        "labels": LABELS, "training": readiness(split.train),
        "validation": validation, "selected": winner, "refit": model.metadata,
        "holdout": {**metrics(labels, p), "median_us": median(times),
                    "bytes": len(pickle.dumps(model.estimator, protocol=5))},
    }


def synthetic_report():
    settings = dict(seed=7, test_proportion=.2, folds=4)
    split = plan(preprocess(synthetic_records(12)), **settings)
    return {"source": "synthetic only", "participants": 12, "split": settings,
            "grid": {k: cfg.model_dump() for k, (_, cfg) in GRID.items()}, **evaluate(split)}


if __name__ == "__main__":
    print(json.dumps(synthetic_report(), indent=2, allow_nan=False))
