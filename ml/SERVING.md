# GreenQuest ML serving and release readiness

## Phase 24D decision — keep production inference disabled

| Milestone | Evidence and scope |
|---|---|
| Real-world training and evaluation completed | [EXP01 results](experiments/exp01/RESULTS.md) record the participant-isolated comparison of perceived difficulty models. |
| Hybrid integration verified with mocks | Invented V2 profiles, mock transport, SQLite and an in-process FastAPI test client verified the contract and client workflow. |
| Academic cloud inference verified | [Phase 26D](experiments/exp01/RENDER.md) verified the trained Random Forest on Render. All six fictional probability triples matched local inference exactly. |
| Academic Android-to-Render inference verified | [Physical device verification](../internal/exp01/README.md) on 26 December 2026 confirmed all six fictional cases matched local probabilities at four-decimal display precision. |
| Production release unapproved | The mobile inference decision is null and both server release registries are unset. Keep the offline rule engine active. |

### What EXP01 established

The [frozen protocol](experiments/exp01/PROTOCOL.md) covered six seven-day challenge categories.
Of 624 German-cohort ratings, 583 from 103 people carried supervised labels.
The remaining 41 stayed outside fitting and scoring. Training used 82 people
and the single holdout used 21 people (116 ratings). Three grouped validation
folds favored Random Forest with `max_depth=4` and `class_weight=balanced`
(mean Macro F1 0.4066) over balanced Logistic Regression (0.4018).

The forest passed the preliminary criteria. Holdout Macro F1 was 0.4161,
above global majority 0.2197 and challenge majority 0.3143. Balanced accuracy
was 0.4934, above one third, with positive recall for every class. The static
catalogue scored 0.3306 Macro F1. Logistic Regression scored 0.4278 on holdout.
Preserve the validation choice and keep the holdout closed.

Only 6 of 42 Medium ratings were recognized. Of 38 Hard predictions, 26 were
false positives. Only 12 people supplied Hard test ratings. Class imbalance,
repeated ratings and limited subgroup support constrain generalization.
These labels describe perceived effort. They provide no direct evidence of
eligibility, daily action difficulty, ranking benefit or actual completion.

### What the hybrid checks established

The standalone presenter on a POCO (Android 11, MIUI 12.5.6) displayed
unavailable with an incorrect token on Wi-Fi and with Wi-Fi disabled.
Backgrounding cleared the token. Ending the session exited the app, and
reopening restored neither token nor result. The display comparison does
not establish full-precision Android agreement.

Personalized production inference remains disabled. The GreenQuest batch client sends structured inputs. Python builds the 17 columns
(six category indicators, one scaled time value, four time states and six habit
states). Shared invented cases checked all six IDs and Easy, Medium, Hard
ordering. FastAPI validation used a mock predictor. The API accepts zero and
missing time, while mobile eligibility requires sufficient positive time.

Local rules determine eligibility and retain priority for preferences, novelty
and completion history. Only a complete matching prediction set can break
remaining ties. Daily effort assignment stays local. A saved round can be
reordered without replacing its variants. Mock tests covered offline operation,
full and partial cache hits, expiry, cancellation, late responses, malformed
batches, HTTP 422/503 and timeout. A failed partial refresh restored local
ordering and preserved completion records and points across a simulated restart.

### Academic service boundary

On 26 December 2026 the team verified authenticated health and single-case
predictions for `exp01-rf-research-v1`. The academic service requires a bearer
token. The single-case endpoint accepts only six fixed fictional requests.
The separate [hybrid endpoint](../internal/hybrid/README.md) accepts one fictional
scenario ID. Requests are manual with no background polling. The local forest
runs on the presenter’s laptop for verification and backup. It is absent from
the production Android app. [EXP02](experiments/exp02/SUMMARY.md) remains exploratory.

