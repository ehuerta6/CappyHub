// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  CopyCanonicalLinkButton,
  CopyDetailsButton,
  CopyTextButton,
} from "@/components/ui/copy-button";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, "clipboard");
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

it("copies plain text and canonical links to clipboard and updates button state", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });

  await act(async () => {
    root.render(
      <div>
        <CopyTextButton value="ada@utep.edu" label="Copy Ada email" />
        <CopyCanonicalLinkButton path="/events/42" />
      </div>,
    );
  });

  const emailBtn = host.querySelector<HTMLButtonElement>(
    'button[aria-label="Copy Ada email"]',
  )!;
  const linkBtn = host.querySelector<HTMLButtonElement>(
    'button[aria-label="Copy link"]',
  )!;

  await act(async () => {
    emailBtn.click();
  });
  expect(writeText).toHaveBeenCalledWith("ada@utep.edu");

  await act(async () => {
    linkBtn.click();
  });
  expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/events/42`);
  expect(linkBtn.textContent).toContain("Copied");
});

const task = {
  kind: "Task",
  path: "/tasks/7",
  title: "Book room",
  taskType: "Planning",
  dueDate: "2035-10-15",
  points: 2.5,
} as const;

it.each([
  ["17:30:00", " · 5:30 PM MT"],
  [null, ""],
])("copies task details with due time %s", async (dueTime, suffix) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-01T12:00:00Z"));
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  await act(async () =>
    root.render(<CopyDetailsButton {...task} dueTime={dueTime} />),
  );
  const button = host.querySelector("button")!;
  await act(async () => button.click());
  expect(writeText).toHaveBeenCalledWith(
    `Book room (Planning)\nDue: Oct 15, 2035${suffix}\nPoints: +2.5 pts\nDetails: ${window.location.origin}/tasks/7`,
  );
  expect(button.textContent).toBe("Copied");
});

it("reports unavailable clipboard access without claiming success", async () => {
  const toast = vi.fn();
  window.addEventListener("cappy:toast", toast, { once: true });
  await act(async () =>
    root.render(<CopyDetailsButton {...task} dueTime={null} />),
  );
  const button = host.querySelector("button")!;
  await act(async () => button.click());
  expect(button.textContent).toBe("Copy details");
  expect(toast.mock.calls[0][0].detail).toMatchObject({
    kind: "error",
    message: "Could not copy task details",
  });
});

it("keeps event details and check-in links in the shared copy action", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  await act(async () =>
    root.render(
      <CopyDetailsButton
        kind="Event"
        path="/events/42"
        name="Workshop"
        startsAt="2026-10-15T23:00:00Z"
        endsAt="2026-10-16T00:30:00Z"
        checkinPath="/check-in/abc"
      />,
    ),
  );
  await act(async () => host.querySelector("button")!.click());
  expect(writeText).toHaveBeenCalledWith(
    `Workshop\nWhen: Oct 15 · 5:00–6:30 PM MT\nDetails: ${window.location.origin}/events/42\nCheck-in: ${window.location.origin}/check-in/abc`,
  );
});
