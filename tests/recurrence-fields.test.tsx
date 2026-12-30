import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { RecurrenceScope } from "@/components/forms/recurrence-scope";
import { RecurrenceFields } from "@/components/forms/recurrence-fields";
import {
  expandRecurrenceDates,
  recurrenceEditStart,
  type RecurrenceEditScope,
  type RecurrenceInput,
} from "@/lib/recurrence";

const renderFields = (
  recurrence: RecurrenceInput,
  firstDate = "2026-10-06",
  recordType: "Event" | "Task" = "Event",
  editPreview?: {
    scope: RecurrenceEditScope;
    seriesStart: string;
    selectedKey: string;
    selectedDate: string;
  },
  editing = false,
) =>
  renderToStaticMarkup(
    <RecurrenceFields
      recordType={recordType}
      firstDate={firstDate}
      initial={editing ? recurrence : undefined}
      editPreview={editPreview}
      values={{
        recurrence_frequency: recurrence.frequency,
        recurrence_interval: String(recurrence.interval),
        recurrence_weekdays: recurrence.weekdays,
        recurrence_end_mode: recurrence.count === null ? "until" : "count",
        recurrence_count: String(recurrence.count ?? ""),
        recurrence_until: recurrence.until ?? "",
      }}
    />,
  );

const labelDate = (date: string) =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));

it("previews daily occurrences from the canonical recurrence expansion", () => {
  const recurrence: RecurrenceInput = {
    frequency: "daily",
    interval: 2,
    weekdays: [],
    count: 3,
    until: null,
  };
  const html = renderFields(recurrence);
  const dates = expandRecurrenceDates("2026-10-06", recurrence);

  expect(html).toContain("every");
  expect(html).toContain("days");
  expect(html).toContain("Occurrences (records generated; 2–500)");
  expect(html).toContain("3 occurrences · Last occurrence:");
  for (const date of dates) expect(html).toContain(labelDate(date));
});

it("labels weekly recurrence in weeks and previews a normal weekly schedule", () => {
  const recurrence: RecurrenceInput = {
    frequency: "weekly",
    interval: 1,
    weekdays: ["TU"],
    count: 4,
    until: null,
  };
  const html = renderFields(recurrence);
  const dates = expandRecurrenceDates("2026-10-06", recurrence);

  expect(html).toContain("week</span>");
  for (const date of dates) expect(html).toContain(labelDate(date));
});

it("previews the inclusive end date and suppresses an end date before the start", () => {
  const recurrence: RecurrenceInput = {
    frequency: "weekly",
    interval: 1,
    weekdays: ["TU"],
    count: null,
    until: "2026-10-27",
  };
  const dates = expandRecurrenceDates("2026-10-06", recurrence);
  const html = renderFields(recurrence);

  expect(dates).toEqual([
    "2026-10-06",
    "2026-10-13",
    "2026-10-20",
    "2026-10-27",
  ]);
  for (const date of dates) expect(html).toContain(labelDate(date));

  const invalid = renderFields({ ...recurrence, until: "2026-10-05" });
  expect(invalid).toContain("Complete valid recurrence details");
  expect(invalid).not.toContain("Every Tuesday");
  expect(invalid).not.toContain("<li>");
});

it("makes the 15-week regression schedule and its long span visible", () => {
  const recurrence: RecurrenceInput = {
    frequency: "weekly",
    interval: 15,
    weekdays: ["TU"],
    count: 10,
    until: null,
  };
  const html = renderFields(recurrence);
  const dates = expandRecurrenceDates("2026-10-06", recurrence);

  expect(html).toContain("weeks</span>");
  expect(html).toContain("Showing the first 5 dates of 10.");
  expect(html).toContain("10 occurrences · Last occurrence:");
  expect(html).toContain(labelDate(dates[1]));
  expect(html).toContain(labelDate(dates.at(-1)!));
  expect(dates.at(-1)).toBe("2029-05-08");
});

it("does not throw or show an authoritative schedule for incomplete fields", () => {
  const recurrence: RecurrenceInput = {
    frequency: "weekly",
    interval: 1,
    weekdays: [],
    count: 4,
    until: null,
  };

  expect(() => renderFields(recurrence, "")).not.toThrow();
  const html = renderFields(recurrence, "");
  expect(html).toContain("Complete valid recurrence details");
  expect(html).not.toContain("<li>");
});

it("uses the same optional recurrence labels and controls for Events and Tasks", () => {
  const eventHtml = renderToStaticMarkup(
    <RecurrenceFields
      recordType="Event"
      values={{ recurrence_frequency: "none" }}
    />,
  );
  const taskHtml = renderToStaticMarkup(
    <RecurrenceFields
      recordType="Task"
      values={{ recurrence_frequency: "none" }}
    />,
  );

  for (const html of [eventHtml, taskHtml]) {
    expect(html).toContain("<legend>Optional recurrence</legend>");
    expect(html).toContain("Repeat");
    expect(html).toContain("Does not repeat");
    expect(html).toContain("Daily");
    expect(html).toContain("Weekly");
  }
  expect(eventHtml).not.toContain("Each scheduled occurrence is created");
  expect(taskHtml).not.toContain("Each scheduled occurrence is created");
});

it("does not guess a schedule when an edit scope lacks canonical context", () => {
  const recurrence: RecurrenceInput = {
    frequency: "weekly",
    interval: 1,
    weekdays: ["TU"],
    count: 4,
    until: null,
  };
  const html = renderFields(recurrence, "2027-01-22", "Event", undefined, true);

  expect(html).toContain(
    "A schedule preview is unavailable for this edit scope.",
  );
  expect(html).not.toContain("<li>");
});

