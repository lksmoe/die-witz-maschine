import type { AttemptSummary } from "../types";

interface ProgressPanelProps {
  progress: number;
  round: number;
  attempts: AttemptSummary[];
  tasteProfile: string[];
  category: string;
}

export function ProgressPanel({ progress, round, attempts, tasteProfile, category }: ProgressPanelProps) {
  const perfectReached = progress === 100;
  const recent = attempts.slice(-3);
  const nodes = [
    { number: 0, label: "Start", detail: "Kalibrierung", tone: "start" },
    ...recent.map((attempt) => ({
      number: attempt.roundNumber,
      label: `Runde ${String(attempt.roundNumber).padStart(2, "0")}`,
      detail: attempt.rating === "up" ? "Treffer" : "Flach gelandet",
      tone: attempt.rating === "up" ? "up" : "down",
    })),
    ...(perfectReached
      ? []
      : [{ number: round, label: `Runde ${String(round).padStart(2, "0")}`, detail: "Auf Kurs", tone: "current" }]),
  ].slice(-5);

  return (
    <section className="progress-panel" aria-labelledby="progress-title">
      <div className="progress-heading">
        <div>
          <h2 id="progress-title">AUF DEM WEG ZUM PERFEKTEN WITZ</h2>
          <p>{tasteProfile.length ? `Geschmack erkannt: ${tasteProfile.join(" · ")}` : "Noch offen – jede Reaktion schärft das Modell."}</p>
        </div>
        <div className="progress-number" aria-label={`${progress} Prozent Konvergenz`}>
          <strong>{progress}%</strong>
          <span style={{ "--progress": `${progress * 3.6}deg` } as React.CSSProperties} />
        </div>
      </div>
      <div className="progress-track" style={{ "--track-progress": `${Math.max(3, progress)}%` } as React.CSSProperties}>
        <div className="track-base" />
        <div className="track-fill" />
        <div className="progress-nodes">
          {nodes.map((node, index) => (
            <div className={`progress-node tone-${node.tone}`} key={`${node.number}-${index}`}>
              <span className="node-circle">{node.number === 0 ? "" : String(node.number).padStart(2, "0")}</span>
              <strong>{node.label}</strong>
              <small>{node.detail}</small>
              {node.tone === "current" ? <em>{category}</em> : null}
            </div>
          ))}
          <div className={`progress-node tone-target ${perfectReached ? "is-reached" : ""}`}>
            <span className="node-circle">★</span>
            <strong>{perfectReached ? "Perfekter Witz" : "Fast perfekt"}</strong>
            <small>{perfectReached ? "Gefunden" : "100%"}</small>
          </div>
        </div>
      </div>
    </section>
  );
}
