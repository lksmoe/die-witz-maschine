import type { JokeToken, RatingResponse, SessionState, StreamEvent } from "./types";

export type Phase = "loading" | "streaming" | "awaitingRating" | "submitting" | "reaction" | "perfect" | "error";

export interface MachineState {
  phase: Phase;
  session: SessionState | null;
  attemptId: string | null;
  roundNumber: number;
  category: string;
  reason: string;
  tokens: JokeToken[];
  reaction: string | null;
  error: string | null;
  isPaused: boolean;
}

export const initialMachineState: MachineState = {
  phase: "loading",
  session: null,
  attemptId: null,
  roundNumber: 1,
  category: "Kalibrierung",
  reason: "",
  tokens: [],
  reaction: null,
  error: null,
  isPaused: false,
};

export type MachineAction =
  | { type: "SESSION_READY"; session: SessionState }
  | { type: "RESTORE_AWAITING"; session: SessionState }
  | { type: "STREAM_START" }
  | { type: "STREAM_EVENT"; event: StreamEvent }
  | { type: "RATING_START" }
  | { type: "RATING_SUCCESS"; result: RatingResponse }
  | { type: "NEXT_ROUND" }
  | { type: "ERROR"; message: string }
  | { type: "RESET" };

export function machineReducer(state: MachineState, action: MachineAction): MachineState {
  switch (action.type) {
    case "SESSION_READY":
      return {
        ...state,
        session: action.session,
        roundNumber: action.session.roundNumber,
        phase: action.session.perfectReached ? "perfect" : state.phase,
      };
    case "RESTORE_AWAITING": {
      const attempt = action.session.currentAttempt;
      const text = attempt?.fullText ?? "";
      return {
        ...state,
        session: action.session,
        attemptId: attempt?.id ?? null,
        roundNumber: attempt?.roundNumber ?? action.session.roundNumber,
        category: attempt?.category ?? "Wortwitz",
        reason: attempt?.selectionReason ?? "",
        tokens: text ? [{ text, phase: "setup" }] : [],
        phase: "awaitingRating",
      };
    }
    case "STREAM_START":
      return { ...state, phase: "streaming", tokens: [], reaction: null, error: null, isPaused: false };
    case "STREAM_EVENT": {
      const event = action.event;
      if (event.type === "selection") {
        return {
          ...state,
          attemptId: event.attemptId,
          roundNumber: event.roundNumber,
          category: event.category,
          reason: event.reason,
        };
      }
      if (event.type === "word") {
        return { ...state, tokens: [...state.tokens, { text: event.text, phase: event.phase }], isPaused: false };
      }
      if (event.type === "pause") return { ...state, isPaused: true };
      return { ...state, phase: "awaitingRating", isPaused: false };
    }
    case "RATING_START":
      return { ...state, phase: "submitting" };
    case "RATING_SUCCESS": {
      if (!state.session) return state;
      const session = {
        ...state.session,
        convergence: action.result.convergence,
        perfectReached: action.result.perfectReached,
        downvoteStreak: action.result.downvoteStreak,
        tasteProfile: action.result.tasteProfile,
      };
      return {
        ...state,
        session,
        reaction: action.result.reaction,
        phase: action.result.perfectReached ? "perfect" : "reaction",
      };
    }
    case "NEXT_ROUND":
      return { ...state, phase: "streaming", tokens: [], reaction: null, attemptId: null, isPaused: false };
    case "ERROR":
      return { ...state, phase: "error", error: action.message, isPaused: false };
    case "RESET":
      return initialMachineState;
  }
}

