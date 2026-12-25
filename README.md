# ChartLens

A Chrome extension for detecting misleading bar charts,
recovering underlying data values, and visualizing the
impact of truncated vertical axes.

## Overview

Bar charts with nonzero baselines can exaggerate differences
between data values and influence how viewers interpret
information.

ChartLens helps users critically evaluate these visualizations
by reconstructing chart data, identifying potentially misleading
baselines, and providing a zero-baseline comparison.

## Screenshots

<p align="center">
    <img src="./screenshots/home.png"
         alt="ChartLens home interface"
         width="280" />
    <img src="./screenshots/audit.png"
         alt="Truncated baseline audit"
         width="280" />
    <img src="./screenshots/reconstruction.png"
         alt="Zero-baseline reconstructed chart"
         width="280" />
</p>

## Features

- **Webpage scanning:** Extracts data from supported SVG bar
  charts using their geometry and text elements.
- **Image inspection:** Detects bars and recovers numerical
  values from captured chart images using computer vision
  and optical character recognition (OCR).
- **Baseline auditing:** Identifies nonzero baselines and
  quantifies visual exaggeration.
- **Chart reconstruction:** Generates a zero-baseline
  visualization for comparison.
- **Evidence-based reporting:** Presents recovered values,
  bar heights, and numerical comparisons.
- **Uncertainty handling:** Rejects unsupported charts or
  reports unconfirmed baselines when reliable reconstruction
  is not possible.
- **Local OCR:** Uses locally packaged Tesseract assets to
  process chart images within the browser.

## How It Works

ChartLens provides two analysis pipelines.

### SVG extraction

1. Identify supported SVG bar geometry.
2. Extract numerical axis ticks and category labels.
3. Calibrate the relationship between pixel coordinates
   and data values.
4. Reconstruct the underlying numerical data.
5. Audit the baseline and calculate visual exaggeration.

### Image inspection

1. Capture and select an eligible chart image.
2. Detect rectangular bar candidates using connected
   component analysis and geometric filtering.
3. Recognize chart text using Tesseract OCR.
4. Apply targeted OCR recovery when necessary.
5. Calibrate the numerical axis and reconstruct values.
6. Audit the reconstructed chart.

## Technology Stack

| Technology | Purpose |
|---|---|
| React | Extension interface |
| TypeScript | Application and analysis logic |
| Vite | Development and build tooling |
| Chrome Manifest V3 | Browser extension architecture |
| Canvas API | Image processing and bar detection |
| Tesseract.js | Optical character recognition |
| D3.js | Reconstructed chart visualization |
| Vitest | Unit testing |
| Playwright | Browser-based testing |
| axe-core | Automated accessibility testing |

## Installation

Clone the repository and navigate to the project directory.

Install dependencies:

```bash
npm install
```

Build the extension:

```bash
npm run build -- --base=./
```

To install the extension locally:

1. Open `chrome://extensions` in Chrome.
2. Enable Developer mode.
3. Select Load unpacked.
4. Select the generated `dist` directory.

## Usage

1. Open a webpage containing a supported bar chart.
2. Open the ChartLens extension.
3. Choose **Scan the current webpage** for SVG charts,
   or **Inspect a captured image** for chart images.
4. Review the recovered data and baseline audit.
5. View the zero-baseline reconstruction when available.

## Evaluation

ChartLens was evaluated using 42 synthetic benchmark
fixtures covering SVG and raster bar charts, zero and
truncated baselines, and unsupported visualizations.

The dataset was divided into 28 development cases and
14 holdout cases. The holdout cases were evaluated after
the extraction and reconstruction algorithms were frozen.

| Metric | Development | Holdout |
|---|---:|---:|
| Audit accuracy | 75.0% | 64.3% |
| SVG audit accuracy | 100% | 100% |
| Image audit accuracy | 65.0% | 50.0% |
| Reconstruction coverage | 69.6% | 54.5% |
| Bar detection F1 | 1.00 | 1.00 |
| Unsupported chart rejection | 5/5 | 3/3 |

On the holdout dataset, successfully recovered numerical
values achieved a mean absolute percentage error (MAPE)
of 0.093% across 22 matched values.

Median holdout analysis time was approximately 0.9 ms
for SVG extraction and 1.10 seconds for image inspection,
excluding webpage capture and fixture generation.

Development evaluation informed improvements to SVG
axis calibration, rectangular path support, and targeted
OCR recovery. These refinements increased development
audit accuracy from 42.9% to 75.0%.

An ablation study also evaluated individual-category OCR
and image binarization. These additional processing
stages were removed after demonstrating no improvement
in end-to-end audit accuracy.

Audit accuracy includes correct rejection of unsupported
fixtures. Reconstruction coverage measures the proportion
of supported charts successfully reconstructed. Numerical
error is calculated only for matched, recovered values.

## Running the Benchmark

Build the extension:

```bash
npm run build -- --base=./
```

Build the benchmark runner:

```bash
npx vite build --config vite.benchmark.config.ts
```

Reload the extension and open:

```text
chrome-extension://<extension-id>/benchmark-runner.html
```

The runner supports development and holdout datasets,
separate analysis modes, and JSON result exports.

## Testing and Accessibility

ChartLens includes automated tests for chart generation,
extraction, reconstruction, auditing, evaluation metrics,
and interface behavior.

The interface incorporates keyboard navigation, visible
focus indicators, accessible status announcements and
responsive layouts.

Run unit tests:

```bash
npm test
```

Run accessibility tests:

```bash
npm run test:a11y
```

## Limitations

- Currently supports a subset of vertical bar charts.
- SVG extraction is limited to supported geometric
  representations and axis structures.
- Image reconstruction depends on reliable OCR recognition
  of axis and category labels.
- Recovered image values are estimates, not guaranteed
  reproductions of the original dataset.
- Unsupported or ambiguous charts are rejected rather than
  assigned speculative data values.
- Numerical reconstruction accuracy is conditional on
  successful recovery.
- Benchmark results reflect a limited synthetic dataset
  and should not be generalized to all real-world charts.

## Motivation

ChartLens grew out of my frustration with misleading data visualizations in online articles. Whether intentional or accidental, visual distortions can significantly influence how readers interpret data. I wanted to build a tool that helps people look beyond a chart's appearance, critically evaluate its presentation, and better understand the numbers behind it.
