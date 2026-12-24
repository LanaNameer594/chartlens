import {
  describe,
  it,
  expect
} from "vitest";

import {
  createBarChartModel
} from "./chartReconstruction";

import type {
  ExtractedChart
} from "./chartExtractor";

const chart: ExtractedChart = {
  title: "Annual Revenue",
  type: "bar",
  axisMin: 95,
  axisMax: 105,
  scale: 0.0625,

  data: [
    {
      label: "2025",
      value: 100,
      pixelHeight: 80
    },
    {
      label: "2026",
      value: 105,
      pixelHeight: 160
    }
  ]
};

describe("Chart reconstruction engine", () => {

  it("reconstructs the observed baseline", () => {
    const result = createBarChartModel(
      chart,
      "observed",
      160
    );

    expect(result?.baseline).toBe(95);

    expect(result?.bars[0].height)
      .toBeCloseTo(80);

    expect(result?.bars[1].height)
      .toBeCloseTo(160);
  });

  it("preserves proportional heights at zero", () => {
    const result = createBarChartModel(
      chart,
      "zero",
      160
    );

    expect(result?.baseline).toBe(0);

    expect(
      result!.bars[1].height /
      result!.bars[0].height
    ).toBeCloseTo(1.05);
  });

  it("preserves data and the upper bound", () => {
    const original = createBarChartModel(
      chart,
      "observed"
    );

    const corrected = createBarChartModel(
      chart,
      "zero"
    );

    expect(original?.upperBound)
      .toBe(corrected?.upperBound);

    expect(
      corrected?.bars.map(bar => bar.value)
    ).toEqual([100, 105]);

    expect(chart.data[0].pixelHeight)
      .toBe(80);
  });

  it("extends the upper bound when necessary", () => {
    const extendedChart: ExtractedChart = {
      ...chart,

      data: [
        chart.data[0],
        {
          label: "2026",
          value: 110,
          pixelHeight: 240
        }
      ]
    };

    const result = createBarChartModel(
      extendedChart,
      "zero"
    );

    expect(result?.upperBound).toBe(110);
  });

  it("rejects unsupported data", () => {
    const invalidChart: ExtractedChart = {
      ...chart,

      data: [
        {
          label: "2025",
          value: 90,
          pixelHeight: 80
        }
      ]
    };

    expect(
      createBarChartModel(
        invalidChart,
        "observed"
      )
    ).toBeNull();
  });

});