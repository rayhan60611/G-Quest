"""Read only private R outputs. Never open the raw CSV or print input values."""
import csv
import json
import math
import re
import sys
from collections import Counter
from pathlib import Path

from ml.contract_v1 import HABITS
from ml.features import COLUMNS, LABELS, extract
from ml.preprocessing import preprocess


def require(condition):
    if not condition:
        raise ValueError("Parity mismatch")


def verify(name):
    require(re.fullmatch(r"[a-zA-Z0-9_-]+", name))
    root = Path(__file__).resolve().parents[4] / "PrivateData" / "EXP01" / name
    require(root.resolve() == root)
    records = (root / "canonical.jsonl").read_text().splitlines()
    batch = preprocess(json.loads(line) for line in records)
    summary = batch.summary()
    require(not batch.rejections and len(batch.rows) == 624)
    require(summary["participants"] == 104 and summary["supervised"] == 583)
    require(summary["minutes_states"] == {"answered": 516, "unknown": 108})
    require(summary["habit_states"] == {"answered": 624})
    require(sum(row.features.available_minutes_day.value == 0 for row in batch.rows) == 42)
    require(Counter(row.participant_id for row in batch.rows).most_common(1)[0][1] == len(HABITS))
    require(summary["ratings"] == dict(zip(LABELS, (304, 204, 75))) |
            {"Not possible for me": 23, "Not applicable": 12, "Unable to judge": 6})
    excluded = [line for line, row in zip(records, batch.rows, strict=True)
                if row.supervised_pair() is None]
    require(len(excluded) == 41 and excluded == (root / "non_targets.jsonl").read_text().splitlines())
    groups = set()
    with (root / "features.csv").open(newline="") as stream:
        rows = csv.reader(stream, strict=True)
        require(tuple(next(rows)) == ("participant_id", "challenge_id", "target", *COLUMNS))
        for values, (request, label, group) in zip(rows, batch.supervised(), strict=True):
            require(values[:3] == [group, request.challenge_id, label])
            groups.add(group)
            expected = extract(request)
            require(len(expected) == 17)
            for value, reference in zip(values[3:], expected, strict=True):
                require(math.isfinite(float(value)) and float(value) == reference)
    require(len(groups) == 103)
    print("624 accepted, 0 rejected, 41 non-targets, 583 supervised, 103 groups, 9911 exact values")


if __name__ == "__main__":
    try:
        require(len(sys.argv) <= 2)
        verify(sys.argv[1] if len(sys.argv) == 2 else "prepared-v1")
    except Exception:
        sys.exit("Verification failed: check private outputs and contract parity.")
