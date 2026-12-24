export interface PixelImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface DetectedBar {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  bottomY: number;
  fillRatio: number;
}

export function detectBarCandidates(
  image: PixelImage
): DetectedBar[] {
  const { width, height, data } = image;
  const size = width * height;

  if (
    width <= 0 ||
    height <= 0 ||
    data.length !== size * 4 ||
    size > 12_000_000
  ) {
    throw new Error("Unsupported image dimensions.");
  }

  const foreground = new Uint8Array(size);
  const cleaned = new Uint8Array(size);

  // 1. Identify foreground pixels.
  for (let i = 0; i < size; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const alpha = data[i * 4 + 3];

    const luminance =
      0.2126 * r + 0.7152 * g + 0.0722 * b;

    const colorDifference =
      Math.max(r, g, b) - Math.min(r, g, b);

    if (
      alpha >= 200 &&
      (luminance < 215 ||
        (colorDifference > 45 && luminance < 245))
    ) {
      foreground[i] = 1;
    }
  }

  // Scale the minimum feature thickness with image size.
  const minRun = Math.max(
    3,
    Math.min(12, Math.round(Math.min(width, height) * 0.006))
  );

  // 2. Retain sufficiently wide horizontal pixel runs.
  for (let y = 0; y < height; y++) {
    let x = 0;

    while (x < width) {
      while (x < width && !foreground[y * width + x]) {
        x++;
      }

      const start = x;

      while (x < width && foreground[y * width + x]) {
        x++;
      }

      if (x - start >= minRun) {
        cleaned.fill(1, y * width + start, y * width + x);
      }
    }
  }

  // 3. Remove pixels belonging to short vertical runs.
  for (let x = 0; x < width; x++) {
    let y = 0;

    while (y < height) {
      while (y < height && !foreground[y * width + x]) {
        y++;
      }

      const start = y;

      while (y < height && foreground[y * width + x]) {
        y++;
      }

      if (y - start < minRun) {
        for (let row = start; row < y; row++) {
          cleaned[row * width + x] = 0;
        }
      }
    }
  }

  // 4. Find connected foreground components.
  const candidates: DetectedBar[] = [];
  const componentDiagnostics: {
        x: number;
        y: number;
        width: number;
        height: number;
        pixels: number;
        fillRatio: number;
        rejectedBy: string;
    }[] = [];
  const queue = new Int32Array(size);

  const minWidth = Math.max(8, Math.round(width * 0.012));
  const minHeight = Math.max(8, Math.round(height * 0.015));

  for (let i = 0; i < size; i++) {
    if (!cleaned[i]) continue;

    let head = 0;
    let tail = 0;

    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;

// Use the component's starting pixel as a color reference.
    const seedOffset = i * 4;

    const seedR = data[seedOffset];
    const seedG = data[seedOffset + 1];
    const seedB = data[seedOffset + 2];

    const colorTolerance = 32;

    const enqueue = (index: number) => {
        if (!cleaned[index]) return;

        const offset = index * 4;

        const r = data[offset];
        const g = data[offset + 1];
        const b = data[offset + 2];

        const colorDistance = Math.max(
            Math.abs(r - seedR),
            Math.abs(g - seedG),
            Math.abs(b - seedB)
        );

        // Do not merge visually distinct regions.
        if (colorDistance > colorTolerance) {
            return;
        }

        cleaned[index] = 0;
        queue[tail++] = index;
    };

    enqueue(i);

    while (head < tail) {
      const index = queue[head++];
      const x = index % width;
      const y = Math.floor(index / width);

      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);

      if (x > 0) enqueue(index - 1);
      if (x < width - 1) enqueue(index + 1);
      if (y > 0) enqueue(index - width);
      if (y < height - 1) enqueue(index + width);
    }

    const componentWidth = maxX - minX + 1;
    const componentHeight = maxY - minY + 1;

    const fillRatio =
      tail / (componentWidth * componentHeight);

    // 5. Reject components that are unlikely to be bars.
    const rejectionReasons: string[] = [];

    if (componentWidth < minWidth) {
        rejectionReasons.push("Too narrow");
    }

    if (componentHeight < minHeight) {
        rejectionReasons.push("Too short");
    }

    if (componentWidth > width * 0.45) {
        rejectionReasons.push("Too wide");
    }

    if (componentHeight > height * 0.9) {
        rejectionReasons.push("Too tall");
    }

    if (fillRatio < 0.85) {
        rejectionReasons.push("Insufficient rectangularity");
    }

    if (
        componentWidth >= minWidth ||
        componentHeight >= minHeight
    ) {
        componentDiagnostics.push({
            x: minX,
            y: minY,
            width: componentWidth,
            height: componentHeight,
            pixels: tail,
            fillRatio: Number(fillRatio.toFixed(3)),
            rejectedBy: rejectionReasons.length
                ? rejectionReasons.join(", ")
                : "Passed geometry filters"
        });
    }

    if (rejectionReasons.length > 0) {
        continue;
    }

    candidates.push({
      x: minX,
      y: minY,
      width: componentWidth,
      height: componentHeight,
      centerX: minX + componentWidth / 2,
      bottomY: minY + componentHeight,
      fillRatio,
    });
  }

  // 6. Require another similarly sized, baseline-aligned bar.
  const baselineTolerance = Math.max(
    3,
    Math.round(height * 0.008)
  );

    console.info("[Bar Detector] Image and thresholds", {
        width,
        height,
        minRun,
        minWidth,
        minHeight,
        baselineTolerance
    });

    console.info(
        "[Bar Detector] Largest connected components"
    );

    console.table(
        componentDiagnostics
            .sort((a, b) => b.pixels - a.pixels)
            .slice(0, 15)
    );

    console.info(
        "[Bar Detector] Candidates before baseline alignment"
    );

    console.table(candidates);

  return candidates
    .filter((bar) =>
      candidates.some((other) => {
        if (bar === other) return false;

        const widthSimilarity =
          Math.min(bar.width, other.width) /
          Math.max(bar.width, other.width);

        const aligned =
          Math.abs(bar.bottomY - other.bottomY) <=
          baselineTolerance;

        const separated =
          bar.x + bar.width <= other.x ||
          other.x + other.width <= bar.x;

        return widthSimilarity >= 0.65 && aligned && separated;
      })
    )
    .sort((a, b) => a.x - b.x);
}