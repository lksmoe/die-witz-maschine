export type Rating = "up" | "down";
export type RatingSource = "gesture" | "button" | "keyboard";

export interface AttemptSummary {
  id: string;
  roundNumber: number;
  jokeId: string;
  category: string;
  state: string;
  rating: Rating | null;
  selectionReason: string;
  reaction: string | null;
  fullText: string | null;
}

export interface SessionState {
  id: string;
  roundNumber: number;
  convergence: number;
  perfectReached: boolean;
  downvoteStreak: number;
  tasteProfile: string[];
  attempts: AttemptSummary[];
  currentAttempt: AttemptSummary | null;
}

export interface RatingResponse {
  attemptId: string;
  convergence: number;
  perfectReached: boolean;
  downvoteStreak: number;
  tasteProfile: string[];
  reaction: string;
}

export type StreamEvent =
  | {
      type: "selection";
      attemptId: string;
      roundNumber: number;
      jokeId: string;
      category: string;
      reason: string;
    }
  | { type: "word"; text: string; sequence: number; phase: "setup" | "punchline" }
  | { type: "pause"; durationMs: number }
  | { type: "complete"; attemptId: string };

export interface JokeToken {
  text: string;
  phase: "setup" | "punchline";
}

