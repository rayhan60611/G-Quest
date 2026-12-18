"""End-to-end checks using only synthetic canonical records."""
import unittest
from collections import Counter

from evaluation import plan, readiness
from features import COLUMNS, LABELS, prepare, training_vectors
from preprocessing import preprocess
from synthetic_fixtures import synthetic_records


def ids(batch):
    return {r.participant_id for r in batch.rows}


class EvaluationTests(unittest.TestCase):
    def test_pipeline_and_nested_folds(self):
        batch = preprocess(synthetic_records())
        result = plan(batch, seed=7, test_proportion=.2, folds=4)
        self.assertEqual(len(ids(result.test)), 3)
        self.assertFalse(ids(result.train) & ids(result.test))
        self.assertEqual(ids(result.train) | ids(result.test), ids(batch))
        seen = Counter()
        self.assertEqual(len(result.folds), 4)
        for fold in result.folds:
            train, val = ids(fold.train), ids(fold.validation)
            self.assertFalse(train & val)
            self.assertEqual(train | val, ids(result.train))
            seen.update(val)
            self.assertIn(len(val), (2, 3))
            self.assertEqual(
                set(training_vectors(result.train, train=train, held_out=val)),
                {x.vector for x in prepare(fold.train)},
            )
            for part in (fold.train, fold.validation, result.test):
                samples = list(prepare(part))
                self.assertEqual(len(samples), 6 * len(ids(part)))
                self.assertEqual({x.group for x in samples}, ids(part))
                self.assertEqual({x.label for x in samples}, set(LABELS))
                self.assertTrue(all(len(x.vector) == len(COLUMNS) for x in samples))
        self.assertEqual(seen, Counter(ids(result.train)))

    def test_reproducibility(self):
        items = synthetic_records()
        self.assertEqual(items, synthetic_records())
        a = plan(preprocess(items), seed=42, test_proportion=.25)
        b = plan(preprocess(reversed(items)), seed=42, test_proportion=.25)
        self.assertEqual(a, b)
        self.assertEqual(a.folds, ())
        c = plan(preprocess(items), seed=17, test_proportion=.25)
        self.assertNotEqual(ids(a.test), ids(c.test))
        self.assertEqual(len(ids(plan(preprocess(items), seed=42, test_proportion=.5).test)), 6)

    def test_duplicates_and_missing(self):
        items = synthetic_records()
        batch = preprocess(items + [items[0]])
        report = readiness(batch)
        self.assertEqual(report["reasons"], {"duplicate": 2})
        self.assertEqual(report["supervised_groups"], 12)
        self.assertGreater(report["max_min_class_ratio"], 1)
        self.assertGreater(report["minutes_states"]["skipped"], 0)
        self.assertGreater(report["habit_states"]["withheld"], 0)
        result = plan(batch, seed=1, test_proportion=.2)
        samples = list(prepare(result.train)) + list(prepare(result.test))
        self.assertEqual(len(samples), 71)
        self.assertTrue(any(x.vector[6] == -1 for x in samples))
        self.assertTrue(any(x.vector[6] == 0 for x in samples))

    def test_rare_class_single_group(self):
        items = synthetic_records()
        for item in items[6:]:
            rating = item["row"]["perceived_difficulty"]
            if rating["value"] == "Hard":
                rating["value"] = "Medium"
        batch = preprocess(items)
        report = readiness(batch)
        self.assertEqual(report["class_counts"]["Hard"], 2)
        self.assertEqual(report["insufficient_class_groups"], ["Hard"])
        with self.assertRaises(ValueError):
            plan(batch, seed=0, test_proportion=.25)

    def test_single_class_participants(self):
        items = synthetic_records(9)
        for i, item in enumerate(items):
            item["row"]["perceived_difficulty"]["value"] = LABELS[i // 18]
        batch = preprocess(items)
        result = plan(batch, seed=0, test_proportion=1/3, folds=2)
        for part in [result.test, *(f.validation for f in result.folds)]:
            self.assertEqual(readiness(part)["missing_classes"], [])
        with self.assertRaises(ValueError):
            plan(batch, seed=0, test_proportion=.1)
        with self.assertRaises(ValueError):
            plan(batch, seed=0, test_proportion=.25, folds=3)

    def test_empty_and_no_targets(self):
        items = synthetic_records()
        for item in items:
            item["row"]["perceived_difficulty"]["value"] = "Unable to judge"
        for batch in (preprocess([]), preprocess(items)):
            report = readiness(batch)
            self.assertEqual(report["missing_classes"], list(LABELS))
            self.assertIsNone(report["max_min_class_ratio"])
            self.assertTrue(report["insufficient_groups"])
            with self.assertRaises(ValueError):
                plan(batch, seed=0, test_proportion=.2)

    def test_bad_configuration(self):
        batch = preprocess(synthetic_records(3))
        for value in (0, 1, .99, -1, float("nan"), "0.5", True):
            with self.assertRaises(ValueError):
                plan(batch, seed=1, test_proportion=value)
        for k in (1, -2, 3, 2.5, True):
            with self.assertRaises(ValueError):
                plan(batch, seed=1, test_proportion=.25, folds=k)
        with self.assertRaises(ValueError):
            plan(batch, seed=False, test_proportion=.25)
