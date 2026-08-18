import { describe, expect, it } from "vitest";
import { initialMachineState, machineReducer } from "./machine";
import type { SessionState } from "./types";

const session: SessionState = {
  id: "session",
  roundNumber: 1,
  convergence: 0,
  perfectReached: false,
  downvoteStreak: 0,
  tasteProfile: [],
  attempts: [],
  currentAttempt: null,
};

describe("machineReducer", () => {
  it("builds the joke incrementally and unlocks only on complete", () => {
    let state = machineReducer(initialMachineState, { type: "SESSION_READY", session });
    state = machineReducer(state, { type: "STREAM_START" });
    state = machineReducer(state, {
      type: "STREAM_EVENT",
      event: { type: "selection", attemptId: "attempt", roundNumber: 1, jokeId: "udp", category: "Tech", reason: "test" },
    });
    state = machineReducer(state, {
      type: "STREAM_EVENT",
      event: { type: "word", text: "Hallo ", sequence: 0, phase: "setup" },
    });
    expect(state.phase).toBe("streaming");
    expect(state.tokens.map((token) => token.text).join("")).toBe("Hallo ");
    state = machineReducer(state, { type: "STREAM_EVENT", event: { type: "complete", attemptId: "attempt" } });
    expect(state.phase).toBe("awaitingRating");
  });

  it("enters perfect state only when the API confirms it", () => {
    const ready = machineReducer(initialMachineState, { type: "SESSION_READY", session });
    const perfect = machineReducer(ready, {
      type: "RATING_SUCCESS",
      result: {
        attemptId: "attempt",
        convergence: 100,
        perfectReached: true,
        downvoteStreak: 0,
        tasteProfile: ["trocken"],
        reaction: "Treffer",
      },
    });
    expect(perfect.phase).toBe("perfect");
    expect(perfect.session?.convergence).toBe(100);
  });
});

