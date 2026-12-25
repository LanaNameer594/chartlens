import type { BenchmarkCase } from "./dataset";
import type { ExtractedChart } from "../chartExtractor";

export type ObservedAudit =
    | "pass"
    | "flag"
    | "uncertain"
    | "not-detected"
    | "multiple"
    | "error";

export interface Rectangle {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface DetectionMetrics {
    expected: number;
    detected: number;
    truePositives: number;
    falsePositives: number;
    falseNegatives: number;
    precision: number | null;
    recall: number | null;
    f1: number | null;
}

export interface ValueMetrics {
    expectedLabels: number;
    recoveredLabels: number;
    matchedLabels: number;
    labelPrecision: number | null;
    labelRecall: number | null;
    matchedValues: number;
    mae: number | null;
    mape: number | null;
    mapeSampleCount: number;
}

export interface EvaluatedChart {
    chart: ExtractedChart;
    audit: "pass" | "flag" | "uncertain";
    exaggerationFactor?: number;
}

export interface BenchmarkObservation {
    charts: EvaluatedChart[];
    detectedBars?: Rectangle[];
    runtimeMs: number;
    error?: string;
}

export interface BenchmarkMetrics {
    id: string;
    title: string;
    mode: BenchmarkCase["mode"];
    split: BenchmarkCase["split"];
    expectedAudit: BenchmarkCase["expectedAudit"];
    observedAudit: ObservedAudit;
    correct: boolean;
    reconstructedCharts: number;
    detection: DetectionMetrics | null;
    values: ValueMetrics | null;
    expectedBaseline: number | null;
    recoveredBaseline: number | null;
    baselineError: number | null;
    expectedExaggeration: number | null;
    recoveredExaggeration: number | null;
    exaggerationErrorPercent: number | null;
    runtimeMs: number;
    error?: string;
}

function safeDivide(
    numerator: number,
    denominator: number
): number | null {
    return denominator > 0
        ? numerator / denominator
        : null;
}

function mean(values: number[]): number | null {
    if (values.length === 0) {
        return null;
    }

    return values.reduce(
        (sum, value) => sum + value,
        0
    ) / values.length;
}

function normalizeLabel(label: string): string {
    return label
        .normalize("NFC")
        .trim()
        .replace(/\s+/g, " ")
        .toLowerCase();
}

export function intersectionOverUnion(
    first: Rectangle,
    second: Rectangle
): number {
    const left = Math.max(first.x, second.x);
    const top = Math.max(first.y, second.y);

    const right = Math.min(
        first.x + first.width,
        second.x + second.width
    );

    const bottom = Math.min(
        first.y + first.height,
        second.y + second.height
    );

    const intersection =
        Math.max(0, right - left) *
        Math.max(0, bottom - top);

    const firstArea = Math.max(0, first.width) *
        Math.max(0, first.height);

    const secondArea = Math.max(0, second.width) *
        Math.max(0, second.height);

    const union =
        firstArea + secondArea - intersection;

    return union > 0
        ? intersection / union
        : 0;
}

export function evaluateBarDetection(
    expectedBars: Rectangle[],
    detectedBars: Rectangle[],
    threshold = 0.5
): DetectionMetrics {
    // A zero-height bar has no visible rectangle.
    const expected = expectedBars.filter(
        bar => bar.width > 0 && bar.height > 0
    );

    const candidates: {
        expectedIndex: number;
        detectedIndex: number;
        overlap: number;
    }[] = [];

    expected.forEach((expectedBar, expectedIndex) => {
        detectedBars.forEach((detectedBar, detectedIndex) => {
            const overlap = intersectionOverUnion(
                expectedBar,
                detectedBar
            );

            if (overlap >= threshold) {
                candidates.push({
                    expectedIndex,
                    detectedIndex,
                    overlap
                });
            }
        });
    });

    // Match the strongest overlaps first.
    candidates.sort(
        (a, b) => b.overlap - a.overlap
    );

    const matchedExpected = new Set<number>();
    const matchedDetected = new Set<number>();

    for (const candidate of candidates) {
        if (
            matchedExpected.has(candidate.expectedIndex) ||
            matchedDetected.has(candidate.detectedIndex)
        ) {
            continue;
        }

        matchedExpected.add(candidate.expectedIndex);
        matchedDetected.add(candidate.detectedIndex);
    }

    const truePositives = matchedExpected.size;

    const falsePositives =
        detectedBars.length - truePositives;

    const falseNegatives =
        expected.length - truePositives;

    const precision = safeDivide(
        truePositives,
        detectedBars.length
    );

    const recall = safeDivide(
        truePositives,
        expected.length
    );

    const f1 = safeDivide(
        2 * truePositives,
        2 * truePositives +
            falsePositives +
            falseNegatives
    );

    return {
        expected: expected.length,
        detected: detectedBars.length,
        truePositives,
        falsePositives,
        falseNegatives,
        precision,
        recall,
        f1
    };
}

export function evaluateRecoveredValues(
    testCase: BenchmarkCase,
    chart: ExtractedChart | null
): ValueMetrics | null {
    if (testCase.kind !== "bar") {
        return null;
    }

    const expected = testCase.groundTruth.data;
    const recovered = chart?.data ?? [];

    const expectedCounts = new Map<string, number>();
    const recoveredCounts = new Map<string, number>();

    for (const point of expected) {
        const label = normalizeLabel(point.label);

        expectedCounts.set(
            label,
            (expectedCounts.get(label) ?? 0) + 1
        );
    }

    for (const point of recovered) {
        const label = normalizeLabel(point.label);

        recoveredCounts.set(
            label,
            (recoveredCounts.get(label) ?? 0) + 1
        );
    }

    const absoluteErrors: number[] = [];
    const percentageErrors: number[] = [];

    let matchedLabels = 0;

    for (const expectedPoint of expected) {
        const label = normalizeLabel(
            expectedPoint.label
        );

        // Avoid ambiguous matches involving duplicate labels.
        if (
            expectedCounts.get(label) !== 1 ||
            recoveredCounts.get(label) !== 1
        ) {
            continue;
        }

        const recoveredPoint = recovered.find(
            point =>
                normalizeLabel(point.label) === label
        );

        if (!recoveredPoint) {
            continue;
        }

        matchedLabels++;

        if (!Number.isFinite(recoveredPoint.value)) {
            continue;
        }

        const absoluteError = Math.abs(
            recoveredPoint.value - expectedPoint.value
        );

        absoluteErrors.push(absoluteError);

        // Percentage errors are undefined for true zero values.
        if (expectedPoint.value !== 0) {
            percentageErrors.push(
                absoluteError /
                    Math.abs(expectedPoint.value) *
                    100
            );
        }
    }

    return {
        expectedLabels: expected.length,
        recoveredLabels: recovered.length,
        matchedLabels,
        labelPrecision: safeDivide(
            matchedLabels,
            recovered.length
        ),
        labelRecall: safeDivide(
            matchedLabels,
            expected.length
        ),
        matchedValues: absoluteErrors.length,
        mae: mean(absoluteErrors),
        mape: mean(percentageErrors),
        mapeSampleCount: percentageErrors.length
    };
}

export function calculateExpectedExaggeration(
    testCase: BenchmarkCase
): number | null {
    if (testCase.kind !== "bar") {
        return null;
    }

    const { axisMin, data } = testCase.groundTruth;

    if (axisMin <= 0 || data.length < 2) {
        return null;
    }

    const values = data.map(point => point.value);

    const lowest = Math.min(...values);
    const highest = Math.max(...values);

    if (
        lowest <= axisMin ||
        highest <= lowest
    ) {
        return null;
    }

    const dataChange =
        (highest - lowest) / lowest;

    const visualChange =
        (highest - lowest) /
        (lowest - axisMin);

    return visualChange / dataChange;
}

export function evaluateBenchmarkCase(
    testCase: BenchmarkCase,
    observation: BenchmarkObservation,
    expectedBars?: Rectangle[]
): BenchmarkMetrics {
    const singleResult =
        observation.charts.length === 1
            ? observation.charts[0]
            : null;

    let observedAudit: ObservedAudit;

    if (observation.error !== undefined) {
        observedAudit = "error";
    } else if (observation.charts.length === 0) {
        observedAudit = "not-detected";
    } else if (observation.charts.length > 1) {
        observedAudit = "multiple";
    } else {
        observedAudit =
            singleResult?.audit ?? "uncertain";
    }

    const correct =
        testCase.expectedAudit === "unsupported"
            ? observedAudit === "not-detected"
            : observedAudit === testCase.expectedAudit;

    const chart = observation.error === undefined
        ? singleResult?.chart ?? null
        : null;

    const expectedBaseline =
        testCase.kind === "bar"
            ? testCase.groundTruth.axisMin
            : null;

    const recoveredBaseline =
        chart?.axisMin ?? null;

    const baselineError =
        expectedBaseline !== null &&
        recoveredBaseline !== null
            ? Math.abs(
                recoveredBaseline - expectedBaseline
            )
            : null;

    const expectedExaggeration =
        calculateExpectedExaggeration(testCase);

    const recoveredExaggeration =
        chart &&
        singleResult?.audit === "flag" &&
        Number.isFinite(singleResult.exaggerationFactor)
            ? singleResult.exaggerationFactor ?? null
            : null;

    const exaggerationErrorPercent =
        expectedExaggeration !== null &&
        recoveredExaggeration !== null
            ? Math.abs(
                recoveredExaggeration -
                expectedExaggeration
            ) / expectedExaggeration * 100
            : null;

    return {
        id: testCase.id,
        title: testCase.title,
        mode: testCase.mode,
        split: testCase.split,
        expectedAudit: testCase.expectedAudit,
        observedAudit,
        correct,
        reconstructedCharts: observation.charts.length,

        detection:
            testCase.kind === "bar" &&
            expectedBars !== undefined &&
            observation.detectedBars !== undefined
                ? evaluateBarDetection(
                    expectedBars,
                    observation.detectedBars
                )
                : null,

        values: evaluateRecoveredValues(
            testCase,
            chart
        ),

        expectedBaseline,
        recoveredBaseline,
        baselineError,
        expectedExaggeration,
        recoveredExaggeration,
        exaggerationErrorPercent,
        runtimeMs: observation.runtimeMs,
        error: observation.error
    };
}