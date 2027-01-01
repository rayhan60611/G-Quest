# GreenQuest · Final ML assessment and hybrid strategy

**Keep eligibility and offline recommendations under local rule control. Keep the EXP01 cloud demonstration unchanged and retain EXP02 as exploratory research. Production inference remains unauthorized.**

The final survey has 111 consented responses. No further survey collection is planned. R prepared 613 supervised ratings from 108 contributing Germany submissions. The fourth challenge-specific input changed mean Macro F1 by +0.0113 for Random Forest and −0.0058 for logistic regression. Medium weighting recovered some Medium ratings while reducing precision and Macro F1. The locked procedure recognized 78 of 215 Medium ratings and 38 of 80 Hard ratings. [Results and confusion matrices](RESULTS.md) explain the trade-offs. Submission-grouped validation on a cohort overlapping EXP01 does not establish independent validation or recommendation quality.

## Responsibility and evidence

| Layer | Current implementation and checks | Boundary |
|---|---|---|
| Eligibility and safety | `src/services/recommender/ruleEngine.ts` removes duplicates and active, completed or skipped challenges. `lifestyleRules.ts` checks time and challenge-specific feasibility. For example, device maintenance requires independent ability. | A prediction cannot restore a rejected challenge, override safety constraints or create a new action. |
| Ranking and fallback | `lib/recommendations.ts` applies preference, novelty and completion history. A complete matching set of difficulty ranks can break remaining ties. Existing rounds retain their offered variants and effort. | Rules provide the initial and fallback order. ML must leave eligibility, participation, progress, points and catalogue labels intact. |
| Optional online client | `store/useRecommendations.ts` and `lib/onlineRecommendations.ts` require approval, session consent and an explicit foreground request. They check versioned cache entries and validate whole responses. Mock tests cover expiry, withdrawal, cancellation, timeout, malformed batches, server failure and offline misses. | Valid approved cached ranks can avoid transport. Without complete valid results, retain local ordering. No automatic prediction requests. |
| Academic inference | The [EXP01 presenter](../../../internal/exp01/README.md) verified authenticated Android-to-Render inference on six fixed fictional examples at four-decimal display precision. | The presenter displays probabilities independently of the app's ranking. Its single-case bearer endpoint does not accept the production client's candidate batches. |
| Release controls | `lib/inferenceApproval.ts` returns null. Both server approval registries remain unset. | A token, environment flag or research result cannot authorize personalized inference. |

Use the highest unrounded validated probability for the predicted class. Resolve exact ties in Easy, Medium, Hard order. Never force a class to satisfy a quota, balance the display or match an app preference. A model may predict the same label for every candidate. When scores are invalid or missing, show the rules-only order without inventing a prediction. Training weights were an experimental choice, never a post-processing instruction.

## Completed academic demonstration

The [browser presenter](../../../internal/hybrid/README.md) merged into main in PR #16. It uses one allowlisted fictional day, separate from the six Android examples. Local rules exclude six challenges and retain Plant-Based Meal, Energy Saver and Zero Food Waste in that order. The real EXP01 forest predicts Easy, Hard and Hard. The two lower-priority challenges tie on predicted class, so their order stays unchanged. Only the separate mock walkthrough illustrates a swap.

The team verified authenticated Render inference and exact hybrid API parity with local inference. The presenter tested rules-only, actual cloud and actual local browser modes and observed rules-only fallback on cloud failure. On 1 January 2027 the cloud retest succeeded with displayed probabilities matching local inference. These observations verify the demonstration only.

## Reading the results

Accuracy counts the fraction of ratings classified correctly. Balanced accuracy averages recall across the three classes. Macro F1 averages the three class F1 scores, each combining precision and recall. For example, the EXP02 global majority achieved 0.5188 mean accuracy but only 0.3333 balanced accuracy and 0.2277 Macro F1 because it never identified Medium or Hard. The locked procedure averaged 0.4666 accuracy, 0.4576 balanced accuracy and 0.4165 Macro F1.

The [EXP01 research forest](../exp01/RESULTS.md) already supports the narrow, verified teaching objective. EXP02 produced fold-specific comparisons without a production model, authorization or evidence that users benefit from the ranking. Replacing the demo on the basis of outer results would repurpose evaluation evidence for selection. The final survey closes this research phase. Any later production proposal would need separate evidence and governance review.
