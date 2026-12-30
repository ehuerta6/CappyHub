"use client";

import { useActionState, useEffect } from "react";
import { Check } from "lucide-react";
import { ActionFeedback, buttonClassName, FieldError } from "@/components/ui";
import { AcademicPeriodWriteContextField } from "@/components/layout/academic-period-selector";
import { emitToast } from "@/components/ui/toast-region";
import { initialFormActionState, submittedValue } from "@/lib/form-feedback";
import { changeApplicationRole } from "../actions";

export default function RoleForm({
  officerId,
  role,
}: {
  officerId: number;
  role: string;
}) {
  const [state, action, pending] = useActionState(
    changeApplicationRole,
    initialFormActionState,
  );
  const fieldErrors = state.fieldErrors ?? {};

  useEffect(() => {
    if (state.success) emitToast(state.success, "success");
  }, [state.success]);

  return (
    <form
      action={action}
      onReset={(event) => event.preventDefault()}
      className="grid max-w-none grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
    >
      <AcademicPeriodWriteContextField />
      <input type="hidden" name="officer_id" value={officerId} />
      <label className="min-w-0">
        Access level
        <select
          key={role}
          name="role"
          className="w-full"
          disabled={pending}
          aria-invalid={Boolean(fieldErrors.role)}
          aria-describedby={fieldErrors.role ? "officer-role-error" : undefined}
          defaultValue={submittedValue(state.values, "role", role)}
        >
          <option value="officer">Officer</option>
          <option value="admin">Admin</option>
        </select>
        <FieldError id="officer-role-error">{fieldErrors.role}</FieldError>
      </label>
      <button
        type="submit"
        className={buttonClassName({
          variant: "secondary",
          className: "min-h-10 sm:w-auto",
        })}
        disabled={pending}
      >
        <Check aria-hidden="true" size={14} />
        <span>{pending ? "Saving…" : "Save role"}</span>
      </button>
      {(state.error || state.success) && (
        <div className="sm:col-span-2">
          <ActionFeedback state={state} />
        </div>
      )}
    </form>
  );
}
