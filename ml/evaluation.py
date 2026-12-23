"""Participant-level evaluation planning. No model or fitted preprocessing."""
from collections import Counter, defaultdict
from dataclasses import dataclass
from itertools import combinations
from math import ceil
from random import Random

if __package__:
    from .features import LABELS
    from .preprocessing import Batch
else:
    from features import LABELS
    from preprocessing import Batch


@dataclass(frozen=True)
class Fold:
    train: Batch
    validation: Batch


@dataclass(frozen=True)
class Plan:
    train: Batch
    test: Batch
    folds: tuple[Fold, ...]


def _profile(batch):
    counts = Counter()
    groups = defaultdict(set)
    for _, label, participant in batch.supervised():
        counts[label] += 1
        groups[participant].add(label)
    return counts, groups


def readiness(batch: Batch, *, partitions: int = 2, labels=LABELS) -> dict:
    """Necessary coverage checks only. Inspect the returned splits separately."""
    if type(partitions) is not int or partitions < 1:
        raise ValueError("Expected a positive partition count")
    counts, groups = _profile(batch)
    support = {y: sum(y in observed for observed in groups.values()) for y in labels}
    sizes = [counts[y] for y in labels]
    return {
        **batch.summary(),
        "supervised_groups": len(groups),
        "class_counts": dict(zip(labels, sizes)),
        "class_groups": support,
        "missing_classes": [y for y in labels if not counts[y]],
        "insufficient_groups": len(groups) < partitions,
        "insufficient_class_groups": [y for y in labels if support[y] < partitions],
        "max_min_class_ratio": max(sizes) / min(sizes) if min(sizes) else None,
    }


def _allocate(groups, capacities, rng, labels=LABELS):
    # Only seven possible nonempty class sets. Seed each bin with a small
    # covering combination, then distribute remaining participants at random.
    buckets = defaultdict(list)
    for participant in sorted(groups):
        buckets[frozenset(groups[participant])].append(participant)
    covers = [
        combo for n in range(1, len(labels) + 1)
        for combo in combinations(buckets, n)
        if len(set().union(*combo)) == len(labels)
    ]
    order = sorted(range(len(capacities)), key=capacities.__getitem__)
    for _ in range(128):
        pools = {key: values.copy() for key, values in buckets.items()}
        for pool in pools.values():
            rng.shuffle(pool)
        bins = [set() for _ in capacities]
        for i in order:
            choices = [c for c in covers if len(c) <= capacities[i] and all(pools[k] for k in c)]
            if not choices:
                break
            shortest = len(choices[0])
            selected = rng.choice([c for c in choices if len(c) == shortest])
            bins[i].update(pools[k].pop() for k in selected)
        else:
            remaining = [p for pool in pools.values() for p in pool]
            rng.shuffle(remaining)
            for bucket, size in zip(bins, capacities):
                while len(bucket) < size:
                    bucket.add(remaining.pop())
            return bins
    raise ValueError("No class-complete allocation found within the search limit")


def _subset(batch, ids):
    rows = (r for r in batch.rows if r.participant_id in ids)
    return Batch(tuple(sorted(rows, key=lambda r: (r.participant_id, r.features.challenge_id))), ())


def plan(batch: Batch, *, seed: int, test_proportion: float, folds: int = 0, labels=LABELS) -> Plan:
    """Reserve test participants and optionally prepare balanced-size inner folds."""
    if type(seed) is not int or type(folds) is not int or folds < 0 or folds == 1:
        raise ValueError("Use an integer seed and zero or at least two folds")
    if type(test_proportion) not in (int, float) or not 0 < test_proportion < 1:
        raise ValueError("Test proportion must be strictly between zero and one")
    _, groups = _profile(batch)
    test_size = ceil(len(groups) * test_proportion)
    train_size = len(groups) - test_size
    parts = folds or 1
    if not test_size or train_size < parts:
        raise ValueError("Insufficient supervised participants for requested split")
    if readiness(batch, partitions=parts + 1, labels=labels)["insufficient_class_groups"]:
        raise ValueError("Insufficient independent participants per target class")
    size, extra = divmod(train_size, parts)
    capacities = [test_size, *(size + (i < extra) for i in range(parts))]
    test, *inner = _allocate(groups, capacities, Random(seed), labels)
    train = set(groups) - test
    splits = tuple(
        Fold(_subset(batch, train - validation), _subset(batch, validation))
        for validation in inner
    ) if folds else ()
    return Plan(_subset(batch, train), _subset(batch, test), splits)
