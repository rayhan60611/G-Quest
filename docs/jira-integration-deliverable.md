# Jira Deliverable — End-to-End Mobile UI Integration (`GreenQuest / NOVA`)

**Dependencies:** `GQUEST-25`, `GQUEST-37`, `GQUEST-53`, `GQUEST-54`, `GQUEST-35`  
**Platform:** Android-first Expo / React Native (`expo-sqlite`, `expo-router`, `zustand`) — Offline-First MVP (no backend required)

---

## 1. Objective & Summary of Work

Integrated the GreenQuest mobile UI with the agreed local persistence, V2 lifestyle assessment, carbon footprint calculation, eligible challenge recommendations, and daily challenge progress/reward interfaces into one end-to-end offline-first Android flow:

```text
Profile Setup -> Lifestyle Assessment V2 -> Local SQLite v6 Persistence (greenquest.db)
  ├──► 04 Carbon Insight (weeklyCarbon + carbonResultsViewModel)
  ├──► 02 Home & 05 Smart Recommendations (ML -> ruleEngine fallback)
  └──► 07 Challenge Details -> 08 Active Progress -> Completed (GreenPoints ledger)
```

---

## 2. Implemented Integrations & Code Links

| Area | What Was Connected | Code Links |
| :--- | :--- | :--- |
| **App Hydration & Error Handling** | Initializes SQLite on startup, shows loading state (`ActivityIndicator`), and provides retry recovery on storage errors. | `app/_layout.tsx`, `components/nova/RouteLayout.tsx` |
| **Local Persistence (No Backend)** | Stores profile, V2 assessment (`answered` / `unknown` / `skipped`), daily participations, and GreenPoints transactions in SQLite (`SCHEMA_VERSION = 6`). | `lib/database.ts`, `lib/databaseOwnership.ts`, `store/useAppStore.ts` |
| **Lifestyle Assessment (`GQUEST-53`)** | Multi-step V2 questionnaire with validation, conditional fields, carbon context confirmations, and review/edit. | `app/assessment.tsx`, `components/nova/LifestyleAssessmentFlowV2.tsx`, `lib/questionnaireV2.ts`, `lib/questionnaireAdapters.ts` |
| **Carbon Footprint Results (`GQUEST-25`)** | Computes partial weekly CO₂e using the German UBA `1.0.0-rc.1` registry; hides Combined Total when one category is missing; labels missing/skipped categories honestly; renders Food & Purchases qualitatively. | `app/insights.tsx`, `lib/weeklyCarbon.ts`, `lib/carbonResultsViewModel.ts`, `components/nova/CarbonCharts.tsx`, `components/nova/Screens.tsx` |
| **Recommendations & Fallback (`GQUEST-54`)** | Evaluates eligible challenges from V2 inputs and today's participation history; catches ML errors/empty outputs and falls back to `ruleEngine.ts`. | `src/services/recommender/index.ts`, `src/services/recommender/ruleEngine.ts`, `src/services/recommender/lifestyleRules.ts`, `lib/recommendations.ts`, `app/home.tsx`, `app/recommendations.tsx` |
| **Challenge Progress & Points (`GQUEST-35` / `GQUEST-34`)** | Enforces `Available -> Joined -> In Progress -> Completed`, awards GreenPoints once per completion per local calendar day, and prevents duplicate rewards. | `app/details/[id].tsx`, `app/active.tsx`, `app/completed.tsx`, `lib/participation.ts`, `lib/points.ts`, `components/nova/PointsWidgets.tsx` |
| **Privacy & Export** | Installed `expo-file-system` so JSON research export and local device reset compile and run cleanly. | `components/nova/PrivacyControls.tsx`, `package.json` |

---

## 3. Known Limitations

- **Local-only persistence:** All user data stays on-device in SQLite (`greenquest.db`); there is no cloud sync or server backup.
- **Prototype emission factors:** `weeklyCarbon()` uses the German UBA `1.0.0-rc.1` registry for Transport and Household Electricity only (2025 provisional proxy for electricity); Food and Consumer Purchases are qualitative only.
- **No bundled ML model yet:** `getRecommendedChallenges()` is wired with an ML predictor interface and falls back to deterministic rules (`source: "rules"`).
- **Self-reported progress:** Check-ins and GreenPoints reflect self-reported participation, not verified emissions savings.

---

## 4. Verification & Integration Evidence

| Check | Command | Result |
| :--- | :--- | :--- |
| **Jest Unit & Integration Suites** | `npx jest` | **7/7 suites, 128/128 tests passed** (includes `__tests__/integrationFlow.test.ts` & `__tests__/carbonResults.test.tsx`) |
| **Domain, SQLite & Participation Suites** | `npm test` | **121/121 tests passed** (`lib/*.test.mjs`) |
| **TypeScript Check** | `npx tsc --noEmit` | **0 errors** |

### Acceptance Criteria Status
- [x] **End-to-end user journey works with representative data** (`__tests__/integrationFlow.test.ts`).
- [x] **Module integration and fallback behavior are tested** (ML failure fallback, missing/skipped data, partial electricity without household size).
- [x] **Actual architecture, limitations, and code links are documented** (`docs/integration-evidence.md`, `docs/jira-integration-deliverable.md`).
