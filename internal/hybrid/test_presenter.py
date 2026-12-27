"""Private in-process checks and disconnected transport simulations."""
import json
import secrets
import signal
import subprocess
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from ml import artifacts, suitability_release
from ml.contract_v1 import InferenceRequest
from ml.experiments.exp01.academic_api import DIGEST, create_demo
from ml.experiments.exp01.research_bundle import PATH, VERSION, decode
from . import presenter as cli


class HybridAPI(unittest.TestCase):
    def setUp(self):
        token = secrets.token_urlsafe(32)
        self.auth = {"Authorization": "Bearer " + token}
        self.client = TestClient(create_demo(token), follow_redirects=False)
        self.addCleanup(self.client.close)

    def test_strict_contract(self):
        post = self.client.post
        self.assertEqual(post(cli.PATH, content=b"{").status_code, 401)
        wrong = {"Authorization": "Bearer " + secrets.token_urlsafe(32)}
        self.assertEqual(post(cli.PATH, headers=wrong, json=cli.SCENARIO).status_code, 401)
        self.assertEqual(post(cli.PATH, headers=list(self.auth.items())*2, json=cli.SCENARIO).status_code, 401)
        self.client.headers.update(self.auth)
        for obj in [{}, [], {"scenario_id": "other"}, {"scenario_id": 1},
                    *[{**cli.SCENARIO, k: v} for k, v in [
                        ("profile", {}), ("challenge_id", "energy-saver"), ("available_minutes_day", 25),
                        ("corresponding_habit", False), ("candidates", []), ("extra", True)]]]:
            self.assertEqual(post(cli.PATH, json=obj).status_code, 422)
        for payload in (b"{", b'{"scenario_id":"other","scenario_id":"hybrid-academic-v1"}'):
            self.assertEqual(post(cli.PATH, content=payload,
                                  headers={"Content-Type": "application/json"}).status_code, 422)
        self.assertEqual(post(cli.PATH+"?minutes=5", json=cli.SCENARIO).status_code, 422)
        self.assertEqual(post("/api/recommendations", json=cli.SCENARIO).status_code, 422)

    def test_model_failure_returns_no_partial_result(self):
        with patch("ml.logistic.Fitted.probabilities", side_effect=RuntimeError("private")):
            response = self.client.post(cli.PATH, headers=self.auth, json=cli.SCENARIO)
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"detail": "Prediction unavailable"})

    def test_parity_and_ranking(self):
        self.assertIsNone(artifacts.APPROVED)
        self.assertIsNone(suitability_release.APPROVED)
        model = decode(PATH.read_bytes(), DIGEST)
        response = self.client.post(cli.PATH, headers=self.auth, json=cli.SCENARIO)
        self.assertEqual(response.status_code, 200)
        expected = []
        for key in ["plant-based-meal", "energy-saver", "zero-food-waste"]:
            request = InferenceRequest(version="gquest.difficulty.v1-draft", challenge_id=key,
                available_minutes_day={"state": "answered", "value": 25},
                corresponding_habit={"state": "answered", "value": key == "plant-based-meal"})
            expected.append(dict(challenge_id=key, schema_version=request.version,
                                 model_version=VERSION, probabilities=model.probabilities(request)))
        self.assertEqual(response.json(), expected)
        run = subprocess.run(["node", "--import", "tsx", "internal/hybrid/rank.mjs"],
                             input=response.content, capture_output=True, check=True, timeout=15)
        self.assertIn(b"Rules only", run.stdout)
        self.assertIn(b"Hybrid", run.stdout)
        for row in expected:
            for prob in row["probabilities"].values():
                self.assertIn(f"{prob:.8f}".encode(), run.stdout)
        print(run.stdout.decode())


class Transport(unittest.TestCase):
    @patch.object(cli.http.client, "HTTPSConnection")
    def test_no_retry_or_redirect(self, connect):
        token = secrets.token_urlsafe(32)
        conn = connect.return_value
        with self.assertRaises(ValueError):
            cli.cloud("")
        connect.assert_not_called()
        for code in (301, 302, 307, 308, 401, 503):
            conn.reset_mock()
            conn.getresponse.return_value.status = code
            with self.assertRaises(ValueError):
                cli.cloud(token)
            self.assertEqual(connect.call_args.args[0], "greenquest-exp01-academic.onrender.com")
            self.assertEqual(connect.call_args.kwargs["timeout"], 90)
            self.assertEqual(conn.request.call_count, 1)
            self.assertEqual(conn.request.call_args.args, ("POST", "/api/academic/hybrid-demo"))
            self.assertEqual(json.loads(conn.request.call_args.kwargs["body"]), cli.SCENARIO)
            conn.close.assert_called_once()

    @patch.object(cli.sys.stdin, "isatty", return_value=True)
    @patch.object(cli.getpass, "getpass", return_value="")
    @patch.object(cli.http.client, "HTTPSConnection")
    def test_fallback(self, connect, prompt, tty):
        self.assertIsNone(cli.request("offline"))
        prompt.assert_not_called()
        self.assertIsNone(cli.request("cloud"))
        connect.assert_not_called()
        prompt.return_value = secrets.token_urlsafe(32)
        response = connect.return_value.getresponse
        response.return_value.status = 401
        self.assertIsNone(cli.request("cloud"))
        for error in (TimeoutError(), ConnectionError(), KeyboardInterrupt()):
            response.side_effect = error
            self.assertIsNone(cli.request("cloud"))
            self.assertEqual(signal.alarm(0), 0)
        self.assertEqual(connect.return_value.close.call_count, 4)
        result = subprocess.run(["node", "--import", "tsx", "internal/hybrid/rank.mjs"],
                                input=b"null", capture_output=True, timeout=15)
        self.assertEqual(result.returncode, 1)
        self.assertIn(b"Rules-only fallback", result.stdout)
        self.assertNotIn(b"Hybrid ", result.stdout)


if __name__ == "__main__":
    unittest.main()
