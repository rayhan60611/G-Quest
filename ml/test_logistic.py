"""Synthetic-only training smoke and isolation tests. No model files."""
import unittest
from dataclasses import replace
from unittest.mock import patch

import numpy as np
from sklearn.linear_model import LogisticRegression

import logistic
from evaluation import plan
from features import LABELS, extract, prepare
from logistic import Config, fit
from preprocessing import preprocess
from synthetic_fixtures import synthetic_records


class LogisticTests(unittest.TestCase):
    def setUp(self):
        self.plan = plan(preprocess(synthetic_records()), seed=7, test_proportion=.2, folds=4)
        self.request = self.plan.folds[0].validation.rows[0].features

    def test_exact_fit_inputs(self):
        original = LogisticRegression.fit
        for index, fold in enumerate(self.plan.folds):
            expected = list(prepare(fold.train))
            with patch.object(LogisticRegression, "fit", autospec=True, side_effect=original) as spy:
                model = fit(self.plan, fold=index)
            self.assertEqual(spy.call_count, 1)
            _, x, y = spy.call_args.args
            np.testing.assert_array_equal(x, [s.vector for s in expected])
            self.assertEqual(y, [s.label for s in expected])
            self.assertEqual(model.metadata["participants"], len({s.group for s in expected}))
            self.assertEqual(model.metadata["fold"], index)
            self.assertFalse({s.group for s in expected} & {
                r.participant_id for r in self.plan.test.rows + fold.validation.rows
            })

    def test_probability_order(self):
        model = fit(self.plan, fold=0)
        actual = model.probabilities(self.request)
        self.assertEqual(tuple(actual), ("Easy", "Medium", "Hard"))
        self.assertAlmostEqual(sum(actual.values()), 1)
        raw = model.estimator.predict_proba([extract(self.request)])[0]
        self.assertEqual(actual, dict(zip(model.estimator.classes_, raw)))
        with patch.object(model.estimator, "predict_proba", return_value=np.array([[.2, .3, .5]])):
            self.assertEqual(model.probabilities(self.request), {"Easy": .2, "Medium": .5, "Hard": .3})

    def test_repeatable_refit(self):
        config = Config(seed=41, C=.4, class_weight="balanced")
        a = fit(self.plan, fold=None, config=config)
        b = fit(self.plan, fold=None, config=config)
        np.testing.assert_allclose(a.estimator.coef_, b.estimator.coef_)
        self.assertEqual(a.metadata, b.metadata)
        self.assertEqual(a.metadata["rows"], 54)
        self.assertEqual(a.metadata["participants"], 9)
        self.assertEqual(a.metadata["parameters"]["class_weight"], "balanced")
        self.assertTrue(a.metadata["converged"])
        self.assertEqual(a.estimator.random_state, 41)
        self.assertEqual(a.estimator.C, .4)

    def test_invalid_inputs(self):
        for kwargs in ({"C": 0}, {"C": float("inf")}, {"class_weight": "auto"},
                       {"max_iter": 0}, {"seed": -1}, {"tol": float("nan")}):
            with self.assertRaises(ValueError):
                Config(**kwargs)
        for index in (-1, 4, True):
            with self.assertRaises(ValueError):
                fit(self.plan, fold=index)
        model = fit(self.plan, fold=1)
        with self.assertRaises(TypeError):
            model.probabilities(self.request.model_dump())
        with self.assertRaises(ValueError):
            model.probabilities(self.request.model_copy(update={"version": "old"}))
        for vector in ((0,) * 16, (float("nan"),) * 17):
            with patch.object(logistic, "extract", return_value=vector), self.assertRaises(ValueError):
                model.probabilities(self.request)
        with patch.object(logistic, "LAYOUT", "unknown"), self.assertRaises(ValueError):
            fit(self.plan, fold=1)
        model.metadata["layout"] = "old"
        with self.assertRaises(ValueError):
            model.probabilities(self.request)

    def test_leakage_and_missing_class(self):
        with self.assertRaises(ValueError):
            fit(replace(self.plan, test=self.plan.train), fold=None)
        bad = replace(self.plan.folds[0], train=self.plan.train)
        with self.assertRaises(ValueError):
            fit(replace(self.plan, folds=(bad,)), fold=0)
        train = self.plan.train
        rows = tuple(r for r in train.rows if r.perceived_difficulty.value != LABELS[-1])
        with self.assertRaisesRegex(ValueError, "three difficulty"):
            fit(replace(self.plan, train=replace(train, rows=rows)), fold=None)

    def test_nonconvergence(self):
        with self.assertRaisesRegex(RuntimeError, "converge"):
            fit(self.plan, fold=0, config=Config(max_iter=1, tol=1e-12))
