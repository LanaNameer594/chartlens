import { describe, it, expect } from "vitest";
import { auditChart } from "./chartAuditor";
import type { ExtractedChart } from "./chartExtractor";

function createTestChart(
  axisMin: number,
  values = [100, 105],
  pixelsPerUnit = 1
): ExtractedChart {
  return {
    title: "Test Chart",
    type: "bar",
    axisMin,
    axisMax: 150,
    scale: 1 / pixelsPerUnit,
    data: values.map((value, index) => ({
      label: String(2025 + index),
      value,
      pixelHeight:
        (value - axisMin) * pixelsPerUnit
    }))
  };
}

describe("Chart auditing engine", () => {

  it("passes the zero baseline check", () => {
    const chart = createTestChart(0);

    const result = auditChart(chart);

    expect(result.findings).toHaveLength(0);

    expect(
      result.comparison?.exaggerationFactor
    ).toBeCloseTo(1);
  });

  it("detects 20x exaggeration from a baseline of 95", () => {
    const chart = createTestChart(
      95,
      [100, 105],
      16
    );

    const result = auditChart(chart);

    expect(result.findings).toHaveLength(1);

    expect(result.findings[0].severity)
      .toBe("high");

    expect(result.comparison?.dataChange)
      .toBeCloseTo(5);

    expect(result.comparison?.visualChange)
      .toBeCloseTo(100);

    expect(result.comparison?.exaggerationFactor)
      .toBeCloseTo(20);
  });

  it("classifies 2x exaggeration as moderate", () => {
    const chart = createTestChart(50);

    const result = auditChart(chart);

    expect(result.findings[0].severity)
      .toBe("moderate");

    expect(result.comparison?.exaggerationFactor)
      .toBeCloseTo(2);
  });

  it("handles identical values without division by zero", () => {
    const chart = createTestChart(
      95,
      [100, 100]
    );

    const result = auditChart(chart);

    expect(result.comparison).toBeNull();

    expect(result.findings[0].severity)
      .toBe("review");
  });

  it("does not modify the original chart data", () => {
    const chart = createTestChart(
      95,
      [105, 100]
    );

    auditChart(chart);

    expect(chart.data[0].value).toBe(105);
    expect(chart.data[1].value).toBe(100);
  });

});