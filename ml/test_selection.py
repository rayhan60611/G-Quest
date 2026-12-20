"""Small independent synthetic fixtures for evaluation control-flow tests."""
import math
import unittest
from dataclasses import replace
from unittest.mock import patch

import numpy as np

import selection as s


def fixture():
    return s.plan(s.preprocess(s.synthetic_records(9)), seed=4, test_proportion=.2, folds=2)


class SelectionTests(unittest.TestCase):
    def test_contract_order_and_imbalance(self):
        y = ["Easy", "Medium", "Hard", "Hard"]
        result = s.metrics(y, [[.8, .1, .1], [.1, .7, .2], [.1, .3, .6], [.1, .6, .3]])
        self.assertEqual(result["confusion"], [[1, 0, 0], [0, 1, 0], [0, 1, 1]])
        self.assertAlmostEqual(result["log_loss"], -math.log(.8 * .7 * .6 * .3) / 4)
        self.assertAlmostEqual(result["balanced_accuracy"], 5/6)
        self.assertAlmostEqual(result["macro_f1"], (1 + 2/3 + 2/3) / 3)
        self.assertEqual(result["per_class"]["Hard"]["support"], 2)
        majority = s.metrics(y, [[0, 0, 1]] * 4)
        self.assertTrue(math.isfinite(majority["log_loss"]))
        self.assertEqual(majority["per_class"]["Easy"]["precision"], 0)

    def test_invalid_scores(self):
        for p in ([], [[0, 0, 0]] * 3, [[1, np.nan, 0]] * 3, [[1, 1, -1]] * 3):
            with self.assertRaises(ValueError):
                s.metrics(s.LABELS, p)
        with self.assertRaises(ValueError):
            s.metrics(["Easy"], [[1, 0, 0]])

    def test_no_holdout_in_selection_and_one_final_pass(self):
        split = fixture()
        observed = []
        original = s._observe

        def track(model, batch):
            observed.append(batch)
            return original(model, batch)

        with patch.object(s, "_observe", side_effect=track):
            result = s.evaluate(split)
        expected = [f.validation for f in split.folds] * (len(s.GRID) + 1)
        self.assertEqual(observed, expected + [split.test])
        self.assertIsNone(result["refit"]["fold"])
        self.assertEqual(result["refit"]["participants"], 7)
        self.assertEqual(sum(map(sum, result["holdout"]["confusion"])), 12)
        self.assertGreater(result["holdout"]["bytes"], 0)
        self.assertGreaterEqual(result["holdout"]["median_us"], 0)
        self.assertEqual(result["selected"], max(
            s.GRID, key=lambda key: result["validation"][key]["mean_macro_f1"]
        ))

    def test_reproducibility_and_test_label_independence(self):
        split = fixture()
        winner, first = s.select(split)
        changed = tuple(row.model_copy(update={
            "perceived_difficulty": row.perceived_difficulty.model_copy(update={"value": "Hard"})
        }) for row in split.test.rows)
        other, second = s.select(replace(split, test=replace(split.test, rows=changed)))
        self.assertEqual(winner, other)
        for key in first:
            self.assertEqual(first[key]["fold_macro_f1"], second[key]["fold_macro_f1"])
            self.assertEqual(first[key]["pooled"], second[key]["pooled"])

    def test_bad_partitions(self):
        split = fixture()
        first = split.folds[0]
        bad = replace(first, validation=replace(first.validation, rows=()))
        for invalid in (
            replace(split, folds=()), replace(split, folds=(first, first)),
            replace(split, folds=(bad, split.folds[1])),
            replace(split, test=split.train),
            replace(split, folds=(replace(first, train=split.train), split.folds[1])),
        ):
            with self.assertRaises(ValueError):
                s.select(invalid)

    def test_majority_learned_from_training_only(self):
        records = s.synthetic_records(9)
        for item in records:
            if item["row"]["features"]["challenge_id"] == "energy-saver":
                item["row"]["perceived_difficulty"]["value"] = "Hard"
        split = s.plan(s.preprocess(records), seed=4, test_proportion=.2, folds=2)
        model = s._majority(split, 0)
        self.assertEqual(model.estimator.constant, "Hard")
        self.assertEqual(s._majority(fixture(), 0).estimator.constant, "Easy")
