# German activity factors | Technical contract

Dataset `1.0.0-rc.1` uses schema `1.0.0` for Germany (DE). This release candidate is for technical review. Nothing is installed in the app. It supports awareness of selected weekly activities. Recommendation logic continues to focus on achievable habits.

## Inputs and selection

[Script 04](scripts/04_emission_factor_preprocessing.R) pins SHA-256 digests for the [German source register](outputs/german_emission_factor_sources.csv), [MVP proposals](outputs/proposed_mvp_factors.csv) and [applicability matrix](outputs/emission_factor_applicability.csv). Run Phase 03 first if they are missing. Review any digest change before updating pins or versions. The [UK references](outputs/uk_ghg_reference_factors.csv) remain separate. The unresolved UK tram discrepancy does not affect the German core.

The script selects the 11 passenger modes and one upstream-inclusive electricity series by source key. It checks the original UBA units, verifies conversion from grams to kilograms by division by 1,000, and rejects unexpected values or indicators. Direct CO₂ and direct-only GHG electricity series are outside this release. No geographic scaling is applied.

## Files and schema

The [JSON](outputs/greenquest_emission_factors.json) contains schema_version, dataset_version, geographical_coverage, release_status, calculation_methodology, sources and records. The [flat CSV](outputs/greenquest_emission_factors.csv) has the same 15 records in the same order. Look up by stable factor_id, never array position. Version the data separately from the schema. Change dataset_version when values or source definitions change and increment the schema major version for incompatible contracts.

| Fields | Type and interpretation |
|---|---|
| factor_id, activity_type, activity_category, display_name, country_code | Strings. ID is de. followed by the activity type. Categories are transport and electricity. |
| factor_value, original_value | Nullable numbers. Normalized rate and original source measurement. |
| input_unit, factor_unit, original_unit | Strings. Base quantity and rate denominator are distinct from weekly reporting frequency. Original unit is absent for non-source rows. |
| reference_year, source_page | Nullable integers. Observation year and page within the source document. |
| publisher, source_title, source_url, source_table, source_row, source_key, source_locator | Nullable text linking each verified row to the Phase 03 register and primary source. |
| source_publication, source_accessed, source_verification, geography | Fixed source metadata. Publication granularity varies by source. |
| emission_boundary, occupancy_assumption, usage_notes | Calculation context and limitations. Missing details stay null. |
| includes_upstream_emissions | Boolean or null when unsupported. |
| provisional_status | provisional_estimate for power, model_finality_unspecified for transport, otherwise null. |
| verification_status | verified_external, method_assumption or unavailable. |
| applicability_status | core_candidate, optional_extension, assumption_only or unsupported. |

Nulls are empty CSV cells and native JSON nulls. The motorcycle rate is missing. Its units specify the requested basis for future evidence. Walking and conventional cycling carry zero propulsion under a method assumption with no external source value. These assumptions are outside the verified calculation set. Pedelec uses a nonzero UBA factor.

## Consumer behavior

1. Check schema compatibility, country, unique ID, verification and applicability before reading a value. Reference mode accepts only verified core candidates by default. Enabling an extension requires explicit opt-in and a matching activity. Never substitute zero for a missing lookup.
2. Use the [mapping](outputs/greenquest_activity_mapping.csv) to obtain an explicit activity code. Q1 must mean the respondent's personal weekly distance. The average car includes 1.4 people per vehicle nationally. Ignore Q4 for the passenger method. The R function rejects any supplied occupancy divisor. A confirmed weekly distance in personal km represents the same number of passenger-km for one traveller.
3. Confirm Q2 local versus scheduled long-distance bus and Q3 regional versus long-distance rail. Ask separately for combined tram, urban rail and metro. Mixed journeys need separate distances. Use the average car or a matching subtype for a given trip, never both.
4. Calculate each transport component as personal passenger-km/week × kg CO₂e/passenger-km. The input API accepts `passenger-km/week`. Rates are national averages and do not estimate individual vehicle or occupancy performance.
5. For Q5 use monthly household kWh × 12 / 52 / Q6 residents. Require a positive integer resident count. For directly supplied personal `kWh/week`, skip household allocation. Multiply by 0.406 kg CO₂e/kWh once. Avoid the previous 4.33 approximation. Round only displayed results.
6. For positive electricity, `charging = "none"` confirms no overlapping charging. `"separated"` confirms that the caller has already removed overlapping metered kWh before allocation. If charging cannot be isolated, leave the default unknown. The reference withholds electricity and reports charging_overlap_risk. This also applies to electric-assist bicycles. Never estimate an arbitrary deduction. Grid losses and upstream emissions are already covered.
7. Preserve answered zero, unknown and skipped as distinct input states. Missing, invalid and unsupported components carry a reason. The weekly result is covered when every supplied activity is computed, partial when some are unavailable, and unavailable with a null subtotal when none can be computed. Always present coverage and omissions. Callers must supply one component per requested activity, including missing answers, and ensure the journeys are disjoint.

