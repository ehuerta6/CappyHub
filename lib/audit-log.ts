import type { Route } from "next";
import { denverParts } from "./event-time";
import { formatCalendarDate, formatLabel } from "./presentation";

export type AuditLogCategory =
  "all" | "officers" | "events" | "tasks" | "points" | "warnings" | "catalogs";

export type AuditLogTone = "green" | "blue" | "amber" | "red" | "neutral";

export type AuditLogRow = {
  id: number;
  action: string;
  actor_id: string | null;
  actor_officer_id: number | null;
  created_at: string;
  entity_type: string;
  entity_id: string;
  details: unknown;
  actor?: { id: number; name: string } | null;
  resolvedEntityName?: string | null;
};

export type AuditDiffEntry = {
  field: string;
  label: string;
  before: string;
  after: string;
};

export type AuditDetailEntry = {
  key: string;
  label: string;
  value: string;
};

export const AUDIT_LOG_CATEGORIES: Array<{
  value: AuditLogCategory;
  label: string;
}> = [
  { value: "all", label: "All" },
  { value: "officers", label: "Officers" },
  { value: "events", label: "Events" },
  { value: "tasks", label: "Tasks" },
  { value: "points", label: "Points" },
  { value: "warnings", label: "Warnings" },
  { value: "catalogs", label: "Catalogs" },
];

export function isAuditLogCategory(value: string): value is AuditLogCategory {
  return AUDIT_LOG_CATEGORIES.some((item) => item.value === value);
}

/** Map an audit log action/entity_type into a top-level filter category. */
export function categorizeAuditEntry(
  action: string,
  entityType: string,
): Exclude<AuditLogCategory, "all"> {
  const a = action.toLowerCase();
  const e = entityType.toLowerCase();

  if (["event_type", "event_location", "task_type"].includes(e))
    return "catalogs";
  if (a.startsWith("warning") || e.includes("warning")) return "warnings";
  if (a.startsWith("point") || e.includes("point")) return "points";
  if (a.startsWith("event") || e.includes("event") || e.includes("time_slot"))
    return "events";
  if (a.startsWith("task") || e.includes("task")) return "tasks";
  if (a.startsWith("officer") || a.startsWith("auth") || e.includes("officer"))
    return "officers";
  return "catalogs";
}

/** Semantic badge tone for an audit action. */
export function auditActionTone(action: string): AuditLogTone {
  const a = action.toLowerCase();
  if (
    a.includes("delete") ||
    a.includes("remove") ||
    a.includes("cancel") ||
    a.includes("deactivat") ||
    a.includes("revoke") ||
    a.includes("reject") ||
    a.includes("warning")
  ) {
    return "red";
  }
  if (
    a.includes("create") ||
    a.includes("reactivat") ||
    a.includes("approv") ||
    a.includes("complete") ||
    a.includes("signup") ||
    a.includes("assign") ||
    a.includes("award") ||
    a.includes("link") ||
    a.includes("restore")
  ) {
    return "green";
  }
  if (
    a.includes("role") ||
    a.includes("correction") ||
    a.includes("signout") ||
    a.includes("no_longer_needed") ||
    a.includes("archive") ||
    a.includes("override")
  ) {
    return "amber";
  }
  if (
    a.includes("update") ||
    a.includes("edit") ||
    a.includes("sync") ||
    a.includes("attendance") ||
    a.includes("processed") ||
    a.includes("change")
  ) {
    return "blue";
  }
  return "neutral";
}

const KNOWN_ACTION_LABELS: Record<string, string> = {
  "officer.created": "Officer created",
  "officer.updated": "Officer updated",
  "officer.deactivated": "Officer deactivated",
  "officer.reactivated": "Officer reactivated",
  "officer.role_changed": "Role changed",
  "officer.auth_linked": "Auth account linked",
  "event.created": "Event created",
  "event.updated": "Event updated",
  "event.cancelled": "Event cancelled",
  "event.deleted": "Event deleted",
  "event.removed": "Event removed",
  "event.signup": "Event signup",
  "event.signout": "Event sign-out",
  "event.officer_assigned": "Officer assigned",
  "event.officer_removed": "Officer removed",
  "event.attendance_updated": "Attendance updated",
  "event.participation_processed": "Participation processed",
  "event.participation_awarded": "Participation awarded",
  "point.manual_created": "Manual points",
  "points.manual_created": "Manual points awarded",
  "points.correction_created": "Point correction",
  "points.participation_created": "Participation points",
  "points.task_created": "Task points",
  "points.removed": "Point transaction removed",
  "task.created": "Task created",
  "task.updated": "Task updated",
  "task.completed": "Task completed",
  "task.approved": "Task completion approved",
  "task.removed": "Task removed",
  "warning.created": "Warning issued",
  "warning.removed": "Warning removed",
};

