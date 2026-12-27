import { describe, expect, it } from "vitest";
import {
  eventHasEnded,
  eventStatus,
  memberCheckInOpen,
} from "@/lib/event-status";

describe("event attendance timing", () => {
  it("keeps attendance closed after a cancelled Event has ended", () => {
    const event = {
      status: "cancelled" as const,
      starts_at: "2026-12-22T09:00:00.000Z",
      ends_at: "2026-12-22T11:00:00.000Z",
      event_date: "2026-12-22",
      deleted_at: null,
    };

    expect(eventStatus(event, Date.parse("2026-12-23T12:00:00.000Z"))).toBe(
      "cancelled",
    );
    expect(eventHasEnded(event, Date.parse("2026-12-23T12:00:00.000Z"))).toBe(
      true,
    );
  });
});

it("opens Member check-in exactly 30 minutes early and excludes the end", () => {
  const event = {
    starts_at: "2026-12-22T09:00:00-07:00",
    ends_at: "2026-12-22T11:00:00-07:00",
  };
  const opens = Date.parse(event.starts_at) - 1800000;
  expect(memberCheckInOpen(event, opens - 1)).toBe(false);
  expect(memberCheckInOpen(event, opens)).toBe(true);
  expect(memberCheckInOpen(event, Date.parse(event.ends_at) - 1)).toBe(true);
  expect(memberCheckInOpen(event, Date.parse(event.ends_at))).toBe(false);
});
