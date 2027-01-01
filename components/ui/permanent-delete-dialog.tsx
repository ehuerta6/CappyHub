"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Trash2 } from "lucide-react";
import {
  buttonClassName,
  dialogFooterClassName,
  fieldLabelClassName,
} from "@/components/ui";
import { ModalDialog } from "./modal-dialog";
import { focusTriggerWhenReady } from "./confirmation-dialog";

type Preview = { impact: string } | { error: string };

export function PermanentDeleteDialog({
  title,
  description,
  triggerLabel,
  preview,
  pending = false,
  children,
  triggerClassName,
  triggerIcon,
  confirmName,
  confirmValue,
}: {
  title: string;
  description: string;
  triggerLabel: string;
  preview: (formData: FormData) => Promise<Preview>;
  pending?: boolean;
  children?: ReactNode;
  triggerClassName?: string;
  triggerIcon?: ReactNode;
  confirmName?: string;
  confirmValue?: string;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const request = useRef(0);
  const submitting = useRef(false);
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<Preview | null>(null);
  const [token, setToken] = useState("");
  const impactId = useId();
  const status = useFormStatus();
  const busy = pending || status.pending;
  const impact = result && "impact" in result ? result.impact : "";
  const ready = !busy && !!impact && token === "DELETE";

  useEffect(() => {
    if (!busy && submitting.current && !open) {
      submitting.current = false;
      focusTriggerWhenReady(trigger.current, false);
    }
  }, [busy, open]);

  async function loadPreview() {
    const form = trigger.current?.form;
    if (!form || busy) return;
    const id = ++request.current;
    setToken("");
    setResult(null);
    try {
      const data = new FormData(form);
      data.delete("deleteToken");
      data.delete("deleteImpact");
      const next = await preview(data);
      if (id === request.current) setResult(next);
    } catch {
      if (id === request.current)
        setResult({ error: "Unable to check the impact. Try again." });
    }
  }

  function close() {
    request.current++;
    setOpen(false);
    setResult(null);
    setToken("");
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        disabled={busy}
        className={triggerClassName ?? buttonClassName({ variant: "danger" })}
        onClick={() => {
          submitting.current = false;
          setOpen(true);
          void loadPreview();
        }}
      >
        {triggerIcon === undefined ? (
          <Trash2 aria-hidden="true" size={14} />
        ) : (
          triggerIcon
        )}
        <span>{triggerLabel}</span>
      </button>
      <ModalDialog
        open={open && !busy}
        busy={busy}
        onClose={close}
        onAfterClose={() => {
          if (busy) close();
          else focusTriggerWhenReady(trigger.current, false);
        }}
        initialFocusSelector="[data-cancel-delete]"
        title={title}
        description={description + " This cannot be undone."}
      >
        {children && <div onChange={loadPreview}>{children}</div>}
        <div
          id={impactId}
          aria-live="polite"
          className="rounded-lg border border-border bg-surface-muted px-3 py-2 text-sm wrap-anywhere whitespace-pre-line"
        >
          {result === null ? (
            "Checking impact…"
          ) : "error" in result ? (
            <>
              <p role="alert" className="text-danger">
                {result.error}
              </p>
              <button
                type="button"
                className={buttonClassName({
                  variant: "secondary",
                  className: "mt-2",
                })}
                onClick={loadPreview}
              >
                Retry
              </button>
            </>
          ) : (
            impact
          )}
        </div>
        <input type="hidden" name="deleteImpact" value={impact} />
        <label className={fieldLabelClassName}>
          Type <strong>DELETE</strong> to confirm permanent deletion
          <input
            className="mt-1.5 w-full"
            name="deleteToken"
            autoComplete="off"
            spellCheck={false}
            aria-describedby={impactId}
            disabled={!impact || busy}
            value={token}
            onChange={(event) => setToken(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
          />
        </label>
        <div className={dialogFooterClassName}>
          <button
            type="button"
            data-cancel-delete
            disabled={busy}
            className={buttonClassName({ variant: "secondary" })}
            onClick={close}
          >
            Cancel
          </button>
          <button
            type="submit"
            name={confirmName}
            value={confirmValue}
            disabled={!ready}
            className={buttonClassName({ variant: "danger" })}
            onClick={(event) => {
              if (!ready || submitting.current) event.preventDefault();
              else submitting.current = true;
            }}
          >
            Delete
          </button>
        </div>
      </ModalDialog>
    </>
  );
}
