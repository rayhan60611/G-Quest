# GreenQuest | UK GHG conversion factors 2026

This R analysis evaluates activity-based conversion factors separately from OWID country statistics. The [EDA report](reports/UK_GHG_EDA_Report.md) explains the coverage and limitations of the [review candidates](outputs/uk_ghg_greenquest_candidates.csv). No production factors have been chosen.

## Reproduce on Linux

Use R with PNG support, GNU sha256sum and readxl. Tested with R 4.6.2 and readxl 1.6.0. If needed, install readxl in R with `install.packages("readxl")`. Place the unchanged workbook at the [documented location](datasets/README.md).

Run from the repository root.

```bash
Rscript GQuest_EDA_UK_GHG/scripts/01_uk_ghg_inspection.R
Rscript GQuest_EDA_UK_GHG/scripts/02_uk_ghg_eda.R
```

The first command prints the [structural inspection](reports/UK_GHG_Inspection.md). The second repeats that check internally, validates the import, rewrites 22 CSVs in [outputs](outputs/) and six PNGs in [visualizations](visualizations/), then verifies the source hash again. A different workbook requires a fresh inspection.

Read CSVs with `read.csv(path, check.names = FALSE, na.strings = "")`. Treat IDs as text. Empty numeric fields indicate unavailable values. Use the original indicator, unit and reporting scope together. Review geographic applicability before considering use in Germany.

## Phase 03 | German applicability review

Read the [assessment](reports/UK_GHG_Emission_Factor_Assessment.md) before using any figures. The four [proposals](outputs/proposed_mvp_factors.csv) are conditional research examples only. The official revised download matched the [local SHA-256](datasets/README.md) on 13 December 2026.

After Phase 02 run the offline assessment from the repository root.

```bash
Rscript GQuest_EDA_UK_GHG/scripts/03_emission_factor_assessment.R
```

This checks the original workbook and Phase 02 candidates and regenerates eight CSVs. German table entries are pinned transcriptions. To recheck against live publisher files on Linux, use curl, GNU sha256sum and Poppler pdftotext with UTF-8 output. Run in Bash from the repository root.

```bash
(
  set -eo pipefail
  cd GQuest_EDA_UK_GHG
  curl -fsSL 'https://assets.publishing.service.gov.uk/media/6a6c9748862aaf18d9c62ac9/ghg-conversion-factors-2026-flat-format-revised.xlsx' | sha256sum
  sha256sum datasets/raw/ghg-conversion-factors-2026-flat-format-revised.xlsx
  curl -fsSL 'https://www.umweltbundesamt.de/system/files/medien/366/bilder/dateien/vtv_2024_pv_tab_pdf.pdf' | pdftotext -layout - .traffic.tmp
  curl -fsSL 'https://www.umweltbundesamt.de/system/files/medien/11850/publikationen/2026-03/16_2026_CC.pdf' | pdftotext -layout - .power.tmp
  curl -fsSL 'https://assets.publishing.service.gov.uk/media/6a2940543b15d05a7ce3202e/2026-GHG-conversion-factors-methodology-report.pdf' | pdftotext -layout - .method.tmp
  cd ..
  Rscript GQuest_EDA_UK_GHG/scripts/03_emission_factor_assessment.R --verify-pdfs
)
```

Compare both hashes with the pinned digest. The optional checks match the German rows and selected UK methodology entries in the ignored text extracts. Reinspect source versions, page layouts, definitions and units manually if anything changes. A successful offline run does not check for new publications.

## Phase 04 | German activity factor release candidate

[Technical contract and installation](PREPROCESSING.md) · [Preprocessing report](reports/UK_GHG_Preprocessing_Report.md) · [JSON registry](outputs/greenquest_emission_factors.json) · [Activity mapping](outputs/greenquest_activity_mapping.csv)

With the reviewed Phase 03 CSVs and jsonlite available, run from the repository root.

