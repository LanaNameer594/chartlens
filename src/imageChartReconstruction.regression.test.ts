import { describe, expect, it } from "vitest";

import {
    reconstructImageCharts
} from "./imageChartReconstruction";

import type {
    DetectedBar
} from "./imageBarDetector";

import type {
    OcrWord
} from "./imageOcr";

function word(
    text: string,
    confidence: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number
): OcrWord {
    return {
        text,
        confidence,
        bbox: { x0, y0, x1, y1 },
        centerX: (x0 + x1) / 2,
        centerY: (y0 + y1) / 2
    };
}

// Geometry recovered from a real-world bar chart.
const bars: DetectedBar[] = [
    {
        x: 97,
        y: 163,
        width: 64,
        height: 266,
        centerX: 129,
        bottomY: 429,
        fillRatio: 0.9995
    },
    {
        x: 184,
        y: 197,
        width: 64,
        height: 232,
        centerX: 216,
        bottomY: 429,
        fillRatio: 1
    },
    {
        x: 270,
        y: 264,
        width: 63,
        height: 166,
        centerX: 301.5,
        bottomY: 430,
        fillRatio: 0.9955
    },
    {
        x: 358,
        y: 128,
        width: 66,
        height: 302,
        centerX: 391,
        bottomY: 430,
        fillRatio: 0.9991
    },
    {
        x: 449,
        y: 230,
        width: 64,
        height: 200,
        centerX: 481,
        bottomY: 430,
        fillRatio: 0.9999
    }
];

const words: OcrWord[] = [
    word("Favourite", 95, 184, 16.333, 288.333, 37),
    word("Colour", 96, 299, 16.666, 374.333, 37),

    // Numerical axis labels.
    // The 4 and 6 ticks were missed during OCR.
    word("10", 84, 44.333, 91, 55, 99.333),
    word("8", 95, 47, 158, 52.25, 167),
    word("2", 96, 46.75, 362, 52.5, 370),
    word("0", 88, 46.25, 429, 52.5, 437.75),

    // Category labels.
    word("Red", 96, 117, 441, 143, 453.333),
    word("Blue", 96, 201, 441, 231.667, 453.667),
    word("Green", 96, 283.667, 441.333, 327, 453.333),
    word("Yellow", 96, 367.667, 440.667, 414, 453.333),
    word("Pink", 96, 452.667, 440.667, 483, 453)
];

describe("Real-world image chart calibration", () => {
    it(
        "reconstructs a recognized baseline with a small alignment offset",
        () => {
            const result = reconstructImageCharts(
                bars,
                words
            );

            expect(result.rejected).toEqual([]);
            expect(result.charts).toHaveLength(1);

            const { chart, calibration } =
                result.charts[0];

            expect(chart.axisMin).toBe(0);
            expect(chart.axisMax).toBe(10);

            expect(calibration.baselineSource)
                .toBe("recognized");

            expect(calibration.baselineErrorPixels)
                .toBeGreaterThan(3);

            expect(calibration.baselineErrorPixels)
                .toBeLessThanOrEqual(5);

            expect(calibration.maxFitErrorPixels)
                .toBeLessThan(0.3);

            expect(
                chart.data.map((point) => point.label)
            ).toEqual([
                "Red",
                "Blue",
                "Green",
                "Yellow",
                "Pink"
            ]);

            const expectedValues = [8, 7, 5, 9, 6];

            chart.data.forEach((point, index) => {
                expect(
                    Math.abs(
                        point.value - expectedValues[index]
                    )
                ).toBeLessThan(0.2);
            });
        }
    );

    it(
        "retains stricter validation for inferred baselines",
        () => {
            const missingBaseline = words.filter(
                (word) => word.text !== "0"
            );

            const result = reconstructImageCharts(
                bars,
                missingBaseline
            );

            expect(result.charts).toHaveLength(0);

            expect(result.rejected).toContain(
                "Chart 1: Baseline could not be reliably calibrated."
            );
        }
    );

    it(
        "rejects excessive baseline misalignment",
        () => {
            const shiftedBars = bars.map((bar) => ({
                ...bar,
                y: bar.y - 8,
                bottomY: bar.bottomY - 8
            }));

            const result = reconstructImageCharts(
                shiftedBars,
                words
            );

            expect(result.charts).toHaveLength(0);

            expect(result.rejected).toContain(
                "Chart 1: Baseline could not be reliably calibrated."
            );
        }
    );
});