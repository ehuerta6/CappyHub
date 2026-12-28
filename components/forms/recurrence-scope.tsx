"use client";

import { useState } from "react";
import { RecurrenceFields } from "./recurrence-fields";
import {
  formatRecurrenceSummary,
  recurrenceFromRule,
  weekdayFromDate,
} from "@/lib/recurrence";
import type { FormFieldErrors, FormValues } from "@/lib/form-feedback";

export const recurrenceScopeLabels = {
  occurrence: "This occurrence",
  following: "This and following occurrences",
  series: "All occurrences",
} as const;

const recurrenceScopeDescriptions = {
  occurrence:
    "Updates only this single record. Other occurrences in the series stay unchanged.",
  following:
    "Applies changed fields to this record and all future occurrences. Removed occurrences stay removed.",
  series:
    "Applies changed fields across every occurrence in the series. Each record keeps its own workflow history.",
} as const;

export type RecurrenceSeries = {
  id: number;
  revision: number;
  recurrence_rule: string;
  starts_on?: string | null;
};

export function RecurrenceScope({
  series,
  requestKey,
  recordType,
  editing = false,
  selectedKey,
  selectedDate,
  values,
  fieldErrors,
}: {
  series: RecurrenceSeries;
  requestKey: string;
  recordType: "Event" | "Task";
  editing?: boolean;
  selectedKey?: string | null;
  selectedDate?: string;
  values?: FormValues;
  fieldErrors?: FormFieldErrors;
}) {
  const [scope, setScope] =
    useState<keyof typeof recurrenceScopeLabels>("occurrence");
  const [changeRecurrence, setChangeRecurrence] = useState(false);

  const parsedSeriesRule = (() => {
    try {
      return recurrenceFromRule(series.recurrence_rule);
    } catch {
      return null;
    }
  })();

  const seriesWeekday = weekdayFromDate(series.starts_on ?? "");
  const currentRuleSummary = parsedSeriesRule
    ? formatRecurrenceSummary({
        frequency: parsedSeriesRule.frequency,
        interval: parsedSeriesRule.interval,
        weekdays:
          parsedSeriesRule.weekdays.length || !seriesWeekday
            ? parsedSeriesRule.weekdays
            : [seriesWeekday],
        endMode: parsedSeriesRule.until ? "until" : "count",
        count: parsedSeriesRule.count,
        untilLabel: parsedSeriesRule.until
          ? new Intl.DateTimeFormat("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
              timeZone: "UTC",
            }).format(new Date(`${parsedSeriesRule.until}T12:00:00Z`))
          : null,
      })
    : null;

  return (
    <fieldset className="event-recurrence-scope lg:col-span-2 space-y-3">
      <legend>
        {editing ? "Edit" : "Apply to"} recurring {recordType}
      </legend>
      <input type="hidden" name="recurrence_series_id" value={series.id} />
      <input type="hidden" name="recurrence_revision" value={series.revision} />
      <input type="hidden" name="mutation_request_key" value={requestKey} />
      {editing && (
        <>
          <input
            type="hidden"
            name="recurrence_original_rule"
            value={series.recurrence_rule}
          />
          <input
            type="hidden"
            name="recurrence_original_start"
            value={series.starts_on ?? ""}
          />
        </>
      )}

      {currentRuleSummary && (
        <p className="m-0 text-xs font-medium text-secondary">
          Current schedule:{" "}
          <span className="font-semibold text-foreground">
            {currentRuleSummary}
          </span>
        </p>
      )}

      <div
        className="segmented-control segmented-control--wrap"
        role="radiogroup"
        aria-label={`${editing ? "Edit" : "Apply"} scope`}
      >
        {(
          Object.entries(recurrenceScopeLabels) as [
            keyof typeof recurrenceScopeLabels,
            string,
          ][]
        ).map(([value, label]) => {
          const active = scope === value;
          return (
            <label
              key={value}
              data-active={active ? "true" : undefined}
              className="segmented-control__item"
            >
              <input
                type="radio"
                name="scope"
                value={value}
                checked={active}
                onChange={() => setScope(value)}
                className="sr-only"
              />
              <span>{label}</span>
            </label>
          );
        })}
      </div>

      <p className="m-0 text-xs text-muted">
        {recurrenceScopeDescriptions[scope]}
      </p>

      {editing && scope !== "occurrence" && (
        <div className="space-y-3 border-t border-border pt-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
            <input
              type="checkbox"
              name="change_recurrence"
              checked={changeRecurrence}
              onChange={(event) => setChangeRecurrence(event.target.checked)}
            />
            <span>Change repeating schedule</span>
          </label>
          {changeRecurrence && (
            <div className="space-y-2.5">
              <p className="m-0 text-xs text-muted">
                The count applies to the selected scope. For all occurrences,
                changing the date shifts the entire series by the same number of
                calendar days.
              </p>
              <RecurrenceFields
                recordType={recordType}
                initial={
                  parsedSeriesRule ?? recurrenceFromRule(series.recurrence_rule)
                }
                values={values}
                fieldErrors={fieldErrors}
                firstDate={selectedDate ?? ""}
                editPreview={
                  series.starts_on && selectedKey && selectedDate
                    ? {
                        scope: scope === "following" ? "following" : "series",
                        seriesStart: series.starts_on,
                        selectedKey,
                        selectedDate,
                      }
                    : undefined
                }
              />
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}

/** Track submitted differences, including changes reverted before submission. */
export function changedFormFields(
  form: HTMLFormElement,
  original: Record<string, string | string[]>,
) {
  const data = new FormData(form);
  return Object.entries(original)
    .filter(([name, value]) => {
      const current = Array.isArray(value)
        ? data.getAll(name).map(String).sort()
        : String(data.get(name) ?? "");
      return (
        JSON.stringify(current) !==
        JSON.stringify(Array.isArray(value) ? [...value].sort() : value)
      );
    })
    .map(([name]) => (name === "branches" ? "branch_ids" : name));
}
