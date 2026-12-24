"""Random Forest on the same canonical training partition as logistic regression."""
from typing import Literal

from pydantic import Field
from sklearn.ensemble import RandomForestClassifier
from threadpoolctl import threadpool_limits

if __package__:
    from .contract_v1 import Record
    from .evaluation import Plan
    from .logistic import Fitted, training_inputs
else:
    from contract_v1 import Record
    from evaluation import Plan
    from logistic import Fitted, training_inputs


class Config(Record):
    seed: int = Field(default=17, ge=0, lt=2**32)
    n_estimators: int = Field(default=100, gt=0)
    max_depth: int | None = Field(default=None, gt=0)
    min_samples_leaf: int = Field(default=1, gt=0)
    max_features: Literal["sqrt", "log2"] | None = "sqrt"
    class_weight: Literal["balanced", "balanced_subsample"] | None = None


def fit(plan: Plan, *, fold: int | None, config: Config = Config()) -> Fitted:
    """Use a validation fold index, or None for a final outer-training refit."""
    if not isinstance(config, Config):
        raise TypeError("Expected a Random Forest configuration")
    x, y, metadata = training_inputs(plan, fold)
    estimator, details = train_estimator(x, y, config)
    return Fitted(estimator, {**metadata, **details})


def train_estimator(x, y, config: Config):
    """Fit only the validated training matrix selected by the caller."""
    params = dict(
        random_state=config.seed, n_estimators=config.n_estimators,
        max_depth=config.max_depth, min_samples_leaf=config.min_samples_leaf,
        max_features=config.max_features, class_weight=config.class_weight,
        bootstrap=True, n_jobs=1,
    )
    estimator = RandomForestClassifier(**params)
    with threadpool_limits(limits=1):
        estimator.fit(x, y)
    return estimator, {
        "algorithm": "random forest", "parameters": params,
    }
