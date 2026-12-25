import { describe, expect, it } from "vitest";

import { benchmarkDataset } from "./dataset";

import {
    intersectionOverUnion,
    evaluateBarDetection,
    evaluateRecoveredValues,
    calculateExpectedExaggeration,
    evaluateBenchmarkCase
} from "./metrics";

import type { ExtractedChart } from "../chartExtractor";

const testCase = benchmarkDataset.find(
    item => item.id === "img-dev-09"
)!;

const chart: ExtractedChart = {
    title: "Revenue Growth",
    type: "bar",
    axisMin: 95,
    axisMax: 105,
    scale: 0.1,
    data: [
        {
            label: "2025",
            value: 100,
            pixelHeight: 50
        },
        {
            label: "2026",
            value: 104,
            pixelHeight: 90
        }
    ]
};

describe("Benchmark metrics", () => {
    it("calculates complete rectangle overlap", () => {
        const rectangle = {
            x: 10,
            y: 20,
            width: 30,
            height: 100
        };

        expect(
            intersectionOverUnion(
                rectangle,
                rectangle
            )
        ).toBe(1);
    });

    it("calculates no overlap", () => {
        expect(
            intersectionOverUnion(
                {
                    x: 0,
                    y: 0,
                    width: 20,
                    height: 20
                },
                {
                    x: 50,
                    y: 50,
                    width: 20,
                    height: 20
                }
            )
        ).toBe(0);
    });

    it("calculates detection precision and recall", () => {
        const first = {
            x: 10,
            y: 20,
            width: 20,
            height: 100
        };

        const second = {
            x: 50,
            y: 40,
            width: 20,
            height: 80
        };

        const result = evaluateBarDetection(
            [first, second],
            [
                first,
                {
                    x: 100,
                    y: 100,
                    width: 20,
                    height: 20
                }
            ]
        );

        expect(result.truePositives).toBe(1);
        expect(result.falsePositives).toBe(1);
        expect(result.falseNegatives).toBe(1);
        expect(result.precision).toBe(0.5);
        expect(result.recall).toBe(0.5);
        expect(result.f1).toBe(0.5);
    });

    it("does not count duplicate detections twice", () => {
        const rectangle = {
            x: 10,
            y: 20,
            width: 30,
            height: 100
        };

        const result = evaluateBarDetection(
            [rectangle],
            [rectangle, rectangle]
        );

        expect(result.truePositives).toBe(1);
        expect(result.falsePositives).toBe(1);
        expect(result.precision).toBe(0.5);
        expect(result.recall).toBe(1);
    });

    it("records missed bars when nothing is detected", () => {
        const result = evaluateBarDetection(
            [
                {
                    x: 10,
                    y: 20,
                    width: 30,
                    height: 100
                }
            ],
            []
        );

        expect(result.truePositives).toBe(0);
        expect(result.falseNegatives).toBe(1);
        expect(result.precision).toBeNull();
        expect(result.recall).toBe(0);
        expect(result.f1).toBe(0);
    });

    it("calculates perfect numerical reconstruction", () => {
        const result = evaluateRecoveredValues(
            testCase,
            chart
        );

        expect(result?.matchedLabels).toBe(2);
        expect(result?.labelRecall).toBe(1);
        expect(result?.mae).toBe(0);
        expect(result?.mape).toBe(0);
    });

    it("calculates numerical reconstruction error", () => {
        const inaccurateChart: ExtractedChart = {
            ...chart,
            data: [
                {
                    ...chart.data[0],
                    value: 99
                },
                {
                    ...chart.data[1],
                    value: 103
                }
            ]
        };

        const result = evaluateRecoveredValues(
            testCase,
            inaccurateChart
        );

        expect(result?.mae).toBe(1);

        expect(result?.mape).toBeCloseTo(
            (1 + 100 / 104) / 2,
            5
        );
    });

    it("does not invent errors for missing values", () => {
        const result = evaluateRecoveredValues(
            testCase,
            null
        );

        expect(result?.matchedLabels).toBe(0);
        expect(result?.labelRecall).toBe(0);
        expect(result?.mae).toBeNull();
        expect(result?.mape).toBeNull();
    });

    it("calculates the expected exaggeration factor", () => {
        expect(
            calculateExpectedExaggeration(testCase)
        ).toBeCloseTo(20);
    });

    it("records a correct truncated baseline audit", () => {
        const result = evaluateBenchmarkCase(
            testCase,
            {
                charts: [
                    {
                        chart,
                        audit: "flag",
                        exaggerationFactor: 20
                    }
                ],
                runtimeMs: 100
            }
        );

        expect(result.correct).toBe(true);
        expect(result.observedAudit).toBe("flag");
        expect(result.baselineError).toBe(0);
        expect(
            result.exaggerationErrorPercent
        ).toBeCloseTo(0);
    });

    it("records uncertain results separately", () => {
        const result = evaluateBenchmarkCase(
            testCase,
            {
                charts: [
                    {
                        chart,
                        audit: "uncertain"
                    }
                ],
                runtimeMs: 100
            }
        );

        expect(result.correct).toBe(false);
        expect(result.observedAudit).toBe("uncertain");
    });

    it("records unsuccessful reconstruction", () => {
        const result = evaluateBenchmarkCase(
            testCase,
            {
                charts: [],
                runtimeMs: 100
            }
        );

        expect(result.correct).toBe(false);
        expect(result.observedAudit).toBe("not-detected");
    });

    it("correctly rejects unsupported charts", () => {
        const unsupported = benchmarkDataset.find(
            item => item.expectedAudit === "unsupported"
        )!;

        const result = evaluateBenchmarkCase(
            unsupported,
            {
                charts: [],
                runtimeMs: 100
            }
        );

        expect(result.correct).toBe(true);
        expect(result.values).toBeNull();
    });

    it("distinguishes processing errors from rejection", () => {
        const unsupported = benchmarkDataset.find(
            item => item.expectedAudit === "unsupported"
        )!;

        const result = evaluateBenchmarkCase(
            unsupported,
            {
                charts: [],
                runtimeMs: 100,
                error: "OCR failed"
            }
        );

        expect(result.correct).toBe(false);
        expect(result.observedAudit).toBe("error");
    });
});