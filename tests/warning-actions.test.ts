vi.mock("server-only", () => ({}));
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/authorization", () => ({
  getAuthorizationContext: vi.fn(),
  isAdmin: (actor: { applicationRole: string }) =>
    actor.applicationRole === "admin",
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { getAuthorizationContext } from "@/lib/authorization";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import {
  createWarning,
  deleteWarning,
  previewWarningDeletion,
  updateWarning,
} from "@/app/(protected)/officers/warning-actions";

const rpc = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAuthorizationContext).mockResolvedValue({
    id: 8,
    applicationRole: "admin",
  } as never);
  vi.mocked(createClient).mockResolvedValue({ rpc } as never);
  rpc.mockResolvedValue({ error: null });
});

it("rejects a blank warning reason before calling the RPC", async () => {
  const warningForm = new FormData();
  warningForm.set("officer_id", "3");
  warningForm.set("reason", "   ");
  expect(
    await createWarning({ error: "", success: "" }, warningForm),
  ).toMatchObject({
    error: "Warning reason is required",
    success: "",
    fieldErrors: { reason: "Warning reason is required" },
    values: { reason: "   " },
  });
  expect(rpc).not.toHaveBeenCalled();
});

it("submits a trimmed warning reason and revalidates the officer", async () => {
  const warningForm = new FormData();
  warningForm.set("officer_id", "3");
  warningForm.set("reason", "  Missed shift  ");
  expect(await createWarning({ error: "", success: "" }, warningForm)).toEqual({
    error: "",
    success: "Warning created",
  });
  expect(rpc).toHaveBeenCalledWith("create_warning", {
    p_officer_id: 3,
    p_reason: "Missed shift",
  });
  expect(revalidatePath).toHaveBeenCalledWith("/officers/3");
});

it("updates only the reason and revalidates the canonical recipient", async () => {
  rpc.mockResolvedValue({ data: 3, error: null });
  const form = new FormData();
  form.set("warning_id", "7");
  form.set("officer_id", "999");
  form.set("reason", "  Corrected historical information  ");
  expect(await updateWarning({ error: "", success: "" }, form)).toEqual({
    error: "",
    success: "Warning updated",
  });
  expect(rpc).toHaveBeenCalledWith("update_warning", {
    p_warning_id: 7,
    p_reason: "Corrected historical information",
  });
  expect(revalidatePath).toHaveBeenCalledWith("/officers/3");
  expect(revalidatePath).not.toHaveBeenCalledWith("/officers/999");
});

it.each(["", "   ", "\t\n"])(
  "rejects blank update reason %j",
  async (reason) => {
    const form = new FormData();
    form.set("warning_id", "7");
    form.set("reason", reason);
    expect(await updateWarning({ error: "", success: "" }, form)).toMatchObject(
      { error: "Warning reason is required", values: { reason } },
    );
    expect(rpc).not.toHaveBeenCalled();
  },
);

it.each([createWarning, updateWarning])(
  "rejects non-Admin mutations before RPC",
  async (action) => {
    vi.mocked(getAuthorizationContext).mockResolvedValue({
      id: 8,
      applicationRole: "officer",
    } as never);
    expect(
      await action({ error: "", success: "" }, new FormData()),
    ).toMatchObject({ error: "Admin required" });
    expect(rpc).not.toHaveBeenCalled();
  },
);

it("preserves submitted corrections on database failure", async () => {
  rpc.mockResolvedValue({
    data: null,
    error: { message: "Warning not found" },
  });
  const form = new FormData();
  form.set("warning_id", "7");
  form.set("reason", "Correction");
  expect(await updateWarning({ error: "", success: "" }, form)).toMatchObject({
    error: "Warning not found",
    values: { reason: "Correction" },
  });
  expect(revalidatePath).not.toHaveBeenCalled();
});

it("rejects an invalid warning ID before deleting", async () => {
  const warningForm = new FormData();
  warningForm.set("warning_id", "oops");
  warningForm.set("officer_id", "3");
  expect(await deleteWarning({ error: "", success: "" }, warningForm)).toEqual({
    error: "Warning not found",
    success: "",
  });
  expect(rpc).not.toHaveBeenCalled();
});

it("previews and checks exact confirmation before deleting", async () => {
  const form = new FormData();
  form.set("warning_id", "7");
  form.set("officer_id", "3");
  rpc.mockResolvedValue({ data: "1 Warning", error: null });
  expect(await previewWarningDeletion(form)).toEqual({ impact: "1 Warning" });
  form.set("deleteImpact", "1 Warning");
  form.set("deleteToken", "delete");
  expect(
    (await deleteWarning({ error: "", success: "" }, form)).error,
  ).toContain("DELETE");
  expect(rpc).toHaveBeenCalledTimes(1);
  form.set("deleteToken", "DELETE");
  expect((await deleteWarning({ error: "", success: "" }, form)).success).toBe(
    "Warning deleted",
  );
  expect(rpc).toHaveBeenLastCalledWith("delete_point_or_warning", {
    p_kind: "warning",
    p_id: 7,
    p_token: "DELETE",
    p_expected: "1 Warning",
    p_apply: true,
  });
  expect(revalidatePath).toHaveBeenCalledWith("/officers/3");
});

it("previews synthetic signed IDs and rejects zero", async () => {
  vi.mocked(getAuthorizationContext).mockResolvedValue({
    applicationRole: "admin",
  } as never);
  const data = new FormData();
  data.set("warning_id", "0");
  expect(await previewWarningDeletion(data)).toHaveProperty("error");
  expect(rpc).not.toHaveBeenCalled();
  data.set("warning_id", "-4001");
  rpc.mockResolvedValueOnce({ data: "Synthetic impact", error: null });
  expect(await previewWarningDeletion(data)).toEqual({
    impact: "Synthetic impact",
  });
  expect(rpc).toHaveBeenCalledWith(
    "delete_point_or_warning",
    expect.objectContaining({ p_id: -4001, p_apply: false }),
  );
});
