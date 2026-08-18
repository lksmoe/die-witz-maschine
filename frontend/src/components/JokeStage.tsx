import type { JokeToken } from "../types";

interface JokeStageProps {
  category: string;
  tokens: JokeToken[];
  phase: string;
  isPaused: boolean;
  reaction: string | null;
  reason: string;
}

export function JokeStage({ category, tokens, phase, isPaused, reaction, reason }: JokeStageProps) {
  const punchlineIndexes = tokens.flatMap((token, index) => (token.phase === "punchline" && token.text.trim() ? [index] : []));
  const highlightIndex = punchlineIndexes.at(-2) ?? punchlineIndexes.at(-1);
  const status =
    phase === "streaming"
      ? isPaused
        ? "Dramatische Pause …"
        : "Witz wird erzählt …"
      : phase === "awaitingRating"
        ? "Deine Bewertung ist freigeschaltet."
        : phase === "submitting"
          ? "Geschmack wird neu berechnet …"
          : phase === "perfect"
            ? "Perfekter Witz gefunden."
            : reaction ?? "Das Modell lernt aus jeder Reaktion.";

  return (
    <section className={`joke-stage ${phase === "perfect" ? "is-perfect" : ""}`} aria-labelledby="joke-heading">
      <div className="category-block">
        <span>Kategorie</span>
        <strong>{category}</strong>
      </div>
      <p id="joke-heading" className="joke-copy" aria-live="polite" aria-atomic="false">
        {tokens.length ? (
          tokens.map((token, index) => (
            <span
              // Sequence is stable for the lifetime of one streamed joke.
              key={index}
              className={index === highlightIndex ? "joke-highlight" : token.phase === "punchline" ? "joke-punchline" : undefined}
            >
              {token.text}
            </span>
          ))
        ) : (
          <span className="joke-placeholder">Humor wird kalibriert …</span>
        )}
        {phase === "streaming" ? <span className="typing-cursor" aria-hidden="true" /> : null}
      </p>
      <div className="narration-status">
        <span className={`waveform ${phase === "streaming" ? "is-active" : ""}`} aria-hidden="true">
          {Array.from({ length: 13 }, (_, index) => <i key={index} />)}
        </span>
        <strong role="status">{status}</strong>
      </div>
      {reason ? <p className="selection-reason">Warum dieser Witz: {reason}</p> : null}
    </section>
  );
}

