import type { RefObject } from "react";
import type { CameraStatus } from "../hooks/useGestureCamera";
import type { Rating } from "../types";
import { LockIcon } from "./Icons";

interface CameraPanelProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  status: CameraStatus;
  error: string | null;
  detected: { label: string; score: number } | null;
  ratingEnabled: boolean;
  onStart: () => void;
  onRate: (rating: Rating) => void;
}

export function CameraPanel({
  videoRef,
  status,
  error,
  detected,
  ratingEnabled,
  onStart,
  onRate,
}: CameraPanelProps) {
  const statusCopy = {
    idle: "Kamera bereit",
    requesting: "Berechtigung …",
    loadingModel: "Modell lädt …",
    active: "Kamera aktiv",
    error: "Manuelle Bewertung",
  }[status];

  return (
    <section className="camera-panel" aria-labelledby="camera-title">
      <div className="panel-heading">
        <h2 id="camera-title">DEINE REAKTION</h2>
        <span className={`camera-status status-${status}`}>
          <i aria-hidden="true" /> {statusCopy}
        </span>
      </div>
      <div className="camera-viewport">
        <video ref={videoRef} muted playsInline aria-label="Lokaler Kamera-Feed" />
        {status === "idle" || status === "requesting" || status === "loadingModel" ? (
          <div className="camera-silhouette" aria-hidden="true">
            <span className="head" />
            <span className="shoulders" />
          </div>
        ) : null}
        <div className="face-guide" aria-hidden="true"><i /><i /><i /><i /></div>
        {status === "idle" ? (
          <button className="camera-start" type="button" onClick={onStart}>
            Kamera starten
          </button>
        ) : null}
        {detected && ratingEnabled ? (
          <div className="gesture-detected" aria-live="polite">
            {detected.label} · {Math.round(detected.score * 100)}%
          </div>
        ) : null}
      </div>
      <div className={`rating-console ${ratingEnabled ? "is-enabled" : "is-locked"}`}>
        <div className="rating-instruction">
          <LockIcon />
          <span>
            <strong>Daumen hoch oder runter</strong>
            <small>{ratingEnabled ? "Geste halten oder Tasten nutzen." : "Bewertung erst nach Ende des Witzes."}</small>
          </span>
        </div>
        <div className="rating-buttons">
          <button type="button" disabled={!ratingEnabled} onClick={() => onRate("down")} aria-keyshortcuts="ArrowDown">
            <span aria-hidden="true">↓</span> Noch nicht
          </button>
          <button type="button" disabled={!ratingEnabled} onClick={() => onRate("up")} aria-keyshortcuts="ArrowUp">
            <span aria-hidden="true">↑</span> Gefällt mir
          </button>
        </div>
      </div>
      <p className="privacy-note">Alles bleibt hier: Kamerabilder verlassen nie deinen Browser.</p>
      {error ? <p className="camera-error" role="status">{error}</p> : null}
    </section>
  );
}

