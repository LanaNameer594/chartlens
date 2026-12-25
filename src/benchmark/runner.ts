import type { BenchmarkCase } from "./dataset";

import {
    generateBenchmarkSvg,
    generateBenchmarkRaster
} from "./chartGenerator";

import {
    evaluateBenchmarkCase,
    type BenchmarkMetrics,
    type BenchmarkObservation,
    type EvaluatedChart,
    type Rectangle
} from "./metrics";

import {
    extractSvgBarCharts,
    type ExtractedChart
} from "../chartExtractor";

import { auditChart } from "../chartAuditor";
import { inspectCapturedImage } from "../imageInspection";

import type {
    CapturedPageImage
} from "../pageImageCapture";

export interface BenchmarkCaseResult extends BenchmarkMetrics {
    rejectionReasons: string[];
}

function evaluateAudit(
    chart: ExtractedChart,
    baselineConfirmed = true
): EvaluatedChart {
    // Match the behavior of ImageInspector:
    // an inferred baseline does not receive a definitive audit.
    if (!baselineConfirmed) {
        return {
            chart,
            audit: "uncertain"
        };
    }

    const { findings, comparison } = auditChart(chart);

    const truncated = findings.some(
        finding => finding.id === "TRUNCATED_BASELINE"
    );

    if (truncated) {
        return {
            chart,
            audit: "flag",
            ...(comparison &&
                comparison.exaggerationFactor > 1
                ? {
                    exaggerationFactor:
                        comparison.exaggerationFactor
                }
                : {})
        };
    }

    return {
        chart,
        audit: findings.length === 0
            ? "pass"
            : "uncertain"
    };
}

export async function runBenchmarkCase(
    testCase: BenchmarkCase,
    chartHost: HTMLElement
): Promise<BenchmarkCaseResult> {
    const observation: BenchmarkObservation = {
        charts: [],
        runtimeMs: 0
    };

    let expectedBars: Rectangle[] | undefined;

    let rejectionReasons: string[] = [];

    try {
        chartHost.replaceChildren();

        if (testCase.mode === "image") {
            // Fixture generation is excluded from analysis time.
            const generated =
                await generateBenchmarkRaster(testCase);

            expectedBars = generated.bars;

            const captured: CapturedPageImage = {
                id: 1,
                label: testCase.title,
                width: generated.width,
                height: generated.height,
                dataUrl: generated.dataUrl
            };

            const started = performance.now();

            try {
                const result = await inspectCapturedImage(
                    captured,
                    bars => {
                        observation.detectedBars = bars.map(
                            bar => ({
                                x: bar.x,
                                y: bar.y,
                                width: bar.width,
                                height: bar.height
                            })
                        );
                    }
                );

                rejectionReasons = result.rejected;

                observation.charts = result.charts.map(
                    estimate => evaluateAudit(
                        estimate.chart,
                        estimate.calibration.baselineSource ===
                            "recognized"
                    )
                );
            } finally {
                observation.runtimeMs =
                    performance.now() - started;
            }
        } else {
            const generated =
                generateBenchmarkSvg(testCase);

            expectedBars = generated.bars;

            // Render the actual SVG in the browser DOM.
            chartHost.innerHTML = generated.svg;

            const svg = chartHost.querySelector("svg");

            if (!svg) {
                throw new Error(
                    "The benchmark fixture contains no SVG."
                );
            }

            const bounds = svg.getBoundingClientRect();

            if (bounds.width <= 0 || bounds.height <= 0) {
                throw new Error(
                    "The benchmark SVG has no rendered dimensions."
                );
            }

            const started = performance.now();

            try {
                const charts = extractSvgBarCharts(
                    chartHost,
                    (sourceSvg, bars) => {
                        const svgBounds =
                            sourceSvg.getBoundingClientRect();

                        const scaleX =
                            generated.width / svgBounds.width;

                        const scaleY =
                            generated.height / svgBounds.height;

                        observation.detectedBars = bars.map(
                            bar => ({
                                x:
                                    (bar.left - svgBounds.left) *
                                    scaleX,

                                y:
                                    (bar.top - svgBounds.top) *
                                    scaleY,

                                width: bar.width * scaleX,

                                height: bar.height * scaleY
                            })
                        );
                    }
                );

                observation.charts = charts.map(
                    chart => evaluateAudit(chart)
                );

                if (charts.length === 0) {
                    rejectionReasons.push(
                        "No supported SVG bar chart extracted."
                    );
                }
            } finally {
                observation.runtimeMs =
                    performance.now() - started;
            }
        }
    } catch (error) {
        observation.error =
            error instanceof Error
                ? error.message
                : String(error);

        console.error(
            `[ChartLens Benchmark] ${testCase.id}`,
            error
        );
    } finally {
        chartHost.replaceChildren();
    }

    return {
        ...evaluateBenchmarkCase(
            testCase,
            observation,
            expectedBars
        ),
        rejectionReasons
    };
}