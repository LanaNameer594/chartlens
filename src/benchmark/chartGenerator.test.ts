import {
    describe,
    expect,
    it
} from "vitest";

import {
    benchmarkDataset,
    type BarBenchmarkCase
} from "./dataset";

import {
    generateBenchmarkSvg
} from "./chartGenerator";

describe("Benchmark chart generator", () => {
    it("generates valid-sized SVG markup for every case", () => {
        for (const testCase of benchmarkDataset) {
            const generated =
                generateBenchmarkSvg(testCase);

            expect(generated.svg)
                .toContain("<svg");

            expect(generated.svg)
                .toContain("</svg>");

            expect(generated.width)
                .toBe(testCase.style.width);

            expect(generated.height)
                .toBe(testCase.style.height);

            expect(generated.svg)
                .not.toMatch(/NaN|Infinity/);
        }
    });

    it("preserves the original data and shared baseline", () => {
        for (const testCase of benchmarkDataset) {
            if (testCase.kind !== "bar") {
                continue;
            }

            const generated =
                generateBenchmarkSvg(testCase);

            expect(generated.bars).toHaveLength(
                testCase.groundTruth.data.length
            );

            const baseline =
                generated.bars[0].bottomY;

            generated.bars.forEach((bar, index) => {
                expect(bar.label).toBe(
                    testCase.groundTruth.data[index].label
                );

                expect(bar.value).toBe(
                    testCase.groundTruth.data[index].value
                );

                expect(bar.bottomY).toBeCloseTo(
                    baseline
                );

                expect(bar.height)
                    .toBeGreaterThan(0);

                expect(bar.width)
                    .toBeGreaterThan(0);

                expect(bar.y + bar.height)
                    .toBeCloseTo(bar.bottomY);
            });
        }
    });

    it("renders truncated bar heights proportionally", () => {
        const testCase = benchmarkDataset.find(
            (item) => item.id === "img-dev-09"
        ) as BarBenchmarkCase;

        const generated =
            generateBenchmarkSvg(testCase);

        const [first, second] = generated.bars;

        const observedRatio =
            second.height / first.height;

        const expectedRatio =
            (104 - 95) / (100 - 95);

        expect(observedRatio).toBeCloseTo(
            expectedRatio
        );

        expect(observedRatio).toBeCloseTo(1.8);
    });

    it("generates alternative SVG bar representations", () => {
        const translated = benchmarkDataset.find(
            (item) => item.id === "svg-dev-02"
        )!;

        const pathBased = benchmarkDataset.find(
            (item) => item.id === "svg-dev-03"
        )!;

        expect(
            generateBenchmarkSvg(translated).svg
        ).toContain('transform="translate(');

        expect(
            generateBenchmarkSvg(pathBased).svg
        ).toContain("<path");

        expect(
            generateBenchmarkSvg(pathBased).bars
        ).toHaveLength(3);
    });

    it("does not assign supported bar geometry to negative cases", () => {
        for (const testCase of benchmarkDataset) {
            if (testCase.expectedAudit !== "unsupported") {
                continue;
            }

            const generated =
                generateBenchmarkSvg(testCase);

            expect(generated.bars).toEqual([]);

            expect(generated.svg)
                .toContain("<svg");
        }
    });

    it("safely escapes chart titles", () => {
        const original = benchmarkDataset[0];

        const testCase = {
            ...original,
            title: "Sales & Revenue <2026>"
        };

        const generated =
            generateBenchmarkSvg(testCase);

        expect(generated.svg).toContain(
            "Sales &amp; Revenue &lt;2026&gt;"
        );

        expect(generated.svg).not.toContain(
            "Sales & Revenue <2026>"
        );
    });
});