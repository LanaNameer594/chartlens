import { createWorker, OEM, PSM } from "tesseract.js";

export interface BoundingBox {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
}

export interface OcrWord {
    text: string;
    confidence: number;
    bbox: BoundingBox;
    centerX: number;
    centerY: number;
}

export interface OcrResult {
    text: string;
    confidence: number;
    words: OcrWord[];
}

export interface OcrProgress {
    status: string;
    progress: number;
}

/* =========================================
   Asynchronous timeout protection
   ========================================= */

async function withTimeout<T>(
    operation: Promise<T>,
    milliseconds: number,
    message: string
): Promise<T> {
    let timeoutId: number | undefined;

    try {
        return await Promise.race([
            operation,

            new Promise<never>((_, reject) => {
                timeoutId = window.setTimeout(() => {
                    reject(new Error(message));
                }, milliseconds);
            })
        ]);
    } finally {
        if (timeoutId !== undefined) {
            window.clearTimeout(timeoutId);
        }
    }
}

/* =========================================
   Resolve locally packaged OCR assets
   ========================================= */

function getOcrAssetBase(): URL {
    if (
        typeof chrome !== "undefined" &&
        chrome.runtime?.id &&
        chrome.runtime?.getURL
    ) {
        return new URL(
            chrome.runtime.getURL("ocr/")
        );
    }

    // Development OCR Lab.
    return new URL("./ocr/", window.location.href);
}

/* =========================================
   Image recognition
   ========================================= */

export async function recognizeChartImage(
    image: Blob | HTMLCanvasElement,
    onProgress?: (progress: OcrProgress) => void, 
    options: {
        numericOnly?: boolean;
        singleLine?: boolean;
    } = {}
): Promise<OcrResult> {
    const assetBase = getOcrAssetBase();

    const workerPath =
        new URL("worker.min.js", assetBase).href;

    const corePath =
        new URL("core", assetBase).href;

    const langPath =
        new URL("lang", assetBase).href;

    console.info("[ChartLens OCR] Initializing worker", {
        workerPath,
        corePath,
        langPath
    });

    const session: {
        worker?: Awaited<ReturnType<typeof createWorker>>;
        abandoned: boolean;
    } = {
        abandoned: false
    };

    let rejectWorkerError!: (error: Error) => void;

    const workerError = new Promise<never>((_, reject) => {
        rejectWorkerError = reject;
    });

    try {
        const initialization = createWorker(
            "eng",
            OEM.LSTM_ONLY,
            {
                workerPath,
                corePath,
                langPath,

                workerBlobURL: false,
                cacheMethod: "none",
                gzip: true,

                logger: (message) => {
                    console.info(
                        "[ChartLens OCR]",
                        message.status,
                        `${Math.round(message.progress * 100)}%`
                    );

                    onProgress?.({
                        status: message.status,
                        progress: message.progress,
                    });
                },

                errorHandler: (reason: unknown) => {
                    const error = reason instanceof Error
                        ? reason
                        : new Error(String(reason));

                    console.error(
                        "[ChartLens OCR] Worker error:",
                        error
                    );

                    rejectWorkerError(error);
                },
            }
        ).then(async (worker) => {
            // Release a worker that finishes initializing
            // after the initialization deadline.
            if (session.abandoned) {
                await worker.terminate();

                throw new Error(
                    "OCR initialization was cancelled."
                );
            }

            session.worker = worker;

            return worker;
        });

        const worker = await withTimeout(
            Promise.race([
                initialization,
                workerError
            ]),
            30000,
            "OCR engine initialization timed out. Check the packaged worker assets."
        );

        console.info("[ChartLens OCR] Worker initialized.");

        await withTimeout(
            Promise.race([
                worker.setParameters({
                    tessedit_pageseg_mode: options.numericOnly
                        ? PSM.SINGLE_BLOCK
                        : options.singleLine
                            ? PSM.SINGLE_LINE
                            : PSM.SPARSE_TEXT,

                    tessedit_char_whitelist: options.numericOnly
                        ? "0123456789.,-"
                        : ""
                }),
                workerError
            ]),
            10000,
            "OCR engine configuration timed out."
        );

        console.info("[ChartLens OCR] Recognizing image.");

        const { data } = await withTimeout(
            Promise.race([
                worker.recognize(
                    image,
                    {},
                    {
                        text: true,
                        blocks: true
                    }
                ),
                workerError
            ]),
            60000,
            "Image recognition timed out. Try a smaller or clearer chart image."
        );

        const words: OcrWord[] = [];

        for (const block of data.blocks ?? []) {
            for (const paragraph of block.paragraphs) {
                for (const line of paragraph.lines) {
                    for (const word of line.words) {
                        if (!word.text.trim()) continue;

                        const { x0, y0, x1, y1 } = word.bbox;

                        words.push({
                            text: word.text.trim(),
                            confidence: word.confidence,
                            bbox: { x0, y0, x1, y1 },
                            centerX: (x0 + x1) / 2,
                            centerY: (y0 + y1) / 2,
                        });
                    }
                }
            }
        }

        console.info(
            `[ChartLens OCR] Recognition complete: ${words.length} words.`
        );

        return {
            text: data.text.trim(),
            confidence: data.confidence,
            words,
        };

    } finally {
        session.abandoned = true;

        if (session.worker) {
            try {
                await withTimeout(
                    session.worker.terminate(),
                    5000,
                    "OCR worker cleanup timed out."
                );

                console.info(
                    "[ChartLens OCR] Worker terminated."
                );
            } catch (error) {
                console.warn(
                    "[ChartLens OCR] Worker cleanup failed:",
                    error
                );
            }
        }
    }
}

export async function recognizeUpscaledChartImage(
    canvas: HTMLCanvasElement,
    onProgress?: Parameters<typeof recognizeChartImage>[1]
): Promise<OcrResult> {
    const scale = Math.max(
        1,
        Math.min(
            3,
            2000 / Math.max(canvas.width, canvas.height)
        )
    );

    if (scale === 1) {
        return recognizeChartImage(canvas, onProgress);
    }

    const enlarged = document.createElement("canvas");

    enlarged.width = Math.round(canvas.width * scale);
    enlarged.height = Math.round(canvas.height * scale);

    const context = enlarged.getContext("2d");

    if (!context) {
        throw new Error(
            "Unable to prepare image for recognition."
        );
    }

    context.fillStyle = "#ffffff";

    context.fillRect(
        0,
        0,
        enlarged.width,
        enlarged.height
    );

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";

    context.drawImage(
        canvas,
        0,
        0,
        enlarged.width,
        enlarged.height
    );

    console.log("[ChartLens OCR] Upscaled image", {
        originalWidth: canvas.width,
        originalHeight: canvas.height,
        enlargedWidth: enlarged.width,
        enlargedHeight: enlarged.height
    });

    const result = await recognizeChartImage(
        enlarged,
        onProgress
    );

    const scaleX = enlarged.width / canvas.width;
    const scaleY = enlarged.height / canvas.height;

    return {
        ...result,

        words: result.words.map((word) => ({
            ...word,

            bbox: {
                x0: word.bbox.x0 / scaleX,
                y0: word.bbox.y0 / scaleY,
                x1: word.bbox.x1 / scaleX,
                y1: word.bbox.y1 / scaleY
            },

            centerX: word.centerX / scaleX,
            centerY: word.centerY / scaleY
        }))
    };
}