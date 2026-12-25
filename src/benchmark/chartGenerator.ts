import type {
    BenchmarkCase,
    BenchmarkStyle,
    BarBenchmarkCase
} from "./dataset";

export interface BenchmarkBarGeometry {
    label: string;
    value: number;

    x: number;
    y: number;
    width: number;
    height: number;

    centerX: number;
    bottomY: number;
}

export interface GeneratedBenchmarkChart {
    svg: string;
    width: number;
    height: number;
    bars: BenchmarkBarGeometry[];
}

export interface GeneratedBenchmarkImage
    extends GeneratedBenchmarkChart {
    dataUrl: string;
}

interface PlotArea {
    left: number;
    right: number;
    top: number;
    bottom: number;
    width: number;
    height: number;
}

const palettes = {
    single: [
        "#237F79"
    ],

    multicolor: [
        "#237F79",
        "#547DB9",
        "#D69B49",
        "#A76392",
        "#B75B52"
    ],

    muted: [
        "#9FAAB8",
        "#A8BEA1",
        "#D1B69F",
        "#AFA5C1"
    ]
};

const tickFormatter = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 8
});

// Safely insert text into SVG markup.
function escapeXml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}

function getColor(
    style: BenchmarkStyle,
    index: number
): string {
    const colors = palettes[style.palette];

    return colors[index % colors.length];
}

function createLine(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    stroke = "#59616A"
): string {
    return `
        <line
            x1="${x1}"
            y1="${y1}"
            x2="${x2}"
            y2="${y2}"
            stroke="${stroke}"
            stroke-width="1"
        />
    `;
}

function createText(
    x: number,
    y: number,
    text: string,
    fontSize: number,
    anchor: "start" | "middle" | "end" = "middle",
    weight = 400
): string {
    return `
        <text
            x="${x}"
            y="${y}"
            text-anchor="${anchor}"
            font-family="Arial, sans-serif"
            font-size="${fontSize}"
            font-weight="${weight}"
            fill="#232C33"
        >${escapeXml(text)}</text>
    `;
}

function createRectangle(
    x: number,
    y: number,
    width: number,
    height: number,
    fill: string
): string {
    return `
        <rect
            x="${x}"
            y="${y}"
            width="${width}"
            height="${height}"
            fill="${fill}"
        />
    `;
}

function getFontSizes(style: BenchmarkStyle) {
    const resolutionScale = Math.max(
        0.8,
        Math.min(1.5, style.width / 800)
    );

    const scale =
        resolutionScale * style.textScale;

    return {
        title: 24 * scale,
        tick: 14 * scale,
        category: 14 * scale
    };
}

function getPlotArea(
    style: BenchmarkStyle,
    tickValues: number[]
): PlotArea {
    const fonts = getFontSizes(style);

    const longestTick = Math.max(
        ...tickValues.map((value) =>
            tickFormatter.format(value).length
        )
    );

    const left = Math.max(
        55,
        longestTick * fonts.tick * 0.65 + 22
    );

    const right = style.width - 24;

    const top = Math.max(
        60,
        fonts.title * 2.3
    );

    const bottom =
        style.height -
        Math.max(50, fonts.category * 3.6);

    return {
        left,
        right,
        top,
        bottom,

        width: right - left,
        height: bottom - top
    };
}

function createTickValues(
    axisMin: number,
    axisMax: number,
    intervals: number
): number[] {
    const step =
        (axisMax - axisMin) / intervals;

    return Array.from(
        { length: intervals + 1 },
        (_, index) =>
            Number(
                (axisMin + index * step).toFixed(8)
            )
    );
}

function valueToY(
    value: number,
    axisMin: number,
    axisMax: number,
    plot: PlotArea
): number {
    return plot.bottom -
        (
            (value - axisMin) /
            (axisMax - axisMin)
        ) * plot.height;
}

