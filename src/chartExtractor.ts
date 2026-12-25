export interface DataPoint {
  label: string;
  value: number;
  pixelHeight: number;
}

export interface ExtractedChart {
  title: string;
  type: "bar";
  axisMin: number;
  axisMax: number;
  scale: number;
  data: DataPoint[];
}

export function extractSvgBarCharts(
    root: Document | Element = document,
    onBarCandidates?: (
        svg: SVGSVGElement,
        bars: DOMRect[]
    ) => void
): ExtractedChart[] {

    function isRectangularPath(
        path: SVGPathElement
    ): boolean {
        const definition = path.getAttribute("d");

        if (!definition) {
            return false;
        }

        const style = getComputedStyle(path);

        if (
            style.fill === "none" ||
            Number(style.fillOpacity) === 0 ||
            style.visibility === "hidden" ||
            style.display === "none" ||
            Number(style.opacity) === 0
        ) {
            return false;
        }

        // Accept only straight-line path commands.
        // Curves, arcs and multiple subpaths are unsupported.

        const tokenPattern =
            /[A-Za-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

        const tokens = definition.match(tokenPattern);

        if (!tokens || tokens.length === 0) {
            return false;
        }

        const remainder = definition
            .replace(tokenPattern, "")
            .replace(/[\s,]/g, "");

        if (remainder.length > 0) {
            return false;
        }

        const points: { x: number; y: number }[] = [];

        let cursor = 0;
        let command = "";

        let x = 0;
        let y = 0;

        let closed = false;

        while (cursor < tokens.length) {
            if (/^[A-Za-z]$/.test(tokens[cursor])) {
                command = tokens[cursor];
                cursor++;
            }

            const operation = command.toUpperCase();

            if (
                !["M", "L", "H", "V", "Z"].includes(operation)
            ) {
                return false;
            }

            if (operation === "Z") {
                closed = true;
                break;
            }

            if (
                (operation === "M" && points.length > 0) ||
                (operation !== "M" && points.length === 0)
            ) {
                return false;
            }

            const relative = command === command.toLowerCase();

            const argumentCount =
                operation === "H" || operation === "V"
                    ? 1
                    : 2;

            const argumentsFound = tokens
                .slice(cursor, cursor + argumentCount)
                .map(Number);

            if (
                argumentsFound.length !== argumentCount ||
                argumentsFound.some(
                    value => !Number.isFinite(value)
                )
            ) {
                return false;
            }

            cursor += argumentCount;

            if (operation === "M" || operation === "L") {
                x = relative
                    ? x + argumentsFound[0]
                    : argumentsFound[0];

                y = relative
                    ? y + argumentsFound[1]
                    : argumentsFound[1];
            } else if (operation === "H") {
                x = relative
                    ? x + argumentsFound[0]
                    : argumentsFound[0];
            } else if (operation === "V") {
                y = relative
                    ? y + argumentsFound[0]
                    : argumentsFound[0];
            }

            points.push({ x, y });

            // Additional coordinate pairs after M
            // are interpreted as implicit L commands.
            if (operation === "M") {
                command = relative ? "l" : "L";
            }
        }

        if (!closed || cursor !== tokens.length) {
            return false;
        }

        const matrix = path.getScreenCTM();

        if (!matrix) {
            return false;
        }

        const vertices = points.map(
            point => new DOMPoint(
                point.x,
                point.y
            ).matrixTransform(matrix)
        );

        if (vertices.length < 4) {
            return false;
        }

        const xs = vertices.map(point => point.x);
        const ys = vertices.map(point => point.y);

        const left = Math.min(...xs);
        const right = Math.max(...xs);

        const top = Math.min(...ys);
        const bottom = Math.max(...ys);

        const width = right - left;
        const height = bottom - top;

        const tolerance = Math.max(
            0.001,
            Math.max(width, height) * 0.00001
        );

        if (
            width <= tolerance ||
            height <= tolerance
        ) {
            return false;
        }

        // Remove an explicitly repeated starting vertex.
        const first = vertices[0];
        const last = vertices[vertices.length - 1];

        if (
            Math.abs(first.x - last.x) <= tolerance &&
            Math.abs(first.y - last.y) <= tolerance
        ) {
            vertices.pop();
        }

        if (vertices.length !== 4) {
            return false;
        }

        const corners = new Set<string>();

        for (let index = 0; index < vertices.length; index++) {
            const vertex = vertices[index];

            const next =
                vertices[(index + 1) % vertices.length];

            const dx = Math.abs(next.x - vertex.x);
            const dy = Math.abs(next.y - vertex.y);

            const horizontal =
                dx > tolerance && dy <= tolerance;

            const vertical =
                dy > tolerance && dx <= tolerance;

            // Reject diagonal edges.
            if (!horizontal && !vertical) {
                return false;
            }

            const horizontalCorner =
                Math.abs(vertex.x - left) <= tolerance
                    ? "left"
                    : Math.abs(vertex.x - right) <= tolerance
                        ? "right"
                        : null;

            const verticalCorner =
                Math.abs(vertex.y - top) <= tolerance
                    ? "top"
                    : Math.abs(vertex.y - bottom) <= tolerance
                        ? "bottom"
                        : null;

            if (!horizontalCorner || !verticalCorner) {
                return false;
            }

            corners.add(
                `${horizontalCorner}-${verticalCorner}`
            );
        }

        return corners.size === 4;
    }

    const charts: ExtractedChart[] = [];

    const svgElements = root.querySelectorAll("svg");

    for (const svg of svgElements) {
        const svgBounds = svg.getBoundingClientRect();

        // 1. Identify potential bars.

        const rectangles = Array.from(
            svg.querySelectorAll("rect")
        );

        const rectangularPaths = Array.from(
            svg.querySelectorAll("path")
        ).filter(isRectangularPath);

        const bars = [
            ...rectangles,
            ...rectangularPaths
        ]
            .map(element => element.getBoundingClientRect())
            .filter(rect =>
                rect.width >= 5 &&
                rect.height >= 2 &&
                rect.width < svgBounds.width * 0.45
            )
            .sort((a, b) => a.left - b.left);

        onBarCandidates?.(svg, bars);

        console.info("[ChartLens SVG] Geometry", {
            title: svg.querySelector("title")?.textContent,
            rectangles: rectangles.length,
            paths: svg.querySelectorAll("path").length,
            rectangularPaths: rectangularPaths.length,
            detectedBars: bars.length
        });

        if (bars.length < 2) continue;

        // 2. Verify that the bars share a common baseline.
        const baseline = bars[0].bottom;

        const commonBaseline = bars.every(
        bar => Math.abs(bar.bottom - baseline) <= 2
        );

        if (!commonBaseline) continue;

        // Reject overlapping bars.
        const nonOverlapping = bars.every(
        (bar, index) =>
            index === 0 || bar.left >= bars[index - 1].right - 1
        );

        if (!nonOverlapping) continue;

        // 3. Extract text and viewport coordinates.
        const labels = Array.from(
        svg.querySelectorAll("text")
        ).flatMap(element => {
        const text = element.textContent?.trim();

        const matrix = element.getScreenCTM();

        if (
            !text ||
            !matrix ||
            element.x.baseVal.numberOfItems === 0 ||
            element.y.baseVal.numberOfItems === 0
        ) {
            return [];
        }

        const point = new DOMPoint(
            element.x.baseVal.getItem(0).value,
            element.y.baseVal.getItem(0).value
        ).matrixTransform(matrix);

        const textBounds = element.getBoundingClientRect();

        return [{
            text,
            x: point.x,
            y: point.y,
            textHeight: textBounds.height
        }];
        });

        // 4. Identify numerical y-axis labels.

        const ticks = labels
            .filter(label =>
                label.x < bars[0].left - 2 &&
                label.y <= baseline + Math.max(
                    2,
                    label.textHeight * 0.65
                ) &&
                /^-?\d+(?:\.\d+)?$/.test(
                    label.text.replace(/,/g, "")
                )
            )
            .map(label => ({
                y: label.y,
                value: Number(label.text.replace(/,/g, "")),
                textHeight: label.textHeight
            }))
            .sort((a, b) => b.y - a.y);

        console.table(ticks);

        if (ticks.length < 3) continue;

        const bottomTick = ticks[0];
        const topTick = ticks[ticks.length - 1];

        // 5. Calibrate the axis.
        const pixelRange = bottomTick.y - topTick.y;
        const valueRange = topTick.value - bottomTick.value;

        if (
        pixelRange <= 0 ||
        valueRange <= 0 ||
        bottomTick.value < 0
        ) {
        continue;
        }

        const scale = valueRange / pixelRange;

        // Account for the typographic offset between
        // axis label coordinates and the actual baseline.

        const tickSpacings = ticks
            .slice(1)
            .map((tick, index) =>
                ticks[index].y - tick.y
            );

        const minimumTickSpacing = Math.min(
            ...tickSpacings
        );

        if (minimumTickSpacing <= 0) {
            continue;
        }

        const baselineTolerance = Math.min(
            Math.max(2, bottomTick.textHeight * 0.65),
            minimumTickSpacing * 0.2
        );

        const baselineDifference = Math.abs(
            baseline - bottomTick.y
        );

        console.info("[ChartLens SVG] Baseline calibration", {
            barBaseline: baseline,
            bottomTickValue: bottomTick.value,
            bottomTickY: bottomTick.y,
            baselineDifference,
            baselineTolerance
        });

        if (baselineDifference > baselineTolerance) {
            continue;
        }

        // 6. Check that the axis is approximately linear.
        const linearAxis = ticks.every(tick => {
        const predicted =
            bottomTick.value +
            (bottomTick.y - tick.y) * scale;

        return Math.abs(predicted - tick.value)
            <= valueRange * 0.015;
        });

        if (!linearAxis) continue;

        // 7. Identify category labels below the bars.
        const categoryLabels = labels.filter(
        label => label.y > baseline + 2
        );

        // 8. Recover numerical values.
        const data = bars.map((bar, index) => {
        const center = bar.left + bar.width / 2;

        const closestLabel = [...categoryLabels]
            .sort((a, b) =>
            Math.abs(a.x - center) -
            Math.abs(b.x - center)
            )[0];

        const label =
            closestLabel &&
            Math.abs(closestLabel.x - center) <= bar.width
            ? closestLabel.text
            : `Bar ${index + 1}`;

        const value =
            bottomTick.value +
            bar.height * scale;

        return {
            label,
            value: Math.round(value * 100) / 100,
            pixelHeight: Math.round(bar.height * 100) / 100
        };
        });

        // 9. Store the reconstructed chart.
        charts.push({
        title:
            svg.querySelector("title")?.textContent ||
            svg.getAttribute("aria-label") ||
            `Chart ${charts.length + 1}`,

        type: "bar",
        axisMin: bottomTick.value,
        axisMax: topTick.value,
        scale,
        data
        });
    }

  return charts;
}