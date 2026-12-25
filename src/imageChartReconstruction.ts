import type { ExtractedChart } from "./chartExtractor";
import type { DetectedBar } from "./imageBarDetector";
import type { OcrWord } from "./imageOcr";

interface AxisTick {
    value: number;
    word: OcrWord;
}

interface AxisFit {
    unitsPerPixel: number;
    intercept: number;
    tickStep: number;
    axisMax: number;
    lowestValue: number;
    pixelTolerance: number;
    recognizedBaselineTolerancePixels: number;
    maxErrorPixels: number;
}

export interface ImageChartEstimate {
    chart: ExtractedChart;
    calibration: {
        unitsPerPixel: number;
        tickStep: number;
        baselineSource: "recognized" | "inferred";
        rawBaseline: number;
        baselineErrorPixels: number;
        maxFitErrorPixels: number;
    };
}

export interface ImageReconstructionResult {
    charts: ImageChartEstimate[];
    rejected: string[];
}

const MIN_OCR_CONFIDENCE = 70;

function median(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b);

    const middle = Math.floor(sorted.length / 2);

    return sorted.length % 2 === 0
        ? (sorted[middle - 1] + sorted[middle]) / 2
        : sorted[middle];
}

function wordHeight(word: OcrWord): number {
    return word.bbox.y1 - word.bbox.y0;
}

function parseNumericLabel(text: string): number | null {
    const normalized = text.trim().replace(/−/g, "-");

    if (
        !/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(
            normalized
        )
    ) {
        return null;
    }

    const value = Number(normalized.replace(/,/g, ""));

    return Number.isFinite(value) ? value : null;
}

// Group numeric labels into right-aligned axis columns.
function findAxisColumns(words: OcrWord[]): AxisTick[][] {
    const ticks: AxisTick[] = [];

    for (const word of words) {
        if (word.confidence < MIN_OCR_CONFIDENCE) continue;

        const value = parseNumericLabel(word.text);

        if (value !== null) {
            ticks.push({ value, word });
        }
    }

    if (ticks.length === 0) return [];

    const tolerance = Math.max(
        3,
        Math.min(
            20,
            median(
                ticks.map((tick) => wordHeight(tick.word))
            ) * 0.5
        )
    );

    ticks.sort((a, b) => a.word.bbox.x1 - b.word.bbox.x1);

    const columns: AxisTick[][] = [];

    for (const tick of ticks) {
        const column = columns[columns.length - 1];

        if (
            column &&
            Math.abs(
                tick.word.bbox.x1 -
                column[0].word.bbox.x1
            ) <= tolerance
        ) {
            column.push(tick);
        } else {
            columns.push([tick]);
        }
    }

    return columns.filter((column) => column.length >= 3);
}

