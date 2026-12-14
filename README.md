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
| Android integration of the German registry | Pending |
| User survey analysis | Planned |
| Logistic Regression and Random Forest | Both planned |
| Model comparison, evaluation and integration | Planned, subject to evidence of suitability |

## Using the app

- **Profile and assessment.** Set up a profile, choose an avatar or optional photo and revisit preferences. The [Q1–Q13 questionnaire](lib/lifestyleQuestionnaire.ts) distinguishes answered, unknown and skipped responses and uses conditional questions.
- **Challenges.** Browse and filter the [nine challenges](lib/challenges.ts), review recommendations and details, join a challenge and record progress through self-reported check-ins.
- **History and rewards.** Review active and completed activities, GreenPoints totals and transaction history. Completion earns points once per challenge per local day. Points measure participation and do not certify avoided emissions. See [reward rules](docs/points-and-rewards.md).
- **Environmental awareness.** Enter weekly car travel and electricity use to view indicative estimates in Insights. See [calculation boundaries](#carbon-estimation).

## Screens

| Route | Screen | What it does |
| --- | --- | --- |
| `/` | Welcome / profile setup | Collects required profile details, then starts onboarding or returns the user to their next step. |
| `/assessment` | Lifestyle assessment | Progressive `Q1–Q13` tri-state questionnaire with conditional fields, validation, and review/edit. |
| `/activity` | Weekly activity input | Collects car kilometres and home electricity use for the estimate. |
| `/home` | Home dashboard | Shows points, completed challenges, the active quest, and suggested challenges with tailored reasons. |
| `/recommendations` | Smart recommendations | Displays ranked challenges, footprint/habit reasons, and estimated weekly CO₂e potential. |
| `/library` | Challenge library | Searches and filters the challenge catalog across Mobility, Food, Energy, and Waste. |
| `/details/[id]` | Challenge details | Shows a selected challenge and lets the user join or resume it. |
| `/active` | Active progress | Shows the active challenge, check-ins, and progress toward its target. |
| `/completed` | Completion | Celebrates a completed challenge, shows points awarded, and suggests the next quest. |
| `/insights` | Carbon insight | Displays the estimate based on saved weekly activity inputs. |
| `/profile` | Profile | Updates the user's saved profile and optional photo. |

The typical first-use flow is **profile → assessment → activity input → insights → home**. The bottom navigation provides **Home**, **Explore** (recommendations), **Active**, and **Impact** (insights). The Library and Challenge Details can be opened from relevant screens.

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

## Lifestyle Assessment Questionnaire (Q1–Q13)

The `/assessment` screen implements the **GQUEST-23** progressive questionnaire (`Intro / Privacy Note → Steps 1–5 → Review & Edit → Summary`). Every field is stored in SQLite using an explicit tri-state contract (`{ state: 'answered' | 'unknown' | 'skipped', value }`), so missing or unknown answers are never silently converted to `0`.

| Step | ID | Field | Type / Unit | Rules & Notes |
| --- | --- | --- | --- | --- |
| **1. Transport** | Q1 | `car_km_week` | Decimal `≥ 0` (`km/week`) | Personal travel as driver or passenger |
| | Q2 | `bus_km_week` | Decimal `≥ 0` (`km/week`) | Weekly bus travel |
| | Q3 | `train_km_week` | Decimal `≥ 0` (`km/week`) | Weekly train / rail travel |
| | Q4 | `car_occupants_avg` | Integer `≥ 1` (`persons`) | **Conditional:** shown only when `car_km_week > 0`; cleared otherwise |
| **2. Household Electricity** | Q5 | `electricity_kwh_month` | Decimal `≥ 0` (`kWh/month`) | Optional estimate from an electricity bill |
| | Q6 | `household_size` | Integer `≥ 1` (`persons`) | **Conditional:** shown only when `electricity_kwh_month > 0`; never assumed to be `1` |
| **3. Food** | Q7 | `beef_meals_week` | Integer `≥ 0` (`meals/week`) | Shapes recommendations only |
| | Q8 | `chicken_meals_week` | Integer `≥ 0` (`meals/week`) | Shapes recommendations only |
| | Q9 | `vegetarian_meals_week` | Integer `≥ 0` (`meals/week`) | Meals without meat or fish; recommendations only |
| **4. Consumer Purchases** | Q10 | `clothing_items_month` | Integer `≥ 0` (`items/month`) | New clothing items (excluding second-hand); recommendations only |
| | Q11 | `electronics_items_year` | Integer `≥ 0` (`items/year`) | Devices (phone, laptop, tablet; not accessories); recommendations only |
| **5. Challenge Preferences** | Q12 | `preferred_focus` | Single choice | `Transport`, `Home energy`, `Food`, `Shopping`, or `No preference` |
| | Q13 | `time_budget_band` | Single choice | `Under 30 min`, `30-60 min`, `1-2 hours`, `Over 2 hours`, or `Not sure` |

> **Partial coverage & honesty:** Only answered Transport (`Q1–Q4`) and Electricity (`Q5–Q6` with `household_size`) inputs contribute to the indicative partial CO₂e estimate. If all numeric estimate inputs are unknown or skipped, the app displays `"Insufficient information for a carbon estimate"` rather than `0 kg CO₂e`.

## How it works

1. On startup, the app initializes `greenquest.db`, checks and applies schema migrations, and hydrates the Zustand store from SQLite.
2. A one-time migration imports legacy onboarding answers from AsyncStorage. New app data is written to SQLite.
3. Assessment answers and weekly activity inputs are mapped by `lib/recommendations.ts` to `src/services/recommender/`. `getRecommendedChallenges()` attempts an optional ML predictor first and falls back to `getRuleBasedRecommendations()`. See [`docs/recommendation-rules.md`](docs/recommendation-rules.md) for rule details.
4. Joining a challenge creates (or resumes) that day's participation, which moves **Joined → In Progress → Completed**: **Start quest** begins the activity, and each check-in is saved to the local activity log. GreenPoints are awarded once, in the same transaction that completes the participation, and are recorded as a reward transaction. The device's local calendar date decides the day, so the next day the challenge is Available again and a new participation is created; earlier participations are kept.
5. The carbon calculator in `lib/carbonCalculator.ts` validates weekly input and computes a category estimate using prototype coefficients. See [`docs/carbon-estimation.md`](docs/carbon-estimation.md) for formulas, limits, and caveats.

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

The [registry](GQuest_EDA_UK_GHG/outputs/greenquest_emission_factors.json) release `1.0.0-rc.1` (schema `1.0.0`) contains four validated core candidates for technical review. Android integration remains pending.

| Activity | kg CO₂e per unit | Unit | Reference year |
|---|---:|---|---|
| Average passenger car | 0.164 | passenger-km | 2024 |
| Local bus | 0.090 | passenger-km | 2024 |
| Regional railway | 0.044 | passenger-km | 2024 |
| Household electricity | 0.406 | kWh | 2025, provisional national proxy |

See the [source records](GQuest_EDA_UK_GHG/outputs/german_emission_factor_sources.csv) and [preprocessing methodology](GQuest_EDA_UK_GHG/PREPROCESSING.md). National assumptions limit individual precision. These factors cover selected emissions and do not provide a full lifecycle inventory.

## Carbon estimation

**Current prototype.** The [weekly calculator](lib/carbonCalculator.ts) uses 0.20 kg CO₂e/km by car and 0.40 kg CO₂e/kWh. The [input limits and rounding](docs/carbon-estimation.md) apply to this two-input estimate. The questionnaire separately accounts for car occupants, uses generic bus and train rates of 0.089 and 0.041 kg CO₂e/km respectively and uses 4.33 weeks per month for shared electricity. These prototype estimates are unsuitable for emissions reporting.

**R reference method for future integration.** Calculate weekly kg CO₂e for each covered activity using the following quantities.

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
