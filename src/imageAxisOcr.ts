import {
    recognizeChartImage,
    type OcrWord
} from "./imageOcr";

import type {
    DetectedBar
} from "./imageBarDetector";

type TextRow = {
    top: number;
    height: number;
};

function isNumericLabel(text: string): boolean {
    return /^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/
        .test(text.trim());
}

export async function recoverAxisLabels(
    canvas: HTMLCanvasElement,
    bars: DetectedBar[],
    words: OcrWord[]
): Promise<OcrWord[]> {
    if (bars.length < 2) {
        return words;
    }

    const firstBarX = Math.min(
        ...bars.map((bar) => bar.x)
    );

    const baselineY = Math.max(
        ...bars.map((bar) => bar.bottomY)
    );

    // Locate recognized numbers to the left of the bars.
    const anchors = words.filter((word) =>
        isNumericLabel(word.text) &&
        word.confidence >= 70 &&
        word.bbox.x1 < firstBarX &&
        word.centerY <= baselineY + 10
    );

    if (anchors.length === 0) {
        console.warn(
            "[Axis OCR] No reliable numerical anchor."
        );

        return words;
    }

    const anchor = [...anchors].sort(
        (a, b) => b.confidence - a.confidence
    )[0];

    const glyphHeight = Math.max(
        4,
        anchor.bbox.y1 - anchor.bbox.y0
    );

    // Identify numerical labels belonging to the same axis.
    const columnAnchors = anchors.filter((word) =>
        Math.abs(
            word.bbox.x1 - anchor.bbox.x1
        ) <= Math.max(3, glyphHeight * 0.5)
    );

    // Calculate crop boundaries using the entire
    // recognized numerical column.
    const left = Math.max(
        0,
        Math.floor(
            Math.min(
                ...columnAnchors.map((word) => word.bbox.x0)
            ) - Math.max(10, glyphHeight * 1.5)
        )
    );

    const right = Math.min(
        firstBarX,
        Math.ceil(
            Math.max(
                ...columnAnchors.map((word) => word.bbox.x1)
            )
        ) + 1
    );

    const bottom = Math.min(
        canvas.height,
        Math.ceil(baselineY + glyphHeight * 1.5)
    );

    const width = right - left;

    if (width < 3 || bottom < 3) {
        return words;
    }

    console.log("[Axis OCR] Numerical anchor", anchor);

    console.log("[Axis OCR] Crop bounds", {
        left,
        right,
        width,
        height: bottom
    });

    const context = canvas.getContext("2d");

    if (!context) {
        return words;
    }

    const pixels = context.getImageData(
        left,
        0,
        width,
        bottom
    ).data;

    // Locate horizontal rows containing dark text pixels.
    const rows: TextRow[] = [];

    let rowStart = -1;
    let lastInk = -1;

    for (let y = 0; y < bottom; y++) {
        let hasInk = false;

        for (let x = 0; x < width; x++) {
            const index = (y * width + x) * 4;

            const luminance =
                pixels[index] * 0.2126 +
                pixels[index + 1] * 0.7152 +
                pixels[index + 2] * 0.0722;

            if (
                pixels[index + 3] >= 200 &&
                luminance < 180
            ) {
                hasInk = true;
                break;
            }
        }

        if (!hasInk) {
            continue;
        }

        if (rowStart === -1) {
            rowStart = y;
        } else if (y - lastInk > 2) {
            rows.push({
                top: rowStart,
                height: lastInk - rowStart + 1
            });

            rowStart = y;
        }

        lastInk = y;
    }

    if (rowStart !== -1) {
        rows.push({
            top: rowStart,
            height: lastInk - rowStart + 1
        });
    }

    // Reject fragments and unusually tall regions.
    const candidates = rows.filter((row) =>
        row.height >= Math.max(
            3,
            Math.floor(glyphHeight * 0.45)
        ) &&
        row.height <= Math.ceil(glyphHeight * 2)
    );

    console.log(
        "[Axis OCR] Detected text rows:",
        candidates.length
    );

    console.table(candidates);

    if (
        candidates.length < 3 ||
        candidates.length > 30
    ) {
        return words;
    }

    // Arrange the isolated labels into a compact text column.
    const scale = 4;
    const padding = 16;

    const maxRowHeight = Math.max(
        ...candidates.map((row) => row.height)
    );

    const lineHeight = (
        maxRowHeight +
        Math.ceil(glyphHeight * 0.6)
    ) * scale;

    const prepared = document.createElement("canvas");

    prepared.width = width * scale + padding * 2;

    prepared.height =
        candidates.length * lineHeight +
        padding * 2;

    const output = prepared.getContext("2d");

    if (!output) {
        return words;
    }

    output.fillStyle = "#ffffff";

    output.fillRect(
        0,
        0,
        prepared.width,
        prepared.height
    );

    output.imageSmoothingEnabled = true;
    output.imageSmoothingQuality = "high";

    const placements = candidates.map((row, index) => {
        const destinationY =
            padding +
            index * lineHeight +
            Math.floor(
                (maxRowHeight - row.height) *
                scale / 2
            );

        output.drawImage(
            canvas,
            left,
            row.top,
            width,
            row.height,
            padding,
            destinationY,
            width * scale,
            row.height * scale
        );

        return {
            ...row,
            destinationY
        };
    });

    // Recognize numerical text only.
    const recognition = await recognizeChartImage(
        prepared,
        undefined,
        { numericOnly: true }
    );

    const recovered: OcrWord[] = [];

    for (const word of recognition.words) {
        if (
            !isNumericLabel(word.text) ||
            word.confidence < 70
        ) {
            continue;
        }

        const index = Math.floor(
            (word.centerY - padding) / lineHeight
        );

        const placement = placements[index];

        if (!placement) {
            continue;
        }

        if (
            word.bbox.y0 <
                placement.destinationY - scale * 2 ||
            word.bbox.y1 >
                placement.destinationY +
                placement.height * scale +
                scale * 2
        ) {
            continue;
        }

        // Restore coordinates to the original image.
        const bbox = {
            x0: left +
                (word.bbox.x0 - padding) / scale,

            x1: left +
                (word.bbox.x1 - padding) / scale,

            y0: placement.top +
                (
                    word.bbox.y0 -
                    placement.destinationY
                ) / scale,

            y1: placement.top +
                (
                    word.bbox.y1 -
                    placement.destinationY
                ) / scale
        };

        recovered.push({
            ...word,
            bbox,
            centerX: (bbox.x0 + bbox.x1) / 2,
            centerY: (bbox.y0 + bbox.y1) / 2
        });
    }

    console.log("[Axis OCR] Recovered labels:");

    console.table(
        recovered.map((word) => ({
            text: word.text,
            confidence: word.confidence,
            centerX: word.centerX,
            centerY: word.centerY,
            rightEdge: word.bbox.x1
        }))
    );

    // Preserve existing reliable words and avoid duplicates.
    const merged = [...words];

    for (const word of recovered) {
        const duplicate = merged.some((existing) =>
            isNumericLabel(existing.text) &&
            existing.confidence >= 70 &&
            Math.abs(
                existing.centerY - word.centerY
            ) <= glyphHeight * 0.6 &&
            Math.abs(
                existing.bbox.x1 - word.bbox.x1
            ) <= Math.max(3, glyphHeight * 0.5)
        );

        if (!duplicate) {
            merged.push(word);
        }
    }

    return merged;
}