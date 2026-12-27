import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const mockGetAuthorizationContext = vi.fn();
const mockIsAdmin = vi.fn();
const mockCreateClient = vi.fn();

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

vi.mock("@/lib/authorization", () => ({
  getAuthorizationContext: () => mockGetAuthorizationContext(),
  isAdmin: (actor: unknown) => mockIsAdmin(actor),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: () => mockCreateClient(),
}));

import SystemLogPage from "@/app/(protected)/system-log/page";

describe("SystemLogPage route", () => {
  it("calls notFound when the current user is not an admin", async () => {
    mockGetAuthorizationContext.mockResolvedValueOnce({
      id: 2,
      role: "officer",
    });
    mockIsAdmin.mockReturnValueOnce(false);

    await expect(SystemLogPage()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it.each([true, false])(
    "renders audit entries with count availability %s",
    async (available) => {
      mockGetAuthorizationContext.mockResolvedValueOnce({
        id: 1,
        role: "admin",
      });
      mockIsAdmin.mockReturnValueOnce(true);

      const mockRows = [
        {
          id: 101,
          action: "officer.role_changed",
          actor_id: "auth-1",
          actor_officer_id: 1,
          created_at: new Date().toISOString(),
          entity_type: "officer",
          entity_id: "42",
          details: {
            officer_name: "Ada Lovelace",
            old_role: "officer",
            new_role: "lead",
          },
          actor: { id: 1, name: "Local Admin" },
        },
      ];

      const listChain = {
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: mockRows, error: null }),
        in: vi.fn().mockResolvedValue({
          data: [{ id: 42, name: "Ada Lovelace" }],
          error: null,
        }),
      };
      const result = available
        ? { count: 1, error: null }
        : { count: null, error: { message: "Unavailable" } };
      const countChain = {
        gte: vi.fn().mockResolvedValue(result),
        then: (resolve: (value: typeof result) => void) => resolve(result),
      };

      mockCreateClient.mockResolvedValueOnce({
        from: vi.fn(() => ({
          select: vi.fn((_cols: string, opts?: { head?: boolean }) =>
            opts?.head ? countChain : listChain,
          ),
        })),
      });

      const element = await SystemLogPage();
      const html = renderToStaticMarkup(element);

      expect(html.match(/Unavailable/g) ?? []).toHaveLength(available ? 0 : 3);
      expect(html).toContain("System log");
      expect(html).toContain("Ada Lovelace");
      expect(html).toContain("Role changed");
      expect(html).toContain("Back to admin");
    },
  );
});
