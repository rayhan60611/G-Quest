"""SYNTHETIC test cases only. Cycles exercise branches, never estimate prevalence."""
if __package__:
    from .features import CHALLENGES, LABELS
else:
    from features import CHALLENGES, LABELS


def synthetic_records(participants: int = 12) -> list[dict]:
    if type(participants) is not int or participants < 0:
        raise ValueError("Expected a nonnegative participant count")
    records = []
    for i in range(participants):
        state = ("answered", "unknown", "skipped", "untouched", "answered")[i % 5]
        for j, challenge in enumerate(CHALLENGES):
            habit = ("answered", "withheld", "unknown", "skipped", "untouched")[i % 5]
            records.append({
                "research_consent": True,
                "row": {
                    "participant_id": f"{i:032x}",
                    "features": {
                        "version": "gquest.difficulty.v1-draft",
                        "challenge_id": challenge,
                        "available_minutes_day": {
                            "state": state, "value": i % 1441 if state == "answered" else None,
                        },
                        "corresponding_habit": {
                            "state": habit, "value": bool(j % 2) if habit == "answered" else None,
                        },
                    },
                    "perceived_difficulty": {
                        "state": "answered", "value": LABELS[(i + j) % len(LABELS)],
                    },
                },
            })
    return records
