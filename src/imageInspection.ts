import { recognizeUpscaledChartImage } from "./imageOcr";
import { detectBarCandidates } from "./imageBarDetector";
import { reconstructImageCharts } from "./imageChartReconstruction";
import {
    recoverAxisLabels
} from "./imageAxisOcr";

import type {
    CapturedPageImage
} from "./pageImageCapture";

import type {
    ImageReconstructionResult
} from "./imageChartReconstruction";

import {
    recoverCategoryLabels
} from "./imageCategoryOcr";

export async function inspectCapturedImage(
    captured: CapturedPageImage,
    onBarsDetected?: (
        bars: ReturnType<typeof detectBarCandidates>
    ) => void
): Promise<ImageReconstructionResult> {
    console.info("[ChartLens Inspection] Selected image", {
        label: captured.label,
        width: captured.width,
        height: captured.height
    });

    const image = new Image();

    image.src = captured.dataUrl;
    await image.decode();

    const canvas = document.createElement("canvas");

    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;

    const context = canvas.getContext("2d");

    if (!context) {
        throw new Error("Unable to prepare the selected image.");
    }

    context.drawImage(image, 0, 0);

    const imageData = context.getImageData(
        0,
        0,
        canvas.width,
        canvas.height
    );

    /* =========================================
       Bar detection
       ========================================= */

    const bars = detectBarCandidates(imageData);
    onBarsDetected?.(bars);

    console.info(
        `[ChartLens Inspection] Detected ${bars.length} bars.`
    );

    console.table(bars);

    if (bars.length < 2) {
        console.warn(
            "[ChartLens Inspection] Insufficient bar candidates."
        );

        return {
            charts: [],
            rejected: [
                "No supported bar chart geometry detected."
            ],
        };
    }

    /* =========================================
       OCR recognition
       ========================================= */

    const ocr = await recognizeUpscaledChartImage(canvas);

    console.info(
        "[ChartLens Inspection] Recognized text:",
        ocr.text
    );

    console.table(
        ocr.words.map((word) => ({
            text: word.text,
            confidence: word.confidence,
            centerX: word.centerX,
            centerY: word.centerY,
            rightEdge: word.bbox.x1,
            topEdge: word.bbox.y0
        }))
    );

    /* =========================================
       Numerical reconstruction
       ========================================= */

    let activeWords = ocr.words;

    let result = reconstructImageCharts(
        bars,
        activeWords
    );

    let categoryAttempted = false;
    let axisAttempted = false;

    // Permit at most one targeted category pass
    // and one targeted numerical-axis pass.
    for (let attempt = 0; attempt < 2; attempt++) {
        const needsCategoryRecovery =
            result.rejected.some(reason =>
                reason.includes(
                    "Category labels could not be matched uniquely"
                )
            );

        const needsAxisRecovery = result.rejected.some(
            reason =>
                [
                    "Insufficient recognized axis labels",
                    "Baseline is outside the supported tick range",
                    "Baseline could not be reliably calibrated",
                    "Bar geometry exceeds the calibrated axis range"
                ].some(message => reason.includes(message))
        );

        const hasInferredBaseline = result.charts.some(
            estimate =>
                estimate.calibration.baselineSource ===
                    "inferred"
        );

        let recoveredWords: typeof activeWords;

        let recoveryType: string;

        if (
            needsCategoryRecovery &&
            !categoryAttempted
        ) {
            categoryAttempted = true;

            recoveryType = "category";

            console.info(
                "[ChartLens Inspection] Attempting targeted category OCR."
            );

            try {
                recoveredWords = await recoverCategoryLabels(
                    canvas,
                    bars,
                    activeWords
                );
            } catch (error) {
                console.warn(
                    "[ChartLens Inspection] Category OCR failed:",
                    error
                );

                continue;
            }
        } else if (
            !axisAttempted &&
            (
                needsAxisRecovery ||
                hasInferredBaseline
            )
        ) {
            axisAttempted = true;

            recoveryType = "axis";

            console.info(
                "[ChartLens Inspection] Attempting targeted axis OCR."
            );

            try {
                recoveredWords = await recoverAxisLabels(
                    canvas,
                    bars,
                    activeWords
                );
            } catch (error) {
                console.warn(
                    "[ChartLens Inspection] Axis OCR failed:",
                    error
                );

                continue;
            }
        } else {
            break;
        }

        const retry = reconstructImageCharts(
            bars,
            recoveredWords
        );

        const originalConfirmed = result.charts.filter(
            estimate =>
                estimate.calibration.baselineSource ===
                    "recognized"
        ).length;

        const retryConfirmed = retry.charts.filter(
            estimate =>
                estimate.calibration.baselineSource ===
                    "recognized"
        ).length;

        const improved =
            retry.charts.length >= result.charts.length &&
            retryConfirmed >= originalConfirmed &&
            (
                retry.charts.length > result.charts.length ||
                retryConfirmed > originalConfirmed
            );

        if (result.charts.length === 0 || improved) {
            activeWords = recoveredWords;
            result = retry;
        }

        console.info(
            "[ChartLens Inspection] Recovery result",
            {
                recoveryType,
                improved,
                reconstructedCharts: retry.charts.length,
                originalConfirmed,
                retryConfirmed,
                rejectionReasons: retry.rejected
            }
        );
    }

    console.info(
        "[ChartLens Inspection] Reconstructed charts:",
        result.charts
    );

    console.info(
        "[ChartLens Inspection] Rejection reasons:",
        result.rejected
    );

    return result;
}