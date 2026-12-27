"""Generate aggregate Markdown only from the pinned private decision lock."""
import json
from statistics import mean, stdev

from .inner import BASE, CANDIDATES, CLASSES, LOCK, LOCK_PIN, verify, verify_lock

NAMES = (*BASE, *CANDIDATES)
KEYS = ("macro", "balanced", "accuracy", "Medium_p", "Medium_r", "fpr")


def table(head, rows):
    print("| " + " | ".join(head) + " |")
    print("|" + "---|" * len(head))
    for row in rows:
        print("| " + " | ".join(str(x) for x in row) + " |")
    print()


def fmt(x):
    return f"{x:.4f}"


def main():
    verify()
    verify_lock()
    results = json.loads((LOCK / "inner.json").read_text())
    choices = json.loads((LOCK / "decisions.json").read_text())["iterations"]
    print("""# EXP02-04 · Inner validation and frozen decisions

**Selection evidence only.** No outer test predictions were produced. The five iterations have overlapping training sets. Their 15 inner folds are dependent and use an overlapping survey cohort with EXP01. These results cannot establish external validity or a final winner.

## Descriptive inner averages

Each row averages the 15 validation folds equally. Selection used the three inner folds within each iteration only. A has 17 predictors, B has 39. The forest suffix is the multiplier on the balanced Medium weight. RF-A-1 and RF-B-1 are the fixed forests. Global and Challenge denote training-only majorities. Hard FPR is the fraction of true non-Hard ratings predicted Hard.
""")
    def average(k, metric):
        return mean(r["means"][k][metric] for r in results.values())

    table(["Procedure","Macro F1","Balanced accuracy","Accuracy","Medium precision","Medium recall","Hard FPR"],
          [[k, *(fmt(average(k,m)) for m in KEYS)] for k in NAMES])
    print("""Adding context increased mean Macro F1 for both fixed families. For the balanced forest it increased Medium precision while decreasing Medium recall. Doubling the Medium weight on B raised recall to 0.8779 but lowered Macro F1 to 0.3395. The selection rules require more than recall improvement.

## Paired contrasts

Entries are mean paired inner Macro F1 differences ± sample SD across the three validation folds per iteration. The last two columns compare each selected multiplier with its own fixed forest.
""")
    pairs = []
    for o, r in results.items():
        w = choices[o]["weights"]
        def delta(k, ref):
            d = [f["scores"][k]["macro"] - f["scores"][ref]["macro"] for f in r["folds"]]
            return f"{mean(d):+.4f} ± {stdev(d):.4f}"
        pairs.append([o, delta("LR-B","LR-A"), delta("RF-B-1","RF-A-1"),
                      *(delta(f"RF-{v}-{w[v]:g}",f"RF-{v}-1") for v in "AB")])
    table(["Iteration","LR B − A","RF B − A","Selected RF A − fixed","Selected RF B − fixed"],pairs)
    print("## Decisions locked before outer evaluation\n")
    rows = []
    for o, d in choices.items():
        s = results[o]["means"][d["preferred"]]
        passed = d["qualified"]["A"] + d["qualified"]["B"]
        rows.append([o,*d["weights"].values(),", ".join(passed) or "None",d["preferred"],
                     *(fmt(s[m]) for m in ("macro","Medium_p","Medium_r"))])
    table(["Iteration","A weight","B weight","Qualifying alternatives","Preferred","Macro F1","Medium P","Medium R"],rows)
    print(f"""The private directory `../PrivateData/EXP02/inner-seed17-v1/` contains inner.json, decisions.json and SHA256SUMS. Require manifest SHA-256 `{LOCK_PIN}` and both listed file digests before subsequent use. Reject drift. Keep each decision fixed regardless of later test results. No deployment approval follows.

## Per-iteration comparisons

Equal-fold mean ± sample SD. Decisions use unrounded values. Fixed settings, eligibility and tie rules are in [PROTOCOL.md](PROTOCOL.md).
""")
    for o, r in results.items():
        print(f"### Iteration {o}\n")
        table(["Procedure","Macro F1","Balanced accuracy","Accuracy","Medium P","Medium R","Hard FPR"],
              [[k, *(fmt(r["means"][k][m])+" ± "+fmt(r["sd"][k][m]) for m in KEYS)] for k in NAMES])
    print("""## Fold details

All triples follow Easy, Medium, Hard order. Matrix rows are actual classes, with predictions across columns. Support counts cover the validation subset only. A submission can contribute to multiple classes. No individual predictions or memberships are included.
""")
    for o, r in results.items():
        for i, f in enumerate(r["folds"],1):
            def support(index):
                return "/".join(str(f["support"][c][index]) for c in CLASSES)
            print(f"### Inner {o}.{i}\n\nRatings {support(0)} · distinct submissions {support(1)}\n")
            rows = []
            for k in NAMES:
                s = f["scores"][k]
                triples = ["/".join(fmt(s[c+suffix]) for c in CLASSES) for suffix in ("_p","_r","_f1")]
                matrix = " · ".join("/".join(map(str,row)) for row in s["matrix"])
                rows.append([k,*(fmt(s[m]) for m in ("macro","balanced","accuracy","fpr")),*triples,matrix])
            table(["Procedure","Macro F1","Bal. acc.","Accuracy","Hard FPR","Precision","Recall","F1","Matrix"],rows)


if __name__ == "__main__":
    main()