// Fit a linear relationship between pixel coordinates
// and numerical axis values.
function calibrateAxis(ticks: AxisTick[]): AxisFit | null {
    const sorted = [...ticks].sort(
        (a, b) => a.word.centerY - b.word.centerY
    );

    const differences: number[] = [];

    for (let i = 1; i < sorted.length; i++) {
        const difference =
            sorted[i - 1].value - sorted[i].value;

        if (difference <= 0) return null;

        differences.push(difference);
    }

    const tickStep = Math.min(...differences);

    // Tick differences must be consistent multiples.
    for (const difference of differences) {
        const ratio = difference / tickStep;

        if (Math.abs(ratio - Math.round(ratio)) > 0.001) {
            return null;
        }
    }

    const meanY =
        sorted.reduce(
            (sum, tick) => sum + tick.word.centerY,
            0
        ) / sorted.length;

    const meanValue =
        sorted.reduce(
            (sum, tick) => sum + tick.value,
            0
        ) / sorted.length;

    let numerator = 0;
    let denominator = 0;

    for (const tick of sorted) {
        const dy = tick.word.centerY - meanY;

        numerator += dy * (tick.value - meanValue);
        denominator += dy * dy;
    }

    if (denominator === 0) return null;

    const slope = numerator / denominator;

    // Values must increase upwards.
    if (!Number.isFinite(slope) || slope >= 0) {
        return null;
    }

    const intercept = meanValue - slope * meanY;

    const unitsPerPixel = -slope;

    const typicalTickHeight = median(
        sorted.map((tick) => wordHeight(tick.word))
    );

    const pixelTolerance = Math.max(
        3,
        Math.min(8, typicalTickHeight * 0.25)
    );

    // Recognized tick labels can be offset slightly from the
    // visible interiors of the bars. Bound any extra tolerance
    // by both pixel size and the numerical tick spacing.
    const tickSpacingPixels = tickStep / unitsPerPixel;

    const recognizedBaselineTolerancePixels = Math.max(
        pixelTolerance,
        Math.min(
            8,
            Math.max(5, typicalTickHeight * 0.5),
            tickSpacingPixels * 0.15
        )
    );

    const maxErrorPixels = Math.max(
        ...sorted.map((tick) => {
            const predicted =
                slope * tick.word.centerY + intercept;

            return (
                Math.abs(predicted - tick.value) /
                unitsPerPixel
            );
        })
    );

    // Reject poorly fitted or insufficiently separated ticks.
    if (
        maxErrorPixels > pixelTolerance ||
        tickStep / unitsPerPixel < pixelTolerance * 2
    ) {
        return null;
    }

    return {
        unitsPerPixel,
        intercept,
        tickStep,
        axisMax: sorted[0].value,
        lowestValue: sorted[sorted.length - 1].value,
        pixelTolerance,
        recognizedBaselineTolerancePixels,
        maxErrorPixels,
    };
}

function findChartTitle(
    bars: DetectedBar[],
    ticks: AxisTick[],
    words: OcrWord[],
    nextAxis: number
): string | null {
    const firstBar = bars[0];
    const lastBar = bars[bars.length - 1];

    const typicalWidth = median(
        bars.map((bar) => bar.width)
    );

    const tickHeight = median(
        ticks.map((tick) => wordHeight(tick.word))
    );

    const axisRight = median(
        ticks.map((tick) => tick.word.bbox.x1)
    );

    const plotTop = Math.min(
        ...bars.map((bar) => bar.y),
        ...ticks.map((tick) => tick.word.bbox.y0)
    );

    const left = axisRight - typicalWidth * 0.5;

    const right = Math.min(
        nextAxis,
        lastBar.x + lastBar.width + typicalWidth
    );

    const chartCenter =
        (firstBar.centerX + lastBar.centerX) / 2;

    const maximumGap = Math.max(
        32,
        tickHeight * 8
    );

    const candidates = words.filter((word) =>
        word.bbox.y1 < plotTop &&
        plotTop - word.bbox.y1 <= maximumGap &&
        word.bbox.x1 >= left &&
        word.bbox.x0 <= right
    );

    if (candidates.length === 0) {
        return null;
    }

    candidates.sort(
        (a, b) => a.centerY - b.centerY
    );

    const rows: OcrWord[][] = [];

    for (const word of candidates) {
        const row = rows[rows.length - 1];

        if (
            row &&
            Math.abs(
                row[0].centerY - word.centerY
            ) <= Math.max(
                3,
                wordHeight(word) * 0.45
            )
        ) {
            row.push(word);
        } else {
            rows.push([word]);
        }
    }

    const possibleTitles: string[] = [];

    for (const row of rows) {
        if (
            row.some((word) =>
                word.confidence < 85 ||
                word.bbox.x0 < left ||
                word.bbox.x1 > right
            )
        ) {
            continue;
        }

        const titleHeight = median(
            row.map((word) => wordHeight(word))
        );

        if (titleHeight < tickHeight * 1.15) {
            continue;
        }

        const rowLeft = Math.min(
            ...row.map((word) => word.bbox.x0)
        );

        const rowRight = Math.max(
            ...row.map((word) => word.bbox.x1)
        );

        const rowCenter =
            (rowLeft + rowRight) / 2;

        if (
            Math.abs(rowCenter - chartCenter) >
            Math.max(
                typicalWidth,
                (right - left) * 0.2
            )
        ) {
            continue;
        }

        const title = [...row]
            .sort((a, b) => a.centerX - b.centerX)
            .map((word) => word.text)
            .join(" ")
            .trim();

        if (
            title.length >= 4 &&
            title.length <= 120 &&
            /\p{L}/u.test(title)
        ) {
            possibleTitles.push(title);
        }
    }

    // Avoid assigning ambiguous or competing titles.
    return possibleTitles.length === 1
        ? possibleTitles[0]
        : null;
}