The standalone presenter on a POCO (Android 11, MIUI 12.5.6) displayed
unavailable with an incorrect token on Wi-Fi and with Wi-Fi disabled.
Backgrounding cleared the token. Ending the session exited the app, and
reopening restored neither token nor result. The display comparison does
not establish full-precision Android agreement.

Personalized production inference remains disabled. The GreenQuest batch client sends
a candidates batch without a bearer token. Do not point it at this service
or grant production approval for a demonstration. Cloud parity establishes
serving correctness for these examples only. It adds no accuracy evidence.

### Authorization and next release review

The reviewed build decision in `lib/inferenceApproval.ts` is separate from
research collection and server model approval. Before cache lookup or sending,
the difficulty client requires a current, unrevoked decision matching purpose,
HTTPS origin, permitted candidate fields, objective, schema, feature layout,
model, notice and validity window. Session consent and an explicit foreground
action are also required. Build settings alone cannot grant access. Test
module replacements and invented fixtures are confined to tests.

Before reconsidering release, require these independent checks.

1. Approve the instrument, consent and withdrawal process, blank semantics and
   mapping to eligible users. Freeze the candidate configuration and analysis
   plan before recruiting a fresh cohort. Predefine sample size using precision
   targets for independent respondents per class and relevant subgroup.
2. Evaluate once on unseen participants. Prespecify minimum Macro F1 gains over
   both majority baselines, balanced accuracy, minimum Medium recall and maximum
   Hard false-positive rate. Report class support, precision, recall and
   participant-level uncertainty. Validate unsupported habit states or retain
   local fallback for those cases. Separately compare actual tie changes and
   participant-rated relevance against rules alone. No numerical release
   thresholds have been approved.
3. Require the independent release review below for any separately authorized
   private candidate. Under controlled approval, verify the exact bundle,
   startup checks, probability parity and failure recovery through the service
   and an internal device build before rollout. Keep release gates intact.
4. Review server access control, transport, logging, retention, revocation and
   rollback. Client checks depend on device time and the installed build.
   They cannot authenticate other callers or remotely revoke older builds.
   Require a separate reviewed mobile decision before any participant traffic.

## Local checks

Use CPython 3.12.7 in an isolated environment. From the repository root run

```sh
python -m pip install -r ml/requirements-api.txt
python -B -m unittest discover -s ml
python -m uvicorn ml.api:app --no-access-log
```

GET /health returns HTTP 200 for liveness, with status unavailable or ready,
schema_version and nullable model_version. Check status before routing traffic.
POST /api/recommendations accepts a single candidate or the batch described below.
Eligibility is enforced by the client. This example illustrates the API boundary.

```json
{"version":"gquest.difficulty.v1-draft","challenge_id":"energy-saver","available_minutes_day":{"state":"answered","value":0},"corresponding_habit":{"state":"unknown","value":null}}
```

Illustrative test double response

```json
{"challenge_id":"energy-saver","probabilities":{"Easy":0.5,"Medium":0.3,"Hard":0.2},"schema_version":"gquest.difficulty.v1-draft","model_version":"test"}
```

These are perceived difficulty classes. Eligibility and ranking stay upstream.
Invalid requests receive a generic 422. Unavailable models or inference errors
return 503. The app stores no bodies and accepts no identity fields. Keep
client identifiers out of URLs and headers. Review proxy logs, access control,
TLS and rate limiting before exposing the service. No background requests.

## Release boundary

1. Keep ml.artifacts.APPROVED unset until the mapping and survey protocol
   are approved, independent participant counts and class coverage meet
   documented study criteria and held-out evaluation meets agreed thresholds.
   No numerical acceptance thresholds have been approved. A reviewer must
   verify provenance and evidence outside the service. Never approve a fixture.
2. Offline, use export_bundle on a final refit, with a unique version and
   truthful source. It returns private skops bytes. Never commit model files.
   Review the exact bytes and SHA-256 independently. A digest identifies bytes
   and cannot prove real-data provenance. Bind the reviewed digest, version,
   source and all four decisions in a code-reviewed Release in ml/artifacts.py.
   The bundle cannot approve itself. A revised contract requires compatibility
   review and updated version pins before release.
