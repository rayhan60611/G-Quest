<p align="center">
  <img src="assets/icon.png" alt="GreenQuest / NOVA app logo" width="144" />
</p>

<h1 align="center">GreenQuest / NOVA</h1>

<p align="center">
  An Android-first, cross-platform habit and challenge app built with Expo, React Native, and TypeScript.
</p>

<p align="center">
  <a href="https://github.com/rayhan60611/G-Quest/releases/download/v1.0.0/GreenQuest-NOVA-arm64.apk">
    <img src="assets/download-apk-button.svg" alt="Download GreenQuest / NOVA for Android arm64" width="330" />
  </a>
</p>

<p align="center">
  <a href="https://github.com/rayhan60611/G-Quest/releases/tag/v1.0.0">View release notes</a>
</p>

GreenQuest / NOVA is an academic project at Frankfurt University of Applied Sciences. It aims to help people build sustainable habits through achievable challenges that fit their lifestyles, preferences and participation history. Direct minimization of estimated carbon emissions is not the primary recommendation objective; emissions estimates support environmental awareness.

## Project objectives

- Personalize feasible challenges while keeping profiles and progress on the device.
- Make the environmental context of everyday activities understandable.
- Evaluate whether supervised learning can improve recommendations while preserving a rule-based fallback.

Behavioural impact has yet to be evaluated. Formal academic approval is pending.

## Development status

| Component | Status |
|---|---|
| Android-first app, local profiles and lifestyle assessment | Implemented |
| Rule-based recommendations, challenge tracking and GreenPoints | Implemented |
| Optional predictor interface and rule fallback | Implemented, current app uses rules |
| OWID national statistics and UK conversion factor analysis | Analysis and exports complete |
| German factor assessment, preprocessing and R calculator | Release candidate for technical review |
| Android integration of the German registry | Implemented, device verification pending |
| User survey analysis | Planned |
| Logistic Regression and Random Forest | Both planned |
| Model comparison, evaluation and integration | Planned, subject to evidence of suitability |

## Using the app

