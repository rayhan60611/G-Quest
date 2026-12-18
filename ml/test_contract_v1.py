"""All examples are synthetic."""
import unittest
from typing import get_args

from pydantic import ValidationError

from contract_v1 import (
    Activities, Challenge, InferenceRequest, Minutes, Missing, TrainingRow, from_v2,
)


def answered(value):
    return {"state": "answered", "value": value}


def synthetic():
    return dict(version="gquest.difficulty.v1-draft", challenge_id="energy-saver",
                available_minutes_day=answered(0), corresponding_habit=answered(False))


def row(label):
    return dict(participant_id="a" * 32, features=synthetic(), perceived_difficulty=label)


class ContractTests(unittest.TestCase):
    def test_six_candidates(self):
        for challenge, habit in [
            ("energy-saver", "energy_saving"), ("device-longevity", "device_maintenance"),
            ("car-free-commute", "walking_cycling"), ("plant-based-meal", "plant_based_meals"),
            ("public-transport-day", "public_transport"), ("zero-food-waste", "food_waste_prevention"),
        ]:
            for candidate in get_args(Challenge):
                request = from_v2(candidate, Minutes(**answered(1440)), Activities(**answered([habit])))
                self.assertIs(request.corresponding_habit.value, candidate == challenge)
        self.assertEqual(len(get_args(Challenge)), 6)

    def test_states(self):
        for state in ("unknown", "untouched", "skipped"):
            missing = Missing(state=state, value=None)
            req = from_v2("energy-saver", missing, missing)
            self.assertEqual(req.corresponding_habit, missing)
            self.assertEqual(req.available_minutes_day, missing)
            self.assertIsNone(TrainingRow(**row(missing)).supervised_pair())

    def test_disclosure(self):
        for choice, expected in [("none", False), ("prefer_not_to_answer", None)]:
            req = from_v2("energy-saver", Minutes(**answered(0)), Activities(**answered([choice])))
            self.assertIs(req.corresponding_habit.value, expected)
            with self.assertRaises(ValidationError):
                Activities(**answered([choice, "energy_saving"]))
        for choices in ([], ["energy_saving"] * 2, ["other"]):
            with self.assertRaises(ValidationError):
                Activities(**answered(choices))

    def test_roundtrip(self):
        for label in ("Easy", "Medium", "Hard"):
            request, target = TrainingRow(**row(answered(label))).supervised_pair()
            self.assertEqual(target, label)
            self.assertEqual(InferenceRequest.model_validate_json(request.model_dump_json()).model_dump(), synthetic())
        self.assertEqual(TrainingRow.model_json_schema()["properties"]["features"]["$ref"],
                         "#/$defs/InferenceRequest")

    def test_non_targets(self):
        for status in ("Unable to judge", "Not applicable", "Not possible for me"):
            item = TrainingRow(**row(answered(status)))
            self.assertEqual(item.perceived_difficulty.value, status)
            self.assertIsNone(item.supervised_pair())
        for invalid in ("completed", "accepted", "undecided", "easy", 1):
            with self.assertRaises(ValidationError):
                TrainingRow(**row(answered(invalid)))

    def test_leakage(self):
        for field in ("name", "email", "participant_id", "consent", "Q7", "T5", "Q15",
                      "Q16", "preferred_challenges", "perceived_difficulty", "completion"):
            data = synthetic() | {field: "synthetic"}
            with self.assertRaises(ValidationError):
                InferenceRequest(**data)
            with self.assertRaises(ValidationError):
                TrainingRow(**(row(answered("Easy")) | {"features": data}))
        with self.assertRaises(ValidationError):
            TrainingRow(**(row(answered("Hard")) | {"participant_id": "raw"}))

    def test_invalid_inputs(self):
        for patch in [
            {"challenge_id": "other"}, {"version": "v2"}, {"corresponding_habit": answered(0)},
            {"corresponding_habit": {"state": "unknown", "value": False}},
            *[{"available_minutes_day": answered(v)} for v in (-1, 1441, 2.5, True, "0", None)],
        ]:
            with self.assertRaises(ValidationError):
                InferenceRequest(**(synthetic() | patch))
