import { describe, expect, it } from "vitest";
import { formatEventDetailsText } from "@/lib/event-summary";

describe("formatEventDetailsText", () => {
  it("formats complete generic event details with check-in URL", () => {
    const output = formatEventDetailsText({
      name: "Intro to Dynamic Programming",
      eventType: "Workshop",
      startsAt: "2026-10-15T23:00:00Z",
      endsAt: "2026-10-16T00:30:00Z",
      location: "CCSB 1.0204",
      pointsLabel: "+3 pts Volunteer · +1.5 pts Attend",
      canonicalUrl: "/events/42",
      checkinUrl: "/check-in/abc-123",
    });

    expect(output).toContain("Intro to Dynamic Programming (Workshop)");
    expect(output).toContain("When: Oct 15 · 5:00–6:30 PM MT");
    expect(output).toContain("Where: CCSB 1.0204");
    expect(output).toContain("Points: +3 pts Volunteer · +1.5 pts Attend");
    expect(output).toContain("Details: /events/42");
    expect(output).toContain("Check-in: /check-in/abc-123");
  });

  it("omits optional lines when location, points, eventType, and check-in are absent", () => {
    const output = formatEventDetailsText({
      name: "General Meeting",
      startsAt: "2026-10-15T23:00:00Z",
      endsAt: "2026-10-16T00:00:00Z",
      canonicalUrl: "/events/9",
    });

    expect(output.split("\n")).toHaveLength(3);
    expect(output).not.toContain("Where:");
    expect(output).not.toContain("Points:");
    expect(output).not.toContain("Check-in:");
  });
});
