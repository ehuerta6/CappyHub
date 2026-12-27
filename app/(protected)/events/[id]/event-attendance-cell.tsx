"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/browser";
import { formatDateTime } from "@/lib/presentation";
import { emitToast } from "@/components/ui/toast-region";
import { Badge } from "@/components/ui";

type AttendanceTarget = "checked_in" | "absent" | "pending";

export default function EventAttendanceCell({
  eventId,
  officerId,
  slotId,
  checkedInAt,
  absentAt,
  canCorrect,
  pending,
}: {
  eventId: number;
  officerId: number;
  slotId: number | null;
  checkedInAt: string | null;
  absentAt: string | null;
  canCorrect: boolean;
  pending: boolean;
}) {
  const router = useRouter();
  const [busyTarget, setBusyTarget] = useState<AttendanceTarget | null>(null);
  const [optimistic, setOptimistic] = useState<{
    baseKey: string;
    target: AttendanceTarget;
  } | null>(null);
  const [error, setError] = useState("");

  const baseKey = `${checkedInAt ?? ""}|${absentAt ?? ""}|${String(pending)}`;
  const serverState: AttendanceTarget = checkedInAt
    ? "checked_in"
    : absentAt || !pending
      ? "absent"
      : "pending";
  const state: AttendanceTarget =
    optimistic && optimistic.baseKey === baseKey
      ? optimistic.target
      : serverState;

  async function setStatus(target: AttendanceTarget) {
    if (busyTarget !== null || target === state) return;
    setOptimistic({ baseKey, target });
    setBusyTarget(target);
    setError("");
    const { error: rpcError } = await createClient().rpc(
      "set_event_attendance",
      {
        p_event_id: eventId,
        p_officer_id: officerId,
        ...(target === "pending"
          ? {}
          : { p_checked_in: target === "checked_in" }),
        ...(slotId === null ? {} : { p_slot_id: slotId }),
      },
    );
    setBusyTarget(null);
    if (rpcError) {
      setOptimistic(null);
      setError("Could not save attendance.");
    } else {
      emitToast(
        target === "checked_in"
          ? "Marked checked in"
          : target === "absent"
            ? "Marked absent"
            : "Marked pending",
      );
      router.refresh();
    }
  }

  const options: {
    target: AttendanceTarget;
    label: string;
    tone: "success" | "brand" | "danger";
  }[] = [
    { target: "checked_in", label: "Checked in", tone: "success" },
    ...(pending
      ? [
          {
            target: "pending" as const,
            label: "Pending",
            tone: "brand" as const,
          },
        ]
      : []),
    { target: "absent", label: "Absent", tone: "danger" },
  ];

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        {canCorrect ? (
          <div
            role="group"
            aria-label="Attendance status"
            aria-busy={busyTarget !== null}
            className={`segmented-control transition-opacity ${busyTarget !== null ? "opacity-85" : ""}`}
          >
            {options.map(({ target, label, tone }) => {
              const active = state === target;
              return (
                <button
                  key={target}
                  type="button"
                  disabled={busyTarget !== null || active}
                  aria-pressed={active}
                  aria-busy={busyTarget === target}
                  onClick={() => void setStatus(target)}
                  className="segmented-control__item"
                  data-tone={tone}
                >
                  {label}
                </button>
              );
            })}
          </div>
        ) : state === "checked_in" ? (
          <Badge tone="green">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 aria-hidden="true" size={12} />
              <span>Checked in</span>
            </span>
          </Badge>
        ) : state === "absent" ? (
          <Badge tone="red">
            <span className="inline-flex items-center gap-1">
              <XCircle aria-hidden="true" size={12} />
              <span>Absent</span>
            </span>
          </Badge>
        ) : (
          <Badge tone="blue">
            <span className="inline-flex items-center gap-1">
              <Clock aria-hidden="true" size={12} />
              <span>Pending</span>
            </span>
          </Badge>
        )}

        {state === "checked_in" && checkedInAt && (
          <span className="text-xs tabular-nums text-muted">
            {formatDateTime(checkedInAt)}
          </span>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
