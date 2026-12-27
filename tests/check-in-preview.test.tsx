import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import CheckInOpenGraphImage from "@/app/check-in/[token]/opengraph-image";

vi.mock("next/og", () => ({
  ImageResponse: class {
    constructor(readonly element: ReactElement) {}
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({
    rpc: () => ({
      maybeSingle: () => ({
        data: {
          name: "Workshop",
          event_date: "2026-12-27",
          starts_at: "2026-12-27T18:00:00Z",
          ends_at: "2026-12-27T19:00:00Z",
          attendance_enabled: true,
          period_writable: true,
        },
      }),
    }),
  }),
}));

it("shows the schedule without caching a claim about check-in availability", async () => {
  const image = await CheckInOpenGraphImage({
    params: Promise.resolve({ token: "00000000-0000-0000-0000-000000000001" }),
  });
  const html = renderToStaticMarkup(
    (image as unknown as { element: ReactElement }).element,
  );
  expect(html).toContain("Workshop");
  expect(html).toContain("11:00");
  expect(html).not.toMatch(/CHECK-IN (READY|CLOSED)/);
});