export function matchesCategoryWord(
    bar: DetectedBar,
    word: OcrWord
): boolean {
    const horizontalDistance =
        Math.abs(word.centerX - bar.centerX);

    const verticalDistance =
        word.centerY - bar.bottomY;

    return (
        word.confidence >= MIN_OCR_CONFIDENCE &&
        horizontalDistance <= bar.width * 0.65 &&
        word.bbox.y0 >= bar.bottomY - 2 &&
        verticalDistance > 0 &&
        verticalDistance <= Math.max(
            12,
            wordHeight(word) * 3
        )
    );
}

// Match a single category label underneath a bar.
function findCategoryLabel(
    bar: DetectedBar,
    words: OcrWord[]
): string | null {
    const matches = words.filter(
        word => matchesCategoryWord(bar, word)
    );

    return matches.length === 1
        ? matches[0].text
        : null;
}

// Limit numerical precision according to pixel resolution.
function roundEstimate(
    value: number,
    unitsPerPixel: number
): number {
    const decimals = Math.max(
        0,
        Math.min(8, Math.ceil(-Math.log10(unitsPerPixel)))
    );

    return Number(value.toFixed(decimals));
}

export function reconstructImageCharts(
    bars: DetectedBar[],
    words: OcrWord[]
): ImageReconstructionResult {
    const charts: ImageChartEstimate[] = [];
    const rejected: string[] = [];
    const usedBars = new Set<DetectedBar>();

    if (bars.length < 2) {
        return {
            charts: [],
            rejected: ["Insufficient bar candidates."],
        };
    }

    const columns = findAxisColumns(words);

    if (columns.length === 0) {
        return {
            charts: [],
            rejected: [
                "Insufficient recognized axis labels."
            ],
        };
    }

    const axisPositions = columns.map((column) =>
        median(column.map((tick) => tick.word.bbox.x1))
    );

    for (let i = 0; i < columns.length; i++) {
        const axisRight = axisPositions[i];

        const nextAxis =
            axisPositions[i + 1] ?? Infinity;

        const reject = (reason: string) => {
            rejected.push(`Chart ${i + 1}: ${reason}`);
        };

        // Associate bars with each detected axis column.
        const chartBars = bars
            .filter(
                (bar) =>
                    bar.x > axisRight &&
                    bar.x + bar.width <= nextAxis
            )
            .sort((a, b) => a.x - b.x);

        if (chartBars.length < 2) {
            reject("Insufficient associated bars.");
            continue;
        }

        const fit = calibrateAxis(columns[i]);

        if (!fit) {
            reject(
                "Axis labels are not consistently linear."
            );

            continue;
        }

        const typicalWidth = median(
            chartBars.map((bar) => bar.width)
        );

        const excessiveGap = chartBars.some(
            (bar, index) =>
                index > 0 &&
                bar.centerX -
                    chartBars[index - 1].centerX >
                    typicalWidth * 4
        );

        if (
            excessiveGap ||
            chartBars[0].x - axisRight > typicalWidth * 4
        ) {
            reject("Bar grouping is ambiguous.");
            continue;
        }

        const baselineY = median(
            chartBars.map((bar) => bar.bottomY)
        );

        const aligned = chartBars.every(
            (bar) =>
                Math.abs(bar.bottomY - baselineY) <=
                    fit.pixelTolerance
        );

        if (!aligned) {
            reject(
                "Bars do not share a consistent baseline."
            );

            continue;
        }

        // Estimate the numerical value at the bar baseline.
        const rawBaseline =
            fit.intercept -
            fit.unitsPerPixel * baselineY;

        const stepsBelow = Math.round(
            (fit.lowestValue - rawBaseline) /
            fit.tickStep
        );
        
        console.info("[Image Calibration] Baseline", {
            axisMax: fit.axisMax,
            lowestRecognizedTick: fit.lowestValue,
            tickStep: fit.tickStep,
            unitsPerPixel: fit.unitsPerPixel,
            baselineY,
            rawBaseline,
            stepsBelow
        });

        console.table(
            columns[i].map(tick => ({
                value: tick.value,
                text: tick.word.text,
                confidence: tick.word.confidence,
                centerY: tick.word.centerY
            }))
        );

        // Allow one missing bottom tick, but no further
        // extrapolation.
        if (stepsBelow < 0 || stepsBelow > 1) {
            reject(
                "Baseline is outside the supported tick range."
            );

            continue;
        }

        const candidateBaseline =
            fit.lowestValue -
            stepsBelow * fit.tickStep;

        const axisMin =
            Math.abs(candidateBaseline) <
                fit.tickStep * 1e-9
                ? 0
                : Number(candidateBaseline.toPrecision(12));

        const baselineErrorPixels =
            Math.abs(rawBaseline - axisMin) /
            fit.unitsPerPixel;

        // Apply the adaptive tolerance only when the
        // baseline label was actually recognized.
        const baselineTolerancePixels =
            stepsBelow === 0
                ? fit.recognizedBaselineTolerancePixels
                : fit.pixelTolerance;

        if (
            axisMin < 0 ||
            axisMin >= fit.axisMax ||
            baselineErrorPixels > baselineTolerancePixels
        ) {
            reject(
                "Baseline could not be reliably calibrated."
            );

            continue;
        }

        const labels = chartBars.map((bar) =>
            findCategoryLabel(bar, words)
        );

        if (
            labels.some((label) => label === null) ||
            new Set(labels).size !== labels.length
        ) {
            reject(
                "Category labels could not be matched uniquely."
            );

            continue;
        }

        const estimatedValues = chartBars.map(
            (bar) =>
                axisMin + bar.height * fit.unitsPerPixel
        );

        const exceedsAxis = estimatedValues.some(
            (value) =>
                value >
                fit.axisMax +
                fit.unitsPerPixel * fit.pixelTolerance
        );

        console.table(
            chartBars.map((bar, index) => ({
                label: labels[index],
                barHeight: bar.height,
                estimatedValue: estimatedValues[index],
                calibratedAxisMax: fit.axisMax
            }))
        );

        if (exceedsAxis) {
            reject(
                "Bar geometry exceeds the calibrated axis range."
            );

            continue;
        }

        const data = chartBars.map((bar, index) => ({
            label: labels[index]!,
            value: Math.min(
                fit.axisMax,
                roundEstimate(
                    estimatedValues[index],
                    fit.unitsPerPixel
                )
            ),
            pixelHeight: bar.height,
        }));

        const recognizedTitle = findChartTitle(
            chartBars,
            columns[i],
            words,
            nextAxis
        );

        const chart: ExtractedChart = {
            title: recognizedTitle ?? `Image chart ${i + 1}`,
            type: "bar",
            axisMin,
            axisMax: fit.axisMax,
            scale: fit.unitsPerPixel,
            data,
        };

        charts.push({
            chart,
            calibration: {
                unitsPerPixel: fit.unitsPerPixel,
                tickStep: fit.tickStep,
                baselineSource:
                    stepsBelow === 0
                        ? "recognized"
                        : "inferred",
                rawBaseline,
                baselineErrorPixels,
                maxFitErrorPixels: fit.maxErrorPixels,
            },
        });

        chartBars.forEach((bar) => usedBars.add(bar));
    }

    if (usedBars.size < bars.length) {
        rejected.push(
            `${bars.length - usedBars.size} bar candidates remain unassigned.`
        );
    }

    return { charts, rejected };
}