export type BenchmarkMode =
    | "image"
    | "svg";

export type BenchmarkSplit =
    | "development"
    | "holdout";

export type ExpectedAudit =
    | "pass"
    | "flag"
    | "unsupported";

export type UnsupportedKind =
    | "line"
    | "pie"
    | "stacked-bar"
    | "horizontal-bar"
    | "non-chart";

export interface BenchmarkDataPoint {
    label: string;
    value: number;
}

export interface BenchmarkStyle {
    width: number;
    height: number;

    palette:
        | "single"
        | "multicolor"
        | "muted";

    gridlines:
        | "none"
        | "light"
        | "strong";

    textScale: number;

    imageFormat:
        | "png"
        | "jpeg";

    jpegQuality: number;
    blurPx: number;

    svgGeometry:
        | "rect"
        | "translated-rect"
        | "path";
}

interface BaseBenchmarkCase {
    id: string;
    title: string;
    mode: BenchmarkMode;
    split: BenchmarkSplit;
    style: BenchmarkStyle;
}

export interface BarBenchmarkCase
    extends BaseBenchmarkCase {
    kind: "bar";

    expectedAudit:
        | "pass"
        | "flag";

    groundTruth: {
        axisMin: number;
        axisMax: number;
        tickIntervals: number;
        data: BenchmarkDataPoint[];
    };
}

export interface UnsupportedBenchmarkCase
    extends BaseBenchmarkCase {
    kind: UnsupportedKind;
    expectedAudit: "unsupported";
    groundTruth: null;
}

export type BenchmarkCase =
    | BarBenchmarkCase
    | UnsupportedBenchmarkCase;

type DataPair = [string, number];

type AxisSpecification = [
    minimum: number,
    maximum: number,
    tickIntervals: number
];

const DEFAULT_STYLE: BenchmarkStyle = {
    width: 800,
    height: 500,

    palette: "single",
    gridlines: "light",

    textScale: 1,

    imageFormat: "png",
    jpegQuality: 0.9,
    blurPx: 0,

    svgGeometry: "rect"
};

function bar(
    id: string,
    title: string,
    mode: BenchmarkMode,
    split: BenchmarkSplit,
    axis: AxisSpecification,
    data: DataPair[],
    style: Partial<BenchmarkStyle> = {}
): BarBenchmarkCase {
    const [axisMin, axisMax, tickIntervals] = axis;

    return {
        id,
        title,
        mode,
        split,

        kind: "bar",

        expectedAudit:
            axisMin === 0 ? "pass" : "flag",

        groundTruth: {
            axisMin,
            axisMax,
            tickIntervals,

            data: data.map(([label, value]) => ({
                label,
                value
            }))
        },

        style: {
            ...DEFAULT_STYLE,
            ...style
        }
    };
}

function unsupported(
    id: string,
    title: string,
    mode: BenchmarkMode,
    split: BenchmarkSplit,
    kind: UnsupportedKind,
    style: Partial<BenchmarkStyle> = {}
): UnsupportedBenchmarkCase {
    return {
        id,
        title,
        mode,
        split,
        kind,

        expectedAudit: "unsupported",
        groundTruth: null,

        style: {
            ...DEFAULT_STYLE,
            ...style
        }
    };
}

