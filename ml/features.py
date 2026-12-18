"""Fixed difficulty feature layout. No learned statistics or survey bindings."""
from collections.abc import Iterator, Set
from dataclasses import dataclass
from typing import get_args

if __package__:
    from .contract_v1 import Challenge, Difficulty, InferenceRequest, MissingState
    from .preprocessing import Batch
else:
    from contract_v1 import Challenge, Difficulty, InferenceRequest, MissingState
    from preprocessing import Batch

LAYOUT = "gquest.difficulty.features.v1-draft"
LABELS = get_args(Difficulty)
CHALLENGES = get_args(Challenge)
MINUTE_STATES = ("answered", *get_args(MissingState))
HABIT_LEVELS = ("false", "true", *get_args(MissingState), "withheld")
COLUMNS = (
    *(f"challenge_id={key}" for key in CHALLENGES),
    "available_minutes_day/1440",
    *(f"minutes_state={key}" for key in MINUTE_STATES),
    *(f"corresponding_habit={key}" for key in HABIT_LEVELS),
)


def _one_hot(levels: tuple[str, ...], value: str) -> tuple[float, ...]:
    if value not in levels:
        raise ValueError("Unsupported feature level")
    return tuple(float(value == level) for level in levels)


def extract(request: InferenceRequest) -> tuple[float, ...]:
    """Shared by training preparation and inference after contract validation."""
    if not isinstance(request, InferenceRequest):
        raise TypeError("Expected a validated InferenceRequest")
    minutes = request.available_minutes_day
    habit = request.corresponding_habit
    level = habit.state
    if habit.state == "answered":
        level = "true" if habit.value else "false"
    return (
        *_one_hot(CHALLENGES, request.challenge_id),
        -1.0 if minutes.value is None else minutes.value / 1440,
        *_one_hot(MINUTE_STATES, minutes.state),
        *_one_hot(HABIT_LEVELS, level),
    )


@dataclass(frozen=True)
class Example:
    vector: tuple[float, ...]
    label: Difficulty
    group: str


def prepare(batch: Batch) -> Iterator[Example]:
    for request, label, group in batch.supervised():
        yield Example(extract(request), label, group)


def training_vectors(
    batch: Batch, *, train: Set[str], held_out: Set[str]
) -> tuple[tuple[float, ...], ...]:
    """Boundary for future fit calls, including inside each validation fold."""
    examples = tuple(prepare(batch))
    groups = {example.group for example in examples}
    if not train or not held_out or train & held_out or train | held_out != groups:
        raise ValueError("Require disjoint, complete, nonempty supervised group partitions")
    return tuple(example.vector for example in examples if example.group in train)
