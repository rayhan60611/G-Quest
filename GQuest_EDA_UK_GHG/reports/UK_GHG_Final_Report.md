```{=latex}
\thispagestyle{empty}
\begingroup\sffamily
{\large Frankfurt University of Applied Sciences\par}
\vspace{30mm}
{\color{pine}\fontsize{37}{42}\selectfont\bfseries GreenQuest\par}
\vspace{5mm}
\begin{flushleft}\fontsize{21}{27}\selectfont\bfseries

UK Greenhouse Gas Conversion Factors: Exploratory Data Analysis, German Applicability Assessment and Data Preprocessing

\end{flushleft}
\vspace{9mm}
{\color{pine}\rule{28mm}{1pt}\par}
\vspace{5mm}

\textbf{Project} \quad Personalized Green Habit Recommender\par

\vfill

\textbf{Dataset year} \quad 2026\par

\textbf{Dataset release} \quad 1.0.0-rc.1\par

\textbf{Report date} \quad 13 December 2026\par

\textbf{Document status} \quad Technical and Academic Review\par

\endgroup
```

\clearpage
\tableofcontents
\clearpage

# Abstract

GreenQuest needs an interpretable way to estimate the emissions associated with selected weekly activities in Germany. The study investigated which records in the UK Government’s 2026 conversion workbook could inform that estimate, and which local evidence could support a numerical calculation.

An R workflow reconciled the Excel import with the underlying workbook cells. Of 8,740 records, 7,035 contained a number. Only 2,622 contained an available total greenhouse gas (GHG) rate. Other numeric entries described individual gas contributions or energy conversions. Screening produced 3,429 candidates and 17 UK references. None provided a defensible basis for scaling UK rates to Germany.

For the German registry, the study selected published Umweltbundesamt (UBA) passenger transport averages for 2024 and a provisional electricity estimate for 2025. Four core rates yield 31.89 kg CO₂e per person in an illustrative week. That subtotal depends on the specified journeys, household allocation and exclusion of overlapping charging. Independent tests exposed duplicate counting and incomplete coverage handling in the R calculator. Corrections left the exported rates unchanged. The release candidate is ready for technical review. Android integration remains pending.

# 1. Introduction

GreenQuest recommends sustainable actions that people can reasonably adopt and repeat. A feasible challenge may be useful even when its estimated carbon benefit is small. The recommendation system considers preferences, time constraints and difficulty as well as emissions-related signals. The primary goal is achievable habit formation.

## Research question and scope

Can a reporting workbook designed for UK organisations support activity estimates for individuals in Germany? The central test is whether the activity, unit, geographic setting and accounting boundary all match the quantity a person can report.

The analysis therefore separates three decisions. First, identify what each source record measures. Second, determine whether German evidence covers the same activity. Third, specify when an estimate must be withheld. The result is a reference calculation for selected travel and home electricity. It provides no evidence of verified savings, behavioural change or a complete personal footprint.

\clearpage

# 2. Dataset sources and selection

## The UK reporting workbook

The Department for Energy Security and Net Zero (DESNZ) released its 2026 reporting factors on 11 June and republished the flat file on 31 July [1]. The workbook identifies itself as final version 1.2 with an internal update date of 10 July. The reporting year and the observation years underlying individual factors differ.

The revision matters for interpretation. Some unavailable upstream car factors and hotel entries had appeared as zeros. The revised file restored blanks. Phase 03 compared the local file with the official revised download using SHA-256. The digests matched. Subsequent checks used that pinned digest, reproduced in Appendix C. The methodology paper [2] provides the necessary context on fleet weighting, passenger loads, electricity generation and upstream energy.

## Evidence for Germany

UBA’s comparison of German passenger modes [3] uses the Transport Emission Model (TREMOD) 6.71B. It supplies passenger-based averages for 2024, including energy provision and conversion. UBA’s electricity study [4] separates carbon dioxide, direct greenhouse gases and emissions including upstream processes. Its 2025 values are estimates. We use these sources because their national assumptions and activity definitions are closer to the intended German setting.

**Table 1. Roles of the project datasets**

