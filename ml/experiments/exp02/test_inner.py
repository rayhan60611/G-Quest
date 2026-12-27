"""Synthetic checks only. Run as ml.experiments.exp02.test_inner."""
import unittest
from fractions import Fraction
from unittest.mock import patch

import numpy as np
from sklearn.metrics import precision_recall_fscore_support, balanced_accuracy_score

from ml.experiments.exp02 import inner as m


class InnerTests(unittest.TestCase):
    def test_isolation(self):
        rows = [(str(i), "challenge", y) for i, y in enumerate(m.CLASSES)]
        m.check_split(rows, {"0", "1", "2"}, {"test"})
        with self.assertRaises(ValueError):
            m.check_split(rows * 2, {"0", "1", "2"}, set())
        with patch.object(m, "roster", return_value=({"0": 2, "1": 2, "2": 3, "v": 1}, {"test"})):
            with self.assertRaises(ValueError):
                m.evaluate(1, 1, rows, [("test", "challenge", "Easy")])
            with self.assertRaises(ValueError):
                m.evaluate(1, 1, rows + [("test", "challenge", "Easy")], rows)
            with self.assertRaises(ValueError):
                m.evaluate(1, 0, rows, rows)

    def test_training_weights_and_baselines(self):
        y = ["Easy"] * 3 + ["Medium"] * 2 + ["Hard"]
        self.assertEqual(m.weights(y, 1.5), dict(Easy=2/3, Medium=1.5, Hard=2))
        with self.assertRaises(ValueError):
            m.weights(y, 3)
        rows = [(i, "energy-saver", c) for i, c in enumerate(y)]
        val = [(7, "device-longevity", "Hard")]
        self.assertEqual(m.baselines(rows, val),
                         {"Global": ["Easy"], "Challenge": ["Easy"], "Static": ["Medium"]})

    def test_fitting_receives_only_training_labels(self):
        y = ["Easy", "Easy", "Medium", "Hard"]
        train = [(str(i), "energy-saver", c, *([0]*39)) for i, c in enumerate(y)]
        valid = [(str(i+4), "energy-saver", c, *([1]*39)) for i, c in enumerate(m.CLASSES)]
        roster = {r[0]: 2 for r in train} | {r[0]: 1 for r in valid}
        with patch.object(m, "roster", return_value=(roster, {"excluded"})), \
                patch.object(m, "LogisticRegression") as lr, patch.object(m, "RandomForestClassifier") as rf:
            for model in (lr.return_value, rf.return_value):
                model.classes_ = m.CLASSES
                model.coef_, model.intercept_, model.n_iter_ = [0], [0], [1]
                model.predict_proba.return_value = np.eye(3)
            m.evaluate(1, 1, train, valid)
            self.assertEqual([call.kwargs["class_weight"] for call in rf.call_args_list],
                             [m.weights(y, factor) for factor in m.MULT] * 2)
            for model in (lr.return_value, rf.return_value):
                for call in model.fit.call_args_list:
                    self.assertEqual(call.args[1], y)
                    self.assertFalse(call.args[0].any())

    def test_metric_order(self):
        self.assertEqual(m.classify(np.array([[.4,.4,.2],[0,.5,.5]]),
                                    ["Easy","Hard","Medium"]), ["Easy","Medium"])
        y = ["Easy","Easy","Medium","Hard","Hard"]
        p = ["Hard","Easy","Hard","Easy","Hard"]
        s = m.metrics(y,p)
        self.assertEqual(s["matrix"], [[1,0,1],[0,0,1],[1,0,1]])
        self.assertEqual(s["fpr"], Fraction(2,3))
        self.assertEqual(s["accuracy"], Fraction(2,5))
        self.assertAlmostEqual(float(s["balanced"]), balanced_accuracy_score(y,p))
        ref = precision_recall_fscore_support(y,p,labels=m.CLASSES,zero_division=0)
        for i, c in enumerate(m.CLASSES):
            for j, key in enumerate(("_p","_r","_f1")):
                self.assertAlmostEqual(float(s[c+key]),ref[j][i])
        self.assertAlmostEqual(float(s["macro"]),np.mean(ref[2]))

    def test_selection(self):
        scores = {k: dict(macro=.4, balanced=.4, Easy_r=.5, Medium_r=.3,
                          Hard_r=.4, Medium_p=.4, fpr=.2) for k in (*m.BASE,*m.CANDIDATES)}
        self.assertIsNone(m.select(scores)["preferred"])
        for k in m.BASE[:2]:
            scores[k]["macro"] = .2
        self.assertEqual(m.select(scores)["preferred"], "LR-A")
        scores["RF-B-2"]["Medium_r"] = .9
        self.assertEqual(m.select(scores)["weights"]["B"], 1.)
        for k in ["RF-B-1.25", "RF-B-1.5"]:
            scores[k].update(macro=.5,Medium_r=.5)
        self.assertEqual(m.select(scores)["preferred"], "RF-B-1.25")
        for field, worse in [("fpr",.3), ("Medium_p",.3), ("balanced",.39), ("Hard_r",0)]:
            changed = dict(scores)
            changed["RF-B-1.25"] = dict(scores["RF-B-1.25"], **{field:worse})
            self.assertEqual(m.select(changed)["weights"]["B"], 1.5)

    def test_reject_modified_decisions(self):
        with self.assertRaisesRegex(ValueError, "Decision drift"):
            m.lock({}, {})


if __name__ == "__main__":
    unittest.main()