```bash
Rscript GQuest_EDA_UK_GHG/scripts/04_emission_factor_preprocessing.R
```

The script regenerates five review files and tests the parsed registry. Version 1.0.0-rc.1 includes four core candidates, eight inactive extensions, two propulsion assumptions and one unsupported activity. No application integration or approval is implied.

## Phase 05 | Independent quality audit

After Phases 01–04, run from the root of a Git checkout on Linux. All phases together need R with PNG support, readxl, jsonlite, Git and GNU sha256sum. See [local installation](PREPROCESSING.md#reproduce). No publisher download is required for the offline audit.

```bash
Rscript --vanilla GQuest_EDA_UK_GHG/scripts/05_quality_audit.R
```

The [audit report](reports/UK_GHG_Final_Quality_Audit.md) distinguishes offline checks from manual source review. The script reads existing outputs, executes two isolated builds in temporary directories under this analysis directory, and writes [checks](outputs/final_quality_audit_results.csv), [additional tests](outputs/independent_calculation_tests.csv) and [file hashes](outputs/reproducibility_audit.csv). It uses the checkout's Git context, installed libraries and graphics environment. Byte-level PNG comparisons can vary across hosts.

## Source attribution

Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). UK source © Crown copyright 2026, Department for Energy Security and Net Zero, [company reporting conversion factors](https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026). GreenQuest extracted, classified and summarized the records. The original workbook is excluded.

German data © Umweltbundesamt, [TREMOD passenger comparison](https://www.umweltbundesamt.de/system/files/medien/366/bilder/dateien/vtv_2024_pv_tab_pdf.pdf) and [Climate Change 16/2026](https://www.umweltbundesamt.de/system/files/medien/11850/publikationen/2026-03/16_2026_CC.pdf). GreenQuest selected rows, translated labels, converted grams to kilograms and added application-specific metadata and assumptions. Retain the source and modification notices with redistributed data. See [UBA reuse terms](https://www.umweltbundesamt.de/datenschutz-haftung-urheberrecht) for distinctions between data and other protected material. The repository code licence does not relicense third-party material. No publisher endorsement is implied.

## Phase 06 | Consolidated academic report

[Read the A4 PDF](reports/UK_GHG_Final_Report.pdf) · [Edit the Markdown](reports/UK_GHG_Final_Report.md) · [Build script](scripts/06_build_report.sh)

The report covers the UK workbook, German applicability, the R reference calculator and the final audit for dataset 1.0.0-rc.1. It is for technical and academic review. Android integration remains pending.

Run from the repository root with Bash, Pandoc (tested with 3.1.3), XeLaTeX (TeX Live with titlesec, fancyhdr, xurl and the standard Pandoc LaTeX packages), DejaVu Serif, DejaVu Sans Mono and Lato installed.

```bash
bash GQuest_EDA_UK_GHG/scripts/06_build_report.sh
```

The script uses the editable Markdown and six saved PNGs. Three XeLaTeX passes resolve the contents and internal navigation. Only the PDF is replaced. No R analysis or download is required for typesetting. If the dataset changes, review the numerical tables and citations in the Markdown before rebuilding.

## Phase 07A | Regression testing

[R calculator revision](PREPROCESSING.md#phase-07a--r-calculator-behavior-revision)

Phases 01–05 now exercise 29 original cases, 90 independent cases (66 original plus 24 added), 10 preprocessing checks and 31 audit checks. The registry is unchanged. Repeat the Python cross-check from the repository root after Phase 05.

```bash
python3 GQuest_EDA_UK_GHG/audit/independent_validation.py GQuest_EDA_UK_GHG
```

Use ordinary Python 3 with assertions enabled, no optimization flags or PYTHONOPTIMIZE, and only the pinned workbook in datasets/raw. See the [independent validation report](audit/Independent_Validation_Report.md) for methods, results and limitations. The [R audit](scripts/05_quality_audit.R) supplies runtime coverage. Keep the third-party attribution above with all extracts.
