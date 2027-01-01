# Monthly personal carbon estimate

Insights and Completed display the same indicative monthly result (kg CO₂e per average month) from the last confirmed V2 assessment. This covers selected travel and home electricity. It excludes food, purchases and challenge rewards. It cannot measure avoided emissions or support formal reporting.

## Inputs and boundaries

[German registry](../GQuest_EDA_UK_GHG/outputs/greenquest_emission_factors.json) schema 1.0.0, dataset 1.0.0-rc.1, technical review only. The offline engine requires a single verified German core candidate per ID with matching units. Each result retains the registry record with its source, year, scope, upstream boundary and occupancy assumptions.

| Activity | ID | Eligibility for positive quantities |
|---|---|---|
| Personal car travel | de.car_average | Driver or passenger distance |
| Bus | de.bus_local | All reported distance confirmed local |
| Train | de.rail_regional | All reported distance confirmed regional |
| Household electricity | de.electricity_household | Positive integer residents and vehicle charging excluded |

Multiply personal weekly passenger-km by kg CO₂e/passenger-km once. Transport uses 2024 national averages including energy supply. Occupancy is already embedded. When several modes are positive, confirm disjoint segments or all positive transport is withheld. Mixed or unconfirmed service is excluded for that mode. Each activity has one slot.

Multiply household kWh/month by 12, divide by 52 and residents, then multiply by kg CO₂e/kWh. This assumes equal shares and a provisional 2025 national proxy. Do not add further upstream or charging emissions. Leave the confirmation unchecked when charging cannot be separated.

## Interpretation and storage

An explicit zero contributes zero even without service or residents. This intentionally handles the hidden household-size field differently from the R monthly helper. Unknown, skipped and untouched remain distinct exclusions. Coverage counts included categories out of four, including explicit zeros. A partial sum includes only eligible categories. All four means complete within scope. No eligible category yields an unavailable total. Sum before rounding to two decimals. The engine works per week internally; the reporting boundary multiplies the unrounded weekly values by 52/12 (GQUEST-24), so displayed values are kg CO₂e per average month, and the annualized figure is monthly × 12 (equal to weekly × 52). Verified against GQUEST-24 Tests A, B and C in lib/gquest24.test.mjs. Factors remain provisional, not approved production factors.

The optional carbonContext list in the existing SQLite V2 JSON stores only affirmative review confirmations. Older V2 records have none. Changes to transport quantities clear transport confirmations and electricity edits clear charging confirmation. No SQLite schema changes. Older builds with strict two-key V2 checks may reject extended records. Avoid downgrading after saving confirmations. V1 drafts require review and confirmation. Legacy activity inputs remain separate for compatibility. The old activity link opens assessment. No flags are added to survey predictors or recommendation scoring.

Run npm test for R fixture comparisons and SQLite checks. On Android verify review, save, Impact, Completed, force-stop and reopen, then change a quantity and verify renewed exclusions.