function renderAxes(
    style: BenchmarkStyle,
    plot: PlotArea,
    ticks: number[],
    axisMin: number,
    axisMax: number
): string {
    const fonts = getFontSizes(style);

    const elements: string[] = [];

    for (const value of ticks) {
        const y = valueToY(
            value,
            axisMin,
            axisMax,
            plot
        );

        if (
            style.gridlines !== "none" &&
            value !== axisMin
        ) {
            elements.push(
                createLine(
                    plot.left,
                    y,
                    plot.right,
                    y,
                    style.gridlines === "strong"
                        ? "#8D969F"
                        : "#D5D9DD"
                )
            );
        }

        elements.push(
            createLine(
                plot.left - 5,
                y,
                plot.left,
                y
            )
        );

        elements.push(
            createText(
                plot.left - 10,
                y + fonts.tick * 0.35,
                tickFormatter.format(value),
                fonts.tick,
                "end"
            )
        );
    }

    elements.push(
        createLine(
            plot.left,
            plot.top,
            plot.left,
            plot.bottom
        )
    );

    elements.push(
        createLine(
            plot.left,
            plot.bottom,
            plot.right,
            plot.bottom
        )
    );

    return elements.join("");
}

// Render the same bar geometry using different
// valid SVG representations.
function renderBar(
    bar: BenchmarkBarGeometry,
    color: string,
    style: BenchmarkStyle
): string {
    const { x, y, width, height } = bar;

    if (style.svgGeometry === "translated-rect") {
        return `
            <g transform="translate(${x} ${y})">
                ${createRectangle(
                    0,
                    0,
                    width,
                    height,
                    color
                )}
            </g>
        `;
    }

    if (style.svgGeometry === "path") {
        return `
            <path
                d="
                    M ${x} ${y}
                    H ${x + width}
                    V ${y + height}
                    H ${x}
                    Z
                "
                fill="${color}"
            />
        `;
    }

    return createRectangle(
        x,
        y,
        width,
        height,
        color
    );
}

function renderVerticalBarChart(
    testCase: BarBenchmarkCase
): {
    markup: string;
    bars: BenchmarkBarGeometry[];
} {
    const { style, groundTruth } = testCase;

    const {
        axisMin,
        axisMax,
        tickIntervals,
        data
    } = groundTruth;

    const fonts = getFontSizes(style);

    const ticks = createTickValues(
        axisMin,
        axisMax,
        tickIntervals
    );

    const plot = getPlotArea(
        style,
        ticks
    );

    const slotWidth =
        plot.width / data.length;

    const barWidth = slotWidth * 0.54;

    const bars: BenchmarkBarGeometry[] =
        data.map((point, index) => {
            const centerX =
                plot.left +
                slotWidth * (index + 0.5);

            const y = valueToY(
                point.value,
                axisMin,
                axisMax,
                plot
            );

            return {
                label: point.label,
                value: point.value,

                x: centerX - barWidth / 2,
                y,

                width: barWidth,
                height: plot.bottom - y,

                centerX,
                bottomY: plot.bottom
            };
        });

    const elements: string[] = [
        renderAxes(
            style,
            plot,
            ticks,
            axisMin,
            axisMax
        )
    ];

    for (const [index, bar] of bars.entries()) {
        elements.push(
            renderBar(
                bar,
                getColor(style, index),
                style
            )
        );

        const categoryFontSize = Math.max(
            8,
            Math.min(
                fonts.category,
                slotWidth /
                    Math.max(1, bar.label.length * 0.65)
            )
        );

        elements.push(
            createText(
                bar.centerX,
                plot.bottom + fonts.category * 1.8,
                bar.label,
                categoryFontSize
            )
        );
    }

    return {
        markup: elements.join(""),
        bars
    };
}

