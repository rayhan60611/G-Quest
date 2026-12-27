"""Synthetic and mock-only tests. No frozen partitions or fits."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from ml.experiments.exp02 import outer as o, outer_report as report


class OuterTests(unittest.TestCase):
    def test_schedule(self):
        for i, (a, b, policy) in enumerate(o.EXPECTED, 1):
            names = o.schedule(i, dict(weights=dict(A=a, B=b), preferred=policy))
            train = [(f"train{j}", "energy-saver", c, *([0]*39)) for j, c in enumerate(o.m.CLASSES)]
            test = [(f"test{j}", "energy-saver", c, *([1]*39)) for j, c in enumerate(o.m.CLASSES)]
            seen = {k:set() for k in o.PROCEDURES}
            with patch.object(o, "fit_predict", return_value=o.m.CLASSES) as fit:
                fold = o.evaluate(dict(train=train, test=test), names, seen)
                expected = list(o.FIXED) + ([policy] if i <= 2 else [])
                self.assertEqual([call.args[0] for call in fit.call_args_list], expected)
                self.assertTrue(all(len(v)==3 for v in seen.values()))
                scores = fold["metrics"]
                self.assertIs(scores["Policy"], scores[policy] if i>2 else scores["Selected-"+policy[3]])
                for v, weight in zip("AB", (a,b)):
                    if weight == 1:
                        self.assertIs(scores["Selected-"+v],scores["RF-"+v+"-1"])

    def test_drift(self):
        with self.assertRaises(ValueError):
            o.schedule(1, dict(weights=dict(A=1., B=2.), preferred="RF-B-2"))

    def test_one_shot(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(o, "DEST", Path(tmp)/"run"), \
                patch.object(o.m, "HERE", Path(tmp)):
            o.reserve()
            with self.assertRaises(FileExistsError):
                o.reserve()

    def test_aggregate_only(self):
        folds = report.load()
        for scores in report.pooled(folds).values():
            self.assertEqual(list(map(sum, scores["matrix"])), [318, 215, 80])
        pairs = report.comparisons(folds)
        for key in ("Selected-A − RF-A-1", "Selected-B − RF-B-1"):
            self.assertEqual(sum(not any(d.values()) for d in pairs[key]), 4)
        with tempfile.TemporaryDirectory() as tmp:
            corrupt = Path(tmp)/"bad.json"
            corrupt.write_bytes(report.DATA.read_bytes()+b" ")
            with self.assertRaises(ValueError):
                report.load(corrupt)

    def test_count_metrics(self):
        s = report.from_counts([[2,0,1],[1,0,1],[0,0,1]])
        self.assertAlmostEqual(s["accuracy"], .5)
        self.assertAlmostEqual(s["fpr"], .4)
        self.assertEqual(s["Medium_p"], 0)
        self.assertEqual(s["Medium_f1"], 0)
        self.assertAlmostEqual(s["Hard_r"], 1)

    def test_short_predictions_fail(self):
        with self.assertRaises(ValueError):
            o.m.metrics(o.m.CLASSES, ["Easy", "Medium"])


if __name__ == "__main__":
    unittest.main()