/** Human-readable badge label for an audit action string. */
export function formatAuditActionLabel(action: string): string {
  const known = KNOWN_ACTION_LABELS[action];
  if (known) return known;
  return action
    .split(".")
    .map((part) => formatLabel(part))
    .join(" · ");
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function formatScalarValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value.trim() === "" ? "—" : value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function readStringField(
  record: Record<string, unknown> | null,
  keys: string[],
): string | null {
  if (!record) return null;
  for (const key of keys) {
    const raw = record[key];
    if (typeof raw === "string" && raw.trim().length > 0) {
      return raw.trim();
    }
  }
  return null;
}

/** Build a concise human-readable summary sentence for an audit row. */
export function formatAuditSummary(row: {
  action: string;
  entity_type: string;
  entity_id: string;
  details: unknown;
  resolvedEntityName?: string | null;
}): string {
  const details = asRecord(row.details);
  const after = asRecord(details?.after);
  const before = asRecord(details?.before);

  const entityName =
    row.resolvedEntityName?.trim() ||
    readStringField(details, [
      "officer_name",
      "event_name",
      "task_title",
      "title",
      "name",
      "label",
    ]) ||
    readStringField(after, ["name", "title", "label"]) ||
    readStringField(before, ["name", "title", "label"]);

  if (row.action === "officer.role_changed" && details) {
    const oldRole = readStringField(details, ["old_role", "from_role"]);
    const newRole = readStringField(details, ["new_role", "to_role"]);
    const target = entityName ?? `Officer #${row.entity_id}`;
    if (oldRole && newRole) {
      return `${target}: ${formatLabel(oldRole)} → ${formatLabel(newRole)}`;
    }
  }

  if (
    (row.action === "points.manual_created" ||
      row.action === "point.manual_created" ||
      row.action === "points.correction_created" ||
      row.action === "points.participation_created" ||
      row.action === "points.task_created") &&
    details
  ) {
    const rawPts = details.points;
    const pts =
      typeof rawPts === "number"
        ? rawPts
        : typeof rawPts === "string" && rawPts.trim() !== ""
          ? Number(rawPts)
          : NaN;
    const reason = readStringField(details, ["reason", "note"]);
    const target = readStringField(details, ["officer_name"]);
    const resolved = row.resolvedEntityName?.trim() || null;
    const parts: string[] = [];
    if (Number.isFinite(pts)) {
      parts.push(`${pts >= 0 ? "+" : ""}${pts} pts`);
    }
    if (target) {
      parts.push(`for ${target}`);
      if (reason) parts.push(`— ${reason}`);
    } else if (resolved) {
      parts.push(`· ${resolved}`);
    } else if (reason) {
      parts.push(`— ${reason}`);
    }
    if (parts.length > 0) return parts.join(" ");
  }

  const reason = readStringField(details, ["reason", "note", "message"]);
  if (entityName && reason) {
    if (reason.toLowerCase().includes(entityName.toLowerCase())) {
      return reason;
    }
    return `${entityName} — ${reason}`;
  }
  if (entityName) {
    return entityName;
  }
  if (reason) {
    return reason;
  }

  const entityLabel = formatLabel(row.entity_type);
  return row.entity_id ? `${entityLabel} #${row.entity_id}` : entityLabel;
}

/** Resolve an internal app route for the affected entity, if navigable. */
export function auditEntityHref(
  entityType: string,
  entityId: string,
): Route | null {
  const numericId = /^\d+$/.test(entityId) ? entityId : null;
  const type = entityType.toLowerCase();

  if (type === "officer" || type === "officers") {
    return numericId ? (`/officers/${numericId}` as Route) : "/officers";
  }
  if (
    type === "event" ||
    type === "events" ||
    type === "event_officer" ||
    type === "event_time_slot"
  ) {
    return numericId ? (`/events/${numericId}` as Route) : "/events";
  }
  if (type === "task" || type === "tasks" || type === "task_assignment") {
    return numericId ? (`/tasks/${numericId}` as Route) : "/tasks";
  }
  if (type.includes("point")) {
    return "/points?view=history" as Route;
  }
  if (type.includes("period")) {
    return "/admin/periods" as Route;
  }
  if (
    type.includes("catalog") ||
    type.includes("branch") ||
    type.includes("position") ||
    type.includes("event_type") ||
    type.includes("warning_type")
  ) {
    return "/officers/catalogs" as Route;
  }
  return null;
}

/**
 * Extract structured `before -> after` field changes from `details`.
 * Supports both `{ before: {...}, after: {...} }` objects and `old_*` / `new_*` pairs.
 */
export function extractAuditDiffs(details: unknown): AuditDiffEntry[] {
  const record = asRecord(details);
  if (!record) return [];

  const diffs: AuditDiffEntry[] = [];
  const before = asRecord(record.before);
  const after = asRecord(record.after);

  if (before && after) {
    const keys = Array.from(
      new Set([...Object.keys(before), ...Object.keys(after)]),
    );
    for (const key of keys) {
      const beforeStr = formatScalarValue(before[key]);
      const afterStr = formatScalarValue(after[key]);
      if (beforeStr !== afterStr) {
        diffs.push({
          field: key,
          label: formatLabel(key),
          before: beforeStr,
          after: afterStr,
        });
      }
    }
    return diffs;
  }

  for (const key of Object.keys(record)) {
    if (!key.startsWith("old_")) continue;
    const base = key.slice(4);
    const newKey = `new_${base}`;
    if (!(newKey in record)) continue;
    const beforeStr = formatScalarValue(record[key]);
    const afterStr = formatScalarValue(record[newKey]);
    if (beforeStr !== afterStr) {
      diffs.push({
        field: base,
        label: formatLabel(base),
        before: beforeStr,
        after: afterStr,
      });
    }
  }

  return diffs;
}

/** Keep snapshots in metadata when they cannot be rendered as field changes. */
export function extractAuditMetadata(details: unknown): AuditDetailEntry[] {
  const record = asRecord(details);
  if (!record) return [];

  const comparable = asRecord(record.before) && asRecord(record.after);
  const entries: AuditDetailEntry[] = [];
  for (const [key, value] of Object.entries(record)) {
    if (comparable && (key === "before" || key === "after")) continue;
    if (value === null || value === undefined || value === "") continue;
    entries.push({
      key,
      label: formatLabel(key),
      value: formatScalarValue(value),
    });
  }
  return entries;
}

/** Format an ISO timestamp into a Denver-timezone day bucket label. */
export function formatAuditDayHeading(
  isoTimestamp: string,
  now = new Date(),
): { dateKey: string; label: string; sublabel: string | null } {
  const dateKey = denverParts(isoTimestamp).date;
  const todayKey = denverParts(now).date;
  const formattedDate = formatCalendarDate(dateKey);

  if (dateKey === todayKey) {
    return { dateKey, label: "Today", sublabel: formattedDate };
  }

  const yesterday = new Date(now.getTime() - 86_400_000);
  const yesterdayKey = denverParts(yesterday).date;
  if (dateKey === yesterdayKey) {
    return { dateKey, label: "Yesterday", sublabel: formattedDate };
  }

  return { dateKey, label: formattedDate, sublabel: null };
}

/** Format only the wall-clock time in El Paso time (MT), e.g., "11:21 PM". */
export function formatAuditTime(isoTimestamp: string): string {
  return new Date(isoTimestamp).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Denver",
  });
}

/** Check if an audit row matches a free-text search query. */
export function matchesAuditSearch(row: AuditLogRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const summary = formatAuditSummary(row).toLowerCase();
  const label = formatAuditActionLabel(row.action).toLowerCase();
  const actor = row.actor?.name?.toLowerCase() ?? "system";
  const detailsText =
    row.details && typeof row.details === "object"
      ? JSON.stringify(row.details).toLowerCase()
      : String(row.details ?? "").toLowerCase();

  return (
    row.action.toLowerCase().includes(q) ||
    row.entity_type.toLowerCase().includes(q) ||
    row.entity_id.toLowerCase().includes(q) ||
    summary.includes(q) ||
    label.includes(q) ||
    actor.includes(q) ||
    detailsText.includes(q)
  );
}
