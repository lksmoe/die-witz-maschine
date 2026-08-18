import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProgressPanel } from "./ProgressPanel";

describe("ProgressPanel", () => {
  it("shows a reached target instead of another current round at 100 percent", () => {
    render(
      <ProgressPanel
        progress={100}
        round={5}
        attempts={[]}
        tasteProfile={["trocken"]}
        category="Tech"
      />,
    );

    expect(screen.getByText("Perfekter Witz")).toBeInTheDocument();
    expect(screen.getByText("Gefunden")).toBeInTheDocument();
    expect(screen.queryByText("Auf Kurs")).not.toBeInTheDocument();
  });
});