| Evidence | Appropriate role |
|:----------------------------|:---------------------------------------------------------------|
| Our World in Data (OWID) | Historical country indicators for environmental context. |
| UK conversion workbook | Classification, units, accounting boundaries and reference rates. |
| German UBA tables | Numerical rates for matching activities in Germany. |
| Lifestyle questionnaire | Personal activity quantities, preferences and feasibility constraints. |

The workflow keeps national statistics separate from activity rates. It uses no individual survey records in this analysis. The UK workbook supplies no training observations for personalised recommendations.

## Attribution and reuse

GreenQuest selected and grouped UK records. It translated German labels, converted grams to kilograms and added application metadata. The source notices following the references identify these changes and the applicable reuse terms [5, 6]. Keep them with redistributed extracts.

\clearpage

# 3. Dataset structure and inspection

## Workbook boundaries

An initial Base R inspection read the workbook’s XML, shared strings and cell addresses. Excel’s declared range can extend beyond populated cells, especially on a formatted cover sheet. Table 2 distinguishes that range from the analytical input.

**Table 2. Worksheets in the revised UK flat file [1]**

| Worksheet | Declared range | Dimensions | Analytical use |
|:---------------------|:--------------|:---------------|:--------------------------|
| Front page | A1:AV24 | 24 × 48 | Version and revision note |
| Factors by Category | A1:J8748 | 8,748 × 10 | Import A6:J8746 only |

On the factors sheet, rows 1–3 contain introductory text, row 4 is blank and row 5 labels a category grouping. Row 6 supplies the headers. Rows 7–8746 each contain a factor ID. The import excludes the empty row 8747 and the END marker in B8748. An exported Excel row number therefore equals the one-based analytical row index plus six.

## Import and type control

The first trial with `readxl` inferred the type of Level 4 from a sparse initial sample. It missed all 434 populated entries. These entries include distinctions such as passenger class. Losing them could make distinct activities appear identical.

The corrected import fixes the first nine fields as text and the last as double precision. It preserves IDs exactly, disables whitespace trimming and retains blank cells as missing. The first six columns describe the ID, scope and hierarchy. A qualifier, the activity unit and the output indicator precede the conversion value. Appendix A gives the field-level dictionary.

## Cell-level reconciliation

The independent XML comparison aligned values by address, including blank positions. In 1,200 Level 3 cells, the XML reader initially retained the encoded greater-than sign in vehicle weight labels. Decoding `&gt;` resolved the text differences. All ten columns then matched, including every numeric value and missing position.

The record-level exports retain the original XML decimal representations after numeric verification. This avoids applying display rounding to source factors and preserves a route back to the original workbook for each UK reference.

\clearpage

# 4. Exploratory data analysis

The workbook contains 8,740 rows, ten columns and 8,740 distinct identifiers. There were no repeated IDs, exact duplicate rows or negative values. A unique ID identifies a particular reporting option. Several options can still describe the same journey.

**Table 3. Conversion cells by output family**

| Output | Records | Numeric | Missing | Positive | Zero |
|:------------------------|--------:|--------:|--------:|---------:|-----:|
| GHG indicators | 8,226 | 6,584 | 1,642 | 6,444 | 140 |
| Energy indicators | 514 | 451 | 63 | 413 | 38 |
| All records | 8,740 | 7,035 | 1,705 | 6,857 | 178 |

## Interpreting a numeric value

Four indicators express greenhouse gases in carbon dioxide equivalents (CO₂e). One gives the total and the other three give the respective contributions of CO₂, methane (CH₄) and nitrous oxide (N₂O). The two energy indicators, `kWh (Net CV)` and `kWh (net)`, convert activity to energy. A kWh can also be the input denominator of a valid emissions rate. The output indicator determines which interpretation applies.

Of 3,425 total CO₂e records, 2,622 contain values and 803 are blank. A total plus its gas contributions would count emissions twice. Across all six indicators the missing share is 19.51%. No missing values were imputed.

## Structure, units and zeros

The four scope labels span 33 major categories and 71 distinct Level 2 labels. There are 849 observed four-level paths and 15 activity units. For instance, rail can mean passenger movement or goods transport. A pooled mean across passenger-km, tonne-km and litres has no coherent physical interpretation. This study compares counts and availability across groups.

