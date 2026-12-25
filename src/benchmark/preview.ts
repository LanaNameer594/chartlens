import {
    benchmarkDataset
} from "./dataset";

import {
    generateBenchmarkSvg,
    generateBenchmarkRaster
} from "./chartGenerator";

const select =
    document.querySelector<HTMLSelectElement>(
        "#case-select"
    );

const preview =
    document.querySelector<HTMLDivElement>(
        "#preview"
    );

const status =
    document.querySelector<HTMLParagraphElement>(
        "#status"
    );

const groundTruth =
    document.querySelector<HTMLPreElement>(
        "#ground-truth"
    );

if (!select || !preview || !status || !groundTruth) {
    throw new Error(
        "Benchmark preview elements are missing."
    );
}

// Populate the case selector.
for (const testCase of benchmarkDataset) {
    const option = document.createElement("option");

    option.value = testCase.id;

    option.textContent =
        `${testCase.id} — ${testCase.title}`;

    select.appendChild(option);
}

let renderVersion = 0;

async function renderSelectedCase() {
    const version = ++renderVersion;

    const testCase = benchmarkDataset.find(
        (item) => item.id === select!.value
    );

    if (!testCase) {
        return;
    }

    status!.textContent = "Rendering chart…";

    preview!.replaceChildren();

    groundTruth!.textContent = "";

    try {
        const generated =
            testCase.mode === "image"
                ? await generateBenchmarkRaster(testCase)
                : generateBenchmarkSvg(testCase);

        // Ignore stale results when the selection changes.
        if (version !== renderVersion) {
            return;
        }

        if (
                "dataUrl" in generated &&
                typeof generated.dataUrl === "string"
            ) {
            const image = document.createElement("img");

            image.src = generated.dataUrl;
            image.alt = testCase.title;

            image.width = generated.width;
            image.height = generated.height;

            preview!.appendChild(image);
        } else {
            preview!.innerHTML = generated.svg;
        }

        status!.textContent =
            `${testCase.mode.toUpperCase()} · ` +
            `${generated.width} × ${generated.height} px · ` +
            `${testCase.split}`;

        groundTruth!.textContent = JSON.stringify(
            {
                id: testCase.id,
                expectedAudit: testCase.expectedAudit,
                groundTruth: testCase.groundTruth,
                geometry: generated.bars,
                style: testCase.style
            },
            null,
            4
        );
    } catch (error) {
        if (version !== renderVersion) {
            return;
        }

        status!.textContent =
            error instanceof Error
                ? error.message
                : "Unable to render benchmark chart.";
    }
}

select.addEventListener(
    "change",
    () => {
        void renderSelectedCase();
    }
);

void renderSelectedCase();