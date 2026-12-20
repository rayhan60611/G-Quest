"""Synthetic in-memory artifacts and test-only endpoint predictors."""
import hashlib
import unittest
from unittest.mock import Mock, patch

import skops.io as sio
from fastapi.testclient import TestClient

import api
import artifacts as a
import logistic
import random_forest
from evaluation import plan
from features import LABELS
from preprocessing import preprocess
from synthetic_fixtures import synthetic_records


def learnable():
    # Deliberately artificial signal: challenge alone determines the target.
    records = synthetic_records(15)
    for i, record in enumerate(records):
        record["row"]["perceived_difficulty"]["value"] = LABELS[i % 3]
    return plan(preprocess(records), seed=7, test_proportion=.2, folds=3)


def review(data):
    return a.Release(sha256=hashlib.sha256(data).hexdigest(), version="fixture-v1",
                     source="synthetic", mapping_approved=False, sufficient_real_data=False,
                     evaluation_approved=False, release_approved=False)


class BundleTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.split = learnable()
        cls.model = logistic.fit(cls.split, fold=None)
        cls.data = a.export_bundle(cls.model, version="fixture-v1", source="synthetic")

    def test_learnable_roundtrip(self):
        for model in (self.model, random_forest.fit(self.split, fold=None)):
            data = a.export_bundle(model, version="fixture-v1", source="synthetic")
            restored = a._decode(data, review(data))
            for request, label, _ in self.split.test.supervised():
                scores = restored.probabilities(request)
                self.assertEqual(scores, model.probabilities(request))
                self.assertEqual(max(scores, key=scores.get), label)

    def test_approval_gates_before_read(self):
        flags = dict(mapping_approved=True, sufficient_real_data=True,
                     evaluation_approved=True, release_approved=True)
        candidate = review(self.data).model_copy(update=flags)
        with patch.object(a.Path, "open") as read:
            for gate in [None, candidate] + [
                candidate.model_copy(update={"source": "real", key: False}) for key in flags
            ]:
                with patch.object(a, "APPROVED", gate), self.assertRaises(ValueError):
                    a.load_release("never-open")
            read.assert_not_called()
        claimed = candidate.model_copy(update={"source": "real"})
        with patch.object(a, "APPROVED", claimed), patch.object(a.Path, "open") as read:
            read.return_value.__enter__.return_value.read.return_value = self.data
            with self.assertRaisesRegex(ValueError, "compatibility"):
                a.load_release("synthetic")

    def test_integrity_before_parser(self):
        with patch.object(a.sio, "get_untrusted_types") as parser, self.assertRaises(ValueError):
            a._decode(self.data + b"changed", review(self.data))
        parser.assert_not_called()
        with patch.object(a.sio, "get_untrusted_types", return_value=["unknown"]), self.assertRaises(ValueError):
            a._decode(self.data, review(self.data))

    def test_version_layout_and_fold(self):
        for key in ("schema", "format", "version", "sklearn"):
            bundle = sio.loads(self.data)
            bundle[key] = "wrong"
            data = sio.dumps(bundle)
            with self.assertRaises(ValueError):
                a._decode(data, review(data))
        bundle = sio.loads(self.data)
        bundle["metadata"]["columns"] = ()
        data = sio.dumps(bundle)
        with self.assertRaises(ValueError):
            a._decode(data, review(data))
        with self.assertRaises(ValueError):
            a.export_bundle(logistic.fit(self.split, fold=0), version="fold", source="synthetic")


class EndpointTests(unittest.TestCase):
    def setUp(self):
        self.body = synthetic_records(1)[0]["row"]["features"]

    def test_startup_once_and_order(self):
        predictor = Mock()
        predictor.probabilities.return_value = {"Hard": .2, "Medium": .3, "Easy": .5}
        with patch.object(api, "load_release", return_value=("test", predictor)) as load:
            with TestClient(api.app) as client:
                self.assertEqual(client.get("/health").json()["status"], "ready")
                for _ in range(2):
                    response = client.post("/api/recommendations", json=self.body)
                    self.assertEqual(response.status_code, 200)
                    body = response.json()
                    self.assertEqual(tuple(body["probabilities"]), LABELS)
                    self.assertEqual(body["model_version"], "test")
                    self.assertEqual(body["schema_version"], self.body["version"])
                    self.assertEqual(body["challenge_id"], self.body["challenge_id"])
                load.assert_called_once()
                self.assertEqual(predictor.probabilities.call_count, 2)
                self.assertIsInstance(predictor.probabilities.call_args.args[0], a.InferenceRequest)
        self.assertIsNone(api.app.state.release)

    def test_unavailable(self):
        for failure in (FileNotFoundError(), ValueError("private-path")):
            with patch.object(api, "load_release", side_effect=failure), TestClient(api.app) as client:
                self.assertEqual(client.get("/health").json()["status"], "unavailable")
                result = client.post("/api/recommendations", json=self.body)
                self.assertEqual(result.status_code, 503)
                self.assertNotIn("private-path", result.text)

    def test_safe_errors(self):
        predictor = Mock()
        predictor.probabilities.side_effect = ValueError("private-marker")
        with patch.object(api, "load_release", return_value=("test", predictor)), TestClient(api.app) as client:
            for patch_data in ({"email": "private-marker"}, {"version": "old"},
                               {"challenge_id": "other"}, {"corresponding_habit": False}):
                response = client.post("/api/recommendations", json=self.body | patch_data)
                self.assertEqual(response.status_code, 422)
                self.assertNotIn("private-marker", response.text)
            predictor.probabilities.assert_not_called()
            result = client.post("/api/recommendations", json=self.body)
            self.assertEqual(result.status_code, 503)
            self.assertNotIn("private-marker", result.text)

    def test_batch_inference(self):
        items = [r["row"]["features"] for r in synthetic_records(1)]
        predictor = Mock()
        predictor.probabilities.return_value = {"Easy": .5, "Medium": .3, "Hard": .2}
        with patch.object(api, "load_release", return_value=("test", predictor)), TestClient(api.app) as client:
            for candidates in ([], items * 2, items[:1] * 2, [self.body | {"name": "invalid"}]):
                response = client.post("/api/recommendations", json={"candidates": candidates})
                self.assertEqual(response.status_code, 422)
            predictor.probabilities.assert_not_called()
            for candidates in (items[:1], items):
                response = client.post("/api/recommendations", json={"candidates": candidates})
                self.assertEqual(response.status_code, 200)
                self.assertEqual([p["challenge_id"] for p in response.json()],
                                 [c["challenge_id"] for c in candidates])
                for p in response.json():
                    self.assertEqual(p["model_version"], "test")
                    self.assertEqual(p["schema_version"], api.SCHEMA)
                    self.assertEqual(tuple(p["probabilities"]), LABELS)

    def test_batch_is_all_or_nothing(self):
        items = [r["row"]["features"] for r in synthetic_records(1)]
        predictor = Mock()
        predictor.probabilities.side_effect = [{"Easy": .5, "Medium": .3, "Hard": .2}, ValueError()]
        for release in (None, ("test", predictor)):
            with patch.object(api, "load_release", return_value=release), TestClient(api.app) as client:
                response = client.post("/api/recommendations", json={"candidates": items})
                self.assertEqual(response.status_code, 503)
                self.assertNotIn("probabilities", response.text)
