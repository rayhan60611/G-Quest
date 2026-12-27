"""Reproduce the EXP02-05 report using saved aggregates only. Standard library."""
import hashlib
import json
from pathlib import Path
from statistics import mean, stdev

PIN = "860b1fa3ef2113ac44fb1792a7f6f9a7c8406129dd63cda0fa4a3a21b1aac94f"
DATA = Path(__file__).with_name("outer_results.json")
LABELS = ("Easy", "Medium", "Hard")
NAMES = ("Global", "Challenge", "Static", "LR-A", "LR-B", "RF-A-1", "RF-B-1",
         "Selected-A", "Selected-B", "Policy")
KEYS = ("macro", "balanced", "accuracy", "Medium_p", "Medium_r", "fpr")
PAIRS = (("LR-B", "LR-A"), ("RF-B-1", "RF-A-1"),
         ("Selected-A", "RF-A-1"), ("Selected-B", "RF-B-1"))


def from_counts(matrix):
    """Independent check of stored fold metrics and secondary pooled summary."""
    if len(matrix) != 3 or any(len(row)!=3 or min(row)<0 or not sum(row) for row in matrix):
        raise ValueError("Invalid confusion matrix")
    total = sum(map(sum, matrix))
    result = {"matrix": matrix, "accuracy": sum(matrix[i][i] for i in range(3))/total,
              "fpr": (matrix[0][2]+matrix[1][2])/(total-sum(matrix[2]))}
    for i, label in enumerate(LABELS):
        tp = matrix[i][i]
        actual = sum(matrix[i])
        positive = sum(row[i] for row in matrix)
        result[label+"_p"] = tp/positive if positive else 0
        result[label+"_r"] = tp/actual
        result[label+"_f1"] = 2*tp/(actual+positive)
    result["macro"] = mean(result[c+"_f1"] for c in LABELS)
    result["balanced"] = mean(result[c+"_r"] for c in LABELS)
    return result


def pooled(folds):
    return {k: from_counts([[sum(f["metrics"][k]["matrix"][i][j] for f in folds)
                             for j in range(3)] for i in range(3)]) for k in NAMES}


def load(path=DATA):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != PIN:
        raise ValueError("Aggregate checksum mismatch")
    record = json.loads(data)
    folds = record["folds"]
    if (len(folds)!=5 or record["coverage"] != dict.fromkeys(NAMES,613)
            or sum(f["groups"] for f in folds)!=108
            or [sum(ns) for ns in zip(*(f["ratings"] for f in folds))] != [318,215,80]):
        raise ValueError("Coverage mismatch")
    for f in folds:
        for name in NAMES:
            s = f["metrics"][name]
            counts = s["matrix"]
            if list(map(sum,counts)) != f["ratings"] or any(
                    abs(s[k]-v)>1e-12 for k,v in from_counts(counts).items() if k!="matrix"):
                raise ValueError("Inconsistent aggregate")
            for alias, source in f["assignments"].items():
                if source == f["assignments"][name] and f["metrics"][alias] != s:
                    raise ValueError("Inconsistent prediction reuse")
    return folds


def table(head, rows):
    print("| " + " | ".join(head) + " |")
    print("|" + "---|" * len(head))
    for row in rows:
        print("| " + " | ".join(map(str,row)) + " |")
    print()


def comparisons(folds):
    scores = [f["metrics"] for f in folds]
    pairs = {}
    for a,b in PAIRS:
        pairs[f"{a} − {b}"] = [{k: s[a][k]-s[b][k] for k in s[a] if k!="matrix"} for s in scores]
    return pairs


def summary(series):
    def stat(rows, key):
        v = [r[key] for r in rows]
        return f"{mean(v):.4f} ± {stdev(v):.4f}"
    table(["Procedure","Macro F1","Balanced accuracy","Accuracy","Medium precision","Medium recall","Hard FPR"],
          [[k,*(stat(rows,key) for key in KEYS)] for k,rows in series.items()])
    for c in LABELS:
        table(["Procedure",c+" precision",c+" recall",c+" F1"],
              [[k,*(stat(rows,c+suffix) for suffix in ("_p","_r","_f1"))] for k,rows in series.items()])


