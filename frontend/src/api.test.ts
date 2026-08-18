import { afterEach, describe, expect, it, vi } from "vitest";
import { streamJoke } from "./api";

afterEach(() => vi.restoreAllMocks());

describe("streamJoke", () => {
  it("parses NDJSON split across arbitrary chunks", async () => {
    const encoder = new TextEncoder();
    const chunks = [
      '{"type":"selection","attemptId":"a","roundNumber":1,"jokeId":"j","category":"Tech","reason":"x"}\n{"type":"wo',
      'rd","text":"Hi ","sequence":0,"phase":"setup"}\n{"type":"complete","attemptId":"a"}\n',
    ];
    const body = new ReadableStream({
      start(controller) {
        chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
        controller.close();
      },
    });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(body, { status: 200 }));
    const events: unknown[] = [];
    await streamJoke("session", (event) => events.push(event));
    expect(events).toHaveLength(3);
    expect(events[1]).toMatchObject({ type: "word", text: "Hi " });
  });
});