Of the 178 explicit zeros, 104 occur in passenger vehicles, 32 in delivery vehicles and 38 in energy conversions. The remaining four cover a refrigerant blend, landfill gas in two units and closed-loop wood. A battery vehicle’s direct propulsion entry can be zero while charging still produces emissions elsewhere. These zeros remain within their published boundaries.

\clearpage

# 5. Data visualizations

The six figures describe the revised workbook [1]. Counts include all reporting options, including entries without a numerical value. The denominator for each column in Figure 2 is 8,740.

\begingroup\leftskip=-7mm\rightskip=-7mm

![](../visualizations/uk_ghg_availability.png){width=180mm}

\endgroup

**Figure 1. Availability of conversion values.** The 7,035 populated cells include 451 energy conversions. A numeric cell alone does not establish suitability for emissions estimation.

\begingroup\leftskip=-7mm\rightskip=-7mm

![](../visualizations/uk_ghg_missing_values.png){width=180mm}

\endgroup

**Figure 2. Missing observations by column.** Level 4 is empty in 95.03% of records. Its optional detail differs from the missing numerical factor in 19.51% of rows. Dropping every row with an incomplete hierarchy would remove many usable records.

\clearpage

## Distribution of reporting options

\begingroup\leftskip=-7mm\rightskip=-7mm

![](../visualizations/uk_ghg_category_counts.png){width=180mm}

\endgroup

**Figure 3. Records by Level 1 category.** Freighting goods has 1,352 records, followed by managed vehicles with 1,232. Passenger vehicles alone offer 864 reporting options. The counts reflect detail in the workbook, such as fuel, size, distance unit and gas indicator. They cannot establish the relative emissions or popularity of these activities.

\clearpage

## Where conversion values are unavailable

\begingroup\leftskip=-7mm\rightskip=-7mm

![](../visualizations/uk_ghg_category_missingness.png){width=180mm}

\endgroup

**Figure 4. Missing conversion values within each Level 1 category.** Material use has the highest missing share (97 of 168, 57.74%), followed by waste disposal (155 of 294, 52.72%). Managed vehicles have the largest absolute gap, with 284 unavailable values. The distinction matters when planning which records to review first.

\clearpage

## Reporting boundaries and measurement units

\begingroup\leftskip=-7mm\rightskip=-7mm

![](../visualizations/uk_ghg_scope_counts.png){width=180mm}

\endgroup

**Figure 5. Record counts by reporting scope.** Scope 3 accounts for 5,231 records. Scope 1 contains 3,059, Scope 2 contains 392 and 58 fall outside the scopes. Reporting coverage by scope does not measure a person’s contribution to emissions.

\begingroup\leftskip=-7mm\rightskip=-7mm

![](../visualizations/uk_ghg_unit_counts.png){width=180mm}

\endgroup

**Figure 6. Ten most frequent activity units.** Kilometres (3,089 records) and miles (2,711) dominate. All 205 passenger-km entries have values, while 574 kilometre entries lack them. Before using a distance, establish whether it represents a vehicle, a passenger or a freight load.

\clearpage

# 6. GreenQuest candidate factor selection

## From reporting categories to activities

The initial screen matched passenger cars, motorcycles, selected public transport, taxis, road fuels and grid electricity. It retained alternatives for direct operation, purchased electricity and upstream supply. It excluded energy-output rows. The export preserved source IDs, hierarchy, qualifiers, units, scope, numerical values and Excel row numbers.

The 3,429 candidates comprise 3,120 car records, 104 motorcycle records, 120 fuel proxies, ten grid entries, 20 each for bus, rail and taxi, and 15 for ferry. Matching rail within passenger services excluded freight trains. All 796 missing candidate values occur in the car group. This concentration reflects the number and detail of vehicle variants.

**Table 4. Screening stages and final disposition**

| Stage or decision | Rows | Interpretation |
|:-------------------------|-------:|:-------------------------------------------|
| Original workbook | 8,740 | All reporting options |
| Activity screen | 3,429 | Broad pool, retaining unavailable rates |
| Include as UK reference | 17 | Available total CO₂e with traceable context |
| Hold for review | 301 | Alternative services, technologies or boundaries |
| Exclude from shortlist | 3,111 | Other inputs, missing values or unsuitable indicators |

Only the last three rows partition the candidate pool. The 17 references are a UK comparison set. The German registry follows a separate source selection process.

