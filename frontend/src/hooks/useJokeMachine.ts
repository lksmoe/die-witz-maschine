import { useCallback, useEffect, useReducer, useRef } from "react";
import { ApiError, api, streamJoke } from "../api";
import { initialMachineState, machineReducer } from "../machine";
import type { Rating, RatingSource, SessionState } from "../types";

const STORAGE_KEY = "witzmaschine.session.v1";

function messageFrom(error: unknown): string {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return "Die Maschine ist über ihre eigene Pointe gestolpert.";
}

export function useJokeMachine() {
  const [state, dispatch] = useReducer(machineReducer, initialMachineState);
  const stateRef = useRef(state);
  const abortRef = useRef<AbortController | null>(null);
  const initializedRef = useRef(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const runStream = useCallback(async (sessionId: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    dispatch({ type: "STREAM_START" });
    try {
      await streamJoke(sessionId, (event) => dispatch({ type: "STREAM_EVENT", event }), controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      dispatch({ type: "ERROR", message: messageFrom(error) });
    }
  }, []);

  const initialize = useCallback(async () => {
    dispatch({ type: "RESET" });
    try {
      const storedId = localStorage.getItem(STORAGE_KEY);
      let session: SessionState;
      if (storedId) {
        try {
          session = await api.getSession(storedId);
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 404) throw error;
          session = await api.createSession();
        }
      } else {
        session = await api.createSession();
      }
      localStorage.setItem(STORAGE_KEY, session.id);
      dispatch({ type: "SESSION_READY", session });
      if (session.perfectReached) return;
      if (session.currentAttempt?.state === "awaiting_rating") {
        dispatch({ type: "RESTORE_AWAITING", session });
        return;
      }
      await runStream(session.id);
    } catch (error) {
      dispatch({ type: "ERROR", message: messageFrom(error) });
    }
  }, [runStream]);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    void initialize();
    return () => abortRef.current?.abort();
  }, [initialize]);

  const rate = useCallback(
    async (rating: Rating, source: RatingSource, gestureConfidence?: number) => {
      const current = stateRef.current;
      if (
        submittingRef.current ||
        current.phase !== "awaitingRating" ||
        !current.session ||
        !current.attemptId
      ) return;
      submittingRef.current = true;
      dispatch({ type: "RATING_START" });
      try {
        const result = await api.rate(
          current.session.id,
          current.attemptId,
          rating,
          source,
          gestureConfidence,
        );
        dispatch({ type: "RATING_SUCCESS", result });
        submittingRef.current = false;
        const refreshed = await api.getSession(current.session.id);
        dispatch({ type: "SESSION_READY", session: refreshed });
        if (!result.perfectReached) {
          window.setTimeout(() => {
            dispatch({ type: "NEXT_ROUND" });
            void runStream(current.session!.id);
          }, 1550);
        }
      } catch (error) {
        submittingRef.current = false;
        dispatch({ type: "ERROR", message: messageFrom(error) });
      }
    },
    [runStream],
  );

  const reset = useCallback(async () => {
    abortRef.current?.abort();
    submittingRef.current = false;
    const sessionId = stateRef.current.session?.id;
    localStorage.removeItem(STORAGE_KEY);
    if (sessionId) await api.deleteSession(sessionId);
    await initialize();
  }, [initialize]);

  return { state, rate, reset, retry: initialize };
}
