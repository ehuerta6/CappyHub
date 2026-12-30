import { RRule } from "rrule";
import { Temporal } from "temporal-polyfill";

export type RecurrenceFrequency = "daily" | "weekly";
export type RecurrenceWeekday = "MO" | "TU" | "WE" | "TH" | "FR" | "SA" | "SU";

export type RecurrenceInput = {
  frequency: RecurrenceFrequency;
  interval: number;
  weekdays: RecurrenceWeekday[];
  count: number | null;
  until: string | null;
};

export type RecurrenceEditScope = "following" | "series";

/** Resolves the first date for an edit preview and its matching server mutation. */
export function recurrenceEditStart({
  scope,
  seriesStart,
  selectedKey,
  selectedDate,
  editedDate,
}: {
  scope: RecurrenceEditScope;
  seriesStart: string;
  selectedKey: string;
  selectedDate: string;
  editedDate: string;
}) {
  const start = scope === "following" ? selectedKey : seriesStart;
  const offset = Temporal.PlainDate.from(selectedDate).until(
    Temporal.PlainDate.from(editedDate),
  ).days;
  return Temporal.PlainDate.from(start).add({ days: offset }).toString();
}

const rruleDate = (date: Temporal.PlainDate) =>
  new Date(Date.UTC(date.year, date.month - 1, date.day, 12));

