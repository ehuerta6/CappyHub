import { describe, expect, it } from "vitest";
import {
  auditActionTone,
  auditEntityHref,
  categorizeAuditEntry,
  extractAuditDiffs,
  extractAuditMetadata,
  formatAuditActionLabel,
  formatAuditDayHeading,
  formatAuditSummary,
  matchesAuditSearch,
} from "@/lib/audit-log";

describe("lib/audit-log", () => {
  it("categorizes actions and entity types accurately", () => {
    expect(categorizeAuditEntry("officer.role_changed", "officer")).toBe(
      "officers",
    );
    expect(categorizeAuditEntry("event.created", "event")).toBe("events");
    expect(categorizeAuditEntry("task.completed", "task")).toBe("tasks");
    expect(
      categorizeAuditEntry("points.manual_created", "point_transaction"),
    ).toBe("points");
    expect(categorizeAuditEntry("warning.created", "officer_warning")).toBe(
      "warnings",
    );
    expect(categorizeAuditEntry("branch.created", "branch")).toBe("catalogs");
  });

  it("assigns semantic badge tones", () => {
    expect(auditActionTone("event.created")).toBe("green");
    expect(auditActionTone("event.cancelled")).toBe("red");
    expect(auditActionTone("officer.role_changed")).toBe("amber");
    expect(auditActionTone("event.updated")).toBe("blue");
    expect(auditActionTone("custom.noop")).toBe("neutral");
  });

  it("formats known and fallback action labels", () => {
    expect(formatAuditActionLabel("points.correction_created")).toBe(
      "Point correction",
    );
    expect(formatAuditActionLabel("branch.renamed")).toBe("Branch · Renamed");
  });

  it("formats human-readable summaries for role changes and point awards", () => {
    expect(
      formatAuditSummary({
        action: "officer.role_changed",
        entity_type: "officer",
        entity_id: "7",
        details: {
          officer_name: "Grace Hopper",
          old_role: "officer",
          new_role: "admin",
        },
      }),
    ).toBe("Grace Hopper: Officer → Admin");

    expect(
      formatAuditSummary({
        action: "points.manual_created",
        entity_type: "point_transaction",
        entity_id: "99",
        details: {
          points: 5,
          officer_name: "Alan Turing",
          reason: "Workshop lead",
        },
      }),
    ).toBe("+5 pts for Alan Turing — Workshop lead");
  });

  it("resolves navigable entity routes", () => {
    expect(auditEntityHref("officer", "12")).toBe("/officers/12");
    expect(auditEntityHref("event", "45")).toBe("/events/45");
    expect(auditEntityHref("task", "8")).toBe("/tasks/8");
    expect(auditEntityHref("point_transaction", "99")).toBe(
      "/points?view=history",
    );
    expect(auditEntityHref("academic_period", "3")).toBe("/admin/periods");
    expect(auditEntityHref("unknown_table", "1")).toBeNull();
  });

  it("extracts before/after diffs and old/new pairs", () => {
    expect(
      extractAuditDiffs({
        before: {
          name: "Old Event",
          location: "Room 101",
          status: "scheduled",
        },
        after: { name: "New Event", location: "Room 101", status: "cancelled" },
      }),
    ).toEqual([
      {
        field: "name",
        label: "Name",
        before: "Old Event",
        after: "New Event",
      },
      {
        field: "status",
        label: "Status",
        before: "scheduled",
        after: "cancelled",
      },
    ]);

    expect(
      extractAuditDiffs({
        old_role: "officer",
        new_role: "lead",
      }),
    ).toEqual([
      {
        field: "role",
        label: "Role",
        before: "officer",
        after: "lead",
      },
    ]);
  });

  it("extracts flat metadata excluding before/after", () => {
    expect(
      extractAuditMetadata({
        before: { a: 1 },
        after: { a: 2 },
        reason: "Correction",
        points: 3,
        empty: "",
      }),
    ).toEqual([
      { key: "reason", label: "Reason", value: "Correction" },
      { key: "points", label: "Points", value: "3" },
    ]);
  });

  it("groups timestamps into Today, Yesterday, and calendar dates in Denver time", () => {
    const now = new Date("2026-12-27T18:00:00Z"); // 11:00 AM MT Dec 27
    expect(formatAuditDayHeading("2026-12-27T17:00:00Z", now).label).toBe(
      "Today",
    );
    expect(formatAuditDayHeading("2026-12-26T20:00:00Z", now).label).toBe(
      "Yesterday",
    );
    expect(formatAuditDayHeading("2026-12-20T20:00:00Z", now).label).toBe(
      "Dec 20, 2026",
    );
  });

  it("matches search across action, actor, summary, and details", () => {
    const row = {
      id: 1,
      action: "event.cancelled",
      actor_id: "u1",
      actor_officer_id: 3,
      created_at: "2026-12-27T18:00:00Z",
      entity_type: "event",
      entity_id: "55",
      details: { event_name: "Mock Interview", reason: "Weather" },
      actor: { id: 3, name: "Emiliano" },
    };

    expect(matchesAuditSearch(row, "weather")).toBe(true);
    expect(matchesAuditSearch(row, "emiliano")).toBe(true);
    expect(matchesAuditSearch(row, "55")).toBe(true);
    expect(matchesAuditSearch(row, "unrelated")).toBe(false);
  });
});

it.each(["event_type", "event_location", "task_type"])(
  "groups %s changes with catalogs",
  (entity) => {
    expect(categorizeAuditEntry(entity + ".created", entity)).toBe("catalogs");
  },
);

it("keeps deletion, creation and list snapshots visible", () => {
  expect(
    extractAuditMetadata({ before: { phrase: "Hello" }, after: null }),
  ).toEqual([{ key: "before", label: "Before", value: '{"phrase":"Hello"}' }]);
  expect(extractAuditMetadata({ after: { id: 1 } })[0].value).toBe('{"id":1}');
  expect(
    extractAuditMetadata({ before: [1], after: [2] }).map((item) => item.value),
  ).toEqual(["[1]", "[2]"]);
});
