import { useRef, useState } from "react";
import type { ReactNode } from "react";

import { capturePageImages } from "./pageImageCapture";
import { inspectCapturedImage } from "./imageInspection";

import {
    createChartValueFormatter
} from "./chartDisplay";

import type {
    CapturedPageImage,
    PageImageCapture
} from "./pageImageCapture";

import type {
    ImageReconstructionResult
} from "./imageChartReconstruction";

import type {
    ExtractedChart
} from "./chartExtractor";

type InspectorState =
    | { kind: "idle" }
    | { kind: "locating" }
    | { kind: "selection"; capture: PageImageCapture }
    | { kind: "analyzing" }
    | { kind: "success"; result: ImageReconstructionResult }
    | { kind: "empty"; message: string }
    | { kind: "error"; message: string };

interface ImageInspectorProps {
    renderAudit: (chart: ExtractedChart) => ReactNode;
    showAlternative?: boolean;
    onStart: () => void;
    onFailure: () => void;
}

export default function ImageInspector({
    renderAudit,
    showAlternative = false,
    onStart,
    onFailure,
}: ImageInspectorProps) {
    const [state, setState] = useState<InspectorState>({
        kind: "idle",
    });

    const locked = useRef(false);

    const statusRef = useRef<HTMLParagraphElement>(null);

    const busy =
        state.kind === "locating" ||
        state.kind === "analyzing";

    async function findImages() {
        if (locked.current) return;

        locked.current = true;

        onStart();

        setState({ kind: "locating" });

        try {
            const capture = await capturePageImages();

            if (capture.images.length === 0) {
                setState({
                    kind: "empty",
                    message:
                        "No eligible images found. Scroll until the entire chart image is visible.",
                });

                return;
            }

            setState({
                kind: "selection",
                capture,
            });
        } catch (error) {
            onFailure();

            setState({
                kind: "error",
                message:
                    error instanceof Error
                        ? error.message
                        : "Image capture failed.",
            });
        } finally {
            locked.current = false;
        }
    }

    async function inspectImage(
        image: CapturedPageImage
    ) {
        if (locked.current) return;

        locked.current = true;

        // Preserve a meaningful focus location
        // as the image selection list disappears.
        statusRef.current?.focus();

        onStart();

        setState({ kind: "analyzing" });

        try {
            const result = await inspectCapturedImage(image);

            if (result.charts.length === 0) {
                onFailure();

                setState({
                    kind: "empty",
                    message:
                        "No supported chart could be reconstructed. Try a clearer image with readable axis labels.",
                });

                return;
            }

            setState({
                kind: "success",
                result,
            });
        } catch (error) {
            onFailure();

            setState({
                kind: "error",
                message:
                    error instanceof Error
                        ? error.message
                        : "Image analysis failed.",
            });
        } finally {
            locked.current = false;
        }
    }

    let status = "";

    switch (state.kind) {
        case "locating":
            status = "Finding visible images…";
            break;

        case "selection":
            status = "Choose an image to inspect.";
            break;

        case "analyzing":
            status =
                "Reading and analyzing the chart image…";
            break;

        case "success":
            status =
                state.result.charts.length === 1
                    ? "1 chart reconstructed."
                    : `${state.result.charts.length} charts reconstructed.`;

            break;

        case "error":
            status = "Image inspection failed.";
            break;
    }

    return (
        <section
            className="image-inspector"
            aria-label="Image inspection"
        >
            {showAlternative &&
                state.kind !== "success" && (
                    <p className="image-inspector-or">
                        OR
                    </p>
                )
            }

            {/* Hide inspection controls after success. */}

            {state.kind !== "success" && (
                <div className="inspection-option-row">
                    <h2 className="inspection-option-heading">
                        Inspect a captured image
                    </h2>

                    <button
                        type="button"
                        className="image-finder-button"
                        aria-disabled={busy}
                        onClick={findImages}
                    >
                        {state.kind === "selection"
                            ? "Inspect again"
                            : "Inspect"}
                    </button>
                </div>
            )}

            {/* Persistent, accessible status announcement. */}

            <p
                ref={statusRef}
                tabIndex={-1}
                role="status"
                aria-atomic="true"
                className={
                    state.kind === "success"
                        ? "image-status result-status"
                        : "image-status"
                }
            >
                {status}
            </p>

            <div aria-busy={busy}>

                {/* Image selection state */}

                {state.kind === "selection" && (
                    <>
                        {state.capture.total >
                            state.capture.images.length && (
                                <p className="image-inspector-description">
                                    Showing{" "}
                                    {state.capture.images.length}
                                    {" "}of{" "}
                                    {state.capture.total}
                                    {" "}eligible images.
                                </p>
                            )
                        }

                        <ul className="page-image-list">
                            {state.capture.images.map((image) => (
                                <li key={image.id}>
                                    <button
                                        type="button"
                                        className="image-choice"
                                        onClick={() =>
                                            inspectImage(image)
                                        }
                                    >
                                        <img
                                            src={image.dataUrl}
                                            alt=""
                                        />

                                        <span className="image-choice-information">
                                            <strong>
                                                {image.label}
                                            </strong>

                                            <small>
                                                {image.width} ×{" "}
                                                {image.height} px
                                            </small>
                                        </span>

                                        <span aria-hidden="true">
                                            →
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </>
                )}

                {/* Empty state */}

                {state.kind === "empty" && (
                    <p
                        className="image-inspector-description"
                        role="status"
                    >
                        {state.message}
                    </p>
                )}

                {/* Error state */}

                {state.kind === "error" && (
                    <p
                        className="image-error"
                        role="alert"
                    >
                        {state.message}
                    </p>
                )}

                {/* Successful reconstruction state */}

                {state.kind === "success" && (
                    <>
                        {state.result.charts.map(
                            (estimate, index) => {
                                const valueFormatter =
                                    createChartValueFormatter(
                                        estimate.chart.data.map(
                                            (point) => point.value
                                        )
                                    );

                                return (
                                    <article
                                        className="chart-report image-report"
                                        key={index}
                                    >
                                        <header className="report-header">
                                            <h2>
                                                {estimate.chart.title}
                                            </h2>
                                        </header>

                                        {estimate.calibration
                                            .baselineSource ===
                                            "recognized" ? (
                                                renderAudit(
                                                    estimate.chart
                                                )
                                            ) : (
                                                <div className="image-uncertain">
                                                    <h3>
                                                        Baseline not confirmed
                                                    </h3>

                                                    <p>
                                                        Estimated vertical axis start:{" "}
                                                        <strong>
                                                            {estimate.chart.axisMin}
                                                        </strong>
                                                    </p>

                                                    <p className="image-inspector-description">
                                                        The bottom axis label could not be read.
                                                        A definitive baseline check is unavailable.
                                                    </p>

                                                    <dl className="image-estimates">
                                                        {estimate.chart.data.map(
                                                            (point) => (
                                                                <div key={point.label}>
                                                                    <dt>
                                                                        {point.label}
                                                                    </dt>

                                                                    <dd>
                                                                        ≈{" "}
                                                                        {valueFormatter.format(
                                                                            point.value
                                                                        )}
                                                                    </dd>
                                                                </div>
                                                            )
                                                        )}
                                                    </dl>
                                                </div>
                                            )
                                        }
                                    </article>
                                );
                            }
                        )}

                        {state.result.rejected.length > 0 && (
                            <p className="image-inspector-description">
                                Some chart regions could not be reliably interpreted.
                            </p>
                        )}
                    </>
                )}

            </div>
        </section>
    );
}