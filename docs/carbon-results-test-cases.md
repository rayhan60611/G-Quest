# Carbon Footprint Results Screen (`04 Carbon Insight`) — Test Cases & Android Checklist

> **Related Tasks:** `GQUEST-25` (Weekly Carbon Calculator), `GQUEST-53` (Questionnaire V2 & Store Integration)  
> **Files:** `lib/carbonResultsViewModel.ts`, `components/nova/CarbonCharts.tsx`, `components/nova/Screens.tsx` (`CarbonInsightScreen`), `app/insights.tsx`, `__tests__/carbonResults.test.tsx`

---

## 1. Automated Jest Test Cases (`__tests__/carbonResults.test.tsx`)

| # | Scenario | Input Summary | Expected UI / View-Model State |
| :--- | :--- | :--- | :--- |
| **1** | **Both Available (User A — Public Transport)** | `car=0`, `bus=30`, `train=60`, `electricity=180`, `household_size=2` (confirmations enabled), `beef=1`, `chicken=3`, `veg=10`, `clothing=1`, `electronics=0` | • Banner shows **Partial Estimated Footprint**<br>• **Combined Total** card is shown (`kg CO₂e / week` + annualized)<br>• **Transport** & **Household Electricity** cards both show `Included` with `kg CO₂e / week`<br>• **Food & Consumer Purchases** show qualitative guidance only (no numeric `kg CO₂e`) |
| **2** | **One Category Missing (User B — Frequent Car)** | `car=150`, `bus=0`, `train=10`, `electricity=unknown`, `household_size=skipped` | • **Transport** card shows `Included` + `kg CO₂e / week`<br>• **Household Electricity** card shows `Not calculated — missing data` (never `0 kg CO₂e`)<br>• **Combined Total** is hidden; partial-coverage note explains only Transport is included |
| **3** | **All Missing / Skipped** | Transport `skipped`, Electricity `unknown`, Household size `skipped` | • Empty state displays **`Insufficient information for a carbon estimate`**<br>• **Combined Total** and comparison chart are hidden<br>• Transport shows `Skipped`, Electricity shows `Not calculated — missing data`<br>• **Review assessment** CTA remains accessible |
| **4** | **Source Notes & Period Consistency** | `car=40`, `electricity=120`, `household_size=2` (`separatePower`) | • All numeric values use consistent `kg CO₂e / week` unit/period<br>• Collapsible **Methodology & Sources** displays `Germany (DE)`, `1.0.0-rc.1`, UBA 2024/2025 factor notes, and partial-estimate disclaimer |

---

## 2. Android Screenshot Verification Checklist (for Jira Attachment)

Verify on an Android device/emulator (`360–412 dp` width) before attaching screenshots to Jira:

- [ ] **Partial Estimated Footprint** header and partial-coverage note are clearly visible above the fold.
- [ ] **Both Available state:** Combined Total card, Transport card, Household Electricity card, and Transport vs. Electricity bar chart render without text clipping or overlap.
- [ ] **One Category Missing state:** Missing category displays `Not calculated — missing data` or `Skipped` badge (not `0 kg CO₂e`) and Combined Total is hidden.
- [ ] **All Missing state:** `"Insufficient information for a carbon estimate"` is shown with working `"Review assessment"` button (`>= 44×44 dp`).
- [ ] **Qualitative Habit Guidance:** Food & Consumer Purchases appear in their own card with no numeric `kg CO₂e` totals and link cleanly to `05 Smart Recommendations`.
- [ ] **Methodology & Sources:** Tapping `Show` / `Hide` expands UBA source notes and reference years cleanly.
- [ ] **Accessibility:** TalkBack reads category cards, comparison chart summary, and expand/collapse state accurately.
