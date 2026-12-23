"""Synthetic-only tests for the draft, with no external data or live network."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from pydantic import ValidationError

import api
import suitability as s
import suitability_release as release
import train_private
from synthetic_fixtures import synthetic_suitability


class SuitabilityTests(unittest.TestCase):
    def test_explicit_only(self):
        row = synthetic_suitability()[0]["row"]
        for state in ("unknown", "skipped", "untouched", "not_applicable",
                      "not_possible", "unable_to_judge"):
            masked = dict(row, suitability=dict(state=state, value=None))
            self.assertIsNone(s.Row(**masked).supervised_pair())
        for label in ("Hard", "Easy", "none", False):
            with self.assertRaises(ValidationError):
                s.Row(**dict(row, suitability=dict(state="answered", value=label)))
        with self.assertRaises(ValueError):
            s.Row(**dict(row, evidence="unavailable")).supervised_pair()
        self.assertIsNone(s.Row(**dict(row, eligible=None)).supervised_pair())
        self.assertEqual(s.Row(**dict(row, preferred=False)).supervised_pair()[1], "suitable")

    def test_projection_and_rule_parity(self):
        row = synthetic_suitability()[0]["row"]
        a = s.Row(**row)
        b = s.Row(**dict(row, preferred=False, participant_id="f"*32,
                         suitability=dict(state="answered", value="unsuitable")))
        self.assertEqual(s.matrix([a]).tolist(), s.matrix([b]).tolist())
        self.assertEqual((s.rule_score(a), s.rule_score(b)), (3, 1))
        self.assertEqual(s.rule_score(b.model_copy(update={"features": b.features.model_copy(
            update={"corresponding_habit": s.Missing(state="skipped", value=None)})})), 0)
        waste = dict(row["features"], challenge_id="zero-food-waste")
        self.assertEqual(s.rule_score(s.Row(**dict(row, features=waste, zero_waste=True))), 2)
        for key in ("preferred", "suitability", "participant_id", "perceived_difficulty"):
            with self.assertRaises(ValidationError):
                s.Row(**dict(row, features={**row["features"], key: "blocked"}))

    def test_bad_inputs(self):
        rows = synthetic_suitability()
        for bad in ([], rows[:6], rows + rows[:1], [dict(rows[0], research_consent=False)] + rows[1:]):
            with self.assertRaises(ValueError):
                s.compare(bad)
        for row in rows:
            if row["row"]["suitability"]["value"] == "unsuitable":
                row["row"]["suitability"] = dict(state="unknown", value=None)
        with self.assertRaises(ValueError):
            s.compare(rows)

    def test_cli_and_splits(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            for name in ("one", "two"):
                train_private.run(root/name)
            for name in ("splits.json", "report.json"):
                self.assertEqual((root/"one"/name).read_bytes(), (root/"two"/name).read_bytes())
            report = json.loads((root/"one/report.json").read_text())
            manifest = json.loads((root/"one/splits.json").read_text())
            self.assertFalse(set(manifest["train"]) & set(manifest["test"]))
            self.assertEqual(sorted(sum(manifest["validation"], [])), manifest["train"])
            self.assertEqual(set(report["holdout"]), {"lr", "rf", "majority", "rules"})
            self.assertEqual(report["selected"], max(("lr","rf"), key=report["mean_macro_f1"].get))
            for fold in [*report["validation"], report["holdout"]]:
                self.assertEqual(set(fold), {"lr", "rf", "majority", "rules"})
                for result in fold.values():
                    self.assertEqual(result["category_support"], fold["lr"]["category_support"])
            self.assertFalse(list(root.rglob("*.skops")))
            for kwargs in (dict(export_version="bad"), dict(canonical=root/"raw.csv"),
                           dict(canonical=root/"unreviewed.json")):
                with self.assertRaises(ValueError):
                    train_private.run(root/"reject", **kwargs)

    def test_release_and_endpoint(self):
        with self.assertRaises(ValueError):
            release.load("never-open")
        _, _, model = s.compare(synthetic_suitability())
        release.validate(model)
        body = dict(schema_version=s.SCHEMA, feature_version=s.LAYOUT,
                    candidates=[item["row"]["features"] for item in synthetic_suitability(1)])
        with TestClient(api.app) as client:
            def post(**update):
                return client.post("/api/suitability", json={**body, **update})
            self.assertEqual(post().status_code, 503)
            with patch.object(api.app.state, "suitability", ("fixture-1", model)):
                result = post().json()
                self.assertEqual(len(result), 6)
                for row in result:
                    self.assertEqual(set(row["probabilities"]), set(s.LABELS))
                    self.assertAlmostEqual(sum(row["probabilities"].values()), 1)
                self.assertEqual(post(feature_version="wrong").status_code, 422)
                self.assertEqual(post(schema_version="gquest.difficulty.v1-draft").status_code, 422)
                self.assertEqual(post(candidates=body["candidates"][:1]*2).status_code, 422)
                with patch.object(model, "classes_", ["Easy", "Medium", "Hard"]):
                    self.assertEqual(post().status_code, 503)
                    with self.assertRaises(ValueError):
                        release.validate(model)

    def test_artifact_gate_rejects_wrong_digest_before_decoding(self):
        review = release.Approval(sha256="0"*64, source="real", version="fixture",
                                  mapping_approved=True, label_protocol_approved=True,
                                  sufficient_real_data=True, evaluation_approved=True,
                                  release_approved=True)
        with tempfile.TemporaryDirectory() as d:
            fake = Path(d)/"invalid"
            fake.write_bytes(b"synthetic invalid file")
            with patch.object(release, "APPROVED", review), patch.object(release.sio, "loads") as decode:
                with self.assertRaisesRegex(ValueError, "Untrusted"):
                    release.load(fake)
                decode.assert_not_called()
            for field in ("mapping_approved", "label_protocol_approved", "sufficient_real_data",
                          "evaluation_approved", "release_approved"):
                with patch.object(release, "APPROVED", review.model_copy(update={field:False})):
                    with self.assertRaisesRegex(ValueError, "Unapproved"):
                        release.load(fake)

    def test_synthetic_canonical_reader_and_export_lock(self):
        import hashlib
        with tempfile.TemporaryDirectory() as d:
            src = Path(d)/"fixture.json"
            src.write_text(json.dumps(synthetic_suitability()))
            pin = hashlib.sha256(src.read_bytes()).hexdigest()
            with patch.object(train_private, "REVIEWED_INPUTS", {pin}):
                with self.assertRaisesRegex(ValueError, "export authorization"):
                    train_private.run(Path(d)/"denied", canonical=src, export_version="denied")
                src.write_text("[]")
                with self.assertRaisesRegex(ValueError, "Unreviewed"):
                    train_private.run(Path(d)/"changed", canonical=src)
