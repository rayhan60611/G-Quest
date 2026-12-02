# GreenQuest Recommendation Rules & Fallback Architecture

> **Jira Task:** Implement Rule-Based Sustainability Challenge Recommendations and Fallback  
> **Module:** `src/services/recommender/` (`types.ts`, `ruleEngine.ts`, `index.ts`)  
> **App Bridge:** `lib/recommendations.ts` → `Home` (`02`), `Smart Recommendations` (`05`), and `Completed / Find Next Quest` (`08`)

---

## 1. Architecture Overview

GreenQuest uses an **offline-first, separable recommender** (`src/services/recommender/`):

1. **`getRecommendedChallenges(input, mlPredictor?)`** (`index.ts`):
   - Attempts on-device ML inference when an `MlModelPredictor` is provided and returns valid, non-empty recommendations.
   - Catches any inference error, missing model, invalid output, or empty array and transparently falls back to `getRuleBasedRecommendations(input)`.
   - Every returned item is tagged with `source: "ml" | "rules"`.
2. **`getRuleBasedRecommendations(input)`** (`ruleEngine.ts`):
   - Pure, deterministic TypeScript function that filters by feasibility, scores by footprint hotspot + lifestyle habits + difficulty, and generates honest, explainable `reason` strings.

---

## 2. Exclusion & Feasibility Rules

Before scoring, candidate challenges from `CHALLENGES` (`lib/challenges.ts`) are filtered:

1. **Participation History:** Exclude any challenge in `activeChallengeIds`, `completedChallengeIds`, or `skippedChallengeIds`.
2. **Bicycle Feasibility:** Exclude challenges with `requiresBicycle: true` when `hasBicycle === false` OR `commuteDistanceKm > maxCommuteDistanceKm` (default `10 km`).
3. **Housing Feasibility:** Exclude challenges with `requiresHouse: true` (e.g., `garden-composting`) when `housingType` is `"apartment"` or `"shared_flat"`.
4. **Daily Time Budget:** Exclude challenges where `requiredTimePerDayMins > feasibleTimePerDayMins`.
5. **Empty-Match Fallback:** If no feasible uncompleted challenges remain, fall back to universal low-barrier starter challenges (`!requiresBicycle && !requiresHouse && (isStarter || difficulty === "easy")`) sorted deterministically by `id`.

---

## 3. Scoring Rules

Each feasible challenge starts with a baseline impact weight (`estimatedWeeklyCo2eReductionKg * 0.25`) and receives additive points:

| Rule | Condition | Score Boost |
| :--- | :--- | :--- |
| **Footprint Hotspot** | `challenge.category === topFootprintCategory` (or highest `kg CO₂e/week` slice) | `+6.0 + (estimatedWeeklyCo2eReductionKg * 0.8)` |
| **Car Commuter** | `commuteMode === "car"` & `category === "transport"` | `+4.0` (`car_commuter` tag) / `+2.0` |
| **Transit Commuter** | `commuteMode === "public_transit"` & `public_transit` tag | `+3.0` |
| **High Heating / Energy** | `heatingHabit === "high"` & `category === "energy"` | `+4.0` (`thermostat` / `standby_energy`) / `+2.0` |
| **Frequent Meat Diet** | `dietType === "omnivore_frequent_meat"` & `category === "diet"` | `+4.0` (`plant_forward`) / `+2.0` |
| **Single-Use Plastic** | `singleUsePlasticFreq` is `"often"` or `"always"` & (`category === "waste"` or `reusable_plastic` tag) | `+4.0` |
| **Habit Formation** | `preferredDifficulty === "easy"` or `completedCount === 0`, & `difficulty === "easy"` | `+2.5` |
| **Difficulty Match** | `preferredDifficulty === "medium"` (`+1.5`) or `"hard"` (`+2.0`) | `+1.5` / `+2.0` |

Ties are broken deterministically by `challenge.id.localeCompare(...)`.

---

## 4. Honest, Compliant Reason Copy

Reasons explain *why* the challenge fits the user's habit or estimated footprint hotspot and quote the **estimated** weekly reduction potential (never claiming "measured CO2 savings" or "verified savings"), e.g.:

- Hotspot match: `"Transport is your largest estimated footprint area—building this habit can cut ~4.5 kg CO₂e/week."`
- Habit match: `"You commute by car—swapping trips can cut an estimated ~3.2 kg CO₂e/week."`
- Cold-start / fallback: `"A low-barrier starter habit that can cut an estimated ~2.4 kg CO₂e/week."`

---

## 5. Sample Inputs & Outputs (Survey Baseline)

| Profile | Key Traits & Hotspot | Top Recommended Challenge | Excluded Examples |
| :--- | :--- | :--- | :--- |
| **S01** (Short-Trip Car Commuter) | `car`, `4 km`, `hasBicycle: true`, `apartment`, `15 min`, hotspot: `diet` (`24.0 kg`) | `plant-based-meal` (`Diet is your largest estimated footprint area...`) | `garden-composting` (apartment) |
| **S02** (Long-Distance Car Commuter) | `car`, `28 km`, `hasBicycle: false`, `house`, `20 min`, hotspot: `transport` (`47.6 kg`) | `public-transport-day` (`Transport is your largest estimated footprint area...`) | `car-free-commute` (no bike & >10 km) |
| **S03** (High-Energy Apartment Student) | `public_transit`, `hasBicycle: false`, `apartment`, `heating: high`, `10 min`, hotspot: `energy` (`25.0 kg`) | `thermostat-trim` (`Home energy is your largest estimated footprint area...`) | `car-free-commute`, `garden-composting`, `device-longevity` (>10 min) |
| **S09** (Waste Hotspot in Shared Flat) | `bicycle`, `shared_flat`, `plastic: always`, `10 min`, hotspot: `waste` (`6.5 kg`) | `reusable-kit` (`Waste is your largest estimated footprint area...`) | `garden-composting` (shared flat) |
| **S10** (Cold-Start Missing Inputs) | All lifestyle/footprint fields `null`, `preferredDifficulty: "easy"` | Deterministic starter challenges (`energy-saver`, `plant-based-meal`, etc.) | None (safe defaults) |

---

## 6. Verification

Run the Jest unit tests (`__tests__/ruleEngine.test.ts`), existing domain tests, and TypeScript check:

```bash
npx jest
npm test
npx tsc --noEmit
```
