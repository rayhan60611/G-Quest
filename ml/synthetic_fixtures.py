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


def synthetic_suitability(participants=12):
    """Artificial binary wiring test only. No survey rating conversion."""
    return [
        {"research_consent": True, "row": {
            "version": "gquest.suitability.v1-draft",
            "participant_id": f"{i:032x}",
            "features": {"version": "gquest.difficulty.v1-draft", "challenge_id": c,
                         "available_minutes_day": {"state": "answered", "value": 20+i},
                         "corresponding_habit": {"state": "answered", "value": bool(j % 2)}},
            "evidence": "independent_rating", "eligible": True, "preferred": j == i % 6,
            "zero_waste": False if c == "zero-food-waste" else None,
            "suitability": {"state": "answered", "value": ("suitable", "unsuitable")[(i+j) % 2]},
        }} for i in range(participants) for j, c in enumerate(CHALLENGES)
    ]
