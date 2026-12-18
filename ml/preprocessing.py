"""Validate one complete batch of canonical difficulty records in memory."""
from collections import Counter, defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from os import PathLike

from pydantic import ValidationError

if __package__:
    from .contract_v1 import Challenge, TrainingRow
else:
    from contract_v1 import Challenge, TrainingRow


@dataclass(frozen=True)
class Rejection:
    position: int  # One-based input position, never a participant identifier.
    reason: str


@dataclass(frozen=True)
class Batch:
    rows: tuple[TrainingRow, ...]
    rejections: tuple[Rejection, ...]

    def supervised(self):
        """Yield (features, target, split group) without fitting transformations."""
        for row in self.rows:
            pair = row.supervised_pair()
            if pair is not None:
                yield (*pair, row.participant_id)

    def summary(self) -> dict:
        return {
            "received": len(self.rows) + len(self.rejections),
            "accepted": len(self.rows),
            "rejected": len(self.rejections),
            "reasons": dict(Counter(r.reason for r in self.rejections)),
            "participants": len({r.participant_id for r in self.rows}),
            "supervised": sum(1 for _ in self.supervised()),
            "minutes_states": dict(Counter(
                r.features.available_minutes_day.state for r in self.rows
            )),
            "habit_states": dict(Counter(
                r.features.corresponding_habit.state for r in self.rows
            )),
            "ratings": dict(Counter(
                r.perceived_difficulty.value or r.perceived_difficulty.state
                for r in self.rows
            )),
        }


def preprocess(records: Iterable[object]) -> Batch:
    """Accept decoded canonical envelopes only. Never open files or parse CSV."""
    if isinstance(records, (str, bytes, PathLike, dict)) or hasattr(records, "read"):
        raise TypeError("Expected a batch of canonical records. Raw import is blocked.")

    candidates: dict[tuple[str, Challenge], list[tuple[int, TrainingRow]]] = defaultdict(list)
    rejected = []
    for position, item in enumerate(records, 1):
        if not isinstance(item, dict):
            rejected.append(Rejection(position, "invalid_structure"))
            continue
        if item.get("research_consent") is not True:
            rejected.append(Rejection(position, "consent_required"))
            continue
        if item.keys() != {"research_consent", "row"} or not isinstance(item["row"], dict):
            rejected.append(Rejection(position, "invalid_structure"))
            continue
        try:
            row = TrainingRow.model_validate(item["row"])
        except ValidationError as error:
            # Never include supplied values, arbitrary keys or exception text.
            field = error.errors(include_input=False, include_context=False)[0]["loc"][:1]
            reason = {
                ("participant_id",): "invalid_group",
                ("features",): "invalid_features",
                ("perceived_difficulty",): "invalid_rating",
            }.get(field, "invalid_structure")
            rejected.append(Rejection(position, reason))
            continue
        candidates[row.participant_id, row.features.challenge_id].append((position, row))

    accepted = []
    for group in candidates.values():
        first = group[0][1]
        if len(group) == 1:
            accepted.append(first)
        else:
            conflict = any(row != first for _, row in group)
            reason = "conflicting_duplicate" if conflict else "duplicate"
            rejected.extend(Rejection(position, reason) for position, _ in group)
    return Batch(tuple(accepted), tuple(sorted(rejected, key=lambda r: r.position)))
