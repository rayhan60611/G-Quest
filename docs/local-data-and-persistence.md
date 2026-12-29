# Local data and persistence (schema version 11)

App data is stored on the device in one SQLite database managed by `lib/database.ts`. The currently configured EAS `preview` build profile uploads nothing: the `preview` profile in `eas.json` sets `EXPO_PUBLIC_ONLINE_RECOMMENDATIONS` to `"false"`, so online recommendations are disabled. A future build that enables them can send a limited set of recommendation inputs to a configured HTTPS server, only after the user turns on the per-session "Allow online difficulty estimates" switch and presses "Request online matches". Consent for this is held in memory only. The request contains:

- the IDs of the candidate challenges for today,
- the available minutes per day,
- for each candidate, whether the corresponding habit was answered yes or no, or a state of withheld, unknown, skipped or untouched,
- schema and feature version labels.

It does not contain the profile, name, photo, GreenPoints, activity history or research identifiers. The server returns difficulty probabilities, which are cached locally in `prediction_cache`. The research rules are in [privacy-interactions.md](privacy-interactions.md).

## What is stored

| Data | Table or column | Notes |
| --- | --- | --- |
| Anonymous profile, onboarding flag, GreenPoints balance | `app_profile` | One row. The balance is derived from the ledger. |
| Lifestyle questionnaire (V2) | `app_profile.lifestyle_questionnaire_json` | Carbon inputs. The on-screen estimate is recomputed on load; saved estimates are kept separately in `impact_estimate` (see below). |
| Optional personal profile | `app_profile.user_name`, `user_age`, `user_sex`, `user_photo_data_uri` | Entered by the user on the Profile screen. Name up to 60 characters, age 1 to 120, sex from a fixed list, photo as a data URI. This is personal data. It is never part of a research export and reset deletes it. |
| Onboarding answers and progress | `app_profile.answers_json`, `assessment_step`, `onboarding_complete` | Early onboarding answers. |
| Older activity inputs | `activity_assessment` | Kept for the original activity screen. Weekly car km (0 to 1,000) and electricity kWh (0 to 10,000). |
| Challenge participation and progress | `participation`, `challenge_progress`, `activity_log` | One row per seven-day attempt. A challenge has at most one open attempt, which can continue across days, and a row is unique per challenge and acceptance date. Each stores its acceptance time (`joined_at`), seven-day `deadline_at` and, if it expired unfinished, `failed_at`. |
| GreenPoints ledger | `green_points_transaction` | One award per participation. Source of truth for the balance. |
| Daily recommendation rounds and skips | `recommendation_round`, `round_action` | Skips persist whether or not research is on. |
| Online prediction cache | `prediction_cache` | Derived data with an expiry. Cleared when the daily minutes or existing habits answers change, on reset, on an explicit cache clear, and when entries expire or no longer match the model and schema versions. |
| Research consent and events | `research_consent`, `research_opportunity`, `research_event` | Locked: the shipped build has no approved protocol. |
| Migration markers and backups | `app_meta` | Includes backups of legacy or malformed answers. |

## Seven-day challenge period

Every accepted challenge has a seven-day completion period. At acceptance, `participation.deadline_at` is stored as the acceptance time plus seven days (`lib/participation.ts`, `challengeDeadline`). Schema 9 adds `deadline_at` and `failed_at` to `participation` and backfills existing rows from their stored acceptance time. It also rebuilds `research_event` only to allow the new `failure` kind, keeping every row.

