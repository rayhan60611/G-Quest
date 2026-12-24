"""Synthetic canonical examples only."""
import io
import unittest
from pathlib import Path

from preprocessing import preprocess


def fixture(person="a", challenge="energy-saver", rating="Medium"):
    return {
        "research_consent": True,
        "row": {
            "participant_id": person * 32,
            "features": {
                "version": "gquest.difficulty.v1-draft",
                "challenge_id": challenge,
                "available_minutes_day": {"state": "answered", "value": 0},
                "corresponding_habit": {"state": "answered", "value": False},
            },
            "perceived_difficulty": {"state": "answered", "value": rating},
        },
    }


class PreprocessingTests(unittest.TestCase):
    def test_strict_consent(self):
        records = [fixture() | {"research_consent": x} for x in (False, None, 1, "true", {})]
        batch = preprocess(records + [{"row": {}}, fixture()])
        self.assertEqual(batch.summary()["reasons"], {"consent_required": 6})
        self.assertEqual(batch.summary()["accepted"], 1)

    def test_grouping_and_projection(self):
        batch = preprocess(iter([fixture(), fixture("b"), fixture("a", "device-longevity")]))
        self.assertEqual(batch.summary()["participants"], 2)
        samples = list(batch.supervised())
        self.assertEqual([group for _, _, group in samples], ["a"*32, "b"*32, "a"*32])
        for features, label, _ in samples:
            self.assertEqual(label, "Medium")
            self.assertEqual(set(features.model_dump()), {
                "version", "challenge_id", "available_minutes_day", "corresponding_habit"
            })
            self.assertEqual(features.available_minutes_day.value, 0)
            self.assertIs(features.corresponding_habit.value, False)

    def test_duplicates(self):
        batch = preprocess([fixture(), fixture("b"), fixture("c"), fixture(),
                            fixture("c", rating="Easy")])
        self.assertEqual(batch.summary()["reasons"], {"duplicate": 2, "conflicting_duplicate": 2})
        self.assertEqual([r.position for r in batch.rejections], [1, 3, 4, 5])
        self.assertEqual(batch.rows[0].participant_id, "b"*32)

    def test_missing(self):
        for state in ("unknown", "untouched", "skipped", "withheld"):
            item = fixture()
            fields = item["row"]["features"]
            fields["corresponding_habit"] = dict(state=state, value=None)
            if state != "withheld":
                fields["available_minutes_day"] = dict(state=state, value=None)
            batch = preprocess([item])
            features, _, _ = next(batch.supervised())
            self.assertEqual(features.model_dump(), fields)
            self.assertEqual(batch.summary()["habit_states"], {state: 1})

    def test_ratings(self):
        statuses = ["Unable to judge", "Not applicable", "Not possible for me"]
        items = [fixture(person, rating=s) for person, s in zip("abc", statuses)]
        missing = fixture("d")
        missing["row"]["perceived_difficulty"] = dict(state="unknown", value=None)
        result = preprocess(items + [missing]).summary()
        self.assertEqual(result["ratings"], dict.fromkeys(statuses + ["unknown"], 1))
        self.assertEqual(result["supervised"], 0)

    def test_safe_errors(self):
        sentinel = "synthetic-private-marker"
        records = [None, fixture() | {sentinel: True}, fixture(challenge=sentinel),
                   fixture(rating="completion"), fixture(), fixture(), fixture()]
        records[4]["row"]["participant_id"] = sentinel
        records[5]["row"]["features"]["email"] = sentinel
        records[6]["row"]["features"]["available_minutes_day"]["value"] = "0"
        batch = preprocess(records)
        self.assertEqual(batch.summary()["reasons"], {
            "invalid_structure": 2, "invalid_features": 3, "invalid_rating": 1, "invalid_group": 1
        })
        self.assertNotIn(sentinel, repr((batch.rejections, batch.summary())))
        self.assertEqual(batch.summary()["received"], 7)
        self.assertEqual(batch.rows, ())

    def test_block_raw(self):
        for raw in ("a,b", b"a,b", Path("synthetic.csv"), io.StringIO("a,b"), fixture()):
            with self.assertRaises(TypeError):
                preprocess(raw)
        self.assertEqual(preprocess([]).summary()["received"], 0)
