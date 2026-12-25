import {
    recognizeChartImage,
    type OcrWord
} from "./imageOcr";

import type { DetectedBar } from "./imageBarDetector";

import {
    matchesCategoryWord
} from "./imageChartReconstruction";


function median(values: number[]): number {
    const sorted = [...values].sort(
        (a, b) => a - b
    );

    const middle = Math.floor(sorted.length / 2);

    return sorted.length % 2 === 0
        ? (sorted[middle - 1] + sorted[middle]) / 2
        : sorted[middle];
}


export async function recoverCategoryLabels(
    canvas: HTMLCanvasElement,
    bars: DetectedBar[],
    originalWords: OcrWord[]
): Promise<OcrWord[]> {
    if (bars.length < 2) {
        return originalWords;
    }

    const sorted = [...bars].sort(
        (a, b) => a.centerX - b.centerX
    );

    const first = sorted[0];
    const last = sorted[sorted.length - 1];

    const bottomYs = sorted.map(
        bar => bar.bottomY
    );

    const minimumBaseline = Math.min(...bottomYs);

    const maximumBaseline = Math.max(...bottomYs);

    // Only inspect bars sharing a coherent label row.
    if (maximumBaseline - minimumBaseline > 4) {
        return originalWords;
    }

    const typicalWidth = median(
        sorted.map(bar => bar.width)
    );

    const firstSpacing =
        sorted[1].centerX - first.centerX;

    const lastSpacing =
        last.centerX -
        sorted[sorted.length - 2].centerX;

    const left = Math.max(
        0,
        Math.floor(
            first.centerX - firstSpacing / 2
        )
    );

    const right = Math.min(
        canvas.width,
        Math.ceil(
            last.centerX + lastSpacing / 2
        )
    );

    const top = Math.max(
        0,
        Math.floor(maximumBaseline) + 1
    );

    const bottom = Math.min(
        canvas.height,
        Math.ceil(
            top + Math.max(
                24,
                Math.min(64, typicalWidth * 1.1)
            )
        )
    );

    const cropWidth = right - left;
    const cropHeight = bottom - top;

    if (cropWidth <= 0 || cropHeight <= 0) {
        return originalWords;
    }

    // Enlarge the isolated category region rather
    // than the entire chart image.
    const scale = Math.max(
        1,
        Math.min(
            5,
            2000 / cropWidth,
            400 / cropHeight
        )
    );

    const scaledWidth = Math.round(
        cropWidth * scale
    );

    const scaledHeight = Math.round(
        cropHeight * scale
    );

    const scaleX = scaledWidth / cropWidth;
    const scaleY = scaledHeight / cropHeight;

    const padding = 16;

    const prepared = document.createElement("canvas");

    prepared.width = scaledWidth + padding * 2;
    prepared.height = scaledHeight + padding * 2;

    const context = prepared.getContext("2d");

    if (!context) {
        return originalWords;
    }

    context.fillStyle = "#ffffff";

    context.fillRect(
        0,
        0,
        prepared.width,
        prepared.height
    );

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";

    context.drawImage(
        canvas,
        left,
        top,
        cropWidth,
        cropHeight,
        padding,
        padding,
        scaledWidth,
        scaledHeight
    );

    console.info("[Category OCR] Crop bounds", {
        left,
        right,
        top,
        bottom,
        cropWidth,
        cropHeight,
        scale
    });

    const recognized = await recognizeChartImage(
        prepared,
        undefined,
        {
            singleLine: true
        }
    );

    console.info(
        "[Category OCR] Recognized text:",
        recognized.text
    );

    // Convert coordinates back to the original image.
    const recoveredWords: OcrWord[] =
        recognized.words.map(word => {
            const x0 =
                left + (word.bbox.x0 - padding) / scaleX;

            const y0 =
                top + (word.bbox.y0 - padding) / scaleY;

            const x1 =
                left + (word.bbox.x1 - padding) / scaleX;

            const y1 =
                top + (word.bbox.y1 - padding) / scaleY;

            return {
                ...word,

                bbox: {
                    x0,
                    y0,
                    x1,
                    y1
                },

                centerX: (x0 + x1) / 2,

                centerY: (y0 + y1) / 2
            };
        });

    console.table(
        recoveredWords.map(word => ({
            text: word.text,
            confidence: word.confidence,
            centerX: word.centerX,
            centerY: word.centerY
        }))
    );

    console.table(
        recoveredWords.map(word => {
            const nearestBar = [...sorted].sort(
                (a, b) =>
                    Math.abs(a.centerX - word.centerX) -
                    Math.abs(b.centerX - word.centerX)
            )[0];

            const height = word.bbox.y1 - word.bbox.y0;

            return {
                text: word.text,
                confidence: word.confidence,
                centerX: word.centerX,
                centerY: word.centerY,
                wordHeight: height,

                barCenterX: nearestBar.centerX,
                barBottomY: nearestBar.bottomY,

                horizontalDistance: Math.abs(
                    nearestBar.centerX - word.centerX
                ),

                horizontalLimit: nearestBar.width * 0.65,

                verticalDistance:
                    word.centerY - nearestBar.bottomY,

                verticalLimit: Math.max(12, height * 3),

                topEdge: word.bbox.y0,

                accepted: matchesCategoryWord(
                    nearestBar,
                    word
                )
            };
        })
    );

    console.table(
        sorted.map(bar => ({
            centerX: bar.centerX,

            originalMatches: originalWords
                .filter(word => matchesCategoryWord(bar, word))
                .map(word => word.text)
                .join(" | "),

            targetedMatches: recoveredWords
                .filter(word => matchesCategoryWord(bar, word))
                .map(word => word.text)
                .join(" | ")
        }))
    );

    const addedWords: OcrWord[] = [];

    for (let index = 0; index < sorted.length; index++) {
        const bar = sorted[index];

        const originalMatches = originalWords.filter(
            word => matchesCategoryWord(bar, word)
        );

        // Preserve already recognized labels.
        if (originalMatches.length > 0) {
            continue;
        }

        const cellLeft =
            index === 0
                ? left
                : (
                    sorted[index - 1].centerX +
                    bar.centerX
                ) / 2;

        const cellRight =
            index === sorted.length - 1
                ? right
                : (
                    bar.centerX +
                    sorted[index + 1].centerX
                ) / 2;

        const matches = recoveredWords.filter(
            word =>
                matchesCategoryWord(bar, word) &&
                word.bbox.x0 >= cellLeft - 2 &&
                word.bbox.x1 <= cellRight + 2
        );

        if (
            matches.length === 1 &&
            /[\p{L}\p{N}]/u.test(matches[0].text)
        ) {
            addedWords.push(matches[0]);
        }
    }
    console.info(
        "[Category OCR] Added labels:",
        addedWords.map(word => word.text)
    );

    return [
        ...originalWords,
        ...addedWords
    ];
}