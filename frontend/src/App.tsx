import { useCallback, useEffect } from "react";
import { CameraPanel } from "./components/CameraPanel";
import { Header } from "./components/Header";
import { InfoIcon } from "./components/Icons";
import { JokeStage } from "./components/JokeStage";
import { ProgressPanel } from "./components/ProgressPanel";
import { useGestureCamera } from "./hooks/useGestureCamera";
import { useJokeMachine } from "./hooks/useJokeMachine";
import type { Rating } from "./types";

export default function App() {
  const { state, rate, reset, retry } = useJokeMachine();
  const ratingEnabled = state.phase === "awaitingRating";
  const gestureRating = useCallback(
    (rating: Rating, confidence: number) => void rate(rating, "gesture", confidence),
    [rate],
  );
  const camera = useGestureCamera(ratingEnabled, gestureRating);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!ratingEnabled || event.repeat) return;
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        void rate(event.key === "ArrowUp" ? "up" : "down", "keyboard");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [rate, ratingEnabled]);

  if (state.phase === "error") {
    return (
      <main className="fatal-state">
        <div>
          <span>500-ish</span>
          <h1>Die Pointe ist im Netzwerk stecken geblieben.</h1>
          <p>{state.error}</p>
          <button type="button" onClick={() => void retry()}>Noch mal versuchen</button>
        </div>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <Header round={state.roundNumber} onReset={() => void reset()} />
      <div className="primary-grid">
        <JokeStage
          category={state.category}
          tokens={state.tokens}
          phase={state.phase}
          isPaused={state.isPaused}
          reaction={state.reaction}
          reason={state.reason}
        />
        <CameraPanel
          videoRef={camera.videoRef}
          status={camera.status}
          error={camera.error}
          detected={camera.detected}
          ratingEnabled={ratingEnabled}
          onStart={() => void camera.start()}
          onRate={(rating) => void rate(rating, "button")}
        />
      </div>
      <ProgressPanel
        progress={state.session?.convergence ?? 0}
        round={state.roundNumber}
        attempts={state.session?.attempts ?? []}
        tasteProfile={state.session?.tasteProfile ?? []}
        category={state.category}
      />
      <footer className="app-footer">
        <InfoIcon />
        Dein Feedback trainiert unsere KI, bessere Witze zu machen. Bleib ehrlich – selbst gnadenlos ehrlich.
      </footer>
    </main>
  );
}

