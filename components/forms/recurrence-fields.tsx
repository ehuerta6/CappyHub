"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import {
  WEEKDAY_FULL_NAMES,
  expandRecurrenceDates,
  formatRecurrenceSummary,
  recurrenceEditStart,
  weekdayFromDate,
  type RecurrenceEditScope,
  type RecurrenceInput,
  type RecurrenceWeekday,
} from "@/lib/recurrence";
import {
  submittedValue,
  submittedValues,
  type FormFieldErrors,
  type FormValues,
} from "@/lib/form-feedback";
import { Plus } from "lucide-react";
import { buttonClassName, FieldError } from "@/components/ui";

const weekdays: readonly [RecurrenceWeekday, string][] = [
  ["MO", "Mon"],
  ["TU", "Tue"],
  ["WE", "Wed"],
  ["TH", "Thu"],
  ["FR", "Fri"],
  ["SA", "Sat"],
  ["SU", "Sun"],
];

function formatPreviewDate(date: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
}

export function RecurrenceFields({
  recordType,
  initial,
  values,
  fieldErrors = {},
  firstDate = "",
  editPreview,
}: {
  recordType: "Event" | "Task";
  initial?: RecurrenceInput;
  values?: FormValues;
  fieldErrors?: FormFieldErrors;
  firstDate?: string;
  editPreview?: {
    scope: RecurrenceEditScope;
    seriesStart: string;
    selectedKey: string;
    selectedDate: string;
  };
}) {
  const prefix = recordType.toLowerCase();
  const firstWeekdayRef = useRef<HTMLInputElement>(null);
  const fieldsRef = useRef<HTMLFieldSetElement>(null);
  const [frequency, setFrequency] = useState(() =>
    submittedValue(
      values,
      "recurrence_frequency",
      initial?.frequency ?? "none",
    ),
  );
  const [endMode, setEndMode] = useState<"count" | "until">(() =>
    submittedValue(
      values,
      "recurrence_end_mode",
      initial?.until ? "until" : "count",
    ) === "until"
      ? "until"
      : "count",
  );
  function activateEndRow(
    event: MouseEvent<HTMLDivElement>,
    mode: "count" | "until",
  ) {
    // Leave native radio navigation intact and avoid stealing focus on Tab.
    if (!event.detail || (event.target as Element).closest("label")) return;
    const field = event.currentTarget.querySelector<HTMLInputElement>(
      "input:not([type=radio])",
    );
    if (field === event.target) return;
    setEndMode(mode);
    requestAnimationFrame(() => field?.focus());
  }

  const [interval, setInterval] = useState(() =>
    submittedValue(
      values,
      "recurrence_interval",
      String(initial?.interval ?? 1),
    ),
  );
  const [count, setCount] = useState(() =>
    submittedValue(values, "recurrence_count", String(initial?.count ?? 12)),
  );
  const [until, setUntil] = useState(() =>
    submittedValue(values, "recurrence_until", initial?.until ?? ""),
  );
  // An unset selection follows the first date. An explicit empty selection
  // must stay empty, including after a failed submission.
  const [chosenWeekdays, setChosenWeekdays] = useState<
    RecurrenceWeekday[] | null
  >(() => {
    if (
      values?.recurrence_frequency === "weekly" &&
      values.recurrence_weekdays !== undefined
    ) {
      const submitted = submittedValues(values, "recurrence_weekdays");
      return weekdays
        .map(([day]) => day)
        .filter((day) => submitted.includes(day));
    }
    return initial?.weekdays.length ? initial.weekdays : null;
  });
  const [previewDate, setPreviewDate] = useState(firstDate);

  useEffect(() => {
    const form = fieldsRef.current?.closest("form");
    if (!form) return;
    const name = recordType === "Event" ? "event_date" : "due_date";
    const updateDate = () => {
      const input = form.elements.namedItem(name) as HTMLInputElement | null;
      setPreviewDate(input?.value ?? "");
    };
    updateDate();
    form.addEventListener("input", updateDate);
    form.addEventListener("change", updateDate);
    return () => {
      form.removeEventListener("input", updateDate);
      form.removeEventListener("change", updateDate);
    };
  }, [recordType]);

  const effectiveStartDate = (() => {
    if (!previewDate) return "";
    if (!editPreview) return initial ? "" : previewDate;
    try {
      return recurrenceEditStart({
        ...editPreview,
        editedDate: previewDate,
      });
    } catch {
      return "";
    }
  })();

  const startWeekday = weekdayFromDate(effectiveStartDate);

  const selectedWeekdays =
    chosenWeekdays ?? (startWeekday ? [startWeekday] : []);

  const toggleWeekday = (day: RecurrenceWeekday) => {
    setChosenWeekdays(
      selectedWeekdays.includes(day)
        ? selectedWeekdays.filter((item) => item !== day)
        : [...selectedWeekdays, day],
    );
  };

  let summarySentence: string | null = null;
  let previewDates: string[] | null = null;
  if (frequency === "daily" || frequency === "weekly") {
    const recurrence: RecurrenceInput = {
      frequency,
      interval: Number(interval),
      weekdays: frequency === "weekly" ? selectedWeekdays : [],
      count: endMode === "count" ? Number(count) : null,
      until: endMode === "until" ? until : null,
    };
    try {
      if (effectiveStartDate && (endMode === "count" || until)) {
        previewDates = expandRecurrenceDates(
          effectiveStartDate,
          recurrence,
          Boolean(editPreview),
        );
        summarySentence = formatRecurrenceSummary({
          ...recurrence,
          endMode,
          untilLabel: recurrence.until
            ? formatPreviewDate(recurrence.until)
            : null,
        });
      }
    } catch {
      // This preview is informational; server validation remains authoritative.
    }
  }

  const missingStartWeekday =
    frequency === "weekly" &&
    Boolean(startWeekday) &&
    !selectedWeekdays.includes(startWeekday!);

  const frequencyOptions: readonly { value: string; label: string }[] = initial
    ? [
        { value: "daily", label: "Daily" },
        { value: "weekly", label: "Weekly" },
      ]
    : [
        { value: "none", label: "Does not repeat" },
        { value: "daily", label: "Daily" },
        { value: "weekly", label: "Weekly" },
      ];

  const minCount = initial ? 1 : 2;
  const intervalUnit = `${frequency === "daily" ? "day" : "week"}${Number(interval) === 1 ? "" : "s"}`;

  return (
    <fieldset
      ref={fieldsRef}
      className={`recurrence-fields${frequency === "none" ? "" : " recurrence-fields-expanded"}`}
    >
      <legend>Optional recurrence</legend>

      <div className="recurrence-header-row">
        <div
          className="recurrence-frequency-group"
          role="radiogroup"
          aria-label="Repeat"
          aria-invalid={Boolean(fieldErrors.recurrence_frequency)}
          aria-describedby={
            fieldErrors.recurrence_frequency
              ? `${prefix}-recurrence-frequency-error`
              : undefined
          }
        >
          <span className="recurrence-field-label">Repeat</span>
          <div className="segmented-control">
            {frequencyOptions.map((option) => {
              const active = frequency === option.value;
              return (
                <label
                  key={option.value}
                  data-active={active ? "true" : undefined}
                  className="segmented-control__item"
                >
                  <input
                    type="radio"
                    name="recurrence_frequency"
                    value={option.value}
                    checked={active}
                    onChange={() => setFrequency(option.value)}
                    className="sr-only"
                  />
                  <span>{option.label}</span>
                </label>
              );
            })}
          </div>
          <FieldError id={`${prefix}-recurrence-frequency-error`}>
            {fieldErrors.recurrence_frequency}
          </FieldError>
        </div>

        {frequency !== "none" && (
          <div className="recurrence-interval-group">
            <label
              htmlFor={`${prefix}-recurrence-interval`}
              className="recurrence-field-label"
            >
              Repeat every
            </label>
            <div className="recurrence-interval-control">
              <input
                id={`${prefix}-recurrence-interval`}
                aria-label="Repeat interval"
                name="recurrence_interval"
                type="number"
                aria-invalid={Boolean(fieldErrors.recurrence_interval)}
                aria-describedby={
                  fieldErrors.recurrence_interval
                    ? `${prefix}-recurrence-interval-error`
                    : undefined
                }
                min="1"
                max="52"
                step="1"
                value={interval}
                onChange={(event) => setInterval(event.target.value)}
                required
                className="recurrence-number-input"
              />
              <span className="recurrence-unit-label">{intervalUnit}</span>
            </div>
            <FieldError id={`${prefix}-recurrence-interval-error`}>
              {fieldErrors.recurrence_interval}
            </FieldError>
          </div>
        )}
      </div>

      {frequency !== "none" && (
        <div className="recurrence-builder-body">
          {frequency === "weekly" && (
            <fieldset
              className="recurrence-weekdays-group"
              aria-invalid={Boolean(fieldErrors.recurrence_weekdays)}
              aria-describedby={
                fieldErrors.recurrence_weekdays
                  ? `${prefix}-recurrence-weekdays-error`
                  : undefined
              }
            >
              <legend className="recurrence-field-label">
                Repeat on
                {startWeekday ? (
                  <span className="ml-1.5 font-normal text-muted">
                    (starts on {WEEKDAY_FULL_NAMES[startWeekday]})
                  </span>
                ) : null}
              </legend>
              <div className="recurrence-weekday-pills">
                {weekdays.map(([value, label]) => {
                  const checked = selectedWeekdays.includes(value);
                  const isStartDay = startWeekday === value;
                  return (
                    <label
                      key={value}
                      data-active={checked ? "true" : undefined}
                      data-start-day={isStartDay ? "true" : undefined}
                      className="recurrence-weekday-pill"
                    >
                      <input
                        type="checkbox"
                        ref={isStartDay ? firstWeekdayRef : undefined}
                        name="recurrence_weekdays"
                        value={value}
                        checked={checked}
                        onChange={() => toggleWeekday(value)}
                        className="sr-only"
                      />
                      <span>{label}</span>
                    </label>
                  );
                })}
              </div>
              {missingStartWeekday && startWeekday && (
                <div className="recurrence-inline-hint">
                  <span>
                    Include {WEEKDAY_FULL_NAMES[startWeekday]} (the first date)
                    to generate this weekly schedule.
                  </span>
                  <button
                    type="button"
                    className={buttonClassName({
                      variant: "secondary",
                      size: "sm",
                    })}
                    onClick={() => {
                      toggleWeekday(startWeekday);
                      firstWeekdayRef.current?.focus();
                    }}
                  >
                    <Plus aria-hidden="true" size={13} />
                    <span>Include {WEEKDAY_FULL_NAMES[startWeekday]}</span>
                  </button>
                </div>
              )}
              <FieldError id={`${prefix}-recurrence-weekdays-error`}>
                {fieldErrors.recurrence_weekdays}
              </FieldError>
            </fieldset>
          )}

          <fieldset
            className="recurrence-ends-group"
            aria-invalid={Boolean(fieldErrors.recurrence_end_mode)}
            aria-describedby={
              fieldErrors.recurrence_end_mode
                ? `${prefix}-recurrence-end-mode-error`
                : undefined
            }
          >
            <legend className="recurrence-field-label">Ends</legend>
            <div className="recurrence-ends-options">
              <div
                className={`recurrence-end-row${endMode === "count" ? " recurrence-end-row--active" : ""}`}
                onClick={(event) => activateEndRow(event, "count")}
              >
                <label className="recurrence-end-radio">
                  <input
                    type="radio"
                    name="recurrence_end_mode"
                    value="count"
                    checked={endMode === "count"}
                    onChange={() => setEndMode("count")}
                  />
                  <span>After</span>
                </label>
                <input
                  aria-label={`Occurrences (records generated; ${minCount}–500)`}
                  name="recurrence_count"
                  type="number"
                  disabled={endMode !== "count"}
                  aria-invalid={Boolean(fieldErrors.recurrence_count)}
                  aria-describedby={
                    fieldErrors.recurrence_count
                      ? `${prefix}-recurrence-count-error`
                      : undefined
                  }
                  min={minCount}
                  max="500"
                  step="1"
                  value={count}
                  onChange={(event) => setCount(event.target.value)}
                  required={endMode === "count"}
                  className="recurrence-number-input disabled:pointer-events-none"
                />
                <span className="recurrence-unit-label">
                  occurrences{" "}
                  <span className="text-xs text-muted">({minCount}–500)</span>
                </span>
              </div>
              <FieldError id={`${prefix}-recurrence-count-error`}>
                {fieldErrors.recurrence_count}
              </FieldError>

              <div
                className={`recurrence-end-row${endMode === "until" ? " recurrence-end-row--active" : ""}`}
                onClick={(event) => activateEndRow(event, "until")}
              >
                <label className="recurrence-end-radio">
                  <input
                    type="radio"
                    name="recurrence_end_mode"
                    value="until"
                    checked={endMode === "until"}
                    onChange={() => setEndMode("until")}
                  />
                  <span>On date</span>
                </label>
                <input
                  aria-label="End date (inclusive)"
                  name="recurrence_until"
                  type="date"
                  disabled={endMode !== "until"}
                  aria-invalid={Boolean(fieldErrors.recurrence_until)}
                  aria-describedby={
                    fieldErrors.recurrence_until
                      ? `${prefix}-recurrence-until-error`
                      : undefined
                  }
                  value={until}
                  onChange={(event) => setUntil(event.target.value)}
                  required={endMode === "until"}
                  className="recurrence-date-input disabled:pointer-events-none"
                />
                <span className="text-xs text-muted">inclusive</span>
              </div>
              <FieldError id={`${prefix}-recurrence-until-error`}>
                {fieldErrors.recurrence_until}
              </FieldError>
            </div>
            <FieldError id={`${prefix}-recurrence-end-mode-error`}>
              {fieldErrors.recurrence_end_mode}
            </FieldError>
          </fieldset>

          <section
            aria-label="Schedule preview"
            aria-live="polite"
            className="recurrence-summary-card"
          >
            <div className="recurrence-summary-header">
              <span className="recurrence-summary-kicker">
                Schedule summary
              </span>
              {previewDates && (
                <span className="recurrence-summary-meta tabular-nums">
                  {previewDates.length}{" "}
                  {previewDates.length === 1 ? "occurrence" : "occurrences"}
                  {" · "}Last occurrence:{" "}
                  {formatPreviewDate(previewDates.at(-1)!)}
                </span>
              )}
            </div>

            {summarySentence && (
              <p className="recurrence-summary-sentence">{summarySentence}.</p>
            )}

            {previewDates ? (
              <div className="recurrence-upcoming-block">
                <ol className="recurrence-preview-dates">
                  {previewDates.slice(0, 5).map((date) => (
                    <li key={date}>{formatPreviewDate(date)}</li>
                  ))}
                </ol>
                {previewDates.length > 5 && (
                  <p className="recurrence-preview-more">
                    Showing the first 5 dates of {previewDates.length}.
                  </p>
                )}
              </div>
            ) : (
              <p className="recurrence-preview-empty">
                {initial && !editPreview
                  ? "A schedule preview is unavailable for this edit scope."
                  : "Complete valid recurrence details and choose a first date to preview the schedule."}
              </p>
            )}
          </section>

          <p className="recurrence-semantics-note">
            Each {recordType} keeps its own workflow and points as a separate
            record, and can be edited individually, from a date forward, or
            across the whole series.
          </p>
        </div>
      )}
    </fieldset>
  );
}
