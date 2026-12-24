/// <reference types="chrome" />

import { useState, useRef, useEffect } from "react";

import {
    extractSvgBarCharts,
    type ExtractedChart
} from "./chartExtractor";

import { auditChart } from "./chartAuditor";
import ChartAudit from "./ChartAudit";
import ImageInspector from "./ImageInspector";

type ScanState =
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "success"; charts: ExtractedChart[] }
    | { kind: "empty" }
    | { kind: "error"; message: string };

type InspectionMode = "home" | "scan" | "image";

export default function App() {
    const [sessionKey, setSessionKey] = useState(0);

    return (
        <ChartLensSession
            key={sessionKey}
            onBack={() => setSessionKey((key) => key + 1)}
            restoreFocus={sessionKey > 0}
        />
    );
}

function ChartLensSession({
    onBack,
    restoreFocus,
}: {
    onBack: () => void;
    restoreFocus: boolean;
}) {
    const [state, setState] = useState<ScanState>({
        kind: "idle"
    });

    const [inspectionMode, setInspectionMode] =
        useState<InspectionMode>("home");

    const [imageFailed, setImageFailed] = useState(false);

    const scanLock = useRef(false);
    const scanButtonRef = useRef<HTMLButtonElement>(null);
    const backButtonRef = useRef<HTMLButtonElement>(null);

    const isLoading = state.kind === "loading";

    const scanFailed =
        state.kind === "empty" ||
        state.kind === "error";

    const showImageInspector =
        inspectionMode !== "scan" || scanFailed;

    const charts =
        state.kind === "success" ? state.charts : [];

    const findingCount = charts.reduce(
        (total, chart) =>
            total + auditChart(chart).findings.length,
        0
    );

    const chartCountText =
        `${charts.length} ${
            charts.length === 1 ? "chart" : "charts"
        } found`;

    const findingCountText =
        `${findingCount} ${
            findingCount === 1 ? "finding" : "findings"
        }`;

    const announcement =
        state.kind === "loading"
            ? "Analyzing charts."
            : state.kind === "success"
                ? `${chartCountText}. ${findingCountText}.`
                : state.kind === "empty"
                    ? "No supported charts found."
                    : "";

    // Restore keyboard focus when entering the scan workflow
    // or returning to the main screen.
    useEffect(() => {
        if (inspectionMode === "scan") {
            backButtonRef.current?.focus();
        } else if (
            inspectionMode === "home" && restoreFocus
        ) {
            scanButtonRef.current?.focus();
        }
    }, [inspectionMode, restoreFocus]);

    /* =========================================
       SVG chart scanning
       ========================================= */

    async function scanPage() {
        // Prevent duplicate scans.
        if (scanLock.current) return;

        scanLock.current = true;

        setInspectionMode("scan");
        setImageFailed(false);
        setState({ kind: "loading" });

        try {
            if (
                typeof chrome === "undefined" ||
                !chrome.tabs?.query ||
                !chrome.scripting?.executeScript
            ) {
                setState({
                    kind: "error",
                    message:
                        "Open ChartLens from the Chrome extension toolbar."
                });

                return;
            }

            const [tab] = await chrome.tabs.query({
                active: true,
                currentWindow: true
            });

            if (typeof tab?.id !== "number") {
                setState({
                    kind: "error",
                    message:
                        "No active browser tab was found. Open a webpage and try again."
                });

                return;
            }

            if (
                tab.url &&
                !/^https?:\/\//i.test(tab.url)
            ) {
                setState({
                    kind: "error",
                    message:
                        "This browser page cannot be scanned. Open a regular webpage and try again."
                });

                return;
            }

            const results =
                await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    func: extractSvgBarCharts
                });

            const detected = results[0]?.result;

            if (!Array.isArray(detected)) {
                setState({
                    kind: "error",
                    message:
                        "The scan returned an unexpected result. Reload the webpage and try again."
                });

                return;
            }

            if (detected.length === 0) {
                setState({ kind: "empty" });
            } else {
                setState({
                    kind: "success",
                    charts: detected
                });
            }

        } catch (error) {
            console.error("ChartLens scan failed:", error);

            setState({
                kind: "error",
                message:
                    "ChartLens could not access this page. Reload it or try another webpage."
            });

        } finally {
            scanLock.current = false;
        }
    }

    /* =========================================
       Reusable scan option
       ========================================= */

    const scanOption = (
        <section className="inspection-option-row">
            <h2 className="inspection-option-heading">
                Scan the current webpage
            </h2>

          <button
            ref={scanButtonRef}
            type="button"
            className="scan-button"
            onClick={scanPage}
            aria-disabled={isLoading}
            aria-controls="scan-results"
          >
            Scan page
          </button>
        </section>
      );

    /* =========================================
       Extension interface
       ========================================= */

    return (
        <>
            <header className="app-header">
                <div className="brand-bar">
                    <h1 className="wordmark">
                        chartlens
                    </h1>
                </div>

                <p className="app-description">
                    Understand the data behind the chart.
                </p>
            </header>

            <main>

                {/* Screen reader announcements */}
                <p
                    className="sr-only"
                    role="status"
                    aria-atomic="true"
                >
                    {announcement}
                </p>

                {/* Back to the main inspection screen */}
                {inspectionMode !== "home" && (
                    <button
                        ref={backButtonRef}
                        type="button"
                        className="inspection-back"
                        aria-label="Back to main menu"
                        onClick={onBack}
                    >
                        <span aria-hidden="true">←</span>
                        Back
                    </button>
                )}

                {/* Main screen or active scan workflow */}
                {inspectionMode === "home" && scanOption}

                {/* SVG scanning results */}
                <div
                    id="scan-results"
                    aria-busy={isLoading}
                    hidden={inspectionMode !== "scan"}
                >

                    {/* Error state */}
                    <div role="alert">
                        {state.kind === "error" && (
                            <div className="scan-state scan-error">
                                <h2>Unable to scan.</h2>
                                <p>{state.message}</p>
                            </div>
                        )}
                    </div>

                    {/* Loading state */}
                    {state.kind === "loading" && (
                        <div className="scan-state">
                            <h2>
                                <span
                                  className="scan-spinner"
                                  aria-hidden="true"
                                />
                                Analyzing charts…
                            </h2>

                            <p>
                                Extracting values and evaluating
                                visual proportions.
                            </p>
                        </div>
                    )}

                    {/* Empty state */}
                    {state.kind === "empty" && (
                        <div className="scan-state">
                            <h2>No supported charts found.</h2>

                            <p>
                                ChartLens currently supports simple
                                SVG bar charts. Other chart formats
                                may not be recognized yet.
                            </p>
                        </div>
                    )}

                    {/* Success state */}
                    {state.kind === "success" && (
                        <>
                            <div className="result-summary has-results">
                                <p className="result-status">
                                    {chartCountText}
                                </p>

                                <span
                                    className={`finding-count ${
                                        findingCount > 0
                                            ? "has-findings"
                                            : ""
                                    }`}
                                >
                                    {findingCountText}
                                </span>
                            </div>

                            {charts.map((chart, index) => (
                                <article
                                    key={index}
                                    className="chart-report"
                                    aria-labelledby={`chart-title-${index}`}
                                >
                                    <header className="report-header">
                                        <h2 id={`chart-title-${index}`}>
                                            {chart.title}
                                        </h2>

                                    </header>

                                    <ChartAudit chart={chart} />
                                </article>
                            ))}
                        </>
                    )}
                </div>

                {/* Main screen, image workflow, or scan fallback */}
                {showImageInspector && (
                    <ImageInspector
                        showAlternative={inspectionMode === "home"}
                        renderAudit={(chart) => (
                            <ChartAudit chart={chart} />
                        )}
                        onStart={() => {
                            setInspectionMode("image");
                            setImageFailed(false);
                            setState({ kind: "idle" });
                        }}
                        onFailure={() => {
                            setImageFailed(true);
                        }}
                    />
                )}

                {/* Offer SVG scanning if image inspection fails */}
                {inspectionMode === "image" &&
                    imageFailed &&
                    scanOption}

            </main>
        </>
    );
}