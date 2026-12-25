import {
    describe,
    expect,
    it
} from "vitest";

import {
    benchmarkDataset,
    getBenchmarkCases
} from "./dataset";

describe("Benchmark dataset", () => {
    it("contains the planned number of cases", () => {
        expect(benchmarkDataset).toHaveLength(42);

        expect(
            getBenchmarkCases(undefined, "image")
        ).toHaveLength(30);

        expect(
            getBenchmarkCases(undefined, "svg")
        ).toHaveLength(12);
    });

    it("maintains separate development and holdout splits", () => {
        expect(
            getBenchmarkCases("development")
        ).toHaveLength(28);

        expect(
            getBenchmarkCases("holdout")
        ).toHaveLength(14);

        expect(
            getBenchmarkCases("development", "image")
        ).toHaveLength(20);

        expect(
            getBenchmarkCases("holdout", "image")
        ).toHaveLength(10);

        expect(
            getBenchmarkCases("development", "svg")
        ).toHaveLength(8);

        expect(
            getBenchmarkCases("holdout", "svg")
        ).toHaveLength(4);
    });

    it("assigns a unique identifier to every case", () => {
        const ids = benchmarkDataset.map(
            (testCase) => testCase.id
        );

        expect(
            new Set(ids).size
        ).toBe(ids.length);
    });

    it("defines valid ground-truth values and outcomes", () => {
        for (const testCase of benchmarkDataset) {
            if (testCase.kind !== "bar") {
                expect(
                    testCase.groundTruth
                ).toBeNull();

                expect(
                    testCase.expectedAudit
                ).toBe("unsupported");

                continue;
            }

            const {
                axisMin,
                axisMax,
                tickIntervals,
                data
            } = testCase.groundTruth;

            expect(axisMin).toBeGreaterThanOrEqual(0);

            expect(axisMax).toBeGreaterThan(axisMin);

            expect(tickIntervals)
                .toBeGreaterThanOrEqual(2);

            expect(Number.isInteger(tickIntervals))
                .toBe(true);

            expect(data.length)
                .toBeGreaterThanOrEqual(2);

            expect(
                new Set(
                    data.map((point) => point.label)
                ).size
            ).toBe(data.length);

            for (const point of data) {
                expect(Number.isFinite(point.value))
                    .toBe(true);

                expect(point.value)
                    .toBeGreaterThan(axisMin);

                expect(point.value)
                    .toBeLessThanOrEqual(axisMax);
            }

            expect(testCase.expectedAudit).toBe(
                axisMin === 0 ? "pass" : "flag"
            );
        }
    });

    it("contains balanced baseline test cases", () => {
        const passed = benchmarkDataset.filter(
            (testCase) =>
                testCase.expectedAudit === "pass"
        );

        const flagged = benchmarkDataset.filter(
            (testCase) =>
                testCase.expectedAudit === "flag"
        );

        const unsupported = benchmarkDataset.filter(
            (testCase) =>
                testCase.expectedAudit === "unsupported"
        );

        expect(passed).toHaveLength(17);
        expect(flagged).toHaveLength(17);
        expect(unsupported).toHaveLength(8);
    });
});