import { notFound } from "next/navigation";
import { Activity, Clock, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/ui";
import ContextualBackLink from "@/components/ui/contextual-back-link";
import { getAuthorizationContext, isAdmin } from "@/lib/authorization";
import { createClient } from "@/lib/supabase/server";
import type { AuditLogRow } from "@/lib/audit-log";
import { SystemLogClient } from "./system-log-client";

const SYSTEM_LOG_FETCH_LIMIT = 250;

export default async function SystemLogPage() {
  const actor = await getAuthorizationContext();
  if (!isAdmin(actor)) notFound();

  const supabase = await createClient();
  const now = new Date();
  const nowIso = now.toISOString();
  const since24hIso = new Date(
    now.getTime() - 24 * 60 * 60 * 1000,
  ).toISOString();
  const since7dIso = new Date(
    now.getTime() - 7 * 24 * 60 * 60 * 1000,
  ).toISOString();

  const [entriesResult, totalResult, last24hResult, last7dResult] =
    await Promise.all([
      supabase
        .from("audit_logs")
        .select(
          "id,action,actor_id,actor_officer_id,created_at,entity_type,entity_id,details,actor:officers!audit_logs_actor_officer_id_fkey(id,name)",
        )
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(SYSTEM_LOG_FETCH_LIMIT),
      supabase.from("audit_logs").select("id", { count: "exact", head: true }),
      supabase
        .from("audit_logs")
        .select("id", { count: "exact", head: true })
        .gte("created_at", since24hIso),
      supabase
        .from("audit_logs")
        .select("id", { count: "exact", head: true })
        .gte("created_at", since7dIso),
    ]);

  if (entriesResult.error) {
    throw new Error("Failed to load system log");
  }

  const total = totalResult.error ? null : totalResult.count;
  const rawRows = entriesResult.data ?? [];

  // Enrich entity names in one batched query per table so rows show real
  // Event/Task/Officer/Point names instead of opaque database IDs.
  const eventIds = new Set<number>();
  const taskIds = new Set<number>();
  const officerIds = new Set<number>();
  const pointIds = new Set<number>();
  for (const row of rawRows) {
    if (!/^-?\d+$/.test(row.entity_id)) continue;
    const id = Number(row.entity_id);
    const type = row.entity_type.toLowerCase();
    if (type === "event" || type === "events" || type === "event_officer") {
      eventIds.add(id);
    } else if (type === "task" || type === "tasks") {
      taskIds.add(id);
    } else if (type === "officer" || type === "officers") {
      officerIds.add(id);
    } else if (type === "point_transaction" || type === "point_transactions") {
      pointIds.add(id);
    }
  }

  const [eventNames, taskTitles, officerNames, pointLabels] = await Promise.all(
    [
      eventIds.size > 0
        ? Promise.resolve(
            supabase
              .from("events")
              .select("id,name")
              .in("id", Array.from(eventIds)),
          )
            .then((res) => new Map((res.data ?? []).map((e) => [e.id, e.name])))
            .catch(() => new Map<number, string>())
        : Promise.resolve(new Map<number, string>()),
      taskIds.size > 0
        ? Promise.resolve(
            supabase
              .from("tasks")
              .select("id,title")
              .in("id", Array.from(taskIds)),
          )
            .then(
              (res) => new Map((res.data ?? []).map((t) => [t.id, t.title])),
            )
            .catch(() => new Map<number, string>())
        : Promise.resolve(new Map<number, string>()),
      officerIds.size > 0
        ? Promise.resolve(
            supabase
              .from("officers")
              .select("id,name")
              .in("id", Array.from(officerIds)),
          )
            .then((res) => new Map((res.data ?? []).map((o) => [o.id, o.name])))
            .catch(() => new Map<number, string>())
        : Promise.resolve(new Map<number, string>()),
      pointIds.size > 0
        ? Promise.resolve(
            supabase
              .from("point_transactions")
              .select(
                "id,reason,officers!point_transactions_officer_id_fkey(name),events(name),tasks(title)",
              )
              .in("id", Array.from(pointIds)),
          )
            .then((res) => {
              const map = new Map<number, string>();
              for (const tx of res.data ?? []) {
                const officerObj = Array.isArray(tx.officers)
                  ? tx.officers[0]
                  : tx.officers;
                const eventObj = Array.isArray(tx.events)
                  ? tx.events[0]
                  : tx.events;
                const taskObj = Array.isArray(tx.tasks)
                  ? tx.tasks[0]
                  : tx.tasks;
                const subject = eventObj?.name ?? taskObj?.title ?? tx.reason;
                const label = [officerObj?.name, subject]
                  .filter((part): part is string => Boolean(part?.trim()))
                  .join(" — ");
                if (label) map.set(tx.id, label);
              }
              return map;
            })
            .catch(() => new Map<number, string>())
        : Promise.resolve(new Map<number, string>()),
    ],
  );

  const entries: AuditLogRow[] = rawRows.map((row) => {
    const actorData = Array.isArray(row.actor) ? row.actor[0] : row.actor;
    const numericId = /^-?\d+$/.test(row.entity_id)
      ? Number(row.entity_id)
      : null;
    const type = row.entity_type.toLowerCase();
    let resolvedEntityName: string | null = null;
    if (numericId !== null) {
      if (type === "event" || type === "events" || type === "event_officer") {
        resolvedEntityName = eventNames.get(numericId) ?? null;
      } else if (type === "task" || type === "tasks") {
        resolvedEntityName = taskTitles.get(numericId) ?? null;
      } else if (type === "officer" || type === "officers") {
        resolvedEntityName = officerNames.get(numericId) ?? null;
      } else if (
        type === "point_transaction" ||
        type === "point_transactions"
      ) {
        resolvedEntityName = pointLabels.get(numericId) ?? null;
      }
    }

    return {
      id: row.id,
      action: row.action,
      actor_id: row.actor_id,
      actor_officer_id: row.actor_officer_id,
      created_at: row.created_at,
      entity_type: row.entity_type,
      entity_id: row.entity_id,
      details: row.details,
      actor: actorData ? { id: actorData.id, name: actorData.name } : null,
      resolvedEntityName,
    };
  });

  const actorMap = new Map<number, string>();
  for (const entry of entries) {
    if (entry.actor) actorMap.set(entry.actor.id, entry.actor.name);
  }
  const actors = Array.from(actorMap.entries())
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div data-page-width="wide" data-nav-page="admin" className="space-y-5">
      <ContextualBackLink href="/admin">Back to admin</ContextualBackLink>

      <PageHeader
        title="System log"
        description="Immutable audit trail of club operations, role changes, point awards, and record updates."
      />

      <section aria-label="Audit summary">
        <div className="grid grid-cols-1 divide-y divide-border rounded-lg border border-border bg-surface sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="px-4 py-3.5">
            <p className="m-0 inline-flex items-center gap-1.5 text-xs font-medium text-muted">
              <Clock size={14} aria-hidden="true" className="text-subtle" />
              <span>Last 24 hours</span>
            </p>
            <p className="mt-1 mb-0 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {last24hResult.error
                ? "Unavailable"
                : (last24hResult.count ?? "Unavailable")}
            </p>
          </div>
          <div className="px-4 py-3.5">
            <p className="m-0 inline-flex items-center gap-1.5 text-xs font-medium text-muted">
              <Activity size={14} aria-hidden="true" className="text-subtle" />
              <span>Last 7 days</span>
            </p>
            <p className="mt-1 mb-0 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {last7dResult.error
                ? "Unavailable"
                : (last7dResult.count ?? "Unavailable")}
            </p>
          </div>
          <div className="px-4 py-3.5">
            <p className="m-0 inline-flex items-center gap-1.5 text-xs font-medium text-muted">
              <ShieldCheck
                size={14}
                aria-hidden="true"
                className="text-subtle"
              />
              <span>Total logged</span>
            </p>
            <p className="mt-1 mb-0 flex items-baseline gap-2">
              <span className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {total ?? "Unavailable"}
              </span>
              {total != null && total > entries.length && (
                <span className="text-xs text-muted">
                  Showing latest {entries.length}
                </span>
              )}
            </p>
          </div>
        </div>
      </section>

      <SystemLogClient entries={entries} actors={actors} nowIso={nowIso} />
    </div>
  );
}
