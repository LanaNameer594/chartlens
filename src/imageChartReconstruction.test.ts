import { describe, expect, it } from "vitest";
import { reconstructImageCharts } from "./imageChartReconstruction";
import type { DetectedBar } from "./imageBarDetector";
import type { OcrWord } from "./imageOcr";

function word(
  text: string,
  right: number,
  centerY: number,
  width = 55
): OcrWord {
  return {
    text,
    confidence: 96,
    centerX: right - width / 2,
    centerY,
    bbox: {
      x0: right - width,
      x1: right,
      y0: centerY - 12.5,
      y1: centerY + 12.5,
    },
  };
}

function bar(
  x: number,
  y: number,
  width: number,
  height: number
): DetectedBar {
  return {
    x,
    y,
    width,
    height,
    centerX: x + width / 2,
    bottomY: y + height,
    fillRatio: 1,
  };
}

const leftBars = [
  bar(298, 726, 130, 161),
  bar(558, 566, 130, 321),
];

const rightBars = [
  bar(1110, 686, 130, 201),
  bar(1370, 676, 130, 211),
];

const leftTicks = [
  word("105", 195, 563.5),
  word("100", 196, 723.5),
  word("95", 195, 883.5, 36),
];

const rightTicks = [
  word("150", 1008, 583.5),
  word("100", 1008, 683.5),
  word("50", 1008, 783.5, 36),
];

const leftLabels = [
  word("2025", 401.5, 924.5, 77),
  word("2026", 661.5, 924.5, 77),
];

const rightLabels = [
  word("2025", 1213.5, 924.5, 77),
  word("2026", 1473.5, 924.5, 77),
];

describe("reconstructImageCharts", () => {
  it("reconstructs two side-by-side charts", () => {
    const result = reconstructImageCharts(
      [...leftBars, ...rightBars],
      [
        ...leftTicks,
        ...rightTicks,
        ...leftLabels,
        ...rightLabels,
      ]
    );

    expect(result.charts).toHaveLength(2);

    expect(
      result.charts.map((estimate) => estimate.chart.axisMin)
    ).toEqual([95, 0]);

    expect(result.charts[0].chart.data.map((point) => point.value))
      .toEqual([100.03, 105]);

    expect(result.charts[1].chart.data.map((point) => point.value))
      .toEqual([100.5, 105.5]);
  });

  it("infers a missing zero tick from consistent geometry", () => {
    const result = reconstructImageCharts(
      rightBars,
      [...rightTicks, ...rightLabels]
    );

    expect(result.charts).toHaveLength(1);
    expect(result.charts[0].chart.axisMin).toBe(0);

    expect(result.charts[0].calibration.baselineSource)
      .toBe("inferred");
  });

  it("rejects inconsistent axis labels", () => {
    const result = reconstructImageCharts(
      leftBars,
      [
        word("105", 195, 563.5),
        word("100", 195, 723.5),
        word("92", 195, 883.5),
        ...leftLabels,
      ]
    );

    expect(result.charts).toHaveLength(0);
  });

  it("rejects insufficient axis labels", () => {
    const result = reconstructImageCharts(
      leftBars,
      [...leftTicks.slice(0, 2), ...leftLabels]
    );

    expect(result.charts).toHaveLength(0);
  });

  it("rejects baselines far from a calibrated tick", () => {
    const result = reconstructImageCharts(
      [
        bar(298, 700, 130, 140),
        bar(558, 566, 130, 274),
      ],
      [...leftTicks, ...leftLabels]
    );

    expect(result.charts).toHaveLength(0);
  });

  it("rejects missing category labels", () => {
    const result = reconstructImageCharts(
      leftBars,
      [...leftTicks, leftLabels[0]]
    );

    expect(result.charts).toHaveLength(0);
  });
});