// Render unsupported chart types independently.
// These should not produce a supported vertical-bar audit.
function renderUnsupportedGraphic(
    testCase: BenchmarkCase
): string {
    const { style, kind } = testCase;

    const fonts = getFontSizes(style);

    const ticks = [0, 25, 50, 75, 100];

    const plot = getPlotArea(style, ticks);

    if (kind === "line") {
        const values = [22, 61, 43, 86];

        const points = values.map((value, index) => ({
            x: plot.left +
                index * plot.width / (values.length - 1),

            y: valueToY(value, 0, 100, plot)
        }));

        const path = points.map(
            (point, index) =>
                `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`
        ).join(" ");

        return `
            ${renderAxes(style, plot, ticks, 0, 100)}

            <path
                d="${path}"
                fill="none"
                stroke="#237F79"
                stroke-width="3"
            />

            ${points.map((point, index) => `
                <circle
                    cx="${point.x}"
                    cy="${point.y}"
                    r="5"
                    fill="#237F79"
                />

                ${createText(
                    point.x,
                    plot.bottom + fonts.category * 1.8,
                    `Q${index + 1}`,
                    fonts.category
                )}
            `).join("")}
        `;
    }

    if (kind === "pie") {
        const proportions = [0.4, 0.35, 0.25];

        const centerX = style.width / 2;

        const centerY =
            plot.top + plot.height / 2;

        const radius = Math.min(
            plot.height * 0.4,
            plot.width * 0.35
        );

        let angle = -Math.PI / 2;

        return proportions.map(
            (proportion, index) => {
                const start = angle;

                angle += proportion * Math.PI * 2;

                const x1 =
                    centerX + radius * Math.cos(start);

                const y1 =
                    centerY + radius * Math.sin(start);

                const x2 =
                    centerX + radius * Math.cos(angle);

                const y2 =
                    centerY + radius * Math.sin(angle);

                return `
                    <path
                        d="
                            M ${centerX} ${centerY}
                            L ${x1} ${y1}
                            A ${radius} ${radius}
                            0 ${proportion > 0.5 ? 1 : 0}
                            1 ${x2} ${y2}
                            Z
                        "
                        fill="${palettes.multicolor[index]}"
                    />
                `;
            }
        ).join("");
    }

    if (kind === "stacked-bar") {
        const segments = [
            [25, 40],
            [38, 21],
            [31, 48]
        ];

        const slotWidth =
            plot.width / segments.length;

        const barWidth = slotWidth * 0.54;

        const elements = [
            renderAxes(style, plot, ticks, 0, 100)
        ];

        segments.forEach((values, index) => {
            const centerX =
                plot.left +
                slotWidth * (index + 0.5);

            let accumulated = 0;

            values.forEach((value, segmentIndex) => {
                const bottom = valueToY(
                    accumulated,
                    0,
                    100,
                    plot
                );

                accumulated += value;

                const top = valueToY(
                    accumulated,
                    0,
                    100,
                    plot
                );

                elements.push(
                    createRectangle(
                        centerX - barWidth / 2,
                        top,
                        barWidth,
                        bottom - top,
                        palettes.multicolor[segmentIndex]
                    )
                );
            });

            elements.push(
                createText(
                    centerX,
                    plot.bottom + fonts.category * 1.8,
                    `Group ${index + 1}`,
                    fonts.category
                )
            );
        });

        return elements.join("");
    }

    if (kind === "horizontal-bar") {
        const values = [35, 62, 84];

        const slotHeight =
            plot.height / values.length;

        const barHeight = slotHeight * 0.45;

        const left = plot.left + 55;

        const availableWidth =
            plot.right - left;

        const elements = [
            createLine(
                left,
                plot.top,
                left,
                plot.bottom
            ),

            createLine(
                left,
                plot.bottom,
                plot.right,
                plot.bottom
            )
        ];

        values.forEach((value, index) => {
            const centerY =
                plot.top +
                slotHeight * (index + 0.5);

            elements.push(
                createRectangle(
                    left,
                    centerY - barHeight / 2,
                    availableWidth * value / 100,
                    barHeight,
                    "#237F79"
                )
            );

            elements.push(
                createText(
                    left - 12,
                    centerY + fonts.category * 0.35,
                    `Group ${index + 1}`,
                    fonts.category,
                    "end"
                )
            );
        });

        ticks.forEach((value) => {
            elements.push(
                createText(
                    left + availableWidth * value / 100,
                    plot.bottom + 22,
                    String(value),
                    fonts.tick
                )
            );
        });

        return elements.join("");
    }

    // Non-chart graphic: rectangular shapes
    // and text without a numerical chart axis.
    return `
        ${createRectangle(
            style.width * 0.12,
            style.height * 0.2,
            style.width * 0.76,
            style.height * 0.16,
            "#DADFF7"
        )}

        ${createText(
            style.width * 0.18,
            style.height * 0.3,
            "Overview",
            fonts.title,
            "start",
            600
        )}

        ${createRectangle(
            style.width * 0.12,
            style.height * 0.44,
            style.width * 0.34,
            style.height * 0.32,
            "#AEBBC5"
        )}

        ${createRectangle(
            style.width * 0.54,
            style.height * 0.44,
            style.width * 0.34,
            style.height * 0.32,
            "#9ABEB2"
        )}

        ${createText(
            style.width * 0.29,
            style.height * 0.62,
            "Summary",
            fonts.category
        )}

        ${createText(
            style.width * 0.71,
            style.height * 0.62,
            "Details",
            fonts.category
        )}
    `;
}

