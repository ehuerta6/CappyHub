import "server-only";
import { createClient } from "@/lib/supabase/server";
import { mutationError } from "@/lib/mutation-error";

export async function pointWarningDelete(
  kind: "point" | "warning",
  id: number,
  form: FormData,
  apply: boolean,
): Promise<{ impact: string } | { error: string }> {
  const token = String(form.get("deleteToken") ?? "");
  const expected = String(form.get("deleteImpact") ?? "");
  if (apply && (token !== "DELETE" || !expected))
    return { error: "Review the impact and type DELETE to confirm." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_point_or_warning", {
    p_kind: kind,
    p_id: id,
    p_apply: apply,
    p_expected: expected,
    p_token: token,
  });
  if (error) {
    if (
      [
        "Record no longer available",
        "Warning group changed",
        "Deletion impact changed; review again",
      ].includes(error.message)
    )
      return {
        error: "The record or its impact changed. Refresh and review it again.",
      };
    return { error: mutationError(error.message) };
  }
  return data
    ? { impact: data }
    : { error: "Unable to confirm deletion impact." };
}