- **Evaluation.** `expireParticipations` (`lib/database.ts`) runs inside a transaction whenever app data is loaded (app launch), before a check-in, and through `evaluateChallengeDeadlines`. A challenge that is not completed and whose deadline has passed gets `failed_at` set, exactly once. The deadline instant itself counts as expired. A challenge is never failed before its deadline. If the app was closed or offline at the deadline, the failure is stored at the next evaluation. `failed_at` holds the evaluation time.
- **Final status and history.** `loadChallengeLifecycle` returns the acceptance time, deadline and outcome (open, completed or failed) of every challenge. Failure is stored whether or not research is on. No points are awarded or removed by a failure, and a completed challenge can never be failed.
- **After expiry.** Starting or checking in on an expired attempt is refused with "This challenge has expired", and the failure is kept. Accepting the challenge again is an immediate retry: it creates a new participation row, and the failed one stays as history.
- **Skip is different.** A skip is an explicit action on a recommendation and never leads to a failure. Failure applies only to an accepted challenge.
- **One attempt can span several days (schema 11).** A participation row is one seven-day attempt. It stays open until it is completed or fails, so check-ins on any day within the period count towards it, with no reset at midnight. Several check-ins on one local day are allowed. Each check-in is an `activity_log` row linked to the participation, which is the daily progress record. `participation_date` stays the acceptance date, and `completed_date` (schema 11) is the local day of completion.
- **Accepting.** An open attempt is reused on any day, so a second open attempt is never created (code check plus the `participation_one_open_attempt` trigger). A challenge completed today cannot be accepted again today. After a completion on an earlier day, a failure or an expiry, accepting creates a new attempt. One reward is paid per participation, on the day it is completed.
- **GQUEST-35 rules kept.** Daily repeat after a completion, one reward per participation, stale check-in protection (a check-in naming another participation is refused), the state order Joined, In Progress, Completed, and completed attempts kept as history. What changed is that an unfinished attempt is no longer replaced by a new row at midnight.
- **Legacy duplicates.** Databases written before schema 11 may hold several unfinished rows for one challenge. They are kept unchanged. Only the newest row of a challenge (by acceptance time) is its current attempt. Older unfinished rows keep their original deadlines, expire normally and cannot block a new attempt.

## Carbon estimate history (schema 10)

Each time a confirmed assessment is saved, `saveLifestyleQuestionnaire` also appends a finalised monthly estimate in the same transaction (`lib/impactEstimate.ts`). Saving an unchanged assessment adds nothing. An edit, or a calculation with different factors, appends a new row. Stored estimates are never rewritten, so they stay explainable after the emission-factor registry changes. The on-screen estimate is still derived from the saved answers (`store/useAppStore.ts`); the history is read with `loadCarbonEstimateHistory()` and is not yet shown in the UI.

Model: GQUEST-48 `ImpactEstimate` and `ImpactEstimateItem` as `impact_estimate` and `impact_estimate_item`. Extensions beyond that report, because it does not say how to keep unavailable categories or the factor context: `result_status`, `coverage`, `registry_version` and `calculation_context` (JSON: 52/12 conversion, household size and its answer state, confirmations, registry metadata) on the estimate; `answer_state`, `factor_id`, `factor_reference_year`, `factor_snapshot` (the full registry record), `item_status` and `exclusion_reason` on the item; `total_value`, `quantity`, `coefficient` and `calculated_value` may be NULL. Values are kg CO2e per average month. `profile_id` references `app_profile(id)` because the app has one local profile. Every estimate has one item per activity (car, bus, train, electricity), so an excluded category is recorded with its answer state (answered, unknown, skipped, untouched) and reason, never as zero.

Integrity is enforced by SQLite triggers: an estimate is created as `calculating` and can only become `final` when it has all four items and its total, coverage and result status match them. A final estimate and its items cannot then be changed, added to or removed individually. Deleting the estimate, the profile row or a reset removes them by cascade. Existing users get no history until their next assessment save. The factors in the registry are provisional (technical review) and are not approved production factors.

## Relationship with the GQUEST-48 design

GQUEST-48 is a proposed design pending team review. The implemented storage differs from it: one `app_profile` row holds the anonymous identity, optional profile and JSON questionnaire, instead of separate AnonymousProfile and LifestyleAnswer tables, and challenges come from a static catalogue, not a table. The GreenPoints transaction matches the design. Participation has additional fields for the seven-day attempt (`deadline_at`, `failed_at`, `completed_date`), and the activity log uses different fields. Impact estimates are implemented with the extensions listed under "Carbon estimate history" above.

