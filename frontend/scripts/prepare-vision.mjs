import { createHash } from "node:crypto";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const wasmSource = resolve(root, "node_modules/@mediapipe/tasks-vision/wasm");
const wasmTarget = resolve(root, "public/mediapipe/wasm");
const bundleSource = resolve(root, "node_modules/@mediapipe/tasks-vision/vision_bundle.js");
const bundleTarget = resolve(root, "public/mediapipe/vision_bundle.js");
const modelTarget = resolve(root, "public/models/gesture_recognizer.task");
const modelUrl = "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";

await mkdir(wasmTarget, { recursive: true });
await cp(wasmSource, wasmTarget, { recursive: true, force: true });
await cp(bundleSource, bundleTarget, { force: true });
await mkdir(dirname(modelTarget), { recursive: true });

let model;
try {
  model = await readFile(modelTarget);
} catch {
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error(`Model download failed: ${response.status}`);
  model = Buffer.from(await response.arrayBuffer());
  await writeFile(modelTarget, model);
}

const digest = createHash("sha256").update(model).digest("hex");
await writeFile(resolve(root, "public/models/SHA256SUMS"), `${digest}  gesture_recognizer.task\n`);
