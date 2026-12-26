"""One-time private EXP01 export. No production authorization."""
import os
from hashlib import sha256

from ml import artifacts
from .demo import EXAMPLES, example, fit_training
from .splits import ROOT, check

VERSION = "exp01-rf-research-v1"
PATH = ROOT / f"{VERSION}.skops"


def decode(data, digest):
    identity = artifacts.Release(sha256=digest, version=VERSION, source="real",
                                 mapping_approved=False, sufficient_real_data=False,
                                 evaluation_approved=False, release_approved=False)
    return artifacts._decode(data, identity)


def main():
    check(ROOT.resolve() == ROOT and ROOT.stat().st_mode & 0o077 == 0, "Unsafe directory")
    model = fit_training()
    data = artifacts.export_bundle(model, version=VERSION, source="real")
    digest = sha256(data).hexdigest()
    expected = [model.probabilities(example(key)) for key in EXAMPLES]

    def verify(blob):
        loaded = decode(blob, digest)
        check(loaded.estimator.get_params() == model.estimator.get_params(), "Config mismatch")
        check([loaded.probabilities(example(key)) for key in EXAMPLES] == expected, "Drift")

    verify(data)
    with open(PATH, "xb", opener=lambda path, flags: os.open(path, flags, 0o600)) as stream:
        stream.write(data)
    verify(PATH.read_bytes())
    print(digest, len(data), model.estimator.get_params())


if __name__ == "__main__":
    main()
