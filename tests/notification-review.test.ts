import { expect, it, vi } from "vitest";
import { reviewNotificationsForCurrentPage } from "@/app/(protected)/notifications/actions";
const { rpc, invalidate } = vi.hoisted(() => ({
  rpc: vi.fn(),
  invalidate: vi.fn(),
}));
vi.mock("@/lib/authorization", () => ({ getAuthorizationContext: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc }),
}));
vi.mock("@/lib/revalidation", () => ({
  revalidateNotificationPaths: invalidate,
}));

it("invalidates shared navigation only after a review changes notifications", async () => {
  rpc
    .mockResolvedValueOnce({ data: 0, error: null })
    .mockResolvedValueOnce({ data: 2, error: null })
    .mockResolvedValueOnce({ data: null, error: { message: "Failed" } });
  await reviewNotificationsForCurrentPage("point", 0);
  expect(rpc).toHaveBeenCalledWith("review_page_notifications", {
    p_entity_type: "point",
    p_entity_id: 0,
    p_period_key: "",
  });
  expect(invalidate).not.toHaveBeenCalled();
  await reviewNotificationsForCurrentPage("event", 7);
  expect(invalidate).toHaveBeenCalledOnce();
  await expect(reviewNotificationsForCurrentPage("event", 7)).rejects.toThrow(
    "Could not update notification review state",
  );
  expect(invalidate).toHaveBeenCalledOnce();
});