/** Expands bounded calendar dates. RRule dates are UTC carriers for PlainDate only. */
export function expandRecurrenceDates(
  startDate: string,
  input: RecurrenceInput,
  allowSingle = false,
): string[] {
  const start = Temporal.PlainDate.from(startDate);
  if (
    !Number.isInteger(input.interval) ||
    input.interval < 1 ||
    input.interval > 52
  )
    throw new Error("Choose a repeat interval from 1 through 52");
  if ((input.count === null) === (input.until === null))
    throw new Error("Choose either an occurrence count or an end date");
  if (
    input.count !== null &&
    (!Number.isInteger(input.count) ||
      input.count < (allowSingle ? 1 : 2) ||
      input.count > 500)
  )
    throw new Error("Choose between 2 and 500 occurrences");

  const selected = [...new Set(input.weekdays)];
  if (input.frequency === "daily" && selected.length)
    throw new Error("Choose weekdays only for weekly recurrence");
  if (input.frequency === "weekly" && !selected.length)
    throw new Error("Select at least one weekday");
  if (
    input.frequency === "weekly" &&
    !selected.includes(
      start.dayOfWeek === 7
        ? "SU"
        : (["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const)[
            start.dayOfWeek - 1
          ],
    )
  )
    throw new Error("The first date must be one of the selected weekdays");

  const untilDate = input.until ? Temporal.PlainDate.from(input.until) : null;
  if (untilDate && Temporal.PlainDate.compare(untilDate, start) < 0)
    throw new Error("The end date must be on or after the first date");

  const parsedOptions = RRule.parseString(canonicalRecurrenceRule(input));
  const rule = new RRule({
    ...parsedOptions,
    dtstart: rruleDate(start),
    ...(untilDate
      ? {
          until: new Date(
            Date.UTC(
              untilDate.year,
              untilDate.month - 1,
              untilDate.day,
              23,
              59,
              59,
            ),
          ),
        }
      : {}),
  });
  const dates = rule.all().map((date) => date.toISOString().slice(0, 10));
  if (!dates.length || dates[0] !== startDate || dates.length > 500)
    throw new Error(
      "This recurrence must include its first date and no more than 500 occurrences",
    );
  return dates;
}

/** Returns the canonical recurrence line stored and validated by PostgreSQL. */
export function canonicalRecurrenceRule(input: RecurrenceInput) {
  const parts = [
    `FREQ=${input.frequency === "daily" ? "DAILY" : "WEEKLY"}`,
    `INTERVAL=${input.interval}`,
  ];
  if (input.weekdays.length)
    parts.push(`BYDAY=${[...new Set(input.weekdays)].join(",")}`);
  if (input.count !== null) parts.push(`COUNT=${input.count}`);
  else if (input.until) parts.push(`UNTIL=${input.until.replaceAll("-", "")}`);
  return `RRULE:${parts.join(";")}`;
}

/** Reads only the canonical MVP rule format emitted by this module. */
export function recurrenceFromRule(rule: string): RecurrenceInput {
  const options = RRule.parseString(rule);
  const days = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
  const weekdays =
    options.byweekday === undefined
      ? []
      : Array.isArray(options.byweekday)
        ? options.byweekday
        : [options.byweekday];
  return {
    frequency: options.freq === RRule.DAILY ? "daily" : "weekly",
    interval: options.interval ?? 1,
    weekdays: weekdays.flatMap((day) =>
      day === null
        ? []
        : [
            typeof day === "string"
              ? day
              : days[typeof day === "number" ? day : day.weekday],
          ],
    ),
    count: options.count ?? null,
    until: options.until?.toISOString().slice(0, 10) ?? null,
  };
}

const WEEKDAY_ORDER: readonly RecurrenceWeekday[] = [
  "MO",
  "TU",
  "WE",
  "TH",
  "FR",
  "SA",
  "SU",
];

export const WEEKDAY_FULL_NAMES: Record<RecurrenceWeekday, string> = {
  MO: "Monday",
  TU: "Tuesday",
  WE: "Wednesday",
  TH: "Thursday",
  FR: "Friday",
  SA: "Saturday",
  SU: "Sunday",
};

const WEEKDAY_SHORT_NAMES: Record<RecurrenceWeekday, string> = {
  MO: "Mon",
  TU: "Tue",
  WE: "Wed",
  TH: "Thu",
  FR: "Fri",
  SA: "Sat",
  SU: "Sun",
};

/** Returns the RecurrenceWeekday code for a YYYY-MM-DD date string, or null if invalid. */
export function weekdayFromDate(date: string): RecurrenceWeekday | null {
  if (!date) return null;
  try {
    const parsed = Temporal.PlainDate.from(date);
    return WEEKDAY_ORDER[parsed.dayOfWeek - 1] ?? null;
  } catch {
    return null;
  }
}

function joinNaturalList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

/**
 * Formats a concise human-readable recurrence summary for UI display.
 * Pure presentation helper — does not alter recurrence calculation or storage.
 */
export function formatRecurrenceSummary({
  frequency,
  interval,
  weekdays,
  endMode,
  count,
  untilLabel,
}: {
  frequency: RecurrenceFrequency;
  interval: number;
  weekdays: RecurrenceWeekday[];
  endMode: "count" | "until";
  count?: number | null;
  untilLabel?: string | null;
}): string | null {
  if (!Number.isInteger(interval) || interval < 1 || interval > 52) return null;
  let cadence: string;

  if (frequency === "daily") {
    cadence = interval === 1 ? "Every day" : `Every ${interval} days`;
  } else {
    const ordered = WEEKDAY_ORDER.filter((day) => weekdays.includes(day));
    const isWeekdays =
      ordered.length === 5 && ordered.every((d, i) => d === WEEKDAY_ORDER[i]);
    const isEveryDay = ordered.length === 7;

    if (ordered.length === 0) {
      cadence = interval === 1 ? "Every week" : `Every ${interval} weeks`;
    } else if (isEveryDay && interval === 1) {
      cadence = "Every day of the week";
    } else if (isWeekdays && interval === 1) {
      cadence = "Every weekday (Mon–Fri)";
    } else {
      const names =
        ordered.length <= 2
          ? ordered.map((d) => WEEKDAY_FULL_NAMES[d])
          : ordered.map((d) => WEEKDAY_SHORT_NAMES[d]);
      const dayList = joinNaturalList(names);
      cadence =
        interval === 1
          ? `Every ${dayList}`
          : `Every ${interval} weeks on ${dayList}`;
    }
  }

  if (
    endMode === "count" &&
    count !== null &&
    count !== undefined &&
    Number.isInteger(count) &&
    count >= 1
  ) {
    return `${cadence} for ${count} ${count === 1 ? "occurrence" : "occurrences"}`;
  }
  if (endMode === "until" && untilLabel) {
    return `${cadence} until ${untilLabel}`;
  }
  return cadence;
}

/**
 * Formats a persisted canonical RRULE string into a human-readable summary.
 */
export function formatRecurrenceRuleSummary(
  rule: string,
  formatDate: (date: string) => string = (date) => date,
): string | null {
  const recurrence = recurrenceFromRule(rule);
  return formatRecurrenceSummary({
    frequency: recurrence.frequency,
    interval: recurrence.interval,
    weekdays: recurrence.weekdays,
    endMode: recurrence.count !== null ? "count" : "until",
    count: recurrence.count,
    untilLabel: recurrence.until ? formatDate(recurrence.until) : null,
  });
}
