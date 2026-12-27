"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Cpu,
  RotateCcw,
  Search,
} from "lucide-react";
import { Badge, FilterPill, SectionHeading } from "@/components/ui";
import { OfficerAvatar } from "@/components/officers/officer-avatar";
import { CappyEmptyState } from "@/components/mascot/cappy-mascot";
import {
  AUDIT_LOG_CATEGORIES,
  auditActionTone,
  auditEntityHref,
  categorizeAuditEntry,
  extractAuditDiffs,
  extractAuditMetadata,
  formatAuditActionLabel,
  formatAuditDayHeading,
  formatAuditSummary,
  formatAuditTime,
  matchesAuditSearch,
  type AuditLogCategory,
  type AuditLogRow,
} from "@/lib/audit-log";
import { formatDateTime } from "@/lib/presentation";

type DateRangeOption = "24h" | "7d" | "30d" | "all";

const DATE_RANGE_OPTIONS: Array<{ value: DateRangeOption; label: string }> = [
  { value: "all", label: "All loaded" },
  { value: "24h", label: "Last 24 hours" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

function rangeCutoffMs(range: DateRangeOption, nowMs: number): number | null {
  if (range === "24h") return nowMs - 24 * 60 * 60 * 1000;
  if (range === "7d") return nowMs - 7 * 24 * 60 * 60 * 1000;
  if (range === "30d") return nowMs - 30 * 24 * 60 * 60 * 1000;
  return null;
}

export function SystemLogClient({
  entries,
  actors,
  nowIso,
}: {
  entries: AuditLogRow[];
  actors: Array<{ id: number; name: string }>;
  nowIso: string;
}) {
  const [category, setCategory] = useState<AuditLogCategory>("all");
  const [query, setQuery] = useState("");
  const [actorFilter, setActorFilter] = useState<string>("all");
  const [range, setRange] = useState<DateRangeOption>("all");
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const nowMs = now.getTime();

  const baseFiltered = useMemo(() => {
    const cutoff = rangeCutoffMs(range, nowMs);
    return entries.filter((entry) => {
      if (cutoff !== null && new Date(entry.created_at).getTime() < cutoff) {
        return false;
      }
      if (actorFilter === "system" && entry.actor_officer_id !== null) {
        return false;
      }
      if (
        actorFilter !== "all" &&
        actorFilter !== "system" &&
        String(entry.actor_officer_id) !== actorFilter
      ) {
        return false;
      }
      return matchesAuditSearch(entry, query);
    });
  }, [entries, range, nowMs, actorFilter, query]);

  const categoryCounts = useMemo(() => {
    const counts: Record<AuditLogCategory, number> = {
      all: baseFiltered.length,
      officers: 0,
      events: 0,
      tasks: 0,
      points: 0,
      warnings: 0,
      catalogs: 0,
    };
    for (const entry of baseFiltered) {
      const cat = categorizeAuditEntry(entry.action, entry.entity_type);
      counts[cat] += 1;
    }
    return counts;
  }, [baseFiltered]);

  const visibleEntries = useMemo(() => {
    if (category === "all") return baseFiltered;
    return baseFiltered.filter(
      (entry) =>
        categorizeAuditEntry(entry.action, entry.entity_type) === category,
    );
  }, [baseFiltered, category]);

  const groupedByDay = useMemo(() => {
    const groups: Array<{
      dateKey: string;
      label: string;
      sublabel: string | null;
      items: AuditLogRow[];
    }> = [];
    const byKey = new Map<
      string,
      {
        dateKey: string;
        label: string;
        sublabel: string | null;
        items: AuditLogRow[];
      }
    >();
    for (const entry of visibleEntries) {
      const bucket = formatAuditDayHeading(entry.created_at, now);
      let group = byKey.get(bucket.dateKey);
      if (!group) {
        group = {
          dateKey: bucket.dateKey,
          label: bucket.label,
          sublabel: bucket.sublabel,
          items: [],
        };
        byKey.set(bucket.dateKey, group);
        groups.push(group);
      }
      group.items.push(entry);
    }
    return groups;
  }, [visibleEntries, now]);

  const hasActiveFilters =
    category !== "all" ||
    query.trim() !== "" ||
    actorFilter !== "all" ||
    range !== "all";

  function resetFilters() {
    setCategory("all");
    setQuery("");
    setActorFilter("all");
    setRange("all");
  }

  function toggleExpanded(id: number) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="space-y-5">
      <section
        aria-label="System log filters"
        className="list-filter-bar border border-border"
      >
        <div
          role="search"
          className="grid grid-cols-1 items-end gap-3 md:grid-cols-[minmax(0,1fr)_13rem_11rem_auto]"
        >
          <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-secondary">
            <span>Search log</span>
            <div className="relative">
              <Search
                size={14}
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Actions, officers, reasons, or IDs…"
                className="min-h-[2.65rem] w-full pl-9 text-sm font-normal"
              />
            </div>
          </label>

          <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-secondary">
            <span>Actor</span>
            <select
              value={actorFilter}
              onChange={(event) => setActorFilter(event.target.value)}
              aria-label="Filter by actor"
              className="min-h-[2.65rem] w-full text-sm font-normal"
            >
              <option value="all">All actors</option>
              <option value="system">System / automated</option>
              {actors.map((actor) => (
                <option key={actor.id} value={String(actor.id)}>
                  {actor.name}
                </option>
              ))}
            </select>
          </label>

          <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-secondary">
            <span>Timeframe</span>
            <select
              value={range}
              onChange={(event) =>
                setRange(event.target.value as DateRangeOption)
              }
              aria-label="Filter by date range"
              className="min-h-[2.65rem] w-full text-sm font-normal"
            >
              {DATE_RANGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          {hasActiveFilters && (
            <div className="flex min-h-[2.65rem] items-center justify-end">
              <button
                type="button"
                onClick={resetFilters}
                className="button-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium"
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <div
            role="group"
            aria-label="Filter by category"
            className="flex flex-wrap items-center gap-1.5"
          >
            {AUDIT_LOG_CATEGORIES.map((item) => {
              const count = categoryCounts[item.value];
              const isSelected = category === item.value;
              return (
                <span
                  key={item.value}
                  className={
                    count === 0 && !isSelected
                      ? "opacity-50 transition-opacity hover:opacity-80"
                      : undefined
                  }
                >
                  <FilterPill
                    active={isSelected}
                    onClick={() => setCategory(item.value)}
                  >
                    <span>{item.label}</span>
                    <span className="ml-1 text-xs tabular-nums opacity-75">
                      {count}
                    </span>
                  </FilterPill>
                </span>
              );
            })}
          </div>

          <p className="m-0 text-xs tabular-nums text-muted">
            {visibleEntries.length}{" "}
            {visibleEntries.length === 1 ? "entry" : "entries"}
            {entries.length !== visibleEntries.length
              ? ` of ${entries.length}`
              : ""}
            {" · "}El Paso time
          </p>
        </div>
      </section>

      {groupedByDay.length === 0 ? (
        <CappyEmptyState
          scene="detective"
          title="No matching audit entries."
          description={
            hasActiveFilters
              ? "Try broadening your search or resetting the active filters."
              : "Activity will appear here as officers create and update club records."
          }
          compact
        />
      ) : (
        <div className="space-y-5">
          {groupedByDay.map((group) => (
            <section
              key={group.dateKey}
              aria-label={`Audit entries for ${group.label}`}
              className="space-y-3"
            >
              <SectionHeading
                title={group.label}
                icon={<CalendarDays size={15} aria-hidden="true" />}
                description={group.sublabel ?? undefined}
                action={
                  <span className="text-xs font-medium tabular-nums text-muted">
                    {group.items.length}{" "}
                    {group.items.length === 1 ? "event" : "events"}
                  </span>
                }
              />

              <div className="overflow-hidden rounded-lg border border-border bg-surface">
                <ol className="m-0 list-none divide-y divide-border p-0">
                  {group.items.map((entry) => {
                    const tone = auditActionTone(entry.action);
                    const actionLabel = formatAuditActionLabel(entry.action);
                    const summary = formatAuditSummary(entry);
                    const entityHref = auditEntityHref(
                      entry.entity_type,
                      entry.entity_id,
                    );
                    const diffs = extractAuditDiffs(entry.details);
                    const metadata = extractAuditMetadata(entry.details);
                    const expanded = Boolean(expandedIds[entry.id]);

                    return (
                      <li
                        key={entry.id}
                        className="px-4 py-3 transition-colors hover:bg-hover/50"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-3">
                            {entry.actor ? (
                              <OfficerAvatar
                                officerId={entry.actor.id}
                                name={entry.actor.name}
                                size="sm"
                              />
                            ) : (
                              <span
                                aria-hidden="true"
                                className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-surface-muted text-muted"
                              >
                                <Cpu size={13} />
                              </span>
                            )}

                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                {entityHref ? (
                                  <Link
                                    href={entityHref}
                                    className="break-words text-sm font-medium text-foreground hover:text-brand hover:underline underline-offset-3"
                                  >
                                    {summary}
                                  </Link>
                                ) : (
                                  <span className="break-words text-sm font-medium text-foreground">
                                    {summary}
                                  </span>
                                )}
                                <Badge tone={tone}>{actionLabel}</Badge>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                                {entry.actor ? (
                                  <Link
                                    href={
                                      `/officers/${entry.actor.id}` as Route
                                    }
                                    className="text-secondary hover:text-foreground hover:underline underline-offset-2"
                                  >
                                    {entry.actor.name}
                                  </Link>
                                ) : (
                                  <span>System</span>
                                )}
                                <span
                                  aria-hidden="true"
                                  className="text-subtle"
                                >
                                  ·
                                </span>
                                <time
                                  dateTime={entry.created_at}
                                  title={formatDateTime(entry.created_at)}
                                  className="tabular-nums"
                                >
                                  {formatAuditTime(entry.created_at)}
                                </time>
                                {diffs.length > 0 && (
                                  <>
                                    <span
                                      aria-hidden="true"
                                      className="text-subtle"
                                    >
                                      ·
                                    </span>
                                    <span className="text-secondary">
                                      {diffs.length}{" "}
                                      {diffs.length === 1
                                        ? "field change"
                                        : "field changes"}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1 pt-0.5">
                            <button
                              type="button"
                              aria-expanded={expanded}
                              aria-label={
                                expanded
                                  ? `Hide technical details for ${summary}`
                                  : `Inspect details for ${summary}`
                              }
                              onClick={() => toggleExpanded(entry.id)}
                              className="compact-action-button compact-action-button--secondary"
                            >
                              {expanded ? (
                                <ChevronDown size={14} aria-hidden="true" />
                              ) : (
                                <ChevronRight size={14} aria-hidden="true" />
                              )}
                              <span className="hidden sm:inline">
                                {expanded ? "Hide" : "Details"}
                              </span>
                            </button>
                          </div>
                        </div>

                        {expanded && (
                          <div className="mt-3 space-y-3 rounded-md border border-border bg-surface-muted/40 px-3.5 py-3 sm:ml-10">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 text-xs">
                              <div className="flex flex-wrap items-center gap-2 text-muted">
                                <code className="rounded border border-border bg-surface px-1.5 py-0.5 text-xs text-secondary">
                                  {entry.action}
                                </code>
                                <span className="tabular-nums">
                                  {entry.entity_type} #{entry.entity_id}
                                </span>
                                <span
                                  aria-hidden="true"
                                  className="text-subtle"
                                >
                                  ·
                                </span>
                                <time
                                  dateTime={entry.created_at}
                                  className="tabular-nums"
                                >
                                  {formatDateTime(entry.created_at)}
                                </time>
                              </div>
                              {entityHref && (
                                <Link
                                  href={entityHref}
                                  className="inline-flex items-center gap-1 font-medium text-brand hover:underline underline-offset-3"
                                >
                                  <span>Open record</span>
                                  <ArrowUpRight size={13} aria-hidden="true" />
                                </Link>
                              )}
                            </div>

                            {diffs.length > 0 && (
                              <div className="space-y-1.5">
                                <p className="m-0 text-xs font-semibold tracking-wider text-muted uppercase">
                                  Field changes
                                </p>
                                <div className="divide-y divide-border/70 rounded border border-border bg-surface text-xs">
                                  {diffs.map((diff) => (
                                    <div
                                      key={diff.field}
                                      className="grid grid-cols-1 gap-1.5 px-3 py-2 sm:grid-cols-[10rem_minmax(0,1fr)]"
                                    >
                                      <span className="font-medium text-secondary">
                                        {diff.label}
                                      </span>
                                      <div className="flex flex-wrap items-center gap-1.5 break-words">
                                        <span className="rounded bg-danger-bg px-1.5 py-0.5 text-danger line-through">
                                          {diff.before}
                                        </span>
                                        <ArrowRight
                                          size={12}
                                          aria-hidden="true"
                                          className="shrink-0 text-subtle"
                                        />
                                        <span className="rounded bg-success-bg px-1.5 py-0.5 font-medium text-success">
                                          {diff.after}
                                        </span>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {metadata.length > 0 ? (
                              <div className="space-y-1.5">
                                <p className="m-0 text-xs font-semibold tracking-wider text-muted uppercase">
                                  Recorded details
                                </p>
                                <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
                                  {metadata.map((item) => (
                                    <div
                                      key={item.key}
                                      className="rounded border border-border bg-surface px-2.5 py-1.5"
                                    >
                                      <dt className="mt-0 text-xs text-muted">
                                        {item.label}
                                      </dt>
                                      <dd className="mt-0.5 break-words font-medium text-foreground">
                                        {item.value}
                                      </dd>
                                    </div>
                                  ))}
                                </dl>
                              </div>
                            ) : (
                              diffs.length === 0 && (
                                <p className="m-0 text-xs text-muted">
                                  No additional payload recorded for this entry.
                                </p>
                              )
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