## Why an available rate can still be excluded

Of 1,050 total CO₂e candidates, 806 are available. Of the 2,379 individual gas contributions, 1,827 are available. Those contributions are useful for understanding composition, but substituting the CO₂ contribution for total CO₂e would omit methane and nitrous oxide.

The shortlist favours published averages for activities people can describe, without averaging unrelated vehicle sizes or fuel types. It retains separate electricity components for interpretation. For example, UK rows 3066 and 3627 represent generation and transmission losses. Neither row alone describes the full German household boundary.

\clearpage

# 7. German applicability assessment

## The denominator determines the question

One car carrying two people for ten kilometres produces ten vehicle-km and twenty passenger-km. Each person reports ten passenger-km. A rate per vehicle-km estimates operation of the vehicle. A passenger rate allocates a service across travellers. Converting between them requires corresponding occupancy data and identical service and emissions boundaries.

UK averages reflect local fleet composition, operating conditions, fuel shares, route structure and passenger loads [2]. UBA’s German passenger averages include energy supply and conversion [3]. The all-car rate already reflects 1.4 people per vehicle nationally. Dividing it again by reported occupants would apply a second allocation. Local and long-distance public transport have different loads, so a generic rail answer cannot determine the appropriate rate.

## Separating reporting scope from physical coverage

UK Scope 1 covers direct operation, Scope 2 includes purchased electricity and Scope 3 can represent purchased transport services, network losses or upstream fuel supply. These are reporting perspectives. The scope number alone cannot establish lifecycle coverage. Neither manufacturing a car nor building its road is included in the German passenger estimates used here.

The UK methodology’s Table 9 uses 2025 grid data including imports and shows generation and transmission losses separately [2]. UBA’s domestic generation proxy deducts plant own-use, pumping and line losses in the denominator. It does not resolve the actual imported power consumed by a household. The upstream-inclusive estimate already reflects losses and energy provision. Adding UK grid components would duplicate coverage and mix geographies.

A single geographic multiplier cannot reconcile these differences. The assessment found no UK–German pairing that justified a percentage comparison. The German calculation uses local evidence directly.

## Unresolved UK light-rail discrepancy

The revised workbook’s row 5469 gives 0.02121 kg CO₂e per passenger-km, equivalent to 21.21 g. The methodology’s Table 25 on page 79 prints 24.44 g for its weighted light-rail and tram average [1, 2]. The cause remains unresolved. The UK record stays on hold. Neither value enters the German core or the UBA combined urban extension.

\clearpage

# 8. Proposed German MVP emission factors

## Core review candidates

The minimum viable product (MVP) proposal covers four rates. Table 5 preserves both mass units for each denominator. Passenger-km are abbreviated as pkm. For example, dividing 164 g by 1,000 yields 0.164 kg without changing the passenger basis.

**Table 5. German core rates in CO₂e per stated unit [3, 4]**

| Activity | Unit | Source g | Rate kg | Year | Source assumption |
|:------------------|:-----|-------:|-------:|-----:|:-------------------------|
| Average car | pkm | 164 | 0.164 | 2024 | 1.4 people per car |
| Local bus | pkm | 90 | 0.090 | 2024 | 16% average load |
| Regional rail | pkm | 44 | 0.044 | 2024 | 30% average load |
| Household power | kWh | 406 | 0.406 | 2025 | Provisional national mix |

Passenger loads describe the UBA model. They are already embedded in its rates. For electricity, UBA Table 3 gives 344 g CO₂/kWh for direct carbon dioxide and 352 g CO₂e/kWh for direct greenhouse gases. Choosing the 406 g CO₂e/kWh series includes upstream processes once [4]. The estimate is independent of a household’s supplier contract.

## Optional extensions

**Table 6. Inactive German transport rates, 2024 [3]**

| Activity | g CO₂e/pkm | kg CO₂e/pkm | Required distinction |
|:-------------------------|-------------:|--------------:|:--------------------------|
| Petrol car | 165 | 0.165 | Petrol identified |
| Diesel car | 175 | 0.175 | Diesel identified |
| Hybrid car | 111 | 0.111 | Confirm hybrid definition |
| Battery electric car | 70 | 0.070 | Separate home charging |
| Long-distance bus | 30 | 0.030 | Scheduled service |
| Long-distance rail | 26 | 0.026 | Separate regional trips |
| Tram, urban rail, metro | 42 | 0.042 | Combined class only |
| Pedelec | 3 | 0.003 | Electric assistance |

