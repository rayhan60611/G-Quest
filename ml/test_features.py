"""Synthetic canonical fixtures only."""
import unittest

from pydantic import ValidationError

from contract_v1 import InferenceRequest
from features import COLUMNS, LABELS, extract, prepare, training_vectors
from preprocessing import preprocess
from test_preprocessing import fixture


def vector(item):
    return extract(InferenceRequest.model_validate(item["row"]["features"]))


class FeatureTests(unittest.TestCase):
    def test_serving_parity_and_layout(self):
        challenges = ("car-free-commute", "public-transport-day", "plant-based-meal",
                      "zero-food-waste", "energy-saver", "device-longevity")
        records = [fixture(challenge=c) for c in challenges]
        self.assertEqual(len(set(COLUMNS)), 17)
        for i, example in enumerate(prepare(preprocess(records))):
            self.assertEqual(example.vector, vector(records[i]))
            self.assertEqual(example.vector[:6], tuple(float(i == j) for j in range(6)))
            self.assertEqual(len(example.vector), len(COLUMNS))
        self.assertEqual(len(list(prepare(preprocess(records)))), 6)

    def test_minutes_and_boolean(self):
        for minutes in (0, 1, 720, 1440):
            for habit in (True, False):
                item = fixture()
                fields = item["row"]["features"]
                fields["available_minutes_day"]["value"] = minutes
                fields["corresponding_habit"]["value"] = habit
                values = dict(zip(COLUMNS, vector(item), strict=True))
                self.assertEqual(values["available_minutes_day/1440"], minutes / 1440)
                self.assertEqual(values["minutes_state=answered"], 1)
                self.assertEqual(values["corresponding_habit=true"], float(habit))
                self.assertEqual(values["corresponding_habit=false"], float(not habit))

    def test_missing_states(self):
        for state in ("unknown", "skipped", "untouched", "withheld"):
            item = fixture()
            fields = item["row"]["features"]
            fields["corresponding_habit"] = dict(state=state, value=None)
            if state != "withheld":
                fields["available_minutes_day"] = dict(state=state, value=None)
            values = dict(zip(COLUMNS, vector(item), strict=True))
            self.assertEqual(values["corresponding_habit=" + state], 1)
            self.assertEqual(values["corresponding_habit=false"], 0)
            if state != "withheld":
                self.assertEqual(values["available_minutes_day/1440"], -1)
                self.assertEqual(values["minutes_state=" + state], 1)
            self.assertNotEqual(vector(item), vector(fixture()))

    def test_targets_and_metadata(self):
        self.assertEqual(LABELS, ("Easy", "Medium", "Hard"))
        items = [fixture(p, rating=y) for p, y in zip("abcdef", LABELS + (
            "Unable to judge", "Not applicable", "Not possible for me"))]
        missing = fixture("0")
        missing["row"]["perceived_difficulty"] = dict(state="skipped", value=None)
        batch = preprocess(items + [missing])
        self.assertEqual(len(batch.rows), 7)
        examples = list(prepare(batch))
        self.assertEqual(tuple(x.label for x in examples), LABELS)
        self.assertEqual(len({x.vector for x in examples}), 1)
        self.assertEqual(len({x.group for x in examples}), 3)

    def test_reject_leakage(self):
        with self.assertRaises(TypeError):
            extract(fixture()["row"])
        for field in ("email", "participant_id", "research_consent", "preferred_challenges",
                      "completed", "perceived_difficulty", "T5"):
            item = fixture()
            item["row"]["features"][field] = "synthetic"
            with self.assertRaises(ValidationError):
                vector(item)
            self.assertEqual(list(prepare(preprocess([item]))), [])

    def test_training_partition(self):
        a, b = "a"*32, "b"*32
        items = [fixture(), fixture("b", "zero-food-waste"), fixture("a", "device-longevity")]
        batch = preprocess(items)
        expected = (vector(items[0]), vector(items[2]))
        self.assertEqual(training_vectors(batch, train={a}, held_out={b}), expected)
        for train, held in [({a, b}, set()), (set(), {b}), ({a}, {a, b}),
                            ({a}, {"c"*32}), ({a}, {b, "c"*32})]:
            with self.assertRaises(ValueError):
                training_vectors(batch, train=train, held_out=held)