## Reproduce

From the repository root use R, GNU sha256sum and jsonlite. Tested with R 4.6.2 and jsonlite 2.0.0. If jsonlite is absent, install it once in the ignored local library using the first command. The script also accepts a standard R installation of jsonlite.

```bash
Rscript -e 'p <- "GQuest_EDA_UK_GHG/.r-library"; dir.create(p, showWarnings=FALSE); install.packages("jsonlite", lib=p, repos="https://cloud.r-project.org")'
Rscript GQuest_EDA_UK_GHG/scripts/04_emission_factor_preprocessing.R
```

The script generates the five outputs, parses JSON back into R and runs tests against the parsed records. It makes no network requests. Inspect the [case results](outputs/greenquest_calculation_test_cases.csv), [validation summary](outputs/preprocessing_validation.csv) and [worked examples](reports/UK_GHG_Preprocessing_Report.md). The following R example also regenerates the outputs.

```r
source("GQuest_EDA_UK_GHG/scripts/04_emission_factor_preprocessing.R")
weekly(component("car_average", 100, "passenger-km/week"),
       component("electricity_household", 240, "household kWh/month",
                 residents = 2, charging = "none"))
```

## Phase 05 reference implementation safeguards

Use `read_registry(path)` to reject a missing or unsupported schema version. The current reader accepts the exact string `1.0.0`. Validate the full registry before consuming untrusted input. The R functions demonstrate the reviewed export and are not an authentication mechanism.

Supply one subtotal per activity type. Sum compatible quantities for distinct trips under the same code before calling `component()`. The weekly function withholds all occurrences of repeated codes and identifies the duplicate. Confirm disjoint trips before using distinct codes, particularly average and fuel-specific car categories. The calculator cannot detect the same journey described using different labels.

Use `weekly(..., required = c("car_average", "bus_local"))` to name intended activities whose omission should produce a gap. All supplied components are included in scope. Without a declaration only supplied activities are assessed. Empty input and missing components cannot return covered. The returned scope is limited to this request. A covered result never represents a complete personal footprint.

## Phase 07A | R calculator behavior revision

The calculator revision is identified by **07A**, independently of the unchanged registry release `1.0.0-rc.1` and schema `1.0.0`. Treat the stricter in-memory component contract as a compatibility change for code that manufactured rows. Regenerate components using `component()` and pass them directly to `weekly()`. Do not reuse earlier data frames, reconstruct subtotals by hand or serialize the request attributes. The temporary request holds user inputs. Do not log or publish it.

The aggregator replays the attached request with the current registry and checks the entire result, including the activity, reason and subtotal. This catches accidental edits to units, classification or arithmetic. It provides consistency checking only, not authentication. Invalid entries are reported separately and legitimate partial values can survive. An out-of-range aggregate is unavailable with reason `aggregate_overflow`. An unrepresentably small positive result gives `numeric_range`. Only actual zero activity can generate a computed zero with these positive rates.

Real integer and double scalars are accepted. Complex values were already rejected and have explicit regression tests. For very large finite monthly quantities the implementation uses the same ratio in a safe order when multiplication by 12 would overflow. Ordinary arithmetic and tests retain the previous order. A valid mathematical result alone does not establish that an extreme input is plausible.

Travel totals cannot reveal whether two differently labelled journeys are identical. In the future interface require exclusive allocation of each trip or stable trip IDs and explicit source tracking. Allow disjoint average-car and petrol-car journeys, even with equal distances. Never assign one journey to both.
