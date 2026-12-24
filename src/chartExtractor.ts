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

export function extractSvgBarCharts(): ExtractedChart[] {
  const charts: ExtractedChart[] = [];

  const svgElements = document.querySelectorAll("svg");

  for (const svg of svgElements) {
    const svgBounds = svg.getBoundingClientRect();

    // 1. Identify potential bars.
    const bars = Array.from(svg.querySelectorAll("rect"))
      .map(rect => rect.getBoundingClientRect())
      .filter(rect =>
        rect.width >= 5 &&
        rect.height >= 2 &&
        rect.width < svgBounds.width * 0.45
      )
      .sort((a, b) => a.left - b.left);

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

      return [{
        text,
        x: point.x,
        y: point.y
      }];
    });

    // 4. Identify numerical y-axis labels.
    const ticks = labels
      .filter(label =>
        label.x < bars[0].left - 2 &&
        label.y <= baseline + 2 &&
        /^-?\d+(?:\.\d+)?$/.test(
          label.text.replace(/,/g, "")
        )
      )
      .map(label => ({
        y: label.y,
        value: Number(label.text.replace(/,/g, ""))
      }))
      .sort((a, b) => b.y - a.y);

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

    // Ensure bars start at the lowest identified tick.
    if (Math.abs(baseline - bottomTick.y) > 2) {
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
        (bottomTick.y - bar.top) * scale;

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