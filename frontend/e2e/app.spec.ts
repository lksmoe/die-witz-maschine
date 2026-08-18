import { expect, test } from "@playwright/test";

const emptySession = {
  id: "00000000-0000-4000-8000-000000000001",
  roundNumber: 1,
  convergence: 0,
  perfectReached: false,
  downvoteStreak: 0,
  tasteProfile: [],
  attempts: [],
  currentAttempt: null,
};

test("streams a joke, locks then accepts fallback feedback", async ({ page }) => {
  await page.addInitScript(() => localStorage.clear());
  await page.route("**/api/sessions", async (route) => {
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(emptySession) });
  });
  await page.route("**/api/sessions/*/jokes/next", async (route) => {
    const events = [
      { type: "selection", attemptId: "attempt-1", roundNumber: 1, jokeId: "tech-udp", category: "Tech", reason: "Zum Kalibrieren." },
      { type: "word", text: "Ein guter ", sequence: 0, phase: "setup" },
      { type: "word", text: "Test. ", sequence: 1, phase: "punchline" },
      { type: "complete", attemptId: "attempt-1" },
    ];
    await route.fulfill({ status: 200, contentType: "application/x-ndjson", body: events.map((event) => JSON.stringify(event)).join("\n") });
  });
  await page.route("**/api/sessions/*/attempts/*/rating", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ attemptId: "attempt-1", convergence: 31, perfectReached: false, downvoteStreak: 1, tasteProfile: ["trocken"], reaction: "Autsch. Der ging direkt ins Backlog." }),
    });
  });
  await page.route("**/api/sessions/*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ...emptySession, roundNumber: 2, convergence: 31, downvoteStreak: 1, tasteProfile: ["trocken"], attempts: [] }),
    });
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "DIE WITZ-MASCHINE" })).toBeVisible();
  const dislike = page.getByRole("button", { name: /Noch nicht/ });
  await expect(dislike).toBeEnabled();
  await dislike.click();
  await expect(page.getByText("Autsch. Der ging direkt ins Backlog.")).toBeVisible();
  await expect(page.getByLabel("31 Prozent Konvergenz")).toBeVisible();
});

test("initializes MediaPipe gesture recognition in its worker", async ({ page }) => {
  await page.addInitScript(() => localStorage.clear());
  await page.route("**/api/sessions", async (route) => {
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(emptySession) });
  });
  await page.route("**/api/sessions/*/jokes/next", async (route) => {
    const events = [
      { type: "selection", attemptId: "attempt-camera", roundNumber: 1, jokeId: "tech-udp", category: "Tech", reason: "Zum Kalibrieren." },
      { type: "word", text: "Kamera-Test. ", sequence: 0, phase: "setup" },
      { type: "complete", attemptId: "attempt-camera" },
    ];
    await route.fulfill({
      status: 200,
      contentType: "application/x-ndjson",
      body: events.map((event) => JSON.stringify(event)).join("\n"),
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Kamera starten" }).click();

  await expect(page.getByText("Kamera aktiv", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".camera-error")).toHaveCount(0);
});

test("keeps manual controls available when camera access fails", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.clear();
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true,
      value: async () => {
        throw new DOMException("Permission denied", "NotAllowedError");
      },
    });
  });
  await page.route("**/api/sessions", async (route) => {
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify(emptySession),
    });
  });
  await page.route("**/api/sessions/*/jokes/next", async (route) => {
    const events = [
      {
        type: "selection",
        attemptId: "attempt-fallback",
        roundNumber: 1,
        jokeId: "tech-udp",
        category: "Tech",
        reason: "Zum Kalibrieren.",
      },
      { type: "word", text: "Fallback-Test. ", sequence: 0, phase: "setup" },
      { type: "complete", attemptId: "attempt-fallback" },
    ];
    await route.fulfill({
      status: 200,
      contentType: "application/x-ndjson",
      body: events.map((event) => JSON.stringify(event)).join("\n"),
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Kamera starten" }).click();

  await expect(page.getByText("Manuelle Bewertung", { exact: true })).toBeVisible();
  await expect(page.getByText(/Kein Kamerazugriff/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Gefällt mir/ })).toBeEnabled();
});
