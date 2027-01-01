import "server-only";

import { createClient } from "@/lib/supabase/server";
import { mutationError } from "@/lib/mutation-error";

export async function occurrenceDelete(
  domain: "event" | "task",
  id: number,
  form: FormData,
  apply: boolean,
): Promise<
  | { error: string }
  | {
      impact: string;
      ids: number[];
      supabase: Awaited<ReturnType<typeof createClient>>;
    }
> {
  const token = String(form.get("deleteToken") ?? "");
  const expected = String(form.get("deleteImpact") ?? "");
  if (apply && (token !== "DELETE" || !expected))
    return { error: "Review the impact and type DELETE to confirm." } as const;
  const series = form.get("recurrence_series_id");
  const revision = form.get("recurrence_revision");
  const scope = String(form.get("scope") ?? "occurrence");
  if (
    (series === null && (revision !== null || scope !== "occurrence")) ||
    (series !== null &&
      (!Number.isSafeInteger(Number(series)) ||
        !Number(series) ||
        revision === null ||
        !Number.isInteger(Number(revision)) ||
        Number(revision) < 0)) ||
    !["occurrence", "following", "series"].includes(scope)
  )
    return { error: "Invalid recurrence scope." } as const;
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("permanent_occurrence_delete", {
      p_domain: domain,
      p_selected_id: id,
      p_scope: scope,
      p_series_id: Number(series),
      p_revision: Number(revision),
      p_expected: expected,
      p_token: token,
      p_apply: apply,
    })
    .single();
  if (error || !data)
    return {
      error:
        error?.message === "Deletion impact changed; review again"
          ? "The deletion impact changed. Review it again before deleting."
          : mutationError(error?.message ?? ""),
    };
  return { impact: data.impact, ids: data.affected_ids, supabase };
}

export function deletionDestination(
  domain: "events" | "tasks",
  form: FormData,
) {
  const period = String(form.get("writable_period") ?? "");
  return period === "none" || /^-?\d+$/.test(period)
    ? (`/${domain}?period=${period}` as const)
    : (`/${domain}` as const);
}
