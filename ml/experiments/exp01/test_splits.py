"""Private acceptance checks on the frozen real cohort. No generated respondents."""
import csv
import hashlib
import json
import unittest
from collections import Counter

from .splits import DEST, ROOT, build, freeze

EXPECTED = "75af01461acf3be770bfc6d70a8d231be673cfa8ddecdc289806524318e9400c"


class SplitChecks(unittest.TestCase):
    def test_digest_and_refusal(self):
        data = build()
        self.assertTrue(hashlib.sha256(data).hexdigest() == EXPECTED)
        self.assertTrue(DEST.read_bytes() == data)
        with self.assertRaisesRegex(ValueError, "refusing overwrite"):
            freeze(data + b"\n")
        self.assertTrue(DEST.read_bytes() == data)

    def test_assignment(self):
        split = json.loads(DEST.read_bytes())
        train, test = map(set, (split["train"], split["test"]))
        with (ROOT / "prepared-v1/features.csv").open() as stream:
            ids = [row["participant_id"] for row in csv.DictReader(stream)]
        self.assertTrue(train.isdisjoint(test) and train | test == set(ids))
        self.assertEqual([sum(g in part for g in ids) for part in (train, test)], [467, 116])
        seen = Counter()
        for fold, size in zip(split["validation"], (28, 27, 27), strict=True):
            self.assertTrue(set(fold) <= train and len(set(fold)) == size)
            seen.update(fold)
        self.assertTrue(seen == Counter(train))