export function generateBenchmarkSvg(
    testCase: BenchmarkCase
): GeneratedBenchmarkChart {
    const { style, title } = testCase;

    const fonts = getFontSizes(style);

    const rendered =
        testCase.kind === "bar"
            ? renderVerticalBarChart(testCase)
            : {
                markup: renderUnsupportedGraphic(testCase),
                bars: []
            };

    const svg = `<svg
        xmlns="http://www.w3.org/2000/svg"
        width="${style.width}"
        height="${style.height}"
        viewBox="0 0 ${style.width} ${style.height}"
        style="background-color: #ffffff;"
        role="img"
        aria-label="${escapeXml(title)}"
    >
        <title>${escapeXml(title)}</title>

        ${createText(
            style.width / 2,
            fonts.title + 12,
            title,
            fonts.title,
            "middle",
            600
        )}

        ${rendered.markup}
    </svg>`;

    return {
        svg,
        width: style.width,
        height: style.height,
        bars: rendered.bars
    };
}

// Convert generated vector graphics into actual
// raster images without fetching external assets.
export async function generateBenchmarkRaster(
    testCase: BenchmarkCase
): Promise<GeneratedBenchmarkImage> {
    const generated =
        generateBenchmarkSvg(testCase);

    const blob = new Blob(
        [generated.svg],
        { type: "image/svg+xml;charset=utf-8" }
    );

    const url = URL.createObjectURL(blob);

    try {
        const image = new Image();

        image.src = url;

        await image.decode();

        const canvas =
            document.createElement("canvas");

        canvas.width = generated.width;
        canvas.height = generated.height;

        const context = canvas.getContext("2d");

        if (!context) {
            throw new Error(
                "Unable to create benchmark canvas."
            );
        }

        context.fillStyle = "#ffffff";

        context.fillRect(
            0,
            0,
            canvas.width,
            canvas.height
        );

        if (testCase.style.blurPx > 0) {
            context.filter =
                `blur(${testCase.style.blurPx}px)`;
        }

        context.drawImage(
            image,
            0,
            0,
            canvas.width,
            canvas.height
        );

        context.filter = "none";

        const mimeType =
            testCase.style.imageFormat === "jpeg"
                ? "image/jpeg"
                : "image/png";

        const dataUrl = canvas.toDataURL(
            mimeType,
            testCase.style.jpegQuality
        );

        if (dataUrl === "data:,") {
            throw new Error(
                "Benchmark image could not be encoded."
            );
        }

        return {
            ...generated,
            dataUrl
        };
    } finally {
        URL.revokeObjectURL(url);
    }
}