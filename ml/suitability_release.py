"""Private candidate artifacts and independent, digest-pinned production release."""
import hashlib
from pathlib import Path

import skops.io as sio
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression

if __package__:
    from . import artifacts, suitability as target
else:
    import artifacts
    import suitability as target


class Approval(artifacts.Release):
    label_protocol_approved: bool


APPROVED: Approval | None = None


def metadata(version):
    return {**artifacts._versions(), "schema": target.SCHEMA, "layout": target.LAYOUT,
            "labels": target.LABELS, "columns": target.COLUMNS, "version": version,
            "source": "real"}


def validate(model):
    if (type(model) not in (LogisticRegression, RandomForestClassifier)
            or tuple(model.classes_) != tuple(sorted(target.LABELS))
            or model.n_features_in_ != 17
            or isinstance(model, RandomForestClassifier) and model.n_jobs != 1):
        raise ValueError("Incompatible model")


def load(path):
    review = APPROVED
    if not (path and review and review.source == "real" and review.mapping_approved
            and review.label_protocol_approved and review.sufficient_real_data
            and review.evaluation_approved and review.release_approved):
        raise ValueError("Unapproved suitability release")
    with Path(path).open("rb") as stream:
        data = stream.read(artifacts.LIMIT + 1)
    if (len(data) > artifacts.LIMIT or hashlib.sha256(data).hexdigest() != review.sha256
            or sio.get_untrusted_types(data=data)):
        raise ValueError("Untrusted suitability artifact")
    bundle = sio.loads(data, trusted=[])
    model = bundle.pop("estimator")
    if bundle != metadata(review.version):
        raise ValueError("Wrong artifact contract")
    validate(model)
    return review.version, model
