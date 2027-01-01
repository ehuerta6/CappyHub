"use client";

import { Ban, RotateCcw } from "lucide-react";
import { PermanentDeleteDialog } from "@/components/ui/permanent-delete-dialog";
import { useActionState, useEffect } from "react";
import { ActionFeedback, buttonClassName } from "@/components/ui";
import { AcademicPeriodWriteContextField } from "@/components/layout/academic-period-selector";
import { emitToast } from "@/components/ui/toast-region";
import { initialFormActionState } from "@/lib/form-feedback";
import { removeTask, previewTaskDeletion, setTaskNeedStatus } from "./actions";

function RecurrenceLifecycleScope() {
  return (
    <fieldset className="space-y-2 text-sm">
      <legend className="font-medium">Choose occurrences</legend>
      {[
        ["occurrence", "This occurrence"],
        ["following", "This and following occurrences"],
        ["series", "All occurrences"],
      ].map(([value, label]) => (
        <label key={value} className="flex items-center gap-2">
          <input
            type="radio"
            name="scope"
            value={value}
            defaultChecked={value === "occurrence"}
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

function recurrenceInputs(series?: { id: number; revision: number }) {
  if (!series) return null;
  return (
    <>
      <input type="hidden" name="recurrence_series_id" value={series.id} />
      <input type="hidden" name="recurrence_revision" value={series.revision} />
    </>
  );
}

export function TaskDeleteForm({
  taskId,
  series,
  targetName,
}: {
  targetName: string;
  taskId: number;
  series?: { id: number; revision: number };
}) {
  const [state, action, pending] = useActionState(
    removeTask,
    initialFormActionState,
  );
  useEffect(() => {
    if (state.success) emitToast(state.success, "success");
  }, [state.success]);
  return (
    <form action={action}>
      <AcademicPeriodWriteContextField />
      <input type="hidden" name="task_id" value={taskId} />
      {recurrenceInputs(series)}
      <ActionFeedback state={state} />
      <PermanentDeleteDialog
        title={`Delete Task “${targetName}”?`}
        description="Officers, linked Events and independent manual Points remain."
        triggerLabel={pending ? "Deleting…" : "Delete Task"}
        preview={previewTaskDeletion}
        pending={pending}
      >
        {series && <RecurrenceLifecycleScope />}
      </PermanentDeleteDialog>
    </form>
  );
}

export function TaskNeedStatusForm({
  taskId,
  noLongerNeeded,
}: {
  taskId: number;
  noLongerNeeded: boolean;
}) {
  const [state, action, pending] = useActionState(
    setTaskNeedStatus,
    initialFormActionState,
  );
  useEffect(() => {
    if (state.success) emitToast(state.success, "success");
  }, [state.success]);
  const nextValue = !noLongerNeeded;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <AcademicPeriodWriteContextField />
      <input type="hidden" name="task_id" value={taskId} />
      <input type="hidden" name="no_longer_needed" value={String(nextValue)} />
      <button
        type="submit"
        className={buttonClassName({ variant: "secondary" })}
        disabled={pending}
      >
        {noLongerNeeded ? (
          <RotateCcw aria-hidden="true" size={14} />
        ) : (
          <Ban aria-hidden="true" size={14} />
        )}
        <span>
          {pending
            ? "Saving…"
            : noLongerNeeded
              ? "Restore to Needed"
              : "Mark no longer needed"}
        </span>
      </button>
      {!pending && <ActionFeedback state={state} />}
    </form>
  );
}
