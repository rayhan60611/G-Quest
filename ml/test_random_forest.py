"""Synthetic-only checks of forest training and paired fold inputs."""
import unittest
from dataclasses import replace
from unittest.mock import patch

import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression

import logistic
import random_forest as forest
from evaluation import plan
from features import prepare
from preprocessing import preprocess
from synthetic_fixtures import synthetic_records


class ForestTests(unittest.TestCase):
    def setUp(self):
        self.split = plan(preprocess(synthetic_records()), seed=7, test_proportion=.2, folds=4)
        self.config = forest.Config(seed=23, n_estimators=12, max_depth=5,
                                    min_samples_leaf=2, class_weight="balanced_subsample")
        self.request = self.split.folds[0].validation.rows[0].features

    def test_paired_folds(self):
        for index, fold in enumerate(self.split.folds):
            with patch.object(LogisticRegression, "fit", autospec=True,
                              side_effect=LogisticRegression.fit) as lr:
                baseline = logistic.fit(self.split, fold=index)
            with patch.object(RandomForestClassifier, "fit", autospec=True,
                              side_effect=RandomForestClassifier.fit) as rf:
                model = forest.fit(self.split, fold=index, config=self.config)
            self.assertEqual(rf.call_count, 1)
            _, x, y = rf.call_args.args
            np.testing.assert_array_equal(x, lr.call_args.args[1])
            self.assertEqual(y, lr.call_args.args[2])
            examples = list(prepare(fold.train))
            np.testing.assert_array_equal(x, [s.vector for s in examples])
            self.assertEqual(y, [s.label for s in examples])
            forbidden = {r.participant_id for r in self.split.test.rows + fold.validation.rows}
            self.assertFalse(forbidden & {s.group for s in examples})
            for key in ("layout", "columns", "labels", "fold", "class_counts", "participants"):
                self.assertEqual(model.metadata[key], baseline.metadata[key])
            values = model.probabilities(fold.validation.rows[0].features)
            self.assertEqual(tuple(values), ("Easy", "Medium", "Hard"))
            self.assertAlmostEqual(sum(values.values()), 1)

    def test_reproducible_outer_refit(self):
        first = forest.fit(self.split, fold=None, config=self.config)
        second = forest.fit(self.split, fold=None, config=self.config)
        self.assertEqual(first.metadata, second.metadata)
        self.assertEqual(first.metadata["rows"], 54)
        self.assertEqual(first.metadata["participants"], 9)
        self.assertEqual(first.estimator.n_jobs, 1)
        self.assertEqual(first.estimator.random_state, 23)
        self.assertEqual(first.estimator.class_weight, "balanced_subsample")
        self.assertEqual(len(first.estimator.estimators_), 12)
        self.assertEqual(first.probabilities(self.request), second.probabilities(self.request))
        self.assertEqual([t.random_state for t in first.estimator.estimators_],
                         [t.random_state for t in second.estimator.estimators_])

    def test_probability_mapping_and_validation(self):
        model = forest.fit(self.split, fold=0, config=forest.Config(class_weight="balanced"))
        with patch.object(model.estimator, "predict_proba", return_value=np.array([[.2, .3, .5]])):
            self.assertEqual(model.probabilities(self.request),
                             {"Easy": .2, "Medium": .5, "Hard": .3})
        with self.assertRaises(ValueError):
            model.probabilities(self.request.model_copy(update={"version": "old"}))
        model.metadata["layout"] = "old"
        with self.assertRaises(ValueError):
            model.probabilities(self.request)

    def test_invalid_config(self):
        for options in ({"seed": True}, {"n_estimators": 0}, {"max_depth": -1},
                        {"min_samples_leaf": 0}, {"class_weight": "auto"},
                        {"max_features": "bad"}, {"n_jobs": -1}):
            with self.assertRaises(ValueError):
                forest.Config(**options)
        with self.assertRaises(TypeError):
            forest.fit(self.split, fold=0, config=logistic.Config())

    def test_invalid_partitions_never_fit(self):
        bad_fold = replace(self.split.folds[0], train=self.split.train)
        train = self.split.train
        rows = tuple(r for r in train.rows if r.perceived_difficulty.value != "Hard")
        with patch.object(RandomForestClassifier, "fit") as fit:
            for split, index in (
                (replace(self.split, train=replace(train, rows=rows)), None),
                (replace(self.split, test=train), 0),
                (replace(self.split, folds=(bad_fold,)), 0),
                (self.split, -1),
            ):
                with self.assertRaises(ValueError):
                    forest.fit(split, fold=index)
            fit.assert_not_called()
