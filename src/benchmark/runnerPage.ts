import {
    getBenchmarkCases,
    type BenchmarkSplit,
    type BenchmarkMode
} from "./dataset";

import {
    runBenchmarkCase,
    type BenchmarkCaseResult
} from "./runner";

const splitInput =
    document.querySelector<HTMLSelectElement>("#split")!;

const modeInput =
    document.querySelector<HTMLSelectElement>("#mode")!;

const runButton =
    document.querySelector<HTMLButtonElement>("#run")!;

const exportButton =
    document.querySelector<HTMLButtonElement>("#export")!;

const status =
    document.querySelector<HTMLParagraphElement>("#status")!;

const progress =
    document.querySelector<HTMLProgressElement>("#progress")!;

const results =
    document.querySelector<HTMLPreElement>("#results")!;

const chartHost =
    document.querySelector<HTMLElement>("#chart-host")!;

let exportedJson: string | null = null;
let exportFilename = "";

function formatMetric(
    value: number | null,
    decimals = 2
): string {
    return value === null
        ? "N/A"
        : value.toFixed(decimals);
}

function formatResult(
    result: BenchmarkCaseResult
): string {
    const outcome = result.correct
        ? "CORRECT"
        : "INCORRECT";

    const lines = [
        `${result.id} — ${result.title}`,
        `  Expected: ${result.expectedAudit}`,
        `  Observed: ${result.observedAudit}`,
        `  Outcome: ${outcome}`,
        `  Runtime: ${formatMetric(result.runtimeMs / 1000)}s`
    ];

    if (result.detection) {
        lines.push(
            `  Bars: ${result.detection.truePositives}/${result.detection.expected} matched`,
            `  Detection F1: ${formatMetric(result.detection.f1)}`
        );
    }

    if (result.values) {
        lines.push(
            `  Labels: ${result.values.matchedLabels}/${result.values.expectedLabels}`,
            `  MAE: ${formatMetric(result.values.mae)}`,
            `  MAPE: ${formatMetric(result.values.mape)}%`
        );
    }

    if (result.exaggerationErrorPercent !== null) {
        lines.push(
            `  Exaggeration error: ${formatMetric(result.exaggerationErrorPercent)}%`
        );
    }

    for (const reason of result.rejectionReasons) {
        lines.push(`  Rejection: ${reason}`);
    }

    if (result.error) {
        lines.push(`  Error: ${result.error}`);
    }

    return lines.join("\n");
}

async function runBenchmark() {
    runButton.disabled = true;
    exportButton.disabled = true;

    splitInput.disabled = true;
    modeInput.disabled = true;

    exportedJson = null;

    const split =
        splitInput.value as BenchmarkSplit;

    const mode =
        modeInput.value as BenchmarkMode | "all";

    const cases = getBenchmarkCases(
        split,
        mode === "all" ? undefined : mode
    );

    const completed: BenchmarkCaseResult[] = [];

    const startedAt = new Date().toISOString();

    results.textContent = "";

    progress.max = Math.max(1, cases.length);
    progress.value = 0;

    try {
        // Run sequentially to avoid competing OCR workers.
        for (let index = 0; index < cases.length; index++) {
            const testCase = cases[index];

            status.textContent =
                `Running ${index + 1} of ${cases.length}: ` +
                testCase.title;

            const result = await runBenchmarkCase(
                testCase,
                chartHost
            );

            completed.push(result);

            results.textContent +=
                formatResult(result) + "\n\n";

            progress.value = index + 1;
        }

        const correct = completed.filter(
            result => result.correct
        ).length;

        const accuracy =
            completed.length > 0
                ? correct / completed.length * 100
                : 0;

        status.textContent =
            `Completed ${completed.length} cases. ` +
            `${correct} correct (${accuracy.toFixed(1)}%).`;

        console.table(
            completed.map(result => ({
                id: result.id,
                mode: result.mode,
                expected: result.expectedAudit,
                observed: result.observedAudit,
                correct: result.correct,
                labels: result.values?.matchedLabels,
                mae: result.values?.mae,
                mape: result.values?.mape,
                runtimeMs: Math.round(result.runtimeMs)
            }))
        );

        exportedJson = JSON.stringify(
            {
                protocolVersion: 1,
                startedAt,
                completedAt: new Date().toISOString(),

                split,
                mode,

                environment: {
                    userAgent: navigator.userAgent,
                    viewportWidth: window.innerWidth,
                    viewportHeight: window.innerHeight,
                    devicePixelRatio: window.devicePixelRatio
                },

                totalCases: completed.length,
                correctCases: correct,
                auditAccuracy: accuracy,

                results: completed
            },
            null,
            4
        );

        exportFilename =
            `chartlens-benchmark-${split}-${mode}.json`;

        exportButton.disabled = false;
    } catch (error) {
        status.textContent =
            error instanceof Error
                ? `Benchmark failed: ${error.message}`
                : "Benchmark failed.";

        console.error(error);
    } finally {
        runButton.disabled = false;
        splitInput.disabled = false;
        modeInput.disabled = false;
    }
}

function exportResults() {
    if (!exportedJson) {
        return;
    }

    const blob = new Blob(
        [exportedJson],
        {
            type: "application/json"
        }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;
    link.download = exportFilename;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => {
        URL.revokeObjectURL(url);
    }, 1000);
}

runButton.addEventListener("click", () => {
    void runBenchmark();
});

exportButton.addEventListener(
    "click",
    exportResults
);