// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { IntentLink } from "@/components/ui/intent-link";

vi.mock("next/link", () => ({
  default: ({
    prefetch,
    ...props
  }: {
    prefetch: boolean | null;
    children: ReactNode;
  }) => <a {...props} data-prefetch={String(prefetch)} />,
}));

it("only prepares the focused or hovered record and resets when its destination changes", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const render = (id: number) =>
    act(() =>
      root.render(<IntentLink href={`/events/${id}`}>Event</IntentLink>),
    );
  try {
    render(1);
    const link = host.querySelector("a")!;
    expect(link.dataset.prefetch).toBe("false");
    act(() => link.focus());
    expect(link.dataset.prefetch).toBe("null");
    render(2);
    expect(link.dataset.prefetch).toBe("false");
    act(() => {
      link.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    });
    expect(link.dataset.prefetch).toBe("null");
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
