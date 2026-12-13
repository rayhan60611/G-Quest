# UK Government GHG Conversion Factors for Company Reporting

Base R 4.6.2 inspection of the [local workbook](../datasets/README.md) found two worksheets. Dimensions below include formatting.

- **Front page** spans A1–AV24 (24 rows, 48 columns). Populated cells span A1–E24. The 2026 flat file is marked Final, version 1.2, updated 10 July 2026, with the next publication scheduled for June 2027. The file modification timestamp is 28 July 2026 UTC.
- **Factors by Category** spans A1–J8748 (8,748 rows, 10 columns). Rows 1–3 contain titles and a freeze-pane note. Row 4 is blank. C5 labels the category group. Row 6 contains the headers. Rows 7–8746 contain 8,740 records with IDs. Row 8747 is blank and B8748 contains END.

| Column | Header | Stored type when populated | Blank cells in records |
|---|---|---|---:|
| A | ID | Text | 0 |
| B | Scope | Text | 0 |
| C | Level 1 | Text | 0 |
| D | Level 2 | Text | 0 |
| E | Level 3 | Text | 3 |
| F | Level 4 | Text | 8,306 |
| G | Column Text | Text | 1,298 |
| H | UOM | Text | 0 |
| I | GHG/Unit | Text | 0 |
| J | GHG Conversion Factor 2026 | Numeric | 1,705 |

Column J contains 7,035 numeric cells. Front page D14 says version 1.2 corrected unavailable values previously shown as zero for some well-to-tank car and hotel stay factors. Preserve blanks as missing. The note does not explain every blank.

The [EDA](UK_GHG_EDA_Report.md) subsequently checked A6–J8746 with readxl. The [assessment](UK_GHG_Emission_Factor_Assessment.md) reviewed units, boundaries and geographic applicability.
