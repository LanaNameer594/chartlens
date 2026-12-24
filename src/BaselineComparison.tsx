import { useId, useState } from "react";
import { scaleBand, format } from "d3";

import type { ExtractedChart } from "./chartExtractor";

import {
    createBarChartModel,
    type BaselineMode,
    type ReconstructionModel
} from "./chartReconstruction";

import {
    createChartValueFormatter
} from "./chartDisplay";

interface ComparisonProps {
    chart: ExtractedChart;
}

interface PlotProps {
    model: ReconstructionModel;
    chartTitle: string;
    mode: BaselineMode;
    valueFormatter: Intl.NumberFormat;
}

const formatAxis = format(".6~g");

function shortenLabel(
    label: string,
    maximumLength: number
): string {
    const characters = Array.from(label);

    return characters.length > maximumLength
        ? characters.slice(
            0,
            maximumLength - 1
        ).join("") + "…"
        : label;
}

function BarChart({
    model,
    chartTitle,
    mode,
    valueFormatter
}: PlotProps) {
    const titleId = useId();
    const descriptionId = useId();

    const width = Math.max(
        340,
        model.bars.length * 52 + 60
    );

    const margin = {
        top: 26,
        right: 12,
        bottom: 32,
        left: 50
    };

    const height =
        model.plotHeight +
        margin.top +
        margin.bottom;

    const baselineY =
        margin.top + model.plotHeight;

    const requiresScroll = model.bars.length > 5;

    // Use distinct numerical indices rather than
    // category labels, which may be duplicated.
    const xScale = scaleBand<number>()
        .domain(model.bars.map(bar => bar.index))
        .range([
            margin.left,
            width - margin.right
        ])
        .padding(0.38);

    const labelLength = Math.max(
        4,
        Math.min(
            14,
            Math.floor((xScale.step() - 6) / 6.5)
        )
    );

    const accessibleDescription =
        `Axis starts at ${formatAxis(model.baseline)} ` +
        `and ends at ${formatAxis(model.upperBound)}. ` +
        `Recovered values: ` +
        model.bars.map(
            bar =>
                `${bar.label}: ${valueFormatter.format(
                    bar.value
                )}`
        ).join("; ");

    return (
        <div
            className="comparison-scroll"
            tabIndex={requiresScroll ? 0 : undefined}
            role={requiresScroll ? "region" : undefined}
            aria-label={
                requiresScroll
                    ? "Scrollable chart"
                    : undefined
            }
        >
            <svg
                className="comparison-plot"
                viewBox={`0 0 ${width} ${height}`}
                role="img"
                aria-labelledby={titleId}
                aria-describedby={descriptionId}
                style={{
                    minInlineSize: requiresScroll
                        ? `${width}px`
                        : undefined
                }}
            >
                <title id={titleId}>
                    {mode === "zero"
                        ? "Zero-baseline reconstruction"
                        : "Observed-baseline reconstruction"}{" "}
                    of {chartTitle}
                </title>

                <desc id={descriptionId}>
                    {accessibleDescription}
                </desc>

                {/* Axis labels and grid lines */}

                {model.ticks.map(tick => (
                    <g key={tick.value}>
                        <line
                            className="plot-grid"
                            x1={margin.left}
                            x2={width - margin.right}
                            y1={margin.top + tick.y}
                            y2={margin.top + tick.y}
                        />

                        <text
                            className="plot-axis-label"
                            x={margin.left - 8}
                            y={margin.top + tick.y + 4}
                            textAnchor="end"
                        >
                            {formatAxis(tick.value)}
                        </text>
                    </g>
                ))}

                {/* Reconstructed bars */}

                {model.bars.map(bar => {
                    const x =
                        xScale(bar.index) ?? margin.left;

                    const barWidth = xScale.bandwidth();

                    const center = x + barWidth / 2;

                    return (
                        <g key={bar.index}>
                            <title>
                                {bar.label}:{" "}
                                {valueFormatter.format(
                                    bar.value
                                )}
                            </title>

                            <rect
                                className="plot-bar"
                                x={x}
                                y={margin.top + bar.y}
                                width={barWidth}
                                height={bar.height}
                            />

                            {/* Recovered numerical value */}

                            <text
                                className="plot-value"
                                x={center}
                                y={margin.top + bar.y - 7}
                                textAnchor="middle"
                            >
                                {valueFormatter.format(
                                    bar.value
                                )}
                            </text>

                            {/* Category label */}

                            <text
                                className="plot-category"
                                x={center}
                                y={baselineY + 18}
                                textAnchor="middle"
                            >
                                {shortenLabel(
                                    bar.label,
                                    labelLength
                                )}
                            </text>
                        </g>
                    );
                })}

                {/* Explicit baseline */}

                <line
                    className={
                        mode === "observed"
                            ? "plot-baseline plot-baseline-warning"
                            : "plot-baseline"
                    }
                    x1={margin.left}
                    x2={width - margin.right}
                    y1={baselineY}
                    y2={baselineY}
                />
            </svg>
        </div>
    );
}

export default function BaselineComparison({
    chart
}: ComparisonProps) {
    const [expanded, setExpanded] = useState(false);

    const panelId = useId();

    const corrected = createBarChartModel(
        chart,
        "zero"
    );

    const valueFormatter = createChartValueFormatter(
        chart.data.map((point) => point.value)
    );

    if (!corrected || chart.axisMin <= 0) {
        return null;
    }

    return (
        <div className="baseline-comparison">

            <button
                type="button"
                className="comparison-toggle"
                aria-expanded={expanded}
                aria-controls={panelId}
                onClick={() =>
                    setExpanded(previous => !previous)
                }
            >
                <span>
                    {expanded
                        ? "Hide zero-baseline chart"
                        : "View zero-baseline chart"}
                </span>

                <span aria-hidden="true">
                    {expanded ? "↑" : "↓"}
                </span>
            </button>

            <div
                id={panelId}
                className="comparison-panel"
                hidden={!expanded}
            >
                {expanded && (
                    <>
                        <p className="comparison-axis">
                            Vertical axis:{" "}
                            {formatAxis(corrected.baseline)}
                            –
                            {formatAxis(corrected.upperBound)}
                        </p>

                        <figure className="comparison-figure">
                            <BarChart
                                model={corrected}
                                chartTitle={chart.title}
                                mode="zero"
                                valueFormatter={valueFormatter}
                            />

                            <figcaption className="comparison-caption">
                                Reconstructed from estimated values.
                                The original chart is unchanged.
                            </figcaption>
                        </figure>
                    </>
                )}
            </div>
        </div>
    );
}