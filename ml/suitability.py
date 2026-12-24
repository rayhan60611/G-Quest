"""Draft self-reported suitability. No inference from willingness or difficulty."""
from collections import Counter
from statistics import mean
from typing import Literal

import numpy as np
from pydantic import Field
from sklearn.metrics import balanced_accuracy_score, classification_report, confusion_matrix

if __package__:
    from . import evaluation, logistic, random_forest
    from .contract_v1 import InferenceRequest, Missing, Record
    from .features import CHALLENGES, COLUMNS, extract
    from .preprocessing import preprocess
else:
    import evaluation, logistic, random_forest
    from contract_v1 import InferenceRequest, Missing, Record
    from features import CHALLENGES, COLUMNS, extract
    from preprocessing import preprocess

SCHEMA = "gquest.suitability.v1-draft"
LAYOUT = "gquest.suitability.features.v1-draft"
LABELS = ("unsuitable", "suitable")


class Explicit(Record):
    state: Literal["answered"]
    value: Literal["unsuitable", "suitable"]


class Unrated(Record):
    state: Literal["not_applicable", "unable_to_judge", "not_possible"]
    value: None


class Row(Record):
    version: Literal["gquest.suitability.v1-draft"]
    participant_id: str = Field(pattern=r"^[a-f0-9]{32}$")
    features: InferenceRequest
    suitability: Explicit | Missing | Unrated
    # A separate, reviewed evidence source is mandatory. The current form
    # has no such field. No response-to-label conversion is defined here.
    evidence: Literal["independent_rating", "unavailable"]
    # Independent pre-rating context for the rule comparator only.
    eligible: bool | None
    preferred: bool | None
    zero_waste: bool | None

    @property
    def rating(self):
        return self.suitability

    def supervised_pair(self):
        if not isinstance(self.suitability, Explicit):
            return None
        if self.evidence != "independent_rating":
            raise ValueError("Unverified label evidence")
        if self.eligible is True:
            if not self.features.available_minutes_day.value:
                raise ValueError("Eligible candidates require available time")
            if self.features.challenge_id == "zero-food-waste" and self.zero_waste is None:
                raise ValueError("Missing waste baseline context")
            return self.features, self.suitability.value
        return None


def rule_score(row):
    """Ordinal component of rankLifestyleChallenges on prefiltered candidates."""
    f = row.features
    novel = f.corresponding_habit.value is False and not (
        f.challenge_id == "zero-food-waste" and row.zero_waste)
    return 2 * int(row.preferred is True) + int(novel)


def matrix(rows):
    return logistic._matrix([extract(r.features) for r in rows])


def probabilities(estimator, requests):
    if (estimator.n_features_in_ != len(COLUMNS) or
            tuple(estimator.classes_) != tuple(sorted(LABELS))):
        raise ValueError("Incompatible suitability estimator")
    values = estimator.predict_proba(logistic._matrix([extract(r) for r in requests]))
    if (values.shape != (len(requests), 2) or not np.isfinite(values).all()
            or np.any(values < 0) or np.any(values > 1)
            or not np.allclose(values.sum(axis=1), 1, rtol=0, atol=1e-6)):
        raise ValueError("Invalid suitability scores")
    return values[:, list(estimator.classes_).index("suitable")].tolist()


def metrics(rows, predictions):
    actual = [r.rating.value for r in rows]
    if set(actual) != set(LABELS):
        raise ValueError("Missing evaluation class")
    report = classification_report(actual, predictions, labels=list(LABELS),
                                   output_dict=True, zero_division=0)
    return dict(macro_f1=report["macro avg"]["f1-score"],
                balanced_accuracy=float(balanced_accuracy_score(actual, predictions)),
                classes={k: report[k] for k in LABELS},
                confusion=confusion_matrix(actual, predictions, labels=list(LABELS)).tolist(),
                category_support={c: {y: sum(r.features.challenge_id == c and r.rating.value == y
                                             for r in rows) for y in LABELS} for c in CHALLENGES})


def compare(records, seed=17, folds=3, test_proportion=.2):
    batch = preprocess(records, row_type=Row)
    if batch.rejections:
        raise ValueError("Invalid, duplicate or unconsented canonical input")
    split = evaluation.plan(batch, seed=seed, folds=folds, test_proportion=test_proportion,
                            labels=LABELS)
    if not split.folds:
        raise ValueError("Inner validation required")
    grid = {
        "lr": (logistic, logistic.Config(seed=seed)),
        "rf": (random_forest, random_forest.Config(seed=seed)),
    }

    def run(index, names):
        train = logistic._partition(split, index)
        validation = split.test if index is None else split.folds[index].validation
        fit = [r for r in train.rows if r.supervised_pair()]
        rows = [r for r in validation.rows if r.supervised_pair()]
        y = [r.rating.value for r in fit]
        if set(y) != set(LABELS):
            raise ValueError("Insufficient independent training labels")
        majority = max(LABELS, key=Counter(y).__getitem__)
        predictions = {"majority": [majority] * len(rows)}
        # Choose an ordinal cut using training labels only, including constant rules.
        cut = max(range(5), key=lambda t: metrics(fit, [
            LABELS[int(rule_score(r) >= t)] for r in fit])["macro_f1"])
        predictions["rules"] = [LABELS[int(rule_score(r) >= cut)] for r in rows]
        fitted = {}
        for name in names:
            module, config = grid[name]
            estimator, info = module.train_estimator(matrix(fit), y, config)
            fitted[name] = estimator, info
            scores = probabilities(estimator, [r.features for r in rows])
            predictions[name] = [LABELS[int(p > .5)] for p in scores]
        return {k: metrics(rows, v) for k, v in predictions.items()}, fitted, cut

    validation = []
    cuts = []
    for i in range(folds):
        scores, _, cut = run(i, grid)
        validation.append(scores)
        cuts.append(cut)
    means = {k: mean(v[k]["macro_f1"] for v in validation) for k in validation[0]}
    winner = max(grid, key=means.get)
    # Both predeclared algorithms are reported on exactly the same holdout.
    # The winner was frozen above and cannot be changed by this comparison.
    holdout, fitted, cut = run(None, grid)
    estimator, info = fitted[winner]

    def groups(part):
        return sorted({r.participant_id for r in part.rows})

    manifest = dict(train=groups(split.train), test=groups(split.test),
                    validation=[groups(f.validation) for f in split.folds])
    excluded = Counter("unrated" if not isinstance(r.suitability, Explicit)
                       else "eligibility_unknown" if r.eligible is None else "ineligible"
                       for r in batch.rows if r.supervised_pair() is None)
    report = dict(excluded=dict(excluded), schema=SCHEMA, layout=LAYOUT, labels=LABELS, columns=COLUMNS, seed=seed,
                  test_proportion=test_proportion, folds=folds,
                  configs={k: c.model_dump() for k, (_, c) in grid.items()},
                  readiness=evaluation.readiness(batch, labels=LABELS, partitions=folds+1),
                  validation=validation, mean_macro_f1=means, selected=winner,
                  rule_thresholds=cuts, final_rule_threshold=cut, holdout=holdout, fit=info)
    return report, manifest, estimator
