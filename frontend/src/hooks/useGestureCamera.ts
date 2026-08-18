import { useCallback, useEffect, useRef, useState } from "react";
import type { Rating } from "../types";

export type CameraStatus = "idle" | "requesting" | "loadingModel" | "active" | "error";

interface GestureResult {
  type: "ready" | "result" | "frameComplete" | "error";
  gesture?: string;
  score?: number;
  message?: string;
}

export function useGestureCamera(
  enabled: boolean,
  onGesture: (rating: Rating, confidence: number) => void,
) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const busyRef = useRef(false);
  const enabledRef = useRef(enabled);
  const callbackRef = useRef(onGesture);
  const cooldownRef = useRef(0);
  const stableRef = useRef({ gesture: "", count: 0, seenAt: 0 });
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [detected, setDetected] = useState<{ label: string; score: number } | null>(null);

  useEffect(() => {
    callbackRef.current = onGesture;
  }, [onGesture]);

  const handleResult = useCallback((gesture: string, score: number) => {
    const label = gesture === "Thumb_Up" ? "Daumen hoch" : gesture === "Thumb_Down" ? "Daumen runter" : "";
    setDetected(label ? { label, score } : null);
    if (!enabledRef.current || !label || score < 0.65 || Date.now() < cooldownRef.current) {
      stableRef.current = { gesture: "", count: 0, seenAt: 0 };
      return;
    }
    const previous = stableRef.current;
    const continuous = previous.gesture === gesture && Date.now() - previous.seenAt < 500;
    const count = continuous ? previous.count + 1 : 1;
    stableRef.current = { gesture, count, seenAt: Date.now() };
    if (count >= 3) {
      cooldownRef.current = Date.now() + 1800;
      stableRef.current = { gesture: "", count: 0, seenAt: 0 };
      callbackRef.current(gesture === "Thumb_Up" ? "up" : "down", score);
    }
  }, []);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Kamera wird von diesem Browser nicht unterstützt.");
      setStatus("error");
      return;
    }
    setStatus("requesting");
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 960 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setStatus("loadingModel");
      // This static classic worker behaves identically in Vite development and
      // in the production image. It loads only same-origin MediaPipe assets.
      const worker = new Worker("/workers/gesture.worker.js");
      workerRef.current = worker;
      const reportWorkerError = (message: string) => {
        console.error("[gesture-worker]", message);
        setError("Gestenerkennung nicht verfügbar – die Tasten funktionieren weiterhin.");
        setStatus("error");
        busyRef.current = false;
      };
      worker.onmessage = (event: MessageEvent<GestureResult>) => {
        const data = event.data;
        if (data.type === "ready") setStatus("active");
        if (data.type === "frameComplete") busyRef.current = false;
        if (data.type === "result") handleResult(data.gesture ?? "None", data.score ?? 0);
        if (data.type === "error") {
          reportWorkerError(data.message ?? "Unbekannter Fehler im Gesten-Worker");
        }
      };
      worker.onerror = (event) => {
        reportWorkerError(event.message || "Der Gesten-Worker konnte nicht geladen werden.");
      };
      worker.onmessageerror = () => {
        reportWorkerError("Der Gesten-Worker hat eine ungültige Nachricht gesendet.");
      };
      worker.postMessage({ type: "init" });
    } catch {
      setError("Kein Kamerazugriff. Du kannst mit den Tasten weiterbewerten.");
      setStatus("error");
    }
  }, [handleResult]);

  useEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) stableRef.current = { gesture: "", count: 0, seenAt: 0 };
  }, [enabled]);

  useEffect(() => {
    if (status !== "active") return;
    let frameId = 0;
    let lastFrame = 0;
    const capture = async (timestamp: number) => {
      frameId = requestAnimationFrame(capture);
      const video = videoRef.current;
      const worker = workerRef.current;
      if (!enabledRef.current || !video || !worker || busyRef.current || timestamp - lastFrame < 125) return;
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      busyRef.current = true;
      lastFrame = timestamp;
      try {
        const image = await createImageBitmap(video);
        worker.postMessage({ type: "frame", image }, [image]);
      } catch {
        busyRef.current = false;
      }
    };
    frameId = requestAnimationFrame(capture);
    return () => cancelAnimationFrame(frameId);
  }, [status]);

  useEffect(
    () => () => {
      workerRef.current?.terminate();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  return { videoRef, status, error, detected, start };
}