## Write validation

Storage refuses invalid writes itself, not only the screens: an incomplete or out-of-range profile (`saveUserProfile`), assessment progress outside steps 0 to 3 or with non-text answers (`saveAssessment`), weekly activity amounts that are negative, not finite or above the limits (`saveActivityAssessment`), an invalid questionnaire (`saveLifestyleQuestionnaire`), unknown, unjoined, completed or expired challenge and round operations. A refused write leaves existing data unchanged. Duplicates are prevented by database constraints (one open attempt per challenge, enforced by a trigger, with a new attempt allowed only after completion, failure or expiry and not on the day the challenge was completed; one participation per challenge and acceptance date; one award per participation; one event of each kind per research opportunity).

## Removing your data

Open Profile, then "Privacy and data". "Delete all local app data" removes everything described above and creates a new anonymous identity. "Withdraw and delete research data" appears only when research logging exists in the build and removes the research rows only. Uninstalling the app also removes the database. Exported research files, device backups and original photos must be deleted separately.

## Versioning and migration

The schema version is `PRAGMA user_version`. `prepareDatabase` upgrades one step at a time (v1 to v11). Each step runs inside its own transaction. A database written by a newer app version is refused. Version 6 added the research tables, 7 the prediction cache, 8 the recommendation rounds, 9 the challenge deadline and failure columns, 10 the carbon estimate tables and integrity triggers, and 11 `participation.completed_date` plus the open-attempt trigger (backfilled from `participation_date` for completed rows, with no other row changed). Builds before schema 11 refuse a schema 11 database, so do not downgrade the app after upgrading. Legacy AsyncStorage data is imported once, after which a marker prevents re-import.

## Reset ("Delete all local app data")

`resetLocalData` first removes the obsolete AsyncStorage entry and aborts if that fails. It then deletes, in one transaction, in this order:

1. `prediction_cache`
2. `research_event`, `research_opportunity`, `research_consent`
3. `activity_log`, `green_points_transaction`
4. `round_action`, `recommendation_round`
5. `participation`, `challenge_progress`, `activity_assessment`
6. `app_meta`, `app_profile`

It then recreates an empty profile with a new anonymous name and avatar and restores the migration marker. `round_action.participation_id` references `participation` without a cascade, so rounds must be deleted before participation. Foreign keys are on. If any statement fails the transaction rolls back and nothing is lost. The store (`resetDevice`) then reloads state, switches research off, invalidates in-flight exposures and clears skips.

## Limits

- No app-level encryption and no guaranteed forensic erasure.
- Reset cannot remove exported research files, device backups, original photos or third-party copies. The Android build sets `allowBackup: false`.
- Restart persistence and reset are covered by Node tests only. They have not been verified on an Android device.

## Tests

`lib/dataPersistence.test.mjs` covers restart persistence, ledger equals balance, duplicate and invalid writes, reset of every table (including joined round actions, prediction cache and research rows) and rollback of a failed reset. `lib/dataWrites.test.mjs` covers invalid and duplicate writes for each write function and exact questionnaire persistence across a restart. `lib/challengeDeadline.test.mjs` and `lib/challengeDeadlineResearch.test.mjs` cover the seven-day lifecycle, the schema 8 to 9 upgrade and the failure event. `lib/resetStore.test.mjs` covers the app store's `resetDevice` with a new anonymous identity. `lib/database.test.mjs` covers the migration ladder. `lib/researchSkip.test.mjs` and `lib/research.test.mjs` cover research logging. `lib/impactEstimate.test.mjs` covers estimate persistence, restart, registry changes, integrity triggers, the schema 9 to 10 migration and its rollback, reset and foreign keys. `lib/gquest24.test.mjs` covers the GQUEST-24 worked examples. `lib/multiDayAttempt.test.mjs` and `lib/multiDayResearch.test.mjs` cover multi-day attempts, retries, legacy duplicates, the schema 10 to 11 migration and rollback, and research event order across days.
