// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DashboardTodayBanner } from "@/app/(protected)/dashboard-today-banner";
import EventAttendanceCell from "@/app/(protected)/events/[id]/event-attendance-cell";

const rpc = vi.fn();
vi.mock("@/lib/supabase/browser", () => ({ createClient: () => ({ rpc }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/ui/toast-region", () => ({ emitToast: vi.fn() }));
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("updates live status and removes ended events without navigation", () => {
  vi.useFakeTimers();
  const now = Date.parse("2026-12-27T18:00:00Z");
  vi.setSystemTime(now);
  act(() =>
    root.render(
      <DashboardTodayBanner
        events={[
          {
            id: 1,
            name: "Workshop",
            startsAt: new Date(now + 60000).toISOString(),
            endsAt: new Date(now + 120000).toISOString(),
            location: null,
            checkinToken: null,
            attendanceEnabled: false,
            maxVolunteers: null,
            confirmedCount: null,
            isSignedUp: false,
            eventType: null,
          },
        ]}
        periodHref=""
        nowMs={now}
      />,
    ),
  );
  expect(container.textContent).toContain("Starts in 1m");
  act(() => vi.advanceTimersByTime(60000));
  expect(
    container.querySelector(".status-badge.badge-green")?.textContent,
  ).toContain("Live now");
  act(() => vi.advanceTimersByTime(60000));
  expect(container.textContent).toBe("");
});
it("accepts a later server correction back to Pending after a successful check-in", async () => {
  const render = (checkedInAt: string | null) =>
    act(() =>
      root.render(
        <EventAttendanceCell
          eventId={1}
          officerId={2}
          slotId={null}
          checkedInAt={checkedInAt}
          absentAt={null}
          canCorrect
          pending
        />,
      ),
    );
  rpc.mockResolvedValueOnce({ error: null });
  render(null);
  await act(async () => {
    container.querySelector("button")!.click();
  });
  expect(rpc).toHaveBeenCalledOnce();
  render("2026-12-27T18:00:00Z");
  expect(container.querySelector("[aria-pressed=true]")?.textContent).toBe(
    "Checked in",
  );
  render(null);
  expect(container.querySelector("[aria-pressed=true]")?.textContent).toBe(
    "Pending",
  );
});