3. Provision a private local binary file (maximum 64 MiB) at GQUEST_MODEL_PATH.
   Startup checks authorization and digest before parsing, rejects unexpected
   types, checks runtime, schema, feature layout and classes, and probes the
   six candidate IDs. Use only a trusted build pipeline. Never load arbitrary
   files, pickle or joblib uploads. Restart to change the artifact.

## Production Render preparation only

The root render.yaml follows the [Render FastAPI guide](https://render.com/docs/deploy-fastapi)
and [Blueprint specification](https://render.com/docs/blueprint-spec). Automatic
deploys are off. Creating a service can trigger its first build, so wait for
explicit deployment approval. Select the reviewed branch. Arrange a private
binary mount at /var/data/greenquest.skops or override GQUEST_MODEL_PATH to
a provisioned path. The blueprint provisions no storage. Without the file
and matching approval the process starts unavailable. Keep one worker,
verify health status and use a controlled smoke request after authorization.
Do not enable keep-alive jobs. Recheck pinned dependencies and platform support
before any launch.

## Phase 21 optional Android batch

The same POST also accepts an object with a candidates array of one to six
unique InferenceRequest objects. Each candidate uses the single-request shape
above. Success returns a JSON array of Prediction objects in request order.
Duplicates or invalid items fail the whole request with 422. Unavailability
or any prediction failure returns 503 without partial scores.

The Android feature defaults off. A future reviewed build needs
EXPO_PUBLIC_ONLINE_RECOMMENDATIONS=true, EXPO_PUBLIC_RECOMMENDATION_ORIGIN
(an approved HTTPS origin without a trailing slash) and
EXPO_PUBLIC_RECOMMENDATION_MODEL (exact approved release version). These are
public build settings. Never put secrets in them. No health probes or retries.

On Explore the session switch grants permission separately from research.
Only the request button sends candidate IDs, minutes, corresponding habit states
and schema version. A configurable 90-second deadline covers a cold start. Local eligibility,
history, preferences and novelty precede the predicted class tie-breaker
(Easy, Medium, Hard, with equal probabilities resolved in that order).
Local time and ID order resolve remaining ties. Catalogue difficulty, participation
and progress are unchanged. The daily round contains up to three actions. Turning off
permission restores rules. Consent remains in memory only.

## Phase 22 cache and efficiency checks

Each explicit request recomputes eligibility before reading the SQLite cache. Cache
rows contain a challenge ID, SHA-256 of the candidate and authorization context, schema,
feature and model versions, expiry and three validated probabilities.
This fingerprint is a lookup key, not anonymization. Small answer domains
can be guessed. Only missing candidates are sent. Known-offline misses use
the local deck. Navigation, timers and foregrounding never fetch predictions.

Set EXPO_PUBLIC_PREDICTION_CACHE_TTL_MS (default 604800000) and
EXPO_PUBLIC_PREDICTION_TIMEOUT_MS (default 90000) in the build. Values
outside the positive signed 32-bit timer range revert to defaults. Expiry
is absolute, capped by authorization expiry and never extended on hit. Old rows are pruned on database open
or lookup. Version mismatches are removed at lookup. Saving a change to
minutes or habit answers clears predictions in the assessment transaction.
Opt-out and reset clear the cache. Restart always requires fresh session
permission and a new explicit request, even for cached results.

For local testing, getOnlineEfficiency() in store/useRecommendations returns
process-only totals for attempted requests, candidate hits, JSON request body
bytes, cumulative network latency in milliseconds (through JSON decoding
or abort), and fallback count. Deliberate cancellations are not fallbacks.
No metrics are sent or stored in SQLite. Rebuild the app with Expo Network
and Crypto before on-device checks.
