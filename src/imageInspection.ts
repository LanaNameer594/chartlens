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

    let result = reconstructImageCharts(
        bars,
        ocr.words
    );

    const insufficientAxisLabels =
        result.charts.length === 0 &&
        result.rejected.some((reason) =>
            reason.includes(
                "Insufficient recognized axis labels"
            )
        );

    const hasInferredBaseline = result.charts.some(
        (estimate) =>
            estimate.calibration.baselineSource === "inferred"
    );

    if (insufficientAxisLabels || hasInferredBaseline) {
        console.log(
            "[ChartLens Inspection] Attempting targeted axis OCR."
        );

        try {
            const recoveredWords = await recoverAxisLabels(
                canvas,
                bars,
                ocr.words
            );

            const retry = reconstructImageCharts(
                bars,
                recoveredWords
            );

            const originalConfirmed = result.charts.filter(
                (estimate) =>
                    estimate.calibration.baselineSource ===
                    "recognized"
            ).length;

            const retryConfirmed = retry.charts.filter(
                (estimate) =>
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
                result = retry;
            }

            console.log(
                "[ChartLens Inspection] Axis recovery result",
                {
                    improved,
                    originalConfirmed,
                    retryConfirmed,
                    rejectionReasons: retry.rejected
                }
            );
        } catch (error) {
            console.warn(
                "[ChartLens Inspection] Targeted axis OCR failed:",
                error
            );
        }
    }

    if (
        result.charts.length === 0 &&
        result.rejected.some((reason) =>
            reason.includes(
                "Insufficient recognized axis labels"
            )
        )
    ) {
        console.log(
            "[ChartLens Inspection] Attempting targeted axis OCR."
        );

        try {
            const recoveredWords = await recoverAxisLabels(
                canvas,
                bars,
                ocr.words
            );

            result = reconstructImageCharts(
                bars,
                recoveredWords
            );
        } catch (error) {
            console.warn(
                "[ChartLens Inspection] Targeted axis OCR failed:",
                error
            );
        }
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