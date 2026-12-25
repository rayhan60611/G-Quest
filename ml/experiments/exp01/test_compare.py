import unittest

import numpy as np

from .compare import GRID, LABELS, mode, ordered, winners


class ComparisonTests(unittest.TestCase):
    def test_grid_and_ties(self):
        self.assertEqual(len(GRID), 8)
        self.assertEqual(winners(dict.fromkeys(GRID, 0.5)),
                         (["LR 0.1 None", "RF 4 None"], "LR 0.1 None"))
        self.assertEqual(mode(reversed(LABELS)), "Easy")
        self.assertEqual(mode(["Hard", "Medium"]), "Medium")

    def test_probability_order(self):
        np.testing.assert_array_equal(ordered(np.eye(3), ["Easy", "Hard", "Medium"]),
                                      np.eye(3)[:, [0, 2, 1]])
        with self.assertRaises(ValueError):
            ordered(np.eye(3), ["Easy", "Hard", "Hard"])