Walking and conventional cycling are two separate assumptions of zero operational propulsion emissions. Neither represents a verified zero lifecycle footprint. Both sit outside the verified calculation set. The German table supplies no motorcycle rate, so that entry remains unavailable.

\clearpage

# 9. Calculation methodology

## Personal travel

Use one subtotal per mode for distinct journeys. Sum the personal kilometres travelled by one respondent on a confirmed service. Weekly emissions in kg CO₂e equal the distance in passenger-km times the rate in kg CO₂e per passenger-km.

\[
E_{\mathrm{travel}} = \sum_m d_m \times f_m
\]

Here \(d_m\) is weekly personal distance and \(f_m\) is the corresponding passenger rate for mode \(m\). Occupancy is already embedded. Never assign the same journey to both an average car and a fuel-specific car.

## Shared household electricity

Let \(H\) be average monthly household kWh after removal of overlapping vehicle charging, and let \(n\) be a positive integer resident count. Annualising twelve months and dividing by 52 weeks avoids rounding the weeks per month.

\[
q_{\mathrm{person,week}} = H \times \frac{12}{52} \times \frac{1}{n}
\qquad
E_{\mathrm{power}} = q_{\mathrm{person,week}} \times f_{\mathrm{power}}
\]

If the input already gives personal weekly kWh, use it directly. For a household reporting 240 kWh per month with two residents, the result is \(240 \times 12 / 52 / 2 \times 0.406 = 11.2430769\ldots\) kg CO₂e per person per week. The displayed value is 11.24.

## Worked example

**Table 7. One illustrative week of disjoint activities [3, 4]**

| Activity | Weekly quantity | Calculation | kg CO₂e |
|:-------------------------|:-------------------|:-----------------|---------:|
| Average passenger car | 100 pkm | 100 × 0.164 | 16.40 |
| Local bus | 30 pkm | 30 × 0.090 | 2.70 |
| Regional railway | 60 pkm | 60 × 0.044 | 2.64 |
| Personal home electricity | 25 kWh | 25 × 0.406 | 10.15 |
| **Covered activities** | | **21.74 + 10.15** | **31.89** |

This example uses personal electricity instead of the separate household example above. No transport charging overlaps with it. If overlapping kWh cannot be isolated, withhold electricity and label the travel subtotal partial. Sum unrounded components before formatting the result.

\clearpage

# 10. Data preprocessing and application-ready outputs

## Release contract

The R preprocessing script checks SHA-256 digests of the German source register, the proposed core subset and the applicability matrix. It selects records by source key, checks units and divides grams by 1,000. The release contains 15 stable IDs. Twelve identify external numerical rates, two identify method assumptions and one represents an unsupported activity.

The flat CSV and the JSON records array contain the same 30 fields. They include source values, rate units, observation year, source row and page, geographic assumptions, occupancy, boundary, provisional status and eligibility. The JSON also records Germany as the geographic coverage, two sources and the calculation rules. Schema `1.0.0` describes the interface. Dataset `1.0.0-rc.1` identifies this release candidate.

## Selected fields from a registry record

```json
{
  "factor_id": "de.car_average",
  "country_code": "DE",
  "factor_value": 0.164,
  "factor_unit": "kg CO2e/passenger-km",
  "original_value": 164,
  "reference_year": 2024,
  "verification_status": "verified_external",
  "applicability_status": "core_candidate"
}
```

Consumers should look up a stable ID instead of relying on row order. Numbers remain native JSON numbers. Missing values use JSON `null` and empty CSV cells. An explicitly confirmed zero for a supported activity remains a valid result. The eight optional factors require an explicit request in the R reference.

## Interpreting coverage

**Covered** means every supplied or explicitly required component was calculable within the declared request. **Partial** reports the subtotal for known components and identifies gaps. **Unavailable** means no requested component can be estimated. The last state has no numerical subtotal. A caller must name the intended scope if it needs to detect omitted answers.

\clearpage

# 11. Technical validation and quality audit

## Four distinct forms of evidence

