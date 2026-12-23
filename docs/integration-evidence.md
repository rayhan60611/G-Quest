# GreenQuest / NOVA — End-to-End Integration Evidence

> **Scope:** Connects Assessment (`GQUEST-53`), Footprint Results (`GQUEST-25`), Recommendations (`GQUEST-54`), Challenge Progress (`GQUEST-35`), Rewards (`GQUEST-34`), and Local SQLite Persistence (`greenquest.db`).

---

## 1. Integrated Architecture (Offline-First MVP)

```text
[01 Welcome / Profile] ──► [03 Lifestyle Assessment V2 (20 prompts and context)]
                                     │
                                     ▼  saveLifestyleQuestionnaire()
                       [Zustand Store + SQLite v8 (greenquest.db)]
                         ├──► [04 Carbon Insight]
                         │      weeklyCarbon() + buildCarbonResultsViewModel()
                         │      (German UBA registry 1.0.0-rc.1)
                         ├──► [02 Home & 05 Smart Recommendations]
                         │      getRecommendedChallenges() (ML -> ruleEngine fallback)
                         └──► [07 Details -> 08 Active -> Completed]
                                planJoin() -> applyCheckIn() -> green_points_transaction
```

No remote backend is required for the MVP: all user state, questionnaire answers, participations, and GreenPoints ledger transactions persist locally in `expo-sqlite` (`lib/database.ts`), with `AppStack` (`app/_layout.tsx`) handling startup hydration, loading state (`ActivityIndicator`), and storage retry recovery.

---

## 2. Integrated Code Links

| Layer | Responsibility | Source Files |
| :--- | :--- | :--- |
| **Root & Hydration** | SQLite initialization, loading spinner, retry on error, status bar | `app/_layout.tsx`, `components/nova/RouteLayout.tsx` |
| **State & Persistence** | Zustand store, SQLite schema v8 migrations, transactions | `store/useAppStore.ts`, `lib/database.ts`, `lib/databaseOwnership.ts` |
| **Assessment (`GQUEST-53`)** | V2 tri-state questionnaire, validation, adapters | `app/assessment.tsx`, `components/nova/LifestyleAssessmentFlowV2.tsx`, `lib/questionnaireV2.ts`, `lib/questionnaireAdapters.ts` |
| **Carbon Results (`GQUEST-25`)** | Partial CO₂e calculation, view-model, comparison chart | `app/insights.tsx`, `lib/weeklyCarbon.ts`, `lib/carbonResultsViewModel.ts`, `components/nova/CarbonCharts.tsx` |
| **Recommender (`GQUEST-54`)** | Rule engine, ML fallback wrapper, screen integration | `src/services/recommender/index.ts`, `src/services/recommender/ruleEngine.ts`, `lib/recommendations.ts`, `app/home.tsx`, `app/recommendations.tsx` |
| **Progress & Points (`GQUEST-35`/`34`)** | Daily participation state machine, single-award ledger | `app/details/[id].tsx`, `app/active.tsx`, `app/completed.tsx`, `lib/participation.ts`, `lib/points.ts`, `components/nova/PointsWidgets.tsx` |
| **Privacy & Export** | Local research toggle, JSON directory export, device reset | `components/nova/PrivacyControls.tsx`, `lib/research.ts` |

---

## 3. Known Limitations

1. **Offline-only persistence:** All data resides on-device in SQLite (`greenquest.db`). There is no server sync or multi-device backup.
2. **Prototype / RC1 emission factors:** `weeklyCarbon()` uses the German UBA `1.0.0-rc.1` registry for Transport and Household Electricity only (electricity uses a 2025 provisional proxy). Food and Consumer Purchases are qualitative only.
3. **No bundled ML model yet:** `getRecommendedChallenges()` is wired with an ML predictor interface and automatically falls back to `ruleEngine.ts` (`source: "rules"`).
4. **Self-reported check-ins:** Challenge check-ins and GreenPoints measure user-reported participation, not verified environmental savings.

---

## 4. Verification

The app uses `recommendationsForToday` with graded variants, persisted daily selections and a 21-day rotation. Online ranking requires the API flag, consent and an explicit request. Production ML and research logging default to off.

- Run `npx jest --runInBand` for the carbon view model, rule fallback, daily variant selection, check-ins, rewards and completion exclusion. These tests exercise domain modules without mounting the native UI.
- Run `npm test` for SQLite migrations, round history, privacy, cache and carbon regression coverage.
- Run `npx tsc --noEmit` and `npx expo lint` for static checks.
