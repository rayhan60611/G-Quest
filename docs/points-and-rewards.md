# GreenQuest Points and Rewards (GQUEST-34)

> **Status:** Draft for team review. Branch `Task34-(-Implement-reward-system)`, based on `main` at `986cd62`.
> **Related work:** GQUEST-35 (challenge progress tracking, [PR #1](https://github.com/rayhan60611/G-Quest/pull/1), **open, not merged**).
> **Scope:** How GreenPoints are earned, stored, protected against duplicate awards and shown in the UI.

GreenPoints reward **self-reported participation**. They are not a measure of verified or avoided emissions (see [`carbon-estimation.md`](carbon-estimation.md)).

## How to read this document

Each rule is marked with where it comes from:

| Marker | Meaning |
| :--- | :--- |
| **Implemented** | In the code on this branch. |
| **GQUEST-35 (PR #1)** | Exists only in the open PR #1. It is not on `main` and may change before merge. |
| **Pending** | Planned for GQUEST-34 and not built yet. |
| **Needs team confirmation** | Not confirmed by any document or code in the repository. Do not treat it as agreed. |

The task brief refers to agreed **GQUEST-32** participation rules and a **GQUEST-33** challenge catalog. Neither document is in the repository, on any branch or in PR #1. The only mention of GQUEST-32 is a code comment in PR #1's `lib/participation.ts`. Where this document needs those rules, it uses the code and marks anything else as needing confirmation.

---

## 1. Challenge catalog and GreenPoints values

**Implemented.** Source: [`lib/challenges.ts`](../lib/challenges.ts).

The catalog has **9 challenges**. The README also says "nine sample challenges".

| # | ID | Title | Category | Target | Duration (days) | Difficulty | Starter | GreenPoints |
| :-- | :--- | :--- | :--- | :--- | :-- | :--- | :-- | --: |
| 1 | `car-free-commute` | Green Commute | Mobility | 3 trips | 7 | Easy | Yes | **30** |
| 2 | `public-transport-day` | Public Transport Day | Mobility | 1 journey | 7 | Easy | Yes | **20** |
| 3 | `plant-based-meal` | Plant-Based Meal | Food | 1 meal | 7 | Easy | Yes | **15** |
| 4 | `zero-food-waste` | Zero Food Waste | Food | 1 day | 7 | Medium | No | **20** |
| 5 | `energy-saver` | Energy Saver | Energy | 1 day | 7 | Easy | Yes | **15** |
| 6 | `thermostat-trim` | Smart Heating Trim | Energy | 3 days | 7 | Easy | No | **25** |
| 7 | `device-longevity` | Device Longevity | Energy | 1 action | 7 | Medium | No | **15** |
| 8 | `reusable-kit` | Zero Single-Use Kit | Waste | 3 days | 7 | Easy | Yes | **20** |
| 9 | `garden-composting` | Home Garden Compost | Waste | 2 batches | 7 | Medium | No | **25** |

Total for completing every challenge once: **185 GreenPoints**.

> **Needs team confirmation:**
> - **A 10th challenge.** The GQUEST-34 brief refers to 10 challenges, but only 9 exist in code and in the README. Confirm whether a 10th challenge and its GreenPoints value were agreed in GQUEST-33. Until then, nothing in the app awards points for it.
> - **Whether these values are the agreed ones.** No catalog document records approval. PR #1's tests call Green Commute's 30 points "approved", but that is the only reference.
> - **Green Commute's target.** PR #1 changes it from **3 trips to 1 trip** (and its description) but keeps 30 points. This document uses the current `main` value of 3.

**Implemented validation:** `validateRewardCatalog` in [`lib/points.ts`](../lib/points.ts) checks that every challenge's `greenPoints` is a positive whole number. All 9 current challenges pass.

---

## 2. Challenge states

### Current behaviour on `main` (implemented)

There is no stored status field. A challenge's state is inferred from its `challenge_progress` row:

| Inferred state | Condition |
| :--- | :--- |
| Not joined | No `challenge_progress` row |
| Joined / in progress | Row exists, `completed_at` is empty |
| Completed | `completed_at` is set |

Joining creates the row and sets it as the active challenge. Each check-in adds 1 to `progress_count`. The check-in that reaches `targetCount` sets `completed_at`.

### Proposed in GQUEST-35 (PR #1)

PR #1 adds explicit states:

```text
Available  →  Joined  →  In Progress  →  Completed
            (join)     (Start quest)    (final check-in)
```

- **Available** is never stored: it means there is no participation record for today.
- **Joined**, **In Progress** and **Completed** are stored in the new `participation` table.
- Only these transitions are allowed (`canTransition`). For example, a challenge cannot jump from Joined to Completed.
- A check-in is accepted only while the participation is **In Progress**.

---

## 3. When points are awarded

| Action | Awards points? | Source |
| :--- | :--- | :--- |
| Joining a challenge | **No** | Implemented (`setActiveChallenge` writes no points). Also PR #1. |
| Starting a challenge (Joined → In Progress) | **No** | GQUEST-35 (PR #1): `startChallenge`, "No points are awarded". |
| A check-in that does not reach the target | **No** | Implemented. Also PR #1 (`applyCheckIn`). |
| The check-in that reaches the target | **Yes, the challenge's full `greenPoints`, once** | Implemented in `recordChallengeActivity`. Also PR #1. |
| Further check-ins on a completed challenge | **No** | Implemented: returns `logged: false`. Also PR #1 (`already-completed`). |

There are no partial points, bonuses, streaks, levels or XP.

> **Needs team confirmation:** the design files in `requirements/` show "XP", "LEVEL 03" and "620 XP". Nothing in the code or in the GQUEST-34 acceptance criteria implements levels or XP. Confirm that the app should keep using "GreenPoints" without levels.

---

## 4. Self-reported completion and repeatability

**Self-reported (implemented).** Check-ins are a user tapping "Log self-reported check-in". The app does not verify the action. The UI and README say this, and GreenPoints reward participation only.

### Repeatability

| | Behaviour |
| :--- | :--- |
| **Current `main` (implemented)** | A completed challenge **cannot be joined again** ("This challenge has already been completed."). Each challenge can award its points **once per install**. |
| **GQUEST-35 (PR #1)** | A completed challenge becomes **Available again on the next local calendar day**. A new participation is created, so each challenge can award its points **once per challenge per local day**. Earlier participations are kept as history. Unfinished participations from an earlier day are not carried over. |

> **Needs team confirmation:**
> - **Daily repeatability is not on `main`.** Confirm it is the agreed rule (the brief attributes it to GQUEST-32).
> - **Multi-day challenges under a daily reset.** Smart Heating Trim (3 days), Zero Single-Use Kit (3 days) and Home Garden Compost (2 batches) all have a 7-day `durationDays`. Under PR #1's daily reset they can only be completed with several check-ins **on the same day**, and progress spread over several days is lost at midnight. Decide whether these targets, `durationDays`, or the reset rule should change.
> - **Midnight rollover.** Under PR #1, joining just before midnight and checking in just after fails with "Join this challenge before logging an activity". Confirm the intended behaviour.

---

## 5. Duplicate award prevention

### Current protection

| Protection | Where | Status |
| :--- | :--- | :--- |
| Award only when `points_awarded === 0` and the target is reached | `recordChallengeActivity`, `lib/database.ts` | Implemented |
| Ignore check-ins once `completed_at` is set | `recordChallengeActivity` | Implemented |
| Block re-joining a completed challenge | `setActiveChallenge` | Implemented |
| UPDATE that only succeeds if status and count are unchanged since they were read | `recordChallengeActivity` | GQUEST-35 (PR #1) |
| `green_points_transaction.participation_id` is `UNIQUE` (at most one award per participation, enforced by the database) | Schema | GQUEST-35 (PR #1) |
| Join, start and check-in run one at a time (`runExclusive`) | `store/useAppStore.ts` | GQUEST-35 (PR #1) |

### Known gaps

1. **No event-level idempotency (pending).** A check-in has no unique ID. If a check-in is saved but the app never receives the result (for example, the app closes), a retry counts as a **second check-in**. The completion award itself is still protected. But on a challenge with a target above 1, an extra check-in can complete it early and pay out for an action that never happened.
2. **The check-in button isn't disabled while saving (pending).** A double tap sends two check-ins. With PR #1's queue they run one after the other, and both count. The UI guidelines require "Disable submit CTA (`disabled={saving}`) to prevent duplicate submissions".
3. **The transaction isn't exclusive on `main` (implemented as is).** `withTransactionAsync` is not exclusive in expo-sqlite: the SDK 58 docs say it "can be interrupted by other async queries". On `main`, two overlapping check-ins are not prevented.

### Requirement: event-level idempotency (pending)

Every check-in attempt carries a unique **event ID**:
- The ID is created once per tap.
- The same ID is reused when that attempt is retried.
- It is stored with a `UNIQUE` constraint.
- An event ID that was already processed returns the original result and writes nothing.

Building blocks already in [`lib/points.ts`](../lib/points.ts):

- `createCheckInEventId(randomUUID?)` uses a supplied generator, otherwise the standard `crypto.randomUUID()`, otherwise a fallback `evt-<time>-<sequence>-<random>` ID. The fallback is unique for duplicate detection on one device but **not cryptographically random**.
- `hasProcessedEvent(processedIds, eventId)` works with an array or any `ReadonlySet`.

The database column, the store change and the UI wiring are **pending** and depend on GQUEST-35 (section 10).

> **Needs team confirmation:** Expo's documented cross-platform UUID API is `expo-crypto`'s `randomUUID()`. It is not installed. Decide whether to add it (with `npx expo install expo-crypto`) or keep the fallback on devices without `crypto.randomUUID`.

---

## 6. Points transaction ledger and balance reconciliation

### Where points are recorded

| Record | Status | Contents |
| :--- | :--- | :--- |
| `app_profile.green_points` | Implemented | The running total shown in the app. |
| `challenge_progress.points_awarded` | Implemented | Points awarded per challenge. |
| `activity_log.points_awarded` | Implemented | Points on the check-in that completed a challenge (0 otherwise). |
| `green_points_transaction` | GQUEST-35 (PR #1) | **The ledger:** one row per completed participation (`transaction_id`, `participation_id` UNIQUE, `points`, `reason`, `awarded_at`). Written in the same transaction as the award. |

On `main` there is no dedicated ledger, and nothing checks the running total against the per-challenge records.

### Ledger type and functions (implemented in `lib/points.ts`, not wired in)

- `PointsTransaction` matches PR #1's `green_points_transaction` columns.
- `sumLedger(entries)` adds up all awards. An empty ledger gives 0. A non-positive, fractional or non-numeric amount throws and names the entry's position. A total beyond the safe integer range throws.
- `reconcileBalance(storedTotal, entries)` returns `{ consistent, expectedTotal, storedTotal, drift }`, where `drift = storedTotal − expectedTotal`.
  - A positive drift means the stored total is too high.
  - Zero is a valid stored total.
  - Negative, fractional, non-numeric or unsafe stored totals throw.

### Rules

- **The ledger is the source of truth.** `reconcileBalance` treats it that way, but it only **reports**: it does not correct anything.
- **Pending:**
  - load the ledger at startup;
  - run reconciliation;
  - decide what happens when they disagree.

> **Needs team confirmation:**
> - **Correcting a drifted total.** Should a drifted `green_points` be corrected from the ledger automatically, only logged, or shown to the user?
> - **Deleting history.** PR #1 declares the ledger with `ON DELETE CASCADE` from `participation`. Deleting a participation would silently delete its award while leaving `green_points` unchanged. Confirm whether `RESTRICT` should be used instead.
> - **Old awards.** PR #1's migration creates ledger rows only for completed records that had points. It leaves `green_points` unchanged. Confirm that is the agreed behaviour.

---

## 7. Local persistence, dates and data loss

### Storage (implemented)

- All points data is stored **only on the device**, in the expo-sqlite database `greenquest.db`. There is no account, server sync or cloud backup in the app.
- The total survives app restarts. It is loaded from SQLite into the Zustand store at startup.
- On web, PR #1 adds a lock so that only one browser tab opens the database at a time. Other tabs show "GreenQuest is already open in another tab".

### Dates

- **Implemented:**
  - award and check-in timestamps are stored as ISO 8601 UTC (`toISOString()`);
  - the activity log's weekday label uses the device's local date.
- **GQUEST-35 (PR #1):** daily repeatability uses the **device's local calendar date** (`getLocalDateKey`, `YYYY-MM-DD`, not UTC). Changing the device clock or time zone changes which "day" it is. Because check-ins are self-reported, the PR does not guard against this.

> **Needs team confirmation:** whether clock or time-zone changes should be accepted as-is, given that points are self-reported.

### When data can be lost

| Situation | Effect |
| :--- | :--- |
| **Android: uninstall or "Clear data"** | All points, history and progress are deleted. `app.json` sets `"allowBackup": false`, so Android Auto Backup does not restore them. |
| **iOS: uninstall** | The app's data is deleted. **Needs team confirmation:** whether an iCloud or computer backup restores `greenquest.db` has not been checked. |
| **Web: clearing site data, or a different browser or profile** | Data is stored per browser and site, so it is lost or not visible. |
| **A failed upgrade** | If a migration fails, the app stops at "Your saved data could not be opened. Retry to try again." No data is deleted, but points can't be read until it is fixed. See the schema version risk in section 10. |

---

## 8. UI components

**Implemented in [`components/nova/PointsWidgets.tsx`](../components/nova/PointsWidgets.tsx). Not yet used on any screen.**

The components only display what they are given: they never read the store or database themselves, and they show no placeholder data. Route files will pass data from the Zustand store, as they do for the existing screens. Each takes `dark?: boolean` for dark screens such as Active and Completed.

### `GreenPointsBalance`

| Prop | Type | Notes |
| :--- | :--- | :--- |
| `points` | `number` | The stored total, e.g. `useAppStore((s) => s.greenPoints)` |
| `dark` | `boolean?` | Default `false` |
| `caption` | `string?` | Replaces the default helper line |

**States:**
- 0 shows "Complete a quest to earn your first GreenPoints."
- A positive total shows thousands separators (e.g. 1,234).
- A negative, fractional or non-numeric total shows "—" and "unavailable".

### `PointsHistoryList`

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

### `PendingReward`

| Prop | Type | Notes |
| :--- | :--- | :--- |
| `challenge` | `Pick<Challenge, "id" \| "greenPoints" \| "targetCount">` | e.g. the active challenge |
| `progressCount` | `number` | e.g. `challengeProgress[id].progressCount` |
| `dark` | `boolean?` | |

**States:**
- "+30 GreenPoints on completion" before the target;
- "Reward earned" at or past the target;
- "Reward unavailable" for an invalid reward, target, progress or challenge.

The amount comes from `getPendingReward` in `lib/points.ts`, so the screen and the points rules can't disagree.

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
| [`lib/points.test.mjs`](../lib/points.test.mjs) | `npm test` (runs `lib/*.test.mjs` with tsx and `node:test`) | **32** | Every function in `lib/points.ts`: reward validation, catalog validation, ledger sum, reconciliation, event IDs (fixed generator, Web Crypto and fallback), duplicate-event detection, pending reward. |
| Other `lib/*.test.mjs` (4 files) | `npm test` | 10 | Profile, anonymous profile, carbon calculator, recommendations. No points coverage. |
| `__tests__/*.test.ts` (2 files) | `npx jest` | 17 | Questionnaire and rule engine. No points coverage. |

Current results on this branch: `npm test` passes 42 of 42 and `npx jest` passes 17 of 17. `npx tsc --noEmit` reports no errors. `npm test` does not run Jest, so run both.

**GQUEST-35 (PR #1):** `lib/participation.test.mjs` has about 22 tests (state transitions, award-once, daily reset, legacy migration mapping). It is not on this branch.

### Not part of the test suite

- **Throwaway checks.** `lib/points.ts` and `PointsWidgets.tsx` were also checked with one-off scripts outside the repository. They ran the real component code with React Native swapped for stand-ins. They are **not** in the repository, not repeatable by the team, and are not evidence in CI. The behaviour they confirmed should be turned into the tests below.
- **Component tests (pending).** There are none for `PointsWidgets.tsx`. They need either a React Native test renderer (a new dependency) or the pure display helpers moved into an RN-free module that `node:test` can import.
- **Integration tests (pending, depend on GQUEST-35).** No test runs the real database SQL. Planned: run the schema and check-in SQL on Node's built-in `node:sqlite` and test:
  - upgrades from `main`'s schema and from PR #1's;
  - one award under repeated or overlapping check-ins;
  - the `UNIQUE` constraints;
  - retried event IDs;
  - total and ledger surviving a database reopen;
  - daily rollover.
- **Manual checks (pending):**
  1. double-tap the final check-in on Android and confirm one award;
  2. kill and restart the app and confirm the total is unchanged;
  3. install over a `main`-only build and confirm it upgrades cleanly;
  4. on web, confirm a second tab gets the "already open" message.

---

## 10. Status summary

### Implemented (this branch)

- Fixed GreenPoints per challenge (9 challenges, 15–30 points).
- One award on the check-in that reaches the target; joining and non-final check-ins award nothing.
- Award-once checks in code, and local SQLite storage of the total.
- `lib/points.ts`:
  - reward and catalog validation;
  - ledger sum and reconciliation;
  - event ID helpers;
  - pending reward.
- `lib/points.test.mjs` (32 tests).
- `components/nova/PointsWidgets.tsx`: `GreenPointsBalance`, `PointsHistoryList`, `PendingReward` (not yet on screens).
- The total shown on Home, the "+N POINTS" activity log entry and the completion screen's reward (existing UI).

### Pending (GQUEST-34)

- Disable the check-in button while saving, and reuse one event ID per check-in attempt.
- Add the GreenPoints widgets to Home, Active and Completed (or Profile).
- Remove the `CHALLENGES[0]` fallback in `app/completed.tsx`, which can show the wrong challenge's reward.
- Decide whether to add `expo-crypto`.
- Component tests and the README update.

### Depends on GQUEST-35 (PR #1) being merged

- **Before merging (PR #1's fix, not GQUEST-34's):** renumber PR #1's database migration. Both `main` (GQUEST-23) and PR #1 use schema **version 4** for different changes. Without renumbering, upgraded devices fail to load their data.
- **The ledger table** (`green_points_transaction`) and the states (Joined / In Progress / Completed).
- **Database migration for GQUEST-34:**
  - a `client_event_id` column with a `UNIQUE` index;
  - load the ledger;
  - reconcile the total at startup.
- **The store and screen:** pass the event ID through `logActivity`, and hold points history in the store.
- **`getPendingReward` and migrated records:** PR #1 can migrate a record whose count already meets the target but isn't Completed. This function would then show 0 even though the next check-in will award points. After the merge, it should use the record's status, not just the count.
- **Integration tests** on the merged schema.

### Needs team confirmation

1. The 10th challenge and the agreed GreenPoints values (GQUEST-33).
2. Daily repeatability, multi-day challenges and midnight behaviour (GQUEST-32).
3. Green Commute's target: 3 (on `main`) or 1 (PR #1).
4. GreenPoints versus XP/levels in the designs.
5. Automatic correction of a drifted total; `ON DELETE CASCADE` versus `RESTRICT`.
6. Adding `expo-crypto` for event IDs.
7. Clock and time-zone changes; iOS backup behaviour.