def details(scores):
    rows = []
    for name in NAMES:
        s = scores[name]
        triples = ["/".join(f"{s[c+suffix]:.4f}" for c in LABELS) for suffix in ("_p","_r","_f1")]
        matrix = " · ".join("/".join(map(str,row)) for row in s["matrix"])
        rows.append([name,*(f"{s[k]:.4f}" for k in ("macro","balanced","accuracy","fpr")),
                     *triples,matrix])
    table(["Procedure","Macro F1","Bal. acc.","Accuracy","Hard FPR","Precision","Recall","F1","Matrix"],rows)


def main():
    folds = load()
    print("""# EXP02-05 · Frozen outer cross-validation

**Context had mixed effects.** Relative to A, the 39-predictor B representation increased fixed-forest mean Macro F1 and reduced logistic mean Macro F1. For the forest, Medium precision rose while recall fell. The locked weighting procedures increased Medium recall but reduced precision, balanced accuracy and Macro F1 versus their fixed forests. Each changed weights in just one fold. The policy used the inner decisions unchanged.

These are exploratory results on an overlapping survey cohort. The five training sets overlap. Fold standard deviations describe variation, not independent replications or confidence intervals. The unit of grouping is a submission. Distinct people cannot be confirmed. No new model selection, independent external validation or production approval follows.

## Design and verification

[Protocol](PROTOCOL.md) · [Feature contract](FEATURES.md) · [Inner decisions](INNER_RESULTS.md)

The five outer folds covered 108 contributing submissions and 613 ratings exactly once per procedure (318 Easy, 215 Medium, 80 Hard). The 41 non-target ratings remained excluded. A uses 17 baseline predictors and B adds 22 challenge-specific columns. R projected each partition separately. The fixed log1p transforms retain the unusual meal capacity of 100. No fitted scaling, resampling or new tuning was used.

Global and Challenge are fitting-only modes. Challenge falls back to Global if needed. Static is the frozen catalogue. LR is balanced logistic regression. RF-A-1 and RF-B-1 use balanced forests. Selected-A and Selected-B apply each iteration's locked Medium multiplier. Policy reuses the preferred procedure's predictions. Accuracy and Macro F1 can diverge under class imbalance. Hard FPR is the proportion of non-Hard ratings predicted Hard.

## Allocation and locked choices

Counts separated by slashes follow Easy, Medium, Hard. A submission may support multiple classes.
""")
    rows = []
    for i,f in enumerate(folds,1):
        a = f["assignments"]
        rows.append([i,108-f["groups"],f["groups"],sum(f["ratings"]),
                     "/".join(map(str,f["ratings"])), "/".join(map(str,f["support"])),
                     a["Selected-A"],a["Selected-B"],a["Policy"]])
    table(["Fold","Train groups","Test groups","Test ratings","Ratings by class",
           "Test groups by class","Selected A","Selected B","Policy"],rows)
    print("## Primary comparison · equal-fold mean ± sample SD\n")
    summary({name:[f["metrics"][name] for f in folds] for name in NAMES})
    print("## Paired differences · left minus right\n\nDifferences use unrounded scores within each fold. Positive Hard FPR differences indicate more false positives.\n")
    pairs = comparisons(folds)
    summary(pairs)
    table(["Contrast","Fold","Macro F1","Bal. acc.","Accuracy","Medium P","Medium R","Hard FPR"],
          [[k,i,*(f"{row[key]:+.4f}" for key in KEYS)] for k,rr in pairs.items()
           for i,row in enumerate(rr,1)])
    print("""## Fold metrics and confusion matrices

Precision, recall and F1 triples follow Easy, Medium, Hard. Matrices separate actual rows by dots and predicted columns by slashes in the same order. Undefined precision or F1 is zero.
""")
    for i,f in enumerate(folds,1):
        print(f"### Fold {i}\n")
        details(f["metrics"])
    print("## Secondary pooled out-of-fold metrics\n\nComputed from sums of the five confusion matrices per procedure.\n")
    details(pooled(folds))
    print(f"""## Reporting without re-evaluation

Run `python3 -B -m ml.experiments.exp02.outer_report` from the repository root. This command checks outer_results.json against SHA-256 `{PIN}`, verifies all 50 fold summaries and reads only aggregate counts and metrics. No survey, model, R process or private membership data is required. Do not rerun outer.py. The exclusive private results directory and the published aggregate guard against repeat execution.""")


if __name__ == "__main__":
    main()
