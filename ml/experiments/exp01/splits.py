"""EXP01 split freeze and integrity checks. No estimators or model scores."""
import csv
import hashlib
import json
import os
from collections import Counter
from pathlib import Path

from ml.evaluation import plan, readiness
from ml.preprocessing import preprocess
from .verify import verify

ROOT = Path(__file__).resolve().parents[4] / "PrivateData" / "EXP01"
DEST = ROOT / "split-seed17-v1.json"
HASHES = {
    "greenquest_exp01_survey_snapshot_2026-12-24.csv": "d013429ea4abc67d043445917a7e670a231c787fd01a458c1249c0c5d1a30b6d",
    "prepared-v1/canonical.jsonl": "b9c64aec0e273c854f02c0344d69fabb3954503374cfeb1ccc796f2f736fc7c6",
    "prepared-v1/features.csv": "0a99957b232b8cd4ef902772981a72245dc94ea73912027a126971fe1922be39",
    "prepared-v1/non_targets.jsonl": "5747166e9bd29d92f4b2c6fb7f50d51c0c4c91b06bdb8c75751bd19d2159da38",
    "prepared-v1/eda.txt": "b52a16501c3092b9feaef6d90704355ef50a07f6abe1d8890e8498cf8160fb0c",
}


def check(condition, message):
    if not condition:
        raise ValueError(message)


def integrity():
    for name, digest in HASHES.items():
        path = ROOT / name
        check(path.resolve() == path and hashlib.sha256(path.read_bytes()).hexdigest() == digest,
              "Input path or checksum changed")


def groups(batch):
    return {r.participant_id for r in batch.rows}


def partition(parent, left, right, sizes):
    a, b = groups(left), groups(right)
    check((len(a), len(b)) == sizes, "Wrong group sizes")
    check(a.isdisjoint(b), "Respondent overlap")
    expected = Counter((r.participant_id, r.features.challenge_id) for r in parent.rows)
    actual = Counter((r.participant_id, r.features.challenge_id) for r in left.rows + right.rows)
    check(expected == actual, "Missing or duplicated challenge rows")


def build():
    integrity()
    verify("prepared-v1")
    with (ROOT / "prepared-v1/canonical.jsonl").open() as stream:
        batch = preprocess(json.loads(line) for line in stream)
    with (ROOT / "prepared-v1/features.csv").open() as stream:
        keys = Counter((r["participant_id"], r["challenge_id"], r["target"])
                       for r in csv.DictReader(stream))
    eligible = {group for group, _, _ in keys}
    check(len(groups(batch) - eligible) == 1, "Unexpected unlabeled cohort")
    split = plan(batch, seed=17, test_proportion=0.2, folds=3)
    train, test = split.train, split.test
    check(groups(train) | groups(test) == eligible, "Wrong supervised cohort")
    # Keep all six canonical slots together, even if some have non-target ratings.
    parent = type(batch)(tuple(r for r in batch.rows if r.participant_id in eligible), ())
    partition(parent, train, test, (82, 21))
    observed = Counter((g, x.challenge_id, y) for part in (train, test)
                       for x, y, g in part.supervised())
    check(observed == keys, "Supervised CSV mismatch")
    validation = []
    parts = {"outer_train": train, "outer_test": test}
    for i, (fold, size) in enumerate(zip(split.folds, (28, 27, 27), strict=True), 1):
        partition(train, fold.train, fold.validation, (82-size, size))
        validation.append(sorted(groups(fold.validation)))
        parts[f"train_{i}"] = fold.train
        parts[f"validation_{i}"] = fold.validation
    check(Counter(g for ids in validation for g in ids) == Counter(groups(train)),
          "Validation multiplicity")
    for name, part in parts.items():
        info = readiness(part)
        check(not info["missing_classes"] and not info["insufficient_class_groups"],
              "Class coverage or independent support failed")
        print(name, info["supervised_groups"], info["supervised"],
              *info["class_counts"].values(), *info["class_groups"].values())
    integrity()
    manifest = dict(version=1, seed=17, inputs=HASHES, test_fraction=0.2,
                    train=sorted(groups(train)), test=sorted(groups(test)),
                    validation=validation)
    return (json.dumps(manifest, sort_keys=True, indent=2) + "\n").encode()


def freeze(data):
    check(hashlib.sha256(data).hexdigest() == "75af01461acf3be770bfc6d70a8d231be673cfa8ddecdc289806524318e9400c",
          "Unexpected split digest, refusing overwrite")
    check(not DEST.is_symlink(), "Invalid destination")
    try:
        fd = os.open(DEST, os.O_CREAT | os.O_WRONLY | os.O_EXCL, 0o600)
    except FileExistsError:
        check(DEST.read_bytes() == data, "Frozen split differs, refusing overwrite")
    else:
        with os.fdopen(fd, "wb") as stream:
            stream.write(data)
    check(DEST.stat().st_mode & 0o077 == 0 and DEST.read_bytes() == data,
          "Check manifest permissions and contents")
    print("Manifest SHA-256", hashlib.sha256(data).hexdigest())


if __name__ == "__main__":
    freeze(build())