it("previews supported recurring edits from the canonical scope start", () => {
  const recurrence: RecurrenceInput = {
    frequency: "weekly",
    interval: 1,
    weekdays: ["TH"],
    count: 4,
    until: null,
  };
  const editPreview = {
    scope: "following" as const,
    seriesStart: "2026-10-06",
    selectedKey: "2027-01-19",
    selectedDate: "2027-01-20",
  };
  const html = renderFields(
    recurrence,
    "2027-01-22",
    "Event",
    editPreview,
    true,
  );
  const start = recurrenceEditStart({
    ...editPreview,
    editedDate: "2027-01-22",
  });
  const dates = expandRecurrenceDates(start, recurrence, true);

  for (const date of dates) expect(html).toContain(labelDate(date));
});

it("uses the same recurrence preview behavior for Tasks as for Events", () => {
  const recurrence: RecurrenceInput = {
    frequency: "daily",
    interval: 2,
    weekdays: [],
    count: 3,
    until: null,
  };

  const eventHtml = renderFields(recurrence, "2026-10-06", "Event");
  const taskHtml = renderFields(recurrence, "2026-10-06", "Task");
  for (const date of expandRecurrenceDates("2026-10-06", recurrence)) {
    expect(eventHtml).toContain(labelDate(date));
    expect(taskHtml).toContain(labelDate(date));
  }
  expect(taskHtml).toContain("Each Task keeps");
});

it("renders a concise natural-language schedule summary and missing-start-day hint", () => {
  const validHtml = renderFields(
    {
      frequency: "weekly",
      interval: 1,
      weekdays: ["TU", "TH"],
      count: 6,
      until: null,
    },
    "2026-10-06",
    "Event",
  );
  expect(validHtml).toContain("Every Tuesday and Thursday for 6 occurrences.");

  const mismatchedHtml = renderFields(
    {
      frequency: "weekly",
      interval: 1,
      weekdays: ["MO"],
      count: 6,
      until: null,
    },
    "2026-10-06",
    "Event",
  );
  expect(mismatchedHtml).toContain(
    "Include Tuesday (the first date) to generate this weekly schedule.",
  );
  expect(mismatchedHtml).toContain("<span>Include Tuesday</span>");
  expect(mismatchedHtml).not.toContain("Every Monday");
});

it.each(["", "0", "1.5", "53"])(
  "withholds the schedule for invalid interval %j",
  (interval) => {
    const html = renderToStaticMarkup(
      <RecurrenceFields
        recordType="Task"
        firstDate="2026-10-06"
        values={{
          recurrence_frequency: "weekly",
          recurrence_interval: interval,
          recurrence_weekdays: ["TU"],
          recurrence_end_mode: "count",
          recurrence_count: "4",
        }}
      />,
    );
    expect(html).toContain("Complete valid recurrence details");
    expect(html).not.toContain("Every ");
    expect(html).not.toContain("Last occurrence:");
  },
);

it("preserves an explicitly cleared weekday selection", () => {
  const html = renderFields({
    frequency: "weekly",
    interval: 1,
    weekdays: [],
    count: 2,
    until: null,
  });
  expect(html).toContain("<span>Include Tuesday</span>");
  expect(html).not.toContain("Every ");
});

it.each(["following", "series"] as const)(
  "previews an implicit weekly rule from the %s anchor despite a moved occurrence",
  (scope) => {
    const html = renderToStaticMarkup(
      <RecurrenceFields
        recordType="Event"
        firstDate="2026-10-14"
        initial={{
          frequency: "weekly",
          interval: 1,
          weekdays: [],
          count: 2,
          until: null,
        }}
        editPreview={{
          scope,
          seriesStart: "2026-10-06",
          selectedKey: "2026-10-13",
          selectedDate: "2026-10-14",
        }}
      />,
    );
    expect(html).toContain("Every Tuesday for 2 occurrences.");
    expect(html).toContain(
      scope === "following" ? "Oct 20, 2026" : "Oct 6, 2026",
    );
    expect(html).not.toContain("<span>Include ");
  },
);

it("describes an implicit weekly series using its start and keeps its stored rule intact", () => {
  const rule = "RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=2";
  const html = renderToStaticMarkup(
    <RecurrenceScope
      series={{
        id: 1,
        revision: 3,
        recurrence_rule: rule,
        starts_on: "2026-10-06",
      }}
      requestKey="edit-test"
      recordType="Task"
      editing
      selectedKey="2026-10-13"
      selectedDate="2026-10-14"
    />,
  );
  expect(html).toContain("Every Tuesday for 2 occurrences");
  expect(html).toContain(`name="recurrence_original_rule" value="${rule}"`);
});

it("enables only the selected ending field for validation and submission", () => {
  const daily = { frequency: "daily", interval: 2 } as const;
  const byCount = renderFields({
    ...daily,
    weekdays: [],
    count: 3,
    until: null,
  });
  const byDate = renderFields({
    ...daily,
    weekdays: [],
    count: null,
    until: "2026-10-10",
  });
  expect(byDate).toContain("Every 2 days until Oct 10, 2026.");
  expect(byCount).toContain("Every 2 days for 3 occurrences.");
  for (const [html, active, inactive] of [
    [byCount, "count", "until"],
    [byDate, "until", "count"],
  ]) {
    const field = (name: string) =>
      html.match(new RegExp(`<input[^>]*name="recurrence_${name}"[^>]*>`))?.[0];
    expect(field(active)).toContain(" required=");
    expect(field(active)).not.toContain(" disabled=");
    expect(field(inactive)).toContain(" disabled=");
    expect(field(inactive)).not.toContain(" required=");
  }
});
