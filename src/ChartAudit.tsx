import type { ExtractedChart } from "./chartExtractor";
import { auditChart } from "./chartAuditor";

interface ChartAuditProps {
  chart: ExtractedChart;
}

export default function ChartAudit({
  chart
}: ChartAuditProps) {
  const { findings, comparison } = auditChart(chart);

  return (
    <div className="audit-panel">
      <h4>Visualization audit</h4>

      {findings.length === 0 && (
        <div className="audit-clear">
          No nonzero baseline detected.
        </div>
      )}

      {findings.map(finding => (
        <div
          key={finding.id}
          className={`finding finding-${finding.severity}`}
        >
          <span className="severity-badge">
            {finding.severity.toUpperCase()}
          </span>

          <h4>{finding.title}</h4>

          <p>{finding.description}</p>

          <p>
            <strong>Recommendation:</strong>{" "}
            {finding.recommendation}
          </p>
        </div>
      ))}

      {comparison && (
        <div className="comparison">
          <p className="comparison-label">
            {comparison.lowerLabel} vs{" "}
            {comparison.higherLabel}
          </p>

          <dl className="audit-metrics">
            <div className="metric">
              <dt>Data change</dt>
              <dd>
                {comparison.dataChange.toFixed(1)}%
              </dd>
            </div>

            <div className="metric">
              <dt>Bar height change</dt>
              <dd>
                {comparison.visualChange.toFixed(1)}%
              </dd>
            </div>

            <div className="metric">
              <dt>Exaggeration</dt>
              <dd>
                {comparison.exaggerationFactor.toFixed(2)}×
              </dd>
            </div>
          </dl>
        </div>
      )}

      <p className="audit-disclaimer">
        Findings are based on estimated values
        and visualization design, not independent
        verification of the underlying data.
      </p>
    </div>
  );
}