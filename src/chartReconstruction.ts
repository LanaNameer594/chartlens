import { scaleLinear } from "d3";
import type { ExtractedChart } from "./chartExtractor";

export type BaselineMode = "observed" | "zero";

export interface ReconstructedBar {
  index: number;
  label: string;
  value: number;
  y: number;
  height: number;
}

export interface ReconstructedTick {
  value: number;
  y: number;
}

export interface ReconstructionModel {
  baseline: number;
  upperBound: number;
  plotHeight: number;
  bars: ReconstructedBar[];
  ticks: ReconstructedTick[];
}

export function createBarChartModel(
  chart: ExtractedChart,
  mode: BaselineMode,
  plotHeight = 160
): ReconstructionModel | null {

  // Validate the supported chart geometry.
  if (
    chart.type !== "bar" ||
    chart.data.length === 0 ||
    !Number.isFinite(chart.axisMin) ||
    !Number.isFinite(chart.axisMax) ||
    chart.axisMin < 0 ||
    chart.axisMax <= chart.axisMin ||
    !Number.isFinite(plotHeight) ||
    plotHeight <= 0
  ) {
    return null;
  }

  const validData = chart.data.every(
    point =>
      Number.isFinite(point.value) &&
      point.value >= chart.axisMin
  );

  if (!validData) {
    return null;
  }

  // Preserve the upper bound in both views.
  // Extend it if a recovered value exceeds the
  // highest detected axis label.
  const upperBound = chart.data.reduce(
    (maximum, point) =>
      Math.max(maximum, point.value),

    chart.axisMax
  );

  const baseline =
    mode === "zero" ? 0 : chart.axisMin;

  // Map numerical values to SVG coordinates.
  const yScale = scaleLinear()
    .domain([baseline, upperBound])
    .range([plotHeight, 0]);

  const bars: ReconstructedBar[] =
    chart.data.map((point, index) => {
      const y = yScale(point.value);

      return {
        index,
        label: point.label,
        value: point.value,
        y,
        height: Math.max(0, plotHeight - y)
      };
    });

  // Preserve both axis endpoints.
  // Filter intermediate ticks to reduce crowding.
  const intermediateTicks = yScale
    .ticks(4)
    .filter(value => {
      const y = yScale(value);

      return (
        value > baseline &&
        value < upperBound &&
        y >= 20 &&
        plotHeight - y >= 20
      );
    });

  const tickValues = [
    baseline,
    ...intermediateTicks,
    upperBound
  ];

  const ticks: ReconstructedTick[] =
    tickValues.map(value => ({
      value,
      y: yScale(value)
    }));

  return {
    baseline,
    upperBound,
    plotHeight,
    bars,
    ticks
  };
}