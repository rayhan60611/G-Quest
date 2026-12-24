"""Private, digest-pinned skops bundles. No release is approved by default."""
import hashlib
import platform
import re
from pathlib import Path
from typing import Literal, get_args

import sklearn
import skops
import skops.io as sio
from pydantic import Field
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression

if __package__:
    from .contract_v1 import InferenceRequest, Record
    from .features import CHALLENGES, COLUMNS, LABELS, LAYOUT
    from .logistic import Fitted
else:
    from contract_v1 import InferenceRequest, Record
    from features import CHALLENGES, COLUMNS, LABELS, LAYOUT
    from logistic import Fitted

SCHEMA = get_args(InferenceRequest.model_fields["version"].annotation)[0]
FORMAT = "greenquest.skops.v1"
LIMIT = 64 * 1024 * 1024


class Release(Record):
    """Independent review decision bound to exact bundle bytes."""
    sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    version: str = Field(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$")
    source: Literal["synthetic", "real"]
    mapping_approved: bool
    sufficient_real_data: bool
    evaluation_approved: bool
    release_approved: bool


# Only change through review. Never read approvals or hashes from the bundle.
APPROVED: Release | None = None


def _validate(model):
    if type(model.estimator) not in (LogisticRegression, RandomForestClassifier):
        raise ValueError("Unsupported estimator")
    if model.metadata["fold"] is not None:
        raise ValueError("Only final refits may be packaged")
    if isinstance(model.estimator, RandomForestClassifier) and model.estimator.n_jobs != 1:
        raise ValueError("Unexpected forest worker count")
    for challenge in CHALLENGES:
        missing = dict(state="unknown", value=None)
        model.probabilities(InferenceRequest(version=SCHEMA, challenge_id=challenge,
                                             available_minutes_day=missing, corresponding_habit=missing))


def _versions():
    return dict(format=FORMAT, schema=SCHEMA, python=platform.python_version(),
                sklearn=sklearn.__version__, skops=skops.__version__)


def export_bundle(model: Fitted, *, version: str, source: str) -> bytes:
    """Offline only. Caller must declare provenance. Export grants no approval."""
    if source not in ("real", "synthetic") or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}", version):
        raise ValueError("Invalid bundle identity")
    _validate(model)
    metadata = {k: model.metadata[k] for k in ("layout", "columns", "labels", "fold")}
    return sio.dumps(dict(**_versions(), version=version, source=source,
                          estimator=model.estimator, metadata=metadata))


def _decode(data: bytes, review: Release) -> Fitted:
    if len(data) > LIMIT or hashlib.sha256(data).hexdigest() != review.sha256:
        raise ValueError("Untrusted artifact")
    if sio.get_untrusted_types(data=data):
        raise ValueError("Unexpected serialized types")
    bundle = sio.loads(data, trusted=[])
    estimator = bundle.pop("estimator")
    metadata = bundle.pop("metadata")
    if bundle != dict(**_versions(), version=review.version, source=review.source):
        raise ValueError("Bundle compatibility mismatch")
    model = Fitted(estimator, metadata)
    _validate(model)
    return model


def load_release(path: str | None) -> tuple[str, Fitted]:
    review = APPROVED
    if (not path or review is None or review.source != "real"
            or not all((review.mapping_approved, review.sufficient_real_data,
                        review.evaluation_approved, review.release_approved))):
        raise ValueError("No approved release")
    with Path(path).open("rb") as stream:
        return review.version, _decode(stream.read(LIMIT + 1), review)
