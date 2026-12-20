# Phase 20 serving readiness

No model or release is approved. No deployment has been performed.

## Local checks

Use CPython 3.12.7 in an isolated environment. From the repository root run

```sh
python -m pip install -r ml/requirements-api.txt
python -B -m unittest discover -s ml
python -m uvicorn ml.api:app --no-access-log
```

GET /health returns HTTP 200 for liveness, with status unavailable or ready,
schema_version and nullable model_version. Check status before routing traffic.
POST /api/recommendations accepts one already eligible candidate per call.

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

## Render preparation only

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
and progress are unchanged. Only the first three results appear. Turning off
permission restores rules. Consent remains in memory only.

## Phase 22 cache and efficiency checks

Each explicit request recomputes eligibility before reading SQLite v7. Cache
rows contain a challenge ID, SHA-256 of that canonical candidate, schema,
feature and model versions, expiry and three validated probabilities.
This fingerprint is a lookup key, not anonymization. Small answer domains
can be guessed. Only missing candidates are sent. Known-offline misses use
the local deck. Navigation, timers and foregrounding never fetch predictions.

Set EXPO_PUBLIC_PREDICTION_CACHE_TTL_MS (default 604800000) and
EXPO_PUBLIC_PREDICTION_TIMEOUT_MS (default 90000) in the build. Values
outside the positive signed 32-bit timer range revert to defaults. Expiry
is absolute and never extended on hit. Old rows are pruned on database open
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