The original calculation cases exercise the reference calculator after reading the exported JSON. The independent audit isolates the relevant R functions and supplies separately chosen inputs and expected values. The preprocessing and audit checks examine data and workflow properties. These counts therefore describe different kinds of evidence.

**Table 8. Validation results for the reviewed release**

| Evidence | Passed | Failed | Principal purpose |
|:---------------------------|------:|------:|:-----------------------------------|
| Original calculation tests | 29 | 0 | Worked examples and safeguards |
| Independent calculation tests | 90 | 0 | Boundary cases and failure modes |
| Preprocessing checks | 10 | 0 | Source selection, types and units |
| Audit checks | 31 | 0 | Integrity, scope and reproducibility |

## Defects found and corrected

Before correction, submitting the same 100 km car subtotal twice returned 32.8 kg CO₂e. The corrected weekly function withholds repeated activity codes and reports a reason. The caller must aggregate legitimate trips of the same mode first. Empty requests previously returned covered with a missing total. Empty requests now return unavailable. A missing required mode also creates an explicit gap.

Phase 07A expanded the independent suite from 66 to 90 cases. The R calculator now rechecks component inputs and amounts, avoids intermediate overflow during monthly allocation and withholds unrepresentable totals. Complex inputs were already rejected. Two equal distances under different codes can represent separate trips. Only trip-level evidence can establish an overlap.

## Reproducibility

Two isolated builds reproduced 34 CSVs, one JSON and six PNGs byte for byte. The workbook digest matched the original in both runs. The 42-row manifest therefore includes 41 outputs and one input. The independent Python check matched all 450 registry cells and the 42 manifest hashes. It checked saved test values separately from the R runtime tests. No released factor, eligibility class or boundary changed.

The builds reused host libraries and graphics support. The tests concern the analytical workflow and R implementation. No Android tests were executed in this review.

\clearpage

# 12. Limitations and future integration

## What the estimate cannot establish

National averages mask vehicle condition, route, occupancy, seasonal demand and tariff differences. The transport and electricity series cover different years. The 2025 national grid estimate is provisional. Neither source supports a uniform, comprehensive lifecycle inventory. Household shares assume equal use by residents. A reported week may also differ from the annualised average.

For Germany, motorcycle use remains unsupported and urban rail modes share one rate. The held UK tram figure cannot fill these gaps. Food, waste and general consumption remain qualitative. The numerical result covers selected travel and home electricity only.

## Changes needed before Android integration

The standalone calculator accepts weekly car distance and electricity. The lifestyle flow uses monthly household power, generic bus and train distances, car occupants and household size. It currently divides car emissions by occupants and uses a 4.33-week month. Directly replacing constants would apply the wrong allocation.

Future integration should confirm personal distance, request the service split, use exact annualisation and expose omitted components. It must distinguish unknown from confirmed zero, and separate overlapping charging before allocation. Where the same journey appears under distinct codes, the R duplicate check cannot detect it. The interface needs mutually exclusive trip assignment.

A separate application review must test both calculation paths and the effect on recommendation inputs. Feasibility and user preferences remain essential even when a challenge has a smaller estimated emissions effect.

# 13. Conclusion

The UK workbook supplied a detailed structure for inspecting activity units, gas indicators and boundaries. German public data supplied the local rates. The analysis, editable registry, R reference calculation and technical validation are complete for the stated scope.

The release candidate supports technical and academic review. Formal approval and Android integration are pending. The immediate decision is whether the questionnaire can collect the activity detail the rates require. Until then, a partial estimate with named omissions is more defensible than a complete-looking personal total.

\clearpage

# References

\begingroup\small

The source register records access on 13 December 2026. A publication day is given only when the publisher identified one.

**[1] Department for Energy Security and Net Zero.** *Greenhouse gas reporting: conversion factors 2026.* Published 11 June 2026, revised flat file published 31 July 2026. Reporting year 2026, version 1.2. Front page, cell D14 and Factors by Category, A6:J8746, especially row 5469.

<https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026>

