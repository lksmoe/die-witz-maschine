import type { Rating, RatingResponse, RatingSource, SessionState, StreamEvent } from "./types";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function readError(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { detail?: string };
    return payload.detail ?? `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}

async function jsonRequest<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  if (!response.ok) throw new ApiError(response.status, await readError(response));
  return (await response.json()) as T;
}

export const api = {
  createSession: () => jsonRequest<SessionState>("/api/sessions", { method: "POST" }),
  getSession: (id: string) => jsonRequest<SessionState>(`/api/sessions/${id}`),
  deleteSession: async (id: string) => {
    const response = await fetch(`/api/sessions/${id}`, { method: "DELETE" });
    if (!response.ok && response.status !== 404) throw new ApiError(response.status, await readError(response));
  },
  rate: (
    sessionId: string,
    attemptId: string,
    rating: Rating,
    source: RatingSource,
    gestureConfidence?: number,
  ) =>
    jsonRequest<RatingResponse>(`/api/sessions/${sessionId}/attempts/${attemptId}/rating`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        requestId: crypto.randomUUID(),
        rating,
        source,
        gestureConfidence,
      }),
    }),
};

export async function streamJoke(
  sessionId: string,
  onEvent: (event: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(`/api/sessions/${sessionId}/jokes/next`, { method: "POST", signal });
  if (!response.ok) throw new ApiError(response.status, await readError(response));
  if (!response.body) throw new Error("Dieser Browser unterstützt keine Streaming-Antworten.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.trim()) onEvent(JSON.parse(line) as StreamEvent);
    }
    if (done) break;
  }
  if (buffer.trim()) onEvent(JSON.parse(buffer) as StreamEvent);
}