export const benchmarkDataset: BenchmarkCase[] = [

    // =========================================
    // IMAGE: DEVELOPMENT — ZERO BASELINE
    // =========================================

    bar(
        "img-dev-01",
        "Retail Sales",
        "image", "development",
        [0, 100, 5],
        [["North", 60], ["South", 80]]
    ),

    bar(
        "img-dev-02",
        "Customer Visits",
        "image", "development",
        [0, 100, 5],
        [["Monday", 30], ["Tuesday", 65], ["Friday", 92]],
        { palette: "multicolor" }
    ),

    bar(
        "img-dev-03",
        "Product Ratings",
        "image", "development",
        [0, 100, 5],
        [["A", 14], ["B", 41], ["C", 55], ["D", 72], ["E", 90]],
        { width: 420, height: 300 }
    ),

    bar(
        "img-dev-04",
        "Conversion Rates",
        "image", "development",
        [0, 1, 5],
        [["Alpha", 0.24], ["Beta", 0.58], ["Gamma", 0.86]]
    ),

    bar(
        "img-dev-05",
        "Annual Revenue",
        "image", "development",
        [0, 250000, 5],
        [["East", 120000], ["West", 190000], ["Central", 225000]]
    ),

    bar(
        "img-dev-06",
        "Annual Production",
        "image", "development",
        [0, 150, 3],
        [["2023", 95], ["2024", 110], ["2025", 130]]
    ),

    bar(
        "img-dev-07",
        "Quarterly Demand",
        "image", "development",
        [0, 80, 4],
        [["Q1", 24], ["Q2", 46], ["Q3", 53], ["Q4", 68]],
        { gridlines: "none" }
    ),

    bar(
        "img-dev-08",
        "Survey Responses",
        "image", "development",
        [0, 200, 4],
        [["Yes", 163], ["No", 37]],
        {
            imageFormat: "jpeg",
            jpegQuality: 0.55
        }
    ),

    // =========================================
    // IMAGE: DEVELOPMENT — TRUNCATED BASELINE
    // =========================================

    bar(
        "img-dev-09",
        "Revenue Growth",
        "image", "development",
        [95, 105, 5],
        [["2025", 100], ["2026", 104]]
    ),

    bar(
        "img-dev-10",
        "Customer Satisfaction",
        "image", "development",
        [30.2, 30.7, 5],
        [["Company A", 30.31], ["Company B", 30.58]]
    ),

    bar(
        "img-dev-11",
        "Monthly Earnings",
        "image", "development",
        [500, 1000, 5],
        [["January", 620], ["February", 790], ["March", 880]],
        { palette: "multicolor" }
    ),

    bar(
        "img-dev-12",
        "Test Performance",
        "image", "development",
        [200, 210, 5],
        [["Group A", 204], ["Group B", 207]]
    ),

    bar(
        "img-dev-13",
        "Regional Output",
        "image", "development",
        [40, 80, 4],
        [["North", 49], ["South", 58], ["East", 64], ["West", 73]],
        {
            width: 440,
            height: 320,
            textScale: 0.85
        }
    ),

    bar(
        "img-dev-14",
        "Market Demand",
        "image", "development",
        [900, 1100, 4],
        [["Product A", 975], ["Product B", 1035]],
        {
            imageFormat: "jpeg",
            jpegQuality: 0.5
        }
    ),

    bar(
        "img-dev-15",
        "Average Scores",
        "image", "development",
        [60, 100, 4],
        [["Class A", 72], ["Class B", 79], ["Class C", 91]],
        {
            gridlines: "strong",
            palette: "muted"
        }
    ),

    bar(
        "img-dev-16",
        "Energy Consumption",
        "image", "development",
        [10, 20, 5],
        [["Winter", 13], ["Spring", 17], ["Summer", 18]],
        { gridlines: "none" }
    ),

    // =========================================
    // IMAGE: DEVELOPMENT — UNSUPPORTED
    // =========================================

    unsupported(
        "img-dev-17",
        "Temperature Trend",
        "image", "development",
        "line"
    ),

    unsupported(
        "img-dev-18",
        "Market Composition",
        "image", "development",
        "pie"
    ),

    unsupported(
        "img-dev-19",
        "Sales Breakdown",
        "image", "development",
        "stacked-bar"
    ),

    unsupported(
        "img-dev-20",
        "Information Graphic",
        "image", "development",
        "non-chart"
    ),

    // =========================================
    // IMAGE: HOLDOUT — ZERO BASELINE
    // =========================================

    bar(
        "img-hold-01",
        "Warehouse Inventory",
        "image", "holdout",
        [0, 1200, 6],
        [["Warehouse A", 730], ["Warehouse B", 1080]],
        {
            width: 1280,
            height: 760
        }
    ),

    bar(
        "img-hold-02",
        "Response Proportions",
        "image", "holdout",
        [0, 0.1, 5],
        [["Group P", 0.026], ["Group Q", 0.073]]
    ),

    bar(
        "img-hold-03",
        "Weekly Attendance",
        "image", "holdout",
        [0, 60, 3],
        [
            ["Mon", 32],
            ["Tue", 45],
            ["Wed", 28],
            ["Thu", 51],
            ["Fri", 37]
        ],
        {
            imageFormat: "jpeg",
            jpegQuality: 0.4,
            blurPx: 0.5,
            palette: "multicolor"
        }
    ),

    bar(
        "img-hold-04",
        "Monthly Orders",
        "image", "holdout",
        [0, 100, 5],
        [
            ["Jan", 21],
            ["Feb", 34],
            ["Mar", 42],
            ["Apr", 38],
            ["May", 52],
            ["Jun", 64],
            ["Jul", 57],
            ["Aug", 72],
            ["Sep", 69],
            ["Oct", 83]
        ],
        { width: 1000, height: 520 }
    ),

    // =========================================
    // IMAGE: HOLDOUT — TRUNCATED BASELINE
    // =========================================

    bar(
        "img-hold-05",
        "Completion Rates",
        "image", "holdout",
        [80, 100, 4],
        [["Program A", 83], ["Program B", 91]]
    ),

    bar(
        "img-hold-06",
        "Average Temperatures",
        "image", "holdout",
        [21, 25, 4],
        [["Monday", 22.3], ["Friday", 24.1]],
        {
            width: 380,
            height: 280,
            textScale: 0.8
        }
    ),

    bar(
        "img-hold-07",
        "Department Expenses",
        "image", "holdout",
        [100000, 150000, 5],
        [
            ["Operations", 114200],
            ["Marketing", 136800],
            ["Research", 143600]
        ],
        {
            palette: "muted",
            gridlines: "strong"
        }
    ),

    bar(
        "img-hold-08",
        "Service Quality",
        "image", "holdout",
        [4.5, 5, 5],
        [["Provider A", 4.68], ["Provider B", 4.92]],
        {
            imageFormat: "jpeg",
            jpegQuality: 0.45,
            blurPx: 0.6
        }
    ),

    // =========================================
    // IMAGE: HOLDOUT — UNSUPPORTED
    // =========================================

    unsupported(
        "img-hold-09",
        "Horizontal Sales Comparison",
        "image", "holdout",
        "horizontal-bar"
    ),

    unsupported(
        "img-hold-10",
        "Dashboard Graphic",
        "image", "holdout",
        "non-chart"
    ),

    // =========================================
    // SVG: DEVELOPMENT — ZERO BASELINE
    // =========================================

    bar(
        "svg-dev-01",
        "Regional Sales",
        "svg", "development",
        [0, 100, 5],
        [["Region A", 45], ["Region B", 75]]
    ),

    bar(
        "svg-dev-02",
        "Annual Visitors",
        "svg", "development",
        [0, 500, 5],
        [["2023", 250], ["2024", 340], ["2025", 430]],
        { svgGeometry: "translated-rect" }
    ),

    bar(
        "svg-dev-03",
        "Product Demand",
        "svg", "development",
        [0, 60, 3],
        [["Product A", 18], ["Product B", 37], ["Product C", 52]],
        { svgGeometry: "path" }
    ),

    // =========================================
    // SVG: DEVELOPMENT — TRUNCATED BASELINE
    // =========================================

    bar(
        "svg-dev-04",
        "Average Revenue",
        "svg", "development",
        [90, 110, 4],
        [["Company A", 97], ["Company B", 108]]
    ),

    bar(
        "svg-dev-05",
        "Assessment Scores",
        "svg", "development",
        [70, 100, 3],
        [["Group A", 78], ["Group B", 91]],
        { svgGeometry: "translated-rect" }
    ),

    bar(
        "svg-dev-06",
        "Production Efficiency",
        "svg", "development",
        [0.8, 1, 4],
        [["Machine A", 0.86], ["Machine B", 0.97]],
        { svgGeometry: "path" }
    ),

    bar(
        "svg-dev-07",
        "Quarterly Revenue",
        "svg", "development",
        [2000, 3000, 5],
        [["Q1", 2250], ["Q2", 2600], ["Q3", 2850]],
        { palette: "multicolor" }
    ),

    unsupported(
        "svg-dev-08",
        "Revenue Trend",
        "svg", "development",
        "line"
    ),

    // =========================================
    // SVG: HOLDOUT
    // =========================================

    bar(
        "svg-hold-01",
        "Regional Attendance",
        "svg", "holdout",
        [0, 200, 4],
        [["North", 84], ["South", 126], ["West", 174]],
        { svgGeometry: "translated-rect" }
    ),

    bar(
        "svg-hold-02",
        "Energy Output",
        "svg", "holdout",
        [0, 100, 5],
        [["Station A", 32], ["Station B", 76]],
        { svgGeometry: "path" }
    ),

    bar(
        "svg-hold-03",
        "Performance Comparison",
        "svg", "holdout",
        [45, 55, 5],
        [["Team One", 48], ["Team Two", 53]],
        {
            svgGeometry: "translated-rect",
            palette: "muted"
        }
    ),

    unsupported(
        "svg-hold-04",
        "Category Distribution",
        "svg", "holdout",
        "pie"
    )
];

export function getBenchmarkCases(
    split?: BenchmarkSplit,
    mode?: BenchmarkMode
): BenchmarkCase[] {
    return benchmarkDataset.filter((testCase) =>
        (!split || testCase.split === split) &&
        (!mode || testCase.mode === mode)
    );
}