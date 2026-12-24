import { mkdir, copyFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const modules = path.join(root, "node_modules");
const output = path.join(root, "public", "ocr");

const coreOutput = path.join(output, "core");
const langOutput = path.join(output, "lang");

await mkdir(coreOutput, { recursive: true });
await mkdir(langOutput, { recursive: true });

// Copy the OCR worker.
await copyFile(
  path.join(modules, "tesseract.js", "dist", "worker.min.js"),
  path.join(output, "worker.min.js")
);

// Copy the WebAssembly engine files.
const coreSource = path.join(modules, "tesseract.js-core");
const coreFiles = await readdir(coreSource);

const wasmFiles = coreFiles.filter((file) =>
  /^tesseract-core.*\.wasm(?:\.js)?$/.test(file)
);

if (wasmFiles.length === 0) {
  throw new Error("Tesseract WebAssembly files were not found.");
}

for (const file of wasmFiles) {
  await copyFile(
    path.join(coreSource, file),
    path.join(coreOutput, file)
  );
}

// Copy the English language model.
await copyFile(
  path.join(
    modules,
    "@tesseract.js-data",
    "eng",
    "4.0.0_best_int",
    "eng.traineddata.gz"
  ),
  path.join(langOutput, "eng.traineddata.gz")
);

console.log("OCR assets prepared successfully.");