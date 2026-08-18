importScripts("/mediapipe/vision_bundle.js");

const { FilesetResolver, GestureRecognizer } = self.Vision;
let recognizer = null;

self.onmessage = async (event) => {
  if (event.data.type === "init") {
    try {
      const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
      recognizer = await GestureRecognizer.createFromOptions(vision, {
        baseOptions: { modelAssetPath: "/models/gesture_recognizer.task" },
        runningMode: "IMAGE",
        numHands: 1,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.5,
      });
      self.postMessage({ type: "ready" });
    } catch (error) {
      self.postMessage({
        type: "error",
        message: error instanceof Error ? error.message : "Modellfehler",
      });
    }
    return;
  }

  if (event.data.type === "frame" && event.data.image && recognizer) {
    const image = event.data.image;
    try {
      const result = recognizer.recognize(image);
      const category = result.gestures[0]?.[0];
      self.postMessage({
        type: "result",
        gesture: category?.categoryName ?? "None",
        score: category?.score ?? 0,
      });
    } catch (error) {
      self.postMessage({
        type: "error",
        message: error instanceof Error ? error.message : "Erkennungsfehler",
      });
    } finally {
      image.close();
      self.postMessage({ type: "frameComplete" });
    }
  }
};
