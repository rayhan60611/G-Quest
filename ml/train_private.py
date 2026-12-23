"""Offline only. No raw CSV, user-supplied approvals or synthetic artifacts."""
import argparse
import hashlib
import json
import os
import platform
import re
from pathlib import Path

import sklearn
import skops.io as sio

if __package__:
    from . import suitability as target, suitability_release as release, synthetic_fixtures
else:
    import suitability as target
    import suitability_release as release
    import synthetic_fixtures

# Review mapping, consent, label provenance and eligibility before pinning any
# canonical dataset digest here. Export requires separate permission for that run.
REVIEWED_INPUTS: frozenset[str] = frozenset()
EXPORT_RUNS: frozenset[tuple[str, int, str]] = frozenset()


def run(output, *, canonical=None, seed=17, export_version=None):
    output = Path(output).resolve()
    root = Path(__file__).resolve().parents[1]
    if output.is_relative_to(root) or any((p / ".git").is_file() or (p / ".git/HEAD").is_file() for p in output.parents):
        raise ValueError("Use a new private directory outside Git")
    if canonical is None:
        if export_version is not None:
            raise ValueError("Synthetic export prohibited")
        records = synthetic_fixtures.synthetic_suitability()
        digest = hashlib.sha256(json.dumps(records, sort_keys=True).encode()).hexdigest()
    else:
        path = Path(canonical).resolve()
        if path.suffix != ".json" or not REVIEWED_INPUTS:
            raise ValueError("No approved canonical import")
        data = path.read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        if digest not in REVIEWED_INPUTS:
            raise ValueError("Unreviewed canonical input")
        records = json.loads(data)
        if not isinstance(records, list):
            raise ValueError("Expected canonical array")
        if export_version is not None and (
                not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}", export_version)
                or (digest, seed, export_version) not in EXPORT_RUNS):
            raise ValueError("No export authorization")
    report, splits, estimator = target.compare(records, seed=seed)
    report.update(input_sha256=digest, source="synthetic" if canonical is None else "private",
                  python=platform.python_version(), sklearn=sklearn.__version__)
    files = {}
    if export_version:
        release.validate(estimator)
        data = sio.dumps(dict(**release.metadata(export_version), estimator=estimator))
        report.update(artifact_sha256=hashlib.sha256(data).hexdigest(), version=export_version)
        files["candidate.skops"] = data
    for name, value in [("report.json", report), ("splits.json", splits)]:
        files[name] = json.dumps(value, indent=2, sort_keys=True, allow_nan=False).encode()
    output.mkdir(mode=0o700)
    for name, data in files.items():
        with os.fdopen(os.open(output/name, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb") as stream:
            stream.write(data)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--synthetic", action="store_true")
    source.add_argument("--canonical", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seed", type=int, default=17)
    parser.add_argument("--export-version")
    args = parser.parse_args()
    try:
        run(args.output, canonical=args.canonical, seed=args.seed, export_version=args.export_version)
    except Exception:
        parser.exit(1, "Run rejected. Check approval, canonical schema, groups and private output path.\n")
