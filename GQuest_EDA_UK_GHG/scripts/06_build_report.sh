#!/usr/bin/env bash
# Build from the editable Markdown without executing analytical scripts.
set -euo pipefail
cd "$(dirname "$0")/../reports"
work=$(mktemp -d "$PWD/.report-build.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
export XDG_CACHE_HOME="$work" TEXMFVAR="$work/texmf-var" TMPDIR="$work"
export SOURCE_DATE_EPOCH=1797120000 FORCE_SOURCE_DATE=1 TZ=UTC
name=UK_GHG_Final_Report
cat > "$work/style.tex" <<'STYLE'
\usepackage{titlesec,fancyhdr,xurl}
\definecolor{pine}{HTML}{174C3D}
\definecolor{ink}{HTML}{232728}
\definecolor{slate}{HTML}{495653}
\titleformat{\section}{\sffamily\bfseries\color{pine}\fontsize{19}{23}\selectfont}{}{0pt}{}
\titleformat{\subsection}{\sffamily\bfseries\color{ink}\fontsize{13}{16}\selectfont}{}{0pt}{}
\titlespacing*{\section}{0pt}{10pt}{12pt}
\titlespacing*{\subsection}{0pt}{10pt}{4pt}
\setcounter{tocdepth}{1}
\setlength{\headheight}{15pt}
\pagestyle{fancy}\fancyhf{}
\fancyhead[L]{\sffamily\small\color{pine}\bfseries GreenQuest}
\fancyhead[R]{\sffamily\small\color{slate}Emission factors for Germany}
\fancyfoot[L]{\sffamily\footnotesize\color{slate}Frankfurt University of Applied Sciences}
\fancyfoot[R]{\sffamily\small\thepage}
\renewcommand{\headrulewidth}{0.25pt}
\renewcommand{\arraystretch}{1.16}
\AtBeginEnvironment{longtable}{\small\sffamily\setlength{\tabcolsep}{4pt}}
\AtBeginEnvironment{verbatim}{\small}
\AtBeginDocument{\color{ink}\setlength{\parskip}{6pt}\setlength{\LTpre}{2pt}\setlength{\LTpost}{5pt}}
\setlength{\emergencystretch}{2em}
\raggedbottom
\AtBeginDocument{\hypersetup{pdftitle={GreenQuest | UK Greenhouse Gas Conversion Factors}}}
STYLE
pandoc "$name.md" -f markdown-implicit_figures-smart+tex_math_single_backslash -s -t latex --no-highlight \
  -V colorlinks=true -V urlcolor=pine -V linkcolor=pine -V papersize=a4 -V fontsize=11pt -V mainfont="DejaVu Serif" -V sansfont=Lato \
  -V monofont="DejaVu Sans Mono" -V 'monofontoptions=Scale=0.84' \
  -V geometry:margin=22mm -V geometry:top=25mm -V geometry:bottom=24mm \
  -V linestretch=1.09 -H "$work/style.tex" -o "$work/$name.tex"
for pass in 1 2 3; do
  xelatex -no-shell-escape -halt-on-error -interaction=nonstopmode \
    -output-directory="$work" "$work/$name.tex" > "$work/log" || { tail -35 "$work/log"; exit 1; }
done
grep -E 'Warning|Overfull|Missing character' "$work/log" || true
cp "$work/$name.pdf" "$name.pdf"
echo "$PWD/$name.pdf"
