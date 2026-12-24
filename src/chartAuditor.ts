import type { ExtractedChart } from "./chartExtractor";

export type Severity = "review" | "moderate" | "high";

export interface Finding {
  id: string;
  title: string;
  severity: Severity;
  description: string;
  recommendation: string;
}

export interface ChartComparison {
  lowerLabel: string;
  higherLabel: string;
  dataChange: number;
  visualChange: number;
  exaggerationFactor: number;
}

export interface AuditResult {
  findings: Finding[];
  comparison: ChartComparison | null;
}

function calculateComparison(
  chart: ExtractedChart
): ChartComparison | null {
  if (chart.data.length < 2) {
    return null;
  }

  // Reject invalid or unsupported values.
  const validData = chart.data.every(
    point =>
      Number.isFinite(point.value) &&
      Number.isFinite(point.pixelHeight) &&
      point.value > 0 &&
      point.pixelHeight > 0
  );

  if (!validData) {
    return null;
  }

  // Sort a copy without modifying the original data.
  const sorted = [...chart.data].sort(
    (a, b) => a.value - b.value
  );

  const lowest = sorted[0];
  const highest = sorted[sorted.length - 1];

  // Relative change is undefined for this comparison
  // when the recovered values are identical.
  if (highest.value === lowest.value) {
    return null;
  }

  const dataChange =
    ((highest.value - lowest.value) /
      lowest.value) * 100;

  const visualChange =
    ((highest.pixelHeight - lowest.pixelHeight) /
      lowest.pixelHeight) * 100;

  const exaggerationFactor =
    visualChange / dataChange;

  if (
    !Number.isFinite(exaggerationFactor) ||
    exaggerationFactor < 0
  ) {
    return null;
  }

  return {
    lowerLabel: lowest.label,
    higherLabel: highest.label,
    dataChange,
    visualChange,
    exaggerationFactor
  };
}

export function auditChart(
  chart: ExtractedChart
): AuditResult {
  const findings: Finding[] = [];

  const comparison = calculateComparison(chart);

  // RULE 001: Nonzero bar chart baseline.
  if (chart.type === "bar" && chart.axisMin > 0) {
    const factor = comparison?.exaggerationFactor;

    let severity: Severity = "review";

    if (factor !== undefined) {
      if (factor >= 5) {
        severity = "high";
      } else if (factor >= 2) {
        severity = "moderate";
      }
    }

    const explanation =
      factor !== undefined
        ? `The vertical axis starts at ${chart.axisMin} instead of zero. The relative difference in bar heights is approximately ${factor.toFixed(2)} times the relative difference in recovered values.`
        : `The vertical axis starts at ${chart.axisMin} instead of zero. This may distort comparisons between bars.`;

    findings.push({
      id: "TRUNCATED_BASELINE",
      title: "Nonzero bar chart baseline",
      severity,
      description: explanation,
      recommendation:
        "Consider using a zero baseline to preserve proportional bar lengths, or clearly communicate why a different baseline is necessary."
    });
  }

  return {
    findings,
    comparison
  };
}