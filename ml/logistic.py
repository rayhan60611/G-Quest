"""In-memory multinomial logistic regression for canonical difficulty examples."""
import platform
import warnings
from collections import Counter
from dataclasses import dataclass
from typing import Literal

import numpy as np
import sklearn
from pydantic import Field
from sklearn.base import ClassifierMixin
from sklearn.exceptions import ConvergenceWarning
from sklearn.linear_model import LogisticRegression
from threadpoolctl import threadpool_limits

if __package__:
    from .contract_v1 import InferenceRequest, Record
    from .evaluation import Plan
    from .features import COLUMNS, LABELS, LAYOUT, extract, prepare
else:
    from contract_v1 import InferenceRequest, Record
    from evaluation import Plan
    from features import COLUMNS, LABELS, LAYOUT, extract, prepare


class Config(Record):
    seed: int = Field(default=17, ge=0, lt=2**32)
    C: float = Field(default=1.0, gt=0, allow_inf_nan=False)
    class_weight: Literal["balanced"] | None = None
    max_iter: int = Field(default=500, gt=0)
    tol: float = Field(default=1e-6, gt=0, allow_inf_nan=False)


def _matrix(vectors):
    x = np.asarray(vectors, dtype=float)
    if (LAYOUT != "gquest.difficulty.features.v1-draft" or len(COLUMNS) != 17
            or LABELS != ("Easy", "Medium", "Hard") or x.ndim != 2
            or x.shape[1] != len(COLUMNS) or not np.isfinite(x).all()):
        raise ValueError("Invalid feature layout or values")
    return x


@dataclass(frozen=True)
class Fitted:
    estimator: ClassifierMixin
    metadata: dict

    def probabilities(self, request: InferenceRequest) -> dict[str, float]:
        if not isinstance(request, InferenceRequest):
            raise TypeError("Expected a validated inference request")
        if (self.metadata["layout"] != LAYOUT or self.metadata["columns"] != COLUMNS
                or self.metadata["labels"] != LABELS or self.estimator.n_features_in_ != 17):
            raise ValueError("Incompatible model metadata")
        checked = InferenceRequest.model_validate(request.model_dump())
        x = _matrix([extract(checked)])
        native = list(self.estimator.classes_)
        if len(native) != 3 or set(native) != set(LABELS):
            raise ValueError("Unexpected estimator classes")
        values = self.estimator.predict_proba(x)[0]
        if (values.shape != (3,) or not np.isfinite(values).all()
                or np.any(values < 0) or np.any(values > 1) or not np.isclose(values.sum(), 1)):
            raise ValueError("Invalid probability distribution")
        return {label: float(values[native.index(label)]) for label in LABELS}


def _partition(plan, fold):
    if not isinstance(plan, Plan):
        raise TypeError("Expected a participant evaluation plan")
    train = {r.participant_id for r in plan.train.rows}
    test = {r.participant_id for r in plan.test.rows}
    if not train or not test or train & test:
        raise ValueError("Invalid outer participant partition")
    if fold is None:
        return plan.train
    if type(fold) is not int or not 0 <= fold < len(plan.folds):
        raise ValueError("Invalid validation fold")
    selected = plan.folds[fold]
    fit_ids = {r.participant_id for r in selected.train.rows}
    val_ids = {r.participant_id for r in selected.validation.rows}
    if (not fit_ids or not val_ids or fit_ids & val_ids or fit_ids | val_ids != train
            or Counter(selected.train.rows + selected.validation.rows) != Counter(plan.train.rows)):
        raise ValueError("Invalid inner participant partition")
    return selected.train


def training_inputs(plan: Plan, fold: int | None):
    """Shared participant checks, ordered examples and metadata for both estimators."""
    batch = _partition(plan, fold)
    for row in batch.rows:
        InferenceRequest.model_validate(row.features.model_dump())
    samples = tuple(prepare(batch))
    y = [s.label for s in samples]
    if set(y) != set(LABELS):
        raise ValueError("Training requires all three difficulty classes")
    x = _matrix([s.vector for s in samples])
    return x, y, {
        "layout": LAYOUT, "columns": COLUMNS, "labels": LABELS, "fold": fold,
        "rows": len(samples), "participants": len({s.group for s in samples}),
        "class_counts": dict(Counter(y)),
        "python": platform.python_version(), "sklearn": sklearn.__version__,
    }


def fit(plan: Plan, *, fold: int | None, config: Config = Config()) -> Fitted:
    """Use a zero-based fold for selection. Explicit None refits on outer train."""
    if not isinstance(config, Config):
        raise TypeError("Expected a logistic configuration")
    x, y, metadata = training_inputs(plan, fold)
    estimator, details = train_estimator(x, y, config)
    return Fitted(estimator, {**metadata, **details})


def train_estimator(x, y, config: Config):
    """Fit only the validated training matrix selected by the caller."""
    params = dict(solver="lbfgs", penalty="l2", C=config.C, random_state=config.seed,
                  class_weight=config.class_weight, max_iter=config.max_iter, tol=config.tol)
    estimator = LogisticRegression(**params)
    try:
        with threadpool_limits(limits=1), warnings.catch_warnings():
            warnings.simplefilter("error", ConvergenceWarning)
            estimator.fit(x, y)
    except ConvergenceWarning as error:
        raise RuntimeError("Logistic regression did not converge") from error
    if not np.isfinite(estimator.coef_).all() or not np.isfinite(estimator.intercept_).all():
        raise RuntimeError("Nonfinite logistic regression parameters")
    return estimator, {
        "algorithm": "multinomial logistic regression" if len(set(y)) > 2 else "binary logistic regression", "parameters": params,
        "iterations": estimator.n_iter_.tolist(), "converged": True,
    }
