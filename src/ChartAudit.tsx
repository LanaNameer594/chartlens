import type { ExtractedChart } from "./chartExtractor";

import {
    auditChart,
    type ChartComparison
} from "./chartAuditor";

import {
    createChartValueFormatter,
    formatExaggerationFactor
} from "./chartDisplay";

import BaselineComparison from "./BaselineComparison";

interface ChartAuditProps {
    chart: ExtractedChart;
}

interface RecoveredValuesProps extends ChartAuditProps {
    valueFormatter: Intl.NumberFormat;
}

function formatNumber(
    value: number,
    maximumFractionDigits = 2
): string {
    return new Intl.NumberFormat("en", {
        maximumFractionDigits
    }).format(value);
}

function formatPercent(
    value: number,
    showSign = false
): string {
    if (value > 0 && value < 0.1) {
        return "<0.1%";
    }

    const sign = showSign && value > 0 ? "+" : "";

    return `${sign}${formatNumber(value, 1)}%`;
}

function describeComparison(
    comparison: ChartComparison
): string {
    const { dataChange, visualChange } = comparison;

    const visualDescription =
        Math.abs(visualChange - 100) < 0.05
            ? "The bars double in height"
            : `The bars differ in height by ${formatPercent(
                visualChange
            )}`;

    const qualifier =
        dataChange <= 20 &&
        comparison.exaggerationFactor >= 2
            ? "only "
            : "";

    if (visualChange > dataChange) {
        return `${visualDescription} even though the recovered values differ by ${qualifier}${formatPercent(
            dataChange
        )}.`;
    }

    return `${visualDescription}, while the recovered values differ by ${formatPercent(
        dataChange
    )}.`;
}

function RecoveredValues({
    chart,
    valueFormatter
}: RecoveredValuesProps) {
    return (
        <table className="data-table">
            <caption>
                Recovered values (estimated)
            </caption>

            <thead>
                <tr>
                    <th scope="col">Category</th>
                    <th scope="col">Value</th>
                </tr>
            </thead>

            <tbody>
                {chart.data.map((point, index) => (
                    <tr key={index}>
                        <th scope="row">
                            {point.label}
                        </th>

                        <td>
                            {valueFormatter.format(point.value)}
                        </td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

export default function ChartAudit({
    chart
}: ChartAuditProps) {
    const { findings, comparison } = auditChart(chart);

    const hasFindings = findings.length > 0;

    const valueFormatter = createChartValueFormatter(
        chart.data.map((point) => point.value)
    );

    // Match the lowest and highest data points
    // used by the auditing engine.
    const sortedPoints = [...chart.data].sort(
        (a, b) => a.value - b.value
    );

    const lowest = sortedPoints[0];

    const highest =
        sortedPoints[sortedPoints.length - 1];

    const showEvidence =
        hasFindings &&
        comparison !== null &&
        lowest !== undefined &&
        highest !== undefined;

    return (
        <div className="audit-report">

            {!hasFindings && (
                <p className="audit-pass">
                    Baseline check passed.
                </p>
            )}

            {findings.map(finding => (
                <div
                    key={finding.id}
                    className="audit-finding"
                >
                    <p className="audit-finding-label">
                        {finding.id === "TRUNCATED_BASELINE"
                            ? "Nonzero baseline detected"
                            : finding.title}
                    </p>

                    {finding.id === "TRUNCATED_BASELINE" &&
                    comparison &&
                    comparison.exaggerationFactor > 1 ? (
                        <>
                            <div className="impact-statement">
                                <span className="impact-number">
                                    <span className="sr-only">
                                        Approximately{" "}
                                    </span>

                                    <span aria-hidden="true">
                                        ≈
                                    </span>

                                    {formatExaggerationFactor(
                                        comparison.exaggerationFactor
                                    )}×
                                </span>

                                <span className="impact-label">
                                    visual exaggeration
                                </span>
                            </div>

                            <p className="impact-description">
                                {describeComparison(comparison)}
                            </p>
                        </>
                    ) : (
                        <p className="impact-description">
                            {finding.description}
                        </p>
                    )}
                </div>
            ))}

            {showEvidence && comparison && (
                <div className="comparison-evidence">
                    <table className="evidence-table">
                        <caption>
                            Comparison evidence
                        </caption>

                        <colgroup>
                            <col className="evidence-measure" />
                            <col />
                            <col />
                            <col />
                        </colgroup>

                        <thead>
                            <tr>
                                <th scope="col">
                                    Measure
                                </th>

                                <th scope="col">
                                    {lowest.label}
                                </th>

                                <th scope="col">
                                    {highest.label}
                                </th>

                                <th scope="col">
                                    Change
                                </th>
                            </tr>
                        </thead>

                        <tbody>
                            <tr>
                                <th scope="row">
                                    Data value
                                </th>

                                <td>
                                    {valueFormatter.format(
                                        lowest.value
                                    )}
                                </td>

                                <td>
                                    {valueFormatter.format(
                                        highest.value
                                    )}
                                </td>

                                <td>
                                    {formatPercent(
                                        comparison.dataChange,
                                        true
                                    )}
                                </td>
                            </tr>

                            <tr>
                                <th scope="row">
                                    Bar height
                                </th>

                                <td>
                                    {formatNumber(
                                        lowest.pixelHeight
                                    )} px
                                </td>

                                <td>
                                    {formatNumber(
                                        highest.pixelHeight
                                    )} px
                                </td>

                                <td className="evidence-emphasis">
                                    {formatPercent(
                                        comparison.visualChange,
                                        true
                                    )}
                                </td>
                            </tr>
                        </tbody>
                    </table>

                    <p className="evidence-note">
                        Values estimated from chart geometry.
                    </p>
                </div>
            )}

            {hasFindings && !showEvidence && (
                <RecoveredValues
                    chart={chart}
                    valueFormatter={valueFormatter}
                />
            )}

            {(!hasFindings ||
                (showEvidence && chart.data.length > 2)) && (
                <details className="recovered-details">
                    <summary>
                        {hasFindings
                            ? "View all recovered values"
                            : "View recovered values"}
                    </summary>

                    <RecoveredValues
                        chart={chart}
                        valueFormatter={valueFormatter}
                    />
                </details>
            )}

            {hasFindings && chart.axisMin > 0 && (
                <BaselineComparison chart={chart} />
            )}

        </div>
    );
}