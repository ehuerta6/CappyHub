"use server";

import { getAuthorizationContext, isAdmin } from "@/lib/authorization";
import { formFailure, type FormActionState } from "@/lib/form-feedback";
import { createClient } from "@/lib/supabase/server";
import { revalidatePeriodPaths } from "@/lib/revalidation";
import { redirect } from "next/navigation";

export async function saveAcademicPeriodAction(
  _previous: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const actor = await getAuthorizationContext({
    enforceWritablePeriod: true,
    periodContext: formData.get("writable_period"),
  });
  if (!isAdmin(actor))
    return formFailure("Admin access is required.", formData, [
      "name",
      "starts_on",
      "ends_on",
    ]);
  const name = String(formData.get("name") ?? "").trim();
  const startsOn = String(formData.get("starts_on") ?? "");
  const endsOn = String(formData.get("ends_on") ?? "");
  const idValue = String(formData.get("id") ?? "");
  const periodId = idValue ? Number(idValue) : null;
  if (
    !name ||
    !/^\d{4}-\d{2}-\d{2}$/.test(startsOn) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(endsOn) ||
    endsOn < startsOn ||
    (periodId !== null && !Number.isSafeInteger(periodId))
  ) {
    return formFailure(
      "Enter a name and a valid date range where the end is on or after the start.",
      formData,
      ["name", "starts_on", "ends_on"],
    );
  }
  const supabase = await createClient();
  const saveArgs = {
    p_name: name,
    p_starts_on: startsOn,
    p_ends_on: endsOn,
    ...(periodId === null ? {} : { p_period_id: periodId }),
  };
  const { error } = await supabase.rpc("save_academic_period", saveArgs);
  if (error) {
    const message =
      error.code === "23P01"
        ? "This date range overlaps another academic period. Periods cannot share a date."
        : error.code === "23514"
          ? "Leave no gaps between periods. To change a shared date, use Move boundary."
          : "The period could not be saved.";
    return formFailure(message, formData, ["name", "starts_on", "ends_on"]);
  }
  revalidatePeriodPaths();
  return {
    error: "",
    success: periodId === null ? "Period created" : "Period updated",
  };
}

export async function saveAcademicPeriod(formData: FormData) {
  const actor = await getAuthorizationContext({
    enforceWritablePeriod: true,
    periodContext: formData.get("writable_period"),
  });
  if (!isAdmin(actor)) redirect("/admin/periods?error=admin");
  const name = String(formData.get("name") ?? "").trim();
  const startsOn = String(formData.get("starts_on") ?? "");
  const endsOn = String(formData.get("ends_on") ?? "");
  const idValue = String(formData.get("id") ?? "");
  const periodId = idValue ? Number(idValue) : null;
  if (
    !name ||
    !/^\d{4}-\d{2}-\d{2}$/.test(startsOn) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(endsOn) ||
    endsOn < startsOn ||
    (periodId !== null && !Number.isSafeInteger(periodId))
  )
    redirect("/admin/periods?error=invalid");
  const supabase = await createClient();
  const saveArgs = {
    p_name: name,
    p_starts_on: startsOn,
    p_ends_on: endsOn,
    ...(periodId === null ? {} : { p_period_id: periodId }),
  };
  const { error } = await supabase.rpc("save_academic_period", saveArgs);
  if (error) {
    if (error.code === "23P01") redirect("/admin/periods?error=overlap");
    redirect("/admin/periods?error=save");
  }
  revalidatePeriodPaths();
  redirect("/admin/periods?saved=1");
}

export async function moveBoundaryAction(
  _previous: FormActionState,
  formData: FormData,
): Promise<FormActionState> {
  const actor = await getAuthorizationContext({
    enforceWritablePeriod: true,
    periodContext: formData.get("writable_period"),
  });
  if (!isAdmin(actor)) return formFailure("Admin access is required.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("move_academic_period_boundary", {
    p_first_id: Number(formData.get("first_id")),
    p_second_id: Number(formData.get("second_id")),
    p_expected_end: String(formData.get("expected_end")),
    p_new_end: String(formData.get("new_end")),
  });
  if (error)
    return formFailure(
      error.message === "Period boundary changed"
        ? "This boundary changed. Refresh and try again."
        : "Could not move the boundary. Check both periods and try again.",
    );
  revalidatePeriodPaths();
  return { error: "", success: "Both periods updated" };
}
