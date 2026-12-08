# GreenQuest Points and Rewards (GQUEST-34)

> **Status:** Draft for team review. Branch `Task34-(-Implement-reward-system)`, which includes `main` after the GQUEST-35 merge (`4c5e1ce`, also on `origin/main`).
> **Related work:** GQUEST-35 (challenge progress tracking, [PR #1](https://github.com/rayhan60611/G-Quest/pull/1)) is **merged into `main`**.
> **Scope:** How GreenPoints are earned, stored, protected against duplicate awards and shown in the UI.

GreenPoints reward **self-reported participation**. They are not a measure of verified or avoided emissions (see [`carbon-estimation.md`](carbon-estimation.md)).

## How to read this document

Each rule is marked with where it comes from:

| Marker | Meaning |
| :--- | :--- |
| **Implemented** | In the code on this branch and used by the app. |
| **Implemented, not integrated** | GQUEST-34 code that exists and is tested, but no screen, store action or database function uses it yet. |
| **Pending** | Planned for GQUEST-34 and not built yet. |
| **Needs team confirmation** | Not confirmed by any document or code in the repository. Do not treat it as agreed. |

The task brief refers to agreed **GQUEST-32** participation rules and a **GQUEST-33** challenge catalog. Neither document is in the repository. The only mention of GQUEST-32 is the header comment of [`lib/participation.ts`](../lib/participation.ts) ("GQUEST-32 / GQUEST-48"). This document describes what the merged code does. Where a rule's agreement can't be confirmed from the repository, it is marked as needing confirmation.

---

## 1. Challenge catalog and GreenPoints values

**Implemented.** Source: [`lib/challenges.ts`](../lib/challenges.ts) on the merged branch.

The catalog has **9 challenges**.

| # | ID | Title | Category | Target (check-ins) | Duration (days) | Difficulty | Starter | GreenPoints |
| :-- | :--- | :--- | :--- | :--- | :-- | :--- | :-- | --: |
| 1 | `car-free-commute` | Green Commute | Mobility | **1 trip** | 7 | Easy | Yes | **30** |
| 2 | `public-transport-day` | Public Transport Day | Mobility | 1 journey | 7 | Easy | Yes | **20** |
| 3 | `plant-based-meal` | Plant-Based Meal | Food | 1 meal | 7 | Easy | Yes | **15** |
| 4 | `zero-food-waste` | Zero Food Waste | Food | 1 day | 7 | Medium | No | **20** |
| 5 | `energy-saver` | Energy Saver | Energy | 1 day | 7 | Easy | Yes | **15** |
| 6 | `thermostat-trim` | Smart Heating Trim | Energy | 3 days | 7 | Easy | No | **25** |
| 7 | `device-longevity` | Device Longevity | Energy | 1 action | 7 | Medium | No | **15** |
| 8 | `reusable-kit` | Zero Single-Use Kit | Waste | 3 days | 7 | Easy | Yes | **20** |
| 9 | `garden-composting` | Home Garden Compost | Waste | 2 batches | 7 | Medium | No | **25** |

Completing every challenge once earns **185 GreenPoints**. Under daily repeatability (section 4), each challenge can earn its points again on another day.

**Green Commute changed with GQUEST-35.** Its target went from 3 trips to **1 trip**, and its description now reads "Log one cycling trip…". Its reward stays at 30. PR #1's test suite pins this value ("Green Commute needs one check-in and awards its approved 30 points").

> **Needs team confirmation:**
> - **A 10th challenge.** The GQUEST-34 brief refers to 10 challenges, but only 9 exist in code and in the README. Confirm whether a 10th challenge and its GreenPoints value were agreed in GQUEST-33. Until then, nothing in the app awards points for it.
> - **Whether these values are the agreed ones.** No catalog document records approval. The word "approved" in PR #1's test is the only reference.

**Implemented, not integrated:** `validateRewardCatalog` in [`lib/points.ts`](../lib/points.ts) checks that every `greenPoints` value is a positive whole number. All 9 current challenges pass in the tests, but the app does not call it at runtime.

---

## 2. Challenge states

**Implemented (GQUEST-35).** Sources: [`lib/participation.ts`](../lib/participation.ts) and [`lib/database.ts`](../lib/database.ts).

```text
Available  →  Joined  →  In Progress  →  Completed
            (join)     (Start quest)    (final check-in)
```

- A **participation** is one challenge on one local calendar day, stored in the `participation` table (`UNIQUE (challenge_id, participation_date)`).
- **Available** is never stored: it means there is no participation for today.
- **Joined**, **In Progress** and **Completed** are stored, with a database `CHECK` on the value.
- Only these transitions are allowed (`canTransition`):
  - a challenge cannot jump from Joined to Completed;
  - nothing leaves Completed.
- **Joining** (`setActiveChallenge`) creates today's participation as Joined, or reuses it. It refuses one already completed today: "This challenge has already been completed today."
- **Starting** (`startChallenge`, the "Start quest" button) moves Joined to In Progress.
- **Check-ins** (`recordChallengeActivity`) are accepted only while In Progress. Otherwise they fail with "Start this challenge before logging an activity."

---

## 3. When points are awarded

| Action | Awards points? | Source (implemented) |
| :--- | :--- | :--- |
| Joining a challenge | **No** | `setActiveChallenge` |
| Starting a challenge (Joined → In Progress) | **No** | `startChallenge` ("No points are awarded") |
| A check-in that does not reach the target | **No** | `applyCheckIn` returns `pointsToAward: 0` |
| The check-in that reaches the target | **Yes, the challenge's full `greenPoints`, once per participation** | `applyCheckIn` and `recordChallengeActivity` |
| Further check-ins on a Completed participation | **No** | `applyCheckIn` returns `already-completed`, and the check-in is not logged |

There are no partial points, bonuses, streaks, levels or XP.

> **Needs team confirmation:** the design files in `requirements/` show "XP", "LEVEL 03" and "620 XP". Nothing in the code or in the GQUEST-34 acceptance criteria implements levels or XP. Confirm that the app should keep using "GreenPoints" without levels.

---

## 4. Self-reported completion and repeatability

**Self-reported (implemented).** Check-ins are a user tapping "Log self-reported check-in". The app does not verify the action, and the UI and README say so.

**Daily repeatability (implemented, GQUEST-35).**
- A completed challenge becomes **Available again on the next local calendar day** (`resolveTodayStatus`).
- Joining it then creates a **new participation**, so each challenge can award its points **once per challenge per local day**.
- Earlier participations stay in the database as history.
- An unfinished Joined or In Progress participation from an earlier day is **not carried over**: the challenge shows as Available, and the earlier progress does not count towards today.
- The Home screen's "Completed" count counts every completed participation, including repeats on different days.

> **Needs team confirmation:**
> - **Who agreed daily repeatability.** It is implemented, but the brief attributes the rule to GQUEST-32, which is not in the repository.
> - **Multi-day challenges under a daily reset.** Smart Heating Trim (3 days), Zero Single-Use Kit (3 days) and Home Garden Compost (2 batches) all have a 7-day `durationDays`, which the code does not use. Under the daily reset they can only be completed with several check-ins **on the same day**, and progress spread over several days is lost at midnight. Decide whether these targets, `durationDays`, or the reset rule should change.
> - **Midnight rollover.** Joining just before midnight and checking in just after fails with "Join this challenge before logging an activity", because the database looks up today's participation. Confirm the intended behaviour.

---

## 5. Duplicate award prevention

### Protection on the merged branch (implemented)

| Protection | Where |
| :--- | :--- |
| A participation that is already Completed accepts no further check-ins and awards nothing | `applyCheckIn` |
| The progress UPDATE only applies if status and count are unchanged since they were read; otherwise nothing is logged or awarded | `recordChallengeActivity` (`update.changes !== 1`) |
| `green_points_transaction.participation_id` is `UNIQUE`: at most one award per participation, enforced by the database | Schema (migration to version 4) |
| The ledger row, the `green_points` increase, the activity log row and the participation update are written in one transaction | `recordChallengeActivity` |
| Join, start and check-in run one at a time in the app | `runExclusive` in [`store/useAppStore.ts`](../store/useAppStore.ts) |
| A challenge completed today cannot be joined again today | `setActiveChallenge` / `planJoin` |

### Known gaps (pending)

1. **No event-level idempotency.** A check-in has no unique ID. If a check-in is saved but the app never receives the result (for example, the app closes), a retry counts as a **second check-in**. The completion award itself is protected. But on a challenge with a target above 1 (Smart Heating Trim, Zero Single-Use Kit, Home Garden Compost), an extra check-in can complete it early and pay out for an action that never happened.
2. **The check-in button isn't disabled while saving.** `app/active.tsx` has no saving state. A double tap sends two check-ins; `runExclusive` runs them one after the other, and both count. The UI guidelines require "Disable submit CTA (`disabled={saving}`) to prevent duplicate submissions".
3. **The queue only covers the store.** `runExclusive` lives in the Zustand store. The database functions still use `withTransactionAsync`, which the expo-sqlite SDK 58 docs describe as non-exclusive ("can be interrupted by other async queries"). Database writes from outside those three store actions are not queued.

### Requirement: event-level idempotency (pending)

Every check-in attempt carries a unique **event ID**:
- The ID is created once per tap.
- The same ID is reused when that attempt is retried.
- It is stored with a `UNIQUE` constraint.
- An event ID that was already processed returns the original result and writes nothing.

**Implemented, not integrated** building blocks in [`lib/points.ts`](../lib/points.ts):

- `createCheckInEventId(randomUUID?)` uses a supplied generator, otherwise the standard `crypto.randomUUID()`, otherwise a fallback `evt-<time>-<sequence>-<random>` ID. The fallback is unique for duplicate detection on one device but **not cryptographically random**.
- `hasProcessedEvent(processedIds, eventId)` works with an array or any `ReadonlySet`.

**Pending:**
- a database migration adding `activity_log.client_event_id` with a `UNIQUE` index;
- an event ID parameter on `recordChallengeActivity` and on the store's `logActivity`;
- a saving state and one event ID per attempt in `app/active.tsx`.

> **Needs team confirmation:** Expo's documented cross-platform UUID API is `expo-crypto`'s `randomUUID()`. It is not installed. Decide whether to add it (with `npx expo install expo-crypto`) or keep the fallback on devices without `crypto.randomUUID`.

---

## 6. Points transaction ledger and balance reconciliation

### Where points are recorded (implemented)

| Record | Contents |
| :--- | :--- |
| `app_profile.green_points` | The running total. The app loads and displays this value. |
| `green_points_transaction` | **The ledger:** one row per completed participation (`transaction_id`, `participation_id` UNIQUE, `points`, `reason`, `awarded_at`). It is written in the same transaction as the award. |
| `participation.awarded_points` | Points awarded for that participation. |
| `activity_log.points_awarded` | Points on the check-in that completed a participation (0 otherwise). |
| `challenge_progress` | The pre-GQUEST-35 table. It is copied into `participation` by the migration, then left in place and no longer used. |

**The ledger is written but never read.** `loadPersistedAppData` reads only `green_points` for the total. No code compares the total with the ledger.

### Ledger type and functions (implemented, not integrated)

- `PointsTransaction` in [`lib/points.ts`](../lib/points.ts) matches the `green_points_transaction` columns.
- `sumLedger(entries)` adds up all awards. An empty ledger gives 0. A non-positive, fractional or non-numeric amount throws and names the entry's position. A total beyond the safe integer range throws.
- `reconcileBalance(storedTotal, entries)` returns `{ consistent, expectedTotal, storedTotal, drift }`, where `drift = storedTotal − expectedTotal`.
  - A positive drift means the stored total is too high.
  - Zero is a valid stored total.
  - Negative, fractional, non-numeric or unsafe stored totals throw.
  - It only **reports**: it changes nothing.

### Pending

- Load the ledger at startup and run `reconcileBalance`.
- Decide what happens when the total and the ledger disagree.
- Hold the points history in the store for the UI.

### Migrated awards

When an existing install upgrades, the version 4 migration:
- copies each old `challenge_progress` row into `participation`;
- writes a ledger row ("Migrated completion") for each completed row that had points;
- does **not** change `green_points`.

> **Needs team confirmation:**
> - **Correcting a drifted total.** Should a drifted `green_points` be corrected from the ledger automatically, only logged, or shown to the user?
> - **Deleting history.** The ledger is declared with `ON DELETE CASCADE` from `participation`. Deleting a participation would silently delete its award while leaving `green_points` unchanged. Confirm whether `RESTRICT` should be used instead. Nothing in the app deletes participations today.

---

## 7. Local persistence, dates and data loss

### Storage (implemented)

- All points data is stored **only on the device**, in the expo-sqlite database `greenquest.db` (schema version 5). There is no account, server sync or cloud backup in the app.
- The total survives app restarts. It is loaded from SQLite into the Zustand store at startup.
- **Web:** only one browser tab can own the database (`lib/databaseOwnership.web.ts`, using the Web Locks API). Other tabs show "GreenQuest is already open in another tab. Close the other tab, then press Retry."

### Dates (implemented)

- Award and check-in timestamps are stored as ISO 8601 UTC (`toISOString()`).
- Daily repeatability uses the **device's local calendar date** (`getLocalDateKey`, `YYYY-MM-DD`, not UTC). Changing the device clock or time zone changes which "day" it is. Because check-ins are self-reported, nothing guards against this.

> **Needs team confirmation:** whether clock or time-zone changes should be accepted as-is.

### Database upgrade concern (unresolved)

The merge resolved the clash between GQUEST-23 and GQUEST-35, which both used schema **version 4**, like this:
- **version 4** now creates the participation and ledger tables;
- **version 5** adds `lifestyle_questionnaire_json` only if the column is missing.

| Device's previous build | Schema version | Upgrade result |
| :--- | :-- | :--- |
| `v1.0.0` release APK and older | 3 or below | Runs versions 4 and 5. Expected to work. |
| `main` at `986cd62` (GQUEST-23, before the merge) | **4**, but with the *questionnaire column*, not the participation tables | **Skips the version 4 migration**, so the `participation` and `green_points_transaction` tables are never created. Version 5 finds the column and only updates the version number. Loading saved data then fails and the app stops at the Retry screen. |

This concern comes from reading [`lib/database.ts`](../lib/database.ts). It has **not been tested** and is **not fixed**. It only affects installs that ran a build of `986cd62` (for example, development builds). One possible fix is for the version 5 migration to create the participation and ledger tables when they are missing. Whether to do that is a team decision.

### When data can be lost

| Situation | Effect |
| :--- | :--- |
| **Android: uninstall or "Clear data"** | All points, history and progress are deleted. `app.json` sets `"allowBackup": false`, so Android Auto Backup does not restore them. |
| **iOS: uninstall** | The app's data is deleted. **Needs team confirmation:** whether an iCloud or computer backup restores `greenquest.db` has not been checked. |
| **Web: clearing site data, or a different browser or profile** | Data is stored per browser and site, so it is lost or not visible. |
| **A failed upgrade** (see above) | The app stops at "Your saved data could not be opened. Retry to try again." No data is deleted, but points can't be read until the database is repaired. |

---

## 8. UI components

### Existing points UI (implemented)

- **Home:** shows the total (`greenPoints`) and the "Completed" count.
- **Active:** shows "Start quest" for a Joined participation and "Log self-reported check-in" for one In Progress. The activity log shows "+N POINTS" on the completing check-in.
- **Completed:** shows "+N" GreenPoints for the active challenge's participation.
- **Challenge details:** shows "Completed today" for a challenge completed today.

**Known UI issues (pending):**
- `app/completed.tsx` falls back to `CHALLENGES[0]` when no challenge is active, so it can show the wrong challenge's reward.
- The library screen says "Six starter quests"; there are 5 starters among 9 challenges.

### GreenPoints widgets (implemented, not integrated)

The three components in [`components/nova/PointsWidgets.tsx`](../components/nova/PointsWidgets.tsx) are **not used on any screen yet**.

They only display what they are given: they never read the store or database themselves, and they show no placeholder data. Route files will pass data from the Zustand store, as they do for the existing screens. Each takes `dark?: boolean` for dark screens such as Active and Completed.

#### `GreenPointsBalance`

| Prop | Type | Notes |
| :--- | :--- | :--- |
| `points` | `number` | The stored total, e.g. `useAppStore((s) => s.greenPoints)` |
| `dark` | `boolean?` | Default `false` |
| `caption` | `string?` | Replaces the default helper line |

**States:**
- 0 shows "Complete a quest to earn your first GreenPoints."
- A positive total shows thousands separators (e.g. 1,234).
- A negative, fractional or non-numeric total shows "—" and "unavailable".

#### `PointsHistoryList`

| Prop | Type | Notes |
| :--- | :--- | :--- |
| `transactions` | `readonly PointsTransaction[]` | Ledger entries, in any order |
| `dark` | `boolean?` | |
| `title` | `string?` | Default "POINTS HISTORY" |
| `limit` | `number?` | Maximum rows. Shows "Showing N of M awards" when cut short. |

**Rows:** each shows the **amount** (+30), the **reason** and the **award date**. The `"en"` locale formats dates US-style, e.g. "DEC 1, 2026".

**Order:** always newest first, with unreadable dates last. Equal dates keep their input order (explicit tie-break, not reliant on the engine's sort). The input array is never modified.

**Bad data never crashes the list:**
- `null` or malformed entries still render a row;
- a bad amount shows "—";
- a missing reason shows "Reason unavailable";
- an unreadable date shows "DATE UNAVAILABLE";
- duplicate IDs get unique keys;
- an empty or missing list shows "No GreenPoints yet".

**Layout:** plain Views rather than a FlatList, because screens already scroll in a `ScrollView`.

**Pending:** the store has no ledger data to pass in yet (section 6).

#### `PendingReward`

| Prop | Type | Notes |
| :--- | :--- | :--- |
| `challenge` | `Pick<Challenge, "id" \| "greenPoints" \| "targetCount">` | e.g. the active challenge |
| `progressCount` | `number` | e.g. `challengeProgress[id].progressCount` |
| `dark` | `boolean?` | |

**States:**
- "+30 GreenPoints on completion" before the target;
- "Reward earned" at or past the target;
- "Reward unavailable" for an invalid reward, target, progress or challenge.

The amount comes from `getPendingReward` in `lib/points.ts`.

> **Known limitation (pending):** `getPendingReward` decides by count (`progressCount >= targetCount`), not by participation status. The migration can create an In Progress participation whose count already meets the target, for example an old Green Commute record with 2 of the old 3 trips, now against a target of 1. A migrated participation is dated by its original start date, so this only shows up when that old record was started on the day of the upgrade. Older ones show as Available and start fresh. In that case the widget would show "Reward earned" although no points have been awarded yet: the next check-in completes the record and awards 30. Integration should use the participation's `status` as well as the count.

### Shared properties

- **Accessibility:** every component and history row has a full-sentence screen-reader label.
- **Styling:** `nova-*` design tokens and the `components/ui/icon.tsx` wrapper only, with no hard-coded colours.
- **Contrast:** measured, at least 4.5:1 for all text. Secondary text uses `nova-night/70` on light surfaces and `white/65` on dark ones.
- **Not yet checked:** how the components look on a real device.

---

## 9. Automated tests

### In the repository

| Suite | Command | Tests | Covers |
| :--- | :--- | --: | :--- |
| [`lib/points.test.mjs`](../lib/points.test.mjs) | `npm test` | **32** | Every function in `lib/points.ts`: reward validation, catalog validation, ledger sum, reconciliation, event IDs (fixed generator, Web Crypto and fallback), duplicate-event detection, pending reward. |
| [`lib/participation.test.mjs`](../lib/participation.test.mjs) (GQUEST-35) | `npm test` | 21 | State transitions, award-once, daily reset, display capping, legacy migration mapping, Green Commute's 1-trip / 30-point values. |
| Other `lib/*.test.mjs` (4 files) | `npm test` | 10 | Profile, anonymous profile, carbon calculator, recommendations. No points coverage. |
| `__tests__/*.test.ts` (2 files) | `npx jest` | 17 | Questionnaire and rule engine. No points coverage. |

**Current results on this branch:**
- `npm test`: 63 of 63 pass (`lib/*.test.mjs`, run with tsx and `node:test`);
- `npx jest`: 17 of 17 pass;
- `npx tsc --noEmit`: no errors.

`npm test` does not run Jest, so run both.

**Fixture note:** the `getPendingReward` tests use a local fixture (`multiStep`: 30 points, target 3), not a catalog entry. After the merge changed Green Commute's target from 3 to 1, a test that depended on the catalog's old target failed. The fixture keeps these tests about the rule itself.

### Not part of the test suite

- **Throwaway checks.** `lib/points.ts` and `PointsWidgets.tsx` were also checked with one-off scripts outside the repository. They ran the real component code with React Native swapped for stand-ins. They are **not** in the repository, not repeatable by the team, and are not evidence in CI.
- **Component tests (pending).** There are none for `PointsWidgets.tsx`. They need either a React Native test renderer (a new dependency) or the pure display helpers moved into an RN-free module that `node:test` can import.
- **Integration tests (pending).** No test runs the real database SQL. Planned: run the schema and check-in SQL on Node's built-in `node:sqlite` and test:
  - upgrades from schema version 3, from the merged version 5, and from the `986cd62` version 4 layout (section 7);
  - one award under repeated or overlapping check-ins;
  - the `UNIQUE` constraints;
  - retried event IDs (once implemented);
  - total and ledger surviving a database reopen;
  - daily rollover.
- **Manual checks (pending):**
  1. double-tap the final check-in on Android and confirm one award;
  2. kill and restart the app and confirm the total is unchanged;
  3. install over the `v1.0.0` APK and confirm it upgrades cleanly;
  4. on web, confirm a second tab gets the "already open" message.

---

## 10. Status summary

### Implemented (in use by the app)

- Fixed GreenPoints per challenge (9 challenges, 15–30 points). Green Commute is 1 trip for 30 points.
- Participation states Available → Joined → In Progress → Completed, with daily repeatability on the device's local date.
- No points for joining, starting or non-final check-ins; the full reward once per participation on the final check-in.
- Duplicate award protection:
  - the conditional progress UPDATE;
  - the `UNIQUE` ledger row per participation;
  - one transaction per award;
  - the store's `runExclusive` queue.
- The `green_points_transaction` ledger (written), the `green_points` total (written and displayed), and local SQLite storage at schema version 5.
- Existing points UI on Home, Active, Completed and challenge details.

### Implemented, not integrated (GQUEST-34)

- `lib/points.ts`:
  - reward and catalog validation;
  - ledger sum and reconciliation;
  - event ID helpers;
  - pending reward.
- `lib/points.test.mjs` (32 tests).
- `components/nova/PointsWidgets.tsx`: `GreenPointsBalance`, `PointsHistoryList`, `PendingReward`.

### Pending (GQUEST-34)

- **Event-level idempotency:** a `client_event_id` migration with a `UNIQUE` index; an event ID through `recordChallengeActivity` and `logActivity`; one ID per attempt in `app/active.tsx`.
- Disable the check-in button while saving.
- Load the ledger, run `reconcileBalance` at startup, and hold points history in the store.
- Add the widgets to Home, Active and Completed (or Profile). Make `PendingReward` take the participation's status into account.
- Remove the `CHALLENGES[0]` fallback in `app/completed.tsx`.
- Component tests, integration tests and the README update.

### Unresolved

- **Database upgrade gap** for installs that ran `main` at `986cd62` (section 7). Not fixed and not tested.

### Needs team confirmation

1. The 10th challenge and the agreed GreenPoints values (GQUEST-33).
2. Daily repeatability's origin, multi-day challenges under the daily reset, and midnight behaviour (GQUEST-32).
3. GreenPoints versus XP/levels in the designs.
4. Automatic correction of a drifted total; `ON DELETE CASCADE` versus `RESTRICT`.
5. Adding `expo-crypto` for event IDs.
6. Clock and time-zone changes; iOS backup behaviour.
7. Whether, and how, to fix the `986cd62` upgrade gap.
