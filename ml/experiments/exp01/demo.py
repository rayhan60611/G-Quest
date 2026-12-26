"""Private EXP01 classroom demo. Fit in memory and predict only invented cases."""
from collections import Counter
from hashlib import sha256
from math import isclose, isfinite

from ml import random_forest
from ml.contract_v1 import InferenceRequest
from ml.features import CHALLENGES, COLUMNS, LABELS, LAYOUT
from ml.logistic import Fitted
from .compare import frozen, matrix
from .splits import HASHES, ROOT, check

# Independent fictional examples, one per base category.
EXAMPLES = {
    "car-free-commute": ("Green Commute", 30, False),
    "public-transport-day": ("Public Transport Day", 20, True),
    "plant-based-meal": ("Plant-Based Meal", 15, False),
    "zero-food-waste": ("Zero Food Waste", 25, True),
    "energy-saver": ("Energy Saver", 10, True),
    "device-longevity": ("Device Longevity", 15, False),
}


def training_data():
    train = {key.encode("ascii") for key in frozen()["train"]}
    check(len(train) == 82, "Unexpected training group count")
    path = "prepared-v1/features.csv"
    data = (ROOT / path).read_bytes()
    check(sha256(data).hexdigest() == HASHES[path], "Feature file changed")
    header, *lines = data.splitlines()
    check(header.decode().split(",") == ["participant_id", "challenge_id", "target", *COLUMNS],
          "Unexpected feature order")
    # Frozen R file is unquoted. Filter by first field before decoding any targets or X.
    rows = [line.decode().split(",") for line in lines if line.partition(b",")[0] in train]
    check(len(rows) == 467 and {r[0].encode() for r in rows} == train, "Training coverage mismatch")
    check(len({(r[0], r[1]) for r in rows}) == len(rows), "Repeated training pair")
    labels = [r[2] for r in rows]
    check(Counter(labels) == {"Easy": 247, "Medium": 162, "Hard": 58}, "Training labels changed")
    return matrix(rows), labels


def fit_training():
    check(tuple(EXAMPLES) == CHALLENGES and LABELS == ("Easy", "Medium", "Hard"),
          "Unexpected category or class order")
    x, y = training_data()
    config = random_forest.Config(seed=17, max_depth=4, class_weight="balanced",
                                  n_estimators=100, max_features="sqrt", min_samples_leaf=1)
    estimator, _ = random_forest.train_estimator(x, y, config)
    expected = dict(random_state=17, max_depth=4, class_weight="balanced", n_estimators=100,
                    bootstrap=True, max_features="sqrt", min_samples_leaf=1, n_jobs=1)
    check(expected.items() <= estimator.get_params().items() and len(estimator.estimators_) == 100,
          "Unexpected fitted configuration")
    return Fitted(estimator, dict(layout=LAYOUT, columns=COLUMNS, labels=LABELS, fold=None))


def example(key):
    _, minutes, habit = EXAMPLES[key]
    return InferenceRequest(version="gquest.difficulty.v1-draft", challenge_id=key,
                            available_minutes_day=dict(state="answered", value=minutes),
                            corresponding_habit=dict(state="answered", value=habit))


def main():
    model = fit_training()
    print("EXP01 | 82 training participants | 467 ratings | 17 features | 100 trees")
    print("Invented examples | Seven-day perceived difficulty | No accuracy evaluation")
    fmt = "{:<20} {:>8} {:>6} {:>8} {:>8} {:>8}  {}"
    print(fmt.format("Challenge", "Min/day", "Habit", *LABELS, "Predicted"))
    print("-" * 75)
    for key, (title, minutes, habit) in EXAMPLES.items():
        request = example(key)
        p = model.probabilities(request)
        check(tuple(p) == LABELS and all(isfinite(v) and 0 <= v <= 1 for v in p.values())
              and isclose(sum(p.values()), 1, abs_tol=1e-12, rel_tol=0), "Invalid probabilities")
        check(p == model.probabilities(request), "Inconsistent repeated inference")
        print(fmt.format(title, minutes, "Yes" if habit else "No",
                         *(f"{p[label]:.4f}" for label in LABELS), max(LABELS, key=p.get)))


if __name__ == "__main__":
    main()
