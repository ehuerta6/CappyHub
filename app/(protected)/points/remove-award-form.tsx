"use client";

import { useActionState, useEffect } from "react";
import { Trash2 } from "lucide-react";
import { ActionFeedback, buttonClassName } from "@/components/ui";
import { initialFormActionState } from "@/lib/form-feedback";
import { removeParticipationAward } from "./actions";
import { AcademicPeriodWriteContextField } from "@/components/layout/academic-period-selector";
import { emitToast } from "@/components/ui/toast-region";

export default function RemoveAwardForm({
  transactionId,
}: {
  transactionId: number;
}) {
  const [state, action, pending] = useActionState(
    removeParticipationAward,
    initialFormActionState,
  );

  useEffect(() => {
    if (state.success) emitToast(state.success, "success");
    else if (state.error) emitToast(state.error, "error");
  }, [state]);

  return (
    <form action={action}>
      <AcademicPeriodWriteContextField />
      <input type="hidden" name="transaction_id" value={transactionId} />
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className={buttonClassName({ variant: "danger" })}
      >
        <Trash2 aria-hidden="true" size={14} />
        <span>{pending ? "Removing…" : "Remove award"}</span>
      </button>
      <ActionFeedback state={state} />
    </form>
  );
}
