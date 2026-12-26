"""Local private integration checks. Run explicitly with python -m."""
import secrets
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from ml import artifacts, suitability_release
from ml.api import Prediction
from .academic_api import DIGEST, create_demo
from .demo import EXAMPLES, example
from .research_bundle import PATH, VERSION, decode


class AcademicTest(unittest.TestCase):
    def test_integrity(self):
        self.assertIsNone(artifacts.APPROVED)
        self.assertIsNone(suitability_release.APPROVED)
        with self.assertRaisesRegex(ValueError, "No approved release"):
            artifacts.load_release(str(PATH))
        with self.assertRaises(ValueError):
            create_demo("")
        data = PATH.read_bytes()
        with patch.object(artifacts.sio, "loads") as loads:
            with self.assertRaisesRegex(ValueError, "Untrusted artifact"):
                decode(data[:-1] + bytes([data[-1] ^ 1]), DIGEST)
            loads.assert_not_called()

    def test_api(self):
        token = secrets.token_urlsafe(32)
        url = "/api/recommendations"
        model = decode(PATH.read_bytes(), DIGEST)
        with TestClient(create_demo(token)) as client:
            self.assertEqual(client.get("/health").status_code, 401)
            self.assertEqual(client.post(url, content=b"{").status_code, 401)
            body = example(next(iter(EXAMPLES))).model_dump()
            client.headers["Authorization"] = "Bearer " + secrets.token_urlsafe(32)
            self.assertEqual(client.post(url, json=body).status_code, 401)
            client.headers["Authorization"] = "Bearer " + token
            self.assertEqual(client.get("/health").json(), dict(
                status="ready", schema_version=artifacts.SCHEMA, model_version=VERSION))
            self.assertEqual(client.get("/docs").status_code, 404)
            self.assertEqual(client.post("/api/suitability").status_code, 404)
            for key in EXAMPLES:
                item = example(key)
                probs = model.probabilities(item)
                self.assertAlmostEqual(sum(probs.values()), 1, places=12)
                expected = Prediction(challenge_id=key, schema_version=artifacts.SCHEMA,
                                      model_version=VERSION, probabilities=probs)
                for _ in range(2):
                    response = client.post(url, json=item.model_dump())
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.json(), expected.model_dump())
                print(key, *probs.values())
            for invalid in ({}, dict(body, extra=True), dict(candidates=[body]),
                            dict(body, version="unsupported"),
                            dict(body, available_minutes_day=dict(state="answered", value=31)),
                            dict(body, corresponding_habit=dict(state="answered", value=True))):
                self.assertEqual(client.post(url, json=invalid).status_code, 422)


if __name__ == "__main__":
    unittest.main()