[Revised workbook, automatic processing format](https://assets.publishing.service.gov.uk/media/6a6c9748862aaf18d9c62ac9/ghg-conversion-factors-2026-flat-format-revised.xlsx)

**[2] Department for Energy Security and Net Zero.** *2026 Government Greenhouse Gas Conversion Factors For Company Reporting. Methodology Paper for Conversion factors.* Final report, 11 June 2026. Table 9, pp. 34–36, grid data for 2025. Chapter 5, pp. 48, 62–67 and 75–80, especially Tables 23 and 25.

<https://assets.publishing.service.gov.uk/media/6a2940543b15d05a7ce3202e/2026-GHG-conversion-factors-methodology-report.pdf>

**[3] Umweltbundesamt.** *Vergleich der durchschnittlichen Emissionen einzelner Verkehrsmittel im Personenverkehr in Deutschland 2024: Linien- und Individualverkehr.* Page 1, Treibhausgase and Auslastung. TREMOD 6.71B, October 2025. The [Emissionsdaten index](https://www.umweltbundesamt.de/themen/verkehr/emissionsdaten) was updated on 5 May 2026. The table gives no separate publication day.

<https://www.umweltbundesamt.de/system/files/medien/366/bilder/dateien/vtv_2024_pv_tab_pdf.pdf>

**[4] Umweltbundesamt.** *Entwicklung der spezifischen Treibhausgas-Emissionen des deutschen Strommix in den Jahren 1990–2025.* Climate Change 16/2026, March 2026. Table 2, p. 16, and Table 3, p. 22, estimated 2025 column. For the calculation boundary see pp. 19–22.

<https://www.umweltbundesamt.de/system/files/medien/11850/publikationen/2026-03/16_2026_CC.pdf>

**[5] The National Archives.** *Open Government Licence for public sector information*, version 3.0. Attribution and exclusions.

<https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/>

**[6] Umweltbundesamt.** *Datenschutz, Haftung und Urheberrecht.* Website provisions on use and modification of data.

<https://www.umweltbundesamt.de/datenschutz-haftung-urheberrecht>

## Source notices

UK material © Crown copyright 2026. Contains public sector information licensed under the Open Government Licence v3.0 [5]. Figures 1–6 are GreenQuest analyses of [1]. German data © Umweltbundesamt [3, 4]. GreenQuest selected rows, translated labels, converted mass units and added classifications and assumptions. Retain the source and change notices. The UBA provisions for data differ from those for protected graphics and text [6]. No endorsement is implied.

\endgroup
\clearpage

# Appendix A. Data dictionary

**Table A1. Source fields and missing observations in the 8,740-row import**

| Field | Type | Missing | Meaning |
|:----------------------------|:---------|--------:|:-------------------------------------|
| ID | Text | 0 | Original record identifier |
| Scope | Text | 0 | Reporting perspective |
| Level 1 | Text | 0 | Major activity category |
| Level 2 | Text | 0 | Service or subcategory |
| Level 3 | Text | 3 | Further activity or material detail |
| Level 4 | Text | 8,306 | Optional detail, including class |
| Column Text | Text | 1,298 | Qualifier such as fuel or technology |
| UOM | Text | 0 | Input unit of measurement |
| GHG/Unit | Text | 0 | Output indicator per input unit |
| GHG Conversion Factor 2026 | Double | 1,705 | Numerical conversion rate |

An empty hierarchy field can indicate that the classification ends at an earlier level. A missing conversion cell supplies no usable rate. The ID is a text key, even when individual segments look numerical. The UK candidate files also record the original Excel row.

## Reading the German registry

**Table A2. Selected fields from the 30-field record schema**

| Field group | Interpretation |
|:----------------------------|:----------------------------------------------------|
| Identity | Stable ID, activity type, category, display name and country code. |
| Rate | Original and normalized values and units plus the expected input denominator. |
| Provenance | Publisher, source row, key, title, URL, publication, year and precise table location. |
| Interpretation | Geography, occupancy, upstream coverage, boundary and usage notes. |
| Eligibility | Evidence, provisional status and applicability are separate decisions. |

An external value can be provisional and still have verified provenance. Conversely, an assumption may have a numerical value without an external source. The registry preserves both distinctions. The complete contract is in `PREPROCESSING.md`.

\clearpage

# Appendix B. Analytical file inventory

The `outputs/` directory contains 37 CSV files and one JSON file. Table B1 lists CSV basenames. For compactness, add the indicated prefix and the `.csv` extension to each entry.

**Table B1. Tables produced by the analysis scripts**

| Phase and prefix | Basenames |
|:----------------------|:------------------------------------------------------------|
| 02 · `uk_ghg_` | `overview`, `data_dictionary`, `missing_values`, `factor_types`, `hierarchy`, `category_units` |
| 02 · `uk_ghg_` | `category_counts`, `category_missingness`, `level2_counts`, `level2_missingness`, `scope_counts`, `scope_missingness` |
| 02 · `uk_ghg_` | `unit_counts`, `unit_missingness`, `indicator_counts`, `indicator_missingness` |
| 02 · `uk_ghg_` | `duplicate_records`, `duplicate_ids`, `zero_factors`, `negative_factors`, `greenquest_candidates`, `candidate_summary` |
| 03 · no prefix | `uk_ghg_candidate_assessment`, `uk_ghg_reference_factors`, `german_emission_factor_sources`, `uk_germany_factor_comparison` |
| 03 · no prefix | `emission_factor_applicability`, `proposed_mvp_factors`, `calculation_examples`, `emission_factor_validation_checks` |
| 04 · no prefix | `greenquest_emission_factors`, `greenquest_activity_mapping`, `greenquest_calculation_test_cases`, `preprocessing_validation` |
| 05 · no prefix | `final_quality_audit_results`, `independent_calculation_tests`, `reproducibility_audit` |

The matching application dataset is `greenquest_emission_factors.json`. Phase 01 prints structural evidence. Its inspection report and the subsequent phase reports are in `reports/`.

## From an activity to its source

For example, the local bus mapping resolves to `de.bus_local`. The registry links this record to the UBA row *Linienbus, Nahverkehr* [3]. A generic bus answer has no default factor ID. The UK comparison retains a different identifier, `25_314_3145_11_1`, for workbook row 5453. The two identifiers describe separate evidence and cannot substitute for each other.

## Figures

The six PNG files under `visualizations/` share the prefix `uk_ghg_`. In figure order the basenames after that prefix are `availability`, `missing_values`, `category_counts`, `category_missingness`, `scope_counts` and `unit_counts`. All six were produced in Base R from record counts or percentages.

\clearpage

# Appendix C. Reproduction and verdicts

## Analytical environment

Run from the root of a Git checkout. The tested Linux environment used R 4.6.2 with PNG support, readxl 1.6.0, jsonlite 2.0.0, Git and GNU sha256sum. The independent clean builds inherited installed libraries and graphics support. Cross-platform byte identity and installation on a fresh operating system remain untested.

Place the unchanged revised file from [1] under `GQuest_EDA_UK_GHG/datasets/raw/`. The following SHA-256 digest identifies the workbook.

```
a9a455ab396dae226d510c7be6233748416d490c41a5d20f3dc7a0c45feecd5e
```

The first five commands regenerate analytical outputs and validation evidence. Use a separate working copy when retaining the existing exports. The last command builds only the PDF from the editable Markdown and saved figures using Pandoc and XeLaTeX.

```bash
Rscript GQuest_EDA_UK_GHG/scripts/01_uk_ghg_inspection.R
Rscript GQuest_EDA_UK_GHG/scripts/02_uk_ghg_eda.R
Rscript GQuest_EDA_UK_GHG/scripts/03_emission_factor_assessment.R
Rscript GQuest_EDA_UK_GHG/scripts/04_emission_factor_preprocessing.R
Rscript --vanilla GQuest_EDA_UK_GHG/scripts/05_quality_audit.R
bash GQuest_EDA_UK_GHG/scripts/06_build_report.sh
```

The directory README gives the optional PDF-source checks using curl and Poppler. Those checks are separate from an offline rebuild of the analytical results.

## Final technical verdicts

**Table C1. Phase 05 decisions for the reviewed snapshot**

| Area | Verdict | Basis |
|:------------------------|:--------------------|:-------------------------------------|
| Academic analysis | PASS | Reproducible within the stated scope |
| Dataset release candidate | PASS | Ready for technical review |
| GitHub publication | CONDITIONAL PASS | Review outgoing files and commits |
| Android integration | FAIL | Input semantics and prototype tests require changes |

These verdicts document technical readiness. Publication, institutional approval and deployment require separate decisions.