- **Profile and assessment.** Edit your profile, avatar and [V2 assessment](lib/questionnaireV2.ts).
- **Challenges.** Browse and filter the [nine challenges](lib/challenges.ts), review recommendations and details, join a challenge and record progress through self-reported check-ins.
- **History and rewards.** Review active and completed activities, GreenPoints totals and transaction history. Completion earns points once per challenge per local day. Points measure participation and do not certify avoided emissions. See [reward rules](docs/points-and-rewards.md).
- **Environmental awareness.** Review [weekly estimates](#carbon-estimation) for selected activities.

## Screens

| Route | Screen | What it does |
| --- | --- | --- |
| `/` | Welcome / profile setup | Collects required profile details, then starts onboarding or returns the user to their next step. |
| `/assessment` | Lifestyle assessment | V2 questions, optional calculation details and review. |
| `/activity` | Legacy link | Redirects to assessment. |
| `/home` | Home dashboard | Shows points, completed challenges, the active quest, and suggested challenges with tailored reasons. |
| `/recommendations` | Smart recommendations | Displays ranked challenges, footprint/habit reasons, and estimated weekly CO₂e potential. |
| `/library` | Challenge library | Searches and filters the challenge catalog across Mobility, Food, Energy, and Waste. |
| `/details/[id]` | Challenge details | Shows a selected challenge and lets the user join or resume it. |
| `/active` | Active progress | Shows the active challenge, check-ins, and progress toward its target. |
| `/completed` | Completion | Celebrates a completed challenge, shows points awarded, and suggests the next quest. |
| `/insights` | Carbon insight | Shows covered weekly emissions and exclusions. |
| `/profile` | Profile | Updates the user's saved profile and optional photo. |

Start with your profile and assessment. Open Impact to review your weekly estimate.

### Carbon Footprint Results Screen (`04 Carbon Insight`)

The `/insights` screen ([insights.tsx](app/insights.tsx) and `CarbonInsightScreen` in [Screens.tsx](components/nova/Screens.tsx), backed by [carbonResultsViewModel.ts](lib/carbonResultsViewModel.ts)) presents the **Partial Estimated Footprint** in a consistent **`kg CO₂e / week`** unit:

- **Separate category cards:** Displays **Transport** (`car_km_week`, `bus_km_week`, `train_km_week`) and **Household Electricity** (`electricity_kwh_month`) separately, plus an accessible `TransportElectricityComparisonChart` ([CarbonCharts.tsx](components/nova/CarbonCharts.tsx)).
- **Conditional combined total & no silent zeroing:** Shows the **Combined Total** card only when both Transport and Household Electricity are calculable; otherwise explains partial coverage, labels missing/skipped categories as **"Not calculated — missing data"** or **"Skipped"**, and displays `"Insufficient information for a carbon estimate"` when neither is calculable.
- **Qualitative habit guidance:** Renders **Food** and **Consumer Purchases** qualitatively without numeric `kg CO₂e` totals and links to `/recommendations`.
- **Methodology & sources:** Collapsible section displaying UBA Germany reference factors, registry version (`1.0.0-rc.1`), and estimate disclaimer.
- **Tests & checklist:** Covered by [`__tests__/carbonResults.test.tsx`](__tests__/carbonResults.test.tsx) (`npx jest`) and [`docs/carbon-results-test-cases.md`](docs/carbon-results-test-cases.md).

#### Updated Live Screenshots (`04 Carbon Insight`)

| 1. Top — Partial Total & Category Cards | 2. Middle — Comparison Chart & Qualitative Guidance | 3. Bottom — Methodology, CTAs & National Trend |
| :---: | :---: | :---: |
| <img src="requirements/04_Carbon_Insight_Top.jpg" alt="04 Carbon Insight top view" width="230" /> | <img src="requirements/04_Carbon_Insight_Middle.jpg" alt="04 Carbon Insight middle view" width="230" /> | <img src="requirements/04_Carbon_Insight_Bottom.jpg" alt="04 Carbon Insight bottom view" width="230" /> |

- **1. Top (`04_Carbon_Insight_Top.jpg`):** Shows the **Partial Estimated Footprint** header (`Your week in CO₂e`), coverage note, **Combined Partial Total** card (`58.14 kg CO₂e / week` and `3023.12 kg CO₂e / year` annualized) with the weekly shares donut chart, and separate **Transport** (`57.20 kg CO₂e / week`, `Included`) and **Household Electricity** cards.
- **2. Middle (`04_Carbon_Insight_Middle.jpg`):** Shows the **Household Electricity** card (`0.94 kg CO₂e / week`), the **Transport vs. Electricity** horizontal comparison bar chart, detailed per-input shares (`Car 14.1%`, `Local bus 46.4%`, `Regional train 37.8%`, `Home electricity 1.6%` with factor years), and the **Qualitative Habit Guidance** card for **Food & Consumer Purchases** (no numeric `kg CO₂e`).
- **3. Bottom (`04_Carbon_Insight_Bottom.jpg`):** Shows the collapsible **Methodology & Sources** card (`German Environment Agency (Umweltbundesamt) · Registry 1.0.0-rc.1`), **Review assessment** and **Discover matching quests** buttons, and **Germany's national CO₂** historical trend (`1990–2025`, `1054.8` to `573.5` million tonnes, Our World in Data / Global Carbon Budget 2026).

## 8-Screen Showcase

| 01 · Welcome | 02 · Home | 03 · Lifestyle Assessment | 04 · Carbon Insight |
| :---: | :---: | :---: | :---: |
| <img src="requirements/01_Welcome.svg" alt="01 Welcome screen" width="180" /> | <img src="requirements/02_Home.svg" alt="02 Home screen" width="180" /> | <img src="requirements/03_Lifestyle_Assessment.svg" alt="03 Lifestyle Assessment screen" width="180" /> | <img src="requirements/04_Carbon_Insight.svg" alt="04 Carbon Insight screen" width="180" /> |

| 05 · Smart Recommendations | 06 · Challenge Library | 07 · Challenge Details | 08 · Completed (Progress) |
| :---: | :---: | :---: | :---: |
| <img src="requirements/05_Smart_Recommendations.svg" alt="05 Smart Recommendations screen" width="180" /> | <img src="requirements/06_Challenge_Library.svg" alt="06 Challenge Library screen" width="180" /> | <img src="requirements/07_Challenge_Details.svg" alt="07 Challenge Details screen" width="180" /> | <img src="requirements/08_Challenge_Progress_Completed.svg" alt="08 Challenge Progress Completed screen" width="180" /> |

<details>
<summary>Bonus variant: 08 · Active Progress</summary>
<p align="center">
  <img src="requirements/BONUS_08_Active_Progress_Variant.svg" alt="Active Progress variant screen" width="200" />
</p>
</details>

## Updated Live Screenshots

These three captures show the populated `/insights` screen from top to bottom as you scroll. The original showcase image above remains unchanged.

<p align="center">
  <img src="requirements/04_Carbon_Insight_Top.jpg" alt="Carbon Insight screen: combined footprint and transport summary" width="390" />
</p>

<p align="center">
  <img src="requirements/04_Carbon_Insight_Middle.jpg" alt="Carbon Insight screen: electricity, comparison chart, and weekly input breakdown" width="390" />
</p>

<p align="center">
  <img src="requirements/04_Carbon_Insight_Bottom.jpg" alt="Carbon Insight screen: methodology, actions, and Germany emissions trend" width="390" />
</p>

## Lifestyle Assessment Questionnaire V2

The 20 prompts cover travel, electricity, food, consumption and shared preferences. SQLite preserves answered, unknown, skipped and untouched states. Review optional carbon confirmations before saving.
## How it works

1. On startup, the app initializes `greenquest.db`, checks and applies schema migrations, and hydrates the Zustand store from SQLite.
2. A one-time migration imports legacy onboarding answers from AsyncStorage. New app data is written to SQLite.
3. V2 answers supply the rule engine through a separate recommendation adapter.
4. Joining a challenge creates (or resumes) that day's participation, which moves **Joined → In Progress → Completed**: **Start quest** begins the activity, and each check-in is saved to the local activity log. GreenPoints are awarded once, in the same transaction that completes the participation, and are recorded as a reward transaction. The device's local calendar date decides the day, so the next day the challenge is Available again and a new participation is created; earlier participations are kept.
5. [Weekly carbon estimation](lib/weeklyCarbon.ts) recalculates on save and hydration.

## How recommendations work

The [application bridge](lib/recommendations.ts) combines assessment answers, activity inputs and preferences with the catalogue and participation history. The [rule engine](src/services/recommender/ruleEngine.ts) filters prior participation and checks feasibility, including available time and equipment. It ranks candidates using factors including habits, difficulty and preferred focus. If none qualify, it can return starter challenges or fall back to the catalogue, so the usual filters are not guaranteed in that path.

The [predictor interface](src/services/recommender/index.ts) falls back to rules when no model is supplied, prediction fails or the result is invalid. Accepted predictions need catalogue IDs, explanations and finite scores. The current app supplies no model. Before deployment, enforce feasibility on predictions and review the fallback pool. The [current scoring rules](docs/recommendation-rules.md) reward estimated weekly reductions and high-emission categories. Evaluate whether that weighting supports achievable participation.

### Planned supervised learning

Collect suitable user-level data on lifestyle, preferences, challenge suitability and willingness to participate. Explore and clean responses, engineer features and keep each participant in a single split where repeated observations exist. Fit preprocessing on training data. Compare Logistic Regression and Random Forest against a baseline using metrics appropriate to the observed labels. Select and integrate a model only if evaluation supports it, retaining feasibility checks and rule fallback.

Stated willingness and observed participation are different outcomes. Neither national statistics nor conversion tables supply labelled user decisions. Research responses require separate handling from app profiles. Keep identifiable or sensitive raw responses out of the repository.

## Environmental data and reproducibility

### Our World in Data

The [OWID analysis](GQuest_EDA_OWID/README.md) covers 56,269 location-year rows and 79 columns from 1750–2025. The [CSV](GQuest_EDA_OWID/outputs/owid_environmental_statistics.csv) and [JSON](GQuest_EDA_OWID/outputs/owid_environmental_statistics.json) contain German CO₂, per-capita CO₂ and total greenhouse gas series for 1990–2025. Total GHG is unavailable for 2025. These national trends provide context and cannot convert personal activity into emissions.

See the [EDA report](GQuest_EDA_OWID/reports/OWID_EDA_Report.md), [PDF](GQuest_EDA_OWID/reports/OWID_EDA_Report.pdf), [charts](GQuest_EDA_OWID/visualizations/), [tables](GQuest_EDA_OWID/outputs/) and [preprocessing guide](GQuest_EDA_OWID/PREPROCESSING.md). Obtain the [source files](GQuest_EDA_OWID/datasets/README.md), verify [checksums](GQuest_EDA_OWID/datasets/SOURCE_CHECKSUMS.md) and run from the root with base R.

```bash
Rscript GQuest_EDA_OWID/scripts/01_owid_eda.R
Rscript GQuest_EDA_OWID/scripts/02_owid_preprocessing.R
```

Pass ISO alpha-3 codes such as `DEU FRA` to the second script to extend the export.

### UK Government GHG Conversion Factors 2026

The [exploratory analysis](GQuest_EDA_UK_GHG/reports/UK_GHG_EDA_Report.md) examined categories, indicators, units and missingness. Of 8,740 records, 7,035 have numeric conversion values and 1,705 are missing. These include different conversion types. Screening identified 3,429 candidates and retained 17 UK references for [geographic assessment](GQuest_EDA_UK_GHG/reports/UK_GHG_Emission_Factor_Assessment.md). UK rates remain reference data. German travel patterns and electricity supply require local evidence.

Follow the [official workbook instructions](GQuest_EDA_UK_GHG/datasets/README.md) and [ordered reproduction guide](GQuest_EDA_UK_GHG/README.md) for inspection, EDA, assessment, preprocessing, audit and PDF generation. The Linux workflow uses R, readxl, jsonlite, PNG support and GNU checksum tools. The independent check uses Python 3. PDF generation uses Bash, Pandoc, XeLaTeX and the listed fonts. Read the [consolidated academic report](GQuest_EDA_UK_GHG/reports/UK_GHG_Final_Report.pdf).

### German Umweltbundesamt (UBA)

The [registry](GQuest_EDA_UK_GHG/outputs/greenquest_emission_factors.json) release `1.0.0-rc.1` (schema `1.0.0`) contains four validated core candidates for technical review. Android device verification remains pending.

| Activity | kg CO₂e per unit | Unit | Reference year |
|---|---:|---|---|
| Average passenger car | 0.164 | passenger-km | 2024 |
| Local bus | 0.090 | passenger-km | 2024 |
| Regional railway | 0.044 | passenger-km | 2024 |
| Household electricity | 0.406 | kWh | 2025, provisional national proxy |

See the [source records](GQuest_EDA_UK_GHG/outputs/german_emission_factor_sources.csv) and [preprocessing methodology](GQuest_EDA_UK_GHG/PREPROCESSING.md). National assumptions limit individual precision. These factors cover selected emissions and do not provide a full lifecycle inventory.

## Carbon estimation

The [offline engine](lib/weeklyCarbon.ts) uses the German release candidate. See [coverage and limitations](docs/carbon-estimation.md).

The app follows the R method for eligible activities.

- Travel = personal weekly distance × applicable passenger-kilometre factor. National occupancy is embedded (1.4 people per average car). Never divide again. Confirm service type for generic bus and rail answers and avoid counting a journey under two codes.
- Electricity = monthly household kWh × 12 / 52 / residents × electricity factor. Equal allocation assumes a positive whole number of residents. The proxy includes upstream emissions. Avoid adding overlapping losses or counting vehicle charging twice. The R reference calculator withholds a positive electricity estimate when overlapping vehicle charging cannot be reliably separated.

Keep missing or unsupported estimates unavailable and mark incomplete totals partial. Only confirmed zero activity warrants a zero quantity. Food, waste and general consumption remain qualitative. The covered total for selected travel and home electricity is only part of a personal footprint.

## Technology and layout

[Declared dependencies](package.json) include Expo SDK 58, React 19.3.0, React Native 0.88.1, TypeScript 6.0, Expo Router 58, Expo SQLite 58 and Zustand 5. The interface uses NativeWind 4, Tailwind CSS 3, React Native Reanimated, SVG, Lucide icons and RN Primitives. Android is the primary target. iOS and web development commands do not establish feature parity.

```text
G-Quest/
├── app/                 Expo Router screens
├── components/          Shared interface and NOVA screens
├── lib/                 Domain, SQLite, calculator and application tests
├── src/                 Recommendation services and supporting types
├── store/               Zustand application state
├── assets/              Branding and images
├── docs/                Technical and design notes
├── requirements/        Design references
├── __tests__/           Jest suites
├── GQuest_EDA_OWID/     National statistics
└── GQuest_EDA_UK_GHG/   Factor analysis, registry and validation
```

## Installation and builds

Use npm and a compatible Node.js version such as Node 24.3+ within the 24.x line. Database tests require Node SQLite and module hooks. From the repository root run the following.

```bash
npm ci
npm run start
```

Use `npm run android` with Android Studio, the Android SDK and a device or emulator. Use `npm run ios` on macOS with Xcode and a simulator or device. Use `npm run web` for the web development server.

The linked v1.0.0 arm64 APK is a preview. For a local Android build, run `npx expo prebuild --platform android` then `./gradlew assembleRelease` inside `android/`. The usual output is `android/app/build/outputs/apk/release/app-release.apk`. Configure production signing separately. For authenticated EAS builds, [build profiles](eas.json) include `preview` for internal Android APK distribution and `ios-simulator`.

## Testing and validation

| Command | Scope |
|---|---|
| `npm test` | tsx and Node tests for calculator, profiles, recommendations, database and participation |
| `npx jest` | Jest and ts-jest questionnaire, rules and predictor fallback suites |
| `npx tsc --noEmit` | TypeScript checks |

The [R quality audit](GQuest_EDA_UK_GHG/reports/UK_GHG_Final_Quality_Audit.md) covers 29 original and 90 independent calculator cases, 10 preprocessing checks and 31 audit checks, including reproducibility. The [Python verification](GQuest_EDA_UK_GHG/audit/Independent_Validation_Report.md) reads the workbook and saved results, checks CSV/JSON consistency and hashes, and recomputes examples. Android needs separate integration tests.

## Privacy and data handling

[SQLite persistence](lib/database.ts) keeps profile details (name, age and sex response), optional photo data, assessment answers, activity inputs, challenge participation and points locally. The [photo picker](lib/profilePhoto.ts) supports choosing a photo from the gallery. Local storage alone provides no guarantee of encryption, anonymity or regulatory compliance.

## License and attribution

See the [MIT license](LICENSE) and its existing copyright notice. Third-party data retain their own terms. Credit [Our World in Data and underlying providers](GQuest_EDA_OWID/datasets/README.md), including Global Carbon Budget (2026) and Jones et al. (2025), for the selected national series.

Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). UK source © Crown copyright 2026. German data © Umweltbundesamt. GreenQuest extracted and summarized UK records, selected German rows, translated labels, converted units and added metadata. Retain the [source and modification notices](GQuest_EDA_UK_GHG/README.md#source-attribution) with redistributed extracts.

## AI Assistance

ChatGPT and OpenAI Codex were used to support software development, data analysis, testing, debugging, and documentation. The project team remains responsible for the implementation, methodological decisions, validation, and academic integrity of the project.
