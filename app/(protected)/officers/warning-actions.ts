"use server";
import { pointWarningDelete } from "@/lib/point-warning-delete";

import { getAuthorizationContext, isAdmin } from "@/lib/authorization";
import { mutationError } from "@/lib/mutation-error";
import {
  formFailure,
  validationFailure,
  type FormActionState,
} from "@/lib/form-feedback";
import { createClient } from "@/lib/supabase/server";
import { revalidateOfficerPaths } from "@/lib/revalidation";
import {
  createWarningInputSchema,
  updateWarningInputSchema,
  warningLifecycleInputSchema,
} from "./warning-validation";

type ActionState = FormActionState;

export async function createWarning(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const actor = await getAuthorizationContext({
    enforceWritablePeriod: true,
    periodContext: formData.get("writable_period"),
  });
  if (!isAdmin(actor))
    return formFailure("Admin required", formData, ["reason"]);
  const rawWarningInput = {
    officer_id: formData.get("officer_id") ?? "",
    reason: formData.get("reason") ?? "",
  };
  const validationResult = createWarningInputSchema.safeParse(rawWarningInput);
  if (!validationResult.success)
    return validationFailure(validationResult.error, formData, ["reason"]);
  const validatedWarningInput = validationResult.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_warning", {
    p_officer_id: validatedWarningInput.officer_id,
    p_reason: validatedWarningInput.reason,
  });
  if (error)
    return formFailure(mutationError(error.message), formData, ["reason"]);
  revalidateOfficerPaths(validatedWarningInput.officer_id);
  return { error: "", success: "Warning created" };
}

export async function updateWarning(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const actor = await getAuthorizationContext({
    enforceWritablePeriod: true,
    periodContext: formData.get("writable_period"),
  });
  if (!isAdmin(actor))
    return formFailure("Admin required", formData, ["reason"]);
  const result = updateWarningInputSchema.safeParse({
    warning_id: formData.get("warning_id") ?? "",
    reason: formData.get("reason") ?? "",
  });
  if (!result.success)
    return validationFailure(result.error, formData, ["reason"]);
  const supabase = await createClient();
  const { data: officerId, error } = await supabase.rpc("update_warning", {
    p_warning_id: result.data.warning_id,
    p_reason: result.data.reason,
  });
  if (error)
    return formFailure(mutationError(error.message), formData, ["reason"]);
  revalidateOfficerPaths(officerId);
  return { error: "", success: "Warning updated" };
}

async function checkDeletion(formData: FormData, apply: boolean) {
  const actor = await getAuthorizationContext({
    enforceWritablePeriod: true,
    periodContext: formData.get("writable_period"),
  });
  if (!isAdmin(actor)) return { error: "Admin required" } as const;
  const result = warningLifecycleInputSchema.safeParse({
    warning_id: formData.get("warning_id") ?? "",
    officer_id: formData.get("officer_id") ?? "",
  });
  if (!result.success)
    return { error: result.error.issues[0].message } as const;
  const response = await pointWarningDelete(
    "warning",
    result.data.warning_id,
    formData,
    apply,
  );
  if (apply && "impact" in response)
    revalidateOfficerPaths(result.data.officer_id);
  return response;
}
export async function previewWarningDeletion(form: FormData) {
  return checkDeletion(form, false);
}
export async function deleteWarning(
  _previous: FormActionState,
  form: FormData,
): Promise<FormActionState> {
  const response = await checkDeletion(form, true);
  return "error" in response
    ? { error: response.error, success: "" }
    : { error: "", success: "Warning deleted" };
}
