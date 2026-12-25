"""Shared invented V2 fixtures, in-process ASGI transport and no fitted model."""
import json
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from fastapi.testclient import TestClient

import api
from contract_v1 import HABITS
from features import COLUMNS, LABELS, LAYOUT, extract

FIXTURE = json.loads((Path(__file__).resolve().parents[1] /
                      "lib/__test-support__/inference.json").read_text())
REVIEW = FIXTURE["approval"]
IDS = [pair[0] for pair in FIXTURE["pairs"]]
MINUTES = ["answered", *FIXTURE["missing"]]
HABITS_ORDER = ["false", "true", *FIXTURE["missing"], "withheld"]


def answer(value):
    return {"state": "answered", "value": value}


def missing(state):
    return {"state": state, "value": None}


def candidate(key, time, habit):
    return dict(version=REVIEW["schema"], challenge_id=key, available_minutes_day=time,
                corresponding_habit=habit)


class MobileContractTests(unittest.TestCase):
    def setUp(self):
        self.model = Mock()
        self.model.probabilities.return_value = {"Hard": .2, "Easy": .5, "Medium": .3}
        self.enterContext(patch.object(api, "load_release", return_value=(REVIEW["model"], self.model)))
        self.enterContext(patch.object(api.suitability_release, "load", return_value=None))
        self.client = self.enterContext(TestClient(api.app))

    def test_mobile_layout_and_class_order(self):
        self.assertEqual(api.SCHEMA, REVIEW["schema"])
        self.assertEqual(LAYOUT, REVIEW["features"])
        self.assertEqual(HABITS, dict(FIXTURE["pairs"]))
        self.assertEqual(tuple(FIXTURE["labels"]), LABELS)
        self.assertEqual(LABELS, ("Easy", "Medium", "Hard"))
        self.assertEqual(len(COLUMNS), 17)
        self.assertEqual(COLUMNS, (
            *(f"challenge_id={key}" for key in IDS), "available_minutes_day/1440",
            *(f"minutes_state={state}" for state in MINUTES),
            *(f"corresponding_habit={state}" for state in HABITS_ORDER),
        ))
        times = [answer(n) for n in [0, *FIXTURE["times"]]] + [missing(s) for s in FIXTURE["missing"]]
        habits = [answer(False), answer(True)] + [missing(s) for s in HABITS_ORDER[2:]]
        for time in times:
            for index, habit in enumerate(habits):
                batch = [candidate(key, time, habit) for key in IDS]
                self.model.reset_mock()
                result = self.client.post("/api/recommendations", json={"candidates": batch})
                self.assertEqual(result.status_code, 200)
                calls = self.model.probabilities.call_args_list
                for item, call, row in zip(batch, calls, result.json(), strict=True):
                    request = call.args[0]
                    self.assertEqual(request.model_dump(), item)
                    self.assertEqual(row["challenge_id"], item["challenge_id"])
                    self.assertEqual(tuple(row["probabilities"]), LABELS)
                    self.assertEqual(tuple(row["probabilities"].values()), (.5, .3, .2))
                    self.assertEqual(extract(request), (
                        *(float(key == item["challenge_id"]) for key in IDS),
                        -1 if time["value"] is None else time["value"] / 1440,
                        *(float(s == time["state"]) for s in MINUTES),
                        *(float(i == index) for i in range(6)),
                    ))

    def test_invalid_batch_never_reaches_predictor(self):
        good = candidate(IDS[0], answer(15), answer(False))
        changes = [dict(available_minutes_day=answer(n)) for n in FIXTURE["invalidTimes"]]
        changes += [dict(version="other"), dict(challenge_id="unknown"), dict(identity="invented"),
                    dict(corresponding_habit=answer("none")), dict(corresponding_habit=answer(1)),
                    dict(corresponding_habit={"state": "withheld", "value": False}),
                    dict(available_minutes_day=missing("withheld"))]
        for patch_fields in changes:
            batch = [candidate(IDS[1], answer(15), answer(True)), {**good, **patch_fields}]
            result = self.client.post("/api/recommendations", json={"candidates": batch})
            self.assertEqual(result.status_code, 422)
        self.model.probabilities.assert_not_called()